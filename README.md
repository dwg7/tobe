# tobe

「飛べ」。頼みを一言書くと、地図の上の飛行ツアーになる。試作中。

合格の一本: **[根室から稚内まで、海岸線を40秒で低く飛べ](https://dwg7.unopengis.org/tobe/)**（[English](https://dwg7.unopengis.org/tobe/?lang=en)）

いまは、この一本だけを飛ぶ。頼みをリンクに書く書式は、まだない。

## 部品

| ファイル | すること | 知らないこと |
|---|---|---|
| flight.js | この一本の意図。見どころ、高さ、秒数 | 地図、画面 |
| line.js | 海岸線を、高さに合わせてならす。見どころの周りを回る | 時刻 |
| pace.js | 離れた所の間は高く速く、見どころでは低く遅く。頼まれた秒数に収める | 緯度経度 |
| ground.js | 飛ぶ前に粗い標高を取り、地面の高さを答える | 軌道 |
| compile.js | 上の四つから、michiyuki の台本を作る | 画面、通信 |
| tiles.js | タイルを使う順に先に取る | 地図、軌道 |
| develop.js | 衛星画像の色を、空中写真に寄せる | ほかのすべて |
| note.js | 地名を出す時を決める | 地図 |
| words.js | 日本語と英語の言葉 | ほかのすべて |
| app.js | つなぐ。検査し、待ち、飛ばす | |

    npm install
    npm test
    npm run build    # site/

確かめるとき: `?info` 飛び終えた後に数字を出す。`?fresh` 端末に残ったタイルを使わない。`?wait` 自動で始めない。`?lang=en` 英語。

## 出典

- 写真: 国土地理院 地理院タイル（全国最新写真、全国ランドサットモザイク画像）を加工。データソース: Landsat8画像（GSI,TSIC,GEO Grid/AIST）, Landsat8画像（courtesy of the U.S. Geological Survey）, 海底地形（GEBCO）
- 標高: 国土地理院のデータを加工した mapterhorn-japan-bridge。高さは1.5倍で見せる。
- 海岸線: 地球地図日本 © 国土地理院（[dataofjapan/land](https://github.com/dataofjapan/land) の GeoJSON）を加工。サハリンなどは Natural Earth。`tools/make-coast.py` で作る。
- カメラ: [michiyuki](https://github.com/dwg7/michiyuki)（CC0）。地図: MapLibre GL JS（BSD-3-Clause）。
