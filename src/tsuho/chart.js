// 天気図: 漁業気象を、読み上げの順に、いつ、どこへ書き込むかを決めて描く(通信も原稿の形も知らない)。時刻だけで決まるので、止めても戻しても同じに見える。
import { symbol, drawable } from './symbol.js';
import { curve } from './course.js';
import station from './station.json' with { type: 'json' };

const RISE = 7, LOOK = 3.5, HOLD = 4;                       // 上がる秒、各地の記号を見る秒、書き終えてから見る秒
const SPEED = 9, LEAST = 3.5, GAP = 0.5, BRIEF = 0.7, FADE = 0.4; // 1秒の字数、最短の秒数、間、読まずに書き込むだけの秒、出入り
const BUDGET = 34, LONG = 70, JAPAN = [138, 37], NEAR = 2200; // 文を読む秒数の合計、文の長さの上限(縮めない)、日本からの近さ km
const HARD = /着氷|霧|しけ|強い風/, SEA = /オホーツク海|日本海|日本の|三陸|関東|東海道|四国沖|東シナ海|沖縄|千島近海|北海道/;
const INK = { high: '#8fd0ff', low: '#ffa08c', warm: '#ff8f7d', cold: '#7fbcff', joined: '#d3a2ff' };
const FACE = '"Hiragino Sans","Noto Sans JP",sans-serif';
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.3 * Math.cos(((a[1] + b[1]) * Math.PI) / 360), (a[1] - b[1]) * 111.1);
const ease = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); }, mix = (a, b, f) => a + (b - a) * f;
const read = (text) => Math.max(LEAST, [...text].length / SPEED);

/** 時刻の割り振り。返り値は { seconds, words: [{ text, from, to }], marks: [{ from, item }] }。時刻は、上がり始めてからの秒。 */
export function timing(news) {
  const rank = news.map((n, i) => ({ i, text: n.text, far: Math.min(...n.systems.slice(0, 1).map((s) => km(s.at, JAPAN)), HARD.test(n.text) && !n.at.length && SEA.test(n.text) ? 600 : Infinity) })).filter((r) => r.far < NEAR && [...r.text].length <= LONG).sort((a, b) => a.far - b.far);
  const said = new Set(); let left = BUDGET; for (const r of rank) if (read(r.text) <= left) { said.add(r.i); left -= read(r.text); }
  let t = RISE + LOOK; const words = [], marks = [];
  news.forEach((item, i) => {
    const drawn = item.systems.length || item.fronts.length || item.isobar; if (!drawn && !said.has(i)) return;
    marks.push({ from: t, item, said: said.has(i) ? read(item.text) : 0 });
    if (said.has(i)) { words.push({ text: item.text, from: t, to: t + read(item.text) }); t += read(item.text) + GAP; } else t += item.isobar ? 2 * BRIEF : BRIEF;
  });
  return { seconds: Math.ceil(t + HOLD), words, marks };
}

/** 天気図のどこを映すか。はじめは日本、そのあと広く。w, h: 画面の大きさ。 */
const frameOf = (w, h, [x0, y0, x1, y1]) => {
  const my = (lat) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI), a = my(y1), b = my(y0), tall = h * 0.72; // 下の3割は、言葉のために空ける
  const world = Math.min(w / ((x1 - x0) / 360), tall / (b - a)), c = (a + b) / 2 + (h * 0.09) / world;
  return { zoom: Math.log2(world / 512), center: [(x0 + x1) / 2, (Math.atan(Math.exp((0.5 - c) * 2 * Math.PI)) * 360) / Math.PI - 90] };
};
const HOME = [122.5, 23.5, 147.5, 46], WIDE = [114, 19, 164, 59];
/** 上がり始めて t 秒の視点。from: 上がり始めの視点。 */
export function rise(t, from, w, h) {
  const home = frameOf(w, h, HOME), wide = frameOf(w, h, WIDE), k = ease(t / RISE), out = ease((t - RISE - LOOK + 1) / 6), to = { zoom: mix(home.zoom, wide.zoom, out), center: home.center.map((v, i) => mix(v, wide.center[i], out)) };
  const zoom = mix(from.zoom, to.zoom, k), scale = (z) => 2 ** -z, f = k >= 1 ? 1 : (scale(zoom) - scale(from.zoom)) / (scale(to.zoom) - scale(from.zoom)); // 引いた分だけ、中心を寄せる
  return { zoom, center: from.center.map((v, i) => mix(v, to.center[i], f)), pitch: from.pitch * (1 - ease(t / (RISE * 0.75))), bearing: from.bearing * (1 - k), elevation: (from.elevation ?? 0) * (1 - k) };
}
/** 写真が天気図に変わる濃さ。 */
export const cover = (t) => ease((t - RISE * 0.42) / (RISE * 0.3));

