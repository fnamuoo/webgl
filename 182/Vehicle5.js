// =====================================================================
// Vehicle5.js  -  ドリフト向けタイヤモデル付きの車（旧 Vehicle4.js。段階 8 から名前を Vehicle5.js に）
//
//   Vehicle3.js（同じフォルダに置く）を土台に、次を追加したもの
//     ・荷重 × スリップ角で決まる横力（ピーク後に落ちる曲線、前後輪で別設定）
//     ・摩擦円：駆動・制動に使ったぶんだけ横グリップが減る（パワーオーバー）
//     ・低速時の安定化：「横速度を打ち消す力」と「タイヤが出せる力」の小さいほうを使う
//     ・エンジン（最大駆動力＋出力）、前後トルク配分、ブレーキ前後配分、空気抵抗・転がり抵抗
//     ・キーボード向け入力整形（アクセル・ブレーキの立ち上がり、速度感応ステア）
//     ・計測値（各輪のスリップ角・荷重・滑り判定、ドリフト角）
//   段階 2
//     ・サイドブレーキ（後輪ロック）
//     ・走行状態の管理（GRIP / ENTRY / DRIFT / RECOVER / SPIN）
//     ・自動カウンターステア（ドリフト中は前輪を進行方向へ。左右キーは「深く／浅く」）
//   段階 3
//     ・アシスト段階（easy / normal / expert）
//     ・旋回アシスト（グリップ走行中、ハンドル角に見合うヨー角速度まで回転を補う）
//     ・スピン防止（目標角を大きく超えたら回転を抑え、アクセルを絞る）
//     ・計測イベント（走行状態の変化、ドリフト 1 回ごとの時間・最大角・距離・スコア）
//   段階 4
//     ・ホイールの回転状態（角速度）とスリップ率による前後力：空転・ロック・ABS
//     ・デファレンシャル（オープン / LSD）
//     ・wheelSpin: false で段階 3 までのモデルに戻せる
//   段階 5
//     ・路面の材質（SURFACES）：メッシュごとに setSurface(mesh, "dirt") などで指定
//     ・ダウンフォース（速度² に比例、前後配分）
//     ・坂の重力の倍率 slopeGravityScale（重力のうち路面に沿った成分だけを強める）
//   段階 8（Vehicle5.js に改名）
//     ・速度リミッター engine.maxSpeed（既定 null = なし）。newmover では使っていない（300 km/h ぴったりで止まると不自然なため。tune.speedLimit で使える）
//   段階 7
//     ・「曲がる速さの指示」の層（yawControl）：左右キーを曲がる速さ（ヨー角速度）の指示として受け、
//       タイヤの限界（aLat）までで抑えて、舵角は自動で決める。アシスト段階で ON/OFF（expert は OFF）
//       サイドブレーキ・クイックターン中は外れる。層が働いている間は旋回アシストを止める（スピン防止は残す）
//     ・速度感応ステアの下限を速度で変える（minSteerDeg → minSteerDegFast）
//     ・自動カウンターステア：ドリフト角が exitDeg を下回ったら、または反対側へ振り返したら、すぐ止める
//   段階 6
//     ・wheelCast: "sphere" で、ホイール半径の球のシェイプキャストで接地判定（段差・凹凸に強い）
//     ・オフロード用プリセット offroad、未舗装路で摩擦が落ちにくいタイヤ（looseGrip）
////   追加
//     ・クイックターン：quick（Ctrl）＋左右で、物理を無視して車体を強引に素早く回す
//     ・プリセット：drift(FR) / grip(4WD) / lightFR / slipFF / heavy4WD
//     ・contactResolver：物理メッシュを使わずに接地を判定する関数（高さ関数・道路データなどで走らせる）
//
// 使い方
//   import { createDriftCar } from "./Vehicle4.js";
//   const car = createDriftCar(scene, { preset: "drift" });   // "drift" | "grip"
//   scene.onBeforeRenderObservable.add(() => {
//       car.setKeys({ up, down, left, right, brake, handbrake, quick });  // キーの押下状態（true/false）
//       car.update();
//   });
//   // アナログ入力なら setKeys の代わりに car.setInput({ throttle, steer, brake })
// =====================================================================

// import { RaycastVehicle, RaycastCar, createRaycastCar, fourWheelLayout } from "./Vehicle3.js";
import { RaycastVehicle, RaycastCar, createRaycastCar, fourWheelLayout } from "https://cdn.jsdelivr.net/gh/fnamuoo/webgl@main/182/Vehicle3.js";

const { Vector3, Quaternion } = BABYLON;
const _ShapeCastResult = BABYLON.ShapeCastResult;
const _PhysicsShapeSphere = BABYLON.PhysicsShapeSphere;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG = Math.PI / 180;
const defined = (obj = {}) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

const _vel = new Vector3(), _fwd = new Vector3(), _side = new Vector3(), _f = new Vector3(), _p = new Vector3();
const _w = new Vector3(), _r = new Vector3(), _lv = new Vector3(), _q = new Quaternion();


// ---------------------------------------------------------------------
// タイヤ
// ---------------------------------------------------------------------

/**
 * タイヤ特性（前輪・後輪それぞれに指定）
 *
 *   横グリップ係数
 *    1.0 |      ___
 *        |     /   \______________ slideRatio
 *        |    /
 *        |   /
 *      0 +--+-------+------------> スリップ角
 *          peakSlipDeg  slideSlipDeg
 */
export const TIRE_DEFAULTS = Object.freeze({
    mu: 1.0,              // 横方向の摩擦係数（最大横力 = mu × 荷重）
    muLong: 1.0,          // 前後方向の摩擦係数
    peakSlipDeg: 8,       // 横力が最大になるスリップ角
    slideSlipDeg: 20,     // これ以上は滑り状態（slideRatio で一定）
    slideRatio: 0.75,     // 滑り状態での横力の割合（低いほど一度流れると戻りにくい＝ドリフトが続く）
    spinLatRetain: 0.35,  // 駆動・制動でグリップを使い切ったときに残る横グリップの割合
    comboFactor: 0.8,     // 摩擦円の効き（1 = 厳密な円。小さいほど駆動中も横グリップが残る）
    looseGrip: 0,         // [0-1] 未舗装路（surface.loose）で摩擦の落ち込みを何割取り戻すか（オフロードタイヤ）
});

/** ホイール回転モデル（段階 4）のデフォルト */
export const WHEEL_MODEL_DEFAULTS = Object.freeze({
    wheelSpin: true,          // false で段階 3 までのモデル（回転状態なし）
    wheelInertia: 0.6,        // ホイール 1 本の回転慣性 [kg·m²]
    slipPeak: 0.1,            // 前後力が最大になるスリップ率
    slipSlide: 0.35,          // これ以上は滑り状態
    longSlideRatio: 0.8,      // 滑り状態の前後力の割合
    slipVref: 2.0,            // スリップ率の分母の下限 [m/s]（低速での発散防止）
    abs: true,                // ブレーキトルクをタイヤの限界までに抑える（ロックしない）
    absRatio: 0.95,
    handbrakeTorque: 2500,    // サイドブレーキのトルク [N·m]（ABS は効かない）
    maxWheelSpeed: 90,        // ホイール周速の上限 [m/s]（空中で回りすぎないように）
    bearingTorque: 2,         // 軸受けの摩擦 [N·m]
});

/** デファレンシャル。lock=0 でオープン（左右同じトルク） */
export const LSD_DEFAULTS = Object.freeze({
    lock: 0,       // [0-1] 1 ステップで左右の回転差をどれだけ詰めるか
    preload: 0,    // 常にかけられる差動制限トルク [N·m]
    bias: 0,       // 入力トルクに比例して増える差動制限（× 車軸トルク）
});

/** 前後力の曲線：スリップ率（絶対値）→ 係数 0..1 */
export function longitudinalCurve(absKappa, m) {
    if (absKappa <= m.slipPeak) return absKappa / m.slipPeak;
    if (absKappa >= m.slipSlide) return m.longSlideRatio;
    return 1 + (m.longSlideRatio - 1) * (absKappa - m.slipPeak) / (m.slipSlide - m.slipPeak);
}

/**
 * 路面の材質。タイヤの値に掛ける倍率など
 *   mu / muLong   : 横・前後の摩擦係数の倍率
 *   slideRatio    : 滑り状態の横グリップの割合（指定するとタイヤの値の代わりに使う。砂利などは高め＝滑っても粘る）
 *   longSlideRatio: 滑り状態の前後力の割合（段階 4 のモデル用。同上）
 *   peakSlipScale : 横グリップ・前後力が最大になるスリップ角・スリップ率の倍率（緩い路面は大きめ）
 *   rolling       : 転がり抵抗の倍率
 *   color         : スキッド痕などの色（[r,g,b] 0..1）
 *   loose         : 未舗装（タイヤの looseGrip が効く）
 * 値はゲーム向けの目安（実際の氷は 0.1 前後だが、遊びやすさのため 0.18 にしている）。自由に書き換え・追加してよい。
 */
export const SURFACES = {
    asphalt: { label: "アスファルト", mu: 1.00, muLong: 1.00, rolling: 1.0, color: [0.05, 0.05, 0.05] },
    wet:     { label: "ウェット",     mu: 0.75, muLong: 0.75, rolling: 1.1, color: [0.15, 0.15, 0.2] },
    dirt:    { label: "ダート",       loose: true, mu: 0.65, muLong: 0.70, slideRatio: 0.95, longSlideRatio: 0.95, peakSlipScale: 1.5, rolling: 2.5, color: [0.35, 0.22, 0.1] },
    gravel:  { label: "砂利",         loose: true, mu: 0.55, muLong: 0.60, slideRatio: 0.97, longSlideRatio: 0.97, peakSlipScale: 1.8, rolling: 4.0, color: [0.45, 0.42, 0.38] },
    grass:   { label: "芝",           loose: true, mu: 0.50, muLong: 0.50, slideRatio: 0.90, longSlideRatio: 0.90, peakSlipScale: 1.3, rolling: 3.0, color: [0.15, 0.3, 0.08] },
    snow:    { label: "雪",           loose: true, mu: 0.40, muLong: 0.40, slideRatio: 0.95, longSlideRatio: 0.95, peakSlipScale: 1.5, rolling: 3.0, color: [0.75, 0.75, 0.8] },
    ice:     { label: "氷",           mu: 0.18, muLong: 0.18, slideRatio: 0.90, longSlideRatio: 0.90, peakSlipScale: 1.0, rolling: 1.0, color: [0.6, 0.75, 0.85] },
};

/** メッシュに路面の材質を設定する（SURFACES の名前か、同じ形のオブジェクト） */
export function setSurface(mesh, surface) {
    mesh.metadata = { ...(mesh.metadata || {}), surface };
    return mesh;
}

/** 名前・オブジェクトのどちらでも SURFACES の形にそろえる */
export function resolveSurfaceValue(surface, fallback = SURFACES.asphalt) {
    if (!surface) return fallback;
    if (typeof surface === "string") return SURFACES[surface] ?? fallback;
    return surface;
}

/** スリップ角（絶対値, rad）に対する横グリップ係数 0..1（surface で路面の補正） */
export function lateralCurve(absSlip, tire, surface) {
    const ps = surface?.peakSlipScale ?? 1;
    const ratio = surface?.slideRatio ?? tire.slideRatio;
    const peak = tire.peakSlipDeg * DEG * ps, slide = Math.max(tire.slideSlipDeg * DEG * ps, peak + 1e-3);
    if (absSlip <= peak) return absSlip / peak;
    if (absSlip >= slide) return ratio;
    return 1 + (ratio - 1) * (absSlip - peak) / (slide - peak);
}


