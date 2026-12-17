// 日本標高表示

// ######################################################################


// const ELEVATION_JSON_URL = "japan_h3_res6_elevation.json";

const ddbase1="https://cdn.jsdelivr.net/gh/fnamuoo/webgl@main/";
const ELEVATION_JSON_URL = ddbase1 + "180/japan_h3_res6_elevation.json";

export var createScene_test_4401 = async function () {
// Babylon.js 9 Playground 用サンプル
// 日本の都道府県境界を球面上に表示し、URLから読み込んだH3 res=6標高データで地形面を描画する。
// H3 res=5の中心は、都道府県ポリゴン内にあるものだけを標本点として表示する。
//
// 入力する標高JSONの形式:
// {
//   "cells": [
//     { "h3": "862e01207ffffff", "NS": 39.3017163,
//       "EW": 141.8538368, "H": 243.9 }
//   ]
// }
//
// 表示仕様:
// - 都道府県の境界線を地形面の上に重ねて表示する。
// - res=6 の H3 セルは六角形（五角形を含む）の面として表示する。res=6 の中心点・点マーカーは表示しない。
// - res=6 セル中心の H をセル中心の高さとして使用し、隣接セルで共有する頂点の高さは周辺セルの H の平均値とする。
// - res=5 の標本点は、中心がいずれかの都道府県ポリゴン内にある場合だけ表示する。
// - res=5 の標本点の高さは、その中心座標を含む res=6 セルの H を使用する。
//   対応セルに標高がない場合は、同じres=5親セルに属する有効なres=6子セルの平均値で補う。
// - 経度方向の反転を補正し、東経が大きいほど画面右側へ移動する。
//
// 操作:
// - 左ドラッグ: 地球を回転
// - ホイール: 拡大・縮小
// - res=5 の標本点をクリック: res=5 / 標高 / 子セル数を表示
// - 標高JSON URLを入力し、「URLから標高JSONを読み込む」を押す。
// - URL取得が使えない場合は、標高JSONファイルをローカルから選択できる。
// - 「県境GeoJSONを読み込む」: ローカルの都道府県境界GeoJSONを選択（自動取得に失敗した場合）
//
// 外部ライブラリ:
// - h3-js v4（unpkg のブラウザ向けバンドルを動的ロード）
// - Babylon.js 9（Playground 標準）
//
// 都道府県境界データ:
// - 国土交通省「国土数値情報（行政区域データ）」を加工した47都道府県GeoJSONを使用。
// - データ提供元: https://geo.maderaojen.me/datasets/jp-prefectures/releases/v1/2026-08-04.1/data.geojson

    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.012, 0.022, 0.045, 1.0);

    // ------------------------------------------------------------
    // 表示設定
    // ------------------------------------------------------------
    const GLOBE_RADIUS = 100.0;
    const EARTH_RADIUS_M = 6371000.0;
    const VERTICAL_EXAGGERATION = 10.0;
    const HEIGHT_SCALE = GLOBE_RADIUS / EARTH_RADIUS_M * VERTICAL_EXAGGERATION;

    // 県境線は標高面より少し上に配置して、地形面に埋もれないようにする。
    const PREF_LINE_LIFT = 0.28;

    // res=5 の標本点の大きさと、地形面からのわずかな浮かせ量。
    const RES5_NODE_DIAMETER = 1.15;
    const RES5_NODE_LIFT = 0.42;

    // 日本付近が球の正面（+Z方向）に来るように設定する。
    const MAP_CENTER_LAT = 35.5;
    const MAP_CENTER_LON = 137.5;
    const MAP_CENTER_LAT_RAD = BABYLON.Tools.ToRadians(MAP_CENTER_LAT);

    const H3_SCRIPT_URL = "https://unpkg.com/h3-js";
    const PREFECTURE_GEOJSON_URL =
        "https://geo.maderaojen.me/datasets/jp-prefectures/releases/v1/2026-08-04.1/data.geojson";

    // 標高JSONのURLを固定したい場合はここに設定する。
    // 空文字の場合は、画面上のURL入力欄からURLを指定する。
    // const ELEVATION_JSON_URL = "japan_h3_res6_elevation.json";

    // ------------------------------------------------------------
    // h3-js v4 を読み込む
    // ------------------------------------------------------------
    function loadScript(src) {
        return new Promise(function (resolve, reject) {
            if (window.h3 && typeof window.h3.cellToParent === "function") {
                resolve();
                return;
            }

            const existing = document.querySelector('script[data-h3-js="true"]');
            if (existing) {
                existing.addEventListener("load", resolve, { once: true });
                existing.addEventListener("error", reject, { once: true });
                return;
            }

            const script = document.createElement("script");
            script.src = src;
            script.async = true;
            script.dataset.h3Js = "true";
            script.onload = resolve;
            script.onerror = function () {
                reject(new Error("h3-js を読み込めませんでした: " + src));
            };
            document.head.appendChild(script);
        });
    }

    // ------------------------------------------------------------
    // カメラ・ライト・地球
    // ------------------------------------------------------------
    const camera = new BABYLON.ArcRotateCamera(
        "camera",
        Math.PI / 2,
        Math.PI / 2,
        255,
        BABYLON.Vector3.Zero(),
        scene
    );
    camera.attachControl(engine.getRenderingCanvas(), true);
    camera.lowerRadiusLimit = 105; // 115;
    camera.upperRadiusLimit = 650;
    camera.wheelPrecision = 10; // 35;
    camera.panningSensibility = 0;
    camera.minZ = 0.1;

    const hemi = new BABYLON.HemisphericLight(
        "hemiLight",
        new BABYLON.Vector3(0, 1, 0),
        scene
    );
    hemi.intensity = 0.85;

    const keyLight = new BABYLON.PointLight(
        "keyLight",
        new BABYLON.Vector3(-70, 90, 180),
        scene
    );
    keyLight.intensity = 0.65;

    const globe = BABYLON.MeshBuilder.CreateSphere(
        "japanGlobe",
        { diameter: GLOBE_RADIUS * 2, segments: 96 },
        scene
    );
    const globeMaterial = new BABYLON.StandardMaterial("globeMaterial", scene);
    globeMaterial.diffuseColor = new BABYLON.Color3(0.025, 0.065, 0.11);
    globeMaterial.specularColor = new BABYLON.Color3(0.12, 0.18, 0.24);
    globeMaterial.emissiveColor = new BABYLON.Color3(0.006, 0.012, 0.022);
    globe.material = globeMaterial;
    globe.isPickable = false;

    // ------------------------------------------------------------
    // 画面上の操作パネル
    // ------------------------------------------------------------
    const panel = document.createElement("div");
    panel.style.cssText = [
        "position:fixed", "top:12px", "left:12px", "z-index:10000",
        "max-width:390px", "padding:12px", "border-radius:8px",
        "background:rgba(7,16,30,0.91)", "color:#edf5ff",
        "font:13px/1.5 sans-serif", "box-shadow:0 2px 14px rgba(0,0,0,.4)"
    ].join(";");

    const heading = document.createElement("div");
    heading.textContent = "日本の標高地形 / H3 res=6 + res=5 標本点";
    heading.style.cssText = "font-weight:700;font-size:15px;margin-bottom:8px";
    panel.appendChild(heading);

    function makeButton(label) {
        const button = document.createElement("button");
        button.textContent = label;
        button.style.cssText = [
            "margin:0 6px 6px 0", "padding:6px 9px", "border:1px solid #789",
            "border-radius:5px", "background:#263c58", "color:white", "cursor:pointer"
        ].join(";");
        panel.appendChild(button);
        return button;
    }

    const elevationUrlInput = document.createElement("input");
    elevationUrlInput.type = "url";
    elevationUrlInput.value = ELEVATION_JSON_URL;
    elevationUrlInput.placeholder = "標高JSONのURLを入力（例: https://example.com/japan_h3_res6_elevation.json）";
    elevationUrlInput.style.cssText = [
        "display:block", "box-sizing:border-box", "width:100%", "margin:0 0 7px 0",
        "padding:7px", "border:1px solid #789", "border-radius:5px",
        "background:#102238", "color:#edf5ff", "font:12px sans-serif"
    ].join(";");
    panel.appendChild(elevationUrlInput);

    const loadElevationUrlButton = makeButton("URLから標高JSONを読み込む");
    const loadElevationButton = makeButton("標高JSONファイルを選択");
    const loadBoundaryButton = makeButton("県境GeoJSONを読み込む");
    const resetCameraButton = makeButton("視点をリセット");

    const status = document.createElement("div");
    status.textContent = "h3-js を読み込んでいます...";
    status.style.cssText = "margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere";
    panel.appendChild(status);

    const legend = document.createElement("div");
    legend.style.cssText = "margin-top:8px;padding-top:7px;border-top:1px solid #456";
    legend.innerHTML =
        "標高面: <span style='color:#48a9ed'>低地</span> → " +
        "<span style='color:#42c78b'>丘陵</span> → " +
        "<span style='color:#e7d64e'>山地</span> → " +
        "<span style='color:#f36b37'>高山</span><br>" +
        "<span style='color:#ffb52e'>●</span> res=5 標本点（都道府県内のみ）<br>" +
        "res=6中心点は非表示。標高の高さは縦方向に" + VERTICAL_EXAGGERATION + "倍して表示。";
    panel.appendChild(legend);
    document.body.appendChild(panel);

    const elevationInput = document.createElement("input");
    elevationInput.type = "file";
    elevationInput.accept = ".json,application/json";
    elevationInput.style.display = "none";
    document.body.appendChild(elevationInput);

    const boundaryInput = document.createElement("input");
    boundaryInput.type = "file";
    boundaryInput.accept = ".geojson,.json,application/geo+json,application/json";
    boundaryInput.style.display = "none";
    document.body.appendChild(boundaryInput);

    // ------------------------------------------------------------
    // 緯度・経度を球面上のXYZ座標へ変換
    // ------------------------------------------------------------
    function geoToGlobe(lat, lon, radius) {
        const latRad = BABYLON.Tools.ToRadians(lat);

        // Babylon.jsの左手座標系で、カメラは初期状態で球の+Z側から原点を見る。
        // この視点ではワールド座標の-X方向が画面右になるため、経度差の符号を反転する。
        // これにより東経が大きい地点ほど画面右、西側ほど画面左に配置される。
        const lonDiff = BABYLON.Tools.ToRadians(MAP_CENTER_LON - lon);

        const sinLat = Math.sin(latRad);
        const cosLat = Math.cos(latRad);
        const sinLon = Math.sin(lonDiff);
        const cosLon = Math.cos(lonDiff);
        const sinCenterLat = Math.sin(MAP_CENTER_LAT_RAD);
        const cosCenterLat = Math.cos(MAP_CENTER_LAT_RAD);

        const x = radius * cosLat * sinLon;
        const y = radius * (sinLat * cosCenterLat - cosLat * cosLon * sinCenterLat);
        const z = radius * (sinLat * sinCenterLat + cosLat * cosLon * cosCenterLat);

        return new BABYLON.Vector3(x, y, z);
    }

    // ------------------------------------------------------------
    // 標高を色に変換
    // ------------------------------------------------------------
    function elevationColor(height) {
        const stops = [
            [-10,  [0.20, 0.55, 0.94]],
            [100,  [0.18, 0.76, 0.73]],
            [500,  [0.24, 0.80, 0.40]],
            [1000, [0.91, 0.84, 0.20]],
            [1500, [1.00, 0.55, 0.15]],
            [2000, [0.95, 0.27, 0.15]],
            [2700, [0.90, 0.78, 0.78]]
        ];

        if (height <= stops[0][0]) return stops[0][1];
        if (height >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];

        for (let i = 0; i < stops.length - 1; i++) {
            const a = stops[i];
            const b = stops[i + 1];
            if (height >= a[0] && height <= b[0]) {
                const t = (height - a[0]) / (b[0] - a[0]);
                return [
                    a[1][0] + (b[1][0] - a[1][0]) * t,
                    a[1][1] + (b[1][1] - a[1][1]) * t,
                    a[1][2] + (b[1][2] - a[1][2]) * t
                ];
            }
        }
        return [1, 1, 1];
    }

    // ------------------------------------------------------------
    // 標高データ・描画オブジェクトの管理
    // ------------------------------------------------------------
    let h3Api = null;
    let elevationByH3 = new Map();
    let renderedRes5Nodes = [];
    let terrainMesh = null;
    let res5NodeMesh = null;
    let prefectureLineMesh = null;
    let prefectureGeoJSON = null;
    let boundaryStatusText = "都道府県境界: 未読込";
    let terrainStatusText = "標高JSON: 未読込";
    let terrainMetricsText = "";
    const boundaryElevationCache = new Map();

    function updateStatus(extraText) {
        const lines = [
            h3Api ? "h3-js: 読込済み" : "h3-js: 未読込",
            boundaryStatusText,
            terrainStatusText
        ];
        if (extraText) lines.push(extraText);
        status.textContent = lines.join("\n");
    }

    // ------------------------------------------------------------
    // 頂点の緯度・経度をキー化する
    // 隣接するH3セルが同じ頂点を共有する場合に標高を平均するために使う。
    // ------------------------------------------------------------
    function vertexKey(lat, lon) {
        return Number(lat).toFixed(7) + "," + Number(lon).toFixed(7);
    }

    // ------------------------------------------------------------
    // res=6 のH3セルを面メッシュとして生成
    // ------------------------------------------------------------
    function buildRes6Terrain(cells) {
        const validCells = [];
        let missingHeightCount = 0;
        let invalidCellCount = 0;

        for (const row of cells) {
            if (!row || typeof row.h3 !== "string") {
                invalidCellCount++;
                continue;
            }

            const lat = Number(row.NS);
            const lon = Number(row.EW);
            const height = Number(row.H);

            if (row.H === null || row.H === undefined || row.H === "" || !Number.isFinite(height)) {
                missingHeightCount++;
                continue;
            }
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
                invalidCellCount++;
                continue;
            }

            try {
                if (!h3Api.isValidCell(row.h3) || h3Api.getResolution(row.h3) !== 6) {
                    invalidCellCount++;
                    continue;
                }
            } catch (error) {
                invalidCellCount++;
                continue;
            }

            validCells.push({
                h3: row.h3,
                lat: lat,
                lon: lon,
                height: height,
                boundary: h3Api.cellToBoundary(row.h3)
            });
        }

        if (validCells.length === 0) {
            throw new Error("有効なres=6標高セルがありません。");
        }

        // 同じ地理座標の頂点に接するセルの標高を平均する。
        // これにより、隣接セル間の共有辺が同じ高さになり、面の隙間を抑えられる。
        const vertexHeightStats = new Map();
        for (const cell of validCells) {
            for (const point of cell.boundary) {
                const key = vertexKey(point[0], point[1]);
                let stat = vertexHeightStats.get(key);
                if (!stat) {
                    stat = { sum: 0, count: 0 };
                    vertexHeightStats.set(key, stat);
                }
                stat.sum += cell.height;
                stat.count++;
            }
        }

        const positions = [];
        const colors = [];
        const indices = [];

        function addVertex(point, height) {
            const radius = GLOBE_RADIUS + height * HEIGHT_SCALE;
            const p = geoToGlobe(point[0], point[1], radius);
            const color = elevationColor(height);
            const index = positions.length / 3;

            positions.push(p.x, p.y, p.z);
            colors.push(color[0], color[1], color[2], 1.0);
            return index;
        }

        function addOutwardTriangle(centerIndex, aIndex, bIndex) {
            const a = new BABYLON.Vector3(
                positions[aIndex * 3], positions[aIndex * 3 + 1], positions[aIndex * 3 + 2]
            );
            const b = new BABYLON.Vector3(
                positions[bIndex * 3], positions[bIndex * 3 + 1], positions[bIndex * 3 + 2]
            );
            const c = new BABYLON.Vector3(
                positions[centerIndex * 3], positions[centerIndex * 3 + 1], positions[centerIndex * 3 + 2]
            );

            const ab = b.subtract(c);
            const ac = a.subtract(c);
            const normal = BABYLON.Vector3.Cross(ac, ab);
            const outward = c.add(a).add(b);

            // 経度反転後も面の表側が球の外向きになるように三角形の順序を補正する。
            if (BABYLON.Vector3.Dot(normal, outward) >= 0) {
                indices.push(centerIndex, aIndex, bIndex);
            } else {
                indices.push(centerIndex, bIndex, aIndex);
            }
        }

        for (const cell of validCells) {
            const centerIndex = addVertex([cell.lat, cell.lon], cell.height);
            const boundaryIndices = [];

            for (const point of cell.boundary) {
                const stat = vertexHeightStats.get(vertexKey(point[0], point[1]));
                const vertexHeight = stat && stat.count > 0
                    ? stat.sum / stat.count
                    : cell.height;
                boundaryIndices.push(addVertex(point, vertexHeight));
            }

            // セル中心と隣り合う2頂点を結ぶ三角形で、六角形（または五角形）を構成する。
            for (let i = 0; i < boundaryIndices.length; i++) {
                const next = (i + 1) % boundaryIndices.length;
                addOutwardTriangle(centerIndex, boundaryIndices[i], boundaryIndices[next]);
            }
        }

        if (terrainMesh) {
            terrainMesh.dispose();
            terrainMesh = null;
        }

        const vertexData = new BABYLON.VertexData();
        vertexData.positions = positions;
        vertexData.indices = indices;
        vertexData.colors = colors;
        vertexData.normals = [];
        BABYLON.VertexData.ComputeNormals(positions, indices, vertexData.normals);

        terrainMesh = new BABYLON.Mesh("h3Res6ElevationSurface", scene);
        vertexData.applyToMesh(terrainMesh, true);

        const terrainMaterial = new BABYLON.StandardMaterial("h3TerrainMaterial", scene);
        terrainMaterial.diffuseColor = BABYLON.Color3.White();
        terrainMaterial.specularColor = new BABYLON.Color3(0.08, 0.08, 0.08);
        terrainMaterial.emissiveColor = new BABYLON.Color3(0.10, 0.10, 0.10);
        terrainMaterial.useVertexColors = true;
        terrainMaterial.backFaceCulling = false;
        terrainMesh.material = terrainMaterial;
        terrainMesh.isPickable = false;
        terrainMesh.renderingGroupId = 1;

        const minHeight = Math.min.apply(null, validCells.map(cell => cell.height));
        const maxHeight = Math.max.apply(null, validCells.map(cell => cell.height));

        return {
            validCells: validCells,
            missingHeightCount: missingHeightCount,
            invalidCellCount: invalidCellCount,
            minHeight: minHeight,
            maxHeight: maxHeight
        };
    }

    // ------------------------------------------------------------
    // GeoJSONの都道府県ポリゴンに点が含まれるか判定する
    // 座標順はGeoJSON標準の [経度, 緯度]。
    // Polygonの内側リング（穴）は除外する。
    // ------------------------------------------------------------
    function pointOnRingSegment(lon, lat, a, b) {
        const ax = Number(a[0]);
        const ay = Number(a[1]);
        const bx = Number(b[0]);
        const by = Number(b[1]);
        const cross = (lon - ax) * (by - ay) - (lat - ay) * (bx - ax);
        const tolerance = 1e-9;
        if (Math.abs(cross) > tolerance) return false;
        return lon >= Math.min(ax, bx) - tolerance &&
            lon <= Math.max(ax, bx) + tolerance &&
            lat >= Math.min(ay, by) - tolerance &&
            lat <= Math.max(ay, by) + tolerance;
    }

    function pointInRing(lon, lat, ring) {
        if (!Array.isArray(ring) || ring.length < 3) return false;
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const a = ring[j];
            const b = ring[i];
            if (!a || !b) continue;
            if (pointOnRingSegment(lon, lat, a, b)) return true;

            const xi = Number(b[0]);
            const yi = Number(b[1]);
            const xj = Number(a[0]);
            const yj = Number(a[1]);
            const crosses = ((yi > lat) !== (yj > lat)) &&
                (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
            if (crosses) inside = !inside;
        }
        return inside;
    }

    function pointInPolygonCoordinates(lon, lat, coordinates) {
        if (!Array.isArray(coordinates) || coordinates.length === 0) return false;
        if (!pointInRing(lon, lat, coordinates[0])) return false;
        // 2番目以降のリングは穴。穴の中にある点はポリゴン外とする。
        for (let i = 1; i < coordinates.length; i++) {
            if (pointInRing(lon, lat, coordinates[i])) return false;
        }
        return true;
    }

    function geometryContainsPoint(geometry, lon, lat) {
        if (!geometry) return false;
        if (geometry.type === "Polygon") {
            return pointInPolygonCoordinates(lon, lat, geometry.coordinates);
        }
        if (geometry.type === "MultiPolygon") {
            return (geometry.coordinates || []).some(function (polygon) {
                return pointInPolygonCoordinates(lon, lat, polygon);
            });
        }
        if (geometry.type === "GeometryCollection") {
            return (geometry.geometries || []).some(function (child) {
                return geometryContainsPoint(child, lon, lat);
            });
        }
        return false;
    }

    function getPrefectureName(feature) {
        const properties = feature && feature.properties ? feature.properties : {};
        return properties.name || properties.NAME_1 || properties.N03_001 ||
            properties.prefecture || properties.PREF_NAME || "都道府県";
    }

    function findContainingPrefecture(lat, lon) {
        if (!prefectureGeoJSON) return null;
        const features = prefectureGeoJSON.type === "FeatureCollection"
            ? (prefectureGeoJSON.features || [])
            : (prefectureGeoJSON.type === "Feature" ? [prefectureGeoJSON] : []);
        for (const feature of features) {
            if (feature && geometryContainsPoint(feature.geometry, lon, lat)) {
                return getPrefectureName(feature);
            }
        }
        return null;
    }

    // ------------------------------------------------------------
    // res=6 の子セルを res=5 の親セルごとに集約し、
    // 中心点が都道府県ポリゴン内にある res=5 セルだけを標本点にする
    // ------------------------------------------------------------
    function buildRes5Nodes(validCells) {
        const grouped = new Map();

        for (const cell of validCells) {
            // h3-js の res=5 でノード配置
            const parentIndex = h3Api.cellToParent(cell.h3, 5);
            // h3-js の res=4 (間隔広め) でノード配置
            // const parentIndex = h3Api.cellToParent(cell.h3, 4);
            let group = grouped.get(parentIndex);
            if (!group) {
                group = { sum: 0, count: 0 };
                grouped.set(parentIndex, group);
            }
            group.sum += cell.height;
            group.count++;
        }

        const nodes = [];
        for (const [parentIndex, group] of grouped.entries()) {
            const center = h3Api.cellToLatLng(parentIndex);
            const prefectureName = findContainingPrefecture(center[0], center[1]);

            // res=5セル中心が都道府県ポリゴン内にない場合は標本点を作らない。
            if (!prefectureName) continue;

            // res=5セル中心を含むres=6セルの標高をそのまま使用する。
            // そのres=6セルに標高値がない場合だけ、親セル内の有効な子セル平均で補う。
            let nodeHeight = group.sum / group.count;
            let heightSource = "res6-child-mean-fallback";
            try {
                const sampleCellIndex = h3Api.latLngToCell(center[0], center[1], 6);
                const sampleCell = elevationByH3.get(sampleCellIndex);
                if (sampleCell) {
                    nodeHeight = sampleCell.height;
                    heightSource = "res6-cell-at-res5-center";
                }
            } catch (error) {
                // H3検索に失敗した場合は有効な子セルの平均標高を使う。
            }

            nodes.push({
                h3: parentIndex,
                lat: center[0],
                lon: center[1],
                height: nodeHeight,
                heightSource: heightSource,
                childCount: group.count,
                prefecture: prefectureName
            });
        }

        nodes.sort((a, b) => a.h3.localeCompare(b.h3));

        if (res5NodeMesh) {
            res5NodeMesh.dispose();
            res5NodeMesh = null;
        }
        renderedRes5Nodes = nodes;

        // 都道府県内に標本点がない場合は、空のメッシュを作らない。
        if (nodes.length === 0) return nodes;

        // res=5 の中心点だけを描画する。res=6 の中心点マーカーは作成しない。
        const matrices = new Float32Array(nodes.length * 16);
        const rotation = BABYLON.Quaternion.Identity();
        const scale = new BABYLON.Vector3(
            RES5_NODE_DIAMETER,
            RES5_NODE_DIAMETER,
            RES5_NODE_DIAMETER
        );

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const radius = GLOBE_RADIUS + node.height * HEIGHT_SCALE + RES5_NODE_LIFT;
            const position = geoToGlobe(node.lat, node.lon, radius);
            const matrix = BABYLON.Matrix.Compose(scale, rotation, position);
            matrix.copyToArray(matrices, i * 16);
        }

        res5NodeMesh = BABYLON.MeshBuilder.CreateSphere(
            "h3Res5SampleNodes",
            { diameter: 0.05, segments: 4 },
            scene
        );
        const nodeMaterial = new BABYLON.StandardMaterial("res5NodeMaterial", scene);
        nodeMaterial.diffuseColor = new BABYLON.Color3(1.0, 0.62, 0.12);
        nodeMaterial.emissiveColor = new BABYLON.Color3(0.65, 0.23, 0.025);
        nodeMaterial.specularColor = new BABYLON.Color3(0.35, 0.25, 0.12);
        res5NodeMesh.material = nodeMaterial;
        res5NodeMesh.thinInstanceSetBuffer("matrix", matrices, 16, false);
        res5NodeMesh.thinInstanceRefreshBoundingInfo(true);
        res5NodeMesh.thinInstanceEnablePicking = true;
        res5NodeMesh.isPickable = true;
        res5NodeMesh.renderingGroupId = 3;

        return nodes;
    }

    // 都道府県境界または標高データの読み込み後に、標本点を再生成する。
    function refreshRes5Nodes() {
        if (!prefectureGeoJSON || elevationByH3.size === 0) {
            if (res5NodeMesh) {
                res5NodeMesh.dispose();
                res5NodeMesh = null;
            }
            renderedRes5Nodes = [];
            terrainStatusText = terrainMetricsText
                ? terrainMetricsText + "\n標本点: 都道府県境界と標高データの両方が必要です"
                : terrainStatusText;
            return [];
        }

        const nodes = buildRes5Nodes(Array.from(elevationByH3.values()));
        terrainStatusText = terrainMetricsText +
            "\n標本点: res=5 " + nodes.length.toLocaleString() + " 点（都道府県内のみ）" +
            "\n標本点の高さ: 中心を含むres=6セルのH";
        return nodes;
    }

    // ------------------------------------------------------------
    // 都道府県境界の位置に対応する標高を推定
    // ------------------------------------------------------------
    function estimateBoundaryElevation(lat, lon) {
        if (!h3Api || elevationByH3.size === 0) return 0;

        let targetCell;
        try {
            targetCell = h3Api.latLngToCell(lat, lon, 6);
        } catch (error) {
            return 0;
        }

        if (boundaryElevationCache.has(targetCell)) {
            return boundaryElevationCache.get(targetCell);
        }

        let candidates = [];
        try {
            candidates = h3Api.gridDisk(targetCell, 1);
        } catch (error) {
            candidates = [targetCell];
        }

        const cosLat = Math.cos(BABYLON.Tools.ToRadians(lat));
        let weightedSum = 0;
        let weightSum = 0;

        for (const index of candidates) {
            const cell = elevationByH3.get(index);
            if (!cell) continue;

            const dLat = lat - cell.lat;
            let dLon = lon - cell.lon;
            if (dLon > 180) dLon -= 360;
            if (dLon < -180) dLon += 360;
            const distanceSquared = dLat * dLat + (dLon * cosLat) * (dLon * cosLat);
            const weight = 1 / (distanceSquared + 0.00002);

            weightedSum += cell.height * weight;
            weightSum += weight;
        }

        const height = weightSum > 0 ? weightedSum / weightSum : 0;
        boundaryElevationCache.set(targetCell, height);
        return height;
    }

    // ------------------------------------------------------------
    // GeoJSON の境界線を地形面に沿わせて描画
    // ------------------------------------------------------------
    function drawPrefectureBoundaries(geojson) {
        prefectureGeoJSON = geojson;

        const features = geojson.type === "FeatureCollection"
            ? geojson.features
            : (geojson.type === "Feature" ? [geojson] : []);

        const lines = [];
        let ringCount = 0;

        function addRing(ring) {
            if (!Array.isArray(ring) || ring.length < 2) return;

            const points = [];
            for (let i = 0; i < ring.length - 1; i++) {
                const a = ring[i];
                const b = ring[i + 1];
                const lonA = Number(a[0]);
                const latA = Number(a[1]);
                const lonB = Number(b[0]);
                const latB = Number(b[1]);
                if (![lonA, latA, lonB, latB].every(Number.isFinite)) continue;

                // 長い線分は約15kmごとに補間し、球面上で境界線が直線的に見えないようにする。
                const meanLatRad = BABYLON.Tools.ToRadians((latA + latB) * 0.5);
                const dLatKm = (latB - latA) * 111.32;
                const dLonKm = (lonB - lonA) * 111.32 * Math.cos(meanLatRad);
                const distanceKm = Math.sqrt(dLatKm * dLatKm + dLonKm * dLonKm);
                const steps = Math.max(1, Math.ceil(distanceKm / 15));

                for (let s = 0; s < steps; s++) {
                    const t = s / steps;
                    const lat = latA + (latB - latA) * t;
                    const lon = lonA + (lonB - lonA) * t;
                    const height = estimateBoundaryElevation(lat, lon);
                    const radius = GLOBE_RADIUS + height * HEIGHT_SCALE + PREF_LINE_LIFT;
                    points.push(geoToGlobe(lat, lon, radius));
                }
            }

            // GeoJSONリングの最後の座標を追加して閉じる。
            const last = ring[ring.length - 1];
            if (last && Number.isFinite(Number(last[0])) && Number.isFinite(Number(last[1]))) {
                const lon = Number(last[0]);
                const lat = Number(last[1]);
                const height = estimateBoundaryElevation(lat, lon);
                const radius = GLOBE_RADIUS + height * HEIGHT_SCALE + PREF_LINE_LIFT;
                points.push(geoToGlobe(lat, lon, radius));
            }

            if (points.length >= 2) {
                lines.push(points);
                ringCount++;
            }
        }

        function addPolygon(coordinates) {
            if (!Array.isArray(coordinates)) return;
            for (const ring of coordinates) addRing(ring);
        }

        function addGeometry(geometry) {
            if (!geometry) return;
            if (geometry.type === "Polygon") {
                addPolygon(geometry.coordinates);
            } else if (geometry.type === "MultiPolygon") {
                for (const polygon of geometry.coordinates) addPolygon(polygon);
            } else if (geometry.type === "GeometryCollection") {
                for (const child of geometry.geometries || []) addGeometry(child);
            }
        }

        for (const feature of features || []) {
            addGeometry(feature.geometry);
        }

        if (lines.length === 0) {
            throw new Error("GeoJSONから都道府県境界を取得できませんでした。");
        }

        if (prefectureLineMesh) {
            prefectureLineMesh.dispose();
            prefectureLineMesh = null;
        }

        prefectureLineMesh = BABYLON.MeshBuilder.CreateLineSystem(
            "prefectureBoundaries",
            { lines: lines, updatable: false },
            scene
        );
        prefectureLineMesh.color = new BABYLON.Color3(0.93, 0.96, 1.0);
        prefectureLineMesh.alpha = 0.95;
        prefectureLineMesh.isPickable = false;
        prefectureLineMesh.renderingGroupId = 2;

        boundaryStatusText = "都道府県境界: 描画済み（境界リング " + ringCount.toLocaleString() + " 本）";
        // 標高データが先に読み込まれていた場合も、都道府県内のres=5標本点を再生成する。
        refreshRes5Nodes();
    }

    async function loadBoundaryFromUrl() {
        try {
            boundaryStatusText = "都道府県境界: GeoJSON取得中";
            updateStatus();
            const response = await fetch(PREFECTURE_GEOJSON_URL);
            if (!response.ok) throw new Error("HTTP " + response.status);
            const geojson = await response.json();
            drawPrefectureBoundaries(geojson);
            updateStatus("出典: 国土交通省・国土数値情報（行政区域データ）加工データ");
        } catch (error) {
            console.warn("都道府県境界の自動取得に失敗しました。", error);
            boundaryStatusText = "都道府県境界: 自動取得失敗。GeoJSONを選択してください";
            updateStatus();
        }
    }

    // ------------------------------------------------------------
    // 標高JSONを読み込み、res=6地形面とres=5標本点を再構築
    // ------------------------------------------------------------
    function drawElevationTerrain(jsonData) {
        const cells = Array.isArray(jsonData) ? jsonData : jsonData.cells;
        if (!Array.isArray(cells)) {
            throw new Error("JSON内にcells配列がありません。");
        }

        const terrainInfo = buildRes6Terrain(cells);
        elevationByH3 = new Map();
        for (const cell of terrainInfo.validCells) {
            elevationByH3.set(cell.h3, cell);
        }
        boundaryElevationCache.clear();

        terrainMetricsText =
            "標高面: res=6 " + terrainInfo.validCells.length.toLocaleString() + " セル" +
            "（入力 " + cells.length.toLocaleString() + " 件）" +
            "\n標高範囲: " + terrainInfo.minHeight.toFixed(1) + " ～ " + terrainInfo.maxHeight.toFixed(1) + " m" +
            "\n欠損H: " + terrainInfo.missingHeightCount + " 件 / 不正・解像度違い: " + terrainInfo.invalidCellCount + " 件" +
            "\n標高の高さ倍率: " + VERTICAL_EXAGGERATION + " 倍";

        // 県境GeoJSONを先に取得していた場合、地形面に沿う高さで境界線を引き直す。
        if (prefectureGeoJSON) {
            drawPrefectureBoundaries(prefectureGeoJSON);
        } else {
            refreshRes5Nodes();
        }

        updateStatus();
        console.log("res=6 terrain cells:", terrainInfo.validCells.length);
        console.log("res=5 sample nodes:", renderedRes5Nodes.length);
        console.log("missing elevation values:", terrainInfo.missingHeightCount);
    }

    // ------------------------------------------------------------
    // URL / ローカルファイルから標高JSONを読み込む
    // ------------------------------------------------------------
    async function loadElevationFromUrl(urlValue) {
        const url = String(urlValue || "").trim();
        if (!url) {
            throw new Error("標高JSONのURLを入力してください。");
        }

        terrainStatusText = "標高JSON: URLから取得中";
        updateStatus();

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error("標高JSONの取得に失敗しました（HTTP " + response.status + "）。");
        }

        const jsonData = await response.json();
        drawElevationTerrain(jsonData);
        terrainStatusText += "\n取得元: " + url;
        updateStatus();
    }

    loadElevationUrlButton.addEventListener("click", async function () {
        try {
            await loadElevationFromUrl(elevationUrlInput.value);
        } catch (error) {
            console.error(error);
            terrainStatusText = "標高JSON: URL取得失敗 - " + error.message +
                "\nURL先サーバーがCORSを許可しているか確認してください。";
            updateStatus();
        }
    });

    loadElevationButton.addEventListener("click", function () {
        elevationInput.click();
    });

    elevationInput.addEventListener("change", async function () {
        const file = elevationInput.files && elevationInput.files[0];
        if (!file) return;

        try {
            terrainStatusText = "標高JSON: 読込中";
            updateStatus();
            const jsonData = JSON.parse(await file.text());
            drawElevationTerrain(jsonData);
        } catch (error) {
            console.error(error);
            terrainStatusText = "標高JSON: 読込失敗 - " + error.message;
            updateStatus();
        }
        elevationInput.value = "";
    });

    loadBoundaryButton.addEventListener("click", function () {
        boundaryInput.click();
    });

    boundaryInput.addEventListener("change", async function () {
        const file = boundaryInput.files && boundaryInput.files[0];
        if (!file) return;

        try {
            boundaryStatusText = "都道府県境界: 読込中";
            updateStatus();
            const geojson = JSON.parse(await file.text());
            drawPrefectureBoundaries(geojson);
            updateStatus();
        } catch (error) {
            console.error(error);
            boundaryStatusText = "都道府県境界: 読込失敗 - " + error.message;
            updateStatus();
        }
        boundaryInput.value = "";
    });

    resetCameraButton.addEventListener("click", function () {
        camera.alpha = Math.PI / 2;
        camera.beta = Math.PI / 2;
        camera.radius = 255;
        camera.target.copyFrom(BABYLON.Vector3.Zero());
    });

    // res=5 標本点をクリックしたときに属性を表示する。
    scene.onPointerObservable.add(function (pointerInfo) {
        if (pointerInfo.type !== BABYLON.PointerEventTypes.POINTERPICK) return;
        const pick = pointerInfo.pickInfo;
        if (!pick || !pick.hit || pick.pickedMesh !== res5NodeMesh) return;

        const index = pick.thinInstanceIndex;
        if (index === undefined || index < 0 || index >= renderedRes5Nodes.length) return;

        const node = renderedRes5Nodes[index];
        updateStatus(
            "選択した標本点" +
            "\nH3 res=5: " + node.h3 +
            "\n緯度(NS): " + node.lat.toFixed(7) +
            "\n経度(EW): " + node.lon.toFixed(7) +
            "\n標高: " + node.height.toFixed(2) + " m" +
            "\n都道府県: " + node.prefecture +
            "\n標高データ: " + node.heightSource +
            "\n集約したres=6子セル: " + node.childCount + " 件"
        );
    });

    // ------------------------------------------------------------
    // h3-js 読み込み完了後、各データを読み込む
    // ------------------------------------------------------------
    try {
        await loadScript(H3_SCRIPT_URL);
        h3Api = window.h3;
        if (!h3Api || typeof h3Api.cellToBoundary !== "function" || typeof h3Api.cellToParent !== "function") {
            throw new Error("h3-js v4 のAPIを確認できません。");
        }
        updateStatus("標高JSONを読み込んでください。");
    } catch (error) {
        console.error(error);
        status.textContent = "h3-js の読み込みに失敗しました。ネットワーク接続を確認してください。\n" + error.message;
    }

    if (h3Api) {
        loadBoundaryFromUrl();

        if (ELEVATION_JSON_URL) {
            try {
                await loadElevationFromUrl(ELEVATION_JSON_URL);
            } catch (error) {
                console.warn("標高JSONの自動取得に失敗しました。", error);
                terrainStatusText = "標高JSON: 自動取得失敗。URLまたはファイルを指定してください";
                updateStatus();
            }
        }
    }

    // シーン破棄時に追加したHTML要素を片付ける。
    scene.onDisposeObservable.add(function () {
        panel.remove();
        elevationUrlInput.remove();
        elevationInput.remove();
        boundaryInput.remove();
    });

    return scene;
};

// ######################################################################

// --------------------------------------------------
export var createScene = createScene_test_4401; // 日本地図と h3-jsのマーカー
