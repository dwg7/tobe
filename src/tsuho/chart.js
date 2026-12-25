// 天気図: 漁業気象を、読み上げの順に、いつ、どこへ書き込むかを決めて描く(通信も原稿の形も知らない)。時刻だけで決まるので、止めても戻しても同じに見える。
import { symbol, drawable } from './symbol.js';
import { curve } from './course.js';
import { lens } from '../lens.js';
import station from './station.json' with { type: 'json' };

const RISE = 7, LOOK = 3.5, HOLD = 4, REST = 2.5;           // 上がる秒、各地の記号を見る秒、書き終えてから見る秒、結びの後に黙る秒
const SPEED = 9, LEAST = 3.5, GAP = 0.5, BRIEF = 0.7; // 1秒の字数、最短の秒数、間、読まずに書き込むだけの秒
const BUDGET = 34, LONG = 70, JAPAN = [138, 37], NEAR = 2200; // 文を読む秒数の合計、文の長さの上限(縮めない)、日本からの近さ km
const HARD = /着氷|霧|しけ|強い風/, SEA = /オホーツク海|日本海|日本の|三陸|関東|東海道|四国沖|東シナ海|沖縄|千島近海|北海道/;
const INK = { high: '#8fd0ff', low: '#ffa08c', warm: '#ff8f7d', cold: '#7fbcff', joined: '#d3a2ff' };
// 地名だけで書かれた海域の、およその中心と半径 km。いま読んでいる間、海を光らせる。範囲を示すものではない。
const SEAS = { オホーツク海: [146, 47.5, 480], 日本海北部: [139, 43.5, 360], 日本海中部: [136.5, 39.5, 300], 日本海西部: [132, 37, 300], 千島近海: [149, 45.5, 320], 北海道の東: [147.5, 42.5, 280], 三陸沖: [143, 39.5, 220], 関東の東: [143, 36, 250], 関東の南東: [142, 34, 250], 東海道沖: [137.5, 33.8, 220], 四国沖: [133.5, 32, 220], 九州の南: [130, 30, 250], 日本の南: [137, 30, 480], 瀬戸内海: [133.3, 34.2, 180], 東シナ海: [127, 29.5, 480], 沖縄近海: [127.8, 26.3, 250] };
/** 文に出てくる海域。ただの「日本海」は、北部、中部、西部のすべて。 */
export const seasIn = (text) => Object.keys(SEAS).filter((k) => text.includes(k) || (/^日本海/.test(k) && /日本海(?![北中西]部)/.test(text)));
const FACE = '"Hiragino Sans","Noto Sans JP",sans-serif';
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.3 * Math.cos(((a[1] + b[1]) * Math.PI) / 360), (a[1] - b[1]) * 111.1);
const ease = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); }, mix = (a, b, f) => a + (b - a) * f;
const read = (text) => Math.max(LEAST, [...text].length / SPEED);

/** 時刻の割り振り。返り値は { seconds, words: [{ text, from, to }], marks: [{ from, item }], close: 結びが始まる時 }。時刻は、上がり始めてからの秒。 */
export function timing(news, first = '', last = '') {
  const rank = news.map((n, i) => ({ i, text: n.text, far: Math.min(...n.systems.slice(0, 1).map((s) => km(s.at, JAPAN)), HARD.test(n.text) && !n.at.length && SEA.test(n.text) ? 600 : Infinity) })).filter((r) => r.far < NEAR && [...r.text].length <= LONG).sort((a, b) => a.far - b.far);
  const said = new Set(); let left = BUDGET; for (const r of rank) if (read(r.text) <= left) { said.add(r.i); left -= read(r.text); }
  let t = RISE + LOOK; const words = first ? [{ text: first, from: 1.2, to: 1.2 + read(first) }] : [], marks = []; // first: 上がる間に読む、つなぎの文
  news.forEach((item, i) => {
    const drawn = item.systems.length || item.fronts.length || item.isobar; if (!drawn && !said.has(i)) return;
    marks.push({ from: t, item, said: said.has(i) ? read(item.text) : 0 });
    if (said.has(i)) { words.push({ text: item.text, from: t, to: t + read(item.text) }); t += read(item.text) + GAP; } else t += item.isobar ? 2 * BRIEF : BRIEF;
  });
  const close = t + HOLD; if (last) { words.push({ text: last, from: close, to: close + read(last) }); t = close + read(last) - HOLD + REST; } // last: 結びの文。そのあと少し黙ってから終わる
  return { seconds: Math.ceil(t + HOLD), words, marks, close };
}

