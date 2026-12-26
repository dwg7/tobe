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
const GLANCE = { hold: 2, start: 0.8, height: 1.3 };        // 通り過ぎるだけの所と、出発した所を、少しだけ見るときの、秒数と高さ km
const LEAVE = 1.4, READ = 2.4, WIDE = new Set(['lake', 'mountain', 'island', 'peninsula']); // 名前を出すのに要る、続けて見えている秒数(出発と、ほか)。遠くからでも分かる、大きな所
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

/** 見どころが、続けて画面に入っている、いちばん長い間 [始まり, 終わり](秒)。reach: これより遠ければ、見えているとは言わない km。 */
const span = (made, at, high, size, reach = 9) => { let from = 0, best = [0, 0]; made.poses.forEach((p, i) => { const q = onScreen(p, at, high, size); if (!(q && Math.abs(q.x) < 0.75 && q.y > -0.75 && q.y < 0.6 && q.km < reach)) from = i + 1; else if (i + 1 - from > best[1] - best[0]) best = [from, i + 1]; }); return best.map((i) => i * made.step); };
const held = (...a) => { const [from, to] = span(...a); return to - from; };

/** 終わりに、目的地が続けて正面にある秒数。 */
const faced = (made, at, high, size) => { let n = 0; for (const p of [...made.poses].reverse()) { const q = onScreen(p, at, high, size); if (!q || Math.abs(q.x) > 0.4 || q.y < -0.6 || q.y > 0.35) break; n++; } return n * made.step; };

/** compile.js で飛ぶ道: 滑走路、一回り、出発した所へ戻る道。 */
export const same = ({ sights: s, line }) => s.length < 2 || !s.at(-1).look || s.some((x) => x.leg) || s[0].at.join() === s.at(-1).at.join() || line.length < 2;

/** glance: 回らずに、過ぎる前に少しだけ見る見どころ(番号の集まり)。 */
function fly(flight, ground, { radius, hold }, glance = new Set()) {
  const { sights, seconds, line, land } = flight, map = plane(line[line.length >> 1][1]), way = resample(line.map(map.in), 0.5), last = sights.length - 1, final = sights.findLastIndex((s) => s.kind);
  const subjects = {}, stops = [];
  sights.forEach((s, i) => {
    if ((i === 0 || s.stay === undefined) && !glance.has(i)) return; // 出発も、余裕のあるときだけ見る
    const at = s.look ?? s.at, subject = `s${i}`;
    subjects[subject] = { name: subject, footprint: [[at[0] - 0.001, at[1] - 0.001], [at[0] + 0.001, at[1] - 0.001], [at[0], at[1] + 0.001]], look_at: at };
    stops.push({ subject, hold_s: glance.has(i) ? (i ? GLANCE.hold : GLANCE.start) : i === last ? s.stay + (s.stay >= 5 ? LONGER : 0) : hold(s, i === final), height_m: (s.height ?? GLANCE.height) * 1000, priority: i === last ? 9 : glance.has(i) ? 0 : 1,
      ...(s.kind ? { pass: rounding(way, 0.5, { at: map.in(s.at), kind: s.kind, r: s.r, land }).side === 1 ? 'left' : 'right', radius_m: s.r * 1000 * radius(s) } : {}) });
  });
  const beat = { purpose: 'fly', subject: stops[0].subject, framing: { height_m: sights[0].height * 1000, pitch_deg: flight.pitch }, motion: { type: 'follow', line: 'way', stops }, timing: { duration_s: seconds } };
  const { script, reports } = compileTour({ title: 'tobe', subjects, lines: { way: { name: 'way', path: line } }, beats: [beat] }, { viewport: { width: 1280, height: 720 }, world: { ground } });
  const shot = script.shots[0], step = shot.step_s, poses = shot.eyes.map(([lng, lat, alt, bearing, pitch]) => ({ lng, lat, alt, bearing, pitch })), eyes = poses.map((p) => [p.lng, p.lat]), alt = poses.map((p) => p.alt);
  for (let i = 1; i < poses.length; i++) poses[i].bearing = poses[i - 1].bearing + ((((poses[i].bearing - poses[i - 1].bearing + 180) % 360) + 360) % 360) - 180; // 北をまたいでも続くように
  const at = new Map(reports[0].stops.map((s) => [s.name, s])), cues = sights.map((s, i) => { const h = at.get(`s${i}`); return i === 0 ? { name: s.name, from: 0, to: s.stay ?? 1.2, start: true } : h && !glance.has(i) ? { name: s.name, from: h.from_s, to: h.to_s } : { name: s.name, from: 0, to: 0, pass: true }; });
  const under = eyes.map((e) => ground(...e) ?? 0);
  const span = Math.round(1 / step), top = soften(under.map((_, i) => [Math.max(...under.slice(Math.max(0, i - span), i + span + 1))]), 0.6 / step); // 写真の入れ替えに使う高さ。地面の凸凹をならして測る
  return { script, poses, cues, heights: alt.map((a, i) => Math.max(0.1, (a - top[i][0]) / 1000)), under, alt, eyes, step, kept: stops.length === at.size };
}

