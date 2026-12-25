// test/tsuho/1223.txt は、2026-12-23 正午の原稿(船舶の報告と海域の段落を一部省いた)。fronts.txt は 12-20 の漁業気象からの抜粋。amedas.json は 12-25 正午の観測、chart.xml は同じ日の9時の実況天気図(等圧線を3本に減らし、線の点を間引いた)。出典: 気象庁。
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '../src/tsuho/bulletin.js'; import { visits, course, sail, cloudy, ride } from '../src/tsuho/course.js'; import { timing, swirl, seasIn } from '../src/tsuho/chart.js'; import { reading, degrees, spelled } from '../src/tsuho/speech.js'; import { choose } from '../src/tsuho/voice.js'; import { eye, leeward } from '../src/tsuho/air.js'; import { drawable } from '../src/tsuho/symbol.js';
import { opening, hourOf, SIGN } from '../src/tsuho/opening.js'; import { back, DIVE } from '../src/tsuho/chart.js';
import { gather } from '../src/ranges.js'; import { dress } from '../src/skin.js'; import { rowOf, rowsOf, chartOf } from '../src/tsuho/now.js';
import station from '../src/tsuho/station.json' with { type: 'json' };
const open = (f) => readFileSync(new URL(`tsuho/${f}`, import.meta.url), 'utf8'), text = open('1223.txt'), made = parse(text), bare = (s) => s.replace(/\s/g, '');
const list = visits(made.rows), flight = course(list), m = sail(flight, flight.line, () => 0), chart = timing(made.news);

