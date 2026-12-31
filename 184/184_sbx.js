// ============================================================
//  スノーボードクロス  工程10: タッチ操作（バーチャルスティック）・画面表示の整理（版 10.2）
//    10.2: 板を両端が反った形に変更。人形を関節つきに変更。姿勢は体の縮小ではなく、膝・腰・腕の曲げ伸ばしで表す（着地で沈み込む動きも追加）
//    10.1: 左上の ☰ ボタン（H キー）でパネルを表示・非表示／確認用の表示に「タッチ操作の表示」を追加
//    （工程1～9 のすべての機能を含む）
//
//  タッチ操作（タッチできる端末でだけ表示。キーボード・マウスと同時に使える）:
//    左下のスティック: 左右 = ←→（倒した量に応じて曲がる）、上下（半分より多く倒す）= ↑↓
//    右下のボタン: プレイ中 = リスタート・一時停止・リプレイ ／ リプレイ中 = 中断・一時停止・2倍速・相手 ◀ ▶
//  画面表示: 右上の確認用の情報と左下のジャンプの記録、パネルの一部のボタンは「確認用の表示」が ON のときだけ表示
//  対象: Babylon.js 9 Playground（JavaScript）
//  仕様書: snowboard_cross_spec.md v0.2 の 3.3～3.4・14章(工程7)
//          （工程1～6のすべての機能を含む）
//
//  コース（生成器 v3）:
//    種類（長さと複雑さ）: ショート / ミディアム / ロング
//    タイプ: バランス / テクニカル（バンク中心）/ ジャンプ / ウェーブ / スピード（緩い大きな弧と長い斜面）
//    ギャップ: 大ジャンプでないと越えられず、越えれば緩い着地斜面へなめらかに着地できる形（B＋C）
//    曲がり方: 同じ向きのカーブが続くこともある（左右交互のジグザグばかりにならない）
//
//  操作:
//    ← / →         : エッジを立てて曲がる（空中では向きだけ少し変わる）
//    ↓             : 低い姿勢（タック）。踏切前は吸収 → 小ジャンプ＋加速
//                    ウェーブの下り斜面ではパンプで加速。凹凸を吸収して浮きにくくなる
//    ↑             : 高い姿勢（伸び上がり）。踏切前はポップ → 大ジャンプ
//    ↑ ＋ ← / →    : 横ずらし（板を横に向けて強く減速。踏切の判定区間と空中では無効）
//    R             : スタート地点から再スタート
//    C             : カメラの切り替え（標準 → 遠め → 低い位置）
//    O             : 俯瞰カメラ（確認用）の ON / OFF
//    P / Esc       : 一時停止
//    M             : デモ走行（自動走行）の作戦を切り替え
//    N             : 次のギャップの手前（35m）まで早送り
//    T             : 再生速度の切り替え（1倍 → 0.5倍 → 0.25倍）
//    G             : ゴーストの ON / OFF（タイムアタック）
//    クリック      : フリーで、俯瞰カメラ（O）か一時停止中（P）にコースをクリックすると、その地点から開始（仕様書 7.1）
//    V             : 直前の走行のリプレイ（どのカテゴリでも）
//
//  リプレイ（仕様書 9.1）:
//    画面を 2×2 に分けて、左上 標準 ／ 右上 定点カメラ ／ 左下 低い位置（体を消すのはこの画面だけ）／ 右下 相手の視点
//    相手: レースは COM、タイムアタックはゴースト、それ以外は基準タイムのデモ走行（判断あり）
//    プレイヤーの大ジャンプのうち最大飛距離の1回だけ、踏切から着地までを 0.2 倍速で再生する
//    操作: P 一時停止 ／ T 2倍速 ／ ←→ 右下の相手を切り替え ／ V・R リプレイを終えて次の走行へ
//    左上のパネル  : カテゴリ（フリー／タイムアタック／レース）・難易度・シード・アシスト・ゴースト・表示の切り替え
//
//  レース（仕様書 7.3）:
//    自分＋COM 3人。スタートゲートの4レーン（自分のレーンはランダム）から一斉にスタートし、ゴール順で順位を決める。
//    COM の強さは「セッションベスト → コースレコード → 基準タイム」を基準に、目標タイムへ合わせて自動で調整する。
//    選手同士は押し合う（転倒なし）。前の選手の真後ろではスリップストリームで空気抵抗が減る（CONFIG.slipstream で調整）
//
//  タイムアタック（仕様書 7.2）:
//    3・2・1・GO で計測開始。ゴールで記録を判定する（コース別・アシスト別）
//      セッションベスト: ページを再読み込みするまで ／ コースレコード: LocalStorage に保存（ゴーストの走りも）
//    デモ走行を使った走り・再生速度を変えた走りは記録しない
//
//  アシスト（仕様書 6章）:
//    あり: コースの端から 2m 外に見えない壁。ぶつかると跳ね返って減速する
//    なし: コースから外れすぎる・外にいる時間が長い・外で止まりそうになると、
//          暗転して最寄りのコース中央に戻し、2 秒止めてから参考速度の半分で再開する
// ============================================================

// const urlSkybox = "textures/skybox4"
const urlSkybox = "../111/textures/skybox4"

// ------------------------------------------------------------
// CONFIG（調整用パラメータ）
// ------------------------------------------------------------
const CONFIG = {
  sim: { dt: 1 / 120, maxSubSteps: 8 },

  course: {
    ds: 0.5,                 // 中心線のサンプリング間隔 [m]
    searchWindow: 20,        // (s,t) 変換の探索範囲（前回の s の ±）[m]
    checkpointInterval: 100, // 隠しチェックポイントの間隔 [m]
    offsideWidth: 15,        // コース外の雪面の幅（片側）[m]
    innerFoldRatio: 0.8,     // カーブ内側の幅の上限 = innerFoldRatio × R
    minInnerOffside: 3.0,    // 内側の雪面がこれより狭くなる場合は NG とする [m]
    bankHeightRatio: 0.35,   // バンクの壁の高さ H = ratio × W/2
    bankPower: 1.7,          // バンク断面の指数 p
    bankRampRatio: 0.15,     // バンクの入口・出口のなだらかな区間の割合
    slopeSmooth: 10,         // 傾斜の平滑化の半径 [サンプル]
    overlapMinDs: 50,        // 離れた区間同士の重なり判定の対象（s の差）[m]
    overlapCheckStep: 2,     // 重なり判定に使う断面の間隔 [m]
    maxRegenerate: 30,       // 重なりがあった場合に生成し直す最大回数
    maxHeadingDeg: 140,      // コースの向きの、スタート方向からの最大のずれ [度]（v3: 100 → 140。同じ向きのカーブが続けられるように）
    gapRunIn: 30,            // ギャップの手前に必ず置く助走の直線の長さ [m]（大ジャンプに必要な速度を出すため）
    meshColStep: 0.75,       // コース面の横方向の頂点間隔 [m]
    offsideCols: 8,          // コース外の雪面の横方向の分割数
    deepSnowStart: 0.5,      // コースの端からこの距離より外を深雪とする [m]
    offNoiseAmp: 0.25,       // 深雪の凹凸の大きさ [m]
  },

  // コースの種類ごとの生成パラメータ（[最小, 最大] は範囲内でランダム）
  //   表示名はショート・ミディアム・ロング（長さと複雑さが増える）。内部の名前（beginner など）と
  //   コースID は変えていないので、これまでの記録はそのまま使える
  difficulty: {
    beginner: {
      label: "ショート", width: 18, length: [400, 600], slopeDeg: 10,
      bankR: [30, 40], turnDeg: [40, 80],
      waveA: [0.4, 0.6], waveLambda: [12, 16], waveN: [3, 4],
      rollerA: 0.9, rollerLambda: 12,
      kickerH: [0.7, 1.0], kickerTheta: 15, tableLen: [4, 6], landLen: [8, 11],
      gap: null, drop: null, // ショートにはギャップ・ステップダウンはない（タイプの並びではテーブル・ローラーに置き換える）
      sequence: ["bank", "waves", "bank", "kickerTable", "bank", "roller", "bank", "kickerTable", "waves"],
    },
    intermediate: {
      label: "ミディアム", width: 15, length: [600, 900], slopeDeg: 12,
      bankR: [20, 30], turnDeg: [50, 100],
      waveA: [0.6, 0.8], waveLambda: [11, 14], waveN: [3, 5],
      rollerA: 1.2, rollerLambda: 12,
      kickerH: [1.0, 1.5], kickerTheta: 17, tableLen: [4, 6], landLen: [12, 18],
      gap: [14, 16], drop: [1.5, 2.0],
      gapKick: { H: 1.2, theta: 10, landLen: 30, landDrop: 3.0 }, // ギャップの踏切と着地斜面（v3）
      sequence: ["bank", "waves", "kickerTable", "bank", "stepDown", "bank", "roller", "kickerGap", "bank", "waves", "kickerTable"],
    },
    advanced: {
      label: "ロング", width: 12, length: [900, 1300], slopeDeg: 14,
      bankR: [16, 22], turnDeg: [60, 110],
      waveA: [0.8, 1.0], waveLambda: [10, 13], waveN: [4, 6],
      rollerA: 1.5, rollerLambda: 12,
      kickerH: [1.5, 2.0], kickerTheta: 19, tableLen: [3, 5], landLen: [16, 24],
      gap: [17, 19], drop: [2.0, 3.0],
      gapKick: { H: 1.3, theta: 10, landLen: 30, landDrop: 3.5 }, // ギャップの踏切と着地斜面（v3）
      sequence: ["bank", "bankS", "waves", "kickerGap", "bank", "stepDown", "waves", "bank", "kickerGap", "bankS", "roller", "kickerTable"],
    },
  },

  // コースのタイプ（仕様書 3.4）。sequence は地形パーツの並び（繰り返して使う）
  //   balance の並びは種類ごとの sequence（上の difficulty）を使う
  //   straight: パーツ間の直線の長さ ／ radiusScale・turnScale: バンクの半径・曲がる角度の倍率
  //   slopeAdd: 傾斜に加える角度 ／ waveNAdd: ウェーブの山の数に加える数 ／ sameDir: 同じ向きのカーブが続く確率
  courseTypes: {
    balance:   { label: "バランス",   sequence: null, straight: [8, 18], radiusScale: 1.0, turnScale: 1.0, slopeAdd: 0, waveNAdd: 0, sameDir: 0.35 },
    technical: { label: "テクニカル", sequence: ["bank", "bankS", "waves", "bank", "kickerTable", "bankS", "bank", "roller"],
                 straight: [5, 10], radiusScale: 0.92, turnScale: 1.15, slopeAdd: -1, waveNAdd: 0, sameDir: 0.35 },
    jump:      { label: "ジャンプ",   sequence: ["kickerTable", "bank", "kickerGap", "stepDown", "bank", "kickerTable", "roller", "kickerGap", "bank"],
                 straight: [10, 18], radiusScale: 1.1, turnScale: 0.9, slopeAdd: 0, waveNAdd: 0, sameDir: 0.35 },
    wave:      { label: "ウェーブ",   sequence: ["waves", "bank", "waves", "roller", "bank", "waves", "kickerTable", "bank", "roller"],
                 straight: [6, 12], radiusScale: 1.0, turnScale: 1.0, slopeAdd: 0, waveNAdd: 2, sameDir: 0.35 },
    speed:     { label: "スピード",   sequence: ["bank", "straightLong", "roller", "bank", "kickerTable", "straightLong", "bank", "waves"],
                 straight: [12, 24], radiusScale: 1.7, turnScale: 0.6, slopeAdd: 1.5, waveNAdd: -1, sameDir: 0.25 },
  },

  lines: {
    sideWidth: 0.15, lipWidth: 0.30, crestWidth: 0.10, lift: 0.03, crossPoints: 24,
    sideColor: "#2a6cff", lipColor: "#d0021b", crestColor: "#f2a0a8",
  },


  // ライダー（点モデル）。仕様書 5.2・13章
  rider: {
    gravity: 9.81,
    muCarve: 0.04,          // 通常の滑走の摩擦係数
    muSkid: 0.25,           // 横ずらしで加わる摩擦係数
    kLow: 0.0030,           // 空気抵抗 [1/m]: 低い姿勢
    kMid: 0.0040,           //                 普通
    kHigh: 0.0060,          //                 高い姿勢
    yawRateMax: 2.2,        // 曲がる速さの上限 [rad/s]（低速時）
    yawSpeedRef: 20,        // 曲がる速さを弱める基準速度 [m/s]（仕様書の初期値 15 から、曲がりやすさのため変更）
    lateralGrip: 6.0,       // 横滑りの減衰の速さ [1/s]
    carveKeep: 0.97,        // 横滑りの減衰分を進行方向へ移す割合（カービングで速度を失いにくくする）
    skidGripCut: 0.8,       // 横ずらし中にグリップを弱める割合
    skidSteerFactor: 0.5,   // 横ずらし中の曲がる速さの倍率
    skidRampTime: 0.2,      // 横ずらしの立ち上がり・戻りの時間 [s]
    postureRate: 6.0,       // 姿勢の変化の速さ [1/s]
    finishBrakeMu: 0.5,     // ゴール後の減速区間で加える摩擦係数
    startOffset: 2.0,       // スタートゲートからの開始位置 [m]
    edgeMargin: 0.5,        // 雪面の端から内側へのとどめ位置 [m]（工程4までの仮の処理）
    // 見た目
    leanMaxDeg: 40,         // 体の傾きの上限 [度]
    leanSmooth: 8,          // 体の傾きの追従の速さ [1/s]
    normalSmooth: 12,       // 地面の傾きへの追従の速さ [1/s]
    skidVisualDeg: 60,      // 横ずらしで板を振る最大の角度 [度]
    airUpSmooth: 3,         // 空中で体の上方向を真上へ戻す速さ [1/s]
    // 浮き上がりの抑制（仕様書 5.3）: 法線力の不足がこの値 × g 以内なら地面に沿わせる
    adhesionG: { assistOn: 0.6, assistOff: 0.3 },
    absorbAdhesionG: 6.0,   // ↓（吸収）を押している間の値。小さな凹凸は脚で吸収して浮かない
    airYawFactor: 0.3,      // 空中で向きを変える速さ（接地中に対する倍率）
  },

  // ジャンプ（仕様書 5.4）
  jump: {
    windowDist: 4.0,        // 判定区間: リップの手前この距離から [m]
    adhesionOffAfter: 1.5,  // リップの先この距離までは吸い付きを無効にする [m]
    lipTolerance: 1.0,      // リップからこの距離以内で離陸したら踏切として扱う [m]
    popImpulse: 3.0,        // 大ジャンプ: 法線方向に加える速度 [m/s]（v3 のギャップに合わせて 1.5 から戻した）
    absorbRatio: 0.7,       // 小ジャンプ: 法線方向の速度を減らす割合
    absorbBoost: 1.0,       // 小ジャンプ: 進行方向に加える速度 [m/s]
    resultShowTime: 1.0,    // ジャンプの結果を表示する時間 [s]
  },

  // 着地（仕様書 5.6）
  landing: { softV: 3.0, penalty: 0.05, maxLoss: 0.35, headingMaxLoss: 0.15, prepFactor: 0.7 },

  // パンプ（仕様書 5.7）
  pump: { accel: 1.2, upFactor: 0.4 },

  // コース外（仕様書 3.5・6.2）
  offCourse: {
    deepSnowFriction: 0.30, // 深雪で加わる摩擦係数（deepSnowFullSpeed 以上の速さのとき）
    deepSnowFullSpeed: 3.0, // 深雪の摩擦はこの速さ以下で弱まる（止まっても抜け出せるように）[m/s]
    deepSnowMinRatio: 0.2,  // 止まったときの深雪の摩擦の割合
    recoverDist: 6.0,       // コースの端からこの距離より外へ出たら復帰（雪面の幅 − 0.5m が上限）[m]
    recoverTime: 1.5,       // コースの外にいる時間がこれを超えたら復帰 [s]
    recoverMinSpeed: 3.0,   // コースの外でこの速さを下回ったら復帰 [m/s]
    recoverSpeedRatio: 0.5, // 復帰後の速さ（参考速度に対する割合）
    penaltyTime: 2.0,       // 復帰後に止めておく時間 [s]（タイマーは進む）
    fadeTime: 0.3,          // 暗転の時間 [s]
    unsafeBackoff: 2.0,     // 開始不可区間に当たったら、その手前この距離に戻す [m]
    gapApproach: 15,        // ギャップの踏切台の付近で復帰するときは、踏切台の手前この距離に戻し、参考速度そのもので再開する [m]
  },

  // 見えない壁（アシストあり。仕様書 6.1）
  assist: {
    wallMargin: 2.0,        // コースの端から壁までの距離 [m]
    wallBounce: 0.2,        // 壁に向かう速度の跳ね返りの割合
    wallSpeedKeep: 0.85,    // ぶつかったときに残る速さの割合
    wallMinInward: 0.5,     // 壁に向かう速さがこれ以上のときだけ減速する（沿って滑るときに減速し続けないため）[m/s]
  },

  // 参考速度・基準タイム（仕様書 10章）: コースを作った直後に、デモ走行を描画なしで1回走らせて求める
  reference: { strategy: "smart", casualStrategy: "none", maxTime: 240 },

  // タイムアタック（仕様書 7.2）
  timeAttack: {
    countdown: 3,           // カウントダウンの秒数
    goShowTime: 0.7,        // 「GO!」を表示する時間 [s]
    splitShowTime: 2.5,     // 区間タイムの差を表示する時間 [s]
    sampleInterval: 0.1,    // ゴースト用に走りを記録する間隔 [s]
    cpGuard: 30,            // チェックポイントを通過とみなす範囲（その先この距離まで）[m]
  },

  // ゴースト（仕様書 7.2）
  // 板の形（z = 板の前後方向。中央が最も細く、両端へ広がる。両端は丸く反り上がる）
  board: {
    length: 1.55,        // 全長 [m]
    waistWidth: 0.25,    // 中央の幅 [m]
    tipWidth: 0.29,      // 反りの付け根の幅 [m]
    thickness: 0.025,    // 厚さ [m]
    kickLength: 0.22,    // 反り上がる部分の長さ（片側）[m]
    kickHeight: 0.07,    // 先端の持ち上がり [m]
    tipRound: 0.12,      // 先端を丸める長さ [m]
    segments: 48,        // 前後方向の分割数
  },
  // 人形の姿勢（関節の角度で「しゃがむ」「伸びる」を表す。体の大きさは変えない）
  //   値は [低い（↓）, 普通, 高い（↑）] の順。間の姿勢はなめらかに補間する
  pose: {
    hipHeight: [0.60, 0.86, 0.95],   // 板からの腰の高さ [m]（膝の曲がりはここから自動で決まる）
    hipBack: [-0.13, -0.04, 0.0],    // 腰を後ろ（かかと側）へ引く量 [m]
    spinePitch: [42, 14, 4],         // 上体の前傾 [度]
    shoulderOpen: [10, 22, 40],      // 腕を外へ開く角度 [度]
    armForward: [55, 25, 10],        // 腕を前へ出す角度 [度]
    elbowBend: [70, 40, 20],         // 肘の曲がり [度]
    headTurn: 60,                    // 頭を進行方向へ向ける角度 [度]
    shoulderTurn: 15,                // 肩を進行方向へ開く角度 [度]
    landDip: 0.7,                    // 着地の瞬間に沈み込む量（姿勢の値に換算）
    landDipTime: 0.35,               // 沈み込みから戻るまでの時間 [s]
    leanArm: 0.5,                    // カーブで体を傾けたとき、腕でバランスを取る量
  },
  ghost: { alpha: 0.35, color: "#7fd3ff", defaultOn: true, hideAfterEnd: 1.5 },

  // リプレイ（仕様書 9.1）
  replay: {
    maxTime: 300,           // 記録する最大の時間 [s]
    afterFinish: 3,         // ゴール（レースは全員の確定）の後も記録を続ける時間 [s]
    slowRate: 0.2,          // 最大飛距離の大ジャンプ（踏切から着地まで）の再生速度
    fastRate: 2,            // T キーの早送りの倍率
    demoColor: "#ffd34d",   // 相手が「デモ走行」のときの色（半透明）
    bodyMask: 0x01000000,   // プレイヤーの体のメッシュの印（「低い位置」の画面だけ、この印を映さない）
    guiMask: 0x10000000,    // リプレイ中の GUI 専用のレイヤー
    fixedCam: { every: 70, beforeLip: 8, side: 7, height: 3.5, passMargin: 12, zoomSize: 6 }, // 定点カメラの置き方
  },

  // COM（仕様書 11章）
  com: {
    names: ["COM1", "COM2", "COM3"],
    colors: ["#1f6feb", "#2da44e", "#f08c00"],
    // COM の強さ（パネルで切り替え）。目標タイム = 基準 × timeFactors × raceCorrection
    //   プロ: 基準は セッションベスト → コースレコード → 基準タイム（判断ありのデモ走行）
    //   アマチュア: 基準は「棒立ち」の参考タイム（↓を押さず、踏切でも何も押さないデモ走行）
    levels: {
      pro:     { label: "プロ",       ref: "records", timeFactors: [0.96, 1.00, 1.04], raceCorrection: 1.03 },
      amateur: { label: "アマチュア", ref: "casual",  timeFactors: [1.02, 1.03, 1.10], raceCorrection: 1.00 },
    },
    fitTolerance: 0.01,              // 目標タイムとの差の許容（割合）
    fitMaxIter: 8,                   // 強さの調整のシミュレーション回数の上限
    dragScaleRange: [0.6, 2.5],      // 空気抵抗の倍率の探索範囲
    skillSlope: 4, skillMin: 0.3,    // skill = 1 − (目標 / 基準タイム − 0.97) × skillSlope（下限 skillMin）
    lineNoise: [1.5, 0.2],           // 走行ラインのぶれの大きさ [m]（skill 0 → 1）
    pumpSuccess: [0.4, 0.95],        // パンプの成功率（skill 0 → 1）
    jumpCorrect: [0.5, 0.98],        // 推奨ジャンプを正しく選ぶ確率（skill 0 → 1）
    avoidAhead: 3, avoidLateral: 1,  // 前方この距離・横のずれこの範囲に他の選手がいたら回避 [m]
    avoidShift: 1.6, avoidHold: 1.5, // 回避で横へずらす量 [m] と、ずらし続ける時間 [s]
    sideAlong: 1.5, sideLateral: 1.8, // 横に並んだ選手（前後この距離・横この距離以内）からも離れる [m]
    fitSeeds: 3,                     // 強さの調整で試す乱数の種の数（ジャンプの成否などのばらつきで合わないときのため）
  },

  // レース（仕様書 7.3）
  race: { finishWaitTime: 15, laneWidth: 2.5 },

  // 押し合い（仕様書 12.1）
  //   speedLoss はぶつかる勢いが lossRefSpeed 以上のときの値。同じ相手とは lossCooldown 秒に1回まで
  contact: { radius: 0.6, heightTolerance: 1.5, restitution: 0.3, speedLoss: 0.02, lossRefSpeed: 3.0, lossCooldown: 0.3 },

  // スリップストリーム（仕様書 12.2）: ここの値を変えて調整する
  slipstream: {
    enabled: true,          // 有効／無効
    range: 8.0,             // 前の選手からこの距離（進行方向）以内で効果がある [m]
    halfWidth: 1.2,         // 前の選手の進行方向の延長線からの横のずれがこの範囲内で効果がある [m]
    maxDragReduction: 0.30, // 空気抵抗の最大減少率
    falloff: "linear",      // 距離による効果の弱まり方（"linear" / "quadratic"）
    rampTime: 0.5,          // 効果が最大になるまでの時間 [s]
    minSpeed: 8.0,          // 前の選手がこの速さ未満なら効果なし [m/s]
    airborne: false,        // 自分か前の選手が空中にいるときも効果を出すか
  },

  // タッチ操作（仕様書 4.2）
  touch: {
    stickSize: 170,         // スティックの直径 [px]
    deadZone: 0.12,         // 左右の遊び（倒した量の割合）
    verticalThreshold: 0.55,// 上下は、これより多く倒したときだけ ↑ / ↓ とする（曲がるつもりで横ずらしにならないよう厳しめ）
    buttonW: 130, buttonH: 54, buttonGap: 10, margin: 24,
  },

  // 確認用
  debug: { saveDemoRecords: false }, // true にするとデモ走行の走りも記録する（ゴーストの確認用）

  // 踏切の補助表示（アシストありのみ）
  assistUI: { windowBandAlpha: 0.25, windowBandColor: "#ffd34d" },

  // 追従カメラ。仕様書 8.1
  camera: {
    //   rider: true の場合は、ライダーの中心の真上（板からの高さ height）に固定し、体は非表示にする
    modes: [
      { name: "標準",   back: 3, up: 1.2, look: 6 },
      { name: "遠め",   back: 6, up: 2.5, look: 8 },
      { name: "低い位置", rider: true, height: 0.45, look: 8, lookDrop: 0.3, dirStiffness: 12, roll: 0.5, fov: 1.15 },
    ],
    posStiffness: 6,        // 位置の追従の速さ [1/s]
    airVerticalStiffness: 2,// 空中での上下方向の追従の速さ [1/s]（遅らせてジャンプの高さを分かりやすくする）
    dirStiffness: 3,        // 向きの追従の速さ [1/s]
    bankRollFactor: 0.3,    // 地面の傾きに合わせてカメラを傾ける割合
    clearance: 0.8,         // 地面からの最低の高さ [m]
    fov: 1.0,
  },

  view: { skyboxTexture: urlSkybox, skyboxSize: 1000 },
//  view: { skyboxTexture: "textures/skybox4", skyboxSize: 1000 },
};

