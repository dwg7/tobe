// 軌道(ふだんの飛行): 意図(direct.js)と地面から、michiyuki の follow の stops で飛び方を作る。返り値は compile.js と同じ形。画面も通信も知らない。
// 滞在の渡し方がいくつかあり、道ごとに、見どころと目的地がいちばんよく映るものを選ぶ。理由と数字は docs/status.md。
import { compileTour } from '../vendor/michiyuki.js';
import { plane, resample, soften } from './line.js';
import { rounding } from './round.js';
import { compile } from './compile.js';
import { lens } from './lens.js';

const DEG = Math.PI / 180, LONGER = 1;                      // 長く見る目的地に、足す秒数
const ENOUGH = { cape: 4, town: 5 }, ARRIVE = 4.95;         // 見どころが映っていてほしい秒数。終わりに、目的地が正面にあってほしい秒数
const few = (s) => s.kind === 'cape' || s.kind === 'town';
const near = (s) => (s.kind === 'cape' ? 0.75 : 0.6);        // 岬は3kmより近づかない(docs/acceptance.md)。ほかは、もう少し近くで見る
const WAYS = [                                              // hold(見どころ, 回る見どころの中で最後か): 滞在の秒数。radius(見どころ): 回る半径の倍率
  { radius: near, hold: (s) => s.stay * 0.85 },
  { radius: near, hold: (s, last) => (!few(s) ? s.stay * 0.85 : s.kind === 'town' ? 4 : last ? 3.5 : 4.5) }, // 忙しい道。目的地の手前は短く
  { radius: () => 1, hold: (s) => (few(s) ? 4 : s.stay * 0.85) },
];

/** 画面の中での場所。真ん中が0、端が1。後ろなら null。 */
export function onScreen({ lng, lat, alt, bearing, pitch }, at, ground, [w, h]) {
  const f = Math.tan((lens(w, h).fov * DEG) / 2), e = (at[0] - lng) * 111320 * Math.cos(lat * DEG), n = (at[1] - lat) * 111130, u = ground - alt;
  const b = bearing * DEG, p = pitch * DEG, fwd = e * Math.sin(b) + n * Math.cos(b), right = e * Math.cos(b) - n * Math.sin(b), z = fwd * Math.sin(p) - u * Math.cos(p);
  return z > 0 ? { x: right / z / f / (w / h), y: (fwd * Math.cos(p) + u * Math.sin(p)) / z / f, km: Math.hypot(e, n) / 1000 } : null;
}

/** 見どころが、続けて画面に入っている秒数。 */
const held = (made, at, high, size) => { let run = 0, best = 0; for (const p of made.poses) { const q = onScreen(p, at, high, size); run = q && Math.abs(q.x) < 0.75 && q.y > -0.75 && q.y < 0.6 && q.km < 9 ? run + 1 : 0; best = Math.max(best, run); } return best * made.step; };

/** 終わりに、目的地が続けて正面にある秒数。 */
const faced = (made, at, high, size) => { let n = 0; for (const p of [...made.poses].reverse()) { const q = onScreen(p, at, high, size); if (!q || Math.abs(q.x) > 0.4 || q.y < -0.6 || q.y > 0.35) break; n++; } return n * made.step; };

/** compile.js で飛ぶ道: 滑走路、一回り、出発した所へ戻る道。 */
export const same = ({ sights: s, line }) => s.length < 2 || !s.at(-1).look || s.some((x) => x.leg) || s[0].at.join() === s.at(-1).at.join() || line.length < 2;