test('各地の天気を、名前の長い所も、最後の富士山も、全部読む', () => {
  assert.equal(made.rows.length, 54); assert.ok(made.rows.every((r) => station[r.name]), made.rows.filter((r) => !station[r.name]).map((r) => r.name).join());
  const get = (n) => made.rows.find((r) => r.name === n); assert.deepEqual(get('室戸岬').wind, { from: 45, force: 6 }); assert.equal(get('セベロクリリスク').sky, 'にわか雪'); assert.equal(get('ウラジオストク').sky, '快晴'); assert.equal(get('ハバロフスク').wind, null); assert.equal(get('那覇').hPa, null); assert.equal(get('富士山').text, '気温ー１５度');
  assert.equal(made.ships.length, 5); assert.deepEqual(made.ships[0].at, [125, 28]); assert.equal(made.ships[2].hPa, null); assert.equal(parse('404'), null);
});
test('前線を、低気圧の中心や閉塞点から正しくつなぐ', () => {
  const [a, b, c, d] = parse(open('fronts.txt')).news;
  assert.deepEqual(a.systems.map((s) => [s.kind, ...s.at]), [['low', 166, 54], ['low', 163, 38]]); assert.deepEqual(a.fronts.map((f) => f.kind), ['joined', 'warm', 'cold', 'still']);
  assert.deepEqual(a.fronts[0].line.at(-1), [190, 52]); assert.deepEqual(a.fronts[1].line[0], [190, 52]); assert.deepEqual(a.fronts[2].line[0], [190, 52]); assert.deepEqual(a.fronts[3].line, [[177, 34], [172, 31], [167, 29]]);
  assert.deepEqual(b.fronts.map((f) => f.line[0]), [[137, 31], [137, 31]]); assert.deepEqual(c.fronts.map((f) => f.line[0]), [[163, 38], [163, 38]]); assert.deepEqual(d.isobar.line.at(-1), [186, 44]);
});
test('読み上げの順に、国内の29地点と富士山を訪ねる', () => { assert.equal(list.length, 30); assert.equal(list[0].name, '石垣島'); assert.equal(list.at(-2).name, '稚内'); assert.equal(list.at(-1).name, '富士山'); });
test('風になる: 各地点を、風下へ、風力に応じた速さで流れ、町を行く手に見る。地点の間は1秒ほどで移る', () => {
  const P = m.poses; assert.ok(flight.seconds < 230);
  m.cues.slice(0, -1).forEach((c, i) => {
    const w = list[i].wind, [a, b] = [Math.ceil(c.from / m.step - 1e-6), Math.floor(c.to / m.step + 1e-6)], k = Math.cos((P[a].lat * Math.PI) / 180), move = [(P[b].lng - P[a].lng) * k, P[b].lat - P[a].lat]; assert.ok(c.to - c.from >= 5.9);
    if (w) { const off = (d) => Math.abs(((((d - w.from - 180) % 360) + 540) % 360) - 180); for (let j = a; j <= b; j++) assert.ok(off(P[j].bearing) < 1, `${list[i].name} 目の向き`); assert.ok(off((Math.atan2(...move) * 180) / Math.PI) < 5, `${list[i].name} 進む向き`); assert.ok(Math.abs((Math.hypot(...move) * 111.2) / ((b - a) * m.step) / ride(w.force) - 1) < 0.2, `${list[i].name} 速さ`); }
    const at = list[i].at, left = Math.hypot((P[b].lng - at[0]) * k, P[b].lat - at[1]) * 111; assert.ok(left > 2.5 && left < 3.6, `${list[i].name} ${left}`);
  });
  for (const h of m.hops) assert.ok(h.to - h.from >= 0.69 && h.to - h.from < 1.11);
});
/** 雲が薄い間に、目がいちばん速く回る度/秒。 */
const seenTurn = (rows, o = {}) => { const f = course(rows, o), x = sail(f, f.line, () => 0), P = x.poses; assert.ok(P.every((p) => Object.values(p).every(Number.isFinite))); let most = 0; for (let j = 1; j < P.length; j++) if (cloudy(x.hops, j * x.step, o.calm) < 0.9) most = Math.max(most, (Math.abs(P[j].bearing - P[j - 1].bearing) / x.step) * (1 - cloudy(x.hops, j * x.step, o.calm))); return most; };
test('移る間の急な回りは、雲の中に隠れる。風が逆向きの地点が続いても、風のない地点があっても', () => {
  assert.ok(seenTurn(list) < 60, `${seenTurn(list)}`); assert.ok(seenTurn(list.map((r, i) => ({ ...r, wind: { from: i % 2 ? 45 : 225, force: 12 } }))) < 60); assert.ok(seenTurn(list.map((r, i) => ({ ...r, wind: i % 3 ? null : { from: (i * 157) % 360, force: 1 + (i % 9) } }))) < 60); assert.ok(seenTurn(list, { calm: true }) < 60);
  const quiet = course(list, { calm: true }); assert.ok(quiet.parts.every((p) => Math.hypot(...p.v) < 0.6)); for (const h of m.hops) assert.ok(cloudy(m.hops, (h.from + h.to) / 2, true) > 0.99);
});
test('山の多い所でも、地面から離れて飛ぶ', () => { const ground = (x, y) => 1500 + 1500 * Math.sin(x * 40) * Math.cos(y * 50), r = sail(flight, flight.line, ground); r.eyes.forEach((e, j) => assert.ok(r.alt[j] - ground(...e) > 300, `${j}`)); });
test('漁業気象: 言葉を変えず、読める長さだけ出し、低気圧と高気圧と前線と等圧線を全部描く', () => {
  assert.ok(chart.words.length >= 4); for (const w of chart.words) { assert.ok(bare(text).includes(w.text)); assert.ok(w.to - w.from >= [...w.text].length / 9 - 1e-9); } chart.words.forEach((w, i) => i && assert.ok(w.from > chart.words[i - 1].to));
  const all = chart.marks.map((x) => x.item); assert.equal(all.flatMap((x) => x.systems).length, 9); assert.equal(all.flatMap((x) => x.fronts).length, 2); assert.equal(all.filter((x) => x.isobar).length, 1); assert.ok(chart.seconds < 75);
});
test('知らない天気は、推測で描かない', () => { assert.ok(drawable('にわか雪')); assert.ok(!drawable('砂じんあらし')); });
test('読み上げ: どの地点も読め、言葉の順が画面と同じで、読み違えやすい所はかなにする', () => {
  for (const r of made.rows) { const { text: s, need, words } = reading(r); assert.ok(need > 2 && need < 12, r.name); assert.equal(words[0].text, `${r.name}では`); assert.equal(words.length, r.text.split(' ').length + 1); assert.ok(words.every((w, i) => (i ? w.at > words[i - 1].at : !w.at) && w.at < 1)); assert.ok(!/ｈＰａ|hPa|ー\d/.test(s), s); }
  const say = (n) => reading(made.rows.find((r) => r.name === n)).text; assert.equal(say('厳原'), 'いづはらでは、ほくとうの風、風力1、くもり、29ヘクトパスカル、12度。'); assert.equal(say('富士山'), '富士山では、気温マイナス15度。'); assert.equal(say('ハバロフスク'), 'ハバロフスクでは、風弱く、くもり、25ヘクトパスカル、マイナス10度。');
  const line = (n) => reading(made.rows.find((r) => r.name === n)).words.map((w) => w.text).join('|'); assert.equal(line('石垣島'), '石垣島では|北北東の風|風力３|雨|1023hPa|21℃'); assert.equal(line('ハバロフスク'), 'ハバロフスクでは|風弱く|くもり|1025hPa|−10℃'); assert.equal(line('那覇'), '那覇では|東南東の風|風力２|天気不明|気圧不明|気温不明'); assert.equal(line('富士山'), '富士山では|気温 −15℃'); assert.equal(reading({ name: '那覇', text: '北 風力９ 雨 ９８ｈＰａ ２度' }).words[4].text, '998hPa');
  for (const n of ['名瀬', '福江', '厳原', '西郷', '潮岬', '相川']) assert.match(station[n].yomi, /^[ぁ-ん]+$/); assert.equal(degrees({ text: '気温ー１５度' }), -15); assert.equal(degrees({ text: '気温不明' }), null);
});
test('風は、吹いて来る方位から風下へ流れ、画面でも逆にならない', () => {
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9)); near(leeward(0), [0, -1]); near(leeward(270), [1, 0]); near(leeward(90), [-1, 0]); // 北風は南へ、西風は東へ
  const see = eye({ lng: 140, lat: 35, alt: 2000, bearing: 0, pitch: 70 }, [140, 35.05], 40, 400, 800), a = see([0, 0, 0]), [x] = leeward(270), b = see([x, 0, 0]); assert.ok(b[0] > a[0]); assert.ok(Math.abs(a[0] - 200) < 1e-6); // 北を見ていれば、西風は左から右へ
});
test('低気圧は左回りに吹き込み、高気圧は右回りに吹き出す。進む向きも読む', () => {
  const turn = (k) => { const [a, b] = [swirl(k, 0.4, 0, 50), swirl(k, 0.45, 0, 50)]; return [a[0] * b[1] - a[1] * b[0], Math.hypot(...b) - Math.hypot(...a)]; }, [low, high] = [turn('low'), turn('high')]; // 画面は下が正なので、負が左回り
  assert.ok(low[0] < 0 && low[1] < 0); assert.ok(high[0] > 0 && high[1] > 0);
  const [a] = parse(open('fronts.txt')).news; assert.deepEqual(a.systems.map((s) => s.move), [{ to: 45, kmh: 20 }, { to: 67.5, kmh: 45 }]);
  assert.deepEqual(seasIn('日本海では'), ['日本海北部', '日本海中部', '日本海西部']); assert.deepEqual(seasIn('日本海西部では'), ['日本海西部']);
});
test('声は、遊びの声を避けて、日本語の落ち着いた声を選ぶ', () => {
  const v = (name, lang = 'ja-JP') => ({ name, lang, localService: true }); assert.equal(choose([v('Samantha', 'en-US'), v('Eddy (Japanese (Japan))'), v('Kyoko')]).name, 'Kyoko'); assert.equal(choose([v('Kyoko'), v('O-ren (Enhanced)', 'ja_JP')]).name, 'O-ren (Enhanced)'); assert.equal(choose([v('Samantha', 'en-US')]), undefined);
});

