#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""ビーナスライン道路中心線 -> 順序付き座標列 -> 標高付与 -> 道路ribbon(左右端)出力
(v5: 弧長1.5m等間隔 + 道路ribbon。v4 の縦断平滑化・横断DEMサンプリングを含む)

サブコマンド
  diagnose : 道路ネットワークを診断し、始点・終点(または周回路)の候補とT字接続候補を出力する
  build    : 走行順序を復元し、等間隔の地点列に標高を付与して出力する
             * 片道コース(既定): 始点から終点までの開いた経路
             * 周回コース(--loop): 始点に戻る閉じた経路

v5 の追加(走行ゲーム用: 等間隔の地点列 + 道路ribbon)
  * 地点間隔の既定を 1.5 m に変更(--interval)。平面座標の平滑化(--smooth-xy-sigma)の既定を 3 m に変更。
    元の道路ラインの頂点(約5m間隔)を線形補間すると頂点に折れが残るため、軽く平滑化してから使う。
    標高の平滑化・縦断平滑化・勾配・曲率はすべて「メートル」基準なので、間隔を変えても意味は変わらない。
  * 道路ribbon: 道幅を考慮した左右の道路端の座標を出力する(Babylon.js側で計算しなくてよい)。
      leftX/leftY/leftZ, rightX/rightY/rightZ (x=東, y=標高, z=北)  ... 進行方向に向かって左/右
      venusline_points.csv / .json に列として入るほか、venusline_ribbon.bin (Float32) と
      venusline_ribbon.json (配置・原点・使い方) にも出力する。
      ribbon_check.gpkg (左右端と中心線、問題箇所) をQGISで開くと形状を確認できる。
  * 道幅(--road-width 既定 7.0 m)。区間ごとに変えるには --width-profile widths.csv:
        s_start,s_end,width,blend      # s は distance[m]。blend は前後の滑らかな移行区間[m](省略時 --width-blend)
        12000,12300,9.0,30
    位置を探すには venusline_markers.csv(500mごとの距離標と、橋・トンネル・谷渡りの始終点)を使う。
    --width-source class で国土数値情報の幅員区分の代表値(WIDTH_NOMINAL_M)を使うこともできる。
  * 急カーブ・ヘアピンの補正: 内側の端のオフセットを「曲率半径 x --edge-inner-ratio」までに制限し、
    折り返し(道路の重なり)を防ぐ。--hairpin-mode shift(既定)は内側が狭まった分を外側に足して総幅を保つ
    (ribbonの中心が外側へずれる)。narrow は左右対称に狭める。補正は前後に滑らかに広げる。
    補正後に、左右端の折り返しと離れた区間どうしの道路の重なりを検査し、qc_report.json と
    ribbon_check.gpkg(issues)に出す。
  * 横断勾配: 既定は左右端とも中心線と同じ標高(横断勾配なし)。--superelevation-max 0.06 のように
    指定すると、カーブの内側を低く・外側を高くする片勾配を付ける(ベストエフォート。
    曲率半径 --superelevation-full-radius[m] 以下で最大値、直線で0、--superelevation-sigma[m] で滑らかに移行)。
  * トンネル区間は isTunnel(道路データの状態=3)、橋は isBridge、谷渡り(DEMを無視した区間)は isGully
    のフラグを出力する。地形タイルの作成時に、トンネル区間は左右端+余白を露天掘りで切り抜き、
    橋・谷渡り区間は地形を道路に合わせて掘り込まない、といった使い分けができる。
    参考: トンネル登録がないのにDEMが道路面より大きく高い区間(深い切土など)を qc_report.json の
    tunnel_hint_runs_m に出す。ただし縦断はDEMに追従するため、未登録トンネルの検出はあまり期待できない(目安)。

v4 の追加(縦断線形の平滑化・DEMの横断サンプリング)
  * 縦断平滑化(既定で有効 --vprofile smooth): DEM標高への当てはめと「縦断曲率の変化率の小ささ」を
    最適化して roadHeight を作る。Huber損失でDEMの外れ値に強く、勾配・縦断曲率の上限を制約にする。
    DEMが道路より大きく凹む区間(谷渡りの橋・盛土)は自動検出してDEMを無視し、前後の形状でつなぐ。
      --vp-method l2 : 曲率が連続的に変わる滑らかな縦断(既定・クロソイド的)
      --vp-method l1 : 直線 + 一定曲率(放物線)の連なり(縦断曲線に近い形)
      --vp-lc 150    : 滑らかさ(遮断波長の目安[m])。大きいほど滑らか(DEMから離れる)
      --vp-free-range START,END : DEMを無視する距離範囲[m](複数可)
    --vprofile v3 で従来(v3)の局所線形回帰による標高に戻せる。
  * 出力に vcurvature(縦断曲率 [1/m] = d(grade)/d(distance))を追加。grade は標高から求めた勾配。
  * sample_dems の横断サンプリング: 中心線の左右(法線方向)にもDEMを取り、まとめて標高とする。
      --dem-offsets -4,-2,0,2,4 : 中心線からの横方向のずれ[m](左が正)
      --dem-combine center|median|snap
         center: 中心線だけ(v3と同じ・既定)
         median: 各オフセットの中央値
         snap  : 一度作った縦断線形に最も近いオフセットのDEM値を採用(道路ラインの横ずれの補正)

v3 の追加(周回コース対応)
  * --loop       : 周回コースとして1周する経路を作る
  * 周回路の自動検出: 行き止まりの枝を取り除いた残り(2-core)が1本の輪なら、自動で周回路と判定
  * --direction  : 周回方向(cw=時計回り / ccw=反時計回り / auto)
  * --via        : 分岐が多い路網では、通る順に経由点を指定して周回路を決める
  * --start-at   : スタート/ゴールラインを道路の途中(ノード以外)に置く場合の位置
  * 継ぎ目(始点=終点)の処理: 標高の平滑化・勾配・進行方向・曲率を周期的に計算し、
    継ぎ目をまたぐ橋・トンネルも補間する。終点の重複点は出力しない(closed=true)
  * diagnose の loop_candidates: 周回路の候補(長さ、単純な輪か、始点候補)

片道コース(--loop なし)の動作は v2 と同じです。

使い方の例
  # 診断(loop_candidates を確認)
  python venusline_pipeline.py diagnose --gpkg circuit.gpkg --split-tjunctions
  # 周回(行き止まりの枝があっても、輪が1本なら自動)
  python venusline_pipeline.py build --gpkg circuit.gpkg --loop --start 138.2,36.1 \
      --direction cw --dem dem5a.tif --dem dem10b.tif
  # 分岐のある路網: 通る順に経由点を指定(方向は経由点の順で決まる)
  python venusline_pipeline.py build --gpkg circuit.gpkg --loop --start 138.2,36.1 \
      --via 138.21,36.11 --via 138.19,36.12 --dem dem5a.tif

----------
pip install cvxpy   # 推奨。無くても l2 の簡易版で動く(l1 と制約には必要)

# 基本(縦断平滑化が自動で効く)
python venusline_pipeline.py build --gpkg circuit.gpkg --auto --dem dem5a.tif --dem dem10b.tif --out output

# もっと滑らかに/直線+放物線型に
python venusline_pipeline.py build ... --vp-lc 250
python venusline_pipeline.py build ... --vp-method l1

# 道路ラインの横ずれが大きいとき
python venusline_pipeline.py build ... --dem-combine snap --dem-offsets=-6,-3,0,3,6

# 谷渡りを手動指定 / 従来(v3)の標高に戻す
python venusline_pipeline.py build ... --vp-free-range 150,200 --vp-free-range 865,895
python venusline_pipeline.py build ... --vprofile v3
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import geopandas as gpd
import networkx as nx
import numpy as np
import pandas as pd
import rasterio
from pyproj import Transformer
from rasterio.windows import Window
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point
from shapely.ops import substring
from shapely.strtree import STRtree
import warnings
import scipy.sparse as sp
import scipy.sparse.linalg as spla
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d, maximum_filter1d

try:  # 縦断平滑化の制約付き最適化に使う(無くてもl2の簡易版で動く)
    import cvxpy as cp
except ImportError:
    cp = None

STATE_NAMES = {
    1: "normal", 2: "bridge", 3: "tunnel", 4: "snow_shed",
    5: "under_construction", 6: "other", 7: "unknown",
}
# 幅員区分(N13_006)の代表幅員[m]。区分の範囲内の「仮の代表値」なので必要に応じて変更する。
WIDTH_NOMINAL_M = {1: 2.5, 2: 4.5, 3: 7.0, 4: 15.0, 5: 20.0}


# ---------------------------------------------------------------------------
# 基本ユーティリティ
# ---------------------------------------------------------------------------
class UnionFind:
    def __init__(self, n: int):
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def as_int(value: Any) -> int | None:
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
        return int(float(value))
    except (TypeError, ValueError):
        return None


def parse_lonlat(text: str) -> tuple[float, float]:
    lon, lat = text.split(",")
    return float(lon), float(lat)


def log(msg: str) -> None:
    print(msg, flush=True)


def clean_json(obj):
    """NaN/inf を None にして JSON 化可能にする。"""
    if isinstance(obj, dict):
        return {k: clean_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean_json(v) for v in obj]
    if isinstance(obj, (np.floating, float)):
        v = float(obj)
        return v if math.isfinite(v) else None
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    return obj


# ---------------------------------------------------------------------------
# 道路データの読み込み・T字接続
# ---------------------------------------------------------------------------
def load_segments(a) -> list[dict]:
    roads = gpd.read_file(a.gpkg, layer=a.layer) if a.layer else gpd.read_file(a.gpkg)
    if roads.crs is None:
        raise RuntimeError("道路データにCRSがありません。QGISでCRSを設定して再出力してください。")
    roads = roads[roads.geometry.notna() & ~roads.geometry.is_empty].to_crs(a.work_crs)
    log(f"道路Feature数: {len(roads)} / CRS: {roads.crs}")

    keep_types = {int(v) for v in a.type_keep.split(",") if v.strip()} if a.type_keep else set()
    if keep_types and a.f_type not in roads.columns:
        log(f"[警告] 種別フィールド {a.f_type} がないため、種別による絞り込みをスキップします。")
        keep_types = set()

    segments: list[dict] = []
    dropped = 0
    for idx, row in roads.iterrows():
        t = as_int(row[a.f_type]) if a.f_type in roads.columns else None
        if keep_types and t is not None and t not in keep_types:
            dropped += 1
            continue
        geom = row.geometry
        if geom.geom_type == "LineString":
            parts = [geom]
        elif geom.geom_type == "MultiLineString":
            parts = [p for p in geom.geoms if not p.is_empty]
        else:
            log(f"[警告] LineString以外をスキップ: {geom.geom_type}")
            continue
        for k, part in enumerate(parts):
            coords = [(float(c[0]), float(c[1])) for c in part.coords]
            if len(coords) < 2:
                continue
            segments.append({
                "feature_index": str(idx), "part_index": k, "coords": coords,
                "state": as_int(row[a.f_state]) if a.f_state in roads.columns else None,
                "level": as_int(row[a.f_level]) if a.f_level in roads.columns else None,
                "width": as_int(row[a.f_width]) if a.f_width in roads.columns else None,
            })
    if dropped:
        log(f"種別フィルタ({a.f_type} in {sorted(keep_types)})で除外: {dropped} 件")
    if not segments:
        raise RuntimeError("有効な道路LineStringがありません。")
    return segments


def cluster_endpoints(points: np.ndarray, tol: float) -> UnionFind:
    uf = UnionFind(len(points))
    if tol > 0 and len(points) > 1:
        for i, j in cKDTree(points).query_pairs(r=tol):
            uf.union(i, j)
    return uf


def find_tjunctions(segments: list[dict], a) -> list[dict]:
    """行き止まり端点(次数1)が、別ラインの途中の近傍にある箇所を探す。"""
    ends = np.array([c for s in segments for c in (s["coords"][0], s["coords"][-1])])
    uf = cluster_endpoints(ends, a.snap_tol)
    size = Counter(uf.find(i) for i in range(len(ends)))
    lines = [LineString(s["coords"]) for s in segments]
    tree = STRtree(lines)
    found = []
    for sid, seg in enumerate(segments):
        for end in (0, 1):
            k = 2 * sid + end
            if size[uf.find(k)] != 1:
                continue
            p = Point(ends[k])
            best = None
            for j in tree.query(p.buffer(a.tjunction_tol)):
                j = int(j)
                if j == sid:
                    continue
                pos = lines[j].project(p)
                dist = lines[j].interpolate(pos).distance(p)
                if dist <= a.tjunction_tol and (best is None or dist < best[2]):
                    best = (j, pos, dist)
            if best is None:
                continue
            j, pos, dist = best
            interior = a.snap_tol < pos < lines[j].length - a.snap_tol
            found.append({
                "seg": sid, "end": end, "target": j, "pos": float(pos), "dist": float(dist),
                "kind": "T" if interior else "end_gap",
                "x": float(ends[k][0]), "y": float(ends[k][1]),
                "level_seg": seg["level"], "level_target": segments[j]["level"],
                "state_seg": seg["state"], "state_target": segments[j]["state"],
            })
    return found


