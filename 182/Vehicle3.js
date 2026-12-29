// =====================================================================
// Vehicle3.js  -  Arcade Raycast Vehicle (Vehicle2.js のリファクタリング版)
//
//   元ネタ: Arcade Raycast Vehicle
//     https://forum.babylonjs.com/t/arcade-raycast-vehicle/45088
//     https://github.com/RaggarDK/ArcadeRaycastVehicle
//
// 構成
//   ・RaycastWheel      … ホイール1本分のパラメータと状態（Vehicle2 と互換）
//   ・RaycastVehicle    … 物理計算の本体（Vehicle2 と互換の低レベル API）
//   ・RaycastCar        … 車体メッシュ／物理ボディ／ホイール／ホイールメッシュ／
//                          入力（アクセル・ハンドル・ブレーキ）をまとめた高レベル API
//   ・createRaycastCar()… RaycastCar を 1 回の呼び出しで組み立てるファクトリ
//
// いちばん簡単な使い方
//   const car = createRaycastCar(scene, { chassis:{type:"box"}, wheel:{sideForce:6} });
//   scene.onBeforeRenderObservable.add(() => {
//       car.setInput({ throttle: 1, steer: 0, brake: 0 });  // -1..1 / -1..1 / 0..1
//       car.update();                                       // 物理＋ホイール表示を更新
//   });
//
// 前提：グローバルの BABYLON（Babylon.js 7 以降、Havok / Physics V2）
// =====================================================================

const {
    Vector3, Quaternion, Matrix, Axis, Color3,
    TransformNode, MeshBuilder, StandardMaterial,
    PhysicsBody, PhysicsMotionType, PhysicsShapeConvexHull, PhysicsRaycastResult, PhysicsPrestepType,
} = BABYLON;


// ---------------------------------------------------------------------
// 定数・ユーティリティ
// ---------------------------------------------------------------------

