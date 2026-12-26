// 演出: 何を見せるか(plan)から、どう飛ぶか(flight)を決める。目で決めた数字は、すべてここにある。
// plan: { seconds, style: 'low'|'normal'|'high', line: [[経度, 緯度], …], land: 'left'|'right'|null,
//         sights: [{ name, at, kind, act: 'auto'|'pass'|'orbit'|'along', look? }] }  sights は道のりの順。先頭が出発、末尾が到着。
// flight: compile.js が読む形。
import { plane, resample, nearest } from './line.js';
import { peak, flow } from './pace.js';
import { circle } from './circle.js';
import { climb, descend } from './glide.js';

const STYLE = { low: 1, normal: 1.8, high: 3.5 };           // 高さの倍率
// 見どころの種類ごとの、高さ(km)、使う秒数、回り方。 rank が小さいものほど、時間が足りないときも残す。
const KINDS = {
  cape: { height: 1.7, stay: 4.8, turn: 'cape', rank: 1 }, peninsula: { height: 1.7, stay: 4.8, turn: 'cape', rank: 2 },
  town: { height: 1.3, stay: 5.8, turn: 'town', rank: 1 }, mountain: { height: 2.2, stay: 4.5, round: 3.6, turn: 'town', rank: 1 }, island: { height: 1.9, stay: 4.5, turn: 'town', rank: 2 },
  lake: { height: 2.4, stay: 4.5, turn: 'town', rank: 2 },
};
const ALONG = { height: 1.3, stay: 3, along: 5, rank: 1 };    // 鉄道の途中の町など、回らずに線の上のまま、低くゆっくり通る所。along は、その間に進む km
const BEFORE = 3.2;                                         // その町の、何 km 手前で低くなるか。真上ではなく、前に見ながら近づく
const ROUND = 2.8;                                          // 回る半径は、高さの何倍か
const SHARE = 0.4, LEAST = 3;                               // 見どころに使う時間は、全体のこの割合まで。一つに3秒取れないなら、数を減らす
// 到着: 目的地の、どれだけ手前(km)、どの高さ(km)で終わるか。終わりの stay 秒は、along km だけゆっくり迫る。大きな所は、全体が見える所から。
const GOAL = { town: { d: 1.9, height: 0.72 }, village: { d: 1.9, height: 0.72 }, cape: { d: 2.4, height: 1 }, peninsula: { d: 4, height: 1.8 }, island: { d: 5, height: 1.8 }, mountain: { d: 8, height: 1.8 }, lake: { d: 5, height: 1.8 } };
const SMALL = { d: 1.15, height: 0.45 };                     // 駅、城、塔など、一つの建物
const SLOW = [5, 3.9], CREEP = 3.4, SEEN = 5;                       // 迫る秒数(忙しい道では短いほう)、その間に進む km(高さの何倍か)、何秒前から目的地を見るか
const FLOW = 1.35, RUSH = 1.95, TOP = 30, HIGH = 40;                                // 移動の流れの速さの目安と、これを超えたら見どころを減らす速さと、高さの上限 km

// 滑走路(km、秒)。low: 滑走の目の高さ。rate: 毎秒、高さの何倍進むか。roll: 浮くまでの滑走。touch: 滑走路の端から接地まで。stop: 接地してから止まるまでの秒数。
// top は、まっすぐ上がりきる(降り始める)高さ。勾配は、計画が取った、まっすぐの長さ(runway.straight)から決まる。
const AIR = { low: 0.05, rate: 2.6, roll: 0.35, touch: 0.35, stop: 3, top: 3 };
/** 滑走路から飛び立つ区間と、降りて止まる区間。 */
function legs({ sights, line, seconds }) {
  const [a, b] = [sights[0].runway, sights.at(-1).runway], rate = AIR.rate * Math.max(1, Math.min(1.35, 45 / seconds)), top = (s, d) => Math.min(AIR.top, d * s);
  return {
    up: a && climb({ ...AIR, rate, top: top(0.15, a.straight), slope: 0.15 }),
    down: b && descend({ ...AIR, rate, top: top(0.115, b.straight), slope: 0.115 }),
    cut: b && Math.max(0, b.km - AIR.touch - descend({ ...AIR, rate, top: 1, slope: 1 }).after), // 滑走路の先の端から、止まる所までの km
  };
}