// ---------------------------------------------------------------------
// TireVehicle：タイヤ力の計算（RaycastVehicle を拡張）
// ---------------------------------------------------------------------

export class TireVehicle extends RaycastVehicle {
    constructor(body, scene, options = {}) {
        super(body, scene, options);
        const o = options.options ?? {};
        this.tireFront = { ...TIRE_DEFAULTS, ...defined(o.tireFront) };
        this.tireRear = { ...TIRE_DEFAULTS, ...defined(o.tireRear) };
        this.latCancelGain = o.latCancelGain ?? 0.3;   // 横速度を1ステップで打ち消す割合の上限（低速安定化）
        this.dragCoef = o.dragCoef ?? 0.4;             // 空気抵抗 F = dragCoef × v²
        this.rollingResistance = o.rollingResistance ?? 0.015; // 転がり抵抗係数（× 荷重）
        this.handbrakeLockRatio = o.handbrakeLockRatio ?? 0.8;  // ロック時の滑り摩擦（× muLong × 荷重）（wheelSpin: false 用）
        // 段階 4：ホイール回転モデル
        this.wheelModel = { ...WHEEL_MODEL_DEFAULTS, ...defined(o.wheelModel) };
        this.lsdFront = { ...LSD_DEFAULTS, ...defined(o.lsdFront) };
        this.lsdRear = { ...LSD_DEFAULTS, ...defined(o.lsdRear) };
        this._mEff = { ...this.wheelModel };
        // 段階 5：路面とダウンフォース
        this.defaultSurface = resolveSurfaceValue(o.defaultSurface ?? "asphalt");
        /** 路面の判定関数 (wheel) => 材質。既定はヒットしたメッシュの metadata.surface */
        this.surfaceResolver = o.surfaceResolver ?? null;
        /**
         * 接地判定の関数 (wheel, vehicle) => boolean。指定するとレイ／シェイプキャストの代わりに使う。
         * 接地していれば wheel.hitPoint / hitNormal（路面の上向き）/ hitDistance（取り付け位置から路面までの、
         * サスペンション方向の距離）を設定して true を返す。
         */
        this.contactResolver = o.contactResolver ?? null;
        this.downforce = o.downforce ?? 0;                 // ダウンフォース F = downforce × v²（前後方向の速度）[N]
        this.downforceBalance = o.downforceBalance ?? 0.45; // 前輪側の割合
        /** 接地判定："ray"（レイ）| "sphere"（ホイール半径の球のシェイプキャスト） */
        this.wheelCast = o.wheelCast ?? "ray";
        this._castShapes = new Map();
        this._castIn = _ShapeCastResult ? new _ShapeCastResult() : null;
        this._castHit = _ShapeCastResult ? new _ShapeCastResult() : null;
        this._castQuery = { shape: null, rotation: Quaternion.Identity(), startPosition: new Vector3(), endPosition: new Vector3(), shouldHitTriggers: false, ignoreBody: body };
        /** 坂の重力の倍率：重力のうち路面に沿った成分だけをこの倍率にする（荷重・グリップは変えない）。1 で通常 */
        this.slopeGravityScale = o.slopeGravityScale ?? 1;
        this._mass = 0;
    }

    get mass() {
        if (!this._mass) this._mass = this.body.getMassProperties().mass || 1;
        return this._mass;
    }

    update() {
        this.body.transformNode.computeWorldMatrix(true);
        this._dt = this.physicsEngine.getTimeStep();
        this.nWheelsOnGround = 0;
        this.updateVehicleSpeed();

        // 1周目：接地と荷重（全輪の接地数が分かってからタイヤ力を計算するため 2 周に分ける）
        for (const w of this.wheels) {
            this.updateWheelTransform(w);
            this.updateWheelSteering(w);
            this.updateWheelRaycast(w);
            this.updateWheelSuspension(w);
        }
        // 2周目：タイヤ力と見た目
        const massPerWheel = this.mass / Math.max(1, this.nWheelsOnGround);
        const spin = this.wheelModel.wheelSpin;
        if (spin) this.applyDifferentials();
        for (const w of this.wheels) {
            if (spin) this.updateWheelTireSpin(w, massPerWheel);
            else this.updateWheelTire(w, massPerWheel);
            this.updateWheelTransformPosition(w);
            this.updateWheelRotation(w);
        }
        this.updateDrag();
        this.updateDownforce();
        this.updateSlopeGravity();

        if (this._resetPosture) this.onResetPosture();
        if (this.antiRollEnabled) this.updateAntiRoll();
    }

    /** Vehicle3 と同じばね＋ダンパー。接地荷重 wheel.load（>=0）も記録する */
    updateWheelSuspension(w) {
        if (!w.inContact) {
            w.load = 0;
            w.prevSuspensionLength = w.suspensionLength;
            w.hitDistance = w.suspensionRestLength;
            return;
        }
        w.suspensionLength = clamp(w.suspensionRestLength - w.hitDistance, 0, w.suspensionRestLength);
        const compressionRatio = w.suspensionLength / w.suspensionRestLength;
        const rate = (w.prevSuspensionLength - w.suspensionLength) / this._dt;
        w.prevSuspensionLength = w.suspensionLength;
        const force = w.suspensionForce * compressionRatio - rate * w.suspensionForce * w.suspensionDamping;
        w.load = Math.max(0, force);
        w.suspensionAxisWorld.scaleToRef(-force, this.tmp1);
        this.body.applyForce(this.tmp1, w.hitPoint);
    }

