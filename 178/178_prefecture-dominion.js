// 178.都道府県ドミニオン

// ######################################################################

export var createScene_test_4304 = async function () {
/* ==========================================================================
 * 都道府県ドミニオン v8 — Babylon.js 9 Playground サンプル (JavaScript)
 *
 * 使い方: https://playground.babylonjs.com/ を開き、言語を JavaScript にして
 *         このコードを全文貼り付けて ▶ Run。起動すると「選択画面」が出ます。
 *         データはコード内に埋め込んであります(地図のポリゴン描画に使う earcut だけ CDN から読み込みます)。
 *
 * 選択画面: ステージ(都道府県 / 都市圏 / 市区 / ランダム)・CPUの数・CPU難度・ゲーム長を選んで [ゲーム開始]。
 *           ゲームが終わると選択画面に戻ります。「強化のリセット」もここにあります。
 * 操作:
 *   増援   : 自分の領域をクリックで +1 / Shift+クリックで +5 / Alt+クリックで -1(仮配置の取消)。[おまかせ] [全取消] → [攻撃へ] で確定
 *   攻撃   : 自分の領域(兵力2以上)→ 隣の敵/中立 の順にクリック。[-][+] で投入兵力、勝率を見て [攻撃!]。Esc/空白クリック/[キャンセル]で確定前を取消
 *   転戦   : 自分の領域 → 隣の自分の領域 → [移動]。[移動を取り消す] で「手番終了」まで取消可
 *   表示   : 右側のボタンで ノードの大きさ(−/+)・ブロック表示(ON/OFF)・自分の色・自分の旗 を変更できます(保存されます)
 *   カメラ : ホイール=ズーム / 右ドラッグ(または Ctrl+左ドラッグ)=パン / 左ドラッグ=回転
 *
 * 永続的な強化(RPG要素。モード=ステージ×難度×ゲーム長ごとに localStorage へ保存):
 *   全域制覇でクリア      : 自分の増援の基本値 +1
 *   完全試合(全域制覇 + 攻撃の失敗0 + 領土を奪われない) : 自分の増援の基本値 +10 / 連続行動制限 +1 / 次のゲームは「激おこ」、CPUの補正点 +1
 * 仕様: prefecture-dominion-rules-v8.md
 * データ出典: 国土数値情報(行政区域データ。smartnews-smri/japan-topography 経由)、地球地図日本 ※ 公開時は出典の明記が必要です
 * ========================================================================== */

    // ----------------------------------------------------------------------
    // 1. 設定 (選択画面の初期値と調整パラメータ)
    // ---------------------------------------------------------------------
//    const dbase = "./"
    const dbase = "https://raw.githubusercontent.com/fnamuoo/webgl/main/178/"

    const CONFIG = {
        SKIP_MENU: false,           // true: 選択画面を飛ばして、下の値ですぐに開始
        STAGE: "prefecture",             // "prefecture" | "metro" | "municipal" | "random"
        RANDOM_TOPOLOGY: "any",     // "cloud" | "donut" | "radial" | "any"
        COM_COUNT: 0,               // 0 = 自動 (領域数に応じて 3～15)
        DIFFICULTY: "normal",       // "veryeasy" | "easy" | "normal"
        GAME_LENGTH: "conquest",       // "score"(スコア戦) | "conquest"(制覇戦)
        TURN_LIMIT: 0,              // 0 = 自動 (スコア戦 12 / 市区は 30 / 制覇戦 40)
        TURN_LIMIT_SCR: 12*2,
        TURN_LIMIT_CITY: 30*3,
        TURN_LIMIT_COMP: 40*3,
        MAX_TROOPS: 30,
//        MAX_TROOPS: 99,
        CHAIN_DEPTH_LIMIT: 3,
        CHAIN_DEPTH_LIMIT_ADD: 0, // 7 // チート設定
        BASE_REINFORCE: 3,
        BASE_REINFORCE_ADD: 0, // 30 // チート設定
        HOME_TROOPS: 10,
        REWARD_REINFORCE_FULL: 1,       // 全域制覇クリア: 増援の基本値 +1
        REWARD_REINFORCE_PERFECT: 10,   // 完全試合: 増援の基本値 +10
        REWARD_CHAIN_PERFECT: 1,        // 完全試合: 連続行動制限 +1
        PLAYER_REINFORCE_CAP: 99,       // 増援ボーナスの上限
        PLAYER_CHAIN_CAP: 99,           // 連続行動ボーナスの上限
        ANGRY_COM_BONUS: 1,             // 激おこが発動するたびに CPU の補正点へ加える値
        COM_BONUS_CAP: 5,               // CPU の補正点の上限
        CPU_WAIT_BUDGET_MS: 45000,      // 人間の待ち時間の上限(超えたら残りの CPU のターンを省略)
        CPU_STEP_MS: 300,
        AUTO_PLAY_HUMAN: false,         // true: 全員 CPU(観戦。強化は付かない)
        SEED: null,                     // 数値で乱数を固定(固定すると強化は増えない)
        SHOW_MAP: true,
        STORAGE_KEY: "prefecture-dominion-v8",
// 旗に使う画像: [{ name: "島津", url: "https://…/mon.png" }, …] (最大15。CORS 可の URL)
        FLAG_URLS: [
            { name: "菊", url: dbase+"textures/icon2w/菊の紋章2.png" },
            { name: "葵", url: dbase+"textures/icon2w/葵の家紋アイコン.png" },
            { name: "桐", url: dbase+"textures/icon2w/桐の家紋アイコン.png" },
            { name: "三巴", url: dbase+"textures/icon2w/三つ巴の家紋アイコン.png" },
            { name: "織田", url: dbase+"textures/icon2w/織田信長の家紋アイコン.png" },
            { name: "六文銭", url: dbase+"textures/icon2w/真田幸村の家紋素材.png" },
            { name: "梅鉢", url: dbase+"textures/icon2w/前田利家の家紋アイコン.png" },
            { name: "島津", url: dbase+"textures/icon2w/島津義弘の家紋素材.png" },
            { name: "武田", url: dbase+"textures/icon2w/武田信玄の家紋アイコン.png" },
            { name: "北条", url: dbase+"textures/icon2w/北条氏康の家紋アイコン.png" },
            { name: "明智", url: dbase+"textures/icon2w/明智光秀の桔梗の家紋アイコン.png" },
            { name: "毛利", url: dbase+"textures/icon2w/毛利元就の家紋素材.png" },
            { name: "六芒星", url: dbase+"textures/icon2w/ダビデの星のピクトグラム.png" },
            { name: "太陽", url: dbase+"textures/icon2w/明るさアイコン.png" },
            { name: "月桂冠", url: dbase+"textures/icon2w/月桂冠アイコン.png" },
        ],
        EARCUT_URL: "https://cdn.jsdelivr.net/npm/earcut@2.2.4/dist/earcut.min.js",
    };
    const STAGES_B64 = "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";

    // ----------------------------------------------------------------------
    // 2. ユーティリティ・幾何・乱数ステージ
    // ----------------------------------------------------------------------
    const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const M = CONFIG.MAX_TROOPS;
    // 幾何ユーティリティ: ドロネー三角形分割(Bowyer-Watson)、ガブリエル条件、ボロノイのセル(ノードの近傍に切り詰め)
    function delaunayTriangles(P) {
        const n = P.length; if (n < 3) return [];
        let minX = 1e18, minY = 1e18, maxX = -1e18, maxY = -1e18;
        for (const p of P) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
        const dm = Math.max(maxX - minX, maxY - minY, 1e-6), mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
        const pts = P.concat([[mx - 40 * dm, my - dm], [mx, my + 40 * dm], [mx + 40 * dm, my - dm]]);
        const circ = (a, b, c) => {
            const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0], by = pts[b][1], cx = pts[c][0], cy = pts[c][1];
            const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1e-18) return { x: 0, y: 0, r2: 1e30 };
            const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
            const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
            return { x: ux, y: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 };
        };
        let tris = [{ a: n, b: n + 1, c: n + 2, cc: circ(n, n + 1, n + 2) }];
        const order = P.map((_, i) => i).sort((i, j) => P[i][0] - P[j][0] || P[i][1] - P[j][1]);
        for (const i of order) {
            const px = pts[i][0], py = pts[i][1]; const bad = [], keep = [];
            for (const t of tris) { if ((px - t.cc.x) ** 2 + (py - t.cc.y) ** 2 < t.cc.r2 * (1 - 1e-12)) bad.push(t); else keep.push(t); }
            const edgeCount = new Map();
            for (const t of bad) for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const k = u < v ? u + '_' + v : v + '_' + u; edgeCount.set(k, (edgeCount.get(k) || 0) + 1); }
            for (const t of bad) for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) { const k = u < v ? u + '_' + v : v + '_' + u; if (edgeCount.get(k) === 1) keep.push({ a: u, b: v, c: i, cc: circ(u, v, i) }); }
            tris = keep;
        }
        return tris.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c]);
    }
    function delaunayEdgeSet(P, tris) { const s = new Set(); for (const [a, b, c] of tris) for (const [u, v] of [[a, b], [b, c], [c, a]]) s.add(Math.min(u, v) + '-' + Math.max(u, v)); return s; }
    // ガブリエル条件: 2点を直径とする円の内側に、他の点を含まない
    function gabrielOK(P, a, b) {
        const mx = (P[a][0] + P[b][0]) / 2, my = (P[a][1] + P[b][1]) / 2; const r2 = ((P[a][0] - P[b][0]) ** 2 + (P[a][1] - P[b][1]) ** 2) / 4 - 1e-9;
        for (let c = 0; c < P.length; c++) { if (c === a || c === b) continue; if ((P[c][0] - mx) ** 2 + (P[c][1] - my) ** 2 < r2) return false; }
        return true;
    }
    function minPairDistance(P) { let m = 1e18; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) m = Math.min(m, Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1])); return m; }
    // ボロノイのセル(凸多角形)。各ノードの近傍(半径 rc の多角形)を、ドロネー近傍との垂直二等分線で切る
    function voronoiCells(P, edgeSet, rc, sides) {
        sides = sides || 10; const nb = P.map(() => []);
        for (const k of edgeSet) { const [a, b] = k.split('-').map(Number); nb[a].push(b); nb[b].push(a); }
        return P.map((p, i) => {
            let poly = []; for (let s = 0; s < sides; s++) { const a = 2 * Math.PI * s / sides; poly.push([p[0] + rc * Math.cos(a), p[1] + rc * Math.sin(a)]); }
            for (const j of nb[i]) {
                const q = P[j], nx = q[0] - p[0], ny = q[1] - p[1], mxp = (p[0] + q[0]) / 2, myp = (p[1] + q[1]) / 2; const out = [];
                for (let k = 0; k < poly.length; k++) {
                    const A = poly[k], B = poly[(k + 1) % poly.length]; const da = (A[0] - mxp) * nx + (A[1] - myp) * ny, db = (B[0] - mxp) * nx + (B[1] - myp) * ny;
                    if (da <= 0) out.push(A);
                    if ((da <= 0) !== (db <= 0)) { const t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
                }
                poly = out; if (poly.length < 3) break;
            }
            return poly;
        });
    }

    // ランダム領域(100)の生成 v8: クラウド状 / ドーナツ状 / 放射状
    //  - ノードの最小間隔 >= 1.3 (ノードの直径 0.5 の 2.6 倍)
    //  - 辺は「ガブリエル条件(2点を直径とする円に他の点を含まない)」を満たす組だけ (厳しいときはドロネー三角形分割の辺に切り替え)
    //  - 放射状は例外: 列の中は経路、別の列とは「隣り合う列」だけ・低確率(対称位置の列とは連結しない)
    function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

    function genGraph(topology, seed, N, rule) {
        const rng = mulberry32(seed >>> 0);
        const rnd = (a, b) => a + (b - a) * rng();
        const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
        const gauss = () => { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
        const X = [], Y = [], block = [], names = [], blockNames = []; const edges = new Map(); const deg = [];
        const MINGAP = 1.3;
        const addNode = (x, y, b, nm) => { X.push(x); Y.push(y); block.push(b); names.push(nm); deg.push(0); return X.length - 1; };
        const P = () => X.map((x, i) => [x, Y[i]]);
        let DEL = null; // ドロネーの辺の集合 (遅延計算)
        const delSet = () => { if (!DEL) { const pts = P(); DEL = delaunayEdgeSet(pts, delaunayTriangles(pts)); } return DEL; };
        let PTS = null;
        const adjOK = (a, b) => { if (!PTS) PTS = P(); return rule === 'delaunay' ? delSet().has(Math.min(a, b) + '-' + Math.max(a, b)) : gabrielOK(PTS, a, b); };
        const dist = (a, b) => Math.hypot(X[a] - X[b], Y[a] - Y[b]);
        const hasE = (a, b) => edges.has(Math.min(a, b) + '-' + Math.max(a, b));
        const addE = (a, b, kind, cap, exempt) => { if (a === b || hasE(a, b)) return false; if (deg[a] >= cap || deg[b] >= cap) return false; if (!exempt && !adjOK(a, b)) return false; edges.set(Math.min(a, b) + '-' + Math.max(a, b), kind || 0); deg[a]++; deg[b]++; return true; };
        const relaxPos = () => { for (let it = 0; it < 120; it++) { let moved = false; for (let i = 0; i < X.length; i++) for (let j = i + 1; j < X.length; j++) { let dx = X[j] - X[i], dy = Y[j] - Y[i]; let d = Math.hypot(dx, dy); if (d >= MINGAP) continue; if (d < 1e-6) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1e-6; } const p = (MINGAP - d) / 2 * 0.8; X[i] -= dx / d * p; Y[i] -= dy / d * p; X[j] += dx / d * p; Y[j] += dy / d * p; moved = true; } if (!moved) break; } PTS = null; DEL = null; };
        let meta = {};

        if (topology === 'cloud') {
            const K = ri(6, 9); const sizes = new Array(K).fill(8); let rest = N - 8 * K; while (rest > 0) { sizes[ri(0, K - 1)]++; rest--; }
            const centers = []; let tries = 0; while (centers.length < K && tries++ < 5000) { const a = rng() * 2 * Math.PI, r = 24 * Math.sqrt(rng()); const c = [r * Math.cos(a), r * Math.sin(a)]; if (centers.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) > 11.5)) centers.push(c); }
            while (centers.length < K) centers.push([rnd(-24, 24), rnd(-24, 24)]);
            const members = [];
            for (let k = 0; k < K; k++) { blockNames.push('群' + String.fromCharCode(65 + k)); const ids = []; const sig = 2.0 + 0.1 * sizes[k];
                for (let i = 0; i < sizes[k]; i++) { let gx, gy, tt = 0; do { gx = gauss(); gy = gauss(); } while (Math.hypot(gx, gy) > 1.9 && ++tt < 20); const x = centers[k][0] + gx * sig, y = centers[k][1] + gy * sig; ids.push(addNode(x, y, k, String.fromCharCode(65 + k) + '-' + (i + 1))); } members.push(ids); }
            relaxPos();
            for (let k = 0; k < K; k++) {
                const ids = members[k]; const inT = [ids[0]], out = ids.slice(1);
                while (out.length) { let best = null; for (const o of out) for (const t of inT) { if (!adjOK(o, t)) continue; const d = dist(o, t); if (!best || d < best.d) best = { d, o, t }; } if (!best) { for (const o of out) for (const t of inT) { const d = dist(o, t); if (!best || d < best.d) best = { d, o, t, forced: true }; } } addE(best.o, best.t, 0, 4, best.forced); inT.push(best.o); out.splice(out.indexOf(best.o), 1); }
                const cand = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) cand.push([dist(ids[i], ids[j]), ids[i], ids[j]]); cand.sort((a, b) => a[0] - b[0]);
                let extra = Math.round(0.28 * ids.length); for (const [, a, b] of cand) { if (extra <= 0) break; if (addE(a, b, 0, 4)) extra--; }
            }
            const cdist = (i, j) => Math.hypot(centers[i][0] - centers[j][0], centers[i][1] - centers[j][1]);
            const links = new Set(); const inT = [0]; const out = Array.from({ length: K - 1 }, (_, i) => i + 1);
            while (out.length) { let best = null; for (const o of out) for (const t of inT) { const d = cdist(o, t); if (!best || d < best.d) best = { d, o, t }; } links.add(Math.min(best.o, best.t) + '-' + Math.max(best.o, best.t)); inT.push(best.o); out.splice(out.indexOf(best.o), 1); }
            const cc = []; for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) if (!links.has(i + '-' + j)) cc.push([cdist(i, j), i, j]); cc.sort((a, b) => a[0] - b[0]);
            let more = Math.floor(K / 3); for (const [, i, j] of cc) { if (more <= 0) break; links.add(i + '-' + j); more--; }
            for (const lk of links) { const [i, j] = lk.split('-').map(Number); const m = ri(1, 2); const pairs = []; for (const a of members[i]) for (const b of members[j]) pairs.push([dist(a, b), a, b]); pairs.sort((x, y) => x[0] - y[0]);
                let made = 0; const usedN = new Set(); for (const [, a, b] of pairs) { if (made >= m) break; if (usedN.has(a) || usedN.has(b)) continue; if (addE(a, b, 1, 5)) { made++; usedN.add(a); usedN.add(b); } } }
        } else if (topology === 'donut') {
            const R = ri(2, 3); const radii = R === 2 ? [8, 14] : [6, 11, 16]; const sumR = radii.reduce((a, b) => a + b, 0);
            const cnt = radii.map((r) => Math.round(N * r / sumR)); cnt[R - 1] += N - cnt.reduce((a, b) => a + b, 0);
            const A = 4; for (let r = 0; r < R; r++) for (let a = 0; a < A; a++) blockNames.push('環' + (r + 1) + '-' + String.fromCharCode(65 + a));
            const rings = []; const phase = rng() * 2 * Math.PI;
            for (let r = 0; r < R; r++) { const ids = []; for (let k = 0; k < cnt[r]; k++) { const ang = phase + (k + rnd(-0.18, 0.18)) / cnt[r] * 2 * Math.PI; const rad = radii[r] + rnd(-0.4, 0.4); const arc = Math.floor(((((ang - phase) / (2 * Math.PI)) % 1) + 1) % 1 * A); ids.push(addNode(rad * Math.cos(ang), rad * Math.sin(ang), r * A + arc, '環' + (r + 1) + '-' + (k + 1))); } rings.push(ids); }
            relaxPos();
            for (let r = 0; r < R; r++) { const ids = rings[r]; for (let k = 0; k < ids.length; k++) addE(ids[k], ids[(k + 1) % ids.length], 0, 5); }
            for (let r = 0; r + 1 < R; r++) { const inner = rings[r], outer = rings[r + 1]; const used = new Set(); const step = 2; const off = ri(0, step - 1);
                for (let k = off; k < inner.length; k += step) { const a = inner[k]; const cand = outer.filter((o) => !used.has(o)).map((o) => [dist(a, o), o]).sort((x, y) => x[0] - y[0]); for (const [, o] of cand.slice(0, 4)) { if (addE(a, o, 1, 4)) { used.add(o); break; } } } }
        } else if (topology === 'radial') {
            const L = ri(5, 6); const hubs = []; const lineAng = [];
            if (L === 5) { hubs.push(addNode(0, 0, 0, '中心')); for (let l = 0; l < 5; l++) lineAng.push([0, 2 * Math.PI * l / 5 + rnd(-0.12, 0.12) + Math.PI / 2]); }
            else { hubs.push(addNode(-0.9, 0, 0, '中心西'), addNode(0.9, 0, 0, '中心東')); [Math.PI * 0.62, Math.PI, Math.PI * 1.38].forEach((a) => lineAng.push([0, a + rnd(-0.1, 0.1)])); [-Math.PI * 0.38, 0, Math.PI * 0.38].forEach((a) => lineAng.push([1, a + rnd(-0.1, 0.1)])); }
            const lenTotal = N - hubs.length; const lens = new Array(L).fill(Math.floor(lenTotal / L)); const remain = lenTotal - lens.reduce((a, b) => a + b, 0); for (let i = 0; i < remain; i++) lens[i]++;
            blockNames.push('中心'); const lineIds = [];
            for (let l = 0; l < L; l++) { blockNames.push('線' + (l + 1) + '内側', '線' + (l + 1) + '外側'); const ids = []; const [h, ang] = lineAng[l]; const hp = [X[hubs[h]], Y[hubs[h]]]; const wob = rnd(0, 6.28), wam = rnd(0.15, 0.4);
                for (let k = 1; k <= lens[l]; k++) { const r = 1.7 + (k - 1) * 1.4; const side = Math.sin(wob + k * 0.7) * wam; ids.push(addNode(hp[0] + r * Math.cos(ang) - side * Math.sin(ang), hp[1] + r * Math.sin(ang) + side * Math.cos(ang), 1 + l * 2 + (k > lens[l] / 2 ? 1 : 0), '線' + (l + 1) + '-' + k)); } lineIds.push(ids); }
            relaxPos();
            if (L === 6) addE(hubs[0], hubs[1], 0, 5, true);
            for (let l = 0; l < L; l++) { const ids = lineIds[l]; addE(hubs[lineAng[l][0]], ids[0], 0, 5, true); for (let k = 1; k < ids.length; k++) addE(ids[k - 1], ids[k], 0, 5, true); }
            // 例外: 別の列との連結は「隣り合う列」だけ・低確率。対称位置の列とは連結しない。同一列内の追加の連結もしない
            const order = L === 5 ? [0, 1, 2, 3, 4] : [0, 1, 2, 5, 4, 3]; let cross = 0; const CROSS_P = 0.2;
            for (let o = 0; o < L; o++) { const a = lineIds[order[o]], b = lineIds[order[(o + 1) % L]]; for (const d of [3, 7, 11, 15]) { if (d >= a.length || d >= b.length) continue; if (rng() < CROSS_P && cross < 6) { if (addE(a[d], b[d], 1, 4, true)) cross++; } } }
            meta = { L, lineIds, order };
        }
        const e = []; const kinds = []; for (const [k, v] of edges) { const [a, b] = k.split('-').map(Number); e.push(a, b); kinds.push(v); }
        return { topology, rule: rule || 'gabriel', names, x: X, y: Y, block, blockNames, edges: e, kinds, deg, meta };
    }

    function checkGraph(g, N) {
        const n = g.x.length; const deg = new Array(n).fill(0); const adj = Array.from({ length: n }, () => []);
        for (let i = 0; i < g.edges.length; i += 2) { const a = g.edges[i], b = g.edges[i + 1]; deg[a]++; deg[b]++; adj[a].push(b); adj[b].push(a); }
        const seen = new Set([0]); const st = [0]; while (st.length) { const x = st.pop(); for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); st.push(y); } }
        const pts = g.x.map((x, i) => [x, g.y[i]]); const minD = minPairDistance(pts);
        const mean = deg.reduce((a, b) => a + b, 0) / n; const mn = Math.min(...deg), mx = Math.max(...deg);
        // 辺の条件: クラウド/ドーナツは、全辺が(ガブリエル or ドロネー)条件を満たす。放射状は例外の規則を検査する
        let viol = 0, crossBad = 0, crossCnt = 0, sameLineBad = 0;
        if (g.topology !== 'radial') {
            const D = g.rule === 'delaunay' ? delaunayEdgeSet(pts, delaunayTriangles(pts)) : null;
            for (let i = 0; i < g.edges.length; i += 2) { const a = g.edges[i], b = g.edges[i + 1]; const ok = D ? D.has(Math.min(a, b) + '-' + Math.max(a, b)) : gabrielOK(pts, a, b); if (!ok) viol++; }
        } else {
            const lineOf = new Map(); g.meta.lineIds.forEach((ids, l) => ids.forEach((id, k) => lineOf.set(id, [l, k])));
            const L = g.meta.L, order = g.meta.order; const pos = new Map(order.map((l, i) => [l, i]));
            for (let i = 0; i < g.edges.length; i += 2) { const a = g.edges[i], b = g.edges[i + 1]; const la = lineOf.get(a), lb = lineOf.get(b); if (!la || !lb) continue;
                if (la[0] === lb[0]) { if (Math.abs(la[1] - lb[1]) !== 1) sameLineBad++; }
                else { crossCnt++; const d = (pos.get(la[0]) - pos.get(lb[0]) + L) % L; if (!(d === 1 || d === L - 1)) crossBad++; } }
        }
        const bs = {}; g.block.forEach((b) => bs[b] = (bs[b] || 0) + 1);
        const ok = n === N && seen.size === n && mn >= 1 && mx <= 5 && mean >= 2.0 && mean <= 3.0 && minD >= 1.25 && viol === 0 && crossBad === 0 && sameLineBad === 0;
        return { ok, n, connected: seen.size === n, mean, mn, mx, minD, viol, crossBad, crossCnt, sameLineBad, blocks: Object.keys(bs).length, bmin: Math.min(...Object.values(bs)), bmax: Math.max(...Object.values(bs)), deg };
    }

    function genRandomStage(topology, seed, N) {
        N = N || 100; const tops = ['cloud', 'donut', 'radial'];
        for (let t = 0; t < 80; t++) { const top = topology === 'any' ? tops[Math.floor(mulberry32(seed * 7 + t)() * 3)] : topology; const rule = t < 30 ? 'gabriel' : 'delaunay'; const g = genGraph(top, seed + t * 1009, N, rule); const c = checkGraph(g, N); if (c.ok) { g.attempts = t + 1; g.check = c; return g; } }
        throw new Error('random stage generation failed');
    }


    let rng = mulberry32((Math.random() * 4294967296) >>> 0);
    const flagRng = mulberry32((Math.random() * 4294967296) >>> 0);

    const WIN = [], SURV = [];
    for (let a = 0; a <= M; a++) { WIN[a] = []; SURV[a] = []; for (let d = 0; d <= M; d++) {
        if (d === 0) { WIN[a][d] = a > 0 ? 1 : 0; SURV[a][d] = a > 0 ? a : 0; }
        else if (a === 0) { WIN[a][d] = 0; SURV[a][d] = 0; }
        else { WIN[a][d] = (15 * WIN[a][d - 1] + 15 * WIN[a - 1][d] + 6 * WIN[a - 1][d - 1]) / 36; SURV[a][d] = (15 * SURV[a][d - 1] + 15 * SURV[a - 1][d] + 6 * SURV[a - 1][d - 1]) / 36; }
    } }
    const winProb = (a, d) => WIN[Math.min(a, M)][Math.min(d, M)];
    const expSurv = (a, d) => { const p = winProb(a, d); return p > 0 ? SURV[Math.min(a, M)][Math.min(d, M)] / p : 0; };
    const blockPts = (n) => (n < 2 ? 0 : 1 + Math.floor(Math.min(n, 10) / 3));
    const blockReinf = (n) => (n < 4 ? 0 : n >= 9 ? 2 : 1);
    const DIFFS = {
        veryeasy: { name: "とっても簡単", thr: 0.90, lim: 1, rein: "spread", move: false, blockVal: false, finalAllIn: false },
        easy:     { name: "簡単",         thr: 0.70, lim: 4, rein: "even",   move: true,  blockVal: false, finalAllIn: false },
        normal:   { name: "普通",         thr: 0.55, lim: 8, rein: "focus",  move: true,  blockVal: true,  finalAllIn: true, finalThr: 0.40 },
    };
    const STAGE_INFO = { prefecture: { label: "都道府県", N: 47 }, metro: { label: "都市圏", N: 200 }, municipal: { label: "市区", N: 959 }, random: { label: "ランダム", N: 100 } };
    const autoCom = (stage) => Math.max(3, Math.min(15, Math.round(STAGE_INFO[stage].N / 15)));
    const PREF_PRESETS = { 2: [["宮城県", "広島県"], ["福島県", "兵庫県"], ["長野県", "福岡県"]], 3: [["宮城県", "愛知県", "福岡県"], ["新潟県", "大阪府", "熊本県"], ["栃木県", "京都府", "福岡県"]], 4: [["宮城県", "東京都", "大阪府", "福岡県"], ["岩手県", "埼玉県", "兵庫県", "熊本県"], ["山形県", "神奈川県", "鳥取県", "熊本県"]] };

    // ----------------------------------------------------------------------
    // 3. 保存(強化・表示設定)。localStorage が使えないときはそのセッションだけ
    // ----------------------------------------------------------------------
    const Store = (function () {
        let ls = null; try { ls = window.localStorage; ls.setItem("__t", "1"); ls.removeItem("__t"); } catch (e) { ls = null; }
        const blank = () => ({ version: 1, ui: { color: 0, flag: 0, nodeScale: 1, blocksOn: true }, modes: {} });
        let data = blank();
        const api = {
            persistent: !!ls,
            get data() { return data; },
            load() { try { const t = ls ? ls.getItem(CONFIG.STORAGE_KEY) : null; if (t) { const d = JSON.parse(t); if (d && d.version === 1) { data = blank(); Object.assign(data.ui, d.ui || {}); data.modes = d.modes || {}; } } } catch (e) { data = blank(); } return data; },
            save() { try { if (ls) ls.setItem(CONFIG.STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* 保存できなくても続行 */ } },
            key: (stage, diff, len) => stage + ":" + diff + ":" + len,
            mode(k) { if (!data.modes[k]) data.modes[k] = { reinforceBonus: 0, chainBonus: 0, comBonus: 0, angry: false, fullClears: 0, perfects: 0, games: 0 }; return data.modes[k]; },
            resetMode(k) { delete data.modes[k]; api.save(); },
            resetAll() { data.modes = {}; api.save(); },
        };
        return api;
    })();
    Store.load();

    // ----------------------------------------------------------------------
    // 4. 旗(紋)のカタログ。手続きで描いた簡易な意匠 + 任意の URL 画像(白いシルエットに変換して色を掛ける)
    // ----------------------------------------------------------------------
    const star5 = (cx, cy, R, r) => { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; p.push(cx + rr * Math.cos(a), cy + rr * Math.sin(a)); } return p; };
    const CRESTS = [
        { name: "三つ星", p: [["c", 32, 18, 11], ["c", 18, 44, 11], ["c", 46, 44, 11]] },
        { name: "菱", p: [["l", [32, 7, 57, 32, 32, 57, 7, 32, 32, 7], 5], ["l", [32, 20, 44, 32, 32, 44, 20, 32, 32, 20], 5]] },
        { name: "輪違い", p: [["r", 24, 32, 16, 5], ["r", 40, 32, 16, 5]] },
        { name: "星", p: [["p", star5(32, 33, 27, 11)]] },
        { name: "山", p: [["p", [32, 8, 58, 54, 6, 54]]] },
        { name: "波", p: [["l", [6, 20, 16, 12, 26, 20, 36, 12, 46, 20, 58, 12], 5], ["l", [6, 36, 16, 28, 26, 36, 36, 28, 46, 36, 58, 28], 5], ["l", [6, 52, 16, 44, 26, 52, 36, 44, 46, 52, 58, 44], 5]] },
        { name: "格子", p: [6, 24, 42].flatMap((x) => [6, 24, 42].map((y) => ["p", [x, y, x + 16, y, x + 16, y + 16, x, y + 16]])) },
        { name: "渦", p: [["s", 32, 32, 25, 2.2, 5]] },
        { name: "稲妻", p: [["p", [38, 5, 14, 36, 29, 36, 22, 59, 50, 24, 34, 24, 44, 5]]] },
        { name: "雪", p: range(0, 2).map((i) => ["l", [32 - 26 * Math.cos(i * Math.PI / 3), 32 - 26 * Math.sin(i * Math.PI / 3), 32 + 26 * Math.cos(i * Math.PI / 3), 32 + 26 * Math.sin(i * Math.PI / 3)], 5]) },
        { name: "盾", p: [["p", [10, 9, 54, 9, 54, 34, 32, 57, 10, 34]]] },
        { name: "冠", p: [["p", [7, 48, 11, 17, 23, 32, 32, 11, 41, 32, 53, 17, 57, 48]]] },
        { name: "花", p: [["c", 32, 32, 7], ["c", 32, 18, 11], ["c", 32, 46, 11], ["c", 18, 32, 11], ["c", 46, 32, 11]] },
        { name: "葉", p: [["p", [32, 5, 50, 25, 45, 48, 32, 59, 19, 48, 14, 25]]] },
        { name: "矢", p: [["p", [32, 5, 52, 29, 38, 29, 38, 59, 26, 59, 26, 29, 12, 29]]] },
        { name: "錨", p: [["r", 32, 15, 8, 5], ["l", [32, 23, 32, 57], 5], ["l", [12, 38, 32, 57, 52, 38], 5], ["l", [20, 31, 44, 31], 5]] },
        { name: "塔", p: [["p", [28, 6, 36, 6, 41, 22, 23, 22]], ["p", [19, 26, 45, 26, 50, 42, 14, 42]], ["p", [11, 46, 53, 46, 58, 60, 6, 60]]] },
    ];
    const FLAG_CELLS = 32; // アトラス 8×4
    const flagNames = () => CRESTS.map((c) => c.name).concat(CONFIG.FLAG_URLS.slice(0, 17).map((f, i) => f.name || ("画像" + (i + 1))));
    function drawCrest(g, cx0, cy0, prims) {
        for (const pass of [0, 1]) for (const p of prims) {
            g.save(); g.translate(cx0, cy0); g.lineJoin = "round"; g.lineCap = "round"; g.beginPath();
            const t = p[0]; let fill = false, lw = 0;
            if (t === "c") { g.arc(p[1], p[2], p[3], 0, 7); fill = true; }
            else if (t === "r") { g.arc(p[1], p[2], p[3], 0, 7); lw = p[4]; }
            else if (t === "a") { g.arc(p[1], p[2], p[3], p[4], p[5]); lw = p[6]; }
            else if (t === "p") { const q = p[1]; g.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); fill = true; }
            else if (t === "l") { const q = p[1]; g.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); lw = p[2]; }
            else if (t === "s") { for (let i = 0; i <= 80; i++) { const a = i / 80 * p[4] * 2 * Math.PI, r = p[3] * i / 80; const x = p[1] + r * Math.cos(a), y = p[2] + r * Math.sin(a); if (i) g.lineTo(x, y); else g.moveTo(x, y); } lw = 5; }
            if (pass === 0) { g.strokeStyle = "#0b1220"; g.lineWidth = (lw || 0) + 5; g.stroke(); }
            else { g.fillStyle = "#fff"; g.strokeStyle = "#fff"; if (fill) g.fill(); if (lw) { g.lineWidth = lw; g.stroke(); } }
            g.restore();
        }
    }
    function flagAtlasCanvas() {
        const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256; const g = cv.getContext("2d"); g.clearRect(0, 0, 512, 256);
        CRESTS.forEach((c, i) => drawCrest(g, (i % 8) * 64, Math.floor(i / 8) * 64, c.p));
        return cv;
    }
    // URL 画像 → 白いシルエット(アルファがあればアルファ、なければ明るさの反転)+暗い縁取り → アトラスの1マスに描く
    function loadCustomFlag(cv, idx, url, onDone) {
        const cell = CRESTS.length + idx; const cx = (cell % 8) * 64, cy = Math.floor(cell / 8) * 64; const g = cv.getContext("2d");
        const placeholder = () => { drawCrest(g, cx, cy, [["r", 32, 32, 22, 6], ["l", [32, 22, 32, 44], 6]]); onDone(false); };
        try {
            const img = new Image(); img.crossOrigin = "anonymous";
            img.onload = () => { try {
                const t = document.createElement("canvas"); t.width = 56; t.height = 56; const tg = t.getContext("2d"); const s = Math.min(56 / img.width, 56 / img.height); tg.drawImage(img, (56 - img.width * s) / 2, (56 - img.height * s) / 2, img.width * s, img.height * s);
                const id = tg.getImageData(0, 0, 56, 56); let hasAlpha = false; for (let i = 3; i < id.data.length; i += 4) if (id.data[i] < 250) { hasAlpha = true; break; }
                for (let i = 0; i < id.data.length; i += 4) { const lum = (0.3 * id.data[i] + 0.59 * id.data[i + 1] + 0.11 * id.data[i + 2]) / 255; const a = hasAlpha ? id.data[i + 3] / 255 : 1 - lum; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = Math.round(a * 255); }
                tg.putImageData(id, 0, 0); const dark = document.createElement("canvas"); dark.width = 56; dark.height = 56; const dg = dark.getContext("2d"); dg.drawImage(t, 0, 0); dg.globalCompositeOperation = "source-in"; dg.fillStyle = "#0b1220"; dg.fillRect(0, 0, 56, 56);
                g.clearRect(cx, cy, 64, 64); for (const [ox, oy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2], [-2, 2], [2, -2]]) g.drawImage(dark, cx + 4 + ox, cy + 4 + oy); g.drawImage(t, cx + 4, cy + 4); onDone(true);
            } catch (e) { placeholder(); } };
            img.onerror = placeholder; img.src = url;
        } catch (e) { placeholder(); }
    }

    // ----------------------------------------------------------------------
    // 5. ステージ
    // ----------------------------------------------------------------------
    let ST = null, DATA = null, RUN = null;
    let TURN_LIMIT = 12, DIFF = DIFFS.normal;

    function makeStage(def, kind, tokenSize) {
        const N = def.names.length;
        const st = { kind, N, names: def.names, x: [], y: [], block: def.block.slice(), blockNames: def.blockNames, w: def.w, pref: def.pref || null, prefNames: def.prefNames || null, tokenSize, edges: [], adj: Array.from({ length: N }, () => []) };
        const sc = def.scale || 1;
        for (let i = 0; i < N; i++) { st.x.push(def.x[i] / sc); st.y.push(def.y[i] / sc); }
        for (let k = 0; k < def.edges.length / 2; k++) { const a = def.edges[2 * k], b = def.edges[2 * k + 1], kd = def.kinds ? def.kinds[k] : 0; st.edges.push([a, b, kd]); st.adj[a].push(b); st.adj[b].push(a); }
        st.B = Math.max(...st.block) + 1; st.bm = Array.from({ length: st.B }, () => []);
        for (let i = 0; i < N; i++) st.bm[st.block[i]].push(i);
        return st;
    }
    async function decodeData() {
        if (DATA) return DATA;
        if (typeof DecompressionStream === "undefined") throw new Error("このブラウザは DecompressionStream に対応していません");
        const bin = Uint8Array.from(atob(STAGES_B64), (c) => c.charCodeAt(0));
        DATA = JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
        return DATA;
    }
    async function loadStage() {
        TURN_LIMIT = CONFIG.TURN_LIMIT > 0 ? CONFIG.TURN_LIMIT : (RUN.len === "conquest" ? CONFIG.TURN_LIMIT_COMP : (RUN.stage === "municipal" ? CONFIG.TURN_LIMIT_CITY : CONFIG.TURN_LIMIT_SCR));
        DIFF = DIFFS[RUN.diff] || DIFFS.normal;
        if (RUN.stage === "random") {
            const g = genRandomStage(RUN.topo, (CONFIG.SEED != null ? CONFIG.SEED : (Math.random() * 4294967296) >>> 0), 100);
            const def = { names: g.names, x: g.x, y: g.y, block: g.block, blockNames: g.blockNames, w: g.deg.map((d, i) => d * 10 + (i % 7)), edges: g.edges, kinds: g.kinds.map(() => 0), scale: 1 };
            ST = makeStage(def, "random", 0.5); ST.topology = g.topology; ST.rule = g.rule; ST.title = "ランダム領域(100) " + { cloud: "クラウド状", donut: "ドーナツ状", radial: "放射状" }[g.topology]; ST.minSpacing = 1.3; return;
        }
        const data = await decodeData(); const def = data.stages[RUN.stage]; def.scale = 100;
        ST = makeStage(def, RUN.stage, { prefecture: 0.8, metro: 0.26, municipal: 0.07 }[RUN.stage]);
        ST.title = { prefecture: "都道府県(47)", metro: "日本の都市圏(" + ST.N + ")", municipal: "市区(" + ST.N + "。町村・離島は除外)" }[RUN.stage];
        ST.minSpacing = { prefecture: 0.89, metro: 0.66, municipal: 0.186 }[RUN.stage];
    }

    // ----------------------------------------------------------------------
    // 6. ゲーム状態とロジック (Babylon.js に依存しない)
    // ----------------------------------------------------------------------
    let NP = 4, COM = 3, S = { phase: "menu", over: false, running: false };
    const nameOf = (p) => (p === 0 ? "あなた" : "CPU-" + p);
    const isHuman = (p) => p === 0 && !CONFIG.AUTO_PLAY_HUMAN;
    const addLog = (t) => { S.log.push(t); if (S.log.length > 80) S.log.shift(); };
    const comBonus = () => (S.comBonus || 0);
    const chainLimit = (p) => CONFIG.CHAIN_DEPTH_LIMIT + (isHuman(p) ? S.rew.chain + CONFIG.CHAIN_DEPTH_LIMIT_ADD : 0);
    const baseOf = (p) => CONFIG.BASE_REINFORCE + (isHuman(p) ? S.rew.reinforce+CONFIG.BASE_REINFORCE_ADD : 0);

    function initState() {
        const N = ST.N, rec = Store.mode(Store.key(RUN.stage, RUN.diff, RUN.len));
        S = { owner: new Int16Array(N).fill(-1), troops: new Uint8Array(N), depth: new Uint8Array(N), pend: new Uint8Array(N),
              cnt: new Int32Array(NP), tot: new Int32Array(NP), alive: new Array(NP).fill(true), elimOrder: [], cap: new Array(NP).fill(0), prevCap: new Array(NP).fill(0),
              failed: new Array(NP).fill(0), lost: new Array(NP).fill(0), fullBy: -1,
              turn: 1, order: [], oi: 0, cur: 0, phase: "loading", reinf: 0, sel: -1, target: -1, n: 1, moved: false, moveRec: null,
              targets: new Set(), hover: -1, msg: "", log: [], result: "", over: false, warned: "", skipFirst: [], running: false, skippedTotal: 0, swept: false,
              angry: !!rec.angry && !CONFIG.AUTO_PLAY_HUMAN, comBonus: CONFIG.AUTO_PLAY_HUMAN ? 0 : Math.min(CONFIG.COM_BONUS_CAP, rec.comBonus),
              rew: { reinforce: CONFIG.AUTO_PLAY_HUMAN ? 0 : Math.min(CONFIG.PLAYER_REINFORCE_CAP, rec.reinforceBonus), chain: CONFIG.AUTO_PLAY_HUMAN ? 0 : Math.min(CONFIG.PLAYER_CHAIN_CAP, rec.chainBonus) },
              len: RUN.len, flagOf: [], colorOf: [], summary: [] };
    }
    function setTroops(id, v) { const o = S.owner[id]; if (o >= 0) S.tot[o] += v - S.troops[id]; S.troops[id] = v; }
    function captureTo(id, p, t) { const o = S.owner[id]; if (o >= 0) { S.cnt[o]--; S.tot[o] -= S.troops[id]; } S.troops[id] = t; S.owner[id] = p; S.cnt[p]++; S.tot[p] += t; }
    const alivePlayers = () => range(0, NP - 1).filter((p) => S.alive[p]);
    const ownedBy = (p) => { const r = []; for (let i = 0; i < ST.N; i++) if (S.owner[i] === p) r.push(i); return r; };
    function blockOwners() { const bo = new Int16Array(ST.B).fill(-1); for (let b = 0; b < ST.B; b++) { const m = ST.bm[b]; if (!m.length) continue; const o = S.owner[m[0]]; if (o < 0) continue; let ok = true; for (let k = 1; k < m.length; k++) if (S.owner[m[k]] !== o) { ok = false; break; } if (ok) bo[b] = o; } return bo; }
    function scores() {
        const bo = blockOwners(); const board = new Array(NP).fill(0); for (let p = 0; p < NP; p++) board[p] = S.cnt[p];
        for (let b = 0; b < ST.B; b++) if (bo[b] >= 0) board[bo[b]] += blockPts(ST.bm[b].length);
        const bonus = board.map((_, p) => (p !== 0 && S.alive[p] ? comBonus() : 0)); return { board, bonus, total: board.map((v, p) => v + bonus[p]) };
    }
    function calcReinforce(p) {
        let r = baseOf(p) + Math.floor(S.cnt[p] / 4);
        const bo = blockOwners(); for (let b = 0; b < ST.B; b++) if (bo[b] === p) r += blockReinf(ST.bm[b].length);
        const al = alivePlayers(); const minC = Math.min(...al.map((q) => S.cnt[q])); const avg = al.reduce((s, q) => s + S.tot[q], 0) / al.length;
        if (S.cnt[p] === minC && S.tot[p] < avg) r += 1;
        if (S.turn === 1 && S.oi > 0) r += 1;
        if (S.len === "conquest") { S.prevCap[p] = S.cap[p]; S.cap[p] = 0; r += Math.min(5, S.prevCap[p]); } // 戦利補給(制覇戦のみ)
        return r;
    }
    function bfsFrom(sources) { const d = new Int32Array(ST.N).fill(-1); const q = []; for (const s of sources) { d[s] = 0; q.push(s); } for (let h = 0; h < q.length; h++) { const x = q[h]; for (const y of ST.adj[x]) if (d[y] < 0) { d[y] = d[x] + 1; q.push(y); } } return d; }
    function pickHomes(k) {
        let homes = null;
        if (ST.kind === "prefecture" && PREF_PRESETS[k]) { const pat = PREF_PRESETS[k][Math.floor(rng() * PREF_PRESETS[k].length)]; const ids = pat.map((nm) => ST.names.indexOf(nm)); if (ids.every((i) => i >= 0)) homes = ids; }
        if (!homes) { homes = [Math.floor(rng() * ST.N)]; while (homes.length < k) { const d = bfsFrom(homes); let best = -1; const cand = []; for (let i = 0; i < ST.N; i++) { if (d[i] > best) { best = d[i]; cand.length = 0; } if (d[i] === best) cand.push(i); } homes.push(cand[Math.floor(rng() * cand.length)]); } }
        for (let i = homes.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [homes[i], homes[j]] = [homes[j], homes[i]]; }
        let minD = 1e9; for (let a = 0; a < k; a++) { const da = bfsFrom([homes[a]]); for (let b = a + 1; b < k; b++) minD = Math.min(minD, da[homes[b]]); }
        return { homes, minD };
    }
    function assignColorsAndFlags() {
        const ui = Store.data.ui; const pal = range(0, PALETTE.length - 1); S.colorOf = new Array(NP);
        const mine = ((ui.color % PALETTE.length) + PALETTE.length) % PALETTE.length; S.colorOf[0] = mine; const rest = pal.filter((i) => i !== mine); for (let p = 1; p < NP; p++) S.colorOf[p] = rest[(p - 1) % rest.length];
        const fl = range(0, flagNames().length - 1); const myFlag = ((ui.flag % fl.length) + fl.length) % fl.length; S.flagOf = new Array(NP); S.flagOf[0] = myFlag;
        const pool = fl.filter((i) => i !== myFlag); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(flagRng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        for (let p = 1; p < NP; p++) S.flagOf[p] = pool[(p - 1) % pool.length];
    }
    function newGame() {
        const N = ST.N; COM = RUN.com > 0 ? RUN.com : autoCom(RUN.stage); NP = 1 + COM; initState(); assignColorsAndFlags(); makeVariants();
        const soft = RUN.len === "conquest" ? [3, 2, 1] : [4, 3, 2];
        const order = range(0, N - 1).sort((a, b) => ST.w[b] - ST.w[a] || a - b); const third = Math.floor(N / 3);
        order.forEach((id, i) => { S.troops[id] = i < third ? soft[0] : i >= N - third ? soft[2] : soft[1]; });
        const { homes, minD } = pickHomes(NP);
        homes.forEach((id, p) => { S.troops[id] = CONFIG.HOME_TROOPS; captureTo(id, p, CONFIG.HOME_TROOPS); });
        const rw = S.rew.reinforce || S.rew.chain ? ` / あなたの強化: 増援 +${S.rew.reinforce}・連続行動 +${S.rew.chain}` : "";
        addLog(`ゲーム開始: ${ST.title} / ${NP}人 / CPU難度 ${DIFF.name} / ${RUN.len === "conquest" ? "制覇戦" : "スコア戦"}${S.angry ? " / 激おこ" : ""}${S.comBonus ? " / CPU補正点 +" + S.comBonus : ""}${rw} (本拠地の最小距離 ${minD})`);
        startRound();
    }
    function startRound() {
        let order = alivePlayers();
        if (S.turn === TURN_LIMIT) { const sc = scores().board; order.sort((a, b) => sc[b] - sc[a] || a - b); addLog("最終ターン! 手番順は盤面点の高い順"); }
        else if (S.skipFirst.length) { const pri = S.skipFirst.filter((p) => S.alive[p]); const rest = order.filter((p) => !pri.includes(p)); order = rest.filter((p) => p === 0).concat(pri, rest.filter((p) => p !== 0)); }
        S.skipFirst = []; S.order = order; S.oi = 0;
    }
    function advance() {
        if (S.over) return false;
        S.oi++;
        while (S.oi < S.order.length && !S.alive[S.order[S.oi]]) S.oi++;
        if (S.oi >= S.order.length) {
            S.turn++;
            if (S.turn > TURN_LIMIT) { gameOver("Time Over"); return false; }
            startRound();
        }
        return true;
    }
    function rankAll() { const sc = scores().total; return alivePlayers().sort((a, b) => sc[b] - sc[a] || S.tot[b] - S.tot[a] || a - b).concat(S.elimOrder.slice().reverse()); }

    // --- クリア報酬(永続的な強化)と激おこの状態遷移 (§10) ---
    function applyRewards(rank) {
console.log("applyRewards(rank=", rank);
        if (CONFIG.AUTO_PLAY_HUMAN) { S.summary.push("(強化の対象外のゲームです)"); return; }
        const rec = Store.mode(Store.key(RUN.stage, RUN.diff, RUN.len)); const first = rank[0] === 0; rec.games++;
        const full = S.fullBy === 0; const perfect = full && S.failed[0] === 0 && S.lost[0] === 0;
        const cap = (v, c) => Math.min(c, v);
console.log("  full==", full, " , perfect=", perfect, " , S.failed[0]=", S.failed[0], " , S.lost[0]=", S.lost[0]);
        if (full) {
            rec.fullClears++;
            const b0 = rec.reinforceBonus;
            rec.reinforceBonus = cap(rec.reinforceBonus + CONFIG.REWARD_REINFORCE_FULL, CONFIG.PLAYER_REINFORCE_CAP);
            S.summary.push(`全域制覇! 増援の基本値 +${rec.reinforceBonus - b0}(合計 +${rec.reinforceBonus})`);
        }
        if (perfect) {
            rec.perfects++; const b0 = rec.reinforceBonus, c0 = rec.chainBonus;
            rec.reinforceBonus = cap(rec.reinforceBonus + CONFIG.REWARD_REINFORCE_PERFECT, CONFIG.PLAYER_REINFORCE_CAP);
            rec.chainBonus = cap(rec.chainBonus + CONFIG.REWARD_CHAIN_PERFECT, CONFIG.PLAYER_CHAIN_CAP);
            S.summary.push(`完全試合! 増援の基本値 +${rec.reinforceBonus - b0}(合計 +${rec.reinforceBonus}) / 連続行動制限 +${rec.chainBonus - c0}(合計 +${rec.chainBonus})`);
            rec.angry = true; const k0 = rec.comBonus; rec.comBonus = cap(rec.comBonus + CONFIG.ANGRY_COM_BONUS, CONFIG.COM_BONUS_CAP); S.summary.push(`次のゲームは「激おこ」。CPU の補正点 ${rec.comBonus > k0 ? "+" + (rec.comBonus - k0) : "(上限)"}(合計 +${rec.comBonus})`);
        } else if (S.angry) {
            if (first) S.summary.push("激おこの中で1位! 激おこは続きます"); else { rec.angry = false; S.summary.push("激おこを解除しました(CPU の補正点は残ります)"); }
        }
        if (!full && !S.angry) S.summary.push("強化はありません(全域制覇でクリアすると増援の基本値 +1)");
        Store.save();
console.log("  fullBy=", S.fullBy, " ", S.fullBy===0);
    }
    function gameOver(why) {
console.log("gameOver(why=", why);
        if (S.over) return; S.over = true; S.phase = "over"; S.sel = S.target = -1; S.targets = new Set();
        const sc = scores(); const rank = rankAll();
        const line = (p, i) => `${i + 1}位 ${nameOf(p)}  ${S.alive[p] ? sc.total[p] : 0}点` + (S.alive[p] && sc.bonus[p] ? `(盤面${sc.board[p]}+補正${sc.bonus[p]})` : "") + (S.alive[p] ? ` / ${S.cnt[p]}領域` : " (脱落)");
        const top = rank.slice(0, 6).map(line); const me = rank.indexOf(0); if (me >= 6) top.push("…", line(0, me));
        applyRewards(rank);
        S.result = (why ? why + "\n" : "") + "ゲーム終了!\n" + top.join("\n") + (S.summary.length ? "\n― " + S.summary.join("\n― ") : "");
        addLog("ゲーム終了! 優勝: " + nameOf(rank[0]));
    }

    // --- 戦闘 ---
    function rollBattle(a, d) { while (a > 0 && d > 0) { const x = 1 + Math.floor(rng() * 6), y = 1 + Math.floor(rng() * 6); if (x > y) d--; else if (x < y) a--; else { a--; d--; } } return { a, d }; }
    const canAttackFrom = (id) => S.owner[id] === S.cur && S.troops[id] >= 2 && S.depth[id] < chainLimit(S.cur);
    const attackTargets = (id) => ST.adj[id].filter((t) => S.owner[t] !== S.cur);
    const moveTargets = (id) => ST.adj[id].filter((t) => S.owner[t] === S.cur && S.troops[t] < M);
    const maxN = () => { if (S.sel < 0 || S.target < 0) return 1; const f = S.troops[S.sel] - 1; return S.phase === "move" ? Math.max(1, Math.min(f, M - S.troops[S.target])) : f; };
    function attack(from, to, n) {
        const atk = S.cur, defOwner = S.owner[to], before = S.troops[to];
        setTroops(from, S.troops[from] - n); const r = rollBattle(n, before);
        if (r.d === 0 && r.a > 0) {
            captureTo(to, atk, r.a); S.depth[to] = S.depth[from] + 1; S.cap[atk]++; if (defOwner === 0) S.lost[0]++;
            addLog(`${nameOf(atk)}: ${ST.names[from]}→${ST.names[to]} 占領! (${n} vs ${before} / 残${r.a})`);
            if (defOwner >= 0 && S.cnt[defOwner] === 0) eliminate(defOwner);
            if (!S.over && S.cnt[atk] === ST.N) {
                // S.fullBy = atk;
                S.fullBy = 0;
                gameOver("全域制覇!");
            }
            return true;
        }
        setTroops(to, r.d === 0 ? 1 : r.d); S.failed[atk]++;
        addLog(`${nameOf(atk)}: ${ST.names[from]}→${ST.names[to]} 失敗 (${n} vs ${before} / 守備${S.troops[to]})`); return false;
    }
    function eliminate(p) {
        S.alive[p] = false; S.elimOrder.push(p); addLog(`${nameOf(p)} は全滅した!`);
        if (p === 0 && !CONFIG.AUTO_PLAY_HUMAN) { gameOver("あなたは全滅しました"); return; }
        const al = alivePlayers();
        if (al.length === 1) {
            const neutrals = S.owner.some((o) => o < 0);
            if (!(al[0] === 0 && neutrals)) {
console.log("## skip!! gameOver() !!");
//                gameOver();
            }
        }
    }
    const sweeping = () => { const al = alivePlayers(); return !S.over && al.length === 1 && al[0] === 0 && S.owner.some((o) => o < 0); };
    function moveTroops(from, to, n) { setTroops(from, S.troops[from] - n); setTroops(to, S.troops[to] + n); S.moved = true; addLog(`${nameOf(S.cur)}: ${ST.names[from]}→${ST.names[to]} へ ${n} 転戦`); }

    // --- CPU ---
    const isBorder = (id, p) => ST.adj[id].some((t) => S.owner[t] !== p);
    function regionValue(t, p, D) {
        let v = 1;
        if (D.blockVal) { const m = ST.bm[ST.block[t]]; if (blockPts(m.length) > 0) { if (m.every((i) => i === t || S.owner[i] === p)) v += 3; const o = S.owner[t]; if (o >= 0 && m.every((i) => S.owner[i] === o)) v += 2; } }
        if (S.angry && p !== 0 && S.owner[t] === 0) v *= 3;
        return v;
    }
    const attackTargets2 = (id, p) => ST.adj[id].filter((t) => S.owner[t] !== p);
    function cpuReinforce(p, D, place) {
        let left = S.reinf; const put = place || ((id) => setTroops(id, S.troops[id] + 1)); const mine = ownedBy(p); if (!mine.length) { S.reinf = 0; return; }
        const room = (id) => S.troops[id] < M;
        if (D.rein === "spread") { let g = 0; while (left > 0 && g++ < 4000) { const id = mine[Math.floor(rng() * mine.length)]; if (room(id)) { put(id); left--; } } }
        else if (D.rein === "even") { const bd = mine.filter((id) => isBorder(id, p)); const pool = bd.length ? bd : mine; let g = 0, k = 0; while (left > 0 && g++ < 4000) { const id = pool[k++ % pool.length]; if (room(id)) { put(id); left--; } } }
        else {
            const cand = mine.filter((id) => isBorder(id, p)).map((id) => { let best = 0; for (const t of attackTargets2(id, p)) { const n = Math.min(S.troops[id] + left - 1, M - 1); best = Math.max(best, winProb(n, S.troops[t]) * regionValue(t, p, D)); } return { id, best }; }).sort((a, b) => b.best - a.best);
            const pool = cand.length ? cand.map((c) => c.id) : mine; for (const id of pool) { while (left > 0 && room(id)) { put(id); left--; } if (left <= 0) break; }
            if (left > 0) { let g = 0; while (left > 0 && g++ < 4000) { const id = mine[Math.floor(rng() * mine.length)]; if (room(id)) { put(id); left--; } } }
        }
        S.reinf = 0;
    }
    function cpuPickAttack(p, D) {
        const lastTurn = S.turn === TURN_LIMIT; const thr = lastTurn && D.finalAllIn ? D.finalThr : D.thr; let best = null; const lim = chainLimit(p);
        for (let from = 0; from < ST.N; from++) {
            if (S.owner[from] !== p || S.troops[from] < 2 || S.depth[from] >= lim) continue; const avail = S.troops[from] - 1;
            for (const to of ST.adj[from]) {
                const o = S.owner[to]; if (o === p) continue; if (S.angry && p !== 0 && o > 0) continue;
                const Dn = S.troops[to]; let n = avail; for (let k = 1; k <= avail; k++) if (winProb(k, Dn) >= Math.max(thr, 0.8)) { n = k; break; }
                const pr = winProb(n, Dn); if (pr < thr) continue; const sc = pr * regionValue(to, p, D); if (!best || sc > best.sc) best = { from, to, n, sc };
            }
        }
        return best;
    }
    function cpuMove(p, D) { if (!D.move) return; const interior = ownedBy(p).filter((id) => !isBorder(id, p) && S.troops[id] >= 2).sort((a, b) => S.troops[b] - S.troops[a]); for (const from of interior) { const to = ST.adj[from].find((t) => S.owner[t] === p && S.troops[t] < M && isBorder(t, p)); if (to != null) { const n = Math.min(S.troops[from] - 1, M - S.troops[to]); if (n > 0) { moveTroops(from, to, n); return; } } } }

    // --- 手番の進行 (非同期) ---
    function beginHumanTurn() { const p = S.order[S.oi]; S.cur = p; S.depth.fill(0); S.pend.fill(0); S.moved = false; S.moveRec = null; S.sel = S.target = -1; S.targets = new Set(); S.reinf = calcReinforce(p); S.phase = "reinforce"; S.msg = `増援 ${S.reinf}: 自分の領域をクリックで配置 (Shift:+5 / Alt:-1 / [おまかせ])`; }
    async function runUntilHuman() {
        if (S.running) return; S.running = true; const my = S; const t0 = now(); const budget = CONFIG.AUTO_PLAY_HUMAN ? Infinity : CONFIG.CPU_WAIT_BUDGET_MS; let skippedNow = 0;
        try {
            while (!S.over && S === my && !scene.isDisposed) {
                const p = S.order[S.oi];
                if (isHuman(p)) { beginHumanTurn(); refresh(); break; }
                S.cur = p; S.depth.fill(0); S.reinf = calcReinforce(p); const elapsed = now() - t0;
                if (elapsed >= budget) { cpuReinforce(p, DIFFS.veryeasy); S.skipFirst.push(p); skippedNow++; S.skippedTotal++; }
                else {
                    const remainCom = Math.max(1, S.order.length - S.oi); const slice = (budget - elapsed) / remainCom; const step = Math.max(0, Math.min(CONFIG.CPU_STEP_MS, slice / (DIFF.lim + 3)));
                    S.phase = "cpu"; S.msg = `${nameOf(p)} の手番…`; cpuReinforce(p, DIFF); if (step > 0) { refresh(); await sleep(step); if (S !== my) break; }
                    for (let k = 0; k < DIFF.lim; k++) { const a = cpuPickAttack(p, DIFF); if (!a) break; attack(a.from, a.to, a.n); if (S.over) break; if (step > 0) { refresh(); await sleep(step); if (S !== my) break; } }
                    if (S !== my) break; if (!S.over) { cpuMove(p, DIFF); if (step > 0) { refresh(); await sleep(step); } } else break;
                }
                if (S !== my || S.over) break; if (!advance()) break;
            }
        } finally { if (S === my) S.running = false; }
        if (S === my) { if (skippedNow) addLog(`待ち時間が長いため ${skippedNow} 体の CPU のターンを省略しました(増援のみ。次の周で優先)`); refresh(); }
    }

    // --- 人間の操作 ---
    function clearSel() { S.sel = S.target = -1; S.targets = new Set(); S.warned = ""; }
    function placeOne(id) { if (S.reinf <= 0 || S.owner[id] !== S.cur || S.troops[id] >= M) return false; setTroops(id, S.troops[id] + 1); S.pend[id]++; S.reinf--; return true; }
    function undoOne(id) { if (S.pend[id] <= 0) return false; setTroops(id, S.troops[id] - 1); S.pend[id]--; S.reinf++; return true; }
    function cancelPending() { for (let i = 0; i < ST.N; i++) while (S.pend[i] > 0) undoOne(i); S.msg = "仮配置を取り消しました"; refresh(); }
    function autoReinforce() { if (S.phase !== "reinforce" || S.reinf <= 0) return; cpuReinforce(S.cur, DIFFS.normal, (id) => { placeOne(id); }); S.reinf = 0; S.msg = "おまかせで配置しました。「攻撃へ」で確定、または取消できます"; refresh(); }
    function onRegionClick(id, shift, alt) {
        if (S.over || !isHuman(S.cur) || S.running || S.phase === "menu") return;
        if (S.phase === "reinforce") { if (alt) undoOne(id); else { const k = shift ? 5 : 1; for (let i = 0; i < k; i++) placeOne(id); } S.msg = S.reinf > 0 ? `増援 残り ${S.reinf}` : "配置完了。「攻撃へ」で確定(確定前は取消できます)"; }
        else if (S.phase === "attack") {
            if (S.sel === id) { clearSel(); S.msg = "選択を取り消しました"; }
            else if (S.sel >= 0 && S.targets.has(id)) { S.target = id; S.n = maxN(); S.warned = ""; S.msg = `${ST.names[S.sel]} → ${ST.names[id]}: 投入兵力を決めて「攻撃!」`; }
            else if (canAttackFrom(id)) { S.sel = id; S.target = -1; S.targets = new Set(attackTargets(id)); S.msg = `${ST.names[id]} から攻める先を選択`; }
            else { clearSel(); S.msg = S.owner[id] === S.cur && S.depth[id] >= chainLimit(S.cur) ? "連鎖の上限に達した領域からは攻撃できません" : "攻撃元には兵力2以上の自分の領域を選びます"; }
        } else if (S.phase === "move") {
            if (S.moved) return;
            if (S.sel === id) clearSel(); else if (S.sel >= 0 && S.targets.has(id)) { S.target = id; S.n = maxN(); S.msg = `${ST.names[S.sel]} → ${ST.names[id]}: 数を決めて「移動」`; }
            else if (S.owner[id] === S.cur && S.troops[id] >= 2) { S.sel = id; S.target = -1; S.targets = new Set(moveTargets(id)); S.msg = "移動先(隣の自分の領域)を選択"; } else clearSel();
        }
        refresh();
    }
    function onBlankClick() { if (S.over || !isHuman(S.cur) || S.phase === "menu") return; if (S.sel >= 0) { clearSel(); S.msg = "選択を取り消しました"; refresh(); } }
    function changeN(d) { S.n = Math.max(1, Math.min(maxN(), S.n + d)); S.warned = ""; refresh(); }
    function execute() {
        if (S.sel < 0 || S.target < 0 || S.running) return; const from = S.sel, to = S.target, n = Math.min(S.n, maxN());
        if (S.phase === "attack") { const pr = winProb(n, S.troops[to]); const key = from + ">" + to + ":" + n; if (pr < 0.30 && S.warned !== key) { S.warned = key; S.msg = `勝率 ${(pr * 100).toFixed(0)}% と低いです。もう一度「攻撃!」で実行(取消はキャンセル)`; refresh(); return; } attack(from, to, n); S.msg = S.log[S.log.length - 1]; }
        else if (S.phase === "move" && !S.moved) { moveTroops(from, to, n); S.moveRec = { from, to, n }; S.msg = "転戦しました。取り消すか「手番終了」で確定します"; }
        clearSel(); refresh();
    }
    function undoMove() { if (S.phase !== "move" || !S.moveRec) return; const r = S.moveRec; setTroops(r.from, S.troops[r.from] + r.n); setTroops(r.to, S.troops[r.to] - r.n); S.moved = false; S.moveRec = null; S.log.pop(); S.msg = "転戦を取り消しました"; refresh(); }
    function cancelSel() { if (S.sel >= 0) { clearSel(); S.msg = "選択を取り消しました"; refresh(); } }
    function endSweep() { if (!sweeping()) return; S.swept = true; gameOver("掃討を終了しました"); refresh(); }
    function nextPhase() {
        if (S.phase === "menu") return; if (S.over) { showMenu(); return; } if (!isHuman(S.cur) || S.running) return;
        if (S.phase === "reinforce") { if (S.reinf > 0) return; S.pend.fill(0); S.phase = "attack"; clearSel(); S.msg = "攻撃: 自分の領域 → 隣の敵/中立 の順にクリック"; }
        else if (S.phase === "attack") { S.phase = "move"; clearSel(); S.msg = "転戦(1回だけ。取消可): 自分の領域 → 隣の自分の領域"; }
        else if (S.phase === "move") { clearSel(); S.moveRec = null; S.phase = "cpu"; if (advance()) { refresh(); runUntilHuman(); } else refresh(); return; }
        refresh();
    }

    // ----------------------------------------------------------------------
    // 7. Babylon.js シーン
    // ----------------------------------------------------------------------
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.06, 0.09, 0.16, 1);
    const camera = new BABYLON.ArcRotateCamera("cam", -Math.PI / 2, 0.001, 40, BABYLON.Vector3.Zero(), scene);
    camera.attachControl(canvas, true); camera.lowerBetaLimit = 0.001; camera.upperBetaLimit = 0.9; camera.wheelDeltaPercentage = 0.04; camera.panningSensibility = 90; camera.minZ = 0.05;
    new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), scene);

    const G = BABYLON.GUI; const ui = G.AdvancedDynamicTexture.CreateFullscreenUI("ui", true, scene);
    const HA = G.Control, hL = HA.HORIZONTAL_ALIGNMENT_LEFT, hR = HA.HORIZONTAL_ALIGNMENT_RIGHT, hC = HA.HORIZONTAL_ALIGNMENT_CENTER, vT = HA.VERTICAL_ALIGNMENT_TOP, vB = HA.VERTICAL_ALIGNMENT_BOTTOM, vC = HA.VERTICAL_ALIGNMENT_CENTER;
    function text(txt, size, color, w, h, ha, va) { const t = new G.TextBlock(); t.text = txt; t.fontSize = size; t.color = color || "white"; t.outlineWidth = 3; t.outlineColor = "black"; if (w) t.width = w; if (h) t.height = h; t.horizontalAlignment = ha; t.verticalAlignment = va; t.isHitTestVisible = false; return t; }
    function makeButton(label, w, fn, bg, h) { const b = G.Button.CreateSimpleButton("btn_" + label, label); b.width = w; b.height = h || "42px"; b.color = "white"; b.background = bg || "#1e3a8a"; b.cornerRadius = 8; b.thickness = 1; b.fontSize = 17; b.paddingLeft = "3px"; b.paddingRight = "3px"; b.isPointerBlocker = true; b.onPointerUpObservable.add(fn); return b; }
    const setEn = (b, on) => { b.isEnabled = on; b.alpha = on ? 1 : 0.4; };

    // --- HUD ---
    const hud = [];
    const infoText = text("", 20, "white", "720px", "80px", hL, vT); infoText.textHorizontalAlignment = hL; infoText.textVerticalAlignment = vT; infoText.left = "12px"; infoText.top = "10px"; infoText.textWrapping = true; ui.addControl(infoText); hud.push(infoText);
    const hoverText = text("", 16, "#fde68a", "720px", "26px", hL, vT); hoverText.textHorizontalAlignment = hL; hoverText.left = "12px"; hoverText.top = "92px"; ui.addControl(hoverText); hud.push(hoverText);
    const boardPanel = new G.StackPanel(); boardPanel.width = "360px"; boardPanel.height = "260px"; boardPanel.horizontalAlignment = hR; boardPanel.verticalAlignment = vT; boardPanel.left = "-12px"; boardPanel.top = "10px"; ui.addControl(boardPanel); hud.push(boardPanel);
    const boardLines = range(0, 8).map(() => { const t = text("", 17, "white", "360px", "26px", hR, vT); t.textHorizontalAlignment = hR; boardPanel.addControl(t); return t; });
    const logText = text("", 15, "#e2e8f0", "620px", "150px", hL, vB); logText.textHorizontalAlignment = hL; logText.textVerticalAlignment = vB; logText.left = "12px"; logText.top = "-76px"; logText.textWrapping = true; ui.addControl(logText); hud.push(logText);
    const resultText = text("", 26, "#fde68a", "900px", "380px", hC, vC); resultText.lineSpacing = "6px"; resultText.textWrapping = true; ui.addControl(resultText); hud.push(resultText);
    const bar = new G.StackPanel(); bar.isVertical = false; bar.height = "54px"; bar.width = "1180px"; bar.horizontalAlignment = hC; bar.verticalAlignment = vB; bar.top = "-10px"; ui.addControl(bar); hud.push(bar);
    const btnAuto = makeButton("おまかせ", "110px", () => autoReinforce()), btnUndoAll = makeButton("全取消", "90px", () => cancelPending(), "#475569");
    const btnMinus = makeButton("−", "50px", () => changeN(-1)), lblN = text("", 18, "white", "250px", "44px", hC, vC), btnPlus = makeButton("+", "50px", () => changeN(1));
    const btnAct = makeButton("攻撃!", "120px", () => execute(), "#b91c1c"), btnCancel = makeButton("キャンセル", "120px", () => cancelSel(), "#475569"), btnUndoMove = makeButton("移動を取り消す", "170px", () => undoMove(), "#475569");
    const btnSweep = makeButton("掃討を終了", "130px", () => endSweep(), "#7c2d12"), btnNext = makeButton("攻撃へ", "170px", () => nextPhase(), "#047857");
    [btnAuto, btnUndoAll, btnMinus, lblN, btnPlus, btnAct, btnCancel, btnUndoMove, btnSweep, btnNext].forEach((c) => bar.addControl(c));
    // 右側の表示設定パネル: ノードの大きさ / ブロック表示 / 色 / 旗 / メニュー
    const side = new G.StackPanel(); side.width = "128px"; side.height = "300px"; side.horizontalAlignment = hR; side.verticalAlignment = vT; side.left = "-12px"; side.top = "280px"; ui.addControl(side); hud.push(side);
    let menuConfirmTimer = 0;
    const btnNodeMinus = makeButton("ノード −", "120px", () => changeNodeScale(1 / 1.25), "#334155", "34px"), btnNodePlus = makeButton("ノード +", "120px", () => changeNodeScale(1.25), "#334155", "34px");
    const btnBlocks = makeButton("ブロック", "120px", () => toggleBlocks(), "#334155", "34px"), btnColor = makeButton("色", "120px", () => cyclePlayerColor(), "#334155", "34px"), btnFlag = makeButton("旗", "120px", () => cyclePlayerFlag(), "#334155", "34px");
    const btnMenu = makeButton("メニュー", "120px", () => { if (S.over) { showMenu(); return; } if (btnMenu.textBlock.text === "メニュー") { btnMenu.textBlock.text = "中断する?"; clearTimeout(menuConfirmTimer); menuConfirmTimer = setTimeout(() => { btnMenu.textBlock.text = "メニュー"; }, 3000); } else { clearTimeout(menuConfirmTimer); btnMenu.textBlock.text = "メニュー"; S.over = true; showMenu(); } }, "#7c2d12", "34px");
    [btnNodeMinus, btnNodePlus, btnBlocks, btnColor, btnFlag, btnMenu].forEach((c) => side.addControl(c));

    // --- 選択画面 ---
    const MENU = { stage: CONFIG.STAGE, topo: CONFIG.RANDOM_TOPOLOGY, com: CONFIG.COM_COUNT, diff: CONFIG.DIFFICULTY, len: CONFIG.GAME_LENGTH, confirm: "" };
    const menuRoot = new G.Rectangle(); menuRoot.width = "800px"; menuRoot.height = "700px"; menuRoot.background = "rgba(8,12,24,0.95)"; menuRoot.color = "#64748b"; menuRoot.cornerRadius = 14; menuRoot.thickness = 2; ui.addControl(menuRoot);
    const menuStack = new G.StackPanel(); menuStack.width = "770px"; menuStack.verticalAlignment = vT; menuStack.top = "12px"; menuRoot.addControl(menuStack);
    const menuTitle = text("都道府県ドミニオン", 34, "#fde68a", "770px", "56px", hC, vT); menuStack.addControl(menuTitle);
    const menuBtns = [];
    function menuRow(label, items, getter, setter) {
        const row = new G.StackPanel(); row.isVertical = false; row.height = "52px"; row.width = "770px"; menuStack.addControl(row);
        const lb = text(label, 20, "#cbd5e1", "130px", "44px", hL, vC); lb.textHorizontalAlignment = hL; row.addControl(lb);
        const btns = items.map(([text_, val]) => { const b = makeButton(text_, "150px", () => { setter(val); refreshMenu(); }, "#334155"); row.addControl(b); return { b, val }; });
        menuBtns.push({ btns, getter, row }); return row;
    }
    menuRow("ステージ", [["都道府県(47)", "prefecture"], ["都市圏(200)", "metro"], ["市区(959)", "municipal"], ["ランダム(100)", "random"]], () => MENU.stage, (v) => { MENU.stage = v; });
    const topoRow = menuRow("ランダムの方式", [["自動", "any"], ["クラウド状", "cloud"], ["ドーナツ状", "donut"], ["放射状", "radial"]], () => MENU.topo, (v) => { MENU.topo = v; });
    const comRow = new G.StackPanel(); comRow.isVertical = false; comRow.height = "52px"; comRow.width = "770px"; menuStack.addControl(comRow);
    const comLabel = text("CPU の数", 20, "#cbd5e1", "130px", "44px", hL, vC); comLabel.textHorizontalAlignment = hL; comRow.addControl(comLabel);
    const comMinus = makeButton("−", "50px", () => { const cur = MENU.com || autoCom(MENU.stage); MENU.com = Math.max(1, cur - 1); refreshMenu(); }, "#334155"), comVal = text("", 20, "white", "260px", "44px", hC, vC), comPlus = makeButton("+", "50px", () => { const cur = MENU.com || autoCom(MENU.stage); MENU.com = Math.min(15, cur + 1); refreshMenu(); }, "#334155"), comAuto = makeButton("自動", "100px", () => { MENU.com = 0; refreshMenu(); }, "#334155");
    [comMinus, comVal, comPlus, comAuto].forEach((c) => comRow.addControl(c));
    menuRow("CPU 難度", [["とっても簡単", "veryeasy"], ["簡単", "easy"], ["普通", "normal"]], () => MENU.diff, (v) => { MENU.diff = v; });
    menuRow("ゲーム長", [["スコア戦(12)", "score"], ["制覇戦(40)", "conquest"]], () => MENU.len, (v) => { MENU.len = v; });
    const rewardText = text("", 18, "#e2e8f0", "770px", "150px", hL, vT); rewardText.textHorizontalAlignment = hL; rewardText.textVerticalAlignment = vT; rewardText.textWrapping = true; rewardText.lineSpacing = "4px"; menuStack.addControl(rewardText);
    const startRow = new G.StackPanel(); startRow.isVertical = false; startRow.height = "56px"; startRow.width = "770px"; menuStack.addControl(startRow);
    const btnStart = makeButton("ゲーム開始", "250px", () => startFromMenu(), "#047857", "48px");
    const btnResetMode = makeButton("このモードの強化をリセット", "250px", () => confirmReset("mode"), "#7c2d12", "48px"), btnResetAll = makeButton("すべての強化をリセット", "250px", () => confirmReset("all"), "#7f1d1d", "48px");
    [btnStart, btnResetMode, btnResetAll].forEach((c) => startRow.addControl(c));
    const menuNote = text("", 15, "#94a3b8", "770px", "60px", hL, vT); menuNote.textHorizontalAlignment = hL; menuNote.textWrapping = true; menuStack.addControl(menuNote);
    let resetTimer = 0;
    const modeKey = () => Store.key(MENU.stage, MENU.diff, MENU.len);
    function confirmReset(kind) {
        if (MENU.confirm === kind) { clearTimeout(resetTimer); MENU.confirm = ""; if (kind === "mode") Store.resetMode(modeKey()); else Store.resetAll(); menuNote.text = kind === "mode" ? "このモードの強化をリセットしました" : "すべてのモードの強化をリセットしました"; }
        else { MENU.confirm = kind; clearTimeout(resetTimer); resetTimer = setTimeout(() => { MENU.confirm = ""; refreshMenu(); }, 4000); }
        refreshMenu();
    }
    function refreshMenu() {
        for (const m of menuBtns) for (const { b, val } of m.btns) b.background = m.getter() === val ? "#2563eb" : "#334155";
        topoRow.isVisible = MENU.stage === "random";
        comVal.text = MENU.com ? `${MENU.com} 体` : `自動(${autoCom(MENU.stage)} 体)`;
        const rec = Store.mode(modeKey());
        rewardText.text = `このモードの強化(RPG要素)\n あなた: 増援の基本値 +${Math.min(CONFIG.PLAYER_REINFORCE_CAP, rec.reinforceBonus)}(上限 ${CONFIG.PLAYER_REINFORCE_CAP}) / 連続行動制限 +${Math.min(CONFIG.PLAYER_CHAIN_CAP, rec.chainBonus)}(上限 ${CONFIG.PLAYER_CHAIN_CAP})\n CPU: 補正点 +${Math.min(CONFIG.COM_BONUS_CAP, rec.comBonus)}(上限 ${CONFIG.COM_BONUS_CAP}) / 激おこ: ${rec.angry ? "次のゲームで発動" : "なし"}\n 全域制覇 ${rec.fullClears} 回 / 完全試合 ${rec.perfects} 回 / ゲーム ${rec.games} 回`;
        btnResetMode.textBlock.text = MENU.confirm === "mode" ? "もう一度押すと確定" : "このモードの強化をリセット"; btnResetAll.textBlock.text = MENU.confirm === "all" ? "もう一度押すと確定" : "すべての強化をリセット";
        menuNote.text = menuNote.text && !/^(このモード|すべて)/.test(menuNote.text) ? menuNote.text : (menuNote.text || (Store.persistent ? "強化と表示設定はブラウザに保存されます。" : "※ このブラウザでは保存できないため、強化はこのセッションの間だけ有効です。"));
    }
    function showMenu() {
        S.over = true; clearTimeout(menuConfirmTimer); btnMenu.textBlock.text = "メニュー"; disposeWorld(); S = { phase: "menu", over: false, running: false, log: [], targets: new Set(), hover: -1, order: [], alive: [] };
        menuNote.text = ""; refreshMenu(); updateHud();
    }
    function startFromMenu() { RUN = { stage: MENU.stage, topo: MENU.topo, com: MENU.com, diff: MENU.diff, len: MENU.len }; startGame().catch((e) => { console.error(e); menuRoot.isVisible = true; menuNote.text = "開始に失敗しました: " + e.message; }); }
    async function startGame() {
        S = { phase: "loading", over: false, running: false, log: [], targets: new Set(), hover: -1, order: [], alive: [] }; updateHud();
        disposeWorld(); await loadStage(); await buildWorld(); newGame();
        if (isHuman(S.order[S.oi])) { beginHumanTurn(); refresh(); } else { refresh(); runUntilHuman(); }
    }

    // --- 色・旗・表示設定 ---
    const PALETTE = ["#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#a855f7", "#14b8a6", "#ec4899", "#84cc16", "#f97316", "#06b6d4", "#eab308", "#8b5cf6", "#f43f5e", "#10b981", "#94a3b8", "#d946ef"];
    const toRgb = (hex) => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
    const colorOf = (p) => (p < 0 ? [0.1, 0.1, 0.1] : toRgb(PALETTE[S.colorOf[p]]));
    function cyclePlayerColor() { if (!S.colorOf || !S.colorOf.length) return; const cur = S.colorOf[0]; const nxt = (cur + 1) % PALETTE.length; const other = S.colorOf.indexOf(nxt); if (other > 0) S.colorOf[other] = cur; S.colorOf[0] = nxt; Store.data.ui.color = nxt; Store.save(); makeVariants(); refresh(); }
    function cyclePlayerFlag() { if (!S.flagOf || !S.flagOf.length) return; const n = flagNames().length; let nxt = (S.flagOf[0] + 1) % n; for (let k = 0; k < n && S.flagOf.indexOf(nxt, 1) > 0; k++) nxt = (nxt + 1) % n; S.flagOf[0] = nxt; Store.data.ui.flag = nxt; Store.save(); S.msg = "旗: " + flagNames()[nxt]; refresh(); }
    function changeNodeScale(f) { Store.data.ui.nodeScale = Math.max(0.4, Math.min(3, Store.data.ui.nodeScale * f)); Store.save(); refresh(); }
    function toggleBlocks() { Store.data.ui.blocksOn = !Store.data.ui.blocksOn; Store.save(); if (V.blockMesh) V.blockMesh.setEnabled(Store.data.ui.blocksOn); updateHud(); }

    // --- 描画オブジェクト ---
    const V = { objs: [], tokMgr: null, flagMgr: null, flagCanvas: null, sprites: [], flags: [], lineHi: null, hiKey: "", variants: [], blockMesh: null };
    const hslToRgb = (h, s, l) => { const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l); const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return [f(0), f(8), f(4)]; };
    function makeVariants() { // 所有者(中立=0) × 状態 (0 通常 / 1 選択 / 2 攻撃先 / 3 移動先 / 4 ホバー)
        V.variants = []; V.variants[0] = [0, 1, 2, 3, 4].map(() => new BABYLON.Color4(1, 1, 1, 1));
        for (let p = 0; p < NP; p++) { const c = colorOf(p); const mix = (t, k) => new BABYLON.Color4(c[0] + (t[0] - c[0]) * k, c[1] + (t[1] - c[1]) * k, c[2] + (t[2] - c[2]) * k, 1); V.variants[p + 1] = [new BABYLON.Color4(c[0], c[1], c[2], 1), mix([1, 1, 1], 0.7), mix([1, 0.25, 0.2], 0.55), mix([0.4, 1, 0.5], 0.55), mix([1, 1, 1], 0.3)]; }
    }
    function tokenAtlasUrl() { // 3種: 所有者(白い円盤+黒数字。色を掛ける) / 中立(黒い円盤+白数字) / 中立の攻撃先(赤い縁)
        const cv = document.createElement("canvas"); cv.width = 512; cv.height = 768; const g = cv.getContext("2d"); g.clearRect(0, 0, 512, 768); g.textAlign = "center"; g.textBaseline = "middle";
        for (let row = 0; row < 3; row++) for (let i = 0; i < 32; i++) { const cx = (i % 8) * 64 + 32, cy = (row * 4 + Math.floor(i / 8)) * 64 + 32; g.beginPath(); g.arc(cx, cy, 29, 0, 7); g.fillStyle = row === 0 ? "#fff" : "#000"; g.fill(); g.lineWidth = 4; g.strokeStyle = row === 2 ? "#ff3b30" : row === 1 ? "#475569" : "#0b1220"; g.stroke(); g.fillStyle = row === 0 ? "#0b1220" : "#fff"; g.font = (i > 9 ? "bold 32px" : "bold 38px") + " sans-serif"; g.fillText(String(i), cx, cy + 2); }
        return cv.toDataURL("image/png");
    }
    function disposeWorld() {
        for (const o of V.objs) { try { o.dispose(); } catch (e) { /* 既に破棄済み */ } } V.objs = []; V.sprites = []; V.flags = []; V.tokMgr = null; V.flagMgr = null; V.lineHi = null; V.hiKey = ""; V.blockMesh = null;
    }
    const track = (o) => { V.objs.push(o); return o; };
    const blockColor = (b) => hslToRgb(((b * 137.508) % 360 + 360) % 360, 0.5, 0.3);
    async function getEarcut() { let ec = typeof earcut !== "undefined" ? earcut : null; if (!ec) { await BABYLON.Tools.LoadScriptAsync(CONFIG.EARCUT_URL); ec = window.earcut; } return ec; }
    function polyMeshes(ec, colorOfRing) { // 日本の背景ポリゴン(頂点色つき)
        const parts = []; DATA.display.forEach((enc, k) => { let x = 0, y = 0; const pts = []; for (let i = 0; i < enc.length; i += 2) { x += enc[i]; y += enc[i + 1]; pts.push(new BABYLON.Vector2(x / 100, y / 100)); } if (pts.length < 3) return;
            try { const m = new BABYLON.PolygonMeshBuilder("poly", pts, scene, ec).build(); const nv = m.getTotalVertices(); const c = colorOfRing(k); const col = []; for (let i = 0; i < nv; i++) col.push(c[0], c[1], c[2], 1); m.setVerticesData(BABYLON.VertexBuffer.ColorKind, col); parts.push(m); } catch (e) { /* 退化したリングは飛ばす */ } });
        return parts.length ? BABYLON.Mesh.MergeMeshes(parts, true, true) : null;
    }
    function voronoiMesh(rc) { // ボロノイ図(各セルを、ノードから一定の距離内に切り詰める)。色はブロック
        const P = ST.x.map((x, i) => [x, ST.y[i]]); const E = delaunayEdgeSet(P, delaunayTriangles(P)); const cells = voronoiCells(P, E, rc, 10);
        const pos = [], idx = [], col = []; cells.forEach((poly, i) => { if (poly.length < 3) return; const c = blockColor(ST.block[i]); const base = pos.length / 3; for (const q of poly) { pos.push(q[0], 0, q[1]); col.push(c[0], c[1], c[2], 1); } for (let k = 1; k < poly.length - 1; k++) idx.push(base, base + k, base + k + 1); });
        const m = new BABYLON.Mesh("voronoi", scene); const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = idx; vd.colors = col; vd.applyToMesh(m); return m;
    }
    async function buildWorld() {
        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9; for (let i = 0; i < ST.N; i++) { minX = Math.min(minX, ST.x[i]); maxX = Math.max(maxX, ST.x[i]); minY = Math.min(minY, ST.y[i]); maxY = Math.max(maxY, ST.y[i]); }
        const mapMat = track(new BABYLON.StandardMaterial("mapMat", scene)); mapMat.disableLighting = true; mapMat.backFaceCulling = false; mapMat.diffuseColor = BABYLON.Color3.Black(); mapMat.specularColor = BABYLON.Color3.Black(); mapMat.emissiveColor = new BABYLON.Color3(1, 1, 1);
        // 背景の地図とブロック表示 (日本=地図側で色分け / 市区・ランダム=ボロノイ図)
        if (DATA && ST.kind !== "random" && CONFIG.SHOW_MAP) { try {
            const ec = await getEarcut();
            // block表示OFF時の日本地図
            const base = polyMeshes(ec, () => [0.13, 0.17, 0.25]);
            const sx = 1.06, sz = 1.09;
            if (base) {
                base.material = mapMat; base.isPickable = false; base.position.y = -0.05; track(base);
                if (ST.kind === "metro") {
                    base.scaling = new BABYLON.Vector3(sx, 1, sz);
                }
            }
            if (ST.kind === "prefecture" || ST.kind === "metro") {
                const blockOfPref = new Map();
                if (ST.kind === "prefecture") ST.names.forEach((nm, i) => blockOfPref.set(nm, ST.block[i]));
                else ST.blockNames.forEach((nm, b) => blockOfPref.set(nm, b));
                // block表示ON時の日本地図
                const bm = polyMeshes(ec, (k) => {
                    const b = blockOfPref.get(DATA.displayPref[k]);
                    return b == null ? [0.13, 0.17, 0.25] : blockColor(b);
                });
                if (bm) {
                    bm.material = mapMat; bm.isPickable = false; bm.position.y = -0.03; V.blockMesh = track(bm);
                    if (ST.kind === "metro") {
                        bm.scaling = new BABYLON.Vector3(sx, 1, sz);
                    }
                }
            }
        } catch (e) { console.warn("背景の地図を描けませんでした:", e);}
        }
        if (!V.blockMesh && (ST.kind === "municipal" || ST.kind === "random")) {
            const P = ST.x.map((x, i) => [x, ST.y[i]]);
            const del = delaunayEdgeSet(P, delaunayTriangles(P));
            const nn = P.map(() => 1e9);
            for (const k of del) {
                const [a, b] = k.split("-").map(Number);
                const d = Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
                nn[a] = Math.min(nn[a], d); nn[b] = Math.min(nn[b], d);
            }
            nn.sort((a, b) => a - b); const vm = voronoiMesh(nn[Math.floor(nn.length / 2)] * 1.5);
            vm.material = mapMat; vm.isPickable = false; vm.position.y = -0.03; V.blockMesh = track(vm);
        }
        if (V.blockMesh) V.blockMesh.setEnabled(Store.data.ui.blocksOn);
        // エッジ(隣接): 陸=実線 / 追加リンク(橋・トンネル・航路)=点線
        const solid = [], dashed = []; for (const [a, b, k] of ST.edges) { const seg = [new BABYLON.Vector3(ST.x[a], 0.02, ST.y[a]), new BABYLON.Vector3(ST.x[b], 0.02, ST.y[b])]; (k ? dashed : solid).push(seg); }
        if (solid.length) { const ls = track(BABYLON.MeshBuilder.CreateLineSystem("edges", { lines: solid }, scene)); ls.color = new BABYLON.Color3(0.62, 0.72, 0.9); ls.alpha = 0.7; ls.isPickable = false; }
        for (const seg of dashed) { const d = track(BABYLON.MeshBuilder.CreateDashedLines("link", { points: seg, dashSize: 1, gapSize: 1, dashNb: Math.max(6, Math.round(BABYLON.Vector3.Distance(seg[0], seg[1]) / Math.max(0.05, ST.tokenSize * 0.8))) }, scene)); d.color = new BABYLON.Color3(1, 0.9, 0.5); d.isPickable = false; }
        // トークン(スプライト) と 旗(スプライト)
        V.tokMgr = track(new BABYLON.SpriteManager("tokens", tokenAtlasUrl(), ST.N, { width: 64, height: 64 }, scene)); V.tokMgr.isPickable = true; V.tokMgr.renderingGroupId = 2;
        V.flagCanvas = flagAtlasCanvas(); V.flagMgr = track(new BABYLON.SpriteManager("flags", V.flagCanvas.toDataURL(), ST.N, { width: 64, height: 64 }, scene)); V.flagMgr.isPickable = false; V.flagMgr.renderingGroupId = 3;
        for (let i = 0; i < ST.N; i++) {
            const s = new BABYLON.Sprite("t" + i, V.tokMgr); s.position = new BABYLON.Vector3(ST.x[i], 0.2, ST.y[i]); s.size = ST.tokenSize; s.isPickable = true; s.metadata = i; V.sprites.push(s);
            const f = new BABYLON.Sprite("f" + i, V.flagMgr); f.position = new BABYLON.Vector3(ST.x[i], 0.3, ST.y[i]); f.size = ST.tokenSize * 0.7; f.isPickable = false; f.isVisible = false; V.flags.push(f);
        }
        CONFIG.FLAG_URLS.slice(0, 17).forEach((fl, i) => loadCustomFlag(V.flagCanvas, i, fl.url, () => { if (V.flagMgr) V.flagMgr.texture = new BABYLON.Texture(V.flagCanvas.toDataURL(), scene, true, false); }));
        const w = maxX - minX + ST.tokenSize * 2, h = maxY - minY + ST.tokenSize * 2; const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
        camera.setTarget(new BABYLON.Vector3((minX + maxX) / 2, 0, (minY + maxY) / 2)); camera.radius = Math.max(h, w / aspect) / 0.82 * 1.05; camera.upperRadiusLimit = camera.radius * 1.6; camera.lowerRadiusLimit = Math.max(1, ST.tokenSize * 4);
    }
    function drawHighlightEdges() {
        const key = S.sel + ":" + S.phase + ":" + S.targets.size; if (key === V.hiKey) return; V.hiKey = key; if (V.lineHi) { V.lineHi.dispose(); V.lineHi = null; }
        if (S.sel < 0 || !S.targets.size) return; const lines = [], cols = []; const c = S.phase === "move" ? new BABYLON.Color4(0.4, 1, 0.5, 1) : new BABYLON.Color4(1, 0.35, 0.3, 1);
        for (const t of S.targets) { lines.push([new BABYLON.Vector3(ST.x[S.sel], 0.15, ST.y[S.sel]), new BABYLON.Vector3(ST.x[t], 0.15, ST.y[t])]); cols.push([c, c]); }
        V.lineHi = BABYLON.MeshBuilder.CreateLineSystem("hi", { lines, colors: cols }, scene); V.lineHi.isPickable = false;
    }
    function refresh() {
        if (S.phase === "menu" || S.phase === "loading" || !V.sprites.length || !ST) { updateHud(); return; }
        const sc = Store.data.ui.nodeScale; const ts = ST.tokenSize * sc;
        for (let i = 0; i < ST.N; i++) {
            const sp = V.sprites[i], fl = V.flags[i], o = S.owner[i]; const st = i === S.sel ? 1 : S.targets.has(i) ? (S.phase === "move" ? 3 : 2) : i === S.hover ? 4 : 0;
            if (o < 0) { sp.cellIndex = (S.targets.has(i) && S.phase !== "move" ? 64 : 32) + Math.min(31, S.troops[i]); sp.color = V.variants[0][0]; } else { sp.cellIndex = Math.min(31, S.troops[i]); sp.color = V.variants[o + 1][st]; }
            sp.size = ts * (st === 1 ? 1.3 : st === 2 || st === 3 ? 1.12 : st === 4 ? 1.1 : 1);
            if (o >= 0) { fl.isVisible = true; fl.cellIndex = S.flagOf[o]; fl.color = V.variants[o + 1][0]; fl.size = ts * 0.75; fl.position.x = ST.x[i] + ts * 0.62; fl.position.z = ST.y[i] + ts * 0.62; } else fl.isVisible = false;
        }
        drawHighlightEdges(); updateHud();
    }
    function updateHud() {
        const inMenu = S.phase === "menu", loading = S.phase === "loading";
        menuRoot.isVisible = inMenu; hud.forEach((c) => { c.isVisible = !inMenu; });
        if (inMenu) return;
        if (loading || !ST) { infoText.text = "読み込み中…"; return; }
        const pn = { reinforce: "増援", attack: "攻撃", move: "転戦", cpu: "CPU", over: "終了" }[S.phase];
        infoText.text = `${ST.title}  ターン ${Math.min(S.turn, TURN_LIMIT)}/${TURN_LIMIT}  ${nameOf(S.cur)}の手番 [${pn}]\n${S.msg}`;
        if (S.hover >= 0) { const i = S.hover, o = S.owner[i]; hoverText.text = `${ST.names[i]}${ST.prefNames && ST.pref ? "(" + ST.prefNames[ST.pref[i]] + ")" : ""}  兵力${S.troops[i]}  ${o < 0 ? "中立" : nameOf(o)}  ブロック: ${ST.blockNames[ST.block[i]]}`; } else hoverText.text = "";
        const sc = scores(); const rank = rankAll(); const show = rank.slice(0, 8); if (!show.includes(0) && rank.includes(0)) show[7] = 0;
        boardLines.forEach((t, k) => { const p = show[k]; if (p == null) { t.text = ""; return; } const c = colorOf(p); t.color = `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`; t.text = S.alive[p] ? `${p === S.cur && !S.over ? "▶" : "  "}${nameOf(p)} ${sc.total[p]}点${sc.bonus[p] ? "(盤面" + sc.board[p] + "+補正" + sc.bonus[p] + ")" : ""} ${S.cnt[p]}領域` : `  ${nameOf(p)} (脱落)`; });
        logText.text = S.log.slice(-6).join("\n"); resultText.text = S.result;
        const human = isHuman(S.cur) && !S.over && !S.running; const rein = human && S.phase === "reinforce", att = human && S.phase === "attack", mov = human && S.phase === "move";
        const pair = (att || (mov && !S.moved)) && S.sel >= 0 && S.target >= 0;
        btnAuto.isVisible = btnUndoAll.isVisible = rein; btnMinus.isVisible = btnPlus.isVisible = lblN.isVisible = btnAct.isVisible = pair; btnCancel.isVisible = (att || mov) && S.sel >= 0; btnUndoMove.isVisible = mov && !!S.moveRec; btnSweep.isVisible = human && sweeping();
        if (pair) { const d = S.troops[S.target]; lblN.text = S.phase === "move" ? `移動 ${S.n}` : `投入 ${S.n}  勝率 ${(winProb(S.n, d) * 100).toFixed(0)}%  期待残存 ${expSurv(S.n, d).toFixed(1)}`; btnAct.textBlock.text = S.phase === "move" ? "移動" : "攻撃!"; }
        btnNext.isVisible = human || S.over; btnNext.textBlock.text = S.over ? "選択画面へ" : S.phase === "reinforce" ? "攻撃へ(確定)" : S.phase === "attack" ? "転戦へ" : "手番終了(確定)"; setEn(btnNext, S.over || S.phase !== "reinforce" || S.reinf === 0);
        setEn(btnUndoAll, rein && S.pend.some((v) => v > 0)); btnBlocks.textBlock.text = "ブロック " + (Store.data.ui.blocksOn ? "ON" : "OFF");
    }

    // --- ポインタ・キー操作 ---
    const pickRegion = () => { const r = scene.pickSprite(scene.pointerX, scene.pointerY, (s) => s.isPickable); return r && r.hit && r.pickedSprite ? r.pickedSprite.metadata : -1; };
    scene.onPointerObservable.add((info) => {
        if (S.phase === "menu" || S.phase === "loading") return;
        if (info.type === BABYLON.PointerEventTypes.POINTERMOVE) { const id = pickRegion(); if (id !== S.hover) { S.hover = id; refresh(); } }
        else if (info.type === BABYLON.PointerEventTypes.POINTERTAP) { const id = pickRegion(); const ev = info.event || {}; if (id >= 0) onRegionClick(id, !!ev.shiftKey, !!(ev.altKey || ev.ctrlKey)); else onBlankClick(); }
    });
    scene.onKeyboardObservable.add((kb) => { if (kb.type === BABYLON.KeyboardEventTypes.KEYDOWN && kb.event.key === "Escape") cancelSel(); });

    // --- 起動 ---
    refreshMenu(); updateHud();
    if (CONFIG.SKIP_MENU) startFromMenu();

    scene.metadata = { get state() { return S; }, get stage() { return ST; }, get run() { return RUN; },
        api: { cpuPickAttack, regionValue, click: onRegionClick, blank: onBlankClick, changeN, execute, nextPhase, cancelSel, cancelPending, autoReinforce, undoMove, endSweep, winProb, scores, rankAll, calcReinforce, runUntilHuman, applyRewards, gameOver,
               config: CONFIG, DIFFS, Store, MENU, menu: { show: showMenu, start: startFromMenu, refresh: refreshMenu, confirmReset }, ui: { nodeScale: changeNodeScale, blocks: toggleBlocks, color: cyclePlayerColor, flag: cyclePlayerFlag }, flagNames, CRESTS, PALETTE, loadCustomFlag, voronoiCells, delaunayTriangles, delaunayEdgeSet, gabrielOK, genRandomStage, checkGraph, V } };
    return scene;
};

// --------------------------------------------------
export var createScene = createScene_test_4304;