/** 駆動方式（番号は Vehicle2 利用側の _driveSystem と同じ） */
export const DriveSystem = Object.freeze({ AWD: 0, FF: 1, FR: 2 });
/** 駆動方式の表示名（DriveSystem の番号で引く） */
export const DriveSystemName = Object.freeze(["4WD", "FF", "FR"]);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Vector3 / [x,y,z] / {x,y,z} を受け取り、新しい Vector3 を返す */
const toVec3 = (v, def = Vector3.Zero()) => {
    if (v == null) return def.clone();
    if (v instanceof Vector3) return v.clone();
    if (Array.isArray(v)) return new Vector3(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
    return new Vector3(v.x ?? 0, v.y ?? 0, v.z ?? 0);
};

/** undefined のキーを取り除いたコピー（デフォルト値とのマージ用） */
const defined = (obj = {}) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

// 一時計算用（モジュール内で共有。処理はすべて同期的に完結する）
const _v0 = new Vector3(), _v1 = new Vector3(), _v2 = new Vector3();

/** body 上の点 point における速度（並進＋ω×r）を result に入れて返す */
const getBodyVelocityAtPointToRef = (body, point, result) => {
    body.getAngularVelocityToRef(_v0);
    point.subtractToRef(body.transformNode.position, _v1);
    Vector3.CrossToRef(_v0, _v1, result);
    body.getLinearVelocityToRef(_v2);
    return result.addInPlace(_v2);
};


// ---------------------------------------------------------------------
// RaycastWheel
// ---------------------------------------------------------------------

/** RaycastWheel のデフォルト値（Vehicle2 と同じ値） */
export const WHEEL_DEFAULTS = Object.freeze({
    positionLocal: [0, 0, 0],          // 車体ローカルでの取り付け位置
    suspensionAxisLocal: [0, -1, 0],   // サスペンションの伸びる向き
    axleAxisLocal: [1, 0, 0],          // 車軸（ホイールが回る軸）
    forwardAxisLocal: [0, 0, 1],       // ホイールの前方向（駆動方向）
    suspensionRestLength: 0.5,         // サスペンションの自然長
    suspensionForce: 15000,            // ばねの最大力
    suspensionDamping: 0.1,            // [0-1] ダンパー（suspensionForce に対する割合）
    sideForce: 40,                     // 横滑りを抑える強さ（小さいほど滑る：2=ドリフト, 6=スキー風, 40=グリップ）
    sideForcePositionRatio: 0.1,       // [0-1] 横力の作用点 0=接地点, 1=取り付け位置
    radius: 0.2,                       // ホイール半径
    rotationMultiplier: 0.1,           // 見た目の回転速度の係数
    brakeForce: 500,                   // ブレーキの強さ
    isFront: false,                    // 前輪か（RaycastCar の駆動方式で使用）
    isSteering: undefined,             // 操舵輪か（未指定なら isFront と同じ）
    name: "WheelTransform",
    scene: undefined,                  // TransformNode を作る Scene（未指定なら最後に作った Scene）
});

export class RaycastWheel {
    /**
     * @param {Partial<typeof WHEEL_DEFAULTS>} options
     *   ベクトル系は Vector3 / [x,y,z] のどちらでも可。渡したオブジェクトは複製されるので使い回してよい。
     */
    constructor(options = {}) {
        const o = { ...WHEEL_DEFAULTS, ...defined(options) };

        // --- 取り付け位置・軸 ---
        this.positionLocal = toVec3(o.positionLocal);
        this.positionWorld = this.positionLocal.clone();
        this.suspensionAxisLocal = toVec3(o.suspensionAxisLocal).normalize();
        this.suspensionAxisWorld = this.suspensionAxisLocal.clone();
        this.axleAxisLocal = toVec3(o.axleAxisLocal).normalize();
        this.forwardAxisLocal = toVec3(o.forwardAxisLocal).normalize();

        // --- 物理パラメータ ---
        this.suspensionRestLength = o.suspensionRestLength;
        this.suspensionForce = o.suspensionForce;
        this.suspensionDamping = o.suspensionDamping;
        this.sideForce = o.sideForce;
        this.sideForcePositionRatio = o.sideForcePositionRatio;
        this.radius = o.radius;
        this.rotationMultiplier = o.rotationMultiplier;
        this.brakeForce = o.brakeForce;

        // --- 役割 ---
        this.name = o.name;
        this.isFront = !!o.isFront;
        this.isSteering = o.isSteering ?? this.isFront;

        // --- サスペンションの状態 ---
        this.prevSuspensionLength = this.suspensionRestLength;
        this.suspensionLength = this.suspensionRestLength;

        // --- レイキャスト結果 ---
        this.hitBody = null;
        this.hitDistance = 0;
        this.hitNormal = new Vector3();
        this.hitPoint = new Vector3();
        this.inContact = false;

        // --- 入力（毎フレーム書き換える） ---
        this.steering = 0;   // 操舵角 [rad]
        this.rotation = 0;   // 見た目の回転角（累積）
        this.force = 0;      // 駆動力（正で前進）
        this.brake = 0;      // ブレーキ量 0..1（true/false も可）

        // --- 見た目用の姿勢 ---
        this.transform = new TransformNode(o.name, o.scene);
        this.transform.rotationQuaternion = new Quaternion();
    }

    dispose() {
        this.transform?.dispose();
        this.transform = null;
    }
}


// ---------------------------------------------------------------------
// RaycastVehicle（低レベル API / Vehicle2 互換）
// ---------------------------------------------------------------------

export class RaycastVehicle {
    /**
     * @param {BABYLON.PhysicsBody} body  車体（シャーシ）の物理ボディ
     * @param {BABYLON.Scene} scene
     * @param {object} [options]
     * @param {number} [options.numberOfFramesToPredict=60] 空中での着地予測フレーム数
     * @param {number} [options.predictionRatio=0.6]  [0-1] 着地姿勢へ寄せる割合（0 で無効）
     * @param {boolean} [options.antiRollEnabled=false] アンチロールを有効にするか
     * @param {number} [options.resetApplyImp=5000]   姿勢リセット時に真上へ与える力積
     * @param {object} [options.rayQuery]  raycastToRef に渡すクエリ（{membership, collideWith}）
     */
    constructor(body, scene, options = {}) {
        this.body = body;
        this.scene = scene;
        this.physicsEngine = scene.getPhysicsEngine();
        this.wheels = [];
        this.antiRollAxles = [];

        this.numberOfFramesToPredict = options.numberOfFramesToPredict ?? 60;
        this.predictionRatio = options.predictionRatio ?? 0.6;
        this.antiRollEnabled = options.antiRollEnabled ?? false;
        this.resetApplyImp = options.resetApplyImp ?? 5000;
        this.rayQuery = options.rayQuery;

        this.nWheelsOnGround = 0;
        this.speed = 0;                       // 前後方向の速度 [m/s]（ローカルZ）
        this.localVelocity = new Vector3();   // ローカル座標での速度

        this._resetPosture = 0;
        this._dt = 1 / 60;
        this._raycastResult = new PhysicsRaycastResult();

        // 再利用する一時変数
        this.tmp1 = new Vector3();
        this.tmp2 = new Vector3();
        this.tmpq1 = new Quaternion();
        this._tmpMat = new Matrix();
    }

    // ---- ホイール／アンチロールの登録 ----

    addWheel(wheel) {
        this.wheels.push(wheel);
        return wheel;
    }

    /** wheel または index で削除（index 優先） */
    removeWheel(wheel, index) {
        const i = index ?? this.wheels.indexOf(wheel);
        if (i >= 0) this.wheels.splice(i, 1);
    }

    /** @param {{wheelA:number, wheelB:number, force:number}} axle */
    addAntiRollAxle(axle) {
        this.antiRollAxles.push(axle);
        return axle;
    }

    /** axle または index で削除（index 優先） */
    removeAntiRollAxle(axle, index) {
        const i = index ?? this.antiRollAxles.indexOf(axle);
        if (i >= 0) this.antiRollAxles.splice(i, 1);
    }

    // ---- 毎フレームの更新 ----

    /** 1 フレーム分の計算。scene.onBeforeRenderObservable などから毎フレーム呼ぶ */
    update() {
        this.body.transformNode.computeWorldMatrix(true);
        this._dt = this.physicsEngine.getTimeStep();
        this.nWheelsOnGround = 0;
        this.updateVehicleSpeed();

        for (const wheel of this.wheels) {
            this.updateWheelTransform(wheel);
            this.updateWheelSteering(wheel);
            this.updateWheelRaycast(wheel);
            this.updateWheelSuspension(wheel);
            this.updateWheelForce(wheel);
            this.updateWheelBrake(wheel);
            this.updateWheelSideForce(wheel);
            this.updateWheelTransformPosition(wheel);
            this.updateWheelRotation(wheel);
        }

        if (this._resetPosture) this.onResetPosture();
        if (this.antiRollEnabled) this.updateAntiRoll();
    }

    /** 車体の速度をローカル座標に変換し、前後成分を speed に入れる */
    updateVehicleSpeed() {
        this.body.transformNode.getWorldMatrix().invertToRef(this._tmpMat);
        this.body.getLinearVelocityToRef(this.tmp1);
        Vector3.TransformNormalToRef(this.tmp1, this._tmpMat, this.localVelocity);
        this.speed = this.localVelocity.z;
    }

    /** ホイールの取り付け位置・サスペンション軸をワールド座標へ */
    updateWheelTransform(wheel) {
        const m = this.body.transformNode.getWorldMatrix();
        Vector3.TransformCoordinatesToRef(wheel.positionLocal, m, wheel.positionWorld);
        Vector3.TransformNormalToRef(wheel.suspensionAxisLocal, m, wheel.suspensionAxisWorld);
    }

    /** ホイールの姿勢 = 車体の回転 × 操舵回転 */
    updateWheelSteering(wheel) {
        Quaternion.RotationAxisToRef(wheel.suspensionAxisLocal.negateToRef(this.tmp1), wheel.steering, this.tmpq1);
        this.body.transformNode.rotationQuaternion.multiplyToRef(this.tmpq1, wheel.transform.rotationQuaternion);
        wheel.transform.rotationQuaternion.normalize();
        wheel.transform.computeWorldMatrix(true);
    }

    /** サスペンションの伸びきった先までレイを飛ばして接地判定 */
    updateWheelRaycast(wheel) {
        const rayEnd = this.tmp1.copyFrom(wheel.suspensionAxisWorld)
            .scaleInPlace(wheel.suspensionRestLength)
            .addInPlace(wheel.positionWorld);
        const res = this._raycastResult;
        this.physicsEngine.raycastToRef(wheel.positionWorld, rayEnd, res, this.rayQuery);
        if (!res.hasHit) {
            wheel.inContact = false;
            wheel.hitBody = null;
            return;
        }
        wheel.hitBody = res.body;
        wheel.hitPoint.copyFrom(res.hitPointWorld);
        wheel.hitNormal.copyFrom(res.hitNormalWorld);
        wheel.hitDistance = res.hitDistance;
        wheel.inContact = true;
        this.nWheelsOnGround++;
    }

    /** ばね（縮み量に比例）＋ダンパー（縮む速さに比例）の力を接地点に加える */
    updateWheelSuspension(wheel) {
        if (!wheel.inContact) {
            wheel.prevSuspensionLength = wheel.suspensionLength;
            wheel.hitDistance = wheel.suspensionRestLength;
            return;
        }
        wheel.suspensionLength = clamp(wheel.suspensionRestLength - wheel.hitDistance, 0, wheel.suspensionRestLength);
        const compressionRatio = wheel.suspensionLength / wheel.suspensionRestLength;
        const rate = (wheel.prevSuspensionLength - wheel.suspensionLength) / this._dt;
        wheel.prevSuspensionLength = wheel.suspensionLength;

        const force = wheel.suspensionForce * compressionRatio
                    - rate * wheel.suspensionForce * wheel.suspensionDamping;

        wheel.suspensionAxisWorld.scaleToRef(-force, this.tmp1);  // サスペンション軸の逆向き（＝上向き）
        this.body.applyForce(this.tmp1, wheel.hitPoint);
    }

    /** 駆動力：ホイールの前方向へ wheel.force を加える */
    updateWheelForce(wheel) {
        if (!wheel.inContact || !wheel.force) return;
        Vector3.TransformNormalToRef(wheel.forwardAxisLocal, wheel.transform.getWorldMatrix(), this.tmp1)
            .scaleInPlace(wheel.force);
        this.body.applyForce(this.tmp1, wheel.hitPoint);
    }

    /** ブレーキ：車体速度と逆向きに brakeForce × brake を加える */
    updateWheelBrake(wheel) {
        if (!wheel.inContact || !wheel.brake) return;
        this.body.getLinearVelocityToRef(this.tmp1);
        this.tmp1.scaleInPlace(-wheel.brakeForce * Number(wheel.brake));
        this.body.applyForce(this.tmp1, wheel.hitPoint);
    }

    /** 横滑り抑制：車軸方向の速度を打ち消す力を加える */
    updateWheelSideForce(wheel) {
        if (!wheel.inContact) return;
        const tireVel = getBodyVelocityAtPointToRef(this.body, wheel.positionWorld, this.tmp2);
        const sideDir = Vector3.TransformNormalToRef(wheel.axleAxisLocal, wheel.transform.getWorldMatrix(), this.tmp1);
        const sideVel = Vector3.Dot(sideDir, tireVel);
        const desiredAccel = -sideVel / this._dt;
        sideDir.scaleInPlace(wheel.sideForce * desiredAccel);
        Vector3.LerpToRef(wheel.hitPoint, wheel.positionWorld, wheel.sideForcePositionRatio, this.tmp2);
        this.body.applyForce(sideDir, this.tmp2);
    }

    /** 見た目のホイール中心位置（路面に乗るように） */
    updateWheelTransformPosition(wheel) {
        const p = wheel.transform.position.copyFrom(wheel.positionWorld);
        wheel.suspensionAxisWorld.scaleAndAddToRef(wheel.hitDistance - wheel.radius, p);
    }

    /** 見た目のホイール回転（物理には影響しない） */
    updateWheelRotation(wheel) {
        wheel.rotation += this.speed * wheel.rotationMultiplier * wheel.radius;
        Quaternion.RotationAxisToRef(wheel.axleAxisLocal, wheel.rotation, this.tmpq1);
        wheel.transform.rotationQuaternion.multiplyToRef(this.tmpq1, wheel.transform.rotationQuaternion);
        wheel.transform.rotationQuaternion.normalize();
    }

    /** アンチロール：左右の縮み差に応じて逆向きの力を加える（antiRollEnabled のときだけ） */
    updateAntiRoll() {
        for (const axle of this.antiRollAxles) {
            const wheelA = this.wheels[axle.wheelA];
            const wheelB = this.wheels[axle.wheelB];
            if (!wheelA || !wheelB) continue;
            if (!wheelA.inContact && !wheelB.inContact) continue;
            const [w0, w1] = wheelA.suspensionLength <= wheelB.suspensionLength ? [wheelA, wheelB] : [wheelB, wheelA];
            const maxLen = (wheelA.suspensionRestLength + wheelB.suspensionRestLength) / 2;
            const ratio = Math.min(w1.suspensionLength - w0.suspensionLength, maxLen) / maxLen;
            const f = this.tmp1.copyFrom(w0.suspensionAxisWorld).scaleInPlace(axle.force * ratio);
            this.body.applyForce(f, w0.positionWorld);
            f.copyFrom(w1.suspensionAxisWorld).scaleInPlace(-axle.force * ratio);
            this.body.applyForce(f, w1.positionWorld);
        }
    }

    /** 空中にいる間、着地点の法線に車体の上方向を寄せる（predictionRatio=0 なら何もしない） */
    updateVehiclePredictiveLanding() {
        if (this.nWheelsOnGround > 0 || this.predictionRatio <= 0) return;
        const body = this.body;
        const position = body.transformNode.position;
        const dt = this._dt;
        const predictTime = this.numberOfFramesToPredict * dt;

        // 予測位置 = p + v t + g t^2 / 2
        const gravity = this.tmp1.copyFrom(this.physicsEngine.gravity).scaleInPlace(body.getGravityFactor());
        const predicted = this.tmp2;
        body.getLinearVelocityToRef(predicted);
        predicted.scaleInPlace(predictTime);
        predicted.addInPlace(gravity.scaleInPlace(0.5 * predictTime * predictTime)).addInPlace(position);

        const res = this._raycastResult;
        this.physicsEngine.raycastToRef(position, predicted, res, this.rayQuery);
        if (!res.hasHit) return;

        // 着地までのおおよそのフレーム数（Vehicle2 と同じ経験則）
        const velocity = _v0;
        body.getLinearVelocityToRef(velocity);
        if (velocity.lengthSquared() < 1e-8) return;
        velocity.normalize();
        const dir = res.hitPointWorld.subtractToRef(position, this.tmp1);
        const disp = this.tmp2.set(
            velocity.x === 0 ? 0 : dir.x / velocity.x,
            velocity.y === 0 ? 0 : dir.y / velocity.y,
            velocity.z === 0 ? 0 : dir.z / velocity.z);
        const nFrames = disp.length();
        if (!(nFrames > 1e-6)) return;

        const up = Vector3.TransformNormalToRef(Axis.Y, body.transformNode.getWorldMatrix(), this.tmp1);
        const predictedAngVel = Vector3.CrossToRef(up, res.hitNormalWorld, this.tmp2).scaleInPlace(1 / (dt * nFrames));
        body.getAngularVelocityToRef(_v1);
        body.setAngularVelocity(Vector3.LerpToRef(_v1, predictedAngVel, this.predictionRatio, this.tmp1));
    }

    // ---- 姿勢リセット ----

    /** 真上にジャンプさせ、全輪が接地するまで着地姿勢補正を行う */
    doResetPosture() {
        this._resetPosture = 1;
        this.body.applyImpulse(new Vector3(0, this.resetApplyImp, 0), this.body.transformNode.absolutePosition);
    }

    onResetPosture() {
        if (this.nWheelsOnGround === this.wheels.length) {
            this._resetPosture = 0;
            return;
        }
        this.updateVehiclePredictiveLanding();
    }

    /** ホイールの TransformNode を破棄（車体の body は破棄しない） */
    dispose() {
        this.wheels.forEach(w => w.dispose());
        this.wheels.length = 0;
        this.antiRollAxles.length = 0;
    }
}


// ---------------------------------------------------------------------
// 高レベル API：RaycastCar / createRaycastCar
// ---------------------------------------------------------------------

/**
 * 4 輪の標準配置を作る。並び順は Vehicle2 の例と同じ
 *   [0]右後輪, [1]左後輪, [2]左前輪, [3]右前輪
 * 各要素は RaycastWheel のオプションとして使える（共通設定にマージされる）。
 */
export function fourWheelLayout({ halfWidth = 0.49, front = 0.8, rear = -0.7, y = 0 } = {}) {
    return [
        { name: "rearRight",  positionLocal: [ halfWidth, y, rear ],  isFront: false },
        { name: "rearLeft",   positionLocal: [-halfWidth, y, rear ],  isFront: false },
        { name: "frontLeft",  positionLocal: [-halfWidth, y, front], isFront: true },
        { name: "frontRight", positionLocal: [ halfWidth, y, front], isFront: true },
    ];
}

/** createRaycastCar のデフォルト値 */
export const CAR_DEFAULTS = Object.freeze({
    name: "Chassis",
    chassisMesh: null,          // 既存メッシュを車体にする場合に指定（chassis は無視）
    chassis: {                  // 車体メッシュを自動生成する場合の設定
        type: "box",            // "box" | "ellipsoid"
        width: 1, height: 0.4, depth: 2,
        segments: 8,            // ellipsoid の分割数
        color: null,            // Color3（emissiveColor）。null ならマテリアルを付けない
        alpha: 0.7,
    },
    position: [0, 5, 0],
    mass: undefined,            // 未指定なら形状から自動
    centerOfMass: [0, -0.5, 0],
    membershipMask: 2,          // 車体シェイプの filterMembershipMask
    rayQuery: undefined,        // ホイールのレイキャストに使うクエリ
    wheel: {                    // 全ホイール共通の RaycastWheel オプション
        suspensionRestLength: 0.6,
        suspensionDamping: 0.15,
    },
    wheels: null,               // ホイールごとのオプション配列（null なら fourWheelLayout()）
    wheelMesh: {                // false で非表示 / Mesh を渡すとそれを複製して使う
        height: 0.3,
        diameter: undefined,    // 未指定なら wheel.radius*2
        color: Color3.Gray(),
        wireframe: true,
    },
    wheelMeshRotation: Quaternion.RotationAxis(Axis.Z, Math.PI / 2), // ホイールメッシュの向き補正（Cylinder 用）
    maxEngineForce: 2200,       // throttle=1 のときの駆動力（1 輪あたり）
    maxSteer: 0.2,              // steer=1 のときの操舵角 [rad]
    quickSteerScale: 3,         // input.quick=true のときの操舵倍率
    driveSystem: DriveSystem.AWD,
    antiRollAxles: [            // 0-1（後輪）, 2-3（前輪）
        { wheelA: 0, wheelB: 1, force: 10000 },
        { wheelA: 2, wheelB: 3, force: 10000 },
    ],
    antiRollEnabled: false,
    numberOfFramesToPredict: 60,
    predictionRatio: 0,
    resetApplyImp: 5000,
});

export class RaycastCar {
    /**
     * 通常は createRaycastCar() から作る。
     * @param {BABYLON.Scene} scene
     * @param {object} parts  { mesh, body, shape, vehicle, wheelMeshes, wheelMeshRotation, ownsMesh }
     * @param {object} params { maxEngineForce, maxSteer, quickSteerScale, driveSystem }
     */
    constructor(scene, parts, params = {}) {
        this.scene = scene;
        this.mesh = parts.mesh;
        this.body = parts.body;
        this.shape = parts.shape ?? null;
        this.vehicle = parts.vehicle;
        this.wheelMeshes = parts.wheelMeshes ?? [];
        this.wheelMeshRotation = parts.wheelMeshRotation ?? null;
        this.ownsMesh = parts.ownsMesh ?? true;

        this.maxEngineForce = params.maxEngineForce ?? CAR_DEFAULTS.maxEngineForce;
        this.maxSteer = params.maxSteer ?? CAR_DEFAULTS.maxSteer;
        this.quickSteerScale = params.quickSteerScale ?? CAR_DEFAULTS.quickSteerScale;
        this.driveSystem = params.driveSystem ?? CAR_DEFAULTS.driveSystem;

        /** 現在の入力。setInput() か直接書き換えて update() を呼ぶ */
        this.input = { throttle: 0, steer: 0, brake: 0, quick: false };
        this.disposed = false;
    }

    // ---- 参照用 ----
    get wheels() { return this.vehicle.wheels; }
    /** 前後方向の速度 [m/s]（後退で負） */
    get speed() { return this.vehicle.speed; }
    /** 前後方向の速度 [km/h] */
    get speedKmh() { return this.vehicle.speed * 3.6; }
    get nWheelsOnGround() { return this.vehicle.nWheelsOnGround; }
    get isAirborne() { return this.vehicle.nWheelsOnGround === 0; }
    get driveSystemName() { return DriveSystemName[this.driveSystem] ?? "?"; }

    /**
     * 入力をまとめて設定（指定したキーだけ上書き）
     * @param {{throttle?:number, steer?:number, brake?:number|boolean, quick?:boolean}} input
     *   throttle: -1..1（負で後退） / steer: -1..1（負で左） / brake: 0..1 / quick: 急旋回
     */
    setInput(input) {
        Object.assign(this.input, defined(input));
        return this;
    }

    /** 駆動方式を順送り（step=-1 で逆送り）。新しい方式名を返す */
    cycleDriveSystem(step = 1) {
        const n = DriveSystemName.length;
        this.driveSystem = ((this.driveSystem + step) % n + n) % n;
        return this.driveSystemName;
    }

    /** そのホイールが現在の駆動方式で駆動輪か */
    isDriven(wheel) {
        switch (this.driveSystem) {
            case DriveSystem.FF: return wheel.isFront;
            case DriveSystem.FR: return !wheel.isFront;
            default: return true;
        }
    }

    /** 入力をホイールへ反映 → 物理計算 → ホイールメッシュ更新。毎フレーム呼ぶ */
    update() {
        if (this.disposed) return;
        const inp = this.input;
        const steer = clamp(inp.steer || 0, -1, 1) * this.maxSteer * (inp.quick ? this.quickSteerScale : 1);
        const force = clamp(inp.throttle || 0, -1, 1) * this.maxEngineForce;
        const brake = clamp(Number(inp.brake) || 0, 0, 1);
        for (const w of this.vehicle.wheels) {
            if (w.isSteering) w.steering = steer;
            w.force = this.isDriven(w) ? force : 0;
            w.brake = brake;
        }
        this.vehicle.update();
        this.syncWheelMeshes();
    }

    /** ホイールメッシュを物理側のホイール姿勢に合わせる（update() から自動で呼ばれる） */
    syncWheelMeshes() {
        const wheels = this.vehicle.wheels;
        this.wheelMeshes.forEach((m, i) => {
            const w = wheels[i];
            if (!m || !w) return;
            m.position.copyFrom(w.transform.position);
            m.rotationQuaternion.copyFrom(w.transform.rotationQuaternion);
            if (this.wheelMeshRotation) m.rotationQuaternion.multiplyInPlace(this.wheelMeshRotation);
        });
    }

    /** ひっくり返ったときの姿勢リセット（真上にジャンプ） */
    resetPosture() {
        this.vehicle.doResetPosture();
    }

    /**
     * 指定位置へ移動して停止させる
     * @param {BABYLON.Vector3|number[]} position
     * @param {number|BABYLON.Vector3} [yawOrTarget=0]  ヨー角[rad]、または向かせたい地点
     */
    teleport(position, yawOrTarget = 0) {
        const p = toVec3(position);
        let yaw = yawOrTarget;
        if (typeof yawOrTarget !== "number") {
            const t = toVec3(yawOrTarget);
            yaw = Math.atan2(t.x - p.x, t.z - p.z);
        }
        this.mesh.position.copyFrom(p);
        Quaternion.RotationAxisToRef(Axis.Y, yaw, this.mesh.rotationQuaternion);
        this.mesh.computeWorldMatrix(true);
        this.body.setLinearVelocity(Vector3.Zero());
        this.body.setAngularVelocity(Vector3.Zero());
        this.vehicle._resetPosture = 0;
        for (const w of this.vehicle.wheels) {
            w.prevSuspensionLength = w.suspensionLength = w.suspensionRestLength;
        }
        this.input = { throttle: 0, steer: 0, brake: 0, quick: false };
    }

    /** ホイールメッシュ・ホイール・物理ボディ・車体メッシュをまとめて破棄 */
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        // インスタンス → 元メッシュの順で破棄
        [...this.wheelMeshes].reverse().forEach(m => m?.dispose());
        this.wheelMeshes = [];
        this.vehicle.dispose();
        this.body?.dispose();
        this.shape?.dispose();
        if (this.ownsMesh) this.mesh?.dispose();
    }
}

