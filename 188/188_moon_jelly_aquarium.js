// =====================================================================
//  ミズクラゲの水槽  (Babylon.js 9 / Playground / JavaScript)
//
//  仕組み
//   CPU : 1匹ごとに「拍動 → 推力 → 遊泳」と「触手・口腕の鎖の物理」を計算
//   GPU : 結果を1枚の浮動小数テクスチャで受け取り、傘・生殖腺・口腕・触手を
//         頂点シェーダで組み立てる(全個体を thin instance で1ドローコール)
//
//  操作 : ドラッグ=回転 / ホイール=ズーム / クラゲをクリック=驚いて逃げる
// =====================================================================

// ---------------------------------------------------------------------
//  調整用パラメータ
// ---------------------------------------------------------------------
const CFG = {
    startCount: 5,                          // 起動時の匹数
    counts: [1, 5, 30, 60],                 // ボタンで選べる匹数(最大 MAX_JELLY)
    tank: { w: 18, h: 10, d: 6 },           // 水槽の内寸
    // 傘の大きさ(匹数が増えるほど小さくする) [最小, 最大]
    size: n => (n <= 1 ? [1.9, 1.9] : n <= 8 ? [1.0, 1.5] : n <= 35 ? [0.65, 1.05] : [0.55, 0.9]),
//    pulseHz: 0.58,                          // 大きさ1の個体の拍動数(1秒あたり)
    pulseHz: 0.18,                          // 大きさ1の個体の拍動数(1秒あたり)
    thrust: 3.1,                            // 推力の強さ
//    sink: 0.17,                             // 沈む速さ(わずかに水より重い)
    sink: 0.02,                             // 沈む速さ(わずかに水より重い)
    flow: 0.10,                             // 水槽内のゆるい循環流
    armLength: 1.55,                        // 口腕の長さ(傘の半径比)
    tentacleLength: 0.55,                   // 触手の長さ(傘の半径比)
    bloom: 0.38                             // 光のにじみ
};

const MAX_JELLY = 100;   // テクスチャの行数(=最大匹数)
const NP = 24;           // 傘の断面の分割数
const NARM = 4, NA = 10; // 口腕の本数と節の数
const NGD = 12, NT = 7;  // 触手の「ガイド」の本数と節の数(間の触手はGPUで補間)

// テクスチャ1行(=1匹)の列の割り当て
const COL_PA = 4;                       // 断面A(弱く縮む側)
const COL_PB = COL_PA + NP;             // 断面B(強く縮む側)
const COL_ARM = COL_PB + NP;            // 口腕の節
const COL_GD = COL_ARM + NARM * NA;     // 触手ガイドの節
const TEX_W = COL_GD + NGD * NT;

// ---------------------------------------------------------------------
//  シェーダ
// ---------------------------------------------------------------------
const GLSL_COMMON = `
precision highp float;
uniform vec3 uEye;
uniform float uTime;
uniform vec3 uHalf;
uniform vec3 uLight;
// 視線が水中を通る長さ(水槽の箱に入った点から P まで)
float waterPath(vec3 P){
    vec3 d = P - uEye;
    vec3 inv = 1.0 / (d + vec3(1e-5));
    vec3 a = (-uHalf - uEye) * inv, b = (uHalf - uEye) * inv;
    vec3 m = min(a, b);
    float t = clamp(max(max(m.x, m.y), m.z), 0.0, 1.0);
    return length(d) * (1.0 - t);
}
// 水面のゆらぎが作る光の網目
float caustic(vec2 p, float t){
    vec2 i = p; float c = 0.0;
    for (int n = 0; n < 3; n++){
        float k = t * (1.0 - 0.25 * float(n));
        i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x));
        c += 1.0 / (0.25 + length(vec2(sin(i.x + k), cos(i.y + k))) * 3.0);
    }
    c /= 3.0;
    return clamp(c * c * 1.1, 0.0, 2.5);
}
`;

