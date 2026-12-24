#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ビーナスライン 地形タイル書き出し (venusline_pipeline.py の出力 + DEM -> 多段階LODの高さタイル)

入力
  * venusline_points.csv  (venusline_pipeline.py build の出力。道路ribbon対応版)
      中心線の標高・横断勾配・左右端の位置/幅・橋/トンネル/谷渡りのフラグを使う
  * DEM GeoTIFF (--dem、複数可。先に書いたものを優先し、取れない所を後のもので埋める)

処理
  1. DEM を各LODの格子に再標本化する(粗いLODは面積平均、細かいLODは3次補間)。
       DEMが無い所は最寄りの道路面の高さで埋める(段差が出るので、各LODの範囲を覆うDEMを用意すること)。
  2. 道路に合わせて地形を加工する(道路から離れるほど影響が消える)。
       * 路床 : 道路面(左右端の標高 + 横断勾配)より --bed-drop[m] だけ下げた高さにそろえる
                (道路ribbonと地形のZファイティング・地形の突き抜けを防ぐ)
       * 切土 : 地形が道路より高い側は、路肩(--shoulder)の外から --cut-slope の勾配で立ち上げ、
                元の地形に取り付く(地形が先に低くなる場合は何もしない)
       * 盛土 : 地形が道路より低い側は、--fill-slope の勾配で下げ、元の地形に取り付く
       * 橋・谷渡り(isBridge / isGully): 盛土は作らない(谷は残す)。地形が道路面より高いときだけ切り下げる。
                前後 --slope-blend[m] かけて通常部へ移行する
       * トンネル(isTunnel): 露天掘り。道路の左右に --tunnel-margin[m] の平らな底を取り、
                --tunnel-cut-slope の急な勾配で地形を切り抜く。前後 --slope-blend[m] で移行する
       * 影響範囲 --influence[m] の外は元の地形のまま(端は --fade[m] かけて滑らかに戻す)
       * 粗いLODは道路が地形に埋もれないよう、LODごとの clear[m] だけ路肩を広げた「溝」にする
  3. 高さを uint16 に量子化し、タイル(既定129x129サンプル、隣接タイルと1サンプル重複)で出力する。

LOD指定 (--lod 解像度[m]:道路からの範囲[m]:溝の余裕clear[m]、複数可)
  既定: 2:120:3  5:500:7.5  15:2000:22  60:6000:85
  clear は「道路端の外側に平らな路床を広げる幅」。格子の1.45倍(格子の対角の分)以上あれば、
  道路端のすぐ外の頂点が高くならず、補間された地形が道路面を突き抜けない。
  どのLODも「道路から範囲[m]以内」を隙間なく覆う(CDLOD等で距離に応じて使うLODを選べる)。

出力(--out)
  terrain_index.json  LODごとのタイル一覧(位置・最小最大標高・ファイル名)と読み取り方
  L0/ L1/ ...         タイル本体 (t_<tx>_<tz>.bin: uint16 little endian)
  terrain_qc.json     道路面より地形が高い箇所などの検査結果
  terrain_preview.png (--preview-range 指定時) 陰影図と断面図

タイルの読み方 (Babylon.js 座標: x=東, y=標高, z=北。原点は terrain_index.json の origin)
  const u16 = new Uint16Array(await (await fetch(url)).arrayBuffer());   // T x T, 行=z(南→北), 列=x(西→東)
  const y = zmin + u16[r * T + c] / 65535 * (zmax - zmin);               // 頂点 (x0 + c*res, y, z0 + r*res)

使い方
  python venusline_terrain.py --points output/venusline_points.csv \\
      --dem dem5a.tif --dem dem10b.tif --out terrain
  # 確認用の図 (道路の 13000〜14500 m 付近)
  python venusline_terrain.py ... --preview-range 13000,14500
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio
from pyproj import Transformer
from rasterio.windows import Window
from scipy.ndimage import (distance_transform_edt, gaussian_filter1d, map_coordinates,
                           maximum_filter1d)
from scipy.spatial import cKDTree

REQUIRED_COLS = ["distance", "e", "n", "x", "z", "roadHeight", "crossfall", "halfWidthL", "halfWidthR",
                 "leftE", "leftN", "rightE", "rightN", "leftY", "rightY", "isTunnel", "isBridge", "isGully"]
DEFAULT_LODS = ["2:120:3", "5:500:7.5", "15:2000:22", "60:6000:85"]


