// test/tsuho/1223.txt は、2026-12-23 正午の原稿(船舶の報告と海域の段落を一部省いた)。fronts.txt は 12-20 の漁業気象からの抜粋。出典: 気象庁。
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { parse } from '../src/tsuho/bulletin.js'; import { visits, course } from '../src/tsuho/course.js'; import { timing, swirl, seasIn } from '../src/tsuho/chart.js'; import { reading, degrees } from '../src/tsuho/speech.js'; import { choose } from '../src/tsuho/voice.js'; import { eye, leeward } from '../src/tsuho/air.js'; import { compile } from '../src/compile.js'; import { drawable } from '../src/tsuho/symbol.js';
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
test('風になる: 各地点を、風下へ、風力に応じた速さで通り抜け、間でも急に回らない', () => {
  const P = m.poses, speed = []; m.cues.forEach((c, i) => {
    const w = list[i].wind; if (!w) return; const [a, b] = [Math.ceil(c.from / m.step), Math.floor(c.to / m.step)], off = (d) => Math.abs(((((d - w.from - 180) % 360) + 540) % 360) - 180), k = Math.cos((P[a].lat * Math.PI) / 180);
    for (let j = a; j <= b; j++) assert.ok(off(P[j].bearing) < 15, `${list[i].name} 目の向き ${off(P[j].bearing)}`);
    assert.ok(off((Math.atan2((P[b].lng - P[a].lng) * k, P[b].lat - P[a].lat) * 180) / Math.PI) < 5, `${list[i].name} 進む向き`); speed.push([w.force, (Math.hypot((P[b].lng - P[a].lng) * k, P[b].lat - P[a].lat) * 111) / (c.to - c.from)]);
  });
  const mean = (f) => { const v = speed.filter((s) => s[0] === f).map((s) => s[1]); return v.reduce((x, y) => x + y, 0) / v.length; }; assert.ok(mean(1) < mean(2) && mean(2) < mean(3) && mean(3) < mean(4) && mean(4) < mean(6)); assert.ok(mean(6) > 2.3 * mean(1));
});
test('風が逆向きの地点が続いても、風のない地点があっても、急に回らない。動きを減らす設定では、静かに寄る', () => {
  const turning = (rows, o) => { const f = course(rows, o), P = compile(f, f.line, () => 0).poses; let most = 0; for (let i = 20; i < P.length; i++) most = Math.max(most, Math.abs(P[i].bearing - P[i - 20].bearing)); assert.ok(P.every((p) => Number.isFinite(p.lng + p.lat + p.alt + p.bearing))); return most; };
  assert.ok(turning(list.map((r, i) => ({ ...r, wind: { from: i % 2 ? 45 : 225, force: 8 } }))) < 60); assert.ok(turning(list.map((r, i) => ({ ...r, wind: i % 3 ? null : { from: (i * 157) % 360, force: 1 + (i % 9) } }))) < 60); assert.ok(turning(list, { wind: false }) < 60);
});
test('漁業気象: 言葉を変えず、読める長さだけ出し、低気圧と高気圧と前線と等圧線を全部描く', () => {
  assert.ok(chart.words.length >= 4); for (const w of chart.words) { assert.ok(bare(text).includes(w.text)); assert.ok(w.to - w.from >= [...w.text].length / 9 - 1e-9); } chart.words.forEach((w, i) => i && assert.ok(w.from > chart.words[i - 1].to));
  const all = chart.marks.map((x) => x.item); assert.equal(all.flatMap((x) => x.systems).length, 9); assert.equal(all.flatMap((x) => x.fronts).length, 2); assert.equal(all.filter((x) => x.isobar).length, 1); assert.ok(chart.seconds < 75);
});
test('知らない天気は、推測で描かない', () => { assert.ok(drawable('にわか雪')); assert.ok(!drawable('砂じんあらし')); });
test('読み上げ: どの地点も読め、言葉の順が画面と同じで、読み違えやすい所はかなにする', () => {
  for (const r of made.rows) { const { text: s, need, words } = reading(r); assert.ok(need > 2 && need < 12, r.name); assert.equal(words.map((w) => w.text).join(' '), r.text); assert.ok(words.every((w, i) => w.at > (i ? words[i - 1].at : 0) && w.at < 1)); assert.ok(!/ｈＰａ|hPa|ー\d/.test(s), s); }
  const say = (n) => reading(made.rows.find((r) => r.name === n)).text; assert.equal(say('厳原'), 'いづはらでは、ほくとうの風、風力1、くもり、29ヘクトパスカル、12度。'); assert.equal(say('富士山'), '富士山では、気温マイナス15度。'); assert.equal(say('ハバロフスク'), 'ハバロフスクでは、風弱く、くもり、25ヘクトパスカル、マイナス10度。');
  for (const n of ['名瀬', '福江', '厳原', '西郷', '潮岬', '相川']) assert.match(station[n].yomi, /^[ぁ-ん]+$/); assert.equal(degrees({ text: '気温ー１５度' }), -15); assert.equal(degrees({ text: '気温不明' }), null);
});
test('風は、吹いて来る方位から風下へ流れ、画面でも逆にならない', () => {
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9)); near(leeward(0), [0, -1]); near(leeward(270), [1, 0]); near(leeward(90), [-1, 0]); // 北風は南へ、西風は東へ
  const see = eye({ lng: 140, lat: 35, alt: 2000, bearing: 0, pitch: 70 }, [140, 35.05], 40, 400, 800), a = see([0, 0, 0]), [x] = leeward(270), b = see([x, 0, 0]); assert.ok(b[0] > a[0]); assert.ok(Math.abs(a[0] - 200) < 1e-6); // 北を見ていれば、西風は左から右へ
});
test('低気圧は左回りに吹き込み、高気圧は右回りに吹き出す。進む向きも読む', () => {
  const turn = (k) => { const [a, b] = [swirl(k, 0.4, 0, 50), swirl(k, 0.45, 0, 50)]; return [a[0] * b[1] - a[1] * b[0], Math.hypot(...b) - Math.hypot(...a)]; }, [low, high] = [turn('low'), turn('high')]; // 画面は下が正なので、負が左回り
  assert.ok(low[0] < 0 && low[1] < 0); assert.ok(high[0] > 0 && high[1] > 0);
  const [a] = parse(open('fronts.txt')).news; assert.deepEqual(a.systems.map((s) => s.move), [{ to: 45, kmh: 20 }, { to: 67.5, kmh: 45 }]);
  assert.deepEqual(seasIn('日本海では'), ['日本海北部', '日本海中部', '日本海西部']); assert.deepEqual(seasIn('日本海西部では'), ['日本海西部']);
});
test('声は、遊びの声を避けて、日本語の落ち着いた声を選ぶ', () => {
  const v = (name, lang = 'ja-JP') => ({ name, lang, localService: true }); assert.equal(choose([v('Samantha', 'en-US'), v('Eddy (Japanese (Japan))'), v('Kyoko')]).name, 'Kyoko'); assert.equal(choose([v('Kyoko'), v('O-ren (Enhanced)', 'ja_JP')]).name, 'O-ren (Enhanced)'); assert.equal(choose([v('Samantha', 'en-US')]), undefined);
});
