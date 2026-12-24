// 演出: 一つの所を、回り込みながら近づいて見せる。「姫路城を回って/飛べ」のように、行き先が一つだけのとき。
// 渡り鳥のように、遠く高い所から渦を描いて下り、いつもその所を見ている。
import { plane } from './line.js';
const STYLE = { low: 1, normal: 1.8, high: 3.5 };
// 種類ごとの、終わりの高さ(km)と、回る半径(km)。山は、ふもとの広がりごと見る。城や塔のような小さな所は、ぐっと寄る(写真も細かいものに替わる。album.js)。
const SIZE = { mountain: [2.6, 7.5], lake: [2.4, 6], island: [1.8, 4.5], peninsula: [2.4, 7], region: [3, 8], sea: [3, 8], pref: [3, 9], town: [1.5, 3.4] };
const TURN = 290, FAR = 3.2, UP = 2.6;                      // 回る角度、始まりの遠さと高さ(終わりの何倍か)

export const around = ({ at, kind, style }) => {
  const [height, r] = (SIZE[kind] ?? [0.45, 1]).map((v) => v * (STYLE[style ?? 'low'] ?? 1)), map = plane(at[1]), c = map.in(at), n = 80;
  const line = Array.from({ length: n + 1 }, (_, i) => { const f = i / n, a = ((200 + TURN * f) * Math.PI) / 180, d = r * (1 + (FAR - 1) * (1 - f) ** 2); return map.out([c[0] + d * Math.sin(a), c[1] + d * Math.cos(a)]); });
  return { line, height, km: line.reduce((s, p, i) => { if (!i) return 0; const [a, b] = [map.in(line[i - 1]), map.in(p)]; return s + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0) };
};
/** 飛び方。compile.js が読む形。 */
export function circle(plan) {
  const [s] = plan.sights, { line, height, km } = around({ ...s, style: plan.style }), calm = Math.min(1, plan.seconds / 30), look = { name: s.name, at: s.at, look: s.at, swing: [0.1, 1e4] };
  return { seconds: plan.seconds, line, exaggeration: 1, pitch: 75, rho: 0.5, lean: 0, land: null, sights: [{ ...look, height: height * UP, stay: 1.5 * calm, along: 2 }, { ...look, height, stay: plan.seconds * 0.62, along: km }] };
}