const COURSE_GENERATOR_VERSION = 3; // v2: キッカーの踏切角・着地斜面の長さ、ウェーブの波長を変更
                                     // v3: コースのタイプ、ギャップの形（B＋C）、曲がり方を変更

// ------------------------------------------------------------
// 補助関数
// ------------------------------------------------------------
const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// 乱数（シード固定）
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxFilter(src, r) {
  const n = src.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0, c = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { sum += src[j]; c++; }
    out[i] = sum / c;
  }
  return out;
}

function minFilter(src, r) {
  const n = src.length, out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = Infinity;
    for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) if (src[j] < m) m = src[j];
    out[i] = m;
  }
  return out;
}

// ------------------------------------------------------------
// 地形パーツ（u はパーツ内の距離 [m]）
//   L       : 長さ
//   slopeDeg: 基本の傾斜
//   curv(u) : 曲率 [1/m]（正 = 右カーブ）
//   fLong(u): 縦方向の凹凸の高さ
//   bank    : { w(u), side, H }（side はカーブの外側の t の符号）
//   lips / crests / unsafe / endDelta / recommendJump
// ------------------------------------------------------------
function partStraight(len, slopeDeg) {
  return { type: "straight", L: len, slopeDeg, curv: () => 0, fLong: () => 0 };
}
function partStart(D) {
  return { type: "start", L: 40, slopeDeg: D.slopeDeg + 8, curv: () => 0, fLong: () => 0 };
}
function partFinish(D) {
  return { type: "finish", L: 70, slopeDeg: 4, curv: () => 0, fLong: () => 0 };
}

function partBank(dir, R, turnDeg, W, D) {
  const r = CONFIG.course.bankRampRatio;
  const L = (turnDeg * DEG * R) / (1 - r); // 入口・出口のなだらかな区間を含めて turnDeg 曲がる長さ
  const rl = r * L;
  const w = (u) => (u < rl ? smooth01(u / rl) : u > L - rl ? smooth01((L - u) / rl) : 1);
  return {
    type: "bank", L, slopeDeg: D.slopeDeg * 0.8, R, dir, turnDeg,
    curv: (u) => (dir * w(u)) / R,
    fLong: () => 0,
    bank: { w, side: -dir, H: (CONFIG.course.bankHeightRatio * W) / 2 },
  };
}

function partWaves(A, lambda, n, D, type) {
  const crests = [];
  for (let k = 0; k < n; k++) crests.push((k + 0.5) * lambda);
  return {
    type: type || "waves", L: lambda * n, slopeDeg: D.slopeDeg, crests,
    curv: () => 0,
    fLong: (u) => { const v = Math.sin((Math.PI * u) / lambda); return A * v * v; },
  };
}

// キッカーの縦断面: 放物線の上り → リップ → cos で補間した区間の列
function kickerProfile(Hk, thetaDeg, segs) {
  const Lr = (2 * Hk) / Math.tan(thetaDeg * DEG); // リップでの傾きが tanθ になる長さ
  const pts = [{ u: Lr, h: Hk }];
  let u = Lr;
  for (const sg of segs) { u += sg.len; pts.push({ u, h: sg.to }); }
  const f = (x) => {
    if (x <= 0) return 0;
    if (x < Lr) { const a = x / Lr; return Hk * a * a; }
    for (let i = 1; i < pts.length; i++) {
      if (x <= pts[i].u) {
        const a = (x - pts[i - 1].u) / (pts[i].u - pts[i - 1].u);
        const c = 0.5 - 0.5 * Math.cos(Math.PI * a);
        return pts[i - 1].h + (pts[i].h - pts[i - 1].h) * c;
      }
    }
    return pts[pts.length - 1].h;
  };
  return { Lr, L: u, f };
}

// 着地斜面は長さ landLen で指定する（v2）。跳び出しの軌道に近い緩い斜面にして、着地の減速を小さくする
function partKickerTable(Hk, thetaDeg, tableLen, landLen, D) {
  const P = kickerProfile(Hk, thetaDeg, [{ len: tableLen, to: Hk }, { len: landLen, to: 0 }, { len: 6, to: 0 }]);
  return {
    type: "kickerTable", L: P.L, slopeDeg: D.slopeDeg, curv: () => 0, fLong: P.f,
    lips: [P.Lr], recommendJump: "small", Hk,
  };
}

// ギャップ（v3）: 低く緩い踏切 → 谷 → 踏切と同じ高さの着地側の山 → 長く下がる着地斜面
//   通常のジャンプでは谷に落ち（向かいの斜面にぶつかる）、大ジャンプなら越えて着地斜面へなめらかに着地できる
//   着地斜面は基本の高さより landDrop 下がるので、その分は後ろのパーツへ引き継ぐ（endDelta）
function partKickerGap(gap, D) {
  const K = D.gapKick;
  const P = kickerProfile(K.H, K.theta, [
    { len: gap * 0.5, to: -0.3 }, { len: gap * 0.5, to: K.H }, { len: K.landLen, to: -K.landDrop }, { len: 6, to: -K.landDrop },
  ]);
  return {
    type: "kickerGap", L: P.L, slopeDeg: D.slopeDeg, curv: () => 0, fLong: P.f,
    lips: [P.Lr], unsafe: [[P.Lr, P.Lr + gap]], recommendJump: "big", Hk: K.H, gap, endDelta: -K.landDrop,
  };
}

function partStepDown(Hk, thetaDeg, drop, landLen, D) {
  const Ld = landLen * 1.2;
  const P = kickerProfile(Hk, thetaDeg, [{ len: Ld, to: -drop }, { len: 6, to: -drop }]);
  return {
    type: "stepDown", L: P.L, slopeDeg: D.slopeDeg, curv: () => 0, fLong: P.f,
    lips: [P.Lr], unsafe: [[P.Lr, P.Lr + Ld * 0.4]], endDelta: -drop,
    recommendJump: drop >= 2.5 ? "big" : "small", Hk, drop,
  };
}

// ------------------------------------------------------------
// 地形パーツの並びを生成（種類・タイプ・シード）
// ------------------------------------------------------------
function generateParts(diffKey, typeKey, seed) {
  const D = CONFIG.difficulty[diffKey];
  const T = CONFIG.courseTypes[typeKey];
  const rnd = mulberry32(seed * 7919 + 17 + Object.keys(CONFIG.courseTypes).indexOf(typeKey) * 104729);
  const rr = (r) => r[0] + (r[1] - r[0]) * rnd();
  const ri = (r) => Math.floor(r[0] + (r[1] - r[0] + 1) * rnd());
  const W = D.width;
  const maxH = CONFIG.course.maxHeadingDeg;
  const slope = D.slopeDeg + T.slopeAdd;
  const Ds = Object.assign({}, D, { slopeDeg: slope }); // タイプの傾斜を反映したパラメータ
  const seq = T.sequence || D.sequence;

  const parts = [partStart(Ds)];
  let total = parts[0].L;
  let heading = 0; // スタート方向からの向き [度]
  let dir = rnd() < 0.5 ? 1 : -1;
  const target = rr(D.length) - 115; // ゴール部分（直線15m＋ゴール70m）と最後のパーツのはみ出し分を除く
  const add = (p) => { parts.push(p); total += p.L; };

  // カーブの向き: 基本は前と逆向き。ときどき同じ向きを続けて、大きく回り込む区間を作る
  //   スタート方向から maxHeadingDeg を超える場合は逆向きにする
  const pickDir = (turn) => {
    let d = rnd() < T.sameDir ? dir : -dir;
    if (Math.abs(heading + d * turn) > maxH) d = -d;
    return d;
  };
  const addBank = (d, turn) => {
    heading += d * turn;
    add(partBank(d, rr(D.bankR) * T.radiusScale, turn, W, Ds));
    dir = d;
  };

  let k = 0;
  while (total < target) {
    let type = seq[k % seq.length];
    k++;
    // ショートにはギャップ・ステップダウンがないので置き換える
    if (type === "kickerGap" && !D.gap) type = "kickerTable";
    if (type === "stepDown" && !D.drop) type = "roller";

    // 地形パーツの間の直線（ギャップの手前は助走のため長くする）
    add(partStraight(type === "kickerGap" ? Math.max(CONFIG.course.gapRunIn, rr(T.straight)) : rr(T.straight), slope));

    if (type === "bank" || type === "bankS") {
      const turn = Math.min(rr(D.turnDeg) * T.turnScale, 150);
      addBank(pickDir(turn), turn);
      if (type === "bankS") { // 逆向きのバンクを直後に続ける（S字）
        const turn2 = Math.min(rr(D.turnDeg) * T.turnScale, 150);
        if (Math.abs(heading - dir * turn2) <= maxH) addBank(-dir, turn2);
      }
    } else if (type === "straightLong") {
      add(partStraight(rr([40, 70]), slope));
    } else if (type === "waves") {
      add(partWaves(rr(D.waveA), rr(D.waveLambda), Math.max(2, ri(D.waveN) + T.waveNAdd), Ds, "waves"));
    } else if (type === "roller") {
      add(partWaves(D.rollerA, D.rollerLambda, 1, Ds, "roller"));
    } else if (type === "kickerTable") {
      add(partKickerTable(rr(D.kickerH), D.kickerTheta, rr(D.tableLen), rr(D.landLen), Ds));
    } else if (type === "kickerGap") {
      add(partKickerGap(rr(D.gap), Ds));
    } else if (type === "stepDown") {
      add(partStepDown(rr(D.kickerH) * 0.6, 12, rr(D.drop), rr(D.landLen), Ds));
    }
  }
  add(partStraight(15, slope));
  parts.push(partFinish(Ds));
  return parts;
}

// ------------------------------------------------------------
// コースのサンプリングとコース API の作成
// ------------------------------------------------------------
function sampleCourse(parts, diffKey, seed) {
  const C = CONFIG.course;
  const D = CONFIG.difficulty[diffKey];
  const ds = C.ds;

  let s0 = 0, off0 = 0;
  for (const p of parts) {
    p.s0 = s0; s0 += p.L;
    p.offset0 = off0; off0 += p.endDelta || 0; // このパーツより前のステップダウンによる高さのずれ
  }
  const Ltot = s0;
  const n = Math.floor(Ltot / ds) + 1;

  const F = () => new Float64Array(n);
  const cx = F(), cz = F(), psi = F(), zb = F(), fl = F(), kap = F(), slopeRaw = F();
  const bw = F(), bh = F(), W = F(), offL = F(), offR = F();
  const side = new Int8Array(n), pidx = new Int16Array(n);

  // パーツごとの値を各サンプルへ
  let pi = 0, offset = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (pi < parts.length - 1 && s >= parts[pi].s0 + parts[pi].L) {
      offset += parts[pi].endDelta || 0;
      pi++;
    }
    const p = parts[pi];
    const u = s - p.s0;
    pidx[i] = pi;
    kap[i] = p.curv(u);
    slopeRaw[i] = Math.tan(p.slopeDeg * DEG);
    fl[i] = p.fLong(u) + offset;
    if (p.bank) { bw[i] = p.bank.w(u); bh[i] = p.bank.H; side[i] = p.bank.side; }
    W[i] = D.width;
  }

  // 傾斜の変わり目をなめらかにする
  const slope = boxFilter(boxFilter(slopeRaw, C.slopeSmooth), C.slopeSmooth);

  // 中心線と基本の高さを積分
  for (let i = 1; i < n; i++) {
    psi[i] = psi[i - 1] + 0.5 * (kap[i - 1] + kap[i]) * ds;
    const pm = 0.5 * (psi[i - 1] + psi[i]);
    cx[i] = cx[i - 1] + Math.sin(pm) * ds;
    cz[i] = cz[i - 1] + Math.cos(pm) * ds;
    zb[i] = zb[i - 1] - 0.5 * (slope[i - 1] + slope[i]) * ds;
  }

  // コース外の雪面の幅（カーブの内側は 0.8R − W/2 で制限）
  //   右カーブ（κ>0）の内側は右（t>0）
  const limR = F(), limL = F();
  let minInnerLimit = Infinity, minInnerLimitS = 0;
  for (let i = 0; i < n; i++) {
    const k = kap[i];
    const lim = Math.abs(k) > 1e-6 ? C.innerFoldRatio / Math.abs(k) - W[i] / 2 : Infinity;
    limR[i] = k > 1e-6 ? lim : Infinity;
    limL[i] = k < -1e-6 ? lim : Infinity;
    if (lim < minInnerLimit) { minInnerLimit = lim; minInnerLimitS = i * ds; }
  }
  const win = Math.round(10 / ds);
  const mR = minFilter(limR, 2 * win), mL = minFilter(limL, 2 * win);
  for (let i = 0; i < n; i++) {
    offR[i] = clamp(Math.min(C.offsideWidth, mR[i]), 0, C.offsideWidth);
    offL[i] = clamp(Math.min(C.offsideWidth, mL[i]), 0, C.offsideWidth);
  }
  const offRs = boxFilter(offR, win), offLs = boxFilter(offL, win);
  offR.set(offRs); offL.set(offLs);

  let minInnerOff = C.offsideWidth;
  for (let i = 0; i < n; i++) {
    if (kap[i] > 1e-6) minInnerOff = Math.min(minInnerOff, offR[i]);
    if (kap[i] < -1e-6) minInnerOff = Math.min(minInnerOff, offL[i]);
  }

  // 地形の特徴点
  const lips = [], crests = [], unsafe = [];
  let gateS = 6, finishS = Ltot - 40;
  parts.forEach((p, idx) => {
    (p.lips || []).forEach((u) => lips.push({ s: p.s0 + u, part: idx, type: p.type, recommend: p.recommendJump }));
    (p.crests || []).forEach((u) => crests.push({ s: p.s0 + u, part: idx }));
    (p.unsafe || []).forEach(([a, b]) => unsafe.push([p.s0 + a, p.s0 + b]));
    if (p.type === "start") gateS = p.s0 + 6;
    if (p.type === "finish") finishS = p.s0 + 30;
  });

  // 隠しチェックポイント（開始不可区間の中に入ったら後ろへずらす）
  const checkpoints = [];
  for (let s = C.checkpointInterval; s < finishS - 20; s += C.checkpointInterval) {
    let cs = s;
    for (const [a, b] of unsafe) if (cs >= a && cs <= b) cs = b + 2;
    checkpoints.push(cs);
  }

  // ---- コース API ----
  const course = {
    diffKey, seed, parts, ds, n, length: Ltot,
    cx, cz, psi, zb, fl, kap, bw, bh, side, W, offL, offR, pidx, slope,
    lips, crests, unsafe, checkpoints, gateS, finishS,
    minInnerLimit, minInnerLimitS, minInnerOff,
  };

  // 位置 s での補間用の添字
  course.idx = (s) => {
    const f = clamp(s / ds, 0, n - 1);
    const i0 = Math.min(Math.floor(f), n - 2);
    return [i0, f - i0];
  };
  const lerpAt = (arr, i0, a) => arr[i0] + (arr[i0 + 1] - arr[i0]) * a;

  course.width = (s) => { const [i, a] = course.idx(s); return lerpAt(W, i, a); };
  course.heading = (s) => { const [i, a] = course.idx(s); return lerpAt(psi, i, a); };

  // 深雪の凹凸（コースの端から外側だけ）
  course.offNoise = (s, t, w) => {
    const e = Math.abs(t) - (w / 2 + C.deepSnowStart);
    if (e <= 0) return 0;
    const g = smooth01(e / 3);
    return C.offNoiseAmp * g *
      (Math.sin(0.31 * s + 0.77 * t) * Math.sin(0.17 * s - 0.41 * t) + 0.5 * Math.sin(0.9 * s + 1.3 * t));
  };

  // 位置 s を含む地形パーツ
  course.partAt = (s, i0) => {
    let k = pidx[i0 !== undefined ? i0 : course.idx(s)[0]];
    while (k + 1 < parts.length && s >= parts[k + 1].s0) k++;
    while (k > 0 && s < parts[k].s0) k--;
    return parts[k];
  };

  // 地面の高さ h(s, t)
  //   折れ目があると離陸判定が誤動作するため、なめらか（傾きが連続）に求める
  //   ・基本の高さ: サンプル点の高さと傾きを使った3次（エルミート）補間
  //   ・凹凸とバンク: 地形パーツの式から直接計算（リップの折れ目だけは意図どおり残る）
  course.height = (s, t) => {
    const [i, a] = course.idx(s);
    const w = lerpAt(W, i, a);
    const a2 = a * a, a3 = a2 * a;
    const base = (2 * a3 - 3 * a2 + 1) * zb[i] + (a3 - 2 * a2 + a) * (-slope[i] * ds)
               + (-2 * a3 + 3 * a2) * zb[i + 1] + (a3 - a2) * (-slope[i + 1] * ds);
    const P = course.partAt(clamp(s, 0, Ltot), i);
    const u = clamp(s - P.s0, 0, P.L);
    let h = base + P.fLong(u) + P.offset0;
    if (P.bank) {
      const bwv = P.bank.w(u);
      if (bwv > 0) h += bwv * P.bank.H * Math.pow(clamp((P.bank.side * t) / (w / 2), 0, 1), C.bankPower);
    }
    return h + course.offNoise(s, t, w);
  };

  // ワールド座標 P(s, t) = C(s) + t·N(s) + up·h(s, t)   （N = 右方向）
  course.pointXYZ = (s, t) => {
    const [i, a] = course.idx(s);
    const ps = lerpAt(psi, i, a);
    return [lerpAt(cx, i, a) + t * Math.cos(ps), course.height(s, t), lerpAt(cz, i, a) - t * Math.sin(ps)];
  };

  // 地面の法線（差分）
  course.normalXYZ = (s, t) => {
    const e = 0.25;
    const a = course.pointXYZ(s - e, t), b = course.pointXYZ(s + e, t);
    const c = course.pointXYZ(s, t - e), d = course.pointXYZ(s, t + e);
    const T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const Nn = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    // 上向き = T × N（Babylon は左手系なので N × T の逆順に注意）
    let x = T[1] * Nn[2] - T[2] * Nn[1], y = T[2] * Nn[0] - T[0] * Nn[2], z = T[0] * Nn[1] - T[1] * Nn[0];
    if (y < 0) { x = -x; y = -y; z = -z; }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };

  // ワールド座標 → (s, t)。sHint を渡すと ±win の範囲だけ探す（仕様書 3.2）
  course.worldToST = (x, z, sHint, winM) => {
    let i0 = 0, i1 = n - 2;
    if (sHint !== undefined && sHint !== null) {
      const c = Math.round(sHint / ds), w = Math.ceil((winM || C.searchWindow) / ds);
      i0 = Math.max(0, c - w); i1 = Math.min(n - 2, c + w);
    }
    let best = Infinity, bi = i0, ba = 0;
    for (let i = i0; i <= i1; i++) {
      const ax = cx[i], az = cz[i], dx = cx[i + 1] - ax, dz = cz[i + 1] - az;
      const a = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const px = ax + dx * a - x, pz = az + dz * a - z;
      const d2 = px * px + pz * pz;
      if (d2 < best) { best = d2; bi = i; ba = a; }
    }
    // 折れ線への射影を、P(s, t) の定義（C(s) + t·N(s)）に合わせて2回補正する
    let s = (bi + ba) * ds;
    for (let it = 0; it < 2; it++) {
      const [j, b] = course.idx(s);
      const ps = lerpAt(psi, j, b);
      const e = (x - lerpAt(cx, j, b)) * Math.sin(ps) + (z - lerpAt(cz, j, b)) * Math.cos(ps);
      s = clamp(s + e, 0, (n - 1) * ds);
    }
    const [j, b] = course.idx(s);
    const ps = lerpAt(psi, j, b);
    const t = (x - lerpAt(cx, j, b)) * Math.cos(ps) - (z - lerpAt(cz, j, b)) * Math.sin(ps);
    return { s, t };
  };

  course.isUnsafe = (s) => unsafe.some(([a, b]) => s >= a && s <= b);

  return course;
}

// ------------------------------------------------------------
// 重なりの確認（仕様書 3.1）
//   1. 局所的な重なり: 内側の雪面の幅の下限（0.8R − W/2 ≥ minInnerOffside）
//   2. 離れた区間同士: 断面上の点が、s の差 50m 以上の区間の帯の中に入っていないか
// ------------------------------------------------------------
function checkOverlap(course) {
  const C = CONFIG.course;
  const { n, ds, cx, cz, psi, kap, W, offL, offR } = course;
  const localOk = course.minInnerLimit >= C.minInnerOffside;

  const step = Math.max(1, Math.round(C.overlapCheckStep / ds));
  const minDi = Math.round(C.overlapMinDs / ds);
  const violations = [];
  let maxExt = 0;
  for (let i = 0; i < n; i++) maxExt = Math.max(maxExt, W[i] / 2 + Math.max(offL[i], offR[i]));
  const reach2 = (maxExt + 1) * (maxExt + 1);

  outer:
  for (let j = 0; j < n; j += step) {
    const sj = j * ds;
    const w2 = W[j] / 2;
    const ts = [-(w2 + offL[j]), -(w2 + offL[j] / 2), -w2, 0, w2, w2 + offR[j] / 2, w2 + offR[j]];
    let foundInSection = false;
    for (const t of ts) {
      if (foundInSection) break; // 1つの断面につき印は1つ
      const qx = cx[j] + t * Math.cos(psi[j]);
      const qz = cz[j] - t * Math.sin(psi[j]);
      for (let i = 0; i < n; i++) {
        if (Math.abs(i - j) < minDi) continue;
        const dx = qx - cx[i], dz = qz - cz[i];
        if (dx * dx + dz * dz > reach2) continue;
        const along = dx * Math.sin(psi[i]) + dz * Math.cos(psi[i]);
        const lat = dx * Math.cos(psi[i]) - dz * Math.sin(psi[i]);
        const ext = W[i] / 2 + (lat >= 0 ? offR[i] : offL[i]);
        const halfLen = 0.5 * ds * (1 + Math.abs(kap[i]) * Math.abs(lat)) + 0.05;
        if (Math.abs(along) <= halfLen && Math.abs(lat) <= ext) {
          violations.push({ sj, t, si: i * ds, x: qx, z: qz });
          foundInSection = true;
          if (violations.length >= 200) break outer;
          break;
        }
      }
    }
  }
  const overlapOk = violations.length === 0;
  course.check = { localOk, overlapOk, ok: localOk && overlapOk, violations };
  return course.check;
}

// 生成 → 確認 → NG ならシードを進めて生成し直す
function buildCourse(diffKey, typeKey, seed) {
  let course = null, attempt = 0;
  for (attempt = 0; attempt < CONFIG.course.maxRegenerate; attempt++) {
    const sd = seed + attempt;
    course = sampleCourse(generateParts(diffKey, typeKey, sd), diffKey, sd);
    checkOverlap(course);
    if (course.check.ok) break;
  }
  course.attempts = Math.min(attempt + 1, CONFIG.course.maxRegenerate);
  course.typeKey = typeKey;
  course.id = `${diffKey}-${typeKey}-v${COURSE_GENERATOR_VERSION}-s${course.seed}`;
  return course;
}

// ============================================================
//  描画
// ============================================================
function hexColor(h) { return BABYLON.Color3.FromHexString(h); }

