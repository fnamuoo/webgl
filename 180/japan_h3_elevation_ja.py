#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""国土地理院DEM10BのPNGタイルから、日本のH3セルごとの標高統計を作成する。

標準的な処理手順:
  1. Natural Earthの国境GeoJSONをダウンロードする（キャッシュがなければ取得）。
  2. 日本の領域を選択し、解像度6のH3セルを生成する。
  3. 各セルの中心点と、中心から6頂点へ向かう線分の中点で標高をサンプリングする。
  4. 日本の陸域ポリゴン内にあるサンプル地点について、国土地理院DEM10BのPNGタイルを読み込み、
     RGB値から標高を復元して平均・最小・最大を計算する。
  5. Babylon.jsから読み込めるJSONファイルを出力する。

インストール:
    python -m pip install h3 shapely requests pillow

実行例:
    python japan_h3_elevation_ja.py

    python japan_h3_elevation_ja.py --resolution 7 --output japan_h3_res7_elevation.json

    ズームレベルを上げる場合
    ※注意点： ズーム11は東京付近で約62m/ピクセルです。全国の初期データ作成向けの設定です。
               ズーム14にすると取得タイル数が大幅に増えるため、全国一括処理では注意してください。
    python japan_h3_elevation_ja.py --tile-zoom 14 --workers 3

境界GeoJSONとダウンロード済みPNGタイルはディスクにキャッシュされるため、
2回目以降の実行では取得済みデータを再利用できる。

主なオプションは以下のとおりです。

| オプション     | デフォルト          | 用途           |
| -------------- | ------------------- | ------------ |
| `--resolution` | 6                   | H3解像度        |
| `--tile-zoom`  | 11                  | DEMタイルのズーム   |
| `--samples`    | 7                   | サンプル数（1または7） |
| `--workers`    | 4                   | 並列ダウンロード数    |
| `--output`     | 固定名              | JSON出力先      |
| `--cache-dir`  | `cache/gsi_dem_png` | タイル保存先       |

"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import logging
import math
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

try:
    import h3
    import requests
    from PIL import Image
    from shapely.geometry import Point, shape
    from shapely.ops import unary_union
    from shapely.prepared import prep
except ImportError as exc:  # 依存パッケージが不足している場合の処理
    missing = getattr(exc, "name", None) or str(exc)
    print(
        "必要なパッケージが見つかりません: " + missing + "\n"
        "次のコマンドで依存パッケージをインストールしてください:\n"
        "  python -m pip install h3 shapely requests pillow",
        file=sys.stderr,
    )
    raise SystemExit(2)


# Natural Earth由来の国境ポリゴン。
# フィーチャのプロパティには `name` と `ISO3166-1-Alpha-3` が含まれ、日本はISOコードJPNで選択する。
DEFAULT_BOUNDARY_URL = (
    "https://raw.githubusercontent.com/datasets/geo-countries/main/data/countries.geojson"
)

# 国土地理院DEM10BのPNGタイルURL。DEM10Bはズームレベル14まで提供されている。
GSI_TILE_URL = "https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png"
GSI_ATTRIBUTION = "標高タイル：国土地理院（DEM10B）"
NATURAL_EARTH_ATTRIBUTION = "国境ポリゴン：Natural Earth（geo-countries）"