    /** 前後力（駆動・制動・転がり抵抗）と横力を、摩擦円の範囲で計算して加える */
    updateWheelTire(w, massPerWheel) {
        w.fx = w.fy = 0;
        w.isSliding = w.isSpinning = w.isLocked = false;
        w.gripUsage = 0;
        if (!w.inContact || w.load <= 0) { w.slipAngle = 0; return; }

        const tire = w.isFront ? this.tireFront : this.tireRear;
        const dt = this._dt;
        const body = this.body;

        // 路面に沿ったホイールの前方向・横方向
        const wm = w.transform.getWorldMatrix();
        const n = w.hitNormal;
        Vector3.TransformNormalToRef(w.forwardAxisLocal, wm, _fwd);
        _fwd.subtractInPlace(n.scale(Vector3.Dot(_fwd, n))).normalize();
        Vector3.CrossToRef(n, _fwd, _side).normalize();               // 左手系：up × forward = right
        if (Vector3.Dot(_side, Vector3.TransformNormal(w.axleAxisLocal, wm)) < 0) _side.negateInPlace();

        // 接地点の速度
        body.getAngularVelocityToRef(_w);
        w.hitPoint.subtractToRef(body.transformNode.position, _r);
        Vector3.CrossToRef(_w, _r, _vel);
        body.getLinearVelocityToRef(_lv);
        _vel.addInPlace(_lv);
        const vLong = Vector3.Dot(_vel, _fwd);
        const vLat = Vector3.Dot(_vel, _side);
        w.vLong = vLong; w.vLat = vLat;

        const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 1.0));
        w.slipAngle = slip;

        const surf = this.resolveSurface(w);
        w.surface = surf;
        const [sMu, sMuLong] = this.surfaceMu(tire, surf);
        w.surfaceMuLong = sMuLong;
        const capLong = tire.muLong * sMuLong * w.load;
        const capLat = tire.mu * sMu * w.load;
        const stopLong = Math.abs(vLong) * massPerWheel / dt;        // これ以上かけると前後が逆転する力

        // --- 前後方向の要求値 ---
        const hb = clamp(Number(w.handbrake) || 0, 0, 1);
        let fx = (w.force || 0) * (1 - hb);                            // ロック中は駆動が伝わらない
        const sgn = Math.sign(vLong);
        if (w.brake) fx -= sgn * Math.min(w.brakeForce * Number(w.brake), stopLong);
        // ロック中は「滑っている向きと逆」に滑り摩擦（前後・横の配分は滑り速度の向きで決まる）
        const vSlide = Math.max(Math.hypot(vLong, vLat), 0.5);
        const lockF = capLong * this.handbrakeLockRatio;
        if (hb > 0) fx -= sgn * Math.min(lockF * hb * Math.abs(vLong) / vSlide, stopLong);
        fx -= sgn * Math.min(this.rollingResistance * (surf.rolling ?? 1) * w.load, stopLong);
        const demandRatio = Math.abs(fx) / capLong;
        if (demandRatio > 1) { fx = Math.sign(fx) * capLong; w.isSpinning = true; }

        // --- 摩擦円：前後に使った残りが横グリップ ---
        const u = demandRatio * tire.comboFactor;
        const latShare = demandRatio <= 1
            ? Math.max(Math.sqrt(Math.max(0, 1 - u * u)), tire.spinLatRetain)
            : tire.spinLatRetain / Math.sqrt(demandRatio);            // 踏みすぎるほど横が抜ける
        let latMax = capLat * lateralCurve(Math.abs(slip), tire, surf) * latShare;
        if (hb > 0) latMax = latMax * (1 - hb) + lockF * (Math.abs(vLat) / vSlide) * hb;

        // --- 横方向：打ち消しに必要な力とタイヤが出せる力の小さいほう ---
        const fyCancel = -vLat * massPerWheel / dt * this.latCancelGain;
        const fy = clamp(fyCancel, -latMax, latMax);
        w.isLocked = hb > 0.5 && Math.abs(vLong) > 1;
        w.isSliding = w.isLocked || (Math.abs(slip) > tire.peakSlipDeg * DEG && Math.abs(fyCancel) > latMax && _vel.length() > 2);

        w.fx = fx; w.fy = fy;
        w.gripUsage = Math.hypot(fx / capLong, fy / capLat);

        // 力を加える（作用点は Vehicle3 の sideForcePositionRatio と同じ考え方）
        _f.copyFrom(_fwd).scaleInPlace(fx).addInPlace(_side.scaleInPlace(fy));
        Vector3.LerpToRef(w.hitPoint, w.positionWorld, w.sideForcePositionRatio, _p);
        body.applyForce(_f, _p);
    }

    /** 車軸ごとの左右ペア（左が先）。最初に一度だけ作る */
    get axlePairs() {
        if (!this._axlePairs) {
            this._axlePairs = [];
            for (const front of [true, false]) {
                const ws = this.wheels.filter(w => w.isFront === front).sort((a, b) => a.positionLocal.x - b.positionLocal.x);
                if (ws.length === 2) this._axlePairs.push({ front, left: ws[0], right: ws[1] });
            }
        }
        return this._axlePairs;
    }

    /** デファレンシャル：wheel.force（駆動力）から各輪の駆動トルク wheel.driveTorque を決める */
    applyDifferentials() {
        for (const w of this.wheels) w.driveTorque = (w.force || 0) * w.radius;
        const dt = this._dt, I = this.wheelModel.wheelInertia;
        for (const { front, left, right } of this.axlePairs) {
            const lsd = front ? this.lsdFront : this.lsdRear;
            if (!lsd.lock) continue;
            const T = left.driveTorque + right.driveTorque;
            const dOmega = (right.omega || 0) - (left.omega || 0);
            const Teq = I * dOmega / (2 * dt);                     // この 1 ステップで回転差をなくすトルク
            const Tmax = lsd.preload + lsd.bias * Math.abs(T);
            const Tlock = clamp(Teq * lsd.lock, -Tmax, Tmax);
            left.driveTorque += Tlock;                             // 遅いほうへトルクを回す
            right.driveTorque -= Tlock;
        }
    }

    /**
     * 段階 4 のタイヤ：ホイールの角速度 ω を持ち、スリップ率 κ = (ωr − v) / v から前後力を出す。
     * ω は線形領域では陰的に、ピークを越えたら陽的に積分する（低速・高剛性でも発散しない）。
     */
    updateWheelTireSpin(w, massPerWheel) {
        const m = this.wheelModel, dt = this._dt, r = w.radius, Iw = m.wheelInertia;
        if (w.omega === undefined) w.omega = 0;
        w.fx = w.fy = 0;
        w.isSliding = w.isSpinning = w.isLocked = false;
        w.gripUsage = 0; w.slipRatio = 0;
        const Tdrive = w.driveTorque ?? (w.force || 0) * r;
        const hb = clamp(Number(w.handbrake) || 0, 0, 1);
        let Tbrake = w.brake ? w.brakeForce * Number(w.brake) * r : 0;
        const vMax = m.maxWheelSpeed / r;

        if (!w.inContact || w.load <= 0) {
            // 空中：駆動・ブレーキ・軸受けだけで回る
            let om = w.omega + dt * Tdrive / Iw;
            const dec = (Tbrake + hb * m.handbrakeTorque + m.bearingTorque) * dt / Iw;
            om = Math.abs(om) <= dec ? 0 : om - Math.sign(om) * dec;
            w.omega = clamp(om, -vMax, vMax);
            w.slipAngle = 0;
            return;
        }

        const tire = w.isFront ? this.tireFront : this.tireRear;
        const body = this.body;
        // 路面に沿ったホイールの前方向・横方向と、接地点の速度
        const wm = w.transform.getWorldMatrix();
        const n = w.hitNormal;
        Vector3.TransformNormalToRef(w.forwardAxisLocal, wm, _fwd);
        _fwd.subtractInPlace(n.scale(Vector3.Dot(_fwd, n))).normalize();
        Vector3.CrossToRef(n, _fwd, _side).normalize();
        if (Vector3.Dot(_side, Vector3.TransformNormal(w.axleAxisLocal, wm)) < 0) _side.negateInPlace();
        body.getAngularVelocityToRef(_w);
        w.hitPoint.subtractToRef(body.transformNode.position, _r);
        Vector3.CrossToRef(_w, _r, _vel);
        body.getLinearVelocityToRef(_lv);
        _vel.addInPlace(_lv);
        const vLong = Vector3.Dot(_vel, _fwd);
        const vLat = Vector3.Dot(_vel, _side);
        w.vLong = vLong; w.vLat = vLat;
        const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 1.0));
        w.slipAngle = slip;

        // 路面：摩擦の倍率と、スリップのピーク・滑り状態の値
        const surf = this.resolveSurface(w);
        w.surface = surf;
        const me = this._mEff;
        const ps = surf.peakSlipScale ?? 1;
        me.slipPeak = m.slipPeak * ps; me.slipSlide = m.slipSlide * ps;
        me.longSlideRatio = surf.longSlideRatio ?? m.longSlideRatio;
        const [sMu, sMuLong] = this.surfaceMu(tire, surf);
        w.surfaceMuLong = sMuLong;
        const capLong = tire.muLong * sMuLong * w.load;
        const capLat = tire.mu * sMu * w.load;
        if (m.abs && Tbrake > 0) Tbrake = Math.min(Tbrake, capLong * r * m.absRatio);
        const Tf = Tbrake + hb * m.handbrakeTorque + this.rollingResistance * (surf.rolling ?? 1) * w.load * r;   // 回転を止める向きの摩擦トルク

        // --- ω の更新 ---
        const vref = Math.max(Math.abs(vLong), m.slipVref);
        const C = capLong / me.slipPeak;                 // 線形領域の前後剛性 [N / スリップ率]
        const k = r * r * C / vref;                     // 前後力によるトルクの ω に対する傾き
        // 摩擦トルクの向き：回っていればその逆、止まっていれば「摩擦がなければ回り出す向き」の逆
        const omFree = (w.omega + dt / Iw * (Tdrive + k * vLong / r)) / (1 + dt * k / Iw);
        const sF = Tf > 0 ? (Math.abs(w.omega) > 1e-3 ? Math.sign(w.omega) : Math.sign(omFree)) : 0;
        let om = (w.omega + dt / Iw * (Tdrive - sF * Tf + k * vLong / r)) / (1 + dt * k / Iw);
        let kap = (om * r - vLong) / vref;
        if (Math.abs(kap) > me.slipPeak) {
            // ピークを越えた：前後力は曲線の値で陽的に
            const fxSat = Math.sign(kap) * capLong * longitudinalCurve(Math.abs(kap), me);
            const om2 = w.omega + dt / Iw * (Tdrive - sF * Tf - r * fxSat);
            const kap2 = (om2 * r - vLong) / vref;
            om = Math.abs(kap2) < me.slipPeak ? (vLong + Math.sign(kap) * me.slipPeak * vref) / r : om2;
        }
        // 摩擦で回転の向きが逆になる＝止まったまま（ロック）
        if (sF !== 0 && Math.sign(om) === -sF) om = 0;
        om = clamp(om, -vMax, vMax);
        w.omega = om;
        kap = (om * r - vLong) / vref;
        w.slipRatio = kap;

        // --- 前後力 ---
        const aK = Math.abs(kap);
        let fx = aK <= me.slipPeak ? C * kap : Math.sign(kap) * capLong * longitudinalCurve(aK, me);

        // --- 横力：グリップ状態（摩擦円）と滑り状態（滑り速度の向き）を κ で混ぜる ---
        const u = Math.min(1, Math.abs(fx) / capLong) * tire.comboFactor;
        const shareCircle = Math.max(Math.sqrt(Math.max(0, 1 - u * u)), tire.spinLatRetain);
        const latGrip = capLat * lateralCurve(Math.abs(slip), tire, surf) * shareCircle;
        const vSlide = Math.max(Math.hypot(om * r - vLong, vLat), 0.5);
        const latSlide = capLat * me.longSlideRatio * Math.abs(vLat) / vSlide;
        const t = clamp((aK - me.slipPeak) / (me.slipSlide - me.slipPeak), 0, 1);
        const latMax = latGrip * (1 - t) + Math.min(latGrip, latSlide) * t;
        const fyCancel = -vLat * massPerWheel / dt * this.latCancelGain;
        const fy = clamp(fyCancel, -latMax, latMax);

        w.isSpinning = kap > me.slipPeak * 1.5 && Tdrive > 0;
        w.isLocked = kap < -0.5 && Math.abs(vLong) > 1;
        w.isSliding = w.isLocked || aK > me.slipSlide ||
            (Math.abs(slip) > tire.peakSlipDeg * DEG * ps && Math.abs(fyCancel) > latMax && _vel.length() > 2);
        w.fx = fx; w.fy = fy;
        w.gripUsage = Math.hypot(fx / capLong, fy / capLat);

        _f.copyFrom(_fwd).scaleInPlace(fx).addInPlace(_side.scaleInPlace(fy));
        Vector3.LerpToRef(w.hitPoint, w.positionWorld, w.sideForcePositionRatio, _p);
        body.applyForce(_f, _p);
    }

    /** 見た目の回転：段階 4 ではホイールの角速度そのまま */
    updateWheelRotation(w) {
        if (!this.wheelModel.wheelSpin) return super.updateWheelRotation(w);
        w.rotation += (w.omega || 0) * this._dt;
        Quaternion.RotationAxisToRef(w.axleAxisLocal, w.rotation, this.tmpq1);
        w.transform.rotationQuaternion.multiplyToRef(this.tmpq1, w.transform.rotationQuaternion);
        w.transform.rotationQuaternion.normalize();
    }

    /** 駆動輪の平均周速 [m/s]（エンジン出力の上限計算に使う） */
    drivenWheelSpeed(isDriven) {
        const ws = this.wheels.filter(isDriven);
        if (!ws.length) return 0;
        return ws.reduce((s, w) => s + Math.abs((w.omega || 0) * w.radius), 0) / ws.length;
    }

    /** シェイプキャストが使えるか（Babylon.js の版と物理プラグインによる） */
    get canShapeCast() {
        return !!(this._castHit && _PhysicsShapeSphere && this.physicsEngine.getPhysicsPlugin?.()?.shapeCast);
    }

    /**
     * 接地判定。wheelCast が "sphere" なら、ホイール半径の球を取り付け位置からサスペンション方向へ動かして調べる。
     * hitDistance は「取り付け位置から路面までの距離」（レイと同じ意味）＝ 球の中心の移動量 ＋ 半径。
     */
    updateWheelRaycast(wheel) {
        if (this.contactResolver) {
            wheel.hitBody = null;
            wheel.inContact = !!this.contactResolver(wheel, this);
            if (wheel.inContact) this.nWheelsOnGround++;
            return;
        }
        if (this.wheelCast !== "sphere" || !this.canShapeCast) {
            super.updateWheelRaycast(wheel);
            // 両面メッシュなどで法線が裏向きのことがあるので、ホイール側（サスペンションと逆向き）にそろえる
            if (wheel.inContact && Vector3.Dot(wheel.hitNormal, wheel.suspensionAxisWorld) > 0) wheel.hitNormal.negateInPlace();
            return;
        }
        const r = wheel.radius;
        let shape = this._castShapes.get(r);
        if (!shape) { shape = new _PhysicsShapeSphere(Vector3.Zero(), r, this.scene); this._castShapes.set(r, shape); }
        const travel = Math.max(wheel.suspensionRestLength - r, 0.01);
        const q = this._castQuery;
        q.shape = shape;
        q.startPosition.copyFrom(wheel.positionWorld);
        wheel.suspensionAxisWorld.scaleToRef(travel, q.endPosition);
        q.endPosition.addInPlace(wheel.positionWorld);
        this.physicsEngine.getPhysicsPlugin().shapeCast(q, this._castIn, this._castHit);
        const hit = this._castHit;
        if (!hit.hasHit) {
            wheel.inContact = false;
            wheel.hitBody = null;
            return;
        }
        wheel.hitBody = hit.body;
        wheel.hitPoint.copyFrom(hit.hitPoint);
        wheel.hitNormal.copyFrom(hit.hitNormal);
        // 法線はホイール側（サスペンションと逆向き）を向くようにそろえる
        if (Vector3.Dot(wheel.hitNormal, wheel.suspensionAxisWorld) > 0) wheel.hitNormal.negateInPlace();
        wheel.hitDistance = hit.hitFraction * travel + r;
        wheel.inContact = true;
        this.nWheelsOnGround++;
    }

    /** タイヤと路面の組み合わせで決まる摩擦の倍率 [横, 前後]（looseGrip を反映） */
    surfaceMu(tire, surf) {
        let mu = surf.mu, muLong = surf.muLong;
        if (surf.loose && tire.looseGrip) {
            mu += (1 - mu) * tire.looseGrip;
            muLong += (1 - muLong) * tire.looseGrip;
        }
        return [mu, muLong];
    }

    /** ホイールが接している路面の材質 */
    resolveSurface(w) {
        if (!w.inContact) return this.defaultSurface;
        if (this.surfaceResolver) return resolveSurfaceValue(this.surfaceResolver(w, this), this.defaultSurface);
        const node = w.hitBody?.transformNode;
        return resolveSurfaceValue(node?.metadata?.surface, this.defaultSurface);
    }

    /**
     * 坂の重力の倍率：接地している輪の路面の法線の平均から、重力の「路面に沿った成分」を求め、
     * その (slopeGravityScale − 1) 倍を重心に加える。路面に垂直な成分（荷重）は変えないので、平地の走りは変わらない。
     */
    updateSlopeGravity() {
        this.slopeForce = 0;
        const k = this.slopeGravityScale - 1;
        if (!k || this.nWheelsOnGround === 0) return;
        _p.setAll(0);
        for (const w of this.wheels) if (w.inContact) _p.addInPlace(w.hitNormal);
        if (_p.lengthSquared() < 1e-6) return;
        _p.normalize();
        const g = this.physicsEngine.gravity;
        const gf = this.body.getGravityFactor();
        // 接線成分 = g − n (g·n)
        _f.copyFrom(g).scaleInPlace(gf);
        _f.subtractInPlace(_p.scale(Vector3.Dot(_f, _p)));
        _f.scaleInPlace(this.mass * k);
        this.slopeForce = _f.length();
        this.body.applyForce(_f, this.body.getObjectCenterWorld());
    }

    /** ダウンフォース：前後の車軸の位置に、車体の下向きに加える */
    updateDownforce() {
        this.downforceForce = 0;
        if (!this.downforce) return;
        const vz = this.localVelocity.z;
        const F = this.downforce * vz * vz;
        if (F < 1) return;
        this.downforceForce = F;
        const down = this.body.transformNode.up.scale(-1);
        for (const front of [true, false]) {
            const ws = this.wheels.filter(w => w.isFront === front);
            if (!ws.length) continue;
            const share = front ? this.downforceBalance : 1 - this.downforceBalance;
            _p.setAll(0);
            for (const w of ws) _p.addInPlace(w.positionWorld);
            _p.scaleInPlace(1 / ws.length);
            this.body.applyForce(down.scale(F * share), _p);
        }
    }

    /** 空気抵抗（重心に加える） */
    updateDrag() {
        if (!this.dragCoef) return;
        this.body.getLinearVelocityToRef(_lv);
        const v = _lv.length();
        if (v < 1e-3) return;
        _lv.scaleInPlace(-this.dragCoef * v);
        this.body.applyForce(_lv, this.body.getObjectCenterWorld());
    }
}