function createMaterials(scene) {
  const M = {};
  M.course = new BABYLON.StandardMaterial("matCourse", scene);
  M.course.diffuseColor = new BABYLON.Color3(1, 1, 1);
  M.course.specularColor = new BABYLON.Color3(0.08, 0.08, 0.1);

  M.off = new BABYLON.StandardMaterial("matOff", scene);
  M.off.diffuseColor = new BABYLON.Color3(1, 1, 1);
  M.off.specularColor = new BABYLON.Color3(0.03, 0.03, 0.04);

  const lineMat = (name, hex, alpha) => {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseColor = BABYLON.Color3.Black();
    m.specularColor = BABYLON.Color3.Black();
    m.emissiveColor = hexColor(hex);
    m.disableLighting = true;
    m.backFaceCulling = false;
    m.zOffset = -2;
    if (alpha !== undefined) m.alpha = alpha;
    return m;
  };
  M.side = lineMat("matSideLine", CONFIG.lines.sideColor);
  M.lip = lineMat("matLipLine", CONFIG.lines.lipColor);
  M.crest = lineMat("matCrestLine", CONFIG.lines.crestColor);
  M.finishLine = lineMat("matFinishLine", "#222222");
  M.unsafe = lineMat("matUnsafe", "#ff8c00", 0.35);
  M.checkpoint = lineMat("matCheckpoint", "#ffd400", 0.8);
  M.ng = lineMat("matNG", "#ff0000");
  M.window = lineMat("matJumpWindow", CONFIG.assistUI.windowBandColor, CONFIG.assistUI.windowBandAlpha);

  M.post = new BABYLON.StandardMaterial("matPost", scene);
  M.post.diffuseColor = new BABYLON.Color3(0.25, 0.25, 0.3);
  M.red = new BABYLON.StandardMaterial("matRed", scene);
  M.red.diffuseColor = hexColor(CONFIG.lines.lipColor);
  M.blue = new BABYLON.StandardMaterial("matBlue", scene);
  M.blue.diffuseColor = hexColor(CONFIG.lines.sideColor);
  return M;
}

// 地面メッシュ（行 = サンプル i、列 = tAt(i, k)）
function buildGroundMesh(name, course, cols, tAt, colorAt, mat, scene, parent) {
  const { n, ds } = course;
  const positions = new Float32Array(n * cols * 3);
  const colors = new Float32Array(n * cols * 4);
  const uvs = new Float32Array(n * cols * 2);
  const indices = new Uint32Array((n - 1) * (cols - 1) * 6);
  let p = 0, c = 0, u = 0;
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    for (let k = 0; k < cols; k++) {
      const t = tAt(i, k);
      const P = course.pointXYZ(s, t);
      positions[p++] = P[0]; positions[p++] = P[1]; positions[p++] = P[2];
      const col = colorAt(s, t);
      colors[c++] = col[0]; colors[c++] = col[1]; colors[c++] = col[2]; colors[c++] = 1;
      uvs[u++] = t / 4; uvs[u++] = s / 4;
    }
  }
  let q = 0;
  const id = (i, k) => i * cols + k;
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < cols - 1; k++) {
      indices[q++] = id(i, k + 1); indices[q++] = id(i + 1, k + 1); indices[q++] = id(i + 1, k);
      indices[q++] = id(i, k);     indices[q++] = id(i, k + 1);     indices[q++] = id(i + 1, k);
    }
  }
  const normals = new Float32Array(positions.length);
  BABYLON.VertexData.ComputeNormals(positions, indices, normals);
  const vd = new BABYLON.VertexData();
  vd.positions = positions; vd.indices = indices; vd.normals = normals; vd.colors = colors; vd.uvs = uvs;
  const mesh = new BABYLON.Mesh(name, scene);
  vd.applyToMesh(mesh);
  mesh.material = mat;
  mesh.parent = parent;
  mesh.metadata = { ground: true };
  return mesh;
}

// 帯状のライン（2本の点列の間を埋める）
function ribbon(name, pathA, pathB, mat, scene, parent) {
  const m = BABYLON.MeshBuilder.CreateRibbon(name, { pathArray: [pathA, pathB] }, scene);
  m.material = mat;
  m.parent = parent;
  m.isPickable = false;
  return m;
}

function vec(P, lift) { return new BABYLON.Vector3(P[0], P[1] + (lift || 0), P[2]); }

// コースを横切る帯（s0～s1、コース幅全体）
function crossBand(name, course, s0, s1, mat, scene, parent, lift) {
  const N = CONFIG.lines.crossPoints;
  const A = [], B = [];
  const w0 = course.width(s0) / 2, w1 = course.width(s1) / 2;
  for (let k = 0; k <= N; k++) {
    const f = -1 + (2 * k) / N;
    A.push(vec(course.pointXYZ(s0, f * w0), lift));
    B.push(vec(course.pointXYZ(s1, f * w1), lift));
  }
  return ribbon(name, A, B, mat, scene, parent);
}

function buildCourseScene(course, scene, M) {
  const root = new BABYLON.TransformNode("courseRoot", scene);
  const { n, ds } = course;
  const L = CONFIG.lines;
  const result = { root, offMeshes: [], groundMeshes: [], debugCheckpoints: [], debugUnsafe: [], debugNG: [], assistBands: [] };

  // ---- 地面 ----
  const W0 = course.W[0];
  const nC = Math.ceil(W0 / CONFIG.course.meshColStep) + 1;
  const nO = CONFIG.course.offsideCols + 1;

  const courseColor = (s, t) => {
    // 圧雪の筋（進行方向に約1.2mごと）でスピード感と奥行きを出す
    const g = 1 - 0.035 * (0.5 + 0.5 * Math.cos((2 * Math.PI * s) / 1.2));
    return [0.95 * g, 0.97 * g, 1.0 * g];
  };
  const offColor = (s, t) => {
    const v = 0.04 * Math.sin(0.23 * s + 0.61 * t) * Math.sin(0.11 * s - 0.37 * t);
    return [0.84 + v, 0.88 + v, 0.94 + v];
  };

  const gCourse = buildGroundMesh("courseSurface", course, nC,
    (i, k) => -course.W[i] / 2 + (course.W[i] * k) / (nC - 1), courseColor, M.course, scene, root);
  const gLeft = buildGroundMesh("offLeft", course, nO,
    (i, k) => -(course.W[i] / 2 + course.offL[i]) + (course.offL[i] * k) / (nO - 1), offColor, M.off, scene, root);
  const gRight = buildGroundMesh("offRight", course, nO,
    (i, k) => course.W[i] / 2 + (course.offR[i] * k) / (nO - 1), offColor, M.off, scene, root);
  result.groundMeshes.push(gCourse, gLeft, gRight);
  result.offMeshes.push(gLeft, gRight);

  // ---- 縦のライン（コースの左右の端）----
  for (const sgn of [-1, 1]) {
    const A = [], B = [];
    for (let i = 0; i < n; i++) {
      const s = i * ds, e = (sgn * course.W[i]) / 2;
      A.push(vec(course.pointXYZ(s, e - (sgn * L.sideWidth) / 2), L.lift));
      B.push(vec(course.pointXYZ(s, e + (sgn * L.sideWidth) / 2), L.lift));
    }
    ribbon(sgn < 0 ? "sideLineL" : "sideLineR", A, B, M.side, scene, root);
  }

  // ---- 横のライン（踏切 = 濃い赤の太線、頂点 = 淡い色の細線）----
  //   踏切ラインはリップの手前側に置き、ラインの先端 = ジャンプ判定の位置とする
  course.lips.forEach((lp, k) => crossBand("lipLine" + k, course, lp.s - L.lipWidth, lp.s, M.lip, scene, root, L.lift));

  // ---- 踏切の補助表示（判定区間の半透明の帯。アシストありのときだけ表示）----
  //   赤い踏切ラインと重ならないよう、ラインの手前で止める
  course.lips.forEach((lp, k) => {
    const m = crossBand("jumpWindow" + k, course, lp.s - CONFIG.jump.windowDist, lp.s - L.lipWidth, M.window, scene, root, L.lift);
    result.assistBands.push(m);
  });
  course.crests.forEach((cr, k) =>
    crossBand("crestLine" + k, course, cr.s - L.crestWidth / 2, cr.s + L.crestWidth / 2, M.crest, scene, root, L.lift));

  // ---- スタートゲート ----
  const addGate = (s, mat, name, posts) => {
    const w = course.width(s);
    const P = course.pointXYZ(s, 0);
    const ps = course.heading(s);
    const bar = BABYLON.MeshBuilder.CreateBox(name + "Bar", { width: w + 2, height: 0.35, depth: 0.25 }, scene);
    bar.position = new BABYLON.Vector3(P[0], P[1] + 2.6, P[2]);
    bar.rotation.y = ps;
    bar.material = mat; bar.parent = root; bar.isPickable = false;
    posts.forEach(([t, m]) => {
      const Q = course.pointXYZ(s, t);
      const post = BABYLON.MeshBuilder.CreateBox(name + "Post", { width: 0.3, height: 2.8, depth: 0.3 }, scene);
      post.position = new BABYLON.Vector3(Q[0], Q[1] + 1.4, Q[2]);
      post.rotation.y = ps;
      post.material = m; post.parent = root; post.isPickable = false;
    });
  };
  const gw = course.width(course.gateS) / 2 + 1;
  addGate(course.gateS, M.post, "startGate", [[-gw, M.post], [gw, M.post]]);

  // ---- ゴール（赤と青の旗の間）----
  const fw = course.width(course.finishS) / 2 + 1;
  addGate(course.finishS, M.post, "finishGate", [[-fw, M.red], [fw, M.blue]]);
  crossBand("finishLine", course, course.finishS - 0.25, course.finishS + 0.25, M.finishLine, scene, root, L.lift);

  // ---- デバッグ表示: チェックポイント ----
  course.checkpoints.forEach((cs, k) => {
    const w = course.width(cs) / 2;
    for (const t of [-w, w]) {
      const Q = course.pointXYZ(cs, t);
      const c = BABYLON.MeshBuilder.CreateCylinder("cp" + k, { height: 3, diameter: 0.25, tessellation: 8 }, scene);
      c.position = new BABYLON.Vector3(Q[0], Q[1] + 1.5, Q[2]);
      c.material = M.checkpoint; c.parent = root; c.isPickable = false;
      result.debugCheckpoints.push(c);
    }
  });

  // ---- デバッグ表示: 開始不可区間 ----
  course.unsafe.forEach(([a, b], k) => {
    const m = crossBand("unsafe" + k, course, a, b, M.unsafe, scene, root, 0.06);
    result.debugUnsafe.push(m);
  });

  // ---- デバッグ表示: 重なり NG の位置 ----
  course.check.violations.forEach((v, k) => {
    const sp = BABYLON.MeshBuilder.CreateSphere("ng" + k, { diameter: 1.5, segments: 8 }, scene);
    sp.position = vec(course.pointXYZ(v.sj, v.t), 1.0);
    sp.material = M.ng; sp.parent = root; sp.isPickable = false;
    result.debugNG.push(sp);
  });

  // 俯瞰カメラ用の中心と大きさ
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i += 4) {
    const x = course.cx[i], z = course.cz[i], y = course.zb[i];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  result.center = new BABYLON.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
  result.extent = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
  return result;
}


// ============================================================
//  スカイボックス
//    infiniteDistance でカメラに追従させるので、箱は小さくてよい
//    （角までの距離 = size × √3 / 2 がカメラの maxZ 以内に収まればよい）
// ============================================================
function createSkybox(scene) {
  const V = CONFIG.view;
  const sky = BABYLON.MeshBuilder.CreateBox("skyBox", { size: V.skyboxSize }, scene);
  const mat = new BABYLON.StandardMaterial("matSky", scene);
  mat.backFaceCulling = false;
  mat.reflectionTexture = new BABYLON.CubeTexture(V.skyboxTexture, scene);
  mat.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
  mat.diffuseColor = new BABYLON.Color3(0, 0, 0);
  mat.specularColor = new BABYLON.Color3(0, 0, 0);
  sky.material = mat;
  sky.infiniteDistance = true;
  sky.isPickable = false;
  return sky;
}

// ============================================================
//  ベクトル演算（配列 [x, y, z]。点モデルの計算用）
// ============================================================
const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
  // 法線 n に直角な成分だけを残す
  tangent: (a, n) => { const d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2]; return [a[0] - n[0] * d, a[1] - n[1] * d, a[2] - n[2] * d]; },
};
const toVec3 = (a) => new BABYLON.Vector3(a[0], a[1], a[2]);

// ============================================================
//  入力の抽象化（仕様書 4.1）
//    入力源（いまはキーボードのみ）から、毎ステップ「入力状態」を作る。
//    ライダーの制御はこの入力状態だけを見る（COM・リプレイ・タッチ操作も同じ形で作る）。
// ============================================================
const GAME_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);
const KEY_EVENTS = { KeyR: "restart", KeyC: "camera", KeyO: "overview", KeyP: "pause", Escape: "pause", KeyM: "demo", KeyN: "nextGap", KeyT: "timeScale", KeyG: "ghost", KeyV: "replay", KeyH: "panel", ArrowLeft: "left", ArrowRight: "right" };

class KeyboardSource {
  constructor(scene, canvas, clock) {
    this.held = {};
    this.pressedAt = {};
    this.events = [];
    this.clock = clock; // 押した時刻はシミュレーション時刻で記録する（ジャンプ判定で使う）
    scene.onKeyboardObservable.add((kb) => {
      const code = kb.event.code;
      if (GAME_KEYS.has(code)) kb.event.preventDefault();
      if (kb.type === BABYLON.KeyboardEventTypes.KEYDOWN) {
        if (!this.held[code]) {
          this.pressedAt[code] = this.clock();
          if (KEY_EVENTS[code]) this.events.push(KEY_EVENTS[code]);
        }
        this.held[code] = true;
      } else if (kb.type === BABYLON.KeyboardEventTypes.KEYUP) {
        this.held[code] = false;
      }
    });
    // フォーカスが外れたら押しっぱなし扱いを解除する
    if (canvas && canvas.addEventListener) canvas.addEventListener("blur", () => { this.held = {}; });
  }

  // 入力状態を作る
  read() {
    const h = this.held, at = this.pressedAt;
    const steer = (h.ArrowRight ? 1 : 0) - (h.ArrowLeft ? 1 : 0);
    const ua = at.ArrowUp !== undefined ? at.ArrowUp : -1;
    const da = at.ArrowDown !== undefined ? at.ArrowDown : -1;
    // ↑と↓を同時に押したときは、後から押したほうを優先する
    const up = !!h.ArrowUp && (!h.ArrowDown || ua > da);
    const down = !!h.ArrowDown && (!h.ArrowUp || da >= ua);
    return { steer, up, down, upPressedAt: ua, downPressedAt: da };
  }

  takeEvents() { const e = this.events; this.events = []; return e; }

  // 再スタートで経過時間が 0 に戻るので、前の走行でキーを押した時刻を消す
  //   （残っていると「判定区間の中で押した」と誤って判定される）
  resetTimes() { this.pressedAt = {}; }
}

// ============================================================
//  タッチ操作の入力源（仕様書 4.2）: 左下のバーチャルスティックと右下のボタン
//    キーボードと同じ形の入力状態・イベントを作る
// ============================================================
const TOUCH_BUTTONS = {
  play:   [["リプレイ", "replay"], ["一時停止", "pause"], ["リスタート", "restart"]],
  replay: [["相手 ▶", "right"], ["相手 ◀", "left"], ["2倍速", "timeScale"], ["一時停止", "pause"], ["中断", "replay"]],
};

class TouchSource {
  constructor(clock) {
    this.clock = clock;
    this.events = [];
    this.stick = [0, 0];      // スティックの倒し具合（右・下が正。長さは 1 まで）
    this.held = false;
    this.upAt = -1; this.dnAt = -1; this.prevUp = false; this.prevDn = false;
    this.visible = false;
    this.mode = "play";
    this.elements = [];
  }

  // GUI に部品を作る（すべて isPointerBlocker: コースのクリックとして扱わない）
  build(ui) {
    const G = BABYLON.GUI, T = CONFIG.touch, half = T.stickSize / 2;
    const base = new G.Ellipse();
    base.width = base.height = T.stickSize + "px";
    base.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
    base.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
    base.left = T.margin + "px"; base.top = -T.margin + "px";
    base.thickness = 3; base.color = "rgba(255,255,255,0.7)"; base.background = "rgba(255,255,255,0.15)";
    base.isPointerBlocker = true;
    const thumb = new G.Ellipse();
    thumb.width = thumb.height = Math.round(T.stickSize * 0.42) + "px";
    thumb.thickness = 0; thumb.background = "rgba(255,255,255,0.6)";
    thumb.isHitTestVisible = false;
    base.addControl(thumb);
    const move = (x, y) => {
      let dx = (x - base.centerX) / half, dy = (y - base.centerY) / half;
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      this.stick = [dx, dy];
      thumb.left = (dx * half) + "px"; thumb.top = (dy * half) + "px";
    };
    base.onPointerDownObservable.add((c) => { this.held = true; move(c.x, c.y); });
    base.onPointerMoveObservable.add((c) => { if (this.held) move(c.x, c.y); });
    base.onPointerUpObservable.add(() => { this.held = false; this.stick = [0, 0]; thumb.left = "0px"; thumb.top = "0px"; });
    ui.addControl(base);
    this.elements.push(base);

    this.buttons = {};
    for (const mode of Object.keys(TOUCH_BUTTONS)) {
      this.buttons[mode] = TOUCH_BUTTONS[mode].map(([label, ev], i) => {
        const b = G.Button.CreateSimpleButton("touch_" + mode + i, label);
        b.width = T.buttonW + "px"; b.height = T.buttonH + "px";
        b.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_RIGHT;
        b.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
        b.left = -T.margin + "px"; b.top = -(T.margin + i * (T.buttonH + T.buttonGap)) + "px";
        b.color = "white"; b.fontSize = 18; b.cornerRadius = 10; b.thickness = 2;
        b.background = "rgba(30,40,60,0.6)";
        b.isPointerBlocker = true;
        b.onPointerDownObservable.add(() => this.events.push(ev)); // 押した瞬間に反応させる
        ui.addControl(b);
        this.elements.push(b);
        return b;
      });
    }
    this.apply();
  }

  show(v) { this.detected = v; this.apply(); }          // タッチできる端末と判定したら true
  setEnabled(v) { this.enabled = v; this.apply(); }     // 「タッチ操作の表示」の設定（ON でもタッチ端末でなければ出さない）
  setMode(m) { this.mode = m; this.apply(); }
  apply() {
    this.visible = !!this.detected && this.enabled !== false;
    if (!this.visible) { this.stick = [0, 0]; this.held = false; } // 隠したらスティックを離した扱いにする
    if (!this.buttons) return;
    this.elements[0].isVisible = this.visible && this.mode === "play"; // スティックはプレイ中だけ
    for (const mode of Object.keys(this.buttons)) this.buttons[mode].forEach((b) => { b.isVisible = this.visible && mode === this.mode; });
  }

  read() {
    const T = CONFIG.touch, [dx, dy] = this.stick;
    const steer = Math.abs(dx) < T.deadZone ? 0 : Math.sign(dx) * (Math.abs(dx) - T.deadZone) / (1 - T.deadZone);
    const up = -dy > T.verticalThreshold, down = dy > T.verticalThreshold;
    if (up && !this.prevUp) this.upAt = this.clock();
    if (down && !this.prevDn) this.dnAt = this.clock();
    this.prevUp = up; this.prevDn = down;
    return { steer, up, down, upPressedAt: this.upAt, downPressedAt: this.dnAt };
  }

  takeEvents() { const e = this.events; this.events = []; return e; }
  resetTimes() { this.upAt = -1; this.dnAt = -1; }
}

// 複数の入力源（キーボード・タッチ）をまとめて、1つの入力状態にする
//   steer は倒した量の大きいほう。↑↓はどちらかで押されていれば有効（両方なら後から押したほう）
class InputHub {
  constructor(sources) { this.sources = sources; }
  read() {
    const rs = this.sources.map((src) => src.read());
    let steer = 0;
    for (const r of rs) if (Math.abs(r.steer) > Math.abs(steer)) steer = r.steer;
    const ua = Math.max(...rs.map((r) => r.upPressedAt)), da = Math.max(...rs.map((r) => r.downPressedAt));
    const anyUp = rs.some((r) => r.up), anyDown = rs.some((r) => r.down);
    const up = anyUp && (!anyDown || ua > da);
    const down = anyDown && (!anyUp || da >= ua);
    return { steer, up, down, upPressedAt: ua, downPressedAt: da };
  }
  takeEvents() { return [].concat(...this.sources.map((src) => src.takeEvents())); }
  resetTimes() { this.sources.forEach((src) => src.resetTimes()); }
}

// ============================================================
//  ライダー（点モデル）。仕様書 5.1～5.8
// ============================================================
// ---- 板のメッシュ（上面・裏面・左右の側面の4つ）----
//   前後方向に区切った各位置で、半分の幅 w(z) と高さ y(z) を求めて面を張る
function buildBoardMeshes(name, scene, matTop, matBase) {
  const B = CONFIG.board, half = B.length / 2, N = B.segments;
  const core = half - B.tipRound;                 // 丸めの始まる位置
  const kick0 = half - B.kickLength;              // 反りの始まる位置
  const halfW = (z) => {
    const a = Math.abs(z);
    if (a <= core) { const r = a / core; return (B.waistWidth + (B.tipWidth - B.waistWidth) * r * r) / 2; } // サイドカーブ
    const d = Math.min(1, (a - core) / B.tipRound);
    return Math.max(0.004, (B.tipWidth / 2) * Math.sqrt(1 - d * d));            // 先端の丸み
  };
  const lift = (z) => { const d = Math.max(0, Math.abs(z) - kick0) / B.kickLength; return B.kickHeight * d * d; };
  const zs = [];
  for (let i = 0; i <= N; i++) {
    // 両端ほど細かく区切る（反りと丸みをなめらかにするため）
    const u = -1 + (2 * i) / N;
    zs.push(half * Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.6)));
  }
  // 2列の点（各位置に a と b）を帯状につないだメッシュ。法線が want の向きになるよう、必要なら面を裏返す
  const strip = (part, ptA, ptB, want, m) => {
    const pos = [], idx = [];
    zs.forEach((z) => { pos.push(...ptA(z), ...ptB(z)); });
    for (let i = 0; i < N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const nrm = [];
    BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
    const mid = Math.floor(N / 2) * 2 * 3;
    if (nrm[mid] * want[0] + nrm[mid + 1] * want[1] + nrm[mid + 2] * want[2] < 0) {
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
    }
    const vd = new BABYLON.VertexData(); vd.positions = pos; vd.indices = idx; vd.normals = nrm;
    const mesh = new BABYLON.Mesh(name + "_board" + part, scene);
    vd.applyToMesh(mesh); mesh.material = m;
    return mesh;
  };
  const T = B.thickness;
  return [
    strip("Top", (z) => [-halfW(z), lift(z) + T, z], (z) => [halfW(z), lift(z) + T, z], [0, 1, 0], matTop),
    strip("Bottom", (z) => [-halfW(z), lift(z), z], (z) => [halfW(z), lift(z), z], [0, -1, 0], matBase),
    strip("Left", (z) => [-halfW(z), lift(z), z], (z) => [-halfW(z), lift(z) + T, z], [-1, 0, 0], matBase),
    strip("Right", (z) => [halfW(z), lift(z), z], (z) => [halfW(z), lift(z) + T, z], [1, 0, 0], matBase),
  ];
}

class Rider {
  // opts.visual = false で見た目なし（参考速度の計算など、描画しない走行に使う）
  constructor(scene, name, colorHex, opts) {
    this.scene = scene;
    this.name = name;
    this.assist = true;
    this.visual = !(opts && opts.visual === false);
    if (this.visual) this.buildMesh(colorHex);
    this.course = null;
    this.dragScale = 1;      // 空気抵抗の倍率（COM の強さの調整に使う）
  }

