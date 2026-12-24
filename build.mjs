// site/ を作る: npm run build
import { build } from 'esbuild'; import { createHash } from 'node:crypto'; import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
rmSync('site', { recursive: true, force: true }); mkdirSync('site');
await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: 'site/tobe.js', legalComments: 'none' });
cpSync('data', 'site/data', { recursive: true }); cpSync('src/develop.js', 'site/develop.js');  cpSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'site/maplibre-gl-worker.mjs');
cpSync('node_modules/maplibre-gl/LICENSE.txt', 'site/maplibre-LICENSE.txt'); writeFileSync('site/.nojekyll', '');
// 頼み方のページ。生成AIに貼る説明は src/prompt/ の一つだけから作り、そのままの文でも置く。
const text = Object.fromEntries(['ja', 'en'].map((l) => [l, readFileSync(`src/prompt/${l}.txt`, 'utf8').trim()])), safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
mkdirSync('site/ask'); writeFileSync('site/ask/index.html', readFileSync('src/ask.html', 'utf8').replace(/{{(ja|en)}}/g, (_, l) => safe(text[l])));
for (const l of ['ja', 'en']) writeFileSync(`site/ask/${l}.txt`, text[l] + '\n');
// 古い部品と新しい部品が混ざらないように、名前に中身の印を付ける。
const stamp = createHash('sha256').update(readFileSync('site/tobe.js')).update(readFileSync('site/develop.js')).update(readFileSync('data/place.json')).update(readFileSync('data/shore/0.json')).update(readFileSync('data/sea/far.json')).update(readFileSync('data/rail.json')).digest('hex').slice(0, 8);
writeFileSync('site/index.html', readFileSync('src/index.html', 'utf8').replace('src="tobe.js"', `src="tobe.js?${stamp}"`));
