// test/tsuho/1223.txt は、2026-12-23 正午の原稿(船舶の報告と海域の段落を一部省いた)。fronts.txt は 12-20 の漁業気象からの抜粋。出典: 気象庁。
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { parse } from '../src/tsuho/bulletin.js'; import { visits, course } from '../src/tsuho/course.js'; import { timing } from '../src/tsuho/chart.js'; import { compile } from '../src/compile.js'; import { drawable } from '../src/tsuho/symbol.js';
import station from '../src/tsuho/station.json' with { type: 'json' };
const open = (f) => readFileSync(new URL(`tsuho/${f}`, import.meta.url), 'utf8'), text = open('1223.txt'), made = parse(text), bare = (s) => s.replace(/\s/g, '');
const list = visits(made.rows), flight = course(list), m = compile(flight, flight.line, () => 0), chart = timing(made.news);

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
test('どの地点にも低く近づき、急に回らず、言葉が重ならない', () => {
  const P = m.poses; let turn = 0; for (let i = 20; i < P.length; i++) turn = Math.max(turn, Math.abs(P[i].bearing - P[i - 20].bearing)); assert.ok(turn < 60, `${turn}`);
  m.cues.forEach((c, i) => { const at = list[i].at; let near = 99; for (let k = Math.round(c.from / m.step); k <= c.to / m.step; k++) near = Math.min(near, Math.hypot((P[k].lng - at[0]) * 111 * Math.cos((at[1] * Math.PI) / 180), (P[k].lat - at[1]) * 111)); assert.ok(near < 12, `${list[i].name} ${near}`); if (i) assert.ok(c.from - m.cues[i - 1].to > 2.3, list[i].name); });
});
test('漁業気象: 言葉を変えず、読める長さだけ出し、低気圧と高気圧と前線と等圧線を全部描く', () => {
  assert.ok(chart.words.length >= 4); for (const w of chart.words) { assert.ok(bare(text).includes(w.text)); assert.ok(w.to - w.from >= [...w.text].length / 9 - 1e-9); } chart.words.forEach((w, i) => i && assert.ok(w.from > chart.words[i - 1].to));
  const all = chart.marks.map((x) => x.item); assert.equal(all.flatMap((x) => x.systems).length, 9); assert.equal(all.flatMap((x) => x.fronts).length, 2); assert.equal(all.filter((x) => x.isobar).length, 1); assert.ok(chart.seconds < 75);
});
test('知らない天気は、推測で描かない', () => { assert.ok(drawable('にわか雪')); assert.ok(!drawable('砂じんあらし')); });
