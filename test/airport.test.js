// 空港から空港へ: 滑走路に沿って飛び立ち、滑走路に沿って降りる(受入条件は docs/airport.md)。
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { read } from '../src/ask.js'; import { atlas } from '../src/atlas.js'; import called from '../src/called.js'; import also from '../src/also.js'; import { gazetteer } from '../src/place.js';
import { planOf, title } from '../src/plan.js'; import { airfields } from '../src/airport.js'; import { direct } from '../src/direct.js'; import { compile } from '../src/compile.js'; import { short } from '../src/fit.js';
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const table = load('airport.json'), fields = airfields(table), book = atlas(gazetteer(load('place.json'), also), called); book.spots(load('spot.json'), load('place.json').pref);
const fly = async (q, seconds) => { const ask = read(q), { plan, wrong } = await planOf({ ...ask, seconds: seconds ?? ask.seconds }, book, null, null, fields.ends(ask)); assert.ok(plan, JSON.stringify(wrong)); return { plan, made: compile(direct(plan), plan.line, () => 0) }; };
const D = Math.PI / 180;
/** 滑走路の中心線からの横のずれ m、滑走路の初めの端からの前後 m、向きのずれ 度。 */
const off = ({ ends: [a, b] }, p) => {
  const k = 111320 * Math.cos(a[1] * D), v = [(b[0] - a[0]) * k, (b[1] - a[1]) * 111130], L = Math.hypot(...v), q = [(p.lng - a[0]) * k, (p.lat - a[1]) * 111130], head = Math.atan2(v[0], v[1]) / D;
  return { side: Math.abs(q[0] * v[1] - q[1] * v[0]) / L, along: (q[0] * v[0] + q[1] * v[1]) / L, turn: Math.abs(((p.bearing - head + 540) % 360) - 180), length: L };
};

for (const [q, a, b] of [['#新千歳から成田まで飛べ', '新千歳空港', '成田空港'], ['#from-New-Chitose/to-Narita/fly', '新千歳空港', '成田空港'], ['#羽田から/福岡まで/飛べ', '羽田空港', '福岡空港'], ['#那覇空港から/新千歳空港まで/飛べ', '那覇空港', '新千歳空港'], ['#成田国際空港@35.772,140.393から/関空まで/飛べ', '成田空港', '関西空港']])
  test(`${q}: 滑走路の中心線に沿って飛び立ち、降りて止まる`, async () => {
    const { plan, made: m } = await fly(q), from = plan.sights[0], to = plan.sights.at(-1), n = m.poses.length; assert.equal(from.name.ja, a); assert.equal(to.name.ja, b); assert.equal(await short(plan, async () => null), null);
    for (let i = 0; i < n; i++) if (m.heights[i] < 1) { const o = off((i < n / 2 ? from : to).runway, m.poses[i]); assert.ok(o.side < 5, `${i * 0.05}秒 横に${o.side}m`); if (m.heights[i] < 0.5) assert.ok(o.turn < 1, `${i * 0.05}秒 ${o.turn}度`); }
    const first = off(from.runway, m.poses[0]), last = off(to.runway, m.poses.at(-1)); assert.ok(Math.abs(first.along) < 5 && last.along > 300 && last.along < 0.8 * last.length, last.along);
    const low = m.heights.filter((h) => h < 0.055).length / 20; assert.ok(low >= 5, `滑走路のすぐ上に${low}秒`);
    for (let i = 20; i < n; i++) assert.ok(Math.abs(((m.poses[i].bearing - m.poses[i - 20].bearing + 540) % 360) - 180) < 30);
    const speed = (i) => Math.hypot((m.poses[i].lng - m.poses[i - 1].lng) * 90, (m.poses[i].lat - m.poses[i - 1].lat) * 111) / 0.05; assert.ok(speed(n - 1) < 0.05 && speed(n - 21) > speed(n - 1)); // 止まって終わる
  });
test('町とも読める名前は、もう片方がはっきり空港のときだけ、空港と読む', () => {
  const ends = (q) => { const e = fields.ends(read(q)); return [e.from?.ja ?? null, e.to?.ja ?? null]; };
  assert.deepEqual(ends('#成田から/福岡まで/飛べ'), [null, null]); assert.deepEqual(ends('#羽田から/福岡まで/飛べ'), ['羽田空港', '福岡空港']); assert.deepEqual(ends('#羽田から/鎌倉まで/飛べ'), ['羽田空港', null]);
  assert.deepEqual(ends('#伊丹空港から/仙台まで/飛べ'), ['伊丹空港', '仙台空港']); assert.deepEqual(ends('#羽田から/大島まで/飛べ'), ['羽田空港', null]); assert.deepEqual(ends('#羽田空港を回って/飛べ'), [null, null]);
  for (const n of ['成田空港', '成田国際空港', 'Narita Airport', 'Narita International Airport', 'NRT', '羽田', '東京国際空港', 'Haneda', '関空', '関西国際空港', 'セントレア', '伊丹空港', '大阪国際空港', '新千歳']) assert.ok(fields.ends({ from: n, to: '那覇空港' }).from, n);
});
test('片方だけ空港でも飛べる。もう片方は、ふだんの迫り方のまま', async () => {
  const { plan, made } = await fly('#羽田から/鎌倉まで/飛べ'); assert.ok(plan.sights[0].runway && !plan.sights.at(-1).runway); assert.ok(made.heights.at(-1) > 0.4 && made.heights[0] < 0.06);
});
test('頼まれた見どころは、間に合えば回る', async () => { const { plan } = await fly('#羽田から/富士山/伊丹空港まで/飛べ'); assert.deepEqual(plan.sights.map((s) => s.name.ja), ['羽田空港', '富士山', '伊丹空港']); });
test('どの空港も、那覇か新千歳へ、滑走路から滑走路へ飛べる', async () => {
  for (const [code, ja] of table) for (const q of [`#${ja}から/${code === 'CTS' || code === 'OKA' ? '羽田空港' : '新千歳空港'}まで/飛べ`]) { const { plan, made } = await fly(q); assert.ok(plan.sights[0].runway && plan.sights.at(-1).runway, q); assert.ok(made.floor.every((f, i) => made.alt[i] >= f), q); }
});
test('題は、空港の名前で言う', async () => { const { plan } = await fly('#新千歳から成田まで40秒で飛べ'); assert.equal(title(plan, 'ja'), '新千歳空港から成田空港まで、40秒で飛べ'); assert.equal(title(plan, 'en'), 'Fly from New Chitose Airport to Narita Airport in 40 seconds'); });
