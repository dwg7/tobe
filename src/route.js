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

const OUT = 20, IN = 26, SWING = 60;                        // 離陸の後と着陸の前に、まっすぐ飛ぶ km の上限。曲がり方の大きさの上限
/** 空の道。from か to が空港なら、滑走路の向きのまままっすぐ上がり、大きく曲がって、滑走路の延長からまっすぐ降りる。返り値の runways は、使う滑走路。 */
export function flown(from, to, sights) {
  const map = plane((from.at[1] + to.at[1]) / 2), mid = sights.map((s) => map.in(s.at)), A = map.in(from.at), B = map.in(to.at), direct_ = gap(A, B);
  const toward = (p, q) => { const L = gap(p, q) || 1; return [(q[0] - p[0]) / L, (q[1] - p[1]) / L]; };
  const out = from.runways && lane(from, toward(A, mid[0] ?? B), map, Math.min(OUT, 0.2 * direct_)), back = to.runways && lane(to, toward(mid.at(-1) ?? A, B), map, Math.min(IN, 0.26 * direct_));
  const start = out ? { p: ahead(out.b, out.dir, out.straight - out.km), dir: out.dir } : { p: A }, end = back ? { p: ahead(back.a, back.dir, -back.straight), dir: back.dir } : { p: B };
  const knots = [start, ...mid.map((p) => ({ p })), end];
  knots.forEach((k, i) => { k.dir ??= toward(knots[Math.max(0, i - 1)].p, knots[Math.min(knots.length - 1, i + 1)].p); });
  const bent = knots.slice(1).flatMap((k, i) => bend(knots[i], k)), line = [...(out ? [out.a] : []), start.p, ...bent, ...(back ? [back.b] : [])];
  const way = finish({ land: null, line, km: lengthOf(line) }, map, sights, mid, false);
  return { ...way, runways: { from: out?.runway, to: back?.runway } };
}
const ahead = (p, d, km) => [p[0] + d[0] * km, p[1] + d[1] * km];
/** 二点を、それぞれの向きに合わせて結ぶ、なめらかな曲線(エルミート)。 */
function bend(a, b, n = 60) {
  const m = Math.min(SWING, gap(a.p, b.p));
  return Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, t2 = t * t, t3 = t2 * t, w = [2 * t3 - 3 * t2 + 1, m * (t3 - 2 * t2 + t), 3 * t2 - 2 * t3, m * (t3 - t2)]; return [0, 1].map((j) => w[0] * a.p[j] + w[1] * a.dir[j] + w[2] * b.p[j] + w[3] * b.dir[j]); });
}
/** 使う滑走路と向き。行きたい向き(toward)に、いちばん近いもの。同じくらいなら、長いもの(表の順)。 */
function lane({ runways }, toward, map, straight) {
  const all = runways.flatMap(([le, x0, y0, h0, he, x1, y1, h1]) => [[le, [x0, y0], [x1, y1], [h0, h1]], [he, [x1, y1], [x0, y0], [h1, h0]]]).map(([name, p, q, levels]) => {
    const a = map.in(p), b = map.in(q), km = gap(a, b), dir = [(b[0] - a[0]) / km, (b[1] - a[1]) / km]; return { a, b, km, dir, fit: dir[0] * toward[0] + dir[1] * toward[1], runway: { name, ends: [p, q], levels, km, straight } };
  });
  const best = Math.max(...all.map((x) => x.fit)), pick = all.find((x) => x.fit > best - 0.12); return { ...pick, straight };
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
