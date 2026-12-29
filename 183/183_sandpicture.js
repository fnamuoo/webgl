// =============================================================
//  サンドピクチャー（Babylon.js Playground 用）
//  - Playground 右上のエンジン選択で「WebGPU」を選んでから実行してください
//  - 砂・液体・空気を格子セル（1セル=1粒）として WebGPU コンピュートで更新します
//    （2×2 ブロック単位の入れ替え＝Margolus 近傍のセル・オートマトン）
// =============================================================

const dbase2 = "./";
// const dbase2="https://raw.githubusercontent.com/fnamuoo/webgl/main/183/";

export var createScene = async function () {
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.075, 0.078, 0.09, 1);
    const cam = new BABYLON.ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 2, 3.1, BABYLON.Vector3.Zero(), scene);
    cam.attachControl(canvas, true);
    const ui = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("ui", true, scene);
    const FONT = "'Yu Gothic UI', Meiryo, 'Hiragino Sans', sans-serif";

    if (!engine.isWebGPU) {
        const t = new BABYLON.GUI.TextBlock("", "WebGPU エンジンで実行してください\n（Playground 右上のエンジン選択 → WebGPU）");
        t.color = "#e9e6df"; t.fontSize = 22; t.fontFamily = FONT; t.isHitTestVisible = false;
        ui.addControl(t);
        return scene;
    }

    // ---------------- 設定値 ----------------
    const S = {
        // --------------------
        // 反転
        //   auto; 自動で反転する、
        //   interval: 反転の時間、
        //   dur: 回転にかける時間、
        //   dirMode: 回し方  (alt:往復  same：同じ向き)
        auto: true, interval: 30*60, dur: 0.5, dirMode: "alt",
        //   flipOnDone: 落ち切ったら間隔を待たずに反転、
        //   doneMove: 動いた砂（1フレームあたり、砂全体に対する％）がこれ以下なら落ち切ったとみなす、
        //   doneWait: 落ち切ってから反転までの待ち時間[s]、showDiag: 落ち切り判定の詳細を表示
        flipOnDone: true, doneMove: 0.01, doneWait: 5, showDiag: true,
        //   refillAir: 反転の後の「調整しない」時間に、空気が「空気の量（開始時）」より少なければ開始時の量まで増やす
        refillAir: true,
        // --------------------
        // シミュレーション
        //   speed: 速さ(更新回数／フレーム , 
        //   airPasses: 空気の追加更新回数
        speed: 12, airPasses: 8,
        // fallA: 重い砂の沈む速さ、
        // fallB: 軽い砂の沈む速さ
        // repose: 砂山表面の崩れやすさ、
        // seg: ２種の砂の分かれやすさ: 山の縞模様を残しつつ軽い砂も広げたい場合は 0.5～0.6 に
//        fallA: 0.9, fallB: 0.35, repose: 0.55, seg: 0.6,
        fallA: 0.9, fallB: 0.15, repose: 0.95, seg: 0.6,
        // spreadA / spreadB: 落下中の横への広がり（1セル落ちるごとに横へずれる確率。重い砂／軽い砂）
        spreadA: 0.05, spreadB: 0.14,
        // slide: 斜面を滑る速さ
        slide: 0.8,
        // roll: 着地したばかり・転がっている途中の砂が斜面を転がる速さ（勢いの代わり。降り積もる所が急になりすぎないように）
        roll: 0.9,

        // tip: 穴から砂がこぼれる速さ
        // spont: 天井の砂が自然に崩れる頻度
        // film:  薄い空気の層を砂が破る速さ
        // thickLeak: 厚い空気の膜を砂がまれに突き抜ける確率
//        tip: 0.12, spont: 0.0006, film: 0.35,
        tip: 0.12, spont: 0.02, film: 0.80,
        thickLeak: 0.00005,

        // air: 気泡の上がる速さ
        // detach: 気泡のちぎれやすさ
        // level: 気泡の底の平らになりやすさ
        // airMode: 空気の量の調整  (auto, manual, off)
        // target: 目標の流れの太さ
        // band: 流れを数える範囲（層の下）
        // minAbove: 停止：層の上の砂が
        // wallEase: 砂の中の穴の壁の崩れやすさ
        air: 0.7, detach: 0.03, level: 0.95, airMode: "auto", target: 0.35, band: 0.20, minAbove: 15, wallEase: 0.4,

        // bgIndex: 背景のindex 
        // bgBright: 背景の明るさ
        // liqClear: 液体の透け具合
        // airClear: 空気の透け具合
        // ctlSpeed: 調整の速さ(空気の自動調整の速さ)
        // holdStart: 作り直し直後は調整しない[s]
        // holdFlip: 反転の後は調整しない[s]
        // airManual: 空気の量（手動）
        // refill: 砂が抜けた跡を液体で埋める
        // keep: 抜けた後も液体の穴を保つ
        bgIndex: 0, bgFit: "contain", bgBright: 0.9, liqClear: 0.8, airClear: 0.7, ctlSpeed: 1, holdStart: 45, holdFlip: 15, airManual: 3, refill: 0.95, keep: 0.95,

//        air: 0.7, detach: 0.03, level: 0.8, airMode: "auto", target: 6, band: 0.12, minAbove: 12, wallEase: 0.4, bgIndex: 0, bgBright: 0.8, liqClear: 0, airClear: 0, ctlSpeed: 1, holdStart: 5, holdFlip: 3, airManual: 3, refill: 0.8, keep: 0.7,

        // pal: 配色 ("mono", "emerald", "sea", "desert"
        // res: 解像度  (256, 512, 720, 1024)
        // sand: 砂の量
        // airAmt: 空気の量（開始時)
//        pal: "mono", res: 512, sand: 0.48, airAmt: 0.03
        pal: "mono", res: 512, sand: 0.41, airAmt: 0.07

    };
    const PAL = {
        mono:   { name: "モノクロ", A: "#17191e", B: "#f3f0e9", L: "#d9e1e5", Air: "#f6fafc", Rim: "#8d9aa2" },
        emerald:{ name: "エメラルド", A: "#0b3a34", B: "#3cc79c", L: "#e1f3ec", Air: "#f5fffb", Rim: "#86b8a8" },
        sea:    { name: "深海",     A: "#0c2a44", B: "#76c6df", L: "#dcedf3", Air: "#f4fbfe", Rim: "#86adbd" },
        desert: { name: "砂漠",     A: "#5f361b", B: "#e8c47e", L: "#f3eadb", Air: "#fffaf1", Rim: "#b39d78" }
    };
    const hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
    // 背景画像の候補。ここに { name, url } を足せば選択肢が増えます。
    // 読み込めるのは CORS で読み込みを許可している画像だけです（"textures/..." は Playground に置かれている画像）。
    // パネルの入力欄から URL を追加することもできます（その場合は実行し直すと消えます）。
    // const dbase2 = "./";
    const BACKGROUNDS = [
        { name: "なし", url: "" },
        { name: "雲", url: "textures/skybox_px.jpg" },
        { name: "水墨画", url: dbase2+"textures/霧深き渓谷の大瀑布.png" },
        { name: "クジラ", url: dbase2+"textures/星空を跳ねるザトウクジラ.png" },
        { name: "地球", url: dbase2+"textures/月面から望む青い地球と星空.png" },
        { name: "峡谷", url: dbase2+"textures/二つの惑星が見守る神秘の峡谷.png" },
    ];

    // ---------------- WGSL ----------------
    // セル u32: bit0-1 素材(0液体 1空気 2軽い砂 3重い砂) / bit2 動いている / bit3 液体の穴 / bit8-15 色の揺らぎ
    const COMMON = `
const AIR : u32 = 1u;
const MOVE : u32 = 4u;
const POCKET : u32 = 8u;   // 砂の下から上がってきた液体（空気が入り込まない液体の穴）
var<private> gW : i32;
var<private> gH : i32;
fn inb(p : vec2<i32>) -> bool { return p.x >= 0 && p.y >= 0 && p.x < gW && p.y < gH; }
fn idx(p : vec2<i32>) -> u32 { return u32(p.y * gW + p.x); }
`;
    const SIM = `
@group(0) @binding(0) var<storage, read_write> cells : array<u32>;
@group(0) @binding(1) var<storage, read> P : array<f32>;
@group(0) @binding(2) var<storage, read> PP : array<f32>;
// 集計用（描画パスと共用）。[6] に、このフレームで砂が動いた回数を足す
@group(0) @binding(3) var<storage, read_write> cnt : array<atomic<u32>, 8>;
${COMMON}
var<private> rs : u32;
fn hash(x : u32) -> u32 {
  let v = x * 747796405u + 2891336453u;
  let w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rnd() -> f32 { rs = hash(rs); return f32(rs >> 8u) / 16777216.0; }
fn dens(m : u32) -> u32 { if (m == 1u) { return 0u; } if (m == 0u) { return 1u; } return m; }
fn matAt(p : vec2<i32>) -> u32 { if (!inb(p)) { return 9u; } return cells[idx(p)] & 3u; }
fn solidAt(p : vec2<i32>) -> bool { let m = matAt(p); return m >= 2u; }
fn airCount(p : vec2<i32>, ex : vec2<i32>) -> u32 {
  var n = 0u;
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      let q = p + vec2<i32>(dx, dy);
      if ((dx == 0 && dy == 0) || all(q == ex)) { continue; }
      if (matAt(q) == AIR) { n++; }
    }
  }
  return n;
}
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid : vec3<u32>) {
  gW = i32(P[0]); gH = i32(P[1]);
  let par = i32(PP[1]);
  let airOnly = PP[2] > 0.5;
  // ずらしたパスでは左端・下端に「半分だけ板の外にはみ出したブロック」ができる。
  // 以前はそれを処理していなかったため、端の1列（1行）の粒が1つおきに動けず、壁ぎわに砂が浮いて残っていた。
  // 板の外のセルは「動かない壁」として扱い、はみ出したブロックも処理する。
  let x0 = i32(gid.x) * 2 - par;
  let y0 = i32(gid.y) * 2 - par;
  if (x0 >= gW || y0 >= gH) { return; }
  rs = hash((u32(x0) * 73856093u) ^ (u32(y0) * 19349663u) ^ hash(u32(P[4]) * 64u + u32(PP[0])));
  var pos : array<vec2<i32>, 4>;
  pos[0] = vec2<i32>(x0, y0); pos[1] = vec2<i32>(x0 + 1, y0);
  pos[2] = vec2<i32>(x0, y0 + 1); pos[3] = vec2<i32>(x0 + 1, y0 + 1);
  var c : array<u32, 4>;
  var mv = array<bool, 4>(false, false, false, false);
  var inside = array<bool, 4>(true, true, true, true);
  for (var i = 0; i < 4; i++) {
    inside[i] = inb(pos[i]);
    if (inside[i]) { c[i] = cells[idx(pos[i])]; } else { c[i] = 3u; mv[i] = true; }   // 板の外：動かない壁
  }
  var moved = 0u;
  let gd = vec2<i32>(i32(P[12]), i32(P[13]));   // 重力の向き（8方向に丸めたもの）
  let pp = vec2<i32>(i32(P[14]), i32(P[15]));   // 重力に垂直な向き
  for (var k = 0; k < 6; k++) {
    let b = 16 + k * 4;
    let u = u32(P[b]); let l = u32(P[b + 1]);   // u: 上側, l: 下側（重力方向で見て）
    let wS = P[b + 2]; let wF = P[b + 3];
    if (mv[u] || mv[l]) { continue; }
    let mu = c[u] & 3u; let ml = c[l] & 3u;
    // ---- 空気の横移動（気泡の底を水平に近づける） ----
    // 横向き（重力とほぼ垂直）の組で、空気が真上に上がれず、移り先の液体セルの真上が
    // 空気（＝気泡の底のくぼみ）なら、空気を横へ移す。深い所の空気が浅い所へ回り込む。
    // （真上が砂のすき間へは入れない：砂の山の中に空気がしみ込まないように）
    if (P[58 + k] < 0.35 && ((mu == AIR && ml == 0u) || (mu == 0u && ml == AIR))) {
      var ia = u; var iq = l;
      if (ml == AIR) { ia = l; iq = u; }
      // 傾いているときは、空気が下がる向きへは動かさない
      if (ia == u && P[58 + k] > 0.08) { continue; }
      let a = pos[ia]; let q = pos[iq];
      if ((c[iq] & POCKET) == 0u && matAt(a - gd) != 0u && matAt(q - gd) == AIR && rnd() < P[64]) {
        let t = c[u]; c[u] = c[l]; c[l] = t;
        mv[u] = true; mv[l] = true;
      }
      continue;
    }
    // ---- 砂の中に入り込んだ空気を膜へ戻す（すき間は液体が埋める） ----
    // 砂が薄い膜を抜けると、入れ替わりで空気が砂の中（上・左右とも砂のくぼみ）に入る。
    // その空気を真下の液体と入れ替えて膜側へ戻し、くぼみは液体にする。
    // するとくぼみの上の砂が「穴から砂がこぼれる速さ」で落ち続け、砂時計のような流れになる。
    if (mu == AIR && ml == 0u && P[58 + k] > 0.9) {
      let a = pos[u];
      let above = matAt(a - gd);
      if (above >= 2u && above != 9u && solidAt(a + pp) && solidAt(a - pp) && rnd() < P[67]) {
        let t = c[u]; c[u] = c[l] | POCKET; c[l] = t;
        mv[u] = true; mv[l] = true;
      }
      continue;
    }
    if (dens(mu) <= dens(ml)) { continue; }
    var p = 0.0;
    if (mu >= 2u) {
      // ---- 砂が液体／空気へ落ちる ----
      if (airOnly || ml >= 2u || wS <= 0.0) { continue; }
      // 自由落下中（動いていて真下が液体か空気）の粒は、斜めの組では動かさない。
      // 横への広がりは真下へ落ちるときに「広がり」の確率で斜め下へずらして扱う
      // （以前は真下に落ちそこねたときに斜めへ動いていたため、遅い軽い砂ほど広がっていた）
      let card = gd.x == 0 || gd.y == 0;
      let freeFall = (c[u] & MOVE) != 0u && card && matAt(pos[u] + gd) < 2u;
      if (wS < 0.999 && freeFall) { continue; }
      var w = wS;
      if (wS < 0.999) {
        w = w * select(P[57], P[56], mu == 3u);   // 斜めの滑り（種類で差をつける）
        // 上にも砂が載っている粒（砂の壁の中の粒）は滑りにくくする：ガラス面との摩擦で壁が立つ
        if (solidAt(pos[u] - gd)) { w = w * P[72]; }
      }
      var f = 1.0;
      if (ml == AIR) {
        // 空気は表面張力の膜として砂を支える。
        // 砂が空気の中にいる（上も空気）なら自由落下。
        // 液体側から来た砂は、膜が薄い所（空気のすぐ向こうが液体）だけを破って抜ける。
        // 膜が厚い所はごくまれに（P[77]。多いと空気が砂の中へ筋状に入り込む）、空気が砂に囲まれている所は抜けない（地層を乱さない）。
        if (matAt(pos[u] - gd) != AIR) {
          let beyond = matAt(pos[l] + gd);
          // 重力が上下左右のときは、膜を抜ける動きは「トンネル」パスで行う（空気を砂の中へ入れない）
          let cardinal = gd.x == 0 || gd.y == 0;
          if (beyond == 0u) { f = select(P[7], 0.0, cardinal); } else if (beyond == AIR) { f = P[77]; } else { f = 0.0; }
        }
      } else {
        // 液体へ落ちる：左右が砂なら（ガラスとの摩擦・アーチで）保持される
        // 真下へは「沈む速さ」、斜めへ滑るときは「斜面を滑る速さ」を使う
        // 動いている途中（着地直後・転がり中）の粒は「転がる速さ」で滑る：上から次々に積もっても頂上に溜まりにくい
        let slideBase = select(P[78], max(P[78], P[79]), (c[u] & MOVE) != 0u);
        let base = select(select(P[6], P[5], mu == 3u), slideBase, wS < 0.999);
        if ((c[u] & MOVE) == 0u) {
          let a = pos[u];
          if (solidAt(a + pp) && solidAt(a - pp)) {
            let d = pos[l];
            f = select(P[9], P[10], solidAt(d + pp) && solidAt(d - pp));
          }
        }
        f = f * base;
      }
      p = w * f;
    } else {
      // ---- 空気が液体の中を上がる（まとまりを保つ） ----
      if (wF <= 0.0) { continue; }
      // 砂のすぐ下で、横にも砂がある液体（砂の中の細い穴）へは空気は上がらない。
      // これがないと、砂が抜けた跡を液体で埋めても、すぐに空気が上がって打ち消してしまう。
      let du = pos[u];
      if ((c[u] & POCKET) != 0u) { continue; }
      if (solidAt(du - gd) && matAt(du - gd) != 9u && (solidAt(du + pp) || solidAt(du - pp))) { continue; }
      let nd = airCount(pos[u], pos[l]);
      let ns = airCount(pos[l], pos[u]);
      p = P[8] * wF * select(1.0, P[11], nd == 0u && ns > 0u);
    }
    if (rnd() < p) {
      var dst = l;
      // 自由落下で真下の液体へ落ちるとき、「広がり」の確率で同じ段の隣（斜め下）へずらす
      if (mu >= 2u && ml == 0u && wS >= 0.999 && (c[u] & MOVE) != 0u && (gd.x == 0 || gd.y == 0)) {
        let l2 = select(l ^ 2u, l ^ 1u, gd.y != 0);
        if (!mv[l2] && (c[l2] & 3u) == 0u && (c[l2] & POCKET) == 0u && rnd() < select(P[76], P[75], mu == 3u)) { dst = l2; }
      }
      let t = c[u]; c[u] = c[dst]; c[dst] = t;
      if ((c[dst] & 3u) >= 2u) { c[dst] = c[dst] | MOVE; moved++; }
      mv[u] = true; mv[dst] = true;
    }
  }
  // ---- 空気量の自動調整（空気だけのパスで、気泡の底を1セルずつ増減） ----
  if (airOnly && P[65] != 0.0) {
    for (var i = 0; i < 4; i++) {
      if (mv[i]) { continue; }
      let m = c[i] & 3u;
      if (P[65] < 0.0 && m == AIR && matAt(pos[i] + gd) == 0u && rnd() < P[66]) { c[i] = c[i] & 0xFF00u; }
      if (P[65] > 0.0 && m == 0u && matAt(pos[i] - gd) == AIR && rnd() < P[66]) { c[i] = (c[i] & 0xFF00u) | AIR; }
    }
  }
  for (var i = 0; i < 4; i++) {
    if (!inside[i]) { continue; }
    if (!mv[i] && (c[i] & MOVE) != 0u && solidAt(pos[i] + gd)) { c[i] = c[i] & ~MOVE; }
    // 液体の穴は、真上に砂がなくなったら（＝上の砂が抜け切ったら）少しずつ普通の液体に戻る
    if ((c[i] & POCKET) != 0u) {
      let am = matAt(pos[i] - gd);
      if ((c[i] & 3u) != 0u || ((am < 2u || am == 9u) && rnd() < P[68])) { c[i] = c[i] & ~POCKET; }
    }
    cells[idx(pos[i])] = c[i];
  }
  if (moved > 0u && P[69] > 0.5) { atomicAdd(&cnt[6], moved); }
}`;
    // ---- トンネル：砂｜空気(厚さ1～2)｜液体 の並びを 液体｜空気｜砂 に一度に入れ替える ----
    // 砂が薄い膜を抜け、跡は下から上がってきた液体が埋める（空気の膜はそのまま残る）。
    // 重力方向に4セルずつ区切った区間を1スレッドが担当するので、書き込みは衝突しない。
    const TUN = `
@group(0) @binding(0) var<storage, read_write> cells : array<u32>;
@group(0) @binding(1) var<storage, read> P : array<f32>;
@group(0) @binding(2) var<storage, read> PP : array<f32>;
${COMMON}
fn hash(x : u32) -> u32 {
  let v = x * 747796405u + 2891336453u;
  let w = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u;
  return (w >> 22u) ^ w;
}
fn matAt(p : vec2<i32>) -> u32 { if (!inb(p)) { return 9u; } return cells[idx(p)] & 3u; }
@group(0) @binding(3) var<storage, read_write> cnt : array<atomic<u32>, 8>;   // [6] 砂が動いた回数
@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) gid : vec3<u32>) {
  gW = i32(P[0]); gH = i32(P[1]);
  let gd = vec2<i32>(i32(P[12]), i32(P[13]));
  if (gd.x != 0 && gd.y != 0) { return; }
  let vertical = gd.x == 0;
  let lines = select(gH, gW, vertical);
  let len = select(gW, gH, vertical);
  let line = i32(gid.x);
  let s0 = i32(gid.y) * 4 + i32(PP[1]);
  if (line >= lines || s0 + 3 >= len) { return; }
  // 区間の4セルを、重力の上流側（o[0]）から下流側（o[3]）の順に並べる
  let a = select(vec2<i32>(s0, line), vec2<i32>(line, s0), vertical);
  let step = select(vec2<i32>(1, 0), vec2<i32>(0, 1), vertical);
  let down = dot(step, gd) > 0;
  var o : array<vec2<i32>, 4>;
  var m : array<u32, 4>;
  for (var i = 0; i < 4; i++) {
    let t = select(3 - i, i, down);
    o[i] = a + step * t;
    m[i] = cells[idx(o[i])];
  }
  for (var j = 0; j < 2; j++) {
    if ((m[j] & 3u) >= 2u && (m[j + 1] & 3u) == AIR) {
      var k = 0;
      if ((m[j + 2] & 3u) == 0u) { k = 1; }
      else if (j == 0 && (m[2] & 3u) == AIR && (m[3] & 3u) == 0u) { k = 2; }
      if (k > 0 && matAt(o[j] - gd) != AIR) {
        let r = f32(hash((u32(line) * 9781u) ^ (u32(s0) * 6271u) ^ hash(u32(P[4]) * 64u + u32(PP[0]))) >> 8u) / 16777216.0;
        if (r < P[7] * select(0.5, 1.0, k == 1)) {
          let liq = m[j + k + 1];
          cells[idx(o[j + k + 1])] = m[j] | MOVE;
          cells[idx(o[j])] = (liq & ~MOVE) | POCKET;
          if (P[69] > 0.5) { atomicAdd(&cnt[6], 1u); }
        }
      }
      break;
    }
  }
}`;
    const DRAW = `
@group(0) @binding(0) var<storage, read> cells : array<u32>;
@group(0) @binding(1) var<storage, read> P : array<f32>;
@group(0) @binding(2) var dest : texture_storage_2d<rgba8unorm, write>;
// 集計（累積値。数えるのは P[69]=1 のフレームだけ）:
// [0] 落下中の砂 [1] 空気 [2] 天井の砂 [3] 空気の高さの合計(1/4) [4] 空気層付近で落下中の砂 [5] 空気層より上の砂
@group(0) @binding(3) var<storage, read_write> cnt : array<atomic<u32>, 8>;
var<workgroup> wc : array<atomic<u32>, 6>;
${COMMON}
fn col(o : i32) -> vec3<f32> { return vec3<f32>(P[o], P[o + 1], P[o + 2]); }
fn matAt(p : vec2<i32>) -> u32 { if (!inb(p)) { return 9u; } return cells[idx(p)] & 3u; }
@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid : vec3<u32>, @builtin(local_invocation_index) li : u32) {
  gW = i32(P[0]); gH = i32(P[1]);
  if (li < 6u) { atomicStore(&wc[li], 0u); }
  workgroupBarrier();
  let p = vec2<i32>(gid.xy);
  if (inb(p)) { shade(p); }
  workgroupBarrier();
  if (li < 6u && P[69] > 0.5) { atomicAdd(&cnt[li], atomicLoad(&wc[li])); }
}
fn shade(p : vec2<i32>) {
  let gd = vec2<i32>(i32(P[12]), i32(P[13]));
  let pp = vec2<i32>(i32(P[14]), i32(P[15]));
  let v = cells[idx(p)];
  let m = v & 3u;
  let seed = f32((v >> 8u) & 255u) / 255.0 - 0.5;
  var out : vec3<f32>;
  var alpha = 1.0;
  if (P[69] > 0.5) {
    let h = f32(-(p.x * gd.x + p.y * gd.y));   // 重力と逆向きの高さ
    if (m >= 2u) {
      let below = matAt(p + gd);
      if (below < 2u) {
        // 落下中：動いていて、下が液体で、横の少なくとも一方が液体（砂山のすき間にいる粒は除く）
        let inFlight = (v & MOVE) != 0u && below == 0u && (matAt(p + pp) == 0u || matAt(p - pp) == 0u);
        if (inFlight) {
          atomicAdd(&wc[0], 1u);
          if (h > P[70] - P[71] && h < P[70] + 0.25 * P[71]) { atomicAdd(&wc[4], 1u); }
        } else { atomicAdd(&wc[2], 1u); }
      }
      if (h > P[70] + 2.0) { atomicAdd(&wc[5], 1u); }
    } else if (m == AIR) {
      atomicAdd(&wc[1], 1u);
      atomicAdd(&wc[3], u32(i32(h) + gW + gH) >> 2u);
    }
  }
  if (m >= 2u) {
    out = select(col(43), col(40), m == 3u) * (1.0 + seed * P[55]);
    var dd = array<vec2<i32>, 4>(vec2<i32>(1, 0), vec2<i32>(-1, 0), vec2<i32>(0, 1), vec2<i32>(0, -1));
    var open = 0u;
    for (var k = 0; k < 4; k++) { if (matAt(p + dd[k]) < 2u) { open++; } }
    out = out * (1.0 - 0.06 * f32(open));
  } else {
    var nAir = 0u;
    for (var dy = -1; dy <= 1; dy++) {
      for (var dx = -1; dx <= 1; dx++) { if (matAt(p + vec2<i32>(dx, dy)) == AIR) { nAir++; } }
    }
    let liq = col(46) * (0.94 + 0.06 * f32(p.y) / f32(gH)) * (1.0 + seed * 0.02);
    // 液体・空気は透けさせられる（縁の線は少し濃く残して、気泡の形が分かるようにする）
    if (m == AIR) {
      let inner = smoothstep(5.0, 9.0, f32(nAir));
      out = mix(col(52), col(49), inner);
      alpha = mix(1.0, P[74], inner);
    } else {
      out = select(liq, mix(liq, col(52), 0.55), nAir > 0u);
      alpha = select(P[73], mix(P[73], 1.0, 0.6), nAir > 0u);
    }
  }
  textureStore(dest, p, vec4<f32>(clamp(out, vec3<f32>(0.0), vec3<f32>(1.0)), alpha));
}`;

    // ---------------- 額（3D） ----------------
    cam.lowerRadiusLimit = 1.2; cam.upperRadiusLimit = 7; cam.wheelPrecision = 60; cam.minZ = 0.05;
    // 回転はさせず、ドラッグで平行移動（パン）、ホイールで拡大縮小
    cam.lowerBetaLimit = cam.upperBetaLimit = Math.PI / 2;
    cam.lowerAlphaLimit = cam.upperAlphaLimit = -Math.PI / 2;
    cam.panningSensibility = 900; cam.panningInertia = 0.6;
    // 左ボタンのドラッグをパンにする。Babylon.js 9 では入力の割り当て表（movement.input）で、
    // それより前の版では _panningMouseButton で切り替える
    try {
        const im = cam.movement && cam.movement.input;
        if (im && im.setInteractions) im.setInteractions("pointer", { button: 0 }, "pan");
        else cam._panningMouseButton = 0;
    } catch (e) { cam._panningMouseButton = 0; }
    cam.panningOriginTarget = BABYLON.Vector3.Zero(); cam.panningDistanceLimit = 2.5;
    const hemi = new BABYLON.HemisphericLight("h", new BABYLON.Vector3(0.2, 1, -0.6), scene); hemi.intensity = 0.55;
    const key = new BABYLON.DirectionalLight("d", new BABYLON.Vector3(0.4, -0.6, 1), scene); key.intensity = 0.7;
    const pivot = new BABYLON.TransformNode("pivot", scene);
    const BW = 1, BH = 2, FT = 0.065, FD = 0.09;
    const board = BABYLON.MeshBuilder.CreatePlane("board", { width: BW, height: BH }, scene);
    board.parent = pivot;
    const bmat = new BABYLON.StandardMaterial("bm", scene);
    bmat.disableLighting = true; bmat.specularColor = BABYLON.Color3.Black();
    board.material = bmat;
    const wood = new BABYLON.StandardMaterial("wood", scene);
    wood.diffuseColor = BABYLON.Color3.FromHexString("#2b2019");
    wood.specularColor = new BABYLON.Color3(0.25, 0.22, 0.2); wood.specularPower = 40;
    // 液体・空気を透けさせるときは、板の裏板を隠して背景が見えるようにする
    let back = null;
    function applyClear() {
        const clear = S.liqClear > 0 || S.airClear > 0;
        bmat.opacityTexture = clear ? tex : null;
        if (back) back.isVisible = !clear;
    }
    back = BABYLON.MeshBuilder.CreateBox("back", { width: BW + 2 * FT, height: BH + 2 * FT, depth: 0.02 }, scene);
    back.position.z = 0.03; back.parent = pivot; back.material = wood;
    for (const [w, h, x, y] of [[BW + 2 * FT, FT, 0, (BH + FT) / 2], [BW + 2 * FT, FT, 0, -(BH + FT) / 2], [FT, BH, (BW + FT) / 2, 0], [FT, BH, -(BW + FT) / 2, 0]]) {
        const f = BABYLON.MeshBuilder.CreateBox("frame", { width: w, height: h, depth: FD }, scene);
        f.position.set(x, y, -0.005); f.material = wood; f.parent = pivot;
    }
    // ガラスの映り込み
    const gdt = new BABYLON.DynamicTexture("gdt", { width: 256, height: 512 }, scene, true);
    {
        const g = gdt.getContext(); g.clearRect(0, 0, 256, 512);
        const band = (x0, w, a) => {
            const gr = g.createLinearGradient(x0, 0, x0 + w, 0);
            gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, "rgba(255,255,255,0)");
            g.save(); g.translate(128, 256); g.rotate(-0.5); g.translate(-128, -256); g.fillStyle = gr; g.fillRect(x0, -300, w, 1100); g.restore();
        };
        band(40, 70, 0.10); band(130, 22, 0.07); band(200, 40, 0.04);
        gdt.hasAlpha = true; gdt.update();
    }
    const glass = BABYLON.MeshBuilder.CreatePlane("glass", { width: BW, height: BH }, scene);
    glass.position.z = -0.012; glass.parent = pivot;
    const gm = new BABYLON.StandardMaterial("gm", scene);
    gm.disableLighting = true; gm.emissiveTexture = gdt; gm.opacityTexture = gdt; gm.specularColor = BABYLON.Color3.Black();
    glass.material = gm;

    // ---------------- 背景（画面いっぱいに敷くレイヤー） ----------------
    const bg = new BABYLON.Layer("bg", null, scene, true);
    bg.isEnabled = false;
    let bgNote = "";
    // 画像は縦横比を変えずに、画面サイズのキャンバスへ描いてから敷く（画面の大きさが変わったら描き直す）
    //   bgFit: "contain" 全体を表示（余白あり） / "cover" 画面を覆う（はみ出しは切る）
    let bgImg = null, bgTex = null, bgKey = "";
    function setBackground(i) {
        S.bgIndex = i;
        const url = BACKGROUNDS[i] && BACKGROUNDS[i].url;
        bgNote = ""; bgKey = "";
        if (!url) { bgImg = null; bg.isEnabled = false; return; }
        bgNote = "背景を読み込み中…";
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => { if (S.bgIndex !== i) return; bgImg = img; bgNote = ""; bgKey = ""; };
        img.onerror = () => { if (S.bgIndex !== i) return; bgImg = null; bg.isEnabled = false; bgNote = "背景を読み込めませんでした（URL の誤りか、CORS 非対応の可能性）"; };
        img.src = url;
    }
    function fitBackground() {
        if (!bgImg) return;
        const w = engine.getRenderWidth(), h = engine.getRenderHeight();
        const key = w + "x" + h + ":" + S.bgFit + ":" + bgImg.src;
        if (key !== bgKey) {
            bgKey = key;
            if (!bgTex || bgTex.getSize().width !== w || bgTex.getSize().height !== h) {
                if (bgTex) bgTex.dispose();
                bgTex = new BABYLON.DynamicTexture("bgdt", { width: w, height: h }, scene, false);
            }
            const g = bgTex.getContext();
            g.fillStyle = "#131417"; g.fillRect(0, 0, w, h);
            const ai = bgImg.naturalWidth / bgImg.naturalHeight, as = w / h;
            // contain は画面に収まる大きさ、cover は画面を覆う大きさ。どちらも縦横比はそのまま
            const fitW = S.bgFit === "cover" ? ai > as : ai < as;
            const dh = fitW ? h : w / ai, dw = fitW ? h * ai : w;
            g.drawImage(bgImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
            bgTex.update();
            bg.texture = bgTex; bg.scale.set(1, 1); bg.offset.set(0, 0);
            bg.isEnabled = true;
        }
        const b = S.bgBright; bg.color.set(b, b, b, 1);
    }

    // ---------------- GPU 資源 ----------------
    const MAXP = 64;
    const Pdata = new Float32Array(80);
    const Pbuf = new BABYLON.StorageBuffer(engine, Pdata.byteLength);
    // パスごとの違い（番号・偶奇・空気だけのパスか）は内容固定の小バッファで渡す。
    // writeBuffer はフレーム内のディスパッチより先に反映されるため、1つのバッファを書き換えながらは使えない。
    const mkPass = (i, airOnly) => { const b = new BABYLON.StorageBuffer(engine, 16); b.update(new Float32Array([i + (airOnly ? 100 : 0), i & 1, airOnly ? 1 : 0, 0])); return b; };
    const passBufs = [], airBufs = [], tunBufs = [];
    for (let i = 0; i < MAXP; i++) { passBufs.push(mkPass(i, false)); airBufs.push(mkPass(i, true)); }
    for (let i = 0; i < 16; i++) { const b = new BABYLON.StorageBuffer(engine, 16); b.update(new Float32Array([200 + i, i % 4, 0, 0])); tunBufs.push(b); }
    let W = 0, H = 0, cellBuf = null, tex = null, sim = null, tun = null, drawCS = null, grains = 0;
    // 集計用（累積カウンタ。差分で使うのでリセットしない）
    const cntBuf = new BABYLON.StorageBuffer(engine, 32);
    cntBuf.update(new Uint32Array(8));
    let drawCount = 0;
    const ctl = { doneSince: 0, valid: false, move: 0, reads: 0, lost: 0, token: 0, prev: null, pending: false, last: 0, dir: 0, until: 0, waitUntil: 0, rate: 0, fall: 0, fallRaw: undefined, flow: 0, air: 0, hold: 0, above: 100, level: -1e9, note: "", drawn: 0, built: performance.now() };

    function makeInitial(W, H) {
        const a = new Uint32Array(W * H);
        const ph = [Math.random() * 6, Math.random() * 6, Math.random() * 6];
        const top = x => { const u = x / W; return H * (S.sand + 0.07 * Math.sin(u * 5.1 + ph[0]) + 0.04 * Math.sin(u * 11.7 + ph[1]) + 0.02 * Math.sin(u * 23 + ph[2])); };
        const layers = []; let acc = 0, t = Math.random() < 0.5 ? 3 : 2;
        while (acc < 1.2) { const th = 0.02 + Math.random() * 0.09; layers.push([acc + th, t]); acc += th; t = t === 3 ? 2 : 3; }
        const airRows = Math.round(H * S.airAmt);
        for (let x = 0; x < W; x++) {
            const h = Math.max(4, Math.min(H - airRows - 4, top(x)));
            const wob = 0.015 * Math.sin(x / W * 17 + ph[1]);
            for (let y = 0; y < H; y++) {
                let m = 0;
                if (y < h) { const f = y / h + wob; m = layers.find(L => f < L[0])[1]; }
                else if (y >= H - airRows) m = 1;
                // 積もった状態を上下反転して置く（＝反転した直後から始まる）
                a[(H - 1 - y) * W + (W - 1 - x)] = m | (((Math.random() * 256) | 0) << 8);
            }
        }
        grains = 0; for (let i = 0; i < a.length; i++) if ((a[i] & 3) >= 2) grains++;
        return a;
    }
    function build() {
        if (cellBuf) cellBuf.dispose();
        if (tex) tex.dispose();
        W = S.res; H = S.res * 2;
        const init = makeInitial(W, H);
        cellBuf = new BABYLON.StorageBuffer(engine, init.byteLength);
        cellBuf.update(init);
        tex = BABYLON.RawTexture.CreateRGBAStorageTexture(null, W, H, scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
        tex.wrapU = tex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
        bmat.emissiveTexture = tex;
        applyClear();
        sim = new BABYLON.ComputeShader("sim", engine, { computeSource: SIM }, { bindingsMapping: { cells: { group: 0, binding: 0 }, P: { group: 0, binding: 1 }, PP: { group: 0, binding: 2 }, cnt: { group: 0, binding: 3 } } });
        sim.setStorageBuffer("cells", cellBuf); sim.setStorageBuffer("P", Pbuf); sim.setStorageBuffer("PP", passBufs[0]); sim.setStorageBuffer("cnt", cntBuf);
        tun = new BABYLON.ComputeShader("tunnel", engine, { computeSource: TUN }, { bindingsMapping: { cells: { group: 0, binding: 0 }, P: { group: 0, binding: 1 }, PP: { group: 0, binding: 2 }, cnt: { group: 0, binding: 3 } } });
        tun.setStorageBuffer("cells", cellBuf); tun.setStorageBuffer("P", Pbuf); tun.setStorageBuffer("PP", tunBufs[0]); tun.setStorageBuffer("cnt", cntBuf);
        drawCS = new BABYLON.ComputeShader("draw", engine, { computeSource: DRAW }, { bindingsMapping: { cells: { group: 0, binding: 0 }, P: { group: 0, binding: 1 }, dest: { group: 0, binding: 2 }, cnt: { group: 0, binding: 3 } } });
        drawCS.setStorageBuffer("cells", cellBuf); drawCS.setStorageBuffer("P", Pbuf); drawCS.setStorageTexture("dest", tex); drawCS.setStorageBuffer("cnt", cntBuf);
        ctl.prev = null; ctl.valid = false; ctl.doneSince = 0; ctl.dir = 0; ctl.fallRaw = undefined; ctl.waitUntil = 0; ctl.level = -1e9; ctl.above = 100; ctl.built = performance.now();
    }

    // ---------------- パラメーター（毎フレーム1回だけ GPU へ） ----------------
    const PAIRS = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]];
    const LP = [[0, 0], [1, 0], [0, 1], [1, 1]];
    const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    let frame = 0, angle = 0;
    function setParams() {
        const th = angle * Math.PI / 180;
        const gx = -Math.sin(th), gy = -Math.cos(th);   // 板の座標で見た重力
        const P = Pdata;
        P[0] = W; P[1] = H; P[2] = gx; P[3] = gy; P[4] = frame % 16000000;
        P[5] = S.fallA; P[6] = S.fallB; P[7] = S.film; P[8] = S.air; P[9] = S.spont; P[10] = S.tip; P[11] = S.detach;
        const q = Math.round(Math.atan2(gy, gx) / (Math.PI / 4)) * Math.PI / 4;
        const dx = Math.round(Math.cos(q)), dy = Math.round(Math.sin(q));
        P[12] = dx; P[13] = dy; P[14] = -dy; P[15] = dx;
        const rep = 0.72 - 0.42 * S.repose;
        PAIRS.map(([a, b]) => {
            let ux = LP[b][0] - LP[a][0], uy = LP[b][1] - LP[a][1]; const n = Math.hypot(ux, uy); ux /= n; uy /= n;
            let c = ux * gx + uy * gy, up = a, lo = b;
            if (c < 0) { c = -c; up = b; lo = a; }
            return [up, lo, c];
        }).sort((p, q) => q[2] - p[2]).forEach(([up, lo, c], k) => {
            const o = 16 + k * 4;
            P[o] = up; P[o + 1] = lo;
            P[o + 2] = sstep(rep, 0.985, c) * (c > 0.985 ? 1 : 0.85);
            P[o + 3] = sstep(0.02, 0.6, c);
            P[58 + k] = c;
        });
        P[64] = S.level;
        P[65] = S.airMode !== "off" && performance.now() < ctl.until ? ctl.dir : 0; P[66] = ctl.rate; P[67] = S.refill; P[68] = 0.0003 + 0.02 * (1 - S.keep) * (1 - S.keep);
        // 集計は3フレームに1回。空気層の高さは前回の読み戻し結果を使う
        P[69] = drawCount % 3 === 0 ? 1 : 0;
        P[70] = ctl.level; P[71] = S.band * (dy !== 0 ? H : W);
        P[72] = S.wallEase;
        P[73] = 1 - S.liqClear; P[74] = 1 - S.airClear;
        P[75] = S.spreadA; P[76] = S.spreadB; P[77] = S.thickLeak; P[78] = S.slide; P[79] = S.roll;
        const pal = PAL[S.pal];
        [pal.A, pal.B, pal.L, pal.Air, pal.Rim].forEach((h, i) => P.set(hex(h), 40 + i * 3));
        P[55] = 0.22; P[56] = 1.0; P[57] = 1.0 - 0.85 * S.seg;
        Pbuf.update(P);
    }

    // ---------------- 反転の状態 ----------------
    let from = 0, to = 0, t0 = 0, flipping = false, dirSign = 1, paused = false;
    let lastEnd = performance.now(), nextAt = lastEnd + S.interval * 1000, lastStat = 0;
    function flip() {
        if (flipping) return;
        from = angle; to = angle + 180 * dirSign; t0 = performance.now(); flipping = true;
        if (S.dirMode === "alt") dirSign = -dirSign;
    }

    // ---------------- GUI ----------------
    const ACC = "#d9a35b", INK = "#e9e6df", DIM = "#9b978e";
    const PANEL_W = 300;
    const panel = new BABYLON.GUI.Rectangle("panel");
    panel.width = PANEL_W + "px"; panel.height = "100%"; panel.thickness = 0; panel.background = "#1d1f24ee";
    panel.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_RIGHT;
    panel.isPointerBlocker = true;
    ui.addControl(panel);
    // 上部の情報表示はスクロールさせず固定。その下をスクロール領域にする
    const HEAD_H = 152;
    const head = new BABYLON.GUI.StackPanel("head");
    head.width = (PANEL_W - 26) + "px"; head.paddingLeft = "14px"; head.paddingTop = "8px";
    head.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    head.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    panel.addControl(head);
    const sep = new BABYLON.GUI.Rectangle("sep"); sep.height = "1px"; sep.width = (PANEL_W - 28) + "px"; sep.thickness = 0; sep.background = "#3a3d44";
    sep.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP; sep.top = HEAD_H + "px";
    panel.addControl(sep);
    const sv = new BABYLON.GUI.ScrollViewer("sv");
    sv.thickness = 0; sv.barColor = "#555"; sv.barBackground = "transparent"; sv.wheelPrecision = 0.05;
    sv.paddingTop = (HEAD_H + 2) + "px";
    panel.addControl(sv);
    const col = new BABYLON.GUI.StackPanel("col");
    col.width = (PANEL_W - 26) + "px"; col.paddingLeft = "14px"; col.paddingTop = "10px"; col.paddingBottom = "20px";
    col.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    sv.addControl(col);

    const text = (s, size, color, h, bold) => {
        const t = new BABYLON.GUI.TextBlock("", s);
        t.fontFamily = FONT; t.fontSize = size; t.color = color; t.height = h + "px";
        t.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        if (bold) t.fontWeight = "bold";
        col.addControl(t); return t;
    };
    const section = s => text(s, 14, ACC, 34, true);
    const checkbox = (label, key) => {
        const row = BABYLON.GUI.Checkbox.AddCheckBoxWithHeader(label, v => { S[key] = v; });
        row.height = "28px"; row.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        row.children[0].isChecked = S[key]; row.children[0].color = ACC; row.children[0].background = "#2a2d34";
        row.children[1].color = INK; row.children[1].fontFamily = FONT; row.children[1].fontSize = 13;
        row.children[1].textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        row.children[1].width = "230px";
        col.addControl(row);
    };
    const slider = (label, key, min, max, step, fmt, onChange) => {
        // 見出し行：左に名前、右端に値（長い名前でも値が切れないように分ける）
        const row = new BABYLON.GUI.Rectangle(); row.height = "22px"; row.thickness = 0;
        row.width = (PANEL_W - 40) + "px"; row.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        const lt = new BABYLON.GUI.TextBlock("", label);
        lt.fontFamily = FONT; lt.fontSize = 13; lt.color = INK;
        lt.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        const t = new BABYLON.GUI.TextBlock("", "");
        t.fontFamily = FONT; t.fontSize = 12; t.color = ACC;
        t.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_RIGHT;
        row.addControl(lt); row.addControl(t); col.addControl(row);
        const sl = new BABYLON.GUI.Slider();
        sl.minimum = min; sl.maximum = max; sl.step = step; sl.value = S[key];
        sl.height = "20px"; sl.width = (PANEL_W - 40) + "px"; sl.color = ACC; sl.background = "#3a3d44";
        sl.borderColor = "transparent"; sl.thumbColor = ACC; sl.isThumbCircle = true; sl.thumbWidth = "16px";
        sl.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        const upd = v => { S[key] = v; t.text = fmt(v); if (onChange) onChange(v); };
        sl.onValueChangedObservable.add(upd); upd(S[key]);
        col.addControl(sl);
        const gap = new BABYLON.GUI.Rectangle(); gap.height = "6px"; gap.thickness = 0; col.addControl(gap);
        return sl;
    };
    // 値の幅が大きいもの用：スライダーは対数（10 の何乗か）で動かし、左端は 0
    const logSlider = (label, key, minExp, maxExp, fmt) => {
        const tmp = S[key];
        S["_" + key] = tmp > 0 ? Math.min(maxExp, Math.max(minExp, Math.log10(tmp))) : minExp;
        return slider(label, "_" + key, minExp, maxExp, 0.01, v => { const x = v <= minExp + 1e-6 ? 0 : Math.pow(10, v); S[key] = x; return fmt(x); });
    };
    const buttonRow = (items, onClick, h = 32) => {
        const row = new BABYLON.GUI.StackPanel(); row.isVertical = false; row.height = (h + 6) + "px";
        row.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
        const bw = Math.floor((PANEL_W - 40) / items.length) - 6;
        const btns = items.map(([label, val]) => {
            const b = BABYLON.GUI.Button.CreateSimpleButton("", label);
            b.width = bw + "px"; b.height = h + "px"; b.cornerRadius = 5; b.paddingRight = "6px";
            b.color = "#3a3d44"; b.background = "#2a2d34"; b.fontSize = 13; b.fontFamily = FONT;
            b.textBlock.color = INK;
            b.onPointerClickObservable.add(() => onClick(val, b, btns));
            row.addControl(b); return b;
        });
        col.addControl(row); return btns;
    };
    const choice = (items, key, onChange) => {
        const paint = btns => btns.forEach((b, i) => { const on = items[i][1] === S[key]; b.background = on ? ACC : "#2a2d34"; b.textBlock.color = on ? "#1b1408" : INK; });
        const btns = buttonRow(items, (v, b, all) => { S[key] = v; paint(all); if (onChange) onChange(v); }, 30);
        paint(btns);
    };

    const title = text("サンドピクチャー", 20, INK, 28, true);
    const stat = text("", 12, DIM, 116);
    stat.textWrapping = true; stat.textVerticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    col.removeControl(title); col.removeControl(stat); head.addControl(title); head.addControl(stat);
    section("空気の量の調整");
    let manualSl = null;
    // 手動に切り替えたときは、いまの空気の量から始める
    choice([["自動", "auto"], ["手動", "manual"], ["しない", "off"]], "airMode", v => {
        if (v === "manual" && manualSl && ctl.air > 0) manualSl.value = Math.min(15, Math.max(0.3, Math.round(ctl.air * 10) / 10));
    });
    text("自動：空気層付近の流れが目標になるよう増減", 12, DIM, 18);
    text("手動：下の「空気の量（手動）」に合わせる", 12, DIM, 20);
    slider("目標の流れの太さ", "target", 0.1, 3, 0.05, v => "幅の " + v.toFixed(2) + " %");
    slider("流れを数える範囲（層の下）", "band", 0.03, 0.4, 0.01, v => "高さの " + Math.round(v * 100) + " %");
    slider("停止：層の上の砂が", "minAbove", 0, 40, 1, v => v.toFixed(0) + " % 未満");
    manualSl = slider("空気の量（手動）", "airManual", 0.3, 15, 0.1, v => v.toFixed(1) + " %");
    slider("調整の速さ", "ctlSpeed", 0.25, 4, 0.25, v => "× " + v.toFixed(2));
    slider("作り直し直後は調整しない", "holdStart", 0, 120, 5, v => v.toFixed(0) + " 秒");
    slider("反転の後は調整しない", "holdFlip", 0, 60, 1, v => v.toFixed(0) + " 秒");
    checkbox("その間、開始時の空気の量まで戻す", "refillAir");
    section("反転");
    checkbox("自動で反転する", "auto");
    checkbox("落ち切ったら間隔を待たずに反転", "flipOnDone");
    slider("落ち切った判定：動いた砂が", "doneMove", 0.001, 0.1, 0.001, v => v.toFixed(3) + " %以下");
    checkbox("落ち切り判定の詳細を表示", "showDiag");
    slider("落ち切ってから反転まで", "doneWait", 0, 120, 1, v => v.toFixed(0) + " 秒");
    slider("反転の間隔", "interval", 10, 1800, 10, v => v < 60 ? v.toFixed(0) + " 秒" : Math.floor(v / 60) + " 分" + (v % 60 ? " " + (v % 60).toFixed(0) + " 秒" : ""), () => { if (!flipping) nextAt = Math.max(performance.now(), lastEnd + S.interval * 1000); });
    slider("回転にかける時間", "dur", 0.5, 8, 0.1, v => v.toFixed(1) + " 秒");
    text("回し方", 13, INK, 22);
    choice([["往復", "alt"], ["同じ向き", "same"]], "dirMode");
    const actBtns = buttonRow([["今すぐ反転", "flip"], ["一時停止", "pause"]], v => {
        if (v === "flip") flip();
        else { paused = !paused; actBtns[1].textBlock.text = paused ? "再開" : "一時停止"; }
    }, 36);
    actBtns[0].background = ACC; actBtns[0].textBlock.color = "#1b1408";

    section("シミュレーション");
    slider("速さ（更新回数/フレーム）", "speed", 2, 64, 2, v => v.toFixed(0) + " 回");
    slider("重い砂の沈む速さ", "fallA", 0.1, 1, 0.01, v => v.toFixed(2));
    slider("軽い砂の沈む速さ", "fallB", 0.05, 1, 0.01, v => v.toFixed(2));
    slider("砂山の表面の崩れやすさ", "repose", 0, 1, 0.01, v => v.toFixed(2));
    slider("斜面を滑る速さ", "slide", 0.05, 1, 0.01, v => v.toFixed(2));
    slider("着地した砂の転がりやすさ", "roll", 0, 1, 0.01, v => v.toFixed(2));
    slider("2種の砂の分かれやすさ", "seg", 0, 1, 0.01, v => v.toFixed(2));
    slider("重い砂の落下中の広がり", "spreadA", 0, 0.5, 0.01, v => v.toFixed(2));
    slider("軽い砂の落下中の広がり", "spreadB", 0, 0.5, 0.01, v => v.toFixed(2));
    slider("穴から砂がこぼれる速さ", "tip", 0, 1, 0.005, v => v.toFixed(3));
    logSlider("天井の砂が自然に崩れる頻度", "spont", -4, -0.5, v => v === 0 ? "0" : v < 0.01 ? v.toFixed(4) : v.toFixed(3));
    slider("砂の中の穴の壁の崩れやすさ", "wallEase", 0, 1, 0.01, v => v.toFixed(2));
    section("空気");
    logSlider("厚い空気の膜を砂が突き抜ける確率", "thickLeak", -5, -1.5, v => v === 0 ? "0" : v < 0.001 ? v.toFixed(5) : v.toFixed(4));
    slider("薄い空気の膜を砂が破る速さ", "film", 0, 1, 0.01, v => v.toFixed(2));
    slider("砂が抜けた跡を液体で埋める", "refill", 0, 1, 0.01, v => v.toFixed(2));
    slider("抜けた後も液体の穴を保つ", "keep", 0, 1, 0.01, v => v.toFixed(2));
    slider("気泡の上がる速さ", "air", 0.05, 1, 0.01, v => v.toFixed(2));
    slider("気泡のちぎれやすさ", "detach", 0, 0.3, 0.005, v => v.toFixed(3));
    slider("気泡の底の平らになりやすさ", "level", 0, 1, 0.01, v => v.toFixed(2));
    slider("空気の追加更新回数", "airPasses", 0, 64, 2, v => v.toFixed(0) + " 回");
    section("配色");
    choice(Object.entries(PAL).map(([k, p]) => [p.name, k]), "pal");
    section("背景");
    const bgBox = new BABYLON.GUI.StackPanel("bgBox");
    bgBox.width = (PANEL_W - 26) + "px"; bgBox.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    col.addControl(bgBox);
    function renderBgButtons() {
        bgBox.clearControls();
        for (let r = 0; r < BACKGROUNDS.length; r += 3) {
            const row = new BABYLON.GUI.StackPanel(); row.isVertical = false; row.height = "36px";
            row.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
            const bw = Math.floor((PANEL_W - 40) / 3) - 6;
            BACKGROUNDS.slice(r, r + 3).forEach((it, k) => {
                const i = r + k, on = i === S.bgIndex;
                const b = BABYLON.GUI.Button.CreateSimpleButton("", it.name);
                b.width = bw + "px"; b.height = "30px"; b.cornerRadius = 5; b.paddingRight = "6px";
                b.color = "#3a3d44"; b.background = on ? ACC : "#2a2d34"; b.fontSize = 12; b.fontFamily = FONT;
                b.textBlock.color = on ? "#1b1408" : INK;
                b.onPointerClickObservable.add(() => { setBackground(i); renderBgButtons(); });
                row.addControl(b);
            });
            bgBox.addControl(row);
        }
    }
    renderBgButtons();
    const urlIn = new BABYLON.GUI.InputText("url", "");
    urlIn.width = (PANEL_W - 40) + "px"; urlIn.height = "30px"; urlIn.fontSize = 12; urlIn.fontFamily = FONT;
    urlIn.color = INK; urlIn.background = "#2a2d34"; urlIn.focusedBackground = "#33363d"; urlIn.thickness = 1;
    urlIn.placeholderText = "画像の URL を貼り付け（https://...）"; urlIn.placeholderColor = DIM;
    urlIn.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    col.addControl(urlIn);
    buttonRow([["URL を追加して表示", "add"]], () => {
        const url = urlIn.text.trim(); if (!url) return;
        BACKGROUNDS.push({ name: "画像" + BACKGROUNDS.length, url });
        urlIn.text = "";
        setBackground(BACKGROUNDS.length - 1); renderBgButtons();
    }, 32);
    text("画像の合わせ方（縦横比はそのまま）", 13, INK, 22);
    choice([["全体を表示", "contain"], ["画面を覆う", "cover"]], "bgFit");
    slider("背景の明るさ", "bgBright", 0.1, 1, 0.05, v => Math.round(v * 100) + " %");
    slider("液体の透け具合", "liqClear", 0, 1, 0.01, v => Math.round(v * 100) + " %", applyClear);
    slider("空気の透け具合", "airClear", 0, 1, 0.01, v => Math.round(v * 100) + " %", applyClear);
    buttonRow([["表示位置を元に戻す", "view"]], () => { cam.target.set(0, 0, 0); cam.radius = 3.1; }, 32);

    section("作り直す");
    text("解像度（横×縦）", 13, INK, 22);
    choice([["256", 256], ["512", 512], ["720", 720], ["1024", 1024]], "res");
    slider("砂の量", "sand", 0.2, 0.65, 0.01, v => Math.round(v * 100) + " %");
    slider("空気の量（開始時）", "airAmt", 0.01, 0.2, 0.005, v => (v * 100).toFixed(1) + " %");
    buttonRow([["この設定で作り直す", "reset"]], () => {
        build(); angle = 0; flipping = false; pivot.rotation.z = 0;
        lastEnd = performance.now(); nextAt = lastEnd + S.interval * 1000;
    }, 36);

    // パネルの開閉
    const toggle = BABYLON.GUI.Button.CreateSimpleButton("toggle", "設定 ▸");
    toggle.width = "84px"; toggle.height = "32px"; toggle.cornerRadius = 5; toggle.fontFamily = FONT; toggle.fontSize = 13;
    toggle.color = "#3a3d44"; toggle.background = "#2a2d34ee"; toggle.textBlock.color = INK;
    toggle.horizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_RIGHT;
    toggle.verticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_TOP;
    toggle.top = "10px"; toggle.left = (-PANEL_W - 10) + "px";
    toggle.onPointerClickObservable.add(() => {
        panel.isVisible = !panel.isVisible;
        toggle.left = panel.isVisible ? (-PANEL_W - 10) + "px" : "-10px";
        toggle.textBlock.text = panel.isVisible ? "設定 ▸" : "◂ 設定";
    });
    ui.addControl(toggle);
    const nextText = new BABYLON.GUI.TextBlock("", "");
    nextText.fontFamily = FONT; nextText.fontSize = 13; nextText.color = DIM;
    nextText.textHorizontalAlignment = BABYLON.GUI.Control.HORIZONTAL_ALIGNMENT_LEFT;
    nextText.textVerticalAlignment = BABYLON.GUI.Control.VERTICAL_ALIGNMENT_BOTTOM;
    nextText.paddingLeft = "14px"; nextText.paddingBottom = "12px";
    // 全画面サイズの TextBlock は最前面でクリックを横取りしてしまうため、当たり判定を外す
    nextText.isHitTestVisible = false;
    ui.addControl(nextText);

    // ---------------- 反転と毎フレームの処理 ----------------
    const ease = t => 0.5 - 0.5 * Math.cos(Math.PI * t);

    // ---------------- 空気量の自動調整 ----------------
    // 落下中の砂の割合を目標に近づける：少なすぎれば空気を減らし（膜が薄くなり砂が抜ける）、
    // 多すぎれば空気を増やす。反転中と反転後3秒、天井に砂が残っていないときは調整しない。
    // 判断のしかた
    //  ・落下量は 0.3 秒ごとに読み戻し、時定数 2 秒でならしてから判断する（瞬間的な揺れに反応しない）
    //  ・目標の 0.6～1.6 倍は「ちょうどよい」として何もしない（不感帯）
    //  ・減らすときは「0.5 秒だけ少し減らす → 4 秒待って様子を見る」をくり返す。
    //    膜が薄くなって砂が抜け始めてから落下量に表れるまで時間差があるため、続けて減らすと行き過ぎる
    //  ・増やすときは待たずに続けて増やす（目標の3倍を超えたら速く）
    function control(now) {
        // 読み戻しが10秒たっても返ってこないときは見切って次を出す（1回の取りこぼしで集計が止まらないように）
        if (ctl.pending && now - ctl.last > 10000) { ctl.pending = false; ctl.lost++; }
        if (ctl.pending || now - ctl.last < 300) return;
        ctl.pending = true;
        const dtc = ctl.last ? (now - ctl.last) / 1000 : 0.3;
        ctl.last = now;
        const drawn = ctl.drawn;
        const token = ++ctl.token;
        cntBuf.read().then(d => {
            if (token !== ctl.token) return;   // 見切った後に遅れて届いた結果は使わない
            ctl.pending = false;
            const u = new Uint32Array(d.buffer, d.byteOffset, 8);
            const cur = [u[0], u[1], u[2], u[3], u[4], u[5], u[6], drawn];
            ctl.reads++;
            if (ctl.prev) {
                const n = cur[7] - ctl.prev[7];
                if (n > 0) {
                    const df = k => ((cur[k] - ctl.prev[k]) >>> 0) / n;
                    const ema = (old, v) => ctl.fallRaw === undefined ? v : old + (v - old) * (1 - Math.exp(-dtc / 2));
                    const vert = Pdata[13] !== 0, across = vert ? W : H;
                    const f = df(0) / Math.max(1, grains) * 100;
                    // 空気層付近の流れ：範囲内で落下中の粒数 ÷ 範囲の高さ ＝ 流れの太さ（セル数）→ 板の幅に対する％
                    const fl = df(4) / Math.max(1, Pdata[71] * 1.25) / across * 100;
                    ctl.fall = ema(ctl.fall, f);
                    ctl.flow = ema(ctl.flow, fl);
                    ctl.fallRaw = f;
                    const airN = df(1);
                    ctl.air = airN / (W * H) * 100;
                    ctl.hold = df(2);
                    ctl.level = airN > 0 ? (df(3) / airN) * 4 + 2 - (W + H) : -1e9;
                    ctl.above = df(5) / Math.max(1, grains) * 100;
                    ctl.move = df(6) / Math.max(1, grains) * 100;   // 1フレームに動いた砂（％）
                    ctl.valid = true;   // 作り直し後に1回以上きちんと集計できた
                }
            }
            ctl.prev = cur;
            const t = performance.now();
            // 落ち切った判定：落下中の砂がほぼなく、空気層より上に砂がほとんど残っていない
            // 「空気層より上の砂」で判定していた前の版は、砂の山の中に閉じ込められた気泡があると
            // 空気の平均の高さが下がり、いつまでも「上に砂が残っている」と判定されていた。
            // 実際に砂が動いた回数で判定する。
            const done = ctl.valid && !flipping && ctl.move <= S.doneMove && t - lastEnd > 3000;
            ctl.doneSince = done ? (ctl.doneSince || t) : 0;
            if (S.airMode === "off" || paused) { ctl.dir = 0; return; }
            const k = S.ctlSpeed;
            if (S.airMode === "manual") {
                // 手動：指定した空気の割合に近づける（差に比例した速さ、±0.05% は何もしない）
                const diff = S.airManual - ctl.air;
                if (Math.abs(diff) < 0.05 || (diff < 0 && ctl.air <= 0.3)) { ctl.dir = 0; return; }
                ctl.dir = Math.sign(diff); ctl.rate = Math.min(0.006, Math.abs(diff) * 0.01) * k; ctl.until = t + 400;
                return;
            }
            // 自動：落下量を目標に近づける
            // 反転の後の「調整しない」時間は、空気が開始時の量より少なければ開始時の量まで増やすだけにする
            const afterFlip = !flipping && t - lastEnd < S.holdFlip * 1000;
            if (afterFlip && S.refillAir && ctl.air < S.airAmt * 100 - 0.05) {
                ctl.note = "反転後：開始時の量まで↑";
                ctl.dir = 1; ctl.rate = Math.min(0.006, (S.airAmt * 100 - ctl.air) * 0.01 + 0.001) * k; ctl.until = t + 400;
                return;
            }
            const quiet = flipping || afterFlip || t - ctl.built < S.holdStart * 1000;
            const airMax = Math.min(12, S.airAmt * 100 * 2.5);
            // 空気層の上に砂がほとんど残っていない（大崩壊のあと・落ち切ったあと）なら調整しない
            ctl.note = quiet ? "待機中" : ctl.level < -1e8 ? "空気なし" : ctl.above < S.minAbove ? "停止：層の上の砂が少ない" : "";
            if (ctl.note) { ctl.dir = 0; return; }
            const r = ctl.flow / S.target;
            if (r > 1.6 && ctl.air < airMax) {
                ctl.dir = 1; ctl.rate = (r > 3 ? 0.004 : 0.0015) * k; ctl.until = t + 400;
            } else if (r < 0.6 && ctl.air > 0.3 && t >= ctl.waitUntil) {
                // 目標から遠いほど強く・間隔を短く減らす（ほとんど落ちていないときに何分も待たせない）
                const far = r < 0.2;
                ctl.dir = -1; ctl.rate = (far ? 0.003 : 0.001) * k; ctl.until = t + 500;
                ctl.waitUntil = t + (far ? 1500 : 3500) / Math.sqrt(k);
            } else if (ctl.dir > 0 || t >= ctl.until) {
                ctl.dir = 0;
            }
        }).catch(() => { if (token === ctl.token) ctl.pending = false; });
    }

    build();
    if (S.bgIndex > 0) setBackground(S.bgIndex);   // 既定値で背景を指定したときは最初から読み込む
    scene.onBeforeRenderObservable.add(() => {
        const now = performance.now(), dt = engine.getDeltaTime();
        // パネルが開いているときは額を左に寄せる（ビュー空間で平行移動）
        const wpp = 2 * cam.radius * Math.tan(cam.fov / 2) / engine.getRenderHeight();
        cam.targetScreenOffset.x = panel.isVisible ? -PANEL_W / 2 * wpp * engine.getHardwareScalingLevel() : 0;
        if (!paused) {
            if (flipping) {
                const t = Math.min(1, (now - t0) / (S.dur * 1000));
                angle = from + (to - from) * ease(t);
                if (t >= 1) { flipping = false; angle = to % 360; lastEnd = now; nextAt = now + S.interval * 1000; }
            } else if (S.auto && now >= nextAt) flip();
            else if (S.auto && S.flipOnDone && ctl.doneSince && now - ctl.doneSince >= S.doneWait * 1000) { ctl.doneSince = 0; flip(); }
            pivot.rotation.z = angle * Math.PI / 180;
            setParams();
            // 端のはみ出したブロックの分だけ1つ多く起動する
            const gx = Math.ceil((Math.floor(W / 2) + 1) / 8), gy = Math.ceil((Math.floor(H / 2) + 1) / 8);
            // 砂のパス2回ごとにトンネルのパスを1回（4通りの区切り位置を順に使う）
            const vert = Pdata[12] === 0, lines = vert ? W : H, len = vert ? H : W;
            for (let i = 0; i < S.speed; i++) {
                sim.setStorageBuffer("PP", passBufs[i]); sim.dispatch(gx, gy, 1);
                if (i & 1) { const k = (frame * 16 + (i >> 1)) % 16; tun.setStorageBuffer("PP", tunBufs[k]); tun.dispatch(Math.ceil(lines / 64), Math.ceil(len / 4), 1); }
            }
            for (let i = 0; i < S.airPasses; i++) { sim.setStorageBuffer("PP", airBufs[i]); sim.dispatch(gx, gy, 1); }
            frame++;
        } else {
            setParams(); nextAt += dt; lastEnd += dt;
        }
        fitBackground();
        drawCS.dispatch(Math.ceil(W / 8), Math.ceil(H / 8), 1);
        if (Pdata[69] === 1) ctl.drawn++;
        drawCount++;
        control(now);
        if (now - lastStat > 500) {
            lastStat = now;
            // 空気の調整の状態は、行を消さずに常に表示する（減らすときは様子見の時間も「減らしています」とする）
            let st = "空気の調整：" + (S.airMode === "auto" ? "自動 ON" : S.airMode === "manual" ? "手動 ON" : "OFF");
            if (S.airMode !== "off") {
                st += (ctl.dir > 0 && ctl.note === "反転後：開始時の量まで↑") ? "（反転後：開始時の量まで↑）" :
                      ctl.dir > 0 ? "（↑増やしています）" :
                      (ctl.dir < 0 || (S.airMode === "auto" && now < ctl.waitUntil)) ? "（↓減らしています）" :
                      (S.airMode === "auto" && ctl.note) ? `（${ctl.note}）` : "（目標付近）";
            }
            stat.text = `${engine.getFps().toFixed(0)} fps ・ ${W}×${H} ・ 砂 ${(grains / 1e4).toFixed(1)} 万粒\n` +
                // 「流れの太さ」は自動調整が目標と比べている値（空気層の下の範囲で数えた、板の幅に対する％）
                `流れの太さ 幅の ${ctl.flow.toFixed(1)} %` + (S.airMode === "auto" ? `（目標 ${S.target.toFixed(2)} %）` : "") + "\n" +
                `空気 ${ctl.air.toFixed(2)} % ・ 層の上の砂 ${ctl.above.toFixed(0)} %` + "\n" + st + (bgNote ? "\n" + bgNote : "") +
                (S.showDiag ? `\n判定：動いた砂 ${ctl.move.toFixed(3)} %/コマ（${S.doneMove.toFixed(3)} 以下で${ctl.move <= S.doneMove ? "✓" : "✗"}）\n集計 ${ctl.reads} 回` + (ctl.lost ? `（取りこぼし ${ctl.lost}）` : "") + `・反転後 ${Math.floor((now - lastEnd) / 1000)} 秒` + (!ctl.valid ? "・集計待ち" : "") : "");
            const doneLeft = S.auto && S.flipOnDone && ctl.doneSince ? Math.max(0, Math.ceil((ctl.doneSince + S.doneWait * 1000 - now) / 1000)) : -1;
            const fmtT = sec => sec < 60 ? sec + " 秒" : Math.floor(sec / 60) + " 分 " + (sec % 60) + " 秒";
            nextText.text = paused ? "一時停止中" : flipping ? "反転中…" : !S.auto ? "自動反転オフ" :
                doneLeft >= 0 ? `落ち切りました：${fmtT(doneLeft)}後に反転` : `次の反転まで ${fmtT(Math.max(0, Math.ceil((nextAt - now) / 1000)))}`;
        }
    });
    scene.onDisposeObservable.add(() => {
        cellBuf && cellBuf.dispose(); Pbuf.dispose(); if (bgTex) bgTex.dispose();
        passBufs.forEach(b => b.dispose()); airBufs.forEach(b => b.dispose()); tunBufs.forEach(b => b.dispose()); cntBuf.dispose();
    });
    return scene;
};