/** 天気図のどこを映すか。はじめは日本、そのあと広く。w, h: 画面の大きさ。 */
export const frameOf = (w, h, [x0, y0, x1, y1]) => {
  const lat = (y0 + y1) / 2, cos = Math.cos(lat * RAD), far = h / 2 / Math.tan((lens(w, h).fov * RAD) / 2), size = (half, a) => half / (Math.sin(a) - (half * (1 - Math.cos(a))) / far); // 遠近があるので、端ほど小さく見える
  const radius = Math.min(size(w / 2, ((x1 - x0) / 2) * RAD * cos), size(h * 0.36, ((y1 - y0) / 2) * RAD)); // 地球の半径 px。下の3割は、言葉のために空ける
  const low = lat - (h * 0.09) / radius / RAD; return { zoom: Math.log2((radius * 2 * Math.PI * Math.cos(low * RAD)) / 512), center: [(x0 + x1) / 2, low] };
};
const RAD = Math.PI / 180, LEAN = 24;                       // LEAN: 広く見るときの傾き。向こうに地球の縁が見える
const HOME = [122.5, 23.5, 147.5, 46], WIDE = [114, 19, 164, 59];
/** 上がり始めて t 秒の視点。from: 上がり始めの視点。 */
export function rise(t, from, w, h) {
  const home = frameOf(w, h, HOME), wide = frameOf(w, h, WIDE), k = ease(t / RISE), out = ease((t - RISE - LOOK + 1) / 6), to = { zoom: mix(home.zoom, wide.zoom, out), center: home.center.map((v, i) => mix(v, wide.center[i], out)) };
  const zoom = mix(from.zoom, to.zoom, k), scale = (z) => 2 ** -z, f = k >= 1 ? 1 : (scale(zoom) - scale(from.zoom)) / (scale(to.zoom) - scale(from.zoom)); // 引いた分だけ、中心を寄せる
  return { zoom, center: from.center.map((v, i) => mix(v, to.center[i], f)), pitch: from.pitch * (1 - ease(t / (RISE * 0.75))) + LEAN * out, bearing: from.bearing * (1 - k), elevation: (from.elevation ?? 0) * (1 - k) };
}
/** 結びの間に、どれだけ遠ざかったか(0から1)。 */
export const leaving = (t, close) => ease((t - close) / 5);
/** 結びでは、地球がまるごと見える所まで下がる。 */
export const leave = (v, k, w, h) => ({ ...v, zoom: mix(v.zoom, Math.min(v.zoom, frameOf(w, h, [70, -25, 208, 75]).zoom), k), pitch: v.pitch * (1 - k) });
/** 写真が天気図に変わる濃さ。 */
export const cover = (t) => ease((t - RISE * 0.42) / (RISE * 0.3));

/** 冒頭の視点。終わりの天気図へ上がる動きを、逆にたどって降りる。返り値は、rise と cover に渡す時刻。t: 飛び始めてからの秒。whole: 冒頭の長さ。 */
export const DIVE = 3.6;                                     // 地球儀から初めの地点へ降りる秒
export const back = (t, whole) => { const d = whole - DIVE; return t < d ? RISE + (LOOK + 5) * (1 - t / d) : RISE * Math.max(0, (whole - t) / DIVE); };
/** 冒頭は、少し西から回って来る。 */
export const open = (t, whole, from, w, h) => { const v = rise(back(t, whole), from, w, h), turn = 1 - ease(t / (whole - DIVE)); return { ...v, center: [v.center[0] - 38 * turn, v.center[1]] }; };
/** 冒頭の天気図: まだ何も書いていない、各地の丸だけ。読む順に置く。 */
export function blank(g, t, whole, spots, at) {
  const d = whole - DIVE, gone = 1 - ease((t - d - 0.6) / 0.8); g.lineWidth = 1.4; g.strokeStyle = '#fff'; g.fillStyle = '#0d2f52';
  spots.forEach((p, i) => { const k = ease((t - 0.8 - (i / spots.length) * (d - 1.8)) / 0.5); if (!k || !gone) return; const [x, y] = at(p); g.globalAlpha = k * gone; g.beginPath(); g.arc(x, y, 3.6 + 5 * (1 - k), 0, 2 * Math.PI); g.fill(); g.stroke(); }); g.globalAlpha = 1;
}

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

/** 渦の筋の一点。北半球では、低気圧は左回りに吹き込み、高気圧は右回りに吹き出す。age: 0から1。返り値は中心からの [右, 下]。 */
export const swirl = (kind, age, turn, r) => { const low = kind === 'low', d = r * (low ? 1 - 0.78 * age : 0.24 + 0.76 * age), a = turn + (low ? -1 : 1) * 2.1 * age; return [d * Math.cos(a), d * Math.sin(a)]; };
function spin(g, x, y, kind, k, air, r) {
  g.strokeStyle = INK[kind]; g.lineWidth = 1.7; g.lineCap = 'round';
  for (let i = 0; i < 30; i++) { const life = (((i * 0.618 + air * (0.2 + 0.05 * (i % 3))) % 1) + 1) % 1, turn = i * 2.4; g.globalAlpha = k * 0.85 * Math.sin(Math.PI * life); g.beginPath(); for (let j = 0; j <= 5; j++) { const [dx, dy] = swirl(kind, Math.max(0, life - 0.14 + 0.028 * j), turn, r); j ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy); } g.stroke(); }
  g.globalAlpha = 1;
}
/** 進む向きと速さの矢印。長さは速さ。この先に着く所を示すものではない。 */
function arrow(g, x, y, { to, kmh }, ink, k) { const a = (to * Math.PI) / 180, l = (16 + 0.7 * kmh) * k; g.save(); g.translate(x + 25 * Math.sin(a), y - 25 * Math.cos(a)); g.rotate(a); g.globalAlpha = k; g.strokeStyle = g.fillStyle = ink; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l); g.stroke(); g.beginPath(); g.moveTo(-6, -l); g.lineTo(0, -l - 10); g.lineTo(6, -l); g.fill(); g.restore(); }

