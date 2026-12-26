# tobe

一言の頼みが、日本の地図の上を飛ぶツアーになる。リンクを開くと、飛行が自動で始まる。試作中。

合格の一本: **[根室から稚内まで、海岸線を40秒で低く飛べ](https://dwg7.unopengis.org/tobe/)**（[English](https://dwg7.unopengis.org/tobe/?lang=en)）

*tobe ("fly!" in Japanese) turns a one-line request into a flight over a map of Japan. The link is the request itself, such as [`#from-Sapporo/to-Shiraoi/by-JR/fly`](https://dwg7.unopengis.org/tobe/#from-Sapporo/to-Shiraoi/by-JR/fly). To get one, give [these instructions](https://dwg7.unopengis.org/tobe/ask/?lang=en) to an AI assistant and say where you want to fly.*

## 使い方

### 生成AIに頼む

1. [頼み方のページ](https://dwg7.unopengis.org/tobe/ask/)で、説明をコピーする。
2. いつもの生成AIに貼り、続けて「札幌から白老までJRで行きます」のように頼みを書く。
3. 返ってきたリンクを開く。

### 自分で書く

リンクは、頼みの文そのもの。`#` の後に書き、最後を「飛べ」（英語なら `fly`）で結ぶ。

| 頼み | リンク |
|---|---|
| 海岸に沿う | [`#根室から/知床岬/網走を回って/宗谷岬/稚内まで/海岸線を/40秒で/低く/飛べ`](https://dwg7.unopengis.org/tobe/#根室から/知床岬/網走を回って/宗谷岬/稚内まで/海岸線を/40秒で/低く/飛べ) |
| 線路に沿う | [`#札幌から/白老まで/JRで/飛べ`](https://dwg7.unopengis.org/tobe/#札幌から/白老まで/JRで/飛べ) |
| 島を一周する | [`#佐渡島を一周/飛べ`](https://dwg7.unopengis.org/tobe/#佐渡島を一周/飛べ) |
| 空港から空港へ、滑走路に沿って | [`#新千歳から成田まで飛べ`](https://dwg7.unopengis.org/tobe/#新千歳から成田まで飛べ) |
| まっすぐ飛ぶ | [`#東京から/富士山/名古屋まで/飛べ`](https://dwg7.unopengis.org/tobe/#東京から/富士山/名古屋まで/飛べ) |
| 英語で書く | [`#from-Tokyo/Mt.-Fuji/to-Nagoya/fly`](https://dwg7.unopengis.org/tobe/#from-Tokyo/Mt.-Fuji/to-Nagoya/fly) |

- 必ず要るのは、出発、到着、「飛べ」だけ。秒数と見どころは、書かなければページが決める。
- 飛べるのは日本の中だけ。市町村、岬、島、湖、山、駅のほか、城、寺、橋、温泉、空港、球場など約1万の名所を、ふだんの呼び名でも引ける。表にない所は `じいちゃんち@39.330,141.530` のように、名前の後に @緯度,経度 を付ければ飛べる。
- 見たい所が一つだけなら `#姫路城を回って/飛べ`。
- 飛べない頼みは、理由と直し方を出して止まる。

くわしい書式と、この形を選んだ理由は [docs/ask.md](docs/ask.md)。

### 気象通報ツアー

**[/tobe/tsuho/](https://dwg7.unopengis.org/tobe/tsuho/)** を開くと、いちばん新しい観測と天気図から組んだ気象通報を、石垣島から稚内まで読み上げの順に飛び回り、最後に天気図を描く。右上のボタンで、読み上げの声が出る（はじめは消してある）。頼みは書かなくてよい。約4分半、約90MB。くわしくは [docs/tsuho.md](docs/tsuho.md)。

### 見ているとき

画面を押すと止まり、もう一度押すと続く。スペースキーでも同じ。端末で「視差効果を減らす」を選んでいると、自動では始まらず、ボタンを押すと飛ぶ。

確かめるための印は、`#` の前に付ける（例 `/tobe/?info#佐渡島を一周/飛べ`）。

| 印 | すること |
|---|---|
| `?info` | 飛び終えた後に、待ち時間やコマ数などの数字を出す |
| `?fresh` | 端末に残ったタイルを使わない |
| `?wait` | 自動で始めない |
| `?lang=en` | 画面の言葉を英語にする（`ja` なら日本語） |

## 仕組み

サーバーで動くプログラムはない。置いてあるのは静的なファイルだけで、頼みを読むことから軌道の計算まで、開いた人のブラウザの中で行う。頼みは `#` の後ろにあるので、サーバーには送られない。ページは生成AIを呼ばない。生成AIの仕事は、言葉をリンクに直すところまで。

```mermaid
flowchart TD
  A["リンク<br>#札幌から/白老まで/JRで/飛べ"] -->|ask.js| B["頼み<br>出発、到着、見どころ、沿うもの、秒数"]
  B -->|place.js、route.js、rail.js、plan.js| C["計画<br>通る線と、見せる所"]
  C -->|fit.js| D{"その秒数で<br>景色が読めるか"}
  D -->|いいえ| X["秒数を延ばすか<br>理由と直し方を出して止まる"]
  D -->|はい、direct.js| E["飛び方<br>高さ、時間の配分、回り方"]
  E -->|follow.js| F["軌道<br>0.05秒ごとのカメラの位置と向き"]
  F -->|michiyuki| G["検査"]
  G -->|tiles.js| H["タイルを、使う順に先に取る"]
  H --> I["飛ぶ"]
```

1. **頼みを読む。** 書かれた意図だけを取り出す。高さや角度はリンクに書かせない。城や橋などには、生成AIが知っている位置の見当を添えさせる。言葉をまちがえない仕事は生成AIに、位置を確かめる仕事はページに分けている。最後の「飛べ」がなければ、途中で切れたリンクとして止まる。
2. **計画する。** 地名、名所、駅の表で場所を引き（表にない所だけ、添えられた位置を使う）、海岸、線路、直線のどれかで結ぶ。見どころが書かれていなければ、道のそばの岬、市、山などから選ぶ。
3. **間に合うか確かめる。** 速すぎて景色が読めないなら、任された秒数は延ばす。頼まれた秒数は勝手に変えず、何秒なら飛べるかを答えて止まる。
4. **演出を決める。** 離れた所の間は高く速く、見どころでは低く遅く。画面の中の流れの速さがそろうように、高さと時間を配る（van Wijk と Nuij の方法、2003年）。岬は海の側を回って突端を見せ、街は周りを回る。鉄道では、回らずに線路の上を行く。
5. **軌道にして検査する。** 粗い標高を先に取り、0.05秒ごとのカメラの位置と向きを作る。地面から300m未満に近づく所や、標高のわからない所があれば、飛ばない。
6. **先に取って、飛ぶ。** 軌道が先に決まっているので、どの時刻にどのタイルが要るかがわかる。使う順に取り、間に合う見込みが立ったら飛び始める。

地図は MapLibre GL JS、カメラの再生と検査、飛ぶ前に取る粗い標高は [michiyuki](https://github.com/dwg7/michiyuki)。改善の提案は、[michiyuki の issue](https://github.com/dwg7/michiyuki/issues) に書く。

## 部品

それぞれが一つの仕事だけをする。右の列は、その部品がわざと知らないこと。

| src/ | すること | 知らないこと |
|---|---|---|
| **頼みから計画まで** | | |
| ask.js | リンクを読み、書かれた意図を取り出す。逆に、頼みをリンクに戻す | 地名、地図 |
| place.js | 地名から場所を引く。日本語、かな、ローマ字、英語 | 地図、リンク |
| atlas.js、called.js | 地名、名所、駅、添えられた位置を、この順に引く。呼び名の一覧 | 地図、リンク |
| circle.js | 場所一つを、一回りして見せる飛び方 | 地名、リンク |
| also.js、stops.js | 表にない通称と、駅の英字名を足す | |
| route.js | 海岸か、まっすぐか、線路で、道の線を引く | 時刻、地図 |
| rail.js | 駅を決め、駅と駅の間の線路をたどる | 地図、時刻 |
| plan.js | 何を見せるかを決める。だめなら、理由と直し方 | 画面、時刻の割り振り |
| airport.js | 出発と到着が空港を指すかを決める | 地図、時刻 |
| fit.js | その秒数で飛べるか。だめなら何秒要るか | 画面、通信 |
| journey.js | リンクから、計画と海の面をそろえる。データはここで取る | 画面 |
| flight.js | 頼みのないときに飛ぶ、最初の一本の計画 | 地図、画面 |
| **計画から軌道まで** | | |
| direct.js | 計画から飛び方を決める。目で決めた高さや秒数は、ここにある | 地図、画面 |
| round.js | 岬や街の周りを回る円弧を決める | 時刻 |
| line.js | 道の線を、高さに合わせてならす | 時刻 |
| glide.js | 滑走路から上がり、滑走路へ降りる区間の、高さと進み方を決める | 地図、画面 |
| pace.js | 高さと時間を配り、決まった秒数に収める | 緯度経度 |
| follow.js | 飛び方と線と地面から、michiyuki の `stops` で軌道を作る。滞在の配り方をいくつか試し、いちばんよく映るものを選ぶ | 通信 |
| longer.js | 頼まれた見どころがぜんぶ見える、いちばん短い秒数を探す | 画面、通信 |
| compile.js | 滑走路のある道、一回り、出発した所へ戻る道の軌道を作る。秒数が足りるかの見積もりにも使う | 画面、通信 |
| **画面** | | |
| tiles.js | タイルを使う順に先に取る | 地図、軌道 |
| album.js | どの配信元の写真を、どの縮尺と高さで使うかを決める | 通信、画面 |
| develop.js | 衛星画像の色を、空中写真に寄せる | ほかのすべて |
| ranges.js | 大きなファイルの近い所への読み取りをまとめる | 中身の形、地図 |
| dials.js | コンパスとタコメーター。針はなめらかに動く | 旅、時刻 |
| skin.js | 写真を、夜の色の地図に切り替える | 旅、時刻 |
| scrub.js | 画面の下端を横に引いて、早送りと巻き戻し | 地図、旅 |
| lens.js | 縦長の画面に合わせて、画角を決める | 地図 |
| note.js | 地名を出す時を決める | 地図 |
| words.js | 日本語と英語の言葉 | ほかのすべて |
| stage.js | 舞台。旅を一つ受け取り、検査し、待ち、飛ばす | 頼みの書き方 |
| app.js | リンクの旅を、舞台に渡す | |
| **気象通報（src/tsuho/）** | | |
| bulletin.js | 気象庁の放送原稿を取り、各地の天気、船舶、漁業気象に分ける | 地図、時刻、画面 |
| opening.js | 冒頭、つなぎ、結びの言葉を決める | 画面、声 |
| now.js | 気象庁の観測と実況天気図から、原稿と同じ形の通報を組む | 地図、画面 |
| course.js | 各地を、読み上げの順に訪ねる飛び方を決め、軌道にする | 通信、画面 |
| symbol.js | 日本式の天気記号を描く | 原稿、地図 |
| chart.js | 天気図を、いつ、どこへ描くかを決めて描く | 通信、原稿の形 |
| speech.js | 原稿の一行を、放送のように読む言葉に直す | 声、画面、時刻 |
| voice.js | 端末の声で読む。はじめは消してある | 何を読むか、画面 |
| air.js | 風、雨、雪、霧、日ざしを描く | 原稿、声 |
| trip.js | 上の七つから、気象通報の旅をそろえる | |

`data/` は、`tools/make-*.py` で作ったデータ。`src/prompt/` は、生成AIに渡す説明の元。

## 手元で動かす

    npm install
    npm test
    npm run build                        # site/ ができる
    python3 -m http.server -d site 8000  # http://localhost:8000/

画面なしで、頼みがどう飛ぶかだけを見る:

    node tools/tour.mjs '#札幌から/白老まで/JRで/飛べ'

## 文書

- [AGENTS.md](AGENTS.md): このリポジトリで作業するAIのための決まりと手順。人が直すときにも。
- [docs/ask.md](docs/ask.md): リンクの書式
- [docs/rail.md](docs/rail.md): 線路に沿う頼み
- [docs/airport.md](docs/airport.md): 空港から空港へ
- [docs/acceptance.md](docs/acceptance.md): 飛び方の受入条件
- [docs/tsuho.md](docs/tsuho.md): 気象通報ツアー
- [docs/status.md](docs/status.md): いまの状況、測った数字、残る仕事

## 出典

- 写真: 国土地理院 地理院タイル（全国最新写真、全国ランドサットモザイク画像）を加工。データソース: Landsat8画像（GSI,TSIC,GEO Grid/AIST）, Landsat8画像（courtesy of the U.S. Geological Survey）, 海底地形（GEBCO）。北海道の道では、国土地理院の写真を加工した kitaphoto17（stars.optgeo.org、CC BY 4.0）
- 標高: 国土地理院のデータを加工した mapterhorn-japan-bridge。高さは強調せず、そのまま（1倍）見せる。
- 海岸線: 地球地図日本 © 国土地理院（[dataofjapan/land](https://github.com/dataofjapan/land) の GeoJSON）を加工。サハリンなどは Natural Earth。`tools/make-coast.py` で作る。
- 地名: [地名集日本](https://www.gsi.go.jp/kihonjohochousa/gazetteer.html)（国土地理院・海上保安庁）を加工。CSV は [sorami/gazetter-of-japan](https://github.com/sorami/gazetter-of-japan) による。`tools/make-place.py` で作る。
- 名所: [旅行ログ用データ](https://github.com/rtcode337/travel-log-data)（rtcode337）の観光地の表から、名前と位置だけを使って加工。もとは フリー百科事典『ウィキペディア（Wikipedia）』（CC BY-SA 4.0）と Wikidata（CC0）。`tools/make-spot.py` で `data/spot.json` を作る。
- 政令指定都市の区: [Geolonia 住所データ](https://github.com/geolonia/japanese-addresses)（CC BY 4.0）を加工して `data/spot.json` に入れた。
- 鉄道: [国土数値情報（鉄道データ）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2023.html)（国土交通省、CC BY 4.0）2024年度版を加工。`tools/make-rail.py` で作る。
- 空港と滑走路: [OurAirports](https://ourairports.com/data/)（パブリックドメイン）を加工。`tools/make-airport.py` で `data/airport.json` を作る。
- 夜の色の地図（/tsuho/ の切り替え）: [国土地理院最適化ベクトルタイル](https://github.com/gsi-cyberjapan/optimal_bvmap)を、地理院のサーバーの PMTiles から直接読む。配色は [dwg7/bvmap](https://github.com/dwg7/bvmap) の bvmap-nightsky（記号は原本を改変）。国土地理院の公式な製品ではない。
- 気象通報（/tsuho/）: [気象庁 漁業気象通報（放送原稿）](https://www.data.jma.go.jp/yoho/gyogyou/)、[アメダス](https://www.jma.go.jp/bosai/amedas/)、[気象庁防災情報XML](https://xml.kishou.go.jp/)の地上実況図を加工して作る。天気図の陸は Natural Earth（`tools/make-chart.py`）。
- カメラ: [michiyuki](https://github.com/dwg7/michiyuki)（CC0）。地図: MapLibre GL JS（BSD-3-Clause）。

## ライセンス

tobe のために書いたコードと文書は [CC0 1.0](LICENSE)。許しを求めずに、自由に使ってよい。

次のものは CC0 の対象外で、それぞれの提供元の条件に従う。

- 上の「出典」にあるデータと、それを加工して入れてあるもの: `data/`、`src/coast.json`、`src/tsuho/station.json`、試験用の気象通報の原稿（`test/`）。鉄道の `data/rail.json` は CC BY 4.0 で、出典の記載が要る。名所の `data/spot.json` は CC BY-SA 4.0 で、出典を書き、加工したものも同じ条件で配る。
- 飛ぶときに読み込む写真と標高のタイル、気象通報。
- 外部の部品: MapLibre GL JS（BSD-3-Clause）、PMTiles（BSD-3-Clause、中で fflate、MIT）。`vendor/` の michiyuki と、気象通報の計器 maplibre-gl-tile-tachometer-control は、もとから CC0。

*The code and documents written for tobe are [CC0 1.0](LICENSE). Bundled and streamed data (place names, coastlines, railways, imagery, elevation, weather bulletins) and third-party software keep their own terms; see the sources listed above.*