/** 前線。記号は、進む側(低気圧から外へたどって左)に付ける。停滞前線は、北に丸、南に三角。 */
function front(g, { kind, line }, at, k) {
  const p = curve(line, 10).map(at), len = [0]; for (let i = 1; i < p.length; i++) len.push(len[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const end = len.at(-1) * k, flip = line.at(-1)[0] < line[0][0] ? -1 : 1, pos = (d) => { let i = 1; while (i < p.length - 1 && len[i] < d) i++; const f = (d - len[i - 1]) / (len[i] - len[i - 1] || 1), [a, b] = [p[i - 1], p[i]]; return [mix(a[0], b[0], f), mix(a[1], b[1], f), Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  const S = 5, STEP = 19; g.lineWidth = 2;
  for (let d = 0, n = 0; d < end; d += STEP, n++) {
    const ball = kind === 'warm' || (kind !== 'cold' && n % 2 === 0), ink = kind === 'still' ? INK[ball ? 'warm' : 'cold'] : INK[kind];
    g.strokeStyle = g.fillStyle = ink; g.beginPath(); for (let e = d; ; e = Math.min(e + 3, d + STEP, end)) { const [x, y] = pos(e); e === d ? g.moveTo(x, y) : g.lineTo(x, y); if (e >= Math.min(d + STEP, end)) break; } g.stroke();
    const m = d + STEP / 2; if (m > end) break;
    const [x, y, a] = pos(m), side = kind === 'still' ? (ball ? 1 : -1) * flip : 1; g.save(); g.translate(x, y); g.rotate(a); g.scale(1, side); g.beginPath();
    if (ball) g.arc(0, 0, S, Math.PI, 0); else { g.moveTo(-S, 0); g.lineTo(0, -S * 1.5); g.lineTo(S, 0); } g.closePath(); g.fill(); g.restore();
  }
}

function text(g, s, x, y, size, ink, weight = 600) { g.font = `${weight} ${size}px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = '#0d2f52'; g.lineJoin = 'round'; g.strokeText(s, x, y); g.fillStyle = ink; g.fillText(s, x, y); }

/** 上がり始めて t 秒の天気図を描く。g: 2D の描画先(画面の大きさ)。at([経度, 緯度]): 画面の位置。 */
export function draw(g, t, { rows, ships }, marks, at) {
  const spots = [...rows.map((r) => ({ ...r, at: station[r.name]?.at })), ...ships].filter((s) => s.at && drawable(s.sky) && s.sky);
  const shown = ease((t - RISE * 0.72) / 1.2); if (!shown) return;
  const some = (from, long = 0.6) => ease((t - from) / long), px = at([140, 35])[0] - at([139, 35])[0], size = Math.min(5, Math.max(3.1, px * 0.24));
  // 等圧線、前線、各地の記号、低気圧と高気圧の順に重ねる。
  for (const { from, item } of marks) if (item.isobar && t > from) {
    const p = curve(item.isobar.line, 14).map(at), n = Math.max(2, Math.ceil(p.length * some(from, 1.3))); g.strokeStyle = '#ffffffd0'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath(); p.slice(0, n).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.globalAlpha = some(from); const [x, y] = at(item.isobar.line[0]); text(g, item.isobar.hPa, x, y, 11, '#fff'); g.globalAlpha = 1;
  }
  for (const { from, item } of marks) if (t > from) item.fronts.forEach((f, i) => { const k = some(from + 0.3 * i, 1.2); if (k) front(g, f, at, k); });
  g.globalAlpha = shown * mix(1, 0.75, some(RISE + LOOK, 3)); for (const s of spots) { const [x, y] = at(s.at); symbol(g, x, y, size, s); } g.globalAlpha = 1;
  for (const { from, item, said } of marks) if (t > from) item.systems.forEach((s, i) => {
    const [x, y] = at(s.at), k = some(from + 0.3 * i, 0.5); g.globalAlpha = k;
    if (said && !i && t < from + said + GAP) { g.strokeStyle = INK[s.kind]; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 21 + 4 * Math.sin((t - from) * 4), 0, 2 * Math.PI); g.stroke(); } // いま読んでいるもの
    text(g, s.kind === 'high' ? '高' : s.name === '低気圧' ? '低' : '台', x, y - 4, 21, INK[s.kind], 700); text(g, s.hPa, x, y + 12, 10, '#fff'); g.globalAlpha = 1;
  });
}
/** 時刻 t に出す言葉と、その濃さ。 */
export const saying = (words, t) => { const c = words.find((x) => t >= x.from && t <= x.to); return c ? { text: c.text, seen: Math.min(1, (t - c.from) / FADE, (c.to - t) / FADE) } : null; };
