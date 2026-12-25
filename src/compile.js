// 軌道: 意図と海岸線と地面から、michiyuki の台本(視点の列、poses)を作る。画面も通信も知らない。
import { plane, resample, soften, detour, scales, nearest } from './line.js';
import { pace } from './pace.js';
import { rounding } from './round.js';
import { deck } from './glide.js';

const ROUGH = 4; // 線をならす強さの上限 km
const EARLY = 1.6;  // 見どころを離れる前から、行く先へ目を戻し始める秒数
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
    if (s.leg) { const u0 = i ? way.length - s.leg.length : 0; return { u0, u1: u0 + s.leg.length, h: s.leg.top, stay: s.stay, leg: s.leg }; } // 滑走路から上がる、滑走路へ降りる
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
  const runs = stops.map((s, k) => (s.leg ? { ...deck(s.runway, map), low: s.height, top: s.leg.top, near: (u) => (k ? u > lows[k].u0 : u < lows[k].u1) } : null)).filter(Boolean);
  /** 滑走路に、どれだけ従うか。低い間は1、上がりきると0。 */
  const tied = eye.map((_, i) => { const r = runs.find((x) => x.near(run[i][0])); return r ? [1 - smooth((heights[i] - 0.4 * r.top) / (0.6 * r.top)), r] : [0]; });
  // 滑走路のそばでは、まわりの丘ではなく、滑走路の高さから測る。だから、まっすぐの坂で上がり、降りる。
  const alt = eye.map((q, i) => { const [w, r] = tied[i]; return (w ? top[i][0] + (r.level(q) - top[i][0]) * w : top[i][0]) + heights[i] * 1000; });
  const floor = eye.map((_, i) => 300 * (1 - tied[i][0])); // 地面との間の下限 m。滑走路のそばでは、下げる

  const spans = stops.map((_, k) => [beat.when(lows[k].u0), beat.when(lows[k].u1)]);
  // 目の向き: 線の先。見どころの近くでは、見どころへ寄せる。
  const gaze = eye.map((q, i) => {
    const h = heights[i], a = way.at(run[i][0] + 2 + 4 * h, Math.min(ROUGH, 1.5 * h)), [tie, near] = tied[i], ahead = Math.atan2((a[0] - q[0]) * (near ? near.wide : 1), a[1] - q[1]) / DEG + flight.lean;
    let bearing = ahead, pitch = flight.pitch + (near ? (flight.level - flight.pitch) * tie : 0);
    stops.forEach((s, k) => {
      if (!s.look && !s.kind) return;
      const l = map.in(s.look ?? s.at), [t0, t1] = spans[k], [lead, tail] = s.swing ?? [3.2, 2.6];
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

  const pose = (i) => { const [lng, lat] = map.out(eye[i]); return { lng, lat, alt: alt[i], bearing: look[i][0], pitch: clamp(look[i][1] - tilt * (1 - tied[i][0]), 0, 84) }; };
  const poses = T.map((_, i) => pose(i));
  const shots = [{ type: 'poses', step_s: flight.seconds / n, eyes: poses.map((p) => [p.lng, p.lat, p.alt, p.bearing, p.pitch]) }];
  const cues = flight.sights.map((s) => { // 止まらない所の名前は、そこを過ぎる前後に出す
    const k = stops.indexOf(s); if (k >= 0) return { name: s.name, from: spans[k][0], to: spans[k][1] };
    const u = nearest(p, map.in(s.at)) * STEP; let t = beat.when(u);
    if (runs.length) { let i = T.length - 1; while (i > 0 && u - run[i][0] < 3 * heights[i]) i--; t = T[i] + 0.4; } // 空の旅では、真下へ来る前、前に見えている間に出す
    return { name: s.name, from: t - 1, to: t + 0.6, pass: true };
  }).reduce((kept, c) => (runs.length && c.pass && kept.at(-1)?.pass && c.from - kept.at(-1).from < 2.5 ? kept : [...kept, c]), []); // 空の旅では、読む間もなく次の名前が来るなら出さない
  return { script: { shots }, poses, cues, km: way.length, heights, under, alt, eyes: eye.map(map.out), step: DT, flow: beat.flow, ...(runs.length ? { floor, tied: tied.map(([w]) => w) } : {}) };
}
