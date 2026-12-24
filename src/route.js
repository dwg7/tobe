// 道: 出発と到着と見どころから、飛ぶ目安の線を引く。海岸の輪は島ごとに用意してある(時刻も地図も知らない)。
import { plane, resample } from './line.js';
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const NEAR = 40;                                            // 見どころと道の間は、これより離れない km

/** 折れ線 p の上で、q にいちばん近い所。s: 始まりからの道のり、d: 離れ。 */
function foot(p, q) {
  let best = { d: Infinity }, s = 0;
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1], dx = p[i][0] - ax, dy = p[i][1] - ay, L = Math.hypot(dx, dy) || 1e-9, f = Math.min(1, Math.max(0, ((q[0] - ax) * dx + (q[1] - ay) * dy) / (L * L)));
    const at = [ax + f * dx, ay + f * dy], d = gap(at, q); if (d < best.d) best = { d, s: s + f * L, i, at }; s += L;
  }
  return best;
}

/** 輪 ring の上を、a から b まで、番号の増える向きに進む線。 */
function along(ring, a, b) {
  const out = [a.at], n = ring.length - 1;                  // ring の最初と最後は同じ点
  if (a.i === b.i && b.s >= a.s) return [a.at, b.at];
  for (let i = a.i; ; i = (i % n) + 1) { out.push(ring[i]); if ((i % n) + 1 === b.i) break; }
  return [...out, b.at];
}
const lengthOf = (p) => p.reduce((s, q, i) => (i ? s + gap(p[i - 1], q) : 0), 0);

/** 海岸に沿う道。shore: data/shore/<島>.json。返り値の land は、陸のある側。 */
export function coastal(shore, from, to, sights) {
  const map = plane((from.at[1] + to.at[1]) / 2), A = map.in(from.at), B = map.in(to.at), S = sights.map((s) => map.in(s.at));
  const wide = shore.wide.map(map.in), fine = shore.fine.map(map.in);
  const fits = (r) => [A, B, ...S].every((q) => foot(r, q).d < foot(fine, q).d + 5); // 大きな湾の奥へ行くときだけ、細かい輪を使う
  const ring = fits(wide) ? wide : fine, back = [...ring].reverse(), loop = gap(A, B) < 0.5;
  const ways = [['left', ring], ['right', back]].map(([land, r]) => {
    const a = foot(r, A), b = foot(r, B), line = loop ? [a.at, ...r.slice(a.i, -1), ...r.slice(0, a.i), a.at] : along(r, a, b);
    return { land, line, km: lengthOf(line), missed: S.filter((q) => foot(line, q).d > NEAR).length };
  }).sort((x, y) => x.missed - y.missed || x.km - y.km);
  return finish(ways[0], map, sights, S, true);
}

/** まっすぐの道。見どころは、書かれた順に通る。 */
export function direct(from, to, sights) {
  const map = plane((from.at[1] + to.at[1]) / 2), line = [from, ...sights, to].map((p) => map.in(p.at));
  return finish({ land: null, line, km: lengthOf(line) }, map, sights, sights.map((s) => map.in(s.at)), false);
}

/** 線路の道。line は、たどった線路 [[経度, 緯度], …]。 */
export function tracked(line, sights) {
  const map = plane((line[0][1] + line.at(-1)[1]) / 2), flat = line.map(map.in);
  return finish({ land: null, line: flat, km: lengthOf(flat) }, map, sights, sights.map((s) => map.in(s.at)), true);
}

function finish({ land, line, km }, map, sights, S, sort) {
  const placed = sights.map((s, k) => { const { s: along, d } = foot(line, S[k]); return { ...s, along, d }; });
  if (sort) placed.sort((a, b) => a.along - b.along);
  /** 道から far km より近い所だけを、道のりと一緒に返す。 */
  const place = (list, far) => { const box = [0, 1].map((d) => [Math.min(...line.map((p) => p[d])) - far, Math.max(...line.map((p) => p[d])) + far]); return list.map((s) => ({ s, q: map.in(s.at) })).filter(({ q }) => q.every((v, d) => v > box[d][0] && v < box[d][1])).map(({ s, q }) => { const f = foot(line, q); return { ...s, along: f.s, d: f.d }; }).filter((s) => s.d < far); };
  return { land, km, place, line: resample(line, 0.5).map(map.out), sights: placed.filter((p) => p.d <= NEAR), astray: placed.filter((p) => p.d > NEAR) };
}
