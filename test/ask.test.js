import { direct } from '../src/direct.js'; import { airfields } from '../src/airport.js';
import { compile } from '../src/compile.js'; import { follow } from '../src/follow.js'; import { lens } from '../src/lens.js'; import { onScreen, SCREENS } from '../tools/judge.mjs';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { read, write, tongue } from '../src/ask.js'; import { atlas } from '../src/atlas.js'; import called from '../src/called.js'; import { gazetteer } from '../src/place.js'; import { planOf, explain, fixes } from '../src/plan.js'; import also from '../src/also.js'; import { railway } from '../src/rail.js'; import { short } from '../src/fit.js';
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const air = airfields(load('airport.json')), net = railway(load('rail.json')), railOf = async () => net;
const book = atlas(gazetteer(load('place.json'), also), called), plan = async (q) => planOf(read(q), book, (n) => load(`shore/${n}.json`), railOf, read(q).along === 'straight' ? air.ends(read(q)) : undefined);
book.spots(load('spot.json'), load('place.json').pref); book.stations(net.stations);
const why = async (q) => { const r = await plan(q); assert.ok(r.wrong, q); for (const l of ['ja', 'en']) for (const e of explain(r.wrong, l)) assert.ok(e.why && e.how); return r.wrong.map((w) => w.why).join(); };
const ONE = '#from-Nemuro/Cape-Shiretoko/around-Abashiri/Cape-Soya/to-Wakkanai/along-the-coast/in-40-seconds/low/fly', JA = '#根室から/知床岬/網走を回って/宗谷岬/稚内まで/海岸線を/40秒で/低く/飛べ';

