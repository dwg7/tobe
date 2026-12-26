// 名前を出すのは、見えている所だけ(docs/acceptance.md)
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { read, write } from '../src/ask.js'; import { atlas } from '../src/atlas.js'; import called from '../src/called.js'; import also from '../src/also.js'; import { gazetteer } from '../src/place.js'; import { planOf, missed } from '../src/plan.js';
import { first, whole, WHOLE } from '../src/flight.js'; import { direct } from '../src/direct.js'; import { follow, onScreen } from '../src/follow.js'; import { unseen, longer } from '../src/longer.js'; import { notes } from '../src/note.js'; import { SCREENS } from '../tools/judge.mjs';
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url))), book = atlas(gazetteer(load('place.json'), also), called); book.spots(load('spot.json'), load('place.json').pref);
const plan = async (q, seconds) => (await planOf({ ...read(q), ...(seconds ? { seconds } : {}) }, book, (n) => load(`shore/${n}.json`))).plan, coast = first(JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url))).line);
const ja = (list) => list.map((n) => n.ja), FULL = '#根室から/野付半島/知床岬/網走/サロマ湖/宗谷岬/稚内まで/海岸線を/40秒で/飛べ';
/** 名前が出ている間に、その所が画面に入っている秒数。 */
const seen = (m, sights, end, size) => { const n = notes(m.cues.map((c) => ({ ...c, name: c.name.ja })), end), out = {}; m.poses.forEach((p, i) => { const c = n(i * m.step); if (!c) return; const s = sights.find((x) => x.name.ja === c.name), q = onScreen(p, s.at, 0, size); out[c.name] ??= 0; if (q && Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.km < 20) out[c.name] += m.step; }); return out; };

for (const [name, size] of Object.entries(SCREENS)) {
  test(`${name}: 40秒の最初の一本は、入らない所の名前を出さず、最後に示す`, () => {
    const f = direct(coast), m = follow(f, coast.line, () => 0, { size }), names = ja(m.cues.map((c) => c.name));
    for (const n of ['野付半島', 'サロマ湖']) assert.ok(!names.includes(n)); for (const n of ['知床岬', '網走', '宗谷岬', '稚内']) assert.ok(names.includes(n)); assert.deepEqual(ja(unseen(coast, size)), ['野付半島', 'サロマ湖']);
  });
  test(`${name}: 出した名前は、出ている間に1.4秒(出発は1秒)以上見えている`, async () => {
    for (const q of [FULL, write(whole('ja'), 'ja'), '#根室から稚内まで、海岸線を40秒で低く飛べ', '#from-Kagoshima/Sakurajima/Cape-Sata/to-Yakushima/in-30-seconds/fly', '#from-Matsumoto/Mt.-Hotaka/Tateyama/to-Toyama/in-30-seconds/fly', '#from-Wakkanai/Cape-Soya/Abashiri/Cape-Shiretoko/to-Nemuro/along-the-coast/in-40-seconds/fly']) {
      const p = await plan(q), f = direct(p), m = follow(f, p.line, () => 0, { size }); for (const [k, v] of Object.entries(seen(m, f.sights, p.seconds, size))) assert.ok(v >= (k === f.sights[0].name.ja ? 0.95 : 1.4), `${q} ${k} ${v.toFixed(1)}秒`);
    }
  });
  test(`${name}: 延ばした道では、サロマ湖も野付半島も見える`, async () => {
    const p = await plan(write(whole('ja'), 'ja')), m = follow(direct(p), p.line, () => 0, { size }); assert.equal(p.seconds, WHOLE); assert.ok(m.lack < 0.4, m.lack); for (const n of ja(p.sights.slice(1).map((s) => s.name))) assert.ok(ja(m.cues.map((c) => c.name)).includes(n), n);
    const all = await longer(await plan(FULL), (s) => plan(FULL, s), size); assert.ok(all.seconds > 40 && all.seconds <= WHOLE, all.seconds);
  });
}
test('知らせの言葉: 秒数で直るときだけ、延ばす道を示す', () => {
  const n = [{ ja: 'サロマ湖', en: 'Lake Saroma' }]; assert.equal(missed([], 40, 60, 'ja'), null); assert.match(missed(n, 40, 60, 'ja').text, /40秒では/); assert.match(missed(n, 40, 60, 'en').label, /60 seconds/); assert.equal(missed(n, 40, null, 'ja').label, '');
});
