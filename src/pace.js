// 緩急: 離れた見どころの間は高く速く、見どころでは低く遅く。
// 二つの場面を結ぶ最短の動き(van Wijk & Nuij 2003)を、海岸の道のりに沿って使う。画面の中の流れの速さが、いつもほぼ同じになる。
const WIDTH = 2;                                            // 見える幅 ≒ 高さの2倍

/** 高さ h0 から h1 へ、d km 先まで。rho が大きいほど、途中で高く上がる。 */
function leap(h0, h1, d, rho) {
  const w0 = h0 * WIDTH, w1 = h1 * WIDTH, r2 = rho * rho;
  const b = (w, sign) => (w1 * w1 - w0 * w0 + sign * r2 * r2 * d * d) / (2 * w * r2 * d), r = (x) => Math.log(-x + Math.sqrt(x * x + 1));
  const ra = r(b(w0, 1)), rb = r(b(w1, -1));
  return { cost: Math.max(1e-6, (rb - ra) / rho), at: (s) => ({ u: (w0 / r2) * (Math.cosh(ra) * Math.tanh(rho * s + ra) - Math.sinh(ra)), h: (w0 * Math.cosh(ra)) / Math.cosh(rho * s + ra) / WIDTH }) };
}

/** 場面 [{ u, h, stay }] の間の移動が、いちばん高く上がる所(km)と、流れの速さ。飛び方を選ぶときに使う。 */
const leaps = (stops, rho) => stops.slice(1).map((b, i) => ({ d: Math.max(0.1, b.u - stops[i].u), ...leap(stops[i].h, b.h, Math.max(0.1, b.u - stops[i].u), rho) }));
export const peak = (stops, rho) => Math.max(...leaps(stops, rho).flatMap((l) => Array.from({ length: 21 }, (_, i) => l.at((l.cost * i) / 20).h)));
export const flow = (stops, seconds, rho) => { const left = seconds - 1.5 - stops.reduce((a, s) => a + s.stay, 0); return left > 0 ? leaps(stops, rho).reduce((a, l) => a + l.cost, 0) / left : Infinity; };

/**
 * 低く保つ区間 [{ u0, u1, h, stay }] を順に結び、seconds 秒に収める。
 * 見どころには stay 秒を先に渡し、残りの秒を、間の移動へ流れの速さが同じになるように分ける。
 */
export function pace(lows, seconds, { rho, ease = 1.5 }) {
  const parts = [];
  lows.forEach((l, i) => {
    if (i) { const p = lows[i - 1], g = leap(p.h, l.h, Math.max(0.1, l.u0 - p.u1), rho); parts.push({ cost: g.cost, at: (f) => { const q = g.at(f * g.cost); return { u: p.u1 + q.u, h: q.h }; } }); }
    if (l.stay) parts.push({ low: i, time: l.stay, at: l.leg ? (f) => { const q = l.leg.at(f); return { u: l.u0 + q.u, h: q.h }; } : (f) => ({ u: l.u0 + (l.u1 - l.u0) * f, h: l.h }) }); // leg: 高さの変わる区間(glide.js)
  });
  const stays = lows.reduce((a, l) => a + (l.stay ?? 0), 0), cost = parts.reduce((a, p) => a + (p.cost ?? 0), 0);
  const flow = cost / (seconds - ease - stays);              // 出だしと終わりは、ease 秒かけて動き出し、止まる
  if (!(flow > 0)) throw new Error('stay');
  for (const p of parts) p.time ??= p.cost / flow;
  const passed = (t) => { const up = (x) => (x < ease ? (x * x) / (2 * ease) : x - ease / 2); return t < seconds / 2 ? up(t) : seconds - ease - up(seconds - t); };
  const at = (t) => { let s = passed(Math.min(seconds, Math.max(0, t))); for (const p of parts) { if (s <= p.time || p === parts.at(-1)) return p.at(Math.min(1, s / p.time)); s -= p.time; } };
  const when = (u) => { let a = 0, b = seconds; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (at(m).u < u) a = m; else b = m; } return a; };
  return { at, when, flow };
}
