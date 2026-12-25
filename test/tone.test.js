import { test } from 'node:test'; import assert from 'node:assert/strict';
import { toner } from '../src/tone.js';
const plan = ['photo/13/10/10', 'photo/14/20/20', 'photo/14/21/20', 'photo/13/11/10', 'photo/14/23/21', 'photo/14/90/90'];
test('見比べるのは、衛星画像も空中写真も飛行で使う所だけ。1か所に一度', async () => {
  const asked = [], t = toner(plan, async (...k) => { asked.push(k); return [-50, -40, -30]; });
  assert.deepEqual(t.needs(13, 10, 10), ['photo/14/20/20', 'photo/14/23/21']);
  await t.of(13, 10, 10); await t.of(13, 11, 10); assert.deepEqual(asked, [['photo/13/10/10', 'photo/14/20/20', 0, 0], ['photo/13/11/10', 'photo/14/23/21', 1, 1]]);
});
test('隣のタイルとは、境で同じ色になり、遠くでは元の色に戻る', async () => {
  const t = toner(plan, async (sat) => (sat.includes('/10/10') ? [-50, -50, -50] : [20, 20, 20])), a = await t.of(13, 10, 10), b = await t.of(13, 11, 10), n = a.n;
  for (let j = 0; j < n; j++) assert.ok(Math.abs(a.add[3 * (j * n + n - 1)] - b.add[3 * j * n]) < 1e-3);
  assert.ok(a.add[0] < -20); assert.equal(await t.of(13, 30, 30), null); assert.equal(await t.of(10, 1, 1), null);
});
test('空中写真が来なければ、待ちすぎずに、元の色で出す', async () => {
  const t = toner(plan, () => new Promise(() => {})), r = await t.of(13, 10, 10, 20); assert.ok(r.add.every((v) => v === 0));
});
