#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ビーナスライン 地表の色タイルの書き出し (venusline_terrain.py の出力と同じタイル割り当て)

地形タイル(terrain/L0/t_<tx>_<tz>.bin ...)1枚ごとに、色のタイル(terrain/color/L0/t_<tx>_<tz>.jpg ...)を1枚書き出す。
  * 色タイルは 地形タイルの範囲 + 外側 border 画素(継ぎ目のにじみ防止)。画素数は size + 2*border。
  * 画像の上が北、左が西。Babylon.js側は uv = (位置 - 左下) / 画像の範囲 で参照する(terrain_color.json に値あり)。
  * 画素の大きさは LODごとに 地形タイルの範囲 / size  (既定 size=512: L0=0.5m, L1=1.25m, L2=3.75m, L3=15m)

色の作り方 (build)
  A. 手続き型(既定): 標高・傾斜・季節と、土地被覆(任意)から色を作る。
       - 土地被覆: --landcover に GeoTIFF(JAXA 高解像度土地利用土地被覆図など)を指定すると、クラスごとの色にする。
         クラス番号と色の対応は --landcover-map (JSON) で変えられる。既定は JAXA HRLULC v21.11 の番号
         (1 水域, 2 人工構造物, 3 水田, 4 畑地, 5 草地, 6 落葉広葉樹, 7 落葉針葉樹, 8 常緑広葉樹, 9 常緑針葉樹,
          10 裸地, 11 竹林, 12 ソーラーパネル)。新しい版は番号が違う可能性があるので配布ページで確認すること。
       - 土地被覆が無い所は標高と低周波ノイズで 森/草地/岩 を作る(ビーナスラインの標高帯を想定した既定値。
         --forest-max-elev などで調整)。
       - 急斜面は岩の色、積雪(--season winter)は標高 --snow-elev 付近から。
  B. 写真: --imagery (GeoTIFF) または --xyz-dir (地理院タイル等を保存したフォルダ z/x/y.jpg) を指定すると、
       写真を色の元にする。土地被覆/手続き型の色は、写真が無い所の補完に使う。
  どちらの場合も、道路まわりを上から重ねる:
       - 道路の路面の位置: アスファルト色 (道路ribbonの下に隠れる)
       - 路肩 (--shoulder-width): 砂利色
       - 切土・盛土 (地形の加工量 = タイルの高さ - DEM。--dem を指定したときのみ): 土・岩の色
       - トンネルの露天掘りの壁: 岩の色

使い方
  # 1) 手続き型 (土地被覆なし)
  python venusline_texture.py build --terrain terrain --points output/venusline_points.csv --dem dem5a.tif
  # 2) 土地被覆つき、秋の色
  python venusline_texture.py build ... --landcover lulc_nagano.tif --season autumn
  # 3) 写真 (地理院タイルを先に取得)
  python venusline_texture.py fetch --terrain terrain --points output/venusline_points.csv --out gsi_tiles --dry-run
  python venusline_texture.py fetch --terrain terrain --points output/venusline_points.csv --out gsi_tiles
  python venusline_texture.py build ... --xyz-dir gsi_tiles