/** 出発が街の中なら、少し離れた所から始めて、街を見て飛び出す。海岸の道では沖から、それ以外では手前から。もう離れていれば undefined。 */
function offing({ line, land, sights }) {
  const map = plane(line[0][1]), way = resample(line.map(map.in), 0.5), km = (way.length - 1) / 2, at = map.in(sights[0].at), d = Math.min(8, Math.max(3, km / 40));
  if (Math.hypot(way[0][0] - at[0], way[0][1] - at[1]) > d * 0.7) return undefined;
  const to = way[Math.min(way.length - 1, Math.round(4 * d))], L = Math.hypot(to[0] - at[0], to[1] - at[1]) || 1, f = [(to[0] - at[0]) / L, (to[1] - at[1]) / L];
  const sea = land === 'left' ? [f[1], -f[0]] : land === 'right' ? [-f[1], f[0]] : null, [back, off] = sea ? [0.85, 0.53] : [1, 0];
  return map.out([0, 1].map((i) => at[i] + d * (off * (sea?.[i] ?? 0) - back * f[i])));
}

/** 到着: 目的地の手前で止まって、それを見て終わる。真上まで行くと、目的地は画面の下へ外れてしまう。 */
function arrive({ line, land, sights, rail }) {
  const s = sights.at(-1), to = { ...(s.small ? SMALL : GOAL[s.kind] ?? GOAL.town) }; if (line.length < 2) return undefined;
  const map = plane(s.at[1]), at = map.in(s.at), way = resample(line.map(map.in), 0.5), km = (way.length - 1) / 2; if (km < 3 * to.d) return undefined;
  if (rail) { const n = Math.ceil(2 * to.d) + 1, p = way.at(-n), q = way.at(-n + 1), f = (n - 1) / 2 - to.d; return { ...to, line: way.slice(0, -n).map(map.out), end: map.out([0, 1].map((j) => p[j] + 2 * f * (q[j] - p[j]))) }; } // 線路の上のまま、駅の手前で止まる
  let i = way.length - 1; while (i > 0 && Math.hypot(way[i][0] - at[0], way[i][1] - at[1]) < Math.max(4, to.d)) i--;
  const L = Math.hypot(way[i][0] - at[0], way[i][1] - at[1]), b = [(way[i][0] - at[0]) / L, (way[i][1] - at[1]) / L]; // 目的地から見た、来た方
  const sea = land === 'left' ? [-b[1], b[0]] : land === 'right' ? [b[1], -b[0]] : null, [back, off] = sea ? [0.8, 0.6] : [1, 0];
  return { ...to, line: way.slice(0, Math.max(1, i - Math.round(2 * to.d))).map(map.out), end: map.out([0, 1].map((j) => at[j] + to.d * (back * b[j] + off * (sea?.[j] ?? 0)))) };
}

