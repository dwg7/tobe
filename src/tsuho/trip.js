// 旅: 最新の気象通報を取り、各地の天気を訪ねる飛び方と、天気図をそろえる。リンクの中身は見ない。
import { load, seaAround } from '../journey.js';
import { latest } from './bulletin.js';
import { course, visits } from './course.js';
import { light } from '../album.js';
import { timing, rise, cover, draw, saying } from './chart.js';
import { symbol, drawable } from './symbol.js';
import { breathe } from './air.js';
import { reading, sentence, degrees } from './speech.js';
import { voice } from './voice.js';

const SAY = { title: ([y, m, d]) => `気象通報ツアー\n${y}年${m}月${d}日 正午の気象通報から`, when: ([, m, d]) => `${m}月${d}日正午の気象通報（気象庁）を加工して作成`, none: '気象通報を取れませんでした。', odd: '気象通報を読めませんでした。', again: '電波のよい所で、もう一度開いてください。', later: '原稿の形が変わったのかもしれません。' };
const LEAD = 1.3, TAIL = 0.9, FADE = 0.35;                  // 地点の言葉を、低くなる何秒前から、離れて何秒後まで出すか
const SLOWEST = 0.06, QUIET = 0.72;                         // 声が終わるのを待つ間の、いちばん遅い進み方。声を出さないとき、言葉を出し切るまでの割合
const NOW = { duration: 0 };
const LAND = '#2b5a80', PAPER = '#0d2f52', GRID = '#ffffff2e';
/** 写真の細かさ。本当の遠さで決め、斜めに見る遠くほど粗くする。地図の部品は、目の高さを視点の中心から測る(中心は空中にある)ので、中心の高さ lift を足す。長さは、地図の幅を1とした値。 */
const lod = (zoom, flat, up, center, lift) => { const high = up + lift, d = Math.hypot(flat, high); return zoom + Math.log2(center / d) - 0.5 * Math.log2(Math.min(8, d / high)); };
const $ = (id) => document.getElementById(id);

