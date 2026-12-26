// site/ を作る: npm run build
import { build } from 'esbuild'; import { createHash } from 'node:crypto'; import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
rmSync('site', { recursive: true, force: true }); mkdirSync('site');
await build({ entryPoints: { tobe: 'src/app.js', tsuho: 'src/tsuho/app.js' }, bundle: true, minify: true, format: 'esm', target: 'es2022', outdir: 'site', legalComments: 'none' });
cpSync('data', 'site/data', { recursive: true }); cpSync('src/develop.js', 'site/develop.js');  cpSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'site/maplibre-gl-worker.mjs');
cpSync('node_modules/maplibre-gl/LICENSE.txt', 'site/maplibre-LICENSE.txt'); writeFileSync('site/pmtiles-LICENSE.txt', readFileSync('vendor/pmtiles-LICENSE.txt', 'utf8') + '\n----\nfflate\n\n' + readFileSync('node_modules/fflate/LICENSE', 'utf8')); writeFileSync('site/.nojekyll', '');
// 頼み方のページ。生成AIに貼る説明は src/prompt/ の一つだけから作り、そのままの文でも置く。
const text = Object.fromEntries(['ja', 'en'].map((l) => [l, readFileSync(`src/prompt/${l}.txt`, 'utf8').trim()])), safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
mkdirSync('site/ask'); writeFileSync('site/ask/index.html', readFileSync('src/ask.html', 'utf8').replace(/{{(ja|en)}}/g, (_, l) => safe(text[l])));
for (const l of ['ja', 'en']) writeFileSync(`site/ask/${l}.txt`, text[l] + '\n');
// 古い部品と新しい部品が混ざらないように、名前に中身の印を付ける。
const stamp = createHash('sha256').update(readFileSync('site/tobe.js')).update(readFileSync('site/tsuho.js')).update(readFileSync('data/chart.json')).update(readFileSync('site/develop.js')).update(readFileSync('data/place.json')).update(readFileSync('data/shore/0.json')).update(readFileSync('data/sea/far.json')).update(readFileSync('data/rail.json')).update(readFileSync('data/spot.json')).update(readFileSync('data/airport.json')).digest('hex').slice(0, 8);
writeFileSync('site/index.html', readFileSync('src/index.html', 'utf8').replace('src="tobe.js"', `src="tobe.js?${stamp}"`));
// 気象通報のページ /tsuho/ は、同じ舞台の上に、題と、天気図の描画先と、見た目を足して作る。
const swap = (page, pairs) => pairs.reduce((p, [a, b]) => { if (!p.includes(a)) throw new Error(`index.html: ${a}`); return p.replace(a, () => b); }, page);
mkdirSync('site/tsuho'); writeFileSync('site/tsuho/index.html', swap(readFileSync('src/index.html', 'utf8'), [
  ['<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="../">'], ['<title>tobe 飛べ</title>', '<title>気象通報ツアー</title>'],
  ['<h1 id="ask"></h1>', '<h1 id="ask">気象通報ツアー</h1><p id="made">気象庁ホームページの観測（アメダス）と天気図から、\nこのページが組み立てています。\n放送の原稿ではありません。\n気象庁やNHKの公式ページではありません。</p>'],
  ...['</style>', '<div id="haze"></div>', '<div id="note"', '</summary>'].map((a) => [a, { '</style>': `${readFileSync('vendor/tile-tachometer/tile-tachometer.css', 'utf8')}${readFileSync('src/tsuho/style.css', 'utf8')}</style>`, '<div id="haze"></div>': '<div id="haze"></div>\n<canvas id="air"></canvas><canvas id="chart"></canvas>', '<div id="note"': '<div id="head">気象通報ツアー<small id="when"></small></div>\n<div id="news"><canvas id="mark"></canvas><p id="said" aria-hidden="true"><span class="white"></span><span class="gold"></span></p></div>\n<button id="voice" aria-pressed="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9z"/><path class="y" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/><path class="n" d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></svg><span>読み上げ オフ</span></button>\n<div id="note"', '</summary>': '</summary>天気: <a href="https://www.jma.go.jp/bosai/amedas/">「アメダス」</a>と<a href="https://xml.kishou.go.jp/">「地上実況図」（気象庁防災情報XML）</a>（気象庁ホームページ）を加工して作成。取れないときは、<a href="https://www.data.jma.go.jp/yoho/gyogyou/">「漁業気象通報（放送原稿）」（気象庁ホームページ）</a>を加工して作る。気象庁やNHKの公式ページではない｜天気図の陸: Natural Earth｜' }[a]]),
  [/<summary>.*?<\/summary>/.exec(readFileSync('src/index.html', 'utf8'))[0].replace('</summary>', ''), '<summary>気象庁ホームページの観測と天気図を加工して作成\n<br><span class="credit-day">写真・標高: 国土地理院（地理院タイルほか）</span><span class="credit-night">地図・標高: 国土地理院のデータを加工</span>　<u>出典の全文</u>'], ['src="tobe.js"', `src="tsuho.js?${stamp}"`],
]).replace(/<meta name="description"[^>]*>/, () => { const about = '気象庁のいちばん新しい観測と天気図をもとに、気象通報のかたちで、地図の上を読み上げの順に飛び回り、天気図を描く。気象庁やNHKの公式ページではありません。'; return `<meta name="description" content="${about}">\n<meta property="og:type" content="website"><meta property="og:url" content="https://dwg7.unopengis.org/tobe/tsuho/"><meta property="og:title" content="気象通報ツアー"><meta property="og:description" content="${about}">`; }));
// 試しのページ /next/ : 同じ頼みを、michiyuki の新しい飛び方で見る。ふだんのページの部品には入れない。
await build({ entryPoints: { next: 'src/next/app.js' }, bundle: true, minify: true, format: 'esm', target: 'es2022', outdir: 'site', legalComments: 'none' });
mkdirSync('site/next'); writeFileSync('site/next/index.html', swap(readFileSync('src/index.html', 'utf8'), [
  ['<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="../">\n<meta name="robots" content="noindex">'], ['<title>tobe 飛べ</title>', '<title>tobe 飛べ（試し）</title>'],
  ['</style>', '#back{position:fixed;left:max(14px,env(safe-area-inset-left));top:max(14px,env(safe-area-inset-top));max-width:calc(100% - 100px);padding:8px 14px;border-radius:20px;background:#06192ecc;color:#fff;font-size:13px;line-height:1.5}[data-state=flying] #back{display:none}\n</style>'],
  ['<div id="note"', '<a id="back" href="./"></a>\n<div id="note"'], ['src="tobe.js"', `src="next.js?${createHash('sha256').update(readFileSync('site/next.js')).update(stamp).digest('hex').slice(0, 8)}"`],
]));