const JELLY_VS = GLSL_COMMON + `
precision highp sampler2D;
#define NP ${NP}
#define NA ${NA}
#define NT ${NT}
#define NGD ${NGD}
#define PI 3.14159265
attribute vec3 position;   // 部位ごとのパラメータ(u, θ, 番号 など)
attribute vec4 prm;        // 部位番号, 補助, 補助, 乱数
attribute float jid;       // 何匹目か(テクスチャの行)
uniform mat4 viewProjection;
uniform sampler2D uData;
uniform float uPix;        // 距離1での1ピクセルの大きさ
varying vec3 vP;
varying vec3 vN;
varying vec4 vA;           // u, θ, 部位, 乱数
varying vec4 vB;           // 補助, 不透明度, 水の減衰, 断面の半径
varying vec3 vC;           // 個体の色味, 収縮量, 大きさ

vec4 T(int c){ return texelFetch(uData, ivec2(c, int(jid + 0.5)), 0); }
vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

// 傘の断面 (半径, 高さ, 傾き)。θ方向に A/B を混ぜて左右非対称の収縮にする
vec3 prof(float u, float th, float turn){
    float x = clamp(u, 0.0, 1.0) * float(NP - 1);
    int i = int(min(floor(x), float(NP - 2)));
    float f = x - float(i);
    float w = 0.5 + 0.5 * cos(th - turn);
    vec3 a = mix(T(${COL_PA} + i).xyz, T(${COL_PA} + i + 1).xyz, f);
    vec3 b = mix(T(${COL_PB} + i).xyz, T(${COL_PB} + i + 1).xyz, f);
    return mix(a, b, w);
}
// 節をなめらかにつなぐ(Catmull-Rom)
vec3 chain(int base, int n, float s){
    float x = clamp(s, 0.0, 1.0) * float(n - 1);
    int i = int(min(floor(x), float(n - 2)));
    float f = x - float(i);
    vec3 p1 = T(base + i).xyz, p2 = T(base + i + 1).xyz;
    vec3 p0 = i > 0 ? T(base + i - 1).xyz : 2.0 * p1 - p2;
    vec3 p3 = i < n - 2 ? T(base + i + 2).xyz : 2.0 * p2 - p1;
    return 0.5 * (2.0 * p1 + (p2 - p0) * f + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f * f
         + (3.0 * p1 - p0 - 3.0 * p2 + p3) * f * f * f);
}
float thick(float u){ return 0.20 * pow(max(1.0 - u * u, 0.0), 0.8) + 0.012; }

void main(void){
    vec4 t0 = T(0), q = T(1), t2 = T(2);
    vec3 C = t0.xyz; float R = t0.w; float turn = t2.x;
    int part = int(prm.x + 0.5);
    vec3 P = vec3(0.0), N = vec3(0.0, 1.0, 0.0);
    float alpha = 1.0, aux = prm.y, rr = 0.0;
    vec4 A = vec4(position.x, position.y, prm.x, prm.w);

    if (part <= 1) {                       // ---- 傘(0:外側 1:内側)
        float u = position.x, th = position.y;
        vec3 p = prof(u, th, turn);
        float e = smoothstep(0.80, 1.0, u);
        float nd = abs(fract(th / (PI * 0.25) + 0.5) - 0.5) * PI * 0.25;
        float r = p.x * (1.0 - 0.05 * e * exp(-nd * nd * 260.0));       // 縁の8つの切れ込み
        float y = p.y + 0.010 * e * sin(th * 16.0 + prm.w * 6.0);
        vec3 n = vec3(sin(p.z) * cos(th), cos(p.z), sin(p.z) * sin(th));
        vec3 L = vec3(r * cos(th), y, r * sin(th));
        if (part == 0) L += n * thick(u);
        P = C + R * qrot(q, L); N = qrot(q, n); rr = r;
    } else if (part == 2) {                // ---- 生殖腺(馬蹄形が4つ)
        float t = position.x, ph = position.y;
        float base = position.z * PI * 0.5 + PI * 0.25;
        float a = (t - 0.5) * 2.0 * PI * 0.80;
        float wob = 1.0 + 0.05 * sin(a * 9.0 + position.z * 2.0);
        vec2 c2 = vec2(0.285 + 0.125 * cos(a) * wob, 0.145 * sin(a) * wob);
        float u = length(c2), th = base + atan(c2.y, c2.x);
        vec3 p = prof(u, th, turn);
        vec3 n = vec3(sin(p.z) * cos(th), cos(p.z), sin(p.z) * sin(th));
        vec2 od = vec2(cos(a + base), sin(a + base));
        float tr = 0.031 * (0.85 + 0.16 * sin(a * 15.0) + 0.10 * sin(a * 23.0 + position.z)) * smoothstep(0.0, 0.10, t) * smoothstep(1.0, 0.90, t) + 0.003;
        vec3 o = normalize(vec3(od.x, 0.0, od.y));
        vec3 nn = normalize(o * cos(ph) + n * sin(ph));
        vec3 L = vec3(p.x * cos(th), p.y, p.x * sin(th)) + n * 0.035 + o * cos(ph) * tr * 1.35 + n * sin(ph) * tr * 0.8;
        P = C + R * qrot(q, L); N = qrot(q, nn);
    } else if (part == 3) {                // ---- 口腕(ひだのあるリボン)
        float s = position.x, sd = position.y;
        int k = int(position.z + 0.5);
        int b = ${COL_ARM} + k * NA;
        vec3 c = chain(b, NA, s);
        vec3 tg = normalize(chain(b, NA, min(s + 0.04, 1.0)) - chain(b, NA, max(s - 0.04, 0.0)) + vec3(0.0, -1e-5, 0.0));
        float th = position.z * PI * 0.5;
        vec3 e = qrot(q, vec3(-sin(th), 0.0, cos(th)));
        vec3 side = normalize(e - tg * dot(e, tg) + vec3(1e-5));
        vec3 nr = cross(tg, side);
        float w = 0.155 * smoothstep(-0.12, 0.28, s) * pow(max(1.0 - s, 0.0), 0.65) + 0.004;
        float es = sd * sd;
        float phs = prm.w * 20.0 + position.z * 1.7 + sd * 1.3;
        float fr = sin(s * 34.0 + phs - uTime * 0.7) + 0.55 * sin(s * 71.0 - phs * 2.0 + uTime * 0.5);
        float swf = 0.45 * abs(sd);                                       // V字に折れた断面
        P = c + R * w * (side * sd * (0.95 + 0.16 * es * sin(s * 47.0 + phs)) + nr * (swf - 0.15 + 0.42 * es * fr));
        N = normalize(nr - side * sign(sd) * 0.45 + tg * 0.6 * es * cos(s * 34.0 + phs - uTime * 0.7));
        alpha = smoothstep(1.0, 0.80, s);
    } else {                               // ---- 縁の細い触手
        float s = position.x, th = position.z;
        float g = th / (2.0 * PI) * float(NGD);
        int k0 = int(floor(g)); float f = g - float(k0);
        int k1 = k0 + 1; if (k1 >= NGD) k1 -= NGD;
        int b0 = ${COL_GD} + k0 * NT, b1 = ${COL_GD} + k1 * NT;
        vec3 p = prof(1.0, th, turn);
        vec3 root = C + R * qrot(q, vec3(p.x * cos(th), p.y, p.x * sin(th)));
        vec3 r0 = T(b0).xyz, r1 = T(b1).xyz;
        float len = 0.45 + 0.55 * prm.w, ss = s * len;
        float s2 = min(ss + 0.06, 1.0);
        vec3 pa = mix(chain(b0, NT, ss) - r0, chain(b1, NT, ss) - r1, f);
        vec3 pb = mix(chain(b0, NT, s2) - r0, chain(b1, NT, s2) - r1, f);
        float wa = prm.w * 40.0 + uTime * 0.9 - s * 5.0;
        vec3 wig = vec3(sin(wa), 0.0, cos(wa * 1.13)) * 0.035 * R * s;
        P = root + pa + wig;
        vec3 tg = pb - pa + vec3(0.0, -1e-5, 0.0);
        vec3 V = uEye - P; float dist = length(V);
        vec3 side = normalize(cross(tg, V) + vec3(1e-6));
        float w = R * 0.0036 * (1.0 - 0.65 * s);
        float wp = max(w, uPix * dist * 0.75);                            // 遠くでも1ピクセルは確保し、薄さで補う
        P += side * position.y * wp;
        N = V / dist;
        alpha = (w / wp) * (1.0 - 0.75 * s);
    }
    vP = P; vN = N; vA = A;
    vB = vec4(aux, alpha, exp(-waterPath(P) * 0.075), rr);
    vC = vec3(t2.y, t2.z, R);
    gl_Position = viewProjection * vec4(P, 1.0);
}`;

