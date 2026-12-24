// 軌道: 意図と海岸線と地面から、michiyuki の台本(eye の列)を作る。画面も通信も知らない。
import { plane, resample, soften, detour, scales, nearest } from './line.js';
import { pace } from './pace.js';

const DEG = Math.PI / 180, STEP = 0.5, DT = 0.05;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

/** flight: src/flight.js。line: [経度, 緯度] の列。ground(lng, lat): 誇張した後の地面の高さ m。tilt: 縦長の画面で、少し下を見る角度。 */
export function compile(flight, line, ground, { tilt = 0 } = {}) {
  const map = plane(line[line.length >> 1][1]);
  let p = resample((flight.from ? [flight.from, ...line] : line).map(map.in), STEP);
  for (const s of flight.sights) if (s.round) p = resample(detour(p, { ...s.round, at: map.in(s.round.at ?? s.at) }), STEP);
  const way = scales(p, STEP);
  const lows = flight.sights.map((s, i, all) => {
    const c = i === 0 ? 0 : i === all.length - 1 ? way.length : nearest(p, map.in(s.over ?? s.at)) * STEP, half = s.along / 2;
    return { u0: Math.max(0, c - half), u1: Math.min(way.length, c + half), h: s.height, slow: s.slow };
  });
  const beat = pace(lows, flight.seconds, flight), n = Math.round(flight.seconds / DT), T = Array.from({ length: n + 1 }, (_, i) => i * DT);

  // 道のりと高さ。つなぎ目の速さの段を、時間でならす。
  let run = T.map((t) => { const { u, h } = beat.at(t); return [u, Math.log(h)]; });
  run = soften(run, 0.5 / DT);
  const heights = run.map(([, l]) => Math.exp(l));
  let eye = run.map(([u], i) => way.at(u, 1.5 * heights[i]));
  eye = soften(eye, 0.3 / DT);

  // 地面: 前後1秒でいちばん高い所をならし、その上に高さを足す。
  const span = Math.round(1 / DT), under = eye.map((q) => ground(...map.out(q)) ?? 0);
  const top = soften(under.map((_, i) => [Math.max(...under.slice(Math.max(0, i - span), i + span + 1))]), 0.6 / DT);
  const alt = eye.map((_, i) => top[i][0] + heights[i] * 1000);

  // 目の向き: 線の先。見どころの近くでは、見どころへ寄せる。
  const gaze = eye.map((q, i) => {
    const h = heights[i], a = way.at(run[i][0] + 2 + 4 * h, 1.5 * h), ahead = Math.atan2(a[0] - q[0], a[1] - q[1]) / DEG + flight.lean;
    let bearing = ahead, pitch = flight.pitch;
    flight.sights.forEach((s, k) => {
      if (!s.look) return;
      const l = map.in(s.look === true ? s.at : s.look), t0 = beat.when(lows[k].u0), t1 = beat.when(lows[k].u1), [lead, tail] = s.swing ?? [1.6, 1.6];
      const w = smooth((T[i] - t0 + lead) / lead) * (k === lows.length - 1 ? 1 : smooth((t1 + tail - T[i]) / tail));
      if (!w) return;
      const d = [l[0] - q[0], l[1] - q[1]], far = Math.hypot(...d) * 1000;
      const down = Math.atan2(far, alt[i] - (ground(...map.out(l)) ?? 0)) / DEG;
      bearing += turn(Math.atan2(d[0], d[1]) / DEG - bearing) * w;
      pitch += (clamp(down, 60, s.pitch ?? 77) - pitch) * w;
    });
    return [bearing, pitch];
  });
  for (let i = 1; i < gaze.length; i++) gaze[i][0] = gaze[i - 1][0] + turn(gaze[i][0] - gaze[i - 1][0]);
  const look = soften(gaze, 0.7 / DT);

  const pose = (i) => { const [lng, lat] = map.out(eye[i]); return { lng, lat, alt: alt[i], bearing: look[i][0], pitch: clamp(look[i][1] - tilt, 0, 84) }; };
  const shots = T.slice(1).map((_, i) => ({ type: 'eye', easing: 'linear', duration_s: DT, ...(i ? {} : { from: pose(0) }), to: pose(i + 1) }));
  const cues = flight.sights.map((s, k) => ({ name: s.name, from: beat.when(lows[k].u0), to: beat.when(lows[k].u1) }));
  return { script: { shots }, cues, km: way.length, heights, under, alt, eyes: eye.map(map.out), step: DT, flow: beat.flow };
}