def log(msg: str) -> None:
    print(msg, flush=True)


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def mask_runs(d, mask, min_len=0.0, gap=3.0):
    idx = np.where(np.asarray(mask, bool))[0]
    if len(idx) == 0:
        return []
    runs, start, prev = [], idx[0], idx[0]
    for i in idx[1:]:
        if d[i] - d[prev] > gap:
            runs.append((float(d[start]), float(d[prev])))
            start = i
        prev = i
    runs.append((float(d[start]), float(d[prev])))
    return [r for r in runs if r[1] - r[0] >= min_len]


# ---------------------------------------------------------------------------
# 道路データ
# ---------------------------------------------------------------------------
class Road:
    pass


def load_road(a) -> Road:
    pts = Path(a.points)
    df = pd.read_csv(pts, encoding="utf-8-sig")
    miss = [c for c in REQUIRED_COLS if c not in df.columns]
    if miss:
        raise RuntimeError(f"{pts} に列がありません: {miss}\n"
                           " 道路ribbon対応版の venusline_pipeline.py で build し直してください。")
    meta_path = Path(a.ribbon_meta) if a.ribbon_meta else pts.with_name("venusline_ribbon.json")
    loop, crs = False, a.work_crs
    if meta_path.exists():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        loop = bool(meta.get("closed"))
        crs = (meta.get("origin") or {}).get("crs", crs)
    loop = loop or a.loop

    R = Road()
    R.loop, R.crs, R.n = loop, crs, len(df)
    R.d = df["distance"].to_numpy(float)
    R.E, R.N = df["e"].to_numpy(float), df["n"].to_numpy(float)
    R.origin_e = float(df["e"].iloc[0] - df["x"].iloc[0])
    R.origin_n = float(df["n"].iloc[0] - df["z"].iloc[0])
    R.h = df["roadHeight"].to_numpy(float)
    if not np.isfinite(R.h).all():
        raise RuntimeError("roadHeight が未確定の点があります。DEMを付けて venusline_pipeline.py を実行し直してください。")
    R.g = df["crossfall"].fillna(0.0).to_numpy(float)
    R.aL, R.aR = df["halfWidthL"].to_numpy(float), df["halfWidthR"].to_numpy(float)
    dl = np.column_stack([df["leftE"] - df["rightE"], df["leftN"] - df["rightN"]]).astype(float)
    ln = np.hypot(dl[:, 0], dl[:, 1])
    ln[ln < 1e-9] = 1.0
    R.nE, R.nN = dl[:, 0] / ln, dl[:, 1] / ln  # 左法線(右端->左端の向き)

    def flag(c):
        return df[c].astype(str).str.lower().isin(["true", "1"]).to_numpy()

    R.tunnel, R.bridge, R.gully = flag("isTunnel"), flag("isBridge"), flag("isGully")
    R.leftY, R.rightY = df["leftY"].to_numpy(float), df["rightY"].to_numpy(float)
    R.leftE, R.leftN = df["leftE"].to_numpy(float), df["leftN"].to_numpy(float)
    R.rightE, R.rightN = df["rightE"].to_numpy(float), df["rightN"].to_numpy(float)

    # 区間ごとの重み(橋・トンネルの前後を滑らかに移行する)
    spacing = float(np.median(np.diff(R.d)))
    r = max(int(round(a.slope_blend / spacing)), 1)
    mode = "wrap" if loop else "nearest"

    def soft(flags):
        dil = maximum_filter1d(flags.astype(float), size=2 * r + 1, mode=mode)
        return np.clip(gaussian_filter1d(dil, max(r / 2.0, 0.5), mode=mode), 0.0, 1.0)

    wt = soft(R.tunnel)
    wb = soft(R.bridge | R.gully)
    R.fill_w = 1.0 - wb
    R.margin = a.shoulder + (a.tunnel_margin - a.shoulder) * wt
    R.cut_slope = a.cut_slope + (a.tunnel_cut_slope - a.cut_slope) * wt
    R.tunnel_w = wt
    return R


class Block:
    def __init__(self, R: Road, i0: int, i1: int):
        self.i0, self.i1 = i0, i1
        xy = np.column_stack([R.E[i0:i1], R.N[i0:i1]])
        self.tree = cKDTree(xy)
        self.minE, self.maxE = xy[:, 0].min(), xy[:, 0].max()
        self.minN, self.maxN = xy[:, 1].min(), xy[:, 1].max()


def make_blocks(R: Road, length_m: float) -> list[Block]:
    step = max(int(round(length_m / float(np.median(np.diff(R.d))))), 8)
    return [Block(R, i, min(i + step, R.n)) for i in range(0, R.n, step)]


