#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""国土地理院の標高タイル(PNG)をダウンロードし、標高GeoTIFF(EPSG:3857)を作る。

基盤地図情報のDEM(JPGIS GML)をGeoTIFFに変換する代わりに、標高タイルを使う簡易手段です。
  --source dem5a  : DEM5A(航空レーザ由来, 優先)       ズームレベル15
  --source dem5b  : DEM5B(写真測量由来)                ズームレベル15
  --source dem10b : 全国シームレスの10mメッシュ由来    ズームレベル14

PNGの標高は GSI仕様 X = 65536R + 256G + B、 X<2^23 なら h=0.01X、X=2^23 は欠測、
X>2^23 なら h=0.01(X-2^24) で復元します。

注意
  * タイルの配信URL・提供範囲・利用条件は国土地理院のサイトで確認してください(下のURL_TEMPLATESを編集可)。
  * DEM5Aが無い範囲は404になり、その部分はNoDataになります。
    venusline_pipeline_v2.py の --dem を複数指定(--dem dem5a.tif --dem dem5b.tif --dem dem10b.tif)すると
    優先順に穴埋めされます。タイル境界・測量地区境界で段差が出ることがあります。
  * 標高の基準は取得時点のタイルに依存します(2025年4月以降の標高改定の影響)。版の混在に注意。

使い方
  python fetch_gsi_dem.py --route-gpkg venus_roads.gpkg --source dem5a --out dem5a.tif
  python fetch_gsi_dem.py --bbox 138.15 36.05 138.35 36.20 --source dem10b --out dem10b.tif