// ---------------------------------------------------------------------
// キーボード入力の整形
// ---------------------------------------------------------------------

export const INPUT_DEFAULTS = Object.freeze({
    throttleRise: 0.3,       // アクセル 0→1 にかかる秒数
    throttleFall: 0.1,       // アクセル 1→0 にかかる秒数
    brakeRise: 0.15,
    brakeFall: 0.08,
    handbrakeRise: 0.05,     // サイドブレーキ 0→1 の秒数
    handbrakeFall: 0.1,
    steerRise: 0.2,          // その速度での最大切れ角まで切る秒数
    steerReturn: 0.1,        // 最大（maxSteerDeg）から中立へ戻る秒数
    // 速度感応ステア：最大切れ角 = 「その速度でグリップ限界まで曲がれる角度」× steerMargin
    steerMargin: 1.8,        // 大きいほど限界を超えて切れる。上げすぎると前輪がピークを越えてかえって曲がらない
    steerGripRef: 1.0,       // 限界の計算に使う横加速度 [G]
    maxSteerDeg: 35,         // 低速での上限
    minSteerDeg: 3,          // 高速での下限（minSteerSlowKmh まで）
    minSteerDegFast: null,   // minSteerFastKmh での下限（null は minSteerDeg のまま）。間は速度で直線に変える
    minSteerSlowKmh: 150,
    minSteerFastKmh: 300,
    counterSteerExtraDeg: 6, // 車体が流れている側へ切るときは「ドリフト角＋この値」まで切れる
    counterSteerMaxDeg: 45,
    quickSteerScale: 1.4,    // quick（Ctrl）中は steerMargin をこの倍率に
    downIsBrake: true,       // 前進中の「下」はブレーキ、ほぼ停止してから後退
    reverseThresholdKmh: 3,
});

export class KeyboardInputShaper {
    constructor(options = {}) {
        this.opt = { ...INPUT_DEFAULTS, ...defined(options) };
        this.wheelbase = 1.45;   // DriftCar がホイール配置から設定する
        this.reset();
    }

    reset() {
        this.throttle = 0; this.brake = 0; this.handbrake = 0; this.steerAngle = 0; this.maxSteer = 0;
    }

    static approach(value, target, riseRate, fallRate, dt) {
        // 0 から離れる向きは riseRate、0 に戻る向き（反対に切る途中も含む）は fallRate
        const away = Math.abs(target) > Math.abs(value) && (value === 0 || Math.sign(target) === Math.sign(value));
        const rate = away ? riseRate : fallRate;
        return value + clamp(target - value, -rate * dt, rate * dt);
    }

    /** 速度 v [m/s] での最大切れ角 [rad] */
    maxSteerAt(v, quick = false, gripScale = 1) {
        const o = this.opt;
        const margin = o.steerMargin * (quick ? o.quickSteerScale : 1);
        const grip = Math.atan(this.wheelbase * 9.8 * o.steerGripRef * gripScale / Math.max(v * v, 1e-3)) * margin;
        let minDeg = o.minSteerDeg;
        if (o.minSteerDegFast != null) {
            const t = clamp((v * 3.6 - o.minSteerSlowKmh) / Math.max(o.minSteerFastKmh - o.minSteerSlowKmh, 1), 0, 1);
            minDeg = o.minSteerDeg + (o.minSteerDegFast - o.minSteerDeg) * t;
        }
        return clamp(grip, minDeg * DEG, o.maxSteerDeg * DEG);
    }

    /**
     * @param {{up,down,left,right,brake,handbrake,quick}} keys  押下状態
     * @param {number} dt     秒
     * @param {number} speed  前後方向の速度 [m/s]（後退で負）
     * @param {number} [driftAngleDeg=0]  ドリフト角（カウンターステアの許容量に使う）
     * @param {number} [gripScale=1]  路面のグリップ倍率（滑りやすい路面では最大切れ角を控えめに）
     * @returns {{throttle:number, brake:number, handbrake:number, steerAngle:number, steerDir:number}}
     */
    update(keys, dt, speed, driftAngleDeg = 0, gripScale = 1) {
        const o = this.opt;
        const kmh = speed * 3.6;
        const revTh = o.reverseThresholdKmh;

        // アクセル／ブレーキの目標値
        let thrTarget = 0, brkTarget = keys.brake ? 1 : 0;
        if (keys.up && !keys.down) {
            if (o.downIsBrake && kmh < -revTh) brkTarget = 1; else thrTarget = 1;
        } else if (keys.down && !keys.up) {
            if (o.downIsBrake && kmh > revTh) brkTarget = 1; else thrTarget = -1;
        }
        this.throttle = KeyboardInputShaper.approach(this.throttle, thrTarget, 1 / o.throttleRise, 1 / o.throttleFall, dt);
        this.brake = KeyboardInputShaper.approach(this.brake, brkTarget, 1 / o.brakeRise, 1 / o.brakeFall, dt);
        this.handbrake = KeyboardInputShaper.approach(this.handbrake, keys.handbrake ? 1 : 0, 1 / o.handbrakeRise, 1 / o.handbrakeFall, dt);

        // 速度感応ステア＋カウンターステアの許容
        const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        let maxSteer = this.maxSteerAt(Math.abs(speed), !!keys.quick, gripScale);
        if (dir !== 0 && Math.sign(dir) === Math.sign(driftAngleDeg) && Math.abs(driftAngleDeg) > 3) {
            maxSteer = Math.max(maxSteer, Math.min(Math.abs(driftAngleDeg) + o.counterSteerExtraDeg, o.counterSteerMaxDeg) * DEG);
        }
        this.maxSteer = maxSteer;
        this.steerAngle = KeyboardInputShaper.approach(this.steerAngle, dir * maxSteer,
            maxSteer / o.steerRise, (o.maxSteerDeg * DEG) / o.steerReturn, dt);

        return { throttle: this.throttle, brake: this.brake, handbrake: this.handbrake, steerAngle: this.steerAngle, steerDir: dir };
    }
}


// ---------------------------------------------------------------------
// DriftCar：エンジン・配分・入力整形・計測値（RaycastCar を拡張）
// ---------------------------------------------------------------------

export const ENGINE_DEFAULTS = Object.freeze({
    maxForce: 9000,      // 最大駆動力 [N]（車全体、低速での上限）
    power: 130000,       // 出力 [W]（駆動力の上限 = power / 速度）
    reverseRatio: 0.4,   // 後退時の駆動力の割合
    maxSpeed: null,      // 速度リミッター [m/s]（null = なし）。この速さの前後 ±0.8% で前進の駆動力をなめらかに 0 にする
});

/**
 * 「曲がる速さの指示」の層（段階 7）。左右キー（入力整形でなめらかにした -1..1）を曲がる速さ rDes の指示にする。
 *   rDes = 指示 × min(omegaMax, aLat / 速さ)。舵角 = 先回り（ホイールベースから求めた角度 × ff）＋ kp × (rDes − 今の曲がる速さ)
 *   aLat が null なら、タイヤの横の μ（前後の平均）× latEff × 9.8 × scale。路面のグリップ倍率も掛ける
 */
export const YAW_CONTROL_DEFAULTS = Object.freeze({
    enabled: false,
    aLat: null,            // 曲がる強さの上限 [m/s²]（null は自動）
    latEff: 0.85,          // 自動のとき：μ × 9.8 に掛ける割合（アスファルトで測ると、この車のモデルで出せる横の加速度は μg の 9 割ほど）
    scale: 1,              // アシスト段階による倍率
    omegaMax: 1.6,         // 曲がる速さの上限 [rad/s]（低速）
    ff: 1.3,               // 先回りの舵角の倍率（タイヤの滑りのぶん、幾何の角度より多めに切る）
    kp: 0.25,              // 曲がる速さの差 1 rad/s あたりの舵角 [rad]
    ki: 0.6,               // 曲がる速さの差の積み重ね (1 rad/s が 1 秒) あたりの舵角 [rad]。路面や速さで先回りがずれても追いつく
    minKmh: 10,            // これより遅いと層は外れる（入力どおりの舵角）
    rise: 0.15,            // 指示が 0→1 になる秒数（キーを押したとき）
    fall: 0.15,            // 指示が 1→0 に戻る秒数（キーを離したとき。細かく押したときに平均がとれるよう、上げと同じくらいにする）
});
/** アシスト段階ごとの層の設定 */
export const YAW_CONTROL_LEVELS = Object.freeze({
    easy: { enabled: true, scale: 0.9 },
    normal: { enabled: true, scale: 1.0 },
    expert: { enabled: false },
});

/** クイックターン（quick＋左右）の設定。物理を無視して車体のヨー角速度を直接決める */
export const QUICK_TURN_DEFAULTS = Object.freeze({
    enabled: true,
    yawRateDeg: 200,       // 回転の速さ [deg/s]
    rampTime: 0.08,        // その速さに達するまでの秒数
    velocityFollow: 0.8,   // [0-1] 進行方向も一緒に回す割合（1 で向きだけ変わり横滑りしない、0 で車体だけ回る）
    releaseTime: 0.15,     // 離した後、回転の勢いをハンドル角に見合う値まで落とす秒数（スピン防止）
    minKmh: 3,             // これより遅いと効かない
    minWheelsOnGround: 2,  // 接地している輪がこれ未満だと効かない（空中では回さない）
});

