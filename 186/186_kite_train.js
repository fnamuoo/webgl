// =============================================================
//  連だこ × 富士山風の山  (Babylon.js 9 Playground 用)
//  - 連だこ 100個(100m) / 1,000個(1km) / 10,000個(10km) を切替
//  - 糸全体は風の「進行波」で横・縦にうねり、凧1枚ずつが揺れ、
//    尻尾は頂点シェーダ(MaterialPlugin)ではためく
//  - 凧は ThinInstance(図柄5種 × メッシュ5個)で描画
// =============================================================

export var createScene = function () {
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.78, 0.87, 0.96, 1);
    scene.ambientColor = new BABYLON.Color3(0.35, 0.38, 0.45);

    // ---------- 大気(フォグで空気遠近) ----------
    const HORIZON = new BABYLON.Color3(0.80, 0.87, 0.95);
    scene.fogMode = BABYLON.Scene.FOGMODE_EXP;
    scene.fogColor = HORIZON;
    scene.fogDensity = 0.000022;

    // ---------- 風向き(風下 D / 横 S) ----------
    const WIND_YAW = BABYLON.Tools.ToRadians(72);              // 山を横切る向きの風(+Z から右へ72°)
    const D = new BABYLON.Vector3(Math.sin(WIND_YAW), 0, Math.cos(WIND_YAW)).normalize();
    const S = BABYLON.Vector3.Cross(BABYLON.Vector3.Up(), D).normalize();   // 風下に向かって右
    const ANCHOR = new BABYLON.Vector3(0, 1.1, 0);              // 杭の先端

    // ---------- パラメータ ----------
    const P = {
        count: 100,          // 凧の数(1m 間隔)
        spacing: 1.0,
        wind: 7,             // 風速 m/s
        elev: 38,            // 糸の仰角(度)
        size: 1,             // 凧の大きさ倍率
        boost: true,         // 遠くの凧を最小 3px で描く(強調表示)
        camMode: "overview"
    };

    // ---------- カメラ ----------
    const camera = new BABYLON.ArcRotateCamera("cam", -Math.PI / 2, 1.3, 120, new BABYLON.Vector3(0, 30, 40), scene);
    camera.attachControl(canvas, true);
    camera.fov = 0.85;
    camera.minZ = 0.2;
    camera.maxZ = 260000;
    camera.lowerRadiusLimit = 2;
    camera.upperRadiusLimit = 90000;
    camera.wheelDeltaPercentage = 0.02;
    camera.pinchDeltaPercentage = 0.01;
    camera.lowerBetaLimit = 0.05;
    camera.upperBetaLimit = Math.PI - 0.05;

    // ---------- ライト ----------
    const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
    hemi.intensity = 0.55;
    hemi.diffuse = new BABYLON.Color3(0.9, 0.95, 1.0);
    hemi.groundColor = new BABYLON.Color3(0.35, 0.38, 0.32);
    const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(0.35, -0.55, 0.75), scene);
    sun.intensity = 1.0;
    sun.diffuse = new BABYLON.Color3(1.0, 0.97, 0.9);

    // ---------- 空(縦グラデーションのドーム) ----------
    (function makeSky() {
        const sky = BABYLON.MeshBuilder.CreateSphere("sky", { diameter: 400000, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene);
        const pos = sky.getVerticesData(BABYLON.VertexBuffer.PositionKind);
        const col = new Float32Array(pos.length / 3 * 4);
        const top = [0.22, 0.45, 0.85], hor = [HORIZON.r, HORIZON.g, HORIZON.b];
        for (let i = 0; i < pos.length / 3; i++) {
            const y = pos[i * 3 + 1] / 200000;           // -1..1
            const k = Math.pow(Math.max(0, y), 0.45);
            for (let c = 0; c < 3; c++) col[i * 4 + c] = hor[c] + (top[c] - hor[c]) * k;
            col[i * 4 + 3] = 1;
        }
        sky.setVerticesData(BABYLON.VertexBuffer.ColorKind, col);
        const m = new BABYLON.StandardMaterial("skyMat", scene);
        m.disableLighting = true;
        m.emissiveColor = BABYLON.Color3.White();
        m.diffuseColor = BABYLON.Color3.Black();
        m.specularColor = BABYLON.Color3.Black();
        sky.material = m;
        sky.applyFog = false;
        sky.infiniteDistance = true;
        sky.isPickable = false;
    })();

    // ---------- 山の寸法(地面と継ぎ目なくつなぐため先に定義) ----------
    const MT_CENTER = new BABYLON.Vector3(1500, 0, 25000);
    const MT_H = 3776, MT_R = 21000;
    const MT_NS = 400;                               // 円周方向の分割数(山と地面で共通)
    const mtProfile = (u) => {                       // 裾の広い凹型の稜線(u=1 でちょうど高さ0)
        const v = Math.max(0, 1 - u);
        return MT_H * (0.62 * Math.pow(v, 4.4) + 0.38 * Math.pow(v, 1.3));
    };
    // カメラ真下の地表高さの目安(near 面の調整用。沢やこぶの分だけ余裕を持たせる)
    const terrainHeightApprox = (x, z) => {
        const u = Math.hypot(x - MT_CENTER.x, z - MT_CENTER.z) / MT_R;
        return u < 1 ? mtProfile(u) + 300 : 0;
    };

    // ---------- 地面(畑っぽいタイル) ----------
    // 山の裾(半径 MT_R)から外側だけを覆うドーナツ形。山と地面を重ねないことで
    // 遠くで両者が交互に表示される Zファイティング(ちらつき)を防ぐ。
    (function makeGround() {
        const rings = [1, 1.04, 1.12, 1.25, 1.45, 1.75, 2.2, 2.9, 4, 5.5, 7.2].map(k => k * MT_R);
        const gp = [], gn = [], guv = [], gi = [];
        const TILE = 500;                                // 1タイル = 500m
        for (let j = 0; j < rings.length; j++) {
            for (let i = 0; i <= MT_NS; i++) {
                const a = i / MT_NS * Math.PI * 2;       // 山の外周と同じ式・同じ角度で頂点を置く
                const x = MT_CENTER.x + Math.cos(a) * rings[j], z = MT_CENTER.z + Math.sin(a) * rings[j];
                gp.push(x, 0, z); gn.push(0, 1, 0); guv.push(x / TILE, z / TILE);
            }
        }
        const GW = MT_NS + 1;
        for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < MT_NS; i++) {
            const a = j * GW + i, b = a + 1, c = a + GW, d = c + 1;
            gi.push(a, b, c, b, d, c);
        }
        const gvd = new BABYLON.VertexData();
        gvd.positions = gp; gvd.normals = gn; gvd.uvs = guv; gvd.indices = gi;
        const g = new BABYLON.Mesh("ground", scene);
        gvd.applyToMesh(g);
        const tex = new BABYLON.DynamicTexture("fieldTex", { width: 512, height: 512 }, scene, true);
        const ctx = tex.getContext();
        ctx.fillStyle = "#5f7a3c"; ctx.fillRect(0, 0, 512, 512);
        const pal = ["#6b8a40", "#7d9446", "#58733a", "#8f9a52", "#a39a5a", "#4f6b35", "#738f45"];
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 90; i++) {
            ctx.fillStyle = pal[(rnd() * pal.length) | 0];
            const w = 30 + rnd() * 120, h = 20 + rnd() * 90;
            ctx.fillRect(rnd() * 512, rnd() * 512, w, h);
        }
        for (let i = 0; i < 4000; i++) {          // 細かいムラ
            ctx.fillStyle = `rgba(${40 + rnd() * 60 | 0},${70 + rnd() * 60 | 0},${30 + rnd() * 30 | 0},0.25)`;
            ctx.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 5, 2 + rnd() * 5);
        }
        tex.update();
        tex.anisotropicFilteringLevel = 8;
        const m = new BABYLON.StandardMaterial("groundMat", scene);
        m.diffuseTexture = tex;
        m.specularColor = BABYLON.Color3.Black();
        m.ambientColor = BABYLON.Color3.White();
        m.backFaceCulling = false;
        g.material = m;
        g.isPickable = false;

        // 手前の湖
        const lake = BABYLON.MeshBuilder.CreateDisc("lake", { radius: 2600, tessellation: 64 }, scene);
        lake.rotation.x = Math.PI / 2;
        lake.scaling.y = 0.55;
        lake.position.set(-13000, 0.5, 4500);
        const lm = new BABYLON.StandardMaterial("lakeMat", scene);
        lm.diffuseColor = new BABYLON.Color3(0.25, 0.42, 0.58);
        lm.specularColor = new BABYLON.Color3(0.5, 0.5, 0.5);
        lm.specularPower = 64;
        lm.zOffset = -2; lm.zOffsetUnits = -4;      // 地面とのZファイティング防止
        lake.material = lm;
    })();

    // ---------- 富士山のような山(極座標グリッドで手続き生成) ----------
    (function makeMountain() {
        const NR = 170, NS = MT_NS;
        const pos = [], col = [], idx = [];
        const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        const profile = mtProfile;
        const RC = 380;                              // 山頂火口
        const hTop = profile(RC / MT_R);
        for (let j = 0; j < NR; j++) {
            const r = MT_R * Math.pow(j / (NR - 1), 1.7);     // 最後のリングは r = MT_R(高さ0)で地面に接する
            for (let i = 0; i <= NS; i++) {
                const a = i / NS * Math.PI * 2;
                const u = r / MT_R;
                let h;
                if (u >= 1) h = 0;
                else if (r < RC) {
                    const q = r / RC;
                    h = hTop - 170 * (1 - q * q) + 15 * Math.sin(a * 5);   // 火口のくぼみ
                } else {
                    h = profile(u);
                    // 放射状の沢(ガリー)
                    const g = Math.pow(0.5 + 0.5 * Math.sin(a * 46 + 2.5 * Math.sin(a * 7) + u * 6), 6);
                    h -= g * 90 * smooth(0.02, 0.15, u) * (1 - smooth(0.55, 0.95, u));
                    // 宝永山風のこぶ(南東斜面)
                    const da = Math.atan2(Math.sin(a - 4.1), Math.cos(a - 4.1));
                    h += 260 * Math.exp(-(da * da) / 0.02 - Math.pow((u - 0.2) / 0.05, 2));
                    // 裾野のゆるい起伏
                    h += 35 * Math.sin(a * 3 + u * 20) * smooth(0.3, 0.6, u) * (1 - u);
                }
                pos.push(MT_CENTER.x + Math.cos(a) * r, h, MT_CENTER.z + Math.sin(a) * r);
                // 色: 森 → 岩 → 雪(筋状の雪線)
                const snowLine = 2350 + 320 * Math.sin(a * 46 + 2.5 * Math.sin(a * 7)) + 140 * Math.sin(a * 13);
                const sn = smooth(snowLine - 60, snowLine + 60, h);
                const rock = smooth(1500, 2100, h);
                let cr = 0.26 + (0.44 - 0.26) * rock, cg = 0.35 + (0.35 - 0.35) * rock, cb = 0.25 + (0.40 - 0.25) * rock;
                cr += (0.97 - cr) * sn; cg += (0.98 - cg) * sn; cb += (1.0 - cb) * sn;
                // 裾(u=0.8～1)は地面の畑の平均色へなじませ、境界の段差を目立たなくする
                const gb = smooth(0.8, 1.0, u);
                cr += (0.42 - cr) * gb; cg += (0.53 - cg) * gb; cb += (0.27 - cb) * gb;
                col.push(cr, cg, cb, 1);
            }
        }
        const W = NS + 1;
        for (let j = 0; j < NR - 1; j++) for (let i = 0; i < NS; i++) {
            const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
            idx.push(a, b, c, b, d, c);
        }
        const vd = new BABYLON.VertexData();
        vd.positions = pos; vd.indices = idx; vd.colors = col;
        const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
        const mt = new BABYLON.Mesh("mountain", scene);
        vd.applyToMesh(mt);
        const m = new BABYLON.StandardMaterial("mtMat", scene);
        m.specularColor = BABYLON.Color3.Black();
        m.backFaceCulling = false;
        m.ambientColor = BABYLON.Color3.White();
        mt.material = m;
        mt.isPickable = false;
    })();

    // ---------- 雲(ビルボード) ----------
    (function makeClouds() {
        const tex = new BABYLON.DynamicTexture("cloudTex", { width: 256, height: 128 }, scene, true);
        const ctx = tex.getContext();
        ctx.clearRect(0, 0, 256, 128);
        let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 26; i++) {
            const x = 40 + rnd() * 176, y = 55 + rnd() * 30, r = 18 + rnd() * 26;
            const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
            gr.addColorStop(0, "rgba(255,255,255,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        tex.hasAlpha = true; tex.update();
        const m = new BABYLON.StandardMaterial("cloudMat", scene);
        m.diffuseTexture = tex; m.useAlphaFromDiffuseTexture = true;
        m.emissiveColor = new BABYLON.Color3(1, 1, 1); m.disableLighting = true;
        m.backFaceCulling = false;
        // [x, y, z, 幅]  山の斜面に刺さらない位置(板の下端が地表より上)に置く。
        // 刺さると、カメラの向きで変わる切り口がちらついて見えるため。
        const spots = [[-18450, 2300, 25000, 7000], [22080, 2550, 25000, 8000], [-10545, 2800, 42200, 9000],
                       [12943, 2450, 41340, 7500], [-15700, 1970, 12955, 6000], [21480, 2060, 15680, 6500]];
        spots.forEach((s, i) => {
            const p = BABYLON.MeshBuilder.CreatePlane("cloud" + i, { width: s[3], height: s[3] / 2 }, scene);
            p.position.set(s[0], s[1], s[2]);
            p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_Y;
            p.material = m; p.isPickable = false;
        });
    })();

    // ---------- 杭と人(スケール感) ----------
    (function makeHolder() {
        const wood = new BABYLON.StandardMaterial("wood", scene);
        wood.diffuseColor = new BABYLON.Color3(0.45, 0.32, 0.2);
        const stake = BABYLON.MeshBuilder.CreateCylinder("stake", { height: 1.2, diameter: 0.08 }, scene);
        stake.position.set(0, 0.6, 0); stake.material = wood;
        const reel = BABYLON.MeshBuilder.CreateCylinder("reel", { height: 0.12, diameter: 0.3 }, scene);
        reel.rotation.z = Math.PI / 2; reel.position.set(0, 0.9, 0); reel.material = wood;
        const cloth = new BABYLON.StandardMaterial("cloth", scene);
        cloth.diffuseColor = new BABYLON.Color3(0.2, 0.25, 0.5);
        const skin = new BABYLON.StandardMaterial("skin", scene);
        skin.diffuseColor = new BABYLON.Color3(0.95, 0.8, 0.68);
        const body = BABYLON.MeshBuilder.CreateCapsule("body", { height: 1.45, radius: 0.2 }, scene);
        body.position = ANCHOR.subtract(D.scale(1.6)).add(S.scale(-0.7)); body.position.y = 0.72; body.material = cloth;
        const head = BABYLON.MeshBuilder.CreateSphere("head", { diameter: 0.24 }, scene);
        head.position = body.position.add(new BABYLON.Vector3(0, 0.88, 0)); head.material = skin;
    })();

    // ---------- 凧の図柄アトラス(5種) ----------
    const NDES = 5, TW = 240, TH = 320;
    const atlas = new BABYLON.DynamicTexture("kiteAtlas", { width: TW * NDES, height: TH }, scene, true);
    (function drawAtlas() {
        const ctx = atlas.getContext();
        const frame = (x0, bg, border) => {
            ctx.fillStyle = border; ctx.fillRect(x0, 0, TW, TH);
            ctx.fillStyle = bg; ctx.fillRect(x0 + 18, 18, TW - 36, TH - 36);
        };
        const jp = "'Yu Mincho','YuMincho','Hiragino Mincho ProN','MS Mincho','Noto Serif JP',serif";
        // 0: 日の丸
        let x = 0; frame(x, "#fbf8f0", "#c8202c");
        ctx.fillStyle = "#d32630"; ctx.beginPath(); ctx.arc(x + TW / 2, TH / 2, 62, 0, Math.PI * 2); ctx.fill();
        // 1: 富士
        x = TW; frame(x, "#8fc6ea", "#1d2f63");
        ctx.fillStyle = "#e8402e"; ctx.beginPath(); ctx.arc(x + 165, 92, 30, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#24407a"; ctx.beginPath();
        ctx.moveTo(x + 22, 280); ctx.quadraticCurveTo(x + 90, 210, x + 105, 135); ctx.lineTo(x + 135, 135);
        ctx.quadraticCurveTo(x + 150, 210, x + 218, 280); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.beginPath();
        ctx.moveTo(x + 105, 135); ctx.lineTo(x + 135, 135); ctx.lineTo(x + 146, 175); ctx.lineTo(x + 132, 165);
        ctx.lineTo(x + 120, 182); ctx.lineTo(x + 108, 165); ctx.lineTo(x + 94, 175); ctx.closePath(); ctx.fill();
        // 2: 青海波
        x = TW * 2; frame(x, "#1f3f8a", "#e9eef7");
        ctx.save(); ctx.beginPath(); ctx.rect(x + 18, 18, TW - 36, TH - 36); ctx.clip();
        ctx.strokeStyle = "#e9eef7"; ctx.lineWidth = 3;
        for (let row = 0; row < 12; row++) for (let c = -1; c < 6; c++) {
            const cx = x + c * 48 + (row % 2) * 24, cy = 20 + row * 26;
            for (let k = 3; k >= 1; k--) {
                ctx.fillStyle = "#1f3f8a"; ctx.beginPath(); ctx.arc(cx, cy, k * 8 + 2, Math.PI, 0); ctx.fill(); ctx.stroke();
            }
        }
        ctx.restore();
        // 3: 市松
        x = TW * 3; frame(x, "#2e7d4f", "#16241b");
        ctx.fillStyle = "#16241b";
        for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if ((r + c) % 2 === 0) ctx.fillRect(x + 18 + c * 40.8, 18 + r * 40.6, 40.8, 40.6);
        // 4: 「凧」
        x = TW * 4; frame(x, "#f3c63a", "#b31e2a");
        ctx.fillStyle = "#b31e2a"; ctx.beginPath(); ctx.arc(x + TW / 2, TH / 2, 82, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff6dc"; ctx.font = "bold 120px " + jp; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("凧", x + TW / 2, TH / 2 + 6);
        atlas.update();
    })();
    atlas.wrapU = atlas.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;

    // ---------- 尻尾をはためかせるマテリアルプラグイン(WebGL=GLSL / WebGPU=WGSL 両対応) ----------
    const FLUTTER_GLSL = `
#ifdef FLUTTER
{
    float ph = 0.0;
    #ifdef INSTANCES
    ph = dot(world3.xyz, vec3(0.731, 0.519, 0.613));
    #endif
    float ft = flutterTime * flutterFreq;
    if (positionUpdated.y < -0.401) {
        // 尻尾: 付け根0 → 先端1
        float d = clamp((-0.40 - positionUpdated.y) / 0.62, 0.0, 1.0);
        float w1 = sin(ft - d * 7.0 + ph);
        float w2 = sin(ft * 1.73 - d * 12.0 + ph * 1.37);
        vec3 n = vec3(0.0, 0.7071, 0.7071);
        positionUpdated += n * (flutterAmp * d * (0.15 * w1 + 0.05 * w2));
        positionUpdated.x += flutterAmp * d * d * 0.10 * w2;
    } else {
        // 本体の膨らみ・ばたつき
        float e = 1.0 - abs(positionUpdated.x) / 0.3;
        positionUpdated.z += flutterAmp * 0.025 * e * sin(ft * 0.8 + ph + positionUpdated.y * 5.0);
    }
}
#endif
`;
    const FLUTTER_WGSL = `
#ifdef FLUTTER
{
    var ph: f32 = 0.0;
    #ifdef INSTANCES
    ph = dot(vertexInputs.world3.xyz, vec3f(0.731, 0.519, 0.613));
    #endif
    let ft: f32 = uniforms.flutterTime * uniforms.flutterFreq;
    if (positionUpdated.y < -0.401) {
        let d: f32 = clamp((-0.40 - positionUpdated.y) / 0.62, 0.0, 1.0);
        let w1: f32 = sin(ft - d * 7.0 + ph);
        let w2: f32 = sin(ft * 1.73 - d * 12.0 + ph * 1.37);
        let n: vec3f = vec3f(0.0, 0.7071, 0.7071);
        positionUpdated += n * (uniforms.flutterAmp * d * (0.15 * w1 + 0.05 * w2));
        positionUpdated.x += uniforms.flutterAmp * d * d * 0.10 * w2;
    } else {
        let e: f32 = 1.0 - abs(positionUpdated.x) / 0.3;
        positionUpdated.z += uniforms.flutterAmp * 0.025 * e * sin(ft * 0.8 + ph + positionUpdated.y * 5.0);
    }
}
#endif
`;
    const isWGSL = (lang) => lang === BABYLON.ShaderLanguage.WGSL;

    class FlutterPlugin extends BABYLON.MaterialPluginBase {
        constructor(material) {
            super(material, "Flutter", 200, { FLUTTER: false });
            this.time = 0; this.amp = 1; this.freq = 10;
            this._enable(true);
        }
        prepareDefines(defines) { defines.FLUTTER = true; }
        getClassName() { return "FlutterPlugin"; }
        // GLSL(WebGL) と WGSL(WebGPU) の両方に対応
        isCompatible(shaderLanguage) {
            return shaderLanguage === BABYLON.ShaderLanguage.GLSL || isWGSL(shaderLanguage);
        }
        getUniforms(shaderLanguage) {
            return {
                ubo: [{ name: "flutterTime", size: 1, type: "float" },
                      { name: "flutterAmp", size: 1, type: "float" },
                      { name: "flutterFreq", size: 1, type: "float" }],
                vertex: isWGSL(shaderLanguage)
                    ? "uniform flutterTime: f32;\nuniform flutterAmp: f32;\nuniform flutterFreq: f32;\n"
                    : "uniform float flutterTime; uniform float flutterAmp; uniform float flutterFreq;"
            };
        }
        bindForSubMesh(ubo) {
            ubo.updateFloat("flutterTime", this.time);
            ubo.updateFloat("flutterAmp", this.amp);
            ubo.updateFloat("flutterFreq", this.freq);
        }
        getCustomCode(shaderType, shaderLanguage) {
            if (shaderType !== "vertex") return null;
            return { CUSTOM_VERTEX_UPDATE_POSITION: isWGSL(shaderLanguage) ? FLUTTER_WGSL : FLUTTER_GLSL };
        }
    }

    const kiteMat = new BABYLON.StandardMaterial("kiteMat", scene);
    kiteMat.diffuseTexture = atlas;
    kiteMat.backFaceCulling = false;
    kiteMat.twoSidedLighting = true;
    kiteMat.specularColor = new BABYLON.Color3(0.08, 0.08, 0.08);
    kiteMat.emissiveColor = new BABYLON.Color3(0.22, 0.22, 0.22);
    kiteMat.ambientColor = new BABYLON.Color3(0.4, 0.4, 0.4);
    const flutter = new FlutterPlugin(kiteMat);

    // ---------- 凧メッシュ(角凧 0.6×0.8m + 尻尾2本) ----------
    function buildKiteMesh(des) {
        const pos = [], uv = [], idx = [];
        const KW = 0.6, KH = 0.8, GX = 6, GY = 6;
        const u0 = des / NDES, du = 1 / NDES;
        for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) {
            const fx = i / GX, fy = j / GY;
            const x = (fx - 0.5) * KW, y = (fy - 0.5) * KH;
            const z = 0.07 * Math.pow(x / (KW / 2), 2);          // 後ろへ反る
            pos.push(x, y, z);
            uv.push(u0 + (0.004 + fx * 0.992) * du, fy);
        }
        for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
            const a = j * (GX + 1) + i, b = a + 1, c = a + GX + 1, d = c + 1;
            idx.push(a, c, b, b, c, d);
        }
        // 尻尾(下の両角から、後ろ下へ)
        const TL = 0.62, TS = 12, TWD = 0.045;
        const dir = new BABYLON.Vector3(0, -0.7071, 0.7071);
        const tailU = u0 + 0.03 * du;                            // 縁の色を使う
        [-0.25, 0.25].forEach((cx) => {
            const base = pos.length / 3;
            for (let k = 0; k <= TS; k++) {
                const l = k / TS * TL;
                const y = -0.402 - l * 0.7071, z = 0.02 + l * 0.7071;
                pos.push(cx - TWD / 2, y, z, cx + TWD / 2, y, z);
                uv.push(tailU, 0.5, tailU, 0.5);
            }
            for (let k = 0; k < TS; k++) {
                const a = base + k * 2;
                idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            }
        });
        const vd = new BABYLON.VertexData();
        vd.positions = pos; vd.indices = idx; vd.uvs = uv;
        const nrm = []; BABYLON.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
        const m = new BABYLON.Mesh("kite" + des, scene);
        vd.applyToMesh(m);
        m.material = kiteMat;
        m.alwaysSelectAsActiveMesh = true;   // 毎フレーム動くのでカリング計算を省略
        m.doNotSyncBoundingInfo = true;
        m.isPickable = false;
        m.thinInstanceEnablePicking = false;
        return m;
    }
    const kiteMeshes = [];
    for (let k = 0; k < NDES; k++) kiteMeshes.push(buildKiteMesh(k));

    // ---------- 状態バッファ ----------
    let N = 0, px, py, pz, tx, ty, tz, bufs = [], line = null, linePos = null;

    function setCount(n) {
        N = n;
        px = new Float32Array(N + 1); py = new Float32Array(N + 1); pz = new Float32Array(N + 1);
        tx = new Float32Array(N + 1); ty = new Float32Array(N + 1); tz = new Float32Array(N + 1);
        bufs = [];
        for (let k = 0; k < NDES; k++) {
            const cnt = Math.floor((N - 1 - k) / NDES) + 1;       // i=1..N のうち (i-1)%5==k
            const b = new Float32Array(Math.max(cnt, 0) * 16);
            bufs.push(b);
            kiteMeshes[k].thinInstanceSetBuffer("matrix", b, 16, false);
        }
        if (line) line.dispose();
        const pts = [];
        for (let i = 0; i <= N; i++) pts.push(new BABYLON.Vector3(0, i, 0));
        line = BABYLON.MeshBuilder.CreateLines("kiteLine", { points: pts, updatable: true }, scene);
        line.color = new BABYLON.Color3(0.12, 0.1, 0.09);
        line.alwaysSelectAsActiveMesh = true;
        line.isPickable = false;
        linePos = new Float32Array((N + 1) * 3);
        P.count = n;
        updateTrain(time);
    }

    // ---------- 糸の形(風の進行波を角度に与えて積分) ----------
    const DEG = Math.PI / 180;
    // [波長m, 振幅deg, 波速倍率, 位相]
    const LAT = [[3000, 2.2, 0.8, 0.0], [700, 2.6, 1.0, 1.7], [160, 3.2, 1.3, 0.7], [38, 4.5, 1.8, 2.0], [9, 6.0, 2.4, 4.0]];
    const VER = [[1800, 1.6, 0.8, 0.9], [400, 1.8, 1.0, 2.4], [90, 2.4, 1.4, 0.3], [17, 3.5, 2.0, 1.1]];

    let time = 0;
    let nearestTrain = Infinity;                     // カメラから糸(凧)までの最短距離
    function updateTrain(t) {
        const wf = P.wind / 7;
        const c = Math.max(1.5, P.wind * 0.9);                   // 波の伝わる速さ(m/s)
        const th0 = P.elev * DEG;
        // 風向きのゆっくりした揺らぎ(全体の首振り)
        const phi0 = (1.8 * Math.sin(t * 0.045) + 0.9 * Math.sin(t * 0.11 + 1.0)) * DEG * (0.6 + 0.4 * wf);
        const th1 = (1.5 * Math.sin(t * 0.06 + 0.5)) * DEG * wf;
        const ds = P.spacing;
        let x = ANCHOR.x, y = ANCHOR.y, z = ANCHOR.z;
        const Dx = D.x, Dz = D.z, Sx = S.x, Sz = S.z;
        for (let i = 0; i <= N; i++) {
            const s = i * ds;
            let phi = phi0, th = th0 + th1;
            for (let k = 0; k < LAT.length; k++) {
                const w = LAT[k];
                phi += w[1] * DEG * wf * Math.sin(2 * Math.PI * (s - c * w[2] * t) / w[0] + w[3]);
            }
            for (let k = 0; k < VER.length; k++) {
                const w = VER[k];
                th += w[1] * DEG * wf * Math.sin(2 * Math.PI * (s - c * w[2] * t) / w[0] + w[3]);
            }
            // 根元付近は少し垂れて(凧の揚力が少ない)、上に行くほど仰角が上がる
            th += (-6 * Math.exp(-s / 25) + 3 * Math.min(1, s / 3000)) * DEG;
            const ch = Math.cos(th), sh = Math.sin(th), cp = Math.cos(phi), sp = Math.sin(phi);
            const hx = cp * Dx + sp * Sx, hz = cp * Dz + sp * Sz;  // 水平方向
            tx[i] = ch * hx; ty[i] = sh; tz[i] = ch * hz;
            px[i] = x; py[i] = y; pz[i] = z;
            x += tx[i] * ds; y += ty[i] * ds; z += tz[i] * ds;
        }
        // 糸: 画面上で短すぎる区間は間引く(1px 未満の線分はラスタライズで消えて点線になるため)
        const cpos = camera.position;
        const pxPerRad = engine.getRenderHeight() / camera.fov;
        let w = 0, acc = 0;
        nearestTrain = Infinity;
        for (let i = 0; i <= N; i++) {
            if (i > 0) acc += ds;
            const dist = Math.hypot(px[i] - cpos.x, py[i] - cpos.y, pz[i] - cpos.z) + 1e-3;
            if (dist < nearestTrain) nearestTrain = dist;
            if (i === 0 || i === N || acc * pxPerRad / dist >= 3) {
                linePos[w * 3] = px[i]; linePos[w * 3 + 1] = py[i]; linePos[w * 3 + 2] = pz[i]; w++; acc = 0;
            }
        }
        for (let j = w; j <= N; j++) { linePos[j * 3] = px[N]; linePos[j * 3 + 1] = py[N]; linePos[j * 3 + 2] = pz[N]; }
        line.updateVerticesData(BABYLON.VertexBuffer.PositionKind, linePos);

        // 凧の姿勢行列
        const sc = P.size;
        const alpha0 = Math.min(80, P.elev + 24) * DEG;
        const cnt = new Int32Array(NDES);
        const minPx = P.boost ? 3 : 0;
        for (let i = 1; i <= N; i++) {
            const k = (i - 1) % NDES;
            const b = bufs[k], o = cnt[k]++ * 16;
            // 強調表示: 遠い凧は最小サイズまで拡大し、重なりすぎないよう 2^n 個おきに間引く
            let sc = P.size;
            if (minPx > 0) {
                const dist = Math.hypot(px[i] - cpos.x, py[i] - cpos.y, pz[i] - cpos.z);
                const need = dist * minPx / pxPerRad / 0.8;
                const F = need / P.size;
                if (F > 1) {
                    const stride = 1 << Math.max(0, Math.ceil(Math.log2(F * 0.7)));
                    sc = (i % stride === 0) ? need : 0;
                }
            }
            // 水平な風下方向(糸の接線から)
            let hx = tx[i], hz = tz[i]; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
            const al = alpha0 + 5 * DEG * Math.sin(t * 2.1 * wf + i * 0.71) * wf;
            const ca = Math.cos(al), sa = Math.sin(al);
            // spine(上): 上端を風上側へ倒す / 背面方向Z: 風下・上向き(表面は風上・下=地上側を向く)
            let Yx = -ca * hx, Yy = sa, Yz = -ca * hz;
            let Zx = sa * hx, Zy = ca, Zz = sa * hz;
            // X = Y × Z
            let Xx = Yy * Zz - Yz * Zy, Xy = Yz * Zx - Yx * Zz, Xz = Yx * Zy - Yy * Zx;
            // ロール(Z軸回り)
            const ro = (8 * Math.sin(t * 1.9 * wf + i * 0.37) + 3 * Math.sin(t * 3.7 + i * 1.13)) * DEG * wf;
            const cr = Math.cos(ro), sr = Math.sin(ro);
            const nXx = Xx * cr + Yx * sr, nXy = Xy * cr + Yy * sr, nXz = Xz * cr + Yz * sr;
            const nYx = -Xx * sr + Yx * cr, nYy = -Xy * sr + Yy * cr, nYz = -Xz * sr + Yz * cr;
            // ヨー(Y軸回り)
            const yw = 6 * DEG * Math.sin(t * 1.3 * wf + i * 0.53) * wf;
            const cy = Math.cos(yw), sy = Math.sin(yw);
            const fXx = nXx * cy - Zx * sy, fXy = nXy * cy - Zy * sy, fXz = nXz * cy - Zz * sy;
            const fZx = nXx * sy + Zx * cy, fZy = nXy * sy + Zy * cy, fZz = nXz * sy + Zz * cy;
            if (sc === 0) { b.fill(0, o, o + 16); continue; }
            b[o] = fXx * sc; b[o + 1] = fXy * sc; b[o + 2] = fXz * sc; b[o + 3] = 0;
            b[o + 4] = nYx * sc; b[o + 5] = nYy * sc; b[o + 6] = nYz * sc; b[o + 7] = 0;
            b[o + 8] = fZx * sc; b[o + 9] = fZy * sc; b[o + 10] = fZz * sc; b[o + 11] = 0;
            b[o + 12] = px[i]; b[o + 13] = py[i]; b[o + 14] = pz[i]; b[o + 15] = 1;
        }
        for (let k = 0; k < NDES; k++) kiteMeshes[k].thinInstanceBufferUpdated("matrix");

        flutter.time = t;
        flutter.amp = 0.6 + 0.08 * P.wind;
        flutter.freq = 4 + 1.1 * P.wind;
    }

    const tip = () => new BABYLON.Vector3(px[N], py[N], pz[N]);
    const at = (s) => { const i = Math.min(N, Math.max(0, Math.round(s / P.spacing))); return new BABYLON.Vector3(px[i], py[i], pz[i]); };

    // ---------- カメラプリセット ----------
    function setCamera(mode) {
        P.camMode = mode;
        const L = N * P.spacing;
        if (mode === "ground") {
            const tg = at(Math.min(L * 0.5, 120));
            camera.setTarget(tg);
            camera.setPosition(ANCHOR.subtract(D.scale(9)).add(S.scale(-3.5)).add(new BABYLON.Vector3(0, 0.5, 0)));
        } else if (mode === "overview") {
            // 山 → 糸の中央 の延長線上から見る(山が凧の背景に来る)
            const mid = at(L * 0.5);
            const tg = new BABYLON.Vector3(mid.x, mid.y * 0.55, mid.z);
            const away = new BABYLON.Vector3(tg.x - MT_CENTER.x, 0, tg.z - MT_CENTER.z).normalize();
            camera.setTarget(tg);
            camera.setPosition(tg.add(away.scale(0.95 * L + 20)).add(new BABYLON.Vector3(0, 1.7 + 0.02 * L - tg.y, 0)));
        } else if (mode === "mountain") {
        camera.setTarget(new BABYLON.Vector3(MT_CENTER.x, 1800, MT_CENTER.z));
        camera.setPosition(new BABYLON.Vector3(MT_CENTER.x - 3000, 300, MT_CENTER.z - 30000));
    } else if (mode === "follow") {
            const tp = tip();
            camera.setTarget(tp);
            const r = 14 + 6 * P.size;
            camera.setPosition(tp.add(S.scale(0.75 * r)).subtract(D.scale(0.8 * r)).add(new BABYLON.Vector3(0, -0.25 * r, 0)));
        }
    }

    scene.onBeforeRenderObservable.add(() => {
        const dt = Math.min(0.05, engine.getDeltaTime() / 1000);
        time += dt;
        updateTrain(time);
        if (P.camMode === "follow") camera.target.copyFrom(tip());
        // near 面(minZ)は「いちばん近い物体までの距離」の4割にする。
        // near 面が近すぎると遠方の奥行き精度が落ち、山の裾などがちらつく。
        const cp = camera.position;
        const groundDist = cp.y - terrainHeightApprox(cp.x, cp.z);
        const nearest = Math.min(nearestTrain - 1.0 * P.size, groundDist);
        camera.minZ = Math.min(1000, Math.max(0.1, nearest * 0.4));
        camera.panningSensibility = Math.max(0.02, 3000 / camera.radius);
        const tp = tip();
        info.text = `凧 ${P.count.toLocaleString()} 個 / 糸 ${(N * P.spacing).toLocaleString()} m\n先頭の高さ ${tp.y.toFixed(0)} m  水平距離 ${Math.hypot(tp.x, tp.z).toFixed(0)} m`;
    });

    // ---------- GUI ----------
    const ui = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("ui", true, scene);
    const panel = new BABYLON.GUI.StackPanel();
    panel.width = "260px";
    panel.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    panel.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    panel.paddingLeft = "10px"; panel.paddingTop = "10px";
    panel.background = "rgba(20,25,40,0.55)";
    ui.addControl(panel);

    const label = (txt, h = "26px", size = 15) => {
        const tb = new BABYLON.GUI.TextBlock(); tb.text = txt; tb.height = h; tb.color = "white"; tb.fontSize = size;
        tb.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT; tb.paddingLeft = "10px";
        panel.addControl(tb); return tb;
    };
    const buttonRow = (items) => {
        const row = new BABYLON.GUI.StackPanel(); row.isVertical = false; row.height = "36px"; row.paddingLeft = "6px";
        const btns = items.map(([txt, fn]) => {
            const b = BABYLON.GUI.Button.CreateSimpleButton("b" + txt, txt);
            b.width = (240 / items.length) + "px"; b.height = "32px"; b.paddingRight = "4px";
            b.color = "white"; b.fontSize = 13; b.cornerRadius = 4; b.background = "#3a4a6a";
            b.onPointerUpObservable.add(() => { fn(); btns.forEach(x => x.background = "#3a4a6a"); b.background = "#c8502c"; });
            row.addControl(b); return b;
        });
        panel.addControl(row); return btns;
    };
    const slider = (title, min, max, val, step, fmt, fn) => {
        const tb = label(`${title}: ${fmt(val)}`, "22px", 13);
        const s = new BABYLON.GUI.Slider(); s.minimum = min; s.maximum = max; s.value = val; s.step = step;
        s.height = "18px"; s.width = "230px"; s.color = "#e9a03b"; s.background = "#555"; s.paddingLeft = "10px";
        s.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        s.onValueChangedObservable.add(v => { tb.text = `${title}: ${fmt(v)}`; fn(v); });
        panel.addControl(s);
        const sp = new BABYLON.GUI.Rectangle(); sp.height = "6px"; sp.thickness = 0; panel.addControl(sp);
        return s;
    };

    label("連だこ", "30px", 18).fontWeight = "bold";
    label("凧の数", "22px", 13);
    const countBtns = buttonRow([
        ["100個", () => { setCount(100); setCamera("overview"); camBtns.forEach(b => b.background = "#3a4a6a"); camBtns[1].background = "#c8502c"; }],
        ["1,000個", () => { setCount(1000); setCamera("overview"); camBtns.forEach(b => b.background = "#3a4a6a"); camBtns[1].background = "#c8502c"; }],
        ["10,000個", () => { setCount(10000); setCamera("overview"); camBtns.forEach(b => b.background = "#3a4a6a"); camBtns[1].background = "#c8502c"; }]
    ]);
    label("カメラ", "22px", 13);
    const camBtns = buttonRow([
        ["見上げる", () => setCamera("ground")],
        ["全景", () => setCamera("overview")],
        ["先頭を追う", () => setCamera("follow")]
    ]);
    slider("風速", 2, 15, P.wind, 0.5, v => v.toFixed(1) + " m/s", v => P.wind = v);
    slider("糸の仰角", 20, 60, P.elev, 1, v => v.toFixed(0) + "°", v => P.elev = v);
    slider("凧の大きさ", 1, 20, P.size, 0.5, v => "×" + v.toFixed(1), v => P.size = v);
    const cb = new BABYLON.GUI.Checkbox(); cb.isChecked = P.boost; cb.width = "18px"; cb.height = "18px"; cb.color = "#e9a03b";
    cb.onIsCheckedChangedObservable.add(v => P.boost = v);
    const cbRow = BABYLON.GUI.Control.AddHeader(cb, "遠くの凧を強調表示", "200px", { isHorizontal: true, controlFirst: true });
    cbRow.height = "24px"; cbRow.color = "white"; cbRow.fontSize = 13; cbRow.paddingLeft = "10px";
    cbRow.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    panel.addControl(cbRow);
    const info = label("", "46px", 13);
    info.textWrapping = true;

    // ---------- 初期化 ----------
    setCount(100);
    setCamera("overview");
    scene.metadata = { setCount, setCamera, params: P };   // 外部から操作したい時用
    countBtns[0].background = "#c8502c";
    camBtns[1].background = "#c8502c";

    return scene;
};
