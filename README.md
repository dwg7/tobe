# tobe

「飛べ」。頼みを一言書くと、地図の上の飛行ツアーになる。試作中。

合格の一本: **[根室から稚内まで、海岸線を40秒で低く飛べ](https://dwg7.unopengis.org/tobe/)**（[English](https://dwg7.unopengis.org/tobe/?lang=en)）

ほかの道も、リンクで頼める。生成AIに渡す説明は **[頼み方](https://dwg7.unopengis.org/tobe/ask/)** にある。書式と受入条件は [docs/ask.md](docs/ask.md)。

## 部品

| ファイル | すること | 知らないこと |
|---|---|---|
| ask.js | リンクを読み、書かれた意図を取り出す | 地名、地図 |
| place.js | 地名から場所を引く。日本語、かな、ローマ字、英語 | 地図、リンク |
| route.js | 二点を海岸かまっすぐで結ぶ | 時刻、地図 |
| plan.js | 上の三つから、何を見せるかを決める。だめなら理由と直し方 | 画面、時刻の割り振り |
| fit.js | 頼まれた秒数で飛べるか。だめなら何秒要るか | 画面、通信 |
| rail.js | 駅を決め、駅と駅の間の線路をたどる | 地図、時刻 |
| journey.js | リンクから、計画と海の面をそろえる | 画面 |
| flight.js | この一本の意図。見どころ、高さ、秒数 | 地図、画面 |
| line.js | 海岸線を、高さに合わせてならす。見どころの周りを回る | 時刻 |
| pace.js | 離れた所の間は高く速く、見どころでは低く遅く。頼まれた秒数に収める | 緯度経度 |
| ground.js | 飛ぶ前に粗い標高を取り、地面の高さを答える | 軌道 |
| compile.js | 上の四つから、michiyuki の台本を作る | 画面、通信 |
| tiles.js | タイルを使う順に先に取る | 地図、軌道 |
| album.js | どの配信元の写真を、どの縮尺と高さで使うかを決める | 通信、画面 |
| develop.js | 衛星画像の色を、空中写真に寄せる | ほかのすべて |
| note.js | 地名を出す時を決める | 地図 |
| weather.js | 気象庁の漁業気象通報を読み、地点の行と文に分ける | 地図、時刻、画面 |
| caption.js | 道に関わる言葉を選び、出す時を決める | 通信、画面 |
| words.js | 日本語と英語の言葉 | ほかのすべて |
| app.js | つなぐ。検査し、待ち、飛ばす | |

    npm install
    npm test
    npm run build    # site/

確かめるとき: `?info` 飛び終えた後に数字を出す。`?fresh` 端末に残ったタイルを使わない。`?wait` 自動で始めない。`?news` 気象通報を字幕に出す。`?lang=en` 英語。

## 出典

- 写真: 国土地理院 地理院タイル（全国最新写真、全国ランドサットモザイク画像）を加工。データソース: Landsat8画像（GSI,TSIC,GEO Grid/AIST）, Landsat8画像（courtesy of the U.S. Geological Survey）, 海底地形（GEBCO）。北海道の道では、国土地理院の写真を加工した kitaphoto17（stars.optgeo.org、CC BY 4.0）
- 標高: 国土地理院のデータを加工した mapterhorn-japan-bridge。高さは強調せず、そのまま（1倍）見せる。
- 海岸線: 地球地図日本 © 国土地理院（[dataofjapan/land](https://github.com/dataofjapan/land) の GeoJSON）を加工。サハリンなどは Natural Earth。`tools/make-coast.py` で作る。
- 地名: [地名集日本](https://www.gsi.go.jp/kihonjohochousa/gazetteer.html)（国土地理院・海上保安庁）を加工。CSV は [sorami/gazetter-of-japan](https://github.com/sorami/gazetter-of-japan) による。`tools/make-place.py` で作る。
- 鉄道: [国土数値情報（鉄道データ）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2023.html)（国土交通省、CC BY 4.0）2024年度版を加工。`tools/make-rail.py` で作る。
- 気象通報（`?news` を付けたときだけ）: 気象庁ホームページの漁業気象通報（放送原稿）。言葉は変えず、道に関わる所だけを出す。
- カメラ: [michiyuki](https://github.com/dwg7/michiyuki)（CC0）。地図: MapLibre GL JS（BSD-3-Clause）。
