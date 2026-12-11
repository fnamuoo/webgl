// 179.地球儀セレクトゲーム

/*
 * 地球儀セレクトゲーム - Babylon.js 9 Playground サンプル(JavaScript)
 * 仕様書: globe-game-rules.md(v1.0)
 *
 * 使い方: https://playground.babylonjs.com/ の JavaScript モードに全文を貼り付けて Run。
 * 外部データ: Natural Earth 1:50m Admin 0 Countries(GeoJSON)を GitHub / jsDelivr から取得します(約3MB)。
 *
 * 仕様書との主な差分(サンプルとしての簡略化):
 *  - 国メッシュは「ポリゴンの三角形分割」ではなく、国ポリゴンを等距円筒図法のテクスチャへ描画して球に貼る方式
 *    (見た目は同等。選択判定は緯度経度の点in多角形で行う=仕様4.4節どおり)
 *  - データは 1:50m(仕様書は 1:10m 簡略化版を推奨)。国エンティティ数は仕様どおり198
 *  - 国名の日本語表示は Natural Earth の NAME_JA に一部上書き(外務省表記相当)を適用
 *  - ランキングは localStorage(利用不可環境では保存されません)
 */

/* ===================================================================== */
/* ===== PURE-BEGIN : Babylon.js に依存しないデータ処理・判定ロジック ===== */
/* ===================================================================== */

const GG_C = {
  PENALTY_SEC: 5,
  COUNTDOWN_SEC: 3,
  WRONG_FLASH_MS: 1500,
  CORRECT_POP_MS: 2000,
  CLICK_DRAG_THRESHOLD_PX: 6,
  CITY_PICK_RADIUS_PX: 14,
  COUNTRY_PICK_TOLERANCE_PX: 8,
  TIME_LIMIT_SEC: 3600,
  FOCUS_ANIM_MS: 800,
  CAM_MIN: 1.25,
  CAM_MAX: 6.0,
  CAM_INIT: 3.2,
  LABEL_CITY_DIST: 2.6,
  LABEL_BACKFACE_COS: 0.15,
  LABEL_REFRESH_MS: 100,
  RANKING_MAX: 10,
  INIT_LAT: 35,
  INIT_LON: 140
};

const GG_GEO_URLS = [
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson",
  "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@master/geojson/ne_50m_admin_0_countries.geojson"
];

const D2R = Math.PI / 180;

/* 国エンティティの日本語名上書き(仕様3.1: 外務省表記を基本)と読み(五十音順ソート用) */
const GG_JA_OVERRIDE = {
  USA: "アメリカ", KOR: "韓国", PRK: "北朝鮮", CHN: "中国", TWN: "台湾", THA: "タイ",
  ZAF: "南アフリカ", MNG: "モンゴル", MLI: "マリ", KOS: "コソボ", CAF: "中央アフリカ"
};
const GG_READING = {
  JPN: "ニホン", CHN: "チュウゴク", KOR: "カンコク", PRK: "キタチョウセン", TWN: "タイワン",
  SAH: "ニシサハラ", GNQ: "セキドウギニア", ZAF: "ミナミアフリカ", SDS: "ミナミスーダン",
  TLS: "ヒガシティモール", MKD: "キタマケドニア", CAF: "チュウオウアフリカ"
};
/* 仕様3.1の統合ルール(Natural Earth の ADM0_A3 で指定) */
const GG_KEEP_SEPARATE = new Set(["PSX"]);              // パレスチナは独立(NEでは SOVEREIGNT=Israel)
const GG_MERGE_TO = { SOL: "SOM", CYN: "CYP" };         // ソマリランド→ソマリア、北キプロス→キプロス
const GG_DECOR = new Set(["ATA"]);                       // 南極大陸は描画のみ

/* 付録A 都市データ: [ID, 英語名, 日本語表示名, 読み(括弧内), 所属国・地域, 国エンティティID, 緯度, 経度, group] */
const GG_CITY_ROWS = [
  ["T01","London","ロンドン","","イギリス","GBR",51.51,-0.13,"target"],
  ["T02","Tokyo","東京","トウキョウ","日本","JPN",35.68,139.69,"target"],
  ["T03","New York City","ニューヨーク市","","アメリカ","USA",40.71,-74.01,"target"],
  ["T04","Paris","パリ","","フランス","FRA",48.86,2.35,"target"],
  ["T05","Singapore","シンガポール","","シンガポール","SGP",1.35,103.82,"target"],
  ["T06","Seoul","ソウル","","韓国","KOR",37.57,126.98,"target"],
  ["T07","Amsterdam","アムステルダム","","オランダ","NLD",52.37,4.90,"target"],
  ["T08","Shanghai","上海","シャンハイ","中国","CHN",31.23,121.47,"target"],
  ["T09","Dubai","ドバイ","","アラブ首長国連邦","ARE",25.20,55.27,"target"],
  ["T10","Berlin","ベルリン","","ドイツ","DEU",52.52,13.40,"target"],
  ["T11","Copenhagen","コペンハーゲン","","デンマーク","DNK",55.68,12.57,"target"],
  ["T12","Beijing","北京","ペキン","中国","CHN",39.90,116.41,"target"],
  ["T13","Melbourne","メルボルン","","オーストラリア","AUS",-37.81,144.96,"target"],
  ["T14","Madrid","マドリード","","スペイン","ESP",40.42,-3.70,"target"],
  ["T15","Sydney","シドニー","","オーストラリア","AUS",-33.87,151.21,"target"],
  ["T16","Vienna","ウィーン","","オーストリア","AUT",48.21,16.37,"target"],
  ["T17","Stockholm","ストックホルム","","スウェーデン","SWE",59.33,18.07,"target"],
  ["T18","Osaka","大阪","オオサカ","日本","JPN",34.69,135.50,"target"],
  ["T19","Frankfurt am Main","フランクフルト","","ドイツ","DEU",50.11,8.68,"target"],
  ["T20","San Francisco","サンフランシスコ","","アメリカ","USA",37.77,-122.42,"target"],
  ["T21","Zurich","チューリッヒ","","スイス","CHE",47.38,8.54,"target"],
  ["T22","Hong Kong","香港","ホンコン","中国","CHN",22.32,114.17,"target"],
  ["T23","Barcelona","バルセロナ","","スペイン","ESP",41.39,2.17,"target"],
  ["T24","Taipei","台北","タイペイ","台湾","TWN",25.03,121.57,"target"],
  ["T25","Los Angeles","ロサンゼルス","","アメリカ","USA",34.05,-118.24,"target"],
  ["T26","Toronto","トロント","","カナダ","CAN",43.65,-79.38,"target"],
  ["T27","Boston","ボストン","","アメリカ","USA",42.36,-71.06,"target"],
  ["T28","Brussels","ブリュッセル","","ベルギー","BEL",50.85,4.35,"target"],
  ["T29","Chicago","シカゴ","","アメリカ","USA",41.88,-87.63,"target"],
  ["T30","Dublin","ダブリン","","アイルランド","IRL",53.35,-6.26,"target"],
  ["T31","Istanbul","イスタンブール","","トルコ","TUR",41.01,28.98,"target"],
  ["T32","Milan","ミラノ","","イタリア","ITA",45.46,9.19,"target"],
  ["T33","Helsinki","ヘルシンキ","","フィンランド","FIN",60.17,24.94,"target"],
  ["T34","Geneva","ジュネーブ","","スイス","CHE",46.20,6.14,"target"],
  ["T35","Moscow","モスクワ","","ロシア","RUS",55.76,37.62,"target"],
  ["T36","Vancouver","バンクーバー","","カナダ","CAN",49.28,-123.12,"target"],
  ["T37","Kuala Lumpur","クアラルンプール","","マレーシア","MYS",3.14,101.69,"target"],
  ["T38","Bangkok","バンコク","","タイ","THA",13.76,100.50,"target"],
  ["T39","Washington, D.C.","ワシントンD.C.","","アメリカ","USA",38.91,-77.04,"target"],
  ["T40","Fukuoka","福岡","フクオカ","日本","JPN",33.59,130.40,"target"],
  ["T41","São Paulo","サンパウロ","","ブラジル","BRA",-23.55,-46.63,"target"],
  ["T42","Tel Aviv","テルアビブ","","イスラエル","ISR",32.09,34.78,"target"],
  ["T43","Buenos Aires","ブエノスアイレス","","アルゼンチン","ARG",-34.60,-58.38,"target"],
  ["T44","Mexico City","メキシコシティ","","メキシコ","MEX",19.43,-99.13,"target"],
  ["T45","Jakarta","ジャカルタ","","インドネシア","IDN",-6.21,106.85,"target"],
  ["T46","Cairo","カイロ","","エジプト","EGY",30.04,31.24,"target"],
  ["T47","Mumbai","ムンバイ","","インド","IND",19.08,72.88,"target"],
  ["T48","Johannesburg","ヨハネスブルグ","","南アフリカ","ZAF",-26.20,28.05,"target"],
  ["D01","Perth","パース","","オーストラリア","AUS",-31.95,115.86,"dummy"],
  ["D02","Doha","ドーハ","","カタール","QAT",25.29,51.53,"dummy"],
  ["D03","Kuwait City","クウェート市","","クウェート","KWT",29.38,47.99,"dummy"],
  ["D04","Santiago","サンティアゴ","","チリ","CHL",-33.45,-70.67,"dummy"],
  ["D05","Manchester","マンチェスター","","イギリス","GBR",53.48,-2.24,"dummy"],
  ["D06","Baghdad","バグダッド","","イラク","IRQ",33.31,44.36,"dummy"],
  ["D07","Rome","ローマ","","イタリア","ITA",41.90,12.50,"dummy"],
  ["D08","Hyderabad","ハイデラバード","","インド","IND",17.39,78.49,"dummy"],
  ["D09","Dili","ディリ","","東ティモール","TLS",-8.56,125.57,"dummy"],
  ["D10","Luxor","ルクソール","","エジプト","EGY",25.69,32.64,"dummy"],
  ["D11","Hamburg","ハンブルク","","ドイツ","DEU",53.55,9.99,"dummy"],
  ["D12","Anchorage","アンカレッジ","","アメリカ","USA",61.22,-149.90,"dummy"],
  ["D13","Montreal","モントリオール","","カナダ","CAN",45.50,-73.57,"dummy"],
  ["D14","Calgary","カルガリー","","カナダ","CAN",51.05,-114.07,"dummy"],
  ["D15","Busan","釜山","プサン","韓国","KOR",35.18,129.08,"dummy"],
  ["D16","Ho Chi Minh City","ホーチミン","","ベトナム","VNM",10.82,106.63,"dummy"],
  ["D17","Munich","ミュンヘン","","ドイツ","DEU",48.14,11.58,"dummy"],
  ["D18","Lisbon","リスボン","","ポルトガル","PRT",38.72,-9.14,"dummy"],
  ["D19","Gibraltar","ジブラルタル","","イギリス","GBR",36.14,-5.35,"dummy"],
  ["D20","Oslo","オスロ","","ノルウェー","NOR",59.91,10.75,"dummy"],
  ["D21","Oulu","オウル","","フィンランド","FIN",65.01,25.47,"dummy"],
  ["D22","Hanoi","ハノイ","","ベトナム","VNM",21.03,105.85,"dummy"],
  ["D23","Kaohsiung","高雄","カオシュン","台湾","TWN",22.63,120.30,"dummy"],
  ["D24","Pyongyang","平壌","ピョンヤン","北朝鮮","PRK",39.04,125.76,"dummy"],
  ["D25","Xi'an","西安","シーアン","中国","CHN",34.34,108.94,"dummy"],
  ["D26","Chengdu","成都","チェントゥー","中国","CHN",30.57,104.07,"dummy"],
  ["D27","Prague","プラハ","","チェコ","CZE",50.08,14.44,"dummy"],
  ["D28","Warsaw","ワルシャワ","","ポーランド","POL",52.23,21.01,"dummy"],
  ["D29","Ankara","アンカラ","","トルコ","TUR",39.93,32.86,"dummy"],
  ["D30","Bucharest","ブカレスト","","ルーマニア","ROU",44.43,26.10,"dummy"],
  ["D31","Athens","アテネ","","ギリシャ","GRC",37.98,23.73,"dummy"],
  ["D32","Nagoya","名古屋","ナゴヤ","日本","JPN",35.18,136.91,"dummy"],
  ["D33","Sendai","仙台","センダイ","日本","JPN",38.27,140.87,"dummy"],
  ["D34","Hiroshima","広島","ヒロシマ","日本","JPN",34.39,132.46,"dummy"],
  ["D35","Kagoshima","鹿児島","カゴシマ","日本","JPN",31.60,130.56,"dummy"],
  ["D36","Bordeaux","ボルドー","","フランス","FRA",44.84,-0.58,"dummy"],
  ["D37","Brasília","ブラジリア","","ブラジル","BRA",-15.79,-47.88,"dummy"],
  ["D38","Rotterdam","ロッテルダム","","オランダ","NLD",51.92,4.48,"dummy"],
  ["D39","Saint Petersburg","サンクトペテルブルク","","ロシア","RUS",59.93,30.34,"dummy"],
  ["D40","Manila","マニラ","","フィリピン","PHL",14.60,120.98,"dummy"],
  ["D41","Panama City","パナマシティ","","パナマ","PAN",8.98,-79.52,"dummy"],
  ["D42","Cape Town","ケープタウン","","南アフリカ","ZAF",-33.92,18.42,"dummy"],
  ["D43","Kyiv","キーウ","","ウクライナ","UKR",50.45,30.52,"dummy"],
  ["D44","Seattle","シアトル","","アメリカ","USA",47.61,-122.33,"dummy"],
  ["D45","St. Louis","セントルイス","","アメリカ","USA",38.63,-90.20,"dummy"],
  ["D46","Miami","マイアミ","","アメリカ","USA",25.76,-80.19,"dummy"]
];

