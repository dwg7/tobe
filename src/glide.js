// 滑空: 滑走路から上がる区間と、滑走路へ降りる区間。速さはいつも高さに比例するので、地面の流れ方がそろう(地図も画面も知らない)。
// low: 滑走の高さ km、top: 上がりきった高さ km、slope: 坂(高さ/道のり)、rate: 毎秒、高さの何倍進むか。
import { plane } from './line.js';

/** 滑走して、まっすぐの坂を上がる。roll: 浮くまでの km。 */
export function climb({ low, top, slope, rate, roll }) {
  const ground = roll / (rate * low), time = ground + Math.log(top / low) / (rate * slope);
  return { top, time, length: roll + (top - low) / slope, at: (f) => { const t = f * time; if (t < ground) return { u: rate * low * t, h: low }; const h = low * Math.exp(rate * slope * (t - ground)); return { u: roll + (h - low) / slope, h }; } };
}
/** まっすぐの坂を降りて接地し、stop 秒かけて遅くなる。after: 接地してから止まるまでの km。 */
export function descend({ low, top, slope, rate, stop }) {
  const down = Math.log(top / low) / (rate * slope), fall = (top - low) / slope, v = rate * low, END = 0.25, slide = (t) => v * (t - ((1 - END) * t * t) / (2 * stop)), after = slide(stop); // END: 終わりに残す速さ(最後は pace.js が止める)
  return { top, after, time: down + stop, length: fall + after, at: (f) => { const t = f * (down + stop); if (t > down) return { u: fall + slide(t - down), h: low }; const h = top * Math.exp(-rate * slope * t); return { u: (top - h) / slope, h }; } };
}
/** 滑走路の高さ m。端から端までは坂、その先は端の高さ。wide: その緯度での、東西の縮みの直し(map は道の真ん中の緯度で測っている)。 */
export function deck({ ends: [a, b], levels: [h0, h1] }, map) {
  const [p, q] = [map.in(a), map.in(b)], d = [q[0] - p[0], q[1] - p[1]], L2 = d[0] ** 2 + d[1] ** 2;
  return { wide: plane(a[1]).in([1, 0])[0] / map.in([1, 0])[0], level: ([x, y]) => h0 + (h1 - h0) * Math.min(1, Math.max(0, ((x - p[0]) * d[0] + (y - p[1]) * d[1]) / L2)) };
}