/** 走行状態 */
export const DriveState = Object.freeze({
    GRIP: "GRIP",         // グリップ走行
    ENTRY: "ENTRY",       // ドリフト進入中
    DRIFT: "DRIFT",       // ドリフト維持
    RECOVER: "RECOVER",   // 立ち上がり（グリップへ戻る途中）
    SPIN: "SPIN",         // スピン
});

/** 走行状態の判定とアシストの設定 */
export const ASSIST_DEFAULTS = Object.freeze({
    // 自動カウンターステア（リミッター）
    //   ドリフト角が勝手に大きくなるのを止めるだけ。自然に浅くなるのは止めない。
    //   曲がる側のキーを押している間（手動で角度を大きくしているとき）は無効。
    //   入力より「カウンター側」に切る必要があるときだけ介入する（入力より内側には切らない）。
    counterSteer: 1.0,        // [0-1] 強さ（0 で無効＝入力そのまま）
    kp: 0.6,                  // 保持角を超えた 1° あたりの補正角 [deg]
    kd: 0.15,                 // ドリフト角が増える速さ 1deg/s あたりの補正角 [deg]
    maxOffsetDeg: 15,         // 前輪を進行方向からずらす最大角
    limiterYaw: 1.0,          // [0-1] 前輪だけで止めきれないとき、角度を増やす向きの回転を直接弱める強さ
    limiterYawRangeDeg: 4,    // 保持角をこの角度超えたところで回転の抑制が最大になる
    maxDriftDeg: 45,          // 手動操作中のスピン防止が効き始める角度（spinGuard 用）
    exitHoldTime: 0.4,        // ドリフト角が exitDeg 未満のままこの秒数続いたら RECOVER
    counterSteerMaxDeg: 45,   // 前輪の最大角
    steerRateDeg: 360,        // アシスト中の前輪の最大回転速度 [deg/s]
    // 走行状態の判定
    enterDeg: 12,             // GRIP → ENTRY：ドリフト角がこれを超え、後輪が滑っている（低いと軽い滑りでもアシストが割り込む）
    driftDeg: 16,             // ENTRY → DRIFT
    exitDeg: 5,               // DRIFT → RECOVER：ドリフト角がこれを下回る
    recoverTime: 0.5,         // RECOVER の長さ（リミッターを徐々に抜いてから GRIP へ）
    spinDeg: 75,              // これを超えたら SPIN
    minKmh: 12,               // これより遅いと GRIP
    // 旋回アシスト（GRIP 中）
    turnAssist: 0,            // [0-1] ハンドル角に見合うヨー角速度との差をどれだけ補うか
    turnAssistG: 0.9,         // 補う上限（横加速度 [G] 相当。タイヤの限界を超えると後輪が滑り出す）
    // スピン防止
    spinGuard: 0,             // [0-1] 保持角（手動中は maxDriftDeg）を大きく超えたときに回転を抑える強さ
    spinGuardMarginDeg: 12,   // 保持角／maxDriftDeg をこれだけ超えたら効き始める
    spinGuardThrottleCut: 0.7,// 最大でアクセルをこの割合だけ絞る
    // スコア
    scoreScale: 0.01,         // 1 フレームのスコア = ドリフト角[deg] × 速度[km/h] × 秒 × scoreScale
});

/** アシスト段階（ASSIST_DEFAULTS に上書きされる。preset や options.assist でさらに上書き可） */
export const ASSIST_LEVELS = Object.freeze({
    easy:   { counterSteer: 1.0, kp: 0.8, kd: 0.20, maxDriftDeg: 35, turnAssist: 0.6, spinGuard: 1.0 },
    normal: { counterSteer: 1.0, kp: 0.6, kd: 0.15, maxDriftDeg: 45, turnAssist: 0.3, spinGuard: 0.6 },
    expert: { counterSteer: 0.85, kp: 0.5, kd: 0.10, maxDriftDeg: 50, turnAssist: 0.0, spinGuard: 0.4 },
});

/** プリセット（createDriftCar の preset で指定。個別のオプションで上書き可） */
export const PRESETS = {
    // FR・後輪の摩擦円でパワーオーバーしやすい標準のドリフト車
    drift: {
        label: "FR（ドリフト）",
        // 前輪のグリップは後輪よりやや低め（限界では弱アンダー）、後輪はアクセルで流す（摩擦円）
        tireFront: { mu: 1.00, peakSlipDeg: 8, slideSlipDeg: 20, slideRatio: 0.90, spinLatRetain: 0.40 },
        tireRear:  { mu: 1.05, peakSlipDeg: 8, slideSlipDeg: 20, slideRatio: 0.85, spinLatRetain: 0.45 },
        engine: { maxForce: 10000, power: 150000 },
        driveSplit: 0,          // 前輪の駆動割合（0 = 後輪駆動）
        brakeBalance: 0.6,      // 前輪のブレーキ割合
        tcsStraight: 0.9,       // 直進中の駆動力上限（駆動輪のグリップに対する割合）。null で制限なし
        tcsTurning: 1.0,        // ハンドルを切っている間の上限（1 を超えると空転）。null で制限なし
        lsdRear: { lock: 0.8, preload: 100, bias: 0.6 },   // 強めの LSD（左右がそろって流れる）
    },
    // 4WD（前30:後70）・グリップ走行向け
    grip: {
        label: "4WD（グリップ）",
        tireFront: { mu: 1.10, peakSlipDeg: 8, slideSlipDeg: 22, slideRatio: 0.90, spinLatRetain: 0.45 },
        tireRear:  { mu: 1.20, peakSlipDeg: 8, slideSlipDeg: 22, slideRatio: 0.92, spinLatRetain: 0.50 },
        engine: { maxForce: 8000, power: 110000 },
        driveSplit: 0.3,
        brakeBalance: 0.65,
        tcsStraight: 0.9,
        tcsTurning: 0.95,
        lsdRear: { lock: 0.5, preload: 40, bias: 0.3 },
        downforce: 0.8,         // 200km/h で約 2500N（車重の約 1/4）
        downforceBalance: 0.45,
    },
    // 軽量・小柄で曲がりやすい FR
    lightFR: {
        label: "軽量FR",
        chassis: { width: 0.9, height: 0.36, depth: 1.8 },
        wheels: fourWheelLayout({ halfWidth: 0.44, front: 0.62, rear: -0.6 }),  // ホイールベース短め
        mass: 800,
        inertiaScale: 2.6,      // 標準（3）より向きが変わりやすい
        wheel: { suspensionForce: 12000 },
        tireFront: { mu: 1.10, peakSlipDeg: 8, slideSlipDeg: 20, slideRatio: 0.90, spinLatRetain: 0.40 },
        tireRear:  { mu: 1.20, peakSlipDeg: 8, slideSlipDeg: 20, slideRatio: 0.85, spinLatRetain: 0.45 },
        engine: { maxForce: 7000, power: 100000 },
        driveSplit: 0,
        brakeBalance: 0.6,
        tcsStraight: 0.9,
        tcsTurning: 1.0,
        lsdRear: { lock: 0.7, preload: 60, bias: 0.5 },
        dragCoef: 0.35,
    },
    // 後輪が滑りやすい FF（アクセルを抜く・サイドブレーキで後ろが出る）
    slipFF: {
        label: "FF（リア滑りやすい）",
        tireFront: { mu: 1.15, peakSlipDeg: 8, slideSlipDeg: 22, slideRatio: 0.90, spinLatRetain: 0.45 },
        tireRear:  { mu: 1.00, peakSlipDeg: 7, slideSlipDeg: 16, slideRatio: 0.75, spinLatRetain: 0.40 },
        engine: { maxForce: 8500, power: 120000 },
        driveSplit: 1,
        brakeBalance: 0.5,      // 後ろ寄りのブレーキで、ブレーキング中も後ろが出やすい
        tcsStraight: 0.9,
        tcsTurning: 1.0,
        lsdFront: { lock: 0.4, preload: 30, bias: 0.3 },
        centerOfMass: [0, -0.3, 0.1],   // 重心やや前寄り
    },
    // やや重いが加速が強く、最高速 250km/h 程度の 4WD
    heavy4WD: {
        label: "重量4WD（250km/h）",
        chassis: { width: 1.05, height: 0.45, depth: 2.15 },
        wheels: fourWheelLayout({ halfWidth: 0.51, front: 0.82, rear: -0.75 }),
        mass: 1300,
        inertiaScale: 3,
        wheel: { suspensionForce: 19000 },
        tireFront: { mu: 1.15, peakSlipDeg: 8, slideSlipDeg: 22, slideRatio: 0.90, spinLatRetain: 0.45 },
        tireRear:  { mu: 1.20, peakSlipDeg: 8, slideSlipDeg: 22, slideRatio: 0.90, spinLatRetain: 0.50 },
        engine: { maxForce: 14000, power: 230000 },
        driveSplit: 0.4,
        brakeBalance: 0.62,
        brakeForce: 18000,
        tcsStraight: 0.9,
        tcsTurning: 0.95,
        lsdFront: { lock: 0.3, preload: 30, bias: 0.2 },
        lsdRear: { lock: 0.6, preload: 60, bias: 0.4 },
        dragCoef: 0.56,         // 最高速 ≒ 250km/h になるよう出力と合わせてある
        downforce: 1.0,
        downforceBalance: 0.45,
    },
    // オフロード：4WD・大径タイヤ・長いストローク・高い車高。球のシェイプキャストで凹凸に強い
    offroad: {
        label: "オフロード4WD",
        chassis: { width: 1.1, height: 0.5, depth: 2.1 },
        wheels: fourWheelLayout({ halfWidth: 0.56, front: 0.82, rear: -0.78 }),
        mass: 1200,
        centerOfMass: [0, -0.25, 0],
        inertiaScale: 3,
        wheel: { radius: 0.32, suspensionRestLength: 0.95, suspensionForce: 13000, suspensionDamping: 0.22 },
        wheelMesh: { height: 0.36 },
        wheelCast: "sphere",
        tireFront: { mu: 1.00, peakSlipDeg: 9, slideSlipDeg: 24, slideRatio: 0.92, spinLatRetain: 0.50, looseGrip: 0.35 },
        tireRear:  { mu: 1.05, peakSlipDeg: 9, slideSlipDeg: 24, slideRatio: 0.92, spinLatRetain: 0.50, looseGrip: 0.35 },
        engine: { maxForce: 11000, power: 160000 },
        driveSplit: 0.5,
        brakeBalance: 0.6,
        brakeForce: 16000,
        tcsStraight: 0.95,
        tcsTurning: 1.05,
        lsdFront: { lock: 0.5, preload: 60, bias: 0.4 },
        lsdRear: { lock: 0.6, preload: 80, bias: 0.5 },
        dragCoef: 0.6,
    },
};

