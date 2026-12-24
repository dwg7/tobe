// 受入条件で採点する: npm run judge。基準は docs/acceptance.md。
import { readFileSync } from 'node:fs';
import { compile } from '../src/compile.js'; import { first } from '../src/flight.js'; import { direct } from '../src/direct.js'; import { lens } from '../src/lens.js';
const { line } = JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url))), DEG = Math.PI / 180, PLAN = first(line);
export const SCREENS = { 縦長: [375, 812], 横長: [1280, 720] };
/** 地面の点が画面のどこに映るか。x と y は -1 から 1(右、上が正)。後ろなら null。 */
export function onScreen(eye, at, alt, [w, h]) {
  const f = Math.tan((lens(w, h).fov * DEG) / 2), e = (at[0] - eye.lng) * 111320 * Math.cos(eye.lat * DEG), n = (at[1] - eye.lat) * 111130, u = alt - eye.alt;
  const b = eye.bearing * DEG, p = eye.pitch * DEG, fwd = e * Math.sin(b) + n * Math.cos(b), right = e * Math.cos(b) - n * Math.sin(b);
  const z = fwd * Math.sin(p) - u * Math.cos(p), y = fwd * Math.cos(p) + u * Math.sin(p);
  return z > 0 ? { x: right / z / f / (w / h), y: y / z / f } : null;
}
export function judge(size, ground = () => 0, plan = PLAN) {
  const flight = direct(plan), made = compile(flight, plan.line, ground, { tilt: lens(...size).tilt }), poses = made.poses, dt = made.step, one = Math.round(1 / dt), out = {};
  const rate = poses.map((p, i) => Math.abs((poses[Math.min(poses.length - 1, i + one / 2)].bearing - poses[Math.max(0, i - one / 2)].bearing)));
  for (const s of flight.sights.filter((s) => s.kind)) {
    let best = [0, 0], from = -1;
    const held = poses.map((p) => { const q = onScreen(p, s.at, ground(...s.at) ?? 0, size), far = Math.hypot((s.at[0] - p.lng) * 79, (s.at[1] - p.lat) * 111); return !!q && Math.abs(q.x) < 0.75 && q.y > -0.75 && q.y < 0.6 && far < 9; });
    held.push(false); held.forEach((ok, i) => { if (ok && from < 0) from = i; if (!ok && from >= 0) { if (i - from > best[1] - best[0]) best = [from, i]; from = -1; } });
    const [a, b] = best, span = poses.slice(a, b), near = span.reduce((m, p) => Math.min(m, Math.hypot((s.at[0] - p.lng) * 79, (s.at[1] - p.lat) * 111)), 99);
    out[s.name.ja] = { held: +((b - a) * dt).toFixed(1), from: +(a * dt).toFixed(1), turn: Math.round(Math.max(0, ...rate.slice(a, b))), near_km: +near.toFixed(1), low_km: +Math.min(...made.heights.slice(a, b)).toFixed(1) };
  }
  return { made, flight, sights: out, turn: Math.round(Math.max(...rate)), at: +(rate.indexOf(Math.max(...rate)) * dt).toFixed(1), top_km: +Math.max(...made.heights).toFixed(1) };
}
if (process.argv[1]?.endsWith('judge.mjs')) for (const [k, v] of Object.entries(SCREENS)) { const { made, flight, sights, ...rest } = judge(v); console.log(k, { ...rest, rho: +flight.rho.toFixed(2), flow: +made.flow.toFixed(2) }, made.cues.map((c) => `${c.name.ja} ${c.from.toFixed(1)}-${c.to.toFixed(1)}`).join('  ')); console.table(sights); }