const JELLY_FS = GLSL_COMMON + `
#define PI 3.14159265
varying vec3 vP;
varying vec3 vN;
varying vec4 vA;
varying vec4 vB;
varying vec3 vC;
float aaLine(float d, float w, float f){ return (1.0 - smoothstep(w, w + f * 1.5, d)) * min(1.0, w / f * 1.5 + 0.15); }

void main(void){
    vec3 V = normalize(uEye - vP);
    vec3 N = normalize(vN);
    float ndv = abs(dot(N, V));
    float edge = 1.0 - ndv;
    int part = int(vA.z + 0.5);
    float u = vA.x, th = vA.y;
    float fu = fwidth(u) + 1e-5, ft = fwidth(th);          // 微分は分岐の外で取る(WebGPU対応)
    vec3 L = normalize(vec3(0.15, 1.0, -0.25));
    float ln = dot(N, L);
    float lit = 0.62 + 0.38 * abs(ln);
    float depth = clamp(0.5 - vP.y / (2.0 * uHalf.y), 0.0, 1.0);
    float amb = mix(1.15, 0.62, depth);                                    // 深いほど暗い
    vec3 body = mix(vec3(0.80, 0.91, 1.0), vec3(1.0, 0.86, 0.93), vC.x);   // 青白い～ほんのり桃色
    vec3 lightC = mix(uLight, vec3(1.0), 0.42);
    vec3 col; float a;

    if (part == 0) {
        // 外側 : 寒天質を斜めに見通すほど厚く、白く見える
        float c = caustic(vP.xz * 1.1, uTime * 0.6) * max(ln, 0.0);
        float speck = smoothstep(0.93, 1.0, sin(th * 57.0 + sin(u * 31.0) * 3.0) * sin(u * 83.0 + th * 5.0));
        a = 0.045 + 0.40 * pow(edge, 2.6) + 0.035 * c + 0.05 * speck * (1.0 - edge);
        vec3 H = normalize(L + V);
        float sp = pow(max(dot(N, H), 0.0), 180.0);
        col = body * lit;
        a += sp * 0.16; col += sp * 1.0;
    } else if (part == 1) {
        // 内側 : 放射管(まっすぐな管と枝分かれする管が交互)と環状管
        float x = th / (PI / 8.0);
        float id = floor(x + 0.5);
        float d = abs(x - id) * (PI / 8.0);
        float o1 = 0.30 * max(u - 0.46, 0.0), o2 = 0.26 * max(u - 0.64, 0.0);
        float dl = d;
        if (mod(id, 2.0) < 0.5) {
            float e1 = abs(d - o1);
            dl = min(d, min(e1, min(abs(d - o1 - o2), abs(d - max(o1 - o2, 0.0)))));
        }
        float can = aaLine(dl * max(vB.w, 0.05), 0.0042, ft * vB.w + fu * 0.3 + 1e-5) * smoothstep(0.36, 0.46, u);
        float ring = aaLine(abs(u - 0.965), 0.006, fu);
        float muscle = (0.5 + 0.5 * sin(u * 210.0)) * smoothstep(0.55, 0.8, u) * (1.0 - smoothstep(0.90, 0.96, u));
        float rim = smoothstep(0.93, 1.0, u);
        float stomach = smoothstep(0.46, 0.20, u);
        a = 0.050 + 0.20 * pow(edge, 2.2) + 0.17 * can + 0.16 * ring + 0.030 * muscle * vC.y + 0.16 * rim + 0.05 * stomach;
        col = body * lit * (1.0 + 0.35 * can);
    } else if (part == 2) {
        // 生殖腺
        vec3 gc = mix(vec3(0.97, 0.93, 0.96), vec3(1.0, 0.56, 0.74), 0.25 + 0.65 * vC.x);
        a = 0.13 + 0.42 * pow(edge, 1.6);
        col = gc * (lit + 0.15);
    } else if (part == 3) {
        // 口腕 : ひだの縁ほど白い
        float es = abs(th);
        a = (0.085 + 0.30 * pow(es, 3.0) + 0.14 * pow(edge, 2.0) + 0.10 * (1.0 - smoothstep(0.0, 0.10, es))) * vB.y;
        a *= smoothstep(0.0, 0.10, u) * 0.6 + 0.4;
        col = mix(body, vec3(1.0, 0.95, 0.95), 0.4) * lit;
    } else {
        a = 0.62 * vB.y;
        col = body * 0.95;
    }
    a = clamp(a, 0.0, 1.0);
    vec3 rgb = col * lightC * amb * a * vB.z;
    // 乗算済みアルファ。背後を隠す量を減らして、発光するような透明感にする
    gl_FragColor = vec4(rgb, a * 0.45 * vB.z);
}`;

// 水槽の内壁
const WALL_VS = `
precision highp float;
attribute vec3 position; attribute vec3 normal;
uniform mat4 world; uniform mat4 viewProjection;
varying vec3 vP; varying vec3 vN;
void main(void){ vec4 p = world * vec4(position, 1.0); vP = p.xyz; vN = normal; gl_Position = viewProjection * p; }`;
const WALL_FS = GLSL_COMMON + `
varying vec3 vP; varying vec3 vN;
void main(void){
    float y = vP.y / uHalf.y;                                   // -1:底 1:水面
    float g = exp(-(1.0 - y) * 1.15);
    vec2 q = vec2(vP.x / uHalf.x, y - 0.25);
    float glow = exp(-dot(q, q) * 1.3);
    vec3 deep = uLight * vec3(0.10, 0.16, 0.30);
    vec3 c = deep * (0.06 + 0.50 * glow) + uLight * uLight * 0.15 * g;
    if (abs(vN.y) > 0.5) {
        float k = vP.y < 0.0 ? 0.13 : 0.55;
        c = deep * 0.28 + uLight * k * caustic(vP.xz * 0.85, uTime * 0.55) * (vP.y < 0.0 ? 0.55 : 0.8);
    } else {
        c += uLight * 0.045 * caustic(vec2(vP.x + vP.z, vP.y * 0.6) * 0.8, uTime * 0.5) * g * 2.0;
    }
    c *= exp(-waterPath(vP) * 0.028);
    gl_FragColor = vec4(c, 1.0);
}`;
// 差し込む光の筋
const SHAFT_FS = GLSL_COMMON + `
varying vec3 vP; varying vec3 vN;
void main(void){
    float y = vP.y / uHalf.y;
    float x = vP.x + (uHalf.y - vP.y) * 0.22 + vP.z * 1.7;
    float s = sin(x * 1.3 + uTime * 0.13) * sin(x * 0.53 - uTime * 0.09) + 0.5 * sin(x * 2.9 - uTime * 0.21) * sin(x * 1.7 + 1.0);
    s = smoothstep(0.15, 1.2, s);
    float side = smoothstep(1.0, 0.75, abs(vP.x) / uHalf.x);
    float f = s * exp(-(1.0 - y) * 0.9) * side * smoothstep(1.0, 0.62, y);
    f *= abs(normalize(uEye - vP).z);
    gl_FragColor = vec4(uLight * f * 0.085, 0.0);
}`;
// 部屋の床(水槽の光が落ちる)
const FLOOR_FS = GLSL_COMMON + `
varying vec3 vP; varying vec3 vN;
void main(void){
    vec2 d = max(abs(vP.xz) - uHalf.xz, 0.0);
    float l = length(d);
    float k = 0.050 * exp(-l * 0.22) + 0.010 * exp(-l * 0.06);
    gl_FragColor = vec4(uLight * k, 1.0);
}`;
// 前面ガラスのわずかな映り込み
const GLASS_FS = GLSL_COMMON + `
varying vec3 vP; varying vec3 vN;
void main(void){
    vec3 V = normalize(uEye - vP);
    float f = pow(1.0 - abs(dot(V, normalize(vN))), 4.0);
    float s = smoothstep(0.35, 0.0, abs(fract((vP.x + vP.z + vP.y * 0.55) * 0.045 + 0.25) - 0.5) - 0.06);
    gl_FragColor = vec4(uLight * (f * 0.10 + s * 0.006), 0.0);
}`;
// 水中を漂う細かな粒
const SNOW_VS = GLSL_COMMON + `
attribute vec3 position; attribute vec3 normal;
uniform mat4 viewProjection; uniform mat4 view;
varying vec2 vQ; varying float vF;
void main(void){
    vec3 p = position * uHalf;
    p.y = mod(p.y + uHalf.y - uTime * (0.03 + 0.05 * normal.z), 2.0 * uHalf.y) - uHalf.y;
    p.x += 0.35 * sin(uTime * 0.11 + position.y * 20.0);
    p.z += 0.25 * cos(uTime * 0.09 + position.x * 20.0);
    p = clamp(p, -uHalf * 0.98, uHalf * 0.98);
    vec3 rt = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);
    float s = 0.010 + 0.016 * normal.z;
    vQ = normal.xy; vF = (0.25 + 0.75 * normal.z) * exp(-waterPath(p) * 0.10);
    gl_Position = viewProjection * vec4(p + (rt * normal.x + up * normal.y) * s, 1.0);
}`;
const SNOW_FS = GLSL_COMMON + `
varying vec2 vQ; varying float vF;
void main(void){ float d = smoothstep(1.0, 0.1, length(vQ)); gl_FragColor = vec4(mix(uLight, vec3(1.0), 0.4) * d * vF * 0.30, 0.0); }`;

