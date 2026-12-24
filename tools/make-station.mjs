// 気象通報の国内の地点に、地名集日本の位置を結ぶ: node tools/make-station.mjs > src/station.json
import { readFileSync } from 'node:fs'; import { gazetteer } from '../src/place.js';
const book = gazetteer(JSON.parse(readFileSync(new URL('../data/place.json', import.meta.url))));
const AT = { 大島: '東京都大島町', 相川: '新潟県相川', 宮古: '岩手県宮古市', 仙台: '仙台市', 鹿児島: '鹿児島市', 秋田: '秋田市', 福江: '長崎県福江', 厳原: '長崎県対馬市', 名瀬: '鹿児島県奄美市', 西郷: '島根県隠岐の島町', 南大東島: '沖縄県南大東島', 八丈島: '東京都八丈島', 小名浜: '福島県小名浜', 浜田: '島根県浜田市', 御前崎: '静岡県御前崎市' };
const out = {};
for (const n of '石垣島、那覇、南大東島、名瀬、鹿児島、福江、厳原、足摺岬、室戸岬、松山、浜田、西郷、大阪、潮岬、八丈島、大島、御前崎、銚子、前橋、小名浜、輪島、相川、仙台、宮古、秋田、函館、浦河、根室、稚内'.split('、')) { const r = book.find(AT[n] ?? n); if (r.place) out[n] = r.place.at; else console.error(n, r.many?.map((p) => p.pref + p.ja) ?? r.like?.map((p) => p.pref + p.ja)); }
console.log(JSON.stringify(out));
