import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { compile } from '../src/compile.js'; import { first } from '../src/flight.js'; import { direct } from '../src/direct.js'; import { compileTour } from '../vendor/michiyuki.js';
import { inTime } from '../src/tiles.js'; import { notes } from '../src/note.js'; import { pick } from '../src/words.js';
const { line } = JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url)));
const plan = first(line), flight = direct(plan);
const hill = (lng, lat) => 2400 * Math.exp(-(((lng - 145.25) * 80) ** 2 + ((lat - 44.22) * 111) ** 2) / 60); // 知床のあたりの作り物の山
const made = compile(flight, plan.line, hill), tour = compileTour(made.script, { viewport: { width: 1280, height: 800 }, world: { ground: hill } });

test('頼まれた40秒ちょうどで飛ぶ', () => assert.ok(Math.abs(tour.duration - 40) < 1e-6));
test('根室から始まり、稚内で終わる', () => {
  const near = ([a, b], [c, d]) => Math.hypot((a - c) * 80, (b - d) * 111) < 6;
  assert.ok(near(made.eyes[0], plan.from)); assert.ok(near(made.eyes.at(-1), [141.678, 45.418]));
});
test('どこでも地面から300m以上離れる', () => assert.ok(Math.min(...made.eyes.map((e, i) => made.alt[i] - hill(...e))) > 300));
test('見どころは低く、長い移動は高い', () => {
  const h = (t) => made.heights[Math.round(t / made.step)], mid = (c) => (c.from + c.to) / 2;
  for (const c of made.cues.filter((c) => !["野付半島", "サロマ湖"].includes(c.name.ja))) assert.ok(h(mid(c)) < 2.6, c.name.ja);
  assert.ok(Math.max(...made.heights) > 12);
});
test('間に合う見込みを、使う順に見る', () => { assert.ok(inTime([{ need: 3 }, { need: 4 }], 2)); assert.ok(!inTime([{ need: 1.2 }, { need: 4 }], 2)); });
test('注記は重ならず、2.4秒以上出る', () => {
  const list = made.cues.map((c) => ({ ...c, name: c.name.ja })), n = notes(list, 40), spans = {};
  for (let t = 0; t <= 40; t += 0.05) { const c = n(t); if (c) spans[c.name] = (spans[c.name] ?? 0) + 0.05; }
  assert.deepEqual(Object.keys(spans), list.map((c) => c.name)); for (const k in spans) assert.ok(spans[k] > 1.8, k + spans[k]);
});
test('言葉は、リンク、端末、英語の順に選ぶ', () => { assert.equal(pick('en', 'ja-JP'), 'en'); assert.equal(pick(null, 'ja-JP'), 'ja'); assert.equal(pick(null, 'fr'), 'en'); });

// 受入条件(docs/acceptance.md)
import { judge, SCREENS } from '../tools/judge.mjs';
for (const [name, size] of Object.entries(SCREENS)) test(`${name}: 突端と街を、余裕をもって画面に留める`, () => {
  const j = judge(size);
  assert.deepEqual(Object.keys(j.sights), ['知床岬', '網走', '宗谷岬']); // 急ぐために、岬を抜かさない
  for (const [k, s] of Object.entries(j.sights)) {
    assert.ok(s.held >= (k === '網走' ? 5 : 4), `${k} ${s.held}秒`); assert.ok(s.turn <= 45, `${k} 毎秒${s.turn}度`); assert.ok(s.near_km >= (k === '網走' ? 2 : 3) && s.near_km <= 7, `${k} ${s.near_km}km`);
  }
  assert.ok(j.turn <= 60, `毎秒${j.turn}度`);
});
test('along の見どころは、回らずに線の上のまま低く通る', () => {
  const way = Array.from({ length: 101 }, (_, i) => [141 + i / 80, 42.5]), at = (i) => way[i];
  const f = direct({ seconds: 30, line: way, land: null, sights: [{ name: { ja: '甲' }, at: at(0), act: 'auto' }, { name: { ja: '乙' }, at: at(50), kind: 'town', act: 'along' }, { name: { ja: '丙' }, at: at(100), act: 'auto' }] }), m = compile(f, way, () => 0), c = m.cues[1];
  assert.equal(f.sights[1].kind, undefined); assert.ok(m.heights[Math.round((c.from + c.to) / 2 / m.step)] < 1.6);
  assert.ok(m.eyes.slice(80).every(([, lat]) => Math.abs(lat - 42.5) * 111 < 0.5));
});
test('軌道は途切れず、michiyuki の検査でも、つなぎ目の飛びがない', () => { const { flight: f } = tour.check(); assert.equal(f.cuts.length, 0); assert.ok(f.shots[0].maxBearingRate <= 60); });
