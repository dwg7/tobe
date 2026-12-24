// bulletin.txt は、2026-12-23 正午の原稿からの抜粋(出典: 気象庁)。空白の数は、もとと少し違うかもしれない。
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { parse, report } from '../src/weather.js'; import { choose, captionAt, source } from '../src/caption.js';
import { first } from '../src/flight.js'; import { direct } from '../src/direct.js'; import { compile } from '../src/compile.js';
const text = readFileSync(new URL('bulletin.txt', import.meta.url), 'utf8'), made = parse(text);
const plan = first(JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url))).line), m = compile(direct(plan), plan.line, () => 0), where = (t) => m.eyes[Math.min(m.eyes.length - 1, Math.round(t / m.step))];
const list = choose(made, where, 40), bare = (s) => s.replace(/\s/g, '');

test('日付と、地点の行と、段落の最初の文を読む', () => {
  assert.deepEqual(made.date, [2026, 12, 23]); assert.equal(source(made), '気象庁発表 12月23日正午の気象通報');
  assert.equal(made.rows.find((r) => r.name === '稚内').text, '稚内 西南西 風力２ 晴れ ２５ｈＰａ ２度'); assert.equal(made.rows.find((r) => r.name === '石垣島').text, '石垣島 北北東 風力３ 雨 ２３ｈＰａ ２１度');
  assert.equal(made.rows.find((r) => r.name === 'ハバロフスク').text, 'ハバロフスク 風弱く くもり ２５ｈＰａ ー１０度');
  assert.ok(made.says.every((s) => !s.text.startsWith('中心'))); assert.deepEqual(made.says.find((s) => s.text.includes('等圧線')).at, [[142, 57], [147, 49], [180, 36], [177, 33]]);
});
test('最初の一本: 根室で始まり、オホーツク海の文があり、稚内で終わる', () => { assert.ok(list[0].text.startsWith('根室 ')); assert.ok(list.at(-1).text.startsWith('稚内 ')); assert.ok(list.slice(1, -1).some((c) => c.text.includes('オホーツク海'))); assert.ok(list.every((c) => !c.text.includes('モンゴル'))); });
test('道から遠い文は出さない。見どころの行は、見ている間に出る', () => {
  const fly = (at, off = 0) => (t) => [at[0] + (t - 20) * 0.02 + off, at[1]], says = (at) => choose(made, fly(at), 40).map((c) => c.text).join();
  assert.ok(!says([136.9, 35.2]).includes('オホーツク海')); assert.ok(!choose({ rows: [], says: [{ text: '朝鮮半島の北緯３８度、東経１２６度には、高気圧があります。', at: [[126, 38]] }] }, fly([133.5, 33.5]), 40).length);
  const [c] = choose({ rows: [{ name: '室戸岬', text: '室戸岬 西 風力３' }], says: [] }, fly([134.17, 33.2]), 40, [{ at: [134.1766, 33.2435], from: 12 }]); assert.equal(c.from, 12);
});
test('原稿の言葉を変えない', () => { for (const c of list) assert.ok(bare(text).includes(bare(c.text)), c.text); });
test('重ならず、読める長さだけ出る', () => { list.forEach((c, i) => { assert.ok(c.to - c.from >= Math.max(3.5, [...c.text].length / 9) - 1e-9); assert.ok(c.from >= 0 && c.to <= 40); if (i) assert.ok(c.from > list[i - 1].to); }); const at = captionAt(list); assert.deepEqual(at(5), at(5)); });
test('取れない、読めない、古い原稿では、何も出さない', async () => {
  const old = globalThis.fetch, day = new Date('2026-12-23T12:00:00Z'), reply = (r) => { globalThis.fetch = async () => r; };
  assert.equal(parse('404'), null); globalThis.fetch = async () => { throw new Error('x'); }; assert.equal(await report(day), null);
  reply(new Response('', { status: 404 })); assert.equal(await report(day), null); reply(new Response('こわれた')); assert.equal(await report(day), null); globalThis.fetch = old;
});