/** 線の終わりを、km だけ縮める。 */
function shorten(line, km) {
  const map = plane(line.at(-1)[1]), p = line.map(map.in); let left = km;
  while (p.length > 2) { const [a, b] = [p.at(-2), p.at(-1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > left) { p[p.length - 1] = [0, 1].map((i) => b[i] + ((a[i] - b[i]) * left) / d); break; } left -= d; p.pop(); }
  return p.map(map.out);
}

export function direct(plan) {
  if (plan.circle) return circle(plan);
  const { seconds, land = null, sights } = plan, { up, down, cut } = legs(plan), start = up ? undefined : offing(plan), stop = down ? undefined : arrive(plan), body = stop ? [...stop.line, stop.end] : down ? shorten(plan.line, cut) : plan.line, line = start ? [start, ...body] : body, k = STYLE[plan.style ?? 'low'] ?? 1;
  const map = plane(line[line.length >> 1][1]), way = resample(line.map(map.in), 0.5), where = sights.map((s, i) => (i === 0 ? 0 : i === sights.length - 1 ? (way.length - 1) / 2 : nearest(way, map.in(s.at)) / 2));
  const calm = Math.min(1, seconds / 40);
  const ends = sights.map((s, i) => (i === 0 && up ? { leg: up, height: AIR.low, stay: up.time, runway: s.runway } : i === sights.length - 1 && down ? { leg: down, height: AIR.low, stay: down.time, runway: s.runway } : i === 0 ? { height: 1.3 * k, stay: 1.2 * calm, along: 6 * calm } : i === sights.length - 1 ? stop ? { height: stop.height * k, stay: SLOW[0] * calm, along: CREEP * stop.height * k } : { height: 1.8 * k, stay: 1.5 * calm, along: 4 * calm } : null));

  // 回る見どころを選ぶ。大事なものから順に、時間があり、隣の円と重ならないものだけ。
  const wish = sights.map((s, i) => { const d = s.act === 'along' ? ALONG : KINDS[s.kind] ?? (s.act === 'orbit' ? KINDS.town : null); return ends[i] || s.act === 'pass' || !d ? null : { ...d, i, r: d.along ? d.along / 2 : (d.round ?? ROUND) * d.height * k, rank: s.act === 'orbit' ? 0 : d.rank }; }).filter(Boolean).sort((a, b) => a.rank - b.rank || a.i - b.i);
  const chosen = [], time = SHARE * seconds;
  for (const w of wish) {
    const clear = where[w.i] > 2.5 * w.r && where.at(-1) - where[w.i] > 2.2 * w.r && chosen.every((c) => Math.abs(where[c.i] - where[w.i]) > 2.5 * (c.r + w.r));
    if (clear && time / (chosen.length + 1) >= LEAST) chosen.push(w);
  }
  // 見どころを回り、間を飛ぶ。間が速くなりすぎるなら、大事でないもの、同じなら隣と近いものから、回らずに通り過ぎる。
  const room = (c) => Math.min(...chosen.filter((o) => o !== c).map((o) => Math.abs(where[o.i] - where[c.i])));
  const last = ends.at(-1), crowded = () => [...chosen].sort((a, b) => b.rank - a.rank || room(a) - room(b))[0];
  let out, rho, again = false;
  for (;; again || chosen.splice(chosen.indexOf(crowded()), 1)) {
    const stay = Math.min(1, time / chosen.reduce((a, w) => a + w.stay, 1e-9));
    out = sights.map((s, i) => {
      const w = chosen.find((c) => c.i === i), base = { name: s.name, at: s.at, what: s.kind };
      if (ends[i]?.leg) return { ...base, ...ends[i] };
      if (ends[i]) return { ...base, ...ends[i], ...(stop && i === sights.length - 1 ? { look: s.at, swing: [SEEN * calm, 0] } : i === 0 ? { look: s.at, swing: [0.1, 1.8] } : {}) };
      return w ? { ...base, ...(w.along ? { along: w.along, ...(s.look ? { look: s.look } : { look: s.at, short: BEFORE, swing: [3, 0.5] }) } : { kind: w.turn, r: w.r }), height: w.height * k, stay: w.stay * stay } : base;
    });
    // 途中でどれだけ高く上がるか。流れが速すぎない、いちばん低い飛び方を選ぶ。
    const stops = out.map((s, i) => ({ u: where[i] + (s.leg ? (i ? -s.leg.length : s.leg.length) : 0), h: s.leg?.top ?? s.height, stay: s.stay })).filter((s) => s.stay !== undefined);
    rho = 0.5; while (rho < 1.6 && flow(stops, seconds, rho) > FLOW && peak(stops, rho + 0.02) < TOP) rho += 0.02;
    while (rho > 0.16 && peak(stops, rho) > HIGH && flow(stops, seconds, rho - 0.02) < FLOW + 0.2) rho -= 0.02; // 見どころの間がとても遠いときも、宇宙までは上がらない
    if (!chosen.length || (flow(stops, seconds, rho) < RUSH && peak(stops, rho) < HIGH + 4)) break;
    if (stop && last.stay > SLOW[1] * calm) { last.stay = SLOW[1] * calm; again = true; } else again = false;
  }
  return { seconds, line, exaggeration: 1, pitch: 75, level: 82, rho, lean: land === 'left' ? -12 : land === 'right' ? 12 : 0, land, sights: out };
}