test('いまの通報: 観測から、放送原稿と同じ形の行を作る', () => {
  const rows = rowsOf(JSON.parse(open('amedas.json'))), get = (n) => rows.find((r) => r.name === n); assert.equal(visits(rows).length, 30); assert.equal(visits(rows)[0].name, '石垣島'); assert.equal(visits(rows).at(-1).name, '富士山');
  assert.equal(get('石垣島').text, '北北東 風力３ 雨 １７ｈＰａ ２４度'); assert.equal(get('潮岬').text, '南 風力４ 雨 ０５ｈＰａ １９度'); assert.equal(get('稚内').text, '北西 風力２ 雪 １５ｈＰａ ー７度'); assert.equal(get('大阪').text, '北 風力２ 天気不明 １０ｈＰａ ９度'); assert.equal(get('富士山').text, '気温ー７度'); assert.deepEqual(get('厳原').wind, { from: 315, force: 4 });
  assert.equal(rowOf('相川', { wind: [0.2, 0], windDirection: [0, 0], temp: [-0.3, 0], weather: [13, 0] }).text, '風弱く にわか雨 気圧不明 ０度'); assert.equal(rowOf('相川', { temp: [null, 5] }).text, '風向風力不明 天気不明 気圧不明 気温不明');
  assert.equal(reading(get('潮岬')).words.map((w) => w.text).join('|'), '潮岬では|南の風|風力４|雨|1005hPa|19℃'); for (const r of rows) assert.ok(!/undefined|NaN/.test(reading(r).text), r.text);
});
test('いまの通報: 実況天気図の電文から、低気圧、高気圧、前線、等圧線を読む', () => {
  const c = chartOf(open('chart.xml')), sys = c.news.flatMap((n) => n.systems), fronts = c.news.flatMap((n) => n.fronts); assert.equal(c.at, '2026-12-25T09:00:00+09:00'); assert.equal(sys.length, 9); assert.equal(fronts.length, 7); assert.deepEqual(c.isobars.map((b) => b.hPa), [1024, 976, 1014]);
  assert.equal(c.news.find((n) => n.systems[0]?.at[0] === 133.35).text, '北緯３３度、東経１３３度には、１０１０ｈＰａの低気圧があって、東北東へ毎時５５キロで進んでいます。'); assert.ok(c.news.some((n) => n.text.endsWith('西南西へゆっくり進んでいます。'))); assert.ok(c.news.some((n) => n.text.endsWith('高気圧があって、ほとんど停滞しています。')));
  const ends = [...sys.map((s) => s.at), ...fronts.filter((f) => f.kind === 'joined').map((f) => f.line.at(-1))]; for (const f of fronts) assert.ok(ends.some((e) => Math.hypot(e[0] - f.line[0][0], e[1] - f.line[0][1]) < 0.5), `${f.kind} ${f.line[0]}`); // どの前線も、低気圧か閉塞点から始まる(記号の向きが決まる)
  const t = timing(c.news); assert.ok(t.words.length >= 4 && t.seconds < 75, `${t.words.length} ${t.seconds}`); assert.equal(chartOf('<html>'), null);
});
test('冒頭と結び: 放送の言い方と順で始め、終わる。組み立てたものは、気象庁発表とは名乗らない', () => {
  assert.deepEqual(opening({ date: [2026, 12, 25], hour: 13, chart: { date: [2026, 12, 25], hour: 9 }, news: [1] }, [2026, 12, 25]), { lines: ['この時間は、気象庁の観測による、今日午後１時の気象通報ツアーをお伝えします。', 'はじめに、各地の天気です。'], last: '気象庁の観測による、今日午後１時の気象通報ツアーをお伝えしました。', next: 'つづいて、午前９時の天気図です。' });
  const old = opening({ date: [2026, 12, 23], news: [1] }, [2026, 12, 25]); assert.equal(old.last, '気象庁発表の、１２月２３日正午の気象通報をお伝えしました。'); assert.equal(old.next, 'つづいて、漁業気象です。'); // 本物の原稿で飛ぶとき
  assert.match(opening({ date: [2026, 12, 26], hour: 0, chart: { date: [2026, 12, 25], hour: 21 }, news: [] }, [2026, 12, 26]).next, /１２月２５日午後９時/); assert.equal(hourOf(0), '午前０時');
  const c = timing(made.news, 'つづいて、', '終わり。'), z = c.words.at(-1); assert.equal(z.text, '終わり。'); assert.equal(z.from, c.close); assert.ok(c.close > c.words.at(-2).to && c.seconds > z.to + 2);
  const f = course(list, { lead: 12.3 }), x = sail(f, f.line, () => 0); assert.equal(x.cues[0].from, 12.3); assert.ok(x.cues[0].to - x.cues[0].from >= 5.9); // 冒頭のぶん、飛び始めを延ばす
  for (let t = 0.1; t < 12.3; t += 0.1) assert.ok(back(t, 12.3) < back(t - 0.1, 12.3)); assert.equal(back(12.3, 12.3), 0);
});
test('夜の地図: スタイルを変えずに、名前とタイルの取り先だけを替える', () => {
  const d = dress({ glyphs: 'g', sprite: 's', sources: { bvmap: { type: 'vector', url: 'u' } }, layers: [{ id: 'background', type: 'background' }, { id: 'a', type: 'line', source: 'bvmap', 'source-layer': 'Cntr', paint: { 'line-width': 1 } }] });
  assert.deepEqual(d.layers, [{ id: 'night background', type: 'background' }, { id: 'night a', type: 'line', source: 'night', 'source-layer': 'Cntr', paint: { 'line-width': 1 } }]); assert.match(d.source.tiles[0], /^tobe:\/\/night\//);
});
test('まとめ読み: 近い頼みは一度に、遠い頼みは別に、もれなく読む', () => {
  const asks = [[900e6, 100], [0, 1000], [1000, 500], [2500, 10], [500, 100]].map(([offset, length]) => ({ offset, length })), g = gather(asks);
  assert.deepEqual(g.map((x) => [x.offset, x.length, x.parts.length]), [[0, 2510, 4], [900e6, 100, 1]]); const many = gather(Array.from({ length: 100 }, (_, i) => ({ offset: i * 5e4, length: 5e4 }))); assert.ok(many.every((x) => x.length <= 1.5e6)); assert.equal(many.flatMap((x) => x.parts).length, 100);
});
test('海の細かい面の表は、置いてあるファイルと同じ', () => { const cells = JSON.parse(readFileSync(new URL('../src/sea.json', import.meta.url))); assert.deepEqual(cells, readdirSync(new URL('../data/sea/', import.meta.url)).filter((f) => f !== 'far.json').map((f) => f.replace('.json', '')).sort()); });
test('終わりの印: 画面は dwg7、声はかな。字は読まれる順に、長く読む字ほど長く', () => {
  const { text, need, words } = spelled(SIGN.parts, SIGN.how.rate); assert.equal(words.map((w) => w.text).join(''), 'dwg7'); assert.ok(!/[a-z0-9]/i.test(text)); assert.ok(need > 2 && need < 6);
  const at = [...words.map((w) => w.at), 1], long = at.slice(1).map((v, i) => v - at[i]); assert.ok(long.every((v) => v > 0.1)); assert.equal(Math.max(...long), long[1]);
});