  // ---- 見た目（x = 右、y = 上、z = 板の前方向）----
  buildMesh(colorHex) {
    const sc = this.scene;
    const mat = (n, hex) => { const m = new BABYLON.StandardMaterial(n, sc); m.diffuseColor = BABYLON.Color3.FromHexString(hex); m.specularColor = new BABYLON.Color3(0.15, 0.15, 0.15); return m; };
    const mJacket = mat(this.name + "_jacket", colorHex);
    const mPants = mat(this.name + "_pants", "#2b2f3a");
    const mBoard = mat(this.name + "_board", "#f5c400");
    const mHelmet = mat(this.name + "_helmet", "#eeeeee");
    const mVisor = mat(this.name + "_visor", "#1a1a1a");

    this.root = new BABYLON.TransformNode(this.name + "_root", sc);       // 位置と、地面の傾き・板の向き
    this.leanNode = new BABYLON.TransformNode(this.name + "_lean", sc);   // 体の傾き（前方向の軸まわり）
    this.leanNode.parent = this.root;
    this.skidNode = new BABYLON.TransformNode(this.name + "_skid", sc);   // 横ずらしで板を振る（上方向の軸まわり）
    this.skidNode.parent = this.leanNode;
    this.bodyNode = new BABYLON.TransformNode(this.name + "_body", sc);   // 姿勢の高さ（体のメッシュはすべてこの下）
    this.bodyNode.parent = this.skidNode;

    // 板: ノーズとテールが反り上がり、先端が丸い形（上面は板の色、裏と側面は濃い灰色）
    const mBase = mat(this.name + "_boardBase", "#30343c");
    buildBoardMeshes(this.name, sc, mBoard, mBase).forEach((m) => { m.parent = this.skidNode; });

    // ---- 関節つきの人形 ----
    //   体は右（+x）を向いて横向きに立ち、進行方向は +z。足は板の上に固定し、
    //   腰の高さを上下させて膝の曲がりを求める（2本の骨の逆運動学）。体の大きさは変えない
    const mSkin = mat(this.name + "_dark", "#2a2a2e");      // グローブ・ブーツ
    const mGoggle = mat(this.name + "_goggle", "#ff8a1e"); mGoggle.specularColor = new BABYLON.Color3(0.9, 0.9, 0.9);
    const B = this.bodyNode;
    const node = (n, parent, x, y, z) => { const t = new BABYLON.TransformNode(this.name + "_" + n, sc); t.parent = parent; t.position.set(x || 0, y || 0, z || 0); return t; };
    const capsule = (n, parent, len, r0, r1, m) => {
      // 関節の位置から下（−y）へ伸びる、太さの変わるカプセル
      const c = BABYLON.MeshBuilder.CreateCapsule(this.name + "_" + n, { height: len + r0 + r1, radiusTop: r0, radiusBottom: r1, tessellation: 14, subdivisions: 1 }, sc);
      c.position.y = -len / 2; c.material = m; c.parent = parent; return c;
    };
    const ball = (n, parent, d, m, x, y, z) => { const b = BABYLON.MeshBuilder.CreateSphere(this.name + "_" + n, { diameter: d, segments: 12 }, sc); b.material = m; b.parent = parent; b.position.set(x || 0, y || 0, z || 0); return b; };
    const L = this.limb = { thigh: 0.45, shin: 0.45, ankle: 0.12, upperArm: 0.30, foreArm: 0.27, spine: 0.50 };

    // 脚: 股関節 → 膝 → 足首。足首と靴は板の上に固定
    this.legs = [];
    for (const side of [-1, 1]) {
      const footZ = side * 0.26, hipZ = side * 0.11;
      const hip = node("hip", B);
      capsule("thigh", hip, L.thigh, 0.085, 0.065, mPants);
      const knee = node("knee", B);
      ball("kneeCap", knee, 0.13, mPants);
      capsule("shin", knee, L.shin, 0.065, 0.055, mPants);
      const boot = BABYLON.MeshBuilder.CreateBox(this.name + "_boot", { width: 0.30, height: 0.13, depth: 0.13 }, sc);
      boot.position.set(0.02, 0.105, footZ); boot.material = mSkin; boot.parent = B;
      const binding = BABYLON.MeshBuilder.CreateBox(this.name + "_binding", { width: 0.26, height: 0.03, depth: 0.17 }, sc);
      binding.position.set(0, CONFIG.board.thickness + 0.015, footZ); binding.material = mVisor; binding.parent = this.skidNode;
      this.legs.push({ hip, knee, hipZ, ankle: new BABYLON.Vector3(0, L.ankle + 0.06, footZ) });
    }

    // 腰と上体: 骨盤 → 背骨（前傾）→ 胸・首・頭
    this.pelvis = node("pelvis", B);
    const hips = BABYLON.MeshBuilder.CreateCapsule(this.name + "_hips", { height: 0.40, radius: 0.12, tessellation: 14 }, sc);
    hips.rotation.x = Math.PI / 2; hips.material = mPants; hips.parent = this.pelvis;
    this.spine = node("spine", this.pelvis, 0, 0.02, 0);
    const torso = BABYLON.MeshBuilder.CreateCapsule(this.name + "_torso", { height: L.spine + 0.1, radiusTop: 0.20, radiusBottom: 0.15, tessellation: 16 }, sc);
    torso.position.y = L.spine / 2; torso.scaling.z = 1.25; torso.material = mJacket; torso.parent = this.spine;
    this.neck = node("neck", this.spine, 0, L.spine + 0.06, 0);
    capsule("neckMesh", this.neck, 0.0, 0.06, 0.06, mJacket).position.y = 0.03;
    this.headNode = node("head", this.neck, 0, 0.16, 0);
    const helmet = ball("helmet", this.headNode, 0.29, mHelmet); helmet.scaling.set(1.0, 0.95, 0.9);
    const goggle = BABYLON.MeshBuilder.CreateBox(this.name + "_goggle", { width: 0.06, height: 0.08, depth: 0.20 }, sc);
    goggle.position.set(0.125, -0.01, 0); goggle.material = mGoggle; goggle.parent = this.headNode;
    const chin = ball("chin", this.headNode, 0.16, mVisor, 0.07, -0.10, 0); chin.scaling.set(1, 0.7, 1.1);

    // 腕: 肩 → 肘 → 手
    this.arms = [];
    for (const side of [-1, 1]) {
      const shoulder = node("shoulder", this.spine, 0, L.spine - 0.02, side * 0.24);
      ball("shoulderBall", shoulder, 0.15, mJacket);
      capsule("upperArm", shoulder, L.upperArm, 0.07, 0.06, mJacket);
      const elbow = node("elbow", shoulder, 0, -L.upperArm, 0);
      capsule("foreArm", elbow, L.foreArm, 0.06, 0.05, mJacket);
      ball("glove", elbow, 0.12, mSkin, 0, -L.foreArm - 0.03, 0);
      this.arms.push({ shoulder, elbow, side });
    }
    this.landDip = 0; this._wasGrounded = true;
    this._q = new BABYLON.Quaternion();

    // 足元の影: 空中でも地面に置くので、ライダーとは別のノードにする
    this.shadowMat = new BABYLON.StandardMaterial(this.name + "_shadowMat", sc);
    this.shadowMat.diffuseColor = BABYLON.Color3.Black();
    this.shadowMat.specularColor = BABYLON.Color3.Black();
    this.shadowMat.alpha = 0.28;
    this.shadowMat.zOffset = -3;
    this.shadowRoot = new BABYLON.TransformNode(this.name + "_shadowRoot", sc);
    this.shadow = BABYLON.MeshBuilder.CreateDisc(this.name + "_shadow", { radius: 0.7, tessellation: 24 }, sc);
    this.shadow.rotation.x = Math.PI / 2;
    this.shadow.scaling.x = 1 / 3;  // 横幅（板と直角な方向）
    this.shadow.scaling.y = 1.6;    // 板の方向に長い楕円
    this.shadow.material = this.shadowMat;
    this.shadow.parent = this.shadowRoot;

    this.root.getChildMeshes().forEach((m) => { m.isPickable = false; });
    this.shadow.isPickable = false;
  }

  // 体（板以外）の表示・非表示（低い位置のカメラで使う）
  setBodyVisible(v) { if (this.visual) this.bodyNode.getChildMeshes().forEach((m) => { m.isVisible = v; }); }

  // 体のメッシュにレイヤーマスクの印を付ける。印のないカメラ（layerMask から外したカメラ）には体が映らない
  markBodyLayer(mask) { if (this.visual) this.bodyNode.getChildMeshes().forEach((m) => { m.layerMask = mask; }); }

  dispose() { if (this.visual) { this.root.dispose(false, true); this.shadowRoot.dispose(false, true); } }

  // ---- 開始位置に置く ----
  reset(course, s, t) {
    this.course = course;
    this.s = s;
    this.t = t || 0;
    this.p = course.pointXYZ(this.s, this.t);
    this.v = [0, 0, 0];
    this.heading = course.heading(this.s);
    this.posture = 0;
    this.skid = 0;
    this.skidSide = 1;
    this.latAcc = 0;
    this.lean = 0;
    this.visN = course.normalXYZ(this.s, this.t);
    this.grounded = true;
    this.airTime = 0;
    this.pumping = false;
    // ジャンプ判定
    this.lipIdx = 0;
    while (this.lipIdx < course.lips.length && course.lips[this.lipIdx].s + CONFIG.jump.lipTolerance < this.s) this.lipIdx++;
    this.win = null;         // 判定区間の状態 { lip, enter, judge, done }
    this.lastJump = null;    // { type, time }
    this.lastLanding = null; // { impact, loss, airTime, time }
    // コース外・アシスト
    this.offTime = 0;        // コースの外にいる時間
    this.lastWallHit = -99;  // 見えない壁にぶつかった時刻
    this.recover = null;     // 復帰中の状態 { phase: "out" | "penalty", timer }
    this.recoverFade = 0;    // 暗転の濃さ 0～1
    this.penaltyLeft = 0;
    this.recoverCount = 0;
    this.fullSpeedRelease = false;
    // レース（仕様書 7.3・12章）
    this.slip = 0;           // スリップストリームによる空気抵抗の減少率 0～
    this.slipRamp = 0;       // スリップストリームの立ち上がり 0～1
    this.cpCount = 0;        // 通過したチェックポイントの数
    this.finishTime = null;  // ゴールのタイム
    this.lastContact = -99;  // 他の選手と接触した時刻
    this.updateVisual(0);
  }

  // ---- 補助 ----
  partTypeAt(s) { const [i] = this.course.idx(s); return this.course.parts[this.course.pidx[i]].type; }

  // 現在の判定区間のリップ（区間外なら null）
  activeLip() {
    const lip = this.course.lips[this.lipIdx];
    if (!lip) return null;
    return this.s >= lip.s - CONFIG.jump.windowDist && this.s <= lip.s + CONFIG.jump.lipTolerance ? lip : null;
  }

  // 吸い付きの強さ（× g）。仕様書 5.3・5.7
  adhesionG(inp) {
    const C = CONFIG.rider, J = CONFIG.jump, lips = this.course.lips;
    // リップの手前の判定区間～リップの先 adhesionOffAfter では無効（踏切で必ず離陸させる）
    for (const k of [this.lipIdx - 1, this.lipIdx]) {
      const lip = lips[k];
      if (lip && this.s >= lip.s - J.windowDist && this.s <= lip.s + J.adhesionOffAfter) return 0;
    }
    const wave = this.partTypeAt(this.s);
    if (inp.up && (wave === "waves" || wave === "roller")) return 0; // 頂点付近で ↑ → 浮きやすくする
    if (inp.down) return C.absorbAdhesionG;                            // 吸収
    return this.assist ? C.adhesionG.assistOn : C.adhesionG.assistOff;
  }

  // 仮の処理: 雪面の端から出ないようにとどめる（工程4で見えない壁・復帰に置き換える）
  clampToTerrain() {
    const C = CONFIG.rider, course = this.course;
    const [ci] = course.idx(this.s);
    const w2 = course.width(this.s) / 2;
    const tMin = -(w2 + course.offL[ci]) + C.edgeMargin;
    const tMax = w2 + course.offR[ci] - C.edgeMargin;
    if (this.t >= tMin && this.t <= tMax) return;
    const tc = clamp(this.t, tMin, tMax);
    const P = course.pointXYZ(this.s, tc);
    this.p[0] = P[0]; this.p[2] = P[2];
    const ps = course.heading(this.s);
    const N = [Math.cos(ps), 0, -Math.sin(ps)];
    const vn = v3.dot(this.v, N);
    if (vn * Math.sign(this.t) > 0) this.v = v3.sub(this.v, v3.scale(N, vn));
    this.t = tc;
  }

  postureDrag() {
    const C = CONFIG.rider, p = this.posture;
    const k = p < 0 ? C.kMid + (C.kLow - C.kMid) * -p : C.kMid + (C.kHigh - C.kMid) * p;
    return k * this.dragScale * (1 - this.slip);
  }

  // ---- 判定区間の更新（仕様書 5.4）----
  updateJumpWindow(inp, simTime) {
    const course = this.course, J = CONFIG.jump;
    while (this.lipIdx < course.lips.length && course.lips[this.lipIdx].s + J.lipTolerance < this.s) {
      this.lipIdx++;
      this.win = null;
    }
    const lip = this.activeLip();
    if (!lip) return;
    if (!this.win || this.win.lip !== lip) this.win = { lip, enter: simTime, judge: "none", done: false };
    if (this.win.done || this.s > lip.s) return;
    // 判定区間内で最後に押された（押し続けている場合を含む）姿勢キーで決める
    // 押した時刻が今より後なら、前の走行の記録なので無視する（念のため）
    const inWin = (at) => at >= this.win.enter && at <= simTime + 1e-6;
    const upC = inp.up || inWin(inp.upPressedAt);
    const dnC = inp.down || inWin(inp.downPressedAt);
    if (upC && dnC) this.win.judge = inp.upPressedAt > inp.downPressedAt ? "big" : "small";
    else this.win.judge = upC ? "big" : dnC ? "small" : "none";
  }

  // ---- 1ステップ分の物理 ----
  step(dt, inp, simTime) {
    if (this.recover) { this.stepRecover(dt); return; }
    this.updateJumpWindow(inp, simTime);
    if (this.grounded) this.stepGround(dt, inp, simTime);
    else this.stepAir(dt, inp, simTime);
    this.checkOffCourse(dt);
  }

  // ---- コースの端の処理 ----
  //   アシストあり: 見えない壁（仕様書 6.1）。高さに制限はなく、空中でも止める
  applyBoundary(simTime) {
    if (this.assist) {
      const A = CONFIG.assist, course = this.course;
      const wallT = course.width(this.s) / 2 + A.wallMargin;
      if (Math.abs(this.t) > wallT) {
        const sg = Math.sign(this.t);
        const P = course.pointXYZ(this.s, sg * wallT);
        this.p[0] = P[0]; this.p[2] = P[2];
        this.t = sg * wallT;
        const ps = course.heading(this.s);
        const N = [Math.cos(ps), 0, -Math.sin(ps)];  // コースの右方向（水平）
        const vIn = v3.dot(this.v, N) * sg;           // 壁へ向かう速さ
        if (vIn > 0) {
          this.v = v3.sub(this.v, v3.scale(N, sg * vIn * (1 + A.wallBounce))); // 跳ね返す
          if (vIn > A.wallMinInward) {
            this.v = v3.scale(this.v, A.wallSpeedKeep);
            this.lastWallHit = simTime;
          }
        }
      }
    }
    this.clampToTerrain(); // 安全のため（雪面の端より外には出さない）
  }

  //   アシストなし: コースから外れたら復帰を始める（仕様書 6.2）
  checkOffCourse(dt) {
    const O = CONFIG.offCourse, course = this.course;
    const off = Math.abs(this.t) - course.width(this.s) / 2; // コースの端からの距離（外が正）
    this.offTime = off > 0 ? this.offTime + dt : 0;
    if (this.assist) return;
    const [ci] = course.idx(this.s);
    const sideWidth = this.t > 0 ? course.offR[ci] : course.offL[ci];
    const limit = Math.min(O.recoverDist, sideWidth - 0.5);
    if (off > limit || this.offTime > O.recoverTime || (off > 0 && this.grounded && this.speed < O.recoverMinSpeed)) {
      this.recover = { phase: "out", timer: 0 };
      this.recoverCount++;
    }
  }

  // 復帰の進行: 暗転 → 最寄りのコース中央へ移動 → 止めたまま待つ（暗転から戻す）→ 再開
  stepRecover(dt) {
    const O = CONFIG.offCourse, R = this.recover;
    R.timer += dt;
    if (R.phase === "out") {
      this.recoverFade = clamp(R.timer / O.fadeTime, 0, 1);
      this.penaltyLeft = O.penaltyTime;
      if (R.timer >= O.fadeTime) { this.placeOnCourse(); R.phase = "penalty"; R.timer = 0; }
    } else {
      this.recoverFade = 1 - clamp(R.timer / O.fadeTime, 0, 1);
      this.penaltyLeft = Math.max(0, O.penaltyTime - R.timer);
      if (R.timer >= O.penaltyTime) {
        const course = this.course;
        const vr = course.vRefAt ? course.vRefAt(this.s) : 10;
        const n = course.normalXYZ(this.s, 0);
        const b = v3.norm(v3.tangent([Math.sin(this.heading), 0, Math.cos(this.heading)], n));
        this.v = v3.scale(b, vr * (this.fullSpeedRelease ? 1 : O.recoverSpeedRatio));
        this.recover = null;
        this.recoverFade = 0;
      }
    }
  }

  // 指定した地点から開始する（仕様書 7.1）。開始不可区間・ギャップ付近の扱いは復帰（6.2）と同じ。
  //   速さはその地点の参考速度（止まった状態からだと、直後のキッカーを飛べないため）
  startAt(s) {
    this.s = s;
    this.placeOnCourse();
    const course = this.course;
    const vr = course.vRefAt ? course.vRefAt(this.s) : 10;
    const n = course.normalXYZ(this.s, 0);
    const b = v3.norm(v3.tangent([Math.sin(this.heading), 0, Math.cos(this.heading)], n));
    this.v = v3.scale(b, vr);
    this.recover = null; this.recoverFade = 0;
    this.lastJump = null; this.lastLanding = null; this.offTime = 0; this.lean = 0;
    this.updateVisual(0);
  }

  placeOnCourse() {
    const O = CONFIG.offCourse, course = this.course;
    let s = this.s;
    this.fullSpeedRelease = false;
    // ギャップの踏切台の付近: 半分の速さでは越えられないので、踏切台の手前に戻して参考速度そのもので再開する
    for (const lip of course.lips) {
      const P = course.parts[lip.part];
      if (P.type !== "kickerGap") continue;
      if (s >= P.s0 - O.gapApproach && s <= lip.s + P.gap) { s = P.s0 - O.gapApproach; this.fullSpeedRelease = true; }
    }
    for (const [a, b] of course.unsafe) if (s >= a - O.unsafeBackoff && s <= b) s = a - O.unsafeBackoff;
    s = clamp(s, course.gateS, course.length - 1);
    this.s = s; this.t = 0;
    this.p = course.pointXYZ(s, 0);
    this.v = [0, 0, 0];
    this.heading = course.heading(s);
    this.grounded = true;
    this.airTime = 0; this.skid = 0; this.posture = 0; this.offTime = 0; this.latAcc = 0;
    this.visN = course.normalXYZ(s, 0);
    this.lipIdx = 0;
    while (this.lipIdx < course.lips.length && course.lips[this.lipIdx].s + CONFIG.jump.lipTolerance < s) this.lipIdx++;
    this.win = null;
  }

  // ---- 接地中（仕様書 5.2・5.3・5.7）----
  stepGround(dt, inp, simTime) {
    const C = CONFIG.rider, course = this.course, g = C.gravity;

    // 1. コース座標を更新（前回の s の近くだけを探す）
    const st = course.worldToST(this.p[0], this.p[2], this.s);
    this.s = st.s; this.t = st.t;
    this.applyBoundary(simTime);
    const w2 = course.width(this.s) / 2;

    // 2. 地面に拘束
    const n = course.normalXYZ(this.s, this.t);
    this.p[1] = course.height(this.s, this.t);
    this.v = v3.tangent(this.v, n);

    // 3. 姿勢と横ずらし（判定区間の中では横ずらしを無効にする）
    const target = inp.down ? -1 : inp.up ? 1 : 0;
    this.posture += clamp(target - this.posture, -C.postureRate * dt, C.postureRate * dt);
    const wantSkid = inp.up && inp.steer !== 0 && !this.activeLip();
    if (wantSkid) this.skidSide = Math.sign(inp.steer);
    this.skid = clamp(this.skid + ((wantSkid ? 1 : -1) * dt) / C.skidRampTime, 0, 1);

    // 4. 板の向き（←→ で回す。速いほど曲がりにくい）
    const vOld = this.v;
    const speed0 = v3.len(this.v);
    const steerF = 1 - this.skid * (1 - C.skidSteerFactor);
    this.heading += (inp.steer * C.yawRateMax * steerF * dt) / (1 + speed0 / C.yawSpeedRef);
    const b = v3.norm(v3.tangent([Math.sin(this.heading), 0, Math.cos(this.heading)], n)); // 板の前方向
    const l = v3.cross(n, b);                                                              // 板の右方向

    // 5. グリップ: 板に直角な速度（横滑り）を減衰させ、その一部を進行方向へ移す
    let va = v3.dot(this.v, b);
    const vl = v3.dot(this.v, l);
    const vl2 = vl * Math.exp(-C.lateralGrip * (1 - C.skidGripCut * this.skid) * dt);
    const keep = C.carveKeep * (1 - this.skid); // 横ずらし中は移さない（＝減速）
    va = (va >= 0 ? 1 : -1) * Math.sqrt(va * va + (vl * vl - vl2 * vl2) * keep);
    this.v = v3.add(v3.scale(b, va), v3.scale(l, vl2));

    // 6. 摩擦と空気抵抗（速度と逆向き。この刻みで止まる分までに制限）
    const sp = v3.len(this.v);
    if (sp > 1e-5) {
      let mu = C.muCarve + this.skid * C.muSkid;
      if (Math.abs(this.t) > w2 + CONFIG.course.deepSnowStart) {
        const O = CONFIG.offCourse; // 速いほど強く効く（止まっても、ゆっくり下りながらコースへ戻れる）
        mu += O.deepSnowFriction * clamp(sp / O.deepSnowFullSpeed, O.deepSnowMinRatio, 1);
      }
      if (this.s > course.finishS) mu += C.finishBrakeMu;
      const dv = Math.min((mu * g * Math.max(0, n[1]) + this.postureDrag() * sp * sp) * dt, sp);
      this.v = v3.sub(this.v, v3.scale(this.v, dv / sp));
    }

    // 7. 斜面に沿った重力
    this.v = v3.add(this.v, v3.scale(v3.tangent([0, -g, 0], n), dt));

    // 8. パンプ（ウェーブ・ローラーで ↓）: 下り斜面で加速、上り斜面では減速を軽くする
    this.pumping = false;
    const pt = this.partTypeAt(this.s);
    const sp2 = v3.len(this.v);
    if (inp.down && (pt === "waves" || pt === "roller") && sp2 > 2) {
      const [i] = course.idx(this.s);
      const dfl = (course.fl[i + 1] - course.fl[i]) / course.ds; // ウェーブ形状の傾き（基本の傾斜を除く）
      const fwd = v3.dot(this.v, [Math.sin(course.psi[i]), 0, Math.cos(course.psi[i])]) >= 0 ? 1 : -1;
      const a = dfl * fwd < 0 ? CONFIG.pump.accel : CONFIG.pump.accel * CONFIG.pump.upFactor;
      this.v = v3.add(this.v, v3.scale(this.v, (a * dt) / sp2));
      this.pumping = true;
    }

    // 体の傾き用の横加速度（板の右方向が正）
    this.latAcc = v3.dot(v3.sub(this.v, vOld), l) / dt;

    // 9. 位置を進め、地面が離れていく量で離陸を判定する（仕様書 5.3）
    //    1ステップで地面が接平面より下がる量が、0.5 × (法線方向の重力 ＋ 吸い付き) × dt² を超えたら離陸
    const pNew = v3.add(this.p, v3.scale(this.v, dt));
    const st2 = course.worldToST(pNew[0], pNew[2], this.s);
    const h2 = course.height(st2.s, st2.t);
    const drop = (pNew[1] - h2) * n[1];
    const cap = 0.5 * (g * n[1] + this.adhesionG(inp) * g) * dt * dt;
    this.p = pNew;
    if (drop > cap) {
      this.takeoff(simTime);
    } else {
      this.p[1] = h2;
    }
  }

  // ---- 離陸（踏切ならジャンプの種類を反映）----
  takeoff(simTime) {
    const J = CONFIG.jump, course = this.course;
    this.grounded = false;
    this.airTime = 0;
    this.skid = 0;
    const w = this.win;
    if (w && !w.done && Math.abs(this.s - w.lip.s) <= J.lipTolerance) {
      const n2 = course.normalXYZ(w.lip.s + 1.0, this.t); // リップの先の斜面の法線
      if (w.judge === "big") {
        this.v = v3.add(this.v, v3.scale(n2, J.popImpulse));
      } else if (w.judge === "small") {
        const vn = v3.dot(this.v, n2);
        if (vn > 0) this.v = v3.sub(this.v, v3.scale(n2, vn * J.absorbRatio));
        this.v = v3.add(this.v, v3.scale(v3.norm(this.v), J.absorbBoost));
      }
      w.done = true;
      this.lastJump = { type: w.judge, time: simTime };
    }
  }