def apply_tjunction_splits(segments: list[dict], cands: list[dict]) -> list[dict]:
    """T字接続候補で対象ラインを分割し、行き止まり端点を分割点へ移動する。"""
    by_target: dict[int, list[dict]] = defaultdict(list)
    for c in cands:
        if c["kind"] == "T":
            by_target[c["target"]].append(c)
    if not by_target:
        return segments

    orig_lines = [LineString(s["coords"]) for s in segments]
    new_segments: list[dict] = []
    first_last: dict[int, tuple[int, int]] = {}
    for sid, seg in enumerate(segments):
        line = orig_lines[sid]
        cuts = sorted(c["pos"] for c in by_target.get(sid, []))
        merged: list[float] = []
        for c in cuts:  # 近接する分割位置は1つにまとめる
            if not merged or c - merged[-1] > 0.5:
                merged.append(c)
        bounds = [0.0] + merged + [line.length]
        start_index = len(new_segments)
        for lo, hi in zip(bounds[:-1], bounds[1:]):
            piece = substring(line, lo, hi) if (merged and hi > lo) else line
            new_segments.append({**seg, "coords": [(float(x), float(y)) for x, y in piece.coords[:]]})
        first_last[sid] = (start_index, len(new_segments) - 1)

    for c in cands:
        if c["kind"] != "T":
            continue
        q = orig_lines[c["target"]].interpolate(c["pos"])
        first, last = first_last[c["seg"]]
        tgt = first if c["end"] == 0 else last
        coords = new_segments[tgt]["coords"]
        if c["end"] == 0:
            coords[0] = (float(q.x), float(q.y))
        else:
            coords[-1] = (float(q.x), float(q.y))
    return new_segments


# ---------------------------------------------------------------------------
# ネットワーク構築・診断
# ---------------------------------------------------------------------------
def build_graph(segments: list[dict], a):
    ends = np.array([c for s in segments for c in (s["coords"][0], s["coords"][-1])], float)
    uf = cluster_endpoints(ends, a.snap_tol)
    groups: dict[int, list[int]] = {}
    for i in range(len(ends)):
        groups.setdefault(uf.find(i), []).append(i)
    roots = sorted(groups, key=lambda r: min(groups[r]))
    root_to_node = {r: n for n, r in enumerate(roots)}
    node_xy = {root_to_node[r]: ends[m].mean(axis=0) for r, m in groups.items()}
    G = nx.MultiGraph()
    for n, xy in node_xy.items():
        G.add_node(n, x=float(xy[0]), y=float(xy[1]))
    for sid, seg in enumerate(segments):
        na = root_to_node[uf.find(2 * sid)]
        nb = root_to_node[uf.find(2 * sid + 1)]
        coords = list(seg["coords"])
        coords[0] = tuple(node_xy[na])
        coords[-1] = tuple(node_xy[nb])
        length = float(LineString(coords).length)
        if length <= 0:
            continue
        G.add_edge(na, nb, key=sid, length=length, coords=coords, node_a=na, node_b=nb,
                   seg_id=sid, feature_index=seg["feature_index"], state=seg["state"],
                   level=seg["level"], width=seg["width"])
    return G, node_xy


def component_length(G, comp) -> float:
    return sum(d["length"] for _, _, d in G.subgraph(comp).edges(data=True))


def suggest_endpoints(G):
    """最長の連結成分で、ダブルスイープにより最も離れた2ノード(始点・終点候補)を返す。"""
    comp = max(nx.connected_components(G), key=lambda c: component_length(G, c))
    H = G.subgraph(comp)
    n0 = next(iter(comp))
    d0 = nx.single_source_dijkstra_path_length(H, n0, weight="length")
    n1 = max(d0, key=d0.get)
    d1 = nx.single_source_dijkstra_path_length(H, n1, weight="length")
    n2 = max(d1, key=d1.get)
    return n1, n2, float(d1[n2])


# ---------------------------------------------------------------------------
# 周回路の検出・経路作成
# ---------------------------------------------------------------------------
def prune_core(G):
    """次数1以下のノードを繰り返し取り除く(行き止まりの枝を落とし、輪の部分=2-coreを残す)。"""
    H = G.copy()
    changed = True
    while changed:
        changed = False
        for n in list(H.nodes):
            if H.degree(n) <= 1:
                H.remove_node(n)
                changed = True
    return H


def loop_candidates(G, node_xy, to_wgs) -> list[dict]:
    core = prune_core(G)
    out = []
    for comp in sorted(nx.connected_components(core), key=lambda c: -component_length(core, c)):
        sub = core.subgraph(comp)
        simple = all(sub.degree(n) == 2 for n in sub.nodes)
        st = min(comp)
        lon, lat = to_wgs.transform(*node_xy[st])
        out.append({
            "nodes": len(comp), "length_m": round(component_length(core, comp), 1),
            "simple_cycle": simple,
            "suggested_start": {"node_id": int(st), "lon": float(lon), "lat": float(lat)},
            "note": ("単純な輪。--loop だけで自動周回できる" if simple
                     else "分岐(次数3以上)を含む。--loop と --via で通る順に経由点を指定する"),
        })
    return out


def signed_area(coords) -> float:
    """符号付き面積(東=x, 北=y)。正=反時計回り、負=時計回り。"""
    arr = np.asarray(coords, float)
    x, y = arr[:, 0], arr[:, 1]
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def oriented_coords(G, item):
    u, v, k, rev = item
    coords = list(G[u][v][k]["coords"])
    return coords[::-1] if rev else coords


def reverse_oriented(items):
    return [(v, u, k, not rev) for (u, v, k, rev) in reversed(items)]


def walk_cycle(sub, start: int):
    """次数2だけの輪を start から1周する。"""
    first = sorted(sub.edges(start, keys=True), key=lambda t: t[2])[0]
    out, used, node, edge = [], set(), start, first
    while True:
        _, nxt, k = edge
        rev = bool(node != nxt and sub[node][nxt][k]["node_a"] != node)
        out.append((node, nxt, k, rev))
        used.add(k)
        node = nxt
        if node == start:
            return out
        cands = [t for t in sub.edges(node, keys=True) if t[2] not in used]
        if len(cands) != 1:
            raise RuntimeError("周回路をたどれません(分岐があります)。--via で経由点を指定してください。")
        edge = cands[0]


def loop_by_vias(G, controls: list[int]):
    """start -> via1 -> ... -> start を、通った道路を使わない(辺素)最短経路でつなぐ。"""
    H = G.copy()
    out = []
    for s_node, t_node in zip(controls[:-1], controls[1:]):
        if s_node == t_node:
            continue
        try:
            path = nx.shortest_path(H, s_node, t_node, weight="length")
        except nx.NetworkXNoPath as exc:
            raise RuntimeError(
                f"周回路を作れません: node {s_node} -> {t_node} の、まだ通っていない道路がありません。"
                " 経由点を増やすか、順序・位置を見直してください。") from exc
        for u, v in zip(path[:-1], path[1:]):
            k = min(H[u][v], key=lambda kk: H[u][v][kk]["length"])
            rev = bool(u != v and H[u][v][k]["node_a"] != u)
            out.append((u, v, k, rev))
            H.remove_edge(u, v, key=k)
    if not out:
        raise RuntimeError("周回路が空です。--via を指定してください。")
    return out


def route_loop(G, node_xy, a):
    """周回経路を作る。戻り値: (assemble_route 用のエッジ列, 制御点ノードの一覧)"""
    core = prune_core(G)
    if core.number_of_edges() == 0:
        raise RuntimeError("周回路(閉じた輪)が見つかりません。道路の途切れ(隙間)がないか diagnose で確認してください。")
    core_xy = {n: node_xy[n] for n in core.nodes}
    start = nearest_node(parse_lonlat(a.start), core_xy, a, "周回の始点") if a.start else None
    vias = [nearest_node(parse_lonlat(v), core_xy, a, f"経由点{i}") for i, v in enumerate(a.via or [])]

    if not vias:
        comps = list(nx.connected_components(core))
        if start is not None:
            comps = [c for c in comps if start in c]
        comp = max(comps, key=lambda c: component_length(core, c))
        sub = core.subgraph(comp)
        if not all(sub.degree(n) == 2 for n in sub.nodes):
            raise RuntimeError("この路網には複数の輪や分岐があり、周回路が1つに決まりません。"
                               " --start と --via(通る順に複数)で指定してください。")
        if start is None:
            start = min(comp)
            log(f"周回の始点を自動選定: node={start} (--start で変更可)")
        items = walk_cycle(sub, start)
        controls = [start]
    else:
        if start is None:
            raise RuntimeError("--via を使うときは --start も指定してください。")
        items = loop_by_vias(G, [start] + vias + [start])
        controls = [start] + vias
        seq = [start] + [v for (_, v, _, _) in items[:-1]]
        dup = [n for n, c in Counter(seq).items() if c > 1]
        if dup:
            log(f"[警告] 同じ交差点(node={dup[:5]})を複数回通ります。8の字状の経路になっていないか確認してください。")

    coords: list = []
    for it in items:
        c = oriented_coords(G, it)
        coords.extend(c if not coords else c[1:])
    area = signed_area(coords)
    want = a.direction
    if want == "auto":
        want = None if vias else "cw"
    if want in ("cw", "ccw"):
        is_ccw = area > 0
        if abs(area) < 1.0:
            log("[警告] 囲む面積が小さく回転方向を判定できません。--via で方向を指定してください。")
        elif (want == "ccw") != is_ccw:
            items = reverse_oriented(items)
            log(f"周回方向を{'反時計' if want == 'ccw' else '時計'}回りにするため経路を反転しました。")
    final = []
    for it in items:
        u, v, k, rev = it
        data = G[u][v][k]
        final.append((u, v, data, oriented_coords(G, it)))
    area_final = signed_area([c for _, _, _, cc in final for c in cc])
    log(f"周回方向: {'反時計回り' if area_final > 0 else '時計回り'} (面積 {abs(area_final) / 1e6:.3f} km2)")
    return final, controls