/* 付録B 組織の初期データ(基準日 2026-11-08)。リリース前に公式情報で再確認すること */
const GG_ORGS = [
  { id: "G7", nameJa: "G7", members: ["CAN","FRA","DEU","ITA","JPN","GBR","USA"], neutral: [],
    note: "EU は国ではないため対象外" },
  { id: "G20", nameJa: "G20", members: ["ARG","AUS","BRA","CAN","CHN","FRA","DEU","IND","IDN","ITA","JPN","KOR","MEX","RUS","SAU","ZAF","TUR","GBR","USA"], neutral: [],
    note: "EU・アフリカ連合は国ではないため対象外" },
  { id: "APEC", nameJa: "APEC", members: ["AUS","BRN","CAN","CHL","CHN","IDN","JPN","KOR","MYS","MEX","NZL","PNG","PER","PHL","RUS","SGP","TWN","THA","USA","VNM"], neutral: [],
    note: "香港は中国に統合されるため対象外(台湾=チャイニーズ・タイペイ)" },
  { id: "OPEC", nameJa: "OPEC", members: ["DZA","COG","GNQ","GAB","IRN","IRQ","KWT","LBY","NGA","SAU","VEN"], neutral: ["ARE"],
    note: "UAE は2026年5月1日付の脱退が報じられているためニュートラル(選んでもお手付きにならない)" },
  { id: "BRICS", nameJa: "BRICS", members: ["BRA","RUS","IND","CHN","ZAF","EGY","ETH","IRN","ARE","IDN"], neutral: ["SAU"],
    note: "サウジアラビアは正式加盟の位置づけが情報源により異なるためニュートラル" },
  { id: "ASEAN", nameJa: "ASEAN", members: ["BRN","KHM","IDN","LAO","MYS","MMR","PHL","SGP","THA","VNM","TLS"], neutral: [],
    note: "東ティモールは2025年10月に加盟" }
];

function ggBuildCities() {
  return GG_CITY_ROWS.map(function (r) {
    return {
      kind: "city", id: r[0], nameEn: r[1], nameJa: r[2], key: r[3] || r[2],
      countryName: r[4], countryId: r[5], lat: r[6], lon: r[7], group: r[8],
      st: null, hov: false
    };
  });
}

/* 緯度経度 <-> 3D座標(仕様4.1: Babylon.js 左手系・Y軸上向き) */
function ll2v(latDeg, lonDeg, r) {
  const phi = latDeg * D2R, lam = lonDeg * D2R, c = Math.cos(phi);
  return { x: r * c * Math.sin(lam), y: r * Math.sin(phi), z: -r * c * Math.cos(lam) };
}
function v2ll(x, y, z) {
  const r = Math.hypot(x, y, z) || 1;
  return { lat: Math.asin(Math.max(-1, Math.min(1, y / r))) / D2R, lon: Math.atan2(x, -z) / D2R };
}
function ggClamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function ggWrapPi(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/* ---- 幾何 ---- */
function ggPointInRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function ggPointInPoly(poly, x, y) {
  const b = poly.bbox;
  if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
  if (!ggPointInRing(poly.rings[0], x, y)) return false;
  for (let k = 1; k < poly.rings.length; k++) if (ggPointInRing(poly.rings[k], x, y)) return false;
  return true;
}
function ggDistToRing(ring, x, y, kx) {
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const ax = (ring[i - 1][0] - x) * kx, ay = ring[i - 1][1] - y;
    const bx = (ring[i][0] - x) * kx, by = ring[i][1] - y;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? ggClamp(-(ax * dx + ay * dy) / len2, 0, 1) : 0;
    const px = ax + t * dx, py = ay + t * dy, d = px * px + py * py;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
function ggRingCentroid(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
  }
  a *= 0.5;
  if (Math.abs(a) < 1e-12) return { x: ring[0][0], y: ring[0][1], area: 0 };
  return { x: cx / (6 * a), y: cy / (6 * a), area: Math.abs(a) };
}
function ggLabelPoint(poly) {
  const c = ggRingCentroid(poly.rings[0]);
  if (ggPointInPoly(poly, c.x, c.y)) return [c.x, c.y];
  const b = poly.bbox, N = 24;
  let best = null, bd = Infinity;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = b[0] + ((b[2] - b[0]) * (i + 0.5)) / N, y = b[1] + ((b[3] - b[1]) * (j + 0.5)) / N;
    if (ggPointInPoly(poly, x, y)) {
      const d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y);
      if (d < bd) { bd = d; best = [x, y]; }
    }
  }
  return best || [poly.rings[0][0][0], poly.rings[0][0][1]];
}

