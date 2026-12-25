// 旅: 最新の気象通報を取り、各地の天気を訪ねる飛び方と、天気図をそろえる。リンクの中身は見ない。
import { LngLat } from 'maplibre-gl';
import { tachometer } from '../dials.js';
import { load, seaAround } from '../journey.js';
import { latest } from './bulletin.js';
import { now as current } from './now.js';
import { opening, jst, SIGN } from './opening.js';
import { course, visits, sail, cloudy } from './course.js';
import { light } from '../album.js';
import { timing, rise, cover, draw, open, back, blank, leave, leaving } from './chart.js';
import { breathe, plunge } from './air.js';
import { symbol, drawable } from './symbol.js';
import { reading, sentence, degrees, spelled } from './speech.js';
import { voice } from './voice.js';

const at = (hour) => (hour === 12 ? '正午' : `${hour}時`), SAY = { title: (n) => `気象通報ツアー\n${n.date[0]}年${n.date[1]}月${n.date[2]}日 ${at(n.hour ?? 12)}の${n.hour === undefined ? '気象通報' : '観測'}から`, when: (n) => `${n.hour === undefined ? '気象庁発表 ' : ''}${n.date[1]}月${n.date[2]}日 ${at(n.hour ?? 12)}の${n.hour === undefined ? '気象通報' : '観測'}から`, map: ({ date: [, m, d], hour }) => `${m}月${d}日 ${at(hour)}の天気図から`, none: '気象通報を取れませんでした。', odd: '気象通報を読めませんでした。', again: '電波のよい所で、もう一度開いてください。', later: '原稿の形が変わったのかもしれません。' };
const LEAD = 0.25, TAIL = 0.15, FADE = 0.2, HOLD = 1;        // 地点の言葉を、着く何秒前から、離れて何秒後まで出すか。出入りの秒。着いた先の写真を、雲の中で待つ秒数の上限
const BIG = () => Math.min(32, Math.max(19, innerWidth * 0.034)), SMALL = 9;                                  // 一行の字の大きさの上限と下限 px
const HUSH = 1.2, PAUSE = 0.7;                              // 冒頭: 言葉を出すまでの間、二文の間(秒)
const HARD = /警報|霧|おそれ|しけ|強い風|着氷/;              // 前の日の原稿の警戒の文。いまのものに見えないように、発表の日時を添える
const GONE = 0.12;                                          // 移る間に、前の地点の天気が消える速さ(秒)
const SLOWEST = 0.06, QUIET = 0.72;                         // 声が終わるのを待つ間の、いちばん遅い進み方。声を出さないとき、言葉を出し切るまでの割合
const FAR = 6.7e6;                                          // 天気図の中心からこの長さ(m)より遠い所は、地球の縁の向こうとして描かない
const NOW = { duration: 0 };
const LAND = '#2b5a80', PAPER = '#0d2f52', GRID = '#ffffff2e';
/** 写真の細かさ。本当の遠さで決め、斜めに見る遠くほど粗くする。地図の部品は、目の高さを視点の中心から測る(中心は空中にある)ので、中心の高さ lift を足す。長さは、地図の幅を1とした値。 */
const lod = (zoom, flat, up, center, lift) => { const high = up + lift, d = Math.hypot(flat, high); return zoom + Math.log2(center / d) - 0.5 * Math.log2(Math.min(8, d / high)); };
const $ = (id) => document.getElementById(id);