# ---------------------------------------------------------------------------
# DEM
# ---------------------------------------------------------------------------
class DemSampler:
    def __init__(self, paths, work_crs: str, order: int, vmin: float, vmax: float):
        self.items = []
        self.order, self.vmin, self.vmax = order, vmin, vmax
        for p in paths or []:
            p = Path(p)
            if not p.exists():
                raise FileNotFoundError(f"DEMが見つかりません: {p}")
            ds = rasterio.open(p)
            if ds.crs is None:
                raise RuntimeError(f"{p} にCRSがありません。")
            tr = None if ds.crs == rasterio.crs.CRS.from_string(work_crs) else \
                Transformer.from_crs(work_crs, ds.crs, always_xy=True)
            self.items.append((p, ds, tr))
        self.native = None  # 先頭DEMの格子間隔[m] (粗いLODの面積平均の分割数を決めるのに使う)
        if self.items:
            ds = self.items[0][1]
            if ds.crs.is_projected:
                self.native = float(abs(ds.transform.a))
            else:  # 緯度経度のDEM: 南北方向の画素の大きさ(度)をmに換算
                self.native = float(abs(ds.transform.e)) * 111320.0

    def _one(self, ds, tr, xs, ys):
        out = np.full(len(xs), np.nan)
        if tr is not None:
            xs, ys = tr.transform(xs, ys)
            xs, ys = np.asarray(xs, float), np.asarray(ys, float)
        inv = ~ds.transform
        cf = inv.a * xs + inv.b * ys + inv.c - 0.5  # 画素中心基準の列
        rf = inv.d * xs + inv.e * ys + inv.f - 0.5
        m = 3
        c_lo, c_hi = int(max(math.floor(np.nanmin(cf)) - m, 0)), int(min(math.ceil(np.nanmax(cf)) + m + 1, ds.width))
        r_lo, r_hi = int(max(math.floor(np.nanmin(rf)) - m, 0)), int(min(math.ceil(np.nanmax(rf)) + m + 1, ds.height))
        if c_hi - c_lo < 2 or r_hi - r_lo < 2:
            return out
        band = ds.read(1, window=Window(c_lo, r_lo, c_hi - c_lo, r_hi - r_lo), masked=True).astype("float64").filled(np.nan)
        band[(band < self.vmin) | (band > self.vmax)] = np.nan
        invalid = np.isnan(band)
        if invalid.all():
            return out
        if invalid.any():
            idx = distance_transform_edt(invalid, return_distances=False, return_indices=True)
            filled = band[tuple(idx)]
        else:
            filled = band
        cc, rr = cf - c_lo, rf - r_lo
        h, w = band.shape
        r0, c0 = np.floor(rr).astype(int), np.floor(cc).astype(int)
        ok = (r0 >= 0) & (r0 + 1 < h) & (c0 >= 0) & (c0 + 1 < w)
        r0c, c0c = np.clip(r0, 0, h - 2), np.clip(c0, 0, w - 2)
        ok &= ~(invalid[r0c, c0c] | invalid[r0c + 1, c0c] | invalid[r0c, c0c + 1] | invalid[r0c + 1, c0c + 1])
        if ok.any():
            vals = map_coordinates(filled, [rr[ok], cc[ok]], order=self.order, mode="nearest", prefilter=self.order > 1)
            out[np.where(ok)[0]] = vals
        return out

    def sample(self, xs, ys):
        h = np.full(len(xs), np.nan)
        for _, ds, tr in self.items:
            todo = np.isnan(h)
            if not todo.any():
                break
            h[todo] = self._one(ds, tr, xs[todo], ys[todo])
        return h