  // ---- 空中（仕様書 5.5）----
  stepAir(dt, inp, simTime) {
    const C = CONFIG.rider, course = this.course, g = C.gravity;
    this.airTime += dt;
    const target = inp.down ? -1 : inp.up ? 1 : 0;
    this.posture += clamp(target - this.posture, -C.postureRate * dt, C.postureRate * dt);
    this.skid = Math.max(0, this.skid - dt / C.skidRampTime);
    this.heading += inp.steer * C.yawRateMax * C.airYawFactor * dt; // 向きだけ変わる（速度は変わらない）
    this.latAcc = 0;
    this.pumping = false;

    const sp = v3.len(this.v);
    if (sp > 1e-5) {
      const dv = Math.min(this.postureDrag() * sp * sp * dt, sp);
      this.v = v3.sub(this.v, v3.scale(this.v, dv / sp));
    }
    this.v[1] -= g * dt;
    this.p = v3.add(this.p, v3.scale(this.v, dt));

    const st = course.worldToST(this.p[0], this.p[2], this.s);
    this.s = st.s; this.t = st.t;
    this.applyBoundary(simTime);
    const h = course.height(this.s, this.t);
    if (this.p[1] <= h) this.land(inp, simTime, h);
  }

  // ---- 着地（仕様書 5.6）----
  land(inp, simTime, h) {
    const L = CONFIG.landing, course = this.course;
    const n = course.normalXYZ(this.s, this.t);
    const impact = Math.max(0, -v3.dot(this.v, n)); // 法線方向の速さ（平らな所への着地ほど大きい）
    const vt = v3.tangent(this.v, n);
    let loss = clamp((impact - L.softV) * L.penalty * (inp.down ? L.prepFactor : 1), 0, L.maxLoss);
    // 板の向きと速度の向きのずれ（前後どちら向きでも可。真横で最大）
    const sp = v3.len(vt);
    let lossH = 0;
    if (sp > 0.5) {
      const b = v3.norm(v3.tangent([Math.sin(this.heading), 0, Math.cos(this.heading)], n));
      const ang = Math.acos(clamp(Math.abs(v3.dot(vt, b)) / sp, 0, 1));
      lossH = L.headingMaxLoss * (ang / (Math.PI / 2));
    }
    const total = 1 - (1 - loss) * (1 - lossH);
    this.v = v3.scale(vt, 1 - total);
    this.p[1] = h;
    this.grounded = true;
    this.lastLanding = { impact, loss: total, airTime: this.airTime, time: simTime };
  }

  get speed() { return v3.len(this.v); }

  // ---- 見た目の更新（描画フレームごと）----
  // ---- 人形の関節を姿勢に合わせて動かす ----
  updatePose(dt) {
    const P = CONFIG.pose, L = this.limb, DOWN = BABYLON.Vector3.Down();
    // 着地の瞬間に一度沈み込み、時間をかけて戻る（見た目だけ）
    if (this.grounded && !this._wasGrounded && dt > 0) this.landDip = 1;
    this._wasGrounded = this.grounded;
    if (dt > 0) this.landDip = Math.max(0, this.landDip - dt / P.landDipTime);
    const dip = this.landDip * this.landDip * (3 - 2 * this.landDip); // なめらかに戻す
    const p = clamp(this.posture - P.landDip * dip, -1, 1);
    // [低い, 普通, 高い] の3つの値を、姿勢の値（−1～1）で補間する
    const pick = (v) => (p < 0 ? v[1] + (v[0] - v[1]) * -p : v[1] + (v[2] - v[1]) * p);

    const hipY = pick(P.hipHeight), hipX = pick(P.hipBack);
    this.pelvis.position.set(hipX, hipY, 0);
    // 上体の前傾（rotation.z が負 = 上端が +x、つまり体の正面側へ倒れる）と、肩を進行方向へ少し開く
    this.spine.rotation.set(0, -P.shoulderTurn * DEG, -pick(P.spinePitch) * DEG);
    // 頭は前傾を打ち消して起こし、進行方向（+z）を見る
    this.neck.rotation.set(0, 0, pick(P.spinePitch) * DEG * 0.8);
    this.headNode.rotation.set(0, -(P.headTurn - P.shoulderTurn) * DEG, 0);

    // 脚: 股関節と足首の距離から膝の位置を求める（膝は体の正面 +x 側へ出る）
    const l1 = L.thigh, l2 = L.shin;
    for (const g of this.legs) {
      const H = new BABYLON.Vector3(hipX, hipY - 0.04, g.hipZ);
      const A = g.ankle;
      const d = A.subtract(H);
      const len = clamp(d.length(), 0.05, l1 + l2 - 0.001);
      const dir = d.normalize();
      const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
      const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      const hint = new BABYLON.Vector3(1, 0, 0.15 * Math.sign(g.hipZ)); // 膝の出る向き（正面、少し外側）
      const perp = hint.subtract(dir.scale(BABYLON.Vector3.Dot(hint, dir))).normalize();
      const K = H.add(dir.scale(along)).add(perp.scale(out));
      g.hip.position.copyFrom(H);
      g.knee.position.copyFrom(K);
      g.hip.rotationQuaternion = BABYLON.Quaternion.FromUnitVectorsToRef(DOWN, K.subtract(H).normalize(), g.hip.rotationQuaternion || new BABYLON.Quaternion());
      g.knee.rotationQuaternion = BABYLON.Quaternion.FromUnitVectorsToRef(DOWN, A.subtract(K).normalize(), g.knee.rotationQuaternion || new BABYLON.Quaternion());
    }

    // 腕: 外へ開く・前へ出す・肘を曲げる。カーブでは傾きと反対側の腕を上げてバランスを取る
    for (const a of this.arms) {
      const open = (pick(P.shoulderOpen) + a.side * this.lean / DEG * P.leanArm) * DEG;
      a.shoulder.rotation.set(-a.side * open, 0, pick(P.armForward) * DEG);
      a.elbow.rotation.set(0, 0, pick(P.elbowBend) * DEG);
    }
  }

  updateVisual(dt) {
    if (!this.visual) return;
    const C = CONFIG.rider, course = this.course;
    // 移動後の位置で (s, t) を求め直す（step の最後で位置だけ進めているため）
    const st = course.worldToST(this.p[0], this.p[2], this.s);
    const gn = course.normalXYZ(st.s, st.t);
    const gh = course.height(st.s, st.t);

    // 上方向: 接地中は地面の法線、空中では真上へ徐々に戻す
    const wantUp = this.grounded ? gn : [0, 1, 0];
    const rate = this.grounded ? C.normalSmooth : C.airUpSmooth;
    const kN = dt > 0 ? 1 - Math.exp(-rate * dt) : 1;
    this.visN = v3.norm(v3.lerp(this.visN, wantUp, kN));
    const up = this.visN;
    let fwd = v3.norm(v3.tangent([Math.sin(this.heading), 0, Math.cos(this.heading)], up));
    const right = v3.norm(v3.cross(up, fwd));
    fwd = v3.cross(right, up);

    const y = this.grounded ? gh : Math.max(this.p[1], gh);
    this.root.position.set(this.p[0], y, this.p[2]);
    this.root.rotationQuaternion = BABYLON.Quaternion.RotationQuaternionFromAxis(toVec3(right), toVec3(up), toVec3(fwd));

    // 体の傾き: 横加速度の向き（カーブの内側）へ傾ける。rotation.z が正だと左へ傾くので符号を反転
    const leanMax = C.leanMaxDeg * DEG;
    const leanTarget = clamp(Math.atan2(this.latAcc, C.gravity), -leanMax, leanMax);
    const kL = dt > 0 ? 1 - Math.exp(-C.leanSmooth * dt) : 1;
    this.lean += (leanTarget - this.lean) * kL;
    this.leanNode.rotation.z = -this.lean;

    // 横ずらし: 押した側へ板の先を振る（rotation.y が正 = 右へ）
    this.skidNode.rotation.y = this.skidSide * this.skid * C.skidVisualDeg * DEG;

    // 姿勢（しゃがむ・伸びる）: 関節の角度で表す
    this.updatePose(dt);

    // 影: 真下の地面に置き、高いほど小さく薄くする
    let sf = v3.norm(v3.tangent([Math.sin(this.heading), 0, Math.cos(this.heading)], gn));
    const sr = v3.norm(v3.cross(gn, sf));
    sf = v3.cross(sr, gn);
    const height = Math.max(0, this.p[1] - gh);
    this.shadowRoot.position.set(this.p[0] + gn[0] * 0.03, gh + gn[1] * 0.03, this.p[2] + gn[2] * 0.03);
    this.shadowRoot.rotationQuaternion = BABYLON.Quaternion.RotationQuaternionFromAxis(toVec3(sr), toVec3(gn), toVec3(sf));
    const shrink = this.grounded ? 1 : 1 / (1 + height * 0.15);
    this.shadowRoot.scaling.set(shrink, 1, shrink);
    this.shadowMat.alpha = this.grounded ? 0.28 : 0.28 / (1 + height * 0.3);
  }
}

// ============================================================
//  カメラ（仕様書 8.1）
// ============================================================
class ChaseCamera {
  constructor(scene) {
    const C = CONFIG.camera;
    this.cam = new BABYLON.UniversalCamera("chaseCam", new BABYLON.Vector3(0, 5, -10), scene);
    this.cam.minZ = 0.05;
    this.cam.maxZ = 3000;
    this.cam.fov = C.fov;
    this.mode = 0;
    this.pos = null;
    this.dir = [0, 0, 1];
  }

  nextMode() { this.mode = (this.mode + 1) % CONFIG.camera.modes.length; this.pos = null; }
  get modeName() { return CONFIG.camera.modes[this.mode].name; }
  get isRiderView() { return !!CONFIG.camera.modes[this.mode].rider; }

  update(dt, rider, snap) {
    const C = CONFIG.camera, m = C.modes[this.mode], course = rider.course;
    const rp = rider.root.position;
    const p = [rp.x, rp.y, rp.z];

    // 見る向き: 速いときは水平方向の速度、遅いときは板の向き
    const hv = [rider.v[0], 0, rider.v[2]];
    const hs = Math.hypot(hv[0], hv[2]);
    const want = hs > 2 ? [hv[0] / hs, 0, hv[2] / hs] : [Math.sin(rider.heading), 0, Math.cos(rider.heading)];
    const kD = snap ? 1 : 1 - Math.exp(-(m.dirStiffness || C.dirStiffness) * dt);
    this.dir = v3.norm(v3.lerp(this.dir, want, kD));
    const d = this.dir;

    // 注視点: 前方の地面の高さに合わせる（下り坂で空ばかり見ないように）
    const ahead = [p[0] + d[0] * m.look, 0, p[2] + d[2] * m.look];
    const sta = course.worldToST(ahead[0], ahead[2], rider.s + m.look, 40);
    const groundAhead = course.height(sta.s, sta.t);

    let target;
    if (m.rider) {
      // 低い位置: ライダーの中心の真上に固定（追従の遅れなし）
      this.pos = [p[0], p[1] + m.height, p[2]];
      target = [ahead[0], groundAhead + m.height - m.lookDrop, ahead[2]];
      this.cam.fov = m.fov || C.fov;
    } else {
      const desired = [p[0] - d[0] * m.back, p[1] + m.up, p[2] - d[2] * m.back];
      const st = course.worldToST(desired[0], desired[2], Math.max(0, rider.s - m.back), 40);
      desired[1] = Math.max(desired[1], course.height(st.s, st.t) + C.clearance);
      if (snap || !this.pos) {
        this.pos = desired;
      } else {
        const k = 1 - Math.exp(-C.posStiffness * dt);
        const ky = rider.grounded ? k : 1 - Math.exp(-C.airVerticalStiffness * dt); // 空中では上下の追従を遅らせる
        this.pos = [this.pos[0] + (desired[0] - this.pos[0]) * k, this.pos[1] + (desired[1] - this.pos[1]) * ky, this.pos[2] + (desired[2] - this.pos[2]) * k];
        // 遅らせた結果、地面にめり込まないようにする
        const stc = course.worldToST(this.pos[0], this.pos[2], Math.max(0, rider.s - m.back), 40);
        this.pos[1] = Math.max(this.pos[1], course.height(stc.s, stc.t) + C.clearance);
      }
      target = [ahead[0], 0.4 * (p[1] + 1.0) + 0.6 * (groundAhead + 1.0), ahead[2]];
      this.cam.fov = C.fov;
    }

    this.cam.position.set(this.pos[0], this.pos[1], this.pos[2]);
    this.cam.setTarget(toVec3(target));

    // バンクでは地面の傾きに合わせて少し傾ける（setTarget の後に設定する）
    const fwd = v3.norm(v3.sub(target, this.pos));
    const camRight = v3.norm(v3.cross([0, 1, 0], fwd));
    const roll = m.roll !== undefined ? m.roll : C.bankRollFactor;
    this.cam.rotation.z = -Math.asin(clamp(v3.dot(rider.visN, camRight), -1, 1)) * roll;
  }
}

// ============================================================
//  デモ走行（自動走行）
//    内部の検証で使った自動走行と同じもの。入力の抽象化（4.1）と同じ形の入力状態を作るので、
//    プレイヤーと同じ物理で滑る。将来の COM（工程6）の土台にもなる。
// ============================================================
const DEMO_STRATEGIES = [
  { key: "off",     label: "OFF" },
  { key: "smart",   label: "判断あり（ギャップ↑・他は↓）" },
  { key: "natural", label: "通常ジャンプのみ（踏切で何も押さない）" },
  { key: "big",     label: "大ジャンプのみ" },
  { key: "small",   label: "小ジャンプのみ" },
  { key: "none",    label: "何もしない（↓も押さない）" },
];

class DemoPilot {
  constructor() { this.strategy = "smart"; this.reset(); }
  reset() { this.upAt = -1; this.dnAt = -1; this.prevUp = false; this.prevDn = false; }

  read(rider, simTime) {
    const c = rider.course;
    // 曲がる: 少し先のコースの向きに合わせ、横のずれ（t）を中央へ戻す
    const look = c.heading(rider.s + Math.max(6, rider.speed * 0.6));
    const steer = clamp((look - rider.heading - 0.06 * rider.t) * 3, -1, 1);
    // 姿勢: 基本は ↓（タック・吸収・パンプ）。判定区間では作戦どおりに ↑ / ↓ / なし
    let up = false, down = this.strategy !== "none";
    const lip = rider.activeLip();
    if (lip && rider.s <= lip.s) {
      const want = {
        smart: lip.recommend === "big" ? "big" : "small",
        natural: "none", big: "big", small: "small", none: "none",
      }[this.strategy];
      up = want === "big";
      down = want === "small";
    }
    if (up && !this.prevUp) this.upAt = simTime;
    if (down && !this.prevDn) this.dnAt = simTime;
    this.prevUp = up; this.prevDn = down;
    return { steer, up, down, upPressedAt: this.upAt, downPressedAt: this.dnAt };
  }
}


// ============================================================
//  参考速度と基準タイム（仕様書 10章）
//    コースを作った直後に、デモ走行（判断あり）を描画なしで1回走らせ、
//    各地点の速さ（参考速度 v_ref）とゴールまでのタイム（基準タイム）を記録する。
//    復帰後の速さ（6.2）、クリックした地点からの開始（7.1）、COM の強さ（11.3）に使う。
// ============================================================
function computeReference(course) {
  const r = new Rider(null, "reference", null, { visual: false });
  r.assist = true;
  r.reset(course, course.gateS + CONFIG.rider.startOffset, 0);
  const pilot = new DemoPilot();
  pilot.strategy = CONFIG.reference.strategy;
  const n = course.n, ds = course.ds;
  const vRef = new Float32Array(n).fill(NaN);
  const dt = CONFIG.sim.dt;
  let t = 0, baseTime = null;
  const refSamples = [TimeAttack.sampleOf(r)], refS = [r.s];
  while (t < CONFIG.reference.maxTime && r.s < course.length - 2) {
    r.step(dt, pilot.read(r, t), t);
    t += dt;
    const i = Math.round(r.s / ds);
    if (i >= 0 && i < n) vRef[i] = Math.max(vRef[i] || 0, r.speed);
    if (baseTime === null && r.s >= course.finishS) baseTime = t;
    // 0.1 秒ごとの走り（リプレイで「デモ走行」として再生する）と、その時刻の s
    if (Math.round(t / dt) % Math.round(CONFIG.timeAttack.sampleInterval / dt) === 0) {
      refSamples.push(TimeAttack.sampleOf(r));
      refS.push(r.s);
    }
    if (t > 20 && r.speed < 0.3) break;
  }
  // 記録のない地点（空中で通過した所など）を前後の値で埋める
  let first = vRef.findIndex((v) => !isNaN(v));
  if (first < 0) { vRef.fill(10); first = 0; }
  for (let i = 0; i < first; i++) vRef[i] = vRef[first];
  for (let i = first + 1; i < n; i++) if (isNaN(vRef[i])) vRef[i] = vRef[i - 1];
  course.vRef = vRef;
  course.baseTime = baseTime;
  course.refSamples = refSamples;
  course.refS = refS;
  course.vRefAt = (s) => { const [i, a] = course.idx(s); return vRef[i] + (vRef[i + 1] - vRef[i]) * a; };

  // 棒立ちの参考タイム（アマチュアの COM の基準）: ↓を押さず、踏切でも何も押さないデモ走行
  const rc = new Rider(null, "casual", null, { visual: false });
  rc.assist = true;
  rc.reset(course, course.gateS + CONFIG.rider.startOffset, 0);
  const pc = new DemoPilot();
  pc.strategy = CONFIG.reference.casualStrategy;
  let tc = 0;
  course.casualTime = null;
  while (tc < CONFIG.reference.maxTime && rc.s < course.finishS) {
    rc.step(dt, pc.read(rc, tc), tc);
    tc += dt;
    if (tc > 20 && rc.speed < 0.3 && !rc.recover) break;
  }
  course.casualTime = rc.s >= course.finishS ? tc : (baseTime || tc) * 1.3;
}

// ============================================================
//  ジャンプの記録（踏切速度・飛距離・着地の減速を画面に表示する）
// ============================================================
const JUDGE_SHORT = { big: "大ジャンプ", small: "小ジャンプ", none: "通常" };

class JumpLog {
  constructor(max) { this.max = max || 6; this.clear(); }
  clear() { this.items = []; this.pending = null; this.wasGrounded = true; }

  update(rider) {
    const c = rider.course;
    if (this.wasGrounded && !rider.grounded) {
      const lip = c.lips.find((l) => Math.abs(l.s - rider.s) <= CONFIG.jump.lipTolerance);
      this.pending = lip ? { part: c.parts[lip.part], lipS: lip.s, s: rider.s, v: rider.speed } : null;
    } else if (!this.wasGrounded && rider.grounded && this.pending) {
      const P = this.pending.part, L = rider.lastLanding;
      const kind = P.type === "kickerGap" ? `ギャップ ${P.gap.toFixed(1)}m`
        : P.type === "stepDown" ? `ステップダウン ${P.drop.toFixed(1)}m` : "テーブル";
      const judge = rider.lastJump ? JUDGE_SHORT[rider.lastJump.type] : "-";
      const fell = P.type === "kickerGap" && rider.s <= this.pending.lipS + P.gap;
      this.items.unshift(
        `${kind}: 踏切 ${(this.pending.v * 3.6).toFixed(0)} km/h ${judge} → 飛距離 ${(rider.s - this.pending.s).toFixed(1)} m ／ 減速 ${(L.loss * 100).toFixed(0)}%${fell ? " ／ 谷に落下" : ""}`
      );
      if (this.items.length > this.max) this.items.pop();
      this.pending = null;
    }
    this.wasGrounded = rider.grounded;
  }
}

// ============================================================
//  記録の保存（仕様書 9章）
//    コースレコード: LocalStorage（コース別・アシスト別）
//    セッションベスト: メモリ上のみ（ページを再読み込みするまで）
//    読み書きは try/catch で囲み、失敗しても動作を続ける
// ============================================================
const RecordStore = {
  session: {},
  key(courseId, assist) { return `sbx.v1.rec.${courseId}.${assist ? "assistOn" : "assistOff"}`; },
  load(courseId, assist) {
    try { const s = localStorage.getItem(this.key(courseId, assist)); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  },
  save(courseId, assist, rec) {
    try { localStorage.setItem(this.key(courseId, assist), JSON.stringify(rec)); return true; } catch (e) { return false; }
  },
  remove(courseId, assist) {
    try { localStorage.removeItem(this.key(courseId, assist)); } catch (e) { /* 何もしない */ }
    delete this.session[this.key(courseId, assist)];
  },
  getSession(courseId, assist) { return this.session[this.key(courseId, assist)] || null; },
  setSession(courseId, assist, rec) { this.session[this.key(courseId, assist)] = rec; },
  loadSetting(name, def) {
    try { const s = localStorage.getItem("sbx.v1.setting." + name); return s === null ? def : JSON.parse(s); } catch (e) { return def; }
  },
  saveSetting(name, v) { try { localStorage.setItem("sbx.v1.setting." + name, JSON.stringify(v)); } catch (e) { /* 何もしない */ } },
};

// タイムの表示（m:ss.cc）
function formatTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return "-:--.--";
  const m = Math.floor(t / 60), sec = t - m * 60;
  return `${m}:${sec < 10 ? "0" : ""}${sec.toFixed(2)}`;
}
function formatDiff(d) { return (d < 0 ? "−" : "+") + Math.abs(d).toFixed(2); }

// ============================================================
//  タイムアタック（仕様書 7.2）
//    カウントダウン → 計測 → ゴール。区間タイム（隠しチェックポイント）と、
//    ゴースト用の走り（0.1 秒ごとの [x, y, z, heading, posture, skid]）を記録する
// ============================================================
class TimeAttack {
  reset(course, assist) {
    const T = CONFIG.timeAttack;
    this.course = course;
    this.assist = assist;
    this.phase = "countdown";   // "countdown" → "run" → "finished"
    this.countdown = T.countdown;
    this.goTime = -99;          // GO を表示し始めた時刻（実時間ではなく countdown の進み）
    this.time = 0;
    this.nextCp = 0;
    this.splits = [];
    this.samples = [];
    this.sampleTimer = 0;
    this.flags = { demo: false, slowmo: false };
    this.result = null;
    this.lastSplit = null;      // { idx, time, diff, at }
    this.cr = RecordStore.load(course.id, assist);       // コースレコード
    this.sb = RecordStore.getSession(course.id, assist); // セッションベスト
  }

  // 区間タイムの比較相手: コースレコード（なければセッションベスト）
  get refRecord() { return this.cr || this.sb; }

  tickCountdown(frameDt) {
    this.countdown -= frameDt;
    if (this.countdown <= 0) { this.phase = "run"; this.time = 0; return true; }
    return false;
  }

  static sampleOf(r) {
    const k2 = (x) => Math.round(x * 100) / 100, k3 = (x) => Math.round(x * 1000) / 1000;
    return [k2(r.p[0]), k2(r.p[1]), k2(r.p[2]), k3(r.heading), k2(r.posture), k2(r.skid)];
  }

  // 物理の1ステップごとに呼ぶ（sPrev はそのステップの前の s）
  afterStep(r, dt, sPrev) {
    if (this.phase !== "run") return;
    const T = CONFIG.timeAttack, c = this.course;
    if (this.samples.length === 0) this.samples.push(TimeAttack.sampleOf(r));
    this.time += dt;
    // 区間の通過位置を時刻で補間する
    const crossTime = (target) => {
      const ds = r.s - sPrev;
      const frac = ds > 1e-6 ? clamp((target - sPrev) / ds, 0, 1) : 1;
      return this.time - dt * (1 - frac);
    };
    // 隠しチェックポイント（順番どおり）
    while (this.nextCp < c.checkpoints.length && r.s >= c.checkpoints[this.nextCp] && r.s - c.checkpoints[this.nextCp] < T.cpGuard) {
      const tt = crossTime(c.checkpoints[this.nextCp]);
      this.splits.push(tt);
      const ref = this.refRecord;
      const diff = ref && ref.splits && ref.splits[this.nextCp] !== undefined ? tt - ref.splits[this.nextCp] : null;
      this.lastSplit = { idx: this.nextCp, time: tt, diff, at: this.time };
      this.nextCp++;
    }
    // ゴースト用の走り
    this.sampleTimer += dt;
    while (this.sampleTimer >= T.sampleInterval) {
      this.sampleTimer -= T.sampleInterval;
      this.samples.push(TimeAttack.sampleOf(r));
    }
    // ゴール（チェックポイントをすべて通過していること）
    if (this.nextCp >= c.checkpoints.length && sPrev < c.finishS && r.s >= c.finishS) {
      this.finish(crossTime(c.finishS));
    }
  }

