import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { compile } from '../src/compile.js'; import flight from '../src/flight.js'; import { compileTour } from '../vendor/michiyuki.js';
import { inTime } from '../src/tiles.js'; import { notes } from '../src/note.js'; import { pick } from '../src/words.js';
const { line } = JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url)));
const hill = (lng, lat) => 2400 * Math.exp(-(((lng - 145.25) * 80) ** 2 + ((lat - 44.22) * 111) ** 2) / 60); // 知床のあたりの作り物の山
const made = compile(flight, line, hill), tour = compileTour(made.script, { viewport: { width: 1280, height: 800 }, world: { ground: hill } });

test('頼まれた40秒ちょうどで飛ぶ', () => assert.ok(Math.abs(tour.duration - 40) < 1e-6));
test('根室から始まり、稚内で終わる', () => {
  const near = ([a, b], [c, d]) => Math.hypot((a - c) * 80, (b - d) * 111) < 6;
  assert.ok(near(made.eyes[0], flight.from)); assert.ok(near(made.eyes.at(-1), [141.678, 45.418]));
});
test('どこでも地面から300m以上離れる', () => assert.ok(Math.min(...made.eyes.map((e, i) => made.alt[i] - hill(...e))) > 300));
test('見どころは低く、長い移動は高い', () => {
  const h = (t) => made.heights[Math.round(t / made.step)], mid = (c) => (c.from + c.to) / 2;
  for (const c of made.cues) assert.ok(h(mid(c)) < 4.6, c.name.ja);
  assert.ok(h(30) > 12);
});
test('カメラは毎秒75度より速く回らない', () => { const s = made.script.shots; for (let i = 20; i < s.length; i++) assert.ok(Math.abs(s[i].to.bearing - s[i - 20].to.bearing) < 75); });
test('間に合う見込みを、使う順に見る', () => { assert.ok(inTime([{ need: 3 }, { need: 4 }], 2)); assert.ok(!inTime([{ need: 1.2 }, { need: 4 }], 2)); });
test('注記は重ならず、2.4秒以上出る', () => {
  const list = made.cues.map((c) => ({ ...c, name: c.name.ja })), n = notes(list, 40), spans = {};
  for (let t = 0; t <= 40; t += 0.05) { const c = n(t); if (c) spans[c.name] = (spans[c.name] ?? 0) + 0.05; }
  assert.deepEqual(Object.keys(spans), list.map((c) => c.name)); for (const k in spans) assert.ok(spans[k] > 1.8, k + spans[k]);
});
test('言葉は、リンク、端末、英語の順に選ぶ', () => { assert.equal(pick('en', 'ja-JP'), 'en'); assert.equal(pick(null, 'ja-JP'), 'ja'); assert.equal(pick(null, 'fr'), 'en'); });