/** 通り過ぎるだけの所の名前は、見えている間に出す。続けて見えない所は、名前を出さず、unseen に入れる。sights は cues と同じ並び。 */
function honest(made, sights, high, size) {
  const unseen = new Set(), cues = made.cues.map((c, i) => {
    if (c.start) { const [a, b] = span(made, sights[0].at, high(sights[0].at), size); if (a > 0.3 || b < LEAVE) { unseen.add(0); return null; } return { ...c, to: Math.min(b, 2) }; }
    if (!c.pass) return c;
    const before = made.cues.slice(0, i).findLast((x) => !x.pass)?.to ?? 0, after = made.cues.slice(i + 1).find((x) => !x.pass)?.from ?? Infinity;
    const [a, b] = span(made, sights[i].at, high(sights[i].at), size, WIDE.has(sights[i].what) ? 18 : 9), from = Math.max(a, before), to = Math.min(b, after - 0.6);
    if (to - from < READ) { unseen.add(i); return null; }
    return { ...c, from: from + 0.6, to: Math.min(to, from + 3.5) };
  });
  return { ...made, cues: cues.filter(Boolean), unseen: [...unseen].map((i) => sights[i].name) };
}

/** size: 画面の [幅, 高さ]。見どころと目的地の足りない秒数の合計が、いちばん小さい渡し方にする。unseen: 見せられなかった所の名前。start: 出発した所も見せようとするか(見積もりでは省く)。 */
export function follow(flight, line, ground, { tilt = 0, size = [375, 812], start = true } = {}) {
  const { sights } = flight, high = (at) => ground(...at) ?? 0;
  if (same(flight)) { const made = { ...compile(flight, line, ground, { tilt }), way: 'same' }; return sights.some((s) => s.leg) ? { ...made, unseen: [] } : honest(made, sights, high, size); }
  const goal = sights.at(-1).look, judged = (made) => (made.kept ? 0 : 100) + sights.reduce((sum, s) => sum + (s.kind ? Math.max(0, ENOUGH[s.kind] - held(made, s.at, high(s.at), size)) : 0), 0) + 3 * Math.max(0, ARRIVE - faced(made, goal, high(goal), size));
  let best;
  for (const [i, w] of WAYS.entries()) {
    const made = fly(flight, ground, w), lack = judged(made);
    if (!best || lack < best.lack - 0.05) best = { ...made, lack, w, way: 'ABC'[i] };
    if (lack < 0.05) break;
  }
  // 通り過ぎるだけの所と、出発した所も、ほかを損なわずに見せられるなら、少しだけ見る。頼まれた見どころが先、出発は後。
  const shown = (m) => honest(m, sights, high, size), ways = [best.w, ...WAYS.filter((w) => w !== best.w)]; let out = shown(best), glance = new Set();
  for (const i of [...sights.keys()].slice(1, -1).filter((k) => sights[k].stay === undefined).concat(start ? 0 : [])) {
    if (!out.unseen.includes(sights[i].name)) continue;
    for (const w of i ? [best.w] : ways) {
      const more = new Set([...glance, i]), made = fly(flight, ground, w, more); if (judged(made) > best.lack + 0.05) continue;
      const next = shown({ ...best, ...made }); if (next.unseen.length < out.unseen.length) { glance = more; out = next; break; }
    }
  }
  return out;
}