/**
 * 車体メッシュ・物理ボディ・ホイール・ホイールメッシュを一式作って RaycastCar を返す。
 * @param {BABYLON.Scene} scene
 * @param {Partial<typeof CAR_DEFAULTS>} options  CAR_DEFAULTS を参照。chassis / wheel / wheelMesh は部分指定で可。
 * @returns {RaycastCar}
 */
export function createRaycastCar(scene, options = {}) {
    const o = { ...CAR_DEFAULTS, ...defined(options) };
    const chassisOpt = { ...CAR_DEFAULTS.chassis, ...defined(options.chassis) };
    const wheelOpt = { ...CAR_DEFAULTS.wheel, ...defined(options.wheel) };

    // --- 車体メッシュ ---
    let mesh = o.chassisMesh;
    const ownsMesh = !mesh;
    if (!mesh) {
        const { type, width, height, depth, segments } = chassisOpt;
        mesh = type === "ellipsoid"
            ? MeshBuilder.CreateSphere(o.name, { diameterX: width, diameterY: height, diameterZ: depth, segments }, scene)
            : MeshBuilder.CreateBox(o.name, { width, height, depth }, scene);
        if (chassisOpt.color) {
            const mat = new StandardMaterial(o.name + "_mat", scene);
            mat.emissiveColor = chassisOpt.color;
            mat.alpha = chassisOpt.alpha;
            mesh.material = mat;
        }
    }
    mesh.position.copyFrom(toVec3(o.position));
    if (!mesh.rotationQuaternion) mesh.rotationQuaternion = new Quaternion();

    // --- 物理ボディ ---
    const shape = new PhysicsShapeConvexHull(mesh, scene);
    shape.filterMembershipMask = o.membershipMask;
    const body = new PhysicsBody(mesh, PhysicsMotionType.DYNAMIC, false, scene);
    body.shape = shape;
    const massProps = { centerOfMass: toVec3(o.centerOfMass) };
    if (o.mass !== undefined) massProps.mass = o.mass;
    body.setMassProperties(massProps);
    body.setPrestepType(PhysicsPrestepType.ACTION); // position / rotationQuaternion の直接変更を反映させる
    body.disablePreStep = false;

    // --- 車両モデルとホイール ---
    const vehicle = new RaycastVehicle(body, scene, {
        numberOfFramesToPredict: o.numberOfFramesToPredict,
        predictionRatio: o.predictionRatio,
        antiRollEnabled: o.antiRollEnabled,
        resetApplyImp: o.resetApplyImp,
        rayQuery: o.rayQuery,
    });
    const layout = o.wheels ?? fourWheelLayout();
    for (const w of layout) {
        vehicle.addWheel(new RaycastWheel({ ...wheelOpt, ...defined(w), scene }));
    }
    for (const axle of o.antiRollAxles ?? []) vehicle.addAntiRollAxle({ ...axle });

    // --- ホイールメッシュ ---
    let wheelMeshes = [];
    if (o.wheelMesh) {
        let base;
        if (o.wheelMesh instanceof BABYLON.AbstractMesh) {
            base = o.wheelMesh;
        } else {
            const wm = { ...CAR_DEFAULTS.wheelMesh, ...defined(o.wheelMesh === true ? {} : o.wheelMesh) };
            const radius = vehicle.wheels[0]?.radius ?? WHEEL_DEFAULTS.radius;
            base = MeshBuilder.CreateCylinder(o.name + "_wheel", { height: wm.height, diameter: wm.diameter ?? radius * 2 }, scene);
            const mat = new StandardMaterial(o.name + "_wheelMat", scene);
            mat.diffuseColor = wm.color;
            mat.wireframe = !!wm.wireframe;
            base.material = mat;
        }
        wheelMeshes = vehicle.wheels.map((w, i) => (i === 0 ? base : base.createInstance(`${o.name}_wheel${i}`)));
        wheelMeshes.forEach(m => { m.rotationQuaternion = new Quaternion(); });
    }

    const car = new RaycastCar(scene,
        { mesh, body, shape, vehicle, wheelMeshes, wheelMeshRotation: o.wheelMeshRotation, ownsMesh },
        { maxEngineForce: o.maxEngineForce, maxSteer: o.maxSteer, quickSteerScale: o.quickSteerScale, driveSystem: o.driveSystem });
    car.syncWheelMeshes();
    return car;
}
