// =====================================================================
// ビーナスライン ビューア : world / コースを選んで、地形(LOD)・道路・ガードレール・路面の滑りやすさを確認する
//   Babylon.js 9 Playground (JavaScript) 用。全体を貼り付けて Run。
//   データは venusline_world.py の出力 (data/ フォルダ。中に worlds.json と world ごとのフォルダがある)
//     - デモ            : 同じ形式のデータをその場で合成 (サーバ不要)
//                         world は 2 つ: デモ 道幅1.5倍 (10.5m) / デモ 道幅3倍 (21m)。どちらも道路が平面で
//                         交わる所を立体交差にしてある (上側は橋: 桁と橋脚を描き、ガードレールは必ず両側)
//     - ローカルのフォルダ : data/ (または world 1つのフォルダ) を選ぶ (サーバ不要)
//     - URL             : CORS を許可したサーバから読む (data/ か world 1つのフォルダの URL)
//                         python venusline_make.py serve  ->  http://localhost:8080/data/ (前回の URL は覚えておく。Enter でも読み込む)
//   画面左上のパネルで world とコースを選んで「読み込む」。同じ world の別コースへは、地形を読み直さずに切り替わる。
//   * 確認用のカメラ: 道路に沿った飛行(Space 停止/再生, [ ] 速度)、自由カメラ(F: WASD+QE+マウスドラッグ)
//   * ガードレール(G)、路面の色分け(T)、LOD色分け(L)、色タイル(V)、LOD切替距離の係数 ringScale をパネルで調整
//   * 運転モード (M): 車の物理 (FF/FR/4WD を 1/2/3 で切替)・自動運転 (X)・ライバル車 (台数・対向車・衝突をパネルで設定)
//       WASD/矢印 運転, Space サイドブレーキ, R 復帰, C 視点(標準/バードビュー/ドライバービュー/真上), P 一時停止。ゲーム要素(タイム等)は含みません
//       周回でないコースの終点 (ゴール) に着いたら、次のコースを始点から始める (world の順 × コースの順。最後の次は最初)
//   * 右上の地図 (N で 全体 / 周辺 / なし): 周辺の表示は進む向きが上になるように回す (北は右上の矢印)
//   * 車の物理は Vehicle5.js (Havok。旧 Vehicle4.js) を使う (CFG.carModel)。同じフォルダに Vehicle5.js と Vehicle3.js を置くこと
//       Vehicle5.js が読み込めない / Havok が使えないときは車を選べない (一輪・ボードは使える)
//       7 Vehicle3風: 112_A_extrudeCustom.js (Vehicle3) の車の挙動を Vehicle4 のパラメータで再現した車種 (V3LIKE)
//         ハンドルは速度によらず ±0.2rad をすぐ切る (Ctrl で 3 倍)、↓は後ろ向きの駆動力、Space は 4 輪ブレーキ、Shift はサイドブレーキ
//       道路・地形には物理メッシュを作らず、接地は道路データ (GroundQuery) で判定する
//   * 新しい移動体の土台 (step1): 道路座標系 RoadFrame・高さ HeightField / GroundRef と、確認用プローブ (K)
//       プローブ: ↑↓ 前後 ←→ 向き Q/E 高さ [ ] 速さ 1～4 高さに使う LOD。詳細情報に s・d・h・路面・地形・基準高・先読みを出す
//   * 新しい移動体 (J で入/切): 一輪 (路面を走る)・ボード (低く浮いて進む) はそれぞれ 標準 / スピード / グリップ / ドリフト、
//       車 (Vehicle4 の 7 車種。運転モード M と同じ車を共通の窓口 CarCore で載せる)。機体はパネルの「機体」・1～8・9/0 で選ぶ
//       機体の定義は VEHICLE_CLASSES (種類の基本) + VEHICLE_VARIANTS (変える値だけ)。バリエーションは VEHICLE_VARIANTS に 1 行足せば増やせる
//       ↑ 加速 ↓ 減速 ←→ 旋回 A+←→ 急旋回 S ブレーキ D ブースト W サイドブレーキ (車) 1～8 機体 9/0 前/次の機体 R 直前のチェックポイントへ Backspace スタートから
//       C 視点 (追従/上空/機体視点) P 一時停止。キーは物理位置 (event.code) で判定 (日本語入力がオンでも動く)
//       走り: チェックポイント (500m ごと・門を表示) とゴール。タイム・区間タイム (自己ベストとの差)・逆走の警告・次のチェックポイントのマーカー
//       形式 (Q / パネル): フリー・ドライブ (先行車・対向車)・タイムアタック・ゴースト・レース (ライバル 7 台、混合あり)・自動運転 (カメラだけが道路に沿って進む)。再生は視点 8 種と 2x2 分割 (V)。録画 O・再生 L・ファイルへの書き出し / 読み込み (パネル)
//       自己ベストは world / コース / 機体ごとにブラウザ (localStorage) に保存
//       滑り: 曲げる横加速度が上限を超えたら滑る (ブーストで滑りやすい・カウンターで立ち直る)。滑り角の表示とタイヤの跡、ドリフトの機体はハンドルだけで滑る
//   * 地形表示の高速化 (TerrainLOD v2): 材質はLODごとに1つ / メッシュの使い回し / 数値キー /
//       terrain_index.json の apron=1 (venusline_terrain.py の既定) なら端の法線を隣のタイルなしで計算 (従来形式も読める)
// =====================================================================

// const vehicle4Url = "./Vehicle5.js"
const ddbase1="https://cdn.jsdelivr.net/gh/fnamuoo/webgl@main/";
const vehicle4Url = ddbase1 + "182/Vehicle5.js";

export var createScene = async function () {
    // ------------------------------------------------------------------
    // 設定
    // ------------------------------------------------------------------
    const CFG = {
        dataBase: "http://localhost:8080/data/",   // URLモード: worlds.json のあるフォルダ
//        dataBase: "http://127.0.0.1:5500/env2UMDlib_js/textures/course7/road/data501/",
        ringScale: 0.8,        // LODリングの外径 = タイル出力時の範囲(radius) x この値 (21: LODの切替距離。パネルで変更可)
        edgeMargin: 20,        // カメラが道路から離れたとき、細かいLODを使う範囲をこの分だけ控える[m]
        overlapCells: 2,       // 粗いLODを細かいLODの下に潜り込ませる幅 (粗いLODの格子の何個分か)
        planInterval: 0.25,    // タイルの要否を判定する間隔[s]
        maxParallelFetch: 6,   // 同時に読み込むタイル数
        roadMarking: { edgeInset: 0.25, lineWidth: 0.15, dashPeriod: 10, dashLength: 5 },   // 区画線 [m]: 外側線の端からの距離・線の太さ・中央線の破線の周期と長さ
        buildBudgetMs: 6,      // 1フレームでタイルのメッシュ生成に使う時間の上限[ms]
        terrainPoolPerLevel: 16, // LODごとに使い回す地形メッシュの数 (GPUのバッファを作り直さない)
        fogDensity: 0.00011, // 0.00022,   // EXP2フォグ
        pinHalf: 90,
        flySpeed: 40,          // 飛行カメラの速さ[m/s]
        flyBack: 14, flyUp: 4.5, flyAhead: 30,   // カメラは進行位置の flyBack[m] 後ろ・flyUp[m] 上、flyAhead[m] 先を見る
        carModel: "vehicle4",  // "vehicle4": Vehicle5.js の車 (Havok) / "none": 車を使わない (従来の CarPhysics は手順 25 で外した)
        vehicle4Url: vehicle4Url,   // 車の物理 (Vehicle5.js = 旧 Vehicle4.js) の場所 (Vehicle3.js も同じフォルダに)
        v4Preset: "drift",     // 最初の車種: drift / grip / lightFR / slipFF / heavy4WD / offroad / v3like
        v4Assist: "normal",    // アシスト段階: easy / normal / expert
        // 運転中のカメラのなめらかさ (追従の速さ [1/s]。大きいほど車にぴったり付き、小さいほどゆったり)
        //   follow / followY: 標準視点のカメラ位置 (水平 / 高さ)、aimY: 注視点の高さ、dir: 向き
        //   birdRot / birdY: バードビューの姿勢 / 高さ、driverRot: ドライバービューの姿勢 (0 で車に固定)
        //   interpolate: 物理の 2 ステップの間を補間して描く (false で従来どおり最新のステップを描く)
        cam: { follow: 8, followY: 4, aimY: 5, dir: 3.5, birdRot: 8, birdY: 10, driverRot: 14, interpolate: true },
    };
    const SKY = new BABYLON.Color3(0.62, 0.76, 0.92);
    const SUN = new BABYLON.Vector3(0.45, 0.8, 0.35).normalize(); // 太陽の方向(太陽へ向かう向き)

    const scene = new BABYLON.Scene(engine);
    scene.skipPointerMovePicking = true;   // マウス移動のたびのピック (地形・道路は対象外) を省く
    scene.clearColor = new BABYLON.Color4(SKY.r, SKY.g, SKY.b, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
    scene.fogColor = SKY;
    scene.fogDensity = CFG.fogDensity;
    const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.55;
    const sunLight = new BABYLON.DirectionalLight("sun", SUN.scale(-1), scene);
    sunLight.intensity = 0.9;

    const flyCam = new BABYLON.FreeCamera("flyCam", new BABYLON.Vector3(0, 100, -50), scene);
    flyCam.minZ = 0.3; flyCam.maxZ = 20000; flyCam.fov = 0.9;
    const freeCam = new BABYLON.UniversalCamera("freeCam", new BABYLON.Vector3(0, 100, -50), scene);
    freeCam.minZ = 0.3; freeCam.maxZ = 20000; freeCam.speed = 30;
    freeCam.keysUp = [87]; freeCam.keysDown = [83]; freeCam.keysLeft = [65]; freeCam.keysRight = [68];
    freeCam.keysUpward = [69]; freeCam.keysDownward = [81];
    scene.activeCamera = flyCam;

    // ---- Vehicle4 (Havok) の準備。物理は自動では進めない (運転中だけ固定刻みで進める)
    let Vehicle4 = null, v4Error = "";
    if (CFG.carModel === "vehicle4") {
        try {
            Vehicle4 = await import(CFG.vehicle4Url);
            const hkInst = typeof HK !== "undefined" ? HK : (typeof HavokPhysics === "function" ? await HavokPhysics() : undefined);
            const hk = new BABYLON.HavokPlugin(false, hkInst);
            scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), hk);
            scene.physicsEnabled = false;
            scene._advancePhysicsEngineStep = () => {};   // physicsEnabled の無い版の Babylon.js でも自動で進めない
            scene.getPhysicsEngine().setTimeStep(1 / 120);
        } catch (e) {
            console.warn("Vehicle4 / Havok が使えないので、従来の車の物理で走ります:", e);
            v4Error = String(e && e.message || e);
            Vehicle4 = null;
        }
    }
    const useV4 = () => !!Vehicle4;

    // ------------------------------------------------------------------
    // 地形シェーダ (リングの外はdiscard。LODの切り替えをシェーダで行う)
    // ------------------------------------------------------------------
    const shaderStore = (BABYLON.ShaderStore && BABYLON.ShaderStore.ShadersStore) || BABYLON.Effect.ShadersStore;
    shaderStore["vlTerrainVertexShader"] = `
        precision highp float;
        attribute vec3 position;
        attribute vec3 normal;
        uniform mat4 world;
        uniform mat4 worldViewProjection;
        varying vec3 vPosW;
        varying vec3 vNormW;
        void main(void) {
            vec4 pw = world * vec4(position, 1.0);
            vPosW = pw.xyz;
            vNormW = (world * vec4(normal, 0.0)).xyz;
            gl_Position = worldViewProjection * vec4(position, 1.0);
        }`;
    shaderStore["vlTerrainFragmentShader"] = `
        precision highp float;
        varying vec3 vPosW;
        varying vec3 vNormW;
        uniform vec2 uCam;
        uniform vec2 uRing;
        uniform vec3 uCamPos;
        uniform vec3 uSun;
        uniform vec4 uFog;
        uniform vec2 uHRange;
        uniform vec3 uTint;
        uniform float uDebug;
        uniform sampler2D uTex;
        uniform vec4 uTile;     // 色タイルの左下x, 左下z, 一辺[m], 色タイルを使うか(1/0)
        uniform float uLight;   // 陰影の強さ (写真は焼き込み済みなので弱める)
        uniform vec2 uSea;      // 海面の標高[m], 海を描くか(1/0) (terrain_index.json の sea)
        float h21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
                       mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main(void) {
            float d = max(abs(vPosW.x - uCam.x), abs(vPosW.z - uCam.y));
            float dist0 = length(vPosW - uCamPos);
            if (d < uRing.x || d > uRing.y) { discard; }
            vec3 n = normalize(vNormW);
            float slope = 1.0 - n.y;
            float t = clamp((vPosW.y - uHRange.x) / max(uHRange.y - uHRange.x, 1.0), 0.0, 1.0);
            vec3 grass = mix(vec3(0.16, 0.30, 0.12), vec3(0.52, 0.55, 0.28), t);
            vec3 rock = vec3(0.46, 0.43, 0.40);
            vec3 col = mix(grass, rock, smoothstep(0.18, 0.42, slope));
            if (uTile.w > 0.5) {
                vec2 uv = (vPosW.xz - uTile.xy) / uTile.z;
                col = texture2D(uTex, uv).rgb;
            } else if (uSea.y > 0.5) {   // 色タイルが無いときの海: 海面の高さ付近を水の色にする (浅い所は明るく)
                float wk = 1.0 - smoothstep(uSea.x + 0.08, uSea.x + 0.7, vPosW.y);
                vec3 water = mix(vec3(0.10, 0.36, 0.52), vec3(0.03, 0.18, 0.34), clamp(dist0 / 400.0, 0.0, 1.0));
                float sand = (1.0 - smoothstep(uSea.x + 0.7, uSea.x + 2.2, vPosW.y)) * (1.0 - wk);
                col = mix(col, vec3(0.74, 0.69, 0.52), sand * 0.85);
                col = mix(col, water, wk);
            }
            float dist = length(vPosW - uCamPos);
            float nearK = 1.0 - smoothstep(20.0, 160.0, dist);
            float gn = vnoise(vPosW.xz * 1.7) * 0.6 + vnoise(vPosW.xz * 6.3) * 0.4 - 0.5;
            col *= 1.0 + gn * 0.30 * nearK;
            float ndl = max(dot(n, normalize(uSun)), 0.0);
            col *= mix(1.0, 0.30 + 0.80 * ndl, uLight);
            col = mix(col, uTint, uDebug * 0.45);
            float f = 1.0 - exp(-uFog.w * uFog.w * dist * dist);
            col = mix(col, uFog.rgb, clamp(f, 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
        }`;

    // ------------------------------------------------------------------
    // 道路用シェーダ (路面テクスチャ + 路面の種類の色 + 陰影 + フォグ)
    //   頂点色: rgb = 路面の種類の色, a = その色をどれだけ混ぜるか (乾燥=0。grip が低いほど1に近づく)
    // ------------------------------------------------------------------
    shaderStore["vlRoadVertexShader"] = `
        precision highp float;
        attribute vec3 position;
        attribute vec3 normal;
        attribute vec2 uv;
        attribute vec2 uv2;
        attribute vec4 color;
        uniform mat4 world;
        uniform mat4 worldViewProjection;
        varying vec3 vPosW;
        varying vec3 vNormW;
        varying vec2 vUV;
        varying float vW;
        varying vec4 vCol;
        void main(void) {
            vPosW = (world * vec4(position, 1.0)).xyz;
            vNormW = (world * vec4(normal, 0.0)).xyz;
            vUV = uv;
            vW = uv2.x;
            vCol = color;
            gl_Position = worldViewProjection * vec4(position, 1.0);
        }`;
    // 区画線は実際の寸法 [m] で描く (道幅を変えても線の太さ・間隔は変わらない)
    //   vUV.x = 左端からの距離 [m], vUV.y = コースの距離 [m], vW = 道幅 [m]
    shaderStore["vlRoadFragmentShader"] = `
        #extension GL_OES_standard_derivatives : enable
        precision highp float;
        varying vec3 vPosW;
        varying vec3 vNormW;
        varying vec2 vUV;
        varying float vW;
        varying vec4 vCol;
        uniform vec3 uSun;
        uniform vec3 uCamPos;
        uniform vec4 uFog;
        uniform float uSurf;
        uniform vec4 uMark;   // 外側線の内側へのずれ, 線の太さ, 破線の周期, 破線の長さ [m]
        // a..b の帯 (なめらかに)
        float band(float x, float a, float b, float aa) {
            return smoothstep(a - aa, a + aa, x) * (1.0 - smoothstep(b - aa, b + aa, x));
        }
        void main(void) {
            float w = max(vW, 0.1), x = clamp(vUV.x, 0.0, w), sd = vUV.y;
            float aa = max(fwidth(vUV.x), 1e-4) * 0.7;
            float fade = clamp(uMark.y / (aa * 3.0), 0.0, 1.0);          // 遠くでは細い線をぼかして消す (ちらつき防止)
            vec3 col = vec3(0.235, 0.235, 0.25);
            float de = min(x, w - x);
            float edge = w >= 3.0 ? band(de, uMark.x, uMark.x + uMark.y, aa) * fade : 0.0;
            float aas = max(fwidth(sd), 1e-4);
            float ph = mod(sd, uMark.z);
            float dash = smoothstep(-aas, aas, ph) * (1.0 - smoothstep(uMark.w - aas, uMark.w + aas, ph));
            float hw = uMark.y * 0.5;
            float ctr = w >= 5.0 ? band(x - w * 0.5, -hw, hw, aa) * dash * fade : 0.0;
            col = mix(col, vec3(0.91), edge);
            col = mix(col, vec3(0.91, 0.77, 0.42), ctr);
            col = mix(col, vCol.rgb, clamp(vCol.a * uSurf * 0.8, 0.0, 1.0));
            float ndl = max(dot(normalize(vNormW), normalize(uSun)), 0.0);
            col *= 0.40 + 0.75 * ndl;
            float dist = length(vPosW - uCamPos);
            float f = 1.0 - exp(-uFog.w * uFog.w * dist * dist);
            col = mix(col, uFog.rgb, clamp(f, 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
        }`;

    // ------------------------------------------------------------------
    // データ読み込み元 (どれも json(path) / bin(path) を持つ。path は data/ からの相対パス)
    // ------------------------------------------------------------------
    // URL: data/ (worlds.json がある) か、world 1つのフォルダ (world_manifest.json がある)。
    //   ファイルの URL (…/worlds.json, …/world_manifest.json) や、このページからの相対パスでもよい
    //   別のサーバ (Playground から localhost など) から読むには、サーバが CORS を許可していること
    //   (python venusline_make.py serve なら許可済み。python -m http.server は許可しないので読めない)
    const isLocalHost = (h) => h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost");
    function makeUrlSource(input) {
        const text = String(input || "").trim();
        if (!text) throw new Error("URL を入力してください (例 http://localhost:8080/data/)");
        let url;
        try { url = new URL(text, location.href); } catch (e) { throw new Error(`URL の形が正しくありません: ${text}`); }
        if (!/^https?:$/.test(url.protocol)) throw new Error(`http:// か https:// の URL にしてください: ${text}`);
        const m = /(worlds\.json|world_manifest\.json)$/.exec(url.pathname);
        let virtual = !!(m && m[1] === "world_manifest.json");   // world 1つのフォルダを直接指定
        if (m) url = new URL("./", url);
        else if (!url.pathname.endsWith("/")) url.pathname += "/";
        url.search = ""; url.hash = "";
        const base = url.href;
        if (location.protocol === "https:" && url.protocol === "http:" && !isLocalHost(url.hostname)) {
            throw new Error(`https のページから http の ${url.host} は読めません (混在コンテンツ)。localhost を使うか、データを https で公開してください。`);
        }
        const get = async (p) => {
            const full = new URL(p, base).href;
            let r;
            try {
                r = await fetch(full, { cache: "no-cache" });
            } catch (e) {
                const cross = url.origin !== location.origin;
                throw new Error(`${full} に接続できません。` + (cross
                    ? `サーバが動いているか、CORS (Access-Control-Allow-Origin) を許可しているかを確認してください。`
                      + `python -m http.server は CORS を許可しないので、python venusline_make.py serve で公開してください。`
                      + `Chrome で「ローカル ネットワークへのアクセス」を聞かれたら許可してください。`
                    : "サーバが動いているか確認してください。") + ` (${e.message})`);
            }
            if (!r.ok) throw Object.assign(new Error(`読み込めません: ${full} (HTTP ${r.status})`), { status: r.status });
            return r;
        };
        const json = async (p) => {
            const r = await get(p);
            const t = await r.text();
            try { return JSON.parse(t); } catch (e) { throw new Error(`JSON ではありません: ${r.url} (URL の場所を確認してください)`); }
        };
        const worldFromManifest = async () => {
            const man = await json("world_manifest.json");
            return { worlds: [{ id: man.name, title: man.title || man.name, manifest: "world_manifest.json", courses: man.courses || [] }] };
        };
        return {
            label: `URL ${base}`,
            json: async (p) => {
                if (p !== "worlds.json") return json(p);
                if (virtual) return worldFromManifest();
                try {
                    return await json(p);
                } catch (e) {
                    if (e.status !== 404) throw e;
                    try {
                        const w = await worldFromManifest();   // worlds.json が無い = world 1つのフォルダ
                        virtual = true;
                        return w;
                    } catch (e2) {
                        if (e2.status !== 404) throw e2;
                        throw new Error(`${base} に worlds.json も world_manifest.json もありません。data/ フォルダか world のフォルダの URL を指定してください。`);
                    }
                }
            },
            bin: async (p) => (await get(p)).arrayBuffer(),
        };
    }

    // フォルダ選択 (<input webkitdirectory>)。data/ (worlds.json がある) か、world 1つのフォルダ (world_manifest.json がある) を選ぶ
    function makeFolderSource(files) {
        const list = Array.from(files).map((f) => ({ rel: f.webkitRelativePath || f.name, f }));
        const shortest = (suffix) => list.filter((e) => e.rel === suffix || e.rel.endsWith("/" + suffix)).sort((a, b) => a.rel.length - b.rel.length)[0];
        const wj = shortest("worlds.json");
        let prefix, virtual = null;
        if (wj) {
            prefix = wj.rel.slice(0, wj.rel.length - "worlds.json".length);
        } else {
            const wm = shortest("world_manifest.json");
            if (!wm) throw new Error("選んだフォルダに worlds.json も world_manifest.json もありません。");
            prefix = wm.rel.slice(0, wm.rel.length - "world_manifest.json".length);
            virtual = wm;
        }
        const map = new Map();
        for (const e of list) if (e.rel.startsWith(prefix)) map.set(e.rel.substring(prefix.length), e.f);
        const pick = (p) => {
            const f = map.get(p);
            if (!f) throw new Error(`ファイルがありません: ${p}`);
            return f;
        };
        return {
            label: "ローカルのフォルダ",
            json: async (p) => {
                if (virtual && p === "worlds.json") {
                    const m = JSON.parse(await virtual.f.text());
                    return { worlds: [{ id: m.name, title: m.title || m.name, manifest: "world_manifest.json", courses: m.courses || [] }] };
                }
                return JSON.parse(await pick(p).text());
            },
            bin: async (p) => pick(p).arrayBuffer(),
        };
    }

    // ---- デモ用: コースの合成 (venusline_world.py と同じ考え方を簡単に再現)
    const RS = 13;
    function reverseRibbon(f) {
        const n = f.length / RS, g = new Float32Array(f.length);
        let s = 0;
        for (let i = 0; i < n; i++) {
            const k = (n - 1 - i) * RS, o = i * RS;
            if (i > 0) { const p = (n - i) * RS; s += Math.hypot(f[k + 1] - f[p + 1], f[k + 3] - f[p + 3]); }
            g[o] = s;
            g.set([f[k + 1], f[k + 2], f[k + 3], f[k + 7], f[k + 8], f[k + 9], f[k + 4], f[k + 5], f[k + 6], f[k + 10], -f[k + 11], f[k + 12]], o + 1);
        }
        return g;
    }
    function makeGuardrailData(f, maskL, maskR, offset, height, spacing, noCross = false) {
        const n = f.length / RS, pts = [], runs = [];
        // 同じ高さで別の区間と交わる所 (平面交差) はガードレールを切る (本番データは venusline_world.py が交差点で切る)
        const cell = 12, grid = new Map();
        for (let i = 0; i < n; i++) { const key = Math.floor(f[i * RS + 1] / cell) + "_" + Math.floor(f[i * RS + 3] / cell); (grid.get(key) || grid.set(key, []).get(key)).push(i); }
        const crossing = (i) => {
            const x = f[i * RS + 1], y = f[i * RS + 2], z = f[i * RS + 3], gx = Math.floor(x / cell), gz = Math.floor(z / cell);
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                const l = grid.get((gx + a) + "_" + (gz + b));
                if (!l) continue;
                for (const j of l) if (Math.abs(j - i) > 40 && Math.abs(f[j * RS + 2] - y) < 4 && Math.hypot(f[j * RS + 1] - x, f[j * RS + 3] - z) < 9) return true;
            }
            return false;
        };
        [["left", 4, maskL], ["right", 7, maskR]].forEach(([side, c, mask0]) => {
            const mask = Array.from(mask0, (m, i) => (m && (noCross || !crossing(i)) ? 1 : 0));
            let i = 0;
            while (i < n) {
                if (!mask[i]) { i++; continue; }
                let j = i;
                while (j < n && mask[j]) j++;
                if (j - i >= 2) {
                    const first = pts.length / 3;
                    for (let q = i; q < j; q++) {
                        const k = q * RS;
                        let vx = f[k + c] - f[k + 1], vz = f[k + c + 2] - f[k + 3];
                        const L = Math.hypot(vx, vz) || 1; vx /= L; vz /= L;
                        pts.push(f[k + c] + vx * offset, f[k + c + 1], f[k + c + 2] + vz * offset);
                    }
                    runs.push({ side, first, count: j - i, s_start: f[i * RS], s_end: f[(j - 1) * RS], index_start: i });
                }
                i = j;
            }
        });
        return { meta: { version: 1, stride: 3, offset_m: offset, height_m: height, post_spacing_m: spacing, count: pts.length / 3, runs }, bin: Float32Array.from(pts).buffer };
    }

    // ------------------------------------------------------------------
    // デモのテストコース (地形なし・1 周で終わる): 角を丸めた多角形 → なめらかにする → 2m おきの道路 (始点 = 終点の位置)
    //   spec: { pts: [[x, z, 角の半径], ...] (この順に走る), half: 半幅, smooth: [幅 m, 回数], start: [x, z],
    //           bump: s, L -> 高さ [m] (1 周でつながる形), bankDeg: カーブの片勾配の最大 (外側を上げる。0 = 平ら), y0 }
    //   片勾配: 内側の端を基準の高さにして、外側を上げる (地面より下に潜らない)
    // ------------------------------------------------------------------
    function makeCircuitRibbon(spec) {
        const V = spec.pts || [], m = V.length;
        let raw = [];
        // 1. 角を円弧で丸めた輪 (1m おき)
        const tan = [];
        for (let i = 0; i < m; i++) {
            const a = V[(i + m - 1) % m], b = V[i], c = V[(i + 1) % m];
            let ix = b[0] - a[0], iz = b[1] - a[1], ox = c[0] - b[0], oz = c[1] - b[1];
            const li = Math.hypot(ix, iz), lo = Math.hypot(ox, oz); ix /= li; iz /= li; ox /= lo; oz /= lo;
            const th = Math.atan2(ix * oz - iz * ox, ix * ox + iz * oz), r = b[2], t = r * Math.tan(Math.abs(th) / 2);
            tan.push({ A: [b[0] - ix * t, b[1] - iz * t], B: [b[0] + ox * t, b[1] + oz * t], th, r, ix, iz });
        }
        for (let i = 0; i < m; i++) {
            const T = tan[i], N = tan[(i + 1) % m];
            // 円弧 A -> B (左へ曲がるなら中心は左)
            const sg = Math.sign(T.th) || 1, nx = -T.iz * sg, nz = T.ix * sg, cx = T.A[0] + nx * T.r, cz = T.A[1] + nz * T.r;
            const a0 = Math.atan2(T.A[1] - cz, T.A[0] - cx), arc = Math.abs(T.th) * T.r, k = Math.max(1, Math.ceil(arc));
            for (let q = 0; q < k; q++) { const a = a0 + T.th * q / k; raw.push([cx + Math.cos(a) * T.r, cz + Math.sin(a) * T.r]); }
            // 直線 B -> 次の A
            const L = Math.hypot(N.A[0] - T.B[0], N.A[1] - T.B[1]), k2 = Math.max(1, Math.ceil(L));
            for (let q = 0; q < k2; q++) raw.push([T.B[0] + (N.A[0] - T.B[0]) * q / k2, T.B[1] + (N.A[1] - T.B[1]) * q / k2]);
        }
        // 1'. 画像から取った中心線 (spec.path: x, z の並び。輪として 1m おきに)
        if (spec.path) {
            const A = spec.path, n2 = A.length / 2;
            raw = [];
            for (let i = 0; i < n2; i++) {
                const x0 = A[2 * i], z0 = A[2 * i + 1], j = (i + 1) % n2, x1 = A[2 * j], z1 = A[2 * j + 1];
                const k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
                for (let q = 0; q < k; q++) raw.push([x0 + (x1 - x0) * q / k, z0 + (z1 - z0) * q / k]);
            }
        }
        // 2. なめらかに (輪のまま移動平均。曲がり始めの急な変化をならす)
        let P = raw;
        const [win, passes] = spec.smooth || [8, 3];
        for (let p = 0; p < passes; p++) {
            const n = P.length, Q = new Array(n);
            for (let i = 0; i < n; i++) {
                let x = 0, z = 0;
                for (let d = -win; d <= win; d++) { const e = P[(i + d + n) % n]; x += e[0]; z += e[1]; }
                Q[i] = [x / (2 * win + 1), z / (2 * win + 1)];
            }
            P = Q;
        }
        // 3. 始点 (spec.start に一番近い点) から並べ直し、弧長で 2m おきに取り直す
        let i0 = 0, bd = 1e18;
        P.forEach((e, i) => { const d = (e[0] - spec.start[0]) ** 2 + (e[1] - spec.start[1]) ** 2; if (d < bd) { bd = d; i0 = i; } });
        P = P.slice(i0).concat(P.slice(0, i0)); P.push(P[0]);
        const cum = [0];
        for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
        const L = cum[cum.length - 1], N = Math.round(L / 2) + 1, ds = L / (N - 1);
        const X = new Float64Array(N), Z = new Float64Array(N);
        for (let i = 0, j = 0; i < N; i++) {
            const s = Math.min(i * ds, L);
            while (j < P.length - 2 && cum[j + 1] < s) j++;
            const t = (s - cum[j]) / Math.max(cum[j + 1] - cum[j], 1e-9);
            X[i] = P[j][0] + (P[j + 1][0] - P[j][0]) * t; Z[i] = P[j][1] + (P[j + 1][1] - P[j][1]) * t;
        }
        X[N - 1] = X[0]; Z[N - 1] = Z[0];
        // 4. 向き・曲率 (輪として前後を見る)
        const at = (i) => (i + N - 1) % (N - 1);
        const TX = new Float64Array(N), TZ = new Float64Array(N), K = new Float64Array(N);
        for (let i = 0; i < N; i++) {
            const a = at(i - 1), b = at(i + 1);
            let tx = X[b] - X[a], tz = Z[b] - Z[a]; const l = Math.hypot(tx, tz) || 1; TX[i] = tx / l; TZ[i] = tz / l;
        }
        for (let i = 0; i < N; i++) {
            const a = at(i - 5), b = at(i + 5);
            K[i] = (TX[a] * TZ[b] - TZ[a] * TX[b]) / (10 * ds);   // 左へ曲がると正
        }
        let kmax = 1e-9; for (let i = 0; i < N; i++) kmax = Math.max(kmax, Math.abs(K[i]));
        // 片勾配の割合 (0..1): 曲率から。さらに前後 bankRamp [m] でならして、上り下りをゆるやかに
        let BK = new Float64Array(N);
        for (let i = 0; i < N; i++) BK[i] = Math.sign(K[i]) * Math.min(Math.abs(K[i]) / kmax * 1.15, 1);
        const br = Math.round((spec.bankRamp || 0) / ds);
        for (let p = 0; br > 0 && p < 2; p++) {
            const Q = new Float64Array(N);
            for (let i = 0; i < N; i++) { let a = 0; for (let d = -br; d <= br; d++) a += BK[at(i + d)]; Q[i] = a / (2 * br + 1); }
            BK = Q;
        }
        // 5. リボン (stride 13)
        const H = spec.half, f = new Float32Array(N * RS), tb = Math.tan((spec.bankDeg || 0) * Math.PI / 180);
        for (let i = 0; i < N; i++) {
            const s = i * ds, y = (spec.y0 ?? 500) + (spec.bump ? spec.bump(s, L) : 0);
            const lx = -TZ[i], lz = TX[i];                                     // 左
            const b = tb * Math.min(Math.abs(BK[i]), 1), left = BK[i] > 0;   // 左カーブ = 左が内側
            const yIn = y, yOut = y + 2 * H * b, yc = y + H * b;
            const yl = left ? yIn : yOut, yr = left ? yOut : yIn;
            f.set([s, X[i], yc, Z[i], X[i] + lx * H, yl, Z[i] + lz * H, X[i] - lx * H, yr, Z[i] - lz * H, 2 * H, (yl - yr) / (2 * H), 0], i * RS);
        }
        // 終点 = 始点 (高さも同じに)
        f.set(f.subarray(1, RS), (N - 1) * RS + 1);
        f[(N - 1) * RS] = (N - 1) * ds;
        const n = N, ones = () => new Uint8Array(n).fill(1);
        const gd = makeGuardrailData(f, ones(), ones(), 0.4, 0.8, 4.0, true);
        const sd = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) sd.set([1, 1, spec.typeId || 0], i * 3);
        const meta = { count: n, stride: RS, closed: false, totalDistance_m: (n - 1) * ds, origin: { e: 0, n: 0, crs: "demo" } };
        return { f, gd, sd, meta };
    }
    // テストコース (world "demo-test")
    //   ring-a: 凹 の形・舗装・道幅 20m・平ら。大小のカーブ (半径 45～120m)・約 1.1 km
    //   ring-d: 凸 の形・ダート・道幅 20m・軽い起伏 (±3m 程度)・S 字 (半径 80m)・約 1.3 km
    //   oval  : 少し細長い楕円・舗装・道幅 30m・直線 1800m (300km/h の確認用)・カーブに片勾配 10° (前後 80m でならす)
    //   kart / dirt-img: 画像から取った中心線 (1 周 1.5 km / 1.8 km)・平ら
    const DEMO_CIRCUITS = [
        { id: "ring-a", name: "凹 舗装 (大小のカーブ)", half: 10, typeId: 0, start: [140, 0], smooth: [6, 3],
            pts: [[0, 0, 120], [360, 0, 100], [360, 220, 70], [230, 220, 45], [230, 130, 45], [130, 130, 45], [130, 220, 45], [0, 220, 80]] },
        { id: "ring-d", name: "凸 ダート (S 字・起伏)", half: 10, typeId: 4, start: [0, 165], smooth: [6, 3],
            bump: (s, L) => 2.0 * Math.sin(2 * Math.PI * 2 * s / L) + 0.9 * Math.sin(2 * Math.PI * 4 * s / L + 0.7) + 0.35 * Math.sin(2 * Math.PI * 9 * s / L + 2.1),
            pts: [[0, 0, 90], [160, 0, 80], [250, 80, 80], [440, 80, 80], [440, 240, 70], [310, 240, 55], [310, 360, 60], [130, 360, 60], [130, 240, 55], [0, 240, 70]] },
        { id: "oval", name: "オーバル 舗装 (直線 1800m)", half: 15, typeId: 0, start: [500, 0], smooth: [30, 4], bankDeg: 10, bankRamp: 80,
            pts: [[0, 0, 280], [2360, 0, 280], [2360, 560, 280], [0, 560, 280]] },
        // 画像 (カートコース.png・ダートコース.png) の黒い部分の中心線 (始点 = チェッカー、矢印の向き)。道幅は画像の道幅から
        { id: "kart", name: "カートコース 舗装 (画像から)", half: 10.0, typeId: 0, start: [0, 0], smooth: [4, 3], path: [
            0,-0, 5,-0, 10,-0, 15,-0, 20,-0, 25,-0, 30,-0, 35,-0, 40,-0, 45,-0, 50,-0, 55,-0,
            60,-0, 65,-0, 70,-0, 75,-0.1, 80,-0.3, 85,-0.5, 90,-0.9, 95,-1.2, 99.9,-1.7, 104.9,-2.4, 109.8,-3.3, 114.7,-4.4,
            119.5,-5.7, 124.3,-7.3, 128.8,-9.3, 133.1,-11.9, 136.9,-15.2, 140,-19.1, 142.2,-23.6, 143.3,-28.4, 143.2,-33.4, 142.2,-38.3, 140.4,-43, 138.1,-47.4,
            135.3,-51.5, 132.3,-55.5, 129,-59.3, 125.6,-63, 122.1,-66.5, 118.6,-70, 114.9,-73.5, 111.3,-76.9, 107.7,-80.4, 104.1,-83.9, 100.5,-87.4, 97,-90.9,
            93.5,-94.4, 89.9,-98, 86.4,-101.5, 82.9,-105, 79.3,-108.6, 75.8,-112.1, 72.2,-115.6, 68.7,-119.2, 65.2,-122.7, 61.6,-126.2, 58,-129.7, 54.4,-133.1,
            50.8,-136.6, 47.2,-140.1, 43.7,-143.7, 40.5,-147.5, 37.5,-151.5, 34.9,-155.8, 33.2,-160.4, 32.5,-165.4, 33.2,-170.3, 35.5,-174.7, 39.1,-178.2, 43.6,-180.3,
            48.5,-181.2, 53.5,-180.7, 58.2,-179.1, 62.5,-176.5, 66.3,-173.4, 69.8,-169.8, 73.1,-166, 76.3,-162.2, 79.6,-158.4, 82.9,-154.6, 86.3,-151, 89.9,-147.5,
            93.6,-144.2, 97.5,-141, 101.6,-138.2, 105.9,-135.6, 110.5,-133.6, 115.3,-132.3, 120.2,-131.6, 125.2,-131.6, 130.1,-132.4, 134.8,-134.2, 139,-136.9, 142.4,-140.6,
            144.9,-144.9, 146.6,-149.6, 147.6,-154.5, 148,-159.5, 147.8,-164.4, 147.2,-169.4, 146.3,-174.3, 145,-179.2, 143.4,-183.9, 141.3,-188.4, 138.7,-192.7, 135.6,-196.6,
            132,-200.1, 128,-203.1, 123.6,-205.4, 118.9,-207.2, 114,-208.3, 109.1,-209.1, 104.1,-209.8, 99.2,-210.3, 94.2,-210.6, 89.2,-210.8, 84.2,-211, 79.2,-211.2,
            74.2,-211.5, 69.2,-211.7, 64.2,-211.8, 59.2,-211.9, 54.2,-211.9, 49.2,-211.9, 44.2,-211.9, 39.2,-211.9, 34.2,-211.8, 29.2,-211.6, 24.2,-211.4, 19.2,-211.1,
            14.2,-210.9, 9.2,-210.9, 4.2,-210.8, -0.8,-210.5, -5.7,-209.9, -10.6,-208.6, -15.1,-206.5, -18.9,-203.3, -21.7,-199.2, -23.4,-194.5, -24.4,-189.6, -24.8,-184.6,
            -24.8,-179.6, -24.5,-174.7, -23.8,-169.7, -22.5,-164.9, -20.5,-160.3, -17.7,-156.2, -14.5,-152.3, -11.1,-148.7, -7.7,-145, -4.3,-141.3, -1.2,-137.4, 1.7,-133.3,
            4.2,-129, 6.4,-124.5, 8.2,-119.9, 9.6,-115.1, 10.6,-110.2, 11.2,-105.2, 11.4,-100.2, 11.2,-95.2, 10.5,-90.3, 9.4,-85.4, 7.8,-80.6, 5.8,-76.1,
            3.4,-71.7, 0.6,-67.6, -2.6,-63.7, -6.2,-60.3, -10.2,-57.2, -14.4,-54.5, -18.9,-52.3, -23.5,-50.5, -28.3,-49.1, -33.2,-48.1, -38.2,-47.5, -43.2,-47.2,
            -48.2,-47.4, -53.1,-48, -58,-49, -62.8,-50.4, -67.5,-52.3, -71.9,-54.6, -76.1,-57.3, -80.1,-60.4, -83.7,-63.7, -87.1,-67.4, -90.1,-71.4, -92.7,-75.7,
            -94.7,-80.3, -96.2,-85, -97.2,-89.9, -97.7,-94.9, -97.8,-99.9, -97.5,-104.9, -96.9,-109.9, -95.8,-114.8, -94.3,-119.5, -92.4,-124.1, -90,-128.5, -87.3,-132.7,
            -84.4,-136.8, -81.2,-140.7, -77.9,-144.4, -74.6,-148.1, -71.3,-151.9, -68.1,-155.8, -65.4,-159.9, -63.3,-164.5, -61.9,-169.3, -61.3,-174.2, -61.1,-179.2, -61.1,-184.2,
            -61.4,-189.2, -62.2,-194.2, -63.7,-198.9, -66.2,-203.2, -69.8,-206.6, -74.2,-209, -79,-210.4, -83.9,-211.3, -88.9,-211.7, -93.9,-211.8, -98.9,-211.9, -103.9,-211.9,
            -108.9,-211.9, -113.9,-211.8, -118.9,-211.7, -123.9,-211.1, -128.7,-209.9, -133.1,-207.6, -136.7,-204.2, -139.3,-199.9, -141,-195.2, -142,-190.3, -142.6,-185.4, -142.8,-180.4,
            -142.9,-175.4, -142.9,-170.4, -142.9,-165.4, -142.9,-160.4, -142.9,-155.4, -142.9,-150.4, -142.9,-145.4, -142.9,-140.4, -142.9,-135.4, -142.9,-130.4, -142.9,-125.4, -142.9,-120.4,
            -142.8,-115.4, -142.6,-110.4, -142.4,-105.4, -142.1,-100.4, -142,-95.4, -141.9,-90.4, -141.9,-85.4, -141.9,-80.4, -141.9,-75.4, -141.9,-70.4, -141.9,-65.4, -141.8,-60.4,
            -141.6,-55.4, -141.3,-50.4, -141,-45.4, -140.8,-40.4, -140.6,-35.4, -140.1,-30.4, -139.3,-25.5, -137.9,-20.7, -135.6,-16.3, -132.4,-12.4, -128.6,-9.2, -124.2,-6.8,
            -119.6,-4.9, -114.8,-3.6, -109.9,-2.6, -104.9,-1.8, -100,-1.4, -95,-1.1, -90,-1, -85,-0.8, -80,-0.6, -75,-0.3, -70,-0.1, -65,-0,
            -60,-0, -55,-0, -50,-0, -45,-0, -40,-0, -35,-0, -30,-0, -25,-0, -20,-0, -15,-0, -10,-0, -5,-0,
        ] },
        { id: "dirt-img", name: "ダートコース (画像から)", half: 7.5, typeId: 4, start: [0, 0], smooth: [6, 3], path: [   // 道幅 15m (画像の道幅 18m だと、右下のヘアピンで路面の内側の端が折り返す)
            0,-0, 3.7,3.3, 7.4,6.7, 11.1,10.1, 14.8,13.4, 18.6,16.7, 22.6,19.7, 26.7,22.5, 31.1,25, 35.6,27.1, 40.3,28.8, 45.1,30.1,
            50,31.1, 55,31.7, 60,31.8, 65,31.5, 69.9,30.7, 74.7,29.4, 79.4,27.6, 83.8,25.3, 88,22.6, 92.1,19.7, 96,16.6, 99.9,13.4,
            103.6,10, 107.2,6.6, 110.9,3.2, 114.6,-0.2, 118.4,-3.4, 122.6,-6.1, 127.1,-8.2, 132,-9.2, 137,-9, 141.8,-7.8, 146.3,-5.6, 150.4,-2.8,
            154.2,0.5, 157.6,4.1, 160.9,7.9, 164.2,11.7, 167.4,15.5, 170.8,19.2, 174.4,22.7, 178.2,25.9, 182.3,28.8, 186.6,31.2, 191.3,33.1, 196.1,34.4,
            201,35.2, 206,35.6, 211,35.6, 216,35.4, 221,35, 226,34.4, 230.9,33.8, 235.9,33.1, 240.8,32.2, 245.7,31.2, 250.6,30.1, 255.4,28.9,
            260.2,27.4, 265,25.9, 269.7,24.2, 274.3,22.4, 278.9,20.4, 283.4,18.3, 287.9,16.1, 292.3,13.7, 296.7,11.3, 301,8.7, 305.2,6.1, 309.4,3.3,
            313.5,0.4, 317.5,-2.5, 321.5,-5.6, 325.3,-8.8, 329,-12.1, 332.7,-15.6, 336.2,-19.1, 339.6,-22.7, 342.9,-26.5, 346.1,-30.4, 349,-34.4, 351.8,-38.6,
            354.5,-42.8, 356.9,-47.2, 359,-51.7, 361,-56.3, 362.6,-61, 364,-65.8, 365,-70.7, 365.7,-75.7, 366.1,-80.7, 366.1,-85.7, 365.7,-90.7, 365,-95.6,
            363.9,-100.5, 362.3,-105.2, 360.3,-109.8, 357.8,-114.1, 354.9,-118.2, 351.7,-122, 348.2,-125.6, 344.4,-128.8, 340.3,-131.7, 336,-134.3, 331.6,-136.6, 327,-138.6,
            322.3,-140.2, 317.5,-141.6, 312.6,-142.7, 307.7,-143.5, 302.7,-144.2, 297.7,-144.6, 292.7,-144.8, 287.7,-144.8, 282.7,-144.7, 277.7,-144.3, 272.8,-143.8, 267.8,-143.1,
            262.9,-142.3, 258,-141.2, 253.1,-140.1, 248.3,-138.8, 243.5,-137.4, 238.7,-135.9, 234,-134.4, 229.2,-132.7, 224.5,-131.1, 219.8,-129.4, 215.1,-127.6, 210.4,-125.9,
            205.8,-124.2, 201.1,-122.4, 196.3,-120.8, 191.6,-119.3, 186.8,-118, 181.9,-117, 176.9,-116.4, 171.9,-116.4, 166.9,-116.9, 162.1,-118.3, 157.8,-120.8, 154.4,-124.4,
            152.3,-128.9, 151.5,-133.9, 151.7,-138.8, 152.7,-143.7, 154.3,-148.5, 156.4,-153, 158.8,-157.4, 161.3,-161.7, 163.8,-166.1, 165.8,-170.6, 167.2,-175.4, 168,-180.4,
            168.2,-185.3, 167.9,-190.3, 167.1,-195.3, 166,-200.1, 164.5,-204.9, 162.8,-209.6, 161,-214.3, 159.3,-219, 158,-223.8, 157.4,-228.8, 157.8,-233.8, 159.2,-238.5,
            161.4,-243, 164.1,-247.2, 167.2,-251.2, 170.5,-254.9, 174,-258.5, 177.6,-262, 181.3,-265.3, 185.1,-268.5, 189,-271.7, 193,-274.7, 197,-277.7, 201.1,-280.6,
            205.2,-283.4, 209.4,-286.1, 213.6,-288.8, 217.9,-291.4, 222.2,-293.9, 226.6,-296.3, 231,-298.7, 235.4,-301, 239.9,-303.3, 244.4,-305.4, 249,-307.5, 253.5,-309.5,
            258.1,-311.4, 262.8,-313.3, 267.5,-315.1, 272,-317.1, 276.2,-319.8, 279.8,-323.3, 282.1,-327.7, 281.5,-332.5, 277.7,-335.7, 272.8,-336.7, 267.8,-336.7, 262.9,-336.2,
            257.9,-335.7, 252.9,-335, 248,-334.3, 243,-333.7, 238.1,-333, 233.1,-332.5, 228.1,-332, 223.1,-331.5, 218.2,-331.2, 213.2,-330.9, 208.2,-330.9, 203.2,-331.1,
            198.2,-331.7, 193.4,-333, 189.1,-335.5, 186.2,-339.5, 184.8,-344.3, 184.2,-349.3, 183.6,-354.3, 182.6,-359.1, 180.5,-363.7, 177,-367.1, 172.3,-368.7, 167.3,-368.6,
            162.5,-367.1, 158,-364.9, 153.9,-362.1, 150,-359, 146.2,-355.7, 142.5,-352.3, 138.9,-348.9, 135.4,-345.3, 131.9,-341.7, 128.5,-338.1, 125.2,-334.3, 121.9,-330.6,
            118.6,-326.8, 115.4,-322.9, 112.3,-319.1, 109.2,-315.1, 106.1,-311.2, 103.1,-307.2, 100.1,-303.2, 97.1,-299.2, 94.2,-295.1, 91.3,-291, 88.5,-286.9, 85.6,-282.8,
            82.8,-278.7, 80,-274.5, 77.3,-270.4, 74.5,-266.2, 71.8,-262, 69.1,-257.8, 66.5,-253.5, 63.8,-249.3, 61.2,-245, 58.6,-240.8, 56,-236.5, 53.4,-232.2,
            50.9,-227.9, 48.3,-223.6, 45.8,-219.3, 43.2,-215, 40.7,-210.7, 38.2,-206.3, 35.7,-202, 33.2,-197.7, 30.8,-193.3, 28.3,-189, 25.8,-184.6, 23.3,-180.3,
            20.8,-176, 18.3,-171.6, 15.8,-167.3, 13.1,-163.1, 10.2,-159, 7.1,-155.1, 3.8,-151.4, 0.3,-147.8, -3.3,-144.3, -7,-141, -10.8,-137.7, -14.7,-134.6,
            -18.8,-131.6, -22.9,-128.8, -27,-126.1, -31.3,-123.5, -35.7,-121.1, -40.3,-119, -44.9,-117.2, -49.7,-115.8, -54.6,-114.7, -59.5,-113.9, -64.5,-113.5, -69.5,-113.2,
            -74.5,-113.1, -79.5,-113, -84.5,-113, -89.5,-113, -94.5,-112.9, -99.5,-112.6, -104.5,-112, -109.4,-111.2, -114.3,-110, -119,-108.5, -123.7,-106.7, -128.2,-104.6,
            -132.7,-102.3, -137,-99.9, -141.2,-97.2, -145.3,-94.2, -149.1,-91, -152.7,-87.6, -156,-83.8, -159,-79.8, -161.3,-75.4, -162.9,-70.6, -163.7,-65.7, -163.6,-60.7,
            -162.5,-55.8, -160.6,-51.2, -157.9,-47, -154.5,-43.4, -150.5,-40.4, -146,-38.2, -141.2,-36.8, -136.2,-36.1, -131.3,-35.8, -126.3,-35.8, -121.3,-36.2, -116.3,-36.6,
            -111.3,-37.2, -106.4,-37.8, -101.4,-38.2, -96.4,-38.4, -91.4,-38.3, -86.4,-37.8, -81.5,-36.9, -76.6,-35.7, -71.8,-34.3, -67.1,-32.7, -62.4,-31.1, -57.7,-29.4,
            -53,-27.5, -48.4,-25.7, -43.8,-23.7, -39.2,-21.7, -34.6,-19.6, -30.1,-17.6, -25.6,-15.5, -21,-13.3, -16.6,-11.1, -12.2,-8.7, -7.9,-6.1, -3.9,-3.2,
        ] },
    ];

    // デモデータ: world ごとに コース full / full-rev (逆向き)。地形タイルはその場で合成する
    //   demo-w15 : 道幅 1.5 倍 (10.5m)。平面で交わる所は立体交差
    //   demo-w30 : 道幅 3 倍 (21m)。同上 (新設。ヘアピンの最小半径 13.4m > 半幅 10.5m なので路面の端は折り返さない)
    //   (従来の 7m と 2 倍 (14m) は使わない。必要なら widthScale: 1 / 2 で足す)
    const DEMO_WORLDS = [
        { id: "demo-w30", title: "デモ 道幅20m", course: "道幅3倍", widthScale: 3, separate: true },
        { id: "demo-w15", title: "デモ 道幅10m", course: "道幅1.5倍", widthScale: 1.5, separate: true },
        { id: "demo-test", title: "デモ テストコース", circuit: true },   // 地形なし。DEMO_CIRCUITS
    ];
    function makeDemoSource() {
        const cache = {};
        const once = (k, fn) => cache[k] || (cache[k] = fn());
        const worldOf = (id) => DEMO_WORLDS.find((w) => w.id === id);
        const legacy = (wid) => once("legacy:" + wid, () => { const w = worldOf(wid); return makeLegacyDemo({ widthScale: w.widthScale, separate: w.separate }); });
        const base = (wid) => once("base:" + wid, async () => {
            const L = legacy(wid);
            const f = new Float32Array(await L.bin("ribbon", "venusline_ribbon.bin"));
            const meta = await L.json("ribbon", "venusline_ribbon.json");
            return { f, meta, elev: L.elev };
        });
        // surf: GroundQuery が返す路面 (車は Vehicle4 のその路面の摩擦)。grip: 一輪・ボードの摩擦に掛ける値。alpha: 路面の色の濃さ (無ければ grip から)
        const TYPES = [{ id: 0, name: "normal" }, { id: 1, name: "wet", tint: "#5d6168" }, { id: 2, name: "snow", tint: "#e9eef2" }, { id: 3, name: "ice", tint: "#bfe3f2" },
            { id: 4, name: "dirt", tint: "#8a6a45", surf: "dirt", grip: 0.7, alpha: 0.85 }];
        const circuit = (cid) => once("circuit:" + cid, () => makeCircuitRibbon(DEMO_CIRCUITS.find((c) => c.id === cid)));
        const ZONES = [[600, 1200, 1, 0.7, 1.1, 40], [3000, 3200, 3, 0.15, 1.2, 40], [5000, 5400, 2, 0.4, 1.6, 60]];
        const course = (wid, rev) => once("course:" + wid + ":" + rev, async () => {
            const { f: f0, elev } = await base(wid);
            const n = f0.length / RS;
            let mL = new Uint8Array(n).fill(1), mR = new Uint8Array(n).fill(1);
            const grip = new Float32Array(n).fill(1), roll = new Float32Array(n).fill(1), type = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const s = f0[i * RS];
                if (s >= 1800 && s <= 2100) { mL[i] = 0; mR[i] = 0; }      // 例: トンネル
                if (s >= 4300 && s <= 4600) mL[i] = 0;                       // 例: 左側だけ無し
                if (elev[i]) { mL[i] = 1; mR[i] = 1; }                       // 橋 (立体交差の上側) は必ず両側に付ける
                for (const [a, b, t, g, r, bl] of ZONES) {
                    const d = Math.max(a - s, s - b, 0);
                    const w = d <= 0 ? 1 : d < bl ? 0.5 * (1 + Math.cos(Math.PI * d / bl)) : 0;
                    grip[i] = grip[i] * (1 - w) + g * w; roll[i] = roll[i] * (1 - w) + r * w; if (w >= 0.5) type[i] = t;
                }
            }
            let f = f0;
            if (rev) {
                f = reverseRibbon(f0);
                const rv = (a) => Uint8Array.from(Array.from(a).reverse());
                [mL, mR] = [rv(mR), rv(mL)];
                [grip, roll, type].forEach((a) => a.reverse());
            }
            const gd = makeGuardrailData(f, mL, mR, 0.4, 0.8, 4.0);
            const sd = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) sd.set([grip[i], roll[i], type[i]], i * 3);
            return { f, gd, sd };
        });
        const coursesOf = async (wid) => {
            const w = worldOf(wid);
            if (w.circuit) return DEMO_CIRCUITS.map((c) => ({ id: c.id, name: c.name, length_m: circuit(c.id).meta.totalDistance_m, closed: false, dir: `courses/${c.id}`, guardrail: true, slippery: false }));
            const { meta } = await base(wid);
            return [["full", `${w.course} 全線`], ["full-rev", `${w.course} 全線(逆)`]]
                .map(([id, name]) => ({ id, name, length_m: meta.totalDistance_m, closed: false, dir: `courses/${id}`, guardrail: true, slippery: true }));
        };
        return {
            label: "デモ",
            json: async (p) => {
                if (p === "worlds.json") {
                    const worlds = [];
                    for (const w of DEMO_WORLDS) worlds.push({ id: w.id, title: w.title, manifest: `${w.id}/world_manifest.json`, courses: await coursesOf(w.id) });
                    return { worlds };
                }
                let m = /^([\w-]+)\/(.+)$/.exec(p);
                const w = m && worldOf(m[1]);
                if (w && w.circuit) {
                    const rest = m[2];
                    if (rest === "world_manifest.json") return { name: w.id, title: w.title, origin: { e: 0, n: 0, crs: "demo" }, courses: await coursesOf(w.id) };
                    m = /^courses\/([\w-]+)\/(.+)$/.exec(rest);
                    if (m && DEMO_CIRCUITS.some((c) => c.id === m[1])) {
                        const c = circuit(m[1]);
                        if (m[2] === "course.json") return { id: m[1], name: m[1], ribbon: "venusline_ribbon.json", guardrail: { file: "guardrail.json" }, surface: { file: "surface.json" } };
                        if (m[2] === "venusline_ribbon.json") return c.meta;
                        if (m[2] === "guardrail.json") return c.gd.meta;
                        if (m[2] === "surface.json") return { version: 1, stride: 3, fields: ["grip", "rolling", "typeId"], types: TYPES };
                    }
                } else if (w) {
                    const wid = w.id, rest = m[2], { meta } = await base(wid);
                    if (rest === "world_manifest.json") return { name: wid, title: w.title, origin: meta.origin, terrain: { index: "terrain/terrain_index.json" }, courses: await coursesOf(wid) };
                    if (rest === "terrain/terrain_index.json") return legacy(wid).json("terrain", "terrain_index.json");
                    m = /^courses\/([\w-]+)\/(.+)$/.exec(rest);
                    if (m) {
                        const c = await course(wid, m[1] === "full-rev");
                        if (m[2] === "course.json") return { id: m[1], name: m[1], ribbon: "venusline_ribbon.json", guardrail: { file: "guardrail.json" }, surface: { file: "surface.json" } };
                        if (m[2] === "venusline_ribbon.json") return { ...meta, count: c.f.length / RS, totalDistance_m: c.f[c.f.length - RS] };
                        if (m[2] === "guardrail.json") return c.gd.meta;
                        if (m[2] === "surface.json") return { version: 1, stride: 3, fields: ["grip", "rolling", "typeId"], types: TYPES };
                    }
                }
                throw new Error("デモデータに " + p + " はありません");
            },
            bin: async (p) => {
                let m = /^([\w-]+)\/(.+)$/.exec(p);
                const w = m && worldOf(m[1]);
                if (w && w.circuit) {
                    m = /^courses\/([\w-]+)\/(.+)$/.exec(m[2]);
                    if (m && DEMO_CIRCUITS.some((c) => c.id === m[1])) {
                        const c = circuit(m[1]);
                        if (m[2] === "venusline_ribbon.bin") return c.f.buffer.slice(0);
                        if (m[2] === "guardrail.bin") return c.gd.bin.slice(0);
                        if (m[2] === "surface.bin") return c.sd.buffer.slice(0);
                    }
                } else if (w) {
                    const rest = m[2];
                    m = /^terrain\/(.+)$/.exec(rest);
                    if (m) return legacy(w.id).bin("terrain", m[1]);
                    m = /^courses\/([\w-]+)\/(.+)$/.exec(rest);
                    if (m) {
                        const c = await course(w.id, m[1] === "full-rev");
                        if (m[2] === "venusline_ribbon.bin") return c.f.buffer.slice(0);
                        if (m[2] === "guardrail.bin") return c.gd.bin;
                        if (m[2] === "surface.bin") return c.sd.buffer.slice(0);
                    }
                }
                throw new Error("デモデータに " + p + " はありません");
            },
        };
    }

    // ------------------------------------------------------------------
    // 道路 (venusline_ribbon.bin -> 左右端のリボンメッシュ + 路面の色)
    //   Float32 x stride(13): distance, cx,cy,cz, lx,ly,lz, rx,ry,rz, width, crossfall, flags
    // ------------------------------------------------------------------
    function makeRoadMaterial() {
        const mat = new BABYLON.ShaderMaterial("roadMat", scene, { vertex: "vlRoad", fragment: "vlRoad" }, {
            attributes: ["position", "normal", "uv", "uv2", "color"],
            uniforms: ["world", "worldViewProjection", "uSun", "uCamPos", "uFog", "uSurf", "uMark"],
        });
        mat.backFaceCulling = false;
        mat.zOffset = -2;
        mat.setVector3("uSun", SUN);
        mat.setVector3("uCamPos", new BABYLON.Vector3());
        mat.setVector4("uFog", new BABYLON.Vector4(SKY.r, SKY.g, SKY.b, CFG.fogDensity));
        mat.setFloat("uSurf", 1);
        const M = CFG.roadMarking;
        mat.setVector4("uMark", new BABYLON.Vector4(M.edgeInset, M.lineWidth, M.dashPeriod, M.dashLength));
        return mat;
    }

    function hexRgb(h) { const v = parseInt((h || "#7a8aa0").slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; }

    function buildCourse(meta, buf, surf, mat) {
        const stride = meta.stride, n = meta.count, f = new Float32Array(buf);
        const dist = new Float32Array(n), pos = new Float32Array(n * 3), flags = new Uint8Array(n);
        // 車の物理・自動運転用: 左右の端の点・半幅・進行方向の左(水平)・平面曲率・縦断の山の曲率
        const el = new Float32Array(n * 3), er = new Float32Array(n * 3);
        const aL = new Float32Array(n), aR = new Float32Array(n), latx = new Float32Array(n), latz = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const k = i * stride;
            dist[i] = f[k]; pos[3 * i] = f[k + 1]; pos[3 * i + 1] = f[k + 2]; pos[3 * i + 2] = f[k + 3]; flags[i] = f[k + 12];
            el[3 * i] = f[k + 4]; el[3 * i + 1] = f[k + 5]; el[3 * i + 2] = f[k + 6];
            er[3 * i] = f[k + 7]; er[3 * i + 1] = f[k + 8]; er[3 * i + 2] = f[k + 9];
            aL[i] = Math.hypot(f[k + 4] - f[k + 1], f[k + 6] - f[k + 3]);
            aR[i] = Math.hypot(f[k + 7] - f[k + 1], f[k + 9] - f[k + 3]);
            const lx = f[k + 4] - f[k + 7], lz = f[k + 6] - f[k + 9], l = Math.hypot(lx, lz) || 1;
            latx[i] = lx / l; latz[i] = lz / l;
        }
        // 平面曲率[1/m] (前後 +-6点の3点円。前後 +-3点の最大を取る = 自動運転・ライバルの減速用)
        const c0 = new Float32Array(n), cv0 = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const s = Math.min(6, i, n - 1 - i);
            if (s < 1) continue;
            const ax = pos[3 * (i - s)], az = pos[3 * (i - s) + 2], bx = pos[3 * i], bz = pos[3 * i + 2], cx = pos[3 * (i + s)], cz = pos[3 * (i + s) + 2];
            const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ac = Math.hypot(cx - ax, cz - az);
            const cr = Math.abs((bx - ax) * (cz - bz) - (bz - az) * (cx - bx));
            c0[i] = ab * bc * ac > 1e-9 ? 2 * cr / (ab * bc * ac) : 0;
            const s1 = (pos[3 * i + 1] - pos[3 * (i - s) + 1]) / Math.max(dist[i] - dist[i - s], 1e-3);
            const s2 = (pos[3 * (i + s) + 1] - pos[3 * i + 1]) / Math.max(dist[i + s] - dist[i], 1e-3);
            cv0[i] = Math.max(-(s2 - s1) / Math.max((dist[i + s] - dist[i - s]) / 2, 1e-3), 0);
        }
        const curv = new Float32Array(n), crest = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            let m = 0, m2 = 0;
            for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { m = Math.max(m, c0[j]); m2 = Math.max(m2, cv0[j]); }
            curv[i] = m; crest[i] = m2;
        }
        // 路面の色 (頂点色)
        const col = new Float32Array(n * 4);
        const tints = surf ? surf.info.types.map((t) => hexRgb(t.tint)) : [];
        for (let i = 0; i < n; i++) {
            if (!surf) { col.set([0, 0, 0, 0], i * 4); continue; }
            const t = surf.data[i * 3 + 2] | 0, g = surf.data[i * 3];
            const c = tints[t] || [0.48, 0.54, 0.63], ta = surf.info.types[t] && surf.info.types[t].alpha;
            col.set([c[0], c[1], c[2], ta != null ? ta : t === 0 && g > 0.995 ? 0 : Math.min(Math.max((1 - g) * 2.2, 0), 1)], i * 4);
        }
        const meshes = [], CH = 400;
        for (let i0 = 0; i0 < n - 1; i0 += CH - 1) {
            const i1 = Math.min(i0 + CH, n), m = i1 - i0;
            const P = new Float32Array(m * 6), NRM = new Float32Array(m * 6), UV = new Float32Array(m * 4), UV2 = new Float32Array(m * 4), COL = new Float32Array(m * 8);
            const IDX = new Uint16Array((m - 1) * 6);
            for (let j = 0; j < m; j++) {
                const k = (i0 + j) * stride, v = f[k];
                const w = Math.hypot(f[k + 4] - f[k + 7], f[k + 6] - f[k + 9]);   // 実際の端の間隔 [m]
                P.set([f[k + 4], f[k + 5], f[k + 6]], j * 6);
                P.set([f[k + 7], f[k + 8], f[k + 9]], j * 6 + 3);
                NRM.set([0, 1, 0, 0, 1, 0], j * 6);
                UV.set([0, v, w, v], j * 4);       // x: 左端からの距離 [m], y: 距離 [m]
                UV2.set([w, 0, w, 0], j * 4);      // 道幅 [m]
                COL.set(col.subarray((i0 + j) * 4, (i0 + j) * 4 + 4), j * 8);
                COL.set(col.subarray((i0 + j) * 4, (i0 + j) * 4 + 4), j * 8 + 4);
            }
            for (let j = 0; j < m - 1; j++) { const a = 2 * j, b = a + 1, c = a + 2, d = a + 3; IDX.set([a, c, b, b, c, d], j * 6); }
            const mesh = new BABYLON.Mesh("road_" + i0, scene);
            const vd = new BABYLON.VertexData();
            vd.positions = P; vd.normals = NRM; vd.uvs = UV; vd.uvs2 = UV2; vd.colors = COL; vd.indices = IDX;
            vd.applyToMesh(mesh);
            mesh.material = mat;
            mesh.isPickable = false;
            meshes.push(mesh);
        }
        buildBridgeMeshes(f, stride, n, flags, pos, aL, aR).forEach((m) => meshes.push(m));
        const dec = [];
        for (let i = 0; i < n; i += 4) dec.push(pos[3 * i], pos[3 * i + 2]);
        return {
            n, dist, pos, flags, f, stride, meshes, total: dist[n - 1], closed: !!meta.closed, dec: Float32Array.from(dec), surf,
            el, er, aL, aR, latx, latz, curv, crest,
            dispose() { meshes.forEach((m) => m.dispose()); },
            // 弧長 s (周回は剰余) に最も近い点の番号 (手前側)
            indexAtS(s) {
                s = this.closed ? ((s % this.total) + this.total) % this.total : Math.min(Math.max(s, 0), this.total);
                let lo = 0, hi = n - 1;
                while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (dist[mid] <= s) lo = mid; else hi = mid; }
                return lo;
            },
            // 点の番号の剰余 (周回は最後の点=最初の点 なので n-1 で回す)
            wrapIdx(u) { return this.closed ? (((u % (n - 1)) + (n - 1)) % (n - 1)) : Math.min(Math.max(u, 0), n - 1); },
            // 弧長 s・中心線から左へ lane[m] (負なら右) の路面の位置・向き・法線。lane は半幅の 0.8 倍までに丸める
            frame(s, lane, o) {
                s = this.closed ? ((s % this.total) + this.total) % this.total : Math.min(Math.max(s, 0), this.total);
                let lo = 0, hi = n - 1;
                while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (dist[mid] <= s) lo = mid; else hi = mid; }
                const j = lo, k = Math.min(lo + 1, n - 1), t = dist[k] > dist[j] ? (s - dist[j]) / (dist[k] - dist[j]) : 0, u = 1 - t;
                const j3 = 3 * j, k3 = 3 * k;
                let lx = latx[j] * u + latx[k] * t, lz = latz[j] * u + latz[k] * t;
                const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
                const half = lane >= 0 ? aL[j] * u + aL[k] * t : aR[j] * u + aR[k] * t;
                const ln = Math.sign(lane) * Math.min(Math.abs(lane), half * 0.8);
                const cy = pos[j3 + 1] * u + pos[k3 + 1] * t;
                const E = lane >= 0 ? el : er, ey = E[j3 + 1] * u + E[k3 + 1] * t;
                o.x = pos[j3] * u + pos[k3] * t + lx * ln; o.z = pos[j3 + 2] * u + pos[k3 + 2] * t + lz * ln;
                o.y = cy + (ey - cy) * Math.min(Math.abs(ln) / Math.max(half, 1e-3), 1);
                let tx = pos[k3] - pos[j3], ty = pos[k3 + 1] - pos[j3 + 1], tz = pos[k3 + 2] - pos[j3 + 2];
                if (tx * tx + ty * ty + tz * tz < 1e-8 && k + 1 < n) { tx = pos[k3 + 3] - pos[j3]; ty = pos[k3 + 4] - pos[j3 + 1]; tz = pos[k3 + 5] - pos[j3 + 2]; }
                let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
                let sx = (el[j3] - er[j3]) * u + (el[k3] - er[k3]) * t, sy = (el[j3 + 1] - er[j3 + 1]) * u + (el[k3 + 1] - er[k3 + 1]) * t, sz = (el[j3 + 2] - er[j3 + 2]) * u + (el[k3 + 2] - er[k3 + 2]) * t;
                l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l;
                let nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
                if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
                l = Math.hypot(nx, ny, nz) || 1;
                o.tx = tx; o.ty = ty; o.tz = tz; o.nx = nx / l; o.ny = ny / l; o.nz = nz / l; o.lx = lx; o.lz = lz; o.i = t < 0.5 ? j : k;
                return o;
            },
            nearestDist(x, z) {
                let best = 1e18;
                for (let i = 0; i < this.dec.length; i += 2) {
                    const dx = this.dec[i] - x, dz = this.dec[i + 1] - z, d2 = dx * dx + dz * dz;
                    if (d2 < best) best = d2;
                }
                return Math.sqrt(best);
            },
            // 距離 s での位置 (中心線の線形補間)
            at(s) {
                s = this.closed ? ((s % this.total) + this.total) % this.total : Math.min(Math.max(s, 0), this.total);
                let lo = 0, hi = n - 1;
                while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (dist[mid] <= s) lo = mid; else hi = mid; }
                const t = dist[hi] > dist[lo] ? (s - dist[lo]) / (dist[hi] - dist[lo]) : 0;
                const o = (a) => pos[3 * lo + a] * (1 - t) + pos[3 * hi + a] * t;
                return { x: o(0), y: o(1), z: o(2), i: t < 0.5 ? lo : hi };
            },
        };
    }

    // 高架 (flags の 8: デモの立体交差の上側) の見た目: 路面の下の桁 (左右の側面と下面) と橋脚
    //   橋脚は、ほかの区間の道路 (下を通る道路) の上には立てない。長さは十分にとり、下は地形に埋まる
    let bridgeMat = null;
    function buildBridgeMeshes(f, stride, n, flags, pos, aL, aR) {
        const out = [], DEPTH = 1.0, PIER_STEP = 18, PIER_LEN = 40, PIER_W = 1.4;
        if (!flags.some((fl) => fl & 8)) return out;
        if (!bridgeMat) {
            bridgeMat = new BABYLON.StandardMaterial("bridgeMat", scene);
            bridgeMat.diffuseColor = new BABYLON.Color3(0.62, 0.62, 0.6);
            bridgeMat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
            bridgeMat.backFaceCulling = false;
        }
        // 桁: 連続した高架の区間ごとに、左側面・下面・右側面の 3 枚の帯
        let i = 0;
        while (i < n) {
            if (!(flags[i] & 8)) { i++; continue; }
            let j = i;
            while (j < n && (flags[j] & 8)) j++;
            const a = Math.max(0, i - 1), b = Math.min(n - 1, j), m = b - a + 1;
            if (m >= 2) {
                const P = [], IDX = [];
                const strip = (pa, pb) => {   // pa(k), pb(k): 帯の 2 本の縁
                    const o = P.length / 3;
                    for (let k = a; k <= b; k++) { P.push(...pa(k), ...pb(k)); }
                    for (let q = 0; q < m - 1; q++) { const v = o + 2 * q; IDX.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
                };
                const L = (k, d) => [f[k * stride + 4], f[k * stride + 5] - d, f[k * stride + 6]];
                const R = (k, d) => [f[k * stride + 7], f[k * stride + 8] - d, f[k * stride + 9]];
                strip((k) => L(k, 0.02), (k) => L(k, DEPTH));
                strip((k) => L(k, DEPTH), (k) => R(k, DEPTH));
                strip((k) => R(k, DEPTH), (k) => R(k, 0.02));
                const mesh = new BABYLON.Mesh("bridgeDeck_" + i, scene);
                const vd = new BABYLON.VertexData();
                vd.positions = P; vd.indices = IDX;
                const NR = []; BABYLON.VertexData.ComputeNormals(P, IDX, NR); vd.normals = NR;
                vd.applyToMesh(mesh);
                mesh.material = bridgeMat; mesh.isPickable = false;
                out.push(mesh);
            }
            i = j;
        }
        // 橋脚: 高架の区間に PIER_STEP [m] ごと。ほかの区間の道路 (コースに沿って 40m 以上離れた点) の幅 + 2m 以内には立てない
        const pier = BABYLON.MeshBuilder.CreateBox("bridgePier", { width: PIER_W, height: PIER_LEN, depth: PIER_W }, scene);
        pier.material = bridgeMat; pier.isPickable = false;
        const mats = [];
        let last = -1e9;
        for (let k = 0; k < n; k++) {
            if (!(flags[k] & 8)) { last = -1e9; continue; }
            const s = f[k * stride];
            if (s - last < PIER_STEP) continue;
            const x = pos[3 * k], y = pos[3 * k + 1], z = pos[3 * k + 2];
            let clear = true;
            for (let q = 0; q < n && clear; q += 2) {
                if (Math.abs(f[q * stride] - s) < 40) continue;
                const dx = pos[3 * q] - x, dz = pos[3 * q + 2] - z, r = Math.max(aL[q], aR[q]) + 2 + PIER_W;
                if (dx * dx + dz * dz < r * r && pos[3 * q + 1] < y) clear = false;
            }
            if (!clear) continue;
            last = s;
            mats.push(BABYLON.Matrix.Translation(x, y - DEPTH - PIER_LEN / 2, z));
        }
        if (mats.length) {
            const buf = new Float32Array(mats.length * 16);
            mats.forEach((mt, q) => mt.copyToArray(buf, q * 16));
            pier.thinInstanceSetBuffer("matrix", buf, 16);
            pier.thinInstanceRefreshBoundingInfo(false);   // 見えている範囲の判定を橋脚全体に合わせる
            out.push(pier);
        } else pier.dispose();
        return out;
    }

    // ------------------------------------------------------------------
    // ガードレール (guardrail.json/.bin: run ごとの点列 = 道路の端の外側。上端は y + height_m)
    //   レール: 断面 8cm x 32cm の角材を点列に沿って押し出す / 支柱: post_spacing_m ごとの細い柱 (thin instance)
    // ------------------------------------------------------------------
    function buildGuardrail(meta, buf) {
        const P = new Float32Array(buf), H = meta.height_m, SP = meta.post_spacing_m;
        const mat = new BABYLON.StandardMaterial("guardMat", scene);
        mat.diffuseColor = new BABYLON.Color3(0.78, 0.8, 0.82);
        mat.specularColor = new BABYLON.Color3(0.25, 0.25, 0.25);
        mat.backFaceCulling = false;
        mat.twoSidedLighting = true;
        const meshes = [], matrices = [];
        const HT = 0.04, BH = 0.32, CH = 300;
        for (const run of meta.runs) {
            const a0 = run.first, cnt = run.count;
            // 水平の接線と、そのレールの横方向
            const tx = new Float32Array(cnt), tz = new Float32Array(cnt);
            for (let i = 0; i < cnt; i++) {
                const p = a0 + Math.max(i - 1, 0), q = a0 + Math.min(i + 1, cnt - 1);
                let dx = P[3 * q] - P[3 * p], dz = P[3 * q + 2] - P[3 * p + 2];
                const L = Math.hypot(dx, dz) || 1; tx[i] = dx / L; tz[i] = dz / L;
            }
            for (let i0 = 0; i0 < cnt - 1; i0 += CH - 1) {
                const i1 = Math.min(i0 + CH, cnt), m = i1 - i0;
                const pos = new Float32Array(m * 4 * 3), idx = new Uint32Array((m - 1) * 8 * 3);
                for (let j = 0; j < m; j++) {
                    const i = i0 + j, p = 3 * (a0 + i), lx = -tz[i] * HT, lz = tx[i] * HT, top = P[p + 1] + H, bot = top - BH;
                    pos.set([P[p] - lx, top, P[p + 2] - lz, P[p] + lx, top, P[p + 2] + lz, P[p] + lx, bot, P[p + 2] + lz, P[p] - lx, bot, P[p + 2] - lz], j * 12);
                }
                let w = 0;
                for (let j = 0; j < m - 1; j++) {
                    for (let e = 0; e < 4; e++) {
                        const a = j * 4 + e, b = j * 4 + (e + 1) % 4, c = a + 4, d = b + 4;
                        idx[w++] = a; idx[w++] = c; idx[w++] = b; idx[w++] = b; idx[w++] = c; idx[w++] = d;
                    }
                }
                const mesh = new BABYLON.Mesh("rail", scene);
                const vd = new BABYLON.VertexData();
                vd.positions = pos; vd.indices = idx;
                const nor = []; BABYLON.VertexData.ComputeNormals(pos, idx, nor); vd.normals = nor;
                vd.applyToMesh(mesh);
                mesh.material = mat; mesh.isPickable = false;
                meshes.push(mesh);
            }
            // 支柱: 弧長で SP ごと
            let acc = 0, next = 0;
            for (let i = 0; i < cnt; i++) {
                const p = 3 * (a0 + i);
                if (i > 0) acc += Math.hypot(P[p] - P[p - 3], P[p + 2] - P[p - 1]);
                if (acc >= next) {
                    const ang = Math.atan2(tx[i], tz[i]), c = Math.cos(ang), s = Math.sin(ang);
                    // 回転(Y軸) + 平行移動 の 4x4 (列優先)
                    matrices.push(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, P[p], P[p + 1], P[p + 2], 1);
                    next += SP;
                }
            }
        }
        if (matrices.length) {
            const post = BABYLON.MeshBuilder.CreateBox("guardPost", { width: 0.12, height: H, depth: 0.12 }, scene);
            post.bakeTransformIntoVertices(BABYLON.Matrix.Translation(0, H / 2, 0));
            post.material = mat; post.isPickable = false;
            post.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, true);
            post.alwaysSelectAsActiveMesh = true;
            meshes.push(post);
        }
        return {
            meshes, runs: meta.runs, posts: matrices.length / 16,
            setVisible(on) { meshes.forEach((m) => m.setEnabled(on)); },
            dispose() { meshes.forEach((m) => m.dispose()); mat.dispose(); },
            // 距離 s で、左/右にガードレールがあるか
            has(s, side) { return meta.runs.some((r) => r.side === side && s >= r.s_start && s <= r.s_end); },
        };
    }

    // デモ用: 中心線が平面で交わる (道路が重なる) 所を立体交差にする
    //   中心線どうしの水平距離が「道幅 + 3m」未満で、コースに沿って 60m 以上離れた 2 点 (i < j) を交差とみなし、
    //   高さの差が CLEAR になるまで、後から通る側 j を持ち上げ、先に通る側 i を下げる (半分ずつ)。
    //   持ち上げ・下げはガウス形 (幅 sigma) の山の包絡にして、縦断勾配の増え方を抑える。
    //   cy (標高) を書き換え、elev に橋 (上を通る側。交差の前後 8m を含む) の印を付ける
    function separateCrossings(cx, cz, cy, elev, ds, HALF) {
        const N = cx.length, CLEAR = 7, sigma = 38, Dmin = 2 * HALF + 3, gap = Math.ceil(60 / ds), cell = 24;
        const grid = new Map();
        for (let i = 0; i < N; i++) { const k = Math.floor(cx[i] / cell) + "," + Math.floor(cz[i] / cell); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
        const pairs = [];
        for (let j = 0; j < N; j++) {
            const gx = Math.floor(cx[j] / cell), gz = Math.floor(cz[j] / cell);
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                const l = grid.get((gx + a) + "," + (gz + b));
                if (!l) continue;
                for (const i of l) if (i < j - gap && Math.hypot(cx[i] - cx[j], cz[i] - cz[j]) < Dmin) pairs.push(i, j);
            }
        }
        if (!pairs.length) return;
        const off = new Float64Array(N), R = Math.ceil(4 * sigma / ds), up = new Float64Array(N), dn = new Float64Array(N);
        const tu = new Float64Array(N), td = new Float64Array(N);
        for (let it = 0; it < 100; it++) {
            up.fill(0); dn.fill(0);
            let any = false;
            for (let q = 0; q < pairs.length; q += 2) {
                const i = pairs[q], j = pairs[q + 1], v = CLEAR + 0.4 - ((cy[j] + off[j]) - (cy[i] + off[i]));
                if (v > 0) { up[j] = Math.max(up[j], v / 2); dn[i] = Math.max(dn[i], v / 2); any = true; }
            }
            if (!any) break;
            tu.fill(0); td.fill(0);
            for (let c = 0; c < N; c++) {
                if (!up[c] && !dn[c]) continue;
                for (let k = Math.max(0, c - R); k <= Math.min(N - 1, c + R); k++) {
                    const g = Math.exp(-0.5 * ((k - c) * ds / sigma) ** 2);
                    if (up[c]) tu[k] = Math.max(tu[k], up[c] * g);
                    if (dn[c]) td[k] = Math.max(td[k], dn[c] * g);
                }
            }
            for (let k = 0; k < N; k++) off[k] += tu[k] - td[k];
        }
        // 包絡の角を取る (9 点の移動平均 x2)
        let o = off;
        for (let pass = 0; pass < 2; pass++) {
            const q = new Float64Array(N);
            for (let k = 0; k < N; k++) { let sum = 0, n = 0; for (let m = -4; m <= 4; m++) { const t = k + m; if (t >= 0 && t < N) { sum += o[t]; n++; } } q[k] = sum / n; }
            o = q;
        }
        for (let k = 0; k < N; k++) cy[k] += o[k];
        // 橋の印: 上を通る側 (前後 8m を含む)。ただし、別の交差で下を通る点は地面側 (地形を道路に合わせる) のまま
        const lower = new Uint8Array(N), m8 = Math.ceil(8 / ds);
        for (let q = 0; q < pairs.length; q += 2) lower[pairs[q]] = 1;
        for (let q = 1; q < pairs.length; q += 2) {
            const j = pairs[q];
            for (let k = Math.max(0, j - m8); k <= Math.min(N - 1, j + m8); k++) if (!lower[k]) elev[k] = 1;
        }
    }

    // デモデータ: venusline_terrain.py と同じ形式(index + uint16タイル + ribbon.bin)を合成する
    //   opt.widthScale: 道幅の倍率 (1 = 従来の 7m)
    //   opt.separate:   true なら、道路どうしが平面で交わる (重なる) 所を立体交差にする
    //                   (後から通る側を持ち上げ、先に通る側を下げる。上側は橋として扱い、地形は盛らずに削るだけ)
    function makeLegacyDemo(opt = {}) {
        const T = 129, RES = [2, 5, 15, 60], RAD = [120, 500, 2000, 6000], CLEAR = [3, 7.5, 22, 85];
        const ZMIN = 1300, ZMAX = 1900;
        const base = (x, z) => 1500 + 32 * Math.sin(x / 420) * Math.cos(z / 360) + 6 * Math.sin(x / 110 + z / 140)
            + 2.0 * Math.sin(x / 31 + z / 43) + 0.01 * x;
        // 中心線(1.5m間隔、ヘアピン4か所)
        const ds = 1.5, N = 4000;
        const cx = new Float64Array(N), cz = new Float64Array(N), cy = new Float64Array(N);
        let th = 0.6, px = 0, pz = 0;
        const hairpins = [900, 2200, 3500, 4800];
        for (let i = 0; i < N; i++) {
            const s = i * ds;
            let k = 0.004 * Math.sin(s / 260) + 0.008 * Math.sin(s / 95 + 1.1);
            hairpins.forEach((h, j) => { k += (j % 2 ? -1 : 1) * 0.07 * Math.exp(-0.5 * ((s - h) / 22) ** 2); });
            th += k * ds;
            cx[i] = px; cz[i] = pz;
            px += Math.cos(th) * ds; pz += Math.sin(th) * ds;
        }
        // 道路の標高: 位置だけで決まる(地形を空間的にぼかした)値にする。道路どうしが交差する所でも高さがそろい、段差ができない
        const smoothBase = (x, z) => {
            let a = 0, w = 0;
            for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) {
                const dx = ix * 20, dz = iz * 20, k = Math.exp(-(dx * dx + dz * dz) / (2 * 28 * 28));
                a += k * base(x + dx, z + dz); w += k;
            }
            return a / w;
        };
        for (let i = 0; i < N; i++) cy[i] = smoothBase(cx[i], cz[i]);
        const HALF = 3.5 * (opt.widthScale || 1);
        // 立体交差: elev[i] = 1 なら橋 (上を通る側)。地形はこの点に向けて盛らない
        const elev = new Uint8Array(N);
        if (opt.separate) separateCrossings(cx, cz, cy, elev, ds, HALF);

        // 近傍検索用の格子(粗いLODほど間引く)
        const grids = {};
        const gridFor = (stride, cell, onBridge = false) => {
            const key = stride + "_" + cell + (onBridge ? "_b" : "");
            if (grids[key]) return grids[key];
            const m = new Map();
            for (let i = 0; i < N; i += onBridge ? 1 : stride) {
                if (!!elev[i] !== onBridge) continue;
                const k = Math.floor(cx[i] / cell) + "," + Math.floor(cz[i] / cell);
                if (!m.has(k)) m.set(k, []);
                m.get(k).push(i);
            }
            return (grids[key] = { m, cell });
        };
        const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
        const lvCfg = RES.map((res, li) => {
            const clear = CLEAR[li], infl = Math.max(30, clear + 15);
            const stride = [1, 2, 4, 8][li], cell = [16, 32, 64, 128][li];
            return { clear, infl, stride, cell, rq: HALF + Math.max(0.8, clear) + infl + 2, grid: gridFor(stride, cell),
                bgrid: opt.separate ? gridFor(stride, cell, true) : null };
        });
        // exporter(venusline_terrain.py)と同じ考え方: 路床 + 切土/盛土をclampで作る
        // 最も近い点 (結果は near.d2 / near.i に入れる。1 サンプルごとに配列を作らない)
        const near = { d2: 1e18, i: -1 };
        const nearestIn = (grid, x, z, rq) => {
            const gx = Math.floor(x / grid.cell), gz = Math.floor(z / grid.cell), reach = Math.ceil(rq / grid.cell);
            let bd = 1e18, bi = -1;
            for (let a = -reach; a <= reach; a++) {
                for (let b = -reach; b <= reach; b++) {
                    const arr = grid.m.get((gx + a) + "," + (gz + b));
                    if (!arr) continue;
                    for (let q = 0; q < arr.length; q++) {
                        const i = arr[q], dx = x - cx[i], dz = z - cz[i], d2 = dx * dx + dz * dz;
                        if (d2 < bd) { bd = d2; bi = i; }
                    }
                }
            }
            near.d2 = bd; near.i = bi;
        };
        const carvedGround = (x, z, B, c) => {
            nearestIn(c.grid, x, z, c.rq);
            const bd = near.d2, bi = near.i;
            if (bi < 0) return B;
            const u = Math.max(Math.sqrt(bd) - HALF, 0);
            if (u > c.infl) return B;
            const up = Math.max(u - Math.max(0.8, c.clear), 0);
            const he = cy[bi] - 0.1;
            const z1 = Math.min(Math.max(B, he - up * 0.67), he + up * 1.0);
            return B + (1 - sstep(c.infl - 10, c.infl, u)) * (z1 - B);
        };
        const carved = (x, z, li) => {
            const B = base(x, z), c = lvCfg[li];
            let h = carvedGround(x, z, B, c);
            if (c.bgrid) {
                // 橋の下: 地形は桁の下面 (路面 - 1.2m) より上に出ないように削るだけ (下の道路のための盛り土・切り土は上で済んでいる)
                nearestIn(c.bgrid, x, z, c.rq);
                const bd = near.d2, bi = near.i;
                if (bi >= 0) {
                    const u = Math.max(Math.sqrt(bd) - HALF, 0);
                    if (u <= c.infl) h = Math.min(h, cy[bi] - 1.2 + Math.max(u - Math.max(0.8, c.clear), 0) * 1.0);
                }
            }
            return h;
        };

        // index
        const bx0 = Math.min(...cx), bx1 = Math.max(...cx), bz0 = Math.min(...cz), bz1 = Math.max(...cz);
        const dec = []; for (let i = 0; i < N; i += 4) dec.push(i);
        const levels = RES.map((res, li) => {
            const S = (T - 1) * res, rad = RAD[li], tiles = [];
            for (let tz = Math.floor((bz0 - rad) / S); tz <= Math.floor((bz1 + rad) / S); tz++) {
                for (let tx = Math.floor((bx0 - rad) / S); tx <= Math.floor((bx1 + rad) / S); tx++) {
                    const mx = (tx + 0.5) * S, mz = (tz + 0.5) * S;
                    let dm = 1e18;
                    for (const i of dec) { const dx = cx[i] - mx, dz = cz[i] - mz; dm = Math.min(dm, dx * dx + dz * dz); }
                    if (Math.sqrt(dm) <= rad + 0.7072 * S) {
                        tiles.push({ tx, tz, x0: tx * S, z0: tz * S, zmin: ZMIN, zmax: ZMAX, file: `L${li}/t_${tx}_${tz}.bin` });
                    }
                }
            }
            return { level: li, res, tileSpan: S, radius: rad, clear: CLEAR[li], tileCount: tiles.length, tiles };
        });
        const index = { crs: "demo", origin: { e: 0, n: 0 }, tileSamples: T, levels };

        // ribbon (stride 13)
        const stride = 13, f = new Float32Array(N * stride);
        for (let i = 0; i < N; i++) {
            const j = Math.min(i + 1, N - 1), i0 = Math.max(i - 1, 0);
            let dx = cx[j] - cx[i0], dz = cz[j] - cz[i0];
            const l = Math.hypot(dx, dz); dx /= l; dz /= l;
            const nx = -dz, nz = dx, k = i * stride;
            f.set([i * ds, cx[i], cy[i], cz[i], cx[i] + nx * HALF, cy[i], cz[i] + nz * HALF,
                cx[i] - nx * HALF, cy[i], cz[i] - nz * HALF, 2 * HALF, 0, elev[i] ? 1 | 8 : 0], k);   // flags: 1 = 橋, 8 = デモの高架 (桁・橋脚を描く)
        }
        const meta = { count: N, stride, closed: false, totalDistance_m: (N - 1) * ds, origin: { e: 0, n: 0, crs: "demo" } };

        // タイルの生成 (1 枚 15～65ms かかる)。描画を止めないよう、SLICE_MS ごとに処理を譲りながら行で区切って作る
        const SLICE_MS = 4;
        const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
        // 処理を譲る: setTimeout(0) はブラウザでは続けて使うと 4ms 以上待たされるので、MessageChannel で譲る
        const mc = typeof MessageChannel !== "undefined" ? new MessageChannel() : null, waiters = [];
        if (mc) mc.port1.onmessage = () => { const r = waiters.shift(); if (r) r(); };
        const yieldNow = () => new Promise((r) => { if (mc) { waiters.push(r); mc.port2.postMessage(0); } else setTimeout(r, 0); });
        const tileBin = async (name) => {
            const m = /^L(\d+)\/t_(-?\d+)_(-?\d+)\.bin$/.exec(name);
            const li = +m[1], tx = +m[2], tz = +m[3], res = RES[li], S = (T - 1) * res;
            const q = new Uint16Array(T * T);
            let t0 = nowMs();
            for (let r = 0; r < T; r++) {
                for (let c = 0; c < T; c++) {
                    const h = carved(tx * S + c * res, tz * S + r * res, li);
                    q[r * T + c] = Math.round(((h - ZMIN) / (ZMAX - ZMIN)) * 65535);
                }
                if (nowMs() - t0 > SLICE_MS) { await yieldNow(); t0 = nowMs(); }
            }
            return q.buffer;
        };
        // 生成は 1 枚ずつ順番に。作ったタイルは取っておき、もう一度要るときは作り直さない (地形は毎回同じ結果になる)
        //   (以前は取っておかなかったので、遠ざかって捨てたタイルに戻るたびに作り直していた)
        const tileCache = new Map();   // name -> Promise<ArrayBuffer>
        let chain = Promise.resolve();
        const tile = (name) => {
            let p = tileCache.get(name);
            if (!p) {
                p = chain.then(yieldNow).then(() => tileBin(name));
                chain = p.catch(() => {});                 // 1 枚失敗しても、後のタイルは作り続ける
                p.catch(() => tileCache.delete(name));     // 失敗したものは次に要るとき作り直す
                tileCache.set(name, p);
            }
            return p.then((buf) => buf.slice(0));   // 呼び出し側に渡すのは写し (取っておく元は書き換えさせない)
        };
        return {
            label: "デモデータ",
            elev,
            json: async (kind, name) => {
                if (name === "terrain_index.json") return index;
                if (name === "venusline_ribbon.json") return meta;
                throw new Error("デモデータに " + name + " はありません");
            },
            bin: async (kind, name) => (kind === "ribbon" ? f.buffer.slice(0) : tile(name)),
        };
    }
    // ------------------------------------------------------------------
    // 地形LOD
    //   * 各LODは「道路から radius[m] 以内」を覆うタイル群 (terrain_index.json)
    //   * カメラを中心とした正方形のリングで使うLODを決める:
    //       LOD l が描かれるのは  inner_l <= max(|dx|,|dz|) <= outer_l  の範囲
    //       outer_l = radius_l x ringScale (カメラが道路から離れたら、その分だけ控える)
    //       inner_l = outer_{l-1} - overlap  (粗いLODは細かいLODの下に少し潜り込ませる = 隙間防止)
    //     リングの外側はシェーダのdiscardで消すので、タイルの境界とLODの境界がそろっていなくてよい
    //   * 必要なタイルだけ非同期に読み込み、遠ざかったものは片付ける
    //   高速化 (v2)
    //   * 材質は LOD ごとに1つ。タイルごとの色タイル・位置はメッシュを描く直前に差し替える (onBindObservable)
    //   * メッシュは使い回す (LODごとのプール)。GPUのバッファを作り直さず、中身だけ書き換える
    //   * タイルの番号は数値のキー (文字列を作らない。getHeight は車の物理から毎フレーム何百回も呼ばれる)
    //   * terrain_index.json の apron=1 (venusline_terrain.py --apron 1) なら、縁のサンプルで端の法線をそのタイルだけで計算する。
    //     apron=0 (従来の形式・デモ) では隣のタイルが来たときに端の法線を直し、GPUへの転送はフレームの最後にまとめる
    //   * 視錐台カリング用の範囲は、タイルの位置と zmin/zmax から直接決める
    // ------------------------------------------------------------------
    const tkey = (tx, tz) => (tx + 32768) * 65536 + (tz + 32768);   // タイル番号 -> 数値のキー

    class TerrainLOD {
        constructor(index, source, hRange, colorMeta) {
            this.index = index;
            this.source = source;
            this.T = index.tileSamples;
            this.apron = index.apron | 0;                 // タイルの外側の縁のサンプル数 (0 / 1)
            this.TA = this.T + 2 * this.apron;            // ファイルの1辺のサンプル数
            this.indices = this.makeIndices(this.T);
            this.queue = [];      // 読み込み済みで、メッシュ生成待ち
            this.inflight = 0;
            this.planTimer = 1e9;
            this.disposed = false;
            this.debug = false;
            this.useColor = true;
            this.poolMax = CFG.terrainPoolPerLevel ?? 16;  // LODごとに取っておく使い回し用メッシュの数
            this.dirty = new Set();                       // 端の法線を直したタイル (フレームの最後にまとめてGPUへ)
            this.color = colorMeta && Array.isArray(colorMeta.levels) ? colorMeta : null;   // terrain_color.json (無ければ手続き的な色)
            this.camPos = new BABYLON.Vector3();
            this.vCam = new BABYLON.Vector2();
            this.vSun = SUN.clone();
            this.vFog = new BABYLON.Vector4(SKY.r, SKY.g, SKY.b, CFG.fogDensity);
            this.vH = new BABYLON.Vector2(hRange[0], hRange[1]);
            const sea = index.sea && index.sea.mode && index.sea.mode !== "off" ? index.sea : null;
            this.vSea = new BABYLON.Vector2(sea ? sea.level_m : 0, sea ? 1 : 0);
            this.tints = [[1, 0.2, 0.2], [0.2, 1, 0.2], [0.2, 0.4, 1], [1, 0.9, 0.2], [1, 0.4, 1]];
            // 色タイルが無いタイル用の白い1x1テクスチャ (sampler未設定の警告を避ける)
            this.white = BABYLON.RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
            this.noTile = new BABYLON.Vector4(0, 0, 1, 0);
            this._bmin = new BABYLON.Vector3();
            this._bmax = new BABYLON.Vector3();
            this._hA = this.apron ? new Float32Array(this.TA * this.TA) : null;   // 縁つきの高さ (作業用)
            this.levels = index.levels.map((info, li) => {
                // リング(内径, 外径)はLODごとに持ち、そのLODの材質に渡す
                const map = new Map();
                for (const e of info.tiles) { e._k = tkey(e.tx, e.tz); map.set(e._k, e); }
                const cl = this.color && this.color.levels.find((v) => v.level === li);
                const colorKeys = new Set();
                if (cl) for (const nm of cl.tiles) { const m = /^t_(-?\d+)_(-?\d+)$/.exec(nm); if (m) colorKeys.add(tkey(+m[1], +m[2])); }
                const L = { li, info, res: info.res, S: info.tileSpan, radius: info.radius, map, entries: info.tiles, tiles: new Map(),
                    loading: new Set(), wanted: new Set(), ring: new BABYLON.Vector2(0, 0), inner: 0, outer: 0, colorKeys, pool: [], mat: null };
                L.mat = this.makeMaterial(L);
                return L;
            });
        }

        // LODごとの材質 (そのLODの全タイルで共有)。タイルごとの値 (色タイル・その範囲) は描く直前に差し替える
        makeMaterial(L) {
            const mat = new BABYLON.ShaderMaterial(`terrainL${L.li}`, scene, { vertex: "vlTerrain", fragment: "vlTerrain" }, {
                attributes: ["position", "normal"],
                uniforms: ["world", "worldViewProjection", "uCam", "uRing", "uCamPos", "uSun", "uFog", "uHRange", "uTint",
                    "uDebug", "uTile", "uLight", "uSea"],
                samplers: ["uTex"],
            });
            mat.backFaceCulling = false;
            mat.zOffset = L.li * 1.0;                         // 粗いLODほど奥へ: 重なる範囲では細かい方が勝つ
            if ("zOffsetUnits" in mat) mat.zOffsetUnits = L.li * 2.0;
            mat.setVector2("uCam", this.vCam); mat.setVector2("uRing", L.ring);
            mat.setVector3("uCamPos", this.camPos); mat.setVector3("uSun", this.vSun);
            mat.setVector4("uFog", this.vFog); mat.setVector2("uHRange", this.vH);
            mat.setVector3("uTint", new BABYLON.Vector3(...this.tints[L.li % this.tints.length]));
            mat.setFloat("uDebug", this.debug ? 1 : 0);
            mat.setFloat("uLight", this.color && this.color.style === "imagery" ? 0.35 : 1.0);
            mat.setVector2("uSea", this.vSea);
            mat.setTexture("uTex", this.white);
            mat.setVector4("uTile", this.noTile);
            mat.onBindObservable.add((mesh) => {
                const t = mesh._vlTile, eff = mat.getEffect();
                if (!t || !eff) return;
                eff.setTexture("uTex", t.tex || this.white);
                eff.setVector4("uTile", t.vTile);
            });
            return mat;
        }

        makeIndices(T) {
            const idx = T * T <= 65535 ? new Uint16Array((T - 1) * (T - 1) * 6) : new Uint32Array((T - 1) * (T - 1) * 6);
            let p = 0;
            for (let r = 0; r < T - 1; r++) {
                for (let c = 0; c < T - 1; c++) {
                    const a = r * T + c, b = a + 1, d = a + T, e = d + 1;
                    idx[p++] = a; idx[p++] = d; idx[p++] = b; idx[p++] = b; idx[p++] = d; idx[p++] = e;
                }
            }
            return idx;
        }

        eachTile(fn) { for (const L of this.levels) for (const t of L.tiles.values()) fn(t, L); }

        setDebug(on) { this.debug = on; for (const L of this.levels) L.mat.setFloat("uDebug", on ? 1 : 0); }

        setUseColor(on) { this.useColor = on; this.eachTile((t) => { t.vTile.w = on && t.tex ? 1 : 0; }); }

        // ---- 毎フレーム: シェーダ用の値を更新し、メッシュ生成を進める
        frame(camPos, camRoadDist, dt) {
            this.camPos.copyFrom(camPos);
            this.vCam.set(camPos.x, camPos.z);
            this.computeRings(camRoadDist);
            for (const L of this.levels) L.ring.set(L.inner, L.outer);
            this.planTimer += dt;
            if (this.planTimer >= CFG.planInterval) { this.planTimer = 0; this.plan(camPos); }
            this.buildPending();
            this.flushDirty();
        }

        computeRings(camRoadDist) {
            let prevOuter = 0;
            this.levels.forEach((L, li) => {
                const last = li === this.levels.length - 1;
                let outer = last ? Infinity : Math.min(L.radius * CFG.ringScale, L.radius - camRoadDist - CFG.edgeMargin);
                outer = Math.max(outer, prevOuter, 0);
                const overlap = CFG.overlapCells * L.res;
                L.inner = li === 0 ? 0 : Math.max(prevOuter - overlap, 0);
                L.outer = outer;
                prevOuter = outer;
            });
        }

        // ---- タイルの要否 (0.25秒ごと)
        plan(camPos) {
            const cx = camPos.x, cz = camPos.z;
            const roadDist = this.lastRoadDist || 0;
            const pin = this.pin, PIN = CFG.pinHalf;
            const want = [];
            for (const L of this.levels) {
                L.wanted.clear();
                const S = L.S, active = L.outer > L.inner + 1e-6;
                const half = Number.isFinite(L.outer) ? L.outer : L.radius + roadDist + S;
                const margin = Math.max(0.35 * half, 0.25 * S);
                const hin = L.inner;
                for (const e of L.entries) {
                    const x0 = e.x0, x1 = x0 + S, z0 = e.z0, z1 = z0 + S, key = e._k;
                    // カメラ中心の正方形 (半辺 half + m) と重なるか
                    const dx = Math.max(x0 - cx, cx - x1, 0), dz = Math.max(z0 - cz, cz - z1, 0), dm = Math.max(dx, dz);
                    const hidden = hin > 0 && x0 >= cx - hin && x1 <= cx + hin && z0 >= cz - hin && z1 <= cz + hin;
                    const pinned = L.li === 0 && pin && x1 >= pin.x - PIN && x0 <= pin.x + PIN && z1 >= pin.z - PIN && z0 <= pin.z + PIN;
                    if ((active && dm <= half + margin && !hidden) || pinned) {
                        L.wanted.add(key);
                        if (!L.tiles.has(key) && !L.loading.has(key)) {
                            const mx = (x0 + x1) / 2 - cx, mz = (z0 + z1) / 2 - cz;
                            want.push({ L, key, e, d: Math.hypot(mx, mz) });
                        }
                    }
                    const t = L.tiles.get(key);
                    if (t) {
                        t.mesh.setEnabled(active && dm <= half && !hidden);                   // 厳密なリング内だけ表示
                        if (!pinned && !(active && dm <= half + 2 * margin)) this.dropTile(L, key); // 遠ざかったタイルの片付け (ヒステリシス)
                    }
                }
            }
            // 細かいLODを先に、近いものから読み込む
            want.sort((a, b) => a.L.li - b.L.li || a.d - b.d);
            for (const w of want) {
                if (this.inflight >= CFG.maxParallelFetch) break;
                this.fetchTile(w.L, w.key, w.e);
            }
        }

        async loadColorTexture(buf) {
            const ext = this.color.format;
            const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
            const url = URL.createObjectURL(new Blob([buf], { type: mime }));
            const tex = await new Promise((resolve) => {
                let t = null, done = false;
                const fin = (v) => { if (!done) { done = true; resolve(v); } };
                t = new BABYLON.Texture(url, scene, false, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
                    () => fin(t), () => fin(null), null, false, undefined, mime);
                setTimeout(() => fin(t), 8000);
            });
            if (tex) {
                tex.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
                tex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
                tex.anisotropicFilteringLevel = 8;
            }
            return { tex, url };
        }

        async fetchTile(L, key, e) {
            L.loading.add(key);
            this.inflight++;
            try {
                const name = `t_${e.tx}_${e.tz}`;
                const wantColor = this.color && L.colorKeys.has(key);
                const [buf, cbuf] = await Promise.all([
                    this.source.bin("terrain", e.file),
                    wantColor ? this.source.bin("terrain", `color/L${L.li}/${name}.${this.color.format}`).catch(() => null) : null,
                ]);
                let color = null;
                if (cbuf && !this.disposed) color = await this.loadColorTexture(cbuf);
                if (this.disposed) { if (color) { color.tex && color.tex.dispose(); URL.revokeObjectURL(color.url); } return; }
                this.queue.push({ L, key, e, q: new Uint16Array(buf), color });
            } catch (err) {
                console.warn("タイル読み込み失敗", e.file, err);
            } finally {
                this.inflight--;
                L.loading.delete(key);
            }
        }

        buildPending() {
            const t0 = performance.now();
            while (this.queue.length && performance.now() - t0 < CFG.buildBudgetMs) {
                const it = this.queue.shift();
                if (!it.L.wanted.has(it.key) || it.L.tiles.has(it.key)) { // 到着までに不要になった
                    if (it.color) { it.color.tex && it.color.tex.dispose(); URL.revokeObjectURL(it.color.url); }
                    continue;
                }
                this.buildTile(it.L, it.key, it.e, it.q, it.color);
            }
        }

        // 遠ざかったタイル: メッシュは隠してプールへ (次のタイルで使い回す)。色タイルは捨てる
        dropTile(L, key) {
            const t = L.tiles.get(key);
            if (!t) return;
            const m = t.mesh;
            m.setEnabled(false);
            m._vlTile = null;
            if (t.tex) t.tex.dispose();
            if (t.url) URL.revokeObjectURL(t.url);
            this.dirty.delete(t);
            L.tiles.delete(key);
            if (L.pool.length < this.poolMax && !this.disposed) L.pool.push(m);
            else m.dispose();
        }

        // ---- タイル -> メッシュ
        buildTile(L, key, e, q, color) {
            const T = this.T, A = this.apron, TA = this.TA, res = L.res, zmin = e.zmin, k = (e.zmax - e.zmin) / 65535;
            if (q.length !== TA * TA) { console.warn("タイルの大きさが terrain_index.json と合いません", e.file, q.length); return; }
            let mesh = L.pool.pop() || null;
            const pos = mesh ? mesh._vlPos : new Float32Array(T * T * 3);
            const nor = mesh ? mesh._vlNor : new Float32Array(T * T * 3);
            const h = mesh ? mesh._vlH : new Float32Array(T * T);
            // 高さ (縁があれば縁つきの作業配列にも)
            if (A) {
                const hA = this._hA;
                for (let i = 0; i < hA.length; i++) hA[i] = zmin + q[i] * k;
                for (let r = 0; r < T; r++) h.set(hA.subarray((r + A) * TA + A, (r + A) * TA + A + T), r * T);
            } else {
                for (let i = 0; i < h.length; i++) h[i] = zmin + q[i] * k;
            }
            let p = 0;
            for (let r = 0; r < T; r++) {
                const z = e.z0 + r * res;
                for (let c = 0; c < T; c++) { pos[p++] = e.x0 + c * res; pos[p++] = h[r * T + c]; pos[p++] = z; }
            }
            const tile = { key, e, heights: h, normals: nor, mesh: null, tex: null, url: null,
                vTile: new BABYLON.Vector4(0, 0, 1, 0) };
            if (color && color.tex) {
                // 色タイルは 地形タイルの範囲 + 外側 border 画素 (venusline_texture.py)
                const texel = L.S / this.color.size, ext = L.S + 2 * this.color.border * texel;
                tile.vTile.set(e.x0 - this.color.border * texel, e.z0 - this.color.border * texel, ext, this.useColor ? 1 : 0);
                tile.tex = color.tex; tile.url = color.url;
            } else if (color) {
                URL.revokeObjectURL(color.url);
            }
            L.tiles.set(key, tile);
            // 法線: 内側は中心差分。端は縁 (apron) か、読み込み済みの隣のタイルの高さを使う
            if (A) this.normalsApron(this._hA, nor, res);
            else this.normalsOwn(L, tile, nor);
            if (!mesh) {
                mesh = new BABYLON.Mesh(`terrain_L${L.li}`, scene);
                const vd = new BABYLON.VertexData();
                vd.positions = pos; vd.normals = nor; vd.indices = this.indices;
                vd.applyToMesh(mesh, true);
                mesh.material = L.mat;
                mesh.isPickable = false;
                mesh.freezeWorldMatrix();
                mesh._vlPos = pos; mesh._vlNor = nor; mesh._vlH = h;
            } else {
                mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind, pos, false);
                mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind, nor, false);
            }
            this._bmin.set(e.x0, e.zmin, e.z0);
            this._bmax.set(e.x0 + L.S, e.zmax, e.z0 + L.S);
            mesh.getBoundingInfo().reConstruct(this._bmin, this._bmax, mesh.getWorldMatrix());
            mesh._vlTile = tile;
            tile.mesh = mesh;
            if (!A) this.fixNeighborEdges(L, e);
            mesh.setEnabled(false); // 次の plan() で表示を決める
            this.planTimer = 1e9;
        }

        // 縁つきの高さ hA (TA x TA) から、中の T x T の法線
        normalsApron(hA, out, res) {
            const T = this.T, TA = this.TA, inv = 1 / (2 * res);
            let o = 0;
            for (let r = 0; r < T; r++) {
                let i = (r + 1) * TA + 1;
                for (let c = 0; c < T; c++, i++) {
                    const dx = (hA[i + 1] - hA[i - 1]) * inv, dz = (hA[i + TA] - hA[i - TA]) * inv;
                    const l = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
                    out[o++] = -dx * l; out[o++] = l; out[o++] = -dz * l;
                }
            }
        }

        // 縁が無い形式: 内側は直接、外周1列は隣のタイル (読み込み済みなら) を見て計算する
        normalsOwn(L, tile, out) {
            const T = this.T, H = tile.heights, inv = 1 / (2 * L.res);
            for (let r = 1; r < T - 1; r++) {
                let i = r * T + 1;
                for (let c = 1; c < T - 1; c++, i++) {
                    const dx = (H[i + 1] - H[i - 1]) * inv, dz = (H[i + T] - H[i - T]) * inv;
                    const l = 1 / Math.sqrt(dx * dx + 1 + dz * dz), o = 3 * i;
                    out[o] = -dx * l; out[o + 1] = l; out[o + 2] = -dz * l;
                }
            }
            for (let c = 0; c < T; c++) { this.normalAt(L, tile, 0, c, out); this.normalAt(L, tile, T - 1, c, out); }
            for (let r = 1; r < T - 1; r++) { this.normalAt(L, tile, r, 0, out); this.normalAt(L, tile, r, T - 1, out); }
        }

        // 縁が無い形式: 今できたタイルに接する隣のタイルの端の法線を直す (GPUへの転送は flushDirty でまとめて)
        fixNeighborEdges(L, e) {
            const T = this.T;
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    if (!dr && !dc) continue;
                    const nt = L.tiles.get(tkey(e.tx + dc, e.tz + dr));
                    if (!nt) continue;
                    if (dr === 0) { const c = dc > 0 ? 0 : T - 1; for (let r = 0; r < T; r++) this.normalAt(L, nt, r, c, nt.normals); }
                    else if (dc === 0) { const r = dr > 0 ? 0 : T - 1; for (let c = 0; c < T; c++) this.normalAt(L, nt, r, c, nt.normals); }
                    else this.normalAt(L, nt, dr > 0 ? 0 : T - 1, dc > 0 ? 0 : T - 1, nt.normals);
                    this.dirty.add(nt);
                }
            }
        }

        flushDirty() {
            if (!this.dirty.size) return;
            for (const t of this.dirty) if (t.mesh) t.mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind, t.normals, false);
            this.dirty.clear();
        }

        // 高さ(隣のタイルが読み込み済みならそちらも使う。端の1サンプルは隣と共有されている)
        heightAt(L, tile, r, c) {
            const T = this.T;
            if (r >= 0 && r < T && c >= 0 && c < T) return tile.heights[r * T + c];
            const dr = r < 0 ? -1 : r > T - 1 ? 1 : 0, dc = c < 0 ? -1 : c > T - 1 ? 1 : 0;
            const nt = L.tiles.get(tkey(tile.e.tx + dc, tile.e.tz + dr));
            if (!nt) return NaN;
            return nt.heights[(r - dr * (T - 1)) * T + (c - dc * (T - 1))];
        }

        normalAt(L, tile, r, c, out) {
            const T = this.T, res = L.res, h0 = tile.heights[r * T + c];
            const hl = this.heightAt(L, tile, r, c - 1), hr = this.heightAt(L, tile, r, c + 1);
            const hd = this.heightAt(L, tile, r - 1, c), hu = this.heightAt(L, tile, r + 1, c);
            const slope = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) ? 0
                : Number.isNaN(a) ? (b - h0) / res : Number.isNaN(b) ? (h0 - a) / res : (b - a) / (2 * res);
            const dx = slope(hl, hr), dz = slope(hd, hu);
            const l = Math.hypot(dx, 1, dz), i = 3 * (r * T + c);
            out[i] = -dx / l; out[i + 1] = 1 / l; out[i + 2] = -dz / l;
        }

        // ---- 高さの問い合わせ (最も細かい読み込み済みタイルを使う)。車の物理から頻繁に呼ばれるので、文字列を作らない
        getHeight(x, z) {
            const T = this.T;
            for (const L of this.levels) {
                const tx = Math.floor(x / L.S), tz = Math.floor(z / L.S);
                const t = L.tiles.get(tkey(tx, tz));
                if (!t) continue;
                const fx = (x - tx * L.S) / L.res, fz = (z - tz * L.S) / L.res;
                const i = Math.min(Math.max(Math.floor(fx), 0), T - 2), j = Math.min(Math.max(Math.floor(fz), 0), T - 2);
                const a = fx - i, b = fz - j, H = t.heights;
                const y = H[j * T + i] * (1 - a) * (1 - b) + H[j * T + i + 1] * a * (1 - b)
                    + H[(j + 1) * T + i] * (1 - a) * b + H[(j + 1) * T + i + 1] * a * b;
                return { y, level: L.li };
            }
            return null;
        }

        // その地点で実際に描かれるLOD (-1 = 穴)
        levelAt(x, z) {
            const d = Math.max(Math.abs(x - this.vCam.x), Math.abs(z - this.vCam.y));
            for (const L of this.levels) {
                if (d < L.inner || d > L.outer) continue;
                const t = L.tiles.get(tkey(Math.floor(x / L.S), Math.floor(z / L.S)));
                if (t && t.mesh.isEnabled()) return L.li;
            }
            return -1;
        }

        stats() {
            return this.levels.map((L) => ({
                level: L.li, res: L.res, loaded: L.tiles.size, loading: L.loading.size, pooled: L.pool.length,
                colored: Array.from(L.tiles.values()).filter((t) => t.tex).length,
                inner: Math.round(L.inner), outer: Number.isFinite(L.outer) ? Math.round(L.outer) : "inf",
            }));
        }

        dispose() {
            this.disposed = true;
            for (const L of this.levels) {
                for (const key of Array.from(L.tiles.keys())) this.dropTile(L, key);
                L.pool.forEach((m) => m.dispose());
                L.pool.length = 0;
                L.mat.dispose();
            }
            this.queue.forEach((it) => { if (it.color) { it.color.tex && it.color.tex.dispose(); URL.revokeObjectURL(it.color.url); } });
            this.queue.length = 0;
            this.white.dispose();
        }
    }

    // ==== FOUNDATION BEGIN ====
    // ------------------------------------------------------------------
    // 新しい移動体の土台 (設計書「道路座標系 (s, d, h)」「高さ問い合わせAPI」)
    //   RoadFrame       : コースの点列 (buildCourse の結果) を包み、ワールド座標 <-> 道路座標 (s, d, h) を変換する
    //   ProgressTracker : s の進み具合・周回数・s の飛び (ショートカットの検出) を数える
    //   HeightField     : 地形タイルの高さを「機体ごとに固定した LOD」で返す (タイルの出入りで高さが変わらない)
    //   GroundRef       : 路面・地形・基準高 refY (橋や谷渡りでは路面が基準)・先読み
    //   どれも BABYLON を使わない (Node で確かめられる)
    // ------------------------------------------------------------------
    const fndSmooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

    class RoadFrame {
        // C: buildCourse の結果 (n, dist, pos, el, er, aL, aR, latx, latz, curv, flags, surf, closed, total)
        constructor(C, opt = {}) {
            this.C = C;
            this.n = C.n;
            this.nSeg = C.n - 1;
            this.closed = !!C.closed;
            this.total = C.total;
            this.ds = this.total / Math.max(this.nSeg, 1);   // 点の平均間隔 [m]
            this.cell = opt.cell || 50;                      // 見失ったときの全体探索用の格子 [m]
            this.lostMargin = opt.lostMargin ?? 50;          // 中心線から「最大半幅 + これ」より離れたら全体探索
            this.switchRange = opt.switchRange ?? 400;       // 道路の外で別の区間へ移れるのは、コースに沿ってこの距離 [m] 以内
            let mh = 0;
            for (let i = 0; i < this.n; i++) mh = Math.max(mh, C.aL[i], C.aR[i]);
            this.maxHalf = mh;
            // 線分 i (点 i -> i+1) を、通る格子に登録する
            this.grid = new Map();
            const P = C.pos, c = this.cell;
            for (let i = 0; i < this.nSeg; i++) {
                const ax = P[3 * i], az = P[3 * i + 2], bx = P[3 * i + 3], bz = P[3 * i + 5];
                const x0 = Math.floor(Math.min(ax, bx) / c), x1 = Math.floor(Math.max(ax, bx) / c);
                const z0 = Math.floor(Math.min(az, bz) / c), z1 = Math.floor(Math.max(az, bz) / c);
                for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
                    const k = this.key(gx, gz);
                    let a = this.grid.get(k);
                    if (!a) this.grid.set(k, (a = []));
                    a.push(i);
                }
            }
            this._o = { i: -1, t: 0, d2: 1e18 };
            this._p = { i: -1, t: 0, d2: 1e18 };
            this._l = { j: 0, t: 0, s: 0 };
        }

        key(gx, gz) { return (gx + 100000) * 200000 + (gz + 100000); }

        // 線分の番号 (周回は回す。周回でなければ範囲外は -1)
        wrapSeg(i) {
            if (this.closed) return ((i % this.nSeg) + this.nSeg) % this.nSeg;
            return i < 0 || i >= this.nSeg ? -1 : i;
        }

        // 線分 i に (x, z) を射影 (結果は o: i, t, d2)
        _proj(i, x, z, o) {
            const P = this.C.pos, a = 3 * i, b = a + 3;
            const ax = P[a], az = P[a + 2], dx = P[b] - ax, dz = P[b + 2] - az, L2 = dx * dx + dz * dz;
            let t = L2 > 1e-12 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = x - (ax + dx * t), ez = z - (az + dz * t);
            o.i = i; o.t = t; o.d2 = ex * ex + ez * ez;
            return o;
        }

        // 前回の線分 hint の前 back ～ 後 fwd 本だけを探す (往復コースでも、走ってきた側の s が選ばれる)
        _localSearch(x, z, hint, back, fwd, o) {
            const p = this._p;
            o.i = -1; o.d2 = 1e18;
            for (let k = -back; k <= fwd; k++) {
                const i = this.wrapSeg(hint + k);
                if (i < 0) continue;
                this._proj(i, x, z, p);
                if (p.d2 < o.d2) { o.i = p.i; o.t = p.t; o.d2 = p.d2; }
            }
            return o;
        }

        // 全体から探す (格子を内側から外側へ。見つかった距離より外の輪は見ない)
        //   距離 e2 = 水平の距離の 2 乗 + (y が数値なら) 中心線との高さの差の 2 乗。o.d2 には水平の距離の 2 乗を入れる
        _globalSearch(x, z, o, y = NaN) {
            const c = this.cell, gx = Math.floor(x / c), gz = Math.floor(z / c), p = this._p;
            o.i = -1; o.d2 = 1e18; o.e2 = 1e18;
            const take = () => {
                const e2 = p.d2 + this._dy2(p.i, p.t, y);
                if (e2 < o.e2) { o.i = p.i; o.t = p.t; o.d2 = p.d2; o.e2 = e2; }
            };
            for (let rad = 0; rad <= 60; rad++) {
                if (o.i >= 0 && (rad - 1) * c > Math.sqrt(o.e2)) break;
                for (let a = -rad; a <= rad; a++) {
                    for (let b = -rad; b <= rad; b++) {
                        if (Math.max(Math.abs(a), Math.abs(b)) !== rad) continue;
                        const list = this.grid.get(this.key(gx + a, gz + b));
                        if (!list) continue;
                        for (let q = 0; q < list.length; q++) { this._proj(list[q], x, z, p); take(); }
                    }
                }
            }
            if (o.i < 0) {   // 格子の外 (遠く離れた): 全部の線分
                for (let i = 0; i < this.nSeg; i++) { this._proj(i, x, z, p); take(); }
            }
            return o;
        }

        // ワールド座標 -> 道路座標。hint = 前回の out.seg (無ければ -1)、reach = 前回から動いた距離の目安 [m]
        //   y が数値なら、全体から探すときに「路面との高さの差」も距離に含める (立体交差で上下の道路を取り違えない)
        //   y = NaN なら水平の距離だけで決める
        //   out: valid, seg, t, i, s, d, h, half, aL, aR, dist, roadY, onRoad, relocated, cx, cy, cz, lx, lz
        toRoad(x, y, z, hint, out, reach = 30) {
            const o = this._o;
            let local = false;
            if (hint !== undefined && hint !== null && hint >= 0) {
                const w = Math.ceil(reach / Math.max(this.ds, 0.1)) + 8;
                this._localSearch(x, z, hint, w, w, o);
                local = o.i >= 0;
            }
            const lim = this.maxHalf + this.lostMargin;
            out.relocated = !local || o.d2 > lim * lim;
            if (out.relocated) this._globalSearch(x, z, o, y);
            else if (o.d2 > (this.maxHalf + 1) ** 2) {
                // 道路の外: ヘアピンの反対側など、探した範囲の外にもっと近い区間が無いかを全体から確かめる
                //   (道路の上にいる間は確かめない。高さの差も距離に含めるので、立体交差の上下の道路には移らない)
                //   移るのは、その区間の幅の中にいて (水平に 最大半幅 + 2m 以内)、その路面より下にいなくて、
                //   コースに沿って switchRange [m] 以内のとき (ヘアピンの反対側は移る。立体交差の相手には移らない)
                const g = this._globalSearch(x, z, this._g || (this._g = { i: -1, t: 0, d2: 1e18, e2: 1e18 }), y);
                const e2 = o.d2 + this._dy2(o.i, o.t, y);
                const P = this.C.pos, gy = g.i >= 0 ? P[3 * g.i + 1] * (1 - g.t) + P[3 * g.i + 4] * g.t : 0;
                const sg = g.i >= 0 ? this._sGap(this.C.dist[o.i] + (this.C.dist[o.i + 1] - this.C.dist[o.i]) * o.t,
                    this.C.dist[g.i] + (this.C.dist[g.i + 1] - this.C.dist[g.i]) * g.t) : Infinity;
                const onIt = g.i >= 0 && g.d2 <= (this.maxHalf + 2) ** 2 && (!Number.isFinite(y) || y >= gy - 1)
                    && Math.abs(sg) <= this.switchRange;   // コースに沿って離れすぎた区間 (立体交差の相手) には移らない
                if (onIt && Math.sqrt(g.e2) + 2 < Math.sqrt(e2)) { o.i = g.i; o.t = g.t; o.d2 = g.d2; out.relocated = true; }
            }
            this._invert(x, z, o);
            this._fill(o.i, o.t, x, y, z, out);
            return out;
        }

        // コースに沿った差 b - a (周回は [-T/2, T/2) に丸める)
        _sGap(a, b) {
            let g = b - a;
            if (this.closed) { const T = this.total; g = ((g + T / 2) % T + T) % T - T / 2; }
            return g;
        }

        // (x, z) の真上にある別の路面 (立体交差の橋) のうち、y + 0.3 より上で最も低いものの高さ (無ければ Infinity)
        //   その区間の幅の中にいるときだけ数える。ボードが橋の下をくぐるときの天井に使う
        //   sNow から コースに沿って exclude [m] 以内は自分の走っている道路 (上り坂の少し先など) なので数えない
        overhead(x, z, y, sNow = NaN, exclude = 100) {
            const C = this.C, P = C.pos, c = this.cell, gx = Math.floor(x / c), gz = Math.floor(z / c), p = this._p;
            let best = Infinity;
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                const list = this.grid.get(this.key(gx + a, gz + b));
                if (!list) continue;
                for (let q = 0; q < list.length; q++) {
                    const i = list[q];
                    this._proj(i, x, z, p);
                    const half = Math.max(C.aL[i], C.aR[i]);
                    if (p.d2 > half * half) continue;
                    const ry = P[3 * i + 1] * (1 - p.t) + P[3 * i + 4] * p.t;
                    if (!(ry > y + 0.3 && ry < best)) continue;
                    if (Number.isFinite(sNow) && Math.abs(this._sGap(sNow, C.dist[i] + (C.dist[i + 1] - C.dist[i]) * p.t)) <= exclude) continue;
                    best = ry;
                }
            }
            return best;
        }

        // 線分 i の割合 t の中心線の高さと y の差の 2 乗 (y が数値でなければ 0)
        _dy2(i, t, y) {
            if (!Number.isFinite(y)) return 0;
            const P = this.C.pos, cy = P[3 * i + 1] * (1 - t) + P[3 * i + 4] * t;
            return (y - cy) * (y - cy);
        }

        // fromRoad の逆: 点 (x, z) が「中心線上の点 c(t) + d x 横方向 lat(t)」に乗る t を求める
        //   (線分への垂線の足で s を決めると、カーブで横へずれた点の s が fromRoad と食い違う)
        //   cross(p - c(t), lat(t)) = 0 は t の 2 次式。前後の線分も含めて、解が [0, 1] にあるものの中で最も近いもの
        _invert(x, z, o) {
            const C = this.C, P = C.pos;
            let bestJ = -1, bestT = 0, bestD = Infinity;
            const cr = (ax, az, bx, bz) => ax * bz - az * bx;
            for (let k = -1; k <= 1; k++) {
                const j = this.wrapSeg(o.i + k);
                if (j < 0) continue;
                const n = j + 1;
                const cjx = P[3 * j], cjz = P[3 * j + 2], dcx = P[3 * n] - cjx, dcz = P[3 * n + 2] - cjz;
                const L0x = C.latx[j], L0z = C.latz[j], dLx = C.latx[n] - L0x, dLz = C.latz[n] - L0z;
                const a0x = x - cjx, a0z = z - cjz;
                const A = -cr(dcx, dcz, dLx, dLz), B = cr(a0x, a0z, dLx, dLz) - cr(dcx, dcz, L0x, L0z), Cc = cr(a0x, a0z, L0x, L0z);
                const roots = [];
                if (Math.abs(A) < 1e-12) { if (Math.abs(B) > 1e-12) roots.push(-Cc / B); }
                else {
                    const disc = B * B - 4 * A * Cc;
                    if (disc >= 0) {
                        const q = -0.5 * (B + Math.sign(B || 1) * Math.sqrt(disc));
                        roots.push(q / A);
                        if (Math.abs(q) > 1e-12) roots.push(Cc / q);
                    }
                }
                for (const t of roots) {
                    if (!(t >= -1e-9 && t <= 1 + 1e-9)) continue;
                    const tt = Math.min(Math.max(t, 0), 1);
                    const d = Math.hypot(a0x - dcx * tt, a0z - dcz * tt);
                    if (d < bestD) { bestD = d; bestJ = j; bestT = tt; }
                }
            }
            if (bestJ >= 0) { o.i = bestJ; o.t = bestT; }
            return o;
        }

        _fill(j, t, x, y, z, out) {
            const C = this.C, P = C.pos, k = j + 1, u = 1 - t, j3 = 3 * j, k3 = 3 * k;
            const cx = P[j3] * u + P[k3] * t, cy = P[j3 + 1] * u + P[k3 + 1] * t, cz = P[j3 + 2] * u + P[k3 + 2] * t;
            let lx = C.latx[j] * u + C.latx[k] * t, lz = C.latz[j] * u + C.latz[k] * t;
            const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
            const ex = x - cx, ez = z - cz, d = ex * lx + ez * lz;
            const aL = C.aL[j] * u + C.aL[k] * t, aR = C.aR[j] * u + C.aR[k] * t, half = d >= 0 ? aL : aR;
            out.valid = true;
            out.seg = j; out.t = t; out.i = t < 0.5 ? j : k;
            out.s = C.dist[j] * u + C.dist[k] * t;
            out.d = d; out.half = half; out.aL = aL; out.aR = aR;
            out.dist = Math.hypot(ex, ez);
            out.roadY = this._roadYAt(j, t, d, aL, aR);
            out.h = y - out.roadY;
            out.onRoad = Math.abs(d) <= half;
            out.cx = cx; out.cy = cy; out.cz = cz; out.lx = lx; out.lz = lz;
            return out;
        }

        // 路面の高さ: 中心線と左右端の高さの間を |d| / 半幅 で補間 (端より外は端の高さ)
        _roadYAt(j, t, d, aL, aR) {
            const C = this.C, k = j + 1, u = 1 - t;
            const cy = C.pos[3 * j + 1] * u + C.pos[3 * k + 1] * t;
            const E = d >= 0 ? C.el : C.er, ey = E[3 * j + 1] * u + E[3 * k + 1] * t, half = d >= 0 ? aL : aR;
            return cy + (ey - cy) * Math.min(Math.abs(d) / Math.max(half, 1e-3), 1);
        }

        // s (周回は剰余、そうでなければ両端で止める) -> 線分 j と割合 t
        locate(s, o = this._l) {
            const C = this.C, n = this.n, T = this.total;
            s = this.closed ? ((s % T) + T) % T : Math.min(Math.max(s, 0), T);
            let lo = 0, hi = n - 1;
            while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (C.dist[mid] <= s) lo = mid; else hi = mid; }
            if (lo >= this.nSeg) lo = this.nSeg - 1;
            const L = C.dist[lo + 1] - C.dist[lo];
            o.j = lo; o.t = L > 1e-9 ? Math.min(Math.max((s - C.dist[lo]) / L, 0), 1) : 0; o.s = s;
            return o;
        }

        // 道路座標 -> ワールド座標 (out: x, y, z, roadY, i)
        fromRoad(s, d, h, out = {}) {
            const C = this.C, P = C.pos, l = this.locate(s), j = l.j, k = j + 1, t = l.t, u = 1 - t;
            let lx = C.latx[j] * u + C.latx[k] * t, lz = C.latz[j] * u + C.latz[k] * t;
            const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
            const aL = C.aL[j] * u + C.aL[k] * t, aR = C.aR[j] * u + C.aR[k] * t;
            out.roadY = this._roadYAt(j, t, d, aL, aR);
            out.x = P[3 * j] * u + P[3 * k] * t + lx * d;
            out.z = P[3 * j + 2] * u + P[3 * k + 2] * t + lz * d;
            out.y = out.roadY + h;
            out.i = t < 0.5 ? j : k; out.seg = j;
            return out;
        }

        // s での道路の向き・横方向・路面の法線・曲率・幅・種別・滑りやすさ
        frameAt(s, out = {}) {
            const C = this.C, P = C.pos, l = this.locate(s), j = l.j, k = j + 1, t = l.t, u = 1 - t, j3 = 3 * j, k3 = 3 * k;
            out.s = l.s; out.seg = j; out.i = t < 0.5 ? j : k;
            out.x = P[j3] * u + P[k3] * t; out.y = P[j3 + 1] * u + P[k3 + 1] * t; out.z = P[j3 + 2] * u + P[k3 + 2] * t;
            let tx = P[k3] - P[j3], ty = P[k3 + 1] - P[j3 + 1], tz = P[k3 + 2] - P[j3 + 2];
            let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
            let lx = C.latx[j] * u + C.latx[k] * t, lz = C.latz[j] * u + C.latz[k] * t;
            const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
            // 路面の法線: 左右端を結ぶ向き × 進む向き (上向きにそろえる)
            let sx = (C.el[j3] - C.er[j3]) * u + (C.el[k3] - C.er[k3]) * t;
            let sy = (C.el[j3 + 1] - C.er[j3 + 1]) * u + (C.el[k3 + 1] - C.er[k3 + 1]) * t;
            let sz = (C.el[j3 + 2] - C.er[j3 + 2]) * u + (C.el[k3 + 2] - C.er[k3 + 2]) * t;
            const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
            let nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
            if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
            const nl = Math.hypot(nx, ny, nz) || 1;
            out.tx = tx; out.ty = ty; out.tz = tz; out.lx = lx; out.lz = lz;
            out.nx = nx / nl; out.ny = ny / nl; out.nz = nz / nl;
            out.curv = C.curv ? C.curv[j] * u + C.curv[k] * t : 0;
            out.aL = C.aL[j] * u + C.aL[k] * t; out.aR = C.aR[j] * u + C.aR[k] * t;
            out.flags = C.flags ? C.flags[out.i] : 0;
            out.grip = C.surf && C.surf.data ? C.surf.data[3 * j] * u + C.surf.data[3 * k] * t : 1;
            return out;
        }

        isOnRoad(s, d) {
            const f = this.frameAt(s, this._f || (this._f = {}));
            return Math.abs(d) <= (d >= 0 ? f.aL : f.aR);
        }
    }

    // s の進み具合。1 ステップで「速さ × dt + slack」より大きく s が飛んだら jumped (ヘアピンの横切りなど)
    class ProgressTracker {
        constructor(road) { this.road = road; this.reset(0); }
        reset(s) { this.s = s; this.lap = 0; this.jumps = 0; this.lastJump = 0; this.jumped = false; }
        update(s, speed, dt, slack = 5) {
            const R = this.road;
            let ds = s - this.s;
            if (R.closed) {
                const T = R.total;
                if (ds < -T / 2) { ds += T; this.lap++; }        // 終点 -> 始点 (前へ1周)
                else if (ds > T / 2) { ds -= T; this.lap--; }    // 始点 -> 終点 (後ろへ)
            }
            this.jumped = Math.abs(ds) > Math.abs(speed) * dt + slack;
            if (this.jumped) { this.jumps++; this.lastJump = ds; }
            this.s = s;
            return this.jumped;
        }
        get total() { return this.lap * this.road.total + this.s; }
    }

    // 地形の高さ (機体ごとに固定した LOD)。表示用 TerrainLOD の読み込み済みタイルがあればそれを使い、
    // 無ければ自分で読み込んで取っておく (表示用が片付けても残る)
    class HeightField {
        // index: terrain_index.json / source.bin(kind, name) / terrain: 表示用 TerrainLOD (null 可)
        constructor(index, source, terrain, opt = {}) {
            this.index = index; this.source = source; this.terrain = terrain;
            this.T = index.tileSamples; this.A = index.apron | 0; this.TA = this.T + 2 * this.A;
            this.levels = index.levels.map((L, li) => {
                const map = new Map();
                for (const e of L.tiles) map.set(tkey(e.tx, e.tz), e);
                return { li, res: L.res, S: L.tileSpan, radius: L.radius, map };
            });
            this.cache = new Map();      // ckey -> { h: Float32Array(T*T), last }
            this.loading = new Set();    // ckey
            this.queue = [];             // { li, tx, tz, prio }
            this.queued = new Set();
            this.inflight = 0;
            this.maxTiles = opt.maxTiles || 600;      // 1 枚 66KB (129x129)。600 枚で約 40MB
            this.maxParallel = opt.maxParallel || 4;
            this.frame = 0; this.disposed = false;
            this.stats = { loaded: 0, failed: 0, fromTerrain: 0, evicted: 0 };
            this._n = { y: 0, level: -1, missing: true };
        }

        ckey(li, tx, tz) { return li * 1e10 + tkey(tx, tz); }

        _heights(li, tx, tz) {
            const c = this.cache.get(this.ckey(li, tx, tz));
            if (c) { c.last = this.frame; return c.h; }
            const TL = this.terrain && this.terrain.levels && this.terrain.levels[li];
            const t = TL && TL.tiles.get(tkey(tx, tz));
            return t ? t.heights : null;
        }

        // 1 つの LOD の高さ。範囲外 = undefined、範囲内で未着 = NaN (読み込みを頼む)
        sampleLevel(li, x, z) {
            const L = this.levels[li];
            if (!L) return undefined;
            const tx = Math.floor(x / L.S), tz = Math.floor(z / L.S);
            if (!L.map.has(tkey(tx, tz))) return undefined;
            const H = this._heights(li, tx, tz);
            if (!H) { this.request(li, tx, tz, -1); return NaN; }
            const T = this.T, fx = (x - tx * L.S) / L.res, fz = (z - tz * L.S) / L.res;
            const i = Math.min(Math.max(Math.floor(fx), 0), T - 2), j = Math.min(Math.max(Math.floor(fz), 0), T - 2);
            const a = fx - i, b = fz - j;
            return H[j * T + i] * (1 - a) * (1 - b) + H[j * T + i + 1] * a * (1 - b)
                + H[(j + 1) * T + i] * (1 - a) * b + H[(j + 1) * T + i + 1] * a * b;
        }

        // LOD li の高さ (out: y, level, missing)。範囲外なら次の粗い LOD。範囲内で未着なら表示用の高さで代用 (missing)
        height(x, z, li, out = this._n) {
            for (let l = Math.max(li, 0); l < this.levels.length; l++) {
                const y = this.sampleLevel(l, x, z);
                if (y === undefined) continue;
                if (!Number.isNaN(y)) { out.y = y; out.level = l; out.missing = false; return out; }
                break;
            }
            const g = this.terrain && this.terrain.getHeight ? this.terrain.getHeight(x, z) : null;
            if (g) { out.y = g.y; out.level = g.level; out.missing = true; return out; }
            out.y = NaN; out.level = -1; out.missing = true;
            return out;
        }

        // 地形の法線 (使った LOD の格子間隔で中心差分)
        normal(x, z, li, out = {}) {
            const c = this.height(x, z, li, { y: 0, level: -1, missing: true });
            const L = this.levels[Math.max(c.level, 0)] || this.levels[0];
            const e = L ? L.res : 2, tmp = { y: 0, level: -1, missing: true };
            const hx1 = this.height(x + e, z, li, tmp).y, hx0 = this.height(x - e, z, li, tmp).y;
            const hz1 = this.height(x, z + e, li, tmp).y, hz0 = this.height(x, z - e, li, tmp).y;
            const dx = Number.isFinite(hx1 - hx0) ? (hx1 - hx0) / (2 * e) : 0, dz = Number.isFinite(hz1 - hz0) ? (hz1 - hz0) / (2 * e) : 0;
            const l = Math.hypot(dx, 1, dz);
            out.x = -dx / l; out.y = 1 / l; out.z = -dz / l;
            return out;
        }

        // 読み込みを頼む (prio が小さいほど先)。読み込み済み・表示用にある・読み込み中なら何もしない
        request(li, tx, tz, prio = 0) {
            const k = this.ckey(li, tx, tz);
            if (this.cache.has(k) || this.loading.has(k) || this.queued.has(k)) return;
            const L = this.levels[li];
            if (!L || !L.map.has(tkey(tx, tz))) return;
            const TL = this.terrain && this.terrain.levels && this.terrain.levels[li];
            if (TL && TL.tiles.has(tkey(tx, tz))) return;
            this.queue.push({ li, tx, tz, prio, k });
            this.queued.add(k);
        }

        // コースに沿って s0 ～ s1 の、中心線から lateral [m] 以内を覆うタイルを、s の順に頼む
        prefetchAlong(road, s0, s1, li, lateral) {
            const L = this.levels[li];
            if (!L) return;
            // 同じ LOD の前の頼みは捨てて、今の位置からの順に並べ直す (ほかの LOD の頼みは残す)
            this.queue = this.queue.filter((q) => { if (q.li !== li) return true; this.queued.delete(q.k); return false; });
            if (!road.closed) { s0 = Math.max(s0, 0); s1 = Math.min(s1, road.total); }
            // 調べる間隔は lateral 以下 (カーブで、間の点だけがかかるタイルを取りこぼさない)
            const step = Math.max(Math.min(L.S / 4, lateral), 5), p = {};
            for (let s = s0; s <= s1; s += step) {
                road.fromRoad(s, 0, 0, p);
                const x0 = Math.floor((p.x - lateral) / L.S), x1 = Math.floor((p.x + lateral) / L.S);
                const z0 = Math.floor((p.z - lateral) / L.S), z1 = Math.floor((p.z + lateral) / L.S);
                for (let tx = x0; tx <= x1; tx++) for (let tz = z0; tz <= z1; tz++) this.request(li, tx, tz, s - s0);
            }
            this.queue.sort((a, b) => a.prio - b.prio);
        }

        // 毎フレーム: 読み込みを進める
        tick() {
            this.frame++;
            while (!this.disposed && this.inflight < this.maxParallel && this.queue.length) {
                const it = this.queue.shift();
                this.queued.delete(it.k);
                if (this.cache.has(it.k) || this.loading.has(it.k)) continue;
                this._load(it);
            }
        }

        async _load(it) {
            const L = this.levels[it.li], e = L.map.get(tkey(it.tx, it.tz));
            this.loading.add(it.k); this.inflight++;
            try {
                const buf = await this.source.bin("terrain", e.file);
                if (this.disposed) return;
                const q = new Uint16Array(buf), T = this.T, A = this.A, TA = this.TA;
                if (q.length !== TA * TA) throw new Error(`タイルの大きさが合いません ${e.file} ${q.length}`);
                const h = new Float32Array(T * T), k = (e.zmax - e.zmin) / 65535;
                for (let r = 0; r < T; r++) {
                    const o = (r + A) * TA + A;
                    for (let c = 0; c < T; c++) h[r * T + c] = e.zmin + q[o + c] * k;
                }
                this.cache.set(it.k, { h, last: this.frame });
                this.stats.loaded++;
                this._evict();
            } catch (err) {
                this.stats.failed++;
                if (typeof console !== "undefined") console.warn("HeightField: タイル読み込み失敗", e.file, err);
            } finally {
                this.inflight--; this.loading.delete(it.k);
            }
        }

        // 取っておく枚数を超えたら、長く使っていないものから 1 割捨てる
        _evict() {
            if (this.cache.size <= this.maxTiles) return;
            const arr = Array.from(this.cache.entries()).sort((a, b) => a[1].last - b[1].last);
            const drop = this.cache.size - Math.floor(this.maxTiles * 0.9);
            for (let i = 0; i < drop; i++) this.cache.delete(arr[i][0]);
            this.stats.evicted += drop;
        }

        info() { return { cached: this.cache.size, loading: this.loading.size, queued: this.queue.length, ...this.stats }; }

        // LOD li で、まだ読み込み待ち・読み込み中のタイルの数
        pending(li) {
            let n = 0;
            for (const q of this.queue) if (q.li === li) n++;
            for (const k of this.loading) if (Math.floor(k / 1e10) === li) n++;
            return n;
        }

        dispose() { this.disposed = true; this.cache.clear(); this.queue.length = 0; this.queued.clear(); }
    }

    // 高さの問い合わせ (路面・地形・基準高・先読み)
    class GroundRef {
        constructor(road, hf, opt = {}) {
            this.road = road; this.hf = hf;
            this.blend = opt.blend ?? 10;   // 道路の端から外へ、この幅で路面の基準から地形の基準へ移る [m]
            this._h = { y: 0, level: -1, missing: true };
            this._r = {}; this._f = {};
            this.last = { level: -1, missing: true };
        }
        terrainY(x, z, li) {
            if (!this.hf) { this.last.level = -1; this.last.missing = true; return NaN; }
            const h = this.hf.height(x, z, li, this._h);
            this.last.level = h.level; this.last.missing = h.missing;
            return h.y;
        }
        terrainNormal(x, z, li, out) { return this.hf ? this.hf.normal(x, z, li, out) : Object.assign(out || {}, { x: 0, y: 1, z: 0 }); }
        roadY(s, d) { return this.road.fromRoad(s, d, 0, this._f).y; }
        // 基準高: 道路の幅の中は max(路面, 地形) (橋・谷渡りで谷底へ沈まない)。外は地形。境目は blend [m] でなめらかに
        //   r: toRoad の結果。地形が無い world では路面
        refY(x, z, r, li) {
            const t = this.terrainY(x, z, li);
            if (!r || !r.valid) return t;
            const ad = Math.abs(r.d), half = r.half;
            if (Number.isNaN(t)) return r.roadY;
            const top = Math.max(r.roadY, t);
            if (ad <= half) return top;
            if (ad >= half + this.blend) return t;
            return top + (t - top) * fndSmooth(half, half + this.blend, ad);
        }
        // 前方 dist [m] までの n 点で refY の最大 (samples があれば各点 {x, y, z} を入れる)
        //   y: 機体の高さ (道路を見失って全体から探すときに、立体交差の上下を見分けるのに使う。NaN 可)
        maxRefAhead(x, z, dirx, dirz, dist, n, hint, li, samples, y = NaN) {
            let m = -Infinity, h = hint;
            const r = this._r;
            for (let k = 1; k <= n; k++) {
                const px = x + dirx * dist * k / n, pz = z + dirz * dist * k / n;
                this.road.toRoad(px, y, pz, h, r, dist / n + 10);
                h = r.seg;
                const ry = this.refY(px, pz, r, li);
                if (samples) samples.push({ x: px, y: ry, z: pz });
                if (ry > m) m = ry;
            }
            return m;
        }
    }
    // ==== FOUNDATION END ====

    // ==== MOVER BEGIN ====
    // ------------------------------------------------------------------
    // 新しい移動体の移動モデル (設計書「共通移動モデル」「機体別仕様」)
    //   物理は「点」として計算し、傾きは加速度から決める見た目だけの姿勢
    //   水平: 向き psi + 速度の向き chi + 速さ v。滑り角 = chi - psi を、出せる横加速度の範囲でグリップが戻す (_turn)
    //   上下: 機体の種類ごとのモード。GROUND (一輪) / HOVER (ボード)
    //   車 (CAR) はこの点のモデルを使わず、Vehicle4 (Havok) の車を窓口 CarCore (操作の側) で同じ形にそろえる
    //   BABYLON を使わない (Node で確かめられる)
    // ------------------------------------------------------------------
    const DEG = Math.PI / 180;
    const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

    // ------------------------------------------------------------------
    // 機体の定義 = 「種類の基本 (VEHICLE_CLASSES)」+「バリエーション (VEHICLE_VARIANTS) で変える値だけ」
    //   バリエーションを増やすときは VEHICLE_VARIANTS に 1 行足す (over に書いた値だけが基本から変わる。入れ子も一部だけ書けばよい)
    //     { id: "board-xxx", cls: "board", name: "名前", color: "#rrggbb", over: { aAcc: 10, hover: { hMax: 3 } } }
    //   実行中に変えるとき: ブラウザの開発者ツールのコンソールで
    //     BABYLON.EngineStore.LastCreatedScene.metadata.VEHICLE_PROFILES["board-std"].aBoost = 12
    //   機体の並び (9 / 0 の前後・パネルの一覧) は VEHICLE_VARIANTS の順。1～8 のキーは MOVER_SLOTS (操作の側) で決める
    // ------------------------------------------------------------------
    const VEHICLE_CLASSES = {
        bike: {
            label: "一輪", mode: "GROUND",
            aAcc: 6, aBoost: 4, aBrk: 12, downBrakeRatio: 0.3,    // ↑ の加速 / D ブースト / S ブレーキ [m/s2]、↓ は S の 30%
            cd: 0.0032,                                          // 空気抵抗 (a = cd v^2)。最高速 約 155 km/h、ブースト 約 200 km/h
            aLatMax: 12, omegaMax: 1.6, vMinTurn: 4, kGrip: 6,   // 横加速度の上限 [m/s2]、旋回の角速度の上限 [rad/s]、横グリップ [1/s]
            rollMax: 50 * DEG, kRoll: 1.5, pitchMax: 20 * DEG, kPitch: 1.0, attW: 8, attZ: 0.7,   // 見た目: 内側へ最大 50° (横 G の 1.5 倍に誇張)、前傾・のけ反り最大 20°
            ground: {
                radius: 0.18,                        // 車体の半径 (ガードレールに当たる距離)
                railOffset: 0.4,                     // ガードレールは路面の端の 0.4m 外
                railBounce: 0.5, railSpeedMul: 0.8, railCooldown: 0.3,   // ガードレール: 横の速さを反転して半分、速さ 80%
                offGrip: 0.5, offRoll: 1.5,          // 路面の外: グリップ 50%、転がり抵抗 1.5 m/s2
                margin: 5,                           // ガードレールのない所は 路面の端 + 5m まで走れる。超えたら転落
                shortcutR: 30, shortcutMax: 60,      // 半径 30m 未満のカーブの内側はマージンを超えてもよい (最大 60m)
                fallDepth: 3,                        // 空中で路面より 3m 下まで落ちたら転落
                stepMax: 0.6,                        // 路面の外で、1 刻みにこれより高い段差は壁 (登れない)
                dropTol: 0.05,                       // 足元が重力で落ちるより 5cm 以上速く下がったら浮く
                airSteer: 0.3,                       // 空中では旋回 30%
                spark: 0.9,                          // 横 G が上限の 90% を超えたら火花 (滑っている間も)
            },
            slip: {                                  // 滑り (設計書「滑り」)
                over: 0.95,                          // ハンドルで機首を回す速さの上限 = 横加速度の上限 x 0.95 / 速さ (1 を超えると、ハンドルだけで滑り出す)
                enter: 1.02, slideRatio: 0.7,        // 要る横加速度が出せる上限の 1.02 倍を超えたら滑り始め、滑っている間は上限 70%
                betaRecover: 3, betaMax: 45,         // 滑り角が 3° 未満に戻ったらグリップへ戻る。滑り角は最大 45° (超えたら機首が引きずられる)
                counter: 1.3,                        // 滑っている間に滑る向きへハンドル (カウンター): 機首を旋回の上限 x 1.3 の速さで回せる
                boostLoss: 0.25,                     // ブースト中は出せる横加速度が 25% 減る (ブーストで滑りやすい)
                thrust: 1,                           // 推力は機首の向き: 滑り角のぶん速度の向きを機首へ寄せる (1 = そのまま、0 = 寄せない)
                scrub: 5,                            // 横向きに滑ると減速 (滑り角 90° で 5 m/s2)
                vMin: 8,                             // 8 m/s (約 30 km/h) 未満は滑り状態にしない
            },
            quick: { omegaMul: 2.5, decel: 0.15, latMul: Infinity, grace: 0.4 },  // 急旋回 (A): 旋回の上限 2.5 倍・出せる横加速度の上限なし (数にするとその倍率、離して 0.4 秒まで)・毎秒 15% 減速
            size: { length: 2.0, wheelR: 0.55, scale: 0.6 },   // 形は全長 2m・車輪の半径 0.55m で作り、scale 倍で表示 (今は全長 1.2m・車輪の半径 0.33m)
            shadow: { w: 0.45, l: 1.3 },                       // 足元の影 (楕円) の幅・長さ [m]
            fovMaxSpeed: 200 / 3.6,                            // この速さで視野角が最大 (75°)
            li: 0, prefetchLateral: 20,                        // 高さに使う LOD (L0 = 2m 間隔)、先回りする横の範囲 [m] (道路の半幅に足す)
            cam: { back: 3.5, up: 2.6, upMix: 0.4, lookMin: 6, lookTime: 0.3, aimY: 1.0, eyeUp: 1.0, eyeFwd: 0.2, hideInCockpit: true, slipFollow: 0.5 },   // 機体視点: 接地点の上 1.0m・前 0.2m (乗り手の目)、自機は隠す。追従の視点は滑り角の 50% だけ進む向きへ回す
        },
        board: {
            label: "ボード", mode: "HOVER",
            aAcc: 8, aBoost: 9, aBrk: 15, downBrakeRatio: 0.2,   // ↑ の加速 / D ブースト / S ブレーキ [m/s2]、↓ は S の 20% (3 m/s2)
            cd: 0.0011,                                          // 空気抵抗 (a = cd v^2)。最高速 約 300 km/h、ブースト 約 450 km/h
            aLatMax: 15, omegaMax: 1.4, vMinTurn: 5, kGrip: 3,   // 横加速度の上限 [m/s2]、旋回の角速度の上限 [rad/s]、横グリップ [1/s]
            rollMax: 50 * DEG, kRoll: 1.0, pitchMax: 25 * DEG, kPitch: 1.0, attW: 5, attZ: 0.6,   // 見た目の姿勢 (ロール最大 50°)
            hover: {
                hMin: 0.45, hMax: 1.8, vFull: 350,           // 目標の対地高度: 低速 0.45m -> 350 m/s で 1.8m (ユーザー調整)
                w: 4, z: 0.8, climbMax: 8, sinkMax: 12,      // 高さのばね (角振動数・減衰比)、上昇・下降の速さの上限 [m/s]
                aheadTime: 0.6, aheadMin: 10, aheadN: 5,     // 先読み: 速さ x 0.6 秒 (最低 10m) を 5 点
                clear: 0.3, bounce: 2, contactSpeedMul: 0.6, contactCooldown: 0.4,   // 接触: 基準高 + 0.3m より下 -> 押し上げ・速さ 60%
                deckGap: 1.8,                                // 橋の下: 真上の路面 - 1.8m (桁 1.0m + 余裕) より上へ行かない
            },
            offroad: { band: 10, dragMax: 3, wallSpeedMul: 0.8, wallCooldown: 0.3 },   // 道路の端から 10m で空気抵抗 3 倍、その先に見えない壁
            slip: { over: 0.95, enter: 1.02, slideRatio: 0.7, betaRecover: 4, betaMax: 90, counter: 1.3, boostLoss: 0.3, thrust: 1, scrub: 1.5, vMin: 10 },   // 一輪と同じ意味。浮いているので横滑りでの減速は小さく、90° まで横を向ける
            quick: { omegaMul: 2.5, decel: 0.15, latMul: Infinity, grace: 0.4 },  // 急旋回 (A): 旋回の上限 2.5 倍・出せる横加速度の上限なし (数にするとその倍率、離して 0.4 秒まで)・毎秒 15% 減速
            size: { width: 1, length: 2.6, height: 0.28, scale: 0.8 },   // 形は幅 1m・長さ 2.6m で作り、scale 倍で表示 (今は 0.8m x 2.1m)
            shadow: { w: 0.8, l: 2.0 },                                    // 足元の影 (楕円) の幅・長さ [m]
            fovMaxSpeed: 450 / 3.6,
            li: 0, prefetchLateral: 40,
            cam: { back: 1.5, up: 1.0, upMix: 0.3, lookMin: 6, lookTime: 0.3, slipFollow: 0.5 },
        },
        // 車: 物理は Vehicle4 (Havok)。ここに書くのは窓口 (CarCore) の設定だけ。車の挙動は preset (Vehicle4 のプリセット名) で決まる
        car: {
            label: "車", mode: "CAR",
            preset: "drift",                         // Vehicle4.PRESETS の名前 (drift / grip / lightFR / slipFF / heavy4WD / offroad)、または v3like (Vehicle3 風)
            boost: { accel: 3, power: 60000 },       // D ブースト: 機首の向きへ押す力 = 質量 x 3 m/s2 (ただし 60kW / 速さ まで)。2 輪以上が接地しているときだけ
            crash: { upMin: 0.15, flipTime: 2, fallDepth: 30 },   // 上向きが 0.15 未満のまま 2 秒で「転倒」、足元の地面より 30m 下で「落下」
            offroadMargin: 0.5,                      // 路面の端 + 0.5m より外を「路面の外」とする (ショートカットの判定用)
            slide: { minSpeed: 7 },                  // 滑りの表示・跡: Vehicle4 の状態がドリフト (ENTRY / DRIFT / SPIN) で、7 m/s 以上
            fovMaxSpeed: 250 / 3.6,
            li: 0, prefetchLateral: 40,
            cam: { back: 5.3, up: 1.9, upMix: 0.25, lookMin: 8, lookTime: 0.3, aimY: 0.5, eyeUp: 0.55, eyeFwd: 0.1, hideInCockpit: true, slipFollow: 0.4,   // 追従: 車体の中心の後ろ 5.3m・上 1.9m
                // 視点「後方 (固定)」(車だけ): 車の真後ろ back [m]・上 up [m] に置き、車の前 look [m]・高さ aimY [m] を見る。
                //   カメラの向き (ヨー) = 車の機首の向き (遅れなし)。高さだけ ySmooth [1/s] でなめらかに (サスペンションの揺れを拾わない)。fov [度]
                lock: { back: 3, up: 0.8, look: 12, aimY: 0.6, ySmooth: 8, fov: 62 } },   // 値はユーザーの調整 (手順18)
        },
    };

    // バリエーション
    //   標準 = 種類の基本のまま / スピード = 速いが曲がりにくい / グリップ = 遅いがよく曲がる / ドリフト = 滑りやすい
    // 車の調整の共通部分 (VEHICLE_VARIANTS の tune)
    //   minSteerDegFast: 速度感応ステアの下限を 150 km/h の 3° から 300 km/h でこの角度へ
    const CAR_TUNE_GRIP = { latMul: 1.8, longMul: 1.2, peakSlipDeg: 4, topKmh: 300, input: { minSteerDegFast: 2 } };
    const CAR_TUNE_DRIFT = { topKmh: 300, input: { minSteerDegFast: 2 } };
    const VEHICLE_VARIANTS = [
        { id: "bike-std", cls: "bike", name: "標準", color: "#f2b81a", over: {} },
        { id: "bike-speed", cls: "bike", name: "スピード", color: "#e8463a", over: { aAcc: 7, cd: 0.0024, aLatMax: 10, omegaMax: 1.4, fovMaxSpeed: 240 / 3.6,   // 約 195 / 240 km/h
            slip: { over: 0.9, slideRatio: 0.65, boostLoss: 0.3 } } },
        { id: "bike-grip", cls: "bike", name: "グリップ", color: "#3cc46a", over: { aAcc: 5.5, cd: 0.0036, aLatMax: 15, omegaMax: 1.9, kGrip: 9,              // 約 140 / 185 km/h
            slip: { over: 0.9, slideRatio: 0.85, boostLoss: 0.05, scrub: 6 } } },
        { id: "bike-drift", cls: "bike", name: "ドリフト", color: "#9b5cf0", over: { kGrip: 4,                                                                  // ハンドルだけで滑り出し、滑ったまま回り込む
            slip: { over: 1.5, slideRatio: 0.55, betaMax: 45, counter: 1.6, scrub: 2.5 } } },
        { id: "board-std", cls: "board", name: "標準", color: "#26bfe6", over: {} },
        { id: "board-speed", cls: "board", name: "スピード", color: "#e8463a", over: { aAcc: 9, cd: 0.0008, aLatMax: 12, omegaMax: 1.2, fovMaxSpeed: 540 / 3.6, // 約 380 / 540 km/h
            slip: { over: 0.9, slideRatio: 0.65, boostLoss: 0.35 } } },
        { id: "board-grip", cls: "board", name: "グリップ", color: "#3cc46a", over: { aAcc: 7, cd: 0.0013, aLatMax: 20, omegaMax: 1.8, kGrip: 5,              // 約 265 / 400 km/h
            slip: { over: 0.9, slideRatio: 0.85, boostLoss: 0.05 } } },
        { id: "board-drift", cls: "board", name: "ドリフト", color: "#9b5cf0", over: { kGrip: 1.5,                                                               // 氷の上のよう: 横を向いたまま流れる
            slip: { over: 1.6, slideRatio: 0.45, betaMax: 90, counter: 1.6, scrub: 0.8 } } },
        // 車: preset で Vehicle4 のプリセットを選ぶ。Vehicle3 のパラメータをもとにしたドリフト (v3like) と、Vehicle4 標準のドリフト (drift) は別の機体
        // 車 (Vehicle4)。tune = 車種ごとの調整 (V4CarAdapter の v4TuneOptions)。値はここで変えられる
        //   グリップ系: タイヤの横 1.8 倍・前後 1.2 倍・一番つかむ滑り角 4° (「曲がる速さの指示」の層で一輪に近い曲がり方)
        //   ドリフト系: タイヤはプリセットのまま。入門 = 45° くらいまで (スピン防止が強い)、極 = 70° 以上も作れる
        //   最高速 topKmh: 空気抵抗などから出力を逆算 (ブーストなし)。すべて 300 km/h
        { id: "car-drift", cls: "car", name: "ドリフト 入門", color: "#d8302a", over: { preset: "drift", tune: { ...CAR_TUNE_DRIFT, assist: { maxDriftDeg: 30, spinGuardMarginDeg: 8, spinGuard: 1.0 } } } },   // 40° 台で頭打ち
        { id: "car-driftX", cls: "car", name: "ドリフト 極", color: "#8e1d5f", over: { preset: "drift", tune: { ...CAR_TUNE_DRIFT,
            assist: { maxDriftDeg: 80, spinDeg: 110, spinGuard: 0.25, spinGuardMarginDeg: 15, counterSteerMaxDeg: 60, maxOffsetDeg: 25 },
            input: { counterSteerMaxDeg: 60 } } } },
        { id: "car-grip", cls: "car", name: "グリップ", color: "#2e7fd9", over: { preset: "grip", tune: { ...CAR_TUNE_GRIP } } },   // 4WD (前 30 : 後 70)、ダウンフォース
        { id: "car-lightFR", cls: "car", name: "軽量FR", color: "#f08c1a", over: { preset: "lightFR", tune: { ...CAR_TUNE_GRIP } } },
        { id: "car-slipFF", cls: "car", name: "FF", color: "#e3c51b", over: { preset: "slipFF", tune: { ...CAR_TUNE_DRIFT } } },   // リアが滑りやすい FF
        { id: "car-heavy4WD", cls: "car", name: "重量4WD", color: "#6b6f78", over: { preset: "heavy4WD", tune: { ...CAR_TUNE_GRIP }, fovMaxSpeed: 300 / 3.6 } },
        { id: "car-offroadG", cls: "car", name: "オフロード グリップ", color: "#8a6a3a", over: { preset: "offroad", tune: { ...CAR_TUNE_GRIP, latMul: 1.4, longMul: 1.15, yawControl: { aLat: 8.5 }, centerOfMass: [0, -0.45, 0] } } },   // 背が高く横転しやすいので、グリップ (1.4 倍)・層の上限を控えめに、重心を低く (-0.25 → -0.45m)   // 高い車高・やわらかいサスペンション
        { id: "car-offroadD", cls: "car", name: "オフロード ドリフト", color: "#5f7a3a", over: { preset: "offroad", tune: { ...CAR_TUNE_DRIFT, assist: { maxDriftDeg: 55, spinGuard: 0.6 } } } },
        { id: "car-v3like", cls: "car", name: "Vehicle3風", color: "#b54fd6", over: { preset: "v3like" } },          // Vehicle3 (112_A) のドリフトを Vehicle4 で再現 (調整なし)
    ];

    // 基本 + 変える値 (入れ子のオブジェクトは中まで重ねる)
    function mergeParams(base, over) {
        const out = {};
        for (const k in base) out[k] = base[k] && typeof base[k] === "object" && !Array.isArray(base[k]) ? mergeParams(base[k], {}) : base[k];
        for (const k in over || {}) {
            const v = over[k];
            out[k] = v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" ? mergeParams(out[k], v) : v;
        }
        return out;
    }
    // 機体の id -> パラメータ一式 (id・cls・name・label・color も入れる)
    const VEHICLE_PROFILES = {};
    function buildVehicleProfiles() {
        for (const k in VEHICLE_PROFILES) delete VEHICLE_PROFILES[k];
        for (const V of VEHICLE_VARIANTS) {
            const base = VEHICLE_CLASSES[V.cls];
            if (!base) { console.warn("機体の種類が無い:", V.id, V.cls); continue; }
            VEHICLE_PROFILES[V.id] = Object.assign(mergeParams(base, V.over), { id: V.id, cls: V.cls, name: V.name, color: V.color, label: `${base.label} ${V.name}` });
        }
        return VEHICLE_PROFILES;
    }
    // バリエーションを足す (同じ id があれば置き換え)。足したら buildVehicleProfiles() し直す
    function addVehicleVariant(def) {
        const i = VEHICLE_VARIANTS.findIndex((v) => v.id === def.id);
        if (i >= 0) VEHICLE_VARIANTS[i] = def; else VEHICLE_VARIANTS.push(def);
        return buildVehicleProfiles()[def.id];
    }
    buildVehicleProfiles();

    // キー入力 (0/1) をなめらかにする: 押したら約 0.15 秒、離したら約 0.1 秒で目標へ
    class IntentShaper {
        constructor(rise = 0.15, fall = 0.1) {
            this.rise = rise; this.fall = fall;
            this.v = { pitch: 0, steer: 0, brake: 0, boost: 0, quick: false };
        }
        update(dt, raw) {
            for (const k of ["pitch", "steer", "brake", "boost"]) {
                const cur = this.v[k], tgt = raw[k] || 0;
                const rate = tgt === 0 || Math.sign(tgt) !== Math.sign(cur) && cur !== 0 ? 1 / this.fall : 1 / this.rise;
                const st = rate * dt;
                this.v[k] = Math.abs(tgt - cur) <= st ? tgt : cur + Math.sign(tgt - cur) * st;
            }
            this.v.quick = !!raw.quick;
            return this.v;
        }
        reset() { this.v.pitch = this.v.steer = this.v.brake = this.v.boost = 0; this.v.quick = false; }
    }

    // 路面の滑りやすさ (surface.bin の grip。なければ 1)
    function roadGripAt(R, r) {
        const C = R.C, sd = C.surf && C.surf.data;
        if (!sd) return 1;
        const j = r.seg, k = Math.min(j + 1, R.n - 1), t = Math.min(Math.max(r.t, 0), 1);
        const types = C.surf.info && C.surf.info.types, ty = types && types[sd[3 * (t < 0.5 ? j : k) + 2] | 0];   // 路面の種類の摩擦 (ダート 0.7 など)
        return (sd[3 * j] * (1 - t) + sd[3 * k] * t) * (ty && ty.grip || 1);
    }
    // 進む向き chi に沿った路面の縦の勾配 (dy / 水平距離)
    function roadSlopeAt(R, r, chi) {
        const P = R.C.pos, j = r.seg, k = Math.min(j + 1, R.n - 1), dx = P[3 * k] - P[3 * j], dz = P[3 * k + 2] - P[3 * j + 2], dh = Math.hypot(dx, dz);
        if (dh < 1e-6) return 0;
        return (P[3 * k + 1] - P[3 * j + 1]) / dh * ((Math.sin(chi) * dx + Math.cos(chi) * dz) / dh);
    }
    // 縦断の頂点の曲率 [1/m] (頂点で正): 今の横位置で、前後 L [m] の路面の高さの 2 階差分
    function roadCrestLocal(R, r, L, q) {
        const y0 = r.roadY, ym = R.fromRoad(r.s - L, r.d, 0, q).roadY, yp = R.fromRoad(r.s + L, r.d, 0, q).roadY;
        return -(yp - 2 * y0 + ym) / (L * L);
    }
    // 半径 rMax 未満の急カーブの内側か (s の前後 20m の曲率と、先の点がどちら側へ曲がるかで判定)
    const _hpA = {}, _hpB = {};
    function inHairpin(R, r, rMax) {
        let k = 0;
        for (const ds of [-20, 0, 20]) k = Math.max(k, R.frameAt(r.s + ds, _hpA).curv);
        if (k < 1 / rMax) return false;
        const f = R.frameAt(r.s, _hpA), q = R.frameAt(r.s + 15, _hpB);
        const inner = (q.x - f.x) * f.lx + (q.z - f.z) * f.lz;
        return inner * r.d > 0;
    }

    // ------------------------------------------------------------------
    // コースを読み込んだときの下調べ (前もって Python で作らず、走る前に計算する。100 km で 0.2 秒ほど)
    //   cross: つづら折りの別の区間へ道の外を抜けてよい距離 (左右、COURSE_SCAN.step おき)。
    //          地図の上で近く (COURSE_SCAN.crossMax 以内)、コースに沿って離れていて (minSep～道路の switchRange)、
    //          ほぼ真横にあり、高さの差が勾配 maxGrade までの区間。近づいたら道路の判定がその区間へ移る
    //   cps:   チェックポイント (makeCheckpoints)
    // ------------------------------------------------------------------
    const COURSE_SCAN = {
        version: 2,             // 計算のやり方の版 (記録に入れる)
        step: 5,                // 調べる間隔 [m]
        crossMax: 60,           // 別の区間の路肩までの距離の上限 [m] (急カーブの内側の shortcutMax と同じ)
        minSep: 80,             // コースに沿ってこれより近い所は別の区間とみなさない (急カーブの内側は inHairpin で扱う)
        maxGrade: 0.45,         // 高さの差 / 水平の距離 の上限 (約 24°)
        side: 0.5,              // 真横からのずれ: 前後方向の成分 / 距離 の上限
    };
    function courseScan(R) {
        if (R._scan) return R._scan;
        const S = COURSE_SCAN, total = R.total, n = Math.max(2, Math.floor(total / S.step) + 1);
        const X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), LX = new Float32Array(n), LZ = new Float32Array(n),
            TX = new Float32Array(n), TZ = new Float32Array(n), AL = new Float32Array(n), AR = new Float32Array(n), K = new Float32Array(n);
        const f = {};
        for (let i = 0; i < n; i++) {
            R.frameAt(Math.min(i * S.step, total), f);
            X[i] = f.x; Y[i] = f.y; Z[i] = f.z; LX[i] = f.lx; LZ[i] = f.lz; TX[i] = f.tx; TZ[i] = f.tz; AL[i] = f.aL; AR[i] = f.aR; K[i] = f.curv;
        }
        // 格子に入れて近くの点だけを見る
        const G = S.crossMax + 20, grid = new Map(), key = (a, b) => a * 73856093 ^ b * 19349663;
        for (let i = 0; i < n; i++) { const k = key(Math.floor(X[i] / G), Math.floor(Z[i] / G)); let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(i); }
        const crossL = new Float32Array(n).fill(Infinity), crossR = new Float32Array(n).fill(Infinity);
        const sw = R.switchRange ?? 400, gap = (a, b) => (R._sGap ? R._sGap(a, b) : b - a);
        for (let i = 0; i < n; i++) {
            const gx = Math.floor(X[i] / G), gz = Math.floor(Z[i] / G), si = i * S.step;
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                const L = grid.get(key(gx + a, gz + b));
                if (!L) continue;
                for (const j of L) {
                    const sg = Math.abs(gap(si, j * S.step));
                    if (sg < S.minSep || sg > sw) continue;
                    const vx = X[j] - X[i], vz = Z[j] - Z[i], h = Math.hypot(vx, vz);
                    if (h < 1 || Math.abs(vx * TX[i] + vz * TZ[i]) > S.side * h) continue;
                    if (Math.abs(Y[j] - Y[i]) > S.maxGrade * h) continue;
                    const lat = vx * LX[i] + vz * LZ[i], left = lat > 0;
                    const edge = Math.abs(lat) - (left ? AL[i] : AR[i]) - Math.max(AL[j], AR[j]);
                    if (edge > S.crossMax) continue;
                    const e = Math.max(edge, 0);
                    if (left) { if (e < crossL[i]) crossL[i] = e; } else if (e < crossR[i]) crossR[i] = e;
                }
            }
        }
        R._scan = { n, step: S.step, X, Y, Z, K, crossL, crossR, version: S.version };
        return R._scan;
    }
    // s で、d の側 (正 = 左) につづら折りの別の区間へ抜けられるなら、そこまでの道の外の距離 [m] (無ければ -Infinity)
    function crossAt(R, s, d) {
        const sc = R._scan;
        if (!sc) return -Infinity;
        const i = Math.round(s / sc.step);
        if (i < 0 || i >= sc.n) return -Infinity;
        const A = d > 0 ? sc.crossL : sc.crossR, v = Math.min(A[i], A[Math.max(i - 1, 0)], A[Math.min(i + 1, sc.n - 1)]);
        return Number.isFinite(v) ? v : -Infinity;
    }
    // チェックポイント: ゴール (終点の goalBack 手前) までを等分。数はおよそ cpSpacing おきで、cpMin～cpMax (ゴールを含む)。
    //   1000 m 未満のコースは真ん中に 1 つ。それぞれ前後 cpShift (間隔の 2 割まで) の中で、カーブ・急カーブ・つづら折り・橋の下を避けた所へずらす
    function makeCheckpoints(R, opt) {
        const sc = courseScan(R), goal = Math.max(R.total - opt.goalBack, 1);
        if (goal < opt.cpShortCourse) return [goal / 2, goal];
        const k = Math.max(opt.cpMin, Math.min(opt.cpMax, Math.round(goal / opt.cpSpacing))), sp = goal / k, w = Math.min(opt.cpShift, sp * 0.2);
        const cps = [], f = {};
        for (let c = 1; c < k; c++) {
            const s0 = c * sp;
            let best = s0, bad = Infinity;
            for (let s = s0 - w; s <= s0 + w; s += sc.step) {
                R.frameAt(s, f);
                let b = Math.abs(f.curv) * 300 + Math.abs(s - s0) / Math.max(w, 1) * 0.3;   // まっすぐで、元の位置に近い所
                if (Math.abs(f.curv) > 1 / 60) b += 5;                                      // 急なカーブ
                if (crossAt(R, s, 1) >= 0 || crossAt(R, s, -1) >= 0) b += 3;   // つづら折りの横
                if (R.overhead && Number.isFinite(R.overhead(f.x, f.z, f.y, s))) b += 10;    // 橋の下
                if (b < bad) { bad = b; best = s; }
            }
            cps.push(best);
        }
        cps.push(goal);
        return cps;
    }

    // ガードレールの有無 (guardrail.json の runs: side・s_start・s_end) を、左右ごとの区間で引く
    class RailIndex {
        constructor(runs) {
            this.L = []; this.R = [];
            for (const r of runs || []) (r.side === "left" ? this.L : this.R).push([r.s_start, r.s_end]);
            this.L.sort((a, b) => a[0] - b[0]); this.R.sort((a, b) => a[0] - b[0]);
        }
        has(s, side) {
            const A = side === "left" ? this.L : this.R;
            let lo = 0, hi = A.length - 1;
            while (lo <= hi) {
                const m = (lo + hi) >> 1;
                if (s < A[m][0]) hi = m - 1; else if (s > A[m][1]) lo = m + 1; else return true;
            }
            return false;
        }
    }

    class MoverCore {
        constructor(profile) {
            this.P = profile;
            this.r = { valid: false };
            this.tracker = null;
            this.x = 0; this.y = 0; this.z = 0;
            this.psi = 0; this.chi = 0; this.v = 0; this.vy = 0;
            this.aLong = 0; this.aLat = 0; this.chiRate = 0;
            this.beta = 0; this.sliding = false; this.slideTime = 0; this.latCap = 0; this.thrustAlong = 0; this.slides = 0; this.quickT = 0;   // 滑り
            this.roll = 0; this.rollRate = 0; this.pitch = 0; this.pitchRate = 0;
            this.hint = -1; this.time = 0; this.crash = null;
            // HOVER (ボード)
            this.contacts = 0; this.wallHits = 0; this.dragMul = 1;
            this.here = 0; this.yRef = 0; this.hT = 0; this.ahead = 0; this.ceiling = Infinity;
            this.cdWall = 0; this.cdContact = 0;
            // GROUND (一輪)
            this.air = false; this.airTime = 0; this.offroad = false; this.slope = 0; this.spark = false;
            this.wheelAng = 0; this.railHits = 0; this.jumps = 0; this.safeS = 0; this.grip = 1; this.shortcut = false;
        }

        // コースの s・横ずれ d に、コースの向きで置く
        place(road, ground, li, s, d = 0, speed = 0) {
            const f = road.frameAt(s, {});
            this.psi = this.chi = Math.atan2(f.tx, f.tz);
            const p = road.fromRoad(f.s, d, 0, {});
            this.x = p.x; this.z = p.z;
            this.v = speed; this.vy = 0;
            this.aLong = 0; this.aLat = 0; this.chiRate = 0; this.roll = this.rollRate = this.pitch = this.pitchRate = 0;
            this.beta = 0; this.sliding = false; this.slideTime = 0; this.thrustAlong = 0; this.quickT = 0;
            this.cdWall = this.cdContact = 0;
            road.toRoad(p.x, p.y, p.z, f.seg, this.r, 5);
            this.hint = this.r.seg;
            this.tracker = new ProgressTracker(road); this.tracker.reset(this.r.s);
            const here = ground.refY(p.x, p.z, this.r, li);
            this.here = Number.isFinite(here) ? here : this.r.roadY;
            this.hT = this.P.hover ? this.P.hover.hMin : 0;
            this.y = this.here + this.hT;
            if (this.P.mode === "GROUND") { this.y = this.here = this.r.roadY; this._resetGround(); }
            this.crash = null;
            this.r.h = this.y - this.r.roadY;
        }

        _resetGround() {
            this.air = false; this.airTime = 0; this.offroad = false; this.slope = 0; this.spark = false;
            this.safeS = this.r.s; this.shortcut = false;
        }

        // 1 刻み。I = { pitch, steer, brake, boost, quick } / env = { road, ground, li, rails }
        step(dt, I, env) {
            if (this.P.mode === "GROUND") return this._stepGround(dt, I, env);
            return this._stepHover(dt, I, env);
        }

        // 旋回と滑り (設計書「滑り」)。steer = ハンドル (空中の弱めを掛けた後)、grip = 路面のグリップ、grounded = 路面 (空気) に押さえられている
        //   機首 psi はハンドルで回す。速度の向き chi は psi を追うが、曲げる横加速度は出せる上限まで:
        //     上限 = aLatMax x grip x (1 - ブーストの減り) x (滑り中は slideRatio) (急旋回中と、離して quick.grace 秒までは latMul 倍)
        //   要る横加速度が上限を超えたら滑り始め、滑り角が betaRecover 未満に戻ったらグリップに戻る (戻りにくさ = ヒステリシス)
        //   推力は機首の向きに働く: 速さを増やすのは cos(滑り角) のぶんだけ、残りは速度の向きを機首へ寄せる
        _turn(dt, I, steer, grip, grounded) {
            const P = this.P, S = P.slip, v = Math.abs(this.v), vT = Math.max(v, P.vMinTurn);
            let beta = wrapAngle(this.chi - this.psi);
            // 機首: 速いほど回す速さを絞る (急旋回は絞らない)。滑っている間のカウンターは速く回せる
            let omega = I.quick ? P.omegaMax * P.quick.omegaMul : Math.min(P.omegaMax, S.over * P.aLatMax / vT);
            if (this.sliding && steer * beta > 0) omega = Math.max(omega, P.omegaMax * S.counter);
            this.psi = wrapAngle(this.psi + steer * omega * dt);
            beta = wrapAngle(this.chi - this.psi);
            const thrust = P.aAcc * Math.max(I.pitch, 0) + P.aBoost * I.boost;
            this.thrustAlong = thrust * Math.cos(beta);
            this.quickT = I.quick ? P.quick.grace : Math.max(this.quickT - dt, 0);
            if (grounded) {
                let cap = P.aLatMax * grip * (1 - S.boostLoss * I.boost);
                if (this.quickT > 0) cap *= P.quick.latMul; else if (this.sliding) cap *= S.slideRatio;
                this.latCap = cap;
                const want = -beta * (1 - Math.exp(-P.kGrip * dt)) / dt, rmax = cap / vT;
                let rate = Math.max(-rmax, Math.min(rmax, want));
                if (this.v > 1) rate -= S.thrust * thrust * Math.sin(beta) / vT;
                this.chi = wrapAngle(this.chi + rate * dt);
                beta = wrapAngle(this.chi - this.psi);
                if (!this.sliding) {
                    if (v > S.vMin && this.cdWall <= 0 && Math.abs(want) > rmax * S.enter) { this.sliding = true; this.slideTime = 0; this.slides++; }
                } else if (Math.abs(beta) < S.betaRecover * DEG || v < S.vMin * 0.5) this.sliding = false;
                // 滑り角の上限: 超えたら機首が速度の向きに引きずられる
                if (Math.abs(beta) > S.betaMax * DEG) { beta = Math.sign(beta) * S.betaMax * DEG; this.psi = wrapAngle(this.chi - beta); }
            }
            if (this.sliding) this.slideTime += dt;
            this.beta = beta;
        }

        // 壁・ガードレールで速度の向きが変わったら、機首も壁に沿うように寄せる (滑り角を maxDeg までに)
        _alignAfterHit(maxDeg = 15) {
            const b = wrapAngle(this.chi - this.psi), m = maxDeg * DEG;
            if (Math.abs(b) > m) this.psi = wrapAngle(this.chi - Math.sign(b) * m);
            this.beta = wrapAngle(this.chi - this.psi);
        }

        // 見た目の姿勢: 加速度から目標を決め、2 次のばねで追う。ばねの行き過ぎで上限を超えないよう、角度そのものも上限で止める
        _attitude(dt, pitchFree = true) {
            const P = this.P, g = 9.81;
            const rollT = Math.max(-P.rollMax, Math.min(P.rollMax, P.kRoll * Math.atan(this.aLat / g)));
            const pitchT = pitchFree ? Math.max(-P.pitchMax, Math.min(P.pitchMax, P.kPitch * Math.atan(this.aLong / g))) : 0;
            const w = P.attW, z = P.attZ;
            this.rollRate += (w * w * (rollT - this.roll) - 2 * z * w * this.rollRate) * dt;
            this.roll += this.rollRate * dt;
            this.pitchRate += (w * w * (pitchT - this.pitch) - 2 * z * w * this.pitchRate) * dt;
            this.pitch += this.pitchRate * dt;
            if (Math.abs(this.roll) > P.rollMax) { this.roll = Math.sign(this.roll) * P.rollMax; this.rollRate = 0; }
            if (Math.abs(this.pitch) > P.pitchMax) { this.pitch = Math.sign(this.pitch) * P.pitchMax; this.pitchRate = 0; }
        }

        // HOVER (ボード): 平面の動き + 道路の外の減速帯と見えない壁 + 浮く高さ (_hover)
        _stepHover(dt, I, env) {
            const P = this.P, R = env.road, G = env.ground, li = env.li;
            this.time += dt;
            this.cdWall = Math.max(this.cdWall - dt, 0); this.cdContact = Math.max(this.cdContact - dt, 0);
            const grip = 1;   // 区間の滑りやすさの読み替え (ボードは乱流) は後で
            // ---- 旋回と滑り
            const chiPrev = this.chi;
            this._turn(dt, I, I.steer, grip, true);
            // ---- 前後 (推力は機首の向きのぶんだけ。横に滑ると減速)
            const v0 = this.v, back = Math.max(-I.pitch, 0);
            const a = this.thrustAlong - P.cd * this.dragMul * v0 * v0 - P.slip.scrub * Math.abs(Math.sin(this.beta));
            let brake = P.aBrk * (P.downBrakeRatio * back + I.brake);
            if (I.quick && I.steer) brake += P.quick.decel * v0;
            let v = v0 + a * dt;
            v = Math.max(v - brake * dt, 0);
            this.v = v;
            this.aLong = (v - v0) / dt;
            this.chiRate = wrapAngle(this.chi - chiPrev) / dt;
            this.aLat = v * this.chiRate;
            // ---- 水平の移動
            const sx = Math.sin(this.chi), sz = Math.cos(this.chi);
            this.x += sx * v * dt; this.z += sz * v * dt;
            // ---- 道路座標
            const r = R.toRoad(this.x, this.y, this.z, this.hint, this.r, v * dt + 30);
            this.hint = r.seg;
            // ---- コース外: 減速帯 (空気抵抗を最大 dragMax 倍) と、その先の見えない壁
            const O = P.offroad, excess = Math.abs(r.d) - r.half;
            this.dragMul = 1 + (O.dragMax - 1) * fndSmooth(0, O.band, excess);
            if (excess > O.band) {
                const sg = Math.sign(r.d) || 1, ox = r.lx * sg, oz = r.lz * sg, over = excess - O.band;
                this.x -= ox * over; this.z -= oz * over;             // 壁の位置へ戻す
                let vx = sx * this.v, vz = sz * this.v;
                const vn = vx * ox + vz * oz;
                if (vn > 0) {                                         // 外向きの速度を打ち消す
                    vx -= ox * vn; vz -= oz * vn;
                    this.v = Math.hypot(vx, vz);
                    if (this.v > 0.1) { this.chi = Math.atan2(vx, vz); this._alignAfterHit(); }
                    if (this.cdWall <= 0) { this.v *= O.wallSpeedMul; this.wallHits++; this.cdWall = O.wallCooldown; }
                }
                R.toRoad(this.x, this.y, this.z, this.hint, r, 5);
                this.hint = r.seg;
            }
            this.offroad = excess > 0;
            this.tracker.update(r.s, this.v, dt);
            // ---- 上下
            this._hover(dt, R, G, li, r);
            r.h = this.y - r.roadY;
            this._attitude(dt);
            return this;
        }

        // 浮く高さ: 基準高 (足元と先読みの高い方) + 目標の対地高度 へ、ばね・ダンパーで追う
        _hover(dt, R, G, li, r) {
            const H = this.P.hover;
            this.hT = H.hMin + (H.hMax - H.hMin) * Math.min(Math.max(this.v / H.vFull, 0), 1);
            let here = G.refY(this.x, this.z, r, li);
            if (!Number.isFinite(here)) here = r.roadY;
            this.here = here;
            const dist = Math.max(H.aheadMin, this.v * H.aheadTime);
            let ahead = G.maxRefAhead(this.x, this.z, Math.sin(this.chi), Math.cos(this.chi), dist, H.aheadN, this.hint, li, null, this.y);
            if (!Number.isFinite(ahead)) ahead = here;
            this.ahead = ahead;
            this.yRef = Math.max(here, ahead);
            // 橋の下をくぐるときの天井 (真上に別の路面があるとき)
            this.ceiling = R.overhead(this.x, this.z, this.y, r.s) - H.deckGap;
            if (this.ceiling < here + H.clear + 0.2) this.ceiling = Infinity;   // 橋と地面の間に隙間が無い所 (橋の付け根) は地面を優先
            const goal = Math.min(this.yRef + this.hT, this.ceiling);
            const err = goal - this.y;
            this.vy += (H.w * H.w * err - 2 * H.z * H.w * this.vy) * dt;
            this.vy = Math.max(-H.sinkMax, Math.min(H.climbMax, this.vy));
            this.y += this.vy * dt;
            if (this.y > this.ceiling) { this.y = this.ceiling; this.vy = Math.min(this.vy, 0); }
            // 接触: 足元の基準高より下へ入った (上昇の速さの上限で、急な斜面に追いつけなかった)
            if (this.y < here + H.clear) {
                this.y = here + H.clear;
                this.vy = Math.max(this.vy, H.bounce);
                if (this.cdContact <= 0) { this.v *= H.contactSpeedMul; this.contacts++; this.cdContact = H.contactCooldown; }
            }
        }

        // GROUND (一輪): 路面に沿って走る。env.rails = ガードレールの有無 (RailIndex)、なければガードレールなし
        //   前後 a = 加速 + ブースト - 空気抵抗 - g sin(勾配) (- 路面の外の転がり抵抗)、ブレーキは別に引く
        //   上下: 接地中は路面 (外は地形) の高さに合わせる。縦断の頂点で v^2 x 縦の曲率 > g なら浮く (重力だけで落ちる)
        _stepGround(dt, I, env) {
            const P = this.P, Gd = P.ground, R = env.road, G = env.ground, li = env.li, rails = env.rails, g = 9.81;
            this.time += dt;
            this.cdWall = Math.max(this.cdWall - dt, 0);
            const r0 = this.r;
            // ---- グリップ: 路面の滑りやすさ x 路面の外
            let grip = r0.valid ? roadGripAt(R, r0) : 1;
            if (this.offroad) grip *= Gd.offGrip;
            this.grip = grip;
            // ---- 旋回と滑り (空中はハンドルが弱く、速度の向きは変わらない)
            const chiPrev = this.chi;
            this._turn(dt, I, I.steer * (this.air ? Gd.airSteer : 1), grip, !this.air);
            // ---- 前後 (空中は空気抵抗だけ。推力は機首の向きのぶんだけ、横に滑ると減速)
            const v0 = this.v, fwd = Math.max(I.pitch, 0), back = Math.max(-I.pitch, 0);
            let a = -P.cd * v0 * v0, brake = 0;
            if (!this.air) {
                a += this.thrustAlong - g * Math.sin(Math.atan(this.slope)) - P.slip.scrub * Math.abs(Math.sin(this.beta)) * Math.sign(v0);
                brake = P.aBrk * (P.downBrakeRatio * back + I.brake) + (this.offroad ? Gd.offRoll : 0);
                if (I.quick && I.steer) brake += P.quick.decel * v0;
            }
            let v = v0 + a * dt;
            v = v >= 0 ? Math.max(v - brake * dt, 0) : Math.min(v + brake * dt, 0);   // 上り坂で止まったら少し下がる
            if (v < 0 && !fwd) v = Math.max(v, -3);
            this.v = v;
            this.aLong = (v - v0) / dt;
            this.chiRate = wrapAngle(this.chi - chiPrev) / dt;
            this.aLat = v * this.chiRate;
            // 傾きの限界: 横 G が上限の 90% を超えたら・滑っている間は火花
            this.spark = !this.air && (Math.abs(this.aLat) > Gd.spark * P.aLatMax || this.sliding);
            // ---- 水平の移動
            const sx = Math.sin(this.chi), sz = Math.cos(this.chi), xPrev = this.x, zPrev = this.z, yPrev = this.y;
            this.x += sx * v * dt; this.z += sz * v * dt;
            const r = R.toRoad(this.x, this.y, this.z, this.hint, this.r, Math.abs(v) * dt + 30);
            this.hint = r.seg;
            // ---- ガードレール: 車体が当たる位置を越えたら押し戻し、横の速さを反転して半分に
            const sg = r.d >= 0 ? 1 : -1, side = sg > 0 ? "left" : "right";
            const hasRail = !!(rails && rails.has(r.s, side));
            const lim = r.half + Gd.railOffset - Gd.radius;
            if (hasRail && !this.air && Math.abs(r.d) > lim && Math.abs(r.d) < lim + 3) {
                const ox = r.lx * sg, oz = r.lz * sg, over = Math.abs(r.d) - lim;
                this.x -= ox * over; this.z -= oz * over;
                let vx = sx * this.v, vz = sz * this.v;
                const vn = vx * ox + vz * oz;
                if (vn > 0) {
                    vx -= ox * vn * (1 + Gd.railBounce); vz -= oz * vn * (1 + Gd.railBounce);
                    this.v = Math.hypot(vx, vz) * Math.sign(this.v || 1);
                    if (Math.abs(this.v) > 0.1) { this.chi = Math.atan2(vx, vz) + (this.v < 0 ? Math.PI : 0); this._alignAfterHit(); }
                    if (this.cdWall <= 0) { this.v *= Gd.railSpeedMul; this.railHits++; this.cdWall = Gd.railCooldown; }
                }
                R.toRoad(this.x, this.y, this.z, this.hint, r, 5);
                this.hint = r.seg;
            }
            const excess = Math.abs(r.d) - r.half;
            this.offroad = excess > Gd.railOffset - Gd.radius + 0.05;   // ガードレールに沿って擦る所 (端 + 0.27m まで) は路面のうち
            // ---- 高さ: 路面 (外は地形)
            let gy = r.roadY;
            if (this.offroad) {
                const t = G.terrainY(this.x, this.z, li);
                if (Number.isFinite(t)) gy = excess < 1 ? r.roadY + (t - r.roadY) * excess : t;   // 端から 1m でなめらかに地形へ
            }
            // 路面の外の高い段差は壁 (崖を登らない)
            if (!this.air && this.offroad && gy - yPrev > Math.max(Gd.stepMax, Math.abs(v) * dt * 1.2)) {
                this.x = xPrev; this.z = zPrev; this.v *= 0.5; this.chi = wrapAngle(this.chi + Math.PI * 0.1 * sg);
                R.toRoad(this.x, this.y, this.z, this.hint, r, 5);
                gy = yPrev;
                if (this.cdWall <= 0) { this.railHits++; this.cdWall = Gd.railCooldown; }
            }
            this.here = gy;
            // 縦の勾配 (進む向き) と 縦の曲率 (頂点で正)
            const sl = roadSlopeAt(R, r, this.chi), crest = this.offroad || this.air ? 0 : roadCrestLocal(R, r, Math.min(Math.max(Math.abs(v) * 0.08, 2), 6), this._cq || (this._cq = {}));
            if (!this.air) {
                const vyG = (gy - yPrev) / dt, yBall = yPrev + (this.vy - g * dt) * dt;
                // 浮く: 頂点で路面に沿って曲がるのに要る下向きの加速度が g を超えた / 足元が重力で落ちるより速く下がった (高架や崖の端)
                if ((!this.offroad && v * v * crest > g && v > 5) || gy < yBall - Gd.dropTol) {
                    this.air = true; this.airTime = 0; this.jumps++;
                    this.vy = this.vy - g * dt; this.y = yPrev + this.vy * dt;
                } else {
                    this.y = gy; this.vy = this.vy + (Math.max(-30, Math.min(30, vyG)) - this.vy) * Math.min(1, dt * 30);
                    this.slope = sl;
                }
            } else {
                this.airTime += dt;
                this.vy -= g * dt; this.y += this.vy * dt;
                // 着地。浮いた直後 (0.08 秒) は路面に少し触れても着地にしない (頂点の手前でわずかに上る間)
                if (this.y <= gy) {
                    if (this.airTime > 0.08 || this.y < gy - 0.15) { this.y = gy; this.air = false; this.vy = 0; this.slope = sl; }
                    else { this.y = gy; this.vy = Math.max(this.vy, (gy - yPrev) / dt); }
                }
            }
            // ---- 転落: 空中で路面より fallDepth 下 / ガードレールのない所でマージンを超えた (急カーブの内側を除く)
            this.shortcut = false;
            if (!this.crash) {
                if (this.air && this.y < r.roadY - Gd.fallDepth) this.crash = "転落";
                else if (!this.air && !hasRail && excess > Gd.margin) {
                    this.shortcut = (excess < Gd.shortcutMax && inHairpin(R, r, Gd.shortcutR)) || excess < crossAt(R, r.s, r.d) + 4;   // 急カーブの内側・つづら折りの別の区間へ (無ければ crossAt は -Infinity)
                    if (!this.shortcut) this.crash = "コースアウト";
                }
            }
            if (!this.offroad && !this.air) this.safeS = r.s;
            this.tracker.update(r.s, Math.abs(this.v), dt);
            r.h = this.y - r.roadY;
            this.wheelAng += v * dt / (P.size.wheelR * P.size.scale);
            // ---- 見た目の姿勢: 内側へ倒れる・加速で前傾・減速でのけ反る (接地点を中心に回す。空中は前傾を戻す)
            this._attitude(dt, !this.air);
            return this;
        }

        // 見た目の向き: 前 f と上 u (前傾 pitch は機首を下げる向きが正、roll は右へ傾く向きが正)
        basis(psi = this.psi, pitch = this.pitch, roll = this.roll, out = {}) {
            const sp = Math.sin(psi), cp = Math.cos(psi), st = Math.sin(pitch), ct = Math.cos(pitch), sr = Math.sin(roll), cr = Math.cos(roll);
            out.fx = sp * ct; out.fy = -st; out.fz = cp * ct;
            const u0x = sp * st, u0y = ct, u0z = cp * st, rx = cp, rz = -sp;
            out.ux = u0x * cr + rx * sr; out.uy = u0y * cr; out.uz = u0z * cr + rz * sr;
            return out;
        }
    }

    // ------------------------------------------------------------------
    // レース: チェックポイント・タイム・区間タイム・逆走 (設計書「チェックポイントと進捗」)
    //   チェックポイントは spacing [m] ごと + ゴール (終点の goalBack [m] 手前)。順番どおりに、その s を前向きに横切ったら通過
    //   s が一気に飛んだ (別の区間へ移った) ときは数えない。ただし直前 1 秒以内に路面の外にいて、飛びが cutMax [m] 以内なら
    //   ショートカット (ヘアピンの内側を抜けた) として、飛び越えたチェックポイントも数える
    // ------------------------------------------------------------------
    const RACE_OPTIONS = {
        goalBack: 15,                  // ゴールは終点の 15m 手前
        cpSpacing: 500, cpMin: 2, cpMax: 20,   // チェックポイント: およそ 500m おき、ゴールを含めて 2～20 個 (長いコースは間隔を広げる)
        cpShortCourse: 1000,           // これより短いコースは真ん中に 1 つ (+ ゴール)
        cpShift: 100,                  // カーブ・橋の下を避けてずらす幅 (前後) の上限 [m]
        respawnEvery: 300,             // 復帰点: 路面の上を進んだ所を 300m ごとに覚える (チェックポイントが遠くても戻りすぎない)
        cutMax: 400, cutWindow: 1.0,   // ショートカットとして数える飛びの上限 [m] (道路が別の区間へ移れる switchRange と同じ)・路面の外にいた時間の窓 [秒]
        wrongDot: -0.3, wrongTime: 2,  // 逆走: 進む向きとコースの向きの内積が速さの -0.3 倍未満が 2 秒続いた
        respawn: "checkpoint",         // 復帰先: "checkpoint" = 直前のチェックポイント / "lastSafe" = 最後に路面上にいた所 (一輪)
    };
    // 進み具合の記録 (レースの時間 → コースの位置)。前より進んだときだけ、dt おきに足す。
    //   timeAt(p) = 位置 p に来たときの時間。前後の相手・ゴーストとの時間差に使う (同じ位置を通った時刻の差)
    class ProgressLog {
        constructor(dt = 0.1) { this.dt = dt; this.t = []; this.p = []; }
        reset() { this.t.length = 0; this.p.length = 0; }
        add(t, p) {
            const n = this.p.length;
            if (n && (p <= this.p[n - 1] || t - this.t[n - 1] < this.dt)) return;
            this.t.push(t); this.p.push(p);
        }
        get maxP() { return this.p.length ? this.p[this.p.length - 1] : -Infinity; }
        timeAt(p) {
            const P = this.p, n = P.length;
            if (!n || p < P[0] || p > P[n - 1]) return NaN;
            let lo = 0, hi = n - 1;
            while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m] <= p) lo = m; else hi = m; }
            const d = P[hi] - P[lo];
            return d > 0 ? this.t[lo] + (this.t[hi] - this.t[lo]) * (p - P[lo]) / d : this.t[lo];
        }
    }
    class RaceRun {
        constructor(road, opt = RACE_OPTIONS) {
            this.road = road; this.opt = opt;
            this.cps = makeCheckpoints(road, opt);
            this._f = {};
            this.reset(0);
        }
        get goalS() { return this.cps[this.cps.length - 1]; }
        reset(s0) {
            this.next = 0; this.time = 0; this.started = false; this.finished = false;
            this.splits = []; this.lastCpS = 0; this.restS = s0; this.prevS = s0; this.offT = 1e9; this.wrongT = 0; this.wrong = false;
        }
        // 1 刻みの後。戻り値: このとき通過したチェックポイントの番号の配列 (最後 = ゴール)
        update(core, dt) {
            const O = this.opt, s = core.r.s, prev = this.prevS, out = [];
            this.prevS = s;
            if (!this.started && Math.abs(core.v) > 0.5) this.started = true;
            if (this.started && !this.finished) this.time += dt;
            this.offT = core.offroad || (core.r && !core.r.onRoad) ? 0 : this.offT + dt;
            const ds = s - prev, jumped = core.tracker && core.tracker.jumped;
            const ok = ds > 0 && (!jumped || (this.offT <= O.cutWindow && ds <= O.cutMax));
            if (this.offT > 0.5 && !this.wrong && s >= this.restS + O.respawnEvery && s - this.restS < O.respawnEvery * 3) this.restS = s;   // 復帰点 (路面の上で 0.5 秒続いた所)
            while (ok && !this.finished && this.next < this.cps.length) {
                const c = this.cps[this.next];
                if (!(prev < c && s >= c)) break;
                this.splits.push(this.time); this.lastCpS = c; this.restS = Math.max(this.restS, c); out.push(this.next); this.next++;
                if (this.next >= this.cps.length) this.finished = true;
            }
            // 逆走
            const f = this.road.frameAt(s, this._f), th = Math.hypot(f.tx, f.tz) || 1;
            const dot = (Math.sin(core.chi) * f.tx + Math.cos(core.chi) * f.tz) / th * core.v;
            this.wrongT = Math.abs(core.v) > 3 && dot < O.wrongDot * Math.abs(core.v) ? this.wrongT + dt : 0;
            this.wrong = this.wrongT >= O.wrongTime;
            return out;
        }
        // 次のチェックポイントの位置 (コースの中心)
        nextPoint(out = {}) {
            const c = this.cps[Math.min(this.next, this.cps.length - 1)];
            return this.road.fromRoad(c, 0, 0, out);
        }
    }

    // ------------------------------------------------------------------
    // ゲームの形式 (設計書「ゲームの形式」)。ready: false はまだ作っていない (一覧に「準備中」と出す)
    //   free  フリー: 計測もレースもなし。どの機体にも切り替えられる
    //   drive ドライブ: 計測なし。先行車・対向車が走る (操作の側の DRIVE_TRAFFIC)。どの機体にも切り替えられる
    //   ta    タイムアタック: チェックポイント・タイム・自己ベスト。走っている途中は同じ種類の機体どうしだけ切り替えられ、切り替えたら記録なし
    //   ghost タイムアタック (ゴースト): タイムアタック + 録画 (自己ベストの走り・読み込んだファイル) を半透明の機体で一緒に走らせる
    //   race / racemix レース: スタートでライバル (COM) と一斉に走る。プレイヤーは最後尾から。racemix は一輪・ボード・車が混ざる
    //   auto  自動運転: 機体から降りて、カメラだけが道路に沿って進む
    // ------------------------------------------------------------------
    const MOVER_MODES = [
        { id: "free", name: "フリー", ready: true, sameClass: false },
        { id: "drive", name: "ドライブ", ready: true, sameClass: false },
        { id: "ta", name: "タイムアタック", ready: true, sameClass: true },
        { id: "ghost", name: "タイムアタック (ゴースト)", ready: true, sameClass: true },
        { id: "race", name: "レース", ready: true, sameClass: true, race: true },
        { id: "racemix", name: "レース (混合)", ready: true, sameClass: true, race: true, mix: true },
        { id: "auto", name: "自動運転", ready: true, auto: true },   // 機体に乗らず、カメラが道路に沿って進む (ビューアの飛行カメラ)。速さはパネルで (0 = 止まる)
    ];

    // ------------------------------------------------------------------
    // 録画 (設計書「リプレイ」): 機体の見た目の姿勢を rate [コマ/秒] で覚える。maxSec 秒で止まる
    //   1 コマ = [t, 機体の番号 (vids の何番目), x, y, z, qx, qy, qz, qw, 速さ v, レースの時間 (無ければ -1), ...機体ごとの値]
    //   機体ごとの値: 一輪 = 車輪の回転角 1 つ / 車 = 車輪 4 本 x (サスペンションの長さ・舵角・回転角) / ボード = なし
    //   ファイル (JSON): { format: "vvReplay", version: 1, worldId, courseId, mode, rate, maxSec, created, vids, frames, ghost?, rivals? }
    //     rivals = レースのライバル (COM) ごとの録画 (同じ形・同じ時刻)。再生でライバルを出し、ライバルからの視点に使う
    //     ghost = 一緒に走ったゴーストの録画 (同じ形。ゴーストのゴーストは入れない)。再生でゴーストも出し、ゴーストからの視点に使う
    //   autoStart: タイムアタックをスタートから走り始めたら自動で録画する (前の録画は消える)。ゴールの stopAfterGoal 秒後に止める
    // ------------------------------------------------------------------
    const REPLAY_OPTIONS = { rate: 30, maxSec: 600, autoStart: true, stopAfterGoal: 2 };
    class ReplayTrack {
        constructor(meta = {}) {
            this.meta = { rate: REPLAY_OPTIONS.rate, maxSec: REPLAY_OPTIONS.maxSec, ...meta };
            this.vids = []; this.frames = []; this.full = false; this._i = 0; this.ghost = null; this.rivals = [];
        }
        // コマを共有して、ゴースト・ライバルを外した写し (ゴーストのゴーストを持たないように)
        withoutGhost() { const T = new ReplayTrack(this.meta); T.vids = this.vids; T.frames = this.frames; T.full = this.full; return T; }
        // レースの時間が入っている最初のコマ: 録画の時刻 - レースの時間 (= レースの 0 秒の録画の時刻)。無ければ NaN
        raceStart() { for (const f of this.frames) if (f[10] >= 0) return f[0] - f[10]; return NaN; }
        get duration() { const f = this.frames; return f.length ? f[f.length - 1][0] : 0; }
        get length() { return this.frames.length; }
        // 1 コマ足す (q = {x, y, z, w})。上限の時間を超えたら足さずに false
        add(t, vid, x, y, z, q, v, raceT, extra) {
            if (t > this.meta.maxSec) { this.full = true; return false; }
            let vi = this.vids.indexOf(vid);
            if (vi < 0) { vi = this.vids.length; this.vids.push(vid); }
            const r = (a, k) => Math.round(a * k) / k;
            const f = [r(t, 1000), vi, r(x, 1000), r(y, 1000), r(z, 1000), r(q.x, 1e4), r(q.y, 1e4), r(q.z, 1e4), r(q.w, 1e4), r(v, 100), raceT == null || raceT < 0 ? -1 : r(raceT, 1000)];
            if (extra) for (const e of extra) f.push(r(e, 1000));
            this.frames.push(f);
            return true;
        }
        // 時刻 t の姿勢 (前後のコマの間を補間。機体が変わる所は補間しない)
        //   out = { vid, x, y, z, qx, qy, qz, qw, v, raceT, extra: [], i }
        sample(t, out = {}) {
            const F = this.frames, n = F.length;
            if (!n) return null;
            let i = Math.min(this._i, n - 1);
            if (F[i][0] > t) { while (i > 0 && F[i][0] > t) i--; }
            else { while (i < n - 1 && F[i + 1][0] <= t) i++; }
            this._i = i;
            const a = F[i], b = F[Math.min(i + 1, n - 1)];
            let u = b[0] > a[0] ? Math.min(Math.max((t - a[0]) / (b[0] - a[0]), 0), 1) : 0;
            if (a[1] !== b[1] || a.length !== b.length) u = 0;
            const L = (k) => a[k] + (b[k] - a[k]) * u;
            out.i = i; out.vid = this.vids[a[1]];
            out.x = L(2); out.y = L(3); out.z = L(4);
            // 四元数: 近い向きを選んでから直線補間して正規化
            const sg = a[5] * b[5] + a[6] * b[6] + a[7] * b[7] + a[8] * b[8] < 0 ? -1 : 1;
            let qx = a[5] + (sg * b[5] - a[5]) * u, qy = a[6] + (sg * b[6] - a[6]) * u, qz = a[7] + (sg * b[7] - a[7]) * u, qw = a[8] + (sg * b[8] - a[8]) * u;
            const ql = Math.hypot(qx, qy, qz, qw) || 1;
            out.qx = qx / ql; out.qy = qy / ql; out.qz = qz / ql; out.qw = qw / ql;
            out.v = L(9);
            out.raceT = a[10] < 0 ? -1 : b[10] < 0 ? a[10] : L(10);
            const ex = out.extra || (out.extra = []);
            ex.length = a.length - 11;
            for (let k = 11; k < a.length; k++) ex[k - 11] = L(k);
            return out;
        }
        toJSON() {
            const o = { format: "vvReplay", version: 1, ...this.meta, vids: this.vids.slice(), frames: this.frames };
            if (this.ghost && this.ghost.length) { const g = this.ghost.toJSON(); delete g.ghost; delete g.rivals; o.ghost = g; }
            if (this.rivals && this.rivals.length) o.rivals = this.rivals.map((r) => { const g = r.toJSON(); delete g.ghost; delete g.rivals; return g; });
            return o;
        }
        static fromJSON(o) {
            if (!o || o.format !== "vvReplay" || !Array.isArray(o.frames) || !Array.isArray(o.vids)) throw new Error("リプレイのファイルではありません");
            const { format, version, vids, frames, ghost, rivals, ...meta } = o;
            const T = new ReplayTrack(meta);
            T.vids = vids.slice(); T.frames = frames.filter((f) => Array.isArray(f) && f.length >= 11 && f[1] < vids.length);
            if (ghost) { try { T.ghost = ReplayTrack.fromJSON({ ...ghost, ghost: undefined, rivals: undefined }); } catch (e) { T.ghost = null; } }
            if (Array.isArray(rivals)) T.rivals = rivals.map((r) => { try { return ReplayTrack.fromJSON({ ...r, ghost: undefined, rivals: undefined }); } catch (e) { return null; } }).filter(Boolean);
            return T;
        }
    }

    // ------------------------------------------------------------------
    // レース (設計書「レース」): ライバル (COM) の機体と運転
    //   COM は一輪・ボード・車とも、この点のモデル (MoverCore) で走る (車の COM は Vehicle4 を使わず、地面を走る GROUND の値 CAR_COM)
    //   強さ: プレイヤーの機体に合わせて、最高速 (空気抵抗で決める) と曲がれる横加速度を そろえ、skill (0.86～1.0 倍) でばらつかせる
    // ------------------------------------------------------------------
    const RACE_SETUP = {
        rivals: 7,                    // ライバルの台数 (プレイヤーと合わせて 8 台)
        gridGap: 9, gridSide: 1.75,   // スタートの並び: 2 列、前後 9m、中心から左右 1.75m。プレイヤーは最後尾
        countdown: 3,                 // スタートの前の数え [秒]
        skill: [0.86, 1.0],           // ライバルの強さの幅 (プレイヤーの最高速・横加速度に掛ける)
        sameShare: 0.5,               // 混合でないレース: ライバルのこの割合をプレイヤーと同じ機体に (残りは同じ種類の別の機体)
        spread: 0.08,                 // 別の機体のライバル: 機体どうしの性能の比を、プレイヤーの ±8% までに抑える
        // チェックポイントでのタイム差で強さを合わせる (全員に掛ける倍率 adj)。プレイヤーが通ったときに見る
        //   先頭のライバルが behind 秒より前 -> 下げる / プレイヤーが lead 秒より前 -> 上げる。1 回の変化は step～stepMax
        adapt: { behind: 2.5, lead: 2.0, step: 0.03, stepMax: 0.08, min: 0.7, max: 1.12 },
        aLatUse: 0.75,                // ライバルがカーブで使う横加速度の割合 (残りは余裕)
        lookTime: 0.6, lookMin: 8,    // ハンドル: 速さ x 0.6 秒 (最低 8m) 先の点を狙う
        boostBanBoardInMix: true,     // 混合のレースでは、プレイヤーがボードのときブースト禁止
        respawnDelay: 1.0,            // ライバルが転落したら 1 秒後に直前のチェックポイントから
    };
    // ライバルの強さの目安: その機体をプレイヤーが走らせたときの速さの割合 (ドリフトの車は横に滑るぶんカーブで遅い)。無ければ 1
    //   カーブの横加速度にそのまま、加速には半分だけ効かせる
    const COM_PACE = { "car-drift": 0.88, "car-driftX": 0.84, "car-offroadD": 0.88, "car-slipFF": 0.95, "car-v3like": 0.88, "car-offroadG": 0.97 };
    // 車の COM の値 (一輪の値をもとに、車らしく: 傾かない・広い・重い)
    const CAR_COM = {
        label: "車", mode: "GROUND", aAcc: 5.5, aBoost: 3, aBrk: 10, downBrakeRatio: 0.5, cd: 0.0016, aLatMax: 10, omegaMax: 1.3, vMinTurn: 4, kGrip: 7,
        rollMax: 5 * DEG, kRoll: 0.2, pitchMax: 4 * DEG, kPitch: 0.2, attW: 8, attZ: 0.8,
        ground: { radius: 0.6, airSteer: 0.2 }, slip: { over: 0.9, scrub: 6 }, size: { length: 2, wheelR: 0.2, scale: 1 }, shadow: { w: 1.2, l: 2.2 },
    };
    // ライバルの機体の値: vid の機体 (車は CAR_COM) を、最高速 cap [m/s]・横加速度 aLat [m/s2] にそろえる
    //   ex.aAcc / ex.aBoost: 加速・ブーストの加速もそろえる (混合のレースで、機体の種類による差を出さない)
    function comProfile(vid, cap, aLat, ex = {}) {
        const P0 = VEHICLE_PROFILES[vid];
        const base = P0.mode === "CAR" ? mergeParams(VEHICLE_CLASSES.bike, CAR_COM) : P0;
        const over = {};
        if (ex.aAcc > 0) over.aAcc = ex.aAcc;
        if (ex.aBoost >= 0) over.aBoost = ex.aBoost;
        if (cap > 0) over.cd = (over.aAcc ?? base.aAcc) / (cap * cap);
        if (aLat > 0) over.aLatMax = aLat;
        return Object.assign(mergeParams(base, over), { id: vid, cls: P0.cls, name: P0.name, color: P0.color, label: P0.label, preset: P0.preset, mode: base.mode, com: true });
    }
    // 点のモデルの機体の最高速 (ブーストなし) [m/s]
    const topSpeedOf = (P) => Math.sqrt(P.aAcc / P.cd);
    // ライバルの運転: 道に沿って lane [m] (左が正) の線を走り、先のカーブに合わせて速さを決める。前が詰まったら反対の車線へ
    class RaceAI {
        constructor(core, road, opt = {}) {
            this.c = core; this.R = road; this.lane = opt.lane ?? 0; this.vCap = opt.vCap ?? 1e9; this.boost = opt.boost !== false;
            this.fr = {}; this.ff = {}; this.tp = {}; this.laneT = 0; this.vT = 0;
            this.laneS = this.lane; this.st = 0;   // 今狙っている線 (lane へゆっくり寄せる)・ハンドル (なめらかにした値)
            this.I = { pitch: 0, steer: 0, brake: 0, boost: 0, quick: false };
        }
        // others = 近くの機体 [{ s, d, v }] (追い越しの判断に使う)
        update(dt, others) {
            const c = this.c, R = this.R, P = c.P, S = RACE_SETUP, v = Math.max(c.v, 0);
            // 前が詰まった: 20m 以内の同じ線に遅い相手 -> 反対の線へ (2 秒は戻さない)
            this.laneT = Math.max(this.laneT - dt, 0);
            if (others && this.laneT <= 0) for (const o of others) {
                const g = o.s - c.r.s;
                if (g > 2 && g < 20 && Math.abs(o.d - this.lane) < 1.6 && o.v < v - 1) { this.lane = this.lane > 0 ? -S.gridSide : S.gridSide; this.laneT = 2; break; }
            }
            // 線の乗り換えは 2 m/s で横へ (急に飛ばない)
            const dl = this.lane - this.laneS, ls = 2 * dt;
            this.laneS = Math.abs(dl) <= ls ? this.lane : this.laneS + Math.sign(dl) * ls;
            const L = Math.max(S.lookMin, v * S.lookTime), f = R.frameAt(c.r.s + L, this.fr);
            const d = Math.max(-(f.aR - 1.2), Math.min(f.aL - 1.2, this.laneS));
            const q = R.fromRoad(c.r.s + L, d, 0, this.tp);
            const dx = q.x - c.x, dz = q.z - c.z, err = wrapAngle(Math.atan2(dx, dz) - c.psi);
            // 純追従: 狙う点へ向かう円弧の旋回の速さ = 2 v sin(err) / 距離。機体が出せる旋回の速さ (MoverCore._turn と同じ上限) で割ってハンドルにする
            const omegaCap = Math.min(P.omegaMax, (P.slip ? P.slip.over : 1) * P.aLatMax / Math.max(v, P.vMinTurn));
            const omegaDes = 2 * Math.max(v, 3) * Math.sin(err) / Math.max(Math.hypot(dx, dz), 1);
            let k = 0;
            for (let ds = 0; ds <= 60 + v * 1.5; ds += 10) k = Math.max(k, R.frameAt(c.r.s + ds, this.ff).curv);
            const vT = Math.min(this.vCap, Math.sqrt(P.aLatMax * S.aLatUse / Math.max(k, 1e-4)));
            this.vT = vT;
            const I = this.I;
            // アクセル・ブレーキは速さの差に比例 (0/1 の切り替えで前後に揺れない)。ハンドルは 0.08 秒でならす
            I.pitch = Math.max(0, Math.min(1, (vT - c.v) / 1.5 + 0.3)); I.brake = Math.max(0, Math.min(1, (c.v - vT - 1) / 3));
            if (I.brake > 0) I.pitch = 0;
            this.st += (Math.max(-1, Math.min(1, omegaDes / omegaCap)) - this.st) * Math.min(dt / 0.08, 1);
            I.steer = this.st;
            I.boost = this.boost && c.v < vT - 4 && k < 0.004 ? 1 : 0; I.quick = false;
            return I;
        }
    }

    // ==== MOVER END ====

    // ------------------------------------------------------------------
    // 路面の問い合わせ: 道路の路面(ribbon)・地形タイル・ガードレールの壁
    //   query(x, z, yHint) -> 脚の下の路面の高さ・法線・種類・路面の滑りやすさ(gripMul/rollMul)
    //   wall(x, y, z)      -> ガードレールにめり込んでいる深さ (0 = 触れていない)
    // ------------------------------------------------------------------
    class GroundQuery {
        // road: buildCourse の結果 (pos, el, er, aL, aR, latx, latz, surf)。terrain は null でもよい (道路の高さの平面で代用)
        constructor(road, terrain) {
            this.road = road;
            this.terrain = terrain;
            this.cell = 12;
            this.grid = new Map();
            const c = this.cell;
            for (let i = 0; i < road.n - 1; i++) {
                const key = this.key(Math.floor(road.pos[3 * i] / c), Math.floor(road.pos[3 * i + 2] / c));
                let a = this.grid.get(key);
                if (!a) this.grid.set(key, (a = []));
                a.push(i);
            }
            this.walls = null;
        }

        key(ix, iz) { return (ix + 40000) * 80000 + (iz + 40000); }

        // ガードレールの壁: 各 run の点列を線分にし、道路側を向く水平法線を持たせる
        setGuardrail(meta, buf) {
            this.walls = null;
            if (!meta || !buf) return;
            const r = this.road, P = new Float32Array(buf), H = meta.height_m;
            const segs = [], grid = new Map(), c = this.cell;
            for (const run of meta.runs) {
                const sgn = run.side === "left" ? -1 : 1;   // 左のレールの道路側は右向き(-lat)、右のレールは左向き(+lat)
                for (let j = 0; j < run.count - 1; j++) {
                    const a = 3 * (run.first + j), b = a + 3, ri = Math.min(run.index_start + j, r.n - 1);
                    const k = segs.length / 8;
                    segs.push(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], sgn * r.latx[ri], sgn * r.latz[ri]);
                    for (const x of [P[a], P[b]]) for (const z of [P[a + 2], P[b + 2]]) {
                        const key = this.key(Math.floor(x / c), Math.floor(z / c));
                        let l = grid.get(key);
                        if (!l) grid.set(key, (l = []));
                        if (l[l.length - 1] !== k) l.push(k);
                    }
                }
            }
            this.walls = { segs: Float32Array.from(segs), grid, H, thick: 0.42 };
        }

        wall(x, y, z, out) {
            const W = this.walls;
            if (!W) return 0;
            const ix = Math.floor(x / this.cell), iz = Math.floor(z / this.cell);
            let best = 0;
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                const list = W.grid.get(this.key(ix + a, iz + b));
                if (!list) continue;
                for (let q = 0; q < list.length; q++) {
                    const o = 8 * list[q], S = W.segs;
                    const ax = S[o], az = S[o + 2], dx = S[o + 3] - ax, dz = S[o + 5] - az, L2 = dx * dx + dz * dz;
                    if (L2 < 1e-8) continue;
                    let lam = ((x - ax) * dx + (z - az) * dz) / L2;
                    if (lam < 0 || lam > 1) continue;
                    const ry = S[o + 1] + (S[o + 4] - S[o + 1]) * lam;
                    if (y < ry - 0.35 || y > ry + W.H + 0.15) continue;
                    const px = x - (ax + lam * dx), pz = z - (az + lam * dz);
                    const s = px * S[o + 6] + pz * S[o + 7];                       // 道路側が正
                    if (s < -0.12 || s > W.thick || Math.hypot(px, pz) > 0.7) continue;
                    const depth = W.thick - s;
                    if (depth > best) { best = depth; out.nx = S[o + 6]; out.nz = S[o + 7]; }
                }
            }
            return best;
        }

        // 水平位置が最も近い道路の点の番号 (hint があれば前後 +-win 点だけ探す)
        nearestIndex(x, z, hint, win) {
            const r = this.road, p = r.pos;
            let best = -1, bd = 1e18;
            if (hint !== undefined && hint >= 0) {
                const a = Math.max(0, hint - win), b = Math.min(r.n - 1, hint + win);
                for (let i = a; i <= b; i++) {
                    const dx = p[3 * i] - x, dz = p[3 * i + 2] - z, d2 = dx * dx + dz * dz;
                    if (d2 < bd) { bd = d2; best = i; }
                }
                return best;
            }
            const ix = Math.floor(x / this.cell), iz = Math.floor(z / this.cell);
            for (let rad = 1; rad <= 40 && best < 0; rad += 3) {
                for (let a = -rad; a <= rad; a++) {
                    for (let b = -rad; b <= rad; b++) {
                        const list = this.grid.get(this.key(ix + a, iz + b));
                        if (!list) continue;
                        for (const i of list) {
                            const dx = p[3 * i] - x, dz = p[3 * i + 2] - z, d2 = dx * dx + dz * dz;
                            if (d2 < bd) { bd = d2; best = i; }
                        }
                    }
                }
            }
            if (best < 0) {
                for (let i = 0; i < r.n; i += 4) {
                    const dx = p[3 * i] - x, dz = p[3 * i + 2] - z, d2 = dx * dx + dz * dz;
                    if (d2 < bd) { bd = d2; best = i; }
                }
            }
            return best;
        }

        query(x, z, yHint, out) {
            const r = this.road, P = r.pos, EL = r.el, ER = r.er;
            const ix = Math.floor(x / this.cell), iz = Math.floor(z / this.cell);
            // 道路の上の候補は「点がその線分の範囲内 (射影が端で切られていない)」ものを優先する。
            // 端で切った候補を同列に扱うと、坂道で前の線分の端点の高さを拾い続けて路面が階段状になる
            let bestDy = 1e9, bestJ = -1, bestLam = 0, bestY = 0;
            let clDy = 1e9, clJ = -1, clLam = 0, clY = 0;
            let nearD2 = 1e18, nearY = yHint, edgeU = 1e9;
            for (let a = -1; a <= 1; a++) {
                for (let b = -1; b <= 1; b++) {
                    const list = this.grid.get(this.key(ix + a, iz + b));
                    if (!list) continue;
                    for (let q = 0; q < list.length; q++) {
                        const j = list[q], j1 = j + 1, j3 = 3 * j, k3 = 3 * j1;
                        const ax = P[j3], az = P[j3 + 2], dx = P[k3] - ax, dz = P[k3 + 2] - az;
                        const L2 = dx * dx + dz * dz;
                        if (L2 < 1e-8) continue;
                        const lam0 = ((x - ax) * dx + (z - az) * dz) / L2;
                        const lam = lam0 < 0 ? 0 : lam0 > 1 ? 1 : lam0;
                        const fx = ax + lam * dx, fz = az + lam * dz;
                        const ox = x - fx, oz = z - fz;
                        const d2 = ox * ox + oz * oz;
                        const cy = P[j3 + 1] + (P[k3 + 1] - P[j3 + 1]) * lam;
                        if (d2 < nearD2) { nearD2 = d2; nearY = cy; }
                        let lx = r.latx[j] + (r.latx[j1] - r.latx[j]) * lam, lz = r.latz[j] + (r.latz[j1] - r.latz[j]) * lam;
                        const ll = Math.hypot(lx, lz) || 1;
                        lx /= ll; lz /= ll;
                        const t = ox * lx + oz * lz;
                        const aL = r.aL[j] + (r.aL[j1] - r.aL[j]) * lam, aR = r.aR[j] + (r.aR[j1] - r.aR[j]) * lam;
                        const u = Math.sqrt(d2) - (t >= 0 ? aL : aR);
                        let y;
                        if (t >= 0) {
                            const ly = EL[j3 + 1] + (EL[k3 + 1] - EL[j3 + 1]) * lam;
                            y = cy + (ly - cy) * Math.min(t / Math.max(aL, 1e-3), 1);
                        } else {
                            const ry = ER[j3 + 1] + (ER[k3 + 1] - ER[j3 + 1]) * lam;
                            y = cy + (ry - cy) * Math.min(-t / Math.max(aR, 1e-3), 1);
                        }
                        const dyv = Math.abs(y - yHint);
                        if (u <= 0) {
                            if (lam0 >= 0 && lam0 <= 1) { if (dyv < bestDy) { bestDy = dyv; bestJ = j; bestLam = lam; bestY = y; } }
                            else if (dyv < clDy) { clDy = dyv; clJ = j; clLam = lam; clY = y; }
                        } else if (u < edgeU && dyv < 2.0) {
                            edgeU = u;
                        }
                    }
                }
            }
            if (!(bestJ >= 0 && bestDy < 1.2) && clJ >= 0) { bestDy = clDy; bestJ = clJ; bestLam = clLam; bestY = clY; }   // 曲がり角の外側など
            if (bestJ >= 0 && bestDy < 1.2) { // 道路の上
                const j = bestJ, j1 = j + 1, k = bestLam;
                const j3 = 3 * j, k3 = 3 * j1;
                let tx = P[k3] - P[j3], ty = P[k3 + 1] - P[j3 + 1], tz = P[k3 + 2] - P[j3 + 2];
                let sx = (EL[j3] - ER[j3]) * (1 - k) + (EL[k3] - ER[k3]) * k;
                let sy = (EL[j3 + 1] - ER[j3 + 1]) * (1 - k) + (EL[k3 + 1] - ER[k3 + 1]) * k;
                let sz = (EL[j3 + 2] - ER[j3 + 2]) * (1 - k) + (EL[k3 + 2] - ER[k3 + 2]) * k;
                let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
                l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l;
                let nx = sy * tz - sz * ty, ny = sz * tx - sx * tz, nz = sx * ty - sy * tx;
                if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
                l = Math.hypot(nx, ny, nz) || 1;
                out.y = bestY; out.nx = nx / l; out.ny = ny / l; out.nz = nz / l;
                out.surf = "road"; out.missing = false; out.idx = j;
                const sd = r.surf && r.surf.data;     // コース側の「滑りやすさ」(surface.bin)
                if (sd) {
                    const ty = r.surf.info && r.surf.info.types && r.surf.info.types[sd[3 * (k < 0.5 ? j : j1) + 2] | 0];
                    if (ty && ty.surf) out.surf = ty.surf;                 // 路面の種類 (ダートの道など)
                    out.gripMul = sd[3 * j] * (1 - k) + sd[3 * j1] * k;
                    out.rollMul = sd[3 * j + 1] * (1 - k) + sd[3 * j1 + 1] * k;
                } else { out.gripMul = 1; out.rollMul = 1; }
                return out;
            }
            // 地形 (道路の外は路面の滑りやすさの設定の対象外)
            out.gripMul = 1; out.rollMul = 1; out.idx = -1;
            const T = this.terrain;
            const h0 = T ? T.getHeight(x, z) : null;
            if (!h0) { // 地形が無い/タイルが無い: 最寄りの道路の高さの平面で代用
                out.y = nearD2 < 1e17 ? nearY : yHint - 50; out.nx = 0; out.ny = 1; out.nz = 0;
                out.surf = "dirt"; out.missing = !!T;
                return out;
            }
            const d = 0.8;
            const hx1 = T.getHeight(x + d, z), hx0 = T.getHeight(x - d, z), hz1 = T.getHeight(x, z + d), hz0 = T.getHeight(x, z - d);
            const dhx = hx1 && hx0 ? (hx1.y - hx0.y) / (2 * d) : 0, dhz = hz1 && hz0 ? (hz1.y - hz0.y) / (2 * d) : 0;
            const l = Math.hypot(dhx, 1, dhz);
            out.y = h0.y; out.nx = -dhx / l; out.ny = 1 / l; out.nz = -dhz / l;
            out.surf = edgeU <= 1.6 ? "gravel" : "dirt"; out.missing = false;
            return out;
        }
    }

    // ------------------------------------------------------------------
    // 車の力学 (固定刻み): 剛体 + 4輪のサスペンション + タイヤ摩擦 + 車体と地形・ガードレールの接触
    //   座標: x=右, y=上, z=前 (Babylon.js)。姿勢はクォータニオン [x,y,z,w]
    //   駆動方式 (100): どの車輪に駆動力・エンジンブレーキをかけるか と 重心の前後位置 で挙動の違いを出す
    //     * 荷重移動 (102) は剛体とサスペンションから自然に出る: ブレーキで前輪の荷重↑(ステアリングが効く)、加速で前輪の荷重↓(効きにくい)
    //     * タイヤは、荷重が増えるほど横力の立ち上がりが大きい (コーナリングパワーが荷重に比例) +
    //       荷重が増えても摩擦係数は少し下がる (荷重感度)。前後の力と横力は摩擦円を共有する
    // ------------------------------------------------------------------
    const vec = {
        add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
        sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
        mul: (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k }),
        dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
        cross: (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }),
        len: (a) => Math.hypot(a.x, a.y, a.z),
        norm: (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; },
    };
    const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);



    // ------------------------------------------------------------------
    // Vehicle4 の車 (Havok) を CarPhysics と同じ形で使うためのアダプタ
    //   * 道路・地形には物理メッシュを作らない。接地は GroundQuery で判定する (Vehicle4 の contactResolver)
    //   * 車体と地形・ガードレールの接触は CarPhysics と同じばね・ダンパーの力で返す
    //   * 物理は自動では進めず、step() で HSTEP (1/120 s) ずつ進める
    //   * pos / vel / q / w / axes() / impulse() / place() など、自動運転・ライバル・HUD が使うものをそろえる
    // ------------------------------------------------------------------
    const V4_SURF = { road: "asphalt", gravel: "gravel", dirt: "dirt" };
    const V4_COLOR = new BABYLON.Color3(0.8, 0.1, 0.1);

    // ------------------------------------------------------------------
    // 車種 "v3like": 112_A_extrudeCustom.js (Vehicle3 / imymesh=3) の車の挙動を Vehicle4 のパラメータだけで再現する
    //   Vehicle3 の挙動
    //     * 横力: 横速度を 1 ステップごとに一定割合 (sideForce 6 × 4 輪 / 800kg = 3%) 打ち消すだけ。荷重・摩擦の上限なし (スキー風)
    //     * 駆動: 4 輪 × 2200N の一定の力 (出力上限・空気抵抗・転がり抵抗なし)。↓は後ろ向きに同じ力
    //     * ハンドル: 速度によらず ±0.2rad をすぐ切る。Ctrl で 3 倍
    //     * 質量 約 800kg (箱 1×0.4×2 m、Havok の既定の密度 1000)、重心 (0,-0.5,0)、アンチロールなし、刻み 1/60 s
    //   Vehicle4 での合わせ方
    //     * タイヤの横力の上限 (mu × 荷重 × 曲線) を実質なくし、latCancelGain で「打ち消す割合」を Vehicle3 と同じにする
    //     * 段階 3 のモデル (wheelSpin: false)、摩擦円・TCS・アシスト・クイックターンは無効
    //     * 手動運転は入力整形 (setKeys) を通さず、setInput でアナログ入力として渡す (V4CarAdapter.step)
    //   再現しきれない点: Vehicle3 のブレーキは速度に比例 (横の滑りも止める)、Vehicle4 は前後方向の一定の力 → brakeForce で近似
    // ------------------------------------------------------------------
    const V3_SIDE_FORCE = 6, V3_MASS = 800, V3_STEP = 1 / 60;
    const V3_TIRE = { mu: 10, muLong: 10, peakSlipDeg: 1, slideSlipDeg: 90, slideRatio: 1, comboFactor: 0, spinLatRetain: 1, looseGrip: 1 };
//    const V3_STEER = 0.2;   // [rad]
    const V3_STEER = 0.08;   // [rad]
    // Vehicle3 の「1 ステップで横速度を打ち消す割合」(4 × 6 / 800 = 0.03 @1/60s) を、刻み dt でも 1 秒あたり同じ減り方になるように直す
    const v3LatCancelGain = (dt) => 1 - Math.pow(1 - 4 * V3_SIDE_FORCE / V3_MASS, dt / V3_STEP);
    const V3LIKE = {
        label: "Vehicle3風（112_A）",
        base: "drift",                  // Vehicle4 のプリセット (下で全部上書きする)
        rawInput: true,                 // 手動運転は入力整形を通さない (V4CarAdapter.step)
        options: (dt) => ({
            mass: V3_MASS, centerOfMass: [0, -0.5, 0], inertiaScale: 1,
            chassis: { type: "box", width: 1, height: 0.4, depth: 2 },
            wheels: [
                { name: "rearRight",  positionLocal: [ 0.49, 0, -0.7], isFront: false },
                { name: "rearLeft",   positionLocal: [-0.49, 0, -0.7], isFront: false },
                { name: "frontLeft",  positionLocal: [-0.49, 0,  0.8], isFront: true },
                { name: "frontRight", positionLocal: [ 0.49, 0,  0.8], isFront: true },
            ],
            wheel: { suspensionRestLength: 0.6, suspensionForce: 15000, suspensionDamping: 0.15, sideForcePositionRatio: 0.1, radius: 0.2, rotationMultiplier: 0.1 },
            wheelModel: { wheelSpin: false },
            latCancelGain: v3LatCancelGain(dt),   // 1/120 s なら約 0.015
            tireFront: { ...V3_TIRE },
            tireRear: { ...V3_TIRE },
            engine: { maxForce: 2200 * 4, power: 1e9, reverseRatio: 1 },
            driveSplit: 0.5,                      // 4WD (各輪 2200N)
            brakeForce: 30000, brakeBalance: 0.5, // 近似 (Vehicle3 は 4 輪 × 500 × 速度)
            tcsStraight: null, tcsTurning: null,
            dragCoef: 0, rollingResistance: 0, downforce: 0, slopeGravityScale: 1,
            antiRollEnabled: false, predictionRatio: 0,
            maxSteer: V3_STEER, quickSteerScale: 3,
            quickTurn: { enabled: false },
            assist: { counterSteer: 0, limiterYaw: 0, turnAssist: 0, spinGuard: 0 },
            // 自動運転の切れ角 (steerLimit) も 0.2rad 固定にする。立ち上がりはほぼ即時
            input: {
                throttleRise: 0.001, throttleFall: 0.001, brakeRise: 0.001, brakeFall: 0.001,
                steerRise: 0.001, steerReturn: 0.001,
                maxSteerDeg: V3_STEER * 180 / Math.PI, minSteerDeg: V3_STEER * 180 / Math.PI,
                counterSteerMaxDeg: V3_STEER * 180 / Math.PI, counterSteerExtraDeg: 0, downIsBrake: false,
            },
        }),
    };
    // viewer 側で追加した車種 (Vehicle4.PRESETS に無いもの)
    const V4_EXTRA_PRESETS = { v3like: V3LIKE };
    // 車種ごとの調整 (tune) を Vehicle4 の設定に直す。tune の項目:
    //   latMul / longMul   タイヤの横・前後のグリップ (μ) の倍率
    //   peakSlipDeg        一番つかむ滑り角 [deg] (滑り切る角度も同じ割合で縮める)
    //   topKmh             最高速 [km/h]。空気抵抗・転がり抵抗・ダウンフォースから出力を逆算する (ブーストなし)
    //   downforce          ダウンフォースの係数 (F = 係数 × 速さ²)
    //   input / assist / yawControl   Vehicle4 の入力整形・アシスト・「曲がる速さの指示」の層への上書き
    function v4TuneOptions(V4, baseName, extraOpts, tune) {
        if (!tune) return {};
        const D = V4.DRIFT_CAR_DEFAULTS || {}, pre = V4.PRESETS[baseName] || {}, ex = extraOpts || {};
        const val = (k) => ex[k] ?? pre[k] ?? D[k];
        const out = {};
        const tire = (key) => {
            const t = { ...(V4.TIRE_DEFAULTS || {}), ...(D[key] || {}), ...(pre[key] || {}), ...(ex[key] || {}) };
            const o = {};
            if (tune.latMul) o.mu = (t.mu ?? 1) * tune.latMul;
            if (tune.longMul) o.muLong = (t.muLong ?? 1) * tune.longMul;
            if (tune.peakSlipDeg) { const k = tune.peakSlipDeg / (t.peakSlipDeg || 8); o.peakSlipDeg = tune.peakSlipDeg; if (t.slideSlipDeg) o.slideSlipDeg = t.slideSlipDeg * k; }
            return Object.keys(o).length ? { ...t, ...o } : undefined;
        };
        const tf = tire("tireFront"), tr = tire("tireRear");
        if (tf) out.tireFront = tf;
        if (tr) out.tireRear = tr;
        if (tune.downforce != null) out.downforce = tune.downforce;
        if (tune.topKmh) {
            // 出力: (1 + topMargin) x 最高速 で抵抗と釣り合う値 (余裕を持たせて、最高速まで実際に届くように)。
            //   リミッターは無いので、長い直線では 300 km/h を少し超える (釣り合うのは 324 km/h)。300 km/h を超えた分の挙動
            //   (速度感応ステアの下限・カメラの画角など) は 300 km/h の値のまま
            const top = tune.topKmh / 3.6, v = top * (1 + (tune.topMargin ?? 0.08)), m = val("mass") ?? 1000, cd = val("dragCoef") ?? 0.4, rr = val("rollingResistance") ?? 0.015;
            const df = tune.downforce ?? val("downforce") ?? 0;
            const eng = { ...(D.engine || {}), ...(pre.engine || {}), ...(ex.engine || {}) };
            out.engine = { ...eng, power: v * (cd * v * v + rr * (m * 9.8 + df * v * v)) };
            if (tune.speedLimit) out.engine.maxSpeed = top;   // 速度リミッター (既定は使わない: 300 km/h ぴったりで止まると不自然なので)
        }
        if (tune.input) out.input = { ...(pre.input || {}), ...(ex.input || {}), ...tune.input };
        if (tune.assist) out.assist = { ...(pre.assist || {}), ...(ex.assist || {}), ...tune.assist };
        if (tune.yawControl) out.yawControl = { ...tune.yawControl };
        if (tune.centerOfMass) out.centerOfMass = tune.centerOfMass.slice();   // 重心 (車体の中心から) [m]
        return out;
    }
    const v4PresetLabel = (V4, k) => (V4_EXTRA_PRESETS[k] || V4.PRESETS[k] || {}).label || k;

    class V4CarAdapter {
        constructor(V4, ground, preset, assistLevel) {
            this.V4 = V4; this.ground = ground;
            this.pe = scene.getPhysicsEngine();
            this.plugin = this.pe.getPhysicsPlugin();
            this.ownsVisual = true;      // 見た目は Vehicle4 の車体メッシュそのもの
            this.camScale = 0.6;         // 追従カメラの距離の倍率 (車が小さいので近づける)
            this.gq = { y: 0, nx: 0, ny: 1, nz: 0, surf: "dirt", missing: false, gripMul: 1, rollMul: 1, idx: -1 };
            this.wq = { nx: 0, nz: 0 };
            this._surfCache = new Map();
            this.contacts = 0; this.bodyHits = 0; this.wallHits = 0; this.gripMul = 1; this.surface = "-";
            this.tel = { loadF: 0, loadR: 0, slipF: 0, slipR: 0, aLat: 0, aLong: 0, phi: 0 };
            this.assistLevel = assistLevel || "normal";
            this.car = null; this._visible = true; this._enabled = false;
            this._pv = null;
            this._v1 = new BABYLON.Vector3(); this._v2 = new BABYLON.Vector3(); this._v3 = new BABYLON.Vector3();
            this.visual = {   // makeCarMesh と同じ使い方ができる見た目の窓口
                root: { setEnabled: (v) => this._setEnabled(v) },
                setCg() {},
                setBodyVisible: (v) => { this._visible = v; if (this.car) this.car.mesh.isVisible = v; },
                dispose: () => this.dispose(),
            };
            this.setPreset(preset);
        }

        // ---- 車種 (プリセット) の切り替え。位置・速度は引き継ぐ。tune = 車種ごとの調整 (v4TuneOptions)、key = 車種の名前 (調整ごとに別)
        setPreset(name, tune = null, key = name) {
            const V4 = this.V4, P = (V4.PRESETS[name] || V4_EXTRA_PRESETS[name]) ? name : "drift";
            const extra = V4_EXTRA_PRESETS[P] || null;
            const baseName = extra ? extra.base : P;
            let keep = null;
            if (this.car) {
                const b = this.car.body, m = this.car.mesh;
                keep = { pos: m.position.clone(), rot: m.rotationQuaternion.clone(), lv: b.getLinearVelocity(), av: b.getAngularVelocity() };
                this.car.dispose();
            }
            const pre = V4.PRESETS[baseName];
            const exOpts = extra ? extra.options(this.pe.getTimeStep()) : {};
            const car = V4.createDriftCar(scene, {
                ...exOpts,
                ...v4TuneOptions(V4, baseName, exOpts, tune),
                name: "v4car", preset: baseName, assistLevel: this.assistLevel,
                position: keep ? keep.pos : new BABYLON.Vector3(0, -1000, 0),
                chassis: { color: V4_COLOR, alpha: 0.3 },
                wheelMesh: { ...(pre.wheelMesh || {}), wireframe: false, color: new BABYLON.Color3(0.08, 0.08, 0.08) },
                contactResolver: (w) => this._contact(w),
                surfaceResolver: (w) => w._vlSurf,
            });
            // 車体: 光が当たるマテリアルに (Vehicle4 の既定は発光色だけ)
            const mat = car.mesh.material;
            if (mat) { mat.diffuseColor = V4_COLOR; mat.emissiveColor = V4_COLOR.scale(0.25); mat.specularColor = new BABYLON.Color3(0.3, 0.3, 0.3); }
            car.mesh.isPickable = false;
            car.wheelMeshes.forEach((m) => { m.isPickable = false; });
            // 接地判定を GroundQuery に差し替える。contactResolver の無い古い Vehicle4.js でも動くように、
            // 車両のインスタンスの updateWheelRaycast を直接置き換える (道路・地形には物理メッシュが無いので、
            // 元のレイキャストのままだとタイヤが地面をすり抜ける)
            // (contactResolver のある版では contactResolver を使う。以前はここで null にしていたため、
            //  その版ではタイヤが接地せず、車体の接触だけで支えられて小刻みに揺れていた)
            const veh = car.vehicle;
            veh.contactResolver = (w) => this._contact(w);
            veh.updateWheelRaycast = (wheel) => {
                wheel.hitBody = null;
                wheel.inContact = this._contact(wheel);
                if (wheel.inContact) veh.nWheelsOnGround++;
            };
            if (typeof veh.surfaceResolver === "undefined") console.warn("Vehicle5.js が古い版です (surfaceResolver なし)。路面の種類が反映されません");
            veh.surfaceResolver = (w) => w._vlSurf;
            // 位置の書き換え (place / ライバルとの衝突の押し戻し) を、その場で物理ボディへ反映する
            car.body.setPrestepType(BABYLON.PhysicsPrestepType.TELEPORT);
            car.body.disablePreStep = false;
            this.car = car;
            this.preset = P; this.presetKey = key; this.tune = tune;
            this.label = extra ? extra.label : car.presetLabel;
            this.rawInput = !!(extra && extra.rawInput);
            // 寸法から: ホイールベース、停止時の車体の高さ、衝突用の円
            const ws = car.wheels, wf = ws.filter((w) => w.isFront), wr = ws.filter((w) => !w.isFront);
            const avgZ = (a) => a.reduce((s, w) => s + w.positionLocal.z, 0) / a.length;
            this.wheelbase = Math.abs(avgZ(wf) - avgZ(wr));
            const w0 = ws[0], perWheel = car.body.getMassProperties().mass * 9.81 / ws.length;
            this.spawnHeight = w0.suspensionRestLength * (1 - perWheel / w0.suspensionForce) + 0.03 - w0.positionLocal.y;
            const bb = car.mesh.getBoundingInfo().boundingBox, mn = bb.minimum, mx = bb.maximum;
            const hw = (mx.x - mn.x) / 2, hd = (mx.z - mn.z) / 2;
            this.collR = hw;
            this.collCircles = [-(hd - hw), 0, hd - hw];
            // 車体と地面・ガードレールの接触を調べる点 (車体の箱の下の角・辺の中点・中心、上の角)
            const cx = (mn.x + mx.x) / 2, cz = (mn.z + mx.z) / 2;
            this.chassisPts = [
                [mn.x, mn.y, mx.z], [mx.x, mn.y, mx.z], [mn.x, mn.y, mn.z], [mx.x, mn.y, mn.z],
                [mn.x, mn.y, cz], [mx.x, mn.y, cz], [cx, mn.y, cz],
                [mn.x * 0.85, mx.y, mx.z * 0.6], [mx.x * 0.85, mx.y, mx.z * 0.6], [mn.x * 0.85, mx.y, mn.z * 0.6], [mx.x * 0.85, mx.y, mn.z * 0.6],
            ].map(([x, y, z]) => new BABYLON.Vector3(x, y, z));
            const m = car.body.getMassProperties().mass;
            this.P = { mass: m, bodyShift: 0, wheelR: w0.radius, kc: 85 * m, cc: 6 * m, muBody: 0.5, kw: 75 * m, cw: 5 * m, muWall: 0.25 };
            car.mesh.isVisible = this._visible;
            car.mesh.setEnabled(this._enabled);
            car.wheelMeshes.forEach((wm) => wm.setEnabled(this._enabled));
            if (keep) {
                this._setPose(keep.pos, keep.rot);
                car.body.setLinearVelocity(keep.lv); car.body.setAngularVelocity(keep.av);
                const v = BABYLON.Vector3.Dot(keep.lv, car.mesh.forward);
                ws.forEach((w) => { w.omega = v / w.radius; });
            }
            this._pv = null;
            return P;
        }

        setAssistLevel(level) { this.assistLevel = this.car.setAssistLevel(level); return this.assistLevel; }
        setDrivetrain(name) { return this.setPreset(name); }

        _setEnabled(v) {
            this._enabled = v;
            if (!this.car) return;
            this.car.mesh.setEnabled(v);
            this.car.wheelMeshes.forEach((m) => m.setEnabled(v));
        }

        dispose() { if (this.car) { this.car.dispose(); this.car = null; } }

        // 位置・姿勢をすぐに物理ボディへ (Havok のボディもその場で移す)
        _setPose(pos, rot) {
            const m = this.car.mesh;
            m.position.copyFrom(pos);
            if (rot) m.rotationQuaternion.copyFrom(rot);
            m.computeWorldMatrix(true);
            this.plugin.setPhysicsBodyTransformation(this.car.body, m);
        }

        // ---- CarPhysics と同じ参照
        get pos() { const p = this.car.mesh.position; return { x: p.x, y: p.y, z: p.z }; }
        set pos(p) { this._setPose(this._v1.set(p.x, p.y, p.z), null); }
        get vel() { const v = this.car.body.getLinearVelocity(); return { x: v.x, y: v.y, z: v.z }; }
        get w() { const v = this.car.body.getAngularVelocity(); return { x: v.x, y: v.y, z: v.z }; }
        get q() { return this.car.mesh.rotationQuaternion; }
        get fwdSpeed() { return this.car.speed; }
        get speed() { return this.car.body.getLinearVelocity().length(); }
        get upY() { return this.car.mesh.up.y; }
        get steer() { const w = this.car.wheels.find((x) => x.isSteering); return w ? w.steering : 0; }
        get wheels() { return this.car.wheels; }
        get drivetrain() { return this.preset; }
        axes() {
            const m = this.car.mesh;
            return { right: m.right, up: m.up, fwd: m.forward };
        }
        // 自動運転用: その速度での最大の切れ角 [rad] (キーボードの入力整形と同じ)
        steerLimit(speed) { return this.car.shaper.maxSteerAt(Math.abs(speed), false, this.car.surfaceGrip); }

        place(x, y, z, yaw, speed) {
            const car = this.car;
            car.teleport(this._v1.set(x, y, z), yaw);
            this._setPose(car.mesh.position, car.mesh.rotationQuaternion);
            speed = speed || 0;
            const f = car.mesh.forward;
            car.body.setLinearVelocity(new BABYLON.Vector3(f.x * speed, 0, f.z * speed));
            car.wheels.forEach((w) => { w.omega = speed / w.radius; w._gy = undefined; });
            this._pv = null;
        }

        // 外から力積 J を点 pt に加える (ライバルとの衝突)
        impulse(pt, J) {
            this.car.body.applyImpulse(new BABYLON.Vector3(J.x, J.y, J.z), new BABYLON.Vector3(pt.x, pt.y, pt.z));
        }

        // ---- 接地 (Vehicle4 の contactResolver): サスペンション方向のレイと、GroundQuery の路面 (平面) との交点
        _contact(w) {
            const g = this.ground, q = this.gq, p = w.positionWorld, d = w.suspensionAxisWorld, L = w.suspensionRestLength;
            const guess = p.y - L * 0.8;
            const hint = Number.isFinite(w._gy) && Math.abs(w._gy - guess) < 1.0 ? w._gy : guess;
            g.query(p.x, p.z, hint, q);
            let nu = -(q.nx * d.x + q.ny * d.y + q.nz * d.z);    // 路面の法線と車体の上方向の内積
            if (nu < 0.3) nu = 0.3;
            let t = q.ny * (p.y - q.y) / nu;
            // 車体が傾いているときは、交点の位置で路面を取り直す
            const hx = p.x + d.x * t, hz = p.z + d.z * t;
            if (t > -0.3 && t < L + 0.3 && (hx - p.x) ** 2 + (hz - p.z) ** 2 > 0.0025) {
                g.query(hx, hz, q.y, q);
                nu = Math.max(-(q.nx * d.x + q.ny * d.y + q.nz * d.z), 0.3);
                t = (q.nx * (p.x - hx) + q.ny * (p.y - q.y) + q.nz * (p.z - hz)) / nu;
            }
            w._gy = q.y;
            if (t > L || t < -0.3) return false;
            t = Math.max(t, 0);
            w.hitDistance = t;
            w.hitPoint.set(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t);
            w.hitNormal.set(q.nx, q.ny, q.nz);
            w._vlSurf = this._surface(q.surf, q.gripMul, q.rollMul);
            w._vlGrip = q.gripMul;
            return true;
        }

        // GroundQuery の路面 (road / gravel / dirt と滑りやすさ) → Vehicle4 の路面。滑りやすさは摩擦に掛ける
        _surface(surf, gripMul, rollMul) {
            const gm = Math.round(clamp(gripMul, 0.05, 2) * 50) / 50, rm = Math.round(clamp(rollMul, 0.1, 10) * 10) / 10;
            const key = surf + ":" + gm + ":" + rm;
            let s = this._surfCache.get(key);
            if (!s) {
                const base = this.V4.SURFACES[V4_SURF[surf] || "dirt"];
                s = { ...base, mu: base.mu * gm, muLong: base.muLong * gm, rolling: (base.rolling ?? 1) * rm,
                    label: gm === 1 ? base.label : `${base.label} x${gm.toFixed(2)}` };
                this._surfCache.set(key, s);
            }
            return s;
        }

        // ---- 1 刻み: 入力 → Vehicle4 の力 → 車体の接触力 → 物理を dt 進める
        step(dt, inp) {
            const car = this.car;
            if (this.pe.getTimeStep() !== dt) {
                this.pe.setTimeStep(dt);
                if (this.rawInput) car.vehicle.latCancelGain = v3LatCancelGain(dt);   // v3like: 刻みが変わったら合わせ直す
            }
            if (inp.keys && this.rawInput) {
                // v3like: Vehicle3 と同じキー操作 (入力整形なし)。↑↓ = 前後の駆動力、←→ = ±0.2rad (Ctrl で 3 倍)、
                //   Space = 4 輪ブレーキ、Shift = サイドブレーキ
                const k = inp.keys;
                car.setInput({
                    throttle: (k.up ? 1 : 0) - (k.down ? 1 : 0),
                    steer: (k.right ? 1 : 0) - (k.left ? 1 : 0),
                    brake: k.space ? 1 : 0, handbrake: k.shift ? 1 : 0, quick: !!k.quick,
                });
            } else if (inp.keys) car.setKeys(inp.keys);
            else car.setInput({ throttle: inp.throttle, brake: inp.brake, handbrake: inp.hand || 0, steer: inp.steer, steerAngle: inp.steer * this.steerLimit(this.speed), quick: false });
            car.update();
            this._chassisContacts();
            if (this.pe._step) this.pe._step(dt); else this.plugin.executeStep(dt, this.pe.getBodies());
            car.mesh.computeWorldMatrix(true);
            this._telemetry(dt);
        }

        // 車体と地形 (めり込み)・ガードレール (水平に押し返す)
        _chassisContacts() {
            const car = this.car, b = car.body, g = this.ground, P = this.P, gq = this.gq, wq = this.wq;
            const wm = car.mesh.getWorldMatrix(), com = b.getObjectCenterWorld();
            const lv = b.getLinearVelocity(), av = b.getAngularVelocity();
            let gy = 0, ng = 0;
            for (const w of car.wheels) if (w.inContact && Number.isFinite(w._gy)) { gy += w._gy; ng++; }
            const pw = this._v1, r = this._v2, F = this._v3;
            let hits = 0, wallHits = 0;
            for (const lp of this.chassisPts) {
                BABYLON.Vector3.TransformCoordinatesToRef(lp, wm, pw);
                pw.subtractToRef(com, r);
                const vp = BABYLON.Vector3.Cross(av, r).addInPlace(lv);
                g.query(pw.x, pw.z, ng ? gy / ng : pw.y - 0.3, gq);
                const depth = gq.y - pw.y;
                if (depth > 0) {
                    hits++;
                    const vn = vp.x * gq.nx + vp.y * gq.ny + vp.z * gq.nz;
                    const Fn = Math.max(P.kc * Math.min(depth, 1.5) - (vn < 0 ? P.cc * vn : 0), 0);
                    const tx = vp.x - gq.nx * vn, ty = vp.y - gq.ny * vn, tz = vp.z - gq.nz * vn;
                    const k = -P.muBody * Fn / (Math.hypot(tx, ty, tz) + 0.3);
                    F.set(gq.nx * Fn + tx * k, gq.ny * Fn + ty * k, gq.nz * Fn + tz * k);
                    b.applyForce(F, pw);
                }
                const wd = g.wall(pw.x, pw.y, pw.z, wq);
                if (wd > 0) {
                    wallHits++;
                    const vn = vp.x * wq.nx + vp.z * wq.nz;
                    const Fn = Math.max(P.kw * Math.min(wd, 0.5) - (vn < 0 ? P.cw * vn : 0), 0);
                    const tx = vp.x - wq.nx * vn, ty = vp.y, tz = vp.z - wq.nz * vn;
                    const k = -P.muWall * Fn / (Math.hypot(tx, ty, tz) + 0.3);
                    F.set(wq.nx * Fn + tx * k, ty * k, wq.nz * Fn + tz * k);
                    b.applyForce(F, pw);
                }
            }
            this.bodyHits = hits; this.wallHits = wallHits;
        }

        // 計器用 (CarPhysics の tel と同じ項目)
        _telemetry(dt) {
            const car = this.car, T = this.tel, a = 1 - Math.exp(-dt * 8);
            let NF = 0, NR = 0, sF = 0, nF = 0, sR = 0, nR = 0, gsum = 0, ng = 0;
            for (const w of car.wheels) {
                if (!w.inContact) continue;
                if (w.isFront) { NF += w.load || 0; sF += w.slipAngle || 0; nF++; } else { NR += w.load || 0; sR += w.slipAngle || 0; nR++; }
                gsum += w._vlGrip ?? 1; ng++;
            }
            this.contacts = car.nWheelsOnGround;
            this.gripMul = ng ? gsum / ng : 1;
            this.surface = car.surfaceLabels.find((s) => s !== "空中") || "air";
            T.loadF += (NF - T.loadF) * a; T.loadR += (NR - T.loadR) * a;
            T.slipF += ((nF ? sF / nF : 0) - T.slipF) * a; T.slipR += ((nR ? sR / nR : 0) - T.slipR) * a;
            T.phi = car.driveSplit;
            const v = car.body.getLinearVelocity();
            if (this._pv) {
                const ax = this.axes(), dx = (v.x - this._pv.x) / dt, dy = (v.y - this._pv.y) / dt, dz = (v.z - this._pv.z) / dt;
                T.aLong += (dx * ax.fwd.x + dy * ax.fwd.y + dz * ax.fwd.z - T.aLong) * a;
                T.aLat += (dx * ax.right.x + dy * ax.right.y + dz * ax.right.z - T.aLat) * a;
            }
            this._pv = { x: v.x, y: v.y, z: v.z };
        }
    }

    // ------------------------------------------------------------------
    // 状態・読み込み (worlds.json -> world_manifest.json -> コース)
    // ------------------------------------------------------------------
    const roadMat = makeRoadMaterial();
    const state = {
        src: null, worlds: [], worldId: null, courseId: null, manifests: {},
        terrain: null, course: null, guard: null, ground: null,
        fly: { s: 0, playing: true, speed: CFG.flySpeed }, free: false,
        showGuard: true, showSurf: true, lodDebug: false, useColor: true,
        roadDist: 0, roadDistTimer: 1e9, hudTimer: 1e9, mapTimer: 1e9, loading: false,
    };
    let panel = null, hud = null, mapCv = null, mapBase = null, mapT = null;
    let mapBox = null, mapCap = null, mapDpr = 1, gaugeCv = null, gaugeDpr = 1, toast = null, hintBox = null, toastTimer = null;
    // 画面の表示設定 (次回も同じ。H パネル / N 地図 / I 詳細情報 / U 速度計)
    const UI_KEY = "venuslineViewer.ui";
    const ui = { panel: true, map: "whole", mapRadius: 500, info: true, gauge: true };
    try { Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY) || "{}")); } catch (e) { /* 保存できない環境 */ }
    const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) { /* 保存できない環境 */ } };
    const $ = (sel) => (panel ? panel.querySelector(sel) : null);
    const setStatus = (msg) => {
        const e = $("#vvStatus"); if (e) e.textContent = msg;
        if (toast && !ui.panel && msg) {   // パネルを隠しているときは、画面の左上に少しの間だけ出す
            let low = false; try { low = mover.on; } catch (e) { /* 初期化の前 */ }
            toast.style.top = low ? "124px" : "8px";
            toast.textContent = msg; toast.style.display = "block";
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => { toast.style.display = "none"; }, /エラー/.test(msg) ? 9000 : 4000);
        }
    };
    const dirOf = (p) => p.replace(/[^/]*$/, "");

    // ------------------------------------------------------------------
    // 運転モード: 車の物理 (p_car_phys) + 自動運転 + ライバル車 (103)
    //   M: 飛行カメラ <-> 運転  /  WASD・矢印: 運転  Space: サイドブレーキ  X: 自動運転  R: 復帰  V: 視点  P: 一時停止  1/2/3: FF/FR/4WD
    // ------------------------------------------------------------------
    const HSTEP = 1 / 120;
    const LANE = 1.75;                 // 左側通行: 中心線から 1.75 m 左を走る
    const CAR_Y = 0.55;                // 停止時の重心の路面からの高さ
    const drive = {
        on: false, car: null, gq: null, ai: null, rivals: null, mesh: null,
        keys: new Set(), auto: false, paused: false, cam: "chase", ready: false,
        acc: 0, flip: 0, respawns: 0, lastRespawn: "", goal: false, drivetrain: useV4() ? CFG.v4Preset : "4WD", assist: CFG.v4Assist,
        pi: 0, pinfo: { valid: false, s: 0, lat: 0, y: 0, vAlong: 0, i: 0 },
        opts: { count: 4, oncoming: false, collide: false }, hudTimer: 1e9, hits: 0,
    };


    // 弧長の差 (b - a) を dir 向きに測る。周回は [-T/2, T/2) に丸める
    function sGap(C, a, b, dir) {
        let g = dir * (b - a);
        if (C.closed) g = ((g + C.total / 2) % C.total + C.total) % C.total - C.total / 2;
        return g;
    }


    // ------------------------------------------------------------------
    // ライバル車 (103): 道路に沿って走る簡易な車 (物理は使わない)
    //   * 先のカーブ・山・滑りやすい所から速度を決め、前の車 (ライバル・プレイヤー) との車間は IDM 風に保つ
    //   * 同じ向きの車は左車線、対向車 (オプション) は右車線 (=進行方向の左) を走る
    //   * 衝突 (オプション): プレイヤーとの接触で力積をやりとりする。切ってあれば素通り (見た目のみ)
    // ------------------------------------------------------------------
    const RIVAL_COLORS = [[0.1, 0.35, 0.85], [0.95, 0.75, 0.1], [0.9, 0.9, 0.92], [0.12, 0.6, 0.3], [0.55, 0.2, 0.7], [0.95, 0.45, 0.1], [0.2, 0.75, 0.8], [0.3, 0.3, 0.33]];
    const CIRC = [-1.25, 0, 1.25], CIRC_R = 0.95, RIVAL_CG = 0.19, RIVAL_M = 1200;

    class Rivals {
        constructor(C) { this.C = C; this.list = []; this.tmp = {}; this.tmp2 = {}; this.rng = 12345; this.hits = 0; this.pinfoS = 0; }
        rand() { this.rng = (this.rng * 1664525 + 1013904223) >>> 0; return this.rng / 4294967296; }
        clear() { for (const r of this.list) r.car.dispose(); this.list = []; }
        // 弧長 s (dir 向きに d 先) の目標速度の上限 = 先のカーブ・山・滑りやすさ
        targetSpeed(r) {
            const C = this.C, v = r.v;
            let vt = r.vmax;
            const horizon = 25 + v * v / (2 * r.aBrake);
            for (let d = 0; d <= horizon; d += 6) {
                const s2 = r.s + r.dir * d;
                if (!C.closed && (s2 < 0 || s2 > C.total)) break;
                const k = C.indexAtS(s2);
                const g = C.surf ? Math.max(C.surf.data[3 * k], 0.2) : 1;
                const vc = Math.min(Math.sqrt(r.aLat * g / Math.max(C.curv[k], 1e-4)), Math.sqrt(r.aCrest * 9.81 / Math.max(C.crest[k], 1e-4)), 28 * Math.sqrt(g));
                vt = Math.min(vt, Math.sqrt(vc * vc + 2 * r.aBrake * clamp(g, 0.3, 1) * d));
            }
            return Math.max(vt, 2);
        }
        step(dt, pinfo) {
            const C = this.C, L = this.list;
            for (const r of L) {
                if (r.hidden) {
                    r.timer -= dt;
                    if (r.timer <= 0) {
                        const entry = r.dir > 0 ? 0 : C.total;
                        if (!pinfo.valid || Math.abs(pinfo.s - entry) > 120) { r.hidden = false; r.s = entry; r.v = 0.5 * r.vmax; r.car.root.setEnabled(true); }
                        else r.timer = 1;
                    }
                    continue;
                }
                const vt = this.targetSpeed(r);
                let a = r.v < vt ? r.aAcc * (1 - (r.v / vt) ** 2) : -Math.min(r.aBrake * 1.4, (r.v - vt) * 1.5);   // 目標の速さの前後で加速・減速が飛ばないように
                // 前の車: 同じ向き・同じ車線の最も近い車 (ライバル + プレイヤー)
                let gap = 1e9, vl = 0;
                for (const q of L) {
                    if (q === r || q.hidden || q.dir !== r.dir) continue;
                    const g = sGap(C, r.s, q.s, r.dir);
                    if (g > 0 && g < gap) { gap = g; vl = q.v; }
                }
                if (pinfo.valid && Math.abs(pinfo.y) < 4) {
                    const g = sGap(C, r.s, pinfo.s, r.dir);
                    if (g > 0 && g < gap && Math.abs(pinfo.lat - r.lane) < 1.9) { gap = g; vl = r.dir * pinfo.vAlong; }
                }
                if (gap < 120) {
                    const g = Math.max(gap - 4.6, 0.3), dv = r.v - vl;
                    const sstar = 2.5 + r.v * 1.2 + Math.max(0, r.v * dv / (2 * Math.sqrt(r.aAcc * r.aBrake)));
                    a -= r.aAcc * (sstar / g) ** 2;
                }
                if (r.hit > 0) { r.hit -= dt; a = Math.min(a, 0); }
                a = clamp(a, -8, r.aAcc);
                r.v = Math.max(0, r.v + a * dt);
                r.s += r.dir * r.v * dt;
                if (r.s > C.total || r.s < 0) {
                    if (C.closed) r.s = ((r.s % C.total) + C.total) % C.total;
                    else { r.hidden = true; r.timer = 2 + 3 * this.rand(); r.car.root.setEnabled(false); r.s = r.dir > 0 ? C.total : 0; }
                }
            }
        }
        // 路面上の位置と向き (見た目・衝突用)
        pose(r, o) {
            const C = this.C;
            C.frame(r.s, r.lane, o);
            if (r.dir < 0) { o.fx = -o.tx; o.fy = -o.ty; o.fz = -o.tz; } else { o.fx = o.tx; o.fy = o.ty; o.fz = o.tz; }
            return o;
        }
        render(dt) {
            const o = this.tmp;
            for (const r of this.list) {
                if (r.hidden) continue;
                this.pose(r, o);
                const root = r.car.root;
                root.position.set(o.x + o.nx * CAR_Y, o.y + o.ny * CAR_Y, o.z + o.nz * CAR_Y);
                if (!root.rotationQuaternion) root.rotationQuaternion = new BABYLON.Quaternion();
                const vf = this._vf || (this._vf = new BABYLON.Vector3()), vu = this._vu || (this._vu = new BABYLON.Vector3());
                quatFromBasisLH(vf.set(o.fx, o.fy, o.fz).normalize(), vu.set(o.nx, o.ny, o.nz), root.rotationQuaternion);   // 前 = 進む向き (以前は逆を向いていた)
                for (const w of r.car.wheels) w.spin.rotation.x += (r.v / 0.34) * dt;
            }
        }
        // プレイヤーとの衝突 (円3つずつ)。力積はプレイヤー側に加え、ライバルは速度が落ちる
        collide(car, e) {
            const C = this.C, o = this.tmp2, P = car.P;
            const axp = car.axes(), fl = Math.hypot(axp.fwd.x, axp.fwd.z) || 1, pfx = axp.fwd.x / fl, pfz = axp.fwd.z / fl;
            const shift = P.bodyShift || 0;
            const pc = car.collCircles || CIRC, pr = car.collR ?? CIRC_R;   // プレイヤーの円 (Vehicle4 の車は小さい)
            for (const r of this.list) {
                if (r.hidden) continue;
                if (Math.abs(sGap(C, r.s, this.pinfoS, 1)) > 14) continue;
                this.pose(r, o);
                if (Math.abs(o.y - car.pos.y) > 2.5) continue;
                const rl = Math.hypot(o.fx, o.fz) || 1, rfx = o.fx / rl, rfz = o.fz / rl;
                let best = null;
                for (const a of pc) for (const b of CIRC) {
                    const px = car.pos.x + pfx * (shift + a), pz = car.pos.z + pfz * (shift + a);
                    const qx = o.x + rfx * (-RIVAL_CG + b), qz = o.z + rfz * (-RIVAL_CG + b);
                    const dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
                    if (d < pr + CIRC_R && (!best || pr + CIRC_R - d > best.pen)) best = { pen: pr + CIRC_R - d, nx: d > 1e-4 ? dx / d : -rfz, nz: d > 1e-4 ? dz / d : rfx, px, pz, qx, qz };
                }
                if (!best) continue;
                const cx = 0.5 * (best.px + best.qx), cz = 0.5 * (best.pz + best.qz), cy = car.pos.y;
                const rvx = rfx * r.v, rvz = rfz * r.v;
                // 接点でのプレイヤーの速度 (回転を含む)
                const rr = { x: cx - car.pos.x, y: 0, z: cz - car.pos.z };
                const vpt = vec.add(car.vel, vec.cross(car.w, rr));
                const vn = (vpt.x - rvx) * best.nx + (vpt.z - rvz) * best.nz;
                car.pos = { x: car.pos.x + best.nx * best.pen * 0.9, y: car.pos.y, z: car.pos.z + best.nz * best.pen * 0.9 };
                if (vn < 0) {
                    const j = -(1 + e) * vn / (1 / P.mass + 1 / RIVAL_M);
                    car.impulse({ x: cx, y: cy, z: cz }, { x: best.nx * j, y: 0, z: best.nz * j });
                    r.v = Math.max(0, r.v + (-j / RIVAL_M) * (best.nx * rfx + best.nz * rfz));
                    r.hit = 1.0; if (vn < -1) this.hits++;
                }
            }
        }
    }

    // ------------------------------------------------------------------
    // 車 (Vehicle5) の土台: 路面の問い合わせと車種・アシスト (旧運転モードは手順 25 で外した)
    // ------------------------------------------------------------------


    // コースを読み込んだとき: 車 (Vehicle5) の路面問い合わせを作り直す。車は 1 台だけ作って使い回す (新しい移動体の「車」が使う)
    function driveOnCourse(gmeta, gbuf) {
        const C = state.course;
        drive.gq = new GroundQuery(C, state.terrain);
        if (gmeta && gbuf) drive.gq.setGuardrail(gmeta, gbuf);
        if (!drive.car) {
            if (useV4()) {
                drive.car = new V4CarAdapter(Vehicle4, drive.gq, drive.drivetrain, drive.assist);
                drive.mesh = drive.car.visual;
            }
        } else { drive.car.ground = drive.gq; }
    }

    // 駆動方式 (従来の車: FF/FR/4WD) / 車種 (Vehicle4: プリセット名)
    function setDrivetrain(name) {
        drive.drivetrain = name;
        if (drive.car) {
            drive.drivetrain = drive.car.setDrivetrain(name) || name;
            drive.mesh.setCg(-drive.car.P.bodyShift);
        }
        const e = $("#vvDt"); if (e) e.value = drive.drivetrain;
    }
    const V4_PRESET_KEYS = ["drift", "grip", "lightFR", "slipFF", "heavy4WD", "offroad", "v3like"];

    function setAssistLevel(level) {
        drive.assist = level;
        if (drive.car && drive.car.setAssistLevel) drive.assist = drive.car.setAssistLevel(level);
        const e = $("#vvAssist"); if (e) e.value = drive.assist;
    }















    // ------------------------------------------------------------------
    // 土台の確認用プローブ (K で入/切)
    //   矢印キーで動かす点。道路座標 (s, d, h)・路面・地形 (固定した LOD)・基準高・先読みを、マーカーと詳細情報で見せる
    //   マーカー: 赤 = 中心線上の最寄り点 / 緑 = プローブの真下の路面 / 青 = 真下の地形 / 黄 = 基準高 / 橙 = 先読みの点
    //   操作: ↑↓ 前後  ←→ 向き  Q/E 基準高からの高さ  [ ] 速さ  1～4 高さに使う LOD  K 終了
    // ------------------------------------------------------------------
    const FND = { road: null, hf: null, ground: null };   // 今のコースの土台 (loadCourse で作り直す)
    const PROBE_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "q", "e"];
    const probe = {
        on: false, x: 0, y: 0, z: 0, yaw: 0, h: 3, speed: 20, level: 0, keys: new Set(),
        hint: -1, r: {}, tr: null, prefetchTimer: 1e9, info: null, samples: [], ahead: 5, meshes: null,
        tmp: {}, fr: {}, target: new BABYLON.Vector3(),
    };

    function probeMeshes() {
        if (probe.meshes) return probe.meshes;
        const mat = (name, c) => {
            const m = new BABYLON.StandardMaterial(name, scene);
            m.diffuseColor = c; m.emissiveColor = c.scale(0.5); m.specularColor = new BABYLON.Color3(0, 0, 0);
            return m;
        };
        const ball = (name, d, c) => {
            const m = BABYLON.MeshBuilder.CreateSphere(name, { diameter: d, segments: 8 }, scene);
            m.material = mat(name + "Mat", c); m.isPickable = false; m.setEnabled(false);
            return m;
        };
        const body = BABYLON.MeshBuilder.CreateBox("probeBody", { width: 1.2, height: 0.5, depth: 2.6 }, scene);
        body.material = mat("probeBodyMat", new BABYLON.Color3(0.95, 0.95, 0.95)); body.isPickable = false; body.setEnabled(false);
        const nose = BABYLON.MeshBuilder.CreateBox("probeNose", { width: 0.5, height: 0.3, depth: 0.6 }, scene);
        nose.parent = body; nose.position.set(0, 0.3, 1.1); nose.material = mat("probeNoseMat", new BABYLON.Color3(0.9, 0.2, 0.2)); nose.isPickable = false;
        const center = ball("probeCenter", 0.9, new BABYLON.Color3(0.95, 0.15, 0.15));
        const road = ball("probeRoad", 0.8, new BABYLON.Color3(0.2, 0.85, 0.3));
        const terr = ball("probeTerr", 0.8, new BABYLON.Color3(0.25, 0.45, 1.0));
        const ref = ball("probeRef", 0.7, new BABYLON.Color3(1.0, 0.85, 0.15));
        const ahead = [];
        for (let k = 0; k < 8; k++) ahead.push(ball("probeAhead" + k, 0.6, new BABYLON.Color3(1.0, 0.55, 0.1)));
        probe.meshes = { body, center, road, terr, ref, ahead, line: null, all: [body, center, road, terr, ref, ...ahead] };
        return probe.meshes;
    }

    function setProbe(on) {
        if (on && (!state.course || !FND.road)) { setStatus("コースを読み込んでから K を押してください"); return; }
        if (on && state.free) setFree(false);
        if (on && mover.on) setMover(false);
        probe.on = on;
        const M = probeMeshes();
        if (on) {
            const f = FND.road.frameAt(state.fly.s, probe.fr);
            probe.x = f.x; probe.z = f.z; probe.yaw = Math.atan2(f.tx, f.tz); probe.hint = f.seg;
            probe.y = f.y + probe.h;
            probe.tr = new ProgressTracker(FND.road); probe.tr.reset(f.s);
            probe.prefetchTimer = 1e9;
            scene.activeCamera = flyCam;
            setStatus("プローブ: ↑↓ 前後  ←→ 向き  Q/E 高さ  [ ] 速さ  1～4 LOD  K 終了");
        }
        M.all.forEach((m) => m.setEnabled(on));
        if (M.line) M.line.setEnabled(on);
        if (!on) M.ahead.forEach((m) => m.setEnabled(false));
        probe.keys.clear();
        state.hudTimer = 1e9;
    }

    function probeFrame(dt) {
        const R = FND.road, G = FND.ground, k = probe.keys, M = probeMeshes();
        // 動かす (水平)。高さは基準高 + h
        probe.yaw += ((k.has("ArrowRight") ? 1 : 0) - (k.has("ArrowLeft") ? 1 : 0)) * 1.6 * dt;
        const mv = (k.has("ArrowUp") ? 1 : 0) - (k.has("ArrowDown") ? 1 : 0);
        const fx = Math.sin(probe.yaw), fz = Math.cos(probe.yaw), step = mv * probe.speed * dt;
        probe.x += fx * step; probe.z += fz * step;
        probe.h = clamp(probe.h + ((k.has("e") ? 1 : 0) - (k.has("q") ? 1 : 0)) * 8 * dt, -5, 300);
        // 道路座標
        const r = R.toRoad(probe.x, probe.y, probe.z, probe.hint, probe.r, Math.abs(step) + 30);
        probe.hint = r.seg;
        probe.tr.update(r.s, Math.abs(mv) * probe.speed, dt);
        // 高さ (地形は固定した LOD)
        const li = probe.level;
        const ty = G.terrainY(probe.x, probe.z, li), tyLevel = G.last.level, tyMissing = G.last.missing;
        const ref = G.refY(probe.x, probe.z, r, li);
        probe.y = (Number.isFinite(ref) ? ref : r.roadY) + probe.h;
        r.h = probe.y - r.roadY;
        // 先読み (前方 速さ x 0.6 秒、最低 20m)
        const dist = Math.max(20, probe.speed * 0.6);
        probe.samples.length = 0;
        const maxAhead = G.maxRefAhead(probe.x, probe.z, fx, fz, dist, probe.ahead, probe.hint, li, probe.samples, probe.y);
        // 高さのタイルの先回り (コースの先から)
        probe.prefetchTimer += dt;
        if (FND.hf && probe.prefetchTimer > 0.5) {
            probe.prefetchTimer = 0;
            FND.hf.prefetchAlong(R, r.s - 200, r.s + Math.max(2000, probe.speed * 20), li, R.maxHalf + 30);
        }
        // マーカー
        M.body.position.set(probe.x, probe.y, probe.z);
        M.body.rotation.set(0, probe.yaw, 0);
        M.center.position.set(r.cx, r.cy + 0.45, r.cz);
        M.road.position.set(probe.x, r.roadY + 0.4, probe.z);
        M.terr.setEnabled(Number.isFinite(ty));
        if (Number.isFinite(ty)) M.terr.position.set(probe.x, ty + 0.4, probe.z);
        M.ref.position.set(probe.x, (Number.isFinite(ref) ? ref : r.roadY) + 0.35, probe.z);
        M.ahead.forEach((m, i) => {
            const p = probe.samples[i];
            m.setEnabled(!!p && Number.isFinite(p.y));
            if (p && Number.isFinite(p.y)) m.position.set(p.x, p.y + 0.3, p.z);
        });
        // 線: 中心線の最寄り点 -> 真下の路面 -> プローブ -> 真下の低い方
        const low = Math.min(r.roadY, Number.isFinite(ty) ? ty : r.roadY);
        const pts = [new BABYLON.Vector3(r.cx, r.cy + 0.45, r.cz), new BABYLON.Vector3(probe.x, r.roadY + 0.4, probe.z),
            new BABYLON.Vector3(probe.x, probe.y, probe.z), new BABYLON.Vector3(probe.x, low, probe.z)];
        M.line = BABYLON.MeshBuilder.CreateLines("probeLine", { points: pts, updatable: true, instance: M.line || undefined }, scene);
        M.line.color = new BABYLON.Color3(1, 1, 1); M.line.isPickable = false;
        // カメラ: 後ろ上から
        flyCam.position.set(probe.x - fx * 18, probe.y + 7, probe.z - fz * 18);
        flyCam.setTarget(probe.target.set(probe.x + fx * 12, probe.y, probe.z + fz * 12));
        state.fly.s = r.s;   // 地図・速度計の進み具合もプローブに合わせる
        const f = R.frameAt(r.s, probe.fr);
        probe.info = { r, li, ty, tyLevel, tyMissing, ref, maxAhead, dist, f, speed: Math.abs(mv) * probe.speed };
    }

    function probeHudText() {
        const I = probe.info, r = I.r, R = FND.road, tr = probe.tr, f = I.f;
        const num = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : "-");
        const fl = f.flags | 0, st = [(fl & 1) ? "橋" : "", (fl & 2) ? "トンネル" : "", (fl & 4) ? "谷" : "", (fl & 8) ? "高架" : ""].filter(Boolean).join("・") || "通常";
        const hf = FND.hf ? FND.hf.info() : null;
        return `プローブ  ${state.courseId}  s ${num(r.s, 1)} / ${num(R.total, 0)} m  d ${num(r.d)} m (半幅 ${num(r.half)})  h ${num(r.h)} m  ${r.onRoad ? "道路上" : "道路外"}${r.relocated ? "  [全体から探索]" : ""}\n`
            + `点番号 ${r.i}  中心線まで ${num(r.dist, 1)} m  周回 ${tr.lap}  s の飛び ${tr.jumps} 回 (直近 ${num(tr.lastJump, 0)} m)  速さ ${num(I.speed, 0)} m/s\n`
            + `路面 ${num(r.roadY)}  地形 ${num(I.ty)} (指定 L${I.li} / 使用 ${I.tyLevel >= 0 ? "L" + I.tyLevel : "-"}${I.tyMissing ? " 表示用で代用" : ""})  基準高 ${num(I.ref)}  先読み最大 ${num(I.maxAhead)} (${probe.ahead} 点 / ${num(I.dist, 0)} m 先)\n`
            + `[${st}]  曲率 ${num(f.curv, 4)} (半径 ${f.curv > 1e-4 ? num(1 / f.curv, 0) + " m" : "直線"})  grip x${num(f.grip)}\n`
            + (hf ? `高さタイル: 保持 ${hf.cached} 枚  読込中 ${hf.loading}  待ち ${hf.queued}  読込済み ${hf.loaded}  失敗 ${hf.failed}  捨てた ${hf.evicted}\n` : "高さタイル: 地形なし\n")
            + `↑↓ 前後  ←→ 向き  Q/E 高さ  [ ] 速さ ${probe.speed.toFixed(0)} m/s  1～4 LOD  K 終了`;
    }

    // ------------------------------------------------------------------
    // 新しい移動体の操作 (J で入/切)。機体は 一輪 (GROUND)・ボード (HOVER)・車 (CAR = Vehicle4)、それぞれにバリエーション (VEHICLE_VARIANTS)
    //   キーは物理位置 (event.code) で判定する (日本語入力がオンでも動く。配列が違っても同じ位置)
    //   ↑ 加速  ↓ 弱い減速 (車はブレーキ・後退)  ←→ 旋回  A + ←→ 急旋回 (車はクイックターン)  S ブレーキ  D ブースト  W サイドブレーキ (車)
    //   1～8 機体 (MOVER_SLOTS の順)  9 / 0 前 / 次の機体 (パネルの「機体」でも選べる)  R 直前のチェックポイントへ  Backspace スタートから
    //   C 視点  P 一時停止  J 終了
    //   走り方: チェックポイント (500m ごと) とゴール。タイム・区間タイム・自己ベスト (ブラウザに保存)
    //   Ctrl / Command / Alt を押している間はゲームの入力にしない (ブラウザ・OS のショートカットを妨げない)
    // ------------------------------------------------------------------
    // キーの割り当て (パネルの「キー」で選ぶ。ブラウザに保存)。↑↓←→ はどちらも同じ
    //   space: Windows は Ctrl、Mac は Option で急旋回 (Mac の Ctrl+← → はデスクトップの切り替えに取られるため)。
    //   サイドブレーキは Z (Windows の Ctrl+W はタブが閉じて止められないため W は使わない)
    const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
    const KEY_LAYOUTS = {
        asd: { name: "A S D W", quick: ["KeyA"], brake: ["KeyS"], boost: ["KeyD"], hand: ["KeyW"], label: { quick: "A", brake: "S", boost: "D", hand: "W" } },
        space: { name: `Space Shift ${IS_MAC ? "Option" : "Ctrl"} Z`, brake: ["Space"], boost: ["ShiftLeft", "ShiftRight"], quick: IS_MAC ? ["AltLeft", "AltRight"] : ["ControlLeft", "ControlRight"], hand: ["KeyZ"],
            mod: true, label: { quick: IS_MAC ? "Option" : "Ctrl", brake: "Space", boost: "Shift", hand: "Z" } },
    };
    const MOVER_CODES = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];   // 走るのに使うキー (割り当てで後ろが変わる)
    let KEYS = KEY_LAYOUTS.asd;
    function setKeyLayout(id) {
        KEYS = KEY_LAYOUTS[id] || KEY_LAYOUTS.asd;
        MOVER_CODES.length = 4;
        MOVER_CODES.push(...KEYS.quick, ...KEYS.brake, ...KEYS.boost, ...KEYS.hand);
        try { localStorage.setItem("vvMoverKeys", KEYS === KEY_LAYOUTS.space ? "space" : "asd"); } catch (e) { /* 保存できない環境 */ }
        mover.keys.clear();
        const e = $("#vvKeys"); if (e) e.value = KEYS === KEY_LAYOUTS.space ? "space" : "asd";
        const h = $("#vvKeysRun"); if (h) h.innerHTML = keyHelpHtml();
    }
    // パネルの下の「走る」の説明 (割り当てに合わせる)
    function keyHelpHtml() {
        const L = KEYS.label;
        return `↑ 加速・↓ 減速 (車はブレーキ・後退)・←→ 旋回・<b>${L.quick}</b>+←→ 急旋回 (車はクイックターン)・<b>${L.brake}</b> ブレーキ・<b>${L.boost}</b> ブースト・<b>${L.hand}</b> サイドブレーキ (車)`;
    }
    // 修飾キー (Ctrl・Option) を押したままの ←→ も走る操作として受ける (割り当て space のとき)
    const moverModOk = (e) => !!KEYS.mod && !e.metaKey && MOVER_CODES.includes(e.code);
    const MOVER_CAMS = ["chase", "high", "cockpit"];
    const CAR_CAMS = ["chase", "lock", "high", "cockpit"];   // 車は「後方 (固定)」を足す
    // 再生のときだけ使える視点: ドローン (離れて追う)・前から (地面すれすれで機体を仰ぐ)・定点 (コースの脇から、通り過ぎるまで追う)
    const REPLAY_CAMS = ["chase", "high", "cockpit", "drone", "front", "side", "trackside", "rival"];
    const MOVER_CAM_NAMES = { lock: "後方 (固定)", chase: "追従", high: "上空", cockpit: "機体視点", drone: "ドローン", front: "前から", side: "横から", trackside: "定点", rival: "ライバルから" };
    // 再生だけの視点の値
    const REPLAY_CAM = {
        drone: { back: 14, up: 7, follow: 2.5, aim: 4 },         // 後ろ 14m (機体の追従の距離に足す)・上 7m。追いつく速さ 2.5 /s (ゆっくり)。機体の 4m 先を見る
        front: { ahead: 7, aheadTime: 0.12, low: 0.25, follow: 6 },   // 機体の前 7m (+ 速さ x 0.12 秒)、地面の 0.25m 上から機体を見上げる
        trackside: { ahead: 70, aheadTime: 1.5, side: 3.5, h: 1.8, pass: 25, far: 300, zoom: 7 },   // 前 70m (+ 速さ x 1.5 秒) の道の脇 3.5m・高さ 1.8m。25m 通り過ぎたら次へ。zoom = 機体を写す幅の目安 [m]
        side: { dist: 4.5, h: 0.9, lead: 1.0, follow: 7 },        // 横から: 機体の右 4.5m・上 0.9m を並んで走り、機体の 1m 先を見る
        rival: { up: 1.3, follow: 10 },                           // ライバルから: いちばん近いライバル・ゴーストの 1.3m 上から自分の機体を見る (GHOST.near より遠ければ追従)
    };
    // 2x2 分割 (再生中に V): 左上 = 今の視点、ほかの 3 つはこの順で今の視点と重ならないもの
    const SPLIT_CAMS = ["chase", "drone", "front", "trackside", "side", "high", "cockpit"];
    // 1～8 のキーで選ぶ機体 (VEHICLE_VARIANTS の id)。空いた所・無い id の所は VEHICLE_VARIANTS の順で埋める
    //   ほかの機体は 9 / 0 (前 / 次) とパネルの「機体」で選ぶ
    const MOVER_SLOTS = ["bike-std", "bike-drift", "board-std", "board-drift", "car-drift", "car-grip", "car-v3like", "car-lightFR"];
    const moverSlots = () => {
        const ids = MOVER_SLOTS.filter((id) => VEHICLE_PROFILES[id]);
        for (const V of VEHICLE_VARIANTS) { if (ids.length >= 8) break; if (!ids.includes(V.id) && VEHICLE_PROFILES[V.id]) ids.push(V.id); }
        return ids.slice(0, 8);
    };
    // 選べる機体か (車は Vehicle5.js と Havok が使えるときだけ)
    const carAvailable = () => useV4() && !!drive.car && !!drive.car.car;
    const vehicleUsable = (id) => !!VEHICLE_PROFILES[id] && (VEHICLE_PROFILES[id].mode !== "CAR" || carAvailable());
    // パネルの「機体」の一覧 (種類ごとにまとめる。1～8 のキーがあれば頭に付ける)
    function vehicleOptionsHtml() {
        const slots = moverSlots(), groups = {};
        for (const V of VEHICLE_VARIANTS) (groups[V.cls] = groups[V.cls] || []).push(V);
        return Object.keys(groups).map((cls) => `<optgroup label="${VEHICLE_CLASSES[cls].label}">` + groups[cls].map((V) => {
            const k = slots.indexOf(V.id), P = VEHICLE_PROFILES[V.id], off = P.mode === "CAR" && !useV4();
            return `<option value="${V.id}"${V.id === mover.vid ? " selected" : ""}${off ? " disabled" : ""}>${P.label}${k >= 0 ? ` [${k + 1}]` : ""}${off ? " (Vehicle4 が必要)" : ""}</option>`;
        }).join("") + "</optgroup>").join("");
    }
    function syncVehicleSelect() { const e = $("#vvVeh"); if (e && e.value !== mover.vid) e.value = mover.vid; }
    // パネルで機体を選んだ: 走っていれば乗り換え、運転モード (M) なら車のプリセット、どちらでもなければ その機体で走り始める
    function pickVehicle(id) {
        if (!VEHICLE_PROFILES[id]) return;
        if (mover.on) { selectMover(id); return; }
        mover.vid = id;
        setMover(true);
    }
    const mover = {
        on: false, vid: "board-std", core: null, skidPts: [], shaper: null, keys: new Set(), acc: 0, ready: true, paused: false,
        li: 0, prefetchTimer: 1e9, cam: "chase", camInit: false, respawns: 0, meshes: null, rails: null,
        prev: null, cur: null, bas: {},
        camPos: new BABYLON.Vector3(), camTarget: new BABYLON.Vector3(), camUp: new BABYLON.Vector3(0, 1, 0),
        vp: new BABYLON.Vector3(), vf: new BABYLON.Vector3(), vu: new BABYLON.Vector3(), tmp: new BABYLON.Vector3(), hq: { y: 0, level: -1, missing: true },
        msgEl: null, msgTimer: null, lastEvent: "", guideEl: null, guideText: "", crashes: 0, lastCrash: "",
        // 走り (チェックポイント・タイム)
        race: null, practice: false, lastSplit: null, splitTimer: 0, best: {}, raceEl: null, targetEl: null, cps: null, inset: null,
        // ゲームの形式 (MOVER_MODES)。invalid = 記録なしの理由 (機体を変えた など)。free* = フリーの走行時間・距離
        mode: (() => { try { const m = localStorage.getItem("vvMoverMode"); return MOVER_MODES.some((x) => x.id === m && x.ready && !x.auto) ? m : "ta"; } catch (e) { return "ta"; } })(),
        invalid: "", freeT: 0, freeDist: 0, freeStarted: false, traffic: null, driveHits: 0, hitCd: 0,
        split: false, rigs: null, splitLabels: null,
        ghost: null, ghostFrom: "", ghostMeshes: null,
        coms: [], countdown: 0, cdShown: 0, boostBan: false, raceHits: 0, raceHitCd: 0,   // レース (ライバル・スタートの数え・ブースト禁止・接触)   // ゴースト (今のゴーストの状態・どこから・形)
        // 録画と再生 (REPLAY_OPTIONS / ReplayTrack)
        rec: { on: false, auto: false, track: null, t: 0, k: 0, stopAt: Infinity },
        play: { on: false, track: null, t: 0, speed: 1, paused: false, smp: {}, curVid: null, saved: null, hint: -1, r: {}, endMsg: false, carWarned: false },
    };
    setKeyLayout((() => { try { return localStorage.getItem("vvMoverKeys"); } catch (e) { return null; } })());
    try { const a = localStorage.getItem("vvCarAssist"); if (a) drive.assist = a; } catch (e) { /* 保存できない環境 */ }   // 車のアシスト (パネルで選んだもの)
    mover.looks = (() => { try { return { bike: "classic", board: "classic", car: "classic", ...JSON.parse(localStorage.getItem("vvMoverLooks") || "{}") }; } catch (e) { return { bike: "classic", board: "classic", car: "classic" }; } })();

    scene.skipPointerMovePicking = true;   // マウスを動かすたびの当たり判定はしない (形をクリックで選ぶ操作は無い。地図は HTML の canvas)

    // 前 f・上 u から回転を作る (ローカル +z = 前、+y = 上、+x = 右)。
    //   BABYLON.Quaternion.FromLookDirectionLH はローカル +z を「前の逆」へ向けるので使わない
    const _qbR = new BABYLON.Vector3(), _qbU = new BABYLON.Vector3(), _qbM = new BABYLON.Matrix();
    function quatFromBasisLH(f, u, out) {
        BABYLON.Vector3.CrossToRef(u, f, _qbR); _qbR.normalize();       // 右 = 上 x 前 (左手系)
        BABYLON.Vector3.CrossToRef(f, _qbR, _qbU); _qbU.normalize();    // 上 = 前 x 右 (前と直交させる)
        BABYLON.Matrix.FromValuesToRef(_qbR.x, _qbR.y, _qbR.z, 0, _qbU.x, _qbU.y, _qbU.z, 0, f.x, f.y, f.z, 0, 0, 0, 0, 1, _qbM);
        BABYLON.Quaternion.FromRotationMatrixToRef(_qbM, out);
        return out;
    }
    const moverCam = new BABYLON.FreeCamera("moverCam", new BABYLON.Vector3(0, 100, -50), scene);
    moverCam.minZ = 0.3; moverCam.maxZ = 20000; moverCam.fov = 60 * DEG;
    moverCam.rotationQuaternion = new BABYLON.Quaternion();
    moverCam.updateUpVectorFromRotation = true;   // ロールをカメラの上方向に反映する

    function moverMat(name, c, e = 0.15, a = 1) {
        const m = new BABYLON.StandardMaterial(name, scene);
        m.diffuseColor = c; m.emissiveColor = c.scale(e); m.specularColor = new BABYLON.Color3(0.35, 0.35, 0.35); m.alpha = a;
        return m;
    }

    // 機体の形 (種類ごとに 1 つ。バリエーションは色だけ変える: bodyMats の色を差し替える)
    function moverMeshes() {
        if (mover.meshes) return mover.meshes;
        const mat = moverMat;
        // ---- ボード: サーフボード形 (進行方向に長い楕円を上下につぶした形)
        const P = VEHICLE_CLASSES.board.size;
        const board = new BABYLON.TransformNode("boardRoot", scene);
        board.rotationQuaternion = new BABYLON.Quaternion();
        const bmodel = new BABYLON.TransformNode("boardModel", scene);   // 形は size の寸法で作り、size.scale 倍に縮める
        bmodel.parent = board; bmodel.scaling.setAll(P.scale ?? 1);
        const boardBodyM = mat("boardBodyMat", new BABYLON.Color3(0.15, 0.75, 0.9));
        const deck = BABYLON.MeshBuilder.CreateSphere("boardDeck", { diameterX: P.width, diameterY: P.height, diameterZ: P.length, segments: 20 }, scene);
        deck.parent = bmodel; deck.material = boardBodyM;
        const stripe = BABYLON.MeshBuilder.CreateSphere("boardStripe", { diameterX: P.width * 0.22, diameterY: P.height * 1.08, diameterZ: P.length * 0.92, segments: 12 }, scene);
        stripe.parent = bmodel; stripe.material = mat("boardStripeMat", new BABYLON.Color3(0.95, 0.95, 0.98));
        const dome = BABYLON.MeshBuilder.CreateSphere("boardDome", { diameterX: 0.42, diameterY: 0.22, diameterZ: 0.7, segments: 12 }, scene);
        dome.parent = bmodel; dome.position.set(0, P.height * 0.42, P.length * 0.12); dome.material = mat("boardDomeMat", new BABYLON.Color3(0.08, 0.1, 0.16), 0.05);
        const glow = BABYLON.MeshBuilder.CreateDisc("boardGlow", { radius: 0.36, tessellation: 24 }, scene);
        glow.parent = bmodel; glow.rotation.x = -Math.PI / 2; glow.position.set(0, -P.height * 0.52, 0);
        const gm = mat("boardGlowMat", new BABYLON.Color3(0.4, 0.95, 1.0), 1.0); gm.disableLighting = true; gm.backFaceCulling = false; glow.material = gm;
        // ---- 一輪: 大きな車輪 1 つ + 車輪を包む車体 + 乗り手。原点 = 接地点 (傾きは接地点を中心に回る)。機体視点では表示しない
        const B = VEHICLE_CLASSES.bike.size, WR = B.wheelR;
        const bike = new BABYLON.TransformNode("bikeRoot", scene);
        bike.rotationQuaternion = new BABYLON.Quaternion();
        // 形は実寸 (車輪の半径 0.55m・全長 2m) で作り、size.scale 倍に縮める
        const model = new BABYLON.TransformNode("bikeModel", scene);
        model.parent = bike; model.scaling.setAll(B.scale);
        const bodyM = mat("bikeBody", new BABYLON.Color3(0.95, 0.72, 0.1)), darkM = mat("bikeDark", new BABYLON.Color3(0.12, 0.13, 0.15), 0.05);
        const tireM = mat("bikeTire", new BABYLON.Color3(0.05, 0.05, 0.06), 0.02), metalM = mat("bikeMetal", new BABYLON.Color3(0.75, 0.77, 0.8));
        const spin = new BABYLON.TransformNode("bikeWheelSpin", scene);
        spin.parent = model; spin.position.set(0, WR, 0);
        const tire = BABYLON.MeshBuilder.CreateTorus("bikeTire", { diameter: 2 * WR - 0.09, thickness: 0.18, tessellation: 40 }, scene);
        tire.parent = spin; tire.rotation.z = Math.PI / 2; tire.material = tireM;
        const rim = BABYLON.MeshBuilder.CreateCylinder("bikeRim", { diameter: 2 * WR - 0.22, height: 0.1, tessellation: 32 }, scene);
        rim.parent = spin; rim.rotation.z = Math.PI / 2; rim.material = metalM;
        for (let i = 0; i < 3; i++) {   // 回っているのが見えるように太いスポーク
            const sp = BABYLON.MeshBuilder.CreateBox("bikeSpoke" + i, { width: 0.13, height: 2 * WR - 0.25, depth: 0.07 }, scene);
            sp.parent = spin; sp.rotation.x = i * Math.PI / 3; sp.material = darkM;
        }
        const cowl = BABYLON.MeshBuilder.CreateSphere("bikeCowl", { diameterX: 0.55, diameterY: 0.5, diameterZ: 0.9, segments: 16 }, scene);
        cowl.parent = model; cowl.position.set(0, WR + 0.4, 0.55); cowl.material = bodyM;
        const tailM = BABYLON.MeshBuilder.CreateSphere("bikeTail", { diameterX: 0.45, diameterY: 0.35, diameterZ: 0.8, segments: 16 }, scene);
        tailM.parent = model; tailM.position.set(0, WR + 0.42, -0.6); tailM.material = bodyM;
        const fender = BABYLON.MeshBuilder.CreateBox("bikeFender", { width: 0.34, height: 0.08, depth: 1.3 }, scene);
        fender.parent = model; fender.position.set(0, 2 * WR + 0.05, 0); fender.material = bodyM;
        const seat = BABYLON.MeshBuilder.CreateBox("bikeSeat", { width: 0.32, height: 0.1, depth: 0.55 }, scene);
        seat.parent = model; seat.position.set(0, 2 * WR + 0.14, -0.2); seat.material = darkM;
        const shield = BABYLON.MeshBuilder.CreateBox("bikeShield", { width: 0.4, height: 0.3, depth: 0.03 }, scene);
        shield.parent = model; shield.position.set(0, WR + 0.72, 0.85); shield.rotation.x = -0.5; shield.material = mat("bikeShieldMat", new BABYLON.Color3(0.5, 0.7, 0.85), 0.2, 0.55);
        const lamp = BABYLON.MeshBuilder.CreateSphere("bikeLamp", { diameter: 0.14, segments: 8 }, scene);
        lamp.parent = model; lamp.position.set(0, WR + 0.42, 1.0); const lm = mat("bikeLampMat", new BABYLON.Color3(1, 0.97, 0.8), 1.0); lm.disableLighting = true; lamp.material = lm;
        const tailLamp = BABYLON.MeshBuilder.CreateBox("bikeTailLamp", { width: 0.18, height: 0.06, depth: 0.04 }, scene);
        tailLamp.parent = model; tailLamp.position.set(0, WR + 0.45, -1.0); const tm = mat("bikeTailLampMat", new BABYLON.Color3(1, 0.1, 0.08), 1.0); tm.disableLighting = true; tailLamp.material = tm;
        // 乗り手 (傾き・前傾が分かるように)
        const suitM = mat("bikeRider", new BABYLON.Color3(0.2, 0.32, 0.62)), helmM = mat("bikeHelmet", new BABYLON.Color3(0.95, 0.95, 0.97));
        const torso = BABYLON.MeshBuilder.CreateCapsule("bikeTorso", { radius: 0.17, height: 0.75, tessellation: 12 }, scene);
        torso.parent = model; torso.position.set(0, 2 * WR + 0.5, -0.05); torso.rotation.x = 0.55; torso.material = suitM;
        const head = BABYLON.MeshBuilder.CreateSphere("bikeHead", { diameter: 0.3, segments: 12 }, scene);
        head.parent = model; head.position.set(0, 2 * WR + 0.88, 0.2); head.material = helmM;
        [-1, 1].forEach((sd) => {
            const arm = BABYLON.MeshBuilder.CreateCapsule("bikeArm" + sd, { radius: 0.06, height: 0.6, tessellation: 8 }, scene);
            arm.parent = model; arm.position.set(sd * 0.21, 2 * WR + 0.45, 0.42); arm.rotation.x = -0.95; arm.material = suitM;   // 肩から前下のハンドルへ
            const leg = BABYLON.MeshBuilder.CreateCapsule("bikeLeg" + sd, { radius: 0.08, height: 0.65, tessellation: 8 }, scene);
            leg.parent = model; leg.position.set(sd * 0.24, 2 * WR - 0.02, 0.0); leg.rotation.x = -0.7; leg.material = suitM;
        });
        // 火花は粒 (SPARK_FX) で出す (前の黄色い球はやめた)
        // ---- 足元の影 (高さの手がかり)
        const shadow = BABYLON.MeshBuilder.CreateDisc("moverShadow", { radius: 0.75, tessellation: 24 }, scene);
        shadow.rotation.x = Math.PI / 2;
        const sm = mat("moverShadowMat", new BABYLON.Color3(0, 0, 0), 0, 0.35); sm.disableLighting = true; sm.backFaceCulling = false; sm.zOffset = -4; shadow.material = sm;
        for (const n of [board, bike]) for (const m of n.getChildMeshes()) m.isPickable = false;
        shadow.isPickable = false;
        board.setEnabled(false); bike.setEnabled(false); shadow.setEnabled(false);
        mover.meshes = { roots: { board, bike }, bodyMats: { board: boardBodyM, bike: bodyM }, shadow,
            looks: { board: { classic: { root: board, bodyMat: boardBodyM } }, bike: { classic: { root: bike, bodyMat: bodyM } } } };
        for (const cls of ["bike", "board"]) if (mover.looks[cls] !== "classic") useLook(cls, mover.looks[cls], true);
        return mover.meshes;
    }

    // ------------------------------------------------------------------
    // 形の種類 (look)。見た目だけで、動き・記録には関わらない。種類 (一輪・ボード) ごとに 1 つ選ぶ (M キー・パネルの「形」。ブラウザに保存)
    //   classic = 今までの形。mono = モノホイール (輪の中に球のキャノピー)、rear = 後ろキャノピー・2 トーン・下面のパッド
    //   使っていない形は作らない (初めて選んだときに作る)。ゴースト・ライバルは、作る時点の形を写す
    // ------------------------------------------------------------------
    const LOOKS = {
        bike: [["classic", "一輪バイク"], ["mono", "モノホイール"]],
        board: [["classic", "サーフボード"], ["rear", "後ろキャノピー・2 トーン"]],
        car: [["classic", "箱"], ["sport", "スポーツ"], ["rally", "ラリー"]],
    };
    const LOOK = {
        monoR: 0.95,            // モノホイールの輪の半径 [m] (形の寸法。表示は size.scale 倍)
        monoTilt: 2.2, monoTiltMax: 0.55,   // キャノピーの前後の傾き = 機体の前傾 x monoTilt (加速で後ろへ、減速で前へ)、上限 [rad]
        glowMin: 0.15,          // ボードの下面のパッドの光 (止まっているとき)。加速で強く
    };
    const lookName = (cls) => { const L = LOOKS[cls]; if (!L) return ""; const e = L.find((x) => x[0] === mover.looks[cls]) || L[0]; return e[1]; };
    // cls の形を look にする (quiet = 知らせを出さない)
    function useLook(cls, look, quiet) {
        if (cls === "car") {   // 車: 物理の車体 (Vehicle4) はそのまま、見た目の車体だけ差し替える
            if (!LOOKS.car.some((x) => x[0] === look)) return;
            mover.looks.car = look;
            try { localStorage.setItem("vvMoverLooks", JSON.stringify(mover.looks)); } catch (e) { /* 保存できない環境 */ }
            if (carAvailable() && drive.car) ensureCarLook(drive.car);
            if (!quiet) refreshLookCopies(cls);
            return;
        }
        const M = moverMeshes(), set = M.looks[cls];
        if (!set || !LOOKS[cls].some((x) => x[0] === look)) return;
        if (!set[look]) set[look] = cls === "bike" ? buildBikeMono() : buildBoardRear();
        const old = M.roots[cls], nw = set[look], was = old.isEnabled();
        if (old !== nw.root) { old.setEnabled(false); nw.root.setEnabled(was); }
        nw.bodyMat.diffuseColor = M.bodyMats[cls].diffuseColor.clone(); nw.bodyMat.emissiveColor = M.bodyMats[cls].emissiveColor.clone();
        M.roots[cls] = nw.root; M.bodyMats[cls] = nw.bodyMat;
        mover.looks[cls] = look;
        try { localStorage.setItem("vvMoverLooks", JSON.stringify(mover.looks)); } catch (e) { /* 保存できない環境 */ }
        if (!quiet) refreshLookCopies(cls);
    }
    // ゴースト・ライバルの形も作り直す
    function refreshLookCopies(cls) {
        if (mover.ghost) { hideGhost(); mover.ghost.vid = null; }
        if (mover.play.ghost) { hideGhost(); mover.play.ghost.vid = null; }
        for (const m of mover.coms || []) if (m.P.cls === cls) { disposeModel(m.model); m.model = vehicleModel(m.vid, { look: comLook(m.vid) }); m.model.root.setEnabled(!(m.wait > 0)); }
        for (const rv of mover.play.rivals || []) if (rv.vid && VEHICLE_PROFILES[rv.vid] && VEHICLE_PROFILES[rv.vid].cls === cls) { disposeModel(rv.model); rv.model = null; rv.vid = null; }
        if (mover.ghostMeshes) for (const k of Object.keys(mover.ghostMeshes)) if (k.startsWith(cls + ":")) { hideGhost(); disposeModel(mover.ghostMeshes[k]); delete mover.ghostMeshes[k]; }
        mover.camInit = false;
    }
    // 今の機体の種類の形を次へ (M)
    function nextLook() {
        const P = mover.core ? mover.core.P : null;
        if (!P || !LOOKS[P.cls]) return;
        const L = LOOKS[P.cls], i = L.findIndex((x) => x[0] === mover.looks[P.cls]);
        useLook(P.cls, L[(i + 1) % L.length][0]);
        moverMessage(`形: ${lookName(P.cls)}`, "#ffffff", 1200);
        syncLookButton();
    }
    function syncLookButton() { const b = $("#vvLook"); if (b) { const P = mover.core ? mover.core.P : VEHICLE_PROFILES[mover.vid]; b.textContent = P && LOOKS[P.cls] ? `形: ${lookName(P.cls)} (M)` : "形 (M)"; b.disabled = !(P && LOOKS[P.cls]); } }

    // ---- 車の形 (見た目の車体だけ。物理の車体 = Vehicle4 の箱はそのまま隠して、その子に付ける)
    //   寸法は Vehicle4 のプリセットの車体 (幅 W・高さ H・長さ L、中心が原点)。横から見た形 (前 z・上 y) を左右に押し出して作る
    //   sport = 低いくさび形・なだらかな屋根・後ろの羽根 / rally = 角ばったハッチバック・屋根のキャリアとライト・泥よけ
    const carLookMats = () => mover.carLookMats || (mover.carLookMats = (() => {
        const M = (name, c, e = 0, spec = 0.3) => {
            const m = new BABYLON.StandardMaterial(name, scene);
            m.diffuseColor = c; m.emissiveColor = c.scale(e); m.specularColor = new BABYLON.Color3(spec, spec, spec);
            return m;
        };
        const light = M("carLight", new BABYLON.Color3(1, 0.97, 0.85), 1), tail = M("carTail", new BABYLON.Color3(1, 0.12, 0.08), 1);
        light.disableLighting = true; tail.disableLighting = true;
        return { glass: M("carGlass", new BABYLON.Color3(0.07, 0.1, 0.15), 0.05, 0.9), dark: M("carDark", new BABYLON.Color3(0.1, 0.1, 0.11), 0.02, 0.1),
            white: M("carWhite", new BABYLON.Color3(0.92, 0.92, 0.94), 0.05), light, tail };
    })());
    // 横から見た形 pts ([z, y] の並び) を、幅 w で左右に押し出した角のある形
    const CAR_FLIP = false;   // 面の向き (表裏) を逆にする
    function extrudeProfile(name, pts, w, mat) {
        const n = pts.length, pos = [], idx = [];
        let cz = 0, cy = 0;
        for (const [z, y] of pts) { cz += z / n; cy += y / n; }
        const tri = (a, b, c) => (CAR_FLIP ? idx.push(a, c, b) : idx.push(a, b, c));
        for (const sx of [1, -1]) {   // 左右のふた (重心から扇形)
            const b = pos.length / 3;
            pos.push(sx * w / 2, cy, cz);
            for (const [z, y] of pts) pos.push(sx * w / 2, y, z);
            for (let i = 0; i < n; i++) { const a = b + 1 + i, c = b + 1 + (i + 1) % n; if (sx > 0) tri(b, a, c); else tri(b, c, a); }
        }
        for (let i = 0; i < n; i++) {   // 周り
            const [z0, y0] = pts[i], [z1, y1] = pts[(i + 1) % n], b = pos.length / 3;
            pos.push(w / 2, y0, z0, w / 2, y1, z1, -w / 2, y1, z1, -w / 2, y0, z0);
            tri(b + 1, b, b + 3); tri(b + 1, b + 3, b + 2);
        }
        const m = new BABYLON.Mesh(name, scene), vd = new BABYLON.VertexData(), nr = [];
        BABYLON.VertexData.ComputeNormals(pos, idx, nr);
        vd.positions = pos; vd.indices = idx; vd.normals = nr; vd.applyToMesh(m);
        m.convertToFlatShadedMesh();
        m.material = mat;
        return m;
    }
    function buildCarBody(look, D, bodyMat, oneMat) {
        const C = D.chassis, W = C.width, H = C.height, L = C.depth, Mt = carLookMats();
        const mt = (m) => oneMat || m;
        const root = new BABYLON.TransformNode("carLook_" + look, scene);
        const add = (m) => { m.parent = root; m.isPickable = false; return m; };
        const prof = (name, pts, w, mat) => add(extrudeProfile(name, pts.map(([z, y]) => [z * L, y * H]), w * W, mat));
        const box = (name, w, h, d, x, y, z, mat) => { const m = add(BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene)); m.position.set(x, y, z); m.material = mat; return m; };
        if (look === "sport") {
            prof("cbLower", [[0.52, -0.3], [0.53, 0.02], [0.4, 0.24], [0.12, 0.42], [-0.4, 0.44], [-0.52, 0.32], [-0.53, -0.1], [-0.5, -0.3]], 1.0, mt(bodyMat));
            prof("cbCabin", [[0.14, 0.38], [-0.06, 1.02], [-0.25, 1.06], [-0.47, 0.42]], 0.74, mt(Mt.glass));
            box("cbRoof", W * 0.62, H * 0.06, L * 0.17, 0, H * 1.05, -L * 0.155, mt(bodyMat));
            box("cbWing", W * 0.98, H * 0.06, L * 0.12, 0, H * 0.86, -L * 0.47, mt(bodyMat));
            for (const sx of [-1, 1]) {
                box("cbWingPost", W * 0.03, H * 0.42, L * 0.03, sx * W * 0.3, H * 0.63, -L * 0.46, mt(Mt.dark));
                box("cbHead", W * 0.24, H * 0.08, L * 0.02, sx * W * 0.3, H * 0.06, L * 0.525, mt(Mt.light));
                box("cbSkirt", W * 0.04, H * 0.14, L * 0.46, sx * W * 0.505, -H * 0.24, 0, mt(Mt.dark));
            }
            box("cbTail", W * 0.82, H * 0.07, L * 0.02, 0, H * 0.18, -L * 0.53, mt(Mt.tail));
            box("cbSplitter", W * 0.92, H * 0.04, L * 0.08, 0, -H * 0.32, L * 0.49, mt(Mt.dark));
            box("cbIntake", W * 0.5, H * 0.1, L * 0.02, 0, -H * 0.14, L * 0.53, mt(Mt.dark));
        } else {   // rally
            prof("cbLower", [[0.5, -0.32], [0.53, -0.05], [0.5, 0.32], [0.3, 0.44], [-0.47, 0.46], [-0.52, 0.32], [-0.53, -0.12], [-0.48, -0.32]], 1.0, mt(bodyMat));
            prof("cbCabin", [[0.29, 0.42], [0.1, 1.18], [-0.4, 1.2], [-0.49, 0.44]], 0.86, mt(Mt.glass));
            box("cbRoof", W * 0.82, H * 0.07, L * 0.5, 0, H * 1.21, -L * 0.15, mt(bodyMat));
            for (const z of [-0.02, -0.3]) box("cbRack", W * 0.9, H * 0.05, L * 0.03, 0, H * 1.33, L * z, mt(Mt.dark));
            box("cbLightBar", W * 0.62, H * 0.12, L * 0.04, 0, H * 1.34, L * 0.07, mt(Mt.dark));
            for (const x of [-0.22, -0.075, 0.075, 0.22]) {
                const l = add(BABYLON.MeshBuilder.CreateCylinder("cbRoofLamp", { diameter: H * 0.12, height: L * 0.02, tessellation: 12 }, scene));
                l.rotation.x = Math.PI / 2; l.position.set(W * x, H * 1.34, L * 0.095); l.material = mt(Mt.light);
            }
            box("cbScoop", W * 0.26, H * 0.09, L * 0.16, 0, H * 0.48, L * 0.2, mt(Mt.dark));
            for (const sx of [-1, 1]) {
                box("cbStripe", W * 0.02, H * 0.09, L * 0.72, sx * W * 0.505, H * 0.12, 0, mt(Mt.white));
                box("cbHead", W * 0.2, H * 0.12, L * 0.02, sx * W * 0.3, H * 0.12, L * 0.515, mt(Mt.light));
                box("cbTailL", W * 0.14, H * 0.12, L * 0.02, sx * W * 0.36, H * 0.2, -L * 0.53, mt(Mt.tail));
            }
            for (const w of D.wheels) {   // 車輪の上の張り出しと、後ろの車輪の泥よけ
                const sx = Math.sign(w.pos.x) || 1;
                box("cbFlare", W * 0.09, H * 0.07, w.radius * 2.5, w.pos.x + sx * W * 0.06, w.pos.y + w.radius * 0.95, w.pos.z, mt(Mt.dark));
                if (w.pos.z < 0) box("cbFlap", W * 0.13, H * 0.3, L * 0.012, w.pos.x, -H * 0.2, w.pos.z - w.radius * 1.25, mt(Mt.dark));
            }
        }
        return root;
    }
    const CAR_CLASSIC_ALPHA = 0.3;   // 箱の形の車体の透け具合
    // 運転する車 (Vehicle4) に今の形を付ける。プリセットを変えると車体が作り直されるので、そのたびに付け直す
    function ensureCarLook(a) {
        const car = a && a.car, want = mover.looks.car || "classic";
        if (!car) return;
        if (!a._lookPatched) {   // 車体を隠す・出す (機体視点) を、付けた形にも効かせる
            a._lookPatched = true;
            a.visual.setBodyVisible = (v) => {
                a._visible = v;
                const lb = a._lookFor === a.car ? a._lookBody : null;
                if (a.car) a.car.mesh.isVisible = v && !lb;
                if (lb) lb.setEnabled(v);
            };
        }
        // 車体の材質の透け具合: 箱の形は半透明 (車輪やサスペンションが見える)、ほかの形は不透明 (ユーザーの調整、手順18)。
        //   塗り直し (CarCore.paint) で不透明に戻るので、毎回ここで決め直す
        if (car.mesh.material) car.mesh.material.alpha = want === "classic" ? CAR_CLASSIC_ALPHA : 1;
        if (a._lookFor === car && a._lookName === want) return;
        if (a._lookBody) { a._lookBody.dispose(false, false); a._lookBody = null; }
        a._lookFor = car; a._lookName = want;
        if (want !== "classic") { a._lookBody = buildCarBody(want, carDims(a.preset), car.mesh.material); a._lookBody.parent = car.mesh; }
        a.visual.setBodyVisible(a._visible !== false);
    }

    // 一輪 mono: 大きな輪 (回る) の中に球のキャノピー。輪は機体の前傾を打ち消して立てたまま、キャノピーが輪の中で前後に傾く
    //   原点 = 接地点。upright (前傾を打ち消す) > spin (輪) / canopy (キャノピー、輪の中心で回る)
    function buildBikeMono() {
        const mat = moverMat, B = VEHICLE_CLASSES.bike.size, RM = LOOK.monoR;
        const root = new BABYLON.TransformNode("monoRoot", scene);
        root.rotationQuaternion = new BABYLON.Quaternion();
        const model = new BABYLON.TransformNode("monoModel", scene); model.parent = root; model.scaling.setAll(B.scale);
        const up = new BABYLON.TransformNode("monoMonoUpright", scene); up.parent = model;
        const bodyMat = mat("monoBody", new BABYLON.Color3(0.95, 0.72, 0.1));
        const tireM = mat("monoTire", new BABYLON.Color3(0.05, 0.05, 0.06), 0.02), metalM = mat("monoMetal", new BABYLON.Color3(0.75, 0.77, 0.8)), darkM = mat("monoDark", new BABYLON.Color3(0.12, 0.13, 0.15), 0.05);
        const spin = new BABYLON.TransformNode("monoWheelSpin", scene); spin.parent = up; spin.position.set(0, RM, 0);
        const tire = BABYLON.MeshBuilder.CreateTorus("monoTire", { diameter: 2 * RM - 0.12, thickness: 0.24, tessellation: 48 }, scene);
        tire.parent = spin; tire.rotation.z = Math.PI / 2; tire.material = tireM;
        const rim = BABYLON.MeshBuilder.CreateTorus("monoRim", { diameter: 2 * RM - 0.36, thickness: 0.07, tessellation: 40 }, scene);
        rim.parent = spin; rim.rotation.z = Math.PI / 2; rim.material = metalM;
        for (let i = 0; i < 6; i++) {   // 輪の溝 (回っているのが見えるように)
            const a = i * Math.PI / 3, t = BABYLON.MeshBuilder.CreateBox("monoTread" + i, { width: 0.3, height: 0.05, depth: 0.12 }, scene);
            t.parent = spin; t.position.set(0, Math.cos(a) * (RM - 0.02), Math.sin(a) * (RM - 0.02)); t.rotation.x = -a; t.material = darkM;
        }
        // キャノピー: 人・エンジンをまとめた 1 つの球。前に窓、下に重り、輪とつなぐ軸
        const canopy = new BABYLON.TransformNode("monoMonoCanopy", scene); canopy.parent = up; canopy.position.set(0, RM, 0);
        const ball = BABYLON.MeshBuilder.CreateSphere("monoBall", { diameter: 1.25, segments: 24 }, scene);
        ball.parent = canopy; ball.material = bodyMat;
        const visor = BABYLON.MeshBuilder.CreateSphere("monoVisor", { diameterX: 0.86, diameterY: 0.5, diameterZ: 0.5, segments: 16 }, scene);
        visor.parent = canopy; visor.position.set(0, 0.14, 0.42); visor.material = mat("monoVisorMat", new BABYLON.Color3(0.08, 0.12, 0.2), 0.1, 0.85);
        const pod = BABYLON.MeshBuilder.CreateCylinder("monoPod", { diameter: 0.5, height: 0.3, tessellation: 20 }, scene);
        pod.parent = canopy; pod.position.set(0, -0.6, -0.05); pod.material = darkM;
        const axle = BABYLON.MeshBuilder.CreateCylinder("monoAxle", { diameter: 0.12, height: 0.34, tessellation: 12 }, scene);
        axle.parent = canopy; axle.rotation.z = Math.PI / 2; axle.position.set(0, 0, 0); axle.material = metalM;
        for (const sd of [-1, 1]) {   // 左右の支え (球から輪の内側へ)
            const arm = BABYLON.MeshBuilder.CreateBox("monoArm" + sd, { width: 0.05, height: 0.08, depth: 2 * RM - 0.5 }, scene);
            arm.parent = canopy; arm.position.set(sd * 0.2, -0.05, 0); arm.material = metalM;
        }
        const lamp = BABYLON.MeshBuilder.CreateSphere("monoLamp", { diameter: 0.13, segments: 8 }, scene);
        lamp.parent = canopy; lamp.position.set(0, -0.15, 0.62); const lm = mat("monoLampMat", new BABYLON.Color3(1, 0.97, 0.8), 1.0); lm.disableLighting = true; lamp.material = lm;
        const tl = BABYLON.MeshBuilder.CreateBox("monoTailLamp", { width: 0.2, height: 0.06, depth: 0.04 }, scene);
        tl.parent = canopy; tl.position.set(0, 0.05, -0.63); const tm = mat("monoTailLampMat", new BABYLON.Color3(1, 0.1, 0.08), 1.0); tm.disableLighting = true; tl.material = tm;
        for (const m of root.getChildMeshes()) m.isPickable = false;
        root.setEnabled(false);
        return { root, bodyMat };
    }
    // ボード rear: 上面 = 機体の色・下面 = 暗い色の 2 トーン、キャノピーは後ろ寄り、下面に 3 行 2 列のパッド (加速で光る)
    function buildBoardRear() {
        const mat = moverMat, P = VEHICLE_CLASSES.board.size;
        const root = new BABYLON.TransformNode("boardRearRoot", scene);
        root.rotationQuaternion = new BABYLON.Quaternion();
        const model = new BABYLON.TransformNode("boardRearModel", scene); model.parent = root; model.scaling.setAll(P.scale ?? 1);
        const bodyMat = mat("boardRearBody", new BABYLON.Color3(0.15, 0.75, 0.9));
        const under = BABYLON.MeshBuilder.CreateSphere("boardRearUnder", { diameterX: P.width, diameterY: P.height, diameterZ: P.length, segments: 20 }, scene);
        under.parent = model; under.material = mat("boardRearUnderMat", new BABYLON.Color3(0.13, 0.14, 0.17), 0.05);
        // 上半分 (少しだけ大きくして下面と重ならないように)
        const top = BABYLON.MeshBuilder.CreateSphere("boardRearTop", { diameterX: P.width * 1.015, diameterY: P.height * 1.03, diameterZ: P.length * 1.01, segments: 20, slice: 0.5 }, scene);
        top.parent = model; top.material = bodyMat;
        const stripe = BABYLON.MeshBuilder.CreateSphere("boardRearStripe", { diameterX: P.width * 0.16, diameterY: P.height * 1.1, diameterZ: P.length * 0.7, segments: 12, slice: 0.5 }, scene);
        stripe.parent = model; stripe.position.z = P.length * 0.12; stripe.material = mat("boardRearStripeMat", new BABYLON.Color3(0.95, 0.95, 0.98));
        const dome = BABYLON.MeshBuilder.CreateSphere("boardRearDome", { diameterX: 0.46, diameterY: 0.26, diameterZ: 0.72, segments: 14 }, scene);
        dome.parent = model; dome.position.set(0, P.height * 0.45, -P.length * 0.26); dome.material = mat("boardRearDomeMat", new BABYLON.Color3(0.08, 0.1, 0.16), 0.05);
        // 下面のパッド 3 行 2 列 (台座 = 1 つのメッシュ、光 = 1 つのメッシュ。光は visibility で強さを変える)
        const bases = [], glows = [];
        for (const z of [-0.3, 0, 0.3]) for (const x of [-0.22, 0.22]) {
            const b = BABYLON.MeshBuilder.CreateCylinder("pb", { diameter: 0.24, height: 0.05, tessellation: 16 }, scene);
            b.position.set(x * P.width, -P.height * 0.42, z * P.length); bases.push(b);
            const g = BABYLON.MeshBuilder.CreateDisc("pg", { radius: 0.1, tessellation: 16 }, scene);
            g.rotation.x = -Math.PI / 2; g.position.set(x * P.width, -P.height * 0.42 - 0.03, z * P.length); glows.push(g);
        }
        const padBase = BABYLON.Mesh.MergeMeshes(bases, true, true); padBase.name = "boardRearPads"; padBase.parent = model; padBase.material = mat("boardRearPadMat", new BABYLON.Color3(0.35, 0.37, 0.4));
        const padGlow = BABYLON.Mesh.MergeMeshes(glows, true, true); padGlow.name = "boardRearPadGlow"; padGlow.parent = model;
        const gm = mat("boardRearGlowMat", new BABYLON.Color3(0.4, 0.95, 1.0), 1.0); gm.disableLighting = true; gm.backFaceCulling = false; padGlow.material = gm;
        padGlow.visibility = LOOK.glowMin;
        for (const m of root.getChildMeshes()) m.isPickable = false;
        root.setEnabled(false);
        return { root, bodyMat };
    }
    // ------------------------------------------------------------------
    // 火花 (一輪・ボード、プレイヤーだけ): 粒 (ParticleSystem・加算・細長く伸ばす)。粒は世界に残るので、走ると後ろへ流れる
    //   擦る  : 一輪が横 G の限界近く・滑っている間 (c.spark)。ボードが路面に触れたとき (contacts が増えた)
    //   壁    : ガードレール・コース外の壁に当たったとき (railHits / wallHits が増えた)。当たった側へ
    //   着地  : 空中から下向き landMinVy [m/s] より速く降りたとき。速いほど多く
    // ------------------------------------------------------------------
    const SPARK_FX = {
        max: 1500, life: [0.15, 0.5], size: [0.05, 0.13], power: [3, 9], gravity: 12,
        grindRate: 240,          // 擦っている間 [粒/秒] (速さ 20 m/s で。速いほど多く、最大 2 倍)
        boardTouch: 35,          // ボードが路面に触れた 1 回の粒
        hit: 70,                 // 壁に当たった 1 回の粒 (速さ 20 m/s で。速いほど多く)
        landMinVy: 2.5, land: 12, // 着地: (下向きの速さ - landMinVy) x land 粒
    };
    const _sp = { ps: null, pending: [], last: null, hits: 0, contacts: 0, acc: 0 };
    function sparkSystem() {
        if (_sp.ps) return _sp.ps;
        const tex = new BABYLON.DynamicTexture("vvSparkTex", { width: 32, height: 32 }, scene, false);
        const g = tex.getContext(), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,220,140,0.9)"); gr.addColorStop(1, "rgba(255,120,20,0)");
        g.fillStyle = gr; g.fillRect(0, 0, 32, 32); tex.update(); tex.hasAlpha = true;
        const F = SPARK_FX, ps = new BABYLON.ParticleSystem("vvSparks", F.max, scene);
        ps.particleTexture = tex; ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
        ps.billboardMode = BABYLON.ParticleSystem.BILLBOARDMODE_STRETCHED;
        ps.emitter = new BABYLON.Vector3(0, -1e4, 0); ps.minEmitBox = new BABYLON.Vector3(-0.05, 0, -0.05); ps.maxEmitBox = new BABYLON.Vector3(0.05, 0.05, 0.05);
        ps.color1 = new BABYLON.Color4(1, 0.92, 0.55, 1); ps.color2 = new BABYLON.Color4(1, 0.6, 0.18, 1); ps.colorDead = new BABYLON.Color4(0.6, 0.12, 0, 0);
        ps.minSize = F.size[0]; ps.maxSize = F.size[1]; ps.minLifeTime = F.life[0]; ps.maxLifeTime = F.life[1];
        ps.minEmitPower = F.power[0]; ps.maxEmitPower = F.power[1]; ps.gravity = new BABYLON.Vector3(0, -F.gravity, 0);
        ps.updateSpeed = 1 / 60; ps.emitRate = 0; ps.manualEmitCount = 0; ps.isLocal = false;
        ps.start();
        _sp.ps = ps;
        return ps;
    }
    // 物理の 1 刻みごと: 当たった・触れた・着地したを数えて、描くときに出す
    function sparkEvents(c, air0, vy0) {
        const hits = (c.railHits || 0) + (c.wallHits || 0), contacts = c.contacts || 0, F = SPARK_FX, sp = Math.abs(c.v);
        const lat = c.r && c.r.valid ? { x: c.r.lx * (c.r.d >= 0 ? 1 : -1), z: c.r.lz * (c.r.d >= 0 ? 1 : -1) } : { x: 0, z: 0 };
        if (hits > _sp.hits) _sp.pending.push({ n: F.hit * Math.min(Math.max(sp / 20, 0.4), 2), side: lat, kind: "hit" });
        if (contacts > _sp.contacts) _sp.pending.push({ n: F.boardTouch, side: null, kind: "touch" });
        if (air0 && !c.air && -vy0 > F.landMinVy) _sp.pending.push({ n: Math.min((-vy0 - F.landMinVy) * F.land, 150), side: null, kind: "land" });
        _sp.hits = hits; _sp.contacts = contacts;
    }
    // 描くたびに: 擦る粒 (続けて) と、たまった出来事の粒
    function sparkFrame(c, dt) {
        const F = SPARK_FX;
        if (mover.play.on || c.isCar) { _sp.pending.length = 0; return; }
        const grind = !!c.spark && c.P.mode === "GROUND";
        if (!grind && !_sp.pending.length) return;
        const ps = sparkSystem(), sx = Math.sin(c.chi ?? c.psi), sz = Math.cos(c.chi ?? c.psi), v = Math.abs(c.v);
        const p = mover.vp, gy = c.air ? p.y : Math.min(p.y, c.here ?? p.y) + 0.04;
        let n = 0, ox = 0, oz = 0, upk = 0.6, side = null;
        if (grind) {
            _sp.acc += F.grindRate * Math.min(Math.max(v / 20, 0.3), 2) * dt;
            n += Math.floor(_sp.acc); _sp.acc -= Math.floor(_sp.acc);
            const out = (c.roll > 0 ? -1 : 1);   // 傾いた側の反対 (外側) の路面に
            ox = sz * out * 0.12; oz = -sx * out * 0.12;
        }
        for (const e of _sp.pending) { n += Math.round(e.n); if (e.side) side = e.side; if (e.kind === "land") upk = 1.2; }
        _sp.pending.length = 0;
        if (n <= 0) return;
        ps.emitter.set(p.x + ox + (side ? side.x * 0.35 : 0), gy + (side ? 0.3 : 0), p.z + oz + (side ? side.z * 0.35 : 0));
        // 向き: 後ろ (進む向きと逆) と上へ。壁なら当たった側から跳ね返る向きも
        const bx = -sx * Math.min(v / 15, 1.5), bz = -sz * Math.min(v / 15, 1.5), hx = side ? -side.x : 0, hz = side ? -side.z : 0;
        ps.direction1.set(bx + hx - 0.8, upk * 0.3, bz + hz - 0.8);
        ps.direction2.set(bx + hx + 0.8, upk * 1.6, bz + hz + 0.8);
        ps.manualEmitCount = Math.min(n + (ps.manualEmitCount > 0 ? ps.manualEmitCount : 0), 400);
    }

    // 形の中の動く部品 (輪・キャノピー・パッドの光・火花)。形 (複製も) ごとに 1 回だけ探す
    const _rigs = new WeakMap();
    function lookRig(root) {
        let g = _rigs.get(root);
        if (!g) {
            const T = root.getChildTransformNodes(false), Ms = root.getChildMeshes(false), f = (L, re) => L.find((t) => re.test(t.name)) || null;
            g = { spin: f(T, /WheelSpin$/), spinK: 1, upright: f(T, /MonoUpright$/), canopy: f(T, /MonoCanopy$/), glow: f(Ms, /PadGlow$/) };
            if (g.upright) g.spinK = VEHICLE_CLASSES.bike.size.wheelR / LOOK.monoR;   // 輪が大きい分ゆっくり回す
            _rigs.set(root, g);
        }
        return g;
    }
    // ex = 録画の機体ごとの値 (一輪 = [車輪の角度, 前傾]、ボード = [パッドの光])
    function poseLook(g, ex) {
        if (g.spin) g.spin.rotation.x = (ex[0] || 0) * g.spinK;
        if (g.upright) { const p = ex[1] || 0; g.upright.rotation.x = -p; g.canopy.rotation.x = clamp(-p * LOOK.monoTilt, -LOOK.monoTiltMax, LOOK.monoTiltMax); }
        if (g.glow) g.glow.visibility = clamp(ex.length ? ex[0] : LOOK.glowMin, 0, 1);
    }
    // ボードのパッドの光の目標 (加速で強く)
    const glowTarget = (c) => clamp(0.2 + (c.aLong || 0) / 4, LOOK.glowMin, 1);

    // 画面下の案内 (逆走の警告など)
    function showGuide(text, color = "#ffffff") {
        mover.guideText = text;
        if (typeof document === "undefined") return;
        let el = mover.guideEl;
        if (!el) {
            if (!text) return;
            el = document.createElement("div");
            el.id = "vvMoverGuide";
            el.style.cssText = "position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:22;pointer-events:none;"
                + "font:bold 22px sans-serif;text-align:center;white-space:pre;padding:6px 14px;border-radius:8px;background:rgba(0,0,0,.45);"
                + "text-shadow:0 0 6px rgba(0,0,0,.9)";
            document.body.appendChild(el);
            mover.guideEl = el;
            scene.onDisposeObservable.add(() => el.remove());
        }
        el.style.display = text ? "block" : "none";
        if (text && (el.textContent !== text || el.style.color !== color)) { el.textContent = text; el.style.color = color; }
    }

    // ------------------------------------------------------------------
    // ドライブ: 先行車・対向車 (運転モード M のライバルの仕組み Rivals を使う)
    //   車はプレイヤーの前後の範囲 (後ろ behind m ～ 前 window m) だけを走らせ、範囲を外れた車は前の方へ置き直す (長いコースでも密度を保つ)
    //   一輪・ボードとの接触は、ここで簡単に跳ね返す (車 (Vehicle4) は Rivals の衝突をそのまま使う)
    // ------------------------------------------------------------------
    const DRIVE_TRAFFIC = {
        count: 30, maxCount: 50,          // 車の台数 (パネルの「ライバル」)。対向車ありなら 1/3 を対向車、2/3 を同じ向きに
        withOncoming: true,               // 対向車を出す (パネルの「対向車」)
        ahead: 20, oncoming: 10,          // 同じ向きの車・対向車の台数 (count と withOncoming から決める: setDriveTraffic)
        window: 2000, behind: 600,        // 車を走らせる範囲 (プレイヤーの前 2000m・後ろ 600m)。外れたら前へ置き直す
        minGap: 120,                      // 置き直すときは、プレイヤーの前 120m より先 (見えている所に急に出さない)
        collide: true, e: 0.2,            // 接触する / 跳ね返りの係数
        collR: { bike: 0.45, board: 0.7 },   // 一輪・ボードの当たりの半径 [m]
        roof: 1.6,                        // ボードがこの高さ (路面から) より上なら、車の上を通り抜ける
        speedMul: 0.75,                   // 一輪・ボードがぶつかったときの速さの倍率
    };
    // 先行車・対向車の形: 車体と屋根を 1 つ (車ごとの色)、窓と車輪を 1 つ (黒) にまとめ、車ごとにはインスタンスで描く
    //   運転モードの車 (makeCarMesh) は 1 台 7 個の形・3 つの材質。こちらは全部の車で 2 回の描画・2 つの材質
    let _trafficSrc = null;
    function trafficSource() {
        if (_trafficSrc && !_trafficSrc.body.isDisposed()) return _trafficSrc;
        const cg = RIVAL_CG, light = [], dark = [];
        const box = (L, w, h, d, x, y, z) => { const m = BABYLON.MeshBuilder.CreateBox("tcPart", { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); L.push(m); };
        box(light, 1.8, 0.5, 4.2, 0, 0, -cg);            // 車体
        box(light, 1.5, 0.5, 2.0, 0, 0.5, -0.2 - cg);    // 屋根
        box(dark, 1.52, 0.28, 1.5, 0, 0.55, -0.2 - cg);  // 窓
        for (const [x, z] of [[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]]) {   // 車輪 (回しても見た目は同じなので回さない)
            const w = BABYLON.MeshBuilder.CreateCylinder("tcPart", { diameter: 0.68, height: 0.26, tessellation: 14 }, scene);
            w.rotation.z = Math.PI / 2; w.position.set(x, -0.21, z - cg); dark.push(w);
        }
        const src = (L, name, col, spec) => {
            const m = BABYLON.Mesh.MergeMeshes(L, true, true);
            m.name = name;
            const mat = new BABYLON.StandardMaterial(name + "Mat", scene);
            mat.diffuseColor = col; mat.specularColor = new BABYLON.Color3(spec, spec, spec);
            m.material = mat; m.isPickable = false; m.isVisible = false;   // 元の形は描かない (インスタンスだけ描く)
            return m;
        };
        const body = src(light, "trafficBodySrc", new BABYLON.Color3(1, 1, 1), 0.3);
        body.registerInstancedBuffer("color", 4);   // 車ごとの色
        body.instancedBuffers.color = new BABYLON.Color4(1, 1, 1, 1);
        const parts = src(dark, "trafficDarkSrc", new BABYLON.Color3(0.07, 0.08, 0.1), 0.5);
        return (_trafficSrc = { body, parts });
    }
    function makeTrafficCar(name, col) {
        const S = trafficSource(), inst = S.body.createInstance(name), dk = S.parts.createInstance(name + "Dark");
        inst.instancedBuffers.color = new BABYLON.Color4(col[0], col[1], col[2], 1);
        inst.rotationQuaternion = new BABYLON.Quaternion();
        dk.parent = inst;
        inst.isPickable = false; dk.isPickable = false; inst.setEnabled(false);
        return { root: inst, wheels: [], parts: [inst, dk], setCg() {}, setBodyVisible(v) { inst.isVisible = v; dk.isVisible = v; }, dispose() { dk.dispose(); inst.dispose(); } };
    }
    class Traffic extends Rivals {
        constructor(C, O = DRIVE_TRAFFIC) { super(C); this.O = O; this.overtakes = 0; this.recycleT = 0; this.pinfo = { valid: false, s: 0, lat: 0, y: 0, vAlong: 0 }; }
        // 置く場所: プレイヤー (s0) の前 minGap ～ window m。同じ向きの車とは 30m 以上あける。開いたコースで場所が無ければ NaN
        pickS(dir, s0) {
            const C = this.C, O = this.O;
            for (let tr = 0; tr < 40; tr++) {
                let s = s0 + O.minGap + (O.window - O.minGap) * this.rand();
                if (C.closed) s = ((s % C.total) + C.total) % C.total;
                else if (s > C.total - 20) { s = s0 - O.minGap - (O.behind - O.minGap) * this.rand(); if (s < 20) continue; }
                if (this.list.every((q) => q.hidden || q.dir !== dir || Math.abs(sGap(C, q.s, s, 1)) > 30)) return s;
            }
            return NaN;
        }
        spawnAround(s0) {
            this.clear();
            const O = this.O, all = [];
            for (let i = 0; i < O.ahead; i++) all.push(1);
            for (let i = 0; i < O.oncoming; i++) all.push(-1);
            all.forEach((dir, k) => {
                const skill = 0.25 + 0.75 * this.rand(), col = RIVAL_COLORS[k % RIVAL_COLORS.length];
                const car = makeTrafficCar("traffic" + k, col);
                const r = { s: 0, dir, v: 0, lane: dir > 0 ? LANE : -LANE, skill, car, hidden: true, timer: 0, hit: 0, ahead: false,
                    vmax: 13 + 9 * skill, aLat: 3.2 + 2.0 * skill, aAcc: 2.0 + 1.0 * skill, aBrake: 3.5, aCrest: 0.5 };
                this.list.push(r);
                this.place(r, s0);
            });
            this.overtakes = 0;
        }
        place(r, s0) {
            const s = this.pickS(r.dir, s0);
            if (!Number.isFinite(s)) { r.hidden = true; r.timer = 1e9; r.car.root.setEnabled(false); return; }
            r.s = s; r.sPrev = s; r.v = 0.6 * r.vmax; r.hidden = false; r.timer = 0; r.ahead = false; r.car.root.setEnabled(this.visible !== false);
        }
        setVisible(on) { this.visible = on; for (const r of this.list) r.car.root.setEnabled(on && !r.hidden); }
        // 動きは物理の 1 刻みごと (1/120 秒)。描くときは前の刻みとの間を補間する (プレイヤー・レースのライバルと同じ)
        //   前は 2 刻みに 1 回動かして、補間せずに描いていたので、画面の刻みとずれてカクついていた
        step(dt, pinfo) { for (const r of this.list) r.sPrev = r.s; super.step(dt, pinfo); }
        render(dt) {
            const a = clamp(mover.acc / HSTEP, 0, 1), C = this.C, keep = [];
            for (const r of this.list) {
                keep.push(r.s);
                if (r.hidden || r.sPrev == null) continue;
                let ds = r.s - r.sPrev;
                if (C.closed && Math.abs(ds) > C.total / 2) ds -= Math.sign(ds) * C.total;
                if (Math.abs(ds) > 20) continue;                                  // 置き直した直後は補間しない
                let si = r.sPrev + ds * a;
                if (C.closed) si = ((si % C.total) + C.total) % C.total;
                r.s = si;
            }
            super.render(dt);
            this.list.forEach((r, i) => { r.s = keep[i]; });
        }
        // 範囲を外れた車・コースの端で消えた車を、前の方へ置き直す。同じ向きの車を抜いた数を数える
        manage(dt, s0) {
            const C = this.C, O = this.O;
            for (const r of this.list) {
                if (r.hidden) continue;
                const g = sGap(C, s0, r.s, 1);
                if (g > 2) r.ahead = true;
                else if (g < -2) { if (r.dir > 0 && r.ahead) this.overtakes++; r.ahead = false; }   // 前にいた車が 2m より後ろになった
            }
            this.recycleT += dt;
            if (this.recycleT < 0.25) return;
            this.recycleT = 0;
            for (const r of this.list) {
                const g = sGap(C, s0, r.s, 1);
                if (r.hidden || g < -O.behind || g > O.window + 300) this.place(r, s0);
            }
        }
    }
    // 一輪・ボードと車の接触: 円どうし。プレイヤーは押し出して跳ね返し、車は少し遅くなる
    const _to = {};
    function trafficCollide(c, T) {
        const O = T.O, Rp = O.collR[c.P.cls] ?? 0.6, C = T.C;
        let hit = false;
        for (const r of T.list) {
            if (r.hidden || Math.abs(sGap(C, r.s, c.r.s, 1)) > 12) continue;
            T.pose(r, _to);
            const above = c.y - _to.y;
            if (above > O.roof || above < -2) continue;
            // 車 = 前後に長いカプセル (中心線の線分 + 半径 CIRC_R)。プレイヤー = 円 (半径 Rp)
            const rl = Math.hypot(_to.fx, _to.fz) || 1, rfx = _to.fx / rl, rfz = _to.fz / rl;
            const a0 = -RIVAL_CG + CIRC[0], a1 = -RIVAL_CG + CIRC[CIRC.length - 1];
            const t = clamp((c.x - _to.x) * rfx + (c.z - _to.z) * rfz, a0, a1);
            const qx = _to.x + rfx * t, qz = _to.z + rfz * t, dx = c.x - qx, dz = c.z - qz, d = Math.hypot(dx, dz);
            const pen = Rp + CIRC_R - d;
            if (pen <= 0) continue;
            const side = (c.x - _to.x) * -rfz + (c.z - _to.z) * rfx >= 0 ? 1 : -1;   // 中心線の真上なら横へ出す
            const nx = d > 1e-3 ? dx / d : -rfz * side, nz = d > 1e-3 ? dz / d : rfx * side;
            c.x += nx * pen; c.z += nz * pen;
            let vx = Math.sin(c.chi) * c.v, vz = Math.cos(c.chi) * c.v;
            const vn = (vx - rfx * r.v) * nx + (vz - rfz * r.v) * nz;
            if (vn < 0) {
                vx -= (1 + O.e) * vn * nx; vz -= (1 + O.e) * vn * nz;
                const sp = Math.hypot(vx, vz) * O.speedMul;
                c.v = c.v < 0 ? -sp : sp;
                if (sp > 0.1) c.chi = wrapAngle(Math.atan2(vx, vz) + (c.v < 0 ? Math.PI : 0));
                if (c._alignAfterHit) c._alignAfterHit(25);
                r.v = Math.max(0, r.v * 0.8); r.hit = 1.0;
                hit = true;
            }
        }
        return hit;
    }
    // 1 刻みごと (moverFrame から)。車の動きも毎刻み (120 回/秒。50 台でも軽い)。置き直しの見回りは 2 刻みに 1 回
    function trafficStep(c) {
        const T = mover.traffic;
        if (!T) return;
        const I = T.pinfo, f = FND.road.frameAt(c.r.s, mover.tfr || (mover.tfr = {})), th = Math.atan2(f.tx, f.tz);
        I.valid = true; I.s = c.r.s; I.lat = c.r.d; I.y = c.y - c.r.roadY; I.vAlong = c.v * Math.cos(c.chi - th);
        T.pinfoS = I.s;
        mover.tk = (mover.tk || 0) + 1;
        T.step(HSTEP, I);
        if (mover.tk % 2 === 0) T.manage(HSTEP * 2, I.s);
        if (!DRIVE_TRAFFIC.collide) return;
        const before = T.hits;
        if (c.isCar) T.collide(c.adapter, DRIVE_TRAFFIC.e);
        else if (trafficCollide(c, T)) T.hits++;
        if (T.hits > before && mover.hitCd <= 0) { mover.driveHits++; mover.hitCd = 0.5; }
    }
    // パネルの「ライバル」「対向車」「衝突」(ドライブのときだけ出す)。走っている途中なら置き直す
    function setDriveTraffic(count, oncoming, collide) {
        const T = DRIVE_TRAFFIC;
        if (count != null) T.count = clamp(Math.round(count), 0, T.maxCount);
        if (oncoming != null) T.withOncoming = !!oncoming;
        if (collide != null) T.collide = !!collide;
        T.oncoming = T.withOncoming ? Math.round(T.count / 3) : 0;
        T.ahead = T.count - T.oncoming;
        if (mover.traffic && mover.core) { mover.traffic.spawnAround(mover.core.r.s); mover.traffic.setVisible(!mover.play.on); }
        syncPanelRows();
    }
    function clearTraffic() { if (mover.traffic) { mover.traffic.clear(); mover.traffic = null; } }

    // ------------------------------------------------------------------
    // ゴースト (形式「タイムアタック (ゴースト)」): 録画を半透明の機体で、自分のレースの時間に合わせて走らせる
    //   ゴーストにする録画: コース x 種類 (一輪・ボード・車) ごとのゴースト (ghostStore)。無ければ直前の録画 (同じ種類のとき)
    //   レースの時間が入っていない録画 (フリー・ドライブ) と、別のコースの録画は使わない
    //   ゴーストと一緒に走った録画には、ゴーストも入れる (再生でゴーストを出す・ゴーストからの視点)
    // ------------------------------------------------------------------
    const GHOST = { alpha: 0.35, emissive: 0.45, near: 80 };   // 半透明の度合い・明るさ、ゴーストからの視点を使う距離 [m]
    // 録画 T からゴーストの状態を作る (使えなければ null)
    function makeGhost(T) {
        if (!T || !T.length || !FND.road) return null;
        if (T.meta.courseId && (T.meta.worldId !== state.worldId || T.meta.courseId !== state.courseId)) return null;
        const t0 = T.raceStart();
        if (!Number.isFinite(t0)) return null;
        // チェックポイントを通った時のレースの時間 (区間ごとの差を出す)
        const R = FND.road, cps = new RaceRun(R, RACE_OPTIONS).cps, cpT = cps.map(() => NaN), r = {}, log = new ProgressLog(0.05);
        let hint = -1, k = 0;
        for (const f of T.frames) {
            if (f[10] < 0) continue;
            R.toRoad(f[2], f[3], f[4], hint, r, 60); hint = r.seg;
            log.add(f[10], r.s);
            while (k < cps.length && r.s >= cps[k]) { cpT[k] = f[10]; k++; }
        }
        return { track: T, t0, cpT, log, goal: cpT[cpT.length - 1], smp: {}, hint: -1, r: {}, s: 0, vid: null, pose: { x: 0, y: 0, z: 0 } };
    }
    // ---- 機体の形を、プレイヤーとは別にもう 1 つ作る (ゴースト・レースのライバル・再生のライバル)
    //   mat を渡すと全部その材質 (ゴーストの半透明)。渡さなければ車体の色だけ機体の色の材質にする
    //   車は Vehicle4 の寸法から箱と車輪で作る。録画の車輪の値が 12 個 (Vehicle4 の車) なら車体の中心が原点、
    //   それ以外 (ライバルの車 = 点のモデル) は接地点が原点 (車体を持ち上げ、車輪は回るだけ)
    let _vmN = 0;
    const _tireMat = () => mover.tireMat || (mover.tireMat = (() => { const m = new BABYLON.StandardMaterial("comTire", scene); m.diffuseColor = new BABYLON.Color3(0.06, 0.06, 0.07); m.specularColor = new BABYLON.Color3(0.1, 0.1, 0.1); return m; })());
    function vehicleModel(vid, opt = {}) {
        const P = VEHICLE_PROFILES[vid];
        if (!P) return null;
        const n = ++_vmN, g = { vid, cls: P.cls, car: P.mode === "CAR", spin: null, wheels: null, body: null, lift: 0, mats: [] };
        let bodyMat = opt.mat;
        if (!bodyMat) {
            const c = BABYLON.Color3.FromHexString(P.color || "#cccccc");
            bodyMat = new BABYLON.StandardMaterial("vmBody" + n, scene);
            bodyMat.diffuseColor = c; bodyMat.emissiveColor = c.scale(0.15); bodyMat.specularColor = new BABYLON.Color3(0.35, 0.35, 0.35);
            g.mats.push(bodyMat);
        }
        if (g.car) {
            const D = carDims(P.preset), root = new BABYLON.TransformNode("vmCar" + n, scene), look = opt.look || mover.looks.car;
            root.rotationQuaternion = new BABYLON.Quaternion();
            let body;
            if (look === "classic") {
                body = BABYLON.MeshBuilder.CreateBox("vmCarBody" + n, { width: D.chassis.width, height: D.chassis.height, depth: D.chassis.depth }, scene);
                body.material = bodyMat;
            } else body = buildCarBody(look, D, bodyMat, opt.mat);
            body.parent = root; g.body = body;
            g.lift = D.chassis.height / 2 + 0.3;
            g.wheels = D.wheels.map((w, i) => {
                const wm = BABYLON.MeshBuilder.CreateCylinder("vmCarWheel" + n + "_" + i, { height: 0.3, diameter: w.radius * 2, tessellation: 16 }, scene);
                wm.parent = root; wm.material = opt.mat || _tireMat(); wm.rotationQuaternion = new BABYLON.Quaternion();
                return { mesh: wm, pos: w.pos, radius: w.radius };
            });
            g.root = root;
        } else {
            const M = moverMeshes();
            g.root = M.roots[P.cls].clone("vm_" + P.cls + n, null, false);
            g.root.rotationQuaternion = g.root.rotationQuaternion || new BABYLON.Quaternion();
            for (const cm of g.root.getChildMeshes(false)) {
                if (opt.mat) cm.material = opt.mat; else if (cm.material === M.bodyMats[P.cls]) cm.material = bodyMat;
            }
            g.spin = g.root.getChildTransformNodes(false).find((t) => /bikeWheelSpin$/.test(t.name)) || null;
        }
        g.root.getChildMeshes(false).forEach((cm) => { cm.isPickable = false; });
        g.root.setEnabled(false);
        return g;
    }
    function disposeModel(g) { if (!g) return; g.root.dispose(false, false); g.mats.forEach((m) => m.dispose()); }
    // 形を置く: 位置 (x, y, z)・回転 q・録画の機体ごとの値 extra (一輪 = 車輪の角度 / 車 = 12 個 か 車輪の角度 1 つ)
    const _gw = new BABYLON.Quaternion(), _gw2 = new BABYLON.Quaternion(), _gUp = new BABYLON.Vector3(0, 1, 0), _gX = new BABYLON.Vector3(1, 0, 0);
    const _gZ = BABYLON.Quaternion.RotationAxis(new BABYLON.Vector3(0, 0, 1), Math.PI / 2);
    function poseModel(g, x, y, z, q, extra) {
        g.root.position.set(x, y, z);
        g.root.rotationQuaternion.copyFrom(q);
        if (!g.car) { poseLook(lookRig(g.root), extra); return; }
        if (!g.wheels) return;
        const full = extra.length >= 3 * g.wheels.length;   // Vehicle4 の車の録画
        g.body.position.y = full ? 0 : g.lift;
        g.wheels.forEach((w, i) => {
            if (full) {   // サスペンションの長さ・舵角・回転角
                const hd = extra[3 * i], st = extra[3 * i + 1], rot = extra[3 * i + 2];
                w.mesh.position.set(w.pos.x, w.pos.y - (hd - w.radius), w.pos.z);
                BABYLON.Quaternion.RotationAxisToRef(_gUp, st, _gw); BABYLON.Quaternion.RotationAxisToRef(_gX, rot, _gw2);
                _gw.multiplyToRef(_gw2, w.mesh.rotationQuaternion);
            } else {      // 接地点が原点: 車輪は地面に置いて回すだけ
                w.mesh.position.set(w.pos.x, w.radius, w.pos.z);
                BABYLON.Quaternion.RotationAxisToRef(_gX, extra[0] || 0, w.mesh.rotationQuaternion);
            }
            w.mesh.rotationQuaternion.multiplyInPlace(_gZ);
        });
    }

    // ゴーストの形 (種類ごと・車はプリセットごとに 1 つ作って使い回す)。半透明の 1 色
    function ghostMesh(vid) {
        const P = VEHICLE_PROFILES[vid];
        if (!P) return null;
        const key = P.mode === "CAR" ? "car:" + mover.looks.car + ":" + P.preset : P.cls + ":" + mover.looks[P.cls], cache = mover.ghostMeshes || (mover.ghostMeshes = {});
        let g = cache[key];
        if (!g) {
            const m = new BABYLON.StandardMaterial("ghostMat_" + key, scene);
            m.alpha = GHOST.alpha; m.specularColor = new BABYLON.Color3(0.2, 0.2, 0.2); m.backFaceCulling = false;
            g = vehicleModel(vid, { mat: m }); g.mat = m;
            cache[key] = g;
        }
        const c = BABYLON.Color3.FromHexString(P.color || "#ffffff");
        g.mat.diffuseColor = c; g.mat.emissiveColor = c.scale(GHOST.emissive);
        return g;
    }
    // 車の寸法 (Vehicle4 のプリセットから。無ければ既定の 1 x 0.4 x 2 m)
    function carDims(preset) {
        const V4 = Vehicle4, D = V4 && V4.DRIFT_CAR_DEFAULTS;
        let pre = V4 && V4.PRESETS ? V4.PRESETS[preset] : null;
        if (!pre && V4_EXTRA_PRESETS[preset]) pre = V4_EXTRA_PRESETS[preset].options(HSTEP);
        const chassis = { width: 1, height: 0.4, depth: 2, ...(D ? D.chassis : {}), ...(pre && pre.chassis || {}) };
        const wheel = { radius: 0.2, ...(D ? D.wheel : {}), ...(pre && pre.wheel || {}) };
        const layout = (pre && pre.wheels) || (D && D.wheels) || [
            { positionLocal: [0.49, 0, -0.7] }, { positionLocal: [-0.49, 0, -0.7] }, { positionLocal: [-0.49, 0, 0.75] }, { positionLocal: [0.49, 0, 0.75] }];
        return { chassis, wheels: layout.map((w) => { const p = w.positionLocal || [0, 0, 0]; return { pos: new BABYLON.Vector3(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z), radius: w.radius ?? wheel.radius }; }) };
    }
    function hideGhost() { if (mover.ghostMeshes) for (const k in mover.ghostMeshes) mover.ghostMeshes[k].root.setEnabled(false); }
    const _gq = new BABYLON.Quaternion();
    // レースの時間 raceT のゴーストを置く (G = makeGhost の結果)
    function ghostFrame(G, raceT) {
        if (!G) { hideGhost(); return; }
        const sm = G.track.sample(G.t0 + Math.max(raceT, 0), G.smp);
        if (!sm) return;
        if (sm.vid !== G.vid) { hideGhost(); G.vid = sm.vid; G.mesh = ghostMesh(sm.vid); if (G.mesh) G.mesh.root.setEnabled(true); }
        const g = G.mesh;
        if (!g) return;
        poseModel(g, sm.x, sm.y, sm.z, _gq.set(sm.qx, sm.qy, sm.qz, sm.qw), sm.extra);
        G.pose.x = sm.x; G.pose.y = sm.y; G.pose.z = sm.z;
        // 機体視点で重なるほど近いゴーストは隠す (前が見えなくなるので)。分割のときは出したまま
        const near = !mover.split && mover.cam === "cockpit" && Math.hypot(sm.x - mover.vp.x, sm.y - mover.vp.y, sm.z - mover.vp.z) < 5;
        if (g.root.isEnabled() === near) g.root.setEnabled(!near);
        const r = FND.road.toRoad(sm.x, sm.y, sm.z, G.hint, G.r, 60);
        G.hint = r.seg; G.s = r.s;
    }
    // ---- ゴーストの置き場: コース x 種類 (一輪・ボード・車) ごとに 1 つ
    //   ブラウザの IndexedDB (設定・インストール不要) に自動で保存し、次に開いたときに読み込む
    //   IndexedDB が使えない環境 (一部のプライベートブラウズなど) では、この画面の間だけ覚え、閉じる前に確かめる
    //   差し替え: 今のゴーストより速くゴールしたら自動で (機体を変えた「記録なし」の走りは除く)。パネルで入れ替え・書き出し・読み込み・削除
    const GHOST_DB = { name: "vvMoverGhosts", store: "ghosts", version: COURSE_SCAN.version };   // 版が上がったら前のゴーストは消す
    const ghostKey = (cls, worldId = state.worldId, courseId = state.courseId) => `${worldId}/${courseId}/${cls}`;
    const trackClass = (T) => { const v = T && T.vids[0]; return v ? (VEHICLE_PROFILES[v] ? VEHICLE_PROFILES[v].cls : v.split("-")[0]) : ""; };
    const GHOST_ORIGIN = { best: "自己ベスト", set: "録画から", file: "ファイル" };
    const ghostStore = {
        map: new Map(),   // key -> { key, track, goal, origin, saved }
        db: null, ok: null, opening: null,
        open() {
            if (this.opening) return this.opening;
            this.opening = new Promise((res) => {
                try {
                    if (typeof indexedDB === "undefined") { this.ok = false; res(false); return; }
                    const rq = indexedDB.open(GHOST_DB.name, GHOST_DB.version);
                    rq.onupgradeneeded = () => {
                        const db = rq.result;
                        if (db.objectStoreNames.contains(GHOST_DB.store)) db.deleteObjectStore(GHOST_DB.store);
                        db.createObjectStore(GHOST_DB.store, { keyPath: "key" });
                    };
                    rq.onsuccess = () => { this.db = rq.result; this.ok = true; this.loadAll().then(() => res(true)); };
                    rq.onerror = () => { this.ok = false; res(false); };
                } catch (e) { this.ok = false; res(false); }
            });
            return this.opening;
        },
        loadAll() {
            return new Promise((res) => {
                try {
                    const rq = this.db.transaction(GHOST_DB.store, "readonly").objectStore(GHOST_DB.store).getAll();
                    rq.onsuccess = () => {
                        for (const e of rq.result || []) {
                            if (this.map.has(e.key)) continue;   // この画面で先に作ったものを優先
                            try { this.map.set(e.key, { key: e.key, track: ReplayTrack.fromJSON(e.track), goal: e.goal ?? NaN, origin: e.origin || "best", saved: true }); } catch (x) { /* 壊れた記録は使わない */ }
                        }
                        res();
                    };
                    rq.onerror = () => res();
                } catch (e) { res(); }
            });
        },
        put(entry) {
            entry.saved = false;
            this.map.set(entry.key, entry);
            if (!this.ok) return;
            try {
                const tx = this.db.transaction(GHOST_DB.store, "readwrite");
                tx.objectStore(GHOST_DB.store).put({ key: entry.key, track: entry.track.toJSON(), goal: entry.goal, origin: entry.origin, savedAt: new Date().toISOString() });
                tx.oncomplete = () => { entry.saved = true; updateGhostPanel(); };
            } catch (e) { /* 保存できなかった: 画面の間だけ */ }
        },
        remove(key) {
            this.map.delete(key);
            if (this.ok) try { this.db.transaction(GHOST_DB.store, "readwrite").objectStore(GHOST_DB.store).delete(key); } catch (e) { /* 無視 */ }
        },
        get unsaved() { for (const e of this.map.values()) if (!e.saved) return true; return false; },
    };
    // 開いたら: 保存されていたゴーストを読み込み、ゴーストの形式でスタート前なら選び直す
    ghostStore.open().then(() => {
        updateGhostPanel();
        if (mover.on && mover.mode === "ghost" && !mover.play.on && !(mover.race && mover.race.started)) startRun();
    });
    // IndexedDB に保存できない環境: 保存していないゴーストがあれば、画面を閉じる前にブラウザが確かめる
    if (typeof window !== "undefined") {
        const onUnload = (e) => { if (ghostStore.ok === false && ghostStore.unsaved) { e.preventDefault(); e.returnValue = ""; } };
        window.addEventListener("beforeunload", onUnload);
        scene.onDisposeObservable.add(() => window.removeEventListener("beforeunload", onUnload));
    }
    // 録画 T を、その録画のコース x 種類のゴーストにする。origin = best / set / file
    function putGhost(T, origin, goal) {
        if (!T || !T.length || !Number.isFinite(T.raceStart())) return null;
        const w = T.meta.worldId || state.worldId, c = T.meta.courseId || state.courseId, cls = trackClass(T);
        if (!cls) return null;
        const tr = T.ghost ? T.withoutGhost() : T;
        if (!Number.isFinite(goal)) {   // ゴールのタイム: 今のコースの録画なら数え直す。別のコースは録画に書いてあれば
            const G = w === state.worldId && c === state.courseId ? makeGhost(tr) : null;
            goal = G ? G.goal : tr.meta.goal ?? NaN;
        }
        const e = { key: ghostKey(cls, w, c), track: tr, goal, origin };
        ghostStore.put(e);
        updateGhostPanel();
        return e;
    }
    // 今の機体の種類・今のコースのゴースト
    function currentGhostEntry() { return mover.core ? ghostStore.map.get(ghostKey(mover.core.P.cls)) || null : null; }
    // パネルの「今の録画をゴーストに」
    function recordToGhost() {
        const e = putGhost(mover.rec.track, "set");
        if (!e) { setStatus("この録画はゴーストにできません (タイムアタックで走った録画だけ)"); return; }
        const [w, c, cls] = e.key.split("/");
        setStatus(`ゴーストにしました: ${c} / ${VEHICLE_CLASSES[cls] ? VEHICLE_CLASSES[cls].label : cls}  ${Number.isFinite(e.goal) ? fmtTime(e.goal) : "ゴールなし"}`);
        if (mover.on && mover.mode === "ghost" && !mover.play.on) startRun();
    }
    // パネルの「ゴーストを今の録画に」(再生・書き出しできるように)
    function ghostToRecord() {
        const e = currentGhostEntry();
        if (!e) { setStatus("このコース・この種類のゴーストはありません"); return; }
        if (mover.play.on) stopReplay();
        if (mover.rec.on) mover.rec.on = false;
        mover.rec.track = e.track;
        updateRepButtons();
        setStatus(`ゴーストを今の録画にしました (${fmtTime(e.track.duration)})。L で再生・「書き出し」でファイルに`);
    }
    // ゴーストをファイルに書き出す / 読み込む
    function exportGhost() {
        const e = currentGhostEntry();
        if (!e) { setStatus("書き出せるゴーストがありません (このコース・この種類)"); return; }
        downloadTrack(e.track, "vvGhost");
    }
    async function importGhost(file) {
        const T = ReplayTrack.fromJSON(JSON.parse(await file.text()));
        const e = putGhost(T, "file");
        if (!e) throw new Error("この録画はゴーストにできません (タイムアタックで走った録画だけ)");
        const [w, c, cls] = e.key.split("/");
        setStatus(`ゴーストを読み込みました: ${c} / ${VEHICLE_CLASSES[cls] ? VEHICLE_CLASSES[cls].label : cls}  ${Number.isFinite(e.goal) ? fmtTime(e.goal) : "ゴールなし"}${w === state.worldId && c === state.courseId ? "" : " (別のコース用として保存)"}`);
        if (mover.on && mover.mode === "ghost" && !mover.play.on) startRun();
    }
    // パネルの「ベストレコードを削除」: 今のコース x 今の種類の 自己ベスト (その種類の全機体) とゴースト
    function deleteBestAndGhost() {
        if (!mover.core) return;
        const cls = mover.core.P.cls, label = VEHICLE_CLASSES[cls].label, pre = `${state.worldId}/${state.courseId}/`;
        const keys = Object.keys(mover.best).filter((k) => k.startsWith(pre) && (VEHICLE_PROFILES[k.slice(pre.length)] || {}).cls === cls);
        const has = keys.length || ghostStore.map.has(ghostKey(cls));
        if (!has) { setStatus(`このコースの ${label} の自己ベスト・ゴーストはありません`); return; }
        if (typeof confirm === "function" && !confirm(`このコース (${state.courseId}) の ${label} の自己ベスト ${keys.length} 件とゴーストを削除します。元に戻せません。よろしいですか？`)) return;
        for (const k of keys) delete mover.best[k];
        saveBest();
        ghostStore.remove(ghostKey(cls));
        updateGhostPanel();
        setStatus(`削除しました: ${state.courseId} / ${label} の自己ベストとゴースト`);
        if (mover.on && !mover.play.on && mover.race) startRun();
    }
    // パネルのゴーストの欄
    function updateGhostPanel() {
        const info = $("#vvGhostInfo"), del = $("#vvBestDel");
        if (del) del.style.display = mover.mode === "ghost" ? "" : "none";
        if (!info) return;
        const cls = mover.core ? mover.core.P.cls : (VEHICLE_PROFILES[mover.vid] || {}).cls, e = cls ? ghostStore.map.get(ghostKey(cls)) : null;
        const label = cls ? VEHICLE_CLASSES[cls].label : "-";
        info.textContent = `ゴースト (このコース・${label}): ` + (e ? `${Number.isFinite(e.goal) ? fmtTime(e.goal) : "ゴールなし"}  ${GHOST_ORIGIN[e.origin] || e.origin}  ${e.saved ? "保存済み" : ghostStore.ok === false ? "未保存 (ブラウザに保存できない環境)" : "保存中"}` : "なし (無ければ直前の走りを使う)");
    }

    // ------------------------------------------------------------------
    // レース (形式「レース」「レース (混合)」): スタートの並びにライバル (COM) を置き、数えてから一斉にスタート
    //   ライバルは RaceAI で走る点のモデル (MoverCore)。強さはプレイヤーの機体に合わせる (RACE_SETUP・comProfile)
    //   混合のレースでプレイヤーがボードのときはブースト禁止。順位は チェックポイントの数 → コースの位置 で決める
    // ------------------------------------------------------------------
    const COLL_R = { bike: 0.45, board: 0.7, car: 1.0 };   // 接触の半径 [m]
    // 曲がる強さ: 車は「曲がる速さの指示」の層の上限 (層が無い車・上級は実測に近い 7 m/s2)
    const playerALat = () => {
        const c = mover.core;
        if (c.P.mode !== "CAR") return c.P.aLatMax;
        const y = c.adapter && c.adapter.car && c.adapter.car.yawControl;
        return y && y.enabled ? y.aLat : 7;
    };
    function clearRaceField() {
        for (const m of mover.coms || []) disposeModel(m.model);
        mover.coms = []; mover.countdown = 0; mover.boostBan = false; mover.raceHits = 0;
    }
    // スタートの並び: 前から ライバル 0, 1, ... 、プレイヤーは最後。2 列 (左・右)
    function gridSlot(i, total) {
        const S = RACE_SETUP, rows = Math.ceil(total / 2), row = Math.floor(i / 2);
        return { s: 2 + (rows - 1 - row) * S.gridGap, d: (i % 2 ? -1 : 1) * S.gridSide };
    }
    // ---- ライバルの強さ: 機体ごとの性能 (最高速 top・加速 aAcc・ブーストの加速 aBoost・横加速度 aLat [m/s, m/s2])
    //   点のモデル (一輪・ボード) はその値。車は Vehicle5 のプリセット (+ 調整) から、縦の動き (駆動力・出力・抵抗) を数値で走らせて、
    //   最高速の 8 割に届く時間が同じになる一定の加速に直す。横は「曲がる速さの指示」の層の上限 (無ければ 0.85 g x μ)
    const _capCache = new Map();
    function carPerf(vid) {
        const P = VEHICLE_PROFILES[vid], V4 = Vehicle4;
        if (!P || P.mode !== "CAR" || !V4 || !V4.PRESETS) return null;
        const ext = V4_EXTRA_PRESETS[P.preset] || null, baseName = ext ? ext.base : V4.PRESETS[P.preset] ? P.preset : "drift";
        const D = V4.DRIFT_CAR_DEFAULTS || {}, pre = V4.PRESETS[baseName] || {}, ex = ext ? ext.options(HSTEP) : {};
        const o = { ...ex, ...v4TuneOptions(V4, baseName, ex, P.tune || null) };
        const val = (k) => o[k] ?? pre[k] ?? D[k];
        const eng = { ...(D.engine || {}), ...(pre.engine || {}), ...(o.engine || {}) };
        const tire = (k) => ({ ...(V4.TIRE_DEFAULTS || {}), ...(D[k] || {}), ...(pre[k] || {}), ...(o[k] || {}) });
        const tf = tire("tireFront"), tr = tire("tireRear");
        const m = val("mass") ?? 1000, cd = val("dragCoef") ?? 0.4, rr = val("rollingResistance") ?? 0.015, df = val("downforce") ?? 0;
        const split = val("driveSplit") ?? 0, tcs = val("tcsStraight") ?? 0.9, frac = split > 0.05 && split < 0.95 ? 1 : split >= 0.95 ? 0.5 : 0.55;
        const muL = ((tf.muLong ?? 1) + (tr.muLong ?? 1)) / 2, mu = ((tf.mu ?? 1) + (tr.mu ?? 1)) / 2;
        const pw = eng.power ?? 130000, fmax = eng.maxForce ?? 1e9, vl = eng.maxSpeed > 0 ? eng.maxSpeed : Infinity;
        const lim = (v) => (Number.isFinite(vl) ? Math.min(Math.max((1.012 * vl - v) / (0.016 * vl), 0), 1) : 1);   // Vehicle5 の速度リミッター
        const boostF = (v) => Math.min(m * P.boost.accel, P.boost.power / Math.max(v, 1));                            // D ブースト (リミッターは効かない)
        const force = (v, boost = false) => Math.min(fmax, pw / Math.max(v, 1), muL * tcs * frac * (m * 9.8 + df * v * v)) * lim(v) + (boost ? boostF(v) : 0) - cd * v * v - rr * (m * 9.8 + df * v * v);
        const topOf = (boost) => { let lo = 1, hi = 150; for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (force(mid, boost) > 0) lo = mid; else hi = mid; } return lo; };
        if (!(cd > 0) || topOf(false) > 120) return { top: 90, aAcc: Math.min(fmax / m, 7), aBoost: 1, aLat: 8 };   // 抵抗の無い車 (Vehicle3 風): 従来どおり 324 km/h とみなす
        const top = topOf(false), topB = topOf(true);
        let v = 0, t = 0;
        while (v < 0.8 * top && t < 120) { v += force(v) / m * 0.02; t += 0.02; }
        const aAcc = 1.0986 * top / Math.max(t, 1);   // 点のモデル: dv/dt = A - cd v^2 で 0.8 top まで atanh(0.8) top / A 秒
        const yc = P.tune && P.tune.yawControl;
        const aLat = yc && yc.aLat ? yc.aLat : 0.85 * 9.8 * mu;
        return { top, aAcc, aBoost: aAcc * ((topB / top) ** 2 - 1), aLat };
    }
    function capOf(vid) {
        if (_capCache.has(vid)) return _capCache.get(vid);
        const P = VEHICLE_PROFILES[vid];
        let c = P.mode === "CAR" ? carPerf(vid) : null;
        if (!c) {
            const B = P.mode === "CAR" ? comProfile(vid, 0, 0) : P;
            c = { top: topSpeedOf(B), aAcc: B.aAcc, aBoost: B.aBoost ?? 0, aLat: B.aLatMax };
        }
        c.pace = COM_PACE[vid] ?? 1;
        if (P.mode !== "CAR" || Vehicle4) _capCache.set(vid, c);
        return c;
    }
    // プレイヤーの性能 (ライバルの基準): 横は今のアシストの層の上限。機体の pace (滑らせて走る車は遅い) を掛ける
    function playerCap() {
        const c = mover.core, base = capOf(c.P.id), pace = base.pace;
        const aLat = (c.P.mode === "CAR" ? playerALat() : base.aLat) * pace;
        return { top: base.top, aAcc: base.aAcc * (1 - (1 - pace) / 2), aBoost: mover.boostBan ? 0 : base.aBoost, aLat };
    }
    // ライバル 1 台の強さを今の倍率 (skill・全体の adj) で入れ直す
    function setComStrength(m) {
        const k = m.skill * (mover.raceAdj || 1), B = m.base, P = m.core.P;
        P.aAcc = B.aAcc * (0.5 + 0.5 * k); P.aBoost = B.aBoost * (0.5 + 0.5 * k);
        const cap = B.top * k;
        P.cd = P.aAcc / (cap * cap); P.aLatMax = B.aLat * k;
        m.ai.vCap = cap * Math.sqrt(1 + P.aBoost / Math.max(P.aAcc, 0.1)) * 1.02;
    }
    // ライバルの機体の見た目: 車はスポーツ (オフロードの車はラリー)。プレイヤーの見た目の選択には合わせない
    const comLook = (vid) => (/offroad/.test(vid) ? "rally" : "sport");
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    function setupRaceField() {
        clearRaceField();
        const M = modeById(mover.mode), S = RACE_SETUP, R = FND.road, pc = mover.core.P.cls, pvid = mover.core.P.id, mix = !!M.mix;
        mover.boostBan = mix && pc === "board" && S.boostBanBoardInMix;
        // 強さの倍率: 同じ形式・同じ機体の前のレースで合わせた値から始める
        mover.raceAdjKey = mover.mode + ":" + pvid;
        mover.raceAdj = (mover.raceAdjMap || (mover.raceAdjMap = {}))[mover.raceAdjKey] ?? 1;
        const N = S.rivals, total = N + 1, me = playerCap(), mc = capOf(pvid);
        // 顔ぶれ: 混合は全部の機体からでたらめに。そうでなければ半分をプレイヤーと同じ機体、残りを同じ種類の別の機体 (なるべく重ならない)
        let vids = [];
        if (mix) for (let i = 0; i < N; i++) vids.push(VEHICLE_VARIANTS[Math.floor(Math.random() * VEHICLE_VARIANTS.length)].id);
        else {
            const others = shuffle(VEHICLE_VARIANTS.filter((V) => V.cls === pc && V.id !== pvid).map((V) => V.id));
            const nSame = others.length ? Math.round(N * S.sameShare) : N;
            for (let i = 0; i < nSame; i++) vids.push(pvid);
            for (let k = 0; vids.length < N; k++) vids.push(others[k % others.length]);
            shuffle(vids);
        }
        const ratio = (a, b) => Math.min(1 + S.spread, Math.max(1 - S.spread, a / b));
        for (let i = 0; i < N; i++) {
            const vid = vids[i], c = capOf(vid);
            // 基準はプレイヤー。混合は機体の差を出さない。同じ種類の別の機体は、性能の比を ±spread まで反映 (顔ぶれの個性)
            const r = mix ? { top: 1, aAcc: 1, aLat: 1 } : { top: ratio(c.top, mc.top), aAcc: ratio(c.aAcc * (1 - (1 - c.pace) / 2), mc.aAcc * (1 - (1 - mc.pace) / 2)), aLat: ratio(c.aLat * c.pace, mc.aLat * mc.pace) };
            const base = { top: me.top * r.top, aAcc: me.aAcc * r.aAcc, aBoost: me.aBoost * r.aAcc, aLat: me.aLat * r.aLat };
            const sk = S.skill[0] + (S.skill[1] - S.skill[0]) * Math.random();
            const P = comProfile(vid, base.top, base.aLat, { aAcc: base.aAcc, aBoost: base.aBoost }), core = new MoverCore(P), g = gridSlot(i, total);
            core.place(R, FND.ground, P.li ?? 0, g.s, g.d, 0);
            const race = new RaceRun(R, RACE_OPTIONS); race.reset(core.r.s);
            const model = vehicleModel(vid, { look: comLook(vid) });
            model.root.setEnabled(true);
            const m = { vid, P, core, race, ai: new RaceAI(core, R, { lane: g.d, boost: true }), sh: new IntentShaper(), model, wait: 0, crashes: 0, skill: sk, base, log: new ProgressLog() };
            setComStrength(m);
            m.prev = comSnap(core); m.cur = comSnap(core);
            mover.coms.push(m);
        }
        // プレイヤーは最後尾
        const g = gridSlot(N, total);
        placeMover(g.s, 0, g.d);
        mover.race.reset(mover.core.r.s);
        mover.countdown = S.countdown + 0.999;
        mover.cdShown = Math.ceil(mover.countdown);
        if (mover.rec.on) mover.rec.track.rivals = mover.coms.map(() => new ReplayTrack(mover.rec.track.meta));
        moverMessage(`${M.name}  ${total} 台${mover.boostBan ? "\nボードはブースト禁止" : ""}`, "#ffffff", 1200);
    }
    // チェックポイントでのタイム差で、ライバル全員の強さ (adj) を合わせる。プレイヤーがチェックポイント k を時間 t で通ったとき
    //   先に通ったライバルがいる: 一番前との差が adapt.behind 秒を超えたら下げる
    //   誰も通っていない: 一番前のライバルがここに来るまでの見込みの時間が adapt.lead 秒を超えたら上げる
    function raceAdapt(k, t) {
        const A = RACE_SETUP.adapt, coms = mover.coms || [];
        if (!coms.length) return;
        let front = Infinity, eta = Infinity;
        for (const m of coms) if (m.race.splits.length > k) front = Math.min(front, m.race.splits[k] - t);
        let ch = 0;
        if (Number.isFinite(front)) {
            if (front < -A.behind) ch = -Math.min(A.step * (1 + (-front - A.behind) / A.behind), A.stepMax);
        } else {
            const cp = mover.race.cps[k];
            for (const m of coms) if (!(m.wait > 0)) eta = Math.min(eta, Math.max(cp - m.core.r.s, 0) / Math.max(m.core.v, 5));
            if (Number.isFinite(eta) && eta > A.lead) ch = Math.min(A.step * (1 + (eta - A.lead) / A.lead), A.stepMax);
        }
        if (!ch) return;
        mover.raceAdj = clamp((mover.raceAdj || 1) + ch, A.min, A.max);
        mover.raceAdjMap[mover.raceAdjKey] = mover.raceAdj;
        coms.forEach(setComStrength);
    }
    // ライバルの描く姿勢のための値 (物理の 1 刻みの前後を覚えて、描くときに補間する)
    function comSnap(o, out = {}) {
        out.x = o.x; out.y = o.y; out.z = o.z; out.psi = o.psi; out.pitch = o.pitch; out.roll = o.roll; out.slope = o.slope || 0; out.wheelAng = o.wheelAng || 0;
        return out;
    }
    // 1 刻みごと: 数え・ライバル・接触
    function raceStep(c, dt) {
        if (!mover.coms || !mover.coms.length) return;
        if (mover.countdown > 0) {
            mover.countdown -= dt;
            const k = Math.ceil(mover.countdown);
            if (mover.countdown <= 0) {
                moverMessage("GO!", "#7dff9a", 900);
                mover.race.started = true; mover.race.time = 0;
                for (const m of mover.coms) m.race.started = true;
            } else if (k < mover.cdShown && k <= RACE_SETUP.countdown) { mover.cdShown = k; moverMessage(String(k), "#ffd34d", 800); }
        }
        const env = moverEnv(), go = mover.countdown <= 0;
        const all = mover.coms.map((m) => ({ s: m.core.r.s, d: m.core.r.d, v: m.core.v }));
        all.push({ s: c.r.s, d: c.r.d, v: c.v });
        mover.coms.forEach((m, i) => {
            const o = m.core;
            if (m.wait > 0) {   // 転落: 少し待って直前のチェックポイントから
                m.wait -= dt;
                if (m.wait <= 0) { o.place(FND.road, FND.ground, m.P.li ?? 0, Math.max(m.race.restS, m.race.lastCpS, 2), m.ai.lane, 0); m.race.prevS = o.r.s; comSnap(o, m.prev); comSnap(o, m.cur); }
                return;
            }
            let I;
            if (!go || m.race.finished) { I = m.ai.update(dt, null); I.pitch = 0; I.boost = 0; I.brake = 1; if (!go) I.steer = 0; }
            else I = m.ai.update(dt, all.filter((_, j) => j !== i));
            o.step(dt, m.sh.update(dt, I), env);
            const sp = m.prev; m.prev = m.cur; m.cur = comSnap(o, sp);
            m.race.update(o, dt);
            if (m.race.started && go) m.log.add(m.race.time, o.r.s);
            if (!go) { m.race.started = false; m.race.time = 0; }
            if (o.crash) { m.crashes++; m.wait = RACE_SETUP.respawnDelay; o.crash = null; }
        });
        raceCollide(c);
    }
    // プレイヤーとライバルの接触 (円どうし。同じ重さとして押し合い、跳ね返る)。車 (Vehicle4) はライバルだけ動かし、車には力積
    function raceCollide(c) {
        const Rp = COLL_R[c.P.cls] ?? 0.6, e = 0.3;
        mover.raceHitCd = Math.max((mover.raceHitCd || 0) - HSTEP, 0);
        for (const m of mover.coms) {
            const o = m.core;
            if (m.wait > 0 || Math.abs(o.r.s - c.r.s) > 8 || Math.abs(o.y - c.y) > 2) continue;
            const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz), min = Rp + (COLL_R[m.P.cls] ?? 0.6);
            if (d >= min) continue;
            const nx = d > 1e-3 ? dx / d : Math.cos(c.psi), nz = d > 1e-3 ? dz / d : -Math.sin(c.psi), pen = min - d;
            let pvx, pvz;
            if (c.isCar) { const lv = c.car.body.getLinearVelocity(); pvx = lv.x; pvz = lv.z; } else { pvx = Math.sin(c.chi) * c.v; pvz = Math.cos(c.chi) * c.v; }
            let ovx = Math.sin(o.chi) * o.v, ovz = Math.cos(o.chi) * o.v;
            const vn = (pvx - ovx) * nx + (pvz - ovz) * nz;
            if (c.isCar) {
                o.x -= nx * pen; o.z -= nz * pen;
                if (vn < 0) {
                    ovx += nx * (1 + e) * vn * 0.8; ovz += nz * (1 + e) * vn * 0.8;
                    const J = -(1 + e) * vn * c.adapter.P.mass * 0.2;
                    c.adapter.impulse({ x: c.x, y: c.y, z: c.z }, { x: nx * J, y: 0, z: nz * J });
                }
            } else {
                c.x += nx * pen / 2; c.z += nz * pen / 2; o.x -= nx * pen / 2; o.z -= nz * pen / 2;
                if (vn < 0) {
                    const j = -(1 + e) * vn / 2;
                    pvx += nx * j; pvz += nz * j; ovx -= nx * j; ovz -= nz * j;
                    setVel(c, pvx, pvz);
                }
            }
            if (vn < 0) { setVel(o, ovx, ovz); if (mover.raceHitCd <= 0) { mover.raceHits++; mover.raceHitCd = 0.5; } }
        }
    }
    function setVel(core, vx, vz) {
        const sp = Math.hypot(vx, vz);
        core.v = core.v < 0 ? -sp : sp;
        if (sp > 0.1) core.chi = wrapAngle(Math.atan2(vx, vz) + (core.v < 0 ? Math.PI : 0));
        if (core._alignAfterHit) core._alignAfterHit(25);
    }
    // 順位: ゴールした順 → チェックポイントの数 → コースの位置
    function raceStandings() {
        const prog = (race, s) => (race.finished ? 1e12 - race.time : race.next * 1e6 + s);
        const L = mover.coms.map((m) => ({ label: m.P.label, prog: prog(m.race, m.core.r.s), s: m.core.r.s, finished: m.race.finished, time: m.race.time, me: false, log: m.log, splits: m.race.splits }));
        L.push({ label: mover.core.P.label, prog: prog(mover.race, mover.core.r.s), s: mover.core.r.s, finished: mover.race.finished, time: mover.race.time, me: true, log: mover.plog, splits: mover.race.splits });
        L.sort((a, b) => b.prog - a.prog);
        return L;
    }
    // 毎フレーム: ライバルの形を置く
    const _cq = new BABYLON.Quaternion(), _cb = {}, _cf = new BABYLON.Vector3(), _cu = new BABYLON.Vector3(), _cex = [0, 0];
    function raceRender() {
        // 物理の刻み (1/120 秒) の間を補間して描く (プレイヤーと同じく最大 1 刻み遅れる)。補間しないと画面の刻みとずれてカクつく
        const a = clamp(mover.acc / HSTEP, 0, 1), L = (p, q) => p + (q - p) * a;
        for (const m of mover.coms || []) {
            const o = m.core, A = m.prev || comSnap(o), B = m.cur || A;
            const psi = A.psi + wrapAngle(B.psi - A.psi) * a, pitch = L(A.pitch, B.pitch), roll = L(A.roll, B.roll);
            const b = o.basis(psi, pitch + (o.P.mode === "GROUND" ? -Math.atan(L(A.slope, B.slope)) : 0), roll, _cb);
            quatFromBasisLH(_cf.set(b.fx, b.fy, b.fz), _cu.set(b.ux, b.uy, b.uz), _cq);
            if (o.P.mode === "GROUND") { _cex[0] = B.wheelAng; _cex[1] = pitch; }
            else { m.glow = (m.glow ?? LOOK.glowMin) + (glowTarget(o) - (m.glow ?? LOOK.glowMin)) * 0.15; _cex[0] = m.glow; _cex[1] = 0; }
            poseModel(m.model, L(A.x, B.x), L(A.y, B.y), L(A.z, B.z), _cq, o.P.mode === "GROUND" ? _cex : _cex.slice(0, 1));
            if (m.model.root.isEnabled() === m.wait > 0) m.model.root.setEnabled(!(m.wait > 0));
        }
    }
    function setRaceVisible(on) { for (const m of mover.coms || []) m.model.root.setEnabled(on); }

    // ------------------------------------------------------------------
    // 録画と再生 (設計書「リプレイ」)
    //   O: 録画の開始・停止 (始めると前の録画は消える)。タイムアタックはスタートから自動で録画し、ゴールの少し後で止める
    //   L: 再生の開始・終了。再生中は ←→ 5 秒戻る・進む / ↑↓ 速さ / P・Space 一時停止 / Backspace 最初から / C 視点 (再生だけの視点を含む) / V 2x2 分割
    //   H・N・I・U (パネル・地図・詳細・速度計の表示) は再生中も使える
    //   パネルの「書き出し」「読み込み」でファイル (JSON) にする
    // ------------------------------------------------------------------
    const _rq = new BABYLON.Quaternion(), _rb = {}, _rf = new BABYLON.Vector3(), _ru = new BABYLON.Vector3();
    function recStart(auto = false) {
        mover.rec = { on: true, auto, t: 0, k: 0, stopAt: Infinity,
            track: new ReplayTrack({ worldId: state.worldId, courseId: state.courseId, mode: mover.mode, created: new Date().toISOString() }) };
        if (!auto) moverMessage("● 録画を始めました (前の録画は消えます)", "#ff7b7b", 1500);
        updateRepButtons();
    }
    function recStop(why) {
        const R = mover.rec;
        if (!R.on) return;
        R.on = false;
        const T = R.track;
        moverMessage(why === "上限" ? `録画の上限 (${fmtTime(T.meta.maxSec)}) になったので、録画を止めました\nL で再生` : `録画を止めました (${fmtTime(T.duration)})\nL で再生`, "#ffd34d", 2600);
        updateRepButtons();
    }
    function toggleRecord() {
        if (mover.play.on || !mover.on) return;
        if (mover.rec.on) recStop("手動"); else recStart(false);
    }
    // 1 刻みごと。rate [コマ/秒] ごとに 1 コマ足す
    function recTick(c) {
        const R = mover.rec;
        if (!R.on) return;
        R.t += HSTEP;
        if (R.t >= R.stopAt) { recStop("ゴール"); return; }
        if (++R.k % Math.max(1, Math.round(1 / (HSTEP * R.track.meta.rate))) !== 0) return;
        const o = recPose(c), race = mover.race;
        if (!R.track.add(R.t, mover.vid, o.x, o.y, o.z, _rq, c.v, race && race.started ? race.time : -1, o.extra)) { recStop("上限"); return; }
        // レースのライバルも同じ時刻で
        const RV = R.track.rivals;
        if (RV && RV.length && mover.coms) mover.coms.forEach((m, i) => {
            if (!RV[i]) return;
            const p = recPose(m.core);
            RV[i].add(R.t, m.vid, p.x, p.y, p.z, _rq, m.core.v, m.race.started ? m.race.time : -1, p.extra);
        });
    }
    // 見た目の姿勢 (位置・回転 _rq) と、機体ごとの値
    function recPose(c) {
        const o = mover.recOut || (mover.recOut = { x: 0, y: 0, z: 0, extra: [] });
        o.extra.length = 0;
        if (c.isCar) {
            const m = c.car.mesh;
            o.x = m.position.x; o.y = m.position.y; o.z = m.position.z; _rq.copyFrom(m.rotationQuaternion);
            for (const w of c.car.wheels) o.extra.push(w.hitDistance, w.steering || 0, w.rotation || 0);
        } else {
            const slopeP = c.P.mode === "GROUND" ? -Math.atan(c.slope || 0) : 0;
            const b = c.basis(c.psi, c.pitch + slopeP, c.roll, _rb);
            quatFromBasisLH(_rf.set(b.fx, b.fy, b.fz), _ru.set(b.ux, b.uy, b.uz), _rq);
            o.x = c.x; o.y = c.y; o.z = c.z;
            if (c.P.mode === "GROUND") o.extra.push(c.wheelAng || 0, c.pitch || 0);   // 車輪の角度・前傾 (モノホイールのキャノピー)
            else o.extra.push(c._glow ?? LOOK.glowMin);                                // ボードのパッドの光
        }
        return o;
    }

    function toggleReplay() { if (mover.play.on) stopReplay(); else startReplay(); }
    function startReplay() {
        if (!mover.on) setMover(true);
        if (!mover.on) return;
        if (mover.rec.on) { mover.rec.on = false; updateRepButtons(); }   // 録画中なら止めて、それを再生する
        const T = mover.rec.track;
        if (!T || !T.length) { moverMessage("再生できる録画がありません (O で録画)", "#ff9d7b", 2000); return; }
        if (T.meta.courseId && (T.meta.worldId !== state.worldId || T.meta.courseId !== state.courseId)) {
            moverMessage(`別のコースの録画です (${T.meta.worldId} / ${T.meta.courseId})\nパネルの「読み込み」で読み込むとコースも切り替えます`, "#ff9d7b", 3000); return;
        }
        const c = mover.core, P = mover.play;
        let saved = null;
        if (c.isCar) {   // 今の車の姿勢と速度を覚えておく (再生の後に戻す)
            c.restore();
            const m = c.car.mesh, b = c.car.body;
            saved = { pos: m.position.clone(), rot: m.rotationQuaternion.clone(), lv: b.getLinearVelocity().clone(), av: b.getAngularVelocity().clone() };
        }
        Object.assign(P, { on: true, track: T, t: 0, speed: 1, paused: false, smp: {}, curVid: null, saved, hint: -1, r: {}, endMsg: false, carWarned: false, ghost: makeGhost(T.ghost) });
        hideGhost();
        T._i = 0;
        mover.keys.clear(); mover.camInit = false;
        if (mover.targetEl) mover.targetEl.style.display = "none";
        hideCps(); showGuide(""); showSlide(null);
        if (mover.traffic) mover.traffic.setVisible(false);   // 車の動きは録画していない
        setRaceVisible(false);
        P.rivals = (T.rivals || []).map((tr) => ({ track: tr, smp: {}, model: null, vid: null, pose: { x: 0, y: 0, z: 0 } }));
        moverMessage("▶ 再生", "#9fe8ff", 1000);
        updateRepButtons();
    }
    function stopReplay() {
        const P = mover.play;
        if (!P.on) return;
        P.on = false;
        const c = mover.core;
        hideReplayVehicles(); hideGhost(); P.ghost = null;
        if (mover.ghost) mover.ghost.vid = null;   // 自分のゴーストを出し直す
        if (c.isCar && carAvailable()) {   // 車種・姿勢・速度を戻す
            const a = c.adapter, sv = P.saved;
            if (a.presetKey !== c.P.id) a.setPreset(c.P.preset, c.P.tune, c.P.id);
            if (sv) { a._setPose(sv.pos, sv.rot); a.car.body.setLinearVelocity(sv.lv); a.car.body.setAngularVelocity(sv.av); }
            c.ip.reset = true; c.ip.applied = null;
        }
        applyLiveLook();
        if (mover.traffic) mover.traffic.setVisible(true);
        for (const rv of P.rivals || []) disposeModel(rv.model);
        P.rivals = [];
        setRaceVisible(true);
        if (mover.split) setSplit(false);
        if (!(mover.core && mover.core.isCar ? CAR_CAMS : MOVER_CAMS).includes(mover.cam)) mover.cam = "chase";   // 再生だけの視点から戻す
        if (mover.cps) mover.cps.frames.forEach((fr) => { fr.k = -1; });   // チェックポイントの門を出し直す
        mover.keys.clear(); mover.camInit = false; mover.acc = 0;
        moverMessage("再生を終わりました", "#ffffff", 1000);
        updateRepButtons();
    }
    function hideReplayVehicles() {
        const M = moverMeshes();
        for (const k in M.roots) M.roots[k].setEnabled(false);
        M.shadow.setEnabled(false);
        if (carAvailable()) drive.car.visual.root.setEnabled(false);
    }
    // 再生する機体が変わった: 形・色を切り替える
    function replayVehicle(vid) {
        const P = mover.play, prof = VEHICLE_PROFILES[vid], M = moverMeshes();
        P.curVid = vid;
        hideReplayVehicles();
        if (!prof) return;
        if (prof.mode === "CAR") {
            if (!carAvailable()) { if (!P.carWarned) { P.carWarned = true; moverMessage("車の録画は Vehicle5.js と Havok が無いと表示できません", "#ff9d7b", 2500); } return; }
            const a = drive.car;
            if (a.presetKey !== prof.id) a.setPreset(prof.preset, prof.tune, prof.id);
            CarCore.prototype.paint.call({ car: a.car, P: prof });
            a.visual.root.setEnabled(true);
        } else {
            M.roots[prof.cls].setEnabled(true); M.shadow.setEnabled(true);
            const bm = M.bodyMats[prof.cls];
            if (bm && prof.color) { const col = BABYLON.Color3.FromHexString(prof.color); bm.diffuseColor = col; bm.emissiveColor = col.scale(0.15); }
        }
    }
    const _pq = new BABYLON.Quaternion(), _pw = new BABYLON.Quaternion(), _pw2 = new BABYLON.Quaternion(), _pv = new BABYLON.Vector3(), _pUp = new BABYLON.Vector3(0, 1, 0);
    function replayFrame(dt) {
        const P = mover.play, T = P.track, M = moverMeshes();
        if (!P.paused) P.t = Math.min(P.t + Math.min(dt, 0.1) * P.speed, T.duration);
        const sm = T.sample(P.t, P.smp);
        if (!sm) return;
        if (sm.vid !== P.curVid) replayVehicle(sm.vid);
        const prof = VEHICLE_PROFILES[sm.vid] || mover.core.P, q = _pq.set(sm.qx, sm.qy, sm.qz, sm.qw);
        mover.vp.set(sm.x, sm.y, sm.z);
        mover.vf.set(0, 0, 1).applyRotationQuaternionInPlace(q);
        mover.vu.set(0, 1, 0).applyRotationQuaternionInPlace(q);
        const hide = !mover.split && mover.cam === "cockpit" && !!(prof.cam && prof.cam.hideInCockpit);   // 分割のときはカメラごとに隠す (setSplit)
        if (prof.mode === "CAR") {
            if (carAvailable() && drive.car.preset === prof.preset) {
                const car = drive.car.car, m = car.mesh, ex = sm.extra;
                m.position.copyFrom(mover.vp); m.rotationQuaternion.copyFrom(q); m.computeWorldMatrix(true);
                ensureCarLook(drive.car);
                if (drive.car._visible === hide) drive.car.visual.setBodyVisible(!hide);
                car.wheels.forEach((w, i) => {   // 車輪: 車体から見た位置 (サスペンション) と、舵角・回転角
                    const wm = car.wheelMeshes[i];
                    if (!wm || ex.length < 3 * (i + 1)) return;
                    const hd = ex[3 * i], st = ex[3 * i + 1], rot = ex[3 * i + 2];
                    _pv.copyFrom(w.suspensionAxisLocal).scaleInPlace(hd - w.radius).addInPlace(w.positionLocal).applyRotationQuaternionInPlace(q);
                    wm.position.copyFrom(mover.vp).addInPlace(_pv);
                    BABYLON.Quaternion.RotationAxisToRef(_pUp, st, _pw);
                    BABYLON.Quaternion.RotationAxisToRef(w.axleAxisLocal, rot, _pw2);
                    q.multiplyToRef(_pw, wm.rotationQuaternion); wm.rotationQuaternion.multiplyInPlace(_pw2);
                    if (car.wheelMeshRotation) wm.rotationQuaternion.multiplyInPlace(car.wheelMeshRotation);
                });
            }
        } else {
            const root = M.roots[prof.cls];
            if (root.isEnabled() === hide) root.setEnabled(!hide);
            root.position.copyFrom(mover.vp); root.rotationQuaternion.copyFrom(q);
            const lg = lookRig(root);
            poseLook(lg, sm.extra);
        }
        // 道路の位置 (地図・影・地形の読み込み)
        const r = FND.road.toRoad(sm.x, sm.y, sm.z, P.hint, P.r, 60);
        P.hint = r.seg; state.fly.s = r.s;
        if (state.terrain) state.terrain.pin = { x: sm.x, y: sm.y, z: sm.z };
        if (prof.mode !== "CAR") {
            let gy = FND.ground.refY(sm.x, sm.z, r, mover.li);
            if (!Number.isFinite(gy)) gy = r.roadY;
            const psi = Math.atan2(mover.vf.x, mover.vf.z), SH = prof.shadow || { w: 1.5, l: 1.5 }, hs = clamp(1.2 - (sm.y - gy) * 0.06, 0.5, 1.2) / 1.2;
            M.shadow.position.set(sm.x, gy + 0.06, sm.z); M.shadow.rotation.y = psi; M.shadow.scaling.set(SH.w / 1.5 * hs, SH.l / 1.5 * hs, 1);
        }
        moverCamera(dt, Math.atan2(mover.vf.x, mover.vf.z), prof, sm.v);
        ghostFrame(P.ghost, sm.raceT >= 0 ? sm.raceT : 0);   // 一緒に走ったゴースト
        for (const rv of P.rivals) {   // レースのライバル (録画と同じ時刻)
            const s2 = rv.track.sample(P.t, rv.smp);
            if (!s2) continue;
            if (s2.vid !== rv.vid) { disposeModel(rv.model); rv.vid = s2.vid; rv.model = vehicleModel(s2.vid, { look: comLook(s2.vid) }); if (rv.model) rv.model.root.setEnabled(true); }
            if (rv.model) poseModel(rv.model, s2.x, s2.y, s2.z, _gq.set(s2.qx, s2.qy, s2.qz, s2.qw), s2.extra);
            rv.pose.x = s2.x; rv.pose.y = s2.y; rv.pose.z = s2.z;
        }
        if (P.t >= T.duration && !P.endMsg) { P.endMsg = true; moverMessage("リプレイの終わり\nBackspace で最初から・L で戻る", "#ffd34d", 2600); }
    }
    // 再生している機体を出す・隠す (機体視点で隠す)
    function replayVehicleVisible(on) {
        const prof = VEHICLE_PROFILES[mover.play.curVid];
        if (!prof || !(prof.cam && prof.cam.hideInCockpit) && !on) return;
        if (prof.mode === "CAR") { if (carAvailable() && drive.car._visible !== on) drive.car.visual.setBodyVisible(on); }
        else { const root = moverMeshes().roots[prof.cls]; if (root.isEnabled() !== on) root.setEnabled(on); }
    }
    // 再生中のキー。true = 使った (ほかの操作はさせない)
    function replayKey(code) {
        const P = mover.play, T = P.track;
        switch (code) {
            case "ArrowLeft": P.t = Math.max(P.t - 5, 0); P.endMsg = false; return true;
            case "ArrowRight": P.t = Math.min(P.t + 5, T.duration); return true;
            case "ArrowUp": P.speed = Math.min(P.speed * 2, 4); return true;
            case "ArrowDown": P.speed = Math.max(P.speed / 2, 0.25); return true;
            case "KeyP": case "Space": P.paused = !P.paused; return true;
            case "Backspace": P.t = 0; P.endMsg = false; return true;
            case "KeyL": case "Escape": stopReplay(); return true;
            case "KeyV": setSplit(!mover.split); return true;   // 2x2 分割
            case "KeyC": case "KeyH": case "KeyN": case "KeyI": case "KeyU": return false;   // 視点・画面の表示 (パネル・地図・詳細・速度計) はいつもどおり
            default: return true;                     // 機体の切り替え・復帰などは再生中は効かない
        }
    }
    // パネルのボタンの文字
    function updateRepButtons() {
        const r = $("#vvRec"), p = $("#vvRepPlay");
        if (r) r.textContent = mover.rec.on ? "■ 録画を止める (O)" : "● 録画 (O)";
        if (p) p.textContent = mover.play.on ? "■ 再生をやめる (L)" : "▶ 再生 (L)";
    }
    // ファイルに書き出す (JSON)
    function exportReplay() {
        const T = mover.rec.track;
        if (!T || !T.length) { setStatus("書き出せる録画がありません (O で録画)"); return; }
        downloadTrack(T, "vvReplay");
    }
    function downloadTrack(T, prefix) {
        const txt = JSON.stringify(T.toJSON()), d = new Date(), pad = (n) => String(n).padStart(2, "0");
        const url = URL.createObjectURL(new Blob([txt], { type: "application/json" })), a = document.createElement("a");
        a.href = url;
        a.download = `${prefix}_${T.meta.courseId || "course"}_${trackClass(T) || "x"}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        setStatus(`書き出しました: ${a.download} (${fmtTime(T.duration)}、${(txt.length / 1e6).toFixed(1)} MB)`);
    }
    // ファイルから読み込む。別のコースの録画なら、そのコースを読み込む (同じ world が読み込み元にあるとき)
    async function importReplay(file) {
        const T = ReplayTrack.fromJSON(JSON.parse(await file.text())), m = T.meta;
        if (!T.length) throw new Error("リプレイにコマがありません");
        if (mover.play.on) stopReplay();
        if (m.worldId && m.courseId && (m.worldId !== state.worldId || m.courseId !== state.courseId)) {
            if (!(state.worlds || []).some((w) => w.id === m.worldId)) throw new Error(`この録画の world (${m.worldId}) が今のデータにありません。先にデータを読み込んでください`);
            if (m.worldId !== state.worldId) { const ws = $("#vvWorld"); if (ws) ws.value = m.worldId; await selectWorld(m.worldId); }
            if (m.courseId !== state.courseId) { const cs = $("#vvCourse"); if (cs) cs.value = m.courseId; await loadCourse(m.worldId, m.courseId); }
        }
        if (mover.rec.on) mover.rec.on = false;
        mover.rec.track = T;   // 録画だけ (ゴーストにするときはパネルの「今の録画をゴーストに」)
        updateRepButtons();
        setStatus(`リプレイを読み込みました (${fmtTime(T.duration)}、${T.vids.map((v) => (VEHICLE_PROFILES[v] || {}).label || v).join("・")})。L で再生`);
        if (mover.on) moverMessage("リプレイを読み込みました\nL で再生", "#9fe8ff", 2000);
    }
    // 速度計に出す機体名
    function moverLabel() {
        if (mover.play.on) { const P = VEHICLE_PROFILES[mover.play.smp.vid]; return `▶ ${P ? P.label : ""}`; }
        return mover.core.P.label;
    }

    // 滑っている間の表示 (速度計の下): 滑り角と続いた時間
    function showSlide(c) {
        if (typeof document === "undefined") return;
        const on = !!(c && c.sliding && mover.on);
        let el = mover.slideEl;
        if (!el) {
            if (!on) return;
            el = document.createElement("div");
            el.id = "vvSlide";
            el.style.cssText = "position:fixed;left:50%;top:164px;transform:translateX(-50%);z-index:21;pointer-events:none;"
                + "font:bold 18px monospace;color:#d7b8ff;white-space:pre;text-shadow:0 0 6px rgba(0,0,0,.9),0 1px 0 #000";
            document.body.appendChild(el);
            mover.slideEl = el;
            scene.onDisposeObservable.add(() => el.remove());
        }
        el.style.display = on ? "block" : "none";
        if (on) {
            const t = `滑り ${Math.abs(c.beta / DEG).toFixed(0).padStart(3)}°  ${c.slideTime.toFixed(1)} 秒`;
            if (el.textContent !== t) el.textContent = t;
        }
    }

    // ---- 滑った跡 (一輪 = タイヤの跡、ボード = 浮いた風が路面に残す跡)
    //   N 区間を使い回す (古い順に上書き)。life 秒で消える。gap [m] ごとに 1 区間
    const SKID = { N: 1200, life: 12, gap: 0.5, lift: 0.04,
        styles: { bike: { w: 0.14, c: [0.05, 0.05, 0.05, 0.8] }, board: { w: 0.8, c: [0.8, 0.92, 1.0, 0.3] }, car: { w: 0.16, c: [0.05, 0.05, 0.05, 0.75] } } };
    function skidMarks() {
        if (mover.skid) return mover.skid;
        const N = SKID.N, idx = new Uint32Array(N * 6);
        for (let i = 0; i < N; i++) idx.set([4 * i, 4 * i + 2, 4 * i + 1, 4 * i + 1, 4 * i + 2, 4 * i + 3], 6 * i);
        const S = { pos: new Float32Array(N * 12), col: new Float32Array(N * 16), a0: new Float32Array(N), born: new Float64Array(N).fill(-1e9),
            head: 0, last: [], clock: 0, fadeT: 0, dirty: false };
        const mesh = new BABYLON.Mesh("moverSkid", scene), vd = new BABYLON.VertexData();
        vd.positions = S.pos; vd.indices = idx; vd.colors = S.col; vd.applyToMesh(mesh, true);
        const m = new BABYLON.StandardMaterial("moverSkidMat", scene);
        m.disableLighting = true; m.diffuseColor = BABYLON.Color3.Black(); m.emissiveColor = BABYLON.Color3.White(); m.specularColor = BABYLON.Color3.Black();
        m.backFaceCulling = false; m.zOffset = -3;
        mesh.material = m; mesh.hasVertexAlpha = true; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;
        S.mesh = mesh;
        return (mover.skid = S);
    }
    function skidClear() {
        const S = mover.skid; if (!S) return;
        S.pos.fill(0); S.col.fill(0); S.a0.fill(0); S.born.fill(-1e9); S.head = 0; S.last = [];
        S.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind, S.pos); S.mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind, S.col);
    }
    // 跡をのばす。pts = 跡を付ける点 ({x, y, z} の配列。一輪・ボードは足元 1 つ、車は接地している後輪)。空なら跡を切る。chi = 進む向き
    function skidUpdate(dt, pts, chi, cls) {
        const S = skidMarks(); S.clock += dt;
        S.mesh.setEnabled(mover.on);
        if (S.last.length !== pts.length) S.last = pts.map(() => null);   // 点の数が変わった (車輪が浮いた・着いた): 切り直す
        const st = SKID.styles[cls] || SKID.styles.bike, hw = st.w / 2, dx = Math.sin(chi), dz = Math.cos(chi);
        let moved = false;
        pts.forEach((p, j) => {
            const x = p.x, y = p.y, z = p.z, last = S.last[j];
            const L = [x - dz * hw, y + SKID.lift, z + dx * hw], Rr = [x + dz * hw, y + SKID.lift, z - dx * hw];
            const d = last ? Math.hypot(x - last.x, z - last.z) : 0;
            if (!last || d > 6) { S.last[j] = { x, z, L, R: Rr }; return; }
            if (d < SKID.gap) return;
            const i = S.head, P = S.pos, C = S.col;
            P.set(last.L, 12 * i); P.set(last.R, 12 * i + 3); P.set(L, 12 * i + 6); P.set(Rr, 12 * i + 9);
            for (let k = 0; k < 4; k++) C.set(st.c, 16 * i + 4 * k);
            S.a0[i] = st.c[3]; S.born[i] = S.clock;
            S.head = (i + 1) % SKID.N; S.last[j] = { x, z, L, R: Rr };
            moved = S.dirty = true;
        });
        if (moved) S.mesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind, S.pos);
        // 古いほど薄く (0.1 秒ごと)
        S.fadeT += dt;
        if (S.fadeT > 0.1) {
            S.fadeT = 0;
            for (let i = 0; i < SKID.N; i++) {
                if (S.a0[i] <= 0) continue;
                const a = S.a0[i] * Math.max(0, 1 - (S.clock - S.born[i]) / SKID.life);
                for (let k = 0; k < 4; k++) S.col[16 * i + 4 * k + 3] = a;
                if (a <= 0) S.a0[i] = 0;
                S.dirty = true;
            }
        }
        if (S.dirty) { S.mesh.updateVerticesData(BABYLON.VertexBuffer.ColorKind, S.col); S.dirty = false; }
    }

    // 画面中央の短いメッセージ (チェックポイント・ゴール・転落など)
    function moverMessage(text, color = "#ffd34d", ms = 1800) {
        mover.lastEvent = text;
        if (typeof document === "undefined") return;
        let el = mover.msgEl;
        if (!el) {
            el = document.createElement("div");
            el.id = "vvMoverMsg";
            el.style.cssText = "position:fixed;left:50%;top:30%;transform:translate(-50%,-50%);z-index:22;pointer-events:none;"
                + "font:bold 32px sans-serif;text-align:center;white-space:pre;text-shadow:0 0 10px rgba(0,0,0,.85),0 2px 0 #000;display:none";
            document.body.appendChild(el);
            mover.msgEl = el;
            scene.onDisposeObservable.add(() => el.remove());
        }
        el.textContent = text; el.style.color = color; el.style.display = "block";
        clearTimeout(mover.msgTimer);
        mover.msgTimer = setTimeout(() => { el.style.display = "none"; }, ms);
    }

    const moverSnap = (c) => {
        c._glow = (c._glow ?? LOOK.glowMin) + (glowTarget(c) - (c._glow ?? LOOK.glowMin)) * 0.08;   // パッドの光 (なめらかに)
        return { x: c.x, y: c.y, z: c.z, psi: c.psi, roll: c.roll, pitch: c.pitch, here: c.here, slope: c.slope || 0, wheel: c.wheelAng || 0, glow: c._glow };
    };
    const moverEnv = () => ({ road: FND.road, ground: FND.ground, li: mover.li, rails: mover.rails });
    const isBike = () => mover.core && mover.core.P.mode === "GROUND";
    // ------------------------------------------------------------------
    // 車 (Vehicle4) を移動体と同じ窓口にそろえる (設計書「車の窓口」)
    //   物理は Vehicle4 (Havok)。運転モード (M) と同じ車 (drive.car = V4CarAdapter) を使い回し、プリセットだけ切り替える
    //   移動体と同じ参照 (x, y, z, psi, chi, v, r, tracker, crash, offroad, air, sliding, beta ...) と place / step を持つ
    //   キー: 矢印 運転 / A クイックターン / S ブレーキ / D ブースト (機首の向きへ押す力を足す) / W サイドブレーキ
    //   見た目は Vehicle4 の車体メッシュそのもの。描く前に直前の 2 刻みの間を補間して置き、次の刻みの前に物理の姿勢へ戻す
    // ------------------------------------------------------------------
    class CarCore {
        constructor(P) {
            this.P = P; this.isCar = true;
            this.adapter = drive.car;
            if (this.adapter.presetKey !== P.id) this.adapter.setPreset(P.preset, P.tune, P.id);
            this.paint(); ensureCarLook(this.adapter);
            this.r = { valid: false }; this.tracker = null; this.hint = -1;
            this.x = 0; this.y = 0; this.z = 0; this.psi = 0; this.chi = 0; this.v = 0; this.vy = 0;
            this.aLong = 0; this.aLat = 0; this.roll = 0; this.pitch = 0; this.beta = 0; this.latCap = NaN;
            this.sliding = false; this.slideTime = 0; this.slides = 0; this.boosting = false;
            this.here = 0; this.slope = 0; this.air = false; this.offroad = false; this.crash = null; this.flipT = 0; this.time = 0;
            this.gq = { y: 0, nx: 0, ny: 1, nz: 0 };
            const V3 = BABYLON.Vector3, Q = BABYLON.Quaternion;
            this.ip = { p0: new V3(), q0: new Q(), p1: new V3(), q1: new Q(), p: new V3(), q: new Q(), tp: new V3(), tq: new Q(),
                valid: false, reset: true, applied: null, wl: [], c0: new BABYLON.Matrix(), ci: new BABYLON.Matrix(), w: new BABYLON.Matrix(), one: V3.One(), ts: new V3() };
            this._F = new V3();
        }
        get car() { return this.adapter.car; }   // Vehicle4 の DriftCar (プリセットを変えると作り直される)
        // 機体の色 (車体のマテリアル)
        paint() {
            const m = this.car && this.car.mesh && this.car.mesh.material;
            if (m && this.P.color) { const c = BABYLON.Color3.FromHexString(this.P.color); m.diffuseColor = c; m.emissiveColor = c.scale(0.25); m.alpha = 1; }   // 運転モードの車は半透明。ここでは塗りつぶす
        }
        setVisible(on) { this.adapter.visual.root.setEnabled(on); }
        setBodyVisible(on) { if (this.car && this.adapter._visible !== on) this.adapter.visual.setBodyVisible(on); }

        // コースの s・横ずれ d に、コースの向きで置く (移動体と同じ)
        place(road, ground, li, s, d = 0, speed = 0) {
            const f = road.frameAt(s, {}), p = road.fromRoad(f.s, d, 0, {}), a = this.adapter;
            this.restore();
            a.place(p.x, p.y + (a.spawnHeight ?? 0.62), p.z, Math.atan2(f.tx, f.tz), speed);
            this.ip.reset = true;
            this.crash = null; this.flipT = 0; this.sliding = false; this.slideTime = 0; this.boosting = false;
            road.toRoad(p.x, p.y, p.z, f.seg, this.r, 5); this.hint = this.r.seg;
            this.tracker = new ProgressTracker(road); this.tracker.reset(this.r.s);
            this._sync(road, 0);
        }

        // 1 刻み。I = { pitch, steer, brake, boost, quick, hand } (キーの押下そのまま。入力の整形は Vehicle4 がする)
        step(dt, I, env) {
            const a = this.adapter, car = this.car, P = this.P;
            this.time += dt;
            // D ブースト: 機首の向きへ押す力。低速は質量 x accel、速いほど出力 power で頭打ち
            this.boosting = !!I.boost && car.nWheelsOnGround >= 2;
            if (this.boosting) {
                const B = P.boost, F = Math.min(a.P.mass * B.accel, B.power / Math.max(Math.abs(car.speed), 1)), fw = car.mesh.forward;
                car.body.applyForce(this._F.set(fw.x * F, fw.y * F, fw.z * F), car.body.getObjectCenterWorld());
            }
            const brk = I.brake > 0, hand = !!I.hand;
            a.step(dt, { keys: { up: I.pitch > 0, down: I.pitch < 0, left: I.steer < 0, right: I.steer > 0, brake: brk, handbrake: hand, quick: !!I.quick, space: brk, shift: hand } });
            this.capture();
            this._sync(env.road, dt);
            return this;
        }

        // 物理の状態 → 移動体と同じ参照
        _sync(road, dt) {
            const car = this.car, a = this.adapter, P = this.P, m = car.mesh, p = m.position, f = m.forward, u = m.up, rt = m.right;
            const lv = car.body.getLinearVelocity(), hs = Math.hypot(lv.x, lv.z);
            this.x = p.x; this.y = p.y; this.z = p.z; this.vy = lv.y;
            this.v = car.speed;                                   // 前後の速さ (後退で負)
            this.psi = Math.atan2(f.x, f.z);
            this.chi = hs > 1 ? wrapAngle(Math.atan2(lv.x, lv.z) + (this.v < 0 ? Math.PI : 0)) : this.psi;   // 進む向き (後退中は逆向きにして v の符号と合わせる)
            this.beta = hs > 3 ? wrapAngle(this.chi - this.psi) : 0;
            this.pitch = Math.asin(clamp(-f.y, -1, 1));            // 機首が下がる向きが正
            this.roll = Math.asin(clamp(-rt.y, -1, 1));            // 右へ傾く向きが正
            this.aLong = a.tel.aLong; this.aLat = a.tel.aLat;
            this.air = car.nWheelsOnGround === 0;
            const st = car.driveState, was = this.sliding;
            this.sliding = (st === "ENTRY" || st === "DRIFT" || st === "SPIN") && hs > P.slide.minSpeed;
            if (this.sliding && !was) { this.slides++; this.slideTime = 0; }
            if (this.sliding) this.slideTime += dt;
            const r = road.toRoad(p.x, p.y, p.z, this.hint, this.r, hs * dt + 30);
            this.hint = r.seg;
            this.offroad = Math.abs(r.d) > r.half + P.offroadMargin;
            const gq = a.ground ? a.ground.query(p.x, p.z, p.y - 0.5, this.gq) : null;
            this.here = gq && Number.isFinite(gq.y) ? gq.y : r.roadY;
            r.h = p.y - r.roadY;
            if (dt > 0) this.tracker.update(r.s, hs, dt);
            // 転倒 (上向きが小さいまま) / 落下 (地面よりずっと下・数値が壊れた)
            if (!this.crash && dt > 0) {
                const C = P.crash;
                this.flipT = u.y < C.upMin ? this.flipT + dt : 0;
                if (this.flipT > C.flipTime) this.crash = "転倒";
                else if (!Number.isFinite(p.y) || p.y < this.here - C.fallDepth) this.crash = "落下";
            }
        }

        // ---- 描画用の補間 (運転モードの ip と同じ考え方)
        restore() {   // 補間して置いた姿勢を物理の姿勢へ戻す。置いた後に位置が書き換わっていたら (place など) それを生かす
            const ip = this.ip, a = ip.applied; ip.applied = null;
            if (!a) return;
            const m = this.car && this.car.mesh;
            if (m !== a || !m.position.equals(ip.p) || !m.rotationQuaternion.equals(ip.q)) { ip.reset = true; return; }
            m.position.copyFrom(ip.p1); m.rotationQuaternion.copyFrom(ip.q1); m.computeWorldMatrix(true);
        }
        capture() {   // 1 刻み後の姿勢を覚える。ホイールは刻みの前の車体で置かれているので、車体から見た形で覚える
            const ip = this.ip, m = this.car.mesh;
            ip.p0.copyFrom(ip.p1); ip.q0.copyFrom(ip.q1);
            ip.p1.copyFrom(m.position); ip.q1.copyFrom(m.rotationQuaternion);
            BABYLON.Matrix.ComposeToRef(ip.one, ip.q0, ip.p0, ip.c0);
            ip.c0.invertToRef(ip.ci);
            this.car.wheelMeshes.forEach((w, i) => {
                if (!w) return;
                BABYLON.Matrix.ComposeToRef(ip.one, w.rotationQuaternion, w.position, ip.w);
                ip.w.multiplyToRef(ip.ci, ip.wl[i] || (ip.wl[i] = new BABYLON.Matrix()));
            });
        }
        // a = 刻みの間の割合 (0～1)。描く位置・前・上を vp / vf / vu に入れる
        applyVisual(a, vp, vf, vu) {
            const ip = this.ip, m = this.car.mesh;
            if (ip.reset || !ip.valid || BABYLON.Vector3.DistanceSquared(m.position, ip.p1) > 1e-8) {   // 瞬間移動した (置き直し・プリセットの変更など)
                ip.p0.copyFrom(m.position); ip.q0.copyFrom(m.rotationQuaternion); ip.p1.copyFrom(m.position); ip.q1.copyFrom(m.rotationQuaternion);
                ip.wl.length = 0; ip.reset = false; ip.valid = true;
            }
            BABYLON.Vector3.LerpToRef(ip.p0, ip.p1, a, ip.p);
            BABYLON.Quaternion.SlerpToRef(ip.q0, ip.q1, a, ip.q);
            m.position.copyFrom(ip.p); m.rotationQuaternion.copyFrom(ip.q); m.computeWorldMatrix(true); ip.applied = m;
            if (ip.wl.length) {
                BABYLON.Matrix.ComposeToRef(ip.one, ip.q, ip.p, ip.c0);
                this.car.wheelMeshes.forEach((w, i) => {
                    if (!w || !ip.wl[i]) return;
                    ip.wl[i].multiplyToRef(ip.c0, ip.w);
                    ip.w.decompose(ip.ts, w.rotationQuaternion, w.position);
                });
            }
            vp.copyFrom(ip.p);
            vf.set(0, 0, 1).applyRotationQuaternionInPlace(ip.q);
            vu.set(0, 1, 0).applyRotationQuaternionInPlace(ip.q);
        }
        // 滑った跡を付ける所: 接地している後輪の接地点
        skidPoints(out) {
            out.length = 0;
            for (const w of this.car.wheels) if (!w.isFront && w.inContact) out.push(w.hitPoint);
            return out;
        }
    }

    // ガードレールの有無 (コースを読み込むたびに作り直す)
    function updateRails() { mover.rails = state.guard && state.guard.runs ? new RailIndex(state.guard.runs) : null; }

    function resetSnaps() {
        mover.prev = mover.cur = moverSnap(mover.core);
        mover.acc = 0; mover.camInit = false; mover.prefetchTimer = 1e9;
        if (mover.shaper) mover.shaper.reset();
    }

    function placeMover(s, speed, d = 0) {
        mover.core.place(FND.road, FND.ground, mover.li, s, d, speed || 0);
        if (mover.race) mover.race.prevS = mover.core.r.s;   // 置き直しでチェックポイントを数えない
        resetSnaps();
    }

    // ---- 走り: スタートから。practice = 途中から (タイムは測らない)
    function startRace(practice = false, s = 2) {
        if (!FND.road) return;
        mover.race = new RaceRun(FND.road, RACE_OPTIONS);
        mover.practice = practice; mover.lastSplit = null;
        placeMover(practice ? s : 2, 0);
        mover.race.reset(mover.core.r.s);
        (mover.plog || (mover.plog = new ProgressLog())).reset();
        if (practice) {   // 途中から: 今より先のチェックポイントから数える
            while (mover.race.next < mover.race.cps.length - 1 && mover.race.cps[mover.race.next] <= mover.core.r.s) mover.race.next++;
            mover.race.lastCpS = mover.core.r.s;
        }
        mover.crashes = 0; mover.lastCrash = "";
        if (!practice) moverMessage("スタート", "#ffffff", 1200);
    }
    // 形式に合わせて、スタートから走り始める (J・Backspace・コースの変更・形式の変更)
    function startRun(s = 2) {
        if (!FND.road || !mover.core) return;
        courseScan(FND.road);   // つづら折りの近道・チェックポイントの下調べ (コースごとに 1 回)
        mover.invalid = ""; mover.freeT = 0; mover.freeDist = 0; mover.freeStarted = false; mover.driveHits = 0;
        clearTraffic(); clearRaceField();
        mover.ghost = null; hideGhost();
        if (mover.rec.on && mover.rec.auto) { mover.rec.on = false; updateRepButtons(); }   // 前の走りの自動の録画は、ここで止める (録画は残る)
        if (mover.mode === "free" || mover.mode === "drive") {
            mover.race = null; mover.practice = false; mover.lastSplit = null; hideCps(); showGuide("");
            placeMover(s, 0);
            mover.crashes = 0; mover.lastCrash = "";
            if (mover.mode === "drive") { mover.traffic = new Traffic(state.course); mover.traffic.spawnAround(mover.core.r.s); }
            moverMessage(mover.mode === "drive" ? `ドライブ (同じ向き ${DRIVE_TRAFFIC.ahead} 台${DRIVE_TRAFFIC.oncoming ? `・対向車 ${DRIVE_TRAFFIC.oncoming} 台` : ""})` : "フリー", "#ffffff", 1400);
            return;
        }
        // ゴースト: ゴーストにする録画 (無ければ直前の録画) から作る。新しい録画が直前の録画を消す前に
        mover.ghost = null;
        if (mover.mode === "ghost") {
            const e = currentGhostEntry();
            mover.ghost = e ? makeGhost(e.track) : null;
            mover.ghostFrom = e ? GHOST_ORIGIN[e.origin] || e.origin : "";
            if (!mover.ghost && trackClass(mover.rec.track) === mover.core.P.cls) { mover.ghost = makeGhost(mover.rec.track); mover.ghostFrom = "直前の走り"; }
        }
        updateGhostPanel();
        startRace(false);
        if (REPLAY_OPTIONS.autoStart) recStart(true);   // 1 回の走りを録画する (前の録画は消える)
        if (modeById(mover.mode).race) { setupRaceField(); updateGhostPanel(); return; }
        if (mover.mode === "ghost") {
            if (mover.ghost) { if (mover.rec.on) mover.rec.track.ghost = mover.ghost.track.ghost ? mover.ghost.track.withoutGhost() : mover.ghost.track; moverMessage(`スタート  ゴースト ${Number.isFinite(mover.ghost.goal) ? fmtTime(mover.ghost.goal) : ""} (${mover.ghostFrom})`, "#9fe8ff", 1500); }
            else moverMessage("ゴーストがありません\nタイムアタックで走るか、録画を読み込んでください", "#ff9d7b", 3000);
        }
    }
    function modeById(id) { return MOVER_MODES.find((m) => m.id === id); }
    // 形式を選ぶ。「自動運転」は機体から降りてカメラだけが進む。自動運転のときにほかの形式を選ぶと、その形式で走り出す
    function setMoverMode(id) {
        const M = modeById(id);
        if (!M || !M.ready) { moverMessage(`${M ? M.name : id} はまだ作っていません`, "#ff9d7b", 1800); syncModeSelect(); return; }
        if (M.auto) {
            if (mover.on) setMover(false);
            state.fly.playing = true;
            syncModeSelect(); syncPanelRows();
            setStatus(`自動運転 (${Math.round(state.fly.speed)} m/s)`);
            return;
        }
        mover.mode = id;
        try { localStorage.setItem("vvMoverMode", id); } catch (e) { /* 保存できない環境 */ }
        syncModeSelect(); updateGhostPanel(); syncPanelRows();
        if (!mover.on) { setMover(true); return; }
        if (!mover.play.on) { startRun(); if (id !== "free") moverMessage(M.name, "#ffffff", 1200); }
        setStatus(helpText());
    }
    function cycleMoverMode() {
        const ready = MOVER_MODES.filter((m) => m.ready), cur = mover.on ? mover.mode : "auto", i = ready.findIndex((m) => m.id === cur);
        setMoverMode(ready[(i + 1) % ready.length].id);
    }
    function modeOptionsHtml() {
        return MOVER_MODES.map((m) => `<option value="${m.id}"${m.id === mover.mode ? " selected" : ""}${m.ready ? "" : " disabled"}>${m.name}${m.ready ? "" : " (準備中)"}</option>`).join("");
    }
    function syncModeSelect() { const e = $("#vvGame"), v = mover.on ? mover.mode : "auto"; if (e && e.value !== v) e.value = v; }
    // パネルの行: 「速さ」は自動運転のときだけ、「ライバル」はドライブのときだけ出す
    function syncPanelRows() {
        const show = (ids, on) => ids.forEach((id) => { const e = $(id); if (e) e.style.display = on ? "" : "none"; });
        show(["#vvAutoL", "#vvAutoR"], !mover.on);
        show(["#vvDrvL", "#vvDrvR"], mover.on && mover.mode === "drive");
        show(["#vvAsL", "#vvAsR"], !!(mover.on && mover.core && mover.core.isCar));   // 車のアシスト (やさしい・ふつう・上級)
        const T = DRIVE_TRAFFIC, r = $("#vvRiv");
        if (r) { r.value = T.count; $("#vvRivV").textContent = T.count; $("#vvOnc").checked = T.withOncoming; $("#vvHit").checked = T.collide; }
    }

    // 自己ベスト: world / コース / 機体 ごとに { time, splits } をブラウザ (localStorage) に保存
    //   チェックポイントの置き方 (COURSE_SCAN.version) が変わると区間タイムを比べられないので、保存先を変える (前の記録は消す)
    const BEST_KEY = "vvMoverBest" + COURSE_SCAN.version;
    const bestKey = () => `${state.worldId}/${state.courseId}/${mover.vid}`;
    function loadBest() {
        try { mover.best = JSON.parse(localStorage.getItem(BEST_KEY) || "{}") || {}; localStorage.removeItem("vvMoverBest"); } catch (e) { mover.best = mover.best || {}; }
        // 以前の機体名の記録: ドローン・グライダーは消す、一輪 ("bike") は「一輪 標準」へ移す
        let changed = false;
        for (const k of Object.keys(mover.best)) {
            const kind = k.slice(k.lastIndexOf("/") + 1);
            if (kind === "drone" || kind === "glider") { delete mover.best[k]; changed = true; }
            else if (kind === "bike") { const nk = k.slice(0, k.lastIndexOf("/") + 1) + "bike-std"; if (!mover.best[nk]) mover.best[nk] = mover.best[k]; delete mover.best[k]; changed = true; }
        }
        if (changed) saveBest();
    }
    function saveBest() { try { localStorage.setItem(BEST_KEY, JSON.stringify(mover.best)); } catch (e) { /* 保存できない環境では、この画面の間だけ覚える */ } }
    const fmtTime = (t) => { if (!Number.isFinite(t)) return "-:--.--"; const m = Math.floor(t / 60), r = t - m * 60; return `${m}:${r < 10 ? "0" : ""}${r.toFixed(2)}`; };
    const fmtDelta = (d) => `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(2)}`;

    // チェックポイントを通過した (k = 番号。最後 = ゴール)
    function racePassed(k) {
        const R = mover.race, n = R.cps.length, t = R.splits[R.splits.length - 1], B = mover.best[bestKey()];
        if (mover.coms && mover.coms.length) {   // レース: 順位を出す (自己ベスト・ゴーストには使わない)
            const L = raceStandings(), pos = L.findIndex((e) => e.me) + 1;
            if (k === n - 1) {
                if (mover.rec.on && mover.rec.auto) mover.rec.stopAt = mover.rec.t + REPLAY_OPTIONS.stopAfterGoal;
                mover.raceResult = { pos, total: L.length, time: t };
                moverMessage(`GOAL  ${pos} 位 / ${L.length}  ${fmtTime(t)}\nBackspace でもう一度`, pos === 1 ? "#ffd34d" : "#ffffff", 6000);
            } else {
                raceAdapt(k, t);
                // このチェックポイントを自分の直前に通った相手との差
                let fr = null;
                for (const e of L) if (!e.me && e.splits && e.splits.length > k && e.splits[k] <= t && (!fr || e.splits[k] > fr.splits[k])) fr = e;
                moverMessage(`CP ${k + 1} / ${n - 1}  ${fmtTime(t)}  ${pos} 位${fr ? `\n前 ${fr.label} と ${(t - fr.splits[k]).toFixed(2)} 秒` : ""}`, "#ffffff", 1800);
            }
            return;
        }
        const bs = B && !mover.practice && !mover.invalid ? B.splits[k] : NaN, d = Number.isFinite(bs) ? t - bs : NaN;
        mover.lastSplit = { k, t, d }; mover.splitTimer = 3;
        if (k === n - 1) {
            if (mover.rec.on && mover.rec.auto) mover.rec.stopAt = mover.rec.t + REPLAY_OPTIONS.stopAfterGoal;   // ゴールの少し後で録画を止める
            if (mover.practice || mover.invalid) { moverMessage(`ゴール (記録なし: ${mover.invalid || "練習"})  ${fmtTime(t)}\nBackspace でもう一度`, "#ffd34d", 4000); return; }
            const newBest = !B || t < B.time;
            if (newBest) { mover.best[bestKey()] = { time: t, splits: R.splits.slice() }; saveBest(); }
            const G = mover.ghost, gd = G && Number.isFinite(G.goal) ? `  ゴースト ${fmtDelta(t - G.goal)}` : "";
            // この種類のゴーストより速くゴールした (ゴーストが無い・ゴールの無いゴーストも) -> この走りをゴーストに (タイムアタック・ゴーストの両方)
            if (mover.rec.on && mover.rec.auto) {
                mover.rec.track.meta.goal = t;
                const e = currentGhostEntry();
                if (!e || !(e.goal <= t)) { putGhost(mover.rec.track, "best", t); mover.ghostNew = true; }
            }
            moverMessage(`GOAL  ${fmtTime(t)}${newBest ? "  自己ベスト!" : `  (ベスト ${fmtTime(B.time)})`}${gd}${mover.ghostNew ? "\n次のゴーストにしました" : ""}\nBackspace でもう一度`, "#ffd34d", 6000);
            mover.ghostNew = false;
        } else {
            const gT = mover.ghost ? mover.ghost.cpT[k] : NaN, gd = Number.isFinite(gT) ? `\nゴースト ${fmtDelta(t - gT)}` : "";
            moverMessage(`CP ${k + 1} / ${n - 1}  ${fmtTime(t)}${Number.isFinite(d) ? `  ${fmtDelta(d)}` : ""}${gd}`, !Number.isFinite(d) ? "#ffffff" : d <= 0 ? "#7dff9a" : "#ff9d7b", 1500);
        }
    }

    // やり直し (Backspace): スタートから
    function restartFromStart() {
        if (mover.core) startRun();
    }

    // コースが変わった: 始点へ
    function moverCourseChanged() {
        updateRails(); skidClear();
        mover.race = null; hideCps(); if (mover.cps) mover.cps.frames.forEach((fr) => { fr.k = -1; });
        if (!mover.on || !mover.core) return;
        if (mover.play.on) stopReplay();
        startRun();
    }

    // 機体 vid のコアを作り、形・色を切り替える。車が使えない (Vehicle4 / Havok なし) ときは false
    function newCore(vid) {
        const P = VEHICLE_PROFILES[vid];
        if (!vehicleUsable(vid)) { moverMessage(`${P ? P.label : vid} は使えません\n車は Vehicle5.js と Havok が必要です${v4Error ? `\n(${v4Error})` : ""}`, "#ff9d7b", 3000); return false; }
        if (mover.core && mover.core.isCar) { mover.core.restore(); mover.core.setVisible(false); }
        mover.vid = vid;
        mover.core = P.mode === "CAR" ? new CarCore(P) : new MoverCore(P);
        mover.li = P.li ?? 0;
        const M = moverMeshes();
        for (const k in M.roots) M.roots[k].setEnabled(mover.on && P.cls === k);
        M.shadow.setEnabled(mover.on && P.mode !== "CAR");
        if (mover.core.isCar) mover.core.setVisible(mover.on);
        const bm = M.bodyMats[P.cls];
        if (bm && P.color) { const c = BABYLON.Color3.FromHexString(P.color); bm.diffuseColor = c; bm.emissiveColor = c.scale(0.15); }
        if (P.cls === "bike") updateRails();
        syncVehicleSelect(); updateGhostPanel(); syncLookButton();
        if (mover.cam === "lock" && P.mode !== "CAR") mover.cam = "chase";   // 「後方 (固定)」は車だけ
        syncPanelRows();
        return true;
    }

    // 今の機体を表示する (再生の後など)
    function applyLiveLook() {
        const P = mover.core.P, M = moverMeshes();
        for (const k in M.roots) M.roots[k].setEnabled(mover.on && P.cls === k);
        M.shadow.setEnabled(mover.on && P.mode !== "CAR");
        if (mover.core.isCar) { mover.core.paint(); mover.core.setVisible(mover.on); }
        else if (carAvailable()) drive.car.visual.root.setEnabled(false);
        const bm = M.bodyMats[P.cls];
        if (bm && P.color) { const c = BABYLON.Color3.FromHexString(P.color); bm.diffuseColor = c; bm.emissiveColor = c.scale(0.15); }
    }

    function setMover(on) {
        if (on && (!state.course || !FND.road)) { setStatus("コースを読み込んでから J を押してください"); return; }
        if (on) { if (probe.on) setProbe(false); if (state.free) setFree(false); }
        if (!vehicleUsable(mover.vid)) mover.vid = VEHICLE_VARIANTS[0].id;
        mover.on = on;
        const M = moverMeshes();
        M.shadow.setEnabled(on);
        if (on) {
            newCore(mover.vid);
            mover.shaper = new IntentShaper();
            mover.paused = false;
            loadBest();
            startRun();
            scene.activeCamera = moverCam;
            setStatus(helpText());
        } else {
            if (mover.play.on) stopReplay();
            if (mover.rec.on) mover.rec.on = false;
            clearTraffic(); clearRaceField(); mover.ghost = null; hideGhost();
            for (const k in M.roots) M.roots[k].setEnabled(false);
            if (mover.core && mover.core.isCar) { mover.core.restore(); mover.core.setVisible(false); }
            hideCps(); showGuide(""); showSlide(null);
            if (mover.skid) mover.skid.mesh.setEnabled(false);
            if (mover.targetEl) mover.targetEl.style.display = "none";
            if (mover.core && mover.core.r && state.course && Number.isFinite(mover.core.r.s)) state.fly.s = clamp(mover.core.r.s, 0, state.course.total);   // 自動運転は降りた所から
            scene.activeCamera = state.free ? freeCam : flyCam;
            if (state.terrain) state.terrain.pin = null;
        }
        mover.keys.clear();
        state.hudTimer = 1e9;
        const b = $("#vvMoverGo"); if (b) b.textContent = mover.on ? "やめる (J)" : "走る (J)";
        syncModeSelect(); syncPanelRows();
    }

    // パネルの上の行に出す今の状態 (キーの説明はパネルの下にまとめてある)
    function helpText() {
        const M = modeById(mover.mode);
        return `${mover.core.P.label} で ${M ? M.name : mover.mode}`;
    }

    // 機体を切り替える
    //   フリー: その場から続ける。タイムアタック: 走っている途中は同じ種類どうしだけ。切り替えたら そのまま続けて記録なし (録画は続ける)
    //   スタート前・ゴールの後は、新しい機体でスタートから
    function selectMover(vid) {
        if (!VEHICLE_PROFILES[vid] || vid === mover.vid || mover.play.on) { syncVehicleSelect(); return; }
        const M = modeById(mover.mode), R = mover.race, running = !!(R && R.started && !R.finished), P = VEHICLE_PROFILES[vid];
        if (M && M.sameClass && running && P.cls !== mover.core.P.cls) {
            moverMessage(`${M.name}の途中は、同じ種類 (${VEHICLE_CLASSES[mover.core.P.cls].label}) の機体にだけ切り替えられます\nBackspace でスタートに戻ると選べます`, "#ff9d7b", 2600);
            syncVehicleSelect(); return;
        }
        const s = mover.core.r.s;
        if (!newCore(vid)) { syncVehicleSelect(); return; }
        if (running) { placeMover(s, 0); mover.invalid = "機体を変えた"; }
        else if (R) startRun();
        else placeMover(s, 0);
        setStatus(helpText());
    }
    function selectMoverSlot(n) { const id = moverSlots()[n - 1]; if (id) selectMover(id); }
    function selectMoverStep(dir) {
        const ids = VEHICLE_VARIANTS.map((v) => v.id).filter(vehicleUsable);
        const i = ids.indexOf(mover.vid);
        selectMover(ids[(i + dir + ids.length) % ids.length]);
    }

    // 一輪の転落: 暗転して、直前のチェックポイントから (RACE_OPTIONS.respawn)
    function crashBike(reason) {
        mover.crashes = (mover.crashes || 0) + 1;
        mover.lastCrash = reason;
        fadeScreen();
        placeMover(respawnS(), 0);
        moverMessage(`${reason} — ${RACE_OPTIONS.respawn === "lastSafe" ? "手前" : "直前のチェックポイント"}から再開`, "#ff6b5b", 1800);
    }
    function fadeScreen() {
        if (typeof document === "undefined") return;
        let el = mover.fadeEl;
        if (!el) {
            el = document.createElement("div");
            el.id = "vvMoverFade";
            el.style.cssText = "position:fixed;inset:0;background:#000;z-index:18;pointer-events:none;opacity:0;transition:opacity 0.7s ease-out";
            document.body.appendChild(el);
            mover.fadeEl = el;
            scene.onDisposeObservable.add(() => el.remove());
        }
        el.style.transition = "none"; el.style.opacity = "1";
        clearTimeout(mover.fadeTimer);
        mover.fadeTimer = setTimeout(() => { el.style.transition = "opacity 0.7s ease-out"; el.style.opacity = "0"; }, 300);
    }

    // 復帰先: 直前の復帰点 (路面の上を 300m 進むごと・チェックポイント。未通過ならスタート)。
    //   RACE_OPTIONS.respawn = "lastSafe" なら最後に路面上にいた所 (一輪)
    function respawnS() {
        const c = mover.core;
        if (RACE_OPTIONS.respawn === "lastSafe" && isBike()) return Math.max(c.safeS - 10, 0);
        return mover.race ? Math.max(mover.race.restS, mover.race.lastCpS, 2) : c.r.s;
    }

    function respawnMover() {
        if (!mover.core) return;
        mover.respawns++;
        if (mover.race && mover.race.finished) { restartFromStart(); return; }
        placeMover(respawnS(), 0);
    }

    function nextMoverCam() {
        const playCar = mover.play.on && VEHICLE_PROFILES[mover.play.curVid] && VEHICLE_PROFILES[mover.play.curVid].mode === "CAR";
        const L = mover.play.on ? [...(playCar ? ["lock"] : []), ...REPLAY_CAMS.filter((t) => t !== "rival" || mover.play.ghost || (mover.play.rivals && mover.play.rivals.length))]   // ゴースト・ライバルの居ない録画では「ライバルから」を飛ばす
            : mover.core && mover.core.isCar ? CAR_CAMS : MOVER_CAMS;
        mover.cam = L[(L.indexOf(mover.cam) + 1) % L.length];
        mover.camInit = false;
        if (mover.split) setSplit(true);   // 分割の残りの視点も選び直す
    }

    function moverRaw() {
        const k = mover.keys;
        return {
            pitch: (k.has("ArrowUp") ? 1 : 0) - (k.has("ArrowDown") ? 1 : 0),
            steer: (k.has("ArrowRight") ? 1 : 0) - (k.has("ArrowLeft") ? 1 : 0),
            brake: KEYS.brake.some((c) => k.has(c)) ? 1 : 0, boost: KEYS.boost.some((c) => k.has(c)) ? 1 : 0,
            quick: KEYS.quick.some((c) => k.has(c)), hand: KEYS.hand.some((c) => k.has(c)),
        };
    }

    function moverFrame(dt) {
        if (mover.play.on) { replayFrame(dt); return; }
        const c = mover.core, R = FND.road, M = moverMeshes();
        if (state.terrain) state.terrain.pin = { x: c.x, y: c.y, z: c.z };   // 機体の周りの細かい地形を読み込ませる
        // 高さのタイルの先回り (コースの先から)
        mover.prefetchTimer += dt;
        if (FND.hf && mover.prefetchTimer > 0.5) {
            mover.prefetchTimer = 0;
            FND.hf.prefetchAlong(R, c.r.s - 200, c.r.s + Math.max(2000, c.v * 20), mover.li, R.maxHalf + (c.P.prefetchLateral ?? 40));
        }
        // 機体の真下の高さが未着なら止めて待つ (読み込み中)。車は表示用の地形 (GroundQuery が使う) も待つ
        mover.ready = (!FND.hf || !FND.hf.height(c.x, c.z, mover.li, mover.hq).missing) && (!c.isCar || !state.terrain || !!state.terrain.getHeight(c.x, c.z));
        if (c.isCar) c.restore();   // 描くために補間して置いた車体を、物理の姿勢へ戻す
        if (mover.ready && !mover.paused) {
            mover.acc += Math.min(dt, 0.05);
            let n = 0;
            while (mover.acc >= HSTEP && n < 8) {
                const raw = moverRaw();
                if (mover.countdown > 0) { raw.pitch = 0; raw.steer = 0; raw.boost = 0; raw.quick = false; raw.brake = 1; }   // スタートの数えの間は止めておく
                if (mover.boostBan) raw.boost = 0;
                const I = c.isCar ? raw : mover.shaper.update(HSTEP, raw);   // 車の入力の整形は Vehicle4 がする
                mover.prev = mover.cur;
                const air0 = c.air, vy0 = c.vy || 0;
                c.step(HSTEP, I, moverEnv());
                if (!c.isCar) sparkEvents(c, air0, vy0);
                mover.cur = moverSnap(c);
                mover.acc -= HSTEP; n++;
                if (mover.race) {
                    for (const k of mover.race.update(c, HSTEP)) racePassed(k);
                    if (mover.race.started && mover.plog) mover.plog.add(mover.race.time, c.r.s);   // 前後の相手・ゴーストとの時間差に使う
                }
                else if (mover.mode === "free" || mover.mode === "drive") {   // フリー・ドライブ: 動き出してからの時間と、走った距離
                    if (Math.abs(c.v) > 0.5) mover.freeStarted = true;
                    if (mover.freeStarted) { mover.freeT += HSTEP; mover.freeDist += Math.abs(c.v) * HSTEP; }
                }
                if (mover.countdown > 0 && mover.race) { mover.race.started = false; mover.race.time = 0; }
                raceStep(c, HSTEP);
                trafficStep(c);
                recTick(c);
                if (c.crash) { crashBike(c.crash); break; }
            }
            if (n === 8) mover.acc = 0;
            mover.hitCd = Math.max((mover.hitCd || 0) - dt, 0);
        }
        if (mover.traffic) mover.traffic.render(dt);
        raceRender();
        ghostFrame(mover.mode === "ghost" ? mover.ghost : null, mover.race ? mover.race.time : 0);
        if (c.isCar) { carVisual(dt, c); return; }
        // 描く姿勢: 直前の 2 刻みの間を補間 (表示は最大 1 刻み遅れる)
        const A = mover.prev, B = mover.cur, a = clamp(mover.acc / HSTEP, 0, 1), lerp = (p, q) => p + (q - p) * a;
        const x = lerp(A.x, B.x), y = lerp(A.y, B.y), z = lerp(A.z, B.z);
        const psi = A.psi + wrapAngle(B.psi - A.psi) * a;
        // 一輪は路面の勾配に沿わせる (上りで機首を上げる = 前傾の負)
        const slopeP = isBike() ? -Math.atan(lerp(A.slope, B.slope)) : 0;
        const b = c.basis(psi, lerp(A.pitch, B.pitch) + slopeP, lerp(A.roll, B.roll), mover.bas);
        mover.vp.set(x, y, z); mover.vf.set(b.fx, b.fy, b.fz); mover.vu.set(b.ux, b.uy, b.uz);
        const root = M.roots[c.P.cls];
        const hideSelf = mover.cam === "cockpit" && !!(c.P.cam && c.P.cam.hideInCockpit);   // 機体視点で自機を隠す
        if (root.isEnabled() === hideSelf) root.setEnabled(!hideSelf);
        root.position.copyFrom(mover.vp);
        quatFromBasisLH(mover.vf, mover.vu, root.rotationQuaternion);
        const lg = lookRig(root), lx = mover.lookEx || (mover.lookEx = []);
        lx.length = 0;
        if (isBike()) lx.push(lerp(A.wheel, B.wheel), lerp(A.pitch, B.pitch)); else lx.push(lerp(A.glow, B.glow));
        poseLook(lg, lx);
        sparkFrame(c, dt);
        const here = lerp(A.here, B.here);
        // 足元の影: 機体ごとの楕円 (幅 w・長さ l) を進む向きに回す。高いほど小さく
        M.shadow.position.set(x, here + 0.06, z);
        M.shadow.rotation.y = psi;
        const hs = clamp(1.2 - (y - here) * 0.06, 0.5, 1.2) / 1.2, SH = c.P.shadow || { w: 1.5, l: 1.5 };
        M.shadow.scaling.set(SH.w / 1.5 * hs, SH.l / 1.5 * hs, 1);
        // 滑った跡・滑りの表示
        mover.skidPts.length = 0;
        if (c.sliding && !c.air && Math.abs(c.v) > 3) mover.skidPts.push(mover.tmp.set(x, here, z));
        skidUpdate(dt, mover.skidPts, c.chi, c.P.cls);
        showSlide(c);
        state.fly.s = c.r.s;   // 地図・速度計の進み具合
        if (mover.race) updateRaceView(dt);
        moverCamera(dt, psi + (c.beta || 0) * (c.P.cam.slipFollow ?? 0));   // 追従の視点は、滑っている間 機首と進む向きの間から見る
        updateTargetMarker();
    }

    // 車の描画: Vehicle4 の車体メッシュを補間した姿勢に置き、跡・表示・カメラは移動体と同じ
    function carVisual(dt, c) {
        c.applyVisual(clamp(mover.acc / HSTEP, 0, 1), mover.vp, mover.vf, mover.vu);
        c.setBodyVisible(!(mover.cam === "cockpit" && c.P.cam.hideInCockpit));   // 機体視点で車体を隠す
        if (c.sliding && !c.air) c.skidPoints(mover.skidPts); else mover.skidPts.length = 0;
        skidUpdate(dt, mover.skidPts, c.chi, c.P.cls);
        showSlide(c);
        state.fly.s = c.r.s;
        if (mover.race) updateRaceView(dt);
        const psi = Math.atan2(mover.vf.x, mover.vf.z);
        moverCamera(dt, psi + (c.beta || 0) * (c.P.cam.slipFollow ?? 0));
        updateTargetMarker();
    }

    // 視点のリグ: カメラ 1 台と、なめらかに追うための位置・注視点。0 番 = moverCam (いつもの画面)
    const camRig = (cam) => ({ cam, pos: new BABYLON.Vector3(), target: new BABYLON.Vector3(), up: new BABYLON.Vector3(0, 1, 0), init: false, ts: null, side: 1 });
    const MAIN_RIG = camRig(moverCam);
    MAIN_RIG.pos = mover.camPos; MAIN_RIG.target = mover.camTarget; MAIN_RIG.up = mover.camUp;

    // P = 機体の設定 (視点の値)、v = 速さ (再生のときは再生している機体)
    function moverCamera(dt, psi, P = mover.core.P, v = mover.core.v) {
        MAIN_RIG.init = mover.camInit;
        rigCamera(MAIN_RIG, mover.cam, dt, psi, P, v);
        mover.camInit = true;
        if (mover.split) for (let i = 1; i < mover.rigs.length; i++) rigCamera(mover.rigs[i], mover.rigs[i].type, dt, psi, P, v);
    }

    // 1 台のカメラを置く。type = 視点の種類
    function rigCamera(rig, type, dt, psi, P, v) {
        const p = mover.vp, f = mover.vf, u = mover.vu, K = P.cam, cam = rig.cam;
        // 追いつく速さ [1/s] (位置 9・注視点 15)。大きいほど機体にぴったり付く
        const ease = (k) => (rig.init ? 1 - Math.exp(-k * dt) : 1);
        let kP = ease(9), kT = ease(15);
        const hx = Math.sin(psi), hz = Math.cos(psi), T = mover.tmp;
        let upMix = K.upMix, fov = (60 + 15 * clamp(v / P.fovMaxSpeed, 0, 1)) * DEG, minAbove = 1;
        const goPos = (x, y, z) => { T.set(x, y, z); rig.pos.addInPlace(T.subtractInPlace(rig.pos).scaleInPlace(kP)); };
        const goTarget = (x, y, z) => { T.set(x, y, z); rig.target.addInPlace(T.subtractInPlace(rig.target).scaleInPlace(kT)); };
        if (type !== "trackside") rig.ts = null;
        // ライバルから: いちばん近いライバル・ゴースト (近くに居なければ追従と同じ)
        let G = null;
        if (type === "rival") {
            let best = GHOST.near;
            const cands = [mover.play.on ? mover.play.ghost : mover.ghost, ...(mover.play.on ? mover.play.rivals || [] : [])];
            for (const q of cands) {
                if (!q || !q.pose || !(q.mesh || q.model)) continue;
                const dd = Math.hypot(q.pose.x - p.x, q.pose.z - p.z);
                if (dd < best && dd > 0.5) { best = dd; G = q; }
            }
            if (!G) type = "chase";
        }
        if (type === "lock" && !K.lock) type = "chase";   // 車でなければ追従
        if (type === "lock") {
            // 後方 (固定): 車の真後ろから、車の機首の向き (車体の前の向きを水平にしたもの) をそのまま見る。向きは遅らせない
            const Kl = K.lock, fl = Math.hypot(f.x, f.z) || 1, lx = f.x / fl, lz = f.z / fl;
            const y = p.y + Kl.up;
            rig.pos.set(p.x - lx * Kl.back, rig.init ? rig.pos.y + (y - rig.pos.y) * ease(Kl.ySmooth) : y, p.z - lz * Kl.back);
            rig.target.set(p.x + lx * Kl.look, p.y + Kl.aimY, p.z + lz * Kl.look);
            upMix = 0; fov = (Kl.fov + 10 * clamp(v / P.fovMaxSpeed, 0, 1)) * DEG;
        } else if (type === "cockpit") {
            const eu = K.eyeUp ?? 0.45, ef = K.eyeFwd ?? 0.5;   // 機体視点の目の位置 (機体の上・前 [m])
            rig.pos.set(p.x + u.x * eu + f.x * ef, p.y + u.y * eu + f.y * ef, p.z + u.z * eu + f.z * ef);
            rig.target.set(p.x + f.x * 30 + u.x * eu, p.y + f.y * 30 + u.y * eu, p.z + f.z * 30 + u.z * eu);
            upMix = 1;
        } else if (type === "drone") {
            // ドローン: 追従より離れて、ゆっくり追う
            const D = REPLAY_CAM.drone;
            kP = ease(D.follow); kT = ease(D.follow * 2);
            goPos(p.x - hx * (K.back + D.back), p.y + K.up + D.up, p.z - hz * (K.back + D.back));
            goTarget(p.x + hx * D.aim, p.y + 0.5, p.z + hz * D.aim);
            upMix = 0;
        } else if (type === "front") {
            // 前から: 機体より先、地面すれすれから機体を見上げる (バードビューの逆)
            //   道に沿って前へ (カーブでも道の上に置く)。機体と同じ横の位置、路面の F.low 上
            const F = REPLAY_CAM.front, d = F.ahead + Math.abs(v) * F.aheadTime, R = FND.road;
            const vr = mover.play.on ? mover.play.r : mover.core.r, fr = R.frameAt(vr.s, rig.fr || (rig.fr = {}));
            const dir = Math.sin(psi) * fr.tx + Math.cos(psi) * fr.tz >= 0 ? 1 : -1;   // 機体がコースの逆向きなら、コースを戻る向きに置く
            const q = R.fromRoad(vr.s + dir * d, clamp(vr.d, -(fr.aR ?? 5), fr.aL ?? 5), F.low, rig.fq || (rig.fq = {}));
            kP = ease(F.follow);
            goPos(q.x, q.y, q.z);
            rig.target.set(p.x, p.y + 0.4, p.z);
            upMix = 0; minAbove = F.low; fov = 62 * DEG;
        } else if (type === "side") {
            // 横から: 機体の右に並んで走る
            const S = REPLAY_CAM.side;
            kP = ease(S.follow);
            goPos(p.x + Math.cos(psi) * S.dist, p.y + S.h, p.z - Math.sin(psi) * S.dist);
            goTarget(p.x + hx * S.lead, p.y + 0.3, p.z + hz * S.lead);
            upMix = 0; fov = 58 * DEG;
        } else if (type === "rival") {
            // ゴーストから: ゴーストの少し上から、自分の機体を見る
            const Rv = REPLAY_CAM.rival;
            kP = ease(Rv.follow);
            goPos(G.pose.x, G.pose.y + Rv.up, G.pose.z);
            rig.target.set(p.x, p.y + 0.4, p.z);
            upMix = 0; fov = 55 * DEG;
        } else if (type === "trackside") {
            // 定点: 前の道の脇にカメラを置き、機体が通り過ぎるまで向きだけ変えて追う。通り過ぎたら次の場所へ
            const S = REPLAY_CAM.trackside, R = FND.road, rs = R.toRoad(p.x, p.y, p.z, -1, rig.rr || (rig.rr = {}), 60).s;
            const far = rig.ts ? Math.hypot(rig.ts.x - p.x, rig.ts.z - p.z) : Infinity;
            if (!rig.ts || sGap(state.course, rig.ts.s, rs, 1) > S.pass || far > S.far) {
                rig.side = -rig.side;
                let sc = rs + S.ahead + Math.abs(v) * S.aheadTime;
                if (!state.course.closed) sc = Math.min(sc, R.total - 5);
                const fr = R.frameAt(sc, {}), half = rig.side > 0 ? fr.aL ?? 5 : fr.aR ?? 5;
                const q = R.fromRoad(sc, rig.side * (half + S.side), S.h, {});
                let y = q.y;
                const ty = FND.ground ? FND.ground.terrainY(q.x, q.z, mover.li) : NaN;
                if (Number.isFinite(ty)) y = Math.max(y, ty + S.h);
                rig.ts = { s: sc, x: q.x, y, z: q.z };
            }
            rig.pos.set(rig.ts.x, rig.ts.y, rig.ts.z);
            rig.target.set(p.x, p.y + 0.3, p.z);
            const dist = Math.hypot(p.x - rig.ts.x, p.y - rig.ts.y, p.z - rig.ts.z);
            fov = clamp(2 * Math.atan(S.zoom / Math.max(dist, 1)), 10 * DEG, 60 * DEG);   // 遠いほど望遠
            upMix = 0;
        } else {
            const high = type === "high";
            const back = high ? K.back * 2.5 : K.back, up = high ? K.up * 4 : K.up, look = Math.max(K.lookMin, v * K.lookTime);
            goPos(p.x - hx * back, p.y + up, p.z - hz * back);
            goTarget(p.x + hx * look, p.y + (K.aimY ?? 0.8), p.z + hz * look);
            if (high) upMix = 0;
        }
        // 高い視点 (上空・ドローン) が、機体の真上の橋 (立体交差の上の道) より上へ出ると、橋で機体が隠れる -> 橋の下へ
        if (type === "high" || type === "drone") {
            const vr = mover.play.on ? mover.play.r : mover.core.r;
            const deck = Math.min(FND.road.overhead(p.x, p.z, p.y, vr.s), FND.road.overhead(rig.pos.x, rig.pos.z, p.y, vr.s));
            if (Number.isFinite(deck) && rig.pos.y > deck - 1.5) rig.pos.y = Math.max(deck - 1.5, p.y + 0.8);
        }
        // 地形に埋もれない
        const ty = FND.ground ? FND.ground.terrainY(rig.pos.x, rig.pos.z, mover.li) : NaN;
        if (Number.isFinite(ty) && rig.pos.y < ty + minAbove) rig.pos.y = ty + minAbove;
        // 上方向: 機体の上方向へ upMix だけ寄せる
        rig.up.set(u.x * upMix, 1 - upMix + u.y * upMix, u.z * upMix).normalize();
        T.copyFrom(rig.target).subtractInPlace(rig.pos);
        if (T.lengthSquared() > 1e-6) quatFromBasisLH(T.normalize(), rig.up, cam.rotationQuaternion);
        cam.position.copyFrom(rig.pos);
        cam.fov = fov;
        rig.init = true;
    }

    // ---- 2x2 分割 (再生中に V)。4 台のカメラを画面の 4 隅に。描く量が 4 倍になるので重い
    //   道路・地形のかすみはカメラの位置で決まるので、カメラごとに描く前にその位置を渡す
    let splitObs = null;
    function setSplit(on) {
        if (on && !splitObs && scene.onBeforeCameraRenderObservable) {
            splitObs = scene.onBeforeCameraRenderObservable.add((cam) => {
                if (!mover.split) return;
                if (roadMat.getEffect) roadMat.setVector3("uCamPos", cam.position);
                if (state.terrain && state.terrain.camPos) state.terrain.camPos.copyFrom(cam.position);
                // 機体視点のカメラだけ機体を隠す (ほかのカメラには写す)
                const rig = mover.rigs && mover.rigs.find((r) => r.cam === cam);
                replayVehicleVisible(!(rig && rig.type === "cockpit"));
            });
        }
        mover.split = on;
        const lbls = mover.splitLabels || [];
        if (on) {
            if (!mover.rigs) {
                mover.rigs = [MAIN_RIG];
                for (let i = 1; i < 4; i++) {
                    const c = new BABYLON.FreeCamera("moverCam" + i, new BABYLON.Vector3(0, 100, -50), scene);
                    c.minZ = moverCam.minZ; c.maxZ = moverCam.maxZ; c.rotationQuaternion = new BABYLON.Quaternion(); c.updateUpVectorFromRotation = true;
                    mover.rigs.push(camRig(c));
                }
            }
            const others = SPLIT_CAMS.filter((t) => t !== mover.cam);
            mover.rigs.forEach((r, i) => { r.type = i === 0 ? mover.cam : others[i - 1]; r.init = false; r.ts = null; });
            const VP = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]];
            mover.rigs.forEach((r, i) => { r.cam.viewport = new BABYLON.Viewport(VP[i][0], VP[i][1], 0.5, 0.5); });
            scene.activeCameras = mover.rigs.map((r) => r.cam);
            if (typeof document !== "undefined") {
                // 上の 2 つは区画の左下、下の 2 つは区画の右上 (速度計・地図・詳細情報と重ならない所)
                const POS = [{ left: "1%", top: "calc(50% - 28px)" }, { left: "51%", top: "calc(50% - 28px)" }, { right: "calc(50% + 8px)", top: "calc(50% + 6px)" }, { right: "8px", top: "calc(50% + 6px)" }];
                mover.rigs.forEach((r, i) => {
                    let el = lbls[i];
                    if (!el) {
                        el = document.createElement("div"); el.id = "vvSplit" + i;
                        el.style.cssText = "position:fixed;z-index:18;pointer-events:none;font:bold 13px sans-serif;color:#fff;background:rgba(0,0,0,.45);padding:2px 8px;border-radius:4px";
                        document.body.appendChild(el); lbls[i] = el; scene.onDisposeObservable.add(() => el.remove());
                    }
                    el.style.left = POS[i].left || "auto"; el.style.right = POS[i].right || "auto"; el.style.top = POS[i].top;
                    el.textContent = MOVER_CAM_NAMES[r.type]; el.style.display = "block";
                });
                mover.splitLabels = lbls;
            }
        } else {
            scene.activeCameras = [];
            moverCam.viewport = new BABYLON.Viewport(0, 0, 1, 1);
            if (mover.on) scene.activeCamera = moverCam;
            lbls.forEach((el) => { if (el) el.style.display = "none"; });
        }
        mover.camInit = false;
    }

    // ---- チェックポイントの門 (次と、その次の 2 つだけ置き直して使う)。道幅いっぱいの柱 2 本 + 上の横木
    const CP_H = 5.5;
    function cpMeshes() {
        if (mover.cps) return mover.cps;
        const C3 = BABYLON.Color3;
        const mats = { next: moverMat("cpNext", new C3(0.3, 0.95, 1.0), 0.9), later: moverMat("cpLater", new C3(0.9, 0.92, 0.95), 0.3, 0.5), goal: moverMat("cpGoal", new C3(1.0, 0.85, 0.2), 0.9) };
        Object.values(mats).forEach((m) => { m.disableLighting = true; });
        const frames = [];
        for (let j = 0; j < 2; j++) {
            const root = new BABYLON.TransformNode("cp" + j, scene);
            const parts = [-1, 1].map((sd) => BABYLON.MeshBuilder.CreateBox("cpPost" + sd, { width: 0.35, height: CP_H, depth: 0.35 }, scene));
            parts.forEach((m) => { m.parent = root; m.position.y = CP_H / 2; });
            const bar = BABYLON.MeshBuilder.CreateBox("cpBar", { width: 1, height: 0.6, depth: 0.25 }, scene);
            bar.parent = root; bar.position.y = CP_H - 0.3; parts.push(bar);
            parts.forEach((m) => { m.isPickable = false; });
            root.setEnabled(false);
            frames.push({ root, parts, k: -1 });
        }
        mover.cps = { frames, mats, f: {} };
        return mover.cps;
    }
    function hideCps() { if (mover.cps) mover.cps.frames.forEach((fr) => fr.root.setEnabled(false)); }

    // チェックポイントの門・逆走の警告・区間タイムの表示時間
    function updateRaceView(dt) {
        const R = mover.race, CP = cpMeshes(), n = R.cps.length;
        CP.frames.forEach((fr, j) => {
            const k = R.next + j;
            if (k >= n || R.finished) { fr.root.setEnabled(false); return; }
            fr.root.setEnabled(true);
            if (fr.k !== k) {   // 置き直し
                fr.k = k;
                const f = FND.road.frameAt(R.cps[k], CP.f), p = FND.road.fromRoad(R.cps[k], 0, 0, {}), hw = Math.max(f.aL, f.aR) + 0.8;
                fr.root.position.set(p.x, p.y, p.z);
                fr.root.rotation.set(0, Math.atan2(f.tx, f.tz), 0);
                fr.parts[0].position.x = -hw; fr.parts[1].position.x = hw;
                fr.parts[2].scaling.x = 2 * hw + 0.35;
            }
            const m = k === n - 1 ? CP.mats.goal : j === 0 ? CP.mats.next : CP.mats.later;
            fr.parts.forEach((q) => { q.material = m; });
        });
        mover.splitTimer = Math.max(mover.splitTimer - dt, 0);
        if (R.wrong) showGuide("逆走！ 向きを変える", "#ff5b4b");
        else showGuide("");
    }

    // レースの順位と、すぐ前の相手
    //   時間差 = 同じ位置を通った時刻の差 (前の相手が今の自分の位置を通ってから何秒、後ろの相手の位置を自分が通ってから何秒)
    function raceLine() {
        const L = raceStandings(), i = L.findIndex((e) => e.me), me = L[i], front = i > 0 ? L[i - 1] : null, back = i < L.length - 1 ? L[i + 1] : null;
        let gap = "";
        if (!me.finished && mover.race.started) {
            const gf = front && front.log ? me.time - front.log.timeAt(me.s) : NaN;
            const gb = back && back.log && me.log && !back.finished ? back.time - me.log.timeAt(back.s) : NaN;
            if (front) gap += `\n  前 ${front.label}: ${Number.isFinite(gf) ? `<b>${gf.toFixed(2)} 秒</b>` : `${Math.max(front.s - me.s, 0).toFixed(0)} m`}`;
            if (back) gap += `\n  後ろ ${back.label}: ${Number.isFinite(gb) ? `<b>${gb.toFixed(2)} 秒</b>` : `${Math.max(me.s - back.s, 0).toFixed(0)} m`}`;
        }
        const adj = mover.raceAdj && Math.abs(mover.raceAdj - 1) > 0.005 ? `  <span style="color:#9aa">ライバルの強さ x${mover.raceAdj.toFixed(2)}</span>` : "";
        return `\n<span style="color:#ffd34d;font-weight:bold">${i + 1} 位 / ${L.length}</span>${mover.boostBan ? "  (ブースト禁止)" : ""}${adj}${gap}`;
    }
    // ゴーストとの差 (コースに沿った距離)
    function ghostGapText() {
        const G = mover.ghost;
        if (!G || !mover.core || !(mover.race && mover.race.started)) return "";
        const g = sGap(state.course, mover.core.r.s, G.s, 1);
        const dist = Math.abs(g) < 1 ? "並んでいる" : g > 0 ? `前 ${g.toFixed(0)} m` : `後ろ ${(-g).toFixed(0)} m`;
        // 時間差: 今の自分の位置をゴーストが通った時間との差 (+ = 遅れている)
        const tg = G.log && !mover.race.finished ? mover.race.time - G.log.timeAt(mover.core.r.s) : NaN;
        return Number.isFinite(tg) ? `${dist}  <b style="color:${tg > 0 ? "#ff9d7b" : "#7dff9a"}">${tg > 0 ? "+" : "−"}${Math.abs(tg).toFixed(2)} 秒</b>` : dist;
    }

    // ---- 次のチェックポイントのマーカー: 画面の中なら 距離 と ◆ (門の上)、外なら画面の端に向きの矢印
    function targetPoint(out) {
        const R = mover.race;
        if (!R || R.finished) return null;
        const p = R.nextPoint({});
        out.x = p.x; out.y = p.y + CP_H + 1.0; out.z = p.z;   // 門の横木の少し上
        out.name = R.next === R.cps.length - 1 ? "ゴール" : `CP${R.next + 1}`;
        return out;
    }
    const _tp = {}, _tv = new BABYLON.Vector3(), _tm = BABYLON.Matrix.Identity();
    function updateTargetMarker() {
        if (typeof document === "undefined") return;
        let el = mover.targetEl;
        const t = mover.on && !mover.paused ? targetPoint(_tp) : null;
        if (!el) {
            if (!t) return;
            el = document.createElement("div");
            el.id = "vvTarget";
            el.style.cssText = "position:fixed;left:0;top:0;z-index:21;pointer-events:none;font:bold 14px sans-serif;color:#5adcff;text-align:center;"
                + "text-shadow:0 0 4px #000,0 1px 2px #000;white-space:nowrap;transform:translate(-50%,-50%)";
            document.body.appendChild(el);
            mover.targetEl = el;
            scene.onDisposeObservable.add(() => el.remove());
        }
        if (!t) { el.style.display = "none"; return; }
        const eng = scene.getEngine(), cv = eng.getRenderingCanvas(), rc = cv.getBoundingClientRect(), W = rc.width, H = rc.height;
        const view = moverCam.getViewMatrix(true), proj = moverCam.getProjectionMatrix(true);
        _tv.set(t.x, t.y, t.z);
        const v = BABYLON.Vector3.TransformCoordinates(_tv, view);   // カメラから見た位置 (z > 0 = 前)
        const dist = Math.hypot(t.x - mover.vp.x, t.z - mover.vp.z);
        const label = `${t.name}  ${dist >= 1000 ? (dist / 1000).toFixed(1) + " km" : dist.toFixed(0) + " m"}`;
        const p = BABYLON.Vector3.Project(_tv, _tm, view.multiply(proj), new BABYLON.Viewport(0, 0, W, H));
        // 計器・パネルを避けた枠 (左右・上下の余白)。drawRacePanel が毎回入れる
        const I = mover.inset || { l: 56, r: 56, t: 56, b: 56 };
        const L = Math.min(I.l, W * 0.4), Rr = Math.min(I.r, W * 0.4), T = Math.min(I.t, H * 0.4), Bm = Math.min(I.b, H * 0.4);
        const inside = v.z > 0 && p.x >= L && p.x <= W - Rr && p.y >= T && p.y <= H - Bm;
        el.style.display = "block";
        if (inside) {
            // 距離を上、◆ を下にして、◆ の下端を目標の点に合わせる (コースに重ならないよう上へ)
            el.style.left = rc.left + p.x + "px"; el.style.top = rc.top + p.y + "px"; el.style.transform = "translate(-50%,-100%)";
            el.innerHTML = `<div>${label}</div><div style="font-size:22px;line-height:22px">◆</div>`;
            return;
        }
        // 画面の外 (後ろを含む): 画面の中心から目標への向きで、端の楕円の上に矢印
        let dx = v.x, dy = -v.y;
        if (v.z <= 0 && Math.abs(dx) < 1e-3) dx = 1e-3;
        if (v.z <= 0) dy *= 0.3;   // 後ろにあるときは左右の向きを優先して示す
        const a = Math.atan2(dy, dx), cx = (L + W - Rr) / 2, cy = (T + H - Bm) / 2, rx = (W - Rr - L) / 2, ry = (H - Bm - T) / 2;
        const ex = cx + Math.cos(a) * rx, ey = cy + Math.sin(a) * ry;
        el.style.left = rc.left + ex + "px"; el.style.top = rc.top + ey + "px"; el.style.transform = "translate(-50%,-50%)";
        el.innerHTML = `<div style="font-size:26px;line-height:26px;transform:rotate(${a}rad)">➤</div><div>${label}</div>`;
    }

    // ---- 走りの表示 (左上、説明パネルの後ろ): タイム・チェックポイント・区間タイム・ベスト
    function drawRacePanel(show, leftInset = 12) {
        if (typeof document === "undefined") return;
        mover.inset = { l: leftInset + 50, r: 62, t: 175, b: 70 };   // 目標マーカーが避ける余白 (上は速度計)
        let el = mover.raceEl;
        if (!el) {
            if (!show) return;
            el = document.createElement("div");
            el.id = "vvRace";
            // 左上。説明パネル (z-index 20) の後ろに置く: パネルを出している間は隠れ、H で隠すと見える
            el.style.cssText = "position:fixed;left:8px;top:8px;z-index:19;pointer-events:none;background:rgba(10,12,16,.62);"
                + "color:#fff;font:13px/1.35 sans-serif;padding:5px 14px;border-radius:8px;text-align:center;white-space:pre;min-width:200px";
            document.body.appendChild(el);
            mover.raceEl = el;
            scene.onDisposeObservable.add(() => el.remove());
        }
        const R = mover.race, PL = mover.play;
        const recLine = mover.rec.on ? `\n<span style="color:#ff6b6b">● 録画 ${fmtTime(mover.rec.t)}</span>` : "";
        if (!show || (!R && !PL.on && mover.mode !== "free" && mover.mode !== "drive")) { el.style.display = "none"; return; }
        el.style.display = "block";
        if (PL.on || !R) {
            let html;
            if (PL.on) {
                const sm = PL.smp, P = VEHICLE_PROFILES[sm.vid];
                html = `<span style="font:bold 20px monospace">▶ ${fmtTime(PL.t)} / ${fmtTime(PL.track.duration)}</span>\n${P ? P.label : sm.vid || ""}  x${PL.speed}${PL.paused ? "  一時停止" : ""}${sm.raceT >= 0 ? `  タイム ${fmtTime(sm.raceT)}` : ""}  視点 ${MOVER_CAM_NAMES[mover.cam]}\n<span style="opacity:.75">←→ 5 秒  ↑↓ 速さ  P 止める  C 視点  V 4 分割  L 終わる</span>`;
            } else if (mover.mode === "drive") {
                const T = mover.traffic;
                html = `${mover.core.P.label}  ドライブ  ${(mover.freeDist / 1000).toFixed(2)} km\n追い越し ${T ? T.overtakes : 0} 台  接触 ${mover.driveHits} 回` + recLine;
            } else html = `${mover.core.P.label}  フリー  ${(mover.freeDist / 1000).toFixed(2)} km` + recLine;   // フリーはタイマーを出さない
            if (el._h !== html) { el.innerHTML = html; el._h = html; }
            el.style.color = PL.on ? "#9fe8ff" : "#fff";
            return;
        }
        const B = mover.best[bestKey()], n = R.cps.length;
        const prog = R.finished ? "GOAL" : mover.practice ? `練習 (Backspace でスタートから計測)  CP ${R.next + 1} / ${n - 1}` : `CP ${Math.min(R.next + 1, n - 1)} / ${n - 1}${R.next === n - 1 ? " → ゴール" : ""}`;
        let sub = "";
        if (mover.splitTimer > 0 && mover.lastSplit && Number.isFinite(mover.lastSplit.d)) {
            const d = mover.lastSplit.d;
            sub = `<span style="color:${d <= 0 ? "#7dff9a" : "#ff9d7b"};font-weight:bold">${fmtDelta(d)}</span>  `;
        }
        const html = `<span style="font:bold 24px monospace">${fmtTime(R.time)}</span>\n${mover.core.P.label}  ${prog}\n${sub}ベスト ${B ? fmtTime(B.time) : "-:--.--"}`
            + (mover.coms && mover.coms.length ? raceLine() : "")
            + (mover.invalid ? `\n<span style="color:#ffb27b">記録なし (${mover.invalid})</span>` : "")
            + (mover.mode === "ghost" ? (mover.ghost ? `\n<span style="color:#9fe8ff">ゴースト ${Number.isFinite(mover.ghost.goal) ? fmtTime(mover.ghost.goal) : "-"}  ${ghostGapText()}</span>` : `\n<span style="color:#ff9d7b">ゴーストなし</span>`) : "") + recLine;
        if (el._h !== html) { el.innerHTML = html; el._h = html; }
        el.style.color = R.finished ? "#ffd34d" : "#fff";
    }

    function moverHudText() {
        if (mover.play.on) {
            const PL = mover.play, sm = PL.smp, T = PL.track, P = VEHICLE_PROFILES[sm.vid];
            return `リプレイ  ${fmtTime(PL.t)} / ${fmtTime(T.duration)}  x${PL.speed}${PL.paused ? "  [一時停止]" : ""}  コマ ${sm.i + 1} / ${T.length}\n`
                + `${P ? P.label : sm.vid} (${sm.vid})  ${(sm.v * 3.6).toFixed(0)} km/h${sm.raceT >= 0 ? `  タイム ${fmtTime(sm.raceT)}` : ""}  視点 ${MOVER_CAM_NAMES[mover.cam]}\n`
                + `${T.meta.worldId || "-"} / ${T.meta.courseId || "-"}  形式 ${(modeById(T.meta.mode) || {}).name || T.meta.mode || "-"}  録画 ${T.meta.created || "-"}\n`
                + `←→ 5 秒戻る・進む  ↑↓ 速さ  P / Space 一時停止  Backspace 最初から  C 視点 (追従・上空・機体視点・ドローン・前から・横から・定点${PL.ghost || (PL.rivals && PL.rivals.length) ? "・ライバルから" : ""})  V 4 分割  H パネル  L / Esc 終わる`;
        }
        const c = mover.core, r = c.r, R = FND.road, T = c.tracker, I = mover.shaper.v;
        const num = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : "-");
        const head = `${c.P.label} (${mover.vid})  ${num(c.v * 3.6, 0)} km/h  視点 ${MOVER_CAM_NAMES[mover.cam]}${mover.paused ? "  [一時停止]" : ""}${mover.ready ? "" : "  読み込み中..."}\n`;
        const att = `ロール ${num(c.roll / DEG, 0)}°  前傾 ${num(c.pitch / DEG, 0)}°  横G ${num(c.aLat / 9.81, 2)}  前後G ${num(c.aLong / 9.81, 2)}  滑り角 ${num(c.beta / DEG, 0)}°${c.sliding ? ` 滑り中 ${num(c.slideTime, 1)} 秒` : ""}  横G上限 ${num(c.latCap / 9.81, 2)}  滑り ${c.slides} 回\n`;
        const inp = `入力 ↑↓ ${num(I.pitch, 2)}  ←→ ${num(I.steer, 2)}  S ${num(I.brake, 2)}  D ${num(I.boost, 2)}${I.quick ? "  A 急旋回" : ""}\n`;
        if (c.isCar) {
            const a = c.adapter, V = c.car, raw = moverRaw();
            return head
                + `${state.courseId}  s ${num(r.s, 0)} / ${num(R.total, 0)} m  d ${num(r.d, 2)} m (半幅 ${num(r.half, 2)})  ${c.offroad ? "路面の外" : "路面"}  ${c.air ? "空中" : "接地"}  路面 ${a.surface}\n`
                + `${a.label}  アシスト ${a.assistLevel}  状態 ${V.driveState}  ドリフト角 ${num(V.driftAngleDeg, 0)}°${V.quickTurnActive ? "  クイックターン" : ""}${V.tcsActive ? "  TCS" : ""}${c.boosting ? "  ブースト" : ""}\n`
                + `ロール ${num(c.roll / DEG, 0)}°  前傾 ${num(c.pitch / DEG, 0)}°  横G ${num(c.aLat / 9.81, 2)}  前後G ${num(c.aLong / 9.81, 2)}  滑り角 ${num(c.beta / DEG, 0)}°${c.sliding ? ` 滑り中 ${num(c.slideTime, 1)} 秒` : ""}  滑り ${c.slides} 回  舵角 ${num(a.steer / DEG, 1)}°\n`
                + `接地 ${a.contacts}/4  車体接触 ${a.bodyHits}  壁 ${a.wallHits}  転倒・落下 ${mover.crashes || 0}${mover.lastCrash ? ` (${mover.lastCrash})` : ""}  s の飛び ${T.jumps}  復帰 ${mover.respawns}\n`
                + `入力 ↑ ${raw.pitch > 0 ? 1 : 0} ↓ ${raw.pitch < 0 ? 1 : 0}  ←→ ${raw.steer}  S ${raw.brake}  D ${raw.boost}  W ${raw.hand ? 1 : 0}${raw.quick ? "  A クイックターン" : ""}\n`
                ;
        }
        if (isBike()) {
            const rail = mover.rails ? `左 ${mover.rails.has(r.s, "left") ? "あり" : "なし"} / 右 ${mover.rails.has(r.s, "right") ? "あり" : "なし"}` : "なし";
            return head
                + `${state.courseId}  s ${num(r.s, 0)} / ${num(R.total, 0)} m  d ${num(r.d, 2)} m (半幅 ${num(r.half, 2)})  ${c.offroad ? (c.shortcut ? "路面の外 (急カーブの内側)" : "路面の外") : "路面"}  ${c.air ? `空中 ${num(c.airTime, 2)} 秒` : "接地"}\n`
                + `勾配 ${num(c.slope * 100, 1)}%  上下 ${num(c.vy, 2)} m/s  グリップ ${num(c.grip * 100, 0)}%${c.spark ? "  火花" : ""}  ガードレール ${rail}\n`
                + att
                + `ガードレール接触 ${c.railHits}  ジャンプ ${c.jumps}  転落 ${mover.crashes || 0}${mover.lastCrash ? ` (${mover.lastCrash})` : ""}  s の飛び ${T.jumps}  復帰 ${mover.respawns}\n`
                + inp;
        }
        return head
            + `${state.courseId}  s ${num(r.s, 0)} / ${num(R.total, 0)} m  d ${num(r.d, 2)} m (半幅 ${num(r.half, 2)})  ${r.onRoad ? "道路上" : "道路外"}  空気抵抗 x${num(c.dragMul, 2)}\n`
            + `対地 ${num(c.y - c.here, 2)} m (目標 ${num(c.hT, 1)})  路面から ${num(r.h, 2)} m  上下 ${num(c.vy, 2)} m/s  基準高 足元 ${num(c.here, 1)} / 先読み ${num(c.ahead, 1)}${Number.isFinite(c.ceiling) ? `  橋の下 (天井 ${num(c.ceiling, 1)})` : ""}\n`
            + att
            + `接触 ${c.contacts}  壁 ${c.wallHits}  s の飛び ${T.jumps}  周回 ${T.lap}  復帰 ${mover.respawns}\n`
            + inp;
    }

    function clearGround() { if (state.ground) { state.ground.dispose(); state.ground = null; } }

    async function loadSource(src) {
        setStatus(`${src.label}: worlds.json を読み込み中...`);
        const wj = await src.json("worlds.json");
        if (!wj || !Array.isArray(wj.worlds) || !wj.worlds.length) throw new Error("worlds.json に world がありません。");
        // 読めたときだけ切り替える (失敗しても、表示中のデータの world / コースの切り替えはそのまま使える)
        state.src = src;
        state.worlds = wj.worlds;
        state.manifests = {};
        state.worldId = null; state.courseId = null;
        const sel = $("#vvWorld");
        if (sel) {
            sel.innerHTML = state.worlds.map((w) => `<option value="${w.id}">${w.title || w.id}</option>`).join("");
            sel.value = state.worlds[0].id;
        }
        await selectWorld(state.worlds[0].id);
    }

    async function selectWorld(id) {
        const w = state.worlds.find((x) => x.id === id);
        if (!w) return;
        const man = state.manifests[id] || (state.manifests[id] = await state.src.json(w.manifest));
        const courses = (man.courses && man.courses.length ? man.courses : w.courses) || [];
        const cs = $("#vvCourse");
        if (cs) {
            cs.innerHTML = courses.map((c) => `<option value="${c.id}">${c.name || c.id} (${(c.length_m / 1000).toFixed(1)} km${c.closed ? "・周回" : ""}${c.guardrail ? "" : "・ガード無"}${c.slippery ? "・滑" : ""})</option>`).join("");
        }
        if (!courses.length) throw new Error(`world ${id} にコースがありません。`);
        if (cs) cs.value = courses[0].id;
        await loadCourse(id, courses[0].id);
    }

    // このコースで使っている路面の種類の名前 (普通の路面だけなら「普通」)
    const surfNames = (surf) => {
        const used = new Set();
        for (let i = 2; i < surf.data.length; i += 3) used.add(surf.data[i] | 0);
        const names = surf.info.types.filter((t) => t.id && used.has(t.id)).map((t) => t.name);
        return names.length ? names.join(",") : "普通";
    };
    async function loadCourse(worldId, courseId) {
        if (state.loading) return;
        state.loading = true;
        try {
            const src = state.src, w = state.worlds.find((x) => x.id === worldId);
            const man = state.manifests[worldId] || (state.manifests[worldId] = await src.json(w.manifest));
            const wdir = dirOf(w.manifest);
            const cinfo = (man.courses || w.courses).find((c) => c.id === courseId);
            if (!cinfo) throw new Error(`コース ${courseId} がありません。`);
            setStatus(`読み込み中: ${worldId} / ${courseId} ...`);
            // 地形 (world が変わったときだけ読み直す)
            if (state.worldId !== worldId) {
                if (state.terrain) { state.terrain.dispose(); state.terrain = null; }
                if (FND.hf) { FND.hf.dispose(); FND.hf = null; }
                clearGround();
                if (man.terrain && man.terrain.index) {
                    const tdir = wdir + dirOf(man.terrain.index);
                    const index = await src.json(wdir + man.terrain.index);
                    let hmin = 1e9, hmax = -1e9;
                    for (const e of index.levels[index.levels.length - 1].tiles) { hmin = Math.min(hmin, e.zmin); hmax = Math.max(hmax, e.zmax); }
                    if (!(hmax > hmin)) { hmin = 0; hmax = 3000; }
                    let colorMeta = null;
                    if (man.terrain.color) { try { colorMeta = await src.json(wdir + man.terrain.color); } catch (e) { colorMeta = null; } }
                    state.terrain = new TerrainLOD(index, { bin: (kind, name) => src.bin(tdir + name) }, [hmin, hmax], colorMeta);
                    state.terrain.setDebug(state.lodDebug); state.terrain.setUseColor(state.useColor);
                    FND.hf = new HeightField(index, { bin: (kind, name) => src.bin(tdir + name) }, state.terrain);
                }
                state.worldId = worldId;
            }
            // コース
            const cdir = wdir + (cinfo.dir || `courses/${courseId}`) + "/";
            const cj = await src.json(cdir + "course.json");
            const rname = cj.ribbon || "venusline_ribbon.json";
            const rm = await src.json(cdir + rname);
            if (rm.stride !== 13) throw new Error(`venusline_ribbon.json の stride が想定(13)と違います: ${rm.stride}`);
            const rbuf = await src.bin(cdir + (rm.file || "venusline_ribbon.bin"));
            let surf = null, gmeta = null, gbuf = null;
            if (cj.surface && cj.surface.file) {
                const info = await src.json(cdir + cj.surface.file);
                surf = { info, data: new Float32Array(await src.bin(cdir + (info.file || "surface.bin"))) };
            }
            if (cj.guardrail && cj.guardrail.file) {
                gmeta = await src.json(cdir + cj.guardrail.file);
                gbuf = await src.bin(cdir + (gmeta.file || "guardrail.bin"));
            }
            if (state.course) { state.course.dispose(); state.course = null; }
            if (state.guard) { state.guard.dispose(); state.guard = null; }
            state.course = buildCourse(rm, rbuf, surf, roadMat);
            if (gmeta) { state.guard = buildGuardrail(gmeta, gbuf); state.guard.setVisible(state.showGuard); }
            state.courseId = courseId;
            driveOnCourse(gmeta, gbuf);
            roadMat.setFloat("uSurf", state.showSurf ? 1 : 0);
            if (!state.terrain) {   // 地形が無い world: 道路の最低標高の少し下に、確認用の地面を置く
                let lo = 1e9, cx = 0, cz = 0;
                for (let i = 0; i < state.course.n; i++) { lo = Math.min(lo, state.course.pos[3 * i + 1]); cx += state.course.pos[3 * i]; cz += state.course.pos[3 * i + 2]; }
                const g = BABYLON.MeshBuilder.CreateGround("flatGround", { width: 30000, height: 30000 }, scene);
                g.position.set(cx / state.course.n, lo - 2, cz / state.course.n);
                const gm = new BABYLON.StandardMaterial("flatGroundMat", scene);
                gm.diffuseColor = new BABYLON.Color3(0.24, 0.36, 0.2); gm.specularColor = new BABYLON.Color3(0, 0, 0);
                g.material = gm; g.isPickable = false;
                clearGround(); state.ground = g;
            } else clearGround();
            state.fly.s = 0; state.roadDistTimer = 1e9;
            FND.road = new RoadFrame(state.course);
            FND.ground = new GroundRef(FND.road, FND.hf);
            if (probe.on) { probe.on = false; setProbe(true); }   // 新しいコースの始点に置き直す
            moverCourseChanged();                                   // 移動体も新しいコースの始点へ
            const sl = $("#vvPos"); if (sl) { sl.max = Math.floor(state.course.total); sl.value = 0; }
            drawMapBase();
            const gtxt = state.guard ? `ガードレール 支柱 ${state.guard.posts} 本` : "ガードレールなし";
            const lv = state.terrain ? `LOD ${state.terrain.index.levels.length} 段 / タイル ${state.terrain.index.levels.map((l) => l.tileCount).join("+")} 枚` : "地形なし";
            setStatus(`${state.src.label}: ${worldId} / ${courseId} — 道路 ${state.course.total.toFixed(0)} m / ${gtxt} / ${surf ? "路面: " + surfNames(surf) : "路面: 乾燥のみ"} / ${lv}`);
        } finally {
            state.loading = false;
        }
    }

    // ------------------------------------------------------------------
    // 確認用カメラ (道路に沿った飛行 / 自由カメラ) と 毎フレームの処理
    // ------------------------------------------------------------------
    const camTarget = new BABYLON.Vector3();
    function setFree(on) {
        const cv = engine.getRenderingCanvas();
        state.free = on;
        if (on) {
            const cur = scene.activeCamera;
            freeCam.position.copyFrom(cur.position);
            freeCam.setTarget(cur.getTarget());
            scene.activeCamera = freeCam;
            freeCam.attachControl(cv, true);
        } else {
            freeCam.detachControl();
            scene.activeCamera = flyCam;
        }
        const b = $("#vvFree"); if (b) b.textContent = on ? "飛行カメラへ (F)" : "自由カメラへ (F)";
    }

    scene.onBeforeRenderObservable.add(() => {
        const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
        const C = state.course;
        if (FND.hf) FND.hf.tick();
        if (C && mover.on && !state.free && FND.road && mover.core) {
            moverFrame(dt);
        } else if (C && probe.on && !state.free && FND.road) {
            probeFrame(dt);
        } else if (C && !state.free) {
            if (state.fly.playing) {
                state.fly.s += state.fly.speed * dt;
                if (state.fly.s > C.total) state.fly.s = C.closed ? state.fly.s - C.total : 0;
            }
            const p = C.at(state.fly.s - CFG.flyBack), q = C.at(state.fly.s + CFG.flyAhead);
            flyCam.position.set(p.x, p.y + CFG.flyUp, p.z);
            camTarget.set(q.x, q.y + 1.0, q.z);
            flyCam.setTarget(camTarget);
        }
        const cam = scene.activeCamera.position;
        roadMat.getEffect && roadMat.setVector3("uCamPos", cam);
        if (C) {
            state.roadDistTimer += dt;
            if (state.roadDistTimer > 0.25) { state.roadDistTimer = 0; state.roadDist = C.nearestDist(cam.x, cam.z); }
        }
        if (state.terrain) { state.terrain.lastRoadDist = state.roadDist; state.terrain.frame(cam, state.roadDist, dt); }
        trackSubject(dt);
        state.hudTimer += dt; state.mapTimer += dt; state.gaugeTimer = (state.gaugeTimer || 0) + dt;
        if (state.hudTimer > 0.2) { state.hudTimer = 0; if (ui.info) updateHud(); }
        if (state.mapTimer > (ui.map === "near" ? 0.1 : 0.15)) { state.mapTimer = 0; drawMap(); }
        if (state.gaugeTimer > 1 / 30) { state.gaugeTimer = 0; drawGauge(); }
    });

    function updateHud() {
        if (!hud) return;
        const C = state.course;
        if (!C) { hud.textContent = "データ未読み込み"; return; }
        if (mover.on && mover.core) { hud.textContent = moverHudText(); return; }
        if (probe.on && probe.info) { hud.textContent = probeHudText(); return; }
        const s = state.fly.s, a = C.at(s), i = a.i;
        let surfTxt = "乾燥";
        if (C.surf) {
            const g = C.surf.data[i * 3], r = C.surf.data[i * 3 + 1], t = C.surf.info.types[C.surf.data[i * 3 + 2] | 0];
            surfTxt = `${t ? t.name : "?"}  grip x${g.toFixed(2)}  転がり x${r.toFixed(2)}`;
        }
        const G = state.guard;
        const gtxt = G ? `左 ${G.has(s, "left") ? "あり" : "なし"} / 右 ${G.has(s, "right") ? "あり" : "なし"}${state.showGuard ? "" : " (非表示)"}` : "なし";
        const fl = C.flags[i], st = [(fl & 1) ? "橋" : "", (fl & 2) ? "トンネル" : "", (fl & 4) ? "谷" : ""].filter(Boolean).join("・") || "通常";
        let tx = "";
        if (state.terrain) {
            tx = "\nLOD " + state.terrain.stats().map((l) => `L${l.level}:${l.loaded}${l.loading ? "+" + l.loading : ""}`).join(" ") + `  道路まで ${state.roadDist.toFixed(0)} m`;
        }
        hud.textContent = `${state.courseId}  ${s.toFixed(0)} / ${C.total.toFixed(0)} m  標高 ${a.y.toFixed(1)} m  [${st}]\n路面: ${surfTxt}\nガードレール: ${gtxt}${tx}`;
    }

    // ------------------------------------------------------------------
    // HUD: 速度計 (画面中央上) / 地図 (右上) / 詳細情報 (右下) / パネル (左上, H で表示切替)
    // ------------------------------------------------------------------
    // 見ている対象 (運転中は車、それ以外は飛行の位置か自由カメラ) の位置・速度・向き
    const subj = { x: 0, z: 0, y: 0, init: false, vx: 0, vz: 0, speed: 0, hx: 0, hz: 1 };
    function subjectPoint() {
        if (mover.on && mover.core) return mover.vp;
        if (state.free || !state.course) return scene.activeCamera.position;
        return state.course.at(state.fly.s);
    }
    function trackSubject(dt) {
        if (!(dt > 0)) return;
        const p = subjectPoint();
        if (!subj.init) { subj.x = p.x; subj.z = p.z; subj.y = p.y; subj.init = true; }
        const k = 1 - Math.exp(-dt * 6);
        let vx = (p.x - subj.x) / dt, vz = (p.z - subj.z) / dt, vy = (p.y - subj.y) / dt;
        if (Math.hypot(vx, vz) > 3000) { vx = 0; vz = 0; vy = 0; }   // 瞬間移動 (位置の指定・復帰) は無視
        subj.vx += (vx - subj.vx) * k; subj.vz += (vz - subj.vz) * k;
        subj.speed += (Math.hypot(vx, vy, vz) - subj.speed) * k;
        subj.x = p.x; subj.z = p.z; subj.y = p.y;
        const h = Math.hypot(subj.vx, subj.vz);
        if (h > 1) { subj.hx = subj.vx / h; subj.hz = subj.vz / h; }
        else if (state.course && !state.free) {                      // 止まっているときはコースの向き
            const s = state.fly.s;
            const a = state.course.at(s), b = state.course.at(s + 3), l = Math.hypot(b.x - a.x, b.z - a.z);
            if (l > 1e-3) { subj.hx = (b.x - a.x) / l; subj.hz = (b.z - a.z) / l; }
        }
    }

    // ---- 速度計
    function speedKmh() {
        if (mover.on && mover.core) return (mover.play.on ? mover.play.smp.v || 0 : mover.core.v) * 3.6;
        if (!state.free && !state.fly.playing) return 0;
        return subj.speed * 3.6;
    }
    let gaugeMax = 240;
    function drawGauge() {
        if (!gaugeCv) return;
        const C = state.course;
        gaugeCv.style.display = C && ui.gauge ? "block" : "none";
        drawRacePanel(!!(C && ui.gauge && mover.on && mover.core), ui.panel ? 336 : 12);
        if (!C || !ui.gauge) return;
        const D = gaugeDpr, W = gaugeCv.width, H = gaugeCv.height, c = gaugeCv.getContext("2d");
        const v = speedKmh(), driving = drive.on && drive.car;
        // 目盛りの最大: 運転中は 240 (超えたら 60 刻みで広げる)、飛行・自由カメラは速さに合わせる
        const want = driving ? Math.max(240, Math.ceil(v * 1.1 / 60) * 60) : [60, 120, 240, 500, 1000, 1500, 3000].find((m) => m >= v * 1.1) || 3000;
        if (want > gaugeMax || (want < gaugeMax && v < gaugeMax * 0.35)) gaugeMax = want;
        const M = gaugeMax, major = M <= 120 ? 20 : M <= 300 ? 40 : M <= 600 ? 100 : M <= 1500 ? 250 : 500;
        c.clearRect(0, 0, W, H);
        // 背景
        c.fillStyle = "rgba(10,12,16,0.62)";
        c.beginPath(); c.roundRect ? c.roundRect(0, 0, W, H, 10 * D) : c.rect(0, 0, W, H); c.fill();
        const cx = W / 2, cy = 100 * D, R = 80 * D, a0 = Math.PI, a1 = Math.PI * 2;
        const ang = (x) => a0 + (a1 - a0) * Math.min(Math.max(x / M, 0), 1);
        // 目盛りの帯
        c.lineCap = "round";
        c.lineWidth = 9 * D; c.strokeStyle = "rgba(255,255,255,0.13)";
        c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
        if (v > 0.3) {
            const g = c.createLinearGradient(cx - R, 0, cx + R, 0);
            g.addColorStop(0, "#3ad17a"); g.addColorStop(0.6, "#f2d14b"); g.addColorStop(1, "#f2554b");
            c.strokeStyle = g; c.beginPath(); c.arc(cx, cy, R, a0, ang(v)); c.stroke();
        }
        c.lineCap = "butt";
        c.fillStyle = "rgba(255,255,255,0.75)"; c.strokeStyle = "rgba(255,255,255,0.6)";
        c.font = `${10 * D}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
        for (let x = 0; x <= M + 1e-6; x += major / 2) {
            const a = ang(x), isMaj = Math.abs(x / major - Math.round(x / major)) < 1e-6, r0 = R - (isMaj ? 17 : 12) * D;
            c.lineWidth = (isMaj ? 1.6 : 1) * D;
            c.beginPath(); c.moveTo(cx + Math.cos(a) * (R - 6 * D), cy + Math.sin(a) * (R - 6 * D)); c.lineTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); c.stroke();
            if (isMaj) c.fillText(String(x), cx + Math.cos(a) * (R - 27 * D), cy + Math.sin(a) * (R - 27 * D));
        }
        // 針
        const an = ang(v);
        c.strokeStyle = "#ff6b4a"; c.lineWidth = 2.5 * D;
        c.beginPath(); c.moveTo(cx + Math.cos(an) * 14 * D, cy + Math.sin(an) * 14 * D); c.lineTo(cx + Math.cos(an) * (R - 4 * D), cy + Math.sin(an) * (R - 4 * D)); c.stroke();
        // 数字
        c.fillStyle = "#fff"; c.font = `bold ${34 * D}px sans-serif`; c.textBaseline = "alphabetic";
        c.fillText(String(Math.round(v)), cx, cy - 8 * D);
        c.font = `${11 * D}px sans-serif`; c.fillStyle = "rgba(255,255,255,0.75)";
        c.fillText("km/h", cx, cy + 6 * D);
        // 左上: モード / 右上: 状態
        c.font = `${11 * D}px sans-serif`; c.textBaseline = "top";
        const mode = mover.on && mover.core ? moverLabel() : driving ? (useV4() ? drive.car.label || "運転" : `運転 ${drive.drivetrain}`) : state.free ? "自由カメラ" : (state.fly.playing && state.fly.speed > 0 ? "自動運転" : "自動運転 (停止)");
        c.textAlign = "left"; c.fillStyle = "rgba(255,255,255,0.85)"; c.fillText(mode, 9 * D, 7 * D);
        const badges = [];
        if (driving && drive.auto) badges.push(["自動", "#7fd3ff"]);
        if (driving && drive.paused) badges.push(["一時停止", "#ffd34d"]);
        if (driving && !drive.ready) badges.push(["地形待ち", "#ffd34d"]);
        if (mover.on && !mover.ready) badges.push(["読み込み中", "#ffd34d"]);
        if (mover.on && mover.paused) badges.push(["一時停止", "#ffd34d"]);
        const V = driving ? drive.car.car : null;
        if (V && V.tcsActive) badges.push(["TCS", "#ffb04d"]);
        if (V && V.isDrifting) badges.push(["DRIFT", "#ff7ad9"]);
        const loading = state.terrain ? state.terrain.levels.reduce((n, L) => n + L.loading.size, 0) + state.terrain.queue.length : 0;
        if (loading) badges.push([`読込 ${loading}`, "rgba(255,255,255,0.6)"]);
        c.textAlign = "right";
        let bx = W - 9 * D;
        for (const [t, col] of badges.reverse()) { c.fillStyle = col; c.fillText(t, bx, 7 * D); bx -= c.measureText(t).width + 8 * D; }
        // 運転中: アクセル (右) とブレーキ (左) の棒
        if (driving) {
            let thr = 0, brk = 0;
            const inp = V && V.input ? V.input : drive.lastInp;
            if (inp) { thr = Math.max(0, +inp.throttle || 0); brk = Math.max(+inp.brake || 0, +(inp.handbrake ?? inp.hand) || 0, Math.max(0, -(+inp.throttle || 0))); }
            const bh = 56 * D, bw = 6 * D, by = cy - bh + 4 * D;
            const bar = (x, f, col) => {
                c.fillStyle = "rgba(255,255,255,0.15)"; c.fillRect(x, by, bw, bh);
                c.fillStyle = col; c.fillRect(x, by + bh * (1 - f), bw, bh * f);
            };
            bar(12 * D, Math.min(brk, 1), "#f2554b");
            bar(W - 12 * D - bw, Math.min(thr, 1), "#3ad17a");
        }
        // 下: コースの進み具合
        const s = driving && drive.pinfo && drive.pinfo.valid ? drive.pinfo.s : state.fly.s;
        const f = C.total > 0 ? Math.min(Math.max(s / C.total, 0), 1) : 0;
        const py = H - 11 * D, px0 = 12 * D, pw = W - 24 * D;
        c.fillStyle = "rgba(255,255,255,0.18)"; c.fillRect(px0, py, pw, 3 * D);
        c.fillStyle = "#ffd34d"; c.fillRect(px0, py, pw * f, 3 * D);
        c.font = `${10 * D}px sans-serif`; c.fillStyle = "rgba(255,255,255,0.8)"; c.textBaseline = "bottom";
        c.textAlign = "left"; c.fillText(state.courseId || "", px0, py - 2 * D);
        c.textAlign = "right"; c.fillText(`${(s / 1000).toFixed(2)} / ${(C.total / 1000).toFixed(2)} km`, px0 + pw, py - 2 * D);
    }

    // ---- 地図 (全体 / 周辺 / なし。周辺はホイールで拡大縮小)
    let mapWholeT = null;
    const mapHeading = { a: 0, t: 0 };   // 周辺の地図の向き (上 = この方位角 [rad]。x 方向が +90°)
    function mapXform() {
        const C = state.course;
        let x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18;
        for (let i = 0; i < C.n; i++) { x0 = Math.min(x0, C.pos[3 * i]); x1 = Math.max(x1, C.pos[3 * i]); z0 = Math.min(z0, C.pos[3 * i + 2]); z1 = Math.max(z1, C.pos[3 * i + 2]); }
        const W = mapCv.width, Hh = mapCv.height, pad = 10 * mapDpr, k = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1), (Hh - 2 * pad) / Math.max(z1 - z0, 1));
        const ox = (W - k * (x1 - x0)) / 2 - k * x0, oy = (Hh + k * (z1 - z0)) / 2 + k * z0;
        // px / py は (x, z) の両方を受け取る (周辺の地図は回すので)。dir: 水平の向き (vx, vz) → 地図上の向き [du, dv]
        mapWholeT = { k, px: (x, z) => ox + k * x, py: (x, z) => oy - k * z, inv: (u, v) => ({ x: (u - ox) / k, z: (oy - v) / k }), dir: (vx, vz) => [vx, -vz] };
    }
    const slipAt = (C, i) => C.surf && C.surf.data[i * 3] < 0.95;
    function strokeCourse(b, C, T, step, filter) {
        const D = mapDpr;
        b.lineCap = "round"; b.lineJoin = "round";
        for (let pass = 0; pass < 2; pass++) {   // 0: 通常 1: 滑りやすい所 (上に重ねる)
            b.strokeStyle = pass ? "#6cc6ff" : "#b8c2c8";
            b.lineWidth = (pass ? 3 : 2) * D * (T.k > 0.5 ? 1.6 : 1);
            b.beginPath();
            for (let i = 0; i + step < C.n; i += step) {
                if (!!slipAt(C, i) !== !!pass) continue;
                if (filter && !filter(i)) continue;
                const ax = C.pos[3 * i], az = C.pos[3 * i + 2], bx = C.pos[3 * (i + step)], bz = C.pos[3 * (i + step) + 2];
                b.moveTo(T.px(ax, az), T.py(ax, az));
                b.lineTo(T.px(bx, bz), T.py(bx, bz));
            }
            b.stroke();
        }
        const dot = (i, col) => { const x = C.pos[3 * i], z = C.pos[3 * i + 2]; b.fillStyle = col; b.beginPath(); b.arc(T.px(x, z), T.py(x, z), 4 * D, 0, 7); b.fill(); };
        if (!C.closed) dot(C.n - 1, "#f55");
        dot(0, "#4f4");
    }
    function drawMapBase() {
        if (!mapCv || !state.course) return;
        mapXform();
        const C = state.course;
        mapBase = document.createElement("canvas"); mapBase.width = mapCv.width; mapBase.height = mapCv.height;
        const b = mapBase.getContext("2d");
        b.fillStyle = "rgba(20,24,28,0.85)"; b.fillRect(0, 0, mapBase.width, mapBase.height);
        strokeCourse(b, C, mapWholeT, Math.max(1, Math.floor(C.n / 2000)));
        drawMap();
    }
    function drawMap() {
        if (!mapCv || !state.course) return;
        if (mapBox) mapBox.style.display = ui.map === "off" ? "none" : "block";
        if (ui.map === "off") return;
        const C = state.course, c = mapCv.getContext("2d"), D = mapDpr, W = mapCv.width, H = mapCv.height;
        const p = subjectPoint();
        if (ui.map === "near") {
            // 進む向きが上になるように回す。向きは急に回らないよう、なめらかに追う
            const now = performance.now(), want = Math.atan2(subj.hx, subj.hz);
            if (mapHeading.t === 0 || now - mapHeading.t > 1000) mapHeading.a = want;
            else {
                const d = Math.atan2(Math.sin(want - mapHeading.a), Math.cos(want - mapHeading.a));
                mapHeading.a += d * (1 - Math.exp(-(now - mapHeading.t) / 1000 * 5));
            }
            mapHeading.t = now;
            const hx = Math.sin(mapHeading.a), hz = Math.cos(mapHeading.a), rx = hz, rz = -hx;   // 前 (地図の上) と右
            const k = (Math.min(W, H) / 2 - 8 * D) / ui.mapRadius, cx0 = W / 2, cy0 = H / 2, px0 = p.x, pz0 = p.z;
            mapT = {
                k,
                px: (x, z) => cx0 + k * ((x - px0) * rx + (z - pz0) * rz),
                py: (x, z) => cy0 - k * ((x - px0) * hx + (z - pz0) * hz),
                inv: (u, v) => { const a = (u - cx0) / k, b = (cy0 - v) / k; return { x: px0 + a * rx + b * hx, z: pz0 + a * rz + b * hz }; },
                dir: (vx, vz) => [vx * rx + vz * rz, -(vx * hx + vz * hz)],
            };
            c.fillStyle = "rgba(20,24,28,0.85)"; c.fillRect(0, 0, W, H);
            const r2 = (ui.mapRadius * 1.6) ** 2;
            strokeCourse(c, C, mapT, Math.max(1, Math.floor(ui.mapRadius / 400)), (i) => {
                const dx = C.pos[3 * i] - p.x, dz = C.pos[3 * i + 2] - p.z; return dx * dx + dz * dz < r2;
            });
            // 縮尺
            const nice = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((m) => m * k >= W * 0.22) || 5000;
            c.strokeStyle = "#fff"; c.lineWidth = 1.5 * D; c.beginPath();
            c.moveTo(8 * D, H - 8 * D); c.lineTo(8 * D + nice * k, H - 8 * D); c.stroke();
            c.fillStyle = "#fff"; c.font = `${10 * D}px sans-serif`; c.textAlign = "left"; c.textBaseline = "bottom";
            c.fillText(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, 8 * D, H - 11 * D);
        } else {
            if (!mapBase) { drawMapBase(); return; }
            mapT = mapWholeT;
            c.drawImage(mapBase, 0, 0);
        }
        // 北 (周辺の地図は回っているので、北の向きを矢印で示す)
        c.fillStyle = "rgba(255,255,255,0.8)"; c.font = `bold ${10 * D}px sans-serif`;
        if (ui.map === "near") {
            const [nu, nv] = mapT.dir(0, 1), ccx = W - 20 * D, ccy = 20 * D, r = 8 * D;
            c.strokeStyle = "rgba(255,255,255,0.8)"; c.lineWidth = 1.5 * D;
            c.beginPath(); c.moveTo(ccx - nu * r * 0.7, ccy - nv * r * 0.7); c.lineTo(ccx + nu * r * 0.7, ccy + nv * r * 0.7); c.stroke();
            c.beginPath(); c.moveTo(ccx + nu * r, ccy + nv * r); c.lineTo(ccx + nu * r * 0.35 - nv * r * 0.35, ccy + nv * r * 0.35 + nu * r * 0.35);
            c.lineTo(ccx + nu * r * 0.35 + nv * r * 0.35, ccy + nv * r * 0.35 - nu * r * 0.35); c.closePath(); c.fill();
            c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("N", ccx + nu * r * 1.75, ccy + nv * r * 1.75);
        } else {
            c.textAlign = "right"; c.textBaseline = "top";
            c.fillText("N↑", W - 6 * D, 5 * D);
        }
        // 現在地 (進む向きの三角) とカメラ
        const ux = mapT.px(p.x, p.z), uy = mapT.py(p.x, p.z), [hx, hy] = mapT.dir(subj.hx, subj.hz), s = 7 * D;
        c.fillStyle = "#ffd34d"; c.strokeStyle = "#000"; c.lineWidth = 1 * D;
        c.beginPath();
        c.moveTo(ux + hx * s * 1.5, uy + hy * s * 1.5);
        c.lineTo(ux - hx * s + hy * s * 0.8, uy - hy * s - hx * s * 0.8);
        c.lineTo(ux - hx * s * 0.4, uy - hy * s * 0.4);
        c.lineTo(ux - hx * s - hy * s * 0.8, uy - hy * s + hx * s * 0.8);
        c.closePath(); c.fill(); c.stroke();
        {
            const cam = scene.activeCamera.position;
            c.strokeStyle = "rgba(255,255,255,0.9)"; c.lineWidth = 1.5 * D; c.beginPath(); c.arc(mapT.px(cam.x, cam.z), mapT.py(cam.x, cam.z), 4.5 * D, 0, 7); c.stroke();
        }
        if (mapCap) mapCap.textContent = ui.map === "near" ? `周辺 (進む向きが上・半径 ${ui.mapRadius} m・ホイールで拡大縮小)  N: 切替` : "全体  N: 切替  クリックで移動";
    }

    // ------------------------------------------------------------------
    // UI (Playgroundの画面にHTMLを重ねる)
    // ------------------------------------------------------------------
    function setGuard(on) { state.showGuard = on; if (state.guard) state.guard.setVisible(on); const e = $("#vvGuard"); if (e) e.checked = on; }
    function setSurf(on) { state.showSurf = on; roadMat.setFloat("uSurf", on ? 1 : 0); const e = $("#vvSurf"); if (e) e.checked = on; }
    function setLod(on) { state.lodDebug = on; if (state.terrain) state.terrain.setDebug(on); const e = $("#vvLod"); if (e) e.checked = on; }

    if (typeof document !== "undefined") {
        ["vvPanel", "vvHud", "vvMapBox", "vvGauge", "vvToast", "vvHint", "vvGoal", "vvMoverMsg", "vvMoverGuide", "vvMoverFade", "vvRace", "vvTarget", "vvSlide", "vvSplit0", "vvSplit1", "vvSplit2", "vvSplit3"].forEach((id) => { const o = document.getElementById(id); if (o) o.remove(); });
        panel = document.createElement("div");
        panel.id = "vvPanel";
        panel.style.cssText = "position:fixed;left:8px;top:8px;z-index:20;background:rgba(0,0,0,.66);color:#fff;font:12px/1.55 sans-serif;padding:8px 10px;border-radius:6px;width:300px;max-height:96vh;overflow:auto";
        panel.innerHTML = `
            <div style="font-weight:bold;margin-bottom:4px">ROAD ビューア</div>
            <div>データ <select id="vvSrc" style="width:200px"></select> <button id="vvSrcDel" class="vvS" title="選んでいる URL を一覧から消す">消す</button></div>
            <div style="margin-top:3px">URL <input id="vvBase" style="width:200px" placeholder="worlds.json のあるフォルダの URL"> <button id="vvUrl" class="vvS">追加</button></div>
            <div style="margin-top:6px">world <select id="vvWorld" style="width:230px"></select><br>
              コース <select id="vvCourse" style="width:230px"></select><br>
              形式 <select id="vvGame" style="width:190px">${modeOptionsHtml()}</select> (Q)</div>
            <div id="vvStatus" style="margin:6px 0;color:#9fe"></div>
            <div style="margin-top:6px;border-top:1px solid #777;padding-top:6px">
              <div style="display:grid;grid-template-columns:52px 1fr;gap:3px 4px;align-items:center">
              <span>機体</span><span><select id="vvVeh" style="width:160px">${vehicleOptionsHtml()}</select> <button id="vvMoverGo" class="vvS">走る (J)</button></span>
              <span>形</span><span><button id="vvLook" class="vvS">形 (M)</button></span>
              <span id="vvAsL" style="display:none">アシスト</span><span id="vvAsR" style="display:none"><select id="vvAssist" class="vvS">${[["easy", "やさしい"], ["normal", "ふつう"], ["expert", "上級・層なし"]].map(([k, n]) => `<option value="${k}"${k === drive.assist ? " selected" : ""}>${n} (${k})</option>`).join("")}</select> (車)</span>
              <span>キー</span><span><select id="vvKeys" class="vvS" style="width:160px">${Object.entries(KEY_LAYOUTS).map(([k, L]) => `<option value="${k}"${KEYS === L ? " selected" : ""}>${L.name}</option>`).join("")}</select></span>
              <span id="vvAutoL">速さ</span><span id="vvAutoR"><input id="vvSpeed" type="range" min="0" max="400" step="5" value="${CFG.flySpeed}" style="width:130px"> <span id="vvSpeedV">${CFG.flySpeed}</span> m/s ([ ])</span>
              <span id="vvDrvL" style="display:none">ライバル</span><span id="vvDrvR" style="display:none"><input id="vvRiv" type="range" min="0" max="${DRIVE_TRAFFIC.maxCount}" step="1" value="${DRIVE_TRAFFIC.count}" style="width:80px"> <span id="vvRivV">${DRIVE_TRAFFIC.count}</span> 台 <label><input id="vvOnc" type="checkbox" checked> 対向車</label> <label><input id="vvHit" type="checkbox" checked> 衝突</label></span>
              <span>録画</span><span><button id="vvRec" class="vvS">● 録画 (O)</button> <button id="vvRepPlay" class="vvS">▶ 再生 (L)</button> <button id="vvRepSave" class="vvS">書き出し</button> <button id="vvRepLoad" class="vvS">読み込み</button></span>
              <span>ゴースト</span><span><button id="vvGhostSave" class="vvS">書き出し</button> <button id="vvGhostLoad" class="vvS">読み込み</button> <button id="vvGhostSet" class="vvS" title="今の録画をゴーストに">録画 → ゴースト</button> <button id="vvGhostGet" class="vvS" title="ゴーストを今の録画に">ゴースト → 録画</button></span>
              <span></span><span><span id="vvGhostInfo" style="opacity:.8"></span> <button id="vvBestDel" class="vvS" style="display:none;color:#b00">ベストレコードを削除</button></span>
              </div><style>#vvPanel .vvS{font-size:11px;padding:1px 5px;margin:1px 0}</style><input id="vvRepFile" type="file" accept=".json,application/json" style="display:none"><input id="vvGhostFile" type="file" accept=".json,application/json" style="display:none">
            </div>
            <div style="margin-top:6px;border-top:1px solid #777;padding-top:6px;opacity:.85;display:grid;grid-template-columns:52px 1fr;gap:2px 4px">
              <span>走る</span><span id="vvKeysRun">${keyHelpHtml()}</span>
              <span>選ぶ</span><span><b>J</b> 走る / やめる・<b>1</b>～<b>8</b> 機体 (一覧の [ ] の番号)・<b>9</b> <b>0</b> 前 / 次の機体・<b>Q</b> 形式</span>
              <span>途中で</span><span><b>R</b> 直前のチェックポイントへ・<b>Backspace</b> スタートから・<b>C</b> 視点 (車は「後方 (固定)」も)・<b>P</b> 一時停止・<b>M</b> 形</span>
              <span>録画</span><span><b>O</b> 録画・<b>L</b> 再生 (←→ 5 秒・↑↓ 速さ・P 一時停止・C 視点 8 種・V 4 分割)</span>
              <span>自動運転</span><span><b>[</b> <b>]</b> 速さ (0 で止まる)</span>
              <span>表示</span><span><b>H</b> パネル・<b>N</b> 地図 (全体・周辺・なし)・<b>I</b> 詳細・<b>U</b> 速度計</span>
              <span>地図</span><span>緑 始点・赤 終点・青 滑りやすい所・黄 現在地・白丸 カメラ。クリックで移動</span>
              <span>確認用</span><span><b>K</b> プローブ (↑↓←→ 移動・Q/E 高さ・[ ] 速さ・1～4 LOD)</span>
            </div>`;
        document.body.appendChild(panel);
        // 地図 (右上)
        mapBox = document.createElement("div");
        mapBox.id = "vvMapBox";
        mapBox.style.cssText = "position:fixed;right:8px;top:8px;z-index:20;background:rgba(0,0,0,.5);padding:4px;border-radius:6px";
        mapDpr = Math.min(window.devicePixelRatio || 1, 2);
        mapBox.innerHTML = `<canvas id="vvMap" width="${Math.round(250 * mapDpr)}" height="${Math.round(210 * mapDpr)}" style="width:250px;height:210px;display:block;border-radius:4px;cursor:crosshair"></canvas>
            <div id="vvMapCap" style="font:11px sans-serif;color:#ddd;padding:3px 2px 0;max-width:250px"></div>`;
        document.body.appendChild(mapBox);
        mapCap = mapBox.querySelector("#vvMapCap");
        // 速度計 (中央上)
        gaugeDpr = Math.min(window.devicePixelRatio || 1, 2);
        gaugeCv = document.createElement("canvas");
        gaugeCv.id = "vvGauge";
        gaugeCv.width = Math.round(240 * gaugeDpr); gaugeCv.height = Math.round(150 * gaugeDpr);
        gaugeCv.style.cssText = "position:fixed;left:50%;top:8px;transform:translateX(-50%);width:240px;height:150px;z-index:19;pointer-events:none";
        document.body.appendChild(gaugeCv);
        // パネルを隠しているときのお知らせ (左上) と、キーの案内 (左下)
        toast = document.createElement("div");
        toast.id = "vvToast";
        toast.style.cssText = "position:fixed;left:8px;top:8px;z-index:21;max-width:40vw;background:rgba(0,0,0,.72);color:#9fe;font:12px/1.5 sans-serif;padding:6px 10px;border-radius:6px;display:none";
        document.body.appendChild(toast);
        hintBox = document.createElement("div");
        hintBox.id = "vvHint";
        hintBox.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:20;background:rgba(0,0,0,.45);color:#ddd;font:11px sans-serif;padding:3px 8px;border-radius:5px;pointer-events:none";
        hintBox.textContent = "H パネル  N 地図  I 詳細  U 速度計";
        document.body.appendChild(hintBox);
        hud = document.createElement("pre");
        hud.id = "vvHud";
        hud.style.cssText = "position:fixed;right:8px;bottom:8px;z-index:20;margin:0;background:rgba(0,0,0,.6);color:#fff;font:11px/1.45 monospace;padding:6px 8px;border-radius:6px";
        document.body.appendChild(hud);
        mapCv = mapBox.querySelector("#vvMap");
        const applyUi = () => {
            panel.style.display = ui.panel ? "block" : "none";
            hud.style.display = ui.info ? "block" : "none";
            mapBox.style.display = ui.map === "off" || !state.course ? "none" : "block";
            hintBox.style.display = ui.panel ? "none" : "block";
            if (ui.panel) toast.style.display = "none";
            if (ui.info) updateHud();
            drawMap(); drawGauge();
            saveUi();
        };
        mapCv.addEventListener("wheel", (e) => {   // 周辺の地図: ホイールで拡大縮小
            if (ui.map !== "near") return;
            e.preventDefault();
            const steps = [100, 200, 300, 500, 800, 1200, 2000, 3000, 5000];
            let i = steps.findIndex((v) => v >= ui.mapRadius); if (i < 0) i = steps.length - 1;
            ui.mapRadius = steps[Math.min(Math.max(i + (e.deltaY > 0 ? 1 : -1), 0), steps.length - 1)];
            drawMap(); saveUi();
        }, { passive: false });
        const run = (fn) => fn().catch((e) => { console.error(e); setStatus("エラー: " + e.message); });
        // データの一覧: "demo" と、追加した URL (新しい順)。選ぶとすぐ読み込む。読めなかったら前の選択に戻す
        const SRC_KEY = "venuslineViewer.dataBases";
        let srcList = [], srcCur = "demo";
        try { srcList = JSON.parse(localStorage.getItem(SRC_KEY) || "null"); } catch (e) { srcList = null; }
        if (!Array.isArray(srcList)) {   // 以前の 1 つだけの保存 (venuslineViewer.dataBase) と、設定の dataBase から始める
            srcList = [];
            try { const v = localStorage.getItem("venuslineViewer.dataBase"); if (v) srcList.push(v); } catch (e) { /* 保存できない環境 */ }
            if (CFG.dataBase && !srcList.includes(CFG.dataBase)) srcList.push(CFG.dataBase);
        }
        const saveSrc = () => { try { localStorage.setItem(SRC_KEY, JSON.stringify(srcList)); } catch (e) { /* 保存できない環境 */ } };
        const drawSrc = () => {
            const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
            $("#vvSrc").innerHTML = '<option value="demo">デモ (組み込み)</option>' + srcList.map((u) => `<option value="${esc(u)}" title="${esc(u)}">${esc(u.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</option>`).join("");
            $("#vvSrc").value = srcCur;
            $("#vvSrcDel").disabled = srcCur === "demo";
        };
        const useSrc = (key) => run(async () => {
            const prev = srcCur;
            try { await loadSource(key === "demo" ? makeDemoSource() : makeUrlSource(key)); srcCur = key; }
            catch (e) { srcCur = prev; drawSrc(); throw e; }
            if (key !== "demo") { srcList = [key, ...srcList.filter((u) => u !== key)]; saveSrc(); }
            drawSrc();
        });
        const addUrl = () => { const v = $("#vvBase").value.trim(); if (!v) return; useSrc(v).then(() => { if (srcCur === v) $("#vvBase").value = ""; }); };
        $("#vvSrc").onchange = (e) => { useSrc(e.target.value); e.target.blur(); };
        $("#vvUrl").onclick = addUrl;
        $("#vvBase").onkeydown = (e) => { if (e.key === "Enter") addUrl(); };
        $("#vvSrcDel").onclick = () => {
            if (srcCur === "demo") return;
            srcList = srcList.filter((u) => u !== srcCur); saveSrc();
            useSrc("demo");
        };
        drawSrc();
        $("#vvWorld").onchange = (e) => run(() => selectWorld(e.target.value));
        $("#vvCourse").onchange = (e) => run(() => loadCourse(state.worldId, e.target.value));
        $("#vvSpeed").oninput = (e) => { state.fly.speed = parseFloat(e.target.value); state.fly.playing = true; $("#vvSpeedV").textContent = state.fly.speed; };
        mapCv.onclick = (e) => {
            if (!state.course || !mapT) return;
            const r = mapCv.getBoundingClientRect(), p = mapT.inv((e.clientX - r.left) * mapCv.width / r.width, (e.clientY - r.top) * mapCv.height / r.height);
            const C = state.course;
            let best = 1e18, bi = 0;
            for (let i = 0; i < C.n; i++) { const dx = C.pos[3 * i] - p.x, dz = C.pos[3 * i + 2] - p.z, d2 = dx * dx + dz * dz; if (d2 < best) { best = d2; bi = i; } }
            state.fly.s = C.dist[bi];
            if (state.free) setFree(false);
        };
        panel.addEventListener("click", (e) => { if (e.target.tagName === "BUTTON") e.target.blur(); });
        $("#vvVeh").onchange = (e) => { pickVehicle(e.target.value); e.target.blur(); };
        $("#vvMoverGo").onclick = () => setMover(!mover.on);
        $("#vvLook").onclick = (e) => { if (!mover.on) setMover(true); nextLook(); e.target.blur(); };
        $("#vvKeys").onchange = (e) => { setKeyLayout(e.target.value); e.target.blur(); };
        $("#vvAssist").onchange = (e) => { setAssistLevel(e.target.value); try { localStorage.setItem("vvCarAssist", drive.assist); } catch (er) { /* 保存できない環境 */ } e.target.blur(); };
        syncLookButton();
        $("#vvGame").onchange = (e) => { setMoverMode(e.target.value); e.target.blur(); };
        $("#vvRec").onclick = () => { if (!mover.on) setMover(true); toggleRecord(); };
        $("#vvRepPlay").onclick = () => toggleReplay();
        $("#vvRepSave").onclick = () => exportReplay();
        $("#vvGhostSet").onclick = () => recordToGhost();
        $("#vvGhostGet").onclick = () => ghostToRecord();
        $("#vvGhostSave").onclick = () => exportGhost();
        $("#vvGhostLoad").onclick = () => $("#vvGhostFile").click();
        $("#vvGhostFile").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) run(() => importGhost(f)); };
        $("#vvBestDel").onclick = () => deleteBestAndGhost();
        updateGhostPanel();
        $("#vvRepLoad").onclick = () => $("#vvRepFile").click();
        $("#vvRepFile").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) run(() => importReplay(f)); };
        $("#vvRiv").oninput = (e) => { $("#vvRivV").textContent = e.target.value; };
        $("#vvRiv").onchange = (e) => { setDriveTraffic(parseInt(e.target.value), null, null); e.target.blur(); };
        $("#vvOnc").onchange = (e) => { setDriveTraffic(null, e.target.checked, null); e.target.blur(); };
        $("#vvHit").onchange = (e) => { setDriveTraffic(null, null, e.target.checked); e.target.blur(); };
        syncPanelRows();
        const setAuto = (on) => { drive.auto = on; };
        const DRIVE_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", " "].concat(useV4() ? ["Shift", "Control"] : []);
        const onKeyUp = (e) => {
            const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
            probe.keys.delete(k);
            mover.keys.delete(e.code);
            if (DRIVE_KEYS.includes(k) && drive.on) { drive.keys.delete(k); e.preventDefault(); }
        };
        const onBlur = () => { drive.keys.clear(); probe.keys.clear(); mover.keys.clear(); };
        const onKey = (e) => {
            if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "checkbox" && e.target.type !== "range") return;
            const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
            if (e.code === "KeyJ" && !(e.ctrlKey || e.metaKey || e.altKey)) { setMover(!mover.on); e.preventDefault(); return; }
            if (!mover.on && !probe.on && !drive.on && e.code === "KeyQ" && !(e.ctrlKey || e.metaKey || e.altKey)) { cycleMoverMode(); return; }
            if (mover.on && !state.free) {
                if ((e.ctrlKey || e.metaKey || e.altKey) && !moverModOk(e)) return;   // ブラウザ・OS のショートカットを妨げない (割り当て space の Ctrl / Option + 走るキーは受ける)
                if (mover.play.on && replayKey(e.code)) { e.preventDefault(); return; }   // 再生中
                if (e.code === "KeyO") { toggleRecord(); return; }
                if (e.code === "KeyL") { toggleReplay(); return; }
                if (e.code === "KeyQ") { cycleMoverMode(); return; }
                if (MOVER_CODES.includes(e.code)) { mover.keys.add(e.code); e.preventDefault(); return; }
                if (e.code === "KeyR") { respawnMover(); return; }
                if (e.code === "Backspace") { restartFromStart(); e.preventDefault(); return; }
                if (e.code === "KeyC") { nextMoverCam(); return; }
                if (e.code === "KeyP") { mover.paused = !mover.paused; return; }
                if (e.code === "KeyM") { nextLook(); return; }
                if (/^Digit[1-8]$/.test(e.code)) { selectMoverSlot(+e.code.slice(5)); return; }
                if (e.code === "Digit9") { selectMoverStep(-1); return; }
                if (e.code === "Digit0") { selectMoverStep(1); return; }
                if (e.code === "Space") { e.preventDefault(); return; }
            }
            if (probe.on && !drive.on && !state.free) {
                if (PROBE_KEYS.includes(k)) { probe.keys.add(k); e.preventDefault(); return; }
                if (/^[1-4]$/.test(k)) { probe.level = Math.min(+k - 1, FND.hf ? FND.hf.levels.length - 1 : 0); probe.prefetchTimer = 1e9; return; }
                if (k === "]") { probe.speed = Math.min(probe.speed * 1.5, 400); return; }
                if (k === "[") { probe.speed = Math.max(probe.speed / 1.5, 2); return; }
            }
            if (k === "k") { setProbe(!probe.on); return; }
            if (drive.on && !state.free && DRIVE_KEYS.includes(k)) { drive.keys.add(k); if (k !== " " && k !== "Shift" && k !== "Control") setAuto(false); e.preventDefault(); return; }
            if (k === "h") { ui.panel = !ui.panel; applyUi(); }
            else if (k === "n") { ui.map = { whole: "near", near: "off", off: "whole" }[ui.map] || "whole"; applyUi(); }
            else if (k === "i") { ui.info = !ui.info; applyUi(); }
            else if (k === "u") { ui.gauge = !ui.gauge; applyUi(); }
            else if (k === "]") { state.fly.speed = Math.min(Math.max(state.fly.speed * 1.5, 5), 400); $("#vvSpeed").value = state.fly.speed; $("#vvSpeedV").textContent = Math.round(state.fly.speed); }
            else if (k === "[") { state.fly.speed = state.fly.speed <= 5 ? 0 : Math.max(state.fly.speed / 1.5, 5); $("#vvSpeed").value = state.fly.speed; $("#vvSpeedV").textContent = Math.round(state.fly.speed); }
        };
        window.addEventListener("keydown", onKey);
        window.addEventListener("keyup", onKeyUp);
        window.addEventListener("blur", onBlur);
        applyUi();
        scene.onDisposeObservable.add(() => { clearTimeout(toastTimer); [panel, hud, mapBox, gaugeCv, toast, hintBox].forEach((o) => o && o.remove()); window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur); });
    }

    // 既定: デモで起動
    try { await loadSource(makeDemoSource()); } catch (e) { console.error(e); setStatus("エラー: " + e.message); }

    // テストや拡張用に公開
    scene.metadata = { state, CFG, TerrainLOD, loadSource, loadCourse, selectWorld, makeDemoSource, makeUrlSource, makeFolderSource, setFree, setGuard, setSurf, setLod, drive, setDrivetrain, setAssistLevel, GroundQuery, V4CarAdapter, Vehicle4, RoadFrame, ProgressTracker, HeightField, GroundRef, FND, probe, setProbe, moverMeshes, moverRaw, useLook, nextLook, LOOKS, setKeyLayout, KEY_LAYOUTS, setDriveTraffic, syncPanelRows, cycleMoverMode, MoverCore, CarCore, carAvailable, pickVehicle, moverSlots, MOVER_MODES, setMoverMode, setSplit, makeGhost, ghostStore, setupRaceField, raceStandings, RACE_SETUP, comProfile, RaceAI, capOf, carPerf, playerCap, raceAdapt, COM_PACE, putGhost, recordToGhost, ghostToRecord, exportGhost, importGhost, deleteBestAndGhost, Traffic, DRIVE_TRAFFIC, ReplayTrack, REPLAY_OPTIONS, recStart, recStop, startReplay, stopReplay, exportReplay, importReplay, IntentShaper, VEHICLE_CLASSES, VEHICLE_VARIANTS, VEHICLE_PROFILES, buildVehicleProfiles, addVehicleVariant, MOVER_SLOTS, mover, setMover, selectMover, moverHudText, probeHudText, RailIndex, RaceRun, RACE_OPTIONS };
    return scene;
};