  finish(t) {
    this.phase = "finished";
    const c = this.course;
    const valid = (!this.flags.demo || CONFIG.debug.saveDemoRecords) && !this.flags.slowmo;
    const res = { time: t, newSB: false, newCR: false, saved: false, reason: "" };
    if (!valid) {
      res.reason = this.flags.demo ? "デモ走行のため記録しません" : "再生速度を変えたため記録しません";
    } else {
      const rec = { time: t, splits: this.splits.slice(), date: new Date().toISOString(), ghost: this.samples };
      if (!this.sb || t < this.sb.time) { RecordStore.setSession(c.id, this.assist, rec); this.sb = rec; res.newSB = true; }
      if (!this.cr || t < this.cr.time) {
        res.saved = RecordStore.save(c.id, this.assist, rec);
        this.cr = rec;
        res.newCR = true;
      }
    }
    this.result = res;
  }
}

// ============================================================
//  ゴースト（仕様書 7.2）: コースレコードの走りを半透明のライダーで再生する
//    接触判定・スリップストリームはなし
// ============================================================
// 記録した走り（0.1 秒ごとの [x, y, z, heading, posture, skid]）の time 秒の姿勢にライダーを合わせる
//   ゴースト・リプレイで使う。時刻が飛んだ（巻き戻し・ループ）ときは (s, t) をコース全体から探し直す
function poseFromSamples(r, S, time, course, frameDt) {
  const I = CONFIG.timeAttack.sampleInterval;
  const f = clamp(time / I, 0, S.length - 1);
  const i0 = Math.min(Math.floor(f), S.length - 2), a = f - i0;
  const A = S[i0], B = S[i0 + 1];
  const L = (k) => A[k] + (B[k] - A[k]) * a;
  r.p = [L(0), L(1), L(2)];
  r.heading = L(3); r.posture = L(4); r.skid = L(5);
  // 速度（カメラの向き用）と、体の傾き用の横加速度（速さ × 向きの変化の速さ）
  r.v = [(B[0] - A[0]) / I, (B[1] - A[1]) / I, (B[2] - A[2]) / I];
  r.latAcc = (Math.hypot(r.v[0], r.v[1], r.v[2]) * (B[3] - A[3])) / I;
  const jumped = r._poseTime === undefined || Math.abs(time - r._poseTime) > 0.5;
  const st = course.worldToST(r.p[0], r.p[2], jumped ? undefined : r.s);
  r._poseTime = time;
  r.s = st.s; r.t = st.t;
  r.grounded = r.p[1] - course.height(st.s, st.t) < 0.15;
  r.updateVisual(frameDt);
}

class GhostPlayer {
  constructor(scene, name, color) {
    const G = CONFIG.ghost;
    this.rider = new Rider(scene, name || "ghost", color || G.color);
    this.rider.root.getChildMeshes().forEach((m) => { m.visibility = G.alpha; });
    this.rider.shadowRoot.setEnabled(false);
    this.samples = null;
    this.setEnabled(false);
  }
  setEnabled(v) { this.rider.root.setEnabled(v); this.enabled = v; }

  // samples が null なら非表示
  setData(samples, course) {
    this.samples = samples && samples.length > 1 ? samples : null;
    this.course = course;
    if (this.samples) {
      const s0 = this.samples[0];
      this.rider.reset(course, course.gateS + CONFIG.rider.startOffset, 0);
      this.rider.p = [s0[0], s0[1], s0[2]];
    }
    this.setEnabled(!!this.samples);
  }

  update(time, frameDt) {
    if (!this.samples) return;
    const I = CONFIG.timeAttack.sampleInterval, S = this.samples, r = this.rider;
    const endT = (S.length - 1) * I;
    this.setEnabled(time <= endT + CONFIG.ghost.hideAfterEnd);
    if (!this.enabled) return;
    poseFromSamples(r, S, time, this.course, frameDt);
  }
}

// ============================================================
//  COM（仕様書 11章）
//    プレイヤーと同じ点モデルと物理で走り、入力の抽象化（4.1）と同じ形の入力状態を作る。
//    強さは skill（0～1）と空気抵抗の倍率 dragScale で決める。
// ============================================================
class ComPilot {
  constructor(skill, seed) { this.skill = skill; this.seed = seed; this.reset(); }

  reset() {
    const C = CONFIG.com, k = this.skill;
    const lerp = (r) => r[0] + (r[1] - r[0]) * k;
    this.rnd = mulberry32(this.seed);
    this.noiseAmp = lerp(C.lineNoise);   // 走行ラインのぶれ
    this.pumpP = lerp(C.pumpSuccess);    // パンプの成功率
    this.jumpP = lerp(C.jumpCorrect);    // 推奨ジャンプを正しく選ぶ確率
    this.phases = [this.rnd() * 6.283, this.rnd() * 6.283, this.rnd() * 6.283];
    this.decisions = new Map();          // リップごとの判断 { want, pressDist }
    this.pumpParts = new Map();          // ウェーブのパーツごとのパンプの成否
    this.avoid = 0; this.avoidTimer = 0; // 追い越しのための横のずらし
    this.upAt = -1; this.dnAt = -1; this.prevUp = false; this.prevDn = false;
  }

  // 走行ラインのぶれ（s に対してなめらかに変わる）
  noiseAt(s) {
    const p = this.phases;
    return this.noiseAmp * (0.6 * Math.sin(s / 23 + p[0]) + 0.3 * Math.sin(s / 9.7 + p[1]) + 0.1 * Math.sin(s / 4.1 + p[2]));
  }

  read(rider, simTime, others, dt) {
    const C = CONFIG.com, c = rider.course;
    const w2 = c.width(rider.s) / 2;

    // 回避: 前方に他の選手がいたら、左右どちらかへずらして追い越しを試みる（仕様書 11.1）
    this.avoidTimer -= dt;
    if (others) {
      const hs = Math.hypot(rider.v[0], rider.v[2]);
      const f = hs > 1 ? [rider.v[0] / hs, rider.v[2] / hs] : [Math.sin(rider.heading), Math.cos(rider.heading)];
      for (const o of others) {
        if (o === rider) continue;
        const rx = o.p[0] - rider.p[0], rz = o.p[2] - rider.p[2];
        const along = rx * f[0] + rz * f[1];
        const lat = rx * f[1] - rz * f[0]; // 右が正
        const ahead = along > 0 && along < C.avoidAhead && Math.abs(lat) < C.avoidLateral;
        const side = Math.abs(along) < C.sideAlong && Math.abs(lat) < C.sideLateral;
        if (ahead || side) {
          this.avoid = (lat >= 0 ? -1 : 1) * C.avoidShift;
          this.avoidTimer = C.avoidHold;
        }
      }
    }
    if (this.avoidTimer <= 0) this.avoid *= Math.exp(-2 * dt);

    // 曲がる: 少し先のコースの向きに合わせ、目標の横位置へ寄せる
    const targetT = clamp(this.noiseAt(rider.s) + this.avoid, -(w2 - 1.2), w2 - 1.2);
    const look = c.heading(rider.s + Math.max(6, rider.speed * 0.6));
    const steer = clamp((look - rider.heading - 0.06 * (rider.t - targetT)) * 3, -1, 1);

    // 姿勢: 基本は ↓（タック）。ウェーブではパンプの成否をパーツごとに決める
    let up = false, down = true;
    const [i] = c.idx(rider.s);
    const pi = c.pidx[i], pt = c.parts[pi].type;
    if (pt === "waves" || pt === "roller") {
      if (!this.pumpParts.has(pi)) this.pumpParts.set(pi, this.rnd() < this.pumpP);
      down = this.pumpParts.get(pi);
    }

    // ジャンプ: リップごとに判断と入力の遅れを決める（遅れすぎるとタックのまま＝小ジャンプになる）
    const lip = rider.activeLip();
    if (lip && rider.s <= lip.s) {
      let d = this.decisions.get(lip);
      if (!d) {
        const rec = lip.recommend === "big" ? "big" : "small";
        const ok = this.rnd() < this.jumpP;
        const wrong = rec === "big" ? (this.rnd() < 0.5 ? "none" : "small") : (this.rnd() < 0.5 ? "none" : "big");
        d = { want: ok ? rec : wrong, pressDist: this.rnd() * (1 - this.skill) * CONFIG.jump.windowDist * 1.2 };
        this.decisions.set(lip, d);
      }
      if (rider.s >= lip.s - CONFIG.jump.windowDist + d.pressDist) {
        up = d.want === "big";
        down = d.want === "small";
      }
    }

    if (up && !this.prevUp) this.upAt = simTime;
    if (down && !this.prevDn) this.dnAt = simTime;
    this.prevUp = up; this.prevDn = down;
    return { steer, up, down, upPressedAt: this.upAt, downPressedAt: this.dnAt };
  }
}

// COM の一人走行を描画なしでシミュレーションしてゴールタイムを返す
function simulateComSolo(course, assist, skill, dragScale, seed, maxTime) {
  const r = new Rider(null, "fit", null, { visual: false });
  r.assist = assist;
  r.reset(course, course.gateS + CONFIG.rider.startOffset, 0);
  r.dragScale = dragScale;
  const pilot = new ComPilot(skill, seed);
  const dt = CONFIG.sim.dt;
  let t = 0;
  while (t < maxTime) {
    r.step(dt, pilot.read(r, t, null, dt), t);
    t += dt;
    if (r.s >= course.finishS) return t;
    if (t > 20 && r.speed < 0.3 && !r.recover) return maxTime;
  }
  return maxTime;
}

// 目標タイムに合う強さを求める（仕様書 11.3）
//   skill は目標と基準タイムの比から決め、dragScale を二分探索する（遅いほど空気抵抗を大きく）
//   乱数の種を最大 fitSeeds 通り試し、目標に最も近いものを使う（レースでも同じ種で走る）
function fitCom(course, assist, target, seed) {
  const C = CONFIG.com;
  const ratio = target / course.baseTime;
  const skill = clamp(1 - (ratio - 0.97) * C.skillSlope, C.skillMin, 1);
  let best = { dragScale: 1, time: Infinity, seed };
  for (let k = 0; k < C.fitSeeds; k++) {
    const sd = seed + k * 1000;
    let lo = C.dragScaleRange[0], hi = C.dragScaleRange[1];
    for (let it = 0; it < C.fitMaxIter; it++) {
      const mid = (lo + hi) / 2;
      const t = simulateComSolo(course, assist, skill, mid, sd, target * 2 + 30);
      if (Math.abs(t - target) < Math.abs(best.time - target)) best = { dragScale: mid, time: t, seed: sd };
      if (Math.abs(t - target) / target <= C.fitTolerance) break;
      if (t > target) hi = mid; else lo = mid;
    }
    if (Math.abs(best.time - target) / target <= C.fitTolerance) break;
  }
  return { skill, dragScale: best.dragScale, soloTime: best.time, target, seed: best.seed };
}

// ============================================================
//  選手同士の干渉（仕様書 12章）
// ============================================================
// スリップストリーム: 前を走る選手の真後ろにいると空気抵抗が減る（rider.slip に反映）
function updateSlipstream(me, riders, dt) {
  const S = CONFIG.slipstream;
  let target = 0;
  if (S.enabled && (me.grounded || S.airborne) && !me.recover) {
    for (const o of riders) {
      if (o === me || o.recover || (!S.airborne && !o.grounded)) continue;
      const os = Math.hypot(o.v[0], o.v[2]);
      if (os < S.minSpeed) continue;
      const fx = o.v[0] / os, fz = o.v[2] / os;
      const rx = me.p[0] - o.p[0], rz = me.p[2] - o.p[2];
      const behind = -(rx * fx + rz * fz);        // 前の選手から後ろへの距離
      if (behind <= 0 || behind > S.range) continue;
      const lat = Math.abs(rx * fz - rz * fx);    // 前の選手の進行方向の延長線からの横のずれ
      if (lat > S.halfWidth) continue;
      const kd = S.falloff === "quadratic" ? Math.pow(1 - behind / S.range, 2) : 1 - behind / S.range;
      target = Math.max(target, S.maxDragReduction * kd * (1 - lat / S.halfWidth)); // 最も強い効果を1つだけ
    }
  }
  me.slipRamp = target > 0 ? Math.min(1, me.slipRamp + dt / S.rampTime) : 0; // 入ってすぐには全開にならない
  me.slip = target * me.slipRamp;
}

// 押し合い: 円同士の重なりを押し戻し、2人を結ぶ方向の速度を交換する（転倒はなし）
function resolveContacts(riders, simTime) {
  if (!resolveContacts.lastLoss) resolveContacts.lastLoss = {};
  const K = CONFIG.contact;
  const minD = 2 * K.radius;
  for (let i = 0; i < riders.length; i++) {
    for (let j = i + 1; j < riders.length; j++) {
      const a = riders[i], b = riders[j];
      if (a.recover || b.recover) continue;
      if (Math.abs(a.p[1] - b.p[1]) > K.heightTolerance) continue; // 空中の選手は上を通過できる
      const dx = b.p[0] - a.p[0], dz = b.p[2] - a.p[2];
      const d = Math.hypot(dx, dz);
      if (d >= minD || d < 1e-6) continue;
      const nx = dx / d, nz = dz / d, push = (minD - d) / 2;
      a.p[0] -= nx * push; a.p[2] -= nz * push;
      b.p[0] += nx * push; b.p[2] += nz * push;
      const va = a.v[0] * nx + a.v[2] * nz, vb = b.v[0] * nx + b.v[2] * nz;
      if (va - vb > 0) { // 近づいているときだけ速度を交換する
        const approach = va - vb;
        const m = (va + vb) / 2, h = (K.restitution * approach) / 2;
        const da = m - h - va, db = m + h - vb;
        a.v[0] += nx * da; a.v[2] += nz * da;
        b.v[0] += nx * db; b.v[2] += nz * db;
        // 減速はぶつかる勢いに応じて。触れ続けている間に毎ステップ減速しないよう、同じ相手とは間隔をあける
        const key = a.name + "|" + b.name;
        const last = resolveContacts.lastLoss[key];
        if (last === undefined || simTime - last >= K.lossCooldown || simTime < last) {
          const keep = 1 - K.speedLoss * clamp(approach / K.lossRefSpeed, 0, 1);
          a.v = v3.scale(a.v, keep);
          b.v = v3.scale(b.v, keep);
          resolveContacts.lastLoss[key] = simTime;
        }
        a.lastContact = b.lastContact = simTime;
      }
    }
  }
}

// ============================================================
//  レース（仕様書 7.3）: 自分＋COM 3人が一斉にスタートし、ゴール順で順位を決める
// ============================================================
class Race {
  constructor(scene) {
    this.coms = CONFIG.com.colors.map((col, i) => new Rider(scene, "com" + (i + 1), col));
    this.fitCache = {};
    this.phase = "idle";
    this.setVisible(false);
  }

  setVisible(v) { this.coms.forEach((r) => { r.root.setEnabled(v); r.shadowRoot.setEnabled(v); }); }

  // COM の強さの基準（仕様書 11.3）: セッションベスト → コースレコード → 基準タイム
  static refTime(course, assist, level) {
    if (CONFIG.com.levels[level].ref === "casual") return { time: course.casualTime, src: "棒立ちの参考タイム" };
    const sb = RecordStore.getSession(course.id, assist), cr = RecordStore.load(course.id, assist);
    if (sb) return { time: sb.time, src: "セッションベスト" };
    if (cr) return { time: cr.time, src: "コースレコード" };
    return { time: course.baseTime, src: "基準タイム" };
  }

  nameOf(r) { return r === this.player ? "あなた" : CONFIG.com.names[this.coms.indexOf(r)]; }

  setup(course, player, assist, level) {
    const C = CONFIG.com, LV = C.levels[level];
    this.course = course; this.player = player; this.assist = assist; this.level = level;
    this.ref = Race.refTime(course, assist, level);
    // スタートゲートの4レーン（自分のレーンはランダム）
    const lw = Math.min(CONFIG.race.laneWidth, course.W[0] / 4.5);
    const lanes = [-1.5, -0.5, 0.5, 1.5].map((k) => k * lw);
    const playerLane = Math.floor(Math.random() * lanes.length);
    const comLanes = lanes.filter((_, i) => i !== playerLane);
    const s0 = course.gateS + CONFIG.rider.startOffset;
    player.reset(course, s0, lanes[playerLane]);
    this.fits = []; this.pilots = [];
    this.coms.forEach((r, i) => {
      const target = this.ref.time * LV.timeFactors[i] * LV.raceCorrection;
      const seed = course.seed * 100 + i + 1;
      const key = `${course.id}|${assist}|${target.toFixed(2)}|${i}`;
      if (!this.fitCache[key]) this.fitCache[key] = fitCom(course, assist, target, seed);
      const fit = this.fitCache[key];
      this.fits.push(fit);
      r.assist = assist;
      r.reset(course, s0, comLanes[i]);
      r.dragScale = fit.dragScale;
      this.pilots.push(new ComPilot(fit.skill, fit.seed)); // 強さを求めたときと同じ乱数で走る
    });
    this.riders = [player, ...this.coms];
    this.phase = "countdown";
    this.countdown = CONFIG.timeAttack.countdown;
    this.time = 0;
    this.finishOrder = [];
    this.playerFinishedAt = null;
    this.result = null;
    this.setVisible(true);
  }

  tickCountdown(frameDt) {
    this.countdown -= frameDt;
    if (this.countdown <= 0) { this.phase = "run"; this.time = 0; }
  }

  step(dt, playerInput, simTime) {
    if (this.phase !== "run" && this.phase !== "finished") return;
    const rs = this.riders;
    rs.forEach((r) => updateSlipstream(r, rs, dt));
    const sPrev = rs.map((r) => r.s);
    rs.forEach((r, k) => {
      const inp = k === 0 ? playerInput : this.pilots[k - 1].read(r, simTime, rs, dt);
      r.step(dt, inp, simTime);
    });
    resolveContacts(rs, simTime);
    if (this.phase !== "run") return;
    this.time += dt;
    rs.forEach((r, k) => this.trackProgress(r, sPrev[k], dt));
    // 自分がゴールしたら、残りの COM がゴールするか finishWaitTime 秒たつまで待つ
    if (this.player.finishTime !== null) {
      if (this.playerFinishedAt === null) this.playerFinishedAt = this.time;
      if (rs.every((r) => r.finishTime !== null) || this.time - this.playerFinishedAt >= CONFIG.race.finishWaitTime) {
        this.phase = "finished";
        this.result = this.ranking();
      }
    }
  }

  trackProgress(r, sPrev, dt) {
    const c = this.course;
    while (r.cpCount < c.checkpoints.length && r.s >= c.checkpoints[r.cpCount] && r.s - c.checkpoints[r.cpCount] < CONFIG.timeAttack.cpGuard) r.cpCount++;
    if (r.finishTime === null && r.cpCount >= c.checkpoints.length && sPrev < c.finishS && r.s >= c.finishS) {
      const ds = r.s - sPrev;
      const frac = ds > 1e-6 ? clamp((c.finishS - sPrev) / ds, 0, 1) : 1;
      r.finishTime = this.time - dt * (1 - frac);
      this.finishOrder.push(r);
    }
  }

  // 順位: ゴールした順 → 通過したチェックポイントの数 → s の大きさ
  ranking() {
    const rest = this.riders.filter((r) => r.finishTime === null)
      .sort((a, b) => b.cpCount - a.cpCount || b.s - a.s);
    return [...this.finishOrder, ...rest];
  }

  updateVisual(dt) { this.coms.forEach((r) => r.updateVisual(dt)); }
}

// ============================================================
//  リプレイ（仕様書 9.1）
// ============================================================

// ---- 記録: 物理の1ステップごとに呼び、0.1 秒ごとに全選手の姿勢を残す ----
class ReplayRecorder {
  constructor() { this.clear(); }
  clear() { this.data = null; this.active = false; }

  // riders[0] がプレイヤー。names・colors は表示用
  start(course, riders, names) {
    this.data = {
      course, interval: CONFIG.timeAttack.sampleInterval, names,
      tracks: riders.map((r) => [TimeAttack.sampleOf(r)]),
      bigJumps: [],      // プレイヤーの大ジャンプ { t0, t1, dist }
      startS: riders[0].s,
    };
    this.riders = riders;
    this.t = 0; this.acc = 0; this.stopAt = null;
    this.active = true;
    this.wasGrounded = riders[0].grounded;
    this.pendingJump = null;
  }

  // ゴール（レースは全員の確定）の後、少しだけ記録を続けて止める
  finishSoon() { if (this.active && this.stopAt === null) this.stopAt = this.t + CONFIG.replay.afterFinish; }

  step(dt, stepSimTime) {
    if (!this.active) return;
    const I = this.data.interval, p = this.riders[0];
    this.t += dt;
    // プレイヤーの大ジャンプ（踏切から着地まで）
    if (this.wasGrounded && !p.grounded) {
      this.pendingJump = p.lastJump && p.lastJump.type === "big" && Math.abs(p.lastJump.time - stepSimTime) < 1e-6
        ? { t0: this.t - dt, s0: p.s } : null;
    } else if (!this.wasGrounded && p.grounded && this.pendingJump) {
      this.data.bigJumps.push({ t0: this.pendingJump.t0, t1: this.t, dist: p.s - this.pendingJump.s0 });
      this.pendingJump = null;
    }
    this.wasGrounded = p.grounded;
    // 0.1 秒ごとの姿勢
    this.acc += dt;
    while (this.acc >= I - 1e-9) {
      this.acc -= I;
      this.riders.forEach((r, k) => this.data.tracks[k].push(TimeAttack.sampleOf(r)));
    }
    if ((this.stopAt !== null && this.t >= this.stopAt) || this.t >= CONFIG.replay.maxTime) this.active = false;
  }

  get hasData() { return !!this.data && this.data.tracks[0].length > 5; }
}

// ---- 定点カメラ: コース脇の固定位置から、通り過ぎるプレイヤーを追う（テレビ中継のように）----
class FixedCamera {
  constructor(scene) {
    this.cam = new BABYLON.UniversalCamera("fixedCam", new BABYLON.Vector3(0, 10, 0), scene);
    this.cam.minZ = 0.1; this.cam.maxZ = 3000;
    this.stations = [];
  }

  // 置き場所: 踏切の少し手前と、約 70 m ごと（近すぎるものは間引く）。左右交互に置く
  setup(course) {
    const F = CONFIG.replay.fixedCam;
    const cand = course.lips.map((l) => ({ s: l.s - F.beforeLip, lip: true }));
    for (let s = course.gateS + 30; s < course.finishS; s += F.every) cand.push({ s, lip: false });
    cand.sort((a, b) => a.s - b.s);
    const st = [];
    for (const c of cand) {
      const prev = st[st.length - 1];
      if (prev && c.s - prev.s < 25) { if (c.lip && !prev.lip) st[st.length - 1] = c; continue; }
      st.push(c);
    }
    this.stations = st.map((c, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const t = side * (course.width(c.s) / 2 + F.side);
      const P = course.pointXYZ(c.s, t);
      return { s: c.s, pos: [P[0], P[1] + F.height, P[2]] };
    });
  }

  update(target) {
    const F = CONFIG.replay.fixedCam;
    if (!this.stations.length) return;
    let k = this.stations.findIndex((st) => st.s + F.passMargin >= target.s);
    if (k < 0) k = this.stations.length - 1;
    const st = this.stations[k], rp = target.root.position;
    this.cam.position.set(st.pos[0], st.pos[1], st.pos[2]);
    this.cam.setTarget(new BABYLON.Vector3(rp.x, rp.y + 0.9, rp.z));
    // 遠いほどズームする
    const dist = Math.hypot(rp.x - st.pos[0], rp.y - st.pos[1], rp.z - st.pos[2]);
    this.cam.fov = clamp(2 * Math.atan(F.zoomSize / Math.max(dist, 1)), 0.12, 1.1);
  }
}

// ---- 再生: 画面を 2×2 に分けて、4つのカメラで同時に見る ----
//   左上: 標準 ／ 右上: 定点カメラ ／ 左下: 低い位置（プレイヤーの体を消す）／ 右下: 相手の視点
class ReplayPlayer {
  constructor(scene) {
    this.scene = scene;
    this.camStd = new ChaseCamera(scene);   this.camStd.mode = 0;
    this.camLow = new ChaseCamera(scene);   this.camLow.mode = CONFIG.camera.modes.findIndex((m) => m.rider);
    this.camRival = new ChaseCamera(scene); this.camRival.mode = 0;
    this.camFixed = new FixedCamera(scene);
    // GUI だけを描くカメラ（画面全体。メッシュは描かない）
    this.camGui = new BABYLON.UniversalCamera("replayGuiCam", new BABYLON.Vector3(0, -1000, 0), scene);
    this.camGui.layerMask = CONFIG.replay.guiMask;
    this.camStd.cam.viewport = new BABYLON.Viewport(0, 0.5, 0.5, 0.5);
    this.camFixed.cam.viewport = new BABYLON.Viewport(0.5, 0.5, 0.5, 0.5);
    this.camLow.cam.viewport = new BABYLON.Viewport(0, 0, 0.5, 0.5);
    this.camRival.cam.viewport = new BABYLON.Viewport(0.5, 0, 0.5, 0.5);
    this.camLow.cam.layerMask = 0x0FFFFFFF & ~CONFIG.replay.bodyMask; // 体の印のあるメッシュを映さない
    this.active = false;
  }