// ---------------------------------------------------------------------
//  クラゲの群れのシミュレーション(CPU)
// ---------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const rndEdge = () => { const v = rnd(-1, 1); return Math.sign(v) * Math.pow(Math.abs(v), 0.6); };   // 端寄りの乱数(群れが中央に固まらないように)
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 拍動の波形 : すばやく縮み、ゆっくり開き、少し行き過ぎてから休む
function pulseWave(ph) {
    const p = ph - Math.floor(ph);
    if (p < 0.27) return sstep(0, 0.27, p);
    if (p < 0.80) return 1 - 1.09 * sstep(0.27, 0.80, p);
    return -0.09 * (1 - sstep(0.80, 1.0, p));
}

class JellySwarm {
    constructor() {
        this.data = new Float32Array(TEX_W * MAX_JELLY * 4);
        this.list = [];
        this.time = 0;
        // 断面の傾き : ゆるんだ時(皿形)と縮んだ時(釣鐘形)
        this.aR = new Float32Array(NP); this.aC = new Float32Array(NP); this.lag = new Float32Array(NP);
        for (let i = 0; i < NP; i++) {
            const u = i / (NP - 1);
            this.aR[i] = 0.16 * u + 1.02 * Math.pow(u, 2.6);
            this.aC[i] = 0.62 * u + 1.28 * Math.pow(u, 1.9);
            this.lag[i] = 0.03 * u + 0.13 * Math.pow(u, 3.5);   // 縁ほど遅れて動く
        }
    }

    reset(n) {
        const [s0, s1] = CFG.size(n), T = CFG.tank;
        this.list = [];
        for (let k = 0; k < n; k++) {
            const R = rnd(s0, s1);
            const j = {
                R, row: k,
                x: n === 1 ? 0 : rnd(-0.5, 0.5) * (T.w - 3 * R), y: n === 1 ? -0.6 : rnd(-0.42, 0.5) * (T.h - 3 * R), z: n === 1 ? 0 : rnd(-0.5, 0.5) * (T.d - 3 * R),
                vx: 0, vy: 0, vz: 0,                             // 速度
                q: [0, 0, 0, 1], wx: 0, wy: 0, wz: 0,            // 姿勢と角速度
                phase: Math.random(), hz: CFG.pulseHz / Math.sqrt(R) * rnd(0.88, 1.12),
                amp: 1, area: 0.7, scare: 0,
                swim: true, timer: rnd(4, 16),
                gx: rndEdge(), gy: rndEdge(), gz: rndEdge(), // 目的地(水槽の内寸に対する割合)
                spin: rnd(-0.06, 0.06), tint: Math.pow(Math.random(), 1.5), turn: 0, asym: 0,
                A: new Float32Array(NP * 3), B: new Float32Array(NP * 3),
                p: new Float32Array((NARM * NA + NGD * NT) * 3), o: null, jet: 0
            };
            // 初期姿勢 : 少し傾ける
            const ta = rnd(0, 6.283), tl = rnd(0, 0.35);
            j.q = [Math.cos(ta) * Math.sin(tl), 0, Math.sin(ta) * Math.sin(tl), Math.cos(tl)];
            this.profile(j);
            this.initChains(j);
            this.list.push(j);
        }
        for (let i = 0; i < 150; i++) this.step(1 / 60);         // 触手がなじむまで先に進めておく
        this.write();
    }

    // 傘の断面を作る。各点の「傾き」を拍動で変え、積分して形にする(=長さが変わらない)
    profile(j) {
        const ds = 1 / (NP - 1);
        for (let side = 0; side < 2; side++) {
            const out = side ? j.B : j.A;
            const amp = j.amp * (side ? 1 + j.asym : 1 - j.asym);
            let r = 0, y = 0, a0 = 0, sw = 0, sy = 0;
            for (let i = 0; i < NP; i++) {
                const c = amp * pulseWave(j.phase - this.lag[i]);
                const a = this.aR[i] + (this.aC[i] - this.aR[i]) * c;
                if (i > 0) { const m = 0.5 * (a + a0); r += Math.cos(m) * ds; y -= Math.sin(m) * ds; }
                a0 = a;
                out[i * 3] = r; out[i * 3 + 1] = y; out[i * 3 + 2] = a;
                sw += r; sy += r * y;
            }
            j[side ? 'cB' : 'cA'] = sy / sw;
        }
        const cy = 0.5 * (j.cA + j.cB);                          // 重心の高さを原点に合わせる
        for (let i = 0; i < NP; i++) { j.A[i * 3 + 1] -= cy; j.B[i * 3 + 1] -= cy; }
    }

    rot(q, x, y, z, o) {
        const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
        o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty;
        o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz;
        o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx;
        return o;
    }

    // 鎖の付け根(ワールド座標)と、付け根での伸びる向き
    anchor(j, c, pos, dir) {
        if (c < NARM) {
            const th = c * Math.PI / 2, cx = Math.cos(th), sz = Math.sin(th);
            this.rot(j.q, 0.075 * cx, j.A[1] - 0.03, 0.075 * sz, pos);
            this.rot(j.q, 0.42 * cx, -0.9, 0.42 * sz, dir);
        } else {
            const th = (c - NARM) / NGD * Math.PI * 2, cx = Math.cos(th), sz = Math.sin(th);
            const w = 0.5 + 0.5 * Math.cos(th - j.turn), e = (NP - 1) * 3;
            const r = j.A[e] + (j.B[e] - j.A[e]) * w, y = j.A[e + 1] + (j.B[e + 1] - j.A[e + 1]) * w, a = j.A[e + 2] + (j.B[e + 2] - j.A[e + 2]) * w;
            this.rot(j.q, r * cx, y, r * sz, pos);
            this.rot(j.q, Math.cos(a) * cx, -Math.sin(a), Math.cos(a) * sz, dir);
        }
        pos[0] = j.x + pos[0] * j.R; pos[1] = j.y + pos[1] * j.R; pos[2] = j.z + pos[2] * j.R;
    }