/** 上がり始めて t 秒の天気図を描く。air: 渦が流れた秒。g: 2D の描画先(画面の大きさ)。at([経度, 緯度]): 画面の位置。behind([経度, 緯度]): 地球の裏側か。
 * 地球儀の上では北の向きが場所で変わるので、風と動きの矢印は、その場の北に合わせる。 */
export function draw(g, t, { rows, ships }, marks, at, air = 0, behind = () => false) {
  const north = ([lng, lat]) => { const a = at([lng, lat - 0.5]), b = at([lng, lat + 0.5]); return (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI; };
  const spots = [...rows.map((r) => ({ ...r, at: station[r.name]?.at })), ...ships].filter((s) => s.at && drawable(s.sky) && s.sky && !behind(s.at));
  const shown = ease((t - RISE * 0.72) / 1.2); if (!shown) return;
  const some = (from, long = 0.6) => ease((t - from) / long), px = at([140, 35])[0] - at([139, 35])[0], size = Math.min(5, Math.max(3.1, px * 0.24));
  const now = ({ from, said }) => (said ? some(from, 0.8) * (1 - some(from + said - 0.2, 0.7)) : 0); // いま読んでいるもの
  for (const m of marks) if (HARD.test(m.item.text) && now(m)) for (const name of seasIn(m.item.text)) { const [lng, lat, r] = SEAS[name], [x, y] = at([lng, lat]), far = Math.abs(at([lng, lat + r / 111])[1] - y), s = g.createRadialGradient(x, y, 0, x, y, far), ink = /霧/.test(m.item.text) ? '236,240,242' : /着氷/.test(m.item.text) ? '150,226,255' : '255,214,120'; s.addColorStop(0, `rgba(${ink},.62)`); s.addColorStop(0.6, `rgba(${ink},.4)`); s.addColorStop(1, `rgba(${ink},0)`); g.globalAlpha = now(m) * (0.9 + 0.1 * Math.sin(air * 1.2)); g.fillStyle = s; g.beginPath(); g.arc(x, y, far, 0, 2 * Math.PI); g.fill(); g.globalAlpha = 1; }
  // 等圧線、前線、各地の記号、低気圧と高気圧の順に重ねる。
  for (const { from, item } of marks) if (item.isobar && t > from) {
    const p = curve(item.isobar.line, 14).map(at), n = Math.max(2, Math.ceil(p.length * some(from, 1.3))); g.strokeStyle = '#ffffffd0'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath(); p.slice(0, n).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.globalAlpha = some(from); const [x, y] = at(item.isobar.line[0]); text(g, item.isobar.hPa, x, y, 11, '#fff'); g.globalAlpha = 1;
  }
  for (const { from, item } of marks) if (t > from) item.fronts.forEach((f, i) => { if (f.line.some(behind)) return; const k = some(from + 0.3 * i, 1.2); if (k) front(g, f, at, k); });
  g.globalAlpha = shown * mix(1, 0.75, some(RISE + LOOK, 3)); for (const s of spots) { const [x, y] = at(s.at); symbol(g, x, y, size, s, undefined, undefined, north(s.at)); } g.globalAlpha = 1;
  for (const { from, item, said } of marks) if (t > from) item.systems.forEach((s, i) => {
    if (behind(s.at)) return;
    const [x, y] = at(s.at), k = some(from + 0.3 * i, 0.5); g.globalAlpha = k;
    const read = i ? 0 : now({ from, said }); spin(g, x, y, s.kind, k * (0.32 + 0.68 * read), air, 34 + 20 * read); g.globalAlpha = k; // どれも静かに回り、読んでいるものは大きく回る
    if (read && s.move) { arrow(g, x, y, { ...s.move, to: s.move.to + north(s.at) }, INK[s.kind], read); g.globalAlpha = k; }
    text(g, s.kind === 'high' ? '高' : /台風/.test(s.name) ? '台' : /熱帯/.test(s.name) ? '熱' : '低', x, y - 4, 21, INK[s.kind], 700); text(g, s.hPa, x, y + 12, 10, '#fff'); g.globalAlpha = 1;
  });
}