  // actors: [{ rider, samples, offset, label }]。actors[0] がプレイヤー、rivals は右下で見る相手の候補
  start(data, player, rivals) {
    this.data = data;
    this.player = player;
    this.rivals = rivals;
    this.rivalIdx = 0;
    this.time = 0;
    this.paused = false;
    this.fast = false;
    this.duration = (data.tracks[0].length - 1) * data.interval;
    // 最大飛距離の大ジャンプだけをスローにする（なければスローなし）
    this.slow = data.bigJumps.reduce((best, j) => (!best || j.dist > best.dist ? j : best), null);
    this.camFixed.setup(data.course);
    this.active = true;
    this.pose(0);
    [this.camStd, this.camLow, this.camRival].forEach((c) => { c.pos = null; });
    this.updateCameras(0, true);
  }

  get rival() { return this.rivals[this.rivalIdx]; }
  cycleRival(d) { if (this.rivals.length) this.rivalIdx = (this.rivalIdx + d + this.rivals.length) % this.rivals.length; this.camRival.pos = null; }
  get inSlow() { return !!this.slow && this.time >= this.slow.t0 && this.time <= this.slow.t1; }

  pose(frameDt) {
    const c = this.data.course;
    poseFromSamples(this.player.rider, this.player.samples, this.time, c, frameDt);
    for (const a of this.rivals) {
      const t = this.time + (a.offset || 0);
      const end = (a.samples.length - 1) * this.data.interval;
      a.rider.root.setEnabled(t <= end + CONFIG.ghost.hideAfterEnd);
      poseFromSamples(a.rider, a.samples, t, c, frameDt);
    }
  }

  updateCameras(frameDt, snap) {
    this.camStd.update(frameDt, this.player.rider, snap);
    this.camLow.update(frameDt, this.player.rider, snap);
    this.camFixed.update(this.player.rider);
    if (this.rival) this.camRival.update(frameDt, this.rival.rider, snap);
    else this.camRival.update(frameDt, this.player.rider, snap);
  }

  update(frameDt) {
    if (!this.paused) {
      const rate = (this.inSlow ? CONFIG.replay.slowRate : 1) * (this.fast ? CONFIG.replay.fastRate : 1);
      this.time += frameDt * rate;
      if (this.time > this.duration) { this.time = 0; [this.camStd, this.camLow, this.camRival].forEach((c) => { c.pos = null; }); } // 最後まで行ったら最初から
    }
    this.pose(frameDt);
    this.updateCameras(frameDt, false);
  }

  get cameras() { return [this.camStd.cam, this.camFixed.cam, this.camLow.cam, this.camRival.cam, this.camGui]; }
}