function fly(flight, ground, { radius, hold }) {
  const { sights, seconds, line, land } = flight, map = plane(line[line.length >> 1][1]), way = resample(line.map(map.in), 0.5), last = sights.length - 1, final = sights.findLastIndex((s) => s.kind);
  const subjects = {}, stops = [];
  sights.forEach((s, i) => {
    if (i === 0 || s.stay === undefined) return; // 出発は振り返らない
    const at = s.look ?? s.at, subject = `s${i}`;
    subjects[subject] = { name: subject, footprint: [[at[0] - 0.001, at[1] - 0.001], [at[0] + 0.001, at[1] - 0.001], [at[0], at[1] + 0.001]], look_at: at };
    stops.push({ subject, hold_s: i === last ? s.stay + (s.stay >= 5 ? LONGER : 0) : hold(s, i === final), height_m: s.height * 1000, priority: i === last ? 9 : 1,
      ...(s.kind ? { pass: rounding(way, 0.5, { at: map.in(s.at), kind: s.kind, r: s.r, land }).side === 1 ? 'left' : 'right', radius_m: s.r * 1000 * radius(s) } : {}) });
  });
  const beat = { purpose: 'fly', subject: stops[0].subject, framing: { height_m: sights[0].height * 1000, pitch_deg: flight.pitch }, motion: { type: 'follow', line: 'way', stops }, timing: { duration_s: seconds } };
  const { script, reports } = compileTour({ title: 'tobe', subjects, lines: { way: { name: 'way', path: line } }, beats: [beat] }, { viewport: { width: 1280, height: 720 }, world: { ground } });
  const shot = script.shots[0], step = shot.step_s, poses = shot.eyes.map(([lng, lat, alt, bearing, pitch]) => ({ lng, lat, alt, bearing, pitch })), eyes = poses.map((p) => [p.lng, p.lat]), alt = poses.map((p) => p.alt);
  for (let i = 1; i < poses.length; i++) poses[i].bearing = poses[i - 1].bearing + ((((poses[i].bearing - poses[i - 1].bearing + 180) % 360) + 360) % 360) - 180; // 北をまたいでも続くように
  // 名前を出す時。回る所は見ている間、通り過ぎる所は、いちばん近づく前後。
  const at = new Map(reports[0].stops.map((s) => [s.name, s])), passed = (p) => { let best = Infinity, k = 0; eyes.forEach((e, i) => { const d = Math.hypot((e[0] - p[0]) * Math.cos(p[1] * DEG), e[1] - p[1]); if (d < best) { best = d; k = i; } }); return k * step; };
  const cues = sights.map((s, i) => { const h = at.get(`s${i}`); if (h) return { name: s.name, from: h.from_s, to: h.to_s }; if (i === 0) return { name: s.name, from: 0, to: s.stay ?? 1.2 }; const t = passed(s.at); return { name: s.name, from: t - 1, to: t + 0.6, pass: true }; });
  const under = eyes.map((e) => ground(...e) ?? 0);
  const span = Math.round(1 / step), top = soften(under.map((_, i) => [Math.max(...under.slice(Math.max(0, i - span), i + span + 1))]), 0.6 / step); // 写真の入れ替えに使う高さ。地面の凸凹をならして測る
  return { script, poses, cues, heights: alt.map((a, i) => Math.max(0.1, (a - top[i][0]) / 1000)), under, alt, eyes, step, kept: stops.length === at.size };
}

/** size: 画面の [幅, 高さ]。見どころが足りない秒数の合計が、小さいほうの渡し方にする。 */
export function follow(flight, line, ground, { tilt = 0, size = [375, 812] } = {}) {
  if (same(flight)) return { ...compile(flight, line, ground, { tilt }), way: 'same' };
  const goal = flight.sights.at(-1).look, high = (at) => ground(...at) ?? 0; let best;
  for (const [i, w] of WAYS.entries()) {
    const made = fly(flight, ground, w), seen = flight.sights.filter((s) => s.kind).map((s) => Math.max(0, ENOUGH[s.kind] - held(made, s.at, high(s.at), size)));
    const lack = (made.kept ? 0 : 100) + seen.reduce((a, x) => a + x, 0) + 3 * Math.max(0, ARRIVE - faced(made, goal, high(goal), size));
    if (!best || lack < best.lack - 0.05) best = { ...made, lack, way: 'ABC'[i] };
    if (lack < 0.05) break;
  }
  return best;
}
