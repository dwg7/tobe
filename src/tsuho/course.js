// 道: 各地の天気を、読み上げの順に訪ねる飛び方を決める(通信も画面も知らない)。目で決めた数字は、すべてここにある。
import { plane, resample } from '../line.js';
import { flow } from '../pace.js';
import station from './station.json' with { type: 'json' };

const HEIGHT = 2.4, STAY = 2.3, ALONG = 2.6, SHORT = 5.4;   // 地点での高さ km、秒、その間に進む km、何 km 手前で見るか
const OUT = 9, LAST = 11;                                   // 始まりは、最初の地点の何 km 手前か。終わりは、最後の地点(富士山)の何 km 手前で止まるか
const TAIL = 0.5;                                           // 地点を離れた後も、少しの間は目を残す秒数
const RHO = 1.5, FLOW = 1.75;                               // 間でどれだけ高く上がるか、移動の流れの速さ
const SAIL = 1.35;                                         // 風に乗るときの、移動の流れの速さ。向きも変わるので、ゆっくり
const IN = 18, PAST = 7, TIGHT = 26, WIDE = 70, BEFORE = 4.5; // 風に乗る道: 地点の何 km 手前から何 km 先まで、風下へまっすぐか。間の曲がりの大きさの下限と上限 km。低い間を、何 km 手前で終えるか
const STEP = 2;                                             // 道の点の間 km
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** 点をなめらかに結ぶ曲線(centripetal Catmull-Rom)。折れ返しでも、輪にならない。 */
export function curve(p, n = 24) {
  if (p.length < 3) return p;
  const ext = (a, b) => a.map((v, i) => 2 * v - b[i]), q = [ext(p[0], p[1]), ...p, ext(p.at(-1), p.at(-2))], out = [p[0]];
  for (let i = 1; i < q.length - 2; i++) {
    const [a, b, c, d] = [q[i - 1], q[i], q[i + 1], q[i + 2]], t1 = Math.sqrt(gap(a, b)) || 1e-6, t2 = t1 + (Math.sqrt(gap(b, c)) || 1e-6), t3 = t2 + (Math.sqrt(gap(c, d)) || 1e-6);
    const mix = (u, v, s, e, t) => u.map((x, k) => (x * (e - t) + v[k] * (t - s)) / (e - s));
    for (let k = 1; k <= n; k++) { const t = t1 + ((t2 - t1) * k) / n, A = mix(a, b, 0, t1, t), B = mix(b, c, t1, t2, t), C = mix(c, d, t2, t3, t); out.push(mix(mix(A, B, 0, t2, t), mix(B, C, t1, t3, t), t1, t2, t)); }
  }
  return out;
}

/** 訪ねる地点。位置を知っている国内の地点を、原稿の順に。 */
export const visits = (rows) => rows.filter((r) => station[r.name] && !station[r.name].far).map((r) => ({ ...r, at: station[r.name].at }));

/** 風に乗るときの速さ km/秒。実際の風速ではなく、風力の違いが体で分かるように強めてある。 */
export const ride = (force) => 0.55 + 0.42 * force;
/** 風に乗って通り抜ける道。各地点を、風下へまっすぐ抜け、間は高い所を大きく曲がってつなぐ。風のない地点は、行く先へ。 */
function drift(at, list, n = 40) {
  const go = at.map((p, i) => { const w = list[i].wind; if (w) { const a = ((w.from + 180) * Math.PI) / 180; return [Math.sin(a), Math.cos(a)]; } const [a, b] = [at[Math.max(0, i - 1)], at[Math.min(at.length - 1, i + 1)]], L = gap(a, b); return a.map((v, k) => (b[k] - v) / L); });
  const on = (p, d, s) => p.map((v, k) => v + d[k] * s), last = at.length - 1, out = [on(at[0], go[0], -(STAY + 0.6) * ride(list[0].wind?.force ?? 0) - BEFORE), on(at[0], go[0], PAST)];
  for (let i = 1; i <= last; i++) {
    const a = out.at(-1), goal = i === last, dir = goal ? at[i].map((v, k) => (v - a[k]) / gap(at[i], a)) : go[i], b = on(at[i], dir, goal ? -LAST : -IN), c = Math.min(WIDE, Math.max(TIGHT, 0.42 * gap(a, b))), p = [a, on(a, go[i - 1], c), on(b, dir, -c), b];
    for (let k = 1; k <= n; k++) { const t = k / n, u = 1 - t; out.push([0, 1].map((x) => u ** 3 * p[0][x] + 3 * u * u * t * p[1][x] + 3 * u * t * t * p[2][x] + t ** 3 * p[3][x])); }
    if (!goal) out.push(on(at[i], dir, PAST));
  }
  return { out, face: go.map((d) => (Math.atan2(...d) * 180) / Math.PI) };
}

/** visits の返り値から、compile.js が読む飛び方を作る。wind: 風に乗って通り抜けるなら true。false なら、地点を見ながら静かに寄る(動きを減らす設定のとき)。 */
export function course(list, { wind = true } = {}) {
  const map = plane(35), at = list.map((r) => map.in(r.at)), back = (p, q, d) => { const L = gap(p, q); return p.map((v, i) => v + ((q[i] - v) * d) / L); };
  const sail = wind && drift(at, list), way = resample(wind ? sail.out : curve([back(at[0], at[1], -OUT), ...at.slice(0, -1), back(at.at(-1), at.at(-2), LAST)]), STEP), line = way.map(map.out);
  const sights = list.map((r, i) => {
    const s = { name: { ja: r.name }, at: r.at, height: HEIGHT, stay: i ? STAY : STAY + 0.6, ...(wind ? { face: sail.face[i] } : {}) }; if (i === list.length - 1) return { ...s, look: r.at, swing: [2.4, TAIL], along: ALONG };
    if (!wind) return { ...s, look: r.at, swing: [2.4, TAIL], along: i ? ALONG : 2 * ALONG, ...(i ? { short: SHORT } : {}) };
    const along = s.stay * (r.wind ? ride(r.wind.force) : ride(0)); return { ...s, along: i ? along : 2 * along, short: along / 2 + BEFORE }; // 町を行く手に見て近づき、過ぎてから上がる
  });
  // 秒数は、流れの速さがいつも同じになるように決める。
  let u = 0, k = 0; const where = at.map((p, i) => { if (!i) return 0; for (let j = k; j < way.length; j++) if (gap(way[j], p) < gap(way[k], p) || j === k) k = j; return k * STEP; });
  const stops = where.map((w) => ({ u: w, h: HEIGHT, stay: STAY })), probe = 1000, still = 1.5 + stops.reduce((a, s) => a + s.stay, 0);
  const seconds = Math.round(still + 0.6 + (flow(stops, probe, RHO) * (probe - still)) / (wind ? SAIL : FLOW));
  return { seconds, line, exaggeration: 1, pitch: 72, rho: RHO, lean: 0, land: null, sights };
}
