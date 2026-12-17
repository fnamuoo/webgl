# Babylon.js：球面の日本地図に凹凸をつける

## この記事のスナップショット

![](https://static.zenn.studio/user-upload/e0c22565eed8-20261218.jpg)
*sample*

## デモ＆ソース

- [playground](https://playground.babylonjs.com/?BabylonToolkit#WKGUXI)
  - 上記のURLにおいて、ツールバーの歯車マークから「EDITOR」のチェックを外せばウィンドウいっぱいに表示できます。歯車マークから「FULLSCREEN」を選べば全画面表示になります。
- [ソース](https://github.com/fnamuoo/webgl/blob/main/180/)
  - ローカルで動かす場合、上記ソースに加え、別途 git 内の [136/js](https://github.com/fnamuoo/webgl/tree/main/136/js) を ./js として配置してください。

## 概要

日本地図上の地点に標高を持たせ、標高に応じて高さを変えて表示してみました。
今回は、H3の六角形グリッドで日本地図を分割し、各セルの標高データを取得して、地球の球面上に配置します。

## やったこと

### 方針を決める

まず、地点をどのように配置するか、標高データをどこから取得するかについて、生成AIと相談しました。

その結果、今回は次の方針で進めることにしました。

- 地点の配置には h3-js を使用する。
- 標高データには国土地理院の数値標高モデル（DEM）を利用する。
- 標高データは H3 Resolution 6 のセル単位で用意する。
  - 地点は res=4,5 で取得し、地形の標高はさらに細かい粒度(res=6)で作成する。


```md
babylon.js 9 で実装する想定で、
球面上に日本地図の都道府県の枠を表示したい。
更に、正六角形のメッシュ（他にふさわしい格子があればそれでも）を地図に重ねて、県内にある格子点を
「地点」として表示。格子の辺のサイズは30kmほどを想定。
このような表示をする場合の方法は？実現手段がなければ代替案を提案して。
```

::::details 生成AI回答(ChatGPT)

> Babylon.js 9で十分実現可能です。外部のGISライブラリで地理データと格子を生成し、その結果をBabylon.jsで球面上に配置する構成をおすすめします。
> 
> 特に今回の条件なら、H3（全球六角形グリッド）を使う方法が有力です。球面との相性がよく、格子の生成、地点の取得、隣接地点の判定まで実現できます。
> 
> ただし、六角形の一辺を厳密に30kmにしたい場合は、別の方法が適しています。
> 
> # 1. 全体の実現方法
> 
> 次の4段階に分けて実装します。
> 
> STEP 1
> 
> 都道府県の境界データを取得
> 
> GeoJSON形式・緯度経度
> 
> STEP 2
> 
> 六角形グリッドを生成
> 
> H3 または投影座標上で生成
> 
> STEP 3
> 
> 都道府県内の地点を抽出
> 
> 格子の中心点と都道府県ポリゴンを照合
> 
> STEP 4
> 
> Babylon.jsで球面に描画
> 
> 県境・六角形・地点マーカー
> 
> 重要なのは、地理情報の計算と3D表示を分離することです。
> 
> 例えば、格子の生成や都道府県内外の判定はJavaScriptの地理情報ライブラリに任せ、Babylon.jsは描画に専念させます。
> 
> # 2. 都道府県の境界データ
> 
> まず、都道府県の境界情報が必要です。
> 
> おすすめは国土交通省の「国土数値情報・行政区域データ（N03）」です。
> 
> [イラスト無料｜シンプルな日本地図　白地図　都道府県で線引き | イラストダウンロード](https://images.openai.com/static-rsc-4/-3W6U0pLaQ_X9uMUNLoMELrjFxi2Lg57S09iXI58_m65bYTmSc0YtO6B0NpLlwVZfDGertpzlc6CsAfo2GvaIrNHFz7pJoPBCaJsyh9NamqrjORDVbArA07pH53QXudzlPnhfW-ES-zMG3tMNHo2t7AlVCcaiH_NcbgKHw-tQ3w?purpose=inline)
> 
> 国土数値情報・行政区域データ
> 
> 2026年版・GeoJSON形式あり
> 
> [行政区域データの詳細・ダウンロード](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2026.html?utm_source=chatgpt.com)
> 
> このデータには、都道府県名、市区町村名、行政区域のポリゴンなどが含まれています。
> 
> 2026年版は2026年1月1日時点の行政界を収録しています。座標系はJGD2011で、GeoJSON形式も提供されています。
> 
> [image](https://www.google.com/s2/favicons?domain=https://nlftp.mlit.go.jp\&sz=32)
> 
> 行政区域データ
> 
> 
> 
> ただし、一つ注意があります。
> 
> N03は市区町村単位の行政区域も含んでいます。そのまま描画すると、市町村境界まで表示されます。
> 
> 今回必要なのは都道府県境界だけなので、次の前処理を行います。
> 
> - `N03_001`（都道府県名）でグループ化する。
> - 同じ都道府県の市区町村ポリゴンを結合（Dissolve）する。
> - 47個の都道府県ポリゴンにまとめる。
> - GeoJSONとして保存する。
> 
> この処理はQGISやTurf.jsなどで実行できます。
> 
> # 3. 六角形グリッドを生成する方法
> 
> ここが今回の設計で最も重要です。
> 
> 大きく2通りあります。
> 
> ## 方法A：H3を使用する（おすすめ）
> 
> 第一候補
> 
> H3は、地球全体を六角形を中心とするセルに分割する仕組みです。
> 
> 地球を球面として扱うグリッドなので、今回のような用途に適しています。
> 
> [Whenever I dive into articles about Uber’s H3 geospatial index or even research on how our brains map space I’m struck by how often hexagons are at the center. It’s made me wonder, why did tech and… | Hima Suzanne](https://images.openai.com/static-rsc-4/g3tlwEadq1Nbj4Oma3TNoReRaU2MciknD00BgJTNGpFJzWOixV0mIyw8PXiWUxna4FsFPH6xNPOX3COXb-M8EBaqfXWw1y2Zdd0YHRCbogi2oc1-Y27-vygtRj6xstQKh60dvuX2Iq5vv9Xr_Ivt5mGhI8gp6KOMXaCWmVahaM8?purpose=inline)
> 
> [How Uber Maps the World: A Simple Visual Explanation of the H3 Hexagonal Grid System | by Sudarshangampa | Medium](https://images.openai.com/static-rsc-4/Gm4bNc2zVklWPPhWXkHaIUU-_GUBxiutsOu6yVOMyrTycf1xa9fQVyvg9Ji73B-drd9gkhmCqDKzUzPRz36gPJTGL5SP_xrL2x8I1n_W2YjB_0I9xYWyzGSFFxuLNAPqCpi1ZPwpsC8btQbkBBl9rI4a3fKoS8pBrx8a_Nx_S28?purpose=inline)
> 
> [How Uber Maps the World: A Simple Visual Explanation of the H3 Hexagonal Grid System | by Sudarshangampa | Medium](https://images.openai.com/static-rsc-4/UY5QYuZTgJvlEtzgfJ1SP9QZBH9ud3-JGltpqVLX0u8sMJjQ1CWSfMUoWDO1FUIDNFYqSOQkEKFytl7gKE68IegKAq4bMckgnZtoN_aHY7dTpeP_G0bA152pJa47638AJhJnK-wRcY4zTKaJxOvSuKDwHj2nHO4UUAra6PAmDgs?purpose=inline)
> 
> 9
> 
> H3では、解像度（Resolution）を指定して格子の大きさを変更します。
> 
> 代表的なサイズは以下のとおりです。
> 
> | H3解像度 | 六角形の平均辺長 |
> | ----- | -------- |
> | 3     | 約69.0 km |
> | 4     | 約26.1 km |
> | 5     | 約9.85 km |
> | 6     | 約3.72 km |
> 
> [image](https://www.google.com/s2/favicons?domain=https://h3geo.org\&sz=32)
> 
> H3
> 
> 今回の「一辺約30km」という条件なら、Resolution 4が最も近い選択です。
> 
> Resolution 4の平均セル面積は約1,770km²です。日本全体に配置した場合、地点数は概ね200個程度の規模が目安になります。実際の数は海岸線や地点の抽出条件によって変わります。
> 
> [image](https://www.google.com/s2/favicons?domain=https://h3geo.org\&sz=32)
> 
> H3
> 
> 
> 
> ### H3でできること
> 
> | 機能              | 対応 |
> | --------------- | -- |
> | 緯度経度から格子を取得     | ○  |
> | 六角形の中心座標を取得     | ○  |
> | 六角形の頂点座標を取得     | ○  |
> | 隣接する格子を取得       | ○  |
> | 指定したポリゴン内の格子を取得 | ○  |
> | 全球規模の格子管理       | ○  |
> 
> JavaScript用ライブラリとして `h3-js` が利用できます。
> 
> [h3-js（npm）](https://www.npmjs.com/package/h3-js?utm_source=chatgpt.com)
> 
> 
> 
> [H3 Quick Start](https://h3geo.org/docs/quickstart/?utm_source=chatgpt.com)
> 
> 利用する主な関数は次のとおりです。
> 
> | 関数                 | 用途            |
> | ------------------ | ------------- |
> | `polygonToCells()` | 指定ポリゴン内のセルを抽出 |
> | `cellToLatLng()`   | セルの中心座標を取得    |
> | `cellToBoundary()` | セルの境界座標を取得    |
> | `latLngToCell()`   | 座標が属するセルを取得   |
> | `gridDisk()`       | 周囲のセルを取得      |
> 
> H3の `polygonToCells()` は、基本的にセルの中心がポリゴン内にあるかどうかで判定します。都道府県単位でセルを割り当てる用途に向いています。
> 
> [image](https://www.google.com/s2/favicons?domain=https://h3geo.org\&sz=32)
> 
> H3+1
> 
> 
> 
> ### 今回の処理イメージ
> 
> 1. 都道府県ごとのGeoJSONを読み込む。
> 2. 各都道府県ポリゴンからH3 Resolution 4のセルを抽出する。
> 3. セルの中心座標を取得する。
> 4. セルの境界座標を取得する。
> 5. 中心座標を「地点」とする。
> 6. 境界座標を使って球面上に六角形を描画する。
> 
> なお、H3は厳密な正六角形を地球全体に敷き詰める方式ではありません。全球では12個の五角形も存在し、六角形の辺長にも位置による差があります。完全に同じサイズの正六角形が必要な場合には、方法Bが適しています。
> 
> ## 方法B：日本向けに独自の六角形グリッドを生成する
> 
> こちらは、格子の辺の長さを自分で設定したい場合に適しています。
> 
> [\[HexaCraft\] Hexagonal Grids 기반 지식](https://images.openai.com/static-rsc-4/j8vhRJnZbl4YHuWnwO7J9DygYQIwd-G7xhhQCfW7QiKY43gKXSnkJcPCUHp_gPaQgy4sNGJZJUbNAuMoVnlVDH7f5UuP7oE8YNgber1ksGx7iMxDNN_QclSsoePduiVUYjL_mdLrKL7uMRxJklbxBpRKc5brIC6D-BNLi6tyubg?purpose=inline)
> 
> [artiper.tistory.com](https://artiper.tistory.com/322?utm_source=chatgpt.com)
> 
> 処理手順は次のようになります。
> 
> 1. 日本を対象とした投影座標系に変換する。
> 2. 緯度経度をXY座標（メートル）に変換する。
> 3. XY平面上に正六角形の格子を生成する。
> 4. 格子の中心座標が都道府県内にあるか判定する。
> 5. 格子の頂点を緯度経度に戻す。
> 6. 球面に変換して描画する。
> 
> 座標変換には `proj4js` などが利用できます。
> 
> [Proj4js](https://proj4js.org/?utm_source=chatgpt.com)
> 
> この方式なら、六角形の一辺を30,000mに指定できます。
> 
> 正六角形の一辺を \\(s\\) とした場合、隣接する六角形の中心間距離は次のとおりです。
> 
> \\[ d=\sqrt{3}s \\]
> 
> つまり、
> 
> | 設定     | 値          |
> | ------ | ---------- |
> | 六角形の一辺 | 30 km      |
> | 中心間距離  | 約52 km     |
> | 六角形の面積 | 約2,338 km² |
> 
> ここは重要です。
> 
> 「地点同士を約30km間隔にしたい」という意味なら、六角形の一辺は約17.3kmにする必要があります。
> 
> なお、日本全体を一つの平面に投影すると、場所によって距離や角度の歪みが生じます。したがって、平面上で30kmに設定しても、球面上の実際の辺長が完全に30kmになるわけではありません。
> 
> # 4. Babylon.jsで球面上に表示する
> 
> 地理情報を球面の3D座標に変換します。
> 
> 球の半径を `R` とした場合、緯度・経度から3D座標に変換する処理は次のようになります。
> 
> ```
> function geoToVector3(lat, lon, radius) {
>     const phi = lat * Math.PI / 180;
>     const lambda = lon * Math.PI / 180;
> 
>     const x = radius * Math.cos(phi) * Math.sin(lambda);
>     const y = radius * Math.sin(phi);
>     const z = radius * Math.cos(phi) * Math.cos(lambda);
> 
>     return new BABYLON.Vector3(x, y, z);
> }
> ```
> 
> この座標系では、
> 
> - X軸：東西方向
> - Y軸：南北方向
> - Z軸：経度0度方向を基準とする奥行き
> 
> となります。
> 
> GeoJSONの座標は `[経度, 緯度]` の順番なので、関数に渡す際は注意してください。
> 
> ## 4-1. 地球の球体
> 
> まず、地球の球体を作ります。
> 
> ```
> const earth = BABYLON.MeshBuilder.CreateSphere(
>     "earth",
>     {
>         diameter: 200,
>         segments: 96
>     },
>     scene
> );
> ```
> 
> 地球の半径は100になります。
> 
> 日本の都道府県境界や格子は、球体の表面より少し外側に配置します。
> 
> ## 4-2. 都道府県の境界線
> 
> GeoJSONの境界座標を `geoToVector3()` で変換します。
> 
> Babylon.jsでは、以下の機能が利用できます。
> 
> - `MeshBuilder.CreateLines()`
> - `MeshBuilder.CreateLineSystem()`
> - GreasedLine
> 
> 例えば、47都道府県の境界線をまとめてラインシステムにすると、管理が簡単になります。
> 
> ```
> const borderMesh = BABYLON.MeshBuilder.CreateLineSystem(
>     "prefectureBorders",
>     {
>         lines: prefectureLines
>     },
>     scene
> );
> 
> borderMesh.color = new BABYLON.Color3(0.2, 0.8, 1.0);
> ```
> 
> `prefectureLines` は、各都道府県境界を変換した `Vector3[]` の配列です。
> 
> Babylon.jsのライン生成については公式ドキュメントも参考になります。
> 
> [image](https://www.google.com/s2/favicons?domain=https://doc.babylonjs.com\&sz=32)
> 
> Babylon.js Documentation+1
> 
> 
> 
> ## 4-3. 六角形グリッド
> 
> H3から取得した `cellToBoundary()` の頂点を3D座標に変換します。
> 
> 六角形ごとの輪郭をラインとして描画します。
> 
> ```
> // 概念例
> const lines = [];
> 
> for (const cell of h3Cells) {
>     const boundary = h3.cellToBoundary(cell);
> 
>     const points = boundary.map(([lat, lon]) =>
>         geoToVector3(lat, lon, 100.15)
>     );
> 
>     points.push(points[0]); // 閉じる
> 
>     lines.push(points);
> }
> ```
> 
> 実際には、頂点間を適度に補間して細分化すると、球面に沿った滑らかな表示になります。
> 
> また、隣接する六角形は辺を共有するので、同じ辺を二重に描かないようにすると効率的です。
> 
> ## 4-4. 地点の表示
> 
> 六角形の中心座標に小さな球体を配置します。
> 
> ```
> const marker = BABYLON.MeshBuilder.CreateSphere(
>     "site",
>     {
>         diameter: 0.8
>     },
>     scene
> );
> 
> marker.position = geoToVector3(
>     lat,
>     lon,
>     100.3
> );
> ```
> 
> 地点数が200程度なら個別メッシュでも十分扱えますが、ThinInstanceを使えばさらに効率化できます。
> 
> 地点には次のような情報を持たせると、シミュレーションへの発展が容易になります。
> 
> | プロパティ          | 内容      |
> | -------------- | ------- |
> | id             | H3セルID  |
> | latitude       | 緯度      |
> | longitude      | 経度      |
> | prefectureCode | 都道府県コード |
> | prefectureName | 都道府県名   |
> | neighbors      | 隣接地点    |
> | owner          | 所有者・所属  |
> | value          | 地点の価値   |
> 
> # 5. 格子点の扱いについて
> 
> ここはゲームやシミュレーションに利用するなら、最初に決めておいた方がよい部分です。
> 
> 六角形格子には、大きく2種類の地点の考え方があります。
> 
> [Interactive Hexagon Grid Tutorial Part 1 - Intro](https://images.openai.com/static-rsc-4/SPU3j5WfD6AvygkQC42xvKvvmd276ED3amalZVoURvPRjilBYjs24o1hC0mBx__OAvWMTrZt9nmkMWxGF-j7T-pWZUFnHo2rC_HUUw1bhY34OTiusrrk5CW_Hv2F4KXLw6Sjxuqrg8em9DxjVz3cZZxJUickAumG1qORJgwmV0I?purpose=inline)
> 
> A. 六角形の中心
> 
> おすすめ
> 
> 1セルにつき1地点。地点間の隣接関係を管理しやすい。
> 
> [Hex Grids and Cube Coordinates](https://images.openai.com/static-rsc-4/bGl7noDCLkHRogMJFxJX0_U7m6QPWicna3Ut1yrsr1BLBRik7lMmFUqukXXtShU-G_4foM5PCnF05EeFyghgkIFwQfIzdx6jcVsYwJIDVPzImtJWK9vQWTiBqVmjgY5hKaYcX82yH6qUKQCPf_PbjLTAEsdPHZF8xCksyC0ApuU?purpose=inline)
> 
> B. 六角形の頂点
> 
> 格子の交点を地点とする。隣接する3つの六角形で頂点を共有する。
> 
> 今回の用途では、Aの六角形の中心を「地点」とする設計がよいと思います。
> 
> 理由は、地点単位で所有者、人口、資源、移動経路などを管理しやすいからです。
> 
> また、都道府県境界付近の処理については、次のルールをおすすめします。
> 
> - 地点の中心が都道府県内なら、その都道府県の地点として採用する。
> - 境界をまたぐ六角形も、そのまま表示する。
> - 都道府県の外にある中心点は採用しない。
> - 小さな島や小面積の都道府県で地点が0個になった場合は、別途代表地点を追加する。
> 
> 六角形そのものを都道府県境界で切り取る必要はありません。地点の判定だけであれば、中心点の内外判定で十分です。
> 
> # 6. どの方法を採用するべきか
> 
> 比較すると以下のようになります。
> 
> | 比較項目      | H3 | 独自六角形    |
> | --------- | -- | -------- |
> | 球面との相性    | ◎  | △        |
> | 一辺30kmの指定 | △  | ◎        |
> | 格子の均一性    | △  | ◎（投影平面上） |
> | 隣接地点の取得   | ◎  | 自前実装     |
> | 地点のID管理   | ◎  | 自前実装     |
> | 都道府県内の抽出  | ◎  | ◎        |
> | 全球への拡張    | ◎  | △        |
> | 実装の容易さ    | ◎  | ○        |
> 
> ## 私のおすすめ構成
> 
> 今回の目的なら、次の組み合わせを推奨します。
> 
> 推奨構成
> 
> H3 + GeoJSON + Babylon.js
> 
> | 項目      | 採用方式              |
> | ------- | ----------------- |
> | 都道府県境界  | 国土数値情報 N03        |
> | 地理データ形式 | GeoJSON           |
> | 格子生成    | H3                |
> | H3解像度   | Resolution 4      |
> | 平均六角形辺長 | 約26km             |
> | 地点の定義   | 六角形の中心            |
> | 地点抽出    | 都道府県内の中心点         |
> | 地球の表示   | Babylon.js Sphere |
> | 県境の表示   | LineSystem        |
> | 格子の表示   | LineSystem        |
> | 地点マーカー  | ThinInstance      |
> 
> この構成であれば、将来の拡張も容易です。
> 
> 例えば、
> 
> - 地点間を六角形の隣接関係で接続する。
> - 地点間に移動ルートを設定する。
> - 地点ごとに人口や標高を保持する。
> - 都道府県ごとに色分けする。
> - 所有者に応じて地点の色を変える。
> - 地点の価値や移動コストを設定する。
> - 日本以外の国や大陸にも同じ仕組みを適用する。
> 
> といった機能を追加できます。
> 
> 最後に、設計上確認しておきたい点が1つあります。
> 
> 今回の「30km」は、どちらを想定しているでしょうか。
> 
> 30kmの基準
> 
> A. 六角形の一辺が約30km
> 
> 隣接する地点間は約52kmになる。
> 
> B. 地点（中心点）同士が約30km間隔
> 
> 六角形の一辺は約17.3kmになる。
> 
> この条件で進める
> 
> 
::::


```md
日本地図において、h3-js の解像度(res)=6 のサイズで、標高を取得する方法は？
取得したデータは babylon.js で使う想定。
```

::::details 生成AI回答(Claude)

> 日本全域を対象にするなら、国土地理院の数値標高モデル（DEM）を取得し、H3の解像度6（res=6）のセル単位に標高を集約する方法がおすすめです。
> 
> Babylon.jsで利用するのであれば、最終的に次のようなデータを作成すると扱いやすくなります。
> 
> ```
> {
>   "h3": "862f...",
>   "lat": 35.68,
>   "lon": 139.76,
>   "elevation": 42.5,
>   "minElevation": 12.3,
>   "maxElevation": 86.1
> }
> ```
> 
> ここで、`elevation` はセル内の平均標高、`minElevation` と `maxElevation` はセル内の最低・最高標高です。実際の値は取得したDEMのサンプルから計算します。
> 
> ## 1. H3 res=6 の大きさ
> 
> H3の解像度6は、平均で次のサイズです。
> 
> | 項目      | サイズ        |
> | ------- | ---------- |
> | 平均セル面積  | 約36.13 km² |
> | 平均辺長    | 約3.72 km   |
> | 平均直径の目安 | 約7.4 km    |
> 
> [image](https://www.google.com/s2/favicons?domain=https://h3geo.org\&sz=32)
> 
> H3+1
> 
> つまり、日本地図をres=6で分割すると、約数km単位の地形データになります。
> 
> このサイズなら、Babylon.jsで日本全体の地形を表示したり、H3セルごとの標高を使ったシミュレーションを実装したりするのに適しています。
> 
> ## 2. 標高データの取得元
> 
> おすすめは、国土地理院 が公開している数値標高モデルです。
> 
> [基盤地図情報ダウンロードサービス](https://service.gsi.go.jp/kiban/app/?utm_source=chatgpt.com)
> 
> 主なデータは以下のとおりです。
> 
> | DEM    | 元データ    | 間隔・精度の概要                |
> | ------ | ------- | ----------------------- |
> | DEM1A  | 航空レーザ測量 | 約1m、条件を満たす場合RMS誤差0.3m以内 |
> | DEM5A  | 航空レーザ測量 | 約5m、RMS誤差0.3m以内         |
> | DEM5B  | 写真測量    | 約5m、RMS誤差0.7m以内         |
> | DEM5C  | 写真測量    | 約5m、RMS誤差1.4m以内         |
> | DEM10B | 地形図の等高線 | 約10m、RMS誤差5m以内          |
> 
> DEM1A・DEM5Aなどは整備範囲が限られます。一方、DEM10Bは日本全国を対象としています。
> 
> [image](https://www.google.com/s2/favicons?domain=https://service.gsi.go.jp\&sz=32)
> 
> 国土地理院オンライン閲覧所+1
> 
> 
> 
> 日本全域を一貫して処理する最初の試作では、DEM10Bを使うのが簡単です。局所的に精度を上げたい場合は、DEM1A・DEM5Aなどを優先して使い、データがない場所はDEM10Bで補完する方法が考えられます。
> 
> ## 3. 取得方法は2通り
> 
> ### 方法A：緯度・経度から標高を取得するAPI
> 
> 国土地理院には、緯度・経度を指定して標高を取得するプログラムがあります。
> 
> [国土地理院：サーバサイドで経緯度から標高を求めるプログラム](https://maps.gsi.go.jp/development/elevation_s.html?utm_source=chatgpt.com)
> 
> URLの形式は次のとおりです。
> 
> ```
> https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=139.76&lat=35.68&outtype=JSON
> ```
> 
> レスポンスには `elevation` という標高値が含まれます。データがない場合は `-----` が返ります。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図
> 
> 
> 
> Babylon.js側で試す場合は、次のような関数で取得できます。
> 
> ```
> async function getElevation(lat, lon) {
>     const url = new URL(
>         "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php"
>     );
> 
>     url.search = new URLSearchParams({
>         lat: String(lat),
>         lon: String(lon),
>         outtype: "JSON"
>     });
> 
>     const response = await fetch(url);
> 
>     if (!response.ok) {
>         throw new Error(`HTTP Error: ${response.status}`);
>     }
> 
>     const data = await response.json();
>     const elevation = Number(data.elevation);
> 
>     return Number.isFinite(elevation) ? elevation : null;
> }
> ```
> 
> H3のセル中心の標高を取得するなら、次のようになります。
> 
> ```
> const res = 6;
> 
> async function getH3Elevation(h3Index) {
>     const [lat, lon] = h3.cellToLatLng(h3Index);
> 
>     return {
>         h3: h3Index,
>         lat,
>         lon,
>         elevation: await getElevation(lat, lon)
>     };
> }
> ```
> 
> この方法は、特定のH3セルの標高を確認する試作には便利です。
> 
> ただし、日本全域の多数のセルに対して個別にAPIを呼び出すのは効率的ではありません。このAPIは試験公開のプログラムなので、大量取得に使うことはおすすめしません。
> 
> ### 方法B：国土地理院の標高タイルを取得する
> 
> 日本全域のH3データを作るなら、こちらがおすすめです。
> 
> 国土地理院は標高を256×256ピクセルのタイルとして公開しています。
> 
> 標高タイルにはPNG形式とテキスト形式がありますが、現在はPNG形式を使うのがよいです。テキスト形式は2024年10月から更新が停止されています。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図+1
> 
> 
> 
> 標高タイルのURLは次の形式です。
> 
> ```
> https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png
> ```
> 
> これはDEM10Bです。
> 
> ほかにも、次のタイルがあります。
> 
> | タイル         | 元データ   |
> | ----------- | ------ |
> | `dem1a_png` | DEM1A  |
> | `dem5a_png` | DEM5A  |
> | `dem5b_png` | DEM5B  |
> | `dem5c_png` | DEM5C  |
> | `dem_png`   | DEM10B |
> 
> それぞれの最大ズームレベルは、DEM1Aが17、DEM5A・5B・5Cが15、DEM10Bが14です。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図+1
> 
> 
> 
> 例えばDEM10Bのズームレベル14なら、次のURLになります。
> 
> ```
> https://cyberjapandata.gsi.go.jp/xyz/dem_png/14/14547/6463.png
> ```
> 
> このPNG画像は通常の地図画像とは異なり、RGB値に標高が格納されています。
> 
> RGB値から標高を復元する計算式
> 
> 国土地理院の仕様は次のとおりです。
> 
> \\[ x=65536R+256G+B \\]
> 
> \\[ h = \begin{cases} x \times 0.01 & (x < 2^{23})\\\ \text{無効値} & (x = 2^{23})\\\ (x-2^{24})\times 0.01 & (x > 2^{23}) \end{cases} \\]
> 
> 単位はメートルです。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図
> 
> 
> 
> JavaScriptでは次のように実装できます。
> 
> ```
> function decodeElevation(r, g, b) {
>     const value = r * 65536 + g * 256 + b;
> 
>     // 標高データなし
>     if (value === 0x800000) {
>         return null;
>     }
> 
>     if (value < 0x800000) {
>         return value * 0.01;
>     }
> 
>     return (value - 0x1000000) * 0.01;
> }
> ```
> 
> これでPNG画像のピクセルから標高を取得できます。
> 
> ## 4. H3セルと標高タイルを結び付ける
> 
> 処理の流れは次のようになります。
> 
> 日本の境界データ（GeoJSON）
> 
> h3-jsでres=6のセルを生成
> 
> セル中心・セル内部のサンプル地点を生成
> 
> 国土地理院の標高PNGタイルを取得
> 
> RGBから標高を復元・セル単位に集計
> 
> H3インデックス＋標高データをJSON化
> 
> Babylon.jsで地形表示
> 
> ### H3セルの生成
> 
> h3-jsでは `polygonToCells()` を使えます。
> 
> ```
> const res = 6;
> 
> // GeoJSONのポリゴン座標は [経度, 緯度]
> const cells = h3.polygonToCells(
>     japanPolygon,
>     res,
>     true
> );
> ```
> 
> `polygonToCells()` はポリゴン内部に中心点が存在するセルを返します。海岸線付近で、セルの一部が日本の陸地に重なるケースも含めたい場合は、隣接セルも調べて陸地との交差判定を行います。
> 
> [image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)
> 
> GitHub
> 
> 
> 
> ### 標高の集計方法
> 
> ここは重要です。
> 
> H3セルの標高を、単純にセル中心の1点だけで決める方法もありますが、それでは山や谷の起伏を十分に表現できません。
> 
> おすすめは、次のようなサンプリングです。
> 
> [Full article: Ocean surface currents estimated from satellite remote sensing data based on a global hexagonal grid](https://images.openai.com/static-rsc-4/EwmiBNnUNRpgvSklStce4iDQaNVFHipF6BP58HnvVXUKOKWfqtjD9Ydwo5HH7X1mdzZ7jRQpU-xF4VncpbYOi6cbEFmJqB9sWgSiWXVLUwkH-d779eyzpe7wO6sTYyOekECww6pFv5rZoFx5NdLcbhswHaYnAQrS2Hdsdf3KTeM?purpose=inline)
> 
> [tandfonline.com](https://www.tandfonline.com/doi/full/10.1080/17538947.2023.2192003?utm_source=chatgpt.com)
> 
> 7点サンプリングのイメージ
> 
> - 中心点：1点
> - 中心から各頂点方向に向かう途中：6点
> - 合計：7点
> 
> 7点の標高から次の値を計算します。
> 
> ```
> {
>     elevation: 平均標高,
>     minElevation: 最低標高,
>     maxElevation: 最高標高
> }
> ```
> 
> これなら、H3セルごとに地形の起伏もある程度表現できます。
> 
> 海岸付近では、海上のサンプルを除外して陸地だけで平均を計算することをおすすめします。また、7点による最低・最高標高は、セル内の真の極値ではなくサンプル点の範囲です。
> 
> ## 5. PNGタイルから標高を取得するJavaScript
> 
> Babylon.jsのブラウザ上で処理する場合、緯度・経度からXYZタイルとピクセル位置を求めます。
> 
> ```
> function latLonToTilePixel(lat, lon, z) {
>     const n = 2 ** z;
> 
>     const fx = (lon + 180) / 360 * n;
> 
>     const latRad = lat * Math.PI / 180;
> 
>     const fy = (
>         1 - Math.asinh(Math.tan(latRad)) / Math.PI
>     ) / 2 * n;
> 
>     const x = Math.floor(fx);
>     const y = Math.floor(fy);
> 
>     const px = Math.floor((fx - x) * 256);
>     const py = Math.floor((fy - y) * 256);
> 
>     return { x, y, px, py };
> }
> ```
> 
> 次に、PNGタイルをダウンロードしてピクセルを読み取ります。
> 
> ```
> const DEM_Z = 11;
> const DEM_URL =
>     "https://cyberjapandata.gsi.go.jp/xyz/dem_png";
> 
> const tileCache = new Map();
> 
> async function getTilePixels(z, x, y) {
>     const key = `${z}/${x}/${y}`;
> 
>     if (!tileCache.has(key)) {
>         tileCache.set(key, (async () => {
>             const url = `${DEM_URL}/${z}/${x}/${y}.png`;
> 
>             const response = await fetch(url);
> 
>             if (!response.ok) {
>                 return null;
>             }
> 
>             const bitmap = await createImageBitmap(
>                 await response.blob()
>             );
> 
>             const canvas = document.createElement("canvas");
>             canvas.width = 256;
>             canvas.height = 256;
> 
>             const ctx = canvas.getContext("2d", {
>                 willReadFrequently: true
>             });
> 
>             ctx.drawImage(bitmap, 0, 0);
>             bitmap.close();
> 
>             return ctx.getImageData(
>                 0, 0, 256, 256
>             ).data;
>         })());
>     }
> 
>     return tileCache.get(key);
> }
> 
> async function getGsiElevation(lat, lon) {
>     const { x, y, px, py } =
>         latLonToTilePixel(lat, lon, DEM_Z);
> 
>     const pixels = await getTilePixels(DEM_Z, x, y);
> 
>     if (!pixels) {
>         return null;
>     }
> 
>     const index = (py * 256 + px) * 4;
> 
>     const r = pixels[index];
>     const g = pixels[index + 1];
>     const b = pixels[index + 2];
> 
>     return decodeElevation(r, g, b);
> }
> ```
> 
> この実装では、一度取得したタイルをキャッシュするようにしています。
> 
> 同じタイル内に複数のH3セルやサンプル地点があれば、再ダウンロードせずに利用できます。
> 
> `DEM_Z = 11` は日本全体を扱う場合の初期設定例です。日本付近では1ピクセルがおよそ60mになります。より細かい標高を使いたい地域では、12や13に上げることもできます。
> 
> なお、低いズームレベルの標高タイルは、上位ズームの4画素の平均を使って作成されるため、元のDEMと完全に同じ値にはなりません。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図
> 
> 
> 
> ### H3セルの標高を集計する
> 
> 次の関数で、セル中心と各頂点方向の6点から標高を取得できます。
> 
> ```
> async function getH3CellElevation(h3Index) {
>     const [lat, lon] = h3.cellToLatLng(h3Index);
> 
>     const boundary = h3.cellToBoundary(h3Index);
> 
>     // 中心1点 + 頂点方向の中間地点
>     const points = [
>         [lat, lon],
>         ...boundary.map(([vLat, vLon]) => [
>             (lat + vLat) / 2,
>             (lon + vLon) / 2
>         ])
>     ];
> 
>     const heights = await Promise.all(
>         points.map(([pLat, pLon]) =>
>             getGsiElevation(pLat, pLon)
>         )
>     );
> 
>     const valid = heights.filter(
>         v => v !== null && Number.isFinite(v)
>     );
> 
>     if (valid.length === 0) {
>         return {
>             h3: h3Index,
>             lat,
>             lon,
>             elevation: null,
>             minElevation: null,
>             maxElevation: null,
>             sampleCount: 0
>         };
>     }
> 
>     return {
>         h3: h3Index,
>         lat,
>         lon,
> 
>         elevation:
>             valid.reduce((sum, v) => sum + v, 0)
>             / valid.length,
> 
>         minElevation: Math.min(...valid),
>         maxElevation: Math.max(...valid),
> 
>         sampleCount: valid.length
>     };
> }
> ```
> 
> これは簡易的な7点サンプリングです。海岸付近では陸地内の地点だけを集計するようにしてください。
> 
> なお、全国分を処理するときは、セルごとに無制限に `Promise.all()` を実行せず、数件ずつ並列処理するなどの制御を入れるのが適切です。
> 
> ## 6. Babylon.jsでの利用方法
> 
> 生成したJSONは、次のような形式で保存しておくと便利です。
> 
> ```
> [
>   {
>     "h3": "862f...",
>     "lat": 35.68,
>     "lon": 139.76,
>     "elevation": 42.5,
>     "minElevation": 12.3,
>     "maxElevation": 86.1,
>     "sampleCount": 7
>   }
> ]
> ```
> 
> Babylon.jsでは次のような使い方ができます。
> 
> | 利用方法        | 使用する標高    |
> | ----------- | --------- |
> | H3セルの高さを変える | 平均標高      |
> | セルの色を変える    | 平均標高      |
> | 山岳地帯を強調する   | 最高標高      |
> | 平地・山岳の判定    | 最大標高－最低標高 |
> | 地形の起伏を表現する  | 複数サンプルの標高 |
> 
> 例えば、標高による色分けなら、
> 
> - 0～100m：低地
> - 100～500m：丘陵・台地
> - 500～1,000m：山地
> - 1,000m以上：高山地帯
> 
> といった分類ができます（ゲーム用の仮の分類基準です）。
> 
> なお、標高値はメートル単位で保持し、Babylon.jsで表示するときに別途高さ倍率を適用すると、実際の地形スケールと表示上の誇張を分離できます。
> 
> ## 7. 日本全域のデータを作る際の注意
> 
> 今回の用途では、取得方法を次のように使い分けるのがよいと思います。
> 
> | 用途           | 推奨方法          |
> | ------------ | ------------- |
> | 特定地点の標高確認    | 標高API         |
> | 一部地域の試作      | PNG標高タイル      |
> | 日本全域の一括データ生成 | 基盤地図情報のGMLデータ |
> | 特定地域の詳細な地形   | DEM1A・DEM5Aなど |
> 
> 日本全域を何度も処理するのであれば、基盤地図情報からGML形式のDEMをダウンロードし、オフラインでH3セルに集約する方法が堅実です。ダウンロードサービスは利用者登録制です。
> 
> [image](https://www.google.com/s2/favicons?domain=https://service.gsi.go.jp\&sz=32)
> 
> 国土地理院オンライン閲覧所+1
> 
> 
> 
> また、国土地理院の標高データは地表面の標高であり、建物や高架橋の高さは含みません。水域では欠損値や不正確な値が存在する場合もあります。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図
> 
> 
> 
> 地理院タイルを利用する場合は、出典として「国土地理院」または「地理院タイル」を明記し、地理院タイル一覧へのリンクを付けます。
> 
> [image](https://www.google.com/s2/favicons?domain=https://maps.gsi.go.jp\&sz=32)
> 
> 地理院地図
> 
> 
> 
> ## 私のおすすめの実装方針
> 
> 今回の目的なら、以下の仕様から始めるのがよいと思います。
> 
> ## 日本全国・H3標高データ
> 
> 推奨構成
> 
> | 項目       | 設定           |
> | -------- | ------------ |
> | 対象範囲     | 日本全国         |
> | H3解像度    | 6            |
> | 標高データ    | 国土地理院 DEM10B |
> | 初期サンプリング | 7点／セル        |
> | 集計値      | 平均・最低・最高     |
> | 出力形式     | JSON         |
> | 表示       | Babylon.js   |
> | 取得・集計    | オフラインで事前処理   |
> 
> 将来の拡張
> 
> DEM5A・DEM1Aなどを追加して、精度の高い地域だけ標高データを差し替えられる構成にしておくと便利です。
> 
> 特に重要なのは、H3のセルデータと標高データを分離して保存することです。
> 
> そうしておけば、後からH3解像度を変えたり、標高データを更新したりしても、Babylon.js側の地形表示プログラムを大きく変更する必要がありません。
> 
::::

### データ生成

方針が決まったので、次に標高データを作成します。
今回は、Pythonを使ってH3セルごとの標高を集計し、JSON形式で出力することにしました。
生成AIを利用して、PythonでのH3の扱い方や、標高データを取得するスクリプトを作成しました。
生成したJSONをBabylon.jsから読み込み、地図の描画に利用します。


### データ描画

Pythonで作成した japan_h3_res6_elevation.json をBabylon.jsで読み込みます。

このJSONには、H3セルのID、中心点の緯度・経度、標高を格納しています。

- h3：h3-jsのセルID（H3 Index）
- NS：緯度（Latitude）
- EW：経度（Longitude）
- H：標高（Elevation）

データの一部を抜粋すると、次のようになります。

```json
{
    "cells": [
        {
            "h3": "862e01207ffffff",
            "NS": 39.3017163,
            "EW": 141.8538368,
            "H": 243.9
        }
   ]
}
```

出来上がったコードに、経度の表示方向やノードサイズなどの微調整を加えたものが、上記Playgroundのサンプルです。

また、Playground内のJavaScriptの566行目付近を変更すると、ノードの表示間隔、H3の解像度を切り替えられます。
今回の標高データはResolution 6で作成していますが、表示時には親セルを取得することで、Resolution 5や4の間隔でノード(地点)を配置できます。

```js
// h3-js の res=5 でノード配置
const parentIndex = h3Api.cellToParent(cell.h3, 5);
// h3-js の res=4 (間隔広め) でノード配置
// const parentIndex = h3Api.cellToParent(cell.h3, 4);
```

![](https://static.zenn.studio/user-upload/d794885f8903-20261218.jpg)
*H3 Resolution 5：地点を細かく配置した場合*

![](https://static.zenn.studio/user-upload/c1ea7b7b2ecd-20261218.jpg)
*H3 Resolution 4：地点の間隔を広くした場合*


## まとめ・雑感


以前、[Babylon.js：都道府県ドミニオン（戦略SLG）](https://zenn.dev/fnamuoo/articles/558d063126a130) という、日本地図を使ったゲームを作りました。この発展として次を構想していました。

- 地点の配置を工夫すれば、県や市区町村より細かい単位のゲームも作れるのではないか。
- せっかくなら、土地の標高も反映してみたい。

今回は、H3で日本地図を地点に分割し、国土地理院の標高データを組み合わせて、Babylon.jsで球面上に表示するところまで実装できました。

さらに発展させたいところですが、今回の知見に関して、どうしても気になることができたので、続きは一旦保留とします。