export const DRIFT_CAR_DEFAULTS = Object.freeze({
    preset: "drift",
    assistLevel: "normal",          // "easy" | "normal" | "expert"
    chassis: { type: "box", width: 1, height: 0.4, depth: 2, color: BABYLON.Color3.Purple(), alpha: 0.8 },
    mass: 1000,
    centerOfMass: [0, -0.3, 0],     // Vehicle3 の -0.5 より高くして荷重移動を出す
    wheel: {
        suspensionRestLength: 0.6, suspensionForce: 15000, suspensionDamping: 0.15,
        sideForcePositionRatio: 0.1, radius: 0.2, rotationMultiplier: 0.1,
    },
    wheels: fourWheelLayout({ halfWidth: 0.49, front: 0.75, rear: -0.7 }),
    brakeForce: 14000,              // ブレーキの最大力 [N]（車全体）
    latCancelGain: 0.3,
    dragCoef: 0.4,
    rollingResistance: 0.015,
    inertiaScale: 3,                // 回転慣性の倍率（小さな車体でも向きが急に変わりすぎないように）
    input: {},                      // INPUT_DEFAULTS の上書き
    wheelModel: {},                 // WHEEL_MODEL_DEFAULTS の上書き（wheelSpin: false で段階 3 のモデル）
    quickTurn: {},                  // QUICK_TURN_DEFAULTS の上書き
    downforce: 0,                   // ダウンフォース係数 F = downforce × v² [N]（v は m/s）
    downforceBalance: 0.45,         // ダウンフォースの前輪側の割合
    slopeGravityScale: 1,           // 坂の重力の倍率（路面に沿った成分だけ。2 で坂の効果が 2 倍）
    wheelCast: "ray",               // 接地判定 "ray" | "sphere"（球のシェイプキャスト。Babylon.js が未対応ならレイ）
    defaultSurface: "asphalt",      // metadata.surface のないメッシュの路面
    surfaceResolver: undefined,     // (wheel, vehicle) => 路面。メッシュ以外（位置など）で決めたいとき
    contactResolver: undefined,     // (wheel, vehicle) => 接地したか。物理メッシュなしで接地を判定したいとき（TireVehicle 参照）
    predictionRatio: 0,
});

export class DriftCar extends RaycastCar {
    constructor(scene, parts, o = {}) {
        super(scene, parts, o);
        this.engine = { ...ENGINE_DEFAULTS, ...defined(o.engine) };
        this.driveSplit = clamp(o.driveSplit ?? 0, 0, 1);
        this.brakeForce = o.brakeForce ?? 14000;
        this.brakeBalance = clamp(o.brakeBalance ?? 0.6, 0, 1);
        // null は「制限なし」として残す（?? だと null が既定値に戻ってしまう）
        this.tcsStraight = o.tcsStraight !== undefined ? o.tcsStraight : 0.9;
        this.tcsTurning = o.tcsTurning !== undefined ? o.tcsTurning : null;
        this.tcsSteerThresholdDeg = o.tcsSteerThresholdDeg ?? 2;
        this.tcsRiseRate = o.tcsRiseRate ?? 0.8;   // 上限を緩める速さ [/s]（急に空転させない）
        this.tcsFallRate = o.tcsFallRate ?? 4;     // 上限を締める速さ [/s]
        this._tcs = this.tcsStraight ?? 3;
        this.shaper = new KeyboardInputShaper(o.input);
        this.quickTurn = { ...QUICK_TURN_DEFAULTS, ...defined(o.quickTurn) };
        this.quickTurnActive = false;
        this._quickRelease = 0;
        this._keys = null;
        if (o.inertiaScale && o.inertiaScale !== 1) this.setInertiaScale(o.inertiaScale);
        // ホイールベース（前輪と後輪の z の差の平均）を入力整形に渡す
        const zf = this.vehicle.wheels.filter(w => w.isFront).map(w => w.positionLocal.z);
        const zr = this.vehicle.wheels.filter(w => !w.isFront).map(w => w.positionLocal.z);
        if (zf.length && zr.length) {
            const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
            this.shaper.wheelbase = Math.abs(avg(zf) - avg(zr));
        }
        this.input = { throttle: 0, steer: 0, brake: 0, handbrake: 0, quick: false, steerAngle: undefined };
        this.applyBrakeBalance();

        // 走行状態とアシスト
        this._assistOverrides = { ...defined(o.assist) };
        this._yawOverrides = { ...defined(o.yawControl) };
        this.yawControlActive = false;
        this.setAssistLevel(o.assistLevel ?? "normal");
        this._updateYawInertia();
        // イベント
        this.onDriveStateChangedObservable = new BABYLON.Observable(); // {state, prev}
        this.onDriftStartObservable = new BABYLON.Observable();        // {direction}
        this.onDriftEndObservable = new BABYLON.Observable();          // {time, maxAngleDeg, distance, score, spun, direction}
        this.currentDrift = null;   // ドリフト中の集計（ドリフトしていなければ null）
        this.lastDrift = null;      // 直前に終わったドリフトの結果
        this.totalDriftScore = 0;   // スピンしなかったドリフトのスコア合計
        this.frontAxleZ = zf.length ? zf.reduce((x, y) => x + y, 0) / zf.length : 0.75;
        this.driveState = DriveState.GRIP;
        this.stateTime = 0;        // 今の状態になってからの秒数
        this.driftTime = 0;        // 連続してドリフトしている秒数（ENTRY/DRIFT）
        this.driftDirection = 0;   // ドリフト中の旋回方向（+1 右 / -1 左）
        this.assistAmount = 0;     // 今かかっているカウンターステアアシストの割合
        this.holdDriftDeg = 0;     // リミッターの保持角（これ以上は自動では大きくならない）
        this.counterSteerManual = false; // 手動で角度を大きくしている（リミッター無効）
        this._steerOut = 0;
        this._prevAbsBeta = 0;
    }

    /** 回転慣性を形状から求めた値の scale 倍にする（大きいほど向きが変わりにくく、挙動が穏やか） */
    setInertiaScale(scale) {
        const mp = this.body.getMassProperties();
        if (!this._baseInertia) this._baseInertia = mp.inertia.clone();
        this.body.setMassProperties({
            mass: mp.mass, centerOfMass: mp.centerOfMass,
            inertia: this._baseInertia.scale(scale), inertiaOrientation: mp.inertiaOrientation,
        });
        this.vehicle._mass = 0;
        this._updateYawInertia();
    }

    _updateYawInertia() {
        // Havok の getMassProperties().inertia は質量 1 あたりの値（実際の慣性 = mass × inertia）
        const mp = this.body.getMassProperties();
        this._yawInertia = (mp.inertia ? mp.inertia.y : 1) * (mp.mass || 1);
    }

    /** アシスト段階を切り替える（"easy" | "normal" | "expert"）。options.assist の個別指定は残る */
    setAssistLevel(level) {
        this.assistLevel = ASSIST_LEVELS[level] ? level : "normal";
        this.assist = { ...ASSIST_DEFAULTS, ...ASSIST_LEVELS[this.assistLevel], ...this._assistOverrides };
        const y = { ...YAW_CONTROL_DEFAULTS, ...YAW_CONTROL_LEVELS[this.assistLevel], ...this._yawOverrides };
        if (y.aLat == null) y.aLat = y.latEff * 9.8 * ((this.vehicle.tireFront.mu + this.vehicle.tireRear.mu) / 2);
        y.aLat *= y.scale;
        this.yawControl = y;
        return this.assistLevel;
    }

    /** 「曲がる速さの指示」の層の個別値を上書き（setAssistLevel をまたいで残る）。例：{ enabled: true, aLat: 11 } */
    setYawControl(values) {
        Object.assign(this._yawOverrides, defined(values));
        for (const [k, v] of Object.entries(values)) if (v === undefined) delete this._yawOverrides[k];
        return this.setAssistLevel(this.assistLevel);
    }

    /** アシストの個別値を上書き（setAssistLevel をまたいで残る）。例：{ counterSteer: 0 } */
    setAssistOverride(values) {
        Object.assign(this._assistOverrides, defined(values));
        for (const [k, v] of Object.entries(values)) if (v === undefined) delete this._assistOverrides[k];
        return this.setAssistLevel(this.assistLevel);
    }

    /** 接地している輪の路面の横摩擦倍率の平均（路面が滑りやすいほど小さい） */
    get surfaceGrip() {
        let sum = 0, n = 0;
        for (const w of this.vehicle.wheels) if (w.inContact && w.surface) { sum += w.surface.mu; n++; }
        return n ? sum / n : 1;
    }

    /** 各輪の路面の名前 */
    get surfaceLabels() {
        return this.vehicle.wheels.map(w => (w.inContact ? (w.surface?.label ?? "-") : "空中"));
    }

    get tireFront() { return this.vehicle.tireFront; }
    get tireRear() { return this.vehicle.tireRear; }

    /** 前後のブレーキ配分を各輪の brakeForce に反映（brakeForce / brakeBalance を変えたら呼ぶ） */
    applyBrakeBalance() {
        const ws = this.vehicle.wheels;
        const nF = ws.filter(w => w.isFront).length || 1, nR = ws.filter(w => !w.isFront).length || 1;
        for (const w of ws) {
            w.brakeForce = this.brakeForce * (w.isFront ? this.brakeBalance / nF : (1 - this.brakeBalance) / nR);
        }
    }

    /** キーの押下状態を渡す（入力整形を通す）。{up,down,left,right,brake,handbrake,quick} */
    setKeys(keys) {
        this._keys = { ...keys };
        return this;
    }

    /** アナログ入力を直接渡す（入力整形を通さない）。steer は -1..1（× maxSteer）か steerAngle[rad] */
    setInput(input) {
        this._keys = null;
        if (!input || input.steerAngle === undefined) this.input.steerAngle = undefined;
        return super.setInput(input);
    }

    /** 現在の駆動方式の名前（driveSplit から） */
    get driveSystemName() {
        if (this.driveSplit <= 0) return "FR";
        if (this.driveSplit >= 1) return "FF";
        return `4WD ${Math.round(this.driveSplit * 100)}:${Math.round((1 - this.driveSplit) * 100)}`;
    }

    /** 車全体の駆動力 [N] */
    engineForce(throttle) {
        const e = this.engine;
        let v = Math.abs(this.speed);
        if (this.vehicle.wheelModel?.wheelSpin) {
            // 空転していればホイール周速で出力上限が決まる
            const ws = this.vehicle.drivenWheelSpeed(w => w.isFront ? this.driveSplit > 0 : this.driveSplit < 1);
            v = Math.max(v, ws);
        }
        v = Math.max(v, 1);
        let f = Math.min(e.maxForce, e.power / v);
        if (e.maxSpeed > 0 && throttle > 0) f *= Math.min(Math.max((1.012 * e.maxSpeed - Math.abs(this.speed)) / (0.016 * e.maxSpeed), 0), 1);   // 速度リミッター
        return throttle >= 0 ? throttle * f : throttle * f * e.reverseRatio;
    }

