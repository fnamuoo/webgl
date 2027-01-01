// ============================================================================
//  SKY LAYERS  -  Babylon.js 9 Playground (JavaScript)
//  仕様書 v0.3 準拠 / 2.5D（判定は水平面 XZ の2D計算、3Dは見た目のみ）
//
//  操作：十字キー 移動 / Z ショット / X アンダーショット / A 低速(押している間)
//        V バースト / Enter 一時停止・決定
//  ※ 最初にゲーム画面をクリックしてフォーカスしてください
// ============================================================================
export var createScene = function () {
    const scene = new BABYLON.Scene(engine);
    const GUI = BABYLON.GUI;
    const V3 = BABYLON.Vector3, C3 = BABYLON.Color3, C4 = BABYLON.Color4;
    const cvs = engine.getRenderingCanvas();

    // ========================================================================
    //  CONFIG（すべての調整値はここに集約）
    // ========================================================================
    const CONFIG = {
        // ---- フィールド・カメラ ----
        PLANE_Y: 0, LOWER_Y: -10,
        Z_SPAWN: 150, Z_ACTIVE: 135, Z_FRONT_MARGIN: 40, Z_REAR_MARGIN: 2,
        Z_SHIP_DEFAULT: 20, FOG_START: 95, FOG_END: 160,
        LOWER_SPAWN_Z: 125, OBJ_SPAWN_Z: 135, BOSS_SPAWN_Z: 115, HELP_ITEM_Z: 90, // スクロールで流れてくる物の出現位置
        CAM_POS: [0, 10, -8], CAM_TARGET: [0, -4, 50], CAM_FOV: 0.8,
        CAM_FOLLOW: 0.5, CAM_EDGE_MARGIN: 3,
        FADE_MIN_ALPHA: 0.25,
        SCROLL_SPEED: 5,

        // ---- 自機 ----
        SHIP_SPEED: 28, SHIP_SLOW_SPEED: 11,
        SHIP_HIT_R: 0.5, SHIP_BODY_R: 1.2, ITEM_PICK_R: 2.0,
        HP_START: 100, MAX_HP_CAP: 1000,
        HP_UP_MAX: 50, HP_UP_HEAL: 50, BURST_OVERFLOW_HEAL: 50,
        SPEED_MAX_LV: 3, SPEED_UP_RATE: 0.15, SPEED_RESET_LV: 1,

        // ---- 武装 ----
        WEAPON_MAX_LV: 5,
        WEAPONS: {
            FORWARD: { name: "前方", short: "F", color: [1.0, 0.35, 0.3], rate: [8, 10, 12, 14, 16], lanes: [1, 1, 2, 2, 3], speed: 120, dmg: 1 },
            SPREAD:  { name: "3方向", short: "S", color: [0.4, 1.0, 0.4], rate: [6, 7, 8, 9, 10], ways: [3, 3, 5, 5, 7], angleDeg: 12, speed: 110, dmg: 1 },
            HOMING:  { name: "追尾ミサイル", short: "H", color: [0.85, 0.45, 1.0], count: [2, 3, 4, 5, 6], reload: [0.8, 0.7, 0.6, 0.5, 0.4], speed: 60, turnDeg: 180, life: 2.5, dmg: 1 },
            LASER:   { name: "レーザー", short: "L", color: [0.4, 0.85, 1.0], rate: [4, 5.5, 7, 8.5, 10], targets: [1, 1, 2, 2, 3], speed: 300, dmg: 1 },
        },
        UNDER_RANGE: 45, UNDER_LOCK_R: 4, UNDER_FLIGHT_TIME: 0.7, UNDER_BLAST_R: 3, UNDER_ARC_H: 6,
        BURST_DURATION: 1.5, BURST_WAVE_TIME: 0.9, BURST_RADIUS: 260, BURST_MAX: 5,

        // ---- アイテム ----
        ITEM_SET_COUNT: 3, ITEM_SPACING: 5, HELP_ITEM_INTERVAL: 30,
        ITEM_WEAPONS: ["SPREAD", "HOMING", "LASER"], // アイテムで出る武装（前方は出さない）

        // ---- 敵 ----
        ENEMY_HIT_R: 1.5, LOWER_HIT_R: 1.8,
        CHARGE_TIME: 0.8, EBALL_SPEED: 25, EBALL_R: 0.6,
        SAFE_SPAWN_RADIUS: 15, REAPPEAR_DELAY: 4,
        PLANT_REDUCES_SPAWN: false,       // 将来拡張（未実装）
        ENEMIES: {
            RAM:      { hp: 1, speed: 26, shoots: false },
            SHOOTER:  { hp: 1, speed: 14, shoots: true },
            ARMOR:    { hp: 2, speed: 22, shoots: false },
            ESCORT:   { hp: 1, speed: 20, shoots: false },
            RELAUNCH: { hp: 1, speed: 26, shoots: false },
        },
        LOWERS: { PLANT: { hp: 2 }, PARKED: { hp: 1 }, CONVOY: { hp: 1 } },

        // ---- 障害物 ----
        SATELLITE_IN_BOSS: true,
        TOWER_ON_PLANE: [true, true, true],
        TOWER_R: 6,

        // ---- ボス ----
        BOSS_EVENT_T: 60, BOSS_TIME_LIMIT: 90, BOSS_HOLD_Z: 68,
        BOSS_SWAY: { amp: 8, period: 16 }, BOSS_RADIUS: 22, BOSS_PART_RING: 15,
        BOSS_PART_R: 2.5, BOSS_CORE_R: 3,
        BOSS_AIM_H: 4.5, LOWER_AIM_H: 1.2, // 照準を描く高さ（下層からの高さ。見た目と当たり判定を一致させる）
        BOSS_STAGE: [
            { parts: 4, partHP: 1, coreHP: 8, color: [0.55, 0.55, 0.6] },
            { parts: 6, partHP: 1, coreHP: 10, color: [0.5, 0.6, 0.75] },
            { parts: 8, partHP: 1, coreHP: 20, color: [0.6, 0.5, 0.65] },
        ],
        BOSS_WAVE_INTERVAL: 15, BOSS_SAT_INTERVAL: 12, BOSS_CLOUD_INTERVAL: 10,

        // ---- 進行 ----
        CONTINUE_COUNTDOWN: 10, DEATH_DELAY: 1.5, STAGE_CLEAR_TIME: 3.5,
        ENDING_DURATION: 20, ENDING_SKIP_DELAY: 1,

        // ---- スコア ----
        SCORE: {
            RAM: 100, RELAUNCH: 100, ESCORT: 100, SHOOTER: 150, ARMOR: 300,
            PARKED: 200, CONVOY: 300, PLANT: 500,
            FORMATION: 1000, BOSS_PART: 1000, BOSS_CORE: 5000, BOSS_COMPLETE: 5000,
            BOSS_TIME_PER_SEC: 100, HP_BONUS_PER_HP: 10, MAX_WEAPON_BONUS: 1000,
        },

        // ---- 難易度 ----
        DIFFICULTY: {
            KIDS: {
                label: "キッズ", invincible: 2.0, burst: 2, spawnMul: 0.6,
                fire: null, armor: { perStage: 0 },
                reappearMul: 2, reappearCap: 10, escortInterval: 8, escortShootRatio: 0,
                bossHPMul: 0.7, damage: { eball: 10, ram: 10, obstacle: 10 },
            },
            NORMAL: {
                label: "ノーマル", invincible: 1.0, burst: 1, spawnMul: 1.0,
                fire: { firstDelay: 3.0, interval: 4.0 }, armor: { perStage: 3 },
                reappearMul: 3, reappearCap: 15, escortInterval: 5, escortShootRatio: 0.25,
                bossHPMul: 1.0, damage: { eball: 10, ram: 10, obstacle: 10 },
            },
            HARD: {
                label: "ハード", invincible: 0.1, burst: 1, spawnMul: 1.4,
                fire: { firstDelay: 1.5, interval: 2.0 }, armor: { ratio: 0.1 },
                reappearMul: 5, reappearCap: 20, escortInterval: 3, escortShootRatio: 0.5,
                bossHPMul: 1.3, damage: { eball: 10, ram: 10, obstacle: 10 },
            },
        },

        // ---- 外部画像（GitHub raw の URL を設定。空なら文字で代用表示）----
//        IMAGES: { ganbatta: "", shouri: "", doyagao: "", gununu: "" },
        IMAGES: { ganbatta: "textures/tips_img/ジャンプで大喜びするちびっ子ヒロイン.png",
                  shouri: "textures/tips_img/勝利の旗を掲げる少女.png",
                  doyagao: "textures/tips_img/ドヤ顔ちびっ子ポーズ！.png",
                  gununu: "textures/tips_img/ぐぬぬっ！悔しがる少女.png" },
        // ---- Playground のテクスチャ（読めないときは自前の描画で代用）----
        TEXTURES: { cloud: "textures/cloud.png", earth: "textures/earth.jpg" },
        IMAGE_LABELS: { ganbatta: "頑張ったで賞", shouri: "勝利で賞", doyagao: "ドヤ顔で賞", gununu: "ぐぬぬ" },
        CREDITS: [
            "SKY LAYERS", "", "Game Design", "---", "", "Program", "Babylon.js 9 Playground", "",
            "Boss", "オクタ・ノア", "", "Special Thanks", "XEVIOUS (respect)", "", "Thank you for playing!",
        ],

        LOOP_HP_MUL: 1, // 周回要素（将来拡張）用
        DEBUG: { timeScale: 1, invincible: false },
    };

    // ========================================================================
    //  ステージのタイムライン（x はフィールド半幅に対する割合 -1～1）
    // ========================================================================
    const STAGES = [
        {
            name: "地上付近", kind: "GROUND",
            events: [
                [2, "wave", { pat: "swoopL", n: 3 }], [4, "parked", { x: -0.45, n: 4 }],
                [6, "wave", { pat: "swoopR", n: 3 }], [8, "plant", { x: 0.25 }],
                [10, "wave", { pat: "trail", n: 5, x: -0.3 }], [12, "convoy", { x: -0.7, n: 4, vx: 1 }],
                [14, "shooter", { x: 0.3 }], [16, "wave", { pat: "echelonL", n: 5 }],
                [18, "parked", { x: 0.35, n: 5 }], [20, "wave", { pat: "swoopL", n: 4 }],
                [22, "tower", { x: 0.55 }], [24, "plant", { x: -0.4 }],
                [26, "wave", { pat: "echelonR", n: 5 }], [29, "shooter", { x: -0.35 }], [30, "shooter", { x: 0.4 }],
                [32, "wave", { pat: "trail", n: 6, x: 0.35 }], [35, "parked", { x: -0.15, n: 6 }],
                [37, "convoy", { x: 0.6, n: 5, vx: -1 }], [39, "wave", { pat: "swoopR", n: 4 }],
                [41, "plant", { x: 0.05 }], [43, "wave", { pat: "echelonL", n: 6 }], [45, "wave", { pat: "echelonR", n: 6 }],
                [48, "shooter", { x: 0 }], [50, "wave", { pat: "trail", n: 6, x: -0.5 }],
                [53, "wave", { pat: "swoopL", n: 3 }], [54, "wave", { pat: "swoopR", n: 3 }],
            ],
        },
        {
            name: "雲海", kind: "CLOUD",
            events: (function () {
                const ev = [
                [3, "wave", { pat: "trail", n: 5, x: 0.5 }],
                [5, "plant", { x: -0.3 }], [7, "wave", { pat: "swoopL", n: 4 }],
                [9, "shooter", { x: -0.4 }], [11, "parked", { x: 0.3, n: 4 }],
                [12, "wave", { pat: "echelonR", n: 5 }], [15, "wave", { pat: "trail", n: 6, x: -0.2 }],
                [17, "plant", { x: 0.45 }], [19, "shooter", { x: 0.3 }], [20, "shooter", { x: -0.3 }],
                [22, "tower", { x: -0.6 }], [24, "wave", { pat: "echelonL", n: 6 }],
                [27, "parked", { x: -0.3, n: 5 }], [28, "wave", { pat: "swoopR", n: 4 }],
                [31, "plant", { x: 0 }], [32, "wave", { pat: "trail", n: 6, x: 0.4 }],
                [35, "shooter", { x: 0 }], [37, "wave", { pat: "swoopL", n: 4 }],
                [38, "wave", { pat: "swoopR", n: 4 }], [41, "parked", { x: 0.15, n: 6 }],
                [43, "wave", { pat: "echelonR", n: 6 }], [45, "plant", { x: -0.5 }],
                [47, "shooter", { x: 0.45 }], [48, "shooter", { x: -0.45 }],
                [51, "wave", { pat: "trail", n: 7, x: 0 }], [55, "wave", { pat: "echelonL", n: 6 }],
                ];
                const cx = [-0.8, 0.7, -0.6, 0.9, -0.9, 0.6, -0.7, 0.8, 0.65, -0.75]; // 積乱雲は左右寄り
                for (let i = 0; i < cx.length; i++) ev.push([1 + i * 6, "cloud", { x: cx[i] }]);
                return ev;
            })(),
        },
        {
            name: "成層圏", kind: "STRATO",
            events: (function () {
                const ev = [
                    [4, "wave", { pat: "swoopL", n: 3 }], [9, "plant", { x: 0.3 }], [11, "wave", { pat: "trail", n: 5, x: -0.4 }],
                    [15, "shooter", { x: 0.2 }], [18, "parked", { x: -0.3, n: 4 }], [20, "wave", { pat: "echelonR", n: 5 }],
                    [24, "tower", { x: 0.55 }], [26, "wave", { pat: "swoopR", n: 4 }], [29, "plant", { x: -0.2 }],
                    [31, "shooter", { x: -0.3 }], [33, "wave", { pat: "trail", n: 6, x: 0.3 }], [37, "parked", { x: 0.2, n: 5 }],
                    [39, "wave", { pat: "echelonL", n: 6 }], [43, "shooter", { x: 0.4 }], [44, "shooter", { x: -0.4 }],
                    [46, "plant", { x: 0.1 }], [48, "wave", { pat: "swoopL", n: 4 }], [50, "wave", { pat: "swoopR", n: 4 }],
                    [53, "wave", { pat: "trail", n: 6, x: -0.2 }],
                ];
                const xs = [0.1, -0.5, 0.6, -0.2, 0.35, -0.7, 0.05, 0.5, -0.4, 0.75, -0.1, 0.3, -0.6, 0.15, 0.55, -0.3, 0.7, -0.5, 0.0, 0.4, -0.65, 0.25];
                const rs = [4, 6, 3, 7, 5, 4, 8, 3, 5, 6, 4, 7, 3, 5, 6, 4, 8, 3, 5, 6, 4, 5];
                for (let i = 0; i < 10; i++) ev.push([2 + i * 6, "sat", { x: xs[i], r: rs[i] }]);
                return ev;
            })(),
        },
    ];

    // ========================================================================
    //  共通ユーティリティ
    // ========================================================================
    const rand = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const lerp = (a, b, t) => a + (b - a) * t;
    const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const PY = CONFIG.PLANE_Y, LY = CONFIG.LOWER_Y;

    function stdMat(name, rgb, emi, opts) {
        opts = opts || {};
        const m = new BABYLON.StandardMaterial(name, scene);
        const c = new C3(rgb[0], rgb[1], rgb[2]);
        m.diffuseColor = c;
        m.specularColor = new C3(0.15, 0.15, 0.15);
        if (opts.unlit) { m.disableLighting = true; m.emissiveColor = c; }
        else m.emissiveColor = c.scale(emi || 0);
        if (opts.alpha !== undefined) m.alpha = opts.alpha;
        if (opts.noFog) m.fogEnabled = false;
        if (opts.noCull) m.backFaceCulling = false;
        return m;
    }
    function merged(name, meshes) {
        const m = BABYLON.Mesh.MergeMeshes(meshes, true, true, undefined, false, true);
        m.name = name;
        return m;
    }
    function hideSource(m) { m.isVisible = false; m.isPickable = false; return m; }

    // Thin Instance プール（弾・エフェクトなど大量描画用）
    class ThinPool {
        constructor(mesh, cap, group) {
            this.m = mesh; this.cap = cap; this.n = 0;
            this.buf = new Float32Array(cap * 16);
            mesh.renderingGroupId = group || 0;
            mesh.isPickable = false;
            mesh.thinInstanceSetBuffer("matrix", this.buf, 16, false);
            mesh.thinInstanceCount = 0;
            mesh.alwaysSelectAsActiveMesh = true;
            mesh.isVisible = false;
        }
        begin() { this.n = 0; }
        add(x, y, z, yaw, sx, sy, sz) {
            if (this.n >= this.cap) return;
            if (sy === undefined) { sy = sx; sz = sx; }
            const o = this.n * 16, b = this.buf, c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
            b[o] = sx * c; b[o + 1] = 0; b[o + 2] = -sx * s; b[o + 3] = 0;
            b[o + 4] = 0; b[o + 5] = sy; b[o + 6] = 0; b[o + 7] = 0;
            b[o + 8] = sz * s; b[o + 9] = 0; b[o + 10] = sz * c; b[o + 11] = 0;
            b[o + 12] = x; b[o + 13] = y; b[o + 14] = z; b[o + 15] = 1;
            this.n++;
        }
        end() {
            this.m.thinInstanceCount = this.n;
            this.m.thinInstanceBufferUpdated("matrix");
            this.m.isVisible = this.n > 0;
        }
        dispose() { this.m.dispose(); }
    }

    // ========================================================================
    //  シーン・カメラ・ライト
    // ========================================================================
    scene.clearColor = new C4(0.55, 0.75, 0.95, 1);
    scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
    scene.fogStart = CONFIG.FOG_START; scene.fogEnd = CONFIG.FOG_END;
    scene.fogColor = new C3(0.55, 0.75, 0.95);

    const camera = new BABYLON.FreeCamera("cam", new V3(CONFIG.CAM_POS[0], CONFIG.CAM_POS[1], CONFIG.CAM_POS[2]), scene);
    camera.fov = CONFIG.CAM_FOV; camera.minZ = 0.5; camera.maxZ = 6000;
    camera.setTarget(new V3(CONFIG.CAM_TARGET[0], CONFIG.CAM_TARGET[1], CONFIG.CAM_TARGET[2]));
    camera.inputs.clear(); // カメラ操作は無効（キー入力をゲームで使うため）

    const hemi = new BABYLON.HemisphericLight("hemi", new V3(0.2, 1, -0.3), scene);
    hemi.intensity = 0.75; hemi.groundColor = new C3(0.35, 0.35, 0.45);
    const sun = new BABYLON.DirectionalLight("sun", new V3(-0.4, -1, 0.5), scene);
    sun.intensity = 0.7;

    // ---- フィールド寸法（カメラ視錐台から算出）----
    const CAMZ = CONFIG.CAM_POS[2], CAMY = CONFIG.CAM_POS[1];
    const F = { pitch: 0, tanV: 0, tanH: 0, zRear: 8, zRearLower: 20, zFront: 160, halfW: 40, screenHalfW: 20, camX: 0 };
    function visHalfW(z, y) {
        const h = CAMY - (y === undefined ? PY : y);
        const d = (z - CAMZ) * Math.cos(F.pitch) + h * Math.sin(F.pitch);
        return Math.max(1, d * F.tanH);
    }
    function computeField() {
        const t = CONFIG.CAM_TARGET;
        F.pitch = Math.atan2(CAMY - t[1], t[2] - CAMZ);
        F.tanV = Math.tan(CONFIG.CAM_FOV / 2);
        F.tanH = F.tanV * engine.getAspectRatio(camera);
        F.zRear = CAMZ + (CAMY - PY) / Math.tan(F.pitch + CONFIG.CAM_FOV / 2) + CONFIG.Z_REAR_MARGIN;
        F.zRearLower = CAMZ + (CAMY - LY) / Math.tan(F.pitch + CONFIG.CAM_FOV / 2);
        F.screenHalfW = visHalfW(CONFIG.Z_SHIP_DEFAULT);
        F.halfW = F.screenHalfW * 2;
        F.zFront = CONFIG.Z_SPAWN - CONFIG.Z_FRONT_MARGIN;
    }
    computeField();
    const resizeObs = engine.onResizeObservable.add(computeField);

    // ========================================================================
    //  入力（抽象化層）
    // ========================================================================
    const keys = {}, pressed = {};
    const BLOCK = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Enter", "NumpadEnter", "KeyZ", "KeyX", "KeyA", "KeyV"]);
    function onKeyDown(e) {
        if (BLOCK.has(e.code)) e.preventDefault();
        if (!keys[e.code]) pressed[e.code] = true;
        keys[e.code] = true;
    }
    function onKeyUp(e) { keys[e.code] = false; }
    function onBlur() {
        for (const k in keys) keys[k] = false;
        if (G.state === "PLAY") openPause();
    }
    if (cvs.tabIndex < 0) cvs.tabIndex = 1;
    const onPointer = () => cvs.focus();
    cvs.addEventListener("keydown", onKeyDown);
    cvs.addEventListener("keyup", onKeyUp);
    cvs.addEventListener("blur", onBlur);
    cvs.addEventListener("pointerdown", onPointer);
    window.addEventListener("blur", onBlur);
    scene.onDisposeObservable.add(() => {
        cvs.removeEventListener("keydown", onKeyDown);
        cvs.removeEventListener("keyup", onKeyUp);
        cvs.removeEventListener("blur", onBlur);
        cvs.removeEventListener("pointerdown", onPointer);
        window.removeEventListener("blur", onBlur);
        engine.onResizeObservable.remove(resizeObs);
    });
    const IN = {
        mx: () => (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0),
        mz: () => (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0),
        shot: () => !!keys.KeyZ,
        slow: () => !!keys.KeyA,
        under: () => !!pressed.KeyX,
        burst: () => !!pressed.KeyV,
        pause: () => !!(pressed.Enter || pressed.NumpadEnter),
        ok: () => !!(pressed.Enter || pressed.NumpadEnter || pressed.KeyZ),
        up: () => !!pressed.ArrowUp, down: () => !!pressed.ArrowDown,
        left: () => !!pressed.ArrowLeft, right: () => !!pressed.ArrowRight,
    };
    function clearPressed() { for (const k in pressed) delete pressed[k]; }

    // ========================================================================
    //  ゲーム状態
    // ========================================================================
    const G = {
        state: "TITLE", diff: "NORMAL",
        support: { grid: true, hitbox: true, silhouette: false, predict: false },
        stage: 0, st: 0, evi: 0, events: [], timers: [], scrollDist: 0,
        phase: "ROAD", score: 0, hiScore: 0, continued: false, continues: 0,
        bossDefeated: [false, false, false], stats: { appear: 0, kill: 0 },
        ship: null, boss: null, shell: null, burst: null, banner: null,
        stateT: 0, menuIdx: 0, titleRow: 0, restartFromBoss: false,
        armorCount: 0, ramIndex: 0, formations: {}, formId: 0, groups: {}, groupId: 0,
        bossWaveT: 0, helpT: 0, bossSatT: 0, bossCloudT: 0, clearInfo: "",
    };
    const D = () => CONFIG.DIFFICULTY[G.diff];
    const enemies = [], pBullets = [], eBalls = [], lowers = [], obstacles = [], items = [], fxList = [], clouds = [];
    scene.metadata = { game: G, config: CONFIG, debug: {} }; // デバッグ用

    function newShip() {
        return {
            x: 0, z: CONFIG.Z_SHIP_DEFAULT, hp: CONFIG.HP_START, maxHp: CONFIG.HP_START, invT: 0,
            weapon: "FORWARD", wlv: 1, speedLv: 0, burst: D().burst, fireCd: 0, alive: true, bank: 0, lean: 0,
        };
    }
    G.ship = newShip();

    // ========================================================================
    //  メッシュ（共通素材）
    // ========================================================================
    // ---- 自機 ----
    const shipRoot = new BABYLON.TransformNode("ship", scene);
    const shipBody = new BABYLON.TransformNode("shipBody", scene); shipBody.parent = shipRoot;
    (function buildShip() {
        const mBody = stdMat("shipBodyM", [0.85, 0.88, 0.95], 0.2);
        const mAcc = stdMat("shipAccM", [0.2, 0.5, 1.0], 0.5);
        const mGlow = stdMat("shipGlowM", [1, 0.65, 0.2], 0, { unlit: true });
        const add = (m, mat, x, y, z) => { m.material = mat; m.parent = shipBody; m.position.set(x, y, z); m.isPickable = false; return m; };
        add(BABYLON.MeshBuilder.CreateBox("fus", { width: 0.9, height: 0.5, depth: 3.0 }, scene), mBody, 0, 0, 0);
        const nose = add(BABYLON.MeshBuilder.CreateCylinder("nose", { diameterTop: 0, diameterBottom: 0.9, height: 1.2, tessellation: 4 }, scene), mBody, 0, 0, 2.1);
        nose.rotation.x = Math.PI / 2;
        add(BABYLON.MeshBuilder.CreateBox("wing", { width: 4.2, height: 0.12, depth: 1.3 }, scene), mAcc, 0, 0, -0.3);
        add(BABYLON.MeshBuilder.CreateBox("finL", { width: 0.1, height: 0.7, depth: 0.8 }, scene), mAcc, -0.45, 0.35, -1.15);
        add(BABYLON.MeshBuilder.CreateBox("finR", { width: 0.1, height: 0.7, depth: 0.8 }, scene), mAcc, 0.45, 0.35, -1.15);
        add(BABYLON.MeshBuilder.CreateSphere("cockpit", { diameter: 0.6, segments: 8 }, scene), mAcc, 0, 0.3, 0.6);
        add(BABYLON.MeshBuilder.CreateBox("engine", { width: 0.6, height: 0.3, depth: 0.2 }, scene), mGlow, 0, 0, -1.55);
    })();
    const hitMark = BABYLON.MeshBuilder.CreateSphere("hitMark", { diameter: CONFIG.SHIP_HIT_R * 2, segments: 8 }, scene);
    hitMark.material = stdMat("hitMarkM", [1, 1, 1], 0, { unlit: true });
    hitMark.parent = shipRoot; hitMark.renderingGroupId = 2; hitMark.isVisible = false;

    // ---- 自機の弾 ----
    const pPools = {};
    for (const k in CONFIG.WEAPONS) {
        const w = CONFIG.WEAPONS[k];
        const dims = { FORWARD: [0.3, 0.3, 1.8], SPREAD: [0.3, 0.3, 1.5], HOMING: [0.4, 0.4, 1.3], LASER: [0.22, 0.22, 4.5] }[k];
        const m = BABYLON.MeshBuilder.CreateBox("pb_" + k, { width: dims[0], height: dims[1], depth: dims[2] }, scene);
        m.material = stdMat("pbM_" + k, w.color, 0, { unlit: true });
        pPools[k] = new ThinPool(m, 500, 1);
    }
    // ---- 敵弾（エネルギーボール）・予測線・爆発・砂塵 ----
    const ebOuter = new ThinPool((() => { const m = BABYLON.MeshBuilder.CreateSphere("ebO", { diameter: 1.5, segments: 8 }, scene); m.material = stdMat("ebOM", [1, 0.2, 0.5], 0, { unlit: true, alpha: 0.7 }); return m; })(), 400, 2);
    const ebInner = new ThinPool((() => { const m = BABYLON.MeshBuilder.CreateSphere("ebI", { diameter: 0.8, segments: 8 }, scene); m.material = stdMat("ebIM", [1, 1, 1], 0, { unlit: true }); return m; })(), 400, 2);
    const predPool = new ThinPool((() => { const m = BABYLON.MeshBuilder.CreateBox("pred", { width: 0.12, height: 0.04, depth: 1 }, scene); m.material = stdMat("predM", [1, 0.45, 0.65], 0, { unlit: true, alpha: 0.55 }); return m; })(), 400, 2);
    const fxPool = new ThinPool((() => { const m = BABYLON.MeshBuilder.CreateSphere("fx", { diameter: 2, segments: 8 }, scene); m.material = stdMat("fxM", [1, 0.6, 0.15], 0, { unlit: true, alpha: 0.6 }); return m; })(), 300, 1);
    const fxPool2 = new ThinPool((() => { const m = BABYLON.MeshBuilder.CreateSphere("fx2", { diameter: 2, segments: 8 }, scene); m.material = stdMat("fx2M", [1, 1, 0.8], 0, { unlit: true, alpha: 0.9 }); return m; })(), 300, 1);

    // ---- 敵（空中）----
    const enemyBase = {};
    (function buildEnemies() {
        const r = BABYLON.MeshBuilder.CreatePolyhedron("eRAM", { type: 1, size: 1.1 }, scene);
        r.scaling.z = 1.5; r.bakeCurrentTransformIntoVertices();
        r.material = stdMat("eRAMM", [0.95, 0.25, 0.2], 0.35);
        enemyBase.RAM = hideSource(r);

        const a = BABYLON.MeshBuilder.CreatePolyhedron("eARMOR", { type: 2, size: 1.0 }, scene);
        a.material = stdMat("eARMORM", [0.55, 0.65, 0.8], 0.3);
        enemyBase.ARMOR = hideSource(a);

        const t = BABYLON.MeshBuilder.CreateTorus("sht", { diameter: 2.6, thickness: 0.55, tessellation: 16 }, scene);
        t.material = stdMat("shtM", [0.75, 0.3, 0.95], 0.35);
        const s = BABYLON.MeshBuilder.CreateSphere("shs", { diameter: 1.4, segments: 8 }, scene);
        s.material = stdMat("shsM", [1, 0.85, 0.3], 0.5);
        enemyBase.SHOOTER = hideSource(merged("eSHOOTER", [t, s]));

        const e = BABYLON.MeshBuilder.CreatePolyhedron("eESC", { type: 0, size: 1.1 }, scene);
        e.material = stdMat("eESCM", [1, 0.55, 0.15], 0.4);
        enemyBase.ESCORT = hideSource(e);

        // 発進前の敵機・再登場機（同じ見た目）
        const mk = (name, col) => {
            const f = BABYLON.MeshBuilder.CreateBox(name + "f", { width: 0.8, height: 0.5, depth: 2.6 }, scene);
            f.material = stdMat(name + "fM", col, 0.25);
            const w = BABYLON.MeshBuilder.CreateBox(name + "w", { width: 3.4, height: 0.12, depth: 1.0 }, scene);
            w.material = stdMat(name + "wM", [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7], 0.2);
            return merged(name, [f, w]);
        };
        enemyBase.RELAUNCH = hideSource(mk("eRELAUNCH", [0.3, 0.6, 0.35]));
    })();

    // ---- 下層の目標 ----
    const lowerBase = {};
    (function buildLowers() {
        const c = BABYLON.MeshBuilder.CreateCylinder("plc", { diameter: 4, height: 1.6, tessellation: 12 }, scene);
        c.material = stdMat("plcM", [0.45, 0.45, 0.5], 0.15); c.position.y = 0.8;
        const d = BABYLON.MeshBuilder.CreateSphere("pld", { diameter: 3.2, segments: 12, slice: 0.5 }, scene);
        d.material = stdMat("pldM", [1, 0.85, 0.2], 0.45); d.position.y = 1.6;
        lowerBase.PLANT = hideSource(merged("lPLANT", [c, d]));

        const f = BABYLON.MeshBuilder.CreateBox("pkf", { width: 0.8, height: 0.5, depth: 2.6 }, scene);
        f.material = stdMat("pkfM", [0.3, 0.6, 0.35], 0.2); f.position.y = 0.35;
        const w = BABYLON.MeshBuilder.CreateBox("pkw", { width: 3.4, height: 0.12, depth: 1.0 }, scene);
        w.material = stdMat("pkwM", [0.21, 0.42, 0.25], 0.15); w.position.y = 0.35;
        lowerBase.PARKED = hideSource(merged("lPARKED", [f, w]));

        const t = BABYLON.MeshBuilder.CreateBox("cv", { width: 2, height: 1.4, depth: 3 }, scene);
        t.material = stdMat("cvM", [0.6, 0.45, 0.3], 0.15); t.position.y = 0.7;
        t.bakeCurrentTransformIntoVertices();
        lowerBase.CONVOY = hideSource(t);

        const p = BABYLON.MeshBuilder.CreateBox("plate", { width: 7, height: 0.6, depth: 7 }, scene);
        p.material = stdMat("plateM", [0.4, 0.42, 0.48], 0.1); p.position.y = -0.3;
        p.bakeCurrentTransformIntoVertices();
        lowerBase.PLATE = hideSource(p);
    })();

    // ---- アイテム ----
    const ITEM_DEF = {
        FORWARD: { color: [1, 0.3, 0.25], label: "F" }, SPREAD: { color: [0.3, 1, 0.35], label: "3W" },
        HOMING: { color: [0.8, 0.4, 1], label: "MS" }, LASER: { color: [0.35, 0.75, 1], label: "LS" },
        HP: { color: [1, 1, 1], label: "HP" }, BURST: { color: [1, 0.9, 0.2], label: "+B" }, SPEED: { color: [1, 0.55, 0.1], label: ">>" },
    };
    const itemBase = {}, itemLabelBase = {};
    for (const k in ITEM_DEF) {
        const d = ITEM_DEF[k];
        const m = BABYLON.MeshBuilder.CreatePolyhedron("it_" + k, { type: 1, size: 0.8 }, scene);
        m.material = stdMat("itM_" + k, d.color, 0.6);
        m.renderingGroupId = 2;
        itemBase[k] = hideSource(m);
        const dt = new BABYLON.DynamicTexture("itT_" + k, { width: 128, height: 128 }, scene, false);
        const ctx = dt.getContext();
        ctx.clearRect(0, 0, 128, 128);
        ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.beginPath(); ctx.arc(64, 64, 56, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.font = "bold " + (d.label.length > 1 ? 56 : 76) + "px sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(d.label, 64, 68);
        dt.hasAlpha = true; dt.update();
        const lm = new BABYLON.StandardMaterial("itLM_" + k, scene);
        lm.diffuseTexture = dt; lm.emissiveColor = new C3(1, 1, 1); lm.disableLighting = true;
        lm.useAlphaFromDiffuseTexture = true; lm.backFaceCulling = false;
        const lp = BABYLON.MeshBuilder.CreatePlane("itL_" + k, { size: 1.6 }, scene);
        lp.material = lm; lp.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL; lp.renderingGroupId = 2;
        itemLabelBase[k] = hideSource(lp);
    }

    // ---- アンダーショットの照準・弾道・弾 ----
    const reticle = BABYLON.MeshBuilder.CreateTorus("reticle", { diameter: CONFIG.UNDER_LOCK_R * 2, thickness: 0.3, tessellation: 24 }, scene);
    const reticleMat = stdMat("reticleM", [0.6, 1, 0.8], 0, { unlit: true, alpha: 0.35 });
    reticle.material = reticleMat; reticle.renderingGroupId = 1; reticle.isPickable = false;
    const reticleCross = BABYLON.MeshBuilder.CreateBox("reticleX", { width: 1.6, height: 0.05, depth: 0.2 }, scene);
    reticleCross.material = reticleMat; reticleCross.parent = reticle; reticleCross.renderingGroupId = 1;
    const reticleCross2 = reticleCross.clone("reticleX2"); reticleCross2.parent = reticle; reticleCross2.renderingGroupId = 1; reticleCross2.rotation.y = Math.PI / 2;
    const ARC_N = 16;
    let arcPts = []; for (let i = 0; i < ARC_N; i++) arcPts.push(new V3(0, 0, 0));
    let arcLine = BABYLON.MeshBuilder.CreateLines("arc", { points: arcPts, updatable: true }, scene);
    arcLine.color = new C3(1, 0.95, 0.3); arcLine.renderingGroupId = 1; arcLine.isVisible = false;
    const shellMesh = BABYLON.MeshBuilder.CreateSphere("shell", { diameter: 0.9, segments: 8 }, scene);
    shellMesh.material = stdMat("shellM", [1, 0.95, 0.4], 0, { unlit: true });
    shellMesh.renderingGroupId = 1; shellMesh.isVisible = false;

    // ---- バーストの衝撃波 ----
    const burstRing = BABYLON.MeshBuilder.CreateTorus("burstRing", { diameter: 2, thickness: 0.08, tessellation: 64 }, scene);
    burstRing.material = stdMat("burstM", [0.6, 0.95, 1], 0, { unlit: true, alpha: 0.7 });
    burstRing.renderingGroupId = 2; burstRing.isVisible = false;

    // ---- 自機周りのグリッド（シェーダ）----
    BABYLON.Effect.ShadersStore.skyLayersGridVertexShader = `
        precision highp float;
        attribute vec3 position;
        uniform mat4 world; uniform mat4 worldViewProjection;
        varying vec3 vW;
        void main(void){ vW = (world * vec4(position,1.0)).xyz; gl_Position = worldViewProjection * vec4(position,1.0); }`;
    BABYLON.Effect.ShadersStore.skyLayersGridFragmentShader = `
        precision highp float;
        varying vec3 vW;
        uniform vec2 shipPos; uniform float scrollZ; uniform float cell; uniform float radius;
        void main(void){
            vec2 g = vec2(vW.x, vW.z + scrollZ) / cell;
            vec2 f = abs(fract(g - 0.5) - 0.5);
            float line = 1.0 - smoothstep(0.0, 0.035, min(f.x, f.y));
            float d = distance(vW.xz, shipPos);
            float a = line * (1.0 - smoothstep(radius * 0.3, radius, d)) * 0.32;
            if (a < 0.01) discard;
            gl_FragColor = vec4(0.65, 0.95, 1.0, a);
        }`;
    const gridMat = new BABYLON.ShaderMaterial("gridM", scene, { vertex: "skyLayersGrid", fragment: "skyLayersGrid" }, {
        attributes: ["position"], uniforms: ["world", "worldViewProjection", "shipPos", "scrollZ", "cell", "radius"], needAlphaBlending: true,
    });
    gridMat.backFaceCulling = false;
    gridMat.setFloat("cell", 4); gridMat.setFloat("radius", 18);
    const grid = BABYLON.MeshBuilder.CreateGround("grid", { width: 60, height: 60 }, scene);
    grid.material = gridMat; grid.isPickable = false;

    // ========================================================================
    //  ステージ環境（地形・雲・宇宙）
    // ========================================================================
    let env = null;
    function makeDT(name, size, draw) {
        const dt = new BABYLON.DynamicTexture(name, { width: size, height: size }, scene, true);
        const ctx = dt.getContext(); draw(ctx, size); dt.update(); return dt;
    }
    // ---- 雲の粒（textures/cloud.png を明るさ→透明度に変換し、丸くぼかして使う）----
    let puffWhite = null, puffShade = null;
    (function loadCloud() {
        const url = CONFIG.TEXTURES.cloud; if (!url) return;
        const im = new Image(); im.crossOrigin = "anonymous";
        im.onload = () => {
            try {
                const mk = (rgb) => {
                    const N = 128, c = document.createElement("canvas"); c.width = c.height = N;
                    const x = c.getContext("2d"); x.drawImage(im, 0, 0, N, N);
                    const d = x.getImageData(0, 0, N, N), p = d.data;
                    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
                        const k = (j * N + i) * 4;
                        const lum = (p[k] * 0.3 + p[k + 1] * 0.59 + p[k + 2] * 0.11) / 255;
                        const r = Math.hypot(i - N / 2 + 0.5, j - N / 2 + 0.5) / (N / 2);
                        const m = r >= 1 ? 0 : (1 - r * r) * (1 - r * r);
                        p[k] = rgb[0]; p[k + 1] = rgb[1]; p[k + 2] = rgb[2];
                        p[k + 3] = Math.min(p[k + 3] / 255, 0.25 + lum * 0.75) * m * 255;
                    }
                    x.putImageData(d, 0, 0); return c;
                };
                puffWhite = mk([255, 255, 255]); puffShade = mk([150, 166, 205]);
            } catch (e) { puffWhite = puffShade = null; }
        };
        im.src = url;
    })();
    function drawPuff(ctx, x, y, r, a, shade) {
        const img = shade ? puffShade : puffWhite;
        if (img) { ctx.globalAlpha = a; ctx.drawImage(img, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; return; }
        const c = shade ? "150,166,205" : "255,255,255";
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.55, `rgba(${c},${a * 0.6})`); g.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    function drawPuffWrap(ctx, S, x, y, r, a, shade) { // タイルの継ぎ目が出ないよう端をまたいで描く
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const px = x + dx * S, py = y + dy * S;
            if (px + r < 0 || px - r > S || py + r < 0 || py - r > S) continue;
            drawPuff(ctx, px, py, r, a, shade);
        }
    }
    function buildEnv(kind) {
        const E = { meshes: [], tiles: [], tileD: 160, pools: [], dust: null, update: null };
        const own = (m) => { E.meshes.push(m); return m; };
        const TILE_N = 3, TILE_W = 520, TILE_D = 160;
        function makeTiles(make) {
            for (let i = 0; i < TILE_N; i++) {
                const root = own(new BABYLON.TransformNode("tile" + i, scene));
                root.position.z = CAMZ - 30 + TILE_D / 2 + i * TILE_D;
                make(root, i);
                E.tiles.push(root);
            }
        }
        let sky, fogC, dustOn = false;
        if (kind === "GROUND") {
            sky = [0.55, 0.75, 0.95]; fogC = sky;
            const tex = makeDT("groundT", 512, (ctx, s) => {
                ctx.fillStyle = "#5d8f4a"; ctx.fillRect(0, 0, s, s);
                const cols = ["#6c9e55", "#4f7f3e", "#87a85a", "#9b8f5a", "#5a8a5f"];
                for (let i = 0; i < 70; i++) { ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(rand(0, s), rand(0, s), rand(20, 90), rand(20, 90)); }
                ctx.strokeStyle = "#3f6fa8"; ctx.lineWidth = 18; ctx.beginPath();
                for (let y = 0; y <= s; y += 8) { const x = s * 0.3 + Math.sin(y / s * Math.PI * 2) * 60; y === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
                ctx.stroke();
                ctx.strokeStyle = "#b8b09a"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(s * 0.72, 0); ctx.lineTo(s * 0.72, s); ctx.stroke();
            });
            const gm = own(new BABYLON.StandardMaterial("groundM", scene));
            gm.diffuseTexture = tex; gm.specularColor = new C3(0, 0, 0); tex.uScale = 3; tex.vScale = 1;
            const treeBase = hideSource(own(BABYLON.MeshBuilder.CreateCylinder("tree", { diameterTop: 0, diameterBottom: 2.2, height: 3.5, tessellation: 6 }, scene)));
            treeBase.material = own(stdMat("treeM", [0.18, 0.42, 0.2], 0.05));
            const bldBase = hideSource(own(BABYLON.MeshBuilder.CreateBox("bld", { size: 1 }, scene)));
            bldBase.material = own(stdMat("bldM", [0.7, 0.7, 0.72], 0.05));
            makeTiles((root) => {
                const g = own(BABYLON.MeshBuilder.CreateGround("ground", { width: TILE_W, height: TILE_D }, scene));
                g.material = gm; g.parent = root; g.position.y = LY;
                for (let k = 0; k < 45; k++) {
                    const t = own(treeBase.createInstance("tr")); t.parent = root;
                    t.position.set(rand(-TILE_W / 2, TILE_W / 2), LY + 1.75, rand(-TILE_D / 2, TILE_D / 2));
                }
                for (let k = 0; k < 10; k++) {
                    const b = own(bldBase.createInstance("bd")); b.parent = root;
                    const h = rand(1.5, 5);
                    b.scaling.set(rand(2, 5), h, rand(2, 5));
                    b.position.set(rand(-TILE_W / 2, TILE_W / 2), LY + h / 2, rand(-TILE_D / 2, TILE_D / 2));
                }
            });
        } else if (kind === "CLOUD") {
            sky = [0.36, 0.6, 0.92]; fogC = [0.76, 0.84, 0.95]; dustOn = true;
            // 空（上ほど濃い青。頂点カラーでグラデーション）
            const dome = own(BABYLON.MeshBuilder.CreateSphere("dome", { diameter: 2400, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene));
            dome.infiniteDistance = true; dome.isPickable = false;
            {
                const pos = dome.getVerticesData(BABYLON.VertexBuffer.PositionKind), col = [];
                const top = [0.13, 0.33, 0.78], mid = [0.45, 0.66, 0.93], hor = [0.8, 0.87, 0.97];
                for (let i = 0; i < pos.length; i += 3) {
                    const t = clamp(pos[i + 1] / 1200, 0, 1); // 画面に映るのは水平線から約10°上まで
                    const c = t < 0.04 ? [0, 1, 2].map((k) => lerp(hor[k], mid[k], t / 0.04)) : [0, 1, 2].map((k) => lerp(mid[k], top[k], clamp((t - 0.04) / 0.14, 0, 1)));
                    col.push(c[0], c[1], c[2], 1);
                }
                dome.setVerticesData(BABYLON.VertexBuffer.ColorKind, col);
            }
            const domeM = own(new BABYLON.StandardMaterial("domeM", scene));
            domeM.emissiveColor = new C3(1, 1, 1); domeM.disableLighting = true; domeM.fogEnabled = false; domeM.backFaceCulling = false; // 頂点カラー×emissive で色が出る
            dome.material = domeM;
            // 雲海の底（不透明・影付きの雲の模様）
            const baseTex = makeDT("cloudBaseT", 512, (ctx, S) => {
                ctx.fillStyle = "#a9bcdb"; ctx.fillRect(0, 0, S, S);
                for (let i = 0; i < 110; i++) drawPuffWrap(ctx, S, rand(0, S), rand(0, S), rand(35, 80), 0.9, true);
                for (let i = 0; i < 130; i++) { const x = rand(0, S), y = rand(0, S), r = rand(18, 55); drawPuffWrap(ctx, S, x, y - r * 0.15, r, 0.95, false); }
            });
            baseTex.uScale = 3;
            const bm = own(new BABYLON.StandardMaterial("cloudBaseM", scene));
            bm.diffuseTexture = baseTex; bm.emissiveColor = new C3(0.22, 0.24, 0.28); bm.specularColor = new C3(0, 0, 0);
            // 雲海の表面のもこもこ（ビルボード）
            const puffTex = (name, shade) => {
                const t = makeDT(name, 128, (ctx, S) => { ctx.clearRect(0, 0, S, S); drawPuff(ctx, S / 2, S / 2, S / 2, 1, shade); });
                t.hasAlpha = true; return t;
            };
            const puffMat = (name, shade, col) => {
                const m = own(new BABYLON.StandardMaterial(name, scene));
                m.diffuseTexture = own(puffTex(name + "T", shade)); m.useAlphaFromDiffuseTexture = true;
                m.emissiveColor = col; m.disableLighting = true; m.backFaceCulling = false; m.alpha = 0.92;
                return m;
            };
            const puffW = hideSource(own(BABYLON.MeshBuilder.CreatePlane("puffW", { size: 1 }, scene)));
            puffW.material = puffMat("puffWM", false, new C3(1, 1, 1));
            const puffS = hideSource(own(BABYLON.MeshBuilder.CreatePlane("puffS", { size: 1 }, scene)));
            puffS.material = puffMat("puffSM", true, new C3(0.8, 0.86, 0.97));
            makeTiles((root) => {
                const b = own(BABYLON.MeshBuilder.CreateGround("cbase", { width: TILE_W, height: TILE_D }, scene));
                b.material = bm; b.parent = root; b.position.y = LY - 4;
                for (let k = 0; k < 36; k++) {
                    const shade = k % 3 === 0;
                    const p = own((shade ? puffS : puffW).createInstance("pf"));
                    p.parent = root; p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
                    const sc = rand(14, 32);
                    p.scaling.set(sc * 1.5, sc * 0.75, 1);
                    p.position.set(rand(-TILE_W / 2, TILE_W / 2), LY - (shade ? 2 : 0.5) + sc * 0.12, rand(-TILE_D / 2, TILE_D / 2));
                }
            });
            // 積乱雲（ビルボード）の素材
            const cbTex = makeDT("cbT", 256, (ctx, S) => {
                ctx.clearRect(0, 0, S, S);
                for (let pass = 0; pass < 2; pass++) {
                    for (let i = 0; i < 70; i++) {
                        const y = rand(S * 0.12, S * 0.92), spread = (y / S) * S * 0.36 + 8;
                        const x = S / 2 + rand(-spread, spread), r = rand(16, 34) * (0.6 + y / S * 0.6);
                        if (pass === 0) drawPuff(ctx, x + r * 0.25, y + r * 0.3, r, 0.8, true);
                        else drawPuff(ctx, x, y, r * 0.9, 0.85, false);
                    }
                }
            });
            cbTex.hasAlpha = true;
            const cbm = own(new BABYLON.StandardMaterial("cbM", scene));
            cbm.diffuseTexture = cbTex; cbm.useAlphaFromDiffuseTexture = true; cbm.emissiveColor = new C3(0.95, 0.97, 1);
            cbm.disableLighting = true; cbm.backFaceCulling = false; cbm.alpha = 0.6;
            E.cloudBase = hideSource(own(BABYLON.MeshBuilder.CreatePlane("cb", { width: 46, height: 70 }, scene)));
            E.cloudBase.material = cbm;
        } else {
            sky = [0.02, 0.03, 0.08]; fogC = [0.03, 0.05, 0.12]; dustOn = true;
            const earth = own(BABYLON.MeshBuilder.CreateSphere("earth", { diameter: 4000, segments: 64 }, scene));
            earth.position.set(0, -2000 - 350, 900);
            earth.rotation.x = Math.PI / 2; // 極ではなく赤道付近を上に向ける（テクスチャのゆがみを避ける）
            const em = own(stdMat("earthM", [0.1, 0.25, 0.55], 0.25, { noFog: true }));
            earth.material = em;
            if (CONFIG.TEXTURES.earth) {
                const et = own(new BABYLON.Texture(CONFIG.TEXTURES.earth, scene, false, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE, null,
                    () => { em.emissiveTexture = null; em.disableLighting = false; })); // 読めなければ単色の青
                et.level = 0.85;
                em.emissiveTexture = et; em.disableLighting = true;
            }
            E.earth = earth;
            const starM = own(stdMat("starM", [1, 1, 1], 0, { unlit: true, noFog: true }));
            const sp = new ThinPool(own(BABYLON.MeshBuilder.CreateSphere("star", { diameter: 1, segments: 4 }, scene)), 500, 0);
            sp.m.material = starM;
            sp.begin(); for (let i = 0; i < 500; i++) sp.add(rand(-900, 900), rand(30, 500), rand(450, 900), 0, rand(0.8, 2.2)); sp.end();
            E.pools.push(sp);
            const debBase = hideSource(own(BABYLON.MeshBuilder.CreateBox("deb", { size: 1 }, scene)));
            debBase.material = own(stdMat("debM", [0.45, 0.45, 0.52], 0.08));
            makeTiles((root) => {
                for (let k = 0; k < 18; k++) {
                    const d = own(debBase.createInstance("db")); d.parent = root;
                    d.scaling.set(rand(1, 6), rand(0.5, 2), rand(1, 6));
                    d.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
                    d.position.set(rand(-TILE_W / 2, TILE_W / 2), LY - rand(2, 10), rand(-TILE_D / 2, TILE_D / 2));
                }
            });
        }
        scene.clearColor = new C4(sky[0], sky[1], sky[2], 1);
        scene.fogColor = new C3(fogC[0], fogC[1], fogC[2]);
        hemi.intensity = kind === "STRATO" ? 0.55 : 0.75;

        // 遠景の軌道エレベーター（判定なし・霧の影響なし）
        const towerFar = own(BABYLON.MeshBuilder.CreateCylinder("towerFar", { diameter: 14, height: 1600, tessellation: 12 }, scene));
        towerFar.position.set(-220, 300, 380);
        towerFar.material = own(stdMat("towerFarM", [0.75, 0.78, 0.85], 0.25, { noFog: true }));

        // スピード感の粒子
        if (dustOn) {
            const dm = own(BABYLON.MeshBuilder.CreateBox("dust", { width: 0.12, height: 0.12, depth: 1.6 }, scene));
            dm.material = own(stdMat("dustM", [1, 1, 1], 0, { unlit: true, alpha: 0.5 }));
            E.dust = new ThinPool(dm, 150, 0);
            E.dustPts = [];
            for (let i = 0; i < 150; i++) E.dustPts.push([rand(-90, 90), rand(-10, 25), rand(-5, 220)]);
        }
        E.update = (dt, sc) => {
            if (E.earth) E.earth.rotation.x -= dt * 0.004; // ゆっくり回して前進している感じを出す
            for (const t of E.tiles) { t.position.z -= sc; if (t.position.z + TILE_D / 2 < CAMZ - 30) t.position.z += TILE_N * TILE_D; }
            if (E.dust) {
                E.dust.begin();
                for (const p of E.dustPts) { p[2] -= sc * 1.6; if (p[2] < CAMZ) { p[2] += 225; p[0] = rand(-90, 90) + F.camX; } E.dust.add(p[0], p[1], p[2], 0, 1); }
                E.dust.end();
            }
        };
        E.dispose = () => { for (const m of E.meshes) m.dispose(false, true); };
        return E;
    }

    // ========================================================================
    //  GUI（HUD・各画面）
    // ========================================================================
    const ui = GUI.AdvancedDynamicTexture.CreateFullscreenUI("UI", true, scene);
    const FONT = "'Segoe UI', 'Hiragino Sans', 'Meiryo', sans-serif";
    function tb(parent, text, size, color, ha, va, left, top) {
        const t = new GUI.TextBlock("", text);
        t.fontFamily = FONT; t.fontSize = size; t.color = color || "#fff";
        t.outlineWidth = 3; t.outlineColor = "#000";
        t.textHorizontalAlignment = ha === undefined ? GUI.Control.HORIZONTAL_ALIGNMENT_CENTER : ha;
        t.horizontalAlignment = ha === undefined ? GUI.Control.HORIZONTAL_ALIGNMENT_CENTER : ha;
        t.verticalAlignment = va === undefined ? GUI.Control.VERTICAL_ALIGNMENT_CENTER : va;
        t.resizeToFit = true;
        if (left !== undefined) t.left = left + "px";
        if (top !== undefined) t.top = top + "px";
        parent.addControl(t);
        return t;
    }
    function panel(name, bg) {
        const r = new GUI.Rectangle(name);
        r.width = 1; r.height = 1; r.thickness = 0; r.background = bg || "rgba(0,0,0,0.55)";
        ui.addControl(r); r.isVisible = false;
        return r;
    }
    const HL = GUI.Control.HORIZONTAL_ALIGNMENT_LEFT, HR = GUI.Control.HORIZONTAL_ALIGNMENT_RIGHT, HC = GUI.Control.HORIZONTAL_ALIGNMENT_CENTER;
    const VT = GUI.Control.VERTICAL_ALIGNMENT_TOP, VB = GUI.Control.VERTICAL_ALIGNMENT_BOTTOM, VC = GUI.Control.VERTICAL_ALIGNMENT_CENTER;

    // ---- HUD ----
    const hud = new GUI.Rectangle("hud"); hud.width = 1; hud.height = 1; hud.thickness = 0; ui.addControl(hud);
    const hScore = tb(hud, "", 22, "#fff", HL, VT, 16, 10);
    const hHi = tb(hud, "", 16, "#ddd", HL, VT, 16, 38);
    const hStage = tb(hud, "", 20, "#fff", HR, VT, -16, 10);
    const hDiff = tb(hud, "", 16, "#ddd", HR, VT, -16, 38);
    const hpFrame = new GUI.Rectangle("hpF"); hpFrame.width = "260px"; hpFrame.height = "18px"; hpFrame.thickness = 2; hpFrame.color = "#fff";
    hpFrame.background = "rgba(0,0,0,0.5)"; hpFrame.horizontalAlignment = HL; hpFrame.verticalAlignment = VB; hpFrame.left = "16px"; hpFrame.top = "-44px";
    hud.addControl(hpFrame);
    const hpFill = new GUI.Rectangle("hpFill"); hpFill.thickness = 0; hpFill.background = "#3f6"; hpFill.horizontalAlignment = HL; hpFill.width = 1; hpFrame.addControl(hpFill);
    const hpText = tb(hud, "", 16, "#fff", HL, VB, 284, -44);
    const hBurst = tb(hud, "", 20, "#ffe24a", HL, VB, 16, -14);
    const hWeapon = tb(hud, "", 20, "#fff", HR, VB, -16, -40);
    const hSpeed = tb(hud, "", 16, "#ffb050", HR, VB, -16, -14);
    const hBoss = tb(hud, "", 20, "#ff8", HC, VT, 0, 10);
    const hBanner = tb(ui, "", 42, "#fff", HC, VC, 0, -80);
    const hSub = tb(ui, "", 22, "#ffe", HC, VC, 0, -30);
    const hFocus = tb(ui, "画面をクリックしてフォーカスしてください", 20, "#ff8", HC, VB, 0, -90);
    const arrowsL = [], arrowsR = [];
    for (let i = 0; i < 6; i++) {
        arrowsL.push(tb(hud, "◀", 22, "#f66", HL, VT, 4, 0));
        arrowsR.push(tb(hud, "▶", 22, "#f66", HR, VT, -4, 0));
    }

    // ---- 画像（先読み・読込失敗時は文字表示）----
    const imgOK = {};
    for (const k in CONFIG.IMAGES) {
        const url = CONFIG.IMAGES[k];
        imgOK[k] = false;
        if (!url) continue;
        const im = new Image(); im.crossOrigin = "anonymous";
        im.onload = () => { imgOK[k] = true; }; im.onerror = () => { imgOK[k] = false; };
        im.src = url;
    }
    function imageBox(parent, key, w, h, top) {
        const box = new GUI.Rectangle("imgBox_" + key);
        box.width = w + "px"; box.height = h + "px"; box.thickness = 2; box.color = "#fff"; box.background = "rgba(255,255,255,0.08)";
        box.top = top + "px"; parent.addControl(box);
        if (imgOK[key]) {
            const im = new GUI.Image("img_" + key, CONFIG.IMAGES[key]);
            im.stretch = GUI.Image.STRETCH_UNIFORM; box.addControl(im);
        } else {
            tb(box, "【" + CONFIG.IMAGE_LABELS[key] + "】", 30, "#fff");
        }
        return box;
    }

    // ---- タイトル ----
    const pTitle = panel("title", "rgba(0,10,30,0.45)");
    tb(pTitle, "SKY LAYERS", 72, "#bfe9ff", HC, VT, 0, 60);
    tb(pTitle, "スカイレイヤーズ", 22, "#e0f4ff", HC, VT, 0, 145);
    const titleRows = [];
    for (let i = 0; i < 6; i++) titleRows.push(tb(pTitle, "", 26, "#fff", HC, VT, 0, 210 + i * 42));
    tb(pTitle, "十字キー 移動 / Z ショット / X アンダーショット / A 低速 / V バースト / Enter 一時停止", 17, "#dde", HC, VB, 0, -60);
    tb(pTitle, "↑↓ 項目選択　←→ 変更　Enter スタート", 18, "#ffe", HC, VB, 0, -30);
    const DIFFS = ["KIDS", "NORMAL", "HARD"];
    function refreshTitle() {
        const on = (b) => (b ? "ON" : "OFF");
        const rows = [
            "難易度 ◀ " + CONFIG.DIFFICULTY[G.diff].label + " ▶",
            "グリッド表示：" + on(G.support.grid),
            "当たり判定表示（低速時）：" + on(G.support.hitbox),
            "敵のシルエット（雲の中）：" + on(G.support.silhouette),
            "自機狙い弾の予測線：" + on(G.support.predict),
            "START",
        ];
        rows.forEach((r, i) => {
            titleRows[i].text = (i === G.titleRow ? "▶ " : "　") + r + (i === G.titleRow ? " ◀" : "　");
            titleRows[i].color = i === G.titleRow ? "#ffe24a" : "#fff";
        });
    }

    // ---- 一時停止 ----
    const pPause = panel("pause");
    tb(pPause, "PAUSE", 54, "#fff", HC, VC, 0, -80);
    const pauseRows = [tb(pPause, "", 30, "#fff", HC, VC, 0, 0), tb(pPause, "", 30, "#fff", HC, VC, 0, 48)];

    // ---- コンティニュー ----
    const pCont = panel("continue");
    let contImg = null;
    tb(pCont, "CONTINUE ?", 48, "#fff", HC, VT, 0, 40);
    const contCount = tb(pCont, "", 40, "#ff8", HC, VC, 0, 150);
    const contRows = [tb(pCont, "", 28, "#fff", HC, VC, 0, 200), tb(pCont, "", 28, "#fff", HC, VC, 0, 244)];

    // ---- ステージクリア ----
    // （hBanner / hSub を使用）

    // ---- エンディング ----
    const pEnd = panel("ending", "rgba(0,0,0,0.75)");
    let endImg = null;
    const credBox = new GUI.Rectangle("credBox");
    credBox.width = 1; credBox.height = "300px"; credBox.thickness = 0;
    credBox.verticalAlignment = VB; credBox.top = "-40px"; pEnd.addControl(credBox);
    const CRED_H = CONFIG.CREDITS.length * 38;
    const endCredits = tb(credBox, CONFIG.CREDITS.join("\n"), 26, "#fff", HC, VT, 0, 0);
    endCredits.resizeToFit = false; endCredits.width = 1; endCredits.height = CRED_H + "px";
    endCredits.textVerticalAlignment = VT; endCredits.lineSpacing = "8px";
    tb(pEnd, "Enter / Z でスキップ", 16, "#aaa", HR, VB, -16, -12);

    // ---- リザルト ----
    const pRes = panel("result", "rgba(0,0,0,0.7)");
    tb(pRes, "RESULT", 54, "#fff", HC, VT, 0, 60);
    const resText = tb(pRes, "", 28, "#fff", HC, VC, 0, 10);
    resText.resizeToFit = false; resText.width = 1; resText.height = "320px"; resText.lineSpacing = "10px";
    tb(pRes, "Enter / Z でタイトルへ", 18, "#ffe", HC, VB, 0, -40);

    function showOnly(p) {
        for (const q of [pTitle, pPause, pCont, pEnd, pRes]) q.isVisible = q === p;
    }

    // ========================================================================
    //  汎用：スコア・エフェクト・タイマー・バナー
    // ========================================================================
    function addScore(v) { G.score += v; if (G.score > G.hiScore) G.hiScore = G.score; }
    function fx(x, y, z, size, big) { fxList.push({ x, y, z, t: 0, T: big ? 0.8 : 0.4, s: size || 1, big: !!big }); }
    function later(sec, fn) { G.timers.push({ at: G.st + sec, fn }); }
    function banner(text, sub, sec) { G.banner = { text, sub: sub || "", t: sec || 2 }; }

    // ========================================================================
    //  経路（Catmull-Rom）
    // ========================================================================
    function crPt(p0, p1, p2, p3, t) {
        const t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
    }
    function buildPath(pts) {
        const P = [pts[0]].concat(pts, [pts[pts.length - 1]]);
        const out = [];
        for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < 12; k++) out.push(crPt(P[i - 1], P[i], P[i + 1], P[i + 2], k / 12));
        out.push(pts[pts.length - 1]);
        const len = [0];
        for (let i = 1; i < out.length; i++) len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
        return { pts: out, len, total: len[len.length - 1] };
    }
    function samplePath(e) {
        const P = e.path;
        while (e.pi < P.pts.length - 2 && P.len[e.pi + 1] < e.s) e.pi++;
        const a = P.pts[e.pi], b = P.pts[e.pi + 1] || a;
        const seg = (P.len[e.pi + 1] || P.len[e.pi]) - P.len[e.pi];
        const u = seg > 0 ? clamp((e.s - P.len[e.pi]) / seg, 0, 1) : 0;
        return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
    }

    // ========================================================================
    //  敵（空中）
    // ========================================================================
    function newFormation(n) { const id = ++G.formId; G.formations[id] = { n, killed: 0, broken: false }; return id; }
    function spawnEnemy(type, pts, after, fid, opts) {
        opts = opts || {};
        if (type === "RAM") {
            G.ramIndex++;
            const ar = D().armor;
            if (ar.perStage && G.armorCount < ar.perStage && G.ramIndex % 7 === 4) { type = "ARMOR"; G.armorCount++; }
            else if (ar.ratio && G.ramIndex % Math.round(1 / ar.ratio) === 5) { type = "ARMOR"; G.armorCount++; }
        }
        const def = CONFIG.ENEMIES[type];
        const base = enemyBase[type === "ARMOR" ? "ARMOR" : type];
        const mesh = base.createInstance("e");
        const e = {
            type, hp: def.hp * CONFIG.LOOP_HP_MUL, x: pts[0][0], z: pts[0][1], vx: 0, vz: -1,
            speed: opts.speed || def.speed, path: buildPath(pts), s: 0, pi: 0, after: after || "dive",
            mode: "path", active: false, activeAge: 0, mesh, fid: fid || 0, prot: opts.prot || 0, flash: 0,
            shoots: opts.shoots !== undefined ? opts.shoots : def.shoots, nextFire: 0, dead: false, age: 0,
        };
        if (e.shoots && D().fire) e.nextFire = D().fire.firstDelay;
        else e.shoots = false;
        mesh.position.set(e.x, PY, e.z);
        enemies.push(e);
        return e;
    }
    function formationKilled(e) {
        if (!e.fid) return;
        const f = G.formations[e.fid]; if (!f) return;
        f.killed++;
        if (f.killed >= f.n && !f.broken) { addScore(CONFIG.SCORE.FORMATION); banner("", "編隊全滅ボーナス +" + CONFIG.SCORE.FORMATION, 1.2); }
    }
    function formationBroken(e) { if (e.fid && G.formations[e.fid]) G.formations[e.fid].broken = true; }
    function killEnemy(e) {
        if (e.dead) return;
        e.dead = true;
        if (e.active) { G.stats.kill++; addScore(CONFIG.SCORE[e.type] || 100); formationKilled(e); }
        else formationBroken(e);
        fx(e.x, PY, e.z, 1.3);
    }
    function dropEnemy(e) { if (e.dead) return; e.dead = true; formationBroken(e); }

    function spawnWave(ev) {
        const W = F.halfW, Z = CONFIG.Z_SPAWN;
        const n = Math.max(1, Math.round(ev.n * D().spawnMul));
        const fid = newFormation(n);
        const pat = ev.pat;
        if (pat === "swoopL" || pat === "swoopR") {
            const sd = pat === "swoopL" ? -1 : 1;
            for (let i = 0; i < n; i++) later(i * 0.45, () => spawnEnemy("RAM", [[sd * 0.6 * W, Z], [sd * 0.85 * W, 120], [sd * 0.35 * W, 60]], "dive", fid));
        } else if (pat === "trail") {
            const x0 = (ev.x || 0) * W, sd = x0 > 0 ? -1 : 1;
            for (let i = 0; i < n; i++) later(i * 0.35, () => spawnEnemy("RAM",
                [[x0, Z], [x0, 115], [x0 + sd * 0.5 * W, 80], [x0 - sd * 0.1 * W, 40], [x0 - sd * 0.6 * W, -5]], "exit", fid));
        } else if (pat === "echelonL" || pat === "echelonR") {
            const sd = pat === "echelonL" ? -1 : 1;
            for (let i = 0; i < n; i++) {
                const ox = -sd * i * 3, oz = i * 6;
                spawnEnemy("RAM", [[sd * 0.95 * W + ox, Z + oz], [sd * 0.95 * W + ox, 115 + oz], [sd * 0.55 * W + ox, 85 + oz]], "dive", fid);
            }
        }
    }
    function spawnShooter(ev) {
        const W = F.halfW, x0 = (ev.x || 0) * W, Z = CONFIG.Z_SPAWN;
        const sw = Math.min(0.4 * W, W - Math.abs(x0));
        spawnEnemy("SHOOTER", [[x0, Z], [x0, 112], [x0 + sw, 104], [x0 - sw, 96], [x0, 88], [x0, -10]], "exit", 0);
    }
    function spawnRelaunch(count, gid) {
        const W = F.halfW, s = G.ship;
        const fid = newFormation(count);
        const fromRear = (gid % 2) === 0; // グループごとに前方／後方を交互にする
        for (let i = 0; i < count; i++) {
            later(i * 0.3, () => {
                let sd = i % 2 === 0 ? -1 : 1;
                if (fromRear) {
                    const zR = F.zRear + 1;
                    let x = sd * 0.9 * W;
                    if (Math.hypot(s.x - x, s.z - zR) < CONFIG.SAFE_SPAWN_RADIUS) { sd = -sd; x = sd * 0.9 * W; }
                    if (Math.hypot(s.x - x, s.z - zR) < CONFIG.SAFE_SPAWN_RADIUS) {
                        spawnEnemy("RELAUNCH", [[sd * 0.6 * W, CONFIG.Z_SPAWN], [sd * 0.85 * W, 120], [sd * 0.35 * W, 60]], "dive", fid);
                    } else {
                        const e = spawnEnemy("RELAUNCH", [[x, zR], [sd * 0.95 * W, 70], [sd * 0.6 * W, 100]], "dive", fid);
                        e.active = true; G.stats.appear++;
                    }
                } else {
                    spawnEnemy("RELAUNCH", [[sd * 0.6 * W, CONFIG.Z_SPAWN], [sd * 0.85 * W, 120], [sd * 0.35 * W, 60]], "dive", fid);
                }
            });
        }
    }
    function fireEball(e) { eBalls.push({ x: e.x, z: e.z, vx: 0, vz: 0, t: 0, owner: e, charging: true, dead: false }); }

    function updateEnemies(dt) {
        const s = G.ship;
        for (const e of enemies) {
            if (e.dead) continue;
            e.age += dt; e.prot -= dt; e.flash -= dt;
            const px = e.x, pz = e.z;
            if (e.mode === "path") {
                e.s += e.speed * dt;
                if (e.s >= e.path.total) {
                    const P = e.path.pts, a = P[P.length - 2] || P[0], b = P[P.length - 1];
                    if (e.after === "dive") {
                        const dx = s.x - e.x, dz = s.z - e.z, l = Math.hypot(dx, dz) || 1;
                        e.vx = dx / l * e.speed * 1.25; e.vz = dz / l * e.speed * 1.25;
                    } else {
                        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
                        e.vx = dx / l * e.speed; e.vz = dz / l * e.speed;
                    }
                    e.mode = "free";
                } else {
                    const p = samplePath(e); e.x = p[0]; e.z = p[1];
                    if (dt > 0) { e.vx = (e.x - px) / dt; e.vz = (e.z - pz) / dt; }
                }
            }
            if (e.mode === "free") { e.x += e.vx * dt; e.z += e.vz * dt; }
            if (!e.active && e.z < CONFIG.Z_ACTIVE && Math.abs(e.x) <= F.halfW + 5) { e.active = true; G.stats.appear++; }
            if (e.active) e.activeAge += dt;
            if (e.shoots && e.active && G.state === "PLAY" && e.activeAge >= e.nextFire && e.z > s.z + 8) {
                fireEball(e); e.nextFire += D().fire.interval;
            }
            if (e.z < F.zRear - 15 || e.z > CONFIG.Z_SPAWN + 80 || Math.abs(e.x) > F.halfW + 45) { dropEnemy(e); continue; }
            const m = e.mesh;
            m.position.set(e.x, PY, e.z);
            m.rotation.y = Math.atan2(e.vx, e.vz);
            if (e.type === "SHOOTER") m.rotation.y = e.age * 2;
            const sc = (e.prot > 0 ? clamp(1 - e.prot / 0.5, 0.1, 1) : 1) * (e.flash > 0 ? 1.3 : 1);
            m.scaling.setAll(sc);
        }
    }

    // ---- エネルギーボール ----
    function updateEballs(dt) {
        const s = G.ship;
        for (const b of eBalls) {
            if (b.dead) continue;
            b.t += dt;
            if (b.charging) {
                if (b.owner && !b.owner.dead) { b.x = b.owner.x; b.z = b.owner.z; }
                if (b.t >= CONFIG.CHARGE_TIME) {
                    b.charging = false;
                    const dx = s.x - b.x, dz = s.z - b.z, l = Math.hypot(dx, dz) || 1;
                    b.vx = dx / l * CONFIG.EBALL_SPEED; b.vz = dz / l * CONFIG.EBALL_SPEED;
                }
            } else { b.x += b.vx * dt; b.z += b.vz * dt; }
            if (b.z < F.zRear - 10 || b.z > CONFIG.Z_SPAWN + 20 || Math.abs(b.x) > F.halfW + 30) b.dead = true;
        }
    }

    // ========================================================================
    //  下層の目標
    // ========================================================================
    function spawnLower(type, x, z, opts) {
        opts = opts || {};
        const mesh = lowerBase[type].createInstance("l");
        let plate = null;
        if (STAGES[G.stage].kind === "STRATO") plate = lowerBase.PLATE.createInstance("lp");
        const o = { type, x, z, hp: CONFIG.LOWERS[type].hp * CONFIG.LOOP_HP_MUL, vx: opts.vx || 0, active: false, dead: false, mesh, plate, group: opts.group || 0 };
        lowers.push(o);
        return o;
    }
    function spawnParked(ev) {
        const W = F.halfW, x0 = (ev.x || 0) * W, n = ev.n;
        const gid = ++G.groupId;
        G.groups[gid] = { pending: n, survived: 0 };
        for (let i = 0; i < n; i++) spawnLower("PARKED", clamp(x0 + (i - (n - 1) / 2) * 3.6, -W, W), CONFIG.LOWER_SPAWN_Z, { group: gid });
    }
    function groupResolve(o, survived) {
        const g = G.groups[o.group]; if (!g) return;
        g.pending--; if (survived) g.survived++;
        if (g.pending <= 0) {
            const gid = o.group;
            delete G.groups[o.group];
            if (g.survived > 0 && G.phase === "ROAD") {
                const cnt = Math.min(g.survived * D().reappearMul, D().reappearCap);
                later(CONFIG.REAPPEAR_DELAY, () => { if (G.state === "PLAY") { banner("", "発進した敵機が戻ってきた！ ×" + cnt, 1.5); spawnRelaunch(cnt, gid); } });
            }
        }
    }
    function destroyLower(o, byBurst) {
        if (o.dead) return;
        o.dead = true;
        if (o.active) { G.stats.kill++; addScore(CONFIG.SCORE[o.type]); }
        fx(o.x, LY + 1, o.z, 1.6);
        if (o.type === "PLANT") dropItemSet(o.x, o.z, byBurst ? "weapons" : "normal");
        if (o.type === "PARKED") groupResolve(o, false);
        o.mesh.dispose(); if (o.plate) o.plate.dispose();
    }
    function updateLowers(dt, sc) {
        for (const o of lowers) {
            if (o.dead) continue;
            o.z -= sc; o.x += o.vx * dt;
            if (!o.active && o.z < CONFIG.Z_ACTIVE) { o.active = true; G.stats.appear++; }
            if (o.z < F.zRearLower - 6) {
                o.dead = true;
                if (o.type === "PARKED") groupResolve(o, true);
                o.mesh.dispose(); if (o.plate) o.plate.dispose();
                continue;
            }
            o.mesh.position.set(o.x, LY, o.z);
            if (o.vx) o.mesh.rotation.y = Math.PI / 2 * Math.sign(o.vx);
            if (o.plate) o.plate.position.set(o.x, LY, o.z);
        }
    }

    // ========================================================================
    //  障害物（衛星・軌道エレベーター）と積乱雲
    // ========================================================================
    const satMats = {
        body: stdMat("satBodyM", [0.85, 0.7, 0.3], 0.2),
        panel: stdMat("satPanelM", [0.2, 0.3, 0.8], 0.35),
        tower: stdMat("towerM", [0.78, 0.8, 0.86], 0.2),
        band: stdMat("towerBandM", [0.3, 0.9, 1], 0, { unlit: true }),
    };
    function spawnSatellite(ev, zOverride) {
        const W = F.halfW, r = ev.r || 5, x = (ev.x || 0) * W;
        const b = BABYLON.MeshBuilder.CreateBox("satB", { size: r * 0.9 }, scene); b.material = satMats.body;
        const p1 = BABYLON.MeshBuilder.CreateBox("satP1", { width: r * 2.2, height: 0.12, depth: r * 0.8 }, scene); p1.material = satMats.panel;
        const ant = BABYLON.MeshBuilder.CreateCylinder("satA", { diameterTop: 0, diameterBottom: r * 0.5, height: r * 0.7, tessellation: 8 }, scene);
        ant.material = satMats.body; ant.position.y = r * 0.7;
        const m = merged("sat", [b, p1, ant]);
        m.isPickable = false;
        obstacles.push({ kind: "SAT", x, z: zOverride || CONFIG.OBJ_SPAWN_Z, r, mesh: m, pass: false, rot: rand(-0.6, 0.6), dead: false });
    }
    function spawnTower(ev) {
        const W = F.halfW, x = (ev.x || 0) * W, r = CONFIG.TOWER_R;
        const c = BABYLON.MeshBuilder.CreateCylinder("tw", { diameter: r * 2, height: 900, tessellation: 16 }, scene); c.material = satMats.tower;
        const parts = [c];
        for (let i = 0; i < 6; i++) {
            const band = BABYLON.MeshBuilder.CreateTorus("twb", { diameter: r * 2 + 0.4, thickness: 0.4, tessellation: 24 }, scene);
            band.material = satMats.band; band.position.y = -20 + i * 14; parts.push(band);
        }
        const m = merged("tower", parts);
        m.isPickable = false;
        obstacles.push({ kind: "TOWER", x, z: CONFIG.OBJ_SPAWN_Z + 10, r, mesh: m, pass: false, rot: 0, dead: false });
    }
    function spawnCloud(ev, zOverride) {
        if (!env || !env.cloudBase) return;
        const W = F.halfW, x = (ev.x || 0) * W * 1.1;
        const m = env.cloudBase.clone("cbc");
        m.isVisible = true;
        m.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
        const sc = rand(0.8, 1.2); m.scaling.set(sc, sc, sc);
        clouds.push({ x, z: zOverride || CONFIG.OBJ_SPAWN_Z, y: 14 * sc, mesh: m, dead: false });
    }
    function fadeFor(zNear) {
        const s = G.ship;
        if (zNear >= s.z + 10) return 1;
        if (zNear >= s.z) return lerp(CONFIG.FADE_MIN_ALPHA, 1, (zNear - s.z) / 10);
        return Math.max(0, CONFIG.FADE_MIN_ALPHA * (zNear - (CAMZ + 2)) / (s.z - (CAMZ + 2)));
    }
    function updateObstacles(dt, sc) {
        for (const o of obstacles) {
            if (o.dead) continue;
            o.z -= sc;
            if (o.z < CAMZ - 60) { o.dead = true; o.mesh.dispose(); continue; }
            o.mesh.position.set(o.x, o.kind === "TOWER" ? 0 : PY, o.z);
            o.mesh.rotation.y += o.rot * dt;
            const v = fadeFor(o.z - o.r * 0.5);
            o.mesh.visibility = v;
            o.mesh.isVisible = v > 0.01;
        }
        for (const c of clouds) {
            if (c.dead) continue;
            c.z -= sc;
            if (c.z < CAMZ - 20) { c.dead = true; c.mesh.dispose(); continue; }
            c.mesh.position.set(c.x, c.y, c.z);
            const v = fadeFor(c.z);
            c.mesh.visibility = v; c.mesh.isVisible = v > 0.01;
        }
    }
    function segBlocked(ax, az, bx, bz) {
        for (const o of obstacles) {
            if (o.dead) continue;
            const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
            const t = clamp(((o.x - ax) * dx + (o.z - az) * dz) / l2, 0, 1);
            if (dist2(ax + dx * t, az + dz * t, o.x, o.z) < o.r * o.r) return true;
        }
        return false;
    }

    // ========================================================================
    //  アイテム
    // ========================================================================
    let itemSetId = 0;
    function dropItemSet(x, z, kind) {
        const ws = shuffle(CONFIG.ITEM_WEAPONS.slice());
        let types;
        if (kind === "weapons") types = [ws[0], ws[1]];
        else types = [ws[0], ws[1], ["HP", "BURST", "SPEED"][Math.floor(Math.random() * 3)]];
        types = shuffle(types).slice(0, CONFIG.ITEM_SET_COUNT);
        const set = ++itemSetId, n = types.length, sp = CONFIG.ITEM_SPACING;
        const cx = clamp(x, -F.halfW + sp * (n - 1) / 2, F.halfW - sp * (n - 1) / 2);
        types.forEach((t, i) => {
            const it = { type: t, set, x: cx + (i - (n - 1) / 2) * sp, z, dead: false, spin: rand(0, 6) };
            it.mesh = itemBase[t].createInstance("it");
            it.label = itemLabelBase[t].createInstance("itl");
            items.push(it);
        });
    }
    function applyItem(t) {
        const s = G.ship;
        if (CONFIG.WEAPONS[t]) {
            if (s.weapon === t) {
                if (s.wlv < CONFIG.WEAPON_MAX_LV) s.wlv++;
                else addScore(CONFIG.SCORE.MAX_WEAPON_BONUS);
            } else { s.weapon = t; s.wlv = Math.max(1, s.wlv - 1); }
            banner("", CONFIG.WEAPONS[t].name + " Lv" + s.wlv, 1.0);
        } else if (t === "HP") {
            s.maxHp = Math.min(CONFIG.MAX_HP_CAP, s.maxHp + CONFIG.HP_UP_MAX);
            s.hp = Math.min(s.maxHp, s.hp + CONFIG.HP_UP_HEAL);
            banner("", "HP UP", 1.0);
        } else if (t === "BURST") {
            if (s.burst < CONFIG.BURST_MAX) { s.burst++; banner("", "BURST +1", 1.0); }
            else { s.hp = Math.min(s.maxHp, s.hp + CONFIG.BURST_OVERFLOW_HEAL); banner("", "HP +" + CONFIG.BURST_OVERFLOW_HEAL, 1.0); }
        } else if (t === "SPEED") {
            if (s.speedLv < CONFIG.SPEED_MAX_LV) s.speedLv++;
            else s.speedLv = CONFIG.SPEED_RESET_LV;
            banner("", "SPEED Lv" + s.speedLv, 1.0);
        }
    }
    function updateItems(dt, sc) {
        const s = G.ship, pr = CONFIG.ITEM_PICK_R;
        for (const it of items) {
            if (it.dead) continue;
            it.z -= sc; it.spin += dt * 2.5;
            if (it.z < F.zRear - 3) { it.dead = true; continue; }
            if (s.alive && G.state === "PLAY" && dist2(it.x, it.z, s.x, s.z) < pr * pr) {
                applyItem(it.type);
                for (const o of items) if (o.set === it.set) o.dead = true;
            }
        }
        for (const it of items) {
            if (it.dead) { if (it.mesh) { it.mesh.dispose(); it.label.dispose(); it.mesh = null; } continue; }
            it.mesh.position.set(it.x, PY, it.z); it.mesh.rotation.y = it.spin;
            it.label.position.set(it.x, PY + 1.6, it.z);
        }
    }

    // ========================================================================
    //  自機・武装
    // ========================================================================
    function hurt(amount) {
        const s = G.ship;
        if (!s.alive || G.state !== "PLAY" || CONFIG.DEBUG.invincible) return;
        if (s.invT > 0 || (G.burst && G.burst.t < CONFIG.BURST_DURATION)) return;
        s.hp -= amount; s.invT = D().invincible;
        fx(s.x, PY, s.z, 0.8);
        if (s.hp <= 0) { s.hp = 0; die(); }
    }
    function die() {
        const s = G.ship;
        s.alive = false;
        for (let i = 0; i < 6; i++) fx(s.x + rand(-2, 2), PY, s.z + rand(-2, 2), rand(1, 2), true);
        G.restartFromBoss = G.phase === "BOSS";
        G.state = "DEAD"; G.stateT = 0;
    }
    function updateShip(dt) {
        const s = G.ship;
        if (!s.alive) return;
        let mx = IN.mx(), mz = IN.mz();
        if (mx && mz) { mx *= Math.SQRT1_2; mz *= Math.SQRT1_2; }
        const slow = IN.slow();
        const sp = slow ? CONFIG.SHIP_SLOW_SPEED : CONFIG.SHIP_SPEED * (1 + CONFIG.SPEED_UP_RATE * s.speedLv);
        s.x = clamp(s.x + mx * sp * dt, -F.halfW, F.halfW);
        s.z = clamp(s.z + mz * sp * dt, F.zRear, F.zFront);
        s.bank = lerp(s.bank, -mx * 0.35, Math.min(1, dt * 8));
        s.lean = lerp(s.lean, mz * 0.12, Math.min(1, dt * 8));
        s.invT -= dt;
    }
    function nearestEnemies(k, needLOS) {
        const s = G.ship, list = [];
        for (const e of enemies) {
            if (e.dead || !e.active || e.prot > 0) continue;
            if (needLOS && segBlocked(s.x, s.z, e.x, e.z)) continue;
            list.push([dist2(s.x, s.z, e.x, e.z), e]);
        }
        list.sort((a, b) => a[0] - b[0]);
        return list.slice(0, k).map((v) => v[1]);
    }
    function firePlayer(dt) {
        const s = G.ship;
        s.fireCd -= dt;
        if (!IN.shot() || s.fireCd > 0 || !s.alive) return;
        const W = CONFIG.WEAPONS[s.weapon], lv = s.wlv - 1;
        const push = (kind, x, z, vx, vz, extra) => pBullets.push(Object.assign({ kind, x, z, vx, vz, dmg: W.dmg, life: 9, dead: false }, extra || {}));
        if (s.weapon === "FORWARD") {
            const n = W.lanes[lv], offs = n === 1 ? [0] : n === 2 ? [-0.6, 0.6] : [-1.1, 0, 1.1];
            for (const o of offs) push("FORWARD", s.x + o, s.z + 1.5, 0, W.speed);
            s.fireCd = 1 / W.rate[lv];
        } else if (s.weapon === "SPREAD") {
            const n = W.ways[lv], st = W.angleDeg * Math.PI / 180;
            for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * st; push("SPREAD", s.x, s.z + 1.5, Math.sin(a) * W.speed, Math.cos(a) * W.speed); }
            s.fireCd = 1 / W.rate[lv];
        } else if (s.weapon === "HOMING") {
            const n = W.count[lv], tg = nearestEnemies(n, false);
            for (let i = 0; i < n; i++) {
                const a = (i - (n - 1) / 2) * 0.35;
                push("HOMING", s.x, s.z + 1, Math.sin(a) * W.speed, Math.cos(a) * W.speed, { life: W.life, target: tg.length ? tg[i % tg.length] : null });
            }
            s.fireCd = W.reload[lv];
        } else if (s.weapon === "LASER") {
            const tg = nearestEnemies(W.targets[lv], true);
            if (tg.length === 0) push("LASER", s.x, s.z + 2, 0, W.speed);
            for (const e of tg) {
                const dx = e.x - s.x, dz = e.z - s.z, l = Math.hypot(dx, dz) || 1;
                push("LASER", s.x, s.z + 1, dx / l * W.speed, dz / l * W.speed);
            }
            s.fireCd = 1 / W.rate[lv];
        }
    }
    function updatePBullets(dt) {
        const H = CONFIG.WEAPONS.HOMING, turn = H.turnDeg * Math.PI / 180;
        for (const b of pBullets) {
            if (b.dead) continue;
            b.life -= dt;
            if (b.kind === "HOMING") {
                if (!b.target || b.target.dead) { const t = nearestEnemies(1, false); b.target = t[0] || null; }
                if (b.target) {
                    const cur = Math.atan2(b.vx, b.vz), want = Math.atan2(b.target.x - b.x, b.target.z - b.z);
                    let d = want - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
                    const na = cur + clamp(d, -turn * dt, turn * dt);
                    b.vx = Math.sin(na) * H.speed; b.vz = Math.cos(na) * H.speed;
                }
                if (b.life <= 0) { b.dead = true; fx(b.x, PY, b.z, 0.4); continue; }
            }
            b.x += b.vx * dt; b.z += b.vz * dt;
            if (b.z > CONFIG.Z_SPAWN || b.z < F.zRear - 15 || Math.abs(b.x) > F.halfW + 40 || b.life <= 0) b.dead = true;
        }
    }

    // ---- アンダーショット ----
    function reticlePos() { const s = G.ship; return [s.x, s.z + CONFIG.UNDER_RANGE]; }
    // 照準の下にある物を調べる。ボスの上なら、部位かコアが爆発範囲に入っているときだけ hot（命中する）
    function findLock() {
        const [rx, rz] = reticlePos();
        const B = G.boss;
        if (B && B.phase !== "dead" && dist2(rx, rz, B.x, B.z) < CONFIG.BOSS_RADIUS * CONFIG.BOSS_RADIUS) {
            let hot = false;
            if (B.phase !== "approach") {
                const rc = CONFIG.UNDER_BLAST_R + CONFIG.BOSS_CORE_R, rp = CONFIG.UNDER_BLAST_R + CONFIG.BOSS_PART_R;
                if (dist2(rx, rz, B.x, B.z) < rc * rc) hot = true;
                for (const p of B.parts) if (p.alive && dist2(rx, rz, B.x + p.lx, B.z + p.lz) < rp * rp) hot = true;
            }
            return { kind: "boss", hot };
        }
        const R = CONFIG.UNDER_LOCK_R + CONFIG.LOWER_HIT_R;
        let best = null, bd = R * R;
        for (const o of lowers) { if (o.dead || !o.active) continue; const d = dist2(rx, rz, o.x, o.z); if (d < bd) { bd = d; best = o; } }
        return best ? { kind: "lower", obj: best, hot: true } : null;
    }
    function fireUnder() {
        const s = G.ship;
        if (G.shell || !s.alive) return;
        const [rx, rz] = reticlePos(), lock = findLock();
        const sh = { t: 0, sx: s.x, sz: s.z, anchor: null };
        if (lock && lock.kind === "boss") sh.anchor = { kind: "boss", ox: rx - G.boss.x, oz: rz - G.boss.z, h: CONFIG.BOSS_AIM_H };
        else if (lock) sh.anchor = { kind: "lower", obj: lock.obj, ox: rx - lock.obj.x, oz: rz - lock.obj.z, h: CONFIG.LOWER_AIM_H };
        else sh.anchor = { kind: "ground", gx: rx, gz: rz, h: 0.4 };
        G.shell = sh;
    }
    function anchorPos(a) {
        if (a.kind === "boss") { if (G.boss) return [G.boss.x + a.ox, G.boss.z + a.oz]; }
        else if (a.kind === "lower") {
            if (!a.obj.dead) return [a.obj.x + a.ox, a.obj.z + a.oz];
            a.kind = "ground"; a.gx = a.obj.x + a.ox; a.gz = a.obj.z + a.oz;
        }
        return [a.gx, a.gz];
    }
    function updateShell(dt, sc) {
        const sh = G.shell; if (!sh) return;
        if (sh.anchor.kind === "ground") sh.anchor.gz -= sc;
        sh.t += dt;
        const u = Math.min(1, sh.t / CONFIG.UNDER_FLIGHT_TIME);
        const [tx, tz] = anchorPos(sh.anchor);
        shellMesh.position.set(lerp(sh.sx, tx, u), lerp(PY, LY + sh.anchor.h, u) + CONFIG.UNDER_ARC_H * 4 * u * (1 - u), lerp(sh.sz, tz, u));
        if (u >= 1) { underBlast(tx, tz); G.shell = null; }
    }
    function underBlast(x, z) {
        const r = CONFIG.UNDER_BLAST_R;
        fx(x, LY + 1, z, 1.8);
        for (const o of lowers) {
            if (o.dead || !o.active) continue;
            const rr = r + CONFIG.LOWER_HIT_R;
            if (dist2(x, z, o.x, o.z) < rr * rr) { o.hp -= 1; if (o.hp <= 0) destroyLower(o, false); else fx(o.x, LY + 1, o.z, 0.8); }
        }
        const B = G.boss;
        if (B && B.phase !== "dead" && B.phase !== "approach") {
            for (const p of B.parts) {
                if (!p.alive) continue;
                const rr = r + CONFIG.BOSS_PART_R;
                if (dist2(x, z, B.x + p.lx, B.z + p.lz) < rr * rr) damagePart(p, 1);
            }
            const rc = r + CONFIG.BOSS_CORE_R;
            if (dist2(x, z, B.x, B.z) < rc * rc) damageCore(1);
        }
    }

    // ---- バースト ----
    function fireBurst() {
        const s = G.ship;
        if (G.burst || s.burst <= 0 || !s.alive) return;
        s.burst--;
        G.burst = { t: 0, x: s.x, z: s.z, bossHit: false };
        for (const b of eBalls) { if (!b.dead) { b.dead = true; fx(b.x, PY, b.z, 0.5); } } // 先に弾を消す演出は下の波で補う
    }
    function updateBurst(dt) {
        const B = G.burst; if (!B) return;
        B.t += dt;
        const r = CONFIG.BURST_RADIUS * Math.min(1, B.t / CONFIG.BURST_WAVE_TIME), r2 = r * r;
        for (const e of enemies) if (!e.dead && e.active && dist2(e.x, e.z, B.x, B.z) < r2) killEnemy(e);
        for (const b of eBalls) if (!b.dead && dist2(b.x, b.z, B.x, B.z) < r2) b.dead = true;
        for (const o of lowers) if (!o.dead && o.active && dist2(o.x, o.z, B.x, B.z) < r2) destroyLower(o, true);
        const BS = G.boss;
        if (BS && !B.bossHit && BS.phase !== "dead" && BS.phase !== "approach" && dist2(BS.x, BS.z, B.x, B.z) < r2) {
            B.bossHit = true;
            const p = BS.parts.find((q) => q.alive);
            if (p) damagePart(p, 9999);
        }
        burstRing.isVisible = B.t < CONFIG.BURST_WAVE_TIME;
        burstRing.position.set(B.x, PY + 0.2, B.z);
        burstRing.scaling.set(r, 1 + r * 0.02, r);
        if (B.t >= CONFIG.BURST_DURATION) { G.burst = null; burstRing.isVisible = false; }
    }

    // ========================================================================
    //  ボス「オクタ・ノア」
    // ========================================================================
    function spawnBoss() {
        const def = CONFIG.BOSS_STAGE[G.stage], mul = D().bossHPMul * CONFIG.LOOP_HP_MUL;
        const root = new BABYLON.TransformNode("boss", scene);
        const bodyM = stdMat("bossBodyM", def.color, 0.12);
        const body = BABYLON.MeshBuilder.CreateCylinder("bossBody", { diameterTop: CONFIG.BOSS_RADIUS * 2, diameterBottom: CONFIG.BOSS_RADIUS * 1.6, height: 3, tessellation: 8 }, scene);
        body.material = bodyM; body.parent = root; body.rotation.y = Math.PI / 8;
        const deck = BABYLON.MeshBuilder.CreateCylinder("bossDeck", { diameter: CONFIG.BOSS_RADIUS * 1.2, height: 1.2, tessellation: 8 }, scene);
        deck.material = stdMat("bossDeckM", [def.color[0] * 0.7, def.color[1] * 0.7, def.color[2] * 0.7], 0.1); deck.parent = root; deck.position.y = 2; deck.rotation.y = Math.PI / 8;
        const ring = BABYLON.MeshBuilder.CreateTorus("bossRing", { diameter: CONFIG.BOSS_PART_RING * 2, thickness: 0.8, tessellation: 8 }, scene);
        ring.material = stdMat("bossRingM", [0.3, 0.9, 1], 0, { unlit: true }); ring.parent = root; ring.position.y = 1.7;
        const coreM = stdMat("bossCoreM", [1, 0.2, 0.15], 0.6);
        const core = BABYLON.MeshBuilder.CreateSphere("bossCore", { diameter: CONFIG.BOSS_CORE_R * 2, segments: 16 }, scene);
        core.material = coreM; core.parent = root; core.position.y = 3;
        const partM = stdMat("bossPartM", [1, 0.6, 0.2], 0.3), deadM = stdMat("bossPartDeadM", [0.15, 0.12, 0.1], 0);
        const parts = [];
        const n = def.parts, itv = D().escortInterval;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + Math.PI / n;
            const lx = Math.sin(a) * CONFIG.BOSS_PART_RING, lz = Math.cos(a) * CONFIG.BOSS_PART_RING;
            const m = BABYLON.MeshBuilder.CreateBox("bossPart", { width: 4.5, height: 2.6, depth: 4.5 }, scene);
            m.material = partM; m.parent = root; m.position.set(lx, 2.6, lz); m.rotation.y = a;
            parts.push({ lx, lz, hp: Math.max(1, Math.round(def.partHP * mul)), alive: true, mesh: m, escT: itv * (0.3 + 0.7 * i / n) });
        }
        G.boss = {
            phase: "approach", x: 0, z: CONFIG.BOSS_SPAWN_Z, t: 0, timer: CONFIG.BOSS_TIME_LIMIT,
            coreHp: Math.ceil(def.coreHP * mul), coreMax: Math.ceil(def.coreHP * mul), root, core, coreM, ring, parts, deadM, deadT: 0, hitT: 0,
        };
        root.position.set(0, LY + 1.5, G.boss.z);
        G.phase = "BOSS";
        G.bossWaveT = 6; G.helpT = CONFIG.HELP_ITEM_INTERVAL; G.bossSatT = 2; G.bossCloudT = 2;
        banner("WARNING", "要塞「オクタ・ノア」接近", 2.5);
    }
    function damagePart(p, dmg) {
        if (!p.alive) return;
        const B = G.boss;
        p.hp -= dmg;
        fx(B.x + p.lx, LY + 4, B.z + p.lz, 1.2);
        if (p.hp <= 0) {
            p.alive = false; p.mesh.material = B.deadM;
            addScore(CONFIG.SCORE.BOSS_PART);
            for (let i = 0; i < 3; i++) fx(B.x + p.lx + rand(-2, 2), LY + 4, B.z + p.lz + rand(-2, 2), 1.8, true);
        }
    }
    function damageCore(dmg) {
        const B = G.boss;
        if (!B || B.phase === "dead") return;
        B.coreHp -= dmg; B.hitT = 0.15;
        fx(B.x, LY + 5, B.z, 1.5);
        if (B.coreHp <= 0) defeatBoss();
    }
    function defeatBoss() {
        const B = G.boss;
        const complete = B.parts.every((p) => !p.alive);
        const timeBonus = B.phase === "fight" ? Math.ceil(B.timer) * CONFIG.SCORE.BOSS_TIME_PER_SEC : 0;
        B.phase = "dead"; B.deadT = 0;
        G.bossDefeated[G.stage] = true;
        G.stats.kill++;
        addScore(CONFIG.SCORE.BOSS_CORE + timeBonus + (complete ? CONFIG.SCORE.BOSS_COMPLETE : 0));
        for (const p of B.parts) if (p.alive) { p.alive = false; p.mesh.material = B.deadM; }
        G.clearInfo = "BOSS DEFEATED" + (complete ? "  完全撃破ボーナス +" + CONFIG.SCORE.BOSS_COMPLETE : "") + (timeBonus ? "  TIME +" + timeBonus : "");
        banner("撃破！", G.clearInfo, 2.5);
    }
    function updateBoss(dt, sc) {
        const B = G.boss; if (!B) return;
        B.hitT -= dt;
        const W = F.halfW;
        if (B.phase === "approach") {
            B.z -= sc;
            if (B.z <= CONFIG.BOSS_HOLD_Z) { B.z = CONFIG.BOSS_HOLD_Z; B.phase = "fight"; G.stats.appear++; }
        } else if (B.phase === "fight") {
            B.t += dt; B.timer -= dt;
            B.x = CONFIG.BOSS_SWAY.amp * Math.sin(B.t * Math.PI * 2 / CONFIG.BOSS_SWAY.period);
            for (const p of B.parts) {
                if (!p.alive) continue;
                p.escT -= dt;
                if (p.escT <= 0) {
                    p.escT = D().escortInterval;
                    const px = B.x + p.lx, pz = B.z + p.lz;
                    const shoots = Math.random() < D().escortShootRatio;
                    const e = spawnEnemy("ESCORT", [[px, pz], [px + rand(-6, 6), pz - 8]], "dive", 0, { prot: 0.5, shoots });
                    e.active = true; G.stats.appear++;
                }
            }
            G.bossWaveT -= dt; G.helpT -= dt;
            if (G.bossWaveT <= 0) { G.bossWaveT = CONFIG.BOSS_WAVE_INTERVAL; spawnWave({ pat: Math.random() < 0.5 ? "swoopL" : "swoopR", n: 3 }); }
            if (G.helpT <= 0) { G.helpT = CONFIG.HELP_ITEM_INTERVAL; dropItemSet(clamp(G.ship.x, -W * 0.7, W * 0.7), CONFIG.HELP_ITEM_Z, "normal"); banner("", "お助けアイテム", 1.2); }
            if (STAGES[G.stage].kind === "STRATO" && CONFIG.SATELLITE_IN_BOSS) {
                G.bossSatT -= dt;
                if (G.bossSatT <= 0) { G.bossSatT = CONFIG.BOSS_SAT_INTERVAL; spawnSatellite({ x: rand(-0.8, 0.8), r: rand(3, 6) }); }
            }
            if (STAGES[G.stage].kind === "CLOUD") {
                G.bossCloudT -= dt;
                if (G.bossCloudT <= 0) { G.bossCloudT = CONFIG.BOSS_CLOUD_INTERVAL; spawnCloud({ x: (Math.random() < 0.5 ? -1 : 1) * rand(0.6, 0.95) }); }
            }
            if (B.timer <= 0) { B.timer = 0; B.phase = "leave"; banner("TIME UP", "要塞が通過していく…", 2); }
        } else if (B.phase === "leave") {
            B.z -= sc * 2;
            if (B.z < CAMZ - 40 && G.state === "PLAY") { G.clearInfo = "BOSS ESCAPED"; stageClear(); }
        } else if (B.phase === "dead") {
            B.deadT += dt;
            B.root.position.y -= dt * 2;
            if (Math.random() < dt * 12) fx(B.x + rand(-18, 18), LY + 3, B.z + rand(-18, 18), rand(1.5, 3), true);
            if (B.deadT > 3 && G.state === "PLAY") stageClear();
        }
        B.root.position.x = B.x; B.root.position.z = B.z;
        B.ring.rotation.y += dt * 0.6;
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 150);
        B.coreM.emissiveColor = B.hitT > 0 ? new C3(1, 1, 1) : new C3(0.6 + 0.4 * pulse, 0.1, 0.1);
    }
    function disposeBoss() { if (G.boss) { G.boss.root.dispose(false, false); G.boss = null; } }

    // ========================================================================
    //  当たり判定
    // ========================================================================
    function collisions() {
        const s = G.ship, play = G.state === "PLAY" && s.alive;
        const eR = CONFIG.ENEMY_HIT_R;
        // 自機の弾 vs 障害物・敵
        for (const b of pBullets) {
            if (b.dead) continue;
            let hit = false;
            for (const o of obstacles) if (!o.dead && dist2(b.x, b.z, o.x, o.z) < o.r * o.r) { hit = true; break; }
            if (hit) { b.dead = true; fx(b.x, PY, b.z, 0.3); continue; }
            const rr = (eR + 0.4) * (eR + 0.4);
            for (const e of enemies) {
                if (e.dead || !e.active || e.prot > 0) continue;
                if (dist2(b.x, b.z, e.x, e.z) < rr) {
                    b.dead = true; e.hp -= b.dmg; e.flash = 0.08;
                    if (e.hp <= 0) killEnemy(e);
                    break;
                }
            }
        }
        // 敵弾 vs 障害物・自機
        const er = CONFIG.EBALL_R + CONFIG.SHIP_HIT_R;
        for (const b of eBalls) {
            if (b.dead || b.charging) continue;
            for (const o of obstacles) if (!o.dead && dist2(b.x, b.z, o.x, o.z) < o.r * o.r) { b.dead = true; break; }
            if (b.dead) continue;
            if (play && dist2(b.x, b.z, s.x, s.z) < er * er) { b.dead = true; hurt(D().damage.eball); }
        }
        // 敵 vs 障害物（自爆）・自機（体当たり）
        for (const e of enemies) {
            if (e.dead || e.prot > 0) continue;
            for (const o of obstacles) {
                if (o.dead) continue;
                const rr = o.r + eR;
                if (dist2(e.x, e.z, o.x, o.z) < rr * rr) { if (e.active) killEnemy(e); else dropEnemy(e); break; }
            }
            if (e.dead || !e.active || !play) continue;
            const rr = eR + CONFIG.SHIP_HIT_R;
            if (dist2(e.x, e.z, s.x, s.z) < rr * rr) { hurt(D().damage.ram); killEnemy(e); }
        }
        // 自機 vs 障害物（押し出し・挟まれたらすり抜け）
        if (s.alive && (G.state === "PLAY" || G.state === "STAGE_CLEAR")) {
            for (const o of obstacles) {
                if (o.dead) continue;
                const R = o.r + CONFIG.SHIP_BODY_R, d = Math.sqrt(dist2(s.x, s.z, o.x, o.z));
                if (o.pass) { if (d > R + 0.5) o.pass = false; continue; }
                if (d < R) {
                    const nx = d > 0.001 ? (s.x - o.x) / d : 0, nz = d > 0.001 ? (s.z - o.z) / d : -1;
                    const tx = o.x + nx * R, tz = o.z + nz * R;
                    hurt(D().damage.obstacle);
                    if (tz < F.zRear) o.pass = true;
                    else { s.x = clamp(tx, -F.halfW, F.halfW); s.z = Math.min(tz, F.zFront); }
                }
            }
        }
    }

    // ========================================================================
    //  タイムライン
    // ========================================================================
    function spawnEvent(ev) {
        const [t, k, o] = ev;
        switch (k) {
            case "wave": spawnWave(o); break;
            case "shooter": spawnShooter(o); break;
            case "plant": spawnLower("PLANT", (o.x || 0) * F.halfW, CONFIG.LOWER_SPAWN_Z); break;
            case "parked": spawnParked(o); break;
            case "convoy": for (let i = 0; i < o.n; i++) spawnLower("CONVOY", (o.x || 0) * F.halfW - Math.sign(o.vx || 1) * i * 4.5, CONFIG.LOWER_SPAWN_Z, { vx: o.vx || 0 }); break;
            case "tower": if (CONFIG.TOWER_ON_PLANE[G.stage]) spawnTower(o); break;
            case "sat": spawnSatellite(o); break;
            case "cloud": spawnCloud(o); break;
        }
    }

    // ========================================================================
    //  ステージ進行
    // ========================================================================
    function clearEntities() {
        for (const e of enemies) e.mesh.dispose();
        for (const o of lowers) { if (!o.dead) { o.mesh.dispose(); if (o.plate) o.plate.dispose(); } }
        for (const o of obstacles) if (!o.dead) o.mesh.dispose();
        for (const c of clouds) if (!c.dead) c.mesh.dispose();
        for (const it of items) if (it.mesh) { it.mesh.dispose(); it.label.dispose(); }
        enemies.length = 0; pBullets.length = 0; eBalls.length = 0; lowers.length = 0; obstacles.length = 0;
        items.length = 0; fxList.length = 0; clouds.length = 0;
        G.timers.length = 0; G.formations = {}; G.groups = {};
        G.shell = null; G.burst = null; burstRing.isVisible = false; shellMesh.isVisible = false;
        disposeBoss();
    }
    function applySilhouette() {
        const g = G.support.silhouette ? 1 : 0;
        for (const k in enemyBase) enemyBase[k].renderingGroupId = g;
    }
    function startStage(idx, fromBoss) {
        clearEntities();
        if (env) env.dispose();
        G.stage = idx;
        env = buildEnv(STAGES[idx].kind);
        G.events = STAGES[idx].events.slice().sort((a, b) => a[0] - b[0]);
        G.st = fromBoss ? CONFIG.BOSS_EVENT_T - 3 : 0;
        G.evi = 0;
        while (G.evi < G.events.length && G.events[G.evi][0] < G.st) G.evi++;
        G.phase = "ROAD"; G.armorCount = 0; G.ramIndex = 0;
        const s = G.ship;
        s.x = 0; s.z = CONFIG.Z_SHIP_DEFAULT; s.alive = true; s.invT = 2; s.fireCd = 0;
        if (STAGES[idx].kind === "CLOUD") { spawnCloud({ x: -0.85 }, 80); spawnCloud({ x: 0.8 }, 115); }
        applySilhouette();
        G.state = "PLAY"; G.stateT = 0;
        showOnly(null);
        banner("STAGE " + (idx + 1), STAGES[idx].name + (fromBoss ? "（ボス戦から再開）" : ""), 2.5);
    }
    function startGame() {
        G.ship = newShip();
        G.score = 0; G.continued = false; G.continues = 0;
        G.bossDefeated = [false, false, false]; G.stats = { appear: 0, kill: 0 };
        startStage(0, false);
    }
    function stageClear() {
        const s = G.ship;
        const hpBonus = Math.floor(s.hp) * CONFIG.SCORE.HP_BONUS_PER_HP;
        addScore(hpBonus);
        for (const e of enemies) if (!e.dead) { e.dead = true; fx(e.x, PY, e.z, 1); }
        for (const b of eBalls) b.dead = true;
        G.state = "STAGE_CLEAR"; G.stateT = 0;
        banner("STAGE " + (G.stage + 1) + " CLEAR", G.clearInfo + "　HP BONUS +" + hpBonus, CONFIG.STAGE_CLEAR_TIME);
        G.clearInfo = "";
    }
    function afterStageClear() {
        const s = G.ship;
        s.hp = s.maxHp;
        s.burst = Math.max(s.burst, D().burst);
        if (G.stage < STAGES.length - 1) startStage(G.stage + 1, false);
        else startEnding();
    }
    function toTitle() {
        clearEntities();
        if (env) env.dispose();
        env = buildEnv("GROUND");
        G.state = "TITLE"; G.stateT = 0; G.titleRow = 5;
        G.banner = null;
        showOnly(pTitle); refreshTitle();
    }
    function openPause() { G.state = "PAUSE"; G.menuIdx = 0; showOnly(pPause); }
    function openContinue() {
        G.state = "CONTINUE"; G.stateT = 0; G.menuIdx = 0;
        if (contImg) contImg.dispose();
        contImg = imageBox(pCont, "gununu", 360, 220, -30);
        showOnly(pCont);
    }
    function doContinue() {
        const s = G.ship;
        G.score = 0; G.continued = true; G.continues++;
        s.hp = s.maxHp; s.burst = D().burst; s.alive = true;
        startStage(G.stage, G.restartFromBoss);
    }
    function endingKey() {
        const defeated = G.bossDefeated.filter(Boolean).length;
        if (G.diff === "KIDS") return "ganbatta";
        if (G.continued || defeated < 3) return "shouri";
        return "doyagao";
    }
    function startEnding() {
        clearEntities();
        G.state = "ENDING"; G.stateT = 0;
        if (endImg) endImg.dispose();
        endImg = imageBox(pEnd, endingKey(), 420, 240, -150);
        showOnly(pEnd);
    }
    function startResult() {
        G.state = "RESULT"; G.stateT = 0;
        const rate = G.stats.appear > 0 ? (G.stats.kill / G.stats.appear * 100) : 0;
        resText.text = [
            "難易度：" + D().label,
            "SCORE：" + G.score.toLocaleString(),
            "撃墜率：" + rate.toFixed(1) + "%（" + G.stats.kill + " / " + G.stats.appear + "）",
            "ボス撃破：" + G.bossDefeated.filter(Boolean).length + " / 3",
            "コンティニュー：" + G.continues + " 回",
        ].join("\n");
        showOnly(pRes);
    }

    // ========================================================================
    //  1ステップの更新
    // ========================================================================
    function worldStep(dt) {
        const sc = CONFIG.SCROLL_SPEED * dt;
        G.st += dt; G.scrollDist += sc;
        if (G.state === "PLAY") {
            while (G.evi < G.events.length && G.events[G.evi][0] <= G.st) spawnEvent(G.events[G.evi++]);
            if (G.phase === "ROAD" && G.st >= CONFIG.BOSS_EVENT_T && !G.boss) spawnBoss();
        }
        for (let i = G.timers.length - 1; i >= 0; i--) {
            if (i >= G.timers.length) continue;
            if (G.timers[i].at <= G.st) { const f = G.timers[i].fn; G.timers.splice(i, 1); f(); }
        }
        if (env) env.update(dt, sc);
        if (G.state === "PLAY" || G.state === "STAGE_CLEAR") updateShip(dt);
        if (G.state === "PLAY") {
            firePlayer(dt);
            if (IN.under()) fireUnder();
            if (IN.burst()) fireBurst();
        }
        updatePBullets(dt);
        updateEnemies(dt);
        updateEballs(dt);
        updateLowers(dt, sc);
        updateObstacles(dt, sc);
        updateItems(dt, sc);
        updateBoss(dt, sc);
        updateShell(dt, sc);
        updateBurst(dt);
        collisions();
        // 片付け
        compact(enemies, (e) => { if (e.dead) e.mesh.dispose(); return !e.dead; });
        compact(pBullets, (b) => !b.dead);
        compact(eBalls, (b) => !b.dead);
        compact(lowers, (o) => !o.dead);
        compact(obstacles, (o) => !o.dead);
        compact(clouds, (c) => !c.dead);
        compact(items, (it) => !it.dead);
        for (const f of fxList) f.t += dt;
        compact(fxList, (f) => f.t < f.T);
    }
    function compact(arr, keep) { let j = 0; for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[j++] = arr[i]; arr.length = j; }

    function step(dt) {
        G.stateT += dt;
        if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
        switch (G.state) {
            case "TITLE": {
                if (env) env.update(dt, CONFIG.SCROLL_SPEED * dt);
                const nRows = 6;
                if (IN.up()) G.titleRow = (G.titleRow + nRows - 1) % nRows;
                if (IN.down()) G.titleRow = (G.titleRow + 1) % nRows;
                const ch = IN.left() ? -1 : IN.right() ? 1 : 0;
                if (ch) {
                    if (G.titleRow === 0) G.diff = DIFFS[(DIFFS.indexOf(G.diff) + ch + 3) % 3];
                    else if (G.titleRow === 1) G.support.grid = !G.support.grid;
                    else if (G.titleRow === 2) G.support.hitbox = !G.support.hitbox;
                    else if (G.titleRow === 3) G.support.silhouette = !G.support.silhouette;
                    else if (G.titleRow === 4) G.support.predict = !G.support.predict;
                }
                if (pressed.KeyZ && G.titleRow >= 1 && G.titleRow <= 4) {
                    const k = ["", "grid", "hitbox", "silhouette", "predict"][G.titleRow];
                    G.support[k] = !G.support[k];
                } else if (IN.pause() || (pressed.KeyZ && G.titleRow === 5)) { startGame(); break; }
                refreshTitle();
                break;
            }
            case "PLAY":
                if (IN.pause()) { openPause(); break; }
                worldStep(dt);
                break;
            case "PAUSE":
                if (IN.up() || IN.down()) G.menuIdx = 1 - G.menuIdx;
                if (IN.ok()) {
                    if (G.menuIdx === 0) { G.state = "PLAY"; showOnly(null); }
                    else toTitle();
                }
                break;
            case "DEAD":
                worldStep(dt);
                if (G.stateT >= CONFIG.DEATH_DELAY) openContinue();
                break;
            case "CONTINUE":
                if (IN.up() || IN.down()) G.menuIdx = 1 - G.menuIdx;
                if (IN.ok()) { if (G.menuIdx === 0) doContinue(); else toTitle(); break; }
                if (G.stateT >= CONFIG.CONTINUE_COUNTDOWN) toTitle();
                break;
            case "STAGE_CLEAR":
                worldStep(dt);
                if (G.stateT >= CONFIG.STAGE_CLEAR_TIME) afterStageClear();
                break;
            case "ENDING":
                if (env) env.update(dt, CONFIG.SCROLL_SPEED * dt);
                if ((G.stateT >= CONFIG.ENDING_SKIP_DELAY && IN.ok()) || G.stateT >= CONFIG.ENDING_DURATION) startResult();
                break;
            case "RESULT":
                if (env) env.update(dt, CONFIG.SCROLL_SPEED * dt);
                if (G.stateT > 0.5 && IN.ok()) toTitle();
                break;
        }
        clearPressed();
    }

    // ========================================================================
    //  描画の反映（毎フレーム）
    // ========================================================================
    const tmpV = new V3();
    function render() {
        const s = G.ship;
        const playing = G.state === "PLAY" || G.state === "PAUSE" || G.state === "DEAD" || G.state === "STAGE_CLEAR";
        // カメラ（左右の平行移動のみ）
        if (playing) {
            let cx = s.x * CONFIG.CAM_FOLLOW;
            const hv = visHalfW(s.z) - CONFIG.CAM_EDGE_MARGIN;
            cx = clamp(cx, s.x - hv, s.x + hv);
            F.camX = cx;
        } else F.camX = lerp(F.camX, 0, 0.05);
        camera.position.x = F.camX;
        camera.setTarget(tmpV.set(F.camX, CONFIG.CAM_TARGET[1], CONFIG.CAM_TARGET[2]));

        // 自機
        const shipVis = playing && s.alive;
        shipRoot.setEnabled(shipVis && !(s.invT > 0 && Math.floor(performance.now() / 60) % 2 === 0));
        shipRoot.position.set(s.x, PY, s.z);
        shipBody.rotation.z = s.bank; shipBody.rotation.x = -s.lean;
        hitMark.isVisible = shipVis && G.support.hitbox && IN.slow();

        // グリッド
        grid.isVisible = playing && G.support.grid && s.alive;
        grid.position.set(s.x, PY - 0.05, s.z);
        gridMat.setVector2("shipPos", new BABYLON.Vector2(s.x, s.z));
        gridMat.setFloat("scrollZ", G.scrollDist % 4);

        // 照準・弾道
        const showRet = playing && s.alive && G.state !== "STAGE_CLEAR";
        reticle.isVisible = reticleCross.isVisible = reticleCross2.isVisible = showRet;
        arcLine.isVisible = false;
        if (showRet) {
            const [rx, rz] = reticlePos();
            const lock = findLock();
            const ry = LY + (lock ? (lock.kind === "boss" ? CONFIG.BOSS_AIM_H : CONFIG.LOWER_AIM_H) : 0.4);
            reticle.position.set(rx, ry, rz);
            if (lock && lock.hot) {
                reticleMat.alpha = 0.95; reticleMat.emissiveColor.set(1, 0.9, 0.25);
                if (!G.shell) {
                    for (let i = 0; i < ARC_N; i++) {
                        const u = i / (ARC_N - 1);
                        arcPts[i].set(lerp(s.x, rx, u), lerp(PY, ry, u) + CONFIG.UNDER_ARC_H * 4 * u * (1 - u), lerp(s.z, rz, u));
                    }
                    arcLine = BABYLON.MeshBuilder.CreateLines("arc", { points: arcPts, instance: arcLine });
                    arcLine.isVisible = true;
                }
            } else { reticleMat.alpha = 0.35; reticleMat.emissiveColor.set(0.6, 1, 0.8); }
        }
        shellMesh.isVisible = !!G.shell;

        // 自機の弾
        for (const k in pPools) pPools[k].begin();
        for (const b of pBullets) if (!b.dead) pPools[b.kind].add(b.x, PY, b.z, Math.atan2(b.vx, b.vz), 1, 1, 1);
        for (const k in pPools) pPools[k].end();
        // 敵弾・予測線
        ebOuter.begin(); ebInner.begin(); predPool.begin();
        for (const b of eBalls) {
            if (b.dead) continue;
            const sc = b.charging ? 0.25 + 0.75 * (b.t / CONFIG.CHARGE_TIME) : 1;
            ebOuter.add(b.x, PY, b.z, 0, sc); ebInner.add(b.x, PY, b.z, 0, sc);
            if (G.support.predict && !b.charging) {
                const l = Math.hypot(b.vx, b.vz) || 1, len = 14;
                predPool.add(b.x + b.vx / l * len / 2, PY, b.z + b.vz / l * len / 2, Math.atan2(b.vx, b.vz), 1, 1, len);
            }
        }
        ebOuter.end(); ebInner.end(); predPool.end();
        // 爆発
        fxPool.begin(); fxPool2.begin();
        for (const f of fxList) {
            const u = f.t / f.T, sz = f.s * (0.3 + u * (f.big ? 1.8 : 0.9)) * (1 - u * 0.6);
            (f.big && u < 0.3 ? fxPool2 : fxPool).add(f.x, f.y, f.z, 0, sz);
        }
        fxPool.end(); fxPool2.end();

        // HUD
        hud.isVisible = playing || G.state === "CONTINUE";
        if (hud.isVisible) {
            hScore.text = "SCORE " + G.score.toLocaleString();
            hHi.text = "HI " + G.hiScore.toLocaleString();
            hStage.text = "STAGE " + (G.stage + 1) + "  " + STAGES[G.stage].name;
            hDiff.text = D().label;
            const r = clamp(s.hp / s.maxHp, 0, 1);
            hpFill.width = r; hpFill.background = r > 0.5 ? "#3f6" : r > 0.25 ? "#fd3" : "#f43";
            hpText.text = "HP " + Math.ceil(s.hp) + " / " + s.maxHp;
            hBurst.text = "BURST " + "◆".repeat(s.burst) + "◇".repeat(Math.max(0, CONFIG.BURST_MAX - s.burst));
            hWeapon.text = CONFIG.WEAPONS[s.weapon].name + "  Lv" + s.wlv;
            hWeapon.color = "rgb(" + CONFIG.WEAPONS[s.weapon].color.map((c) => Math.round(c * 255)).join(",") + ")";
            hSpeed.text = "SPEED Lv" + s.speedLv;
            const B = G.boss;
            if (B && (B.phase === "fight" || B.phase === "leave")) {
                const alive = B.parts.filter((p) => p.alive).length;
                hBoss.text = "オクタ・ノア  TIME " + Math.ceil(B.timer) + "  部位 " + alive + "/" + B.parts.length + "  コア " + Math.max(0, B.coreHp) + "/" + B.coreMax;
            } else hBoss.text = "";
            // 画面外の敵の矢印
            let nl = 0, nr = 0;
            const vp = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
            const tm = scene.getTransformMatrix();
            for (const e of enemies) {
                if (e.dead || !e.active) continue;
                const hv = visHalfW(e.z), dx = e.x - F.camX;
                if (Math.abs(dx) <= hv) continue;
                const left = dx < 0;
                if ((left && nl >= arrowsL.length) || (!left && nr >= arrowsR.length)) continue;
                const p = V3.Project(tmpV.set(F.camX + Math.sign(dx) * hv * 0.98, PY, e.z), BABYLON.Matrix.IdentityReadOnly, tm, vp);
                const a = left ? arrowsL[nl++] : arrowsR[nr++];
                a.isVisible = true; a.top = clamp(p.y - 14, 60, engine.getRenderHeight() - 120) + "px";
            }
            for (let i = nl; i < arrowsL.length; i++) arrowsL[i].isVisible = false;
            for (let i = nr; i < arrowsR.length; i++) arrowsR[i].isVisible = false;
        }
        // バナー
        hBanner.text = G.banner ? G.banner.text : "";
        hSub.text = G.banner ? G.banner.sub : "";
        // 画面ごとの表示
        if (G.state === "PAUSE") {
            ["再開", "タイトルへ"].forEach((t, i) => { pauseRows[i].text = (i === G.menuIdx ? "▶ " : "　") + t; pauseRows[i].color = i === G.menuIdx ? "#ffe24a" : "#fff"; });
        }
        if (G.state === "CONTINUE") {
            contCount.text = String(Math.max(0, Math.ceil(CONFIG.CONTINUE_COUNTDOWN - G.stateT)));
            ["コンティニュー", "タイトルに戻る"].forEach((t, i) => { contRows[i].text = (i === G.menuIdx ? "▶ " : "　") + t; contRows[i].color = i === G.menuIdx ? "#ffe24a" : "#fff"; });
        }
        if (G.state === "ENDING") {
            endCredits.top = (300 - G.stateT * ((300 + CRED_H) / (CONFIG.ENDING_DURATION - 1))) + "px";
        }
        hFocus.isVisible = document.activeElement !== cvs;
    }

    // ========================================================================
    //  メインループ（固定タイムステップ 1/60 秒）
    // ========================================================================
    const DT = 1 / 60;
    let acc = 0;
    scene.onBeforeRenderObservable.add(() => {
        acc += Math.min(0.1, engine.getDeltaTime() / 1000) * CONFIG.DEBUG.timeScale;
        let n = 0;
        while (acc >= DT && n < 12) { step(DT); acc -= DT; n++; }
        if (n >= 12) acc = 0;
        render();
    });

    scene.metadata.debug = { startStage, dropItemSet, enemies, items, obstacles };
    toTitle();
    return scene;
};
