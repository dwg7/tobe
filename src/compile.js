// 軌道: 意図と海岸線と地面から、michiyuki の台本(eye の列)を作る。画面も通信も知らない。
import { plane, resample, soften, detour, scales, nearest } from './line.js';
import { pace } from './pace.js';
import { rounding } from './round.js';

const ROUGH = 4; // 線をならす強さの上限 km
const EARLY = 1.6;  // 見どころを離れる前から、行く先へ目を戻し始める秒数
const EASY = 0.6;   // 決めてある向きには、着く何秒前に向き終えるか
const SPIN = 62;    // 向きを変える速さの上限(度/秒)
const DEG = Math.PI / 180, STEP = 0.5, DT = 0.05;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

/** 向きの変わり方を、1こま most 度までに抑える。前からと後ろからの平均なので、早めに向き始め、少し遅れて向き終わる。 */
const steady = (gaze, most) => {
  const chase = (a) => { let b = a[0][0]; return a.map(([x]) => (b += clamp(x - b, -most, most))); };
  const go = chase(gaze), back = chase([...gaze].reverse()).reverse();
  return gaze.map(([, pitch], i) => [(go[i] + back[i]) / 2, pitch]);
};

/** flight: direct.js が決めた飛び方。line: [経度, 緯度] の列。ground(lng, lat): 誇張した後の地面の高さ m。tilt: 縦長の画面で、少し下を見る角度。 */
export function compile(flight, line, ground, { tilt = 0 } = {}) {
  const map = plane(line[line.length >> 1][1]);
  let p = resample((flight.line ?? line).map(map.in), STEP);
  // 見どころの周りを回る円弧を、線に差し込む。ならすと円は縮むので、その分を先に広げておく。
  const base = p, wide = (s) => s.r * Math.exp((1.5 * s.height) ** 2 / (2 * s.r * s.r));
  const arcs = flight.sights.map((s) => (s.kind ? rounding(base, STEP, { at: map.in(s.at), kind: s.kind, r: s.r, land: flight.land }) : null));
  flight.sights.forEach((s, i) => { if (arcs[i]) p = resample(detour(p, { ...arcs[i], r: wide(s) }), STEP); });
  const way = scales(p, STEP);
  const mid = ({ at, from, to }, r) => { const a = ((from + to) / 2) * DEG; return [at[0] + r * Math.sin(a), at[1] + r * Math.cos(a)]; };
  const stops = flight.sights.filter((s) => s.stay !== undefined), arcOf = (s) => arcs[flight.sights.indexOf(s)];
  const lows = stops.map((s, i, all) => {
    const arc = arcOf(s), half = (arc ? Math.abs(arc.to - arc.from) * DEG * wide(s) : s.along) / 2;
    const c = i === 0 ? 0 : i === all.length - 1 ? way.length : nearest(p, arc ? mid(arc, wide(s)) : map.in(s.at)) * STEP - (s.short ?? 0); // short: 見どころの、何 km 手前で低くなるか
    return { u0: Math.max(0, c - half), u1: Math.min(way.length, c + half), h: s.height, stay: s.stay };
  });
  const beat = pace(lows, flight.seconds, flight), n = Math.round(flight.seconds / DT), T = Array.from({ length: n + 1 }, (_, i) => i * DT);

  // 道のりと高さ。つなぎ目の速さの段を、時間でならす。
  let run = T.map((t) => { const { u, h } = beat.at(t); return [u, Math.log(h)]; });
  run = soften(run, 0.5 / DT);
  const heights = run.map(([, l]) => Math.exp(l));
  let eye = run.map(([u], i) => way.at(u, Math.min(ROUGH, 1.5 * heights[i])));
  eye = soften(eye, 0.3 / DT);

  // 地面: 前後1秒でいちばん高い所をならし、その上に高さを足す。
  const span = Math.round(1 / DT), under = eye.map((q) => ground(...map.out(q)) ?? 0);
  const top = soften(under.map((_, i) => [Math.max(...under.slice(Math.max(0, i - span), i + span + 1))]), 0.6 / DT);
  const alt = eye.map((_, i) => top[i][0] + heights[i] * 1000);

  const spans = stops.map((_, k) => [beat.when(lows[k].u0), beat.when(lows[k].u1)]);
  // 向き(face)を決めてある見どころがあれば、その間は、道の曲がりによらず、近い方へゆっくり向き直る。
  const faces = stops.map((s, k) => ({ b: s.face, t0: spans[k][0], t1: spans[k][1] })).filter((f) => f.b !== undefined); faces.forEach((f, i) => { if (i) f.b = faces[i - 1].b + turn(f.b - faces[i - 1].b); });
  const facing = (t) => { const i = faces.findIndex((f) => t < f.t0); if (i < 0) return faces.at(-1).b; if (!i) return faces[0].b; const [a, b] = [faces[i - 1], faces[i]]; return a.b + (b.b - a.b) * smooth((t - a.t1) / Math.max(0.1, b.t0 - EASY - a.t1)); };
  // 目の向き: 線の先。見どころの近くでは、見どころへ寄せる。
  const gaze = eye.map((q, i) => {
    const h = heights[i], a = way.at(run[i][0] + 2 + 4 * h, Math.min(ROUGH, 1.5 * h)), ahead = faces.length ? facing(T[i]) : Math.atan2(a[0] - q[0], a[1] - q[1]) / DEG + flight.lean;
    let bearing = ahead, pitch = flight.pitch;
    stops.forEach((s, k) => {
      if (!s.look && !s.kind) return;
      const l = map.in(s.look ?? s.at), [t0, t1] = spans[k], [lead, tail] = s.swing ?? [3, 2.6];
      const w = smooth((T[i] - t0 + lead) / lead) * (k === lows.length - 1 ? 1 : smooth((t1 + tail - T[i]) / (tail + EARLY)));
      if (!w) return;
      const d = [l[0] - q[0], l[1] - q[1]], far = Math.hypot(...d) * 1000;
      const down = Math.atan2(far, alt[i] - (ground(...map.out(l)) ?? 0)) / DEG;
      bearing += turn(Math.atan2(d[0], d[1]) / DEG - bearing) * w;
      pitch += (clamp(down + (s.kind ? 9 : 0), 62, 79) - pitch) * w; // 見どころは、画面の真ん中より少し下に置く
    });
    return [bearing, pitch];
  });
  for (let i = 1; i < gaze.length; i++) gaze[i][0] = gaze[i - 1][0] + turn(gaze[i][0] - gaze[i - 1][0]);
  const look = soften(steady(gaze, SPIN * DT), 0.85 / DT);

  const pose = (i) => { const [lng, lat] = map.out(eye[i]); return { lng, lat, alt: alt[i], bearing: look[i][0], pitch: clamp(look[i][1] - tilt, 0, 84) }; };
  const poses = T.map((_, i) => pose(i));
  const shots = poses.slice(1).map((to, i) => ({ type: 'eye', easing: 'linear', duration_s: DT, ...(i ? {} : { from: poses[0] }), to }));
  const cues = flight.sights.map((s) => { // 止まらない所の名前は、そこを過ぎる前後に出す
    const k = stops.indexOf(s); if (k >= 0) return { name: s.name, from: spans[k][0], to: spans[k][1] };
    const t = beat.when(nearest(p, map.in(s.at)) * STEP); return { name: s.name, from: t - 1, to: t + 0.6 };
  });
  return { script: { shots }, poses, cues, km: way.length, heights, under, alt, eyes: eye.map(map.out), step: DT, flow: beat.flow };
}