# ---------------------------------------------------------------------------
# 道路に合わせた地形加工
# ---------------------------------------------------------------------------
def carve_block(R: Road, blk: Block, cx, cy, zt, a, clear: float, infl: float):
    """ブロック(道路の一部)に対する加工後の高さを返す。戻り値: (セル番号, 加工後の高さ, 路床/路肩の内か)"""
    hw = max(float(R.aL.max()), float(R.aR.max()))
    rq = hw + max(float(R.margin.max()), clear) + infl + 2.0
    d, j = blk.tree.query(np.column_stack([cx, cy]), distance_upper_bound=rq)
    sel = np.where(np.isfinite(d))[0]
    if len(sel) == 0:
        return None
    cx, cy, zt = cx[sel], cy[sel], zt[sel]
    gj = blk.i0 + j[sel]
    N = R.n

    def cand(k):
        if R.loop:
            k0 = k % N
            valid = np.ones(len(k), bool)
        else:
            valid = (k >= 0) & (k <= N - 2)
            k0 = np.clip(k, 0, N - 2)
        k1 = (k0 + 1) % N
        ax_, ay_, bx_, by_ = R.E[k0], R.N[k0], R.E[k1], R.N[k1]
        dx, dy = bx_ - ax_, by_ - ay_
        L2 = np.maximum(dx * dx + dy * dy, 1e-12)
        lam = np.clip(((cx - ax_) * dx + (cy - ay_) * dy) / L2, 0.0, 1.0)
        fx, fy = ax_ + lam * dx, ay_ + lam * dy
        dist2 = np.where(valid, (cx - fx) ** 2 + (cy - fy) ** 2, np.inf)
        return k0, k1, lam, dist2

    A = cand(gj - 1)
    B = cand(gj)
    useB = B[3] <= A[3]
    k0 = np.where(useB, B[0], A[0])
    k1 = np.where(useB, B[1], A[1])
    lam = np.where(useB, B[2], A[2])

    def lerp(arr):
        return (1.0 - lam) * arr[k0] + lam * arr[k1]

    nE, nN = lerp(R.nE), lerp(R.nN)
    nl = np.maximum(np.hypot(nE, nN), 1e-9)
    nE, nN = nE / nl, nN / nl
    fx, fy = lerp(R.E), lerp(R.N)
    wx, wy = cx - fx, cy - fy
    t = wx * nE + wy * nN
    aL, aR = lerp(R.aL), lerp(R.aR)
    # 道路の端までの距離。足が線分の端に丸められた場合(カーブの外側や経路の端)も、実際の距離で測る
    u = np.maximum(np.hypot(wx, wy) - np.where(t >= 0, aL, aR), 0.0)
    t_c = np.clip(t, -aR, aL)
    he = lerp(R.h) + lerp(R.g) * t_c - a.bed_drop  # この位置の路床の高さ

    m_eff = np.maximum(lerp(R.margin), clear)
    up = np.maximum(u - m_eff, 0.0)
    hi = he + up * lerp(R.cut_slope)
    lo = he - up * a.fill_slope
    fw = lerp(R.fill_w)
    z1 = zt + fw * (np.maximum(zt, lo) - zt)
    zb = np.minimum(z1, hi)
    fade = max(a.fade, 1e-3)
    wgt = 1.0 - smoothstep((u - (infl - fade)) / fade)
    zf = zt + wgt * (zb - zt)
    return sel, zf, u <= m_eff, u


def process_tile(R, blocks, tree_c, dem, a, level, tx, tz, T):
    res, clear = level["res"], level["clear"]
    infl = max(a.influence, clear + a.fade + 5.0)
    S = (T - 1) * res
    xs = tx * S + np.arange(T) * res
    zs = tz * S + np.arange(T) * res
    X, Z = np.meshgrid(xs, zs)
    cx = (X + R.origin_e).ravel()
    cy = (Z + R.origin_n).ravel()

    # DEM(粗いLODは面積平均)
    k = 1
    if dem.native:
        k = int(np.clip(math.ceil(res / dem.native), 1, a.max_supersample))
    if k > 1:
        offs = ((np.arange(k) + 0.5) / k - 0.5) * res
        acc, cnt = np.zeros(len(cx)), np.zeros(len(cx))
        for ox in offs:
            for oy in offs:
                v = dem.sample(cx + ox, cy + oy)
                good = np.isfinite(v)
                acc[good] += v[good]
                cnt[good] += 1
        zt = np.where(cnt > 0, acc / np.maximum(cnt, 1), np.nan)
    else:
        zt = dem.sample(cx, cy)
    nan_mask = np.isnan(zt)
    nan_before = int(nan_mask.sum())
    if nan_before:  # DEMが無い所: 最寄りの道路面の高さで埋める(位置だけで決まるので、タイルの継ぎ目は一致する)
        _, near = tree_c.query(np.column_stack([cx[nan_mask], cy[nan_mask]]))
        zt = zt.copy()
        zt[nan_mask] = R.h[near]

    bed = np.full(len(zt), np.inf)
    bed_u = np.full(len(zt), np.inf)  # 路床の高さは「最寄りの道路」のものを採用する(近接する別の脚に引っ張られない)
    dpos = np.zeros(len(zt))
    dneg = np.zeros(len(zt))
    xmin, xmax, ymin, ymax = cx.min(), cx.max(), cy.min(), cy.max()
    hw = max(float(R.aL.max()), float(R.aR.max()))
    rq = hw + max(float(R.margin.max()), clear) + infl + 2.0
    touched = False
    for blk in blocks:
        if (blk.maxE + rq < xmin) or (blk.minE - rq > xmax) or (blk.maxN + rq < ymin) or (blk.minN - rq > ymax):
            continue
        m = (cx >= blk.minE - rq) & (cx <= blk.maxE + rq) & (cy >= blk.minN - rq) & (cy <= blk.maxN + rq)
        idx = np.where(m)[0]
        if len(idx) == 0:
            continue
        res_b = carve_block(R, blk, cx[idx], cy[idx], zt[idx], a, clear, infl)
        if res_b is None:
            continue
        sel, zf, inbed, u_b = res_b
        gi = idx[sel]
        delta = zf - zt[gi]
        dpos[gi] = np.maximum(dpos[gi], delta)
        dneg[gi] = np.minimum(dneg[gi], delta)
        if inbed.any():
            g2, z2, u2 = gi[inbed], zf[inbed], u_b[inbed]
            if res <= a.owner_max_res:  # 細かいLOD: 最寄りの道路の高さを採用
                better = u2 < bed_u[g2]
                bed[g2[better]] = z2[better]
                bed_u[g2[better]] = u2[better]
            else:  # 粗いLOD: 近接する道路のうち最も低い方にそろえる(どの道路も地形に埋もれさせない)
                bed[g2] = np.minimum(bed[g2], z2)
        touched = True
    z = zt + dpos + dneg
    z = np.where(np.isfinite(bed), bed, z)
    return z.reshape(T, T), nan_before, touched