test('頼みのないリンクは、頼みとして読まない', () => { for (const q of ['', '#']) assert.equal(read(q), null); });
test('合格の一本: 頼みの文が、そのままリンクになる', async () => {
  const { plan: p } = await plan('#根室から稚内まで、海岸線を40秒で低く飛べ'); assert.equal(p.seconds, 40); assert.equal(p.land, 'left'); assert.equal(p.sights[0].name.ja + p.sights.at(-1).name.ja, '根室稚内');
});
test('合格の一本: 海岸を左に見て、約650km', async () => {
  assert.ok(('https://dwg7.unopengis.org/tobe/' + ONE).length < 200);
  const { plan: p } = await plan(ONE); assert.equal(p.land, 'left'); assert.equal(p.seconds, 40); assert.ok(p.km > 550 && p.km < 750, p.km);
  assert.deepEqual(p.sights.map((s) => s.name.ja), ['根室', '知床岬', '網走', '宗谷岬', '稚内']); assert.equal(p.sights[2].act, 'orbit');
});
test('日本語と英語、% の記号、二重の %、全角、続けて書いた文でも、同じ計画になる', async () => {
  const want = JSON.stringify(await plan(ONE)), once = '#' + encodeURIComponent(JA.slice(1));
  for (const q of [JA, once, once.replace(/%2F/g, '/'), once.replace(/%/g, '%25'), JA.replace('40', '４０'), JA.replace(/\//g, '／'), JA + '。', JA + ')', JA + '/', ONE.replace(/-/g, '%20'), ONE.replace(/-/g, '_'), '#根室から、知床岬、網走を回って、宗谷岬、稚内まで、海岸線を40秒で低く飛べ', '#根室から知床岬、網走を回って宗谷岬、稚内まで海沿いに40秒で低く飛べ']) assert.equal(JSON.stringify(await plan(q)), want, q);
  assert.equal(tongue(JA), 'ja'); assert.equal(tongue(once), 'ja'); assert.equal(tongue(ONE), 'en'); assert.equal(tongue(''), null);
});
test('頼みとリンクは、行き来しても変わらない', async () => { for (const q of [JA, ONE, '#佐渡島を一周/飛べ', '#around-Sado-Island/in-60-seconds/fly', '#from-Sapporo/to-Kushiro/high/fly']) assert.deepEqual(read(write(read(q), tongue(q))), read(q)); });
test('島の一周は、一言で頼める', async () => { for (const q of ['#佐渡島を一周/飛べ', '#佐渡島を/一周/飛べ', '#佐渡島を一周して飛べ', '#around-Sado-Island/fly']) { const { plan: p } = await plan(q); assert.ok(p.land); assert.equal(p.sights[0].name.ja, '佐渡島'); assert.equal(p.sights.at(-1).name.ja, '佐渡島'); } });
test('どの長さで切れても、変な所へは飛ばずに止まる', () => { for (const q of [JA, ONE, '#根室から稚内まで、海岸線を40秒で低く飛べ']) for (let n = 2; n < q.length; n++) assert.ok(read(q.slice(0, n)).wrong.length, q.slice(0, n)); const e = '#' + encodeURIComponent(JA.slice(1)); for (let n = 2; n < e.length; n++) assert.ok(read(e.slice(0, n)).wrong.length, e.slice(0, n)); });
test('地名は、どの言い方でも同じ所に着く', () => {
  const at = (s) => { const r = book.find(s); return r.place?.ja ?? (r.many ? 'many' : 'none'); };
  for (const [w, ...names] of [['知床岬', '知床岬', 'しれとこみさき', 'Shiretoko Misaki', 'Cape Shiretoko', 'shiretoko cape', 'Shiretoko-misaki'], ['根室市', '根室', '根室市', 'Nemuro', 'Nemuro City', 'Nemuro-shi', '北海道根室市', 'Nemuro, Hokkaido'], ['富士山', '富士山', 'Mt. Fuji', 'Mount Fuji', 'Fujisan', 'Fuji-san'], ['東京都', '東京', 'Tokyo', 'Tōkyō', 'Toukyou'], ['大阪市', '大阪', 'Osaka', 'Ōsaka'], ['京都市', '京都', 'Kyoto'], ['琵琶湖', 'Lake Biwa', 'びわ湖'], ['潮岬', '潮岬', 'Cape Shionomisaki', 'Shionomisaki', 'Cape Shiono'], ['龍飛崎', '竜飛崎', '竜飛岬', 'Cape Tappi', 'Tappizaki'], ['佐渡島', '佐渡島', 'Sado Island', 'Sadogashima'], ['美浜町', '福井県美浜町', 'Mihama, Fukui'], ['府中市', 'Fuchu Hiroshima', 'Hiroshima Fuchu City', '広島県府中市'], ['美浜町', 'Mihama Fukui'], ['四国', '四国', 'Shikoku'], ['九州', 'Kyushu', 'Kyūshū'], ['槍ヶ岳', '槍ヶ岳', '槍が岳'], ['神戸市', 'Kobe'], ['野付崎', '野付半島', 'Notsuke Peninsula'], ['鎌倉市', 'Kamakura'], ['新潟市', 'Niigata'], ['那覇市', 'Naha'], ['犬吠埼', '犬吠埼', '犬吠崎', 'Cape Inubo'], ['淡路島', 'Awaji Island', '淡路島'], ['サロマ湖', 'Lake Saroma', 'サロマ湖']]) for (const n of names) assert.equal(at(n), w, n);
  for (const n of ['府中', '美浜町', '大島']) assert.equal(at(n), 'many', n);
});
test('飛べない頼みは、理由を出して止まる', async () => {
  for (const [w, q] of [['cut', '#from-Nemuro/to-Wakkanai'], ['missing', '#from-Nemuro/fly'], ['unknown', '#from-Nemurro/to-Wakkanai/fly'], ['unknown', '#from-Paris/to-Wakkanai/fly'], ['abroad', '#from-Paris@48.857,2.352/to-Wakkanai/fly'], ['many', '#東京から/硫黄島まで/飛べ'], ['inland', '#松本市から/東京まで/海岸線を/飛べ'], ['apart', '#青森から/函館まで/海岸線を/飛べ'], ['sec?', '#根室から/稚内まで/5秒で/飛べ'], ['way?', '#根室から/稚内まで/川に沿って/飛べ'], ['garbled', '#%E6%A0/%E7%A8%9A%E5%86%85/fly']]) assert.ok((await why(q)).split(',').includes(w), q + ' ' + await why(q));
});
test('近い名前を示す', async () => { const { wrong } = await plan('#from-Nemurro/to-Wakanai/fly'); assert.deepEqual(wrong.map((w) => w.list[0].ja), ['根室市', '稚内市']); });
test('寄れない見どころは飛ばして、道は飛ぶ', async () => { const r = await plan('#根室から/富士山/どこか/知床岬/稚内まで/海岸線を/飛べ'); assert.deepEqual(r.plan.sights.map((s) => s.name.ja), ['根室', '知床岬', '稚内']); assert.deepEqual(r.skipped.map((s) => s.ja ?? s), ['どこか', '富士山']); });
test('見どころがなければ、道のそばから選ぶ', async () => { const { plan: p } = await plan('#根室から/稚内まで/海岸線を/40秒で/飛べ'); assert.ok(p.sights.length >= 4); });
test('同じ名前の見どころは、道に近いほう', async () => { const { plan: p } = await plan('#from-Matsumoto/Mt.-Yari/Tateyama/to-Toyama/fly'); assert.deepEqual(p.sights.slice(1, 3).map((s) => s.name.ja), ['槍ヶ岳', '立山']); });
test('速すぎる頼みには、飛べる秒数を答える', async () => { const q = '#from-Aomori/to-Shimonoseki/along-the-coast/in-20-seconds/fly', { plan: p } = await plan(q), need = await short(p, async (seconds) => (await planOf({ ...read(q), seconds }, book, (n) => load(`shore/${n}.json`))).plan); assert.ok(need > 20 && need <= 120, need); });
test('生成AIが書いたリンクは、ぜんぶ飛べる', async () => {
  const links = readFileSync(new URL('written/claude.txt', import.meta.url), 'utf8').split('\n').filter((l) => /^#[^# ]/.test(l)); assert.equal(links.length, 355);
  for (const q of links) { const r = await plan(q); assert.ok(r.plan, q); assert.equal(await short(r.plan, () => null), null, q); }
});
test('直し方は、一押しで飛べるリンクにもする', async () => {
  for (const [q, n] of [['#青森から/函館まで/海岸線を/飛べ', 1], ['#from-Nemurro/to-Wakkanai/fly', 3], ['#硫黄島から/東京まで/飛べ', 2]]) {
    const r = await plan(q), f = fixes(r.wrong, 'ja', read(q)); assert.equal(f.length, n, q); for (const { href } of f) assert.ok((await plan(href)).plan, href);
  }
  assert.deepEqual(fixes((await plan('#根室から/飛べ')).wrong, 'ja', read('#根室から/飛べ')), []);
});
test('列島の縦断でも、間が空かないように見どころを選ぶ', async () => { const { plan: p } = await plan('#稚内から/鹿児島まで/飛べ'); assert.ok(p.sights.length >= 6, p.sights.map((s) => s.name.ja).join()); });

const KM = (a, b) => Math.hypot((a[0] - b[0]) * 111.3 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111.1), off = (p, at) => Math.min(...p.track.map((q) => KM(q, at)));
test('合格の一本: 札幌から白老までJRで行きます', async () => {
  const { plan: p } = await plan('#札幌から白老までJRで行きます'); assert.equal(p.rail, 'jr'); assert.equal(p.sights[0].name.ja + p.sights.at(-1).name.ja, '札幌白老'); assert.ok(p.km > 85 && p.km < 100, p.km);
  for (const at of [[141.6520, 42.8283], [141.5970, 42.6397]]) assert.ok(off(p, at) < 1.5, at); // 千歳駅、苫小牧駅のあたり
  for (const q of ['#札幌から/白老まで/JRで/飛べ', '#札幌駅から/白老駅まで/JRで/飛べ', '#札幌市から/白老町まで/JRで/飛べ', '#from-Sapporo/to-Shiraoi/by-JR/fly', '#from-Sapporo-Station/to-Shiraoi/by-JR/fly']) assert.deepEqual((await plan(q)).plan?.track, p.track, q);
});
test('線路の頼みは、行き来しても変わらず、切れたら止まる', async () => {
  for (const q of ['#札幌から/苫小牧/白老まで/JRで/飛べ', '#東京から/新大阪まで/新幹線で/飛べ', '#from-Kyoto/to-Nara/by-train/fly']) { assert.deepEqual(read(write(read(q), tongue(q))), read(q)); for (let n = 2; n < q.length; n++) assert.ok(read(q.slice(0, n)).wrong.length, q.slice(0, n)); }
  const s = '#札幌から白老までJRで行きます'; for (let n = 2; n < s.length; n++) assert.ok(read(s.slice(0, n)).wrong.length, s.slice(0, n));
});
test('線路は、ふつうに乗る道を通り、途中の駅で道筋を選べる', async () => {
  const passes = async (q, ...at) => { const { plan: p } = await plan(q); assert.ok(p, q); return at.map((a) => off(p, a) < 3); };
  assert.deepEqual(await passes('#新宿から/松本まで/JRで/飛べ', [138.5689, 35.6669]), [true]);                 // 甲府
  const OTARU = [140.9937, 43.1977], MURORAN = [141.0337, 42.3459];                                           // 小樽、東室蘭
  assert.deepEqual(await passes('#札幌から/函館まで/JRで/飛べ', OTARU, MURORAN), [false, true]); assert.deepEqual(await passes('#札幌から/小樽/函館まで/JRで/飛べ', OTARU, MURORAN), [true, false]);
  assert.deepEqual(await passes('#岡山から/高知まで/JRで/飛べ', [133.8100, 34.4600]), [true]);                  // 瀬戸大橋の北
});
test('線路で行けない頼みは、理由と直し方を出して止まる', async () => {
  for (const [w, q] of [['nostation', '#札幌から/那覇まで/JRで/飛べ'], ['norail', '#札幌から/那覇空港まで/鉄道で/飛べ'], ['many', '#from-Hiroshima/to-Fuchu/by-JR/fly'], ['way?', '#札幌から/白老まで/室蘭本線で/飛べ'], ['nowhere', '#東京から/東京まで/JRで/飛べ'], ['unknown', '#from-Paris/to-Sapporo/by-JR/fly']]) {
    assert.equal(await why(q), w, q); const r = await plan(q); for (const { href } of fixes(r.wrong, 'ja', read(q))) assert.ok((await plan(href)).plan, href);
  }
});
test('鉄道の旅は、着く駅の手前で、駅を見て終わる', async () => {
  const { plan: p } = await plan('#札幌から白老までJRで行きます'), f = direct(p), [a, b] = [f.line.at(-1), p.sights.at(-1).at], km = Math.hypot((a[0] - b[0]) * 82, (a[1] - b[1]) * 111);
  assert.ok(km > 0.9 && km < 1.4, km); assert.deepEqual(f.sights.at(-1).look, b);
});
test('目的地を早くから正面に捉え、速度を落として終わる', async () => {
  for (const q of ['#根室から/知床岬/網走/宗谷岬/稚内まで/海岸線を/40秒で/飛べ', '#札幌から白老までJRで行きます', '#京都から姫路までJRで/飛べ', '#東京から名古屋まで/飛べ', '#高知から室戸岬まで海岸線を/飛べ', '#大阪から姫路城まで/飛べ']) for (const size of Object.values(SCREENS)) for (const path of [compile, follow]) {
    const { plan: p } = await plan(q), made = path(direct(p), p.line, () => 0, { tilt: lens(...size).tilt, size }), P = made.poses, to = p.sights.at(-1).at, one = Math.round(1 / made.step);
    const away = (e) => Math.hypot((to[0] - e.lng) * 111.32 * Math.cos(to[1] * Math.PI / 180), (to[1] - e.lat) * 111.13, e.alt / 1000), end = onScreen(P.at(-1), to, 0, size);
    let held = 0; for (const e of [...P].reverse()) { const o = onScreen(e, to, 0, size); if (!o || Math.abs(o.x) > 0.4 || o.y < -0.6 || o.y > 0.35) break; held += made.step; }
    assert.ok(held >= 4.9, `${q} ${held}秒`); assert.ok(Math.abs(end.x) < 0.1 && Math.abs(end.y) < 0.2, q);
    if (p.sights.at(-1).small) assert.ok(away(P.at(-1)) < 1.8, `${q} ${away(P.at(-1))}km`);
    const pace = (away(P.at(-one - 1)) - away(P.at(-1))) / away(P.at(-1)); assert.ok(pace > 0 && pace < 0.12, `${q} ${pace}`); // 終わりの1秒で、近づく割合
    for (let i = P.length - (path === follow ? 5 : 6) * one; i < P.length; i++) assert.ok(Math.abs(P[i].bearing - P[i - one].bearing) <= 36, q);
  }
});
test('頼み方のページの例は、ぜんぶ飛べる', async () => {
  const links = [...readFileSync(new URL('../src/ask.html', import.meta.url), 'utf8').matchAll(/href="\.\.\/(#[^"]+)" target="_blank"/g)].map((m) => m[1]); assert.ok(links.length >= 8);
  for (const q of links) { const r = await plan(q); assert.ok(r.plan, q); assert.equal(await short(r.plan, () => null), null, q); }
});
test('行き先が一つだけなら、そこを回り込んで見せる', async () => {
  for (const q of ['#姫路城を回って/飛べ', '#姫路城/飛べ', '#姫路城へ/飛べ', '#姫路城@34.839,134.694を回って/飛べ', '#around-Himeji-Castle/fly', '#around-Himeji-Castle@34.8394,134.6939/fly', '#根室から/根室まで/飛べ']) { const { plan: p } = await plan(q); assert.ok(p?.circle, q); if (!q.includes('根室')) assert.equal(p.sights[0].name.ja, '姫路城', q); assert.equal(await short(p, () => null), null, q); }
  for (const q of ['#佐渡島を一周/飛べ', '#北海道を一周/飛べ']) assert.ok(!(await plan(q)).plan.circle, q);
  assert.ok((await plan('#桜島を一周/飛べ')).plan.circle); // 九州を一周しない
});
test('添えた位置: 表にある所は表の位置、同じ名前は近いほう、表にない所はその位置', async () => {
  const at = async (s) => { const r = book.find(s); return r.place && r.place.at.map((v) => +v.toFixed(2)); };
  assert.deepEqual(await at('東京タワー@35.70,139.80'), await at('東京タワー')); assert.equal(book.find('清水寺').place.pref, '京都府'); // 飛び抜けて知られた京都の清水寺
  assert.equal(book.find('清水寺@34.98,135.07').place.pref, '兵庫県'); assert.deepEqual(await at('じいちゃんち@39.33,141.53'), [141.53, 39.33]); assert.deepEqual(await at('じいちゃんち@141.53,39.33'), [141.53, 39.33]);
  assert.ok(book.find('ソウル@37.566,126.978').abroad); assert.ok(book.find('月@0,0').abroad); assert.ok(book.find('高松城').many);
  for (const q of ['#東京タワー@35.659,139.745から/横浜まで/飛べ', '#from-Tokyo-Tower@35.659,139.745/to-Yokohama/fly']) { assert.ok((await plan(q)).plan, q); assert.deepEqual(read(write(read(q), tongue(q))), read(q)); for (let n = 2; n < q.length; n++) assert.ok(read(q.slice(0, n)).wrong.length, q.slice(0, n)); }
  assert.ok((await plan('#東京タワー＠35.659，139.745から横浜まで飛べ')).plan); assert.ok((await plan('#%E6%9D%B1%E4%BA%AC%E3%82%BF%E3%83%AF%E3%83%BC%4035.659%2C139.745%E3%82%92%E5%9B%9E%E3%81%A3%E3%81%A6/%E9%A3%9B%E3%81%B9')).plan);
});
test('言われそうな呼び名で引ける', () => {
  for (const [q, w] of [['ユニバ', 'ユニバーサル・スタジオ・ジャパン'], ['ハマスタ', '横浜スタジアム'], ['軍艦島', '端島'], ['羽田', '東京国際空港'], ['関空', '関西国際空港'], ['甲子園', '阪神甲子園球場'], ['こんぴらさん', '金刀比羅宮'], ['金閣寺', '鹿苑寺'], ['Kinkaku-ji', '鹿苑寺'], ['Senso-ji Temple', '浅草寺'], ['Shibuya Crossing', '渋谷スクランブル交差点'], ['Matsumoto Castle', '松本城'], ['KIX', '関西国際空港'], ['Namba', '難波'], ['東京駅', '東京'], ['京都市東山区', '京都市東山区'], ['世田谷区三軒茶屋', '三軒茶屋'], ['東京都世田谷区下北沢', '下北沢']]) assert.equal(book.find(q).place?.ja, w, q);
});
test('「河口」などの普通名詞を、たまたま同じ字の地名と読まない', async () => {
  for (const q of ['#岐阜から/河口まで/飛べ', '#岐阜から/港まで/飛べ', '#岬を回って/飛べ', '#信濃川の源流から/新潟まで/飛べ', '#信濃川を見ながら/上流から/新潟まで/飛べ', '#from-Gifu/to-the-source/fly', '#岐阜から/河口まで/鉄道で/飛べ']) assert.equal(await why(q), 'vague', q);
  assert.deepEqual((await plan('#岐阜から/河口/名古屋まで/飛べ')).skipped, ['河口']);
  for (const q of ['#河口湖を回って/飛べ', '#港区を回って/飛べ', '#河口@35.040,136.700から/郡上八幡まで/飛べ']) assert.ok((await plan(q)).plan, q);
  const { plan: p } = await plan('#河口@35.040,136.700から/郡上八幡まで/飛べ'); assert.ok(KM(p.sights[0].at, [136.7, 35.04]) < 1);
});
test('川の名前と一緒の「河口」は、その川の河口', async () => {
  for (const q of ['#長良川河口から/郡上八幡まで/飛べ', '#長良川の河口から/郡上八幡まで/飛べ', '#from-the-mouth-of-the-Nagara-River/to-Gujo/fly', '#from-Nagara-River-mouth/to-Gujo/fly', '#河口から/長良川/郡上八幡まで/飛べ']) { const { plan: p } = await plan(q); assert.ok(p && KM(p.sights[0].at, [136.717, 35.05]) < 0.1, q); }
  const q = '#長良川を/河口から/郡上八幡まで/飛べ', r = await plan(q); assert.deepEqual(r.wrong.map((w) => w.why), ['way?']); // 川に沿う飛び方は、まだない
  const [f] = fixes(r.wrong, 'ja', read(q)); assert.equal(f.href, '#長良川の河口から/郡上八幡まで/飛べ'); assert.ok((await plan(f.href)).plan);
  assert.equal(await why('#国道1号を/東京から/大阪まで/飛べ'), 'way?'); assert.ok((await plan('#長良川を見ながら/岐阜から/郡上八幡まで/飛べ')).plan); assert.ok((await plan('#北海道を一周/飛べ')).plan);
});
