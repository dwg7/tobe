# AGENTS.md

tobe で作業するAIのための決まりと手順。使い方、仕組み、部品の一覧は [README.md](README.md) にある。先に読む。

## 始める前に

- いまの状況と残る仕事は [docs/status.md](docs/status.md)。
- 触る所の文書を読む。リンクの書式は [docs/ask.md](docs/ask.md)、鉄道は [docs/rail.md](docs/rail.md)、空港は [docs/airport.md](docs/airport.md)、飛び方は [docs/acceptance.md](docs/acceptance.md)、気象通報は [docs/tsuho.md](docs/tsuho.md)。
- 大きな仕事は、目標と受入条件を docs/ に書いてから始める。

## 変えない決まり

持ち主が決めたこと。変えるなら、先に聞く。

- **地形は強調しない。** どこでも、いつも1倍。
- **長い移動は高く、見どころは低く近く。** 岬は突端を見せる。慌てて飛んでいる感じにしない。
- **リンクは頼みの文そのもの。** 高さ、角度、機械の項目名を入れない。位置は、名前の後の `@緯度,経度` だけ（場所の見当。表にある所は表の位置が勝つ。理由は docs/ask.md）。最後の「飛べ」（`fly`）は、切れていない印。
- **勝手に選ばない。** 同じ名前がいくつもあって、飛び抜けて知られた所も近い所もない、つながらない、速すぎるときは、理由と直し方を出して止まる。
- **気象通報は、ふだんの飛行に出さない。** 出すのは /tsuho/ だけ。原稿の言葉は変えない（地点の一行だけは、持ち主の指示で「の風」、四桁の hPa、℃ にする。docs/tsuho.md）。
- **日本語と英語の両方で動く。** 画面の言葉、止まる理由、生成AIへの説明は、いつも両方を直す。/tsuho/ だけは、いつも日本語（持ち主の指示）。
- **[michiyuki](https://github.com/dwg7/michiyuki) など、ほかのリポジトリのコードは変えない。** `vendor/` は写しなので、手で直さない。michiyuki への改善案は、[issue](https://github.com/dwg7/michiyuki/issues) に書く（持ち主の許しあり、2026-12-25）。同じ内容がないか先に確かめ、困った実例、michiyuki だけで動く再現、数字の受入条件を入れる。作り方は任せる。

## 書き方

- 部品は小さく保ち、README の表の「知らないこと」を守る。計算の部品には、画面も通信も入れない。だから `npm test` は画面なしで通る。
- コメントと文書は、短い、ふつうの日本語で書く。コミットの題は英語の命令形。
- 高さや秒数など、目で決めた飛び方の数字は `src/direct.js`（気象通報は `src/tsuho/course.js`）に置く。
- データを足すときは、利用条件を確かめ、出典を README と `src/index.html` の両方に書く。`data/` は手で直さず、`tools/make-*.py` で作り直す（shapely が要る。使い方と入力は、各ファイルの先頭）。
- コードと文書は CC0。データと外部の部品は対象外なので、足したら README の「ライセンス」にも書く。
- 公開リポジトリなので、鍵や、持ち主の個人の事情を書かない。

## 確かめる

| すること | 命令 |
|---|---|
| 試験 | `npm test` |
| 最初の一本を、受入条件で採点する | `npm run judge` |
| いろいろな頼みを、画面なしで通す | `node tools/tour.mjs`（一本だけなら、後ろに `'#…/飛べ'`） |
| ページを作る | `npm run build` |

- 計算の試験が通っても、絵が正しいとは限らない。公開の前に、ブラウザで開いて、最後まで飛ぶことを見る。
- 地図のタイル（cyberjapandata.gsi.go.jp、stars.optgeo.org）に届かない環境では、絵は確かめられない。その時は、見ていないと書く。
- ブラウザの画面が隠れていると、コマが落ちる。待ち時間とコマ数は、見えている画面で測る。
- 確かめたことと推測を分けて書く。測った数字は、画面の大きさなどの条件と一緒に docs/status.md に残す。

## つまずきやすい所

- `src/prompt/` を変えたら、生成AIに書かせたリンクを `test/written/claude.txt` に足す。本数は `test/ask.test.js` にも書いてある。
- `src/coast.json` は最初の一本だけのデータ。ほかの海岸の道は `data/shore/` を使う。
- 端末に残った古いデータを避ける印は、`build.mjs` が、並べてあるファイルの中身から作る。`data/` の、そこにないファイルだけを変えたときは、印が変わらない。並びに足す。

## michiyuki の新しい版を入れる

1. CHANGELOG.md を読み、`dist/michiyuki.js` と `dist/maplibre.js` を `vendor/` に写す。今の版は docs/status.md。
2. 同じ頼みで、前の版と、位置、向き、採点（`npm run judge`、`node tools/tour.mjs`）を比べる。
3. 同じか良くなる部品だけを使い、重なった tobe のコードを消す。悪くなる部品は使わず、数字を issue に書く。

## 公開する

公開先は https://dwg7.unopengis.org/tobe/ 。`gh-pages` ブランチの中身が、そのまま出る。push すると公開されるので、持ち主の許しのある仕事だけにする。

    npm ci && npm test && npm run build
    git fetch origin gh-pages
    git worktree add --detach ../tobe-pages FETCH_HEAD
    cd ../tobe-pages
    git rm -rq . && cp -a ../tobe/site/. .
    git add -A && git commit -m "Publish: 変えたこと"
    git push origin HEAD:gh-pages
    cd ../tobe && git worktree remove ../tobe-pages

- 中身を丸ごと入れ替える。`npm run build` が作らないページは消えるので、新しいページは `build.mjs` で作る。先に main に入れ、main から作る。
- 戻すときは、`gh-pages` の最後のコミットを `git revert` して push する。

## 終わるとき

- 使い方、部品、決まりが変わったら、README とこのファイルを直す。
- docs/status.md に、したこと、確かめたこと、確かめていないこと、次の仕事を書く。