# ---------------------------------------------------------------------------
# タイル一覧・書き出し
# ---------------------------------------------------------------------------
def parse_lod(spec: str):
    p = [float(v) for v in spec.split(":")]
    if len(p) != 3 or p[0] <= 0 or p[1] <= 0 or p[2] < 0:
        raise ValueError(f"--lod は 解像度:範囲:clear の形で指定してください: {spec}")
    return {"res": p[0], "radius": p[1], "clear": p[2]}


def tile_list(R, tree_c, level, T):
    S = (T - 1) * level["res"]
    x, z = R.E - R.origin_e, R.N - R.origin_n
    rad = level["radius"]
    tx0, tx1 = int(math.floor((x.min() - rad) / S)), int(math.floor((x.max() + rad) / S))
    tz0, tz1 = int(math.floor((z.min() - rad) / S)), int(math.floor((z.max() + rad) / S))
    tiles = []
    for tz in range(tz0, tz1 + 1):
        for tx in range(tx0, tx1 + 1):
            cxm, czm = (tx + 0.5) * S + R.origin_e, (tz + 0.5) * S + R.origin_n
            dist, _ = tree_c.query([cxm, czm])
            if dist <= rad + 0.7072 * S:
                tiles.append((tx, tz))
    return tiles


def sample_level(store, level, T, x, z):
    """書き出した(復号後の)タイルから、局所座標 (x, z) の高さを双一次補間で読む。無ければNaN。"""
    res = level["res"]
    S = (T - 1) * res
    out = np.full(len(x), np.nan)
    tx, tz = np.floor(x / S).astype(int), np.floor(z / S).astype(int)
    keys = np.unique(np.column_stack([tx, tz]), axis=0)
    for kx, kz in keys:
        arr = store.get((int(kx), int(kz)))
        if arr is None:
            continue
        m = (tx == kx) & (tz == kz)
        fx = (x[m] - kx * S) / res
        fz = (z[m] - kz * S) / res
        i = np.clip(np.floor(fx).astype(int), 0, T - 2)
        j = np.clip(np.floor(fz).astype(int), 0, T - 2)
        dx, dz = fx - i, fz - j
        out[m] = (arr[j, i] * (1 - dx) * (1 - dz) + arr[j, i + 1] * dx * (1 - dz)
                  + arr[j + 1, i] * (1 - dx) * dz + arr[j + 1, i + 1] * dx * dz)
    return out