export async function trip(_, __, named) {
  const say = SAY, stop = (why, how) => ({ stop: { why, how } });
  const [news, land] = await Promise.all([latest().catch((e) => { console.error(e); return undefined; }), load('chart.json')]);
  if (news === undefined) return stop(say.none, say.again);
  const list = news ? visits(news.rows) : []; if (list.length < 5) return stop(say.odd, say.later);
  named(say.title(news.date)); $('when').textContent = say.when(news.date); document.body.classList.add('news');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, flight = course(list, { wind: !calm }), chart = timing(news.news), g = $('chart').getContext('2d'), m = $('mark').getContext('2d');
  const grid = [...Array.from({ length: 19 }, (_, i) => [[60 + 10 * i, -20], [60 + 10 * i, 80]]), ...Array.from({ length: 11 }, (_, i) => [[60, -20 + 10 * i], [240, -20 + 10 * i]])];
  const shape = (type, coordinates) => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type, coordinates } } });
  const a = $('air').getContext('2d'), speaker = voice(), button = $('voice');
  const said = list.map((r) => ({ ...reading(r), row: { ...r, temp: degrees(r) } })), told = chart.words.map((w) => sentence(w.text));
  let cues = [], name = null, faded = -1, clean = true, flat = false, floor = () => 0, playing = false, rate = 1, air = 5, was = null, last = 0, sky = null, k = { wind: 0, force: 0, sky: 0, temp: 0 }, stage = '';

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
    const i = cues.findIndex((c) => t >= c.from && t <= c.to); if (i >= 0) return { key: `s${i}`, i, ...said[i], from: cues[i].from, to: cues[i].to };
    const s = t - flight.seconds, j = chart.words.findIndex((w) => s >= w.from && s <= w.to); return j < 0 ? null : { key: `w${j}`, ...told[j], from: chart.words[j].from + flight.seconds, to: chart.words[j].to + flight.seconds };
  }
  const quiet = new Set(); // 声の出なかった行
  /** その行をどこまで読んだか(0から1)。声があれば声に、なければ時刻に合わせる。声が終わるまで、時計をゆっくりにする。 */
  function follow(t, line, dt) {
    let part = line ? Math.min(1, (t - line.from) / ((line.to - line.from) * QUIET)) : 0, aim = 1;
    if (line && speaker.on) {
      if (playing && speaker.at(line.key) === null) speaker.say(line.key, line.text, line.need);
      const v = speaker.at(line.key); if (v?.part === null && !quiet.has(line.key) && quiet.add(line.key).size > 1) { speaker.set(false); label(); button.querySelector('span').textContent = 'この端末では声が出ません'; } // 二行続けて出なければ、切って知らせる
      if (v) { part = v.part ?? part; if (v.left) aim = Math.min(1, Math.max(SLOWEST, (line.to - FADE - t) / (v.left + 0.2))); }
    }
    rate += (aim - rate) * (1 - Math.exp(-dt / 0.3)); return part;
  }

  /** 地点の名前と、その行。名前は、放送の読み方で「石垣島では」と出す。part まで読んだ言葉を明るくする。 */
  function station(t, line, part, bearing) {
    const c = line && 'i' in line ? cues[line.i] : null, seen = c ? Math.min(1, (t - c.from) / FADE, (c.to - t) / FADE) : 0;
    $('note').style.opacity = seen; $('mark').style.opacity = seen; if (!c) return seen;
    const { words, row } = line, on = words.filter((w) => part >= w.at).length;
    if (name !== line.i) { name = line.i; stage = ''; $('note').textContent = `${c.name}では`; $('said').className = 'row'; $('said').replaceChildren(...words.flatMap((w, i) => { const s = document.createElement('span'); s.textContent = w.text; return i ? [' ', s] : [s]; })); }
    [...$('said').children].forEach((s, i) => { s.className = i === on - 1 ? 'now' : i < on ? 'past' : ''; });
    // 記号は、読んだ所まで描く。向き、羽、丸の中の順。流れる風と見比べられるように、いま見ている向きに合わせて回し、北を書き添える。
    const has = (kind) => words.some((w) => w.kind === kind && part >= w.at), force = words.find((w) => w.kind === 'force'), n = row.wind && has('force') ? Math.min(row.wind.force, 1 + Math.floor((part - force.at) * 40)) : 0, open = has('sky') && row.sky && drawable(row.sky), next = `${has('wind')}${n}${open}${Math.round(bearing)}`;
    if (stage !== next) { stage = next; m.setTransform(2, 0, 0, 2, 0, 0); m.clearRect(0, 0, 96, 96); const b = (-bearing * Math.PI) / 180;
      if (has('wind') || open) symbol(m, 48, 48, 9, { wind: row.wind && has('wind') ? { ...row.wind, force: n } : null, sky: open ? row.sky : '' }, '#fff', '#0d2f52cc', -bearing);
      if (row.wind && has('wind')) { m.font = '600 9px "Hiragino Sans","Noto Sans JP",sans-serif'; m.textAlign = 'center'; m.textBaseline = 'middle'; m.fillStyle = '#ffe08a'; m.fillText('北', 48 + 43 * Math.sin(b), 48 - 43 * Math.cos(b)); }
    }
    return seen;
  }
  /** 読んだ言葉から順に、風、天気、気温を画面に広げる。次の地点へ移る前に、いったん消す。 */
  function breath(t, line, part, pose, map, dt) {
    const here = line && 'i' in line && t < line.to - FADE ? line : null, gone = Math.max(k.wind, k.sky, k.temp) < 0.02;
    if (here && here.i !== sky?.i && (gone || !playing)) { sky = { i: here.i, row: here.row, at: list[here.i].at, ground: floor(...list[here.i].at) ?? 0 }; k = { wind: 0, force: 0, sky: 0, temp: 0 }; }
    const mine = here && here.i === sky?.i, near = (kind) => (mine && here.words.some((w) => w.kind === kind && part >= w.at) ? 1 : 0), go = (v, to, s) => (playing ? v + (to - v) * (1 - Math.exp(-dt / s)) : to);
    k = { wind: go(k.wind, near('wind'), near('wind') ? 0.35 : 0.3), force: go(k.force, near('force') || (mine ? 0 : k.force), 0.5), sky: go(k.sky, near('sky'), near('sky') ? 0.6 : 0.4), temp: go(k.temp, near('temp'), 0.5) };
    const [w, h] = sheet(a, 1.5); if (sky && Math.max(k.wind, k.sky, k.temp) > 0.01) breathe(a, w, h, { ...sky, pose, fov: map.getVerticalFieldOfView(), k, air, still: calm });
  }
  return {
    plan: { line: flight.line }, left: '', flight, sea: await seaAround(flight.line),
    sheets: light, relief: 9, lod,
    sources: { land: shape('MultiPolygon', land), grid: shape('MultiLineString', grid) },
    layers: [{ id: 'paper', type: 'background', paint: { 'background-color': PAPER, 'background-opacity': 0, 'background-opacity-transition': NOW } }, { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': LAND, 'fill-opacity': 0, 'fill-opacity-transition': NOW, 'fill-antialias': false } }, { id: 'grid', type: 'line', source: 'grid', paint: { 'line-color': GRID, 'line-width': 1, 'line-opacity': 0, 'line-opacity-transition': NOW } }],
    after: { seconds: chart.seconds, view: rise, cover },
    /** 軌道が決まったら呼ぶ。地点の言葉を出す時を決める。 */
    set(made, ground) { floor = ground; $('voice').hidden = false; cues = made.cues.map((c, i, all) => ({ name: c.name.ja, from: i ? c.from - LEAD : 0.3, to: i === all.length - 1 ? flight.seconds + 0.8 : c.to + TAIL })); },
    /** 飛んでいる、止めた、終わった、の知らせ。 */
    state(s) { playing = s === 'flying'; if (!playing) speaker.hush(); last = 0; },
    /** 時刻 t の言葉、空気、天気図を出し、時計の速さを返す。pose: 目の姿勢。 */
    show(t, map, pose) {
      const now = performance.now() / 1000, dt = last ? Math.min(0.1, now - last) : 0; last = now; if (was !== null && t < was - 1) speaker.again(); was = t; if (playing && !calm) air += dt;
      const read = lineAt(t), part = follow(t, read, dt);
      const after = t - flight.seconds, line = after > 0 ? saying(chart.words, after) : null, seen = station(t, read, part, pose.bearing); breath(t, read, part, pose, map, dt);
      $('news').style.opacity = 1; $('said').style.opacity = line ? line.seen : seen;
      if (line && $('said').textContent !== line.text) { $('said').textContent = line.text; $('said').className = ''; name = null; }
      const o = after > 0 ? cover(after) : 0; if (!!o !== flat) { flat = !!o; map.setTerrain(flat ? null : { source: 'dem', exaggeration: 1 }); } // 天気図は平ら。地形の上に重ねると、変わる途中の絵が残る
      if (o !== faded) { faded = o; map.setPaintProperty('paper', 'background-opacity', o); map.setPaintProperty('land', 'fill-opacity', o); map.setPaintProperty('grid', 'line-opacity', o); }
      if (!o && clean) return rate;
      sheet(g, 2); clean = !o;
      if (o) draw(g, after, news, chart.marks, (p) => { const q = map.project(p); return [q.x, q.y]; }, air);
      return rate;
    },
  };
}
