import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { read } from '../src/ask.js'; import { gazetteer } from '../src/place.js'; import { planOf, explain, fixes } from '../src/plan.js'; import also from '../src/also.js'; import { short } from '../src/fit.js';
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const book = gazetteer(load('place.json'), also), plan = async (q) => planOf(read(q), book, (n) => load(`shore/${n}.json`));
const why = async (q) => { const r = await plan(q); assert.ok(r.wrong, q); for (const l of ['ja', 'en']) for (const e of explain(r.wrong, l)) assert.ok(e.why && e.how); return r.wrong.map((w) => w.why).join(); };
const ONE = '?from=Nemuro&to=Wakkanai&along=coast&sec=40&see=Cape+Shiretoko,Abashiri:orbit,Cape+Soya&end';

test('頼みのないリンクは、頼みとして読まない', () => { for (const q of ['', '?lang=en', '?info&fresh', '?fbclid=x']) assert.equal(read(q), null); });
test('合格の一本: 海岸を左に見て、約650km', async () => {
  assert.ok(('https://dwg7.unopengis.org/tobe/' + ONE).length < 200);
  const { plan: p } = await plan(ONE); assert.equal(p.land, 'left'); assert.equal(p.seconds, 40); assert.ok(p.km > 550 && p.km < 750, p.km);
  assert.deepEqual(p.sights.map((s) => s.name.ja), ['根室', '知床岬', '網走', '宗谷岬', '稚内']); assert.equal(p.sights[2].act, 'orbit');
});
test('日本語、二重の %、&amp;、全角でも、同じ計画になる', async () => {
  const want = JSON.stringify(await plan(ONE)), jaq = 'from=根室&to=稚内&along=coast&sec=40&see=知床岬、網走:orbit、宗谷岬&end';
  const once = encodeURIComponent(jaq).replace(/%3D/g, '=').replace(/%26/g, '&');
  for (const q of ['?' + jaq, '?' + once, '?' + once.replace(/%/g, '%25'), '?' + jaq.replace(/&/g, '&amp;'), '?' + encodeURIComponent(jaq), '?' + jaq.replace('40', '４０秒'), '?' + jaq + '=', '?' + jaq + ')。', ONE + '&utm_source=linkedin.com']) assert.equal(JSON.stringify(await plan(q)), want, q);
});
test('どの長さで切れても、変な所へは飛ばずに止まる', async () => { for (let n = 8; n < ONE.length; n++) { const a = read(ONE.slice(0, n)); if (a) assert.ok(a.wrong.length, ONE.slice(0, n)); } });
test('地名は、どの言い方でも同じ所に着く', () => {
  const at = (s) => { const r = book.find(s); return r.place?.ja ?? (r.many ? 'many' : 'none'); };
  for (const [w, ...names] of [['知床岬', '知床岬', 'しれとこみさき', 'Shiretoko Misaki', 'Cape Shiretoko', 'shiretoko cape', 'Shiretoko-misaki'], ['根室市', '根室', '根室市', 'Nemuro', 'Nemuro City', 'Nemuro-shi', '北海道根室市', 'Nemuro, Hokkaido'], ['富士山', '富士山', 'Mt. Fuji', 'Mount Fuji', 'Fujisan', 'Fuji-san'], ['東京都', '東京', 'Tokyo', 'Tōkyō', 'Toukyou'], ['大阪市', '大阪', 'Osaka', 'Ōsaka'], ['京都市', '京都', 'Kyoto'], ['琵琶湖', 'Lake Biwa', 'びわ湖'], ['潮岬', '潮岬', 'Cape Shionomisaki', 'Shionomisaki', 'Cape Shiono'], ['龍飛崎', '竜飛崎', '竜飛岬', 'Cape Tappi', 'Tappizaki'], ['佐渡島', '佐渡島', 'Sado Island', 'Sadogashima'], ['美浜町', '福井県美浜町', 'Mihama, Fukui'], ['府中市', 'Fuchu Hiroshima', 'Hiroshima Fuchu City', '広島県府中市'], ['美浜町', 'Mihama Fukui'], ['四国', '四国', 'Shikoku'], ['九州', 'Kyushu', 'Kyūshū'], ['槍ヶ岳', '槍ヶ岳', '槍が岳'], ['神戸市', 'Kobe'], ['野付崎', '野付半島', 'Notsuke Peninsula'], ['鎌倉市', 'Kamakura'], ['新潟市', 'Niigata'], ['那覇市', 'Naha'], ['犬吠埼', '犬吠埼', '犬吠崎', 'Cape Inubo'], ['淡路島', 'Awaji Island', '淡路島'], ['サロマ湖', 'Lake Saroma', 'サロマ湖']]) for (const n of names) assert.equal(at(n), w, n);
  for (const n of ['府中', '美浜町', '大島']) assert.equal(at(n), 'many', n);
});
test('飛べない頼みは、理由を出して止まる', async () => {
  for (const [w, q] of [['cut', '?from=Nemuro&to=Wakkanai'], ['missing', '?from=Nemuro&end'], ['unknown', '?from=Nemurro&to=Wakkanai&end'], ['unknown', '?from=Paris&to=Wakkanai&end'], ['many', '?from=府中&to=東京&end'], ['inland', '?from=松本市&to=東京&along=coast&end'], ['apart', '?from=青森&to=函館&along=coast&end'], ['sec?', '?from=根室&to=稚内&sec=5&end'], ['along?', '?from=根室&to=稚内&along=river&end'], ['act?', '?from=根室&to=稚内&see=網走:spin&end'], ['nowhere', '?from=根室&to=根室&end'], ['garbled', '?from=%E6%A0&to=稚内&end']]) assert.ok((await why(q)).split(',').includes(w), q + ' ' + await why(q));
});
test('近い名前を示す', async () => { const { wrong } = await plan('?from=Nemurro&to=Wakanai&end'); assert.deepEqual(wrong.map((w) => w.list[0].ja), ['根室市', '稚内市']); });
test('寄れない見どころは飛ばして、道は飛ぶ', async () => { const r = await plan('?from=根室&to=稚内&along=coast&see=富士山,どこか,知床岬&end'); assert.deepEqual(r.plan.sights.map((s) => s.name.ja), ['根室', '知床岬', '稚内']); assert.deepEqual(r.skipped.map((s) => s.ja ?? s), ['どこか', '富士山']); });
test('見どころがなければ、道のそばから選ぶ', async () => { const { plan: p } = await plan('?from=根室&to=稚内&along=coast&sec=40&end'); assert.ok(p.sights.length >= 4); });
test('同じ名前の見どころは、道に近いほう', async () => { const { plan: p } = await plan('?from=Matsumoto&to=Toyama&see=Mt.+Yari,Tateyama&end'); assert.deepEqual(p.sights.slice(1, 3).map((s) => s.name.ja), ['槍ヶ岳', '立山']); });
test('速すぎる頼みには、飛べる秒数を答える', async () => { const q = '?from=Aomori&to=Shimonoseki&along=coast&sec=20&end', { plan: p } = await plan(q), need = await short(p, async (seconds) => (await planOf({ ...read(q), seconds }, book, (n) => load(`shore/${n}.json`))).plan); assert.ok(need > 20 && need <= 120, need); });
test('生成AIが書いたリンクは、ぜんぶ飛べる', async () => {
  const links = readFileSync(new URL('written/claude.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('?')); assert.equal(links.length, 60);
  for (const q of links) { const r = await plan(q); assert.ok(r.plan, q); assert.equal(await short(r.plan, () => null), null, q); }
});
test('直し方は、一押しで飛べるリンクにもする', async () => {
  for (const [q, n] of [['?from=青森&to=函館&along=coast&lang=ja&end', 1], ['?from=Nemurro&to=Wakkanai&end', 3], ['?from=府中&to=東京&end', 3]]) {
    const r = await plan(q), f = fixes(r.wrong, 'ja', q); assert.equal(f.length, n, q); for (const { href } of f) assert.ok((await plan(href)).plan, href);
  }
  assert.deepEqual(fixes((await plan('?from=Nemuro')).wrong, 'ja', '?from=Nemuro'), []);
});