def build_level(R, blocks, tree_c, dem, a, li, level, T, out_dir):
    res = level["res"]
    tiles = tile_list(R, tree_c, level, T)
    log(f"L{li}: 解像度 {res} m / 範囲 {level['radius']} m / clear {level['clear']} m / タイル {len(tiles)} 枚")
    ldir = out_dir / f"L{li}"
    ldir.mkdir(parents=True, exist_ok=True)
    S = (T - 1) * res
    store, entries, nan_total, carved = {}, [], 0, 0
    for n_done, (tx, tz) in enumerate(tiles, 1):
        z, nan_n, touched = process_tile(R, blocks, tree_c, dem, a, level, tx, tz, T)
        nan_total += nan_n
        carved += int(touched)
        zmin, zmax = float(z.min()), float(z.max())
        span = max(zmax - zmin, 1e-3)
        q = np.rint((z - zmin) / span * 65535.0).astype("<u2")
        name = f"L{li}/t_{tx}_{tz}.bin"
        q.tofile(out_dir / name)
        store[(tx, tz)] = (zmin + q.astype(np.float64) / 65535.0 * span).astype(np.float32)
        entries.append({"tx": tx, "tz": tz, "x0": tx * S, "z0": tz * S, "zmin": round(zmin, 4),
                        "zmax": round(zmax, 4), "file": name})
        if n_done % 50 == 0 or n_done == len(tiles):
            log(f"  L{li}: {n_done}/{len(tiles)}")
    info = {"level": li, "res": res, "tileSpan": S, "radius": level["radius"], "clear": level["clear"],
            "tileCount": len(entries), "tiles": entries}
    return info, store, {"nan_filled_samples": nan_total, "tiles_with_road_carving": carved}


def check_seams(store, T):
    worst = 0.0
    for (tx, tz), arr in store.items():
        e = store.get((tx + 1, tz))
        if e is not None:
            worst = max(worst, float(np.abs(arr[:, -1] - e[:, 0]).max()))
        n = store.get((tx, tz + 1))
        if n is not None:
            worst = max(worst, float(np.abs(arr[-1, :] - n[0, :]).max()))
    return worst


def qc_levels(R, levels_info, stores, a, T):
    """道路の中心・左右端の位置で、地形が道路面より高い(突き抜ける)箇所を調べる。"""
    x, z = R.E - R.origin_e, R.N - R.origin_n
    xl, zl = R.leftE - R.origin_e, R.leftN - R.origin_n
    xr, zr = R.rightE - R.origin_e, R.rightN - R.origin_n
    sel = np.arange(0, R.n, 3)
    res = []
    for info, store in zip(levels_info, stores):
        lev = {"res": info["res"]}
        rows = {}
        for name, (px, pz, py) in {"center": (x, z, R.h), "left": (xl, zl, R.leftY), "right": (xr, zr, R.rightY)}.items():
            ter = sample_level(store, lev, T, px[sel], pz[sel])
            rows[name] = ter - py[sel]
        diff = np.nanmax(np.vstack(list(rows.values())), axis=0)
        ds = R.d[sel]
        good = np.isfinite(diff)
        above = good & (diff > a.qc_tol)
        non_struct = ~(R.bridge | R.gully)[sel]
        trench = R.tunnel[sel]
        res.append({
            "level": info["level"], "res_m": info["res"],
            "points_checked": int(good.sum()), "points_without_tile": int((~good).sum()),
            "terrain_above_road_points": int(above.sum()),
            "terrain_above_road_max_m": float(np.nanmax(diff[above])) if above.any() else 0.0,
            "terrain_above_road_runs_m": [[round(lo, 1), round(hi, 1)] for lo, hi in mask_runs(ds, above)[:30]],
            "median_terrain_minus_road_m_non_structure": float(np.nanmedian(diff[good & non_struct])) if (good & non_struct).any() else None,
            "median_terrain_minus_road_m_tunnel": float(np.nanmedian(diff[good & trench])) if (good & trench).any() else None,
        })
    return res


