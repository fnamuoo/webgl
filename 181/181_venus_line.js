// 181.ビーナスライン 走行ゲーム

// ######################################################################

export var createScene_test_4502 = async function () {
// =====================================================================
// ビーナスライン 走行ゲーム : 地形タイル読み込み + LOD選択 + 道路ribbon + 自動走行
//   Babylon.js 9 Playground (JavaScript) 用。全体を貼り付けて Run。
//   * 既定は「デモデータ」(同じ形式のタイルをその場で生成)。実データは画面左上のパネルから
//       - ローカルファイル : terrain/ フォルダと venusline_ribbon.json + .bin を選ぶ(サーバ不要)
//       - URL              : CORS を許可したサーバから読む
//   * 色タイル(venusline_texture.py の出力 terrain/color/ と terrain_color.json)があれば自動で使います。
//   * 操作: ↑/↓ 速度  Space 一時停止  F 自由カメラ(WASD+マウス)  L LOD色分け  C 色タイルの入/切  R 最初から
//   * デモデータはタイルの生成が重いため、新しいタイルが必要になるたびに少しカクつきます(実データでは起きません)。
// =====================================================================
//export var createScene = async function () {
    // ------------------------------------------------------------------
    // 設定
    // ------------------------------------------------------------------
    const CFG = {
        terrainBase: "http://localhost:8080/terrain/",   // URLモード: terrain_index.json のあるフォルダ
        ribbonBase: "http://localhost:8080/output/",     // URLモード: venusline_ribbon.json/.bin のあるフォルダ
        ringScale: 0.8,        // LODリングの外径 = タイル出力時の範囲(radius) x この値
        edgeMargin: 20,        // カメラが道路から離れたとき、細かいLODを使う範囲をこの分だけ控える[m]
        overlapCells: 2,       // 粗いLODを細かいLODの下に潜り込ませる幅 (粗いLODの格子の何個分か)
        planInterval: 0.25,    // タイルの要否を判定する間隔[s]
        maxParallelFetch: 6,   // 同時に読み込むタイル数
        buildBudgetMs: 6,      // 1フレームでタイルのメッシュ生成に使う時間の上限[ms]
        fogDensity: 0.00022,   // EXP2フォグ
        startSpeed: 25,        // 自動走行の速度[m/s]
    };
    const SKY = new BABYLON.Color3(0.62, 0.76, 0.92);
    const SUN = new BABYLON.Vector3(0.45, 0.8, 0.35).normalize(); // 太陽の方向(太陽へ向かう向き)

    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(SKY.r, SKY.g, SKY.b, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
    scene.fogColor = SKY;
    scene.fogDensity = CFG.fogDensity;
    const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.55;
    const sunLight = new BABYLON.DirectionalLight("sun", SUN.scale(-1), scene);
    sunLight.intensity = 0.9;

    const chaseCam = new BABYLON.FreeCamera("chaseCam", new BABYLON.Vector3(0, 100, -50), scene);
    chaseCam.minZ = 0.3;
    chaseCam.maxZ = 20000;
    chaseCam.fov = 0.9;
    const freeCam = new BABYLON.UniversalCamera("freeCam", new BABYLON.Vector3(0, 100, -50), scene);
    freeCam.minZ = 0.3;
    freeCam.maxZ = 20000;
    freeCam.speed = 30;
    freeCam.keysUp = [87]; freeCam.keysDown = [83]; freeCam.keysLeft = [65]; freeCam.keysRight = [68];
    freeCam.keysUpward = [69]; freeCam.keysDownward = [81];
    scene.activeCamera = chaseCam;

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
    // データ読み込み元 (どれも json(kind, name) / bin(kind, name) を持つ)
    //   kind: "terrain" (terrain_index.json, L0/t_0_0.bin ...) / "ribbon" (venusline_ribbon.json/.bin)
    // ------------------------------------------------------------------
    function makeUrlSource(terrainBase, ribbonBase) {
        const base = { terrain: terrainBase, ribbon: ribbonBase };
        const get = async (kind, name) => {
            const r = await fetch(base[kind] + name);
            if (!r.ok) throw new Error(`読み込めません: ${base[kind] + name} (${r.status})`);
            return r;
        };
        return {
            label: "URL",
            json: async (kind, name) => (await get(kind, name)).json(),
            bin: async (kind, name) => (await get(kind, name)).arrayBuffer(),
        };
    }

    function makeFileSource(terrainFiles, ribbonFiles) {
        // terrainFiles: <input webkitdirectory> のFileList。terrain_index.json の位置を基準に相対パスを解決する
        const tmap = new Map();
        const idx = Array.from(terrainFiles).find((f) => (f.webkitRelativePath || f.name).endsWith("terrain_index.json"));
        if (!idx) throw new Error("選んだフォルダに terrain_index.json がありません。");
        const rel0 = idx.webkitRelativePath || idx.name;
        const prefix = rel0.substring(0, rel0.length - "terrain_index.json".length);
        for (const f of terrainFiles) {
            const rel = f.webkitRelativePath || f.name;
            if (rel.startsWith(prefix)) tmap.set(rel.substring(prefix.length), f);
        }
        const rmap = new Map(Array.from(ribbonFiles).map((f) => [f.name, f]));
        const pick = (kind, name) => {
            const f = (kind === "terrain" ? tmap : rmap).get(name);
            if (!f) throw new Error(`ファイルがありません: ${kind}/${name}`);
            return f;
        };
        return {
            label: "ローカルファイル",
            json: async (kind, name) => JSON.parse(await pick(kind, name).text()),
            bin: async (kind, name) => pick(kind, name).arrayBuffer(),
        };
    }

    // デモデータ: venusline_terrain.py と同じ形式(index + uint16タイル + ribbon.bin)を合成する
    function makeDemoSource() {
        const T = 129, RES = [2, 5, 15, 60], RAD = [120, 500, 2000, 6000], CLEAR = [3, 7.5, 22, 85];
        const ZMIN = 1300, ZMAX = 1900;
        const base = (x, z) => 1500 + 45 * Math.sin(x / 420) * Math.cos(z / 360) + 10 * Math.sin(x / 110 + z / 140)
            + 2.5 * Math.sin(x / 31 + z / 43) + 0.02 * x;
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
        const raw = Float64Array.from({ length: N }, (_, i) => base(cx[i], cz[i]));
        let cur = raw;
        for (let pass = 0; pass < 3; pass++) { // 移動平均で縦断をなめらかに
            const nxt = new Float64Array(N);
            for (let i = 0; i < N; i++) {
                let a = 0, c = 0;
                for (let j = Math.max(0, i - 27); j <= Math.min(N - 1, i + 27); j++) { a += cur[j]; c++; }
                nxt[i] = a / c;
            }
            cur = nxt;
        }
        for (let i = 0; i < N; i++) cy[i] = cur[i];
        const HALF = 3.5;

        // 近傍検索用の格子(粗いLODほど間引く)
        const grids = {};
        const gridFor = (stride, cell) => {
            const key = stride + "_" + cell;
            if (grids[key]) return grids[key];
            const m = new Map();
            for (let i = 0; i < N; i += stride) {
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
            return { clear, infl, stride, cell, rq: HALF + Math.max(0.8, clear) + infl + 2, grid: gridFor(stride, cell) };
        });
        // exporter(venusline_terrain.py)と同じ考え方: 路床 + 切土/盛土をclampで作る
        const carved = (x, z, li) => {
            const B = base(x, z), c = lvCfg[li];
            const gx = Math.floor(x / c.grid.cell), gz = Math.floor(z / c.grid.cell), reach = Math.ceil(c.rq / c.grid.cell);
            let bd = 1e18, bi = -1;
            for (let a = -reach; a <= reach; a++) {
                for (let b = -reach; b <= reach; b++) {
                    const arr = c.grid.m.get((gx + a) + "," + (gz + b));
                    if (!arr) continue;
                    for (let q = 0; q < arr.length; q++) {
                        const i = arr[q], dx = x - cx[i], dz = z - cz[i], d2 = dx * dx + dz * dz;
                        if (d2 < bd) { bd = d2; bi = i; }
                    }
                }
            }
            if (bi < 0) return B;
            const u = Math.max(Math.sqrt(bd) - HALF, 0);
            if (u > c.infl) return B;
            const up = Math.max(u - Math.max(0.8, c.clear), 0);
            const he = cy[bi] - 0.1;
            const z1 = Math.min(Math.max(B, he - up * 0.67), he + up * 1.0);
            return B + (1 - sstep(c.infl - 10, c.infl, u)) * (z1 - B);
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
                cx[i] - nx * HALF, cy[i], cz[i] - nz * HALF, 2 * HALF, 0, 0], k);
        }
        const meta = { count: N, stride, closed: false, totalDistance_m: (N - 1) * ds, origin: { e: 0, n: 0, crs: "demo" } };

        const tileBin = (name) => {
            const m = /^L(\d+)\/t_(-?\d+)_(-?\d+)\.bin$/.exec(name);
            const li = +m[1], tx = +m[2], tz = +m[3], res = RES[li], S = (T - 1) * res;
            const q = new Uint16Array(T * T);
            for (let r = 0; r < T; r++) {
                for (let c = 0; c < T; c++) {
                    const h = carved(tx * S + c * res, tz * S + r * res, li);
                    q[r * T + c] = Math.round(((h - ZMIN) / (ZMAX - ZMIN)) * 65535);
                }
            }
            return q.buffer;
        };
        // 生成は重いので1枚ずつ、フレームの合間に行う (実データではファイル読み込みだけなので不要)
        let chain = Promise.resolve();
        const later = (fn) => (chain = chain.then(() => new Promise((r) => setTimeout(r, 0))).then(fn));
        return {
            label: "デモデータ",
            json: async (kind, name) => {
                if (name === "terrain_index.json") return index;
                if (name === "venusline_ribbon.json") return meta;
                throw new Error("デモデータに " + name + " はありません");
            },
            bin: async (kind, name) => (kind === "ribbon" ? f.buffer.slice(0) : later(() => tileBin(name))),
        };
    }

    // ------------------------------------------------------------------
    // 道路 (venusline_ribbon.bin -> 左右端のリボンメッシュ)
    //   Float32 x stride(13): distance, cx,cy,cz, lx,ly,lz, rx,ry,rz, width, crossfall, flags
    // ------------------------------------------------------------------
    function makeRoadMaterial() {
        const mat = new BABYLON.StandardMaterial("roadMat", scene);
        mat.specularColor = new BABYLON.Color3(0.05, 0.05, 0.05);
        mat.backFaceCulling = false;
        mat.zOffset = -2;
        try { // 路面テクスチャ: 縁の白線と中央の破線 (u=幅方向, v=進行方向12mで1周期)
            const tex = new BABYLON.DynamicTexture("roadTex", { width: 128, height: 256 }, scene, true);
            const g = tex.getContext();
            g.fillStyle = "#3c3c40"; g.fillRect(0, 0, 128, 256);
            g.fillStyle = "#e8e8e8"; g.fillRect(6, 0, 4, 256); g.fillRect(118, 0, 4, 256);
            g.fillStyle = "#e9c46a"; g.fillRect(62, 0, 4, 100);
            tex.update();
            tex.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
            tex.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
            mat.diffuseTexture = tex;
        } catch (e) {
            mat.diffuseColor = new BABYLON.Color3(0.25, 0.25, 0.27);
        }
        return mat;
    }

    function buildRoad(meta, buf, mat) {
        const stride = meta.stride, n = meta.count, f = new Float32Array(buf);
        const dist = new Float32Array(n), pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
            const k = i * stride;
            dist[i] = f[k]; pos[3 * i] = f[k + 1]; pos[3 * i + 1] = f[k + 2]; pos[3 * i + 2] = f[k + 3];
        }
        const meshes = [], CH = 400;
        for (let i0 = 0; i0 < n - 1; i0 += CH - 1) {
            const i1 = Math.min(i0 + CH, n), m = i1 - i0;
            const P = new Float32Array(m * 2 * 3), NRM = new Float32Array(m * 2 * 3), UV = new Float32Array(m * 2 * 2);
            const IDX = new Uint16Array((m - 1) * 6);
            for (let j = 0; j < m; j++) {
                const k = (i0 + j) * stride, v = f[k] / 12;
                P.set([f[k + 4], f[k + 5], f[k + 6]], j * 6);       // 左端
                P.set([f[k + 7], f[k + 8], f[k + 9]], j * 6 + 3);   // 右端
                NRM.set([0, 1, 0, 0, 1, 0], j * 6);
                UV.set([0, v, 1, v], j * 4);
            }
            for (let j = 0; j < m - 1; j++) {
                const a = 2 * j, b = a + 1, c = a + 2, d = a + 3;
                IDX.set([a, c, b, b, c, d], j * 6);
            }
            const mesh = new BABYLON.Mesh("road_" + i0, scene);
            const vd = new BABYLON.VertexData();
            vd.positions = P; vd.normals = NRM; vd.uvs = UV; vd.indices = IDX;
            vd.applyToMesh(mesh);
            mesh.material = mat;
            mesh.isPickable = false;
            meshes.push(mesh);
        }
        // 最寄り道路の距離計算用に間引いた中心線(x,z)
        const dec = [];
        for (let i = 0; i < n; i += 4) dec.push(pos[3 * i], pos[3 * i + 2]);
        return {
            n, dist, pos, meshes, total: dist[n - 1], dec: Float32Array.from(dec),
            dispose() { meshes.forEach((m) => m.dispose()); },
            // 道路上の距離 s -> 位置と進行方向
            at(s, out) {
                let lo = 0, hi = n - 1;
                s = Math.min(Math.max(s, 0), dist[n - 1]);
                while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (dist[mid] <= s) lo = mid; else hi = mid; }
                const t = (s - dist[lo]) / Math.max(dist[hi] - dist[lo], 1e-6);
                out.x = pos[3 * lo] + (pos[3 * hi] - pos[3 * lo]) * t;
                out.y = pos[3 * lo + 1] + (pos[3 * hi + 1] - pos[3 * lo + 1]) * t;
                out.z = pos[3 * lo + 2] + (pos[3 * hi + 2] - pos[3 * lo + 2]) * t;
                return out;
            },
            nearestDist(x, z) {
                let best = 1e18;
                for (let i = 0; i < this.dec.length; i += 2) {
                    const dx = this.dec[i] - x, dz = this.dec[i + 1] - z, d2 = dx * dx + dz * dz;
                    if (d2 < best) best = d2;
                }
                return Math.sqrt(best);
            },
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
    //   * 必要なタイルだけ非同期に読み込み、遠ざかったものは破棄する
    // ------------------------------------------------------------------
    class TerrainLOD {
        constructor(index, source, hRange, colorMeta) {
            this.index = index;
            this.source = source;
            this.T = index.tileSamples;
            this.indices = this.makeIndices(this.T);
            this.queue = [];      // 読み込み済みで、メッシュ生成待ち
            this.inflight = 0;
            this.planTimer = 1e9;
            this.disposed = false;
            this.debug = false;
            this.useColor = true;
            this.color = colorMeta && Array.isArray(colorMeta.levels) ? colorMeta : null;   // terrain_color.json (無ければ手続き的な色)
            this.camPos = new BABYLON.Vector3();
            this.vCam = new BABYLON.Vector2();
            this.vSun = SUN.clone();
            this.vFog = new BABYLON.Vector4(SKY.r, SKY.g, SKY.b, CFG.fogDensity);
            this.vH = new BABYLON.Vector2(hRange[0], hRange[1]);
            this.tints = [[1, 0.2, 0.2], [0.2, 1, 0.2], [0.2, 0.4, 1], [1, 0.9, 0.2], [1, 0.4, 1]];
            // 色タイルが無いタイル用の白い1x1テクスチャ (sampler未設定の警告を避ける)
            this.white = BABYLON.RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
            this.levels = index.levels.map((info, li) => {
                // リング(内径, 外径)はLODごとに持ち、そのLODの全タイルの材質で共有する
                const ring = new BABYLON.Vector2(0, 0);
                const map = new Map(info.tiles.map((e) => [e.tx + "_" + e.tz, e]));
                const cl = this.color && this.color.levels.find((v) => v.level === li);
                return { li, info, res: info.res, S: info.tileSpan, radius: info.radius, map, tiles: new Map(),
                    loading: new Set(), wanted: new Set(), ring, inner: 0, outer: 0,
                    colorKeys: new Set(cl ? cl.tiles.map((n) => n.replace(/^t_/, "")) : []) };
            });
        }

        // タイルごとの材質 (リング・カメラ・フォグなどは全タイルで同じオブジェクトを共有する)
        makeMaterial(L, tex, tile) {
            const mat = new BABYLON.ShaderMaterial(`terrain${L.li}`, scene, { vertex: "vlTerrain", fragment: "vlTerrain" }, {
                attributes: ["position", "normal"],
                uniforms: ["world", "worldViewProjection", "uCam", "uRing", "uCamPos", "uSun", "uFog", "uHRange", "uTint",
                    "uDebug", "uTile", "uLight"],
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
            mat.setTexture("uTex", tex || this.white);
            mat.setVector4("uTile", tile.vTile);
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

        setDebug(on) { this.debug = on; this.eachTile((t) => t.mat.setFloat("uDebug", on ? 1 : 0)); }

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
            const want = [];
            for (const L of this.levels) {
                L.wanted = new Set();
                if (L.outer <= L.inner + 1e-6) continue;
                const half = Number.isFinite(L.outer) ? L.outer : L.radius + roadDist + L.S;
                const margin = Math.max(0.35 * half, 0.25 * L.S);
                for (const [key, e] of L.map) {
                    const x0 = e.x0, x1 = x0 + L.S, z0 = e.z0, z1 = z0 + L.S;
                    const near = (m) => x1 >= cx - half - m && x0 <= cx + half + m && z1 >= cz - half - m && z0 <= cz + half + m;
                    const hidden = (m) => L.inner - m > 0 && x0 >= cx - (L.inner - m) && x1 <= cx + (L.inner - m)
                        && z0 >= cz - (L.inner - m) && z1 <= cz + (L.inner - m);
                    if (near(margin) && !hidden(0)) {
                        L.wanted.add(key);
                        if (!L.tiles.has(key) && !L.loading.has(key)) {
                            const mx = (x0 + x1) / 2 - cx, mz = (z0 + z1) / 2 - cz;
                            want.push({ L, key, e, d: Math.hypot(mx, mz) });
                        }
                    }
                    // 表示するか(厳密なリング内か)
                    const t = L.tiles.get(key);
                    if (t) t.mesh.setEnabled(near(0) && !hidden(0));
                }
                // 遠ざかったタイルの破棄 (ヒステリシス)
                for (const [key, t] of L.tiles) {
                    const e = L.map.get(key);
                    const x0 = e.x0, x1 = x0 + L.S, z0 = e.z0, z1 = z0 + L.S;
                    const m2 = margin * 2;
                    const keep = x1 >= cx - half - m2 && x0 <= cx + half + m2 && z1 >= cz - half - m2 && z0 <= cz + half + m2;
                    if (!keep) this.dropTile(L, key);
                }
            }
            // 細かいLODを先に、近いものから読み込む
            want.sort((a, b) => a.L.li - b.L.li || a.d - b.d);
            for (const w of want) {
                if (this.inflight >= CFG.maxParallelFetch) break;
                this.fetchTile(w.L, w.key, w.e);
            }
            // 破棄しきれなかった(読み込み中に不要になった)ものは結果の到着時に捨てる
            for (const L of this.levels) {
                if (L.outer <= L.inner + 1e-6) {
                    for (const key of Array.from(L.tiles.keys())) {
                        const t = L.tiles.get(key);
                        if (t) t.mesh.setEnabled(false);
                    }
                }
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
                const name = `t_${key}`;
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

        dropTile(L, key) {
            const t = L.tiles.get(key);
            if (!t) return;
            t.mesh.dispose();
            t.mat.dispose();
            if (t.tex) t.tex.dispose();
            if (t.url) URL.revokeObjectURL(t.url);
            L.tiles.delete(key);
        }

        // ---- タイル -> メッシュ
        buildTile(L, key, e, q, color) {
            const T = this.T, res = L.res;
            const h = new Float32Array(T * T), k = (e.zmax - e.zmin) / 65535;
            for (let i = 0; i < h.length; i++) h[i] = e.zmin + q[i] * k;
            const pos = new Float32Array(T * T * 3), nor = new Float32Array(T * T * 3);
            for (let r = 0; r < T; r++) {
                for (let c = 0; c < T; c++) {
                    const i = r * T + c;
                    pos[3 * i] = e.x0 + c * res; pos[3 * i + 1] = h[i]; pos[3 * i + 2] = e.z0 + r * res;
                }
            }
            const tile = { key, e, heights: h, normals: nor, mesh: null, mat: null, tex: null, url: null,
                vTile: new BABYLON.Vector4(0, 0, 1, 0) };
            if (color && color.tex) {
                // 色タイルは 地形タイルの範囲 + 外側 border 画素 (venusline_texture.py)
                const texel = L.S / this.color.size, ext = L.S + 2 * this.color.border * texel;
                tile.vTile.set(e.x0 - this.color.border * texel, e.z0 - this.color.border * texel, ext, this.useColor ? 1 : 0);
                tile.tex = color.tex; tile.url = color.url;
            } else if (color) {
                URL.revokeObjectURL(color.url);
            }
            tile.mat = this.makeMaterial(L, tile.tex, tile);
            L.tiles.set(key, tile);
            for (let r = 0; r < T; r++) for (let c = 0; c < T; c++) this.normalAt(L, tile, r, c, nor);
            const mesh = new BABYLON.Mesh(`terrain_L${L.li}_${key}`, scene);
            const vd = new BABYLON.VertexData();
            vd.positions = pos; vd.normals = nor; vd.indices = this.indices;
            vd.applyToMesh(mesh, true);
            mesh.material = tile.mat;
            mesh.isPickable = false;
            mesh.freezeWorldMatrix();
            tile.mesh = mesh;
            // 隣のタイルの端の法線を、今できた高さを使って更新する (継ぎ目の陰影をそろえる)
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    if (!dr && !dc) continue;
                    const nt = L.tiles.get((e.tx + dc) + "_" + (e.tz + dr));
                    if (!nt) continue;
                    const rows = dr === 0 ? [...Array(T).keys()] : [dr > 0 ? 0 : T - 1];
                    const cols = dc === 0 ? [...Array(T).keys()] : [dc > 0 ? 0 : T - 1];
                    for (const r of rows) for (const c of cols) this.normalAt(L, nt, r, c, nt.normals);
                    nt.mesh.updateVerticesData(BABYLON.VertexBuffer.NormalKind, nt.normals);
                }
            }
            mesh.setEnabled(false); // 次の plan() で表示を決める
            this.planTimer = 1e9;
        }

        // 高さ(隣のタイルが読み込み済みならそちらも使う。端の1サンプルは隣と共有されている)
        heightAt(L, tile, r, c) {
            const T = this.T;
            if (r >= 0 && r < T && c >= 0 && c < T) return tile.heights[r * T + c];
            const dr = r < 0 ? -1 : r > T - 1 ? 1 : 0, dc = c < 0 ? -1 : c > T - 1 ? 1 : 0;
            const nt = L.tiles.get((tile.e.tx + dc) + "_" + (tile.e.tz + dr));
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

        // ---- 高さの問い合わせ (最も細かい読み込み済みタイルを使う)
        getHeight(x, z) {
            const T = this.T;
            for (const L of this.levels) {
                const tx = Math.floor(x / L.S), tz = Math.floor(z / L.S);
                const t = L.tiles.get(tx + "_" + tz);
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
                const t = L.tiles.get(Math.floor(x / L.S) + "_" + Math.floor(z / L.S));
                if (t && t.mesh.isEnabled()) return L.li;
            }
            return -1;
        }

        stats() {
            return this.levels.map((L) => ({
                level: L.li, res: L.res, loaded: L.tiles.size, loading: L.loading.size,
                colored: Array.from(L.tiles.values()).filter((t) => t.tex).length,
                inner: Math.round(L.inner), outer: Number.isFinite(L.outer) ? Math.round(L.outer) : "inf",
            }));
        }

        dispose() {
            this.disposed = true;
            for (const L of this.levels) {
                for (const key of Array.from(L.tiles.keys())) this.dropTile(L, key);
            }
            this.white.dispose();
        }
    }

    // ------------------------------------------------------------------
    // 車・カメラ・HUD
    // ------------------------------------------------------------------
    const carRoot = new BABYLON.TransformNode("car", scene);
    {
        const body = BABYLON.MeshBuilder.CreateBox("carBody", { width: 1.8, height: 0.55, depth: 4.2 }, scene);
        body.position.y = 0.55; body.parent = carRoot;
        const cabin = BABYLON.MeshBuilder.CreateBox("carCabin", { width: 1.5, height: 0.5, depth: 2.0 }, scene);
        cabin.position.set(0, 1.05, -0.2); cabin.parent = carRoot;
        const red = new BABYLON.StandardMaterial("carMat", scene);
        red.diffuseColor = new BABYLON.Color3(0.8, 0.1, 0.1);
        body.material = red; cabin.material = red;
        const wheelMat = new BABYLON.StandardMaterial("wheelMat", scene);
        wheelMat.diffuseColor = new BABYLON.Color3(0.05, 0.05, 0.05);
        for (const [x, z] of [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]]) {
            const w = BABYLON.MeshBuilder.CreateCylinder("wheel", { diameter: 0.7, height: 0.3, tessellation: 16 }, scene);
            w.rotation.z = Math.PI / 2; w.position.set(x, 0.35, z); w.parent = carRoot; w.material = wheelMat;
        }
    }
    carRoot.setEnabled(false);

    const state = { s: 0, speed: CFG.startSpeed, paused: false, free: false, road: null, terrain: null, src: "", t: 0 };
    const tmp = { x: 0, y: 0, z: 0 }, tmp2 = { x: 0, y: 0, z: 0 };
    const camTarget = new BABYLON.Vector3(), camSmooth = new BABYLON.Vector3();
    let hud = null, panel = null, hudTimer = 0, roadDistTimer = 1e9, lastRoadDist = 0;

    function setStatus(msg) { if (panel) panel.querySelector("#vlStatus").textContent = msg; }

    function placeCar(s) {
        state.road.at(s, tmp);
        state.road.at(s + 4, tmp2);
        carRoot.position.set(tmp.x, tmp.y + 0.02, tmp.z);
        carRoot.lookAt(new BABYLON.Vector3(tmp2.x, tmp2.y + 0.02, tmp2.z));
    }

    scene.onBeforeRenderObservable.add(() => {
        if (!state.road) return;
        const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
        if (!state.paused) {
            state.s += state.speed * dt;
            if (state.s >= state.road.total - 5) state.s = 0;
        }
        placeCar(state.s);
        if (!state.free) {
            // 後ろ上から追従
            const dx = tmp2.x - tmp.x, dz = tmp2.z - tmp.z, l = Math.hypot(dx, dz) || 1;
            camTarget.set(tmp.x - (dx / l) * 14, tmp.y + 5.5, tmp.z - (dz / l) * 14);
            const k = 1 - Math.exp(-dt * 6);
            if (camSmooth.lengthSquared() === 0) camSmooth.copyFrom(camTarget);
            camSmooth.x += (camTarget.x - camSmooth.x) * k;
            camSmooth.y += (camTarget.y - camSmooth.y) * k;
            camSmooth.z += (camTarget.z - camSmooth.z) * k;
            chaseCam.position.copyFrom(camSmooth);
            chaseCam.setTarget(new BABYLON.Vector3(tmp.x + (dx / l) * 12, tmp.y + 1.5, tmp.z + (dz / l) * 12));
        }
        const cam = scene.activeCamera;
        roadDistTimer += dt;
        if (roadDistTimer > 0.2) { roadDistTimer = 0; lastRoadDist = state.road.nearestDist(cam.position.x, cam.position.z); }
        if (state.terrain) {
            state.terrain.lastRoadDist = lastRoadDist;
            state.terrain.frame(cam.position, lastRoadDist, dt);
        }
        hudTimer += dt;
        if (hud && hudTimer > 0.3) {
            hudTimer = 0;
            const th = state.terrain && state.terrain.getHeight(tmp.x, tmp.z);
            const lines = [
                `${state.src}  fps ${engine.getFps().toFixed(0)}  s ${state.s.toFixed(0)} / ${state.road.total.toFixed(0)} m  速度 ${(state.speed * 3.6).toFixed(0)} km/h`,
                th ? `車の位置: 地形 − 道路 = ${(th.y - tmp.y).toFixed(2)} m (LOD${th.level})` : "車の位置: 地形未読み込み",
            ];
            if (state.terrain) {
                for (const s of state.terrain.stats()) {
                    lines.push(`L${s.level} res ${s.res}m  タイル ${s.loaded}(+${s.loading}) 色${s.colored}  リング ${s.inner}～${s.outer} m`);
                }
            }
            hud.textContent = lines.join("\n");
        }
    });

    scene.onKeyboardObservable.add((kb) => {
        if (kb.type !== BABYLON.KeyboardEventTypes.KEYDOWN) return;
        const k = kb.event.key;
        if (k === "ArrowUp") state.speed = Math.min(state.speed + 5, 120);
        else if (k === "ArrowDown") state.speed = Math.max(state.speed - 5, 0);
        else if (k === " ") state.paused = !state.paused;
        else if (k === "r" || k === "R") { state.s = 0; camSmooth.set(0, 0, 0); }
        else if (k === "l" || k === "L") { if (state.terrain) state.terrain.setDebug(!state.terrain.debug); }
        else if (k === "c" || k === "C") { if (state.terrain) state.terrain.setUseColor(!state.terrain.useColor); }
        else if (k === "f" || k === "F") {
            state.free = !state.free;
            if (state.free) {
                freeCam.position.copyFrom(chaseCam.position);
                freeCam.setTarget(chaseCam.getTarget());
                scene.activeCamera = freeCam;
                freeCam.attachControl(engine.getRenderingCanvas(), true);
            } else {
                freeCam.detachControl();
                scene.activeCamera = chaseCam;
                camSmooth.set(0, 0, 0);
            }
        }
    });

    // ------------------------------------------------------------------
    // 読み込みの開始
    // ------------------------------------------------------------------
    const roadMat = makeRoadMaterial();
    async function start(source) {
        setStatus(`${source.label}: 読み込み中...`);
        if (state.terrain) { state.terrain.dispose(); state.terrain = null; }
        if (state.road) { state.road.dispose(); state.road = null; }
        const [index, meta, ribbonBuf] = await Promise.all([
            source.json("terrain", "terrain_index.json"),
            source.json("ribbon", "venusline_ribbon.json"),
            source.bin("ribbon", "venusline_ribbon.bin"),
        ]);
        if (meta.stride !== 13) throw new Error(`venusline_ribbon.json の stride が想定(13)と違います: ${meta.stride}`);
        let hmin = 1e9, hmax = -1e9;
        for (const e of index.levels[index.levels.length - 1].tiles) { hmin = Math.min(hmin, e.zmin); hmax = Math.max(hmax, e.zmax); }
        if (!(hmax > hmin)) { hmin = 0; hmax = 3000; }
        state.road = buildRoad(meta, ribbonBuf, roadMat);
        let colorMeta = null;
        try { colorMeta = await source.json("terrain", "terrain_color.json"); } catch (e) { colorMeta = null; }
        state.terrain = new TerrainLOD(index, source, [hmin, hmax], colorMeta);
        state.src = source.label;
        state.s = 0; state.speed = CFG.startSpeed; camSmooth.set(0, 0, 0);
        carRoot.setEnabled(true);
        lastRoadDist = 0; roadDistTimer = 1e9;
        setStatus(`${source.label}: 道路 ${state.road.total.toFixed(0)} m / LOD ${index.levels.length} 段 / タイル ${index.levels.map((l) => l.tileCount).join("+")} 枚 / 色: ${colorMeta ? colorMeta.style + (colorMeta.season ? "(" + colorMeta.season + ")" : "") : "手続き的(シェーダ)"}`);
    }

    // ------------------------------------------------------------------
    // UI (Playgroundの画面にHTMLを重ねる)
    // ------------------------------------------------------------------
    if (typeof document !== "undefined") {
        ["vlPanel", "vlHud"].forEach((id) => { const o = document.getElementById(id); if (o) o.remove(); });
        panel = document.createElement("div");
        panel.id = "vlPanel";
        panel.style.cssText = "position:fixed;left:8px;top:8px;z-index:20;background:rgba(0,0,0,.62);color:#fff;font:12px/1.5 sans-serif;padding:8px 10px;border-radius:6px;max-width:330px";
        panel.innerHTML = `
            <div style="font-weight:bold;margin-bottom:4px">ビーナスライン 地形LOD</div>
            <div><button id="vlDemo">デモデータ</button></div>
            <div style="margin-top:6px">ローカルのファイル(サーバ不要):<br>
              地形フォルダ <input id="vlTerrain" type="file" webkitdirectory style="width:200px"><br>
              道路 (.json と .bin) <input id="vlRibbon" type="file" multiple accept=".json,.bin" style="width:200px"><br>
              <button id="vlLocal">読み込む</button></div>
            <div style="margin-top:6px"><button id="vlUrl">URLから読み込む</button> <span style="opacity:.7">(CFG.terrainBase / ribbonBase)</span></div>
            <div id="vlStatus" style="margin-top:6px;color:#9fe"></div>
            <div style="margin-top:4px;opacity:.75">↑↓速度 Space停止 F自由カメラ L色分け C色タイル入切 R最初から</div>`;
        document.body.appendChild(panel);
        hud = document.createElement("pre");
        hud.id = "vlHud";
        hud.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:20;margin:0;background:rgba(0,0,0,.55);color:#fff;font:11px/1.4 monospace;padding:6px 8px;border-radius:6px";
        document.body.appendChild(hud);
        const run = (fn) => fn().catch((e) => { console.error(e); setStatus("エラー: " + e.message); });
        panel.querySelector("#vlDemo").onclick = () => run(async () => start(makeDemoSource()));
        panel.querySelector("#vlUrl").onclick = () => run(async () => start(makeUrlSource(CFG.terrainBase, CFG.ribbonBase)));
        panel.querySelector("#vlLocal").onclick = () => run(async () => {
            const tf = panel.querySelector("#vlTerrain").files, rf = panel.querySelector("#vlRibbon").files;
            if (!tf.length || rf.length < 2) throw new Error("地形フォルダと、道路の .json/.bin の2つを選んでください。");
            await start(makeFileSource(tf, rf));
        });
        scene.onDisposeObservable.add(() => { panel.remove(); hud.remove(); });
    }

    // 既定: デモデータで起動
    try { await start(makeDemoSource()); } catch (e) { console.error(e); setStatus("エラー: " + e.message); }

    // テストや拡張用に公開
    scene.metadata = { state, TerrainLOD, start, makeDemoSource, makeUrlSource, makeFileSource, CFG };
    return scene;
};

// ######################################################################

export var createScene = createScene_test_4502;