TILE_SIZE = 256
WEB_MERCATOR_MAX_LAT = 85.0511287798066
USER_AGENT = "JapanH3Elevation/1.0 (Python; GSI DEM tile client)"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="国土地理院DEM10BのPNGタイルから、日本のH3セルごとの標高統計を作成します。"
    )
    parser.add_argument(
        "--geojson",
        type=Path,
        default=Path("cache/japan_country_boundary.geojson"),
        help=(
            "日本の境界GeoJSON。ファイルが存在しない場合はNatural Earthの国境GeoJSONをダウンロードし、"
            "日本の領域を抽出します。"
        ),
    )
    parser.add_argument(
        "--boundary-url",
        default=DEFAULT_BOUNDARY_URL,
        help="--geojsonで指定したファイルが存在しない場合に、世界の国境GeoJSONを取得するURL。",
    )
    parser.add_argument("--resolution", type=int, default=6, help="H3の解像度（既定値: 6）。")
    parser.add_argument(
        "--tile-zoom",
        type=int,
        default=11,
        help="国土地理院DEM10Bタイルのズームレベル（1～14、既定値: 11）。値を上げるほど細かくなり、取得タイル数も増えます。",
    )
    parser.add_argument(
        "--samples",
        choices=(1, 7),
        type=int,
        default=7,
        help="H3セルごとのサンプル数。1は中心点のみ、7は中心点と6頂点方向の中点（既定値: 7）。",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=4,
        help="標高タイルの最大同時ダウンロード数（既定値: 4）。",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("japan_h3_res6_elevation.json"),
        help="出力するJSONファイルのパス（既定値: japan_h3_res6_elevation.json）。",
    )
    parser.add_argument(
        "--cache-dir",
        type=Path,
        default=Path("cache/gsi_dem_png"),
        help="ダウンロードしたPNGタイルの保存先（既定値: cache/gsi_dem_png）。",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=30.0,
        help="HTTP通信のタイムアウト秒数（既定値: 30）。",
    )
    parser.add_argument(
        "--retries",
        type=int,
        default=3,
        help="ネットワークエラーやサーバーエラーが発生した場合の、タイルごとの再試行回数（既定値: 3）。",
    )
    parser.add_argument(
        "--log-level",
        choices=("DEBUG", "INFO", "WARNING", "ERROR"),
        default="INFO",
        help="ログ出力レベル（既定値: INFO）。",
    )
    return parser.parse_args()


def download_file(url: str, destination: Path, timeout: float) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp_path = destination.with_suffix(destination.suffix + ".part")
    logging.info("境界GeoJSONをダウンロード中: %s", url)
    response = requests.get(
        url,
        timeout=timeout,
        headers={"User-Agent": USER_AGENT},
    )
    response.raise_for_status()
    temp_path.write_bytes(response.content)
    temp_path.replace(destination)


def load_japan_geometry(
    geojson_path: Path,
    boundary_url: str,
    timeout: float,
):
    """GeoJSONファイルから日本のPolygon/MultiPolygonを読み込む。

    単一のFeature、またはPolygon/MultiPolygon形式のGeometryも受け付ける。
    FeatureCollectionの場合は、ISO-3コードJPNまたは名称Japanに一致するフィーチャを選択する。
    """
    if not geojson_path.exists():
        download_file(boundary_url, geojson_path, timeout)

    with geojson_path.open("r", encoding="utf-8") as file:
        data = json.load(file)

    geojson_type = data.get("type")
    if geojson_type == "FeatureCollection":
        features = data.get("features", [])
    elif geojson_type == "Feature":
        features = [data]
    elif geojson_type in ("Polygon", "MultiPolygon"):
        return shape(data)
    else:
        raise ValueError(f"未対応のGeoJSON形式です: {geojson_type!r}")

    selected = []
    for feature in features:
        properties = feature.get("properties") or {}
        iso = str(properties.get("ISO3166-1-Alpha-3", "")).upper()
        name = str(properties.get("name", "")).strip().casefold()
        admin = str(properties.get("ADMIN", "")).strip().casefold()
        if iso == "JPN" or name in {"japan", "日本"} or admin in {"japan", "日本"}:
            selected.append(shape(feature["geometry"]))

    # ユーザー指定のGeoJSONにフィーチャが1つだけ含まれている場合は、
    # プロパティ名がNatural Earthの形式でなくても、日本のみのデータとして扱う。
    if not selected and len(features) == 1:
        selected = [shape(features[0]["geometry"])]

    if not selected:
        names = [
            (feature.get("properties") or {}).get("name", "(unnamed)")
            for feature in features[:20]
        ]
        raise ValueError(
            "GeoJSON内から日本を特定できません。次のプロパティを想定しています: "
            "ISO3166-1-Alpha-3='JPN' or name='Japan'. "
            f"先頭フィーチャの名称: {names}"
        )

    geometry = unary_union(selected)
    if not geometry.is_valid:
        logging.warning("日本の境界ジオメトリが不正なため、buffer(0)で修復します。")
        geometry = geometry.buffer(0)
    if geometry.is_empty:
        raise ValueError("日本の境界ジオメトリが空です。")
    if geometry.geom_type not in ("Polygon", "MultiPolygon"):
        raise ValueError(f"Polygon/MultiPolygonを想定していますが、実際は {geometry.geom_type}.")

    return geometry