def make_preview(R, levels_info, stores, a, T, path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    s0, s1 = (float(v) for v in a.preview_range.split(","))
    sel = np.where((R.d >= s0) & (R.d <= s1))[0]
    if len(sel) < 3:
        log("[注意] --preview-range に該当する点がありません。")
        return
    info, store = levels_info[0], stores[0]
    lev = {"res": info["res"]}
    x, z = R.E[sel] - R.origin_e, R.N[sel] - R.origin_n
    pad = 60.0
    gx = np.arange(x.min() - pad, x.max() + pad, info["res"])
    gz = np.arange(z.min() - pad, z.max() + pad, info["res"])
    GX, GZ = np.meshgrid(gx, gz)
    H = sample_level(store, lev, T, GX.ravel(), GZ.ravel()).reshape(GX.shape)
    gyy, gxx = np.gradient(H, info["res"])
    az, alt = math.radians(315), math.radians(45)
    slope = np.arctan(np.hypot(gxx, gyy))
    aspect = np.arctan2(gyy, -gxx)
    shade = np.sin(alt) * np.cos(slope) + np.cos(alt) * np.sin(slope) * np.cos(az - aspect)
    mids = [sel[0], sel[len(sel) // 2], sel[-1]]
    fig = plt.figure(figsize=(15, 9))
    ax = fig.add_axes([0.04, 0.38, 0.92, 0.58])
    ax.imshow(shade, extent=[gx[0], gx[-1], gz[0], gz[-1]], origin="lower", cmap="gray", vmin=0, vmax=1)
    ax.plot(R.leftE[sel] - R.origin_e, R.leftN[sel] - R.origin_n, "c-", lw=0.8)
    ax.plot(R.rightE[sel] - R.origin_e, R.rightN[sel] - R.origin_n, "m-", lw=0.8)
    tun = sel[R.tunnel[sel]]
    if len(tun):
        ax.plot(R.E[tun] - R.origin_e, R.N[tun] - R.origin_n, "r.", ms=2, label="tunnel")
    br = sel[(R.bridge | R.gully)[sel]]
    if len(br):
        ax.plot(R.E[br] - R.origin_e, R.N[br] - R.origin_n, "y.", ms=2, label="bridge/gully")
    ax.set_aspect("equal")
    ax.legend(loc="upper right")
    ax.set_title(f"hillshade L0 (res {info['res']} m)  distance {s0:.0f}-{s1:.0f} m  (cyan=left, magenta=right edge)")
    for k, i in enumerate(mids):
        axc = fig.add_axes([0.04 + k * 0.32, 0.05, 0.28, 0.27])
        off = np.arange(-40, 40.01, 0.5)
        px = R.E[i] - R.origin_e + off * R.nE[i]
        pz = R.N[i] - R.origin_n + off * R.nN[i]
        for li, (inf2, st2) in enumerate(zip(levels_info[:3], stores[:3])):
            hh = sample_level(st2, {"res": inf2["res"]}, T, px, pz)
            axc.plot(off, hh, lw=1.5 if li == 0 else 0.8, label=f"L{li}")
        axc.plot([R.aL[i], -R.aR[i]], [R.leftY[i], R.rightY[i]], "r-", lw=3, label="road")
        flag = "tunnel" if R.tunnel[i] else ("bridge/gully" if (R.bridge[i] or R.gully[i]) else "normal")
        axc.set_title(f"cross-section d={R.d[i]:.0f} m ({flag}), +x = left")
        axc.invert_xaxis()
        axc.legend(fontsize=7)
        axc.grid(alpha=0.3)
    fig.savefig(path, dpi=110)
    plt.close(fig)
    log(f"プレビュー: {path}")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--points", type=Path, required=True, help="venusline_pipeline.py の venusline_points.csv")
    p.add_argument("--ribbon-meta", type=Path, default=None, help="venusline_ribbon.json (省略時は points と同じ場所)")
    p.add_argument("--dem", action="append", required=True, help="標高GeoTIFF。複数指定時は先に書いたものを優先")
    p.add_argument("--out", type=Path, default=Path("terrain"))
    p.add_argument("--work-crs", default="EPSG:6676")
    p.add_argument("--loop", action="store_true", help="周回コース(通常は venusline_ribbon.json から自動判定)")
    p.add_argument("--lod", action="append", help="LOD指定 解像度[m]:道路からの範囲[m]:clear[m] (複数可)")
    p.add_argument("--tile-samples", type=int, default=129, help="タイル1辺のサンプル数(2^n + 1)")
    p.add_argument("--dem-order", type=int, choices=[1, 3], default=3, help="DEMの補間 1=双一次 3=3次(既定)")
    p.add_argument("--dem-valid-min", type=float, default=-200.0)
    p.add_argument("--dem-valid-max", type=float, default=4000.0)
    p.add_argument("--max-supersample", type=int, default=4, help="粗いLODの面積平均の分割数の上限(1辺あたり)")
    p.add_argument("--bed-drop", type=float, default=0.10, help="路床を道路面より下げる量[m]")
    p.add_argument("--shoulder", type=float, default=0.8, help="道路の左右端の外側の平らな路肩の幅[m]")
    p.add_argument("--cut-slope", type=float, default=1.0, help="切土の勾配(立ち上がり/水平。1.0=45度)")
    p.add_argument("--fill-slope", type=float, default=0.67, help="盛土の勾配(下がり/水平。0.67=1:1.5)")
    p.add_argument("--tunnel-margin", type=float, default=1.5, help="トンネル(露天掘り)の底の、道路端からの余白[m]")
    p.add_argument("--tunnel-cut-slope", type=float, default=4.0, help="トンネル露天掘りの壁の勾配(4.0=約76度)")
    p.add_argument("--slope-blend", type=float, default=20.0, help="橋・トンネルの前後で加工を移行する距離[m]")
    p.add_argument("--influence", type=float, default=30.0, help="加工の影響範囲(道路の端から)[m]")
    p.add_argument("--fade", type=float, default=10.0, help="影響範囲の端で元の地形に戻す距離[m]")
    p.add_argument("--owner-max-res", type=float, default=5.0,
                   help="この解像度[m]以下のLODでは、近接する道路の高さが違うとき最寄りの道路に合わせる。"
                        "それより粗いLODでは最も低い道路に合わせる(道路が地形に埋もれない代わりに、高い側の道路が浮く)")
    p.add_argument("--block-length", type=float, default=120.0, help="道路を分けて最寄り検索する長さ[m]")
    p.add_argument("--qc-tol", type=float, default=0.02, help="検査: 地形が道路面よりこの値[m]以上高いと報告")
    p.add_argument("--preview-range", default=None, help="確認図を作る距離範囲 'START,END'[m]")
    a = p.parse_args(argv)

    T = a.tile_samples
    levels = [parse_lod(s) for s in (a.lod or DEFAULT_LODS)]
    a.out.mkdir(parents=True, exist_ok=True)
    R = load_road(a)
    log(f"道路: {R.n} 点 / 全長 {R.d[-1]:.1f} m / {'周回' if R.loop else '片道'} / CRS {R.crs}")
    log(f"  トンネル {int(R.tunnel.sum())} 点 / 橋 {int(R.bridge.sum())} 点 / 谷渡り {int(R.gully.sum())} 点")
    tree_c = cKDTree(np.column_stack([R.E, R.N]))
    blocks = make_blocks(R, a.block_length)
    dem = DemSampler(a.dem, R.crs, a.dem_order, a.dem_valid_min, a.dem_valid_max)

    infos, stores, extra = [], [], []
    for li, level in enumerate(levels):
        info, store, ex = build_level(R, blocks, tree_c, dem, a, li, level, T, a.out)
        infos.append(info)
        stores.append(store)
        extra.append(ex)

    qc = {"levels": qc_levels(R, infos, stores, a, T)}
    for q, ex, st in zip(qc["levels"], extra, stores):
        q.update(ex)
        q["max_seam_mismatch_m"] = check_seams(st, T)
    index = {
        "crs": R.crs, "origin": {"e": R.origin_e, "n": R.origin_n},
        "axes": "Babylon.js(左手系): x=東, y=標高, z=北。頂点 = (x0 + c*res, y, z0 + r*res)",
        "tileSamples": T, "dtype": "uint16 little endian, row-major (行r=z: 南→北, 列c=x: 西→東)",
        "heightDecode": "y = zmin + value / 65535 * (zmax - zmin)",
        "tileSpanNote": "tileSpan = (tileSamples-1)*res。隣接タイルは端の1サンプルが重なる(量子化の差は最大 (zmax-zmin)/65535)",
        "roadClearance": {"bedDrop_m": a.bed_drop},
        "levels": infos,
    }
    (a.out / "terrain_index.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
    (a.out / "terrain_qc.json").write_text(json.dumps(qc, ensure_ascii=False, indent=2), encoding="utf-8")
    log("\n--- 検査 ---")
    for q in qc["levels"]:
        log(f"L{q['level']} (res {q['res_m']} m): 地形が道路面より高い点 {q['terrain_above_road_points']} / "
            f"{q['points_checked']}, 最大 {q['terrain_above_road_max_m']:.2f} m, "
            f"シーム差 {q['max_seam_mismatch_m']:.4f} m, DEM未取得の補完 {q['nan_filled_samples']} サンプル")
    filled = sum(q["nan_filled_samples"] for q in qc["levels"])
    if filled:
        log(f"[警告] DEMが無く道路面の高さで埋めたサンプルがあります(合計 {filled})。--lod の範囲を覆う DEM を --dem に追加してください"
            "(粗いLOD用には 10m/30m/90m 等の広域DEMを後ろに指定すると、取れない所だけ補われます)。")
    if a.preview_range:
        make_preview(R, infos, stores, a, T, a.out / "terrain_preview.png")
    log(f"\n出力先: {a.out}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"\n[エラー] {exc}", file=sys.stderr)
        raise