    initChains(j) {
        const P = [0, 0, 0], D = [0, 0, 0];
        let b = 0;
        for (let c = 0; c < NARM + NGD; c++) {
            const n = c < NARM ? NA : NT, seg = j.R * (c < NARM ? CFG.armLength : CFG.tentacleLength) / (n - 1);
            this.anchor(j, c, P, D);
            for (let i = 0; i < n; i++, b += 3) {
                j.p[b] = P[0] + D[0] * seg * i * 0.3; j.p[b + 1] = P[1] - seg * i; j.p[b + 2] = P[2] + D[2] * seg * i * 0.3;
            }
        }
        j.o = j.p.slice();
    }

    // 水槽の中のゆるい流れ(縦に回る循環流)
    flowAt(x, y, z, o) {
        const X = x / CFG.tank.w * 2, Y = y / CFG.tank.h * 2, F = CFG.flow, t = this.time;
        o[0] = F * (1 - X * X) * Math.sin(Y * 1.57) + 0.03 * Math.sin(z * 0.9 + t * 0.21);
        o[1] = -F * 0.6 * (1 - Y * Y) * Math.sin(X * 1.57) + 0.02 * Math.sin(x * 0.7 + t * 0.17);
        o[2] = 0.035 * Math.sin(x * 0.5 + y * 0.8 + t * 0.13);
        return o;
    }