def latlon_to_tile_pixel(lat: float, lon: float, zoom: int) -> tuple[int, int, int, int]:
    """WGS84の緯度・経度をXYZタイル座標x/yとタイル内ピクセル座標px/pyに変換する。"""
    lat = max(-WEB_MERCATOR_MAX_LAT, min(WEB_MERCATOR_MAX_LAT, lat))
    # 経度を[-180, 180)の範囲に正規化する。
    lon = ((lon + 180.0) % 360.0) - 180.0

    n = 1 << zoom
    world_x = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    world_y = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n

    tile_x = max(0, min(n - 1, int(math.floor(world_x))))
    tile_y = max(0, min(n - 1, int(math.floor(world_y))))

    pixel_x = max(0, min(TILE_SIZE - 1, int((world_x - tile_x) * TILE_SIZE)))
    pixel_y = max(0, min(TILE_SIZE - 1, int((world_y - tile_y) * TILE_SIZE)))
    return tile_x, tile_y, pixel_x, pixel_y


def decode_gsi_elevation(red: int, green: int, blue: int) -> float | None:
    """国土地理院DEMのPNGピクセルのRGB値をメートル単位の標高に復号する。欠損値の場合はNoneを返す。"""
    value = (red << 16) + (green << 8) + blue
    if value == 0x800000:  # RGB=(128, 0, 0)は標高データの欠損値
        return None
    if value < 0x800000:
        return value * 0.01
    return (value - 0x1000000) * 0.01


def build_sample_points(cell: str, sample_count: int) -> tuple[float, float, list[tuple[float, float]], list[list[float]]]:
    """セル中心、標高サンプル地点、H3セル境界を[緯度, 経度]の順で返す。"""
    center_lat, center_lon = h3.cell_to_latlng(cell)
    boundary = h3.cell_to_boundary(cell)  # (緯度, 経度)のリスト
    boundary_json = [[float(lat), float(lon)] for lat, lon in boundary]

    if sample_count == 1:
        return center_lat, center_lon, [(center_lat, center_lon)], boundary_json

    points = [(center_lat, center_lon)]
    for vertex_lat, vertex_lon in boundary:
        # 日本は日付変更線をまたがないため、ここでは緯度・経度の単純な平均を中点として使用できる。
        points.append(
            ((center_lat + vertex_lat) / 2.0, (center_lon + vertex_lon) / 2.0)
        )
    return center_lat, center_lon, points, boundary_json


def tile_cache_path(cache_dir: Path, zoom: int, x: int, y: int) -> Path:
    return cache_dir / str(zoom) / str(x) / f"{y}.png"


def download_tile(
    tile_key: tuple[int, int, int],
    cache_dir: Path,
    timeout: float,
    retries: int,
) -> tuple[tuple[int, int, int], Path | None, str | None]:
    """タイルを1枚ダウンロードする。キャッシュ済みの場合は既存ファイルのパスを返す。"""
    zoom, x, y = tile_key
    destination = tile_cache_path(cache_dir, zoom, x, y)
    if destination.exists() and destination.stat().st_size > 0:
        return tile_key, destination, None

    destination.parent.mkdir(parents=True, exist_ok=True)
    url = GSI_TILE_URL.format(z=zoom, x=x, y=y)
    temp_path = destination.with_suffix(".png.part")
    headers = {"User-Agent": USER_AGENT}
    last_error: str | None = None

    for attempt in range(1, retries + 1):
        try:
            response = requests.get(url, timeout=timeout, headers=headers)
            if response.status_code == 404:
                return tile_key, None, "見つかりません（404）"
            response.raise_for_status()

            # 保存前に、レスポンスが読み取り可能な画像であることを確認する。
            from io import BytesIO

            with Image.open(BytesIO(response.content)) as image:
                image.verify()
            temp_path.write_bytes(response.content)
            temp_path.replace(destination)
            return tile_key, destination, None
        except Exception as exc:  # ネットワーク、HTTP、画像データのいずれかで発生したエラー
            last_error = f"{type(exc).__name__}: {exc}"
            if attempt < retries:
                time.sleep(min(2 ** (attempt - 1), 8))

    return tile_key, None, last_error or "不明なダウンロードエラー"