    update() {
        if (this.disposed) return;
        const dt = this.scene.getPhysicsEngine().getTimeStep();
        let steerDir;
        if (this._keys) {
            const r = this.shaper.update(this._keys, dt, this.speed, this.driftAngleDeg, this.surfaceGrip);
            this.input.throttle = r.throttle;
            this.input.brake = r.brake;
            this.input.handbrake = r.handbrake;
            this.input.steerAngle = r.steerAngle;
            this.input.quick = !!this._keys.quick;
            steerDir = r.steerDir;
        }
        const inp = this.input;
        let rawSteer = inp.steerAngle ?? clamp(inp.steer || 0, -1, 1) * this.maxSteer * (inp.quick ? this.quickSteerScale : 1);
        rawSteer = this.applyYawControl(rawSteer, inp, steerDir ?? 0, dt);
        steerDir ??= clamp(inp.steer || 0, -1, 1);
        const throttle = clamp(inp.throttle || 0, -1, 1);
        const brake = clamp(Number(inp.brake) || 0, 0, 1);
        const handbrake = clamp(Number(inp.handbrake) || 0, 0, 1);

        // クイックターン中はアシスト類を止める（判定は前フレームの状態で）
        this.quickTurnActive = this.wantsQuickTurn(!!inp.quick, steerDir);
        this.updateDriveState(dt, steerDir, throttle);
        const steer = this.computeSteer(rawSteer, steerDir, dt);
        this.limiterYawActive = false;
        // 層が働いている間は旋回アシストを止める (曲がる速さは層が決める)。スピン防止は残す (滑り出したあとの安全のため)
        const throttleScale = this.quickTurnActive ? 1 : this.applySpinGuard(dt);
        if (!this.quickTurnActive && !this.yawControlActive) this.applyTurnAssist(steer, dt);
        this.applyQuickTurn(steerDir, steer, dt);

        const ws = this.vehicle.wheels;
        const total = this.engineForce(throttle * throttleScale);
        const tcsTarget = (Math.abs(steer) > this.tcsSteerThresholdDeg * DEG ? this.tcsTurning : this.tcsStraight) ?? 3;
        const dtc = (tcsTarget > this._tcs ? this.tcsRiseRate : this.tcsFallRate) * dt;
        this._tcs += clamp(tcsTarget - this._tcs, -dtc, dtc);
        const tcs = this._tcs >= 3 ? null : this._tcs;
        this.tcsActive = false;
        for (const front of [true, false]) {
            const axle = ws.filter(w => w.isFront === front);
            if (!axle.length) continue;
            let f = total * (front ? this.driveSplit : 1 - this.driveSplit);
            if (tcs != null && f !== 0) {
                // トラクションコントロール：前フレームの荷重から求めた駆動輪のグリップで上限をかける
                const tire = front ? this.vehicle.tireFront : this.vehicle.tireRear;
                const cap = tcs * axle.reduce((s, w) => s + (w.inContact ? tire.muLong * (w.surfaceMuLong ?? w.surface?.muLong ?? 1) * (w.load || 0) : 0), 0);
                if (cap > 0 && Math.abs(f) > cap) { f = Math.sign(f) * cap; this.tcsActive = true; }
            }
            for (const w of axle) w.force = f / axle.length;
        }
        for (const w of ws) {
            if (w.isSteering) w.steering = steer;
            w.brake = brake;
            w.handbrake = w.isFront ? 0 : handbrake;
        }
        this.vehicle.update();
        this.syncWheelMeshes();
    }

    /**
     * 「曲がる速さの指示」の層：キー入力（入力整形済み）を曲がる速さの指示として、舵角を決め直す。
     * サイドブレーキ・クイックターン中、低速、キー入力でない（アナログの舵角指定）ときは入力そのまま
     */
    applyYawControl(rawSteer, inp, steerDir, dt) {
        const y = this.yawControl;
        this.yawControlActive = false;
        // 指示 (-1..1)：キーの向きへ rise 秒で上がり、fall 秒で戻る（入力整形の舵角は戻りが速すぎて、細かく押すと指示が小さくなるため別に持つ）
        const tgt = clamp(steerDir || 0, -1, 1), c0 = this._ycCmd || 0;
        const rate = (Math.abs(tgt) > Math.abs(c0) && (c0 === 0 || Math.sign(tgt) === Math.sign(c0))) ? 1 / y.rise : 1 / y.fall;
        this._ycCmd = c0 + clamp(tgt - c0, -rate * dt, rate * dt);
        if (!y || !y.enabled || !this._keys || inp.quick || (inp.handbrake || 0) > 0.05) { this._ycI = 0; return rawSteer; }
        const v = this.speed, av = Math.abs(v);
        if (av * 3.6 < y.minKmh || v < 0) { this._ycI = 0; return rawSteer; }
        const sh = this.shaper;
        const cmd = this._ycCmd;
        const aLim = y.aLat * (this.surfaceGrip ?? 1);
        const omCap = Math.min(y.omegaMax, aLim / Math.max(av, 1));
        const rDes = cmd * omCap;
        const lim = sh.maxSteerAt(av, false, this.surfaceGrip ?? 1);
        const err = rDes - this.yawRate;
        // 積み重ね: 舵角の上限に張り付いている間は増やさない (積みすぎ防止)
        const ff = Math.atan(sh.wheelbase * rDes / Math.max(av, 1)) * y.ff;
        const iNext = clamp((this._ycI || 0) + y.ki * err * dt, -lim, lim);
        const stTry = ff + y.kp * err + iNext;
        if (Math.abs(stTry) < lim || Math.sign(err) !== Math.sign(stTry)) this._ycI = iNext;
        const st = ff + y.kp * err + (this._ycI || 0);
        this.yawControlActive = true;
        this.yawControlTarget = rDes;
        return clamp(st, -lim, lim);
    }

    /** クイックターンをかける条件か */
    wantsQuickTurn(quick, steerDir) {
        const q = this.quickTurn;
        return !!(q.enabled && quick && steerDir && Math.abs(this.speedKmh) >= q.minKmh
            && this.nWheelsOnGround >= q.minWheelsOnGround);
    }

    /**
     * クイックターン：物理を無視して車体のヨー角速度を yawRateDeg に寄せ、進行方向も velocityFollow だけ一緒に回す。
     * 離した直後は releaseTime の間、回転の勢いをハンドル角に見合う値まで落とす。
     */
    applyQuickTurn(steerDir, steer, dt) {
        const q = this.quickTurn;
        this.quickTurnReleasing = false;
        if (!this.quickTurnActive && this._quickRelease <= 0) return;
        const up = this.mesh.up;
        this.body.getAngularVelocityToRef(_w);
        const yaw = Vector3.Dot(_w, up);
        let newYaw;
        if (this.quickTurnActive) {
            const sgn = this.speed >= 0 ? 1 : -1;               // 後退中は向きを反転（ハンドルと同じ感覚）
            const target = steerDir * sgn * q.yawRateDeg * DEG;
            const rate = q.yawRateDeg * DEG / Math.max(q.rampTime, 1e-3);
            newYaw = yaw + clamp(target - yaw, -rate * dt, rate * dt);
            this._quickRelease = q.releaseTime;
            // 進行方向（水平成分）も回す
            this.body.getLinearVelocityToRef(_lv);
            const vUp = Vector3.Dot(_lv, up);
            _lv.subtractInPlace(up.scale(vUp));
            Quaternion.RotationAxisToRef(up, newYaw * dt * q.velocityFollow, _q);
            _lv.rotateByQuaternionToRef(_q, _lv);
            _lv.addInPlace(up.scale(vUp));
            this.body.setLinearVelocity(_lv);
        } else {
            // 離した直後：ハンドル角に見合うヨー角速度まで素早く落とす
            this._quickRelease -= dt;
            const v = this.speed;
            const rMax = Math.abs(v) > 1 ? 9.8 / Math.abs(v) : 1;
            const natural = clamp(v * Math.tan(steer) / this.shaper.wheelbase, -rMax, rMax);
            newYaw = yaw + (natural - yaw) * Math.min(1, dt / Math.max(q.releaseTime, 1e-3) * 2);
            this.quickTurnReleasing = true;
            // 今のドリフト角をリミッターの保持角にする（離した後に角度が増えないように）
            this.holdDriftDeg = Math.abs(this.driftAngleDeg);
        }
        _w.addInPlace(up.scale(newYaw - yaw));
        this.body.setAngularVelocity(_w);
    }

    teleport(position, yawOrTarget = 0) {
        super.teleport(position, yawOrTarget);
        this.shaper.reset();
        this.quickTurnActive = false; this._quickRelease = 0;
        this.input.steerAngle = undefined;
        this._tcs = this.tcsStraight ?? 3;
        this.setDriveState(DriveState.GRIP);
        this.driftTime = 0; this.driftDirection = 0; this.assistAmount = 0; this._steerOut = 0;
        this.holdDriftDeg = 0; this._prevAbsBeta = 0; this._lowAngleTime = 0;
        this.currentDrift = null;
        for (const w of this.vehicle.wheels) w.omega = 0;
    }

    // ---- 走行状態 ----

    /** 車体ローカルのヨー角速度 [rad/s]（右回りが正） */
    get yawRate() {
        this.body.getAngularVelocityToRef(_w);
        return Vector3.Dot(_w, this.mesh.up);
    }

    setDriveState(state) {
        if (this.driveState === state) return;
        const S = DriveState, prev = this.driveState;
        this.prevDriveState = prev;
        this.driveState = state;
        this.stateTime = 0;
        const wasDrifting = prev === S.ENTRY || prev === S.DRIFT;
        const isDrifting = state === S.ENTRY || state === S.DRIFT;
        if (!wasDrifting && isDrifting) {
            this.currentDrift = { time: 0, maxAngleDeg: 0, distance: 0, score: 0, spun: false, direction: this.driftDirection };
            this.onDriftStartObservable?.notifyObservers({ direction: this.driftDirection });
        } else if (wasDrifting && !isDrifting && this.currentDrift) {
            const r = this.currentDrift;
            r.spun = state === S.SPIN;
            if (r.spun) r.score = 0; else this.totalDriftScore += r.score;
            this.lastDrift = r;
            this.currentDrift = null;
            this.onDriftEndObservable?.notifyObservers(r);
        }
        this.onDriveStateChangedObservable?.notifyObservers({ state, prev });
    }

    /** ドリフト角・後輪の滑り・速度から走行状態を更新（ヒステリシス付き） */
    updateDriveState(dt, steerDir = 0, throttle = 0) {
        const a = this.assist, S = DriveState;
        const beta = this.driftAngleDeg, ab = Math.abs(beta);
        const rearSliding = this.vehicle.wheels.some(w => !w.isFront && w.isSliding);
        this.stateTime += dt;

        // 旋回方向：車体は進行方向より内側を向く（ドリフト角と逆符号）。反対側へ振れたら更新し、保持角も取り直す
        if (ab > a.enterDeg) {
            const d = -Math.sign(beta);
            if (d !== this.driftDirection && this.driveState !== S.GRIP) this.holdDriftDeg = ab;
            this.driftDirection = d;
        }
        this._lowAngleTime = ab < a.exitDeg ? (this._lowAngleTime || 0) + dt : 0;

        if (Math.abs(this.speedKmh) < a.minKmh) {
            if (this.nWheelsOnGround > 0) this.setDriveState(S.GRIP);
        } else if (this.nWheelsOnGround > 0) {
            const drifting = this.driveState === S.ENTRY || this.driveState === S.DRIFT;
            if (drifting && ab > a.spinDeg) {
                this.setDriveState(S.SPIN);
            } else switch (this.driveState) {
                case S.GRIP:
                    if (ab > a.enterDeg && rearSliding) {
                        this.setDriveState(S.ENTRY);
                        this.holdDriftDeg = ab;         // 今の角度から保持を始める
                    }
                    break;
                case S.ENTRY:
                    if (ab > a.driftDeg) this.setDriveState(S.DRIFT);
                    else if (ab < a.exitDeg && this.stateTime > 0.3) this.setDriveState(S.RECOVER);
                    break;
                case S.DRIFT:
                    if (this._lowAngleTime > a.exitHoldTime) this.setDriveState(S.RECOVER);
                    break;
                case S.RECOVER:
                    if (this.stateTime > a.recoverTime) this.setDriveState(S.GRIP);
                    break;
                case S.SPIN:
                    if (ab < a.driftDeg) this.setDriveState(S.RECOVER);
                    break;
            }
        }
        const drifting = this.driveState === S.ENTRY || this.driveState === S.DRIFT;
        this.driftTime = drifting ? this.driftTime + dt : 0;
        if (drifting && this.currentDrift) {
            const d = this.currentDrift, kmh = Math.abs(this.speedKmh);
            d.time += dt;
            d.maxAngleDeg = Math.max(d.maxAngleDeg, ab);
            d.distance += Math.abs(this.speed) * dt;
            d.score += ab * kmh * dt * a.scoreScale;
            d.direction = this.driftDirection;
        }
    }