    step(h) {
        this.time += h;
        const L = this.list, T = CFG.tank, fl = [0, 0, 0], up = [0, 0, 0], ld = [0, 0, 0], P = [0, 0, 0], D = [0, 0, 0];

        // 個体どうしがぶつからないように、やわらかく押し合う
        for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
            const A = L[a], B = L[b], dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z;
            const m = (A.R + B.R) * 0.95, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < m * m && d2 > 1e-6) {
                const d = Math.sqrt(d2), f = (1 - d / m) * 0.9 * h / d;
                A.vx -= dx * f; A.vy -= dy * f; A.vz -= dz * f;
                B.vx += dx * f; B.vy += dy * f; B.vz += dz * f;
            }
        }

        for (const j of L) {
            const R = j.R;
            // --- 気まぐれ : 泳ぐ時間と、ほとんど漂うだけの時間を行き来する
            j.timer -= h; j.scare = Math.max(0, j.scare - h);
            if (j.timer < 0) {
                j.swim = !j.swim; j.timer = j.swim ? rnd(9, 22) : rnd(2.5, 6);
                if (j.swim) { j.gx = rndEdge() * 1.1; j.gy = rndEdge() * 1.15 - 0.15; j.gz = rndEdge() * 1.1; }
            }
            const mx = T.w / 2 - 1.5 * R, my = T.h / 2 - 1.2 * R, mz = T.d / 2 - 1.35 * R, by = -T.h / 2 + 2.0 * R;
            const px = j.x / mx, pz = j.z / mz;
            // 目的地が下にある時や水面が近い時は、拍動を弱めて沈むのを待つ(ミズクラゲは下へはほとんど泳がない)
            const gap = (by + (my - by) * (j.gy * 0.5 + 0.5) - j.y) / R, top = (j.y - my + 1.2 * R) / (1.2 * R);
            const act = j.scare > 0 ? 1.15 : !j.swim || gap < -0.5 || top > 0.4 ? 0.36 : 1;
            j.amp += (act - j.amp) * h * 0.9;
            j.phase += h * j.hz * (j.scare > 0 ? 1.7 : 0.7 + 0.3 * Math.min(1, j.amp));

            // --- 泳ぎたい向き : 目的地へ。ただし傘はおおむね上向き、壁が近ければ内側へ
            let tx = (j.gx * mx - j.x) / R, ty = gap, tz = (j.gz * mz - j.z) / R;
            const gl = Math.max(1.5, Math.hypot(tx, ty, tz)); tx /= gl; tz /= gl; ty = Math.max(-0.1, ty / gl) + 0.55;
            tx -= 0.9 * px * Math.abs(px) * px * px; tz -= 0.9 * pz * Math.abs(pz) * pz * pz;
            if (top > 0) ty -= 0.7 * Math.min(1, top);
            let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;

            // --- 傘の形と、縁が閉じる速さ
            this.profile(j);
            const e = (NP - 1) * 3, rm = 0.5 * (j.A[e] + j.B[e]), area = rm * rm;
            const dA = (area - j.area) / h; j.area = area;
            const squeeze = Math.min(1.5, Math.max(0, -dA));
            this.rot(j.q, 0, 1, 0, up);

            // --- 向きを変える : 縮む時だけ舵が効く。曲がる側を強く縮める
            const cx = up[1] * tz - up[2] * ty, cy = up[2] * tx - up[0] * tz, cz = up[0] * ty - up[1] * tx;
            const k = (0.10 + 1.25 * squeeze) * h / Math.sqrt(R);
            const spin = j.spin * h;
            j.wx += cx * k + up[0] * spin * 0.5; j.wy += cy * k + up[1] * spin * 0.5; j.wz += cz * k + up[2] * spin * 0.5;
            const wd = Math.exp(-h * 1.15); j.wx *= wd; j.wy *= wd; j.wz *= wd;
            const q = j.q, hx = j.wx * h * 0.5, hy = j.wy * h * 0.5, hz = j.wz * h * 0.5;
            const nx = q[0] + hx * q[3] + hy * q[2] - hz * q[1], ny = q[1] + hy * q[3] + hz * q[0] - hx * q[2];
            const nz = q[2] + hz * q[3] + hx * q[1] - hy * q[0], nw = q[3] - hx * q[0] - hy * q[1] - hz * q[2];
            const ql = 1 / Math.hypot(nx, ny, nz, nw); q[0] = nx * ql; q[1] = ny * ql; q[2] = nz * ql; q[3] = nw * ql;
            // 目標方向を体の座標に直し、傘の左右差に反映
            const iq = [-q[0], -q[1], -q[2], q[3]]; this.rot(iq, tx, ty, tz, ld);
            const want = Math.min(0.30, 0.36 * Math.hypot(ld[0], ld[2]));
            j.asym += (want - j.asym) * h * 1.5;
            let da = Math.atan2(ld[2], ld[0]) - j.turn; da -= Math.round(da / 6.28318) * 6.28318;
            j.turn += da * Math.min(1, h * 1.5);

            // --- 推力 : 閉じる速さの2乗。開く時にも渦の反動でわずかに進む
            const acc = R * (CFG.thrust * squeeze * squeeze + 0.10 * Math.max(0, dA));
            j.vx += up[0] * acc * h; j.vy += up[1] * acc * h; j.vz += up[2] * acc * h;
            j.jet += (squeeze - j.jet) * Math.min(1, h * 7);

            // --- 水の抵抗(流れに対する相対速度)。横向きの方が抵抗が大きい
            this.flowAt(j.x, j.y, j.z, fl);
            let rx = j.vx - fl[0], ry = j.vy - fl[1] + CFG.sink, rz = j.vz - fl[2];
            const ax = rx * up[0] + ry * up[1] + rz * up[2], sp = Math.hypot(rx, ry, rz) / R;
            const ka = 1 - Math.exp(-h * (0.55 + 0.9 * sp)), kl = 1 - Math.exp(-h * (1.3 + 1.8 * sp));
            j.vx -= up[0] * ax * ka + (rx - up[0] * ax) * kl;
            j.vy -= up[1] * ax * ka + (ry - up[1] * ax) * kl;
            j.vz -= up[2] * ax * ka + (rz - up[2] * ax) * kl;
            // 壁の手前でやわらかく止める
            if (Math.abs(j.x) > mx) j.vx -= (j.x - Math.sign(j.x) * mx) * 5 * h;
            if (Math.abs(j.z) > mz) j.vz -= (j.z - Math.sign(j.z) * mz) * 5 * h;
            if (j.y > my) j.vy -= (j.y - my) * 5 * h;
            if (j.y < by) j.vy += (by - j.y) * 3 * h;
            j.x += j.vx * h; j.y += j.vy * h; j.z += j.vz * h;

            // --- 口腕と触手 : 水に引きずられる鎖
            const p = j.p, o = j.o, wake = j.jet * R * 0.95;
            let b = 0;
            for (let c = 0; c < NARM + NGD; c++) {
                const arm = c < NARM, n = arm ? NA : NT;
                const seg = R * (arm ? CFG.armLength : CFG.tentacleLength) / (n - 1), s2 = seg * seg;
                const kd = 1 - Math.exp(-h * (arm ? 4.5 : 6.5)), kb = arm ? 0.030 : 0.045, sink = arm ? 0.16 : 0.11;
                this.anchor(j, c, P, D);
                o[b] = p[b]; o[b + 1] = p[b + 1]; o[b + 2] = p[b + 2];
                p[b] = P[0]; p[b + 1] = P[1]; p[b + 2] = P[2];
                for (let i = 1; i < n; i++) {
                    const a = b + i * 3, a1 = a - 3, a2 = i > 1 ? a - 6 : -1, s = i / (n - 1);
                    let vx = (p[a] - o[a]) / h, vy = (p[a + 1] - o[a + 1]) / h, vz = (p[a + 2] - o[a + 2]) / h;
                    // 周囲の水 = 循環流 + 傘が押し出す下向きの噴流 + 小さなゆらぎ
                    const w = wake * (arm ? 1 - 0.6 * s : 0.55 * (1 - s)), wb = this.time * 0.8 + c * 1.9 + j.row * 2.3 - s * 4;
                    const fx = fl[0] - up[0] * w + 0.05 * Math.sin(wb), fy = fl[1] - up[1] * w - sink * (arm ? 1 : 0.8), fz = fl[2] - up[2] * w + 0.05 * Math.cos(wb * 0.9);
                    vx += (fx - vx) * kd; vy += (fy - vy) * kd; vz += (fz - vz) * kd;
                    o[a] = p[a]; o[a + 1] = p[a + 1]; o[a + 2] = p[a + 2];
                    let x = p[a] + vx * h, y = p[a + 1] + vy * h, z = p[a + 2] + vz * h;
                    // 曲げの硬さ(根元ほど強い)
                    let ex = D[0], ey = D[1], ez = D[2];
                    if (a2 >= 0) { ex = (p[a1] - p[a2]) / seg; ey = (p[a1 + 1] - p[a2 + 1]) / seg; ez = (p[a1 + 2] - p[a2 + 2]) / seg; }
                    const bk = kb * (i === 1 ? 2.5 : 1 - 0.7 * s);
                    x += (p[a1] + ex * seg - x) * bk; y += (p[a1 + 1] + ey * seg - y) * bk; z += (p[a1 + 2] + ez * seg - z) * bk;
                    // 長さの拘束
                    const dx = x - p[a1], dy = y - p[a1 + 1], dz = z - p[a1 + 2], d2 = dx * dx + dy * dy + dz * dz;
                    if (d2 > s2 || d2 < s2 * 0.6) {
                        const f = (d2 > s2 ? seg : seg * 0.775) / Math.sqrt(d2 + 1e-12);
                        x = p[a1] + dx * f; y = p[a1 + 1] + dy * f; z = p[a1 + 2] + dz * f;
                    }
                    p[a] = x; p[a + 1] = y; p[a + 2] = z;
                }
                b += n * 3;
            }
        }
    }

    // 結果をテクスチャ用の配列へ
    write() {
        const d = this.data;
        for (const j of this.list) {
            let w = j.row * TEX_W * 4;
            d[w] = j.x; d[w + 1] = j.y; d[w + 2] = j.z; d[w + 3] = j.R;
            d[w + 4] = j.q[0]; d[w + 5] = j.q[1]; d[w + 6] = j.q[2]; d[w + 7] = j.q[3];
            d[w + 8] = j.turn; d[w + 9] = j.tint; d[w + 10] = Math.max(0, j.amp * pulseWave(j.phase)); d[w + 11] = 0;
            w += COL_PA * 4;
            for (let i = 0; i < NP * 3; i += 3, w += 4) { d[w] = j.A[i]; d[w + 1] = j.A[i + 1]; d[w + 2] = j.A[i + 2]; }
            for (let i = 0; i < NP * 3; i += 3, w += 4) { d[w] = j.B[i]; d[w + 1] = j.B[i + 1]; d[w + 2] = j.B[i + 2]; }
            for (let i = 0; i < j.p.length; i += 3, w += 4) { d[w] = j.p[i]; d[w + 1] = j.p[i + 1]; d[w + 2] = j.p[i + 2]; }
        }
    }
}