def main() -> int:
    args = parse_args()
    logging.basicConfig(
        level=getattr(logging, args.log_level),
        format="%(asctime)s %(levelname)s: %(message)s",
        datefmt="%H:%M:%S",
    )

    if not 0 <= args.resolution <= 15:
        logging.error("H3の解像度は0～15で指定してください。")
        return 2
    if not 1 <= args.tile_zoom <= 14:
        logging.error("DEM10Bのズームレベルは1～14で指定してください。")
        return 2
    if args.workers < 1:
        logging.error("--workersは1以上を指定してください。")
        return 2
    if args.retries < 1:
        logging.error("--retriesは1以上を指定してください。")
        return 2

    args.cache_dir.mkdir(parents=True, exist_ok=True)
    geometry = load_japan_geometry(args.geojson, args.boundary_url, args.timeout)
    prepared_geometry = prep(geometry)

    logging.info("H3セルを生成中: 解像度=%d", args.resolution)
    cells = sorted(h3.geo_to_cells(geometry, args.resolution))
    if not cells:
        logging.error("H3セルが生成されませんでした。入力した境界GeoJSONを確認してください。")
        return 1
    logging.info("%d個のH3セルを生成しました。", len(cells))

    # 各タイルは1回だけダウンロードする。同じタイル内にあるすべてのサンプル地点をタイル単位でまとめる。
    samples_by_tile: dict[tuple[int, int, int], list[tuple[str, int, int, int]]] = defaultdict(list)
    records: dict[str, dict[str, Any]] = {}

    for cell_number, cell in enumerate(cells, start=1):
        center_lat, center_lon, sample_points, boundary = build_sample_points(cell, args.samples)
        records[cell] = {
            "h3": cell,
            "lat": round(float(center_lat), 7),
            "lon": round(float(center_lon), 7),
            "boundary": [[round(lat, 7), round(lon, 7)] for lat, lon in boundary],
            "elevation": None,
            "minElevation": None,
            "maxElevation": None,
            "sampleCount": 0,
            "landSampleCount": 0,
        }

        land_sample_count = 0
        for lat, lon in sample_points:
            # 日本の陸域境界内にあるサンプル地点だけを集計対象にする。
            if not prepared_geometry.covers(Point(lon, lat)):
                continue
            land_sample_count += 1
            x, y, px, py = latlon_to_tile_pixel(lat, lon, args.tile_zoom)
            samples_by_tile[(args.tile_zoom, x, y)].append((cell, px, py))

        records[cell]["landSampleCount"] = land_sample_count

        if cell_number % 1000 == 0:
            logging.info("サンプル地点の準備: %d / %dセル", cell_number, len(cells))

    tile_keys = sorted(samples_by_tile)
    logging.info(
        "%d個の陸域サンプル地点を、%d枚のDEMタイルに整理しました。",
        sum(len(items) for items in samples_by_tile.values()),
        len(tile_keys),
    )

    # 同時ダウンロード数を制限してタイルを取得する。キャッシュ済みのタイルは取得を省略する。
    tile_paths: dict[tuple[int, int, int], Path | None] = {}
    download_errors: dict[tuple[int, int, int], str] = {}
    logging.info("DEMタイルを取得・確認中（同時実行数=%d）...", args.workers)
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
        futures = {
            executor.submit(
                download_tile,
                key,
                args.cache_dir,
                args.timeout,
                args.retries,
            ): key
            for key in tile_keys
        }
        completed = 0
        for future in concurrent.futures.as_completed(futures):
            key, path, error = future.result()
            tile_paths[key] = path
            if error:
                download_errors[key] = error
            completed += 1
            if completed % 100 == 0 or completed == len(tile_keys):
                logging.info("タイル確認数: %d / %d", completed, len(tile_keys))

    # 今回の処理で使用するピクセルだけを復号し、すべての画像をメモリに保持しない。
    heights_by_cell: dict[str, list[float]] = defaultdict(list)
    missing_tile_count = 0
    invalid_sample_count = 0

    for tile_number, key in enumerate(tile_keys, start=1):
        path = tile_paths.get(key)
        if path is None:
            missing_tile_count += 1
            continue

        try:
            with Image.open(path) as image:
                rgb = image.convert("RGB")
                if rgb.size != (TILE_SIZE, TILE_SIZE):
                    raise ValueError(f"予期しないタイルサイズです {rgb.size}; expected 256x256")
                pixels = rgb.load()
                for cell, px, py in samples_by_tile[key]:
                    elevation = decode_gsi_elevation(*pixels[px, py])
                    if elevation is None:
                        invalid_sample_count += 1
                    else:
                        heights_by_cell[cell].append(elevation)
        except Exception as exc:
            logging.warning("タイル%sを復号できませんでした: %s", key, exc)
            missing_tile_count += 1

        if tile_number % 500 == 0 or tile_number == len(tile_keys):
            logging.info("タイル復号数: %d / %d", tile_number, len(tile_keys))

    # 標高統計を集計する。平均・最小・最大はサンプルしたピクセルの値であり、
    # H3セル全域における実際の極値を保証するものではない。
    output_cells = []
    output_cells2 = []
    for cell in cells:
        values = heights_by_cell.get(cell, [])
        record = records[cell]
        if values:
            record["elevation"] = round(sum(values) / len(values), 2)
            record["minElevation"] = round(min(values), 2)
            record["maxElevation"] = round(max(values), 2)
            record["sampleCount"] = len(values)
        output_cells.append(record)

        record2 = {}
        for k in ("h3",):
            record2[k] = record[k]
        for [k1,k2] in (["NS", "lat"], ["EW", "lon"], ["H", "elevation"],):
            record2[k1] = record[k2]
        output_cells2.append(record2)

    output = {
        "metadata": {
            "schemaVersion": 1,
            "generatedAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "country": "Japan",
            "h3Resolution": args.resolution,
            "demDataset": "GSI DEM10B PNG",
            "demTileZoom": args.tile_zoom,
            "demTileUrlTemplate": GSI_TILE_URL,
            "sampleMethod": (
                "center" if args.samples == 1 else
                "center plus six midpoints between the center and each H3 vertex"
            ),
            "targetSamplesPerCell": args.samples,
            "coordinateOrder": "lat,lon",
            "elevationUnit": "m",
            "elevationStatistic": "unweighted arithmetic mean of valid sampled pixels",
            "boundarySource": "Natural Earth 10m Admin-0 country polygons via geo-countries",
            "attribution": [GSI_ATTRIBUTION, NATURAL_EARTH_ATTRIBUTION],
            "notes": [
                "H3 cells are selected by their center point being inside the Japan boundary.",
                "Sample points outside the Japan land polygon are excluded.",
                "minElevation/maxElevation are extrema among sampled points, not guaranteed cell-wide extrema.",
                "Cells with no valid DEM sample have null elevation statistics.",
                "DEM10B is a generalized elevation product; the chosen tile zoom affects pixel spacing.",
            ],
        },
        "cells": output_cells,
        "statistics": {
            "cellCount": len(output_cells),
            "cellsWithElevation": sum(1 for item in output_cells if item["sampleCount"] > 0),
            "cellsWithoutElevation": sum(1 for item in output_cells if item["sampleCount"] == 0),
            "uniqueTileCount": len(tile_keys),
            "missingTileCount": missing_tile_count,
            "downloadErrorCount": len(download_errors),
            "invalidNoDataSampleCount": invalid_sample_count,
            #"elev_max": max([x["elevation"] for x in output_cells]),
            #"maxElev_max": max([x["maxElevation"] for x in output_cells]),
            "elev_max": max((x["elevation"] for x in output_cells if x.get("elevation") is not None),default=None),
            "maxElev_max": max((x["maxElevation"] for x in output_cells if x.get("maxElevation") is not None),default=None),

        },
    }

    output2 = {
        "cells": output_cells2,
    }

    # args.output.parent.mkdir(parents=True, exist_ok=True)
    # temp_output = args.output.with_suffix(args.output.suffix + ".part")
    # with temp_output.open("w", encoding="utf-8") as file:
    #     json.dump(output, file, ensure_ascii=False, separators=(",", ":"))
    # temp_output.replace(args.output + ".org")
    temp_output = args.output.with_suffix(args.output.suffix + ".part")
    with temp_output.open("w", encoding="utf-8") as file:
        json.dump(output2, file, ensure_ascii=False, separators=(",", ":"))
    temp_output.replace(args.output)

    logging.info("JSONを書き出しました: %s", args.output.resolve())
    logging.info(
        "完了: セル数=%d、標高あり=%d、欠損タイル=%d、無効サンプル=%d, 標高max=%f, 標高max2=%f",
        len(output_cells),
        output["statistics"]["cellsWithElevation"],
        missing_tile_count,
        invalid_sample_count,
        output["statistics"]["elev_max"],
        output["statistics"]["maxElev_max"],
    )
    if download_errors:
        logging.warning("%d枚のタイルを取得できなかったか、利用できませんでした。", len(download_errors))
        # ログが長くなりすぎないよう、失敗例は一部だけ表示する。
        for key, error in list(download_errors.items())[:10]:
            logging.warning("  タイル%s: %s", key, error)

    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        logging.error("ユーザーによって中断されました。")
        raise SystemExit(130)