def write_diagnostics(G, node_xy, tjunctions, a) -> dict:
    out = a.out
    to_wgs = Transformer.from_crs(a.work_crs, "EPSG:4326", always_xy=True)
    comp_of: dict[int, int] = {}
    comps = sorted(nx.connected_components(G), key=lambda c: -component_length(G, c))
    for cid, comp in enumerate(comps):
        for n in comp:
            comp_of[n] = cid
    rows = []
    for n in G.nodes:
        x, y = node_xy[n]
        lon, lat = to_wgs.transform(float(x), float(y))
        deg = int(G.degree(n))
        rows.append({"node_id": n, "degree": deg, "component": comp_of[n], "x_m": float(x),
                     "y_m": float(y), "lon": float(lon), "lat": float(lat)})
    nodes = pd.DataFrame(rows).sort_values(["component", "node_id"])
    nodes.to_csv(out / "network_nodes.csv", index=False, encoding="utf-8-sig")
    nodes[nodes["degree"] == 1].to_csv(out / "network_endpoints.csv", index=False, encoding="utf-8-sig")
    nodes[nodes["degree"] >= 3].to_csv(out / "network_branches.csv", index=False, encoding="utf-8-sig")

    edge_rows, geoms = [], []
    for u, v, k, d in G.edges(keys=True, data=True):
        edge_rows.append({"seg_id": d["seg_id"], "node_a": u, "node_b": v, "length_m": d["length"],
                          "state": d["state"], "level": d["level"], "width": d["width"],
                          "component": comp_of[u]})
        geoms.append(LineString(d["coords"]))
    gpd.GeoDataFrame(edge_rows, geometry=geoms, crs=a.work_crs).to_file(
        out / "network.gpkg", layer="edges", driver="GPKG")
    gpd.GeoDataFrame(nodes, geometry=[Point(x, y) for x, y in zip(nodes.x_m, nodes.y_m)],
                     crs=a.work_crs).to_file(out / "network.gpkg", layer="nodes", driver="GPKG")

    if tjunctions:
        pd.DataFrame(tjunctions).to_csv(out / "tjunction_candidates.csv", index=False, encoding="utf-8-sig")

    loops = loop_candidates(G, node_xy, to_wgs)
    n1, n2, length = suggest_endpoints(G)
    sug = {}
    for label, n in (("start", n1), ("end", n2)):
        lon, lat = to_wgs.transform(*node_xy[n])
        sug[label] = {"node_id": int(n), "lon": float(lon), "lat": float(lat)}
    summary = {
        "nodes": G.number_of_nodes(), "edges": G.number_of_edges(),
        "connected_components": len(comps),
        "component_lengths_m": [round(component_length(G, c), 1) for c in comps[:10]],
        "terminal_nodes_degree_1": int((nodes["degree"] == 1).sum()),
        "branch_nodes_degree_3plus": int((nodes["degree"] >= 3).sum()),
        "independent_cycles_in_largest_component": int(
            G.subgraph(comps[0]).number_of_edges() - len(comps[0]) + 1),
        "loop_candidates": loops,
        "tjunction_candidates": sum(1 for c in tjunctions if c["kind"] == "T"),
        "endpoint_gap_candidates": sum(1 for c in tjunctions if c["kind"] == "end_gap"),
        "suggested_route": {**sug, "length_m": round(length, 1),
                            "note": "最長連結成分の最遠2ノード。必ずQGISで確認すること。"},
    }
    (out / "network_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    return summary


# ---------------------------------------------------------------------------
# 経路探索
# ---------------------------------------------------------------------------
def nearest_node(lonlat, node_xy, a, label: str) -> int:
    to_work = Transformer.from_crs("EPSG:4326", a.work_crs, always_xy=True)
    x, y = to_work.transform(*lonlat)
    ids = list(node_xy)
    arr = np.asarray([node_xy[n] for n in ids], float)
    dist, i = cKDTree(arr).query([x, y])
    if dist > a.max_control_snap:
        raise ValueError(f"{label}から最寄り端点まで{dist:.1f}mあります(--max-control-snap={a.max_control_snap})")
    log(f"{label}: node={ids[int(i)]} 距離={dist:.1f}m")
    return ids[int(i)]


def route_edges(G, control_nodes: list[int], allow_backtrack: bool):
    nodes: list[int] = []
    for s, t in zip(control_nodes[:-1], control_nodes[1:]):
        try:
            part = nx.shortest_path(G, s, t, weight="length")
        except nx.NetworkXNoPath as exc:
            raise RuntimeError(f"指定地点間に道路経路がありません: {s} -> {t}") from exc
        nodes.extend(part if not nodes else part[1:])
    compact = [n for i, n in enumerate(nodes) if i == 0 or n != nodes[i - 1]]
    edges = []
    used = Counter()
    for u, v in zip(compact[:-1], compact[1:]):
        data = min(G.get_edge_data(u, v).values(), key=lambda d: d["length"])
        coords = list(data["coords"])
        if data["node_a"] != u:
            coords = coords[::-1]
        used[data["seg_id"]] += 1
        edges.append((u, v, data, coords))
    repeated = [s for s, c in used.items() if c > 1]
    if repeated:
        msg = f"同じ道路(seg_id={repeated[:10]})を複数回通っています。経由点が行き止まりの枝先にある可能性があります。"
        if allow_backtrack:
            log("[警告] " + msg)
        else:
            raise RuntimeError(msg + " (--allow-backtrack で許可)")
    return compact, edges


def assemble_route(edges):
    coords: list[tuple[float, float]] = []
    ranges = []
    cum = 0.0
    for u, v, data, c in edges:
        if coords:
            gap = math.dist(coords[-1], c[0])
            if gap > 0.05:
                raise RuntimeError(f"結合箇所に{gap:.3f}mの隙間があります。")
            coords.extend(c[1:])
        else:
            coords.extend(c)
        length = float(LineString(c).length)
        ranges.append({"start": cum, "end": cum + length, "state": data["state"],
                       "level": data["level"], "width": data["width"], "seg_id": data["seg_id"]})
        cum += length
    return coords, ranges


# ---------------------------------------------------------------------------
# サンプリング
# ---------------------------------------------------------------------------
def polyline_cumulative(coords) -> np.ndarray:
    arr = np.asarray(coords, float)
    return np.r_[0.0, np.cumsum(np.hypot(*np.diff(arr, axis=0).T))]


def sample_distances(cum: np.ndarray, ranges, a, loop: bool = False) -> np.ndarray:
    total = float(cum[-1])
    must = sorted({0.0, total, *[r["start"] for r in ranges], *[r["end"] for r in ranges]})
    must_arr = np.asarray(must)
    if loop:  # 周回: 1周をちょうど等分し、継ぎ目に極端に短い区間ができないようにする
        n_seg = max(int(round(total / a.interval)), 3)
        cand = list(np.arange(n_seg) * (total / n_seg))
    else:
        cand = list(np.arange(0.0, total, a.interval))
    if a.keep_vertices:
        cand += list(cum)
    cand_arr = np.asarray(cand)
    pos = np.searchsorted(must_arr, cand_arr)
    left = np.abs(cand_arr - must_arr[np.clip(pos - 1, 0, len(must_arr) - 1)])
    right = np.abs(cand_arr - must_arr[np.clip(pos, 0, len(must_arr) - 1)])
    keep = cand_arr[np.minimum(left, right) >= a.min_gap]
    d = np.unique(np.round(np.r_[must_arr, keep], 6))
    return d


def classify_points(d: np.ndarray, ranges, structure_states: set[int], loop: bool = False):
    """各地点の道路状態(前方エッジ)、構造物内か否か、幅員区分を返す。

    エッジ境界上の点は、両側が構造物のときだけ「構造物内」とする。
    (通常部との境界は、補間の基準点として通常部に属させる)
    周回(loop=True)では、始点(d=0)の手前のエッジは最後のエッジとして扱う。
    """
    starts = np.array([r["start"] for r in ranges])
    ends = np.array([r["end"] for r in ranges])
    states = [r["state"] for r in ranges]
    n = len(d)
    state = [None] * n
    is_struct = np.zeros(n, bool)
    width = [None] * n
    eps = 1e-6
    for i, di in enumerate(d):
        k = int(np.clip(np.searchsorted(starts, di + eps, side="right") - 1, 0, len(ranges) - 1))
        state[i] = states[k]
        width[i] = ranges[k]["width"]
        st = states[k] in structure_states
        if k > 0 and abs(di - starts[k]) < eps:
            st = st and (states[k - 1] in structure_states)
        elif loop and k == 0 and abs(di - starts[0]) < eps:
            st = st and (states[-1] in structure_states)
        is_struct[i] = st
    return state, is_struct, width


# ---------------------------------------------------------------------------
# DEM
# ---------------------------------------------------------------------------
def sample_raster(ds, xs: np.ndarray, ys: np.ndarray, method: str, vmin: float, vmax: float) -> np.ndarray:
    out = np.full(len(xs), np.nan)
    inv = ~ds.transform
    cols = inv.a * xs + inv.b * ys + inv.c
    rows = inv.d * xs + inv.e * ys + inv.f
    margin = 2
    c_lo = int(max(math.floor(np.nanmin(cols)) - margin, 0))
    c_hi = int(min(math.ceil(np.nanmax(cols)) + margin, ds.width))
    r_lo = int(max(math.floor(np.nanmin(rows)) - margin, 0))
    r_hi = int(min(math.ceil(np.nanmax(rows)) + margin, ds.height))
    if c_hi <= c_lo or r_hi <= r_lo:
        return out
    win = Window(c_lo, r_lo, c_hi - c_lo, r_hi - r_lo)
    band = ds.read(1, window=win, masked=True).astype("float64").filled(np.nan)
    band[(band < vmin) | (band > vmax)] = np.nan
    cols = cols - c_lo
    rows = rows - r_lo
    h, w = band.shape
    if method == "nearest":
        c = np.floor(cols).astype(int)
        r = np.floor(rows).astype(int)
        ok = (c >= 0) & (c < w) & (r >= 0) & (r < h)
        out[ok] = band[r[ok], c[ok]]
        return out
    cf, rf = cols - 0.5, rows - 0.5  # 画素中心基準
    c0, r0 = np.floor(cf).astype(int), np.floor(rf).astype(int)
    dc, dr = cf - c0, rf - r0
    ok = (c0 >= 0) & (c0 + 1 < w) & (r0 >= 0) & (r0 + 1 < h)
    c0o, r0o, dco, dro = c0[ok], r0[ok], dc[ok], dr[ok]
    v00, v10 = band[r0o, c0o], band[r0o, c0o + 1]
    v01, v11 = band[r0o + 1, c0o], band[r0o + 1, c0o + 1]
    out[ok] = (v00 * (1 - dco) * (1 - dro) + v10 * dco * (1 - dro)
               + v01 * (1 - dco) * dro + v11 * dco * dro)  # NaNが1つでもあればNaN
    return out


def _sample_dems_once(x: np.ndarray, y: np.ndarray, a, quiet: bool = False):
    """複数DEMを優先順に使い、先のDEMで取れなかった点を後のDEMで埋める。"""
    heights = np.full(len(x), np.nan)
    source = np.full(len(x), -1, int)
    for k, path in enumerate(a.dem or []):
        path = Path(path)
        if not path.exists():
            raise FileNotFoundError(f"DEMが見つかりません: {path}")
        with rasterio.open(path) as ds:
            if ds.crs is None:
                raise RuntimeError(f"{path} にCRSがありません。")
            tr = Transformer.from_crs(a.work_crs, ds.crs, always_xy=True)
            rx, ry = tr.transform(x, y)
            rx, ry = np.asarray(rx, float), np.asarray(ry, float)
            todo = np.isnan(heights)
            if not todo.any():
                break
            vals = np.full(len(x), np.nan)
            vals[todo] = sample_raster(ds, rx[todo], ry[todo], a.dem_method, a.dem_valid_min, a.dem_valid_max)
            got = todo & np.isfinite(vals)
            heights[got] = vals[got]
            source[got] = k
            if not quiet:
                log(f"DEM[{k}] {path.name}: {int(got.sum())} 点取得 / 未取得 {int(np.isnan(heights).sum())} 点")
    return heights, source


# ---------------------------------------------------------------------------
# DEMの横断サンプリング(sample_dems)
# ---------------------------------------------------------------------------
def tangent_xy(d: np.ndarray, e: np.ndarray, n: np.ndarray, loop: bool, total: float | None):
    """各地点の進行方向の単位ベクトル (東, 北)。周回では継ぎ目をまたいで計算する。"""
    if loop and total:
        dp = np.r_[d[-1] - total, d, d[0] + total]
        ep, np_ = np.r_[e[-1], e, e[0]], np.r_[n[-1], n, n[0]]
        te, tn = np.gradient(ep, dp)[1:-1], np.gradient(np_, dp)[1:-1]
    else:
        te, tn = np.gradient(e, d), np.gradient(n, d)
    norm = np.hypot(te, tn)
    norm[norm == 0] = 1.0
    return te / norm, tn / norm


def sample_dems(x: np.ndarray, y: np.ndarray, a, tangent=None):
    """中心線のDEM標高を取り、--dem-offsets があれば法線方向(左が正)の候補も取る。

    戻り値: (中心線の標高, 採用DEM番号, 候補行列 H or None)
      H は (地点数, オフセット数) の標高。combine_lateral() で1つの標高にまとめる。
    """
    heights, source = _sample_dems_once(x, y, a)
    offs = sorted({float(v) for v in str(a.dem_offsets).split(",") if v.strip()} | {0.0})
    if tangent is None or a.dem_combine == "center" or len(offs) < 2:
        return heights, source, None
    nx, ny = -tangent[1], tangent[0]  # 左法線(進行方向に対して左)
    cols = []
    for o in offs:
        if o == 0.0:
            cols.append(heights)
        else:
            cols.append(_sample_dems_once(x + o * nx, y + o * ny, a, quiet=True)[0])
    log(f"DEM横断サンプリング: オフセット {offs} m / 方式 {a.dem_combine}")
    return heights, source, np.column_stack(cols)


def combine_lateral(H: np.ndarray, center: np.ndarray, mode: str, ref: np.ndarray | None = None) -> np.ndarray:
    """横断候補 H を1つの標高にまとめる。取れない点は中心線の値を使う。"""
    out = center.copy()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        if mode == "median":
            med = np.nanmedian(H, axis=1)
            out = np.where(np.isfinite(med), med, center)
        elif mode == "snap" and ref is not None:
            dev = np.abs(H - ref[:, None])
            dev[~np.isfinite(dev)] = np.inf
            k = np.argmin(dev, axis=1)
            idx = np.arange(len(H))
            cand = H[idx, k]
            ok = np.isfinite(ref) & np.isfinite(cand) & np.isfinite(dev[idx, k])
            out = np.where(ok, cand, center)
    return out


# ---------------------------------------------------------------------------
# 縦断線形の平滑化(smooth_profile.py の処理)
# ---------------------------------------------------------------------------
def _diff_op(n: int, k: int, periodic: bool) -> sp.csr_matrix:
    """k階前進差分。periodic=True なら周期(周回)。"""
    if periodic:
        shift = sp.csr_matrix((np.ones(n), (np.arange(n), (np.arange(n) + 1) % n)), shape=(n, n))
        d1 = shift - sp.eye(n, format="csr")
        out = sp.eye(n, format="csr")
        for _ in range(k):
            out = d1 @ out
        return out.tocsr()
    out = sp.eye(n, format="csr")
    for _ in range(k):
        m = out.shape[0]
        step = sp.diags([-np.ones(m - 1), np.ones(m - 1)], [0, 1], shape=(m - 1, m), format="csr")
        out = step @ out
    return out.tocsr()


def _dilate(mask: np.ndarray, k: int, periodic: bool) -> np.ndarray:
    out = mask.copy()
    for s in range(1, k + 1):
        for sh in (s, -s):
            rolled = np.roll(mask, sh)
            if not periodic:
                if sh > 0:
                    rolled[:sh] = False
                else:
                    rolled[sh:] = False
            out |= rolled
    return out


def _solve_profile(t: np.ndarray, w: np.ndarray, ds: float, a, periodic: bool) -> np.ndarray:
    """等間隔グリッド上の最適化。t=DEM標高, w=重み(0ならDEMを信用しない)。"""
    n = len(t)
    d1, d2, d3 = (_diff_op(n, k, periodic) for k in (1, 2, 3))
    lam2 = (a.vp_lc / (2 * math.pi * ds)) ** 6  # l2: vp_lc[m] を平滑化の遮断波長の目安にする
    if cp is None:
        if a.vp_method == "l1":
            raise RuntimeError("--vp-method l1 には cvxpy が必要です (pip install cvxpy)")
        log("[注意] cvxpy が無いため、制約なしのIRLS(Huber)で縦断を解きます。")
        h = t.copy()
        for _ in range(15):
            r = np.abs(h - t)
            wr = w * np.where(r <= a.vp_huber, 1.0, a.vp_huber / np.maximum(r, 1e-9))
            A = sp.diags(wr) + 0.5 * lam2 * (d3.T @ d3)
            h = spla.spsolve(A.tocsc() + 1e-9 * sp.eye(n), wr * t)
        return np.asarray(h, float)
    h = cp.Variable(n)
    data = cp.sum(cp.multiply(w, cp.huber(h - t, a.vp_huber)))
    reg = a.vp_lam * cp.norm1(d3 @ h) if a.vp_method == "l1" else 0.5 * lam2 * cp.sum_squares(d3 @ h)
    cons = [cp.abs(d1 @ h) <= a.max_grade * ds, cp.abs(d2 @ h) <= a.vp_max_vcurv * ds * ds]
    prob = cp.Problem(cp.Minimize(data + reg), cons)
    try:
        prob.solve(solver=cp.CLARABEL)
    except Exception:  # noqa: BLE001
        prob.solve()
    if h.value is None:
        raise RuntimeError(f"最適化に失敗しました(status={prob.status})。--max-grade / --vp-max-vcurv を緩めてください。")
    return np.asarray(h.value, float)


def smooth_vertical_profile(d: np.ndarray, terr: np.ndarray, trust: np.ndarray, a, loop: bool, total: float | None):
    """DEM標高 terr から、滑らかな縦断線形(標高・勾配・縦断曲率)を作る。

    trust=False の点(橋・トンネル等)と、DEMが大きく凹む区間(谷渡り)はDEMを無視し、前後の形状でつなぐ。
    戻り値: dict(road, grade, vcurv, free_pt(谷渡り等でDEMを無視した点), free_runs[(lo, hi)])
    """
    ok_pt = np.asarray(trust, bool) & np.isfinite(terr)
    manual_pt = np.zeros(len(d), bool)
    for rng in a.vp_free_range or []:
        lo, hi = (float(v) for v in rng.split(","))
        manual_pt |= (d >= lo) & (d <= hi)
    ok_pt &= ~manual_pt
    if ok_pt.sum() < 10:
        raise RuntimeError("DEMが有効な点が少なすぎます。")
    periodic = bool(loop and total)
    period = total if periodic else None
    if periodic:
        n = max(int(round(total / a.vp_grid)), 8)
        du, ds = np.arange(n) * (total / n), total / n
    else:
        n = max(int(round((d[-1] - d[0]) / a.vp_grid)), 8) + 1
        du = np.linspace(d[0], d[-1], n)
        ds = float(du[1] - du[0])
    t = np.interp(du, d[ok_pt], terr[ok_pt], period=period)
    w = (np.interp(du, d, ok_pt.astype(float), period=period) > 0.999).astype(float)
    man_grid = np.interp(du, d, manual_pt.astype(float), period=period) > 0.5

    h = _solve_profile(t, w, ds, a, periodic)
    free_auto = np.zeros(n, bool)
    if a.vp_auto_free > 0:  # DEMが当てはめより大きく低い区間 = 谷渡り(橋・盛土)とみなしDEMを無視
        dip = ((t - h) < -a.vp_auto_free) & (w > 0)
        free_auto = _dilate(dip, a.vp_free_pad, periodic) & (w > 0)
        if free_auto.any():
            h = _solve_profile(t, np.where(free_auto, 0.0, w), ds, a, periodic)
    free = free_auto | man_grid

    runs, i = [], 0
    while i < n:
        if free[i]:
            j = i
            while j + 1 < n and free[j + 1]:
                j += 1
            runs.append((float(du[i]), float(du[j])))
            i = j + 1
        else:
            i += 1

    if periodic:
        cs = CubicSpline(np.r_[du, du[0] + total], np.r_[h, h[0]], bc_type="periodic")
        dq = np.mod(d, total)
    else:
        cs = CubicSpline(du, h, bc_type="natural")
        dq = d
    return {
        "road": np.asarray(cs(dq), float), "grade": np.asarray(cs(dq, 1), float),
        "vcurv": np.asarray(cs(dq, 2), float),
        "free_pt": np.interp(d, du, free.astype(float), period=period) > 0.5,
        "free_runs": runs,
    }


# ---------------------------------------------------------------------------
# 標高プロファイル処理
# ---------------------------------------------------------------------------
def local_linear(d: np.ndarray, y: np.ndarray, sigma: float):
    """ガウス重み付き局所線形回帰。各点の(平滑値, 勾配 dy/dd)を返す。"""
    n = len(d)
    if n < 3 or sigma <= 0:
        grad = np.gradient(y, d) if n >= 2 else np.zeros(n)
        return y.astype(float).copy(), grad
    val, slope = np.empty(n), np.empty(n)
    lo = np.searchsorted(d, d - 3 * sigma, side="left")
    hi = np.searchsorted(d, d + 3 * sigma, side="right")
    for i in range(n):
        x = d[lo[i]:hi[i]] - d[i]
        yy = y[lo[i]:hi[i]]
        w = np.exp(-0.5 * (x / sigma) ** 2)
        s0, s1, s2 = w.sum(), (w * x).sum(), (w * x * x).sum()
        t0, t1 = (w * yy).sum(), (w * x * yy).sum()
        det = s0 * s2 - s1 * s1
        if len(x) < 3 or det <= 1e-9 * s0 * s0 * sigma * sigma:
            val[i] = t0 / s0
            span = x[-1] - x[0]
            slope[i] = (yy[-1] - yy[0]) / span if span > 0 else 0.0
        else:
            val[i] = (s2 * t0 - s1 * t1) / det
            slope[i] = (s0 * t1 - s1 * t0) / det
    return val, slope


def despike(d: np.ndarray, y: np.ndarray, k: float, min_dev: float, passes: int = 3):
    """前後2点からの線形予測との差が大きい孤立点を外れ値として補正する。"""
    y = y.copy()
    flagged = np.zeros(len(y), bool)
    for _ in range(passes):
        if len(y) < 5:
            break
        t = (d[1:-1] - d[:-2]) / (d[2:] - d[:-2])
        pred = y[:-2] + (y[2:] - y[:-2]) * t
        dev = y[1:-1] - pred
        scale = 1.4826 * np.median(np.abs(dev - np.median(dev)))
        thr = max(k * scale, min_dev)
        ad = np.abs(dev)
        peak = (ad >= np.r_[0.0, ad[:-1]]) & (ad >= np.r_[ad[1:], 0.0])
        bad = np.where((ad > thr) & peak)[0]
        if len(bad) == 0:
            break
        y[bad + 1] = pred[bad]
        flagged[bad + 1] = True
    return y, flagged


def hermite(t, h0, h1, m0_len, m1_len):
    t2, t3 = t * t, t * t * t
    return ((2 * t3 - 3 * t2 + 1) * h0 + (t3 - 2 * t2 + t) * m0_len
            + (-2 * t3 + 3 * t2) * h1 + (t3 - t2) * m1_len)


def process_heights(d, terrain, state, is_struct, a):
    """DEM標高から道路面標高を作る。

    1) 通常部のNaNを線形補間  2) 外れ値補正  3) 局所線形回帰で平滑化
    4) 構造物(橋・トンネル)の連続区間を、両端の通常部の高さと勾配から補間
    """
    n = len(d)
    road = np.full(n, np.nan)
    source = [""] * n
    quality = ["ok"] * n
    runs_info: list[dict] = []

    idx = np.where(~is_struct)[0]
    if len(idx) >= 2:
        dn, yn = d[idx], terrain[idx].copy()
        valid = np.isfinite(yn)
        if valid.sum() >= 2:
            yn[~valid] = np.interp(dn[~valid], dn[valid], yn[valid])
            cleaned, spiked = despike(dn, yn, a.despike_k, a.despike_min_dev)
            spiked &= valid  # 補間で埋めた点は「外れ値」ではなく「補間」として扱う
            smooth, _ = local_linear(dn, cleaned, a.smooth_sigma)
            # 橋・トンネルの端点の勾配は、ノイズに強いよう広めの窓で推定する
            _, slope = local_linear(dn, cleaned, max(a.anchor_slope_sigma, a.smooth_sigma))
            road[idx] = smooth
            for j, i in enumerate(idx):
                if not valid[j]:
                    source[i], quality[i] = "DEM_filled", "low"
                elif spiked[j]:
                    source[i] = "DEM_despiked"
                else:
                    source[i] = "DEM"
            slope_full = np.full(n, np.nan)
            slope_full[idx] = slope
        else:
            slope_full = np.full(n, np.nan)
    else:
        slope_full = np.full(n, np.nan)

    # 構造物の連続区間(橋→トンネルが連続していても1区間として扱う)
    i = 0
    while i < n:
        if not is_struct[i]:
            i += 1
            continue
        j = i
        while j + 1 < n and is_struct[j + 1]:
            j += 1
        L, R = i - 1, j + 1
        have_l = L >= 0 and np.isfinite(road[L])
        have_r = R < n and np.isfinite(road[R])
        seg = np.arange(i, j + 1)
        names = ["bridge" if state[k] == 2 else "tunnel" for k in seg]
        method = "unresolved"
        if have_l and have_r:
            span = d[R] - d[L]
            t = (d[seg] - d[L]) / span
            lin = road[L] + (road[R] - road[L]) * t
            vals, method = lin, "linear"
            if a.structure_method == "hermite" and np.isfinite(slope_full[L]) and np.isfinite(slope_full[R]):
                her = hermite(t, road[L], road[R], slope_full[L] * span, slope_full[R] * span)
                full_d = np.r_[d[L], d[seg], d[R]]
                full_h = np.r_[road[L], her, road[R]]
                if np.max(np.abs(np.diff(full_h) / np.diff(full_d))) <= a.max_grade:
                    vals, method = her, "hermite"
            road[seg] = vals
            for k, nm in zip(seg, names):
                source[k] = f"interpolated_{nm}"
        elif have_l or have_r:
            base = L if have_l else R
            m = slope_full[base]
            m = 0.0 if not np.isfinite(m) else float(np.clip(m, -a.max_grade, a.max_grade))
            road[seg] = road[base] + m * (d[seg] - d[base])
            method = "extrapolated"
            for k, nm in zip(seg, names):
                source[k], quality[k] = f"extrapolated_{nm}", "low"
            log(f"[警告] 構造物区間 d={d[i]:.0f}-{d[j]:.0f}m は片側にしか通常部がないため外挿です。")
        else:
            for k in seg:
                source[k], quality[k] = "unresolved", "low"
            log(f"[警告] 構造物区間 d={d[i]:.0f}-{d[j]:.0f}m は補間できません。")
        runs_info.append({
            "start_m": float(d[i]), "end_m": float(d[j]),
            "types": sorted(set(names)), "method": method,
            "h_before": float(road[L]) if have_l else None,
            "h_after": float(road[R]) if have_r else None,
        })
        i = j + 1
    return road, source, quality, runs_info


def normalize_runs_loop(runs, total: float):
    """周期拡張で重複した構造物区間を1つにまとめ、継ぎ目をまたぐものに wraps=True を付ける。"""
    seen, out = set(), []
    for r in runs:
        s0, e0 = r["start_m"] % total, r["end_m"] % total
        key = (round(s0, 1), round(e0, 1))
        if key in seen:
            continue
        seen.add(key)
        out.append({**r, "start_m": s0, "end_m": e0, "wraps": bool(s0 > e0)})
    return sorted(out, key=lambda r: r["start_m"])


def shift_runs(runs, d0: float, total: float):
    out = []
    for r in runs:
        s0, e0 = (r["start_m"] - d0) % total, (r["end_m"] - d0) % total
        out.append({**r, "start_m": s0, "end_m": e0, "wraps": bool(s0 > e0)})
    return sorted(out, key=lambda r: r["start_m"])


def heading_curvature(d, e, n, sigma: float = 8.0):
    """進行方向(北から時計回りのrad)と曲率(1/m, 右カーブが正)を計算する。"""
    de, dn = np.gradient(e, d), np.gradient(n, d)
    heading = np.unwrap(np.arctan2(de, dn))
    hs, _ = local_linear(d, heading, sigma)
    curvature = np.gradient(hs, d)
    return np.mod(heading, 2 * math.pi), curvature


# ---------------------------------------------------------------------------
# 出力・品質検査
# ---------------------------------------------------------------------------
def make_qc(rec: pd.DataFrame, runs, a, route_info, loop: bool = False, total: float | None = None) -> dict:
    d = rec["distance"].to_numpy()
    h = rec["roadHeight"].to_numpy()
    grade = rec["grade"].to_numpy()
    warn: list[str] = []
    finite = np.isfinite(h)
    steep = np.where(np.abs(grade) > a.max_grade)[0]
    if len(finite) and not finite.all():
        warn.append(f"roadHeightが未確定の点が{int((~finite).sum())}点あります。")
    if len(steep):
        warn.append(f"|勾配|>{a.max_grade:.0%} の点が{len(steep)}点あります(先頭 d={d[steep[0]]:.0f}m)。")
    hh = np.r_[h, h[0]] if loop else h
    hf = hh[np.isfinite(hh)]
    step = np.abs(np.diff(hf)) if len(hf) > 1 else np.array([0.0])
    if step.size and step.max() > 2.0:
        warn.append(f"隣接点間の標高差が最大{step.max():.2f}mあります。")
    if (rec["quality"] == "low").any():
        warn.append(f"品質lowの点が{int((rec['quality'] == 'low').sum())}点あります(補間・外挿・未確定)。")
    spacing = np.diff(d)
    seam = None
    if loop and total is not None:
        gap = float(total - d[-1] + d[0])
        spacing = np.r_[spacing, gap]
        hd = np.degrees(np.angle(np.exp(1j * (rec["heading"].iloc[0] - rec["heading"].iloc[-1]))))
        seam = {"gap_m": gap, "height_step_m": float(h[0] - h[-1]),
                "heading_step_deg": float(hd), "grade_step": float(grade[0] - grade[-1])}
        if abs(seam["height_step_m"]) > 0.5:
            warn.append(f"継ぎ目で標高が{seam['height_step_m']:.2f}m食い違います。")
        if abs(hd) > 10:
            warn.append(f"継ぎ目で進行方向が{hd:.1f}度食い違います(始点と終点が滑らかにつながっていません)。")
    nan_terrain = int(rec["terrainHeight"].isna().sum())
    normal = rec[(~rec["isStructure"]) & rec["terrainHeight"].notna()]
    resid = (normal["terrainHeight"] - normal["roadHeight"]).to_numpy()
    return clean_json({
        "route": route_info,
        "points": int(len(rec)),
        "spacing_m": {"min": float(spacing.min()), "max": float(spacing.max()), "mean": float(spacing.mean())},
        "loop_seam": seam,
        "terrain_nodata_points": nan_terrain,
        "heightSource_counts": rec["heightSource"].value_counts().to_dict(),
        "max_abs_grade": float(np.nanmax(np.abs(grade))) if np.isfinite(grade).any() else None,
        "max_step_m": float(step.max()) if step.size else 0.0,
        "dem_minus_road_rms_m_normal": float(np.sqrt(np.mean(resid ** 2))) if len(resid) else None,
        "structures": runs,
        "warnings": warn,
    })


def plot_profile(rec: pd.DataFrame, runs, path: Path, total: float | None = None) -> bool:
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        log("matplotlibが無いため縦断図(profile.png)はスキップします。")
        return False
    fig, ax = plt.subplots(2, 1, figsize=(14, 7), sharex=True, gridspec_kw={"height_ratios": [3, 1]})
    d = rec["distance"] / 1000.0
    ax[0].plot(d, rec["terrainHeight"], color="0.6", lw=0.8, label="DEM (raw)")
    ax[0].plot(d, rec["roadHeight"], color="tab:blue", lw=1.4, label="road height")
    for r in runs:
        spans = ([(r["start_m"], total), (0.0, r["end_m"])] if (r.get("wraps") and total)
                 else [(r["start_m"], r["end_m"])])
        for lo, hi in spans:
            for axis in ax:
                axis.axvspan(lo / 1000, hi / 1000, color="tab:orange", alpha=0.25)
    ax[0].set_ylabel("elevation [m]")
    ax[0].legend(loc="upper right")
    ax[1].plot(d, rec["grade"] * 100, color="tab:red", lw=0.8)
    ax[1].set_ylabel("grade [%]")
    ax[1].set_xlabel("distance [km]  (orange = bridge/tunnel)")
    fig.tight_layout()
    fig.savefig(path, dpi=120)
    plt.close(fig)
    return True


# ---------------------------------------------------------------------------
# 道路ribbon(左右端)の計算 (v5)
# ---------------------------------------------------------------------------
RIBBON_ROUND = {
    "roadWidth": 3, "halfWidthL": 3, "halfWidthR": 3, "crossfall": 5, "curvatureLeft": 6,
    "leftE": 3, "leftN": 3, "leftX": 3, "leftY": 3, "leftZ": 3,
    "rightE": 3, "rightN": 3, "rightX": 3, "rightY": 3, "rightZ": 3,
}
RIBBON_NOTE = {
    "leftX/leftY/leftZ, rightX/rightY/rightZ":
        "進行方向の左/右の道路端 (Babylon.js座標: x=東, y=標高, z=北)。CreateRibbon の pathArray に [left, right] を渡す。",
    "leftE/leftN, rightE/rightN": "同じ点の平面直角座標 [m] (QGIS確認用)",
    "halfWidthL/halfWidthR": "中心線から左端/右端までの距離 [m]。急カーブの補正で左右非対称になることがある",
    "roadWidth": "指定した道幅 [m] (--road-width / --width-profile)。実際の端の間隔は halfWidthL + halfWidthR",
    "crossfall": "横断勾配 (左端が高いと正)。--superelevation-max 0(既定)なら常に0",
    "curvatureLeft": "平面曲率 [1/m] (左カーブが正)。注意: 従来の curvature は右カーブが正",
    "flags (venusline_ribbon.bin)": "ビット: 1=橋, 2=トンネル, 4=谷渡り(DEM無視区間), 8=急カーブで幅を補正した点",
}


def local_quadratic(d: np.ndarray, Y: np.ndarray, sigma: float):
    """ガウス重み付き局所2次回帰。Y は (n, k)。各点で (平滑値, 1階微分, 2階微分) を返す。"""
    n, k = Y.shape
    val, d1, d2 = np.empty((n, k)), np.empty((n, k)), np.empty((n, k))
    lo = np.searchsorted(d, d - 3 * sigma, side="left")
    hi = np.searchsorted(d, d + 3 * sigma, side="right")
    grad = np.gradient(Y, d, axis=0) if n >= 2 else np.zeros_like(Y)
    for i in range(n):
        x = d[lo[i]:hi[i]] - d[i]
        yy = Y[lo[i]:hi[i]]
        if len(x) < 4:
            val[i], d1[i], d2[i] = Y[i], grad[i], 0.0
            continue
        sw = np.exp(-0.25 * (x / sigma) ** 2)  # sqrt(重み)
        A = np.column_stack([np.ones_like(x), x, x * x]) * sw[:, None]
        coef = np.linalg.lstsq(A, yy * sw[:, None], rcond=None)[0]
        val[i], d1[i], d2[i] = coef[0], coef[1], 2.0 * coef[2]
    return val, d1, d2


def mask_runs(d: np.ndarray, mask: np.ndarray, min_len: float = 0.0, gap: float = 3.0):
    """True が続く区間を [(start_m, end_m), ...] にまとめる。"""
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


def load_width_profile(path, default_blend: float):
    """道幅の部分指定CSVを読む。列: s_start,s_end,width[,blend]  ('#'で始まる行はコメント)"""
    df = pd.read_csv(path, comment="#", encoding="utf-8-sig", skipinitialspace=True)
    df.columns = [str(c).strip() for c in df.columns]
    missing = {"s_start", "s_end", "width"} - set(df.columns)
    if missing:
        raise RuntimeError(f"--width-profile に必要な列がありません: {sorted(missing)} (列: s_start,s_end,width[,blend])")
    rules = []
    for i, r in df.iterrows():
        s0, s1, w = float(r["s_start"]), float(r["s_end"]), float(r["width"])
        bl = float(r["blend"]) if "blend" in df.columns and pd.notna(r["blend"]) else float(default_blend)
        if not (s1 > s0) or w <= 0 or bl < 0:
            raise RuntimeError(f"--width-profile の行{i + 2}が不正です: s_start<s_end, width>0, blend>=0 にしてください")
        rules.append((s0, s1, w, bl))
    return rules


def smoothstep(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def build_widths(d: np.ndarray, width_cls, a, periodic: bool) -> np.ndarray:
    """各地点の道幅[m]。既定は固定値(--road-width)。--width-profile の区間は前後 blend[m] かけて滑らかに変える。"""
    spacing = float(np.median(np.diff(d))) if len(d) > 1 else 1.0
    base = np.full(len(d), float(a.road_width))
    if a.width_source == "class":  # 国土数値情報の幅員区分の代表値を使う(区分の境目は滑らかにつなぐ)
        cls = np.array([WIDTH_NOMINAL_M.get(w, a.road_width) if w else a.road_width for w in width_cls], float)
        base = gaussian_filter1d(cls, max(a.width_blend, 1.0) / 2.0 / spacing, mode="wrap" if periodic else "nearest")
    w = base
    rules = load_width_profile(a.width_profile, a.width_blend) if a.width_profile else []
    for s0, s1, target, bl in rules:
        if bl > 0:
            rise = smoothstep((d - (s0 - bl)) / bl)
            fall = smoothstep(((s1 + bl) - d) / bl)
            blend = np.minimum(rise, fall)
        else:
            blend = ((d >= s0) & (d <= s1)).astype(float)
        w = w + (target - w) * blend
    if rules:
        log(f"道幅の部分指定: {len(rules)} 区間 (width {w.min():.2f}-{w.max():.2f} m)")
    return w


def smooth_reduction(red: np.ndarray, spacing: float, sigma: float, periodic: bool) -> np.ndarray:
    """幅の減少量を前後に広げて滑らかにする(端が急に折れないように)。"""
    mode = "wrap" if periodic else "nearest"
    size = max(int(round(2.0 * sigma / spacing)) | 1, 3)
    return gaussian_filter1d(maximum_filter1d(red, size=size, mode=mode), sigma / spacing, mode=mode)


def build_ribbon(d, e, n, road, state, width_cls, source, terrain, a, loop, total, origin_e, origin_n):
    """中心線から左右の道路端を作る。急カーブで内側が折り返さないよう幅を補正し、重なりを検査する。"""
    N = len(d)
    periodic = bool(loop and total)
    spacing = float(np.median(np.diff(d))) if N > 1 else 1.0
    mode = "wrap" if periodic else "nearest"
    W = build_widths(d, width_cls, a, periodic)

    # 1) 接線・曲率 (局所2次回帰。周回では継ぎ目の前後に反対側の点を足す)
    if periodic:
        pad = min(max(6.0 * a.ribbon_sigma, 30.0), 0.45 * total)
        pre, post = d > total - pad, d < pad
        d_x = np.r_[d[pre] - total, d, d[post] + total]
        src = np.r_[np.where(pre)[0], np.arange(N), np.where(post)[0]]
        core = slice(int(pre.sum()), int(pre.sum()) + N)
    else:
        d_x, src, core = d, np.arange(N), slice(None)
    _, d1, d2 = local_quadratic(d_x, np.column_stack([e[src], n[src]]), a.ribbon_sigma)
    d1, d2 = d1[core], d2[core]
    speed = np.hypot(d1[:, 0], d1[:, 1])
    speed[speed < 1e-9] = 1.0
    te, tn = d1[:, 0] / speed, d1[:, 1] / speed
    kappa = (d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / speed ** 3  # 左カーブが正 [1/m]
    ne, nn = -tn, te  # 左法線

    # 2) 内側の端の補正: 内側オフセット <= edge_inner_ratio * 曲率半径
    half = W / 2.0
    with np.errstate(divide="ignore"):
        cap = a.edge_inner_ratio / np.abs(kappa)
    capL = np.where(kappa > 0, cap, np.inf)  # 左カーブは左が内側
    capR = np.where(kappa < 0, cap, np.inf)

    def inner(cap_side):
        red = half - np.minimum(half, cap_side)
        red_s = smooth_reduction(red, spacing, a.ribbon_sigma, periodic)
        return np.minimum(np.maximum(half - red_s, 0.2), cap_side)

    inL, inR = inner(capL), inner(capR)
    if a.hairpin_mode == "shift":  # 総幅を保つ: 内側が狭まった分を外側へ足す(ribbonの中心は外側へずれる)
        aL, aR = inL + (half - inR), inR + (half - inL)
    else:  # narrow: 左右対称に狭める
        aL = aR = np.minimum(inL, inR)
    clamped = ((half - inL) > 1e-3) | ((half - inR) > 1e-3)

    # 3) 横断勾配(片勾配, ベストエフォート): 内側を低く・外側を高く
    if a.superelevation_max > 0:
        ramp = np.clip(kappa * a.superelevation_full_radius, -1.0, 1.0)
        g = gaussian_filter1d(-a.superelevation_max * ramp, max(a.superelevation_sigma, 1.0) / spacing, mode=mode)
    else:
        g = np.zeros(N)

    Le, Ln = e + ne * aL, n + nn * aL
    Re, Rn = e - ne * aR, n - nn * aR
    hL, hR = road + g * aL, road - g * aR

    info = {
        "width_default_m": a.road_width, "width_source": a.width_source,
        "width_profile_file": str(a.width_profile) if a.width_profile else None,
        "width_min_m": float(W.min()), "width_max_m": float(W.max()),
        "hairpin_mode": a.hairpin_mode, "edge_inner_ratio": a.edge_inner_ratio,
        "ribbon_sigma_m": a.ribbon_sigma, "superelevation_max": a.superelevation_max,
        "min_radius_m": float(1.0 / np.max(np.abs(kappa))) if np.max(np.abs(kappa)) > 0 else None,
        "min_radius_at_m": float(d[int(np.argmax(np.abs(kappa)))]),
        "clamped_points": int(clamped.sum()),
        "clamped_runs_m": [[round(lo, 1), round(hi, 1)] for lo, hi in mask_runs(d, clamped)[:30]],
    }
    issues = check_ribbon(d, e, n, Le, Ln, Re, Rn, te, tn, W, a, loop, total, info)

    is_bridge = np.array([s_ == 2 for s_ in state], bool)
    is_tunnel = np.array([s_ == 3 for s_ in state], bool)
    is_gully = np.array([s_ == "interpolated_gully" for s_ in source], bool)
    # トンネル未登録の可能性: DEMが道路面より大きく高い区間(深い切土も含む)。露天掘りの対象を確認するための目安
    with np.errstate(invalid="ignore"):
        high = np.isfinite(terrain) & np.isfinite(road) & ((terrain - road) > a.tunnel_hint_height) & ~is_tunnel
    info["tunnel_hint_runs_m"] = [[round(lo, 1), round(hi, 1)] for lo, hi in mask_runs(d, high, 40.0)[:30]]
    info["tunnel_runs_m"] = [[round(lo, 1), round(hi, 1)] for lo, hi in mask_runs(d, is_tunnel)]
    if info["tunnel_hint_runs_m"]:
        info.setdefault("warnings", []).append(
            f"トンネル登録がないのにDEMが道路より{a.tunnel_hint_height:.0f}m以上高い区間が{len(info['tunnel_hint_runs_m'])}か所"
            f"あります(深い切土か、トンネルの未登録): 先頭 {info['tunnel_hint_runs_m'][0]} m")

    cols = {
        "roadWidth": W, "halfWidthL": aL, "halfWidthR": aR, "crossfall": g, "curvatureLeft": kappa,
        "leftE": Le, "leftN": Ln, "leftX": Le - origin_e, "leftY": hL, "leftZ": Ln - origin_n,
        "rightE": Re, "rightN": Rn, "rightX": Re - origin_e, "rightY": hR, "rightZ": Rn - origin_n,
        "ribbonClamped": clamped, "isBridge": is_bridge, "isTunnel": is_tunnel, "isGully": is_gully,
    }
    return {"cols": cols, "info": info, "issues": issues}


def check_ribbon(d, e, n, Le, Ln, Re, Rn, te, tn, W, a, loop, total, info) -> list[dict]:
    """左右端の折り返し(進行方向への逆戻り)と、離れた区間どうしの道路の重なりを検査する。"""
    N = len(d)
    m = N if loop else N - 1
    i0 = np.arange(m)
    i1 = (i0 + 1) % N
    step = np.hypot(e[i1] - e[i0], n[i1] - n[i0])
    tm_e, tm_n = te[i0] + te[i1], tn[i0] + tn[i1]
    nrm = np.hypot(tm_e, tm_n)
    nrm[nrm < 1e-9] = 1.0
    tm_e, tm_n = tm_e / nrm, tm_n / nrm
    issues: list[dict] = []
    fold_mask = np.zeros(m, bool)
    for PE, PN in ((Le, Ln), (Re, Rn)):
        dot = (PE[i1] - PE[i0]) * tm_e + (PN[i1] - PN[i0]) * tm_n
        fold_mask |= dot <= 0.02 * step
    info["fold_segments"] = int(fold_mask.sum())
    for i in np.where(fold_mask)[0][:200]:
        issues.append({"kind": "fold", "distance": float(d[i]), "e": float(e[i]), "n": float(n[i])})
    info["overlap_pairs"] = None
    try:
        import shapely
        quads = np.stack([np.column_stack([Le, Ln])[i0], np.column_stack([Le, Ln])[i1],
                          np.column_stack([Re, Rn])[i1], np.column_stack([Re, Rn])[i0],
                          np.column_stack([Le, Ln])[i0]], axis=1)
        polys = shapely.polygons(quads)
        bad = ~shapely.is_valid(polys)
        if bad.any():
            polys[bad] = shapely.make_valid(polys[bad])
        tree = shapely.STRtree(polys)
        pi, pj = tree.query(polys, predicate="intersects")
        keep = pi < pj
        pi, pj = pi[keep], pj[keep]
        sd = np.abs(d[pj] - d[pi])
        if loop and total:
            sd = np.minimum(sd, total - sd)
        far = sd > max(2.0 * float(W.max()) + 10.0, 20.0)  # 近い区間どうし(隣り合う断面)は対象外
        pi, pj = pi[far], pj[far]
        area = shapely.area(shapely.intersection(polys[pi], polys[pj])) if len(pi) else np.array([])
        hit = area > a.overlap_min_area
        pi, pj = pi[hit], pj[hit]
        info["overlap_pairs"] = int(len(pi))
        seen = set()
        for i, j in zip(pi, pj):
            for k in (i, j):
                key = int(d[k] // 10)
                if key not in seen and len(seen) < 300:
                    seen.add(key)
                    issues.append({"kind": "overlap", "distance": float(d[k]), "e": float(e[k]), "n": float(n[k])})
    except Exception as exc:  # noqa: BLE001
        log(f"[注意] 道路の重なり検査をスキップしました(shapely 2.x が必要): {exc}")
    return issues


def make_markers(rec: pd.DataFrame, a) -> pd.DataFrame:
    """道幅指定などで位置を探すための距離標(一定間隔 + 橋・トンネル・谷渡りの始終点)。"""
    d = rec["distance"].to_numpy()
    rows = []
    if a.marker_interval > 0:
        for s in np.arange(0.0, d[-1] + 1e-6, a.marker_interval):
            rows.append(("marker", float(s), int(np.argmin(np.abs(d - s)))))
    for kind, col in (("tunnel", "isTunnel"), ("bridge", "isBridge"), ("gully", "isGully")):
        for lo, hi in mask_runs(d, rec[col].to_numpy()):
            rows.append((f"{kind}_start", lo, int(np.argmin(np.abs(d - lo)))))
            rows.append((f"{kind}_end", hi, int(np.argmin(np.abs(d - hi)))))
    out = pd.DataFrame([{"kind": k, "distance": s, "e": rec["e"].iloc[i], "n": rec["n"].iloc[i],
                         "lon": rec["lon"].iloc[i], "lat": rec["lat"].iloc[i],
                         "roadHeight": rec["roadHeight"].iloc[i]} for k, s, i in rows])
    return out.sort_values(["distance", "kind"]).reset_index(drop=True) if len(out) else out


def write_ribbon_outputs(rec: pd.DataFrame, rib, a, origin_e, origin_n, loop, total) -> None:
    out = a.out
    flags = (rec["isBridge"].astype(int) * 1 + rec["isTunnel"].astype(int) * 2
             + rec["isGully"].astype(int) * 4 + rec["ribbonClamped"].astype(int) * 8)
    fields = ["distance", "centerX", "centerY", "centerZ", "leftX", "leftY", "leftZ",
              "rightX", "rightY", "rightZ", "roadWidth", "crossfall", "flags"]
    arr = np.column_stack([rec["distance"], rec["x"], rec["roadHeight"], rec["z"],
                           rec["leftX"], rec["leftY"], rec["leftZ"], rec["rightX"], rec["rightY"], rec["rightZ"],
                           rec["roadWidth"], rec["crossfall"], flags]).astype("<f4")
    arr.tofile(out / "venusline_ribbon.bin")
    meta = {
        "file": "venusline_ribbon.bin", "dtype": "float32 (little endian)", "count": int(len(rec)),
        "stride": len(fields), "fields": fields, "closed": bool(loop), "totalDistance_m": total,
        "origin": {"e": origin_e, "n": origin_n, "crs": a.work_crs},
        "axes": "Babylon.js(左手系): x=東, y=標高(上), z=北。left/right は進行方向に向かっての左右。",
        "flagsBits": {"1": "bridge", "2": "tunnel", "4": "gully(DEM無視区間)", "8": "ribbon width adjusted"},
        "usage": ("const f = new Float32Array(await (await fetch('venusline_ribbon.bin')).arrayBuffer());"
                  " // i番目の左端 = f[i*13+4], f[i*13+5], f[i*13+6] (x,y,z)"),
    }
    (out / "venusline_ribbon.json").write_text(json.dumps(clean_json(meta), ensure_ascii=False, indent=2), encoding="utf-8")

    L = list(zip(rec["leftE"], rec["leftN"]))
    R = list(zip(rec["rightE"], rec["rightN"]))
    C = list(zip(rec["e"], rec["n"]))
    gpd.GeoDataFrame({"side": ["left", "right", "center"]}, geometry=[LineString(L), LineString(R), LineString(C)],
                     crs=a.work_crs).to_file(out / "ribbon_check.gpkg", layer="edges", driver="GPKG")
    if rib["issues"]:
        gpd.GeoDataFrame(rib["issues"], geometry=[Point(i["e"], i["n"]) for i in rib["issues"]],
                         crs=a.work_crs).to_file(out / "ribbon_check.gpkg", layer="issues", driver="GPKG")
    markers = make_markers(rec, a)
    markers.to_csv(out / "venusline_markers.csv", index=False, encoding="utf-8-sig")

    info = rib["info"]
    log("\n--- 道路ribbon ---")
    log(f"道幅 既定 {a.road_width} m (実効 {info['width_min_m']:.2f}-{info['width_max_m']:.2f} m) / "
        f"最小曲率半径 {info['min_radius_m']:.1f} m (d={info['min_radius_at_m']:.0f}m)")
    log(f"急カーブで幅を補正した点: {info['clamped_points']} / 折り返し: {info['fold_segments']} 区間 / "
        f"離れた区間との重なり: {info['overlap_pairs']}")
    for w in info.get("warnings", []):
        log("[警告] " + w)


# ---------------------------------------------------------------------------
# サブコマンド
# ---------------------------------------------------------------------------
def prepare_network(a):
    segments = load_segments(a)
    tj = find_tjunctions(segments, a) if a.tjunction_tol > 0 else []
    n_t = sum(1 for c in tj if c["kind"] == "T")
    if tj:
        log(f"T字接続候補: {n_t} 件 / 端点間の隙間候補: {len(tj) - n_t} 件")
    if a.split_tjunctions and n_t:
        segments = apply_tjunction_splits(segments, tj)
        log(f"T字接続で分割しました。道路ライン数: {len(segments)}")
    elif n_t:
        log("  (--split-tjunctions を付けると自動で分割して接続します。通常は先にtjunction_candidates.csvを確認)")
    G, node_xy = build_graph(segments, a)
    return segments, tj, G, node_xy


def cmd_diagnose(a):
    a.out.mkdir(parents=True, exist_ok=True)
    _, tj, G, node_xy = prepare_network(a)
    s = write_diagnostics(G, node_xy, tj, a)
    log("\n--- ネットワーク診断 ---")
    log(json.dumps(s, ensure_ascii=False, indent=2))
    log(f"\n出力先: {a.out}  (network.gpkg をQGISで開き、始点・終点・分岐を確認してください)")

    log(s["suggested_route"]["length_m"])
    p1x = s['suggested_route']['start']['lon']
    p1y = s['suggested_route']['start']['lat']
    p2x = s['suggested_route']['end']['lon']
    p2y = s['suggested_route']['end']['lat']
    if p1x > p2x:
        [p1x,p1y,p2x,p2y] = [p2x,p2y,p1x,p1y]
    # log(f"{p1x:.4f},{p1y:.4f}")
    # log(f"{p2x:.4f},{p2y:.4f}")
    log(f"$LONLAT0=\"{p1x:.4f},{p1y:.4f}\"; $LONLAT1=\"{p2x:.4f},{p2y:.4f}\"")
    log(f"$LONLAT0=\"{p2x:.4f},{p2y:.4f}\"; $LONLAT1=\"{p1x:.4f},{p1y:.4f}\"")


def cmd_build(a):
    a.out.mkdir(parents=True, exist_ok=True)
    _, tj, G, node_xy = prepare_network(a)
    summary = write_diagnostics(G, node_xy, tj, a)
    to_wgs = Transformer.from_crs(a.work_crs, "EPSG:4326", always_xy=True)
    loop = bool(a.loop)

    if loop:
        if a.end:
            log("[注意] --loop では --end は使いません(始点に戻ります)。")
        edges, controls = route_loop(G, node_xy, a)
    else:
        if a.auto:
            sug = summary["suggested_route"]
            controls = [sug["start"]["node_id"], sug["end"]["node_id"]]
            log(f"自動選定: 始点node={controls[0]} 終点node={controls[1]} 距離={sug['length_m']}m")
            if a.start:
                controls[0] = nearest_node(parse_lonlat(a.start), node_xy, a, "始点")
            if a.end:
                controls[1] = nearest_node(parse_lonlat(a.end), node_xy, a, "終点")
            vias = [nearest_node(parse_lonlat(v), node_xy, a, f"経由点{i}") for i, v in enumerate(a.via or [])]
            controls = [controls[0]] + vias + [controls[1]]
        else:
            if not (a.start and a.end):
                raise SystemExit("--start と --end を指定するか、--auto を使ってください。周回コースは --loop。")
            pts = [a.start] + list(a.via or []) + [a.end]
            controls = [nearest_node(parse_lonlat(p), node_xy, a, f"指定地点{i}") for i, p in enumerate(pts)]
        _, edges = route_edges(G, controls, a.allow_backtrack)

    coords, ranges = assemble_route(edges)
    if loop:
        gap = math.dist(coords[0], coords[-1])
        if gap > 0.05:
            raise RuntimeError(f"周回路が閉じていません(始点と終点が{gap:.2f}m離れています)。")
    cum = polyline_cumulative(coords)
    total = float(cum[-1])
    log(f"{'周回' if loop else '走行'}経路: エッジ{len(edges)}本 / 全長 {total:.1f} m")
    pd.DataFrame([{**r, "state_name": STATE_NAMES.get(r["state"], "unknown")} for r in ranges]).to_csv(
        a.out / "route_edges.csv", index=False, encoding="utf-8-sig")
    gpd.GeoDataFrame([{"name": "VenusLine", "length_m": total, "closed": loop}], geometry=[LineString(coords)],
                     crs=a.work_crs).to_file(a.out / "ordered_route.gpkg", layer="ordered_route", driver="GPKG")

    structure_states = {int(v) for v in a.structure_states.split(",")}
    d_full = sample_distances(cum, ranges, a, loop)
    d = d_full[:-1] if loop else d_full  # 周回では終点(=始点と同じ位置)の重複点を作らない
    arr = np.asarray(coords, float)
    e = np.interp(d, cum, arr[:, 0])
    n = np.interp(d, cum, arr[:, 1])

    pad = min(a.loop_pad, 0.45 * total) if loop else 0.0

    def ext(*arrays):
        """周回では、継ぎ目の前後に反対側の点を足した配列を返す(平滑化などを周期的に行うため)。"""
        if not loop:
            return d, list(arrays), slice(None)
        pre, post = d > total - pad, d < pad
        d_ext = np.r_[d[pre] - total, d, d[post] + total]
        out = []
        for x in arrays:
            if isinstance(x, np.ndarray):
                out.append(np.r_[x[pre], x, x[post]])
            else:
                xs = np.empty(len(x), dtype=object)
                xs[:] = list(x)
                out.append(list(xs[pre]) + list(xs) + list(xs[post]))
        k = int(pre.sum())
        return d_ext, out, slice(k, k + len(d))

    if a.smooth_xy_sigma > 0:
        d_x, (e_x, n_x), core = ext(e, n)
        e = local_linear(d_x, e_x, a.smooth_xy_sigma)[0][core]
        n = local_linear(d_x, n_x, a.smooth_xy_sigma)[0][core]
        if not loop:
            e[0], n[0], e[-1], n[-1] = arr[0, 0], arr[0, 1], arr[-1, 0], arr[-1, 1]
    state, is_struct, width_cls = classify_points(d, ranges, structure_states, loop)

    if a.dem:
        tx, ty = tangent_xy(d, e, n, loop, total if loop else None)
        terrain, dem_src, H = sample_dems(e, n, a, (tx, ty))
    else:
        log("[注意] --dem が未指定のため標高は付与しません。")
        terrain, dem_src, H = np.full(len(d), np.nan), np.full(len(d), -1), None
    period = total if loop else None

    def build_heights(terr):
        """DEM標高 terr から道路面標高・勾配・縦断曲率を作る。縦断平滑化に失敗したらv3方式に戻る。"""
        d_x, (t_x, s_x, st_x), core = ext(terr, state, is_struct)
        road_x, source_x, quality_x, runs_ = process_heights(d_x, t_x, s_x, st_x, a)
        road_, source_, quality_ = road_x[core], source_x[core], quality_x[core]
        if loop:
            runs_ = normalize_runs_loop(runs_, total)
        sm = None
        if a.vprofile == "smooth":
            try:
                if not np.isfinite(terr).any():
                    raise RuntimeError("DEM標高がありません")
                trust = (~is_struct) & (np.asarray(source_) != "DEM_despiked")
                sm = smooth_vertical_profile(d, terr, trust, a, loop, total)
            except Exception as exc:  # noqa: BLE001
                log(f"[警告] 縦断平滑化を行えなかったため、v3方式の標高を使います: {exc}")
        if sm is not None:
            road_, grade_, vcurv_ = sm["road"], sm["grade"], sm["vcurv"]
            for k in np.where(sm["free_pt"] & ~is_struct)[0]:
                if source_[k] in ("DEM", "DEM_despiked"):
                    source_[k] = "interpolated_gully"
            for r in runs_:
                r["method"] = "smooth_bridge"
                r["h_before"] = float(np.interp(r["start_m"], d, road_, period=period))
                r["h_after"] = float(np.interp(r["end_m"], d, road_, period=period))
            for lo, hi in sm["free_runs"]:
                runs_.append({"start_m": lo, "end_m": hi, "types": ["gully"], "method": "smooth_bridge",
                              "h_before": float(np.interp(lo, d, road_, period=period)),
                              "h_after": float(np.interp(hi, d, road_, period=period)), "wraps": False})
            runs_ = sorted(runs_, key=lambda r: r["start_m"])
            info = {"mode": "smooth", "method": a.vp_method, "lc_m": a.vp_lc, "lam": a.vp_lam,
                    "huber_m": a.vp_huber, "max_vcurv": a.vp_max_vcurv,
                    "gully_ranges_m": [[round(lo, 1), round(hi, 1)] for lo, hi in sm["free_runs"]],
                    "max_abs_vcurv": float(np.max(np.abs(vcurv_)))}
            if sm["free_runs"]:
                log("DEMが大きく凹む区間(谷渡りとみなしDEMを無視): "
                    + ", ".join(f"{lo:.0f}-{hi:.0f}m" for lo, hi in sm["free_runs"][:12]))
        else:
            d_x, (road_x2,), core2 = ext(road_)
            if np.isfinite(road_).all() and a.grade_sigma > 0:
                grade_ = local_linear(d_x, road_x2, a.grade_sigma)[1][core2]
            else:
                with np.errstate(invalid="ignore"):
                    grade_ = np.gradient(road_x2, d_x)[core2]
            d_x, (g_x,), core3 = ext(grade_)
            with np.errstate(invalid="ignore"):
                vcurv_ = np.gradient(g_x, d_x)[core3]
            info = {"mode": "v3"}
        return road_, source_, quality_, runs_, grade_, vcurv_, info

    if H is not None and a.dem_combine == "median":
        terrain = combine_lateral(H, terrain, "median")
    road, source, quality, runs, grade, vcurv, vp_info = build_heights(terrain)
    if H is not None and a.dem_combine == "snap":
        snapped = combine_lateral(H, terrain, "snap", ref=road)
        log(f"snap: {int((np.abs(snapped - terrain) > 0.05).sum())} / {len(d)} 点で中心線以外のオフセットを採用")
        terrain = snapped
        road, source, quality, runs, grade, vcurv, vp_info = build_heights(terrain)

    d_x, (e_x, n_x), core = ext(e, n)
    heading_x, curvature_x = heading_curvature(d_x, e_x, n_x)
    heading, curvature = heading_x[core], curvature_x[core]

    # 周回: スタート/ゴールラインを指定位置に移す(先頭の地点を入れ替え、距離を振り直す)
    dist_out = d.copy()
    if loop and a.start_at:
        tx, ty = Transformer.from_crs("EPSG:4326", a.work_crs, always_xy=True).transform(*parse_lonlat(a.start_at))
        i0 = int(np.argmin(np.hypot(e - tx, n - ty)))
        log(f"スタート位置を --start-at の最寄り地点(d={d[i0]:.1f}m)に移します。")
        order = np.r_[np.arange(i0, len(d)), np.arange(0, i0)]
        dist_out = (d[order] - d[i0]) % total
        e, n, terrain, road, grade, vcurv, heading, curvature = (
            x[order] for x in (e, n, terrain, road, grade, vcurv, heading, curvature))
        dem_src, is_struct = dem_src[order], is_struct[order]
        state = [state[i] for i in order]
        width_cls = [width_cls[i] for i in order]
        source = [source[i] for i in order]
        quality = [quality[i] for i in order]
        runs = shift_runs(runs, float(d[i0]), total)
    d_rec = dist_out

    lon, lat = to_wgs.transform(e, n)
    origin_e = round(float(e[0]) / 100.0) * 100.0
    origin_n = round(float(n[0]) / 100.0) * 100.0
    rec = pd.DataFrame({
        "seq": np.arange(len(d_rec)), "distance": d_rec,
        "e": e, "n": n, "lon": lon, "lat": lat,
        "x": e - origin_e, "z": n - origin_n,
        "terrainHeight": terrain, "roadHeight": road, "y": road,
        "grade": grade, "vcurvature": vcurv, "heading": heading, "curvature": curvature,
        "type": [STATE_NAMES.get(s_, "unknown") for s_ in state],
        "roadState": pd.Series(state, dtype=object), "isStructure": is_struct,
        "widthClass": pd.Series(width_cls, dtype=object),
        "widthM": pd.Series([WIDTH_NOMINAL_M.get(w) if w else None for w in width_cls], dtype=object),
        "heightSource": source, "quality": quality,
        "demIndex": dem_src,
    })
    log("道路ribbon(左右端)を計算しています...")
    rib = build_ribbon(d_rec, e, n, road, state, width_cls, source, terrain, a, loop, total, origin_e, origin_n)
    for k, v in rib["cols"].items():
        rec[k] = v
    route_info = {"length_m": total, "edges": len(edges), "closed": loop,
                  "controls_node_ids": [int(c) for c in controls]}
    qc = make_qc(rec, runs, a, route_info, loop=loop, total=total)
    qc["vertical_profile"] = clean_json({**vp_info, "dem_combine": a.dem_combine,
                                         "dem_offsets": a.dem_offsets if a.dem_combine != "center" else None})
    qc["ribbon"] = clean_json(rib["info"])
    if rib["info"].get("fold_segments"):
        qc["warnings"].append(f"道路端の折り返しが{rib['info']['fold_segments']}区間あります(ribbon_check.gpkg の issues を確認)。")
    if rib["info"].get("overlap_pairs"):
        qc["warnings"].append(f"離れた区間どうしで道路が重なる箇所が{rib['info']['overlap_pairs']}組あります(ribbon_check.gpkg の issues を確認)。")
    qc["warnings"].extend(rib["info"].get("warnings", []))

    rec.to_csv(a.out / "venusline_points.csv", index=False, encoding="utf-8-sig")
    header = {
        "route": "VenusLine", "closed": loop, "crs": "EPSG:4326", "workCrs": a.work_crs,
        "origin": {"e": origin_e, "n": origin_n, "note": "x = e - origin.e, z = n - origin.n, y = roadHeight"},
        "axes": "Babylon.js(左手系): x=東, y=標高(上), z=北。heading は北から時計回りのrad (mesh.rotation.y にそのまま使える)。",
        "curvatureSign": "右カーブが正 [1/m]",
        "vcurvatureNote": "縦断曲率 [1/m] = d(grade)/d(distance)。谷(凹)で正、尾根(凸)で負",
        "loopNote": ("周回コース: 最後の点の次は最初の点に戻る。終点の重複点は含まない。"
                     " 最後の点から最初の点までの距離は totalDistance_m - 最後のdistance。") if loop else None,
        "interval_m": a.interval, "totalDistance_m": total, "pointCount": len(rec), "ribbon": RIBBON_NOTE,
        "points": rec.round({"distance": 3, "e": 3, "n": 3, "x": 3, "z": 3, "terrainHeight": 3,
                             "roadHeight": 3, "y": 3, "grade": 5, "vcurvature": 6, "heading": 5, "curvature": 6,
                             "lon": 8, "lat": 8, **RIBBON_ROUND}).to_dict("records"),
    }
    (a.out / "venusline_points.json").write_text(
        json.dumps(clean_json(header), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    feats = []
    for r in rec.itertuples():
        z = float(r.roadHeight) if np.isfinite(r.roadHeight) else None
        feats.append({"type": "Feature",
                      "geometry": {"type": "Point", "coordinates": [float(r.lon), float(r.lat)] + ([z] if z is not None else [])},
                      "properties": clean_json({"seq": r.seq, "distance": r.distance, "type": r.type,
                                                "roadHeight": r.roadHeight, "terrainHeight": r.terrainHeight,
                                                "heightSource": r.heightSource, "quality": r.quality})})
    (a.out / "venusline_points.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, allow_nan=False),
        encoding="utf-8")
    (a.out / "qc_report.json").write_text(json.dumps(qc, ensure_ascii=False, indent=2), encoding="utf-8")
    plot_profile(rec, runs, a.out / "profile.png", total if loop else None)
    write_ribbon_outputs(rec, rib, a, origin_e, origin_n, loop, total)

    log("\n--- 品質レポート(抜粋) ---")
    log(f"地点数 {qc['points']} / 最大勾配 {qc['max_abs_grade']} / DEM-道路 RMS {qc['dem_minus_road_rms_m_normal']}")
    if loop and qc.get("loop_seam") and qc.get("loop_seam").get('height_step_m'):
        sm = qc["loop_seam"]
        log(f"継ぎ目: 標高差 {sm['height_step_m']:.3f} m / 進行方向差 {sm['heading_step_deg']:.2f} 度 / 間隔 {sm['gap_m']:.2f} m")
    for w in qc["warnings"]:
        log("[警告] " + w)
    log(f"出力先: {a.out}")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--gpkg", type=Path, required=True, help="QGISで抽出した道路GeoPackage")
        sp.add_argument("--layer", default=None, help="レイヤー名(省略時は先頭レイヤー)")
        sp.add_argument("--out", type=Path, default=Path("output"))
        sp.add_argument("--work-crs", default="EPSG:6676")
        # 1:通常部, 2:庭園部, 3:徒歩道, 4:石段, 5:不明
        sp.add_argument("--f-type", default="N13_002", help="種別フィールド")
        # 1:通常, 2:橋・高架, 3:トンネル, 4:雪囲い, 5:建設中, 6:その他, 7:不明
        sp.add_argument("--f-state", default="N13_004", help="道路状態フィールド")
        # 
        sp.add_argument("--f-level", default="N13_005", help="階層順フィールド")
        # 1:3m未満, 2:3-5.5m, 3:5.5~13m, 4:13~19, 5:19m以上, 6不明
        sp.add_argument("--f-width", default="N13_006", help="幅員区分フィールド")
        # sp.add_argument("--type-keep", default="1", help="残す種別コード(カンマ区切り, 1=通常部。空文字で無効)")
        # 1:種別すべて、 通常部, 2:庭園部, 3:徒歩道, 4:石段, 5:不明
        sp.add_argument("--type-keep", default="1,2,3,4,5", help="残す種別コード(カンマ区切り, 1=通常部。空文字で無効)")
        sp.add_argument("--snap-tol", type=float, default=1.0, help="端点を同一ノードとみなす距離[m]")
        sp.add_argument("--tjunction-tol", type=float, default=1.5, help="T字接続の検出距離[m](0で無効)")
        sp.add_argument("--split-tjunctions", action="store_true", help="T字接続候補で自動分割して接続")

    d = sub.add_parser("diagnose", help="ネットワーク診断")
    common(d)
    d.set_defaults(func=cmd_diagnose)

    b = sub.add_parser("build", help="走行順序化と標高付与")
    common(b)
    b.add_argument("--loop", action="store_true", help="周回コース(始点に戻る閉じた経路)として処理する")
    b.add_argument("--direction", choices=["auto", "cw", "ccw"], default="auto",
                   help="周回方向。cw=時計回り, ccw=反時計回り, auto=経由点の順(経由点なしは時計回り)")
    b.add_argument("--start-at", help="周回のスタート/ゴールライン位置 LON,LAT (道路の途中でもよい)")
    b.add_argument("--loop-pad", type=float, default=600.0,
                   help="周回の継ぎ目で、反対側の点を足して平滑化する長さ[m]")
    b.add_argument("--auto", action="store_true", help="(片道)始点・終点を自動提案(最長経路)に任せる")
    b.add_argument("--start", help="始点 LON,LAT (周回では周回路上の始点)")
    b.add_argument("--end", help="終点 LON,LAT (--loop では不要)")
    b.add_argument("--via", action="append", help="経由点 LON,LAT (複数指定可。周回では通る順)")
    b.add_argument("--max-control-snap", type=float, default=100.0)
    b.add_argument("--allow-backtrack", action="store_true", help="同じ道路を複数回通る経路を許可")
    b.add_argument("--dem", action="append", help="標高GeoTIFF。複数指定時は先に書いたものを優先")
    b.add_argument("--dem-method", choices=["bilinear", "nearest"], default="bilinear")
    b.add_argument("--dem-valid-min", type=float, default=-200.0, help="これ未満の標高はNoData扱い")
    b.add_argument("--dem-valid-max", type=float, default=4000.0, help="これ超の標高はNoData扱い")
    b.add_argument("--interval", type=float, default=1.5, help="地点間隔[m] (弧長。既定1.5)")
    b.add_argument("--min-gap", type=float, default=0.5, help="構造物境界などの必須点とこれ未満の点は間引く[m]")
    b.add_argument("--keep-vertices", action="store_true", help="元ラインの頂点も地点に含める(間隔が不揃いになる)")
    b.add_argument("--smooth-xy-sigma", type=float, default=3.0,
                   help="平面座標の平滑化σ[m] (0で無効)。元ラインの頂点の折れをならす。既定3")
    b.add_argument("--despike-k", type=float, default=5.0)
    b.add_argument("--despike-min-dev", type=float, default=1.0, help="外れ値とみなす最小偏差[m]")
    b.add_argument("--smooth-sigma", type=float, default=12.0, help="標高の平滑化σ[m] (0で無効)")
    b.add_argument("--anchor-slope-sigma", type=float, default=30.0,
                   help="橋・トンネル端点の勾配を推定する窓のσ[m]")
    b.add_argument("--grade-sigma", type=float, default=20.0, help="出力する勾配を計算する窓のσ[m] (0で単純差分)")
    b.add_argument("--vprofile", choices=["smooth", "v3"], default="smooth",
                   help="縦断(標高)の作り方。smooth=縦断平滑化(v4・既定) / v3=従来の局所線形回帰")
    b.add_argument("--vp-method", choices=["l2", "l1"], default="l2",
                   help="l2=曲率が連続に変わる滑らかな縦断 / l1=直線+放物線の連なり(要cvxpy)")
    b.add_argument("--vp-lc", type=float, default=150.0,
                   help="[l2] 平滑化の遮断波長の目安[m]。大きいほど滑らか(DEMから離れる)。100～300で調整")
    b.add_argument("--vp-lam", type=float, default=80.0, help="[l1] 罰則の強さ。大きいほど直線・放物線が長くなる")
    b.add_argument("--vp-huber", type=float, default=0.6, help="Huber損失の境界[m]")
    b.add_argument("--vp-max-vcurv", type=float, default=0.01, help="縦断曲率の上限[1/m] (0.01=曲率半径100m)")
    b.add_argument("--vp-auto-free", type=float, default=1.5,
                   help="DEMが当てはめより この値[m]以上低い区間を谷渡りとみなしDEMを無視する(0で無効)")
    b.add_argument("--vp-free-pad", type=int, default=2, help="谷渡り検出区間の前後に広げるグリッド数")
    b.add_argument("--vp-free-range", action="append", help="DEMを無視する距離範囲 'START,END'[m](複数可)")
    b.add_argument("--vp-grid", type=float, default=5.0, help="縦断平滑化の等間隔グリッド[m]")
    b.add_argument("--dem-offsets", default="-4,-2,0,2,4",
                   help="DEMを横断方向にも取る中心線からのずれ[m]、カンマ区切り(左が正)。--dem-combine が center なら使わない")
    b.add_argument("--dem-combine", choices=["center", "median", "snap"], default="center",
                   help="center=中心線のみ(v3と同じ) / median=各オフセットの中央値 / snap=縦断線形に最も近いオフセット")
    b.add_argument("--structure-states", default="2,3", help="標高を補間する道路状態コード(橋・トンネル)")
    b.add_argument("--structure-method", choices=["hermite", "linear"], default="hermite")
    b.add_argument("--max-grade", type=float, default=0.15, help="勾配の警告・補間制限・縦断平滑化の勾配上限(例 0.15=15%%)")
    # --- 道路ribbon(左右端) ---
    b.add_argument("--road-width", type=float, default=7.0, help="道幅[m] (既定の固定値)")
    b.add_argument("--width-source", choices=["fixed", "class"], default="fixed",
                   help="fixed=--road-width / class=国土数値情報の幅員区分の代表値(WIDTH_NOMINAL_M)")
    b.add_argument("--width-profile", type=Path, default=None,
                   help="区間ごとの道幅CSV (列: s_start,s_end,width[,blend]。s は distance[m])")
    b.add_argument("--width-blend", type=float, default=20.0, help="道幅が変わる区間の前後の移行距離[m]")
    b.add_argument("--ribbon-sigma", type=float, default=4.0,
                   help="接線・曲率を求める局所回帰のσ[m]。小さいほど急カーブを正確に拾うがノイズに弱い")
    b.add_argument("--edge-inner-ratio", type=float, default=0.85,
                   help="カーブ内側の端のオフセットの上限 = 曲率半径 x この値 (小さいほど安全だが幅が狭まりやすい)")
    b.add_argument("--hairpin-mode", choices=["shift", "narrow"], default="shift",
                   help="shift=内側が狭まった分を外側に足して総幅を保つ / narrow=左右対称に狭める")
    b.add_argument("--superelevation-max", type=float, default=0.0,
                   help="片勾配(横断勾配)の最大値。0(既定)なら横断勾配なし。例 0.06=6%%。内側を低く・外側を高くする")
    b.add_argument("--superelevation-full-radius", type=float, default=60.0,
                   help="この曲率半径[m]以下のカーブで片勾配が最大になる(これより緩いカーブは比例して小さくなる)")
    b.add_argument("--superelevation-sigma", type=float, default=15.0, help="片勾配の変化を滑らかにする距離σ[m]")
    b.add_argument("--overlap-min-area", type=float, default=0.05, help="道路の重なりとみなす最小面積[m2]")
    b.add_argument("--tunnel-hint-height", type=float, default=10.0,
                   help="トンネル未登録の目安: DEMが道路面よりこの値[m]以上高い40m以上の区間を報告する")
    b.add_argument("--marker-interval", type=float, default=500.0,
                   help="venusline_markers.csv の距離標の間隔[m] (0で距離標なし。橋・トンネル等の始終点は常に出力)")
    b.set_defaults(func=cmd_build)
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        args.func(args)
    except Exception as exc:  # noqa: BLE001
        print(f"\n[エラー] {exc}", file=sys.stderr)
        raise


if __name__ == "__main__":
    main()