/* ---- GeoJSON → 国エンティティ(仕様3.1の統合・分離ルール) ---- */
function ggToPolys(geom) {
  const raw = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  return raw.map(function (rings) {
    let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9;
    rings[0].forEach(function (c) {
      if (c[0] < mnx) mnx = c[0]; if (c[0] > mxx) mxx = c[0];
      if (c[1] < mny) mny = c[1]; if (c[1] > mxy) mxy = c[1];
    });
    return { rings: rings, bbox: [mnx, mny, mxx, mxy] };
  });
}
function ggProcessGeo(gj) {
  const feats = gj.features;
  const entities = [], byAdmin = new Map(), byA3 = new Map(), decor = [];
  const isPrimary = function (p) {
    const a3 = p.ADM0_A3;
    return !GG_DECOR.has(a3) && !GG_MERGE_TO[a3] && (p.ADMIN === p.SOVEREIGNT || GG_KEEP_SEPARATE.has(a3));
  };
  feats.forEach(function (f) {
    const p = f.properties;
    if (!isPrimary(p)) return;
    const nameEn = p.NAME_EN || p.NAME;
    const nameJa = GG_JA_OVERRIDE[p.ADM0_A3] || p.NAME_JA || nameEn;
    const e = {
      kind: "country", id: p.ADM0_A3, nameEn: nameEn, nameJa: nameJa,
      key: GG_READING[p.ADM0_A3] || nameJa, polys: [], area: 0, label: null, color: 0,
      st: null, hov: false
    };
    entities.push(e); byAdmin.set(p.ADMIN, e); byA3.set(p.ADM0_A3, e);
    ggToPolys(f.geometry).forEach(function (pl) { e.polys.push(pl); });
  });
  feats.forEach(function (f) {
    const p = f.properties;
    if (isPrimary(p)) return;
    let target = null;
    if (GG_DECOR.has(p.ADM0_A3)) target = null;
    else if (GG_MERGE_TO[p.ADM0_A3]) target = byA3.get(GG_MERGE_TO[p.ADM0_A3]) || null;
    else target = byAdmin.get(p.SOVEREIGNT) || null;
    const polys = ggToPolys(f.geometry);
    if (target) polys.forEach(function (pl) { target.polys.push(pl); });
    else polys.forEach(function (pl) { decor.push(pl); });
  });
  entities.forEach(function (e) {
    let main = null, mainArea = -1, total = 0;
    e.polys.forEach(function (pl) {
      const c = ggRingCentroid(pl.rings[0]);
      total += c.area * Math.max(0.05, Math.cos(c.y * D2R));
      if (c.area > mainArea) { mainArea = c.area; main = pl; }
    });
    e.main = main; e.area = total;
    const lp = ggLabelPoint(main);
    e.label = { lon: lp[0], lat: lp[1] };
  });
  ggComputeColors(entities, 6);
  return { entities: entities, decor: decor, byA3: byA3 };
}

/* 隣接国が同色にならない色割り当て(共有頂点で隣接判定 → 貪欲彩色) */
function ggComputeColors(entities, nColors) {
  const map = new Map();
  entities.forEach(function (e, i) {
    e.polys.forEach(function (pl) {
      pl.rings.forEach(function (r) {
        r.forEach(function (c) {
          const k = (Math.round(c[0] * 20) + 4000) * 10000 + (Math.round(c[1] * 20) + 2000);
          let s = map.get(k);
          if (!s) { s = new Set(); map.set(k, s); }
          s.add(i);
        });
      });
    });
  });
  const adj = entities.map(function () { return new Set(); });
  map.forEach(function (s) {
    if (s.size < 2) return;
    const arr = Array.from(s);
    for (let a = 0; a < arr.length; a++) for (let b = 0; b < arr.length; b++) if (a !== b) adj[arr[a]].add(arr[b]);
  });
  const order = entities.map(function (_, i) { return i; }).sort(function (a, b) { return adj[b].size - adj[a].size; });
  const col = new Array(entities.length).fill(-1);
  order.forEach(function (i) {
    const used = new Set();
    adj[i].forEach(function (j) { if (col[j] >= 0) used.add(col[j]); });
    let c = 0;
    while (c < nColors && used.has(c)) c++;
    col[i] = c < nColors ? c : i % nColors;
  });
  entities.forEach(function (e, i) { e.color = col[i]; });
  return adj;
}

/* 国の選択判定(仕様4.4): 点in多角形 → 外れた場合は許容角距離内の最寄り境界 */
function ggPickEntity(entities, lon, lat, tolDeg) {
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    for (let k = 0; k < e.polys.length; k++) if (ggPointInPoly(e.polys[k], lon, lat)) return e;
  }
  if (!(tolDeg > 0)) return null;
  const kx = Math.max(0.15, Math.cos(lat * D2R));
  const tolLon = tolDeg / kx;
  let best = null, bd = tolDeg;
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    for (let k = 0; k < e.polys.length; k++) {
      const b = e.polys[k].bbox;
      if (lon < b[0] - tolLon || lon > b[2] + tolLon || lat < b[1] - tolDeg || lat > b[3] + tolDeg) continue;
      for (let r = 0; r < e.polys[k].rings.length; r++) {
        const d = ggDistToRing(e.polys[k].rings[r], lon, lat, kx);
        if (d < bd) { bd = d; best = e; }
      }
    }
  }
  return best;
}

/* 国フォーカス時のカメラ距離(仕様4.3: [1.5, 3.2] にクランプ) */
function ggFitRadius(entity) {
  const b = entity.main.bbox, midLat = (b[1] + b[3]) / 2;
  const span = Math.min(150, Math.max((b[2] - b[0]) * Math.cos(midLat * D2R), b[3] - b[1]));
  const chord = 2 * Math.sin((span * D2R) / 2);
  return ggClamp(1 + chord / 0.4228, 1.5, 3.2);
}

/* タイム表示・ランキング(仕様7.7) */
function ggFormatTime(sec) {
  const s = Math.max(0, sec), m = Math.floor(s / 60), r = s - m * 60;
  return String(m).padStart(2, "0") + ":" + r.toFixed(1).padStart(4, "0");
}
function ggInsertRanking(list, rec, max) {
  const arr = list.slice();
  arr.push(rec);
  arr.sort(function (a, b) { return a.final - b.final || a.misses - b.misses || a.date - b.date; });
  const rank = arr.indexOf(rec);
  return { list: arr.slice(0, max), rank: rank < max ? rank : -1 };
}

/* ===================================================================== */
/* ===== PURE-END ======================================================= */
/* ===================================================================== */