export async function trip(_, __, named) {
  const say = SAY, stop = (why, how) => ({ stop: { why, how } });
  const [news, land] = await Promise.all([current().catch((e) => { console.error(e); return latest(); }).catch((e) => { console.error(e); return undefined; }), load('chart.json')]);
  if (news === undefined) return stop(say.none, say.again);
  const list = news ? visits(news.rows) : []; if (list.length < 5) return stop(say.odd, say.later);
  named(say.title(news)); const dates = [say.when(news), news.chart ? say.map(news.chart) : say.when(news)]; $('when').textContent = dates[0]; document.body.classList.add('news');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, intro = opening(news, jst(Date.now())), heads = intro.lines.map(sentence), first = [HUSH, HUSH + heads[0].need, HUSH + heads[0].need + PAUSE, HUSH + heads[0].need + PAUSE + heads[1].need], whole = Math.ceil((first[3] + LEAD) * 10) / 10; // first: 冒頭の二文の、始めと終わり
  const flight = course(list, { calm, lead: whole }), chart = timing(news.news, intro.next, intro.last), g = $('chart').getContext('2d');
  const grid = [...Array.from({ length: 36 }, (_, i) => [[10 * i - 180, -40], [10 * i - 180, 80]]), ...Array.from({ length: 13 }, (_, i) => [[-180, 10 * i - 40], [180, 10 * i - 40]])];
  const shape = (type, coordinates) => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type, coordinates } } });
  const a = $('air').getContext('2d'), m = $('mark').getContext('2d'), speaker = voice(), button = $('voice');
  const said = list.map((r) => ({ ...reading(r), row: { ...r, temp: degrees(r) } })), told = chart.words.map((w) => sentence(w.text));
  let cues = [], name = null, faded = -1, clean = true, flat = false, floor = () => 0, playing = false, rate = 1, air = 5, was = null, last = 0, sky = null, hops = [], veil = 0, k = { wind: 0, force: 0, sky: 0, temp: 0 };

  /** 画面の大きさに合わせた描画先。 */
  const sheet = (g, most) => { const c = g.canvas, d = Math.min(devicePixelRatio, most), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [w, h]; };

  // 声のボタン。押されるまで音は出さない。次に開いたときも、また消してある。
  const label = () => { button.setAttribute('aria-pressed', speaker.on); button.querySelector('span').textContent = `読み上げ ${speaker.on ? 'オン' : 'オフ'}`; };
  button.onclick = (e) => {
    e.stopPropagation(); if (!speaker.on && !speaker.able()) { button.querySelector('span').textContent = 'この端末には日本語の声がありません'; return; }
    quiet.clear(); speaker.set(!speaker.on); label(); if (!speaker.on) return;
    const l = was === null ? null : lineAt(was); speaker.done.delete(l?.key); // いまの行から読む。押したその場で声を出さないと、iPhone は以後も声を出さない
    if (l && playing) speaker.say(l.key, l.text, l.need); else speaker.say('hello', '読み上げます。', 1.2);
  };
  addEventListener('pagehide', () => speaker.hush());

  /** 時刻 t に読む行。{ key, text, need, from, to }。なければ null。 */
  function lineAt(t) {
    for (const j of [0, 1]) if (t >= first[2 * j] && t <= first[2 * j + 1]) return { key: `o${j}`, ...heads[j], shown: intro.lines[j], from: first[2 * j], to: first[2 * j + 1] };
    const i = cues.findIndex((c) => t >= c.from && t <= c.to); if (i >= 0) return { key: `s${i}`, i, ...said[i], from: cues[i].from, to: cues[i].to };
    const s = t - flight.seconds, j = chart.words.findIndex((w) => s >= w.from && s <= w.to); return j < 0 ? null : { key: `w${j}`, ...told[j], shown: chart.words[j].text, from: chart.words[j].from + flight.seconds, to: chart.words[j].to + flight.seconds };
  }
  const quiet = new Set(); // 声の出なかった行
  /** その行をどこまで読んだか(0から1)。声があれば声に、なければ時刻に合わせる。声が終わるまで、時計をゆっくりにする。 */
  function follow(t, line, dt) {
    let part = line ? Math.min(1, (t - line.from) / ((line.to - line.from) * ('i' in line ? QUIET : 0.92))) : 0, aim = 1;
    if (line && speaker.on) {
      if (playing && speaker.at(line.key) === null) speaker.say(line.key, line.text, line.need);
      const v = speaker.at(line.key); if (v?.part === null && !quiet.has(line.key) && quiet.add(line.key).size > 1) { speaker.set(false); label(); button.querySelector('span').textContent = 'この端末では声が出ません'; } // 二行続けて出なければ、切って知らせる
      if (v) { part = v.part ?? part; if (v.left) aim = Math.min(1, Math.max(SLOWEST, (line.to - FADE - t) / (v.left + 0.2))); }
    }
    rate += (aim - rate) * (1 - Math.exp(-dt / 0.3)); return part;
  }

  const said_ = $('said'), white = said_.querySelector('.white'), gold = said_.querySelector('.gold'), put = (el, words) => el.replaceChildren(...words.map((w) => Object.assign(document.createElement('span'), { textContent: w.text })));
  /** 一行に収まる、いちばん大きな字にする。 */
  const fit = () => { if (!said_.classList.contains('row')) { said_.style.fontSize = ''; return; } said_.style.fontSize = '20px'; said_.style.fontSize = `${Math.max(SMALL, Math.min(BIG(), (20 * said_.clientWidth) / white.scrollWidth - 0.05))}px`; };
  addEventListener('resize', () => fit());
  /** part まで読んだ所を、左から黄色にする。 */
  function fill(words, part) {
    const n = words.filter((w) => part >= w.at).length - 1, el = white.children[Math.max(0, n)], f = Math.min(1, (part - words[Math.max(0, n)].at) / ((words[n + 1]?.at ?? 1) - words[Math.max(0, n)].at));
    gold.style.clipPath = `inset(-0.3em ${white.offsetWidth - (el.offsetLeft - white.offsetLeft) - el.offsetWidth * f}px -0.3em -0.3em)`;
  }
  /** 地点の一行。放送のように「石垣島では北北東の風」と出し、part まで読んだ所を、左から黄色にする。返り値は濃さ。 */
  function station(t, line, part) {
    const c = line && 'i' in line ? cues[line.i] : null, seen = c ? Math.min(1, (t - c.from) / FADE, (c.to - t) / FADE) : 0; if (!c) return 0;
    const { words } = line; if (name !== line.key) { name = line.key; said_.className = 'row'; put(white, words); put(gold, words); $('note').textContent = words.map((w) => w.text).join(' '); fit(); }
    fill(words, part); return seen;
  }
  /** 地点の天気記号。読むのに合わせて、空いた丸、矢、羽、天気の順に描く。天気図と同じく、北を上にする。 */
  function mark(line, part) {
    const row = line?.row, shown = !!row && !!(row.wind || row.sky); m.canvas.style.display = line && !shown ? 'none' : ''; if (!shown) return;
    const [w] = sheet(m, 3), at = (kind) => line.words.findIndex((x) => x.kind === kind), done = (kind) => { const i = at(kind); return i < 0 ? 0 : Math.min(1, Math.max(0, (part - line.words[i].at) / ((line.words[i + 1]?.at ?? 1) - line.words[i].at))); };
    const { wind } = row, blow = done('wind'), open = done('sky') > 0 && drawable(row.sky);
    symbol(m, w / 2, w / 2, w / 9.6, { sky: open ? row.sky : '', wind: wind && blow ? { from: wind.from, force: Math.ceil(wind.force * Math.min(1, done('force') * 1.3)), grow: Math.min(1, blow * 1.6) } : null }, '#fff', '#0d2f52c0');
  }
  /** 終わりの印。読むのに合わせて、一字ずつ黄色にする。声がなければ、同じ長さの時刻に合わせる。飛行の時計は止まっているので、自分で描く。 */
  function sign() {
    const line = spelled(SIGN.parts, SIGN.how.rate), began = performance.now(); name = 'sign'; said_.className = 'sign'; fit(); put(white, line.words); put(gold, line.words); $('note').textContent = '気象通報ツアー、おわり。dwg7'; said_.style.opacity = 1;
    if (speaker.on) speaker.say('sign', line.text, line.need, SIGN.how);
    const step = () => { if (name !== 'sign' || document.body.dataset.state !== 'ended') return; const part = Math.min(1, speaker.at('sign')?.part ?? (performance.now() - began) / 1000 / line.need); fill(line.words, part); if (part < 1) requestAnimationFrame(step); }; step();
  }
  /** 天気図の間の文。読んだ所まで黄色にする。 */
  function passage(line, part) {
    if (name !== line.key) { name = line.key; said_.className = ''; put(white, [{ text: '' }, { text: '' }]); gold.replaceChildren(); $('note').textContent = line.shown; fit(); }
    const all = (HARD.test(line.shown) && news.hour === undefined ? `（${dates[0]}）\n` : '') + line.shown.replace(/(による、|発表の、|^この時間は、|[時午]の(?=気象)|には、|があって、)(?=.{6})/g, '$1\n'), n = Math.round(all.length * part), [a, b] = white.children; if (a.textContent.length !== n) { a.textContent = all.slice(0, n); b.textContent = all.slice(n); } // 言葉の切れ目で行を変える
  }
  /** 読んだ言葉から順に、風、天気、気温を画面に広げる。次の地点へ移る前に、いったん消す。 */
  function breath(t, line, part, pose, map, dt) {
    const here = line && 'i' in line && t < line.to - FADE ? line : null, gone = Math.max(k.wind, k.sky, k.temp) < 0.02;
    if (here && here.i !== sky?.i && (gone || !playing)) { sky = { i: here.i, row: here.row, at: list[here.i].at, ground: floor(...list[here.i].at) ?? 0 }; k = { wind: 0, force: 0, sky: 0, temp: 0 }; }
    const mine = here && here.i === sky?.i, near = (kind) => (mine && here.words.some((w) => w.kind === kind && part >= w.at) ? 1 : 0), go = (v, to, s) => (playing ? v + (to - v) * (1 - Math.exp(-dt / s)) : to);
    k = { wind: go(k.wind, near('wind'), near('wind') ? 0.35 : GONE), force: go(k.force, near('force') || (mine ? 0 : k.force), 0.5), sky: go(k.sky, near('sky'), near('sky') ? 0.6 : GONE), temp: go(k.temp, near('temp'), near('temp') ? 0.5 : GONE) };
    const [w, h] = sheet(a, 1.5); if (sky && Math.max(k.wind, k.sky, k.temp) > 0.01) breathe(a, w, h, { ...sky, pose, fov: map.getVerticalFieldOfView(), k, air, still: calm });
    // 移る間は雲をくぐる。着いた先の写真がまだなら、少しだけ雲の中で待つ。
    const thick = cloudy(hops, t, calm), just = hops.some((x) => t >= x.to && t < x.to + HOLD); veil = playing && just && veil > thick && !map.areTilesLoaded() ? veil - dt * 0.3 : playing ? Math.max(thick, veil - dt * 4) : thick; if (veil > 0.01) plunge(a, w, h, veil, air, !calm);
  }
  return {
    plan: { line: flight.line }, left: '', flight, sea: await seaAround(list.map((r) => r.at), 0.35), // 地点の間は雲の中なので、岸の細かい形は地点のまわりだけでよい
   
    sheets: light, relief: 9, lod, path: sail,
    sources: { land: shape('MultiPolygon', land), grid: shape('MultiLineString', grid), isobar: shape('MultiLineString', (news.isobars ?? []).filter((b) => b.hPa % 20).map((b) => b.line)), bold: shape('MultiLineString', (news.isobars ?? []).filter((b) => b.hPa % 20 === 0).map((b) => b.line)) },
    layers: [{ id: 'paper', type: 'background', paint: { 'background-color': PAPER, 'background-opacity': 0, 'background-opacity-transition': NOW } }, { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': LAND, 'fill-opacity': 0, 'fill-opacity-transition': NOW, 'fill-antialias': false } }, { id: 'grid', type: 'line', source: 'grid', paint: { 'line-color': GRID, 'line-width': 1, 'line-opacity': 0, 'line-opacity-transition': NOW } }, ...[['isobar', 0.9], ['bold', 2]].map(([id, w]) => ({ id, type: 'line', source: id, layout: { 'line-join': 'round' }, paint: { 'line-color': '#dfe9f1', 'line-width': w, 'line-opacity': 0, 'line-opacity-transition': NOW } }))],
    before: { seconds: whole, view: (t, from, w, h) => open(t, whole, from, w, h), cover: (t) => cover(back(t, whole)) },
    after: { seconds: chart.seconds, view: (t, from, w, h) => leave(rise(t, from, w, h), leaving(t, chart.close), w, h), cover },
    /** 軌道が決まったら呼ぶ。地点の言葉を出す時を決める。 */
    set(made, ground, map) {
      floor = ground; hops = [{ from: whole - 1.6, to: whole, turn: 25 }, ...made.hops];
      $('dials').append(tachometer(map)); // コンパスの下に、写真の届き具合を示す、持ち主のタコメーターを足す
      $('voice').hidden = false; cues = made.cues.map((c, i, all) => ({ name: c.name.ja, from: c.from - LEAD, to: i === all.length - 1 ? flight.seconds + 0.8 : c.to + TAIL })); },
    /** 飛んでいる、止めた、終わった、の知らせ。 */
    state(s) { playing = s === 'flying'; if (!playing) speaker.hush(); last = 0; if (s === 'ended') sign(); }, // 印が出るのと一緒に読む。この画面は、読み終わっても残る
    /** 時刻 t の言葉、空気、天気図を出し、時計の速さを返す。pose: 目の姿勢。 */
    show(t, map, pose) {
      const now = performance.now() / 1000, dt = last ? Math.min(0.1, now - last) : 0; last = now; if (was !== null && t < was - 1) speaker.again(); was = t; if (playing && !calm) air += dt;
      const read = lineAt(t), part = follow(t, read, dt);
      const after = t - flight.seconds, line = read?.shown ? read : null, seen = station(t, read, part); if (line) passage(line, part); mark(line ?? (read && 'i' in read ? read : null), part); breath(t, read, part, pose, map, dt);
      $('news').style.opacity = 1; const d = dates[+(after > 0 && cover(after) > 0.5)]; if ($('when').textContent !== d) $('when').textContent = d; $('mark').style.opacity = seen; $('said').style.opacity = line ? Math.min(1, (t - line.from) / FADE, (line.to - t) / FADE) : seen;
      const o = after > 0 ? cover(after) : t < whole ? cover(back(t, whole)) : 0; if (!!o !== flat) { flat = !!o; map.setTerrain(flat ? null : { source: 'dem', exaggeration: 1 }); map.setProjection({ type: flat ? 'globe' : 'mercator' }); } // 天気図は、起伏のない地球儀に描く(地形に重ねると、変わる途中の絵が残る)。切り替えるときは狭い所を見ているので、平らな地図と同じ絵
      if (o !== faded) { faded = o; map.setPaintProperty('paper', 'background-opacity', o); map.setPaintProperty('land', 'fill-opacity', o); map.setPaintProperty('grid', 'line-opacity', o); for (const id of ['isobar', 'bold']) map.setPaintProperty(id, 'line-opacity', after > 0 ? 0.55 * o : 0); }
      if (!o && clean) return rate;
      sheet(g, 2); clean = !o;
      const spot = (p) => { const q = map.project(p); return [q.x, q.y]; }; if (o && after <= 0) blank(g, t, whole, list.map((r) => r.at), spot);
      g.canvas.style.opacity = 1 - leaving(after, chart.close); // 結びでは、書き込んだものを消していき、等圧線の引かれた地球だけを残す
      if (o && after > 0) draw(g, after, news, chart.marks, spot, air, (p) => map.getCenter().distanceTo(new LngLat(...p)) > FAR);
      return rate;
    },
  };
}