// ---------------------------------------------------------------------
//  クラゲ1匹分のメッシュ(位置ではなく「どの部位のどこか」を持たせる)
// ---------------------------------------------------------------------
function buildJellyMesh(scene, name, hi) {
    const pos = [], prm = [], idx = [];
    const grid = (nu, nv, f) => {
        const s = pos.length / 3;
        for (let i = 0; i <= nu; i++) for (let k = 0; k <= nv; k++) f(i / nu, k / nv);
        for (let i = 0; i < nu; i++) for (let k = 0; k < nv; k++) {
            const a = s + i * (nv + 1) + k, b = a + nv + 1;
            idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    };
    const TAU = Math.PI * 2, seg = hi ? 96 : 56, armRows = hi ? 140 : 48, nTen = hi ? 260 : 96, tRows = hi ? 9 : 6;
    // 描く順 : 触手 → 内側の傘 → 口腕 → 生殖腺 → 外側の傘
    for (let t = 0; t < nTen; t++) {
        const th = (t + Math.random() * 0.6) / nTen * TAU, r = Math.random();
        grid(tRows, 1, (s, v) => { pos.push(s, v * 2 - 1, th); prm.push(4, 0, 0, r); });
    }
    grid(NP - 1, seg, (u, v) => { pos.push(u, v * TAU, 0); prm.push(1, 0, 0, 0.3); });
    for (let a = 0; a < NARM; a++) { const r = Math.random(); grid(armRows, 6, (s, v) => { pos.push(s, v * 2 - 1, a); prm.push(3, 0, 0, r); }); }
    for (let g = 0; g < 4; g++) grid(hi ? 110 : 36, hi ? 10 : 6, (t, v) => { pos.push(t, v * TAU, g); prm.push(2, 0, 0, 0); });
    grid(NP - 1, seg, (u, v) => { pos.push(u, v * TAU, 0); prm.push(0, 0, 0, 0.3); });

    const m = new BABYLON.Mesh(name, scene);
    m.setVerticesData("position", new Float32Array(pos), false, 3);
    m.setVerticesData("prm", new Float32Array(prm), false, 4);
    m.setIndices(idx);
    m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.doNotSyncBoundingInfo = true;
    return m;
}

// ---------------------------------------------------------------------
//  シーン
// ---------------------------------------------------------------------
export const createScene = function () {
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0.0012, 0.0016, 0.003, 1);
    const TK = CFG.tank, half = new BABYLON.Vector3(TK.w / 2, TK.h / 2, TK.d / 2);

    // --- カメラ(3D用と、にじみの影響を受けないUI用)
    const camera = new BABYLON.ArcRotateCamera("cam", -Math.PI / 2 - 0.14, 1.50, 22, new BABYLON.Vector3(0, -0.2, 0), scene);
    camera.attachControl(engine.getRenderingCanvas(), true);
    camera.minZ = 0.1; camera.maxZ = 200;
    camera.lowerRadiusLimit = 3; camera.upperRadiusLimit = 45;
    camera.lowerBetaLimit = 0.5; camera.upperBetaLimit = 1.86;
    camera.wheelDeltaPercentage = 0.01; camera.pinchDeltaPercentage = 0.01; camera.panningSensibility = 0;
    const fitRadius = n => {
        const a = engine.getAspectRatio(camera), t = Math.tan(camera.fov / 2);
        const full = Math.max(TK.h * 0.66 / t, TK.w * 0.55 / (t * a)) + TK.d / 2;
        return n === 1 ? full * 0.72 : full;
    };
    const uiCam = new BABYLON.FreeCamera("ui", new BABYLON.Vector3(0, 0, -10), scene);
    uiCam.layerMask = 0x10000000;
    scene.activeCameras = [camera, uiCam];
    scene.cameraToUseForPointers = camera;

    // --- 共通のシェーダ設定
    const S = BABYLON.Effect.ShadersStore;
    S.jellyVertexShader = JELLY_VS; S.jellyFragmentShader = JELLY_FS;
    S.wallVertexShader = WALL_VS; S.wallFragmentShader = WALL_FS;
    S.shaftVertexShader = WALL_VS; S.shaftFragmentShader = SHAFT_FS;
    S.jfloorVertexShader = WALL_VS; S.jfloorFragmentShader = FLOOR_FS;
    S.jglassVertexShader = WALL_VS; S.jglassFragmentShader = GLASS_FS;
    S.snowVertexShader = SNOW_VS; S.snowFragmentShader = SNOW_FS;
    const mats = [];
    const mkMat = (name, attrs, blend, samplers) => {
        const m = new BABYLON.ShaderMaterial(name, scene, name, {
            attributes: attrs, samplers: samplers || [], needAlphaBlending: blend,
            uniforms: ["world", "view", "viewProjection", "uEye", "uTime", "uHalf", "uLight", "uPix"]
        });
        m.setVector3("uHalf", half);
        if (blend) { m.disableDepthWrite = true; m.alphaMode = BABYLON.Constants.ALPHA_PREMULTIPLIED; }
        mats.push(m);
        return m;
    };

    // --- 水槽
    const tank = BABYLON.MeshBuilder.CreateBox("tank", { width: TK.w, height: TK.h, depth: TK.d, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene);
    tank.material = mkMat("wall", ["position", "normal"], false);
    const glass = BABYLON.MeshBuilder.CreateBox("glass", { width: TK.w + 0.05, height: TK.h - 0.02, depth: TK.d + 0.05 }, scene);
    glass.material = mkMat("jglass", ["position", "normal"], true);
    glass.alphaIndex = 100;
    const shaftMat = mkMat("shaft", ["position", "normal"], true); shaftMat.backFaceCulling = false;
    for (let i = 0; i < 4; i++) {
        const s = BABYLON.MeshBuilder.CreatePlane("shaft" + i, { width: TK.w, height: TK.h }, scene);
        s.position.z = TK.d * (0.40 - i * 0.22); s.material = shaftMat; s.alphaIndex = i < 2 ? 1 : 20;
    }
    const floor = BABYLON.MeshBuilder.CreateGround("floor", { width: 160, height: 160 }, scene);
    floor.position.y = -TK.h / 2 - 1.6; floor.material = mkMat("jfloor", ["position", "normal"], false);
    const frameMat = new BABYLON.StandardMaterial("frame", scene);
    frameMat.diffuseColor = new BABYLON.Color3(0.05, 0.055, 0.065); frameMat.specularColor = new BABYLON.Color3(0.12, 0.13, 0.15);
    const lamp = new BABYLON.HemisphericLight("h", new BABYLON.Vector3(0.2, 1, -0.6), scene); lamp.intensity = 0.35;
    const bar = (w, h, d, x, y, z) => { const b = BABYLON.MeshBuilder.CreateBox("bar", { width: w, height: h, depth: d }, scene); b.position.set(x, y, z); b.material = frameMat; };
    bar(TK.w + 0.5, 1.6, TK.d + 0.5, 0, -TK.h / 2 - 0.83, 0);
    bar(TK.w + 0.5, 0.7, TK.d + 0.5, 0, TK.h / 2 + 0.38, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar(0.16, TK.h, 0.16, sx * (TK.w / 2 + 0.05), 0, sz * (TK.d / 2 + 0.05));

    // --- 漂う粒
    {
        const n = 420, p = [], q = [], id = [];
        for (let i = 0; i < n; i++) {
            const a = [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], s = Math.random();
            for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(...a); q.push(c[0], c[1], s); }
            id.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
        }
        const m = new BABYLON.Mesh("snow", scene);
        m.setVerticesData("position", new Float32Array(p), false, 3); m.setVerticesData("normal", new Float32Array(q), false, 3); m.setIndices(id);
        m.material = mkMat("snow", ["position", "normal"], true); m.material.backFaceCulling = false;
        m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.alphaIndex = 5;
    }

    // --- クラゲ
    const swarm = new JellySwarm();
    const dataTex = BABYLON.RawTexture.CreateRGBATexture(swarm.data, TEX_W, MAX_JELLY, scene, false, false,
        BABYLON.Constants.TEXTURE_NEAREST_SAMPLINGMODE, BABYLON.Constants.TEXTURETYPE_FLOAT);
    const jmat = mkMat("jelly", ["position", "prm", "jid"], true, ["uData"]);
    jmat.backFaceCulling = false; jmat.setTexture("uData", dataTex);
    const meshes = {};
    let active = null, order = null, count = 0;
    const setCount = n => {
        count = Math.min(n, MAX_JELLY);
        const key = count <= 8 ? "hi" : "lo";                    // 少数なら細かいメッシュ
        if (!meshes[key]) {
            meshes[key] = buildJellyMesh(scene, "jelly_" + key, key === "hi");
            meshes[key].material = jmat; meshes[key].alphaIndex = 10;
        }
        for (const k in meshes) meshes[k].setEnabled(k === key);
        active = meshes[key];
        const mtx = new Float32Array(count * 16);
        for (let i = 0; i < count; i++) mtx[i * 16] = mtx[i * 16 + 5] = mtx[i * 16 + 10] = mtx[i * 16 + 15] = 1;
        order = new Float32Array(count).map((_, i) => i);
        active.thinInstanceSetBuffer("matrix", mtx, 16, true);
        active.thinInstanceSetBuffer("jid", order, 1, false);
        swarm.reset(count); dataTex.update(swarm.data);
        camera.radius = fitRadius(count);
    };

    // --- 照明の色
    const LIGHTS = { "青": [0.16, 0.50, 1.0], "紫": [0.58, 0.26, 1.0], "桃": [1.0, 0.28, 0.58], "白": [0.62, 0.82, 1.0], "自動": null };
    let lightKey = "青";
    const light = new BABYLON.Vector3(...LIGHTS["青"]), goal = light.clone();

    // --- にじみ(ブルーム)
    const pipe = new BABYLON.DefaultRenderingPipeline("p", true, scene, [camera]);
    pipe.samples = 4;
    pipe.bloomEnabled = true; pipe.bloomThreshold = 0.35; pipe.bloomWeight = CFG.bloom; pipe.bloomKernel = 72; pipe.bloomScale = 0.5;
    pipe.imageProcessing.toneMappingEnabled = true;
    pipe.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;
    pipe.imageProcessing.exposure = 1.25;
    pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.6;

    // --- クリックしたクラゲを驚かせる
    scene.onPointerObservable.add(info => {
        if (info.type !== BABYLON.PointerEventTypes.POINTERTAP) return;
        const ray = scene.createPickingRay(scene.pointerX, scene.pointerY, BABYLON.Matrix.Identity(), camera);
        let best = null, bt = 1e9;
        for (const j of swarm.list) {
            const v = new BABYLON.Vector3(j.x, j.y, j.z).subtract(ray.origin), t = BABYLON.Vector3.Dot(v, ray.direction);
            if (t > 0 && t < bt && v.lengthSquared() - t * t < j.R * j.R) { bt = t; best = j; }
        }
        if (best) {
            best.scare = 4; best.swim = true; best.timer = 9;
            best.gx = best.x > 0 ? -1 : 1; best.gy = 1; best.gz = 1;            // 反対側の奥へ
        }
    });

    // --- 操作ボタン
    const ui = BABYLON.GUI.AdvancedDynamicTexture.CreateFullscreenUI("ui", true, scene);
    ui.layer.layerMask = 0x10000000;
    const col = new BABYLON.GUI.StackPanel(); col.verticalAlignment = 1; col.paddingBottom = "14px"; ui.addControl(col);
    const info = new BABYLON.GUI.TextBlock("info", ""); info.height = "22px"; info.color = "#9fc4e8"; info.fontSize = 13; col.addControl(info);
    const makeRow = (items, get, act) => {
        const row = new BABYLON.GUI.StackPanel(); row.isVertical = false; row.height = "40px"; col.addControl(row);
        const btns = items.map(([label, val]) => {
            const b = BABYLON.GUI.Button.CreateSimpleButton("b" + label, label);
            b.width = "62px"; b.height = "32px"; b.paddingLeft = b.paddingRight = "3px"; b.color = "#e4f1ff"; b.thickness = 1; b.cornerRadius = 8; b.fontSize = 14;
            b.onPointerClickObservable.add(() => { act(val); paint(); }); row.addControl(b);
            return [b, val];
        });
        const paint = () => btns.forEach(([b, v]) => { b.background = v === get() ? "#2b6cb0dd" : "#0b1a2ccc"; });
        paint();
    };
    setCount(CFG.startCount);
    makeRow(CFG.counts.map(n => [n + "匹", n]), () => count, setCount);
    makeRow(Object.keys(LIGHTS).map(k => [k, k]), () => lightKey, k => { lightKey = k; });

    // --- 毎フレームの処理
    let rest = 0, time = 0, tick = 0;
    scene.onBeforeRenderObservable.add(() => {
        const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
        time += dt; rest += dt;
        const h = 1 / 60; let moved = false;
        while (rest >= h) { swarm.step(h); rest -= h; moved = true; }
        if (moved) { swarm.write(); dataTex.update(swarm.data); }

        // 1匹の時は、カメラがゆっくり目で追う
        const j0 = swarm.list[0], solo = count === 1 ? 0.75 : 0, kt = Math.min(1, dt * 0.8), tg = camera.target;
        tg.x += (j0.x * solo - tg.x) * kt; tg.z += (j0.z * solo - tg.z) * kt;
        tg.y += ((count === 1 ? j0.y * solo - 0.9 : -0.2) - tg.y) * kt;

        // 奥から順に描く
        const c = camera.globalPosition, L = swarm.list;
        const dist = L.map(j => (j.x - c.x) ** 2 + (j.y - c.y) ** 2 + (j.z - c.z) ** 2);
        order.sort((a, b) => dist[b] - dist[a]);
        active.thinInstanceBufferUpdated("jid");

        const g = LIGHTS[lightKey];
        if (g) goal.set(g[0], g[1], g[2]);
        else { const a = time * 0.12; goal.set(0.45 + 0.42 * Math.sin(a), 0.38 + 0.16 * Math.sin(a * 0.7 + 2.0), 0.95); }
        BABYLON.Vector3.LerpToRef(light, goal, Math.min(1, dt * 1.6), light);
        const pix = 2 * Math.tan(camera.fov / 2) / engine.getRenderHeight();
        for (const m of mats) { m.setVector3("uEye", c); m.setFloat("uTime", time); m.setVector3("uLight", light); m.setFloat("uPix", pix); }
        if (tick++ % 30 === 0) info.text = count + "匹  /  " + engine.getFps().toFixed(0) + " fps";
    });

    scene.metadata = { swarm, camera, setCount, setLight: k => { lightKey = k; } };
    return scene;
};
