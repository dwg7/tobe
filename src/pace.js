// 緩急: 離れた見どころの間は高く速く、見どころでは低く遅く。
// 二つの場面を結ぶ最短の動き(van Wijk & Nuij 2003)を、海岸の道のりに沿って使う。画面の中の流れの速さが、いつもほぼ同じになる。
const WIDTH = 2;                                            // 見える幅 ≒ 高さの2倍

/** 高さ h0 から h1 へ、d km 先まで。rho が大きいほど、途中で高く上がる。 */
function leap(h0, h1, d, rho) {
  const w0 = h0 * WIDTH, w1 = h1 * WIDTH, r2 = rho * rho;
  const b = (w, sign) => (w1 * w1 - w0 * w0 + sign * r2 * r2 * d * d) / (2 * w * r2 * d), r = (x) => Math.log(-x + Math.sqrt(x * x + 1));
  const ra = r(b(w0, 1)), rb = r(b(w1, -1));
  return { cost: (rb - ra) / rho, at: (s) => ({ u: (w0 / r2) * (Math.cosh(ra) * Math.tanh(rho * s + ra) - Math.sinh(ra)), h: (w0 * Math.cosh(ra)) / Math.cosh(rho * s + ra) / WIDTH }) };
}

/** 低く保つ区間 [{ u0, u1, h, slow }] を順に結び、seconds 秒に収める。slow: その区間だけ何倍ゆっくりか。 */
export function pace(lows, seconds, { rho, ease = 1.5 }) {
  const parts = [];
  lows.forEach((l, i) => {
    if (i) { const p = lows[i - 1], g = leap(p.h, l.h, l.u0 - p.u1, rho); parts.push({ cost: g.cost, at: (s) => { const q = g.at(s); return { u: p.u1 + q.u, h: q.h }; } }); }
    const cost = ((rho * (l.u1 - l.u0)) / (l.h * WIDTH)) * (l.slow ?? 1);
    if (cost > 0) parts.push({ cost, low: i, at: (s) => ({ u: l.u0 + ((l.u1 - l.u0) * s) / cost, h: l.h }) });
  });
  const total = parts.reduce((a, p) => a + p.cost, 0), flow = total / (seconds - ease); // 出だしと終わりは、ease 秒かけて動き出し、止まる
  const passed = (t) => { const e = ease; const up = (x) => (x < e ? (x * x) / (2 * e) : x - e / 2); return t < seconds / 2 ? up(t) : seconds - e - up(seconds - t); };
  const at = (t) => { let s = passed(Math.min(seconds, Math.max(0, t))) * flow; for (const p of parts) { if (s <= p.cost || p === parts.at(-1)) return p.at(Math.min(s, p.cost)); s -= p.cost; } };
  const when = (u) => { let a = 0, b = seconds; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (at(m).u < u) a = m; else b = m; } return a; };
  return { at, when, flow };
}
