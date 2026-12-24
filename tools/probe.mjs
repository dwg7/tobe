// 軌道を数字で見る: node tools/probe.mjs
import { readFileSync } from 'node:fs';
import { compile } from '../src/compile.js'; import { first } from '../src/flight.js'; import { direct } from '../src/direct.js';
import { compileTour } from '../vendor/michiyuki.js';
const { line } = JSON.parse(readFileSync(new URL('../src/coast.json', import.meta.url)));
const t0 = performance.now(), plan = first(line), flight = direct(plan), c = compile(flight, plan.line, () => 0), t1 = performance.now();
const tour = compileTour(c.script, { viewport: { width: 1280, height: 800 }, world: { ground: () => 0 } });
console.log({ km: c.km, compile_ms: t1 - t0, michiyuki_ms: performance.now() - t1, seconds: tour.duration, flow: c.flow, cues: c.cues.map((q) => `${q.name.ja} ${q.from.toFixed(1)}-${q.to.toFixed(1)}`) });
const s = c.script.shots, d = (a, b) => Math.hypot((b.lng - a.lng) * 79.5, (b.lat - a.lat) * 111.13);
for (let i = 19; i < s.length; i += 20) { const a = s[i - 10].to, b = s[Math.min(s.length - 1, i + 10)].to, v = d(a, b), q = s[i].to; console.log(String((i + 1) / 20).padStart(3), q.lng.toFixed(3), q.lat.toFixed(3), 'h', (c.heights[i + 1]).toFixed(1), 'v', v.toFixed(1), 'v/h', (v / c.heights[i + 1]).toFixed(1), 'brg', q.bearing.toFixed(0), 'deg/s', (b.bearing - a.bearing).toFixed(0), 'p', q.pitch.toFixed(0)); }
