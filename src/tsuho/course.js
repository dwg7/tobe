// 道: 各地の天気を、読み上げの順に訪ねる飛び方を決める(通信も画面も知らない)。目で決めた数字は、すべてここにある。
// 地点では、その地点の風に乗って風下へ流れる。地点の間は、雲をくぐって一気に移る。
import { plane, resample, soften } from '../line.js';
import station from './station.json' with { type: 'json' };

const HEIGHT = 2.4, STAY = 6, BEFORE = 3;                   // 風に乗る高さ km、秒、地点の何 km 手前で次へ移るか
const QUICK = 0.7, SLOW = 1.1, FAR = 1000;                  // 移る秒数。近ければ QUICK、FAR km 離れるごとに1秒延ばし、SLOW まで
const LIFT = 0.18, TOP = 60, NOD = 10;                      // 移る間に上がる高さ(距離に対する割合と上限 km)、下を向く角度
const LAST = { far: 14, stay: 5, speed: 0.35 };             // 終わりの富士山: 何 km 手前か、秒、速さ
const PITCH = 72, DT = 0.05, LEAP = 1.2;                    // LEAP: 移る間も、地面からこれだけは離れる km
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x) => { const c = clamp(x, 0, 1); return c * c * c * (c * (6 * c - 15) + 10); }, turnOf = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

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

/** visits の返り値から、飛び方を作る。lead: 初めの地点の言葉を読み始めるまでの秒(冒頭の間も、風に乗っている)。calm: 動きを減らす設定なら true(どこでも静かに流れる)。 */
export function course(list, { calm = false, lead = 0 } = {}) {
  const map = plane(35), at = list.map((r) => map.in(r.at)), end = at.length - 1; let time = 0;
  const parts = at.map((p, i) => {
    const w = list[i].wind, [a, b] = i === end ? [at[i - 1], p] : [at[Math.max(0, i - 1)], at[i + 1]], L = gap(a, b), r = ((w?.from + 180) * Math.PI) / 180; // 風のない地点は、行く先へ向く
    const go = i < end && w ? [Math.sin(r), Math.cos(r)] : a.map((v, k) => (b[k] - v) / L), speed = i === end ? LAST.speed : calm ? ride(0) : ride(w?.force ?? 0), stay = i === end ? LAST.stay : STAY + (i ? 0 : lead), back = i === end ? LAST.far : BEFORE + speed * stay;
    return { p: p.map((v, k) => v - go[k] * back), v: go.map((v) => v * speed), stay, face: (Math.atan2(...go) * 180) / Math.PI };
  });
  const on = (s, t) => s.p.map((v, k) => v + s.v[k] * t);
  parts.forEach((s, i) => { if (i) { const b = parts[i - 1]; s.hop = Math.round(Math.min(SLOW, QUICK + gap(on(b, b.stay), s.p) / FAR) / DT) * DT; s.face = b.face + turnOf(s.face - b.face); time += s.hop; } s.from = time; time += s.stay; s.to = time; });
  const seconds = Math.round(time); parts[end].stay += seconds - time; parts[end].to = seconds;
  const line = parts.flatMap((s) => [s.p, on(s, s.stay)]);
  return { seconds, lead, line: resample(line, 2).map(map.out), exaggeration: 1, parts, sights: list.map((r) => ({ name: { ja: r.name }, at: r.at, height: HEIGHT })) };
}

/** 飛び方を軌道にする。返り値の形は compile.js と同じで、hops: [{ from, to, turn }] に、移る時と、向きの変わる角度を足す。 */
export function sail(flight, _, ground, { tilt = 0 } = {}) {
  const map = plane(35), { parts } = flight, n = Math.round(flight.seconds / DT), at = []; let i = 0;
  for (let j = 0; j <= n; j++) {
    const t = j * DT; while (i < parts.length - 1 && t >= parts[i + 1].from - 1e-9) i++;
    const a = parts[i], b = parts[i + 1], on = (s, x) => s.p.map((v, k) => v + s.v[k] * x);
    if (t <= a.to + 1e-9) at.push({ i, q: on(a, t - a.from), bearing: a.face, lift: 0, s: null });
    else { const s = (t - a.to) / b.hop, f = smooth(s), p = on(a, t - a.from), q = on(b, t - b.from), up = Math.sin(Math.PI * s) ** 2; at.push({ i, s, f, q: p.map((v, k) => v + (q[k] - v) * f), bearing: a.face + (b.face - a.face) * smooth((s - 0.25) / 0.5), lift: up * Math.min(TOP, LIFT * gap(p, q)), nod: NOD * up }); }
  }
  const under = at.map(({ q }) => ground(...map.out(q)) ?? 0), alt = new Array(at.length);
  // 地点では、前後1.5秒でいちばん高い所をならして、その上を行く。
  parts.forEach((_, k) => { const own = at.flatMap((a, j) => (a.i === k && a.s === null ? [j] : [])), top = soften(own.map((j) => [Math.max(...under.slice(Math.max(own[0], j - 30), Math.min(own.at(-1), j + 30) + 1))]), 0.6 / DT); own.forEach((j, x) => { alt[j] = top[x][0] + HEIGHT * 1000; }); });
  const rim = (j, d) => { while (alt[j] === undefined) j += d; return alt[j]; };
  for (let j = 0; j < at.length; j++) if (at[j].s !== null) at[j].rim = [rim(j, -1), rim(j, 1)];
  at.forEach((a, j) => { if (a.s !== null) alt[j] = Math.max(a.rim[0] + (a.rim[1] - a.rim[0]) * a.f + a.lift * 1000, under[j] + LEAP * 1000); });
  const goal = flight.sights.at(-1).at, peak = ground(...goal) ?? 0, last = map.in(goal);
  const poses = at.map((a, j) => { const [lng, lat] = map.out(a.q), pitch = a.i === parts.length - 1 && a.s === null ? clamp((Math.atan2(gap(a.q, last) * 1000, alt[j] - peak) * 180) / Math.PI, 62, 79) : PITCH - (a.nod ?? 0); return { lng, lat, alt: alt[j], bearing: a.bearing, pitch: clamp(pitch - tilt, 0, 84) }; });
  const look = soften(poses.map((p) => [p.pitch]), 0.25 / DT); poses.forEach((p, j) => { p.pitch = look[j][0]; });
  return {
    script: { shots: [{ type: 'poses', step_s: flight.seconds / n, eyes: poses.map((p) => [p.lng, p.lat, p.alt, p.bearing, p.pitch]) }] }, poses, alt, heights: alt.map((h, j) => Math.max(0.3, (h - under[j]) / 1000)), eyes: at.map((a) => map.out(a.q)), step: DT,
    cues: parts.map((s, k) => ({ name: flight.sights[k].name, from: k ? s.from : flight.lead, to: s.to })), hops: parts.slice(1).map((s, k) => ({ from: parts[k].to, to: s.from, turn: Math.abs(s.face - parts[k].face) })),
  };
}

/** 移る間にかける雲の濃さ(0から1)。向きが大きく変わるほど濃くして、回る景色を見せない。calm なら、いつもすっかり隠して、場面を切り替える。 */
export function cloudy(hops, t, calm = false) {
  const h = hops.find((x) => t > x.from - 0.1 && t < x.to + 0.25); if (!h) return 0;
  return (calm ? 1 : 0.5 + 0.5 * Math.min(1, h.turn / 60)) * smooth((t - h.from + 0.1) / 0.3) * smooth((h.to + 0.25 - t) / 0.45);
}