    /**
     * スピン防止：ドリフト角が「保持角（手動中は maxDriftDeg）＋余裕」を超えたら、
     * ドリフトを深くする向きの回転を抑え、アクセルを絞る。
     * @returns {number} アクセルに掛ける倍率（0..1）
     */
    applySpinGuard(dt) {
        const a = this.assist, S = DriveState;
        this.spinGuardActive = false;
        if (this.nWheelsOnGround === 0 || Math.abs(this.speedKmh) < a.minKmh) return 1;
        const ab = Math.abs(this.driftAngleDeg);
        const drifting = this.driveState === S.ENTRY || this.driveState === S.DRIFT || this.driveState === S.SPIN;
        const dir = this.driftDirection || -Math.sign(this.driftAngleDeg);
        const rIn = this.yawRate * dir;              // 正：ドリフト角を大きくする向きの回転
        let throttleScale = 1;

        // (1) リミッター（左右キーを離しているとき）：保持角を超えて増えようとする回転を弱める
        if (drifting && !this.counterSteerManual && a.limiterYaw && a.counterSteer && rIn > 0) {
            const dAb = this._dAb || 0;
            const e = clamp((ab - this.holdDriftDeg + 0.1 * Math.max(dAb, 0)) / a.limiterYawRangeDeg, 0, 1);
            if (e > 0) {
                const dOmega = -dir * rIn * a.limiterYaw * a.counterSteer * e * Math.min(1, dt * 10);
                this.body.applyAngularImpulse(this.mesh.up.scale(this._yawInertia * dOmega));
                this.limiterYawActive = true;
            }
        }

        // (2) スピン防止：保持角（手動中は maxDriftDeg）を大きく超えたら回転を抑えてアクセルを絞る
        const g = a.spinGuard;
        if (g) {
            let excess;
            if (this.driveState === S.SPIN) excess = 1;
            else {
                const base = drifting && !this.counterSteerManual ? Math.max(this.holdDriftDeg, a.enterDeg) : a.maxDriftDeg;
                excess = clamp((ab - base - a.spinGuardMarginDeg) / 20, 0, 1);
            }
            if (excess > 0) {
                if (rIn > 0) {
                    const dOmega = -dir * rIn * g * excess * Math.min(1, dt * 10);
                    this.body.applyAngularImpulse(this.mesh.up.scale(this._yawInertia * dOmega));
                }
                this.spinGuardActive = true;
                throttleScale = 1 - a.spinGuardThrottleCut * g * excess;
            }
        }
        return throttleScale;
    }

    /**
     * 旋回アシスト（GRIP 中のみ）：ハンドル角から求めたヨー角速度 v·tanδ/L に届かないぶんを補う。
     * 上限は turnAssistG [G] 相当。曲がる向きに足すだけで、回転を止める向きには使わない。
     */
    applyTurnAssist(steer, dt) {
        const a = this.assist;
        this.turnAssistActive = false;
        if (!a.turnAssist || this.driveState !== DriveState.GRIP || this.nWheelsOnGround < 3) return;
        const v = this.speed;
        if (Math.abs(v) < 3 || Math.abs(steer) < 0.2 * DEG) return;
        const rMax = a.turnAssistG * this.surfaceGrip * 9.8 / Math.abs(v);
        const rTarget = clamp(v * Math.tan(steer) / this.shaper.wheelbase, -rMax, rMax);
        const err = rTarget - this.yawRate;
        if (err * rTarget <= 0) return;
        const dOmega = err * a.turnAssist * Math.min(1, dt * 8);
        this.body.applyAngularImpulse(this.mesh.up.scale(this._yawInertia * dOmega));
        this.turnAssistActive = true;
    }

    /**
     * 前輪の舵角を決める。GRIP 中は入力そのまま。
     * ドリフト中は自動カウンターステア（リミッター）：ドリフト角が保持角より大きくならないよう、
     * 必要なときだけ入力よりカウンター側へ切る。曲がる側のキーを押している間は無効。
     */
    computeSteer(rawSteer, steerDir, dt) {
        const a = this.assist, S = DriveState;
        const ab = Math.abs(this.driftAngleDeg);
        const dAb = (ab - this._prevAbsBeta) / dt;   // ドリフト角の変化速度 [deg/s]
        this._prevAbsBeta = ab;
        this._dAb = dAb;
        const dir = this.driftDirection;

        let k = 0;
        switch (this.driveState) {
            case S.ENTRY: case S.DRIFT: case S.SPIN: k = 1; break;
            case S.RECOVER: k = Math.max(0, 1 - this.stateTime / a.recoverTime); break;
        }
        // ドリフト角が exitDeg を下回った（グリップが戻った）、または反対側へ振り返したら、すぐ止める（段階 7）。
        //   以前は DRIFT のまま exitHoldTime、RECOVER で recoverTime のあいだ効き続け、振り返しで逆に切ることがあった
        if (k > 0 && (ab < a.exitDeg || (this.driftAngleDeg !== 0 && -Math.sign(this.driftAngleDeg) !== dir))) k = 0;
        // 曲がる側のキーを押している＝手動で角度を大きくしている → リミッター無効
        this.counterSteerManual = k > 0 && (steerDir * dir > 0 || this.quickTurnActive);
        if (this.counterSteerManual) k = 0;

        // 保持角：手動中は今の角度に追従、それ以外は下がる方向にだけ動く（自然に浅くなるのは許す）
        if (this.driveState === S.GRIP) this.holdDriftDeg = 0;
        else if (this.counterSteerManual) this.holdDriftDeg = ab;
        else this.holdDriftDeg = Math.min(this.holdDriftDeg || ab, Math.max(ab, a.exitDeg));

        // 介入量はなめらかに上げ下げする（0.1 秒で 0→1）
        this.assistAmount += clamp(k * a.counterSteer - this.assistAmount, -dt / 0.1, dt / 0.1);

        let target = rawSteer;
        if (this.assistAmount > 1e-3 && dir !== 0) {
            // 前車軸での横速度 → 前輪を進行方向へ向ける角度
            const lv = this.vehicle.localVelocity;
            const vLatFront = lv.x + this.yawRate * this.frontAxleZ;
            const align = Math.atan2(vLatFront, Math.max(Math.abs(lv.z), 1));
            // 保持角を超えている／角度が増えているぶんだけカウンター側へ
            const offsetDeg = clamp(a.kp * (this.holdDriftDeg - ab) - a.kd * dAb, -a.maxOffsetDeg, a.maxOffsetDeg);
            const limit = clamp(align + dir * offsetDeg * DEG, -a.counterSteerMaxDeg * DEG, a.counterSteerMaxDeg * DEG);
            // 入力のほうがカウンター側ならそのまま（入力より内側には切らない）
            const limited = dir > 0 ? Math.min(rawSteer, limit) : Math.max(rawSteer, limit);
            target = rawSteer + (limited - rawSteer) * this.assistAmount;
            const maxStep = a.steerRateDeg * DEG * dt;
            target = this._steerOut + clamp(target - this._steerOut, -maxStep, maxStep);
        }
        this._steerOut = target;
        return target;
    }

    /** 旧名（段階 2）。保持角を返す */
    get targetDriftDeg() { return this.holdDriftDeg; }

    // ---- 計測値 ----

    /** ドリフト角 [deg]：車体の向きと進行方向のずれ（進行方向が車体の右側なら正）。低速では 0 */
    get driftAngleDeg() {
        const lv = this.vehicle.localVelocity;
        const vh = Math.hypot(lv.x, lv.z);
        if (vh < 3) return 0;
        return Math.atan2(lv.x, Math.abs(lv.z)) / DEG;
    }

    /** ドリフト中か（走行状態が ENTRY / DRIFT） */
    get isDrifting() {
        return this.driveState === DriveState.ENTRY || this.driveState === DriveState.DRIFT;
    }

    /** 各輪の状態（デバッグ表示用） */
    get wheelInfo() {
        return this.vehicle.wheels.map(w => ({
            name: w.name, load: w.load ?? 0, slipDeg: (w.slipAngle ?? 0) / DEG,
            sliding: !!w.isSliding, spinning: !!w.isSpinning, locked: !!w.isLocked, grip: w.gripUsage ?? 0,
            slipRatio: w.slipRatio ?? 0, omega: w.omega ?? 0,
            surface: w.inContact ? (w.surface?.label ?? "-") : "空中",
        }));
    }
}

/**
 * ドリフト向けの車を作る
 * @param {BABYLON.Scene} scene
 * @param {object} options  DRIFT_CAR_DEFAULTS と Vehicle3 の CAR_DEFAULTS を参照。
 *                          preset（"drift" | "grip" | "lightFR" | "slipFF" | "heavy4WD" | "offroad"）の値をベースに、個別指定で上書き。
 */
export function createDriftCar(scene, options = {}) {
    const presetName = options.preset ?? DRIFT_CAR_DEFAULTS.preset;
    const preset = PRESETS[presetName] ?? {};
    const o = { ...DRIFT_CAR_DEFAULTS, ...preset, ...defined(options) };
    o.chassis = { ...DRIFT_CAR_DEFAULTS.chassis, ...preset.chassis, ...defined(options.chassis) };
    o.wheel = { ...DRIFT_CAR_DEFAULTS.wheel, ...preset.wheel, ...defined(options.wheel) };
    o.input = { ...preset.input, ...defined(options.input) };
    o.quickTurn = { ...preset.quickTurn, ...defined(options.quickTurn) };
    if (preset.wheelMesh && options.wheelMesh === undefined) o.wheelMesh = { ...preset.wheelMesh };
    o.tireFront = { ...preset.tireFront, ...defined(options.tireFront) };
    o.tireRear = { ...preset.tireRear, ...defined(options.tireRear) };
    o.engine = { ...preset.engine, ...defined(options.engine) };
    o.assist = { ...preset.assist, ...defined(options.assist) };
    o.yawControl = { ...preset.yawControl, ...defined(options.yawControl) };
    o.wheelModel = { ...preset.wheelModel, ...defined(options.wheelModel) };
    o.lsdFront = { ...preset.lsdFront, ...defined(options.lsdFront) };
    o.lsdRear = { ...preset.lsdRear, ...defined(options.lsdRear) };
    o.assistLevel = options.assistLevel ?? preset.assistLevel ?? DRIFT_CAR_DEFAULTS.assistLevel;
    o.vehicleClass = TireVehicle;
    o.carClass = DriftCar;
    let car = createRaycastCar(scene, o);
    if (!(car instanceof DriftCar)) {
        // Vehicle3.js が vehicleClass / carClass に未対応の版でも動くよう、ここで組み替える
        const old = car.vehicle;
        const vehicle = new TireVehicle(car.body, scene, {
            numberOfFramesToPredict: old.numberOfFramesToPredict, predictionRatio: old.predictionRatio,
            antiRollEnabled: old.antiRollEnabled, resetApplyImp: old.resetApplyImp, rayQuery: old.rayQuery,
            options: o,
        });
        old.wheels.forEach(w => vehicle.addWheel(w));
        old.antiRollAxles.forEach(a => vehicle.addAntiRollAxle(a));
        car = new DriftCar(scene, {
            mesh: car.mesh, body: car.body, shape: car.shape, vehicle,
            wheelMeshes: car.wheelMeshes, wheelMeshRotation: car.wheelMeshRotation, ownsMesh: car.ownsMesh,
        }, o);
        car.syncWheelMeshes();
    }
    car.presetName = presetName;
    car.presetLabel = preset.label ?? presetName;
    return car;
}