export var createScene = function () {
  const C = GG_C;
  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.03, 0.05, 0.1, 1);

  /* ------------------------------ カメラ(仕様4.3) ------------------------------ */
  const camera = new BABYLON.ArcRotateCamera(
    "camera", C.INIT_LON * D2R - Math.PI / 2, Math.PI / 2 - C.INIT_LAT * D2R, C.CAM_INIT,
    BABYLON.Vector3.Zero(), scene
  );
  camera.lowerRadiusLimit = C.CAM_MIN;
  camera.upperRadiusLimit = C.CAM_MAX;
  camera.lowerBetaLimit = 0.05;
  camera.upperBetaLimit = Math.PI - 0.05;
  camera.minZ = 0.05;
  camera.maxZ = 50;
  camera.wheelDeltaPercentage = 0.02;
  camera.pinchDeltaPercentage = 0.003;
  camera.panningSensibility = 0;
  camera.inertia = 0.88;
  camera.attachControl(canvas, true);
  canvas.style.touchAction = "none";

  /* カメラ追従ライト(仕様4.1) */
  const light = new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), scene);
  light.diffuse = new BABYLON.Color3(1, 1, 1);
  light.groundColor = new BABYLON.Color3(0.55, 0.55, 0.6);
  light.specular = new BABYLON.Color3(0, 0, 0);

  /* ------------------------------ ゲーム状態 ------------------------------ */
  const S = {
    mode: "loading", lang: "ja",
    kind: null, orgId: null, randomOrg: false,
    targets: [], targetSet: new Set(), neutralSet: new Set(),
    found: new Set(), wrongSet: new Set(), misses: 0,
    startT: 0, locked: false,
    sel: { countries: false, cities: false },
    paint: null, labelsOn: false, showCountryLabels: true, showCityLabels: true,
    focus: null, gaveUp: false
  };
  let ents = [], decor = [], byA3 = new Map();
  const cities = ggBuildCities();
  cities.forEach(function (c) { c.n = ll2v(c.lat, c.lon, 1); });
  const timers = new Set();
  const later = function (fn, ms) {
    const id = setTimeout(function () { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };

  /* ------------------------------ 地球儀メッシュ(仕様4.1) ------------------------------ */
  const TEX_W = engine.getCaps && engine.getCaps().maxTextureSize >= 4096 ? 4096 : 2048;
  const TEX_H = TEX_W / 2;

  function buildSphere(name, radius, segLon, segLat) {
    const pos = [], nor = [], uv = [], idx = [];
    for (let j = 0; j <= segLat; j++) {
      const lat = -90 + (180 * j) / segLat;
      for (let i = 0; i <= segLon; i++) {
        const lon = -180 + (360 * i) / segLon;
        const v = ll2v(lat, lon, 1);
        pos.push(v.x * radius, v.y * radius, v.z * radius);
        nor.push(v.x, v.y, v.z);
        uv.push(i / segLon, j / segLat);
      }
    }
    for (let j = 0; j < segLat; j++) for (let i = 0; i < segLon; i++) {
      const a = j * (segLon + 1) + i, b = a + 1, c = a + segLon + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const m = new BABYLON.Mesh(name, scene);
    const vd = new BABYLON.VertexData();
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx;
    vd.applyToMesh(m);
    m.isPickable = false;
    return m;
  }

  const baseTex = new BABYLON.DynamicTexture("baseTex", { width: TEX_W, height: TEX_H }, scene, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
  baseTex.anisotropicFilteringLevel = 8;
  baseTex.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
  baseTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  const baseMat = new BABYLON.StandardMaterial("baseMat", scene);
  baseMat.diffuseTexture = baseTex;
  baseMat.specularColor = new BABYLON.Color3(0, 0, 0);
  baseMat.backFaceCulling = false;
  const globe = buildSphere("globe", 1.0, 128, 64);
  globe.material = baseMat;

  const ovTex = new BABYLON.DynamicTexture("ovTex", { width: TEX_W, height: TEX_H }, scene, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE);
  ovTex.hasAlpha = true;
  ovTex.wrapU = BABYLON.Texture.CLAMP_ADDRESSMODE;
  ovTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  const ovMat = new BABYLON.StandardMaterial("ovMat", scene);
  ovMat.diffuseTexture = ovTex;
  ovMat.useAlphaFromDiffuseTexture = true;
  ovMat.specularColor = new BABYLON.Color3(0, 0, 0);
  ovMat.backFaceCulling = false;
  const overlay = buildSphere("overlay", 1.0006, 128, 64);
  overlay.material = ovMat;

  /* 色トークン(仕様4.2) */
  const COL = {
    ocean: "#3B6EA8", ice: "#EEF2F7", neutral: "#C9CED6", border: "#5B6573",
    palette: ["#F4B6B6", "#F7D9A0", "#CFE8A9", "#A9DCD0", "#B7C9F2", "#E2BDF0"]
  };
  const STYLE = {
    hover:   { fill: "rgba(255,255,255,0.30)", stroke: null, w: 0 },
    focus:   { fill: "rgba(255,138,61,0.90)",  stroke: "#FFFFFF", w: 3 },
    correct: { fill: "rgba(46,158,91,0.88)",   stroke: "#FFFFFF", w: 2 },
    wrong:   { fill: "rgba(214,69,69,0.90)",   stroke: "#FFFFFF", w: 2 },
    neutral: { fill: "rgba(224,168,0,0.90)",   stroke: "#FFFFFF", w: 2 },
    unfound: { fill: "rgba(255,230,0,0.90)",   stroke: "#7A6A00", w: 2 }
  };
  const CITY_HEX = {
    normal: "#F2C94C", hover: "#FFF2A8", focus: "#FF8A3D", correct: "#2E9E5B",
    wrong: "#D64545", neutral: "#E0A800", unfound: "#FFE600"
  };

  function toXY(lon, lat) { return [((lon + 180) / 360) * TEX_W, ((90 - lat) / 180) * TEX_H]; }
  function makePath(polys) {
    const path = new Path2D();
    polys.forEach(function (pl) {
      pl.rings.forEach(function (r) {
        for (let i = 0; i < r.length; i++) {
          const p = toXY(r[i][0], r[i][1]);
          if (i === 0) path.moveTo(p[0], p[1]); else path.lineTo(p[0], p[1]);
        }
        path.closePath();
      });
    });
    return path;
  }
  let decorPath = null;

  function paintBase() {
    const ctx = baseTex.getContext();
    ctx.fillStyle = COL.ocean;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) {
      const x = ((lon + 180) / 360) * TEX_W;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TEX_H); ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * TEX_H;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TEX_W, y); ctx.stroke();
    }
    if (decorPath) { ctx.fillStyle = COL.ice; ctx.fill(decorPath, "evenodd"); }
    ents.forEach(function (e) {
      ctx.fillStyle = S.paint === "palette" ? COL.palette[e.color] : COL.neutral;
      ctx.fill(e.path, "evenodd");
    });
    ctx.strokeStyle = COL.border;
    ctx.lineWidth = 1.3 * (TEX_W / 4096);
    ctx.lineJoin = "round";
    ents.forEach(function (e) { ctx.stroke(e.path); });
    baseTex.update();
  }

  let ovDirty = true;
  function repaintOverlay() {
    const ctx = ovTex.getContext();
    ctx.clearRect(0, 0, TEX_W, TEX_H);
    ents.forEach(function (e) {
      const st = e.st || (e.hov ? "hover" : null);
      if (!st) return;
      const s = STYLE[st];
      ctx.fillStyle = s.fill;
      ctx.fill(e.path, "evenodd");
      if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.w * (TEX_W / 4096); ctx.stroke(e.path); }
      if (e.area < 2 && s.stroke) {      // 小国は位置が分かるよう円で囲む
        const p = toXY(e.label.lon, e.label.lat);
        ctx.beginPath(); ctx.arc(p[0], p[1], 9 * (TEX_W / 4096), 0, Math.PI * 2);
        ctx.strokeStyle = s.fill; ctx.lineWidth = 3 * (TEX_W / 4096); ctx.stroke();
      }
    });
    ovTex.update();
  }

  /* 都市メッシュ(仕様4.1: 小さな球。ズームに応じてスケール) */
  const cityMats = {};
  Object.keys(CITY_HEX).forEach(function (k) {
    const m = new BABYLON.StandardMaterial("cityMat_" + k, scene);
    m.diffuseColor = new BABYLON.Color3(0, 0, 0);
    m.emissiveColor = BABYLON.Color3.FromHexString(CITY_HEX[k]);
    m.disableLighting = true;
    cityMats[k] = m;
  });
  cities.forEach(function (c) {
    const m = BABYLON.MeshBuilder.CreateSphere("city_" + c.id, { diameter: 0.014, segments: 6 }, scene);
    const v = ll2v(c.lat, c.lon, 1.004);
    m.position.set(v.x, v.y, v.z);
    m.material = cityMats.normal;
    m.isPickable = false;
    c.mesh = m;
  });
  function refreshCityMat(c) { c.mesh.material = cityMats[c.st || (c.hov ? "hover" : "normal")]; }

  /* ------------------------------ 状態操作 ------------------------------ */
  const flashTimers = new Map();
  function setSt(o, st) {
    o.st = st;
    if (o.kind === "city") refreshCityMat(o); else ovDirty = true;
  }
  function setHov(o, on) {
    if (o.hov === on) return;
    o.hov = on;
    if (o.kind === "city") refreshCityMat(o); else ovDirty = true;
  }
  function flash(o, st) {
    const prev = flashTimers.get(o);
    if (prev) clearTimeout(prev);
    setSt(o, st);
    const id = setTimeout(function () {
      flashTimers.delete(o);
      timers.delete(id);
      if (o.st === st) setSt(o, null);
    }, C.WRONG_FLASH_MS);
    timers.add(id);
    flashTimers.set(o, id);
  }
  function resetStates() {
    flashTimers.forEach(function (id) { clearTimeout(id); });
    flashTimers.clear();
    ents.forEach(function (e) { e.st = null; e.hov = false; });
    cities.forEach(function (c) { c.st = null; c.hov = false; refreshCityMat(c); });
    S.focus = null;
    ovDirty = true;
    hovered = null;
  }
  const nm = function (o) { return S.lang === "ja" ? o.nameJa : o.nameEn; };

  /* ------------------------------ 座標変換・ピッキング(仕様4.4) ------------------------------ */
  function project(v) {
    const vp = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    const s = BABYLON.Vector3.Project(v, BABYLON.Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp);
    const k = engine.getHardwareScalingLevel();
    return { x: s.x * k, y: s.y * k, z: s.z };
  }
  function camDir() { return camera.position.clone().normalize(); }
  function pxPerRad(lat, lon) {
    const p = ll2v(lat, lon, 1);
    const t = Math.abs(p.y) > 0.95 ? new BABYLON.Vector3(1, 0, 0) : new BABYLON.Vector3(0, 1, 0);
    const P = new BABYLON.Vector3(p.x, p.y, p.z);
    const T = BABYLON.Vector3.Cross(P, t).normalize();
    const Q = P.add(T.scale(0.01)).normalize();
    const a = project(P), b = project(Q);
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y) / 0.01);
  }
  function pickCity(cx, cy) {
    const cd = camDir();
    let best = null, bd = C.CITY_PICK_RADIUS_PX;
    cities.forEach(function (c) {
      if (c.n.x * cd.x + c.n.y * cd.y + c.n.z * cd.z < 0.05) return;   // 背面は対象外
      const p = project(new BABYLON.Vector3(c.n.x, c.n.y, c.n.z));
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d <= bd) { bd = d; best = c; }
    });
    return best;
  }
  function pickCountry(cx, cy, withTolerance) {
    const ray = scene.createPickingRay(cx, cy, BABYLON.Matrix.Identity(), camera);
    const o = ray.origin, d = ray.direction;
    const b = o.x * d.x + o.y * d.y + o.z * d.z;
    const cc = o.x * o.x + o.y * o.y + o.z * o.z - 1;
    const disc = b * b - cc;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t < 0) return null;
    const ll = v2ll(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
    let tol = 0;
    if (withTolerance) tol = (C.COUNTRY_PICK_TOLERANCE_PX / pxPerRad(ll.lat, ll.lon)) / D2R;
    return ggPickEntity(ents, ll.lon, ll.lat, tol);
  }
  function pickAt(cx, cy, forHover) {
    if (S.sel.cities) { const c = pickCity(cx, cy); if (c) return c; }
    if (S.sel.countries) return pickCountry(cx, cy, !forHover);
    return null;
  }

  /* ------------------------------ カメラ移動(仕様4.3) ------------------------------ */
  let anim = null;
  function flyTo(lat, lon, radius) {
    const a0 = camera.alpha, b0 = camera.beta, r0 = camera.radius;
    camera.inertialAlphaOffset = 0; camera.inertialBetaOffset = 0; camera.inertialRadiusOffset = 0;
    const a1 = a0 + ggWrapPi(lon * D2R - Math.PI / 2 - a0);
    const b1 = ggClamp(Math.PI / 2 - lat * D2R, 0.05, Math.PI - 0.05);
    const r1 = radius == null ? r0 : ggClamp(radius, C.CAM_MIN, C.CAM_MAX);
    anim = { t0: performance.now(), a0: a0, b0: b0, r0: r0, a1: a1, b1: b1, r1: r1 };
  }
  function stepAnim() {
    if (!anim) return;
    const t = Math.min(1, (performance.now() - anim.t0) / C.FOCUS_ANIM_MS);
    const k = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    camera.alpha = anim.a0 + (anim.a1 - anim.a0) * k;
    camera.beta = anim.b0 + (anim.b1 - anim.b0) * k;
    camera.radius = anim.r0 + (anim.r1 - anim.r0) * k;
    if (t >= 1) anim = null;
  }

  /* ====================================================================== */
  /* ================================ DOM UI =============================== */
  /* ====================================================================== */
  const host = canvas.parentElement || document.body;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";

  const style = document.createElement("style");
  style.textContent = [
    ".gg-root{position:absolute;pointer-events:none;overflow:hidden;font-family:system-ui,'Hiragino Kaku Gothic ProN','Yu Gothic','Noto Sans JP',sans-serif;color:#fff;font-size:14px}",
    ".gg-root *{box-sizing:border-box}",
    ".gg-top{position:absolute;left:8px;top:8px;right:8px;display:flex;gap:6px;align-items:center;pointer-events:none}",
    ".gg-title{font-weight:700;font-size:16px;margin-right:6px;text-shadow:0 1px 3px #000}",
    ".gg-btn{pointer-events:auto;cursor:pointer;border:1px solid rgba(255,255,255,.35);background:rgba(20,30,50,.85);color:#fff;border-radius:6px;padding:6px 10px;font-size:13px;font-family:inherit}",
    ".gg-btn:hover{background:rgba(60,90,140,.95)}",
    ".gg-btn.gg-primary{background:#2563eb;border-color:#60a5fa}",
    ".gg-btn.gg-danger{background:#b91c1c;border-color:#f87171}",
    ".gg-side{position:absolute;left:8px;top:48px;bottom:8px;width:240px;display:none;flex-direction:column;gap:6px;pointer-events:none}",
    ".gg-panel{pointer-events:auto;background:rgba(15,23,42,.88);border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:6px;display:flex;flex-direction:column;min-height:0}",
    ".gg-panel summary{cursor:pointer;font-weight:600;padding:2px 4px}",
    ".gg-panel[open]{flex:1 1 0}",
    ".gg-panel input[type=search]{width:100%;margin:4px 0;padding:4px 6px;border-radius:4px;border:1px solid #475569;background:#0b1220;color:#fff}",
    ".gg-list{overflow:auto;flex:1;min-height:60px}",
    ".gg-item{padding:3px 6px;border-radius:4px;cursor:pointer;font-size:13px}",
    ".gg-item:hover{background:rgba(255,255,255,.12)}",
    ".gg-item.gg-active{background:#ea7a2d;color:#fff}",
    ".gg-item.gg-done{color:#7ee2a8;text-decoration:line-through;opacity:.8;cursor:default}",
    ".gg-info{pointer-events:auto;background:rgba(15,23,42,.92);border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:8px;display:none;max-height:35%;overflow:auto}",
    ".gg-info h3{margin:0 0 2px;font-size:16px}",
    ".gg-info .gg-sub{color:#cbd5e1;font-size:12px;margin-bottom:4px}",
    ".gg-chip{display:inline-block;margin:2px 4px 2px 0;padding:2px 8px;border-radius:12px;background:#1e3a8a;cursor:pointer;font-size:12px}",
    ".gg-toggles{pointer-events:auto;display:none;gap:10px;font-size:12px;background:rgba(15,23,42,.85);padding:4px 8px;border-radius:6px;align-items:center}",
    ".gg-target{position:absolute;right:8px;top:48px;bottom:8px;width:220px;display:none;pointer-events:none}",
    ".gg-target .gg-panel{height:100%}",
    ".gg-hud{position:absolute;left:50%;top:8px;transform:translateX(-50%);display:none;gap:14px;align-items:center;background:rgba(15,23,42,.9);border:1px solid rgba(255,255,255,.25);border-radius:8px;padding:6px 12px;pointer-events:auto;font-variant-numeric:tabular-nums;white-space:nowrap}",
    ".gg-hud b{font-size:18px}",
    ".gg-modal{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45);pointer-events:auto}",
    ".gg-card{background:#111c33;border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:18px 22px;max-width:min(560px,92%);max-height:88%;overflow:auto;box-shadow:0 8px 30px rgba(0,0,0,.5)}",
    ".gg-card h2{margin:0 0 10px;font-size:20px}",
    ".gg-card p{margin:6px 0;line-height:1.5}",
    ".gg-card .gg-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}",
    ".gg-card table{border-collapse:collapse;width:100%;font-size:13px;margin-top:6px}",
    ".gg-card td,.gg-card th{border-bottom:1px solid #334155;padding:2px 6px;text-align:right}",
    ".gg-card th:first-child,.gg-card td:first-child{text-align:left}",
    ".gg-card .gg-note{font-size:12px;color:#cbd5e1}",
    ".gg-orgs{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}",
    ".gg-orgs .gg-btn{text-align:left;padding:8px 10px}",
    ".gg-count{font-size:96px;font-weight:800;text-shadow:0 4px 20px #000}",
    ".gg-label{position:absolute;left:0;top:0;display:none;white-space:nowrap;font-size:12px;font-weight:600;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000,0 0 5px #000;pointer-events:none}",
    ".gg-label.gg-city{color:#ffe9a6;font-size:11px}",
    ".gg-label.gg-focus{color:#ffb070;font-size:14px;z-index:5}",
    ".gg-pop{position:absolute;pointer-events:none;padding:4px 10px;border-radius:14px;font-weight:700;white-space:nowrap;transform:translate(-50%,-140%);box-shadow:0 2px 8px rgba(0,0,0,.5);animation:ggpop .25s ease-out}",
    ".gg-pop.ok{background:#1f8a4e}.gg-pop.ng{background:#c23a3a}.gg-pop.neu{background:#b88a00}",
    "@keyframes ggpop{from{transform:translate(-50%,-90%);opacity:0}to{transform:translate(-50%,-140%);opacity:1}}",
    "@media (max-width:768px){.gg-side{width:200px}.gg-target{width:160px}.gg-title{display:none}}"
  ].join("\n");
  document.head.appendChild(style);

  const el = function (tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const btn = function (text, cls, fn) {
    const b = el("button", "gg-btn" + (cls ? " " + cls : ""), text);
    b.onclick = fn;
    return b;
  };

  const root = el("div", "gg-root");
  host.appendChild(root);
  function syncRoot() {
    root.style.left = canvas.offsetLeft + "px";
    root.style.top = canvas.offsetTop + "px";
    root.style.width = canvas.clientWidth + "px";
    root.style.height = canvas.clientHeight + "px";
  }
  syncRoot();

  const labelLayer = el("div"); root.appendChild(labelLayer);

  /* 上部バー */
  const top = el("div", "gg-top"); root.appendChild(top);
  top.appendChild(el("span", "gg-title", "地球儀セレクト"));
  const menuBtn = btn("メニュー", "", function () { requestMenu(); });
  const langBtn = btn("EN", "", function () { setLang(S.lang === "ja" ? "en" : "ja"); });
  const infoBtn = btn("情報", "", function () { showInfo(); });
  top.appendChild(menuBtn); top.appendChild(langBtn); top.appendChild(infoBtn);

  /* 勉強モード: 左パネル */
  const side = el("div", "gg-side"); root.appendChild(side);
  const toggles = el("div", "gg-toggles");
  const cbCountry = document.createElement("input"); cbCountry.type = "checkbox"; cbCountry.checked = true;
  const cbCity = document.createElement("input"); cbCity.type = "checkbox"; cbCity.checked = true;
  const lbC = el("label"); lbC.appendChild(cbCountry); lbC.appendChild(document.createTextNode(" 国ラベル"));
  const lbT = el("label"); lbT.appendChild(cbCity); lbT.appendChild(document.createTextNode(" 都市ラベル"));
  toggles.appendChild(lbC); toggles.appendChild(lbT);
  cbCountry.onchange = function () { S.showCountryLabels = cbCountry.checked; labelsDirty = true; };
  cbCity.onchange = function () { S.showCityLabels = cbCity.checked; labelsDirty = true; };
  side.appendChild(toggles);

  function makeListPanel(titleKey) {
    const d = el("details", "gg-panel"); d.open = true;
    const sm = el("summary"); d.appendChild(sm);
    const q = document.createElement("input"); q.type = "search"; q.placeholder = "検索 / Search";
    const list = el("div", "gg-list");
    d.appendChild(q); d.appendChild(list);
    return { d: d, sm: sm, q: q, list: list };
  }
  const pCountry = makeListPanel(), pCity = makeListPanel();
  side.appendChild(pCountry.d); side.appendChild(pCity.d);
  [pCountry, pCity].forEach(function (p, i) {   // 狭い画面では片方だけ開く
    p.d.addEventListener("toggle", function () {
      if (p.d.open && root.clientWidth < 768) (i === 0 ? pCity : pCountry).d.open = false;
    });
  });
  const info = el("div", "gg-info"); side.appendChild(info);

  /* タイムアタック: 右の対象リスト / HUD */
  const targetBox = el("div", "gg-target"); root.appendChild(targetBox);
  const targetPanel = el("div", "gg-panel"); targetBox.appendChild(targetPanel);
  const targetHead = el("div"); targetHead.style.fontWeight = "600"; targetPanel.appendChild(targetHead);
  const targetList = el("div", "gg-list"); targetPanel.appendChild(targetList);

  const hud = el("div", "gg-hud"); root.appendChild(hud);
  const hudOrg = el("span"), hudProg = el("b"), hudTime = el("b"), hudMiss = el("span");
  hud.appendChild(hudOrg); hud.appendChild(hudProg); hud.appendChild(hudTime); hud.appendChild(hudMiss);
  hud.appendChild(btn("あきらめる", "gg-danger", function () { confirmGiveUp(); }));

  const modal = el("div", "gg-modal"); root.appendChild(modal);
  function showModal(node) { modal.textContent = ""; const card = el("div", "gg-card"); card.appendChild(node); modal.appendChild(card); modal.style.display = "flex"; }
  function hideModal() { modal.style.display = "none"; modal.textContent = ""; }

  /* ---- 一覧(仕様6.3) ---- */
  function cmpFn(a, b) {
    return S.lang === "ja" ? a.key.localeCompare(b.key, "ja") : a.nameEn.localeCompare(b.nameEn, "en");
  }
  function buildLists() {
    pCountry.sm.textContent = (S.lang === "ja" ? "国名 " : "Countries ") + "(" + ents.length + ")";
    pCity.sm.textContent = (S.lang === "ja" ? "都市名 " : "Cities ") + "(" + cities.length + ")";
    [[pCountry, ents], [pCity, cities]].forEach(function (pair) {
      const p = pair[0], arr = pair[1].slice().sort(cmpFn);
      p.list.textContent = "";
      arr.forEach(function (o) {
        const d = el("div", "gg-item", nm(o));
        d.onclick = function () { onListPick(o); };
        o.li = d;
        p.list.appendChild(d);
      });
      const filter = function () {
        const q = p.q.value.trim().toLowerCase();
        arr.forEach(function (o) {
          o.li.style.display = !q || (o.nameJa + " " + o.nameEn + " " + o.key).toLowerCase().indexOf(q) >= 0 ? "" : "none";
        });
      };
      p.q.oninput = filter;
      filter();
    });
    markActive();
  }
  function markActive() {
    ents.concat(cities).forEach(function (o) { if (o.li) o.li.classList.toggle("gg-active", !!S.focus && S.focus.obj === o); });
  }

  /* ---- フォーカス(仕様6) ---- */
  function clearFocus() {
    if (S.focus) { const o = S.focus.obj; if (o.st === "focus") setSt(o, null); }
    S.focus = null; info.style.display = "none"; markActive(); labelsDirty = true;
  }
  function setFocus(o, toggle) {
    if (S.focus && S.focus.obj === o) { if (toggle) clearFocus(); return; }
    clearFocus();
    S.focus = { obj: o };
    setSt(o, "focus");
    if (o.kind === "city") flyTo(o.lat, o.lon, Math.min(camera.radius, 1.8));
    else flyTo(o.label.lat, o.label.lon, ggFitRadius(o));
    showInfo2(o);
    markActive();
    if (o.li && o.li.scrollIntoView) o.li.scrollIntoView({ block: "nearest" });
    labelsDirty = true;
  }
  function onListPick(o) { if (S.mode === "study") setFocus(o, true); }
  function showInfo2(o) {
    info.textContent = "";
    info.appendChild(el("h3", "", nm(o)));
    info.appendChild(el("div", "gg-sub", S.lang === "ja" ? o.nameEn : o.nameJa));
    if (o.kind === "city") {
      info.appendChild(el("div", "gg-sub", (S.lang === "ja" ? "所属国・地域: " : "Country/Region: ")));
      const e = byA3.get(o.countryId);
      const chip = el("span", "gg-chip", e ? nm(e) : o.countryName);
      if (e) chip.onclick = function () { setFocus(e, false); };
      info.appendChild(chip);
    } else {
      const list = cities.filter(function (c) { return c.countryId === o.id; });
      info.appendChild(el("div", "gg-sub", (S.lang === "ja" ? "表示都市: " : "Cities: ") + (list.length ? "" : "-")));
      list.forEach(function (c) {
        const chip = el("span", "gg-chip", nm(c));
        chip.onclick = function () { setFocus(c, false); };
        info.appendChild(chip);
      });
    }
    info.style.display = "block";
  }

  /* ---- ラベル(仕様4.5) ---- */
  let labelItems = [], labelsDirty = true, lastLabelT = 0, lastCamKey = "";
  function buildLabels() {
    labelLayer.textContent = "";
    labelItems = [];
    cities.forEach(function (c) {
      const d = el("div", "gg-label gg-city"); labelLayer.appendChild(d);
      const v = ll2v(c.lat, c.lon, 1.006);
      labelItems.push({ kind: "city", obj: c, el: d, pos: new BABYLON.Vector3(v.x, v.y, v.z), n: c.n, w: 0, dy: -12 });
    });
    ents.slice().sort(function (a, b) { return b.area - a.area; }).forEach(function (e) {
      const d = el("div", "gg-label"); labelLayer.appendChild(d);
      const v = ll2v(e.label.lat, e.label.lon, 1.002);
      labelItems.push({ kind: "country", obj: e, el: d, pos: new BABYLON.Vector3(v.x, v.y, v.z), n: v, w: 0, dy: 0 });
    });
    refreshLabelText();
  }
  function refreshLabelText() {
    labelItems.forEach(function (it) {
      const t = nm(it.obj);
      it.el.textContent = t;
      let w = 8;
      for (let i = 0; i < t.length; i++) w += t.charCodeAt(i) > 255 ? 12 : 6.5;
      it.w = w;
    });
    labelsDirty = true;
  }
  function updateLabels() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!S.labelsOn) { labelItems.forEach(function (it) { it.el.style.display = "none"; }); return; }
    const cd = camDir(), placed = [];
    const focusObj = S.focus ? S.focus.obj : null;
    const order = focusObj ? labelItems.filter(function (it) { return it.obj === focusObj; }).concat(labelItems.filter(function (it) { return it.obj !== focusObj; })) : labelItems;
    order.forEach(function (it) {
      const isFocus = it.obj === focusObj;
      let show = true;
      if (!isFocus) {
        if (it.kind === "city" && (!S.showCityLabels || camera.radius > C.LABEL_CITY_DIST)) show = false;
        if (it.kind === "country" && !S.showCountryLabels) show = false;
      }
      if (show && it.n.x * cd.x + it.n.y * cd.y + it.n.z * cd.z <= C.LABEL_BACKFACE_COS) show = false;
      let p = null;
      if (show) {
        p = project(it.pos);
        if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) show = false;
      }
      if (show) {
        const h = isFocus ? 20 : 16, w = it.w * (isFocus ? 1.2 : 1);
        const r = { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y + it.dy - h / 2, y1: p.y + it.dy + h / 2 };
        if (!isFocus) {
          for (let i = 0; i < placed.length; i++) {
            const q = placed[i];
            if (r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0) { show = false; break; }
          }
        }
        if (show) {
          placed.push(r);
          it.el.style.display = "block";
          it.el.style.transform = "translate(" + p.x.toFixed(1) + "px," + (p.y + it.dy).toFixed(1) + "px) translate(-50%,-50%)";
          it.el.classList.toggle("gg-focus", isFocus);
        }
      }
      if (!show) it.el.style.display = "none";
    });
  }

  /* ---- 言語切替(仕様3.4) ---- */
  function setLang(l) {
    S.lang = l;
    langBtn.textContent = l === "ja" ? "EN" : "日本語";
    buildLists(); refreshLabelText(); renderTargets(); updateHud();
    if (S.focus) showInfo2(S.focus.obj);
  }

  /* ---- 結果ポップ(仕様7.4) ---- */
  function popup(cx, cy, cls, icon, text, ms) {
    const p = el("div", "gg-pop " + cls, icon + " " + text);
    p.style.left = cx + "px"; p.style.top = cy + "px";
    root.appendChild(p);
    later(function () { p.remove(); }, ms);
  }

  /* ---- モーダル群 ---- */
  function showInfo() {
    const box = el("div");
    box.appendChild(el("h2", "", "情報"));
    box.appendChild(el("p", "", "地球儀セレクト(Babylon.js サンプル)。勉強モードで国・都市を覚え、タイムアタックで全対象を選ぶまでの時間を競います。"));
    box.appendChild(el("p", "gg-note", "出典: Natural Earth(パブリックドメイン)。国境・帰属の表示は便宜的なものであり、特定の政治的立場を示すものではありません。"));
    box.appendChild(el("p", "gg-note", "組織の加盟状況は 2026-11-08 時点の情報です。"));
    const row = el("div", "gg-row"); row.appendChild(btn("閉じる", "gg-primary", hideModal)); box.appendChild(row);
    showModal(box);
  }
  function readRanking(key) {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : []; } catch (e) { return []; }
  }
  function writeRanking(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  const rankKey = function (kind, orgId) { return "globe-game:v1:ranking:" + (kind === "cities" ? "cities" : "countries:" + orgId); };
  function rankTable(list, hiRank) {
    const t = el("table");
    const hr = el("tr"); ["順位", "最終タイム", "経過", "お手付き"].forEach(function (h) { hr.appendChild(el("th", "", h)); }); t.appendChild(hr);
    if (!list.length) { const r = el("tr"); const td = el("td", "", "記録なし"); td.colSpan = 4; r.appendChild(td); t.appendChild(r); }
    list.forEach(function (rec, i) {
      const r = el("tr");
      if (i === hiRank) r.style.color = "#7ee2a8";
      [(i + 1) + "位", ggFormatTime(rec.final), ggFormatTime(rec.elapsed), String(rec.misses)].forEach(function (x) { r.appendChild(el("td", "", x)); });
      t.appendChild(r);
    });
    return t;
  }
  function showRanking() {
    const box = el("div");
    box.appendChild(el("h2", "", "ランキング(この端末の上位" + C.RANKING_MAX + "件)"));
    GG_ORGS.forEach(function (o) {
      box.appendChild(el("p", "", "国選択 - " + o.nameJa));
      box.appendChild(rankTable(readRanking(rankKey("countries", o.id)), -1));
    });
    box.appendChild(el("p", "", "都市選択"));
    box.appendChild(rankTable(readRanking(rankKey("cities")), -1));
    const row = el("div", "gg-row"); row.appendChild(btn("閉じる", "gg-primary", hideModal)); box.appendChild(row);
    showModal(box);
  }

  /* ====================================================================== */
  /* ============================ 画面遷移(仕様5) ========================== */
  /* ====================================================================== */
  function applyScene(cfg) {
    S.sel = { countries: !!cfg.selCountries, cities: !!cfg.selCities };
    cities.forEach(function (c) { c.mesh.setEnabled(!!cfg.cities); });
    if (S.paint !== cfg.paint) { S.paint = cfg.paint; paintBase(); }
    S.labelsOn = !!cfg.labels;
    labelsDirty = true; ovDirty = true;
  }
  function hideAllPanels() {
    side.style.display = "none"; toggles.style.display = "none";
    targetBox.style.display = "none"; hud.style.display = "none";
    info.style.display = "none";
  }
  function stopRun() {
    if (tickId) { clearInterval(tickId); tickId = null; }
    timers.forEach(function (id) { clearTimeout(id); }); timers.clear();
    flashTimers.clear();
    anim = null;
  }
  function unlockCamera() {
    if (S.locked) { camera.attachControl(canvas, true); S.locked = false; }
  }
  function goTitle() {
    stopRun(); unlockCamera(); hideAllPanels(); resetStates(); hideModal();
    S.mode = "title";
    applyScene({ paint: "palette", cities: true, selCountries: false, selCities: false, labels: false });
    const box = el("div");
    box.appendChild(el("h2", "", "地球儀セレクト"));
    box.appendChild(el("p", "", "地球儀から国や都市を選ぶゲーム。モードを選んでください。"));
    const col = el("div", "gg-row"); col.style.flexDirection = "column";
    col.appendChild(btn("勉強モード", "gg-primary", startStudy));
    col.appendChild(btn("タイムアタック1(国選択)", "gg-primary", goOrgSelect));
    col.appendChild(btn("タイムアタック2(都市選択)", "gg-primary", function () { goReady("cities", null, false); }));
    col.appendChild(btn("ランキング", "", showRanking));
    box.appendChild(col);
    showModal(box);
  }
  function requestMenu() {
    if (S.mode === "playing") { confirmGiveUp(); return; }
    if (S.mode === "loading") return;
    goTitle();
  }
  function startStudy() {
    stopRun(); unlockCamera(); hideModal(); resetStates();
    S.mode = "study";
    applyScene({ paint: "palette", cities: true, selCountries: true, selCities: true, labels: true });
    hideAllPanels();
    side.style.display = "flex"; toggles.style.display = "flex";
    buildLists();
  }
  function goOrgSelect() {
    hideModal();
    S.mode = "org";
    const box = el("div");
    box.appendChild(el("h2", "", "タイムアタック1: 組織を選択"));
    const grid = el("div", "gg-orgs");
    GG_ORGS.forEach(function (o) {
      const b = btn(o.nameJa + "  (" + o.members.length + "か国)", "", function () { goReady("countries", o.id, false); });
      grid.appendChild(b);
      if (o.note) grid.appendChild(el("div", "gg-note", o.note));
    });
    grid.appendChild(btn("おまかせ(ランダム)", "gg-primary", function () { goReady("countries", null, true); }));
    box.appendChild(grid);
    const row = el("div", "gg-row"); row.appendChild(btn("戻る", "", goTitle)); box.appendChild(row);
    showModal(box);
  }
  function orgOf(id) { return GG_ORGS.find(function (o) { return o.id === id; }); }
  function goReady(kind, orgId, random) {
    stopRun(); unlockCamera(); hideAllPanels(); resetStates();
    S.kind = kind; S.randomOrg = !!random;
    if (kind === "countries") S.orgId = random ? GG_ORGS[Math.floor(Math.random() * GG_ORGS.length)].id : orgId;
    else S.orgId = null;
    S.mode = "ready";
    applyScene({ paint: "neutral", cities: kind === "cities", selCountries: false, selCities: false, labels: false });
    const org = kind === "countries" ? orgOf(S.orgId) : null;
    const count = kind === "countries" ? org.members.filter(function (id) { return byA3.has(id); }).length : cities.filter(function (c) { return c.group === "target"; }).length;
    const box = el("div");
    box.appendChild(el("h2", "", kind === "countries" ? "タイムアタック1: " + org.nameJa : "タイムアタック2: 都市選択"));
    box.appendChild(el("p", "", "対象: " + count + (kind === "countries" ? "か国" : "都市") + "を全て選ぶまでの時間を競います(順不同)。"));
    box.appendChild(el("p", "", "お手付き1回につき +" + C.PENALTY_SEC + "秒(同じものは1回のみ)。ラベルは表示されません。"));
    if (org && org.note) box.appendChild(el("p", "gg-note", org.note));
    if (kind === "cities") box.appendChild(el("p", "gg-note", "ダミー都市(対象外)も表示されています。選ぶとお手付きです。"));
    const row = el("div", "gg-row");
    row.appendChild(btn("開始", "gg-primary", startCountdown));
    row.appendChild(btn("戻る", "", function () { if (kind === "countries") goOrgSelect(); else goTitle(); }));
    box.appendChild(row);
    showModal(box);
  }
  function startCountdown() {
    S.mode = "countdown";
    camera.detachControl(); S.locked = true;
    flyTo(C.INIT_LAT, C.INIT_LON, C.CAM_INIT);
    let n = C.COUNTDOWN_SEC;
    const tick = function () {
      const box = el("div"); box.style.textAlign = "center";
      box.appendChild(el("div", "gg-count", n > 0 ? String(n) : "GO!"));
      showModal(box);
      modal.style.background = "rgba(0,0,0,.15)";
      if (n <= 0) { later(function () { modal.style.background = ""; hideModal(); startPlaying(); }, 350); return; }
      n--;
      later(tick, 1000);
    };
    tick();
  }
  function startPlaying() {
    unlockCamera();
    S.targets = []; S.targetSet = new Set(); S.neutralSet = new Set();
    S.found = new Set(); S.wrongSet = new Set(); S.misses = 0; S.gaveUp = false;
    if (S.kind === "countries") {
      const org = orgOf(S.orgId);
      org.members.forEach(function (id) { const e = byA3.get(id); if (e) { S.targets.push(e); S.targetSet.add(e.id); } });
      org.neutral.forEach(function (id) { S.neutralSet.add(id); });
    } else {
      cities.forEach(function (c) { if (c.group === "target") { S.targets.push(c); S.targetSet.add(c.id); } });
    }
    S.sel = { countries: S.kind === "countries", cities: S.kind === "cities" };
    S.mode = "playing";
    S.startT = performance.now();
    targetBox.style.display = "block";
    hud.style.display = "flex";
    renderTargets(); updateHud();
    if (tickId) clearInterval(tickId);
    tickId = setInterval(tick, 100);
  }
  let tickId = null;
  function elapsedSec() { return (performance.now() - S.startT) / 1000; }
  function tick() {
    if (S.mode !== "playing") return;
    updateHud();
    if (elapsedSec() >= C.TIME_LIMIT_SEC) finish(false, "timeover");
  }
  function updateHud() {
    if (S.mode !== "playing" && S.mode !== "result") return;
    const org = S.kind === "countries" ? orgOf(S.orgId).nameJa : (S.lang === "ja" ? "都市選択" : "Cities");
    hudOrg.textContent = org;
    hudProg.textContent = S.found.size + "/" + S.targets.length;
    hudTime.textContent = ggFormatTime(elapsedSec());
    hudMiss.textContent = (S.lang === "ja" ? "お手付き " : "Misses ") + S.misses;
  }
  function renderTargets() {
    targetHead.textContent = (S.lang === "ja" ? "対象 " : "Targets ") + S.found.size + "/" + S.targets.length;
    targetList.textContent = "";
    S.targets.slice().sort(cmpFn).forEach(function (o) {
      const done = S.found.has(o.id);
      const d = el("div", "gg-item" + (done ? " gg-done" : ""), (done ? "✓ " : "") + nm(o));
      targetList.appendChild(d);
    });
  }

  /* ---- 選択処理(仕様7.2～7.4) ---- */
  function handleSelect(o, cx, cy) {
    if (S.mode !== "playing") return;
    if ((S.kind === "countries" && o.kind !== "country") || (S.kind === "cities" && o.kind !== "city")) return;
    if (S.found.has(o.id)) return;                          // 正解済みは無視
    if (S.targetSet.has(o.id)) {
      S.found.add(o.id);
      const pending = flashTimers.get(o); if (pending) { clearTimeout(pending); flashTimers.delete(o); }
      setSt(o, "correct");
      popup(cx, cy, "ok", "✓", nm(o), C.CORRECT_POP_MS);
      renderTargets(); updateHud();
      if (S.found.size === S.targets.length) finish(true);
    } else if (S.neutralSet.has(o.id)) {
      flash(o, "neutral");
      popup(cx, cy, "neu", "△", nm(o), C.WRONG_FLASH_MS);
    } else {
      if (!S.wrongSet.has(o.id)) { S.wrongSet.add(o.id); S.misses++; updateHud(); }   // 同一対象は1回のみ加算
      flash(o, "wrong");
      popup(cx, cy, "ng", "✗", nm(o), C.WRONG_FLASH_MS);
    }
  }

  function confirmGiveUp() {
    if (S.mode !== "playing") return;
    const box = el("div");
    box.appendChild(el("h2", "", "あきらめますか?"));
    box.appendChild(el("p", "gg-note", "確認中もタイマーは進みます。中断すると記録は残りません。"));
    const row = el("div", "gg-row");
    row.appendChild(btn("あきらめる", "gg-danger", function () { hideModal(); finish(false, "giveup"); }));
    row.appendChild(btn("続ける", "gg-primary", hideModal));
    box.appendChild(row);
    showModal(box);
  }
  function finish(cleared, reason) {
    if (S.mode !== "playing") return;
    if (tickId) { clearInterval(tickId); tickId = null; }
    const elapsed = elapsedSec();
    S.mode = "result";
    updateHud();
    const penalty = S.misses * C.PENALTY_SEC;
    const final = elapsed + penalty;
    const key = rankKey(S.kind, S.orgId);
    let rank = -1, list = readRanking(key), saved = true;
    if (cleared) {
      const r = ggInsertRanking(list, { final: final, elapsed: elapsed, misses: S.misses, date: Date.now() }, C.RANKING_MAX);
      list = r.list; rank = r.rank; saved = writeRanking(key, list);
    } else {
      S.targets.forEach(function (o) { if (!S.found.has(o.id)) { flashTimers.delete(o); setSt(o, "unfound"); } });
    }
    const box = el("div");
    box.appendChild(el("h2", "", cleared ? "クリア!" : reason === "timeover" ? "タイムオーバー(中断)" : "中断"));
    if (cleared) {
      box.appendChild(el("p", "", "最終タイム: " + ggFormatTime(final) + "  (経過 " + ggFormatTime(elapsed) + " + ペナルティ " + penalty + "秒)"));
      box.appendChild(el("p", "", "お手付き: " + S.misses + "回" + (rank === 0 ? "  ★ベスト更新!" : rank > 0 ? "  " + (rank + 1) + "位" : "")));
      if (!saved) box.appendChild(el("p", "gg-note", "※この環境では記録を保存できません(localStorage 不可)"));
    } else {
      const rest = S.targets.filter(function (o) { return !S.found.has(o.id); }).map(nm);
      box.appendChild(el("p", "", "未選択 (" + rest.length + "): " + rest.join("、")));
      box.appendChild(el("p", "gg-note", "未選択の対象を地球儀上で黄色く表示しています。記録は残りません。"));
    }
    const wrongNames = [];
    S.wrongSet.forEach(function (id) { const o = (S.kind === "countries" ? byA3.get(id) : cities.find(function (c) { return c.id === id; })); if (o) wrongNames.push(nm(o)); });
    if (wrongNames.length) box.appendChild(el("p", "gg-note", "お手付き一覧: " + wrongNames.join("、")));
    if (cleared) box.appendChild(rankTable(list, rank));
    const row = el("div", "gg-row");
    row.appendChild(btn("もう一度", "gg-primary", function () {
      if (S.kind === "countries") goReady("countries", S.randomOrg ? null : S.orgId, S.randomOrg); else goReady("cities", null, false);
    }));
    row.appendChild(btn("タイトルへ", "", goTitle));
    box.appendChild(row);
    showModal(box);
  }

  /* ====================================================================== */
  /* ============================ 入力(仕様4.3/4.4) ======================== */
  /* ====================================================================== */
  const downs = new Map();
  let multi = false, hovered = null, hoverReq = null;
  const localXY = function (ev) { const r = canvas.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const onDown = function (ev) {
    downs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (downs.size > 1) multi = true;
    if (!S.locked) anim = null;
  };
  const onUp = function (ev) {
    const d = downs.get(ev.pointerId);
    downs.delete(ev.pointerId);
    if (downs.size === 0) { const wasMulti = multi; multi = false; if (wasMulti) return; } else return;
    if (!d || S.locked) return;
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) >= C.CLICK_DRAG_THRESHOLD_PX) return;   // ドラッグは選択しない
    const p = localXY(ev);
    const hit = pickAt(p.x, p.y, false);
    if (S.mode === "study") {
      if (hit) setFocus(hit, false); else clearFocus();
    } else if (S.mode === "playing" && hit) {
      handleSelect(hit, p.x, p.y);
    }
  };
  const onCancel = function (ev) { downs.delete(ev.pointerId); if (downs.size === 0) multi = false; };
  const onMove = function (ev) {
    if (ev.pointerType === "touch" || downs.size > 0 || S.locked) return;
    hoverReq = localXY(ev);
  };
  const onWheel = function () { if (!S.locked) anim = null; };
  const onLeave = function () { hoverReq = null; if (hovered) { setHov(hovered, false); hovered = null; } canvas.style.cursor = ""; };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: true });
  function updateHover() {
    if (!hoverReq) return;
    const hit = (S.mode === "study" || S.mode === "playing") ? pickAt(hoverReq.x, hoverReq.y, true) : null;
    hoverReq = null;
    if (hit !== hovered) {
      if (hovered) setHov(hovered, false);
      hovered = hit;
      if (hovered && !S.found.has(hovered.id)) setHov(hovered, true);
      canvas.style.cursor = hovered ? "pointer" : "";
    }
  }
  const onResize = function () { syncRoot(); labelsDirty = true; };
  window.addEventListener("resize", onResize);

  /* ====================================================================== */
  /* ============================ フレーム更新 ============================= */
  /* ====================================================================== */
  scene.onBeforeRenderObservable.add(function () {
    stepAnim();
    // 回転感度はズーム距離に応じて調整(近いほど細かく)
    const f = ggClamp((camera.radius - 1) / 2.2, 0.15, 1.5);
    camera.angularSensibilityX = camera.angularSensibilityY = 1000 / f;
    const cd = camDir();
    light.direction.set(cd.x, cd.y, cd.z);
    // 都市マーカーのスケール(画面上でほぼ一定の大きさ)
    const sc = ggClamp((camera.radius - 1) / 2.2, 0.35, 2.2), t = performance.now() / 1000;
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      let k = sc;
      if (c.st === "focus") k *= 1.8 + 0.3 * Math.sin(t * 6);
      else if (c.hov) k *= 1.3;
      c.mesh.scaling.setAll(k);
    }
    updateHover();
    if (ovDirty && ents.length) { ovDirty = false; repaintOverlay(); }
    const now = performance.now();
    const key = camera.alpha.toFixed(3) + "," + camera.beta.toFixed(3) + "," + camera.radius.toFixed(3);
    if (labelsDirty || (now - lastLabelT >= C.LABEL_REFRESH_MS && key !== lastCamKey)) {
      lastLabelT = now; lastCamKey = key; labelsDirty = false;
      syncRoot();
      updateLabels();
    }
  });

  scene.onDisposeObservable.add(function () {
    stopRun();
    canvas.removeEventListener("pointerdown", onDown);
    canvas.removeEventListener("pointerup", onUp);
    canvas.removeEventListener("pointercancel", onCancel);
    canvas.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("pointerleave", onLeave);
    canvas.removeEventListener("wheel", onWheel);
    window.removeEventListener("resize", onResize);
    root.remove(); style.remove();
    canvas.style.cursor = "";
  });

  /* ====================================================================== */
  /* ============================ データ読み込み =========================== */
  /* ====================================================================== */
  (function boot() {
    const box = el("div");
    box.appendChild(el("h2", "", "読み込み中…"));
    box.appendChild(el("p", "gg-note", "Natural Earth の国境データを取得しています(約3MB)"));
    showModal(box);
    const tryLoad = function (i) {
      if (i >= GG_GEO_URLS.length) return Promise.reject(new Error("all sources failed"));
      return fetch(GG_GEO_URLS[i]).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).catch(function (err) { console.warn("geo fetch failed:", GG_GEO_URLS[i], err); return tryLoad(i + 1); });
    };
    tryLoad(0).then(function (gj) {
      const res = ggProcessGeo(gj);
      ents = res.entities; decor = res.decor; byA3 = res.byA3;
      ents.forEach(function (e) { e.path = makePath(e.polys); });
      decorPath = makePath(decor);
      cities.forEach(function (c) { if (!byA3.has(c.countryId)) console.warn("country not found for city", c.id, c.countryId); });
      buildLabels();
      goTitle();
    }).catch(function (err) {
      console.error(err);
      const b2 = el("div");
      b2.appendChild(el("h2", "", "データを取得できませんでした"));
      b2.appendChild(el("p", "", "ネットワークや CORS 制限を確認し、Playground を再実行してください。"));
      b2.appendChild(el("p", "gg-note", String(err && err.message ? err.message : err)));
      showModal(b2);
    });
  })();

  /* デバッグ・テスト用フック(通常のプレイには不要) */
  scene.metadata = {
    game: {
      S: S, entities: function () { return ents; }, cities: cities,
      goTitle: goTitle, startStudy: startStudy, goReady: goReady, startCountdown: startCountdown,
      startPlaying: startPlaying, handleSelect: handleSelect, finish: finish, setFocus: setFocus,
      setLang: setLang, pickAt: pickAt, showRanking: showRanking, byA3: function () { return byA3; }
    }
  };

  return scene;
};