// ============================================================
//  createScene（Playground の入口）
// ============================================================
export var createScene = function () {
  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.72, 0.82, 0.93, 1);

  // 光: 低い角度の太陽光で凹凸が見えるようにする
  const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.55;
  hemi.groundColor = new BABYLON.Color3(0.55, 0.62, 0.75);
  const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-0.55, -0.55, 0.35), scene);
  sun.intensity = 0.8;

  createSkybox(scene);

  // カメラ
  const chase = new ChaseCamera(scene);
  const arcCam = new BABYLON.ArcRotateCamera("arcCam", -Math.PI / 2, 0.9, 400, BABYLON.Vector3.Zero(), scene);
  arcCam.minZ = 0.5; arcCam.maxZ = 10000;
  arcCam.wheelDeltaPercentage = 0.02;
  arcCam.panningSensibility = 20;
  arcCam.lowerRadiusLimit = 5;
  scene.activeCamera = chase.cam;

  const M = createMaterials(scene);

  // 状態
  const state = {
    diffKey: "intermediate",
    seed: 1,
    showOff: true, wire: false, showCP: false, showUnsafe: false,
    assist: true,
    overview: false,
    paused: false,
    simTime: 0, acc: 0,
    pick: null,
    maxSpeed: 0,
    demoIdx: 0,        // DEMO_STRATEGIES の番号（0 = OFF）
    timeScale: 1,      // 再生速度
    toastTime: 0,
    category: "free",  // "free"（フリー）/ "ta"（タイムアタック）/ "race"（レース）
    ghostOn: RecordStore.loadSetting("ghost", CONFIG.ghost.defaultOn),
    showDebug: false,  // 確認用のボタンを表示するか
    clearArmed: 0,     // 記録の消去: 1回目を押してからの残り時間
    panelOn: RecordStore.loadSetting("panel", true),     // 左上のパネルの表示
    touchUI: RecordStore.loadSetting("touchUI", true),   // タッチ操作の表示（タッチ端末のみ）
    comLevel: (() => { const v = RecordStore.loadSetting("comLevel", "amateur"); return CONFIG.com.levels[v] ? v : "amateur"; })(),
    typeKey: "balance", // コースのタイプ
    finishSim: 0,      // ゴールしたときの simTime
  };
  const TIME_SCALES = [1, 0.5, 0.25];
  let course = null, built = null;

  const keyboard = new KeyboardSource(scene, canvas, () => state.simTime);
  const touch = new TouchSource(() => state.simTime);
  const input = new InputHub([keyboard, touch]); // キーボードとタッチを同時に受け付ける
  const rider = new Rider(scene, "player", "#d0021b");
  rider.markBodyLayer(CONFIG.replay.bodyMask); // リプレイの「低い位置」の画面だけで体を消すための印
  const demo = new DemoPilot();
  const jumpLog = new JumpLog(6);
  const demoActive = () => state.demoIdx > 0;
  const ta = new TimeAttack();
  const ghost = new GhostPlayer(scene);
  const recorder = new ReplayRecorder();
  const replay = new ReplayPlayer(scene);
  const demoGhost = new GhostPlayer(scene, "demoGhost", CONFIG.replay.demoColor); // リプレイの相手「デモ走行」
  const isTA = () => state.category === "ta";
  const race = new Race(scene);
  const isRace = () => state.category === "race";
  const CATEGORIES = ["free", "ta", "race"];
  const CATEGORY_LABEL = { free: "フリー", ta: "タイムアタック", race: "レース" };

  // ---- GUI ----
  const G = BABYLON.GUI;
  const ui = G.AdvancedDynamicTexture.CreateFullscreenUI("ui", true, scene);
  const panel = new G.StackPanel();
  panel.width = "250px";
  panel.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
  panel.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  panel.left = "10px"; panel.top = "56px"; // 上に ☰ ボタン
  panel.background = "rgba(20,30,50,0.55)";
  panel.paddingBottom = "6px";
  panel.isPointerBlocker = true;
  ui.addControl(panel);

  const title = new G.TextBlock();
  title.text = "SBX 工程10: タッチ操作";
  title.height = "30px"; title.color = "white"; title.fontSize = 16;
  panel.addControl(title);

  const makeButton = (label, onClick) => {
    const b = G.Button.CreateSimpleButton("btn" + label, label);
    b.height = "28px"; b.width = "230px";
    b.color = "white"; b.fontSize = 14;
    b.background = "rgba(60,80,120,0.85)";
    b.paddingTop = "3px";
    b.isFocusInvisible = true;
    b.isPointerBlocker = true; // ボタンのクリックをコースのクリック（開始地点の指定）として扱わない
    b.onPointerUpObservable.add(onClick);
    panel.addControl(b);
    return b;
  };
  const setText = (b, t) => { b.textBlock.text = t; };

  const btnCategory = makeButton("", () => {
    state.category = CATEGORIES[(CATEGORIES.indexOf(state.category) + 1) % CATEGORIES.length];
    restart(); refreshButtons();
  });
  const diffKeys = ["beginner", "intermediate", "advanced"];
  const diffButtons = {};
  diffKeys.forEach((k) => {
    diffButtons[k] = makeButton(CONFIG.difficulty[k].label, () => { state.diffKey = k; rebuild(); });
  });
  const btnType = makeButton("", () => {
    const keys = Object.keys(CONFIG.courseTypes);
    state.typeKey = keys[(keys.indexOf(state.typeKey) + 1) % keys.length];
    rebuild();
  });
  makeButton("シード +1 （別のコース）", () => { state.seed += course.attempts; rebuild(); });
  makeButton("シード −1", () => { state.seed = Math.max(1, state.seed - 1); rebuild(); });
  const btnComLevel = makeButton("", () => {
    const keys = Object.keys(CONFIG.com.levels);
    state.comLevel = keys[(keys.indexOf(state.comLevel) + 1) % keys.length];
    RecordStore.saveSetting("comLevel", state.comLevel);
    if (isRace()) restart();
    refreshButtons();
  });
  const btnCam = makeButton("", () => { if (state.overview) toggleOverview(); else chase.nextMode(); updateBodyVisibility(); refreshButtons(); });
  makeButton("リプレイ（V）", () => startReplay());
  // 確認用の表示（ON のときだけ、下のボタン・右上の情報・左下のジャンプの記録を表示する）
  const btnDebug = makeButton("", () => { state.showDebug = !state.showDebug; refreshButtons(); });
  const btnAssist = makeButton("", () => {
    state.assist = !state.assist; applyVisibility();
    if (isTA()) restart(); else ta.reset(course, state.assist); // 記録はアシスト別
  });
  const btnGhost = makeButton("", () => toggleGhost());
  const btnClear = makeButton("", () => clearRecords());
  const btnDemo = makeButton("", () => cycleDemo());
  const btnNextGap = makeButton("次のギャップの手前へ（N）", () => fastForwardToNextGap());
  const btnSpeed = makeButton("", () => cycleTimeScale());
  const btnOff = makeButton("", () => { state.showOff = !state.showOff; applyVisibility(); });
  const btnWire = makeButton("", () => { state.wire = !state.wire; applyVisibility(); });
  const btnCP = makeButton("", () => { state.showCP = !state.showCP; applyVisibility(); });
  const btnUnsafe = makeButton("", () => { state.showUnsafe = !state.showUnsafe; applyVisibility(); });
  const btnOverview = makeButton("", () => toggleOverview());
  const btnTouchUI = makeButton("", () => {
    state.touchUI = !state.touchUI;
    RecordStore.saveSetting("touchUI", state.touchUI);
    touch.setEnabled(state.touchUI);
    refreshButtons();
  });
  const debugButtons = [btnAssist, btnGhost, btnClear, btnDemo, btnNextGap, btnSpeed, btnOff, btnWire, btnCP, btnUnsafe, btnOverview, btnTouchUI];

  const infoBox = new G.Rectangle();
  infoBox.width = "460px"; infoBox.height = "420px";
  infoBox.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_RIGHT;
  infoBox.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  infoBox.left = "-10px"; infoBox.top = "10px";
  infoBox.background = "rgba(20,30,50,0.55)";
  infoBox.thickness = 0;
  ui.addControl(infoBox);
  const info = new G.TextBlock();
  info.color = "white"; info.fontSize = 13;
  info.textWrapping = true;
  info.textHorizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
  info.textVerticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  info.paddingLeft = "10px"; info.paddingTop = "8px"; info.paddingRight = "8px";
  infoBox.addControl(info);

  const speedText = new G.TextBlock();
  speedText.color = "white"; speedText.fontSize = 40; speedText.height = "60px";
  speedText.outlineWidth = 4; speedText.outlineColor = "rgba(0,0,0,0.6)";
  speedText.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  speedText.top = "-36px";
  ui.addControl(speedText);

  // 踏切アイコン（アシストありのときだけ。判定区間の中で受け付けた入力と、ジャンプの結果を表示）
  const jumpBox = new G.Rectangle();
  jumpBox.width = "260px"; jumpBox.height = "44px";
  jumpBox.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  jumpBox.top = "142px";
  jumpBox.cornerRadius = 8; jumpBox.thickness = 2;
  jumpBox.isVisible = false;
  ui.addControl(jumpBox);
  const jumpText = new G.TextBlock();
  jumpText.color = "white"; jumpText.fontSize = 20;
  jumpBox.addControl(jumpText);
  const JUMP_LABEL = {
    big: { text: "↑ 大ジャンプ", bg: "rgba(208,2,27,0.75)" },
    small: { text: "↓ 小ジャンプ＋加速", bg: "rgba(20,110,220,0.75)" },
    none: { text: "－ 通常のジャンプ", bg: "rgba(40,40,40,0.65)" },
  };

  // デモ走行中の表示
  const demoText = new G.TextBlock();
  demoText.color = "#ffe066"; demoText.fontSize = 18; demoText.height = "30px";
  demoText.outlineWidth = 4; demoText.outlineColor = "rgba(0,0,0,0.6)";
  demoText.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  demoText.top = "110px";
  ui.addControl(demoText);

  // 短いお知らせ
  const toastText = new G.TextBlock();
  toastText.color = "white"; toastText.fontSize = 20; toastText.height = "34px";
  toastText.outlineWidth = 4; toastText.outlineColor = "rgba(0,0,0,0.6)";
  toastText.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  toastText.top = "192px";
  ui.addControl(toastText);
  const toast = (msg) => { toastText.text = msg; state.toastTime = 2.5; };

  // ジャンプの記録（左下）
  const logBox = new G.Rectangle();
  logBox.width = "560px"; logBox.height = "150px";
  logBox.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
  logBox.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  logBox.left = "10px"; logBox.top = "-40px";
  logBox.background = "rgba(20,30,50,0.55)";
  logBox.thickness = 0;
  ui.addControl(logBox);
  const logText = new G.TextBlock();
  logText.color = "white"; logText.fontSize = 13;
  logText.textHorizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
  logText.textVerticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  logText.paddingLeft = "10px"; logText.paddingTop = "6px";
  logBox.addControl(logText);

  // 見えない壁に接触したときの表示
  const wallText = new G.TextBlock();
  wallText.text = "見えない壁"; wallText.color = "#ff6b6b"; wallText.fontSize = 22; wallText.height = "32px";
  wallText.outlineWidth = 4; wallText.outlineColor = "rgba(0,0,0,0.6)";
  wallText.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  wallText.top = "-96px";
  wallText.isVisible = false;
  ui.addControl(wallText);

  // 復帰の暗転と、再開までの表示
  const fadeRect = new G.Rectangle();
  fadeRect.width = "100%"; fadeRect.height = "100%";
  fadeRect.background = "black"; fadeRect.thickness = 0;
  fadeRect.alpha = 0; fadeRect.isHitTestVisible = false;
  ui.addControl(fadeRect);
  const recoverText = new G.TextBlock();
  recoverText.color = "white"; recoverText.fontSize = 30; recoverText.height = "90px";
  recoverText.outlineWidth = 5; recoverText.outlineColor = "rgba(0,0,0,0.7)";
  recoverText.isVisible = false;
  ui.addControl(recoverText);

  // ---- タイムアタックの表示 ----
  const mkText = (size, top, color) => {
    const t = new G.TextBlock();
    t.color = color || "white"; t.fontSize = size; t.height = (size + 14) + "px";
    t.outlineWidth = 4; t.outlineColor = "rgba(0,0,0,0.6)";
    t.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
    t.top = top + "px";
    ui.addControl(t);
    return t;
  };
  const timerText = mkText(40, 4);        // 経過タイム
  const recordText = mkText(15, 56);      // セッションベスト ／ コースレコード
  const splitText = mkText(22, 78);       // 区間タイムの差（速いと青、遅いと赤）
  const countText = new G.TextBlock();    // カウントダウン
  countText.color = "white"; countText.fontSize = 96;
  countText.outlineWidth = 8; countText.outlineColor = "rgba(0,0,0,0.6)";
  ui.addControl(countText);

  // リザルト
  const resultBox = new G.Rectangle();
  resultBox.width = "440px"; resultBox.height = "210px";
  resultBox.background = "rgba(15,25,45,0.85)";
  resultBox.cornerRadius = 10; resultBox.thickness = 2; resultBox.color = "#8fb8ff";
  resultBox.isVisible = false;
  ui.addControl(resultBox);
  const resultText = new G.TextBlock();
  resultText.color = "white"; resultText.fontSize = 18; resultText.lineSpacing = "6px";
  resultText.textWrapping = true;
  resultBox.addControl(resultText);

  const pauseText = new G.TextBlock();
  pauseText.text = "PAUSE"; pauseText.color = "white"; pauseText.fontSize = 48;
  pauseText.outlineWidth = 5; pauseText.outlineColor = "rgba(0,0,0,0.6)";
  pauseText.isVisible = false;
  ui.addControl(pauseText);

  const help = new G.TextBlock();
  help.text = "H・☰ パネル ／ ←→ 曲がる ／ ↓ タック・吸収・パンプ（踏切前: 小ジャンプ） ／ ↑ 伸び上がり（踏切前: 大ジャンプ） ／ ↑＋←→ 横ずらし ／ R 再スタート ／ C カメラ ／ G ゴースト ／ O 俯瞰 ／ P・Esc 一時停止 ／ M デモ ／ N 次のギャップへ ／ T 再生速度 ／ V リプレイ\n（フリー）俯瞰カメラか一時停止中にコースをクリックすると、その地点から開始";
  help.color = "white"; help.fontSize = 13; help.height = "42px";
  help.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  help.top = "-8px";
  ui.addControl(help);

  // ---- レースの表示 ----
  // コース全体の進み具合のバー（4人の位置を色付きの点で表示）
  const progBar = new G.Rectangle();
  progBar.width = "420px"; progBar.height = "10px";
  progBar.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  progBar.top = "-110px";
  progBar.background = "rgba(255,255,255,0.35)"; progBar.thickness = 0; progBar.cornerRadius = 5;
  progBar.isVisible = false;
  ui.addControl(progBar);
  const progDots = ["#d0021b", ...CONFIG.com.colors].map((col) => {
    const d = new G.Ellipse();
    d.width = "16px"; d.height = "16px"; d.background = col; d.color = "white"; d.thickness = 2;
    d.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
    d.top = "-107px";
    d.isVisible = false;
    ui.addControl(d);
    return d;
  });
  // スリップストリームの表示
  const slipText = new G.TextBlock();
  slipText.color = "#7fe3ff"; slipText.fontSize = 18; slipText.height = "28px";
  slipText.outlineWidth = 4; slipText.outlineColor = "rgba(0,0,0,0.6)";
  slipText.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  slipText.top = "-128px";
  ui.addControl(slipText);

  // ---- リプレイの表示（再生中だけ表示）----
  const replayLayer = new G.Rectangle();
  replayLayer.width = "100%"; replayLayer.height = "100%"; replayLayer.thickness = 0;
  replayLayer.isVisible = false;
  ui.addControl(replayLayer);
  const mkLine = (w, h) => { const r = new G.Rectangle(); r.width = w; r.height = h; r.background = "rgba(255,255,255,0.8)"; r.thickness = 0; replayLayer.addControl(r); };
  mkLine("2px", "100%"); mkLine("100%", "2px"); // 画面の区切り
  const quadLabels = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([qx, qy]) => {
    const t = new G.TextBlock();
    t.color = "white"; t.fontSize = 16; t.height = "26px"; t.width = "48%";
    t.outlineWidth = 3; t.outlineColor = "rgba(0,0,0,0.7)";
    t.textHorizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
    t.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
    t.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
    t.left = qx ? "51%" : "1%"; t.top = qy ? "51%" : "1%";
    replayLayer.addControl(t);
    return t;
  });
  const replayStatus = new G.TextBlock();
  replayStatus.color = "#ffe066"; replayStatus.fontSize = 20; replayStatus.height = "30px";
  replayStatus.outlineWidth = 4; replayStatus.outlineColor = "rgba(0,0,0,0.7)";
  replayStatus.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  replayStatus.top = "-30px";
  replayLayer.addControl(replayStatus);
  const replayHelp = new G.TextBlock();
  replayHelp.text = "P 一時停止 ／ T 2倍速 ／ ←→ 右下の相手を切り替え ／ V・R リプレイを終えて次の走行へ";
  replayHelp.color = "white"; replayHelp.fontSize = 14; replayHelp.height = "24px";
  replayHelp.outlineWidth = 3; replayHelp.outlineColor = "rgba(0,0,0,0.7)";
  replayHelp.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_BOTTOM;
  replayHelp.top = "-6px";
  replayLayer.addControl(replayHelp);

  // ボタン以外の表示はクリックを素通りさせる（透明な文字欄が左上のボタンに重なって押せなくなるのを防ぐ）
  const passThrough = (c) => { c.isHitTestVisible = false; if (c.children) c.children.forEach(passThrough); };
  ui.rootContainer.children.forEach((c) => { if (c !== panel) passThrough(c); });

  // タッチ操作の部品（タッチできる端末でだけ表示。最初にタッチされたときにも表示する）
  // 左上の ☰ ボタン: パネルの表示・非表示（H キーでも切り替え）
  const btnMenu = G.Button.CreateSimpleButton("btnMenu", "☰");
  btnMenu.width = "44px"; btnMenu.height = "40px";
  btnMenu.horizontalAlignment = G.Control.HORIZONTAL_ALIGNMENT_LEFT;
  btnMenu.verticalAlignment = G.Control.VERTICAL_ALIGNMENT_TOP;
  btnMenu.left = "10px"; btnMenu.top = "10px";
  btnMenu.color = "white"; btnMenu.fontSize = 22; btnMenu.cornerRadius = 6; btnMenu.thickness = 1;
  btnMenu.background = "rgba(20,30,50,0.7)";
  btnMenu.isPointerBlocker = true;
  btnMenu.onPointerUpObservable.add(() => togglePanel());
  ui.addControl(btnMenu);
  function togglePanel() {
    state.panelOn = !state.panelOn;
    RecordStore.saveSetting("panel", state.panelOn);
    refreshButtons();
  }

  touch.enabled = state.touchUI;
  touch.build(ui);
  if (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0) touch.show(true);
  scene.onPointerObservable.add((pi) => {
    if (!touch.detected && pi.event && pi.event.pointerType === "touch") touch.show(true);
  });

  // ---- 表示の更新 ----
  function refreshButtons() {
    diffKeys.forEach((k) => {
      diffButtons[k].background = k === state.diffKey ? "rgba(40,120,220,0.95)" : "rgba(60,80,120,0.85)";
    });
    setText(btnOff, "コース外の雪面: " + (state.showOff ? "表示" : "非表示"));
    setText(btnWire, "ワイヤーフレーム: " + (state.wire ? "ON" : "OFF"));
    setText(btnCP, "チェックポイント: " + (state.showCP ? "表示" : "非表示"));
    setText(btnUnsafe, "開始不可区間: " + (state.showUnsafe ? "表示" : "非表示"));
    setText(btnAssist, "アシスト: " + (state.assist ? "あり（見えない壁）" : "なし（外れたら復帰）"));
    setText(btnCam, "カメラ: " + chase.modeName + "（C）");
    setText(btnOverview, "俯瞰カメラ: " + (state.overview ? "ON" : "OFF") + "（O）");
    setText(btnTouchUI, "タッチ操作の表示: " + (state.touchUI ? "ON" : "OFF") + (touch.detected ? "" : "（タッチ端末のみ）"));
    panel.isVisible = state.panelOn;
    setText(btnMenu, state.panelOn ? "✕" : "☰");
    setText(btnDemo, "デモ: " + DEMO_STRATEGIES[state.demoIdx].label.replace(/（.*）/, "") + "（M）");
    setText(btnSpeed, "再生速度: " + state.timeScale + " 倍（T）");
    setText(btnCategory, "カテゴリ: " + CATEGORY_LABEL[state.category]);
    btnCategory.background = { free: "rgba(40,140,90,0.95)", ta: "rgba(200,120,20,0.95)", race: "rgba(170,40,160,0.95)" }[state.category];
    setText(btnGhost, "ゴースト: " + (state.ghostOn ? "ON" : "OFF") + "（G）");
    setText(btnComLevel, "COM の強さ: " + CONFIG.com.levels[state.comLevel].label);
    setText(btnType, "コースタイプ: " + CONFIG.courseTypes[state.typeKey].label);
    setText(btnClear, state.clearArmed > 0 ? "もう一度押すと消去します" : "このコースの記録を消去");
    btnClear.background = state.clearArmed > 0 ? "rgba(190,40,40,0.95)" : "rgba(60,80,120,0.85)";
    setText(btnDebug, "確認用の表示 " + (state.showDebug ? "▼" : "▶"));
    debugButtons.forEach((b) => { b.isVisible = state.showDebug; });
    infoBox.isVisible = logBox.isVisible = state.showDebug; // 右上の情報・左下のジャンプの記録
    demoText.text = demoActive() ? "デモ走行中: " + DEMO_STRATEGIES[state.demoIdx].label : "";
  }

  function applyVisibility() {
    if (!built) return;
    built.offMeshes.forEach((m) => m.setEnabled(state.showOff));
    M.course.wireframe = state.wire;
    M.off.wireframe = state.wire;
    built.debugCheckpoints.forEach((m) => m.setEnabled(state.showCP));
    built.debugUnsafe.forEach((m) => m.setEnabled(state.showUnsafe));
    built.assistBands.forEach((m) => m.setEnabled(state.assist));
    rider.assist = state.assist;
    refreshButtons();
  }

  // 低い位置のカメラでは体を消して板だけを見せる
  function updateBodyVisibility() { rider.setBodyVisible(state.overview || !chase.isRiderView); }

  // 踏切アイコンの更新（毎フレーム）
  function updateJumpHUD() {
    let label = null;
    const w = rider.win;
    if (state.assist) {
      if (w && !w.done && rider.grounded && rider.s <= w.lip.s) label = JUMP_LABEL[w.judge];
      else if (rider.lastJump && state.simTime - rider.lastJump.time < CONFIG.jump.resultShowTime) label = JUMP_LABEL[rider.lastJump.type];
    }
    jumpBox.isVisible = !!label;
    if (label) { jumpText.text = label.text; jumpBox.background = label.bg; jumpBox.color = "white"; }
  }

  let infoTimer = 0;
  function updateInfo() {
    if (!course) return;
    const D = CONFIG.difficulty[course.diffKey];
    const ck = course.check;
    const w2 = course.width(rider.s) / 2;
    const where = Math.abs(rider.t) <= w2 ? "コース内" : Math.abs(rider.t) <= w2 + CONFIG.course.deepSnowStart ? "コースの端" : "深雪";
    const postureName = rider.posture < -0.5 ? "低い（タック）" : rider.posture > 0.5 ? "高い（伸び上がり）" : "普通";
    const lines = [
      `コースID: ${course.id}`,
      `コース: ${D.label} ／ タイプ: ${CONFIG.courseTypes[course.typeKey].label}  幅: ${D.width} m  全長: ${course.length.toFixed(0)} m`,
      `重なり: 局所 ${ck.localOk ? "OK" : "NG"} ／ 離れた区間 ${ck.overlapOk ? "OK" : "NG"}（試行 ${course.attempts}）`,
      ``,
      `s = ${rider.s.toFixed(1)} m / ゴール ${course.finishS.toFixed(0)} m`,
      `t = ${rider.t.toFixed(2)} m （${where}）`,
      `速さ: ${(rider.speed * 3.6).toFixed(1)} km/h  （最高 ${(state.maxSpeed * 3.6).toFixed(0)} km/h）`,
      `姿勢: ${postureName}  横ずらし: ${(rider.skid * 100).toFixed(0)}%`,
      `状態: ${rider.grounded ? "接地" : "空中 " + rider.airTime.toFixed(2) + " s"}${rider.pumping ? "  パンプ中" : ""}`,
      `前回のジャンプ: ${rider.lastJump ? JUMP_LABEL[rider.lastJump.type].text : "-"}`,
      `前回の着地: ${rider.lastLanding ? "滞空 " + rider.lastLanding.airTime.toFixed(2) + " s ／ 衝撃 " + rider.lastLanding.impact.toFixed(1) + " m/s ／ 減速 " + (rider.lastLanding.loss * 100).toFixed(0) + "%" : "-"}`,
      `コースの外: ${rider.offTime.toFixed(1)} s ／ 復帰した回数: ${rider.recoverCount}`,
      `基準タイム: ${course.baseTime ? course.baseTime.toFixed(1) + " s" : "-"} ／ 棒立ち: ${course.casualTime ? course.casualTime.toFixed(1) + " s" : "-"}`,
      `この地点の参考速度: ${course.vRefAt ? (course.vRefAt(rider.s) * 3.6).toFixed(0) + " km/h" : "-"}`,
      `経過時間（確認用）: ${state.simTime.toFixed(1)} s`,
      ``,
      `カテゴリ: ${isTA() ? "タイムアタック" : isRace() ? "レース" : "フリー（タイムは計らない）"} ／ アシスト: ${state.assist ? "あり" : "なし"}`,
      `記録: セッションベスト ${formatTime(ta.sb ? ta.sb.time : null)} ／ コースレコード ${formatTime(ta.cr ? ta.cr.time : null)}`,
    ];
    if (isRace() && race.fits) {
      lines.push(`COM の強さ: ${CONFIG.com.levels[race.level].label} ／ 基準: ${race.ref.src} ${formatTime(race.ref.time)}`);
      race.fits.forEach((f, i) => lines.push(`  ${CONFIG.com.names[i]}: 目標 ${formatTime(f.target)} ／ 一人走行 ${formatTime(f.soloTime)} ／ skill ${f.skill.toFixed(2)} ／ 空気抵抗 ×${f.dragScale.toFixed(2)}`));
    }
    if (state.overview && state.pick) {
      lines.push(``, `マウス位置: s=${state.pick.s.toFixed(1)}  t=${state.pick.t.toFixed(2)}  h=${state.pick.h.toFixed(2)}`);
      if (!isTA() && !isRace()) lines.push(`  クリックで、この地点（参考速度 ${(course.vRefAt(state.pick.s) * 3.6).toFixed(0)} km/h）から開始`);
    }
    info.text = lines.join("\n");
    speedText.text = `${(rider.speed * 3.6).toFixed(0)} km/h`;
  }

  // ---- 開始・作り直し ----
  function restart() {
    rider.reset(course, course.gateS + CONFIG.rider.startOffset, 0);
    state.simTime = 0; state.acc = 0; state.maxSpeed = 0;
    input.resetTimes();
    demo.reset();
    jumpLog.clear();
    ta.reset(course, state.assist); // フリーでも記録の表示用に読み込む
    setupGhost();
    resultBox.isVisible = false;
    if (isRace()) race.setup(course, rider, state.assist, state.comLevel); // 自分もスタートゲートのレーンに置き直す
    else { race.phase = "idle"; race.setVisible(false); }
    chase.update(0, rider, true);
    startRecording();
  }

  // ---- リプレイ ----
  function startRecording() {
    const riders = isRace() ? [rider, ...race.coms] : [rider];
    const names = isRace() ? ["あなた", ...CONFIG.com.names] : ["あなた"];
    recorder.start(course, riders, names);
  }

  let hudSaved = null;
  function startReplay() {
    if (replay.active) return;
    if (!recorder.hasData) { toast("リプレイできる走りがまだありません"); return; }
    recorder.active = false; // 記録を止める
    const data = recorder.data;
    // 右下で見る相手: レースは COM、タイムアタックはゴースト、それ以外は基準タイムのデモ走行
    let rivals = [];
    if (isRace()) {
      rivals = race.coms.map((r, i) => ({ rider: r, samples: data.tracks[i + 1], label: CONFIG.com.names[i] + " の視点" }));
    } else if (isTA() && ghost.samples) {
      rivals = [{ rider: ghost.rider, samples: ghost.samples, label: "ゴーストの視点" }];
    } else if (course.refSamples) {
      demoGhost.setData(course.refSamples, course);
      const k = course.refS.findIndex((s) => s >= data.startS); // クリックで途中から始めた走りに合わせる
      rivals = [{ rider: demoGhost.rider, samples: course.refSamples, offset: Math.max(0, k) * data.interval, label: "デモ走行（判断あり）の視点" }];
    }
    if (state.overview) { arcCam.detachControl(); state.overview = false; }
    state.paused = false; pauseText.isVisible = false;
    // ほかの表示を隠し、リプレイの表示だけにする
    hudSaved = ui.rootContainer.children.filter((c) => c !== replayLayer && !touch.elements.includes(c)).map((c) => [c, c.isVisible]);
    touch.setMode("replay");
    hudSaved.forEach(([c]) => { c.isVisible = false; });
    replayLayer.isVisible = true;
    rider.setBodyVisible(true); // 体を消すのは「低い位置」の画面だけ（レイヤーマスクで分ける）
    // 画面を 2×2 に分ける（GUI は専用のカメラで画面全体に描く）
    ui.layer.layerMask = CONFIG.replay.guiMask;
    scene.activeCameras = replay.cameras;
    scene.cameraToUseForPointers = replay.camGui;
    replay.start(data, { rider, samples: data.tracks[0] }, rivals);
  }

  function stopReplay() {
    if (!replay.active) return;
    replay.active = false;
    touch.setMode("play");
    scene.activeCameras = [];
    scene.activeCamera = chase.cam;
    scene.cameraToUseForPointers = null;
    ui.layer.layerMask = 0x0FFFFFFF;
    replayLayer.isVisible = false;
    if (hudSaved) hudSaved.forEach(([c, v]) => { c.isVisible = v; });
    demoGhost.setData(null, course);
    restart();
    updateBodyVisibility();
    refreshButtons();
  }

  function updateReplayHUD() {
    const rv = replay.rival;
    const labels = ["標準", "定点カメラ", "低い位置", rv ? rv.label : "相手なし（プレイヤー）"];
    quadLabels.forEach((t, i) => { t.text = labels[i] + (i === 3 && replay.rivals.length > 1 ? "（←→ で切り替え）" : ""); });
    const sl = replay.slow;
    let st = `REPLAY  ${formatTime(replay.time)} / ${formatTime(replay.duration)}`;
    if (replay.inSlow) st += `   スロー ×${CONFIG.replay.slowRate}（最大の大ジャンプ ${sl.dist.toFixed(1)} m）`;
    else if (!sl) st += "   （大ジャンプなし。スローなし）";
    if (replay.fast) st += "   ×2";
    if (replay.paused) st += "   一時停止";
    replayStatus.text = st;
  }

  // ---- ゴースト・記録 ----
  function setupGhost() {
    const use = isTA() && state.ghostOn && ta.cr && ta.cr.ghost;
    ghost.setData(use ? ta.cr.ghost : null, course);
  }
  function toggleGhost() {
    state.ghostOn = !state.ghostOn;
    RecordStore.saveSetting("ghost", state.ghostOn);
    if (isTA() && ta.phase !== "run") setupGhost();       // 走行中の切り替えは次の走りから
    else if (!state.ghostOn) ghost.setData(null, course);  // OFF はすぐに消す
    refreshButtons();
  }
  function clearRecords() {
    if (state.clearArmed <= 0) { state.clearArmed = 3; refreshButtons(); return; }
    RecordStore.remove(course.id, state.assist);
    state.clearArmed = 0;
    toast("このコース（アシスト" + (state.assist ? "あり" : "なし") + "）の記録を消去しました");
    restart();
    refreshButtons();
  }

  function showResult() {
    const r = ta.result;
    const lines = [`ゴール！  ${formatTime(r.time)}`];
    if (course.baseTime) lines.push(`基準タイム ${formatTime(course.baseTime)} との差  ${formatDiff(r.time - course.baseTime)}`);
    if (r.reason) lines.push(r.reason);
    else {
      if (r.newCR) lines.push(r.saved ? "コースレコード更新！（保存しました）" : "コースレコード更新！（保存できませんでした）");
      else if (r.newSB) lines.push("セッションベスト更新！");
      lines.push(`セッションベスト ${formatTime(ta.sb && ta.sb.time)} ／ コースレコード ${formatTime(ta.cr && ta.cr.time)}`);
    }
    lines.push("", "R: もう一度 ／ V: リプレイ");
    resultText.text = lines.join("\n");
    resultBox.isVisible = true;
    recorder.finishSoon();
  }

  function showRaceResult() {
    const lines = ["レース結果"];
    race.result.forEach((r, i) => {
      const t = r.finishTime !== null ? formatTime(r.finishTime) : "ゴールせず";
      const me = r === rider ? "  ◀" : "";
      lines.push(`${i + 1}位  ${race.nameOf(r)}  ${t}${me}`);
    });
    lines.push("", "R: もう一度 ／ V: リプレイ");
    resultText.text = lines.join("\n");
    resultBox.isVisible = true;
    recorder.finishSoon();
  }

  // レースの表示の更新（毎フレーム）
  function updateRaceHUD() {
    const on = isRace();
    progBar.isVisible = on;
    progDots.forEach((d) => { d.isVisible = on; });
    slipText.text = rider.slip > 0.01 ? `スリップストリーム  空気抵抗 −${(rider.slip * 100).toFixed(0)}%` : "";
    if (!on) return;
    timerText.isVisible = recordText.isVisible = true;
    const myTime = rider.finishTime !== null ? rider.finishTime : race.phase === "countdown" ? 0 : race.time;
    timerText.text = formatTime(myTime);
    timerText.color = rider.finishTime !== null ? "#ffe066" : "white";
    const rank = race.ranking().indexOf(rider) + 1;
    recordText.text = `順位  ${rank} / ${race.riders.length}`;
    splitText.text = "";
    if (race.phase === "countdown") countText.text = String(Math.ceil(race.countdown));
    else if (race.phase === "run" && race.time < CONFIG.timeAttack.goShowTime) countText.text = "GO!";
    else countText.text = "";
    // 進み具合のバー（バーの左端 = スタート、右端 = ゴール）
    const barW = 420;
    race.riders.forEach((r, i) => {
      const f = clamp((r.s - course.gateS) / (course.finishS - course.gateS), 0, 1);
      progDots[i].left = `${(-barW / 2 + f * barW).toFixed(0)}px`; // 中央からの距離
    });
  }

  // タイムアタックの表示の更新（毎フレーム）
  function updateTAHUD() {
    if (isRace()) return;
    const on = isTA();
    timerText.isVisible = recordText.isVisible = on;
    if (!on) { splitText.text = ""; countText.text = ""; return; }
    timerText.text = formatTime(ta.phase === "countdown" ? 0 : ta.result ? ta.result.time : ta.time);
    timerText.color = ta.phase === "finished" ? "#ffe066" : "white";
    recordText.text = `セッションベスト ${formatTime(ta.sb && ta.sb.time)} ／ コースレコード ${formatTime(ta.cr && ta.cr.time)}`;
    const ls = ta.lastSplit;
    if (ls && ta.time - ls.at < CONFIG.timeAttack.splitShowTime && ta.phase === "run") {
      splitText.text = `CP${ls.idx + 1}  ${formatTime(ls.time)}` + (ls.diff !== null ? `  ${formatDiff(ls.diff)}` : "");
      splitText.color = ls.diff === null ? "white" : ls.diff < 0 ? "#4da3ff" : "#ff5c5c";
    } else splitText.text = "";
    if (ta.phase === "countdown") countText.text = String(Math.ceil(ta.countdown));
    else if (ta.phase === "run" && ta.time < CONFIG.timeAttack.goShowTime) countText.text = "GO!";
    else countText.text = "";
  }

  // ---- デモ走行 ----
  function setDemo(idx) {
    state.demoIdx = idx;
    if (demoActive()) demo.strategy = DEMO_STRATEGIES[idx].key;
    demo.reset();
    refreshButtons();
  }
  function cycleDemo() { setDemo((state.demoIdx + 1) % DEMO_STRATEGIES.length); }
  function cycleTimeScale() {
    state.timeScale = TIME_SCALES[(TIME_SCALES.indexOf(state.timeScale) + 1) % TIME_SCALES.length];
    refreshButtons();
  }

  // 次のギャップの手前 35m まで、同じ物理で早送りする（描画はしない）
  function fastForwardToNextGap() {
    if (isTA() || isRace()) { toast("タイムアタック・レースでは早送りできません（フリーで使ってください）"); return; }
    if (!demoActive()) setDemo(DEMO_STRATEGIES.findIndex((d) => d.key === "natural"));
    const findNext = () => course.lips.find((l) => course.parts[l.part].type === "kickerGap" && l.s - 35 > rider.s + 1);
    let target = findNext();
    if (!target) {
      if (!course.lips.some((l) => course.parts[l.part].type === "kickerGap")) { toast("このコースにはギャップがありません（ミディアム・ロングにあります）"); return; }
      restart(); // この先にないときは最初から
      target = findNext();
    }
    const dt = CONFIG.sim.dt;
    let guard = 0;
    while (rider.s < target.s - 35 && guard < 120 / dt) {
      rider.step(dt, demo.read(rider, state.simTime), state.simTime);
      jumpLog.update(rider);
      state.simTime += dt;
      state.maxSpeed = Math.max(state.maxSpeed, rider.speed);
      guard++;
    }
    state.acc = 0;
    rider.updateVisual(0);
    chase.update(0, rider, true);
    toast(`ギャップ ${course.parts[target.part].gap.toFixed(1)}m の手前 35m（${(rider.speed * 3.6).toFixed(0)} km/h）`);
  }

  function rebuild() {
    if (built) built.root.dispose(false, false);
    course = buildCourse(state.diffKey, state.typeKey, state.seed);
    state.seed = course.seed; // 生成し直した場合は実際のシードに合わせる
    computeReference(course);  // 参考速度と基準タイム
    built = buildCourseScene(course, scene, M);
    arcCam.target = built.center.clone();
    arcCam.radius = built.extent * 1.1;
    state.pick = null;
    restart();
    applyVisibility();
    updateInfo();
  }

  // ---- カメラの切り替え ----
  function toggleOverview() {
    state.overview = !state.overview;
    if (state.overview) {
      scene.activeCamera = arcCam;
      arcCam.attachControl(canvas, true);
    } else {
      arcCam.detachControl();
      scene.activeCamera = chase.cam;
    }
    updateBodyVisibility();
    refreshButtons();
  }

  function togglePause() {
    state.paused = !state.paused;
    pauseText.isVisible = state.paused;
    if (state.paused && !isTA() && !isRace()) toast("コースをクリックすると、その地点から開始できます");
  }

  // ---- クリックした地点から開始（フリーのみ。仕様書 7.1）----
  function clickStart(s) {
    if (isTA() || isRace()) { toast("クリックで開始できるのはフリーだけです"); return; }
    rider.startAt(clamp(s, course.gateS + CONFIG.rider.startOffset, course.finishS - 5));
    jumpLog.clear();
    demo.reset();
    state.maxSpeed = 0;
    if (state.overview) toggleOverview();
    if (state.paused) togglePause();
    chase.pos = null;
    chase.update(0, rider, true);
    startRecording(); // リプレイはここから
    toast(`s = ${rider.s.toFixed(0)} m から開始（${(rider.speed * 3.6).toFixed(0)} km/h）`);
  }

  // ---- メインループ（固定時間刻み）----
  scene.onBeforeRenderObservable.add(() => {
    if (!course) return;
    const frameDt = Math.min(0.1, engine.getDeltaTime() / 1000);

    // ---- リプレイ中 ----
    if (replay.active) {
      for (const ev of input.takeEvents()) {
        if (ev === "replay" || ev === "restart") stopReplay();
        else if (ev === "pause") replay.paused = !replay.paused;
        else if (ev === "timeScale") replay.fast = !replay.fast;
        else if (ev === "left") replay.cycleRival(-1);
        else if (ev === "right") replay.cycleRival(1);
      }
      if (replay.active) { replay.update(frameDt); updateReplayHUD(); }
      return;
    }

    for (const ev of input.takeEvents()) {
      if (ev === "restart") restart();
      else if (ev === "replay") startReplay();
      else if (ev === "panel") togglePanel();
      else if (ev === "camera") { if (!state.overview) chase.nextMode(); updateBodyVisibility(); refreshButtons(); }
      else if (ev === "overview") toggleOverview();
      else if (ev === "pause") togglePause();
      else if (ev === "demo") cycleDemo();
      else if (ev === "nextGap") fastForwardToNextGap();
      else if (ev === "timeScale") cycleTimeScale();
      else if (ev === "ghost") toggleGhost();
    }
    if (state.clearArmed > 0) { state.clearArmed -= frameDt; if (state.clearArmed <= 0) refreshButtons(); }

    if (!state.paused) {
      const dt = CONFIG.sim.dt;
      // タイムアタックのカウントダウン中はライダーを止めておく（カウントダウンは実時間で進む）
      const frozen = (isTA() && ta.phase === "countdown") || (isRace() && race.phase === "countdown");
      if (frozen) { if (isRace()) race.tickCountdown(frameDt); else ta.tickCountdown(frameDt); state.acc = 0; }
      else state.acc += frameDt * state.timeScale;
      let steps = 0;
      while (state.acc >= dt && steps < CONFIG.sim.maxSubSteps) {
        const inp = demoActive() ? demo.read(rider, state.simTime) : input.read();
        const sPrev = rider.s, stepSimTime = state.simTime;
        if (isRace()) {
          const wasRun = race.phase === "run";
          race.step(dt, inp, state.simTime); // 4人の物理・押し合い・スリップストリーム・順位
          if (wasRun && race.phase === "finished") { state.finishSim = state.simTime; showRaceResult(); }
        } else {
          rider.slip = 0;
          rider.step(dt, inp, state.simTime);
        }
        jumpLog.update(rider);
        if (isTA()) {
          if (ta.phase === "run") {
            if (demoActive()) ta.flags.demo = true;
            if (state.timeScale !== 1) ta.flags.slowmo = true;
          }
          const wasRun = ta.phase === "run";
          ta.afterStep(rider, dt, sPrev);
          if (wasRun && ta.phase === "finished") { state.finishSim = state.simTime; showResult(); }
        }
        recorder.step(dt, stepSimTime);
        state.simTime += dt;
        state.acc -= dt;
        steps++;
      }
      if (steps >= CONFIG.sim.maxSubSteps) state.acc = 0; // 処理落ち時は追いつこうとしない
      state.maxSpeed = Math.max(state.maxSpeed, rider.speed);
      rider.updateVisual(frameDt);
      if (isRace()) race.updateVisual(frameDt);
      if (isTA()) {
        // ゴール後もゴーストはそのまま走らせる
        const gt = ta.phase === "countdown" ? 0 : ta.phase === "run" ? ta.time : ta.result.time + (state.simTime - state.finishSim);
        ghost.update(gt, frameDt);
      }
      // デモ走行はゴールの先まで行ったら最初から繰り返す
      if (demoActive() && rider.s > course.finishS + 15 && (!isRace() || (race.phase === "finished" && state.simTime - state.finishSim > 4))) restart();
    }
    if (!state.overview) chase.update(frameDt, rider, false);
    updateJumpHUD();
    updateTAHUD();
    updateRaceHUD();
    wallText.isVisible = state.simTime - rider.lastWallHit < 0.6;
    fadeRect.alpha = rider.recoverFade;
    recoverText.isVisible = !!rider.recover;
    if (rider.recover) recoverText.text = `コースアウト\n再開まで ${rider.penaltyLeft.toFixed(1)} 秒`;
    logText.text = "ジャンプの記録（新しい順）\n" + (jumpLog.items.length ? jumpLog.items.join("\n") : "（まだありません）");
    if (state.toastTime > 0) { state.toastTime -= frameDt; if (state.toastTime <= 0) toastText.text = ""; }

    infoTimer -= frameDt;
    if (infoTimer <= 0) { infoTimer = 0.1; updateInfo(); }
  });

  // ---- コースのクリック（俯瞰カメラか一時停止中）----
  //   カメラを回すドラッグと区別するため、押した位置からほとんど動かさずに離したときだけクリックとみなす
  let downX = 0, downY = 0;
  const pickGround = () => scene.pick(scene.pointerX, scene.pointerY, (m) => m.metadata && m.metadata.ground && m.isEnabled());
  scene.onPointerObservable.add((pi) => {
    if (!course) return;
    if (pi.type === BABYLON.PointerEventTypes.POINTERDOWN) { downX = scene.pointerX; downY = scene.pointerY; return; }
    if (pi.type !== BABYLON.PointerEventTypes.POINTERUP) return;
    if (!(state.overview || state.paused)) return;
    if (pi.event && pi.event.button !== undefined && pi.event.button !== 0) return; // 左クリックのみ
    if (Math.hypot(scene.pointerX - downX, scene.pointerY - downY) > 6) return;
    const hit = pickGround();
    if (hit && hit.hit) clickStart(course.worldToST(hit.pickedPoint.x, hit.pickedPoint.z).s);
  });

  // ---- 俯瞰カメラでのマウス位置の (s, t) 表示 ----
  let lastPickTime = 0;
  scene.onPointerObservable.add((pi) => {
    if (pi.type !== BABYLON.PointerEventTypes.POINTERMOVE || !course || !state.overview) return;
    const now = performance.now();
    if (now - lastPickTime < 80) return;
    lastPickTime = now;
    const hit = scene.pick(scene.pointerX, scene.pointerY, (m) => m.metadata && m.metadata.ground && m.isEnabled());
    if (hit && hit.hit) {
      const st = course.worldToST(hit.pickedPoint.x, hit.pickedPoint.z);
      state.pick = { s: st.s, t: st.t, h: course.height(st.s, st.t) };
    } else {
      state.pick = null;
    }
  });

  rebuild();
  return scene;
};