"""
from __future__ import annotations

import argparse
import io
import math
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
import os

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_origin

URL_TEMPLATES = {
    "dem5a": ("https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/{z}/{x}/{y}.png", 15),
    "dem5b": ("https://cyberjapandata.gsi.go.jp/xyz/dem5b_png/{z}/{x}/{y}.png", 15),
    "dem10b": ("https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png", 14),
}
NODATA = -9999.0
ORIGIN = 20037508.342789244  # Webメルカトルの原点[m]
TILE = 256


def lonlat_to_tile(lon: float, lat: float, z: int) -> tuple[int, int]:
    n = 2 ** z
    x = int(math.floor((lon + 180.0) / 360.0 * n))
    lat_r = math.radians(lat)
    y = int(math.floor((1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n))
    return min(max(x, 0), n - 1), min(max(y, 0), n - 1)


def decode_dem_png(data: bytes) -> np.ndarray:
    """標高PNG -> float32配列(欠測はNaN)。"""
    rgb = np.asarray(Image.open(io.BytesIO(data)).convert("RGB"), dtype=np.int64)
    x = rgb[..., 0] * 65536 + rgb[..., 1] * 256 + rgb[..., 2]
    h = np.where(x < 2 ** 23, x * 0.01, (x - 2 ** 24) * 0.01).astype("float32")
    h[x == 2 ** 23] = np.nan
    return h


def fetch_tile(url: str, cache_file: Path, delay: float, retries: int = 3) -> bytes | None:
    if cache_file.exists():
        return cache_file.read_bytes()
    req = urllib.request.Request(url, headers={"User-Agent": "venusline-dem-fetch/1.0"})
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                data = res.read()
            cache_file.parent.mkdir(parents=True, exist_ok=True)
            cache_file.write_bytes(data)
            time.sleep(delay)
            return data
        except urllib.error.HTTPError as exc:
            if exc.code in (403, 404):
                return None  # 範囲外(未整備)
            err = exc
        except (urllib.error.URLError, TimeoutError) as exc:
            err = exc
        time.sleep(1.5 * (attempt + 1))
    print(f"[警告] 取得失敗: {url} ({err})", file=sys.stderr)
    return None


def bbox_from_gpkg(path: Path, layer: str | None, margin_deg: float):
    import geopandas as gpd
    gdf = gpd.read_file(path, layer=layer) if layer else gpd.read_file(path)
    if gdf.crs is None:
        raise RuntimeError("道路データにCRSがありません。")
    minx, miny, maxx, maxy = gdf.to_crs("EPSG:4326").total_bounds
    return minx - margin_deg, miny - margin_deg, maxx + margin_deg, maxy + margin_deg


def build_geotiff(bbox, source: str, out: Path, cache: Path, delay: float, zoom: int | None, force: int | 0) -> dict:
    template, default_zoom = URL_TEMPLATES[source]
    z = zoom or default_zoom
    lon_min, lat_min, lon_max, lat_max = bbox
    x0, y1 = lonlat_to_tile(lon_min, lat_min, z)  # 南西
    x1, y0 = lonlat_to_tile(lon_max, lat_max, z)  # 北東
    nx, ny = x1 - x0 + 1, y1 - y0 + 1
    print(f"{source}: z={z}, タイル {nx} x {ny} = {nx * ny} 枚")
    if nx * ny > 4000:
        raise SystemExit("タイル数が多すぎます(4000枚超)。範囲を絞ってください。")
    mosaic = np.full((ny * TILE, nx * TILE), np.nan, dtype="float32")
    got = missing = 0
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            url = template.format(z=z, x=tx, y=ty)
            cache_file: Path = cache / source / str(z) / str(tx) / f"{ty}.png"
            if not force and os.path.exists(cache_file):
                got += 1
                continue
            data = fetch_tile(url, cache_file, delay)
            if data is None:
                missing += 1
                continue
            r, c = (ty - y0) * TILE, (tx - x0) * TILE
            mosaic[r:r + TILE, c:c + TILE] = decode_dem_png(data)
            got += 1
    if got == 0:
        raise SystemExit("取得できたタイルがありません。--source・範囲・ネットワークを確認してください。")
    size = 2 * ORIGIN / (2 ** z * TILE)  # 画素サイズ[m] (Webメルカトル座標上)
    transform = from_origin(-ORIGIN + x0 * TILE * size, ORIGIN - y0 * TILE * size, size, size)
    arr = np.where(np.isnan(mosaic), NODATA, mosaic).astype("float32")
    out.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(out, "w", driver="GTiff", height=arr.shape[0], width=arr.shape[1], count=1,
                       dtype="float32", crs="EPSG:3857", transform=transform, nodata=NODATA,
                       compress="deflate", tiled=True, blockxsize=256, blockysize=256) as ds:
        ds.write(arr, 1)
    valid = float(np.isfinite(mosaic).mean())
    print(f"出力: {out}  取得 {got} 枚 / 未整備(404等) {missing} 枚 / 有効画素 {valid:.1%}")
    return {"tiles_ok": got, "tiles_missing": missing, "valid_ratio": valid, "pixel_size_m": size}


def main(argv=None) -> dict:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--bbox", nargs=4, type=float, metavar=("LON_MIN", "LAT_MIN", "LON_MAX", "LAT_MAX"))
    g.add_argument("--route-gpkg", type=Path, help="道路GeoPackageの範囲(+余白)を対象にする")
    p.add_argument("--layer", default=None)
    p.add_argument("--margin-deg", type=float, default=0.01, help="--route-gpkg 時の余白[度]")
    p.add_argument("--source", choices=list(URL_TEMPLATES), default="dem5a")
    p.add_argument("--zoom", type=int, default=None)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--cache", type=Path, default=Path("tile_cache"))
    p.add_argument("--delay", type=float, default=0.1, help="ダウンロード間隔[秒]")
    p.add_argument("--force", type=int, default=0, help="強制再取得(defaltで OFF")
    a = p.parse_args(argv)
    bbox = tuple(a.bbox) if a.bbox else bbox_from_gpkg(a.route_gpkg, a.layer, a.margin_deg)
    return build_geotiff(bbox, a.source, a.out, a.cache, a.delay, a.zoom, a.force)


if __name__ == "__main__":
    main()