写真(地理院タイル)を使うときの注意
  * 国土地理院コンテンツ利用規約(出典の記載、加工した旨の記載)に従うこと。個人利用・非公開の前提で使う想定。
      出典: 国土地理院ウェブサイト (https://maps.gsi.go.jp/development/ichiran.html) シームレス空中写真を加工して作成
  * 公開・配布するときは、測量成果の複製・使用承認の要否を国土地理院の「地図の利用手続ナビ」で確認すること。
  * fetch は件数を事前に表示し(--dry-run)、1枚ごとに待ち時間(--delay)を入れて取得する。
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.vrt import WarpedVRT
from rasterio.windows import Window, from_bounds
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.ndimage import zoom as ndzoom
from scipy.spatial import cKDTree

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

import venusline_terrain as vt  # 同じフォルダ (道路・DEMの読み込みを共有)

MERC_R = 20037508.342789244
MERC_RES0 = 156543.03392804097  # z=0 の赤道での m/px (256px タイル)


def log(msg: str) -> None:
    print(msg, flush=True)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------------------
# 色 (季節ごとのパレット)
# ---------------------------------------------------------------------------
PALETTES = {
    "summer": {"grass": (0.38, 0.52, 0.22), "forest_d": (0.17, 0.31, 0.12), "forest_e": (0.09, 0.22, 0.13),
               "field": (0.55, 0.58, 0.28), "bare": (0.56, 0.50, 0.42), "water": (0.17, 0.30, 0.42),
               "urban": (0.55, 0.55, 0.54)},
    "spring": {"grass": (0.45, 0.60, 0.28), "forest_d": (0.34, 0.50, 0.22), "forest_e": (0.10, 0.25, 0.14),
               "field": (0.60, 0.62, 0.30), "bare": (0.56, 0.50, 0.42), "water": (0.17, 0.30, 0.42),
               "urban": (0.55, 0.55, 0.54)},
    "autumn": {"grass": (0.60, 0.52, 0.26), "forest_d": (0.72, 0.38, 0.10), "forest_e": (0.10, 0.24, 0.14),
               "field": (0.66, 0.58, 0.30), "bare": (0.56, 0.50, 0.42), "water": (0.17, 0.30, 0.42),
               "urban": (0.55, 0.55, 0.54)},
    "winter": {"grass": (0.66, 0.65, 0.58), "forest_d": (0.42, 0.36, 0.30), "forest_e": (0.12, 0.24, 0.16),
               "field": (0.70, 0.68, 0.62), "bare": (0.60, 0.56, 0.50), "water": (0.22, 0.32, 0.42),
               "urban": (0.58, 0.58, 0.58)},
}
COMMON = {"rock": (0.47, 0.44, 0.41), "soil": (0.43, 0.33, 0.23), "asphalt": (0.24, 0.24, 0.26),
          "gravel": (0.55, 0.51, 0.45), "snow": (0.93, 0.95, 0.98)}
# 既定の土地被覆クラス -> パレットのキー (JAXA HRLULC v21.11 の番号)
DEFAULT_LANDCOVER_MAP = {1: "water", 2: "urban", 3: "field", 4: "field", 5: "grass", 6: "forest_d", 7: "forest_d",
                         8: "forest_e", 9: "forest_e", 10: "bare", 11: "forest_e", 12: "urban"}


def palette_for(season: str) -> dict:
    p = dict(PALETTES[season])
    p.update(COMMON)
    return {k: np.array(v, dtype=np.float32) for k, v in p.items()}


# ---------------------------------------------------------------------------
# 位置だけで決まるノイズ (タイルの継ぎ目・LODの違いで模様が変わらない)
# ---------------------------------------------------------------------------
def _hash(ix, iz):
    h = (ix * 374761393 + iz * 668265263) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h = h ^ (h >> 16)
    return (h & 0xFFFFFF).astype(np.float64) / float(0xFFFFFF)


def value_noise(x, z):
    ix, iz = np.floor(x).astype(np.int64), np.floor(z).astype(np.int64)
    fx, fz = x - ix, z - iz
    ux, uz = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b = _hash(ix, iz), _hash(ix + 1, iz)
    c, d = _hash(ix, iz + 1), _hash(ix + 1, iz + 1)
    return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz


def fbm(x, z, cell, octaves=3):
    tot, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        s = cell / (2 ** o)
        tot = tot + amp * value_noise(x / s + 17.3 * o, z / s - 9.1 * o)
        norm += amp
        amp *= 0.5
    return tot / norm


# ---------------------------------------------------------------------------
# 写真・土地被覆の読み込み
# ---------------------------------------------------------------------------
class RasterSource:
    """GeoTIFF。作業CRSへ仮想的に再投影し、タイルの範囲を画素数を指定して面積平均で読む。"""

    def __init__(self, path, work_crs: str):
        self.path = Path(path)
        if not self.path.exists():
            raise FileNotFoundError(f"ファイルがありません: {self.path}")
        self.ds = rasterio.open(self.path)
        if self.ds.crs is None:
            raise RuntimeError(f"{self.path} にCRSがありません。")
        same = self.ds.crs == rasterio.crs.CRS.from_string(work_crs)
        self.src = self.ds if same else WarpedVRT(self.ds, crs=work_crs, resampling=Resampling.bilinear)
        self.count = self.ds.count
        self.res = float(abs(self.src.transform.a))

    def read(self, e0, n0, e1, n1, out_w, out_h, bands, resampling):
        """範囲(作業CRS)を out_w x out_h 画素で読む。ラスターの外側は 0 / 無効にする。(WarpedVRTはboundless不可なので自前で切り出す)"""
        win = from_bounds(e0, n0, e1, n1, self.src.transform)
        out = np.zeros((len(bands), out_h, out_w), np.float32)
        ok = np.zeros((out_h, out_w), bool)
        x0, y0 = max(win.col_off, 0.0), max(win.row_off, 0.0)
        x1, y1 = min(win.col_off + win.width, float(self.src.width)), min(win.row_off + win.height, float(self.src.height))
        if x1 - x0 < 1e-6 or y1 - y0 < 1e-6:
            return out, ok
        ox0 = int(round((x0 - win.col_off) / win.width * out_w))
        ox1 = int(round((x1 - win.col_off) / win.width * out_w))
        oy0 = int(round((y0 - win.row_off) / win.height * out_h))
        oy1 = int(round((y1 - win.row_off) / win.height * out_h))
        if ox1 <= ox0 or oy1 <= oy0:
            return out, ok
        sub = Window(x0, y0, x1 - x0, y1 - y0)
        data = self.src.read(indexes=bands, window=sub, out_shape=(len(bands), oy1 - oy0, ox1 - ox0),
                             resampling=resampling, masked=True)
        out[:, oy0:oy1, ox0:ox1] = data.filled(0).astype(np.float32)
        ok[oy0:oy1, ox0:ox1] = ~np.ma.getmaskarray(data).any(axis=0)
        return out, ok


class XyzImagery:
    """地理院タイルなどを保存したフォルダ (z/x/y.jpg) から、位置ごとに色を読む。"""

    def __init__(self, root, ext, max_zoom, work_crs, lat):
        self.root, self.ext, self.max_zoom, self.lat = Path(root), ext.lstrip("."), max_zoom, lat
        self.tr = Transformer.from_crs(work_crs, "EPSG:3857", always_xy=True)
        self.cache: dict = {}

    def zoom_for(self, texel_m):
        z = math.ceil(math.log2(MERC_RES0 * math.cos(math.radians(self.lat)) / texel_m))
        return int(min(max(z, 0), self.max_zoom))

    def _tile(self, z, x, y):
        key = (z, x, y)
        if key not in self.cache:
            if len(self.cache) > 400:
                self.cache.clear()
            p = self.root / str(z) / str(x) / f"{y}.{self.ext}"
            arr = None
            if p.exists():
                try:
                    arr = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32) / 255.0
                except Exception:  # noqa: BLE001
                    arr = None
            self.cache[key] = arr
        return self.cache[key]

    def sample(self, E, N, texel_m):
        """E, N: 2次元配列。戻り値: (rgb(h,w,3) 0-1, 有効か(h,w))"""
        z = self.zoom_for(texel_m)
        X, Y = self.tr.transform(E.ravel(), N.ravel())
        res = MERC_RES0 / 2 ** z
        px = (np.asarray(X) + MERC_R) / res
        py = (MERC_R - np.asarray(Y)) / res
        tx0, tx1 = int(px.min() // 256), int(px.max() // 256)
        ty0, ty1 = int(py.min() // 256), int(py.max() // 256)
        nx, ny = tx1 - tx0 + 1, ty1 - ty0 + 1
        mosaic = np.zeros((ny * 256, nx * 256, 3), np.float32)
        have = np.zeros((ny * 256, nx * 256), np.float32)
        for ty in range(ty0, ty1 + 1):
            for tx in range(tx0, tx1 + 1):
                a = self._tile(z, tx, ty)
                if a is None:
                    continue
                ys, xs = (ty - ty0) * 256, (tx - tx0) * 256
                mosaic[ys:ys + 256, xs:xs + 256] = a
                have[ys:ys + 256, xs:xs + 256] = 1.0
        sigma = texel_m / (res * math.cos(math.radians(self.lat))) / 2.0 - 0.5  # 粗い画素へは平滑化してから間引く
        if sigma > 0.3:
            for c in range(3):
                mosaic[..., c] = gaussian_filter(mosaic[..., c], sigma)
            have = gaussian_filter(have, sigma)
        coords = [py - ty0 * 256 - 0.5, px - tx0 * 256 - 0.5]
        rgb = np.stack([map_coordinates(mosaic[..., c], coords, order=1, mode="nearest") for c in range(3)], axis=-1)
        valid = map_coordinates(have, coords, order=1, mode="nearest") > 0.98
        return rgb.reshape(E.shape + (3,)), valid.reshape(E.shape)


# ---------------------------------------------------------------------------
# 1枚の色タイルを作る
# ---------------------------------------------------------------------------
class Ctx:
    pass


def dem_at_vertices(c: Ctx, level, entry):
    """タイルの頂点位置でのDEM(加工前)。venusline_terrain.py と同じ取り方(粗いLODは面積平均、無い所は最寄りの道路面)。"""
    T, res = c.T, level["res"]
    xs = entry["x0"] + np.arange(T) * res
    zs = entry["z0"] + np.arange(T) * res
    X, Z = np.meshgrid(xs, zs)
    cx, cy = (X + c.R.origin_e).ravel(), (Z + c.R.origin_n).ravel()
    k = 1
    if c.dem.native:
        k = int(np.clip(math.ceil(res / c.dem.native), 1, c.a.max_supersample))
    if k > 1:
        offs = ((np.arange(k) + 0.5) / k - 0.5) * res
        acc, cnt = np.zeros(len(cx)), np.zeros(len(cx))
        for ox in offs:
            for oy in offs:
                v = c.dem.sample(cx + ox, cy + oy)
                g = np.isfinite(v)
                acc[g] += v[g]
                cnt[g] += 1
        zt = np.where(cnt > 0, acc / np.maximum(cnt, 1), np.nan)
    else:
        zt = c.dem.sample(cx, cy)
    bad = np.isnan(zt)
    if bad.any():
        _, near = c.tree.query(np.column_stack([cx[bad], cy[bad]]))
        zt[bad] = c.R.h[near]
    return zt.reshape(T, T)


def shade_tile(c: Ctx, level, entry, heights):
    a, R, P = c.a, c.R, c.pal
    T, res, size, B = c.T, level["res"], a.size, a.border
    S = level["tileSpan"]
    texel = S / size
    n = size + 2 * B
    # 画素中心の位置 (行は北から南、列は西から東)
    xs = entry["x0"] - B * texel + (np.arange(n) + 0.5) * texel
    zs = entry["z0"] + S + B * texel - (np.arange(n) + 0.5) * texel
    X, Z = np.meshgrid(xs, zs)
    E, N = X + R.origin_e, Z + R.origin_n
    fx, fz = (X - entry["x0"]) / res, (Z - entry["z0"]) / res
    H = map_coordinates(heights, [fz, fx], order=3, mode="nearest")
    gz, gx = np.gradient(H, texel)
    slope = np.degrees(np.arctan(np.hypot(gx, gz)))

    # --- 基本の色
    known = np.zeros((n, n), bool)
    base = np.zeros((n, n, 3), np.float32)
    if c.imagery is not None:
        rgb, valid = c.imagery.sample(E, N, texel)
        lum = rgb.mean(axis=-1, keepdims=True)
        rgb = np.clip(lum + (rgb - lum) * a.imagery_saturation, 0, 1) * a.imagery_gain
        base[valid], known[valid] = rgb[valid], True
    if c.landcover is not None and not known.all():
        e0, e1 = E.min() - texel / 2, E.max() + texel / 2
        n0, n1 = N.min() - texel / 2, N.max() + texel / 2
        npx = int(max(round((e1 - e0) / c.landcover.res), 2)), int(max(round((n1 - n0) / c.landcover.res), 2))
        cls, ok = c.landcover.read(e0, n0, e1, n1, npx[0], npx[1], [1], Resampling.nearest)
        cls = cls[0].round().astype(np.int32)
        col = np.zeros(cls.shape + (3,), np.float32)
        got = np.zeros(cls.shape, bool)
        for code, key in c.lc_map.items():
            m = cls == int(code)
            col[m] = P[key] if isinstance(key, str) else np.array(key, np.float32)
            got |= m
        got &= ok
        # 10m格子のブロック感を避けるため、色を滑らかに拡大する。範囲の端で黒が混ざらないよう、重みで正規化する
        zoom = (n / col.shape[0], n / col.shape[1])
        wgt = got.astype(np.float32)
        wz = ndzoom(wgt, zoom, order=1, mode="nearest")[:n, :n]
        colz = np.stack([ndzoom(col[..., ch] * wgt, zoom, order=1, mode="nearest")[:n, :n] for ch in range(3)], axis=-1)
        colz = colz / np.maximum(wz, 1e-3)[..., None]
        gotz = wz > 0.5
        use = gotz & ~known
        base[use], known[use] = colz[use], True
    if not known.all():  # 標高とノイズで 森/草地/岩
        f = fbm(E, N, 140.0)
        w_forest = smoothstep(a.forest_max_elev + 120, a.forest_max_elev - 120, H)
        patch = smoothstep(0.46, 0.54, f + (w_forest - 0.5) * 0.9)
        forest = P["forest_d"] * 0.5 + P["forest_e"] * 0.5
        fb = (P["grass"] * (1 - patch[..., None]) + forest * patch[..., None]).astype(np.float32)
        high = smoothstep(a.rock_elev, a.rock_elev + 250, H)[..., None]
        fb = fb * (1 - high) + P["rock"] * high
        base[~known] = fb[~known]
    col = base.copy()

    # --- 質感のムラ (写真でないときは強め)
    var = fbm(E, N, max(texel * 6.0, 2.0)) - 0.5
    col *= (1.0 + var * (0.10 if c.imagery is not None else 0.22))[..., None]

    # --- 急斜面は岩
    w_rock = smoothstep(a.rock_slope0, a.rock_slope1, slope + (fbm(E, N, 25.0) - 0.5) * 8)
    w_rock *= 0.35 if c.imagery is not None else 1.0
    col = col * (1 - w_rock[..., None]) + P["rock"] * w_rock[..., None]

    # --- 積雪
    if a.season == "winter":
        w_snow = smoothstep(a.snow_elev - 120, a.snow_elev + 120, H) * (1 - smoothstep(38, 58, slope))
        col = col * (1 - w_snow[..., None]) + P["snow"] * w_snow[..., None]

    # --- 道路まわり
    d, idx = c.tree.query(np.column_stack([E.ravel(), N.ravel()]), distance_upper_bound=a.road_influence)
    near = np.isfinite(d)
    u = np.full(n * n, np.inf)
    tun = np.zeros(n * n, bool)
    if near.any():
        ii = idx[near]
        tt = (E.ravel()[near] - R.E[ii]) * R.nE[ii] + (N.ravel()[near] - R.N[ii]) * R.nN[ii]
        half = np.where(tt >= 0, R.aL[ii], R.aR[ii])
        u[near] = np.maximum(d[near] - half, 0.0)
        tun[near] = R.tunnel[ii]
    u = u.reshape(n, n)
    tun = tun.reshape(n, n)
    if c.delta is not None:  # 地形の加工量 (切土: 負, 盛土: 正)
        delta = map_coordinates(c.delta, [fz, fx], order=1, mode="nearest")
        m = smoothstep(0.3, 2.5, np.abs(delta)) * smoothstep(a.road_influence + 2, a.road_influence - 8, u)
        cut_rock = smoothstep(32, 46, slope) * (delta < 0)
        tgt = P["soil"][None, None, :] * (1 - cut_rock[..., None]) + P["rock"][None, None, :] * cut_rock[..., None]
        col = col * (1 - 0.85 * m[..., None]) + tgt * (0.85 * m[..., None])
    trench = tun & (u < 18.0)
    w_t = smoothstep(28, 42, slope) * trench
    col = col * (1 - 0.8 * w_t[..., None]) + P["rock"] * (0.8 * w_t[..., None])
    sh = smoothstep(a.shoulder_width + 0.6, a.shoulder_width - 0.2, u) * (u > 0)
    col = col * (1 - 0.9 * sh[..., None]) + P["gravel"] * (0.9 * sh[..., None])
    asph = (u <= 0.0)
    col[asph] = P["asphalt"]
    return np.clip(col, 0.0, 1.0)


def save_image(arr, path: Path, fmt: str, quality: int):
    img = Image.fromarray((arr * 255.0 + 0.5).astype(np.uint8), "RGB")
    if fmt == "jpg":
        img.save(path, "JPEG", quality=quality, subsampling=0)
    elif fmt == "webp":
        img.save(path, "WEBP", quality=quality)
    else:
        img.save(path, "PNG")


# ---------------------------------------------------------------------------
# build
# ---------------------------------------------------------------------------
def road_args(a):
    return argparse.Namespace(points=a.points, ribbon_meta=a.ribbon_meta, work_crs=a.work_crs, loop=a.loop,
                              slope_blend=20.0, shoulder=0.8, tunnel_margin=1.5, cut_slope=1.0, tunnel_cut_slope=4.0)


def cmd_build(a):
    if Image is None:
        raise RuntimeError("Pillow が必要です: pip install pillow")
    tdir = Path(a.terrain)
    index = json.loads((tdir / "terrain_index.json").read_text(encoding="utf-8"))
    c = Ctx()
    c.a, c.T = a, index["tileSamples"]
    c.R = vt.load_road(road_args(a))
    c.tree = cKDTree(np.column_stack([c.R.E, c.R.N]))
    c.pal = palette_for(a.season)
    c.dem = vt.DemSampler(a.dem, c.R.crs, 3, -200.0, 4000.0) if a.dem else None
    if c.dem is None or not c.dem.items:
        c.dem = None
        log("[注意] --dem が無いので、切土・盛土の色づけ(地形の加工量)は行いません。")
    lat = float(np.median(Transformer.from_crs(c.R.crs, "EPSG:4326", always_xy=True).transform(c.R.E, c.R.N)[1]))
    c.imagery = None
    if a.xyz_dir:
        c.imagery = XyzImagery(a.xyz_dir, a.xyz_ext, a.xyz_max_zoom, c.R.crs, lat)
    elif a.imagery:
        c.imagery = RasterSource(a.imagery, c.R.crs)
        c.imagery = _RasterImagery(c.imagery)
    c.landcover = RasterSource(a.landcover, c.R.crs) if a.landcover else None
    c.lc_map = dict(DEFAULT_LANDCOVER_MAP)
    if a.landcover_map:
        c.lc_map.update({int(k): v for k, v in json.loads(Path(a.landcover_map).read_text(encoding="utf-8")).items()})
    levels = [int(v) for v in a.levels.split(",")] if a.levels else list(range(len(index["levels"])))

    out = tdir / "color"
    out.mkdir(exist_ok=True)
    meta_levels = []
    t_start = time.time()
    for li in levels:
        level = index["levels"][li]
        (out / f"L{li}").mkdir(exist_ok=True)
        entries = level["tiles"][: a.limit] if a.limit else level["tiles"]
        texel = level["tileSpan"] / a.size
        log(f"L{li}: 画素 {texel:.2f} m / タイル {len(entries)} 枚")
        names = []
        for k, e in enumerate(entries, 1):
            q = np.fromfile(tdir / e["file"], "<u2").reshape(c.T, c.T).astype(np.float32)
            heights = e["zmin"] + q / 65535.0 * (e["zmax"] - e["zmin"])
            c.delta = None
            if c.dem is not None:
                c.delta = heights - dem_at_vertices(c, level, e)
            img = shade_tile(c, level, e, heights)
            name = f"t_{e['tx']}_{e['tz']}"
            save_image(img, out / f"L{li}" / f"{name}.{a.format}", a.format, a.quality)
            names.append(name)
            if k % 25 == 0 or k == len(entries):
                log(f"  L{li}: {k}/{len(entries)}  ({time.time() - t_start:.0f}s)")
        meta_levels.append({"level": li, "texel_m": texel, "tiles": names})
    style = "imagery" if c.imagery is not None else "procedural"
    meta = {
        "format": a.format, "size": a.size, "border": a.border, "style": style, "season": a.season,
        "uvNote": "uv = (位置 - (x0 - border*texel, z0 - border*texel)) / (tileSpan + 2*border*texel)。画像の上が北(invertY=true で読む)",
        "levels": meta_levels,
        "credit": ("出典: 国土地理院ウェブサイト シームレス空中写真を加工して作成" if style == "imagery" else ""),
    }
    (tdir / "terrain_color.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    log(f"\n出力先: {out}  (+ {tdir / 'terrain_color.json'})")


class _RasterImagery:
    """RasterSource(RGB GeoTIFF) を XyzImagery と同じ sample() で使えるようにする。"""

    def __init__(self, src: RasterSource):
        self.src = src
        if src.count < 3:
            raise RuntimeError("--imagery は RGB(3バンド以上)の GeoTIFF にしてください。")

    def sample(self, E, N, texel_m):
        n = E.shape[0]
        e0, e1 = E.min() - texel_m / 2, E.max() + texel_m / 2
        n0, n1 = N.min() - texel_m / 2, N.max() + texel_m / 2
        data, ok = self.src.read(e0, n0, e1, n1, n, n, [1, 2, 3], Resampling.average)
        rgb = np.moveaxis(data, 0, -1)
        scale = 255.0 if rgb.max() > 1.5 else 1.0
        return rgb / scale, ok


# ---------------------------------------------------------------------------
# fetch (地理院タイルなどの取得)
# ---------------------------------------------------------------------------
def needed_tiles(a):
    tdir = Path(a.terrain)
    index = json.loads((tdir / "terrain_index.json").read_text(encoding="utf-8"))
    R = vt.load_road(road_args(a))
    tr = Transformer.from_crs(R.crs, "EPSG:3857", always_xy=True)
    lat = float(np.median(Transformer.from_crs(R.crs, "EPSG:4326", always_xy=True).transform(R.E, R.N)[1]))
    levels = [int(v) for v in a.levels.split(",")] if a.levels else list(range(len(index["levels"])))
    per_zoom: dict[int, set] = {}
    plan = []
    for li in levels:
        lv = index["levels"][li]
        texel = lv["tileSpan"] / a.size
        z = int(min(max(math.ceil(math.log2(MERC_RES0 * math.cos(math.radians(lat)) / texel)), 0), a.max_zoom))
        tile_m = 256 * MERC_RES0 / 2 ** z
        s = per_zoom.setdefault(z, set())
        for e in lv["tiles"]:
            x0, z0, S = e["x0"], e["z0"], lv["tileSpan"]
            m = a.border * texel + 5.0
            cs = [(x0 - m, z0 - m), (x0 + S + m, z0 - m), (x0 - m, z0 + S + m), (x0 + S + m, z0 + S + m)]
            X, Y = tr.transform([R.origin_e + p[0] for p in cs], [R.origin_n + p[1] for p in cs])
            X, Y = np.asarray(X), np.asarray(Y)
            tx0, tx1 = int((X.min() + MERC_R) // tile_m), int((X.max() + MERC_R) // tile_m)
            ty0, ty1 = int((MERC_R - Y.max()) // tile_m), int((MERC_R - Y.min()) // tile_m)
            for ty in range(ty0, ty1 + 1):
                for tx in range(tx0, tx1 + 1):
                    s.add((tx, ty))
        plan.append((li, z, texel))
    return plan, per_zoom


def cmd_fetch(a):
    plan, per_zoom = needed_tiles(a)
    for li, z, texel in plan:
        log(f"L{li}: 画素 {texel:.2f} m -> ズーム {z}")
    total = sum(len(v) for v in per_zoom.values())
    for z in sorted(per_zoom):
        log(f"  ズーム {z}: {len(per_zoom[z])} 枚")
    out = Path(a.out)
    todo = [(z, x, y) for z in sorted(per_zoom) for (x, y) in sorted(per_zoom[z])
            if not (out / str(z) / str(x) / f"{y}.{a.ext}").exists()]
    log(f"合計 {total} 枚 / 未取得 {len(todo)} 枚 / 待ち時間 {a.delay}s -> 約 {len(todo) * (a.delay + 0.15) / 60:.0f} 分")
    if a.dry_run:
        log("(--dry-run のため取得しません)")
        return
    if len(todo) > a.max_tiles:
        raise RuntimeError(f"取得枚数が {a.max_tiles} 枚を超えます。--levels や --max-zoom で絞るか、--max-tiles を上げてください。")
    log("出典: 国土地理院ウェブサイト (https://maps.gsi.go.jp/development/ichiran.html) シームレス空中写真を加工して作成")
    got = miss = 0
    for k, (z, x, y) in enumerate(todo, 1):
        url = a.url.format(z=z, x=x, y=y)
        p = out / str(z) / str(x) / f"{y}.{a.ext}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "venusline-texture/1.0 (personal use)"})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
            got += 1
        except urllib.error.HTTPError as ex:
            miss += 1
            if ex.code != 404:
                log(f"  [HTTP {ex.code}] {url}")
        except Exception as ex:  # noqa: BLE001
            miss += 1
            log(f"  [失敗] {url}: {ex}")
        if k % 50 == 0 or k == len(todo):
            log(f"  {k}/{len(todo)} (取得 {got}, 無し/失敗 {miss})")
        time.sleep(a.delay)


# ---------------------------------------------------------------------------
def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--terrain", type=Path, required=True, help="venusline_terrain.py の出力フォルダ")
        sp.add_argument("--points", type=Path, required=True, help="venusline_points.csv")
        sp.add_argument("--ribbon-meta", type=Path, default=None)
        sp.add_argument("--work-crs", default="EPSG:6676")
        sp.add_argument("--loop", action="store_true")
        sp.add_argument("--size", type=int, default=512, help="色タイルの画素数(地形タイルの範囲あたり)")
        sp.add_argument("--border", type=int, default=1, help="タイルの外側に足す画素数(継ぎ目対策)")
        sp.add_argument("--levels", default=None, help="対象LOD 例 '0,1'(既定は全て)")

    b = sub.add_parser("build", help="色タイルを書き出す")
    common(b)
    b.add_argument("--dem", action="append", help="切土・盛土の色づけに使うDEM(地形タイル作成時と同じものを推奨)")
    b.add_argument("--landcover", default=None, help="土地被覆のGeoTIFF (クラス番号)")
    b.add_argument("--landcover-map", default=None, help="クラス番号 -> パレットのキー or [r,g,b] のJSON")
    b.add_argument("--imagery", default=None, help="写真(RGB GeoTIFF)")
    b.add_argument("--xyz-dir", default=None, help="写真タイルのフォルダ (z/x/y.jpg)")
    b.add_argument("--xyz-ext", default="jpg")
    b.add_argument("--xyz-max-zoom", type=int, default=18)
    b.add_argument("--season", choices=sorted(PALETTES), default="summer")
    b.add_argument("--format", choices=["jpg", "webp", "png"], default="jpg")
    b.add_argument("--quality", type=int, default=88)
    b.add_argument("--forest-max-elev", type=float, default=1800.0, help="土地被覆が無い所: 森林限界: 森が減り草地が増える標高[m]")
    b.add_argument("--rock-elev", type=float, default=2100.0, help="土地被覆が無い所: 岩が増える標高[m]")
    b.add_argument("--snow-elev", type=float, default=1600.0, help="冬: 積雪が始まる標高[m]")
    b.add_argument("--rock-slope0", type=float, default=32.0, help="岩の色になり始める傾斜[度]")
    b.add_argument("--rock-slope1", type=float, default=48.0, help="完全に岩になる傾斜[度]")
    b.add_argument("--shoulder-width", type=float, default=1.5, help="路肩(砂利)の幅[m]")
    b.add_argument("--road-influence", type=float, default=40.0, help="道路まわりの色づけの範囲[m]")
    b.add_argument("--imagery-gain", type=float, default=1.0)
    b.add_argument("--imagery-saturation", type=float, default=1.0)
    b.add_argument("--max-supersample", type=int, default=4)
    b.add_argument("--limit", type=int, default=0, help="試験用: 各LODの先頭N枚だけ作る")
    b.set_defaults(func=cmd_build)

    f = sub.add_parser("fetch", help="写真タイル(地理院タイル等)を取得する")
    common(f)
    f.add_argument("--out", type=Path, required=True, help="保存先 (z/x/y.jpg の形で保存)")
    f.add_argument("--url", default="https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg")
    f.add_argument("--ext", default="jpg")
    f.add_argument("--max-zoom", type=int, default=18)
    f.add_argument("--delay", type=float, default=0.5, help="1枚ごとの待ち時間[s]")
    f.add_argument("--max-tiles", type=int, default=20000, help="これを超える取得は止める")
    f.add_argument("--dry-run", action="store_true", help="必要な枚数を表示するだけ")
    f.set_defaults(func=cmd_fetch)

    a = p.parse_args(argv)
    a.func(a)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"\n[エラー] {exc}", file=sys.stderr)
        raise
