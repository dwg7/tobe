// 試しのページ /next/ の軌道(src/next/follow.js)
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { follow, same, onScreen } from '../src/next/follow.js'; import { first } from '../src/flight.js'; import { direct } from '../src/direct.js';
import { SCREENS } from '../tools/judge.mjs';
const { line } = JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url))), plan = first(line), flight = direct(plan), flat = () => 0;
for (const [name, size] of Object.entries(SCREENS)) test(`試しの飛び方、${name}: 岬を4秒、街を5秒見せ、目的地を正面にして終わる`, () => {
  const m = follow(flight, plan.line, flat, { size }), one = Math.round(1 / m.step);
  assert.ok(Math.abs(m.step * (m.poses.length - 1) - 40) < 0.02); assert.ok(Math.min(...m.alt) > 300); assert.equal(m.cues.length, flight.sights.length);
  for (const s of flight.sights.filter((x) => x.kind)) { let run = 0, best = 0; for (const p of m.poses) { const q = onScreen(p, s.at, 0, size); run = q && Math.abs(q.x) < 0.75 && q.y > -0.75 && q.y < 0.6 && q.km < 9 ? run + 1 : 0; best = Math.max(best, run); } assert.ok(best * m.step >= (s.kind === 'town' ? 5 : 3.95), `${s.name.ja} ${best * m.step}秒`); }
  const goal = plan.sights.at(-1).at; for (let i = m.poses.length - Math.round(4.9 / m.step); i < m.poses.length; i++) assert.ok(Math.abs(onScreen(m.poses[i], goal, 0, size).x) < 0.4, `${i}`);
  for (let i = one; i < m.poses.length; i++) assert.ok(Math.abs(m.poses[i].bearing - m.poses[i - one].bearing) <= 45);
});
test('出発した所へ戻る道と、滑走路のある道は、今の飛び方のまま', () => {
  assert.ok(!same(flight)); assert.ok(same({ ...flight, sights: [...flight.sights.slice(0, -1), { ...flight.sights.at(-1), at: flight.sights[0].at }] })); assert.ok(same({ ...flight, sights: [{ ...flight.sights[0], leg: {} }, ...flight.sights.slice(1)] }));
});
