// 線: 緯度経度の折れ線を、なめらかさを選べる線にする。高く飛ぶほど大きくならした線を使う(地図も時刻も知らない)。
export const KM = 111.13;                                   // 緯度1度の km
export const plane = (lat0) => { const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180); return { in: ([lng, lat]) => [lng * kx, lat * KM], out: ([x, y]) => [x / kx, y / KM] }; };
const mix = (a, b, f) => a + (b - a) * f;
const gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** 等間隔(step km)に打ち直す。 */
export function resample(p, step) {
  const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + gap(p[i - 1], p[i]));
  const L = s.at(-1), n = Math.max(2, Math.round(L / step)), out = [];
  for (let k = 0, i = 1; k <= n; k++) { const d = (L * k) / n; while (i < p.length - 1 && s[i] < d) i++; const f = (d - s[i - 1]) / (s[i] - s[i - 1] || 1); out.push([mix(p[i - 1][0], p[i][0], f), mix(p[i - 1][1], p[i][1], f)]); }
  return out;
}

/** ガウスでならす。両端は点対称に延ばすので動かない。 */
export function soften(p, sigma) {
  if (sigma < 0.3) return p;
  const half = Math.ceil(3 * sigma), n = p.length - 1, dim = p[0].length;
  const at = (i, d) => (i < 0 ? 2 * p[0][d] - p[Math.min(n, -i)][d] : i > n ? 2 * p[n][d] - p[Math.max(0, 2 * n - i)][d] : p[i][d]);
  const w = Array.from({ length: half + 1 }, (_, k) => Math.exp(-0.5 * (k / sigma) ** 2)), W = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0);
  return p.map((_, i) => Array.from({ length: dim }, (_, d) => { let v = w[0] * at(i, d); for (let k = 1; k <= half; k++) v += w[k] * (at(i - k, d) + at(i + k, d)); return v / W; }));
}

export const nearest = (p, q) => p.reduce((b, a, i) => (gap(a, q) < gap(p[b], q) ? i : b), 0);

/** 見どころの周りを回る円弧を、線に差し込む。r: km、from と to: 見どころから見た方位(度、時計回り)。clear: 抜けた後、線に戻るまでの km。 */
export function detour(p, { at, r, from, to, clear = r }) {
  const pt = (deg) => [at[0] + r * Math.sin((deg * Math.PI) / 180), at[1] + r * Math.cos((deg * Math.PI) / 180)];
  const arc = Array.from({ length: 25 }, (_, i) => pt(from + ((to - from) * i) / 24));
  let a = nearest(p, arc[0]), b = nearest(p, arc.at(-1));
  while (a > 0 && gap(p[a], arc[0]) < r) a--;                // 円に入る前と出た後に、曲がる余地を残す
  while (b < p.length - 1 && gap(p[b], arc.at(-1)) < clear) b++;
  return [...p.slice(0, a), ...arc, ...p.slice(b + 1)];
}

/** 線を、ならし方 sigma(km) と道のり u(km) で引けるようにする。範囲の外はまっすぐ延ばす。 */
export function scales(p, step, levels = [1, 2, 4, 8, 16]) {
  const q = levels.map((s) => soften(p, s / step)), n = p.length - 1;
  const on = (l, u) => {
    const f = u / step, i = Math.min(n - 1, Math.max(0, Math.floor(f))), k = f - i;
    return [mix(q[l][i][0], q[l][i + 1][0], k), mix(q[l][i][1], q[l][i + 1][1], k)];
  };
  return {
    length: n * step,
    at(u, sigma) {
      const f = Math.min(levels.length - 1, Math.max(0, Math.log2(sigma / levels[0]))), l = Math.min(levels.length - 2, Math.floor(f)), a = on(l, u), b = on(l + 1, u);
      return [mix(a[0], b[0], f - l), mix(a[1], b[1], f - l)];
    },
  };
}
