// 回り方: 見どころの種類と、線の向きから、周りを回る円弧を決める。位置は平面の km。
import { nearest } from './line.js';
const PASS = 0.68;                                          // 岬の円弧を、全部のうちどこまで回るか
const DEG = Math.PI / 180, turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const heading = (p, i, j) => Math.atan2(p[j][0] - p[i][0], p[j][1] - p[i][1]) / DEG;

/**
 * cape: 岬。突端の外側(海)を回る。来た向きと去る向きに、円がなめらかに接する。
 * town: 街。陸の側へ回り込み、街の向こうに海を見る。
 * 返り値の from と to は、見どころから見た方位(度)。side は、見どころが見える側(左 -1、右 1)。
 */
export function rounding(p, step, { at, kind, r, land }) {
  const i = nearest(p, at), n = p.length - 1, far = Math.round((3 * r) / step), gap = Math.round((1.2 * r) / step), k = (x) => Math.min(n, Math.max(0, x));
  const come = heading(p, k(i - far), k(i - gap)), go = come + turn(heading(p, k(i + gap), k(i + far)) - come);
  if (kind === 'town') { const s = land === 'right' ? -1 : 1, mid = (come + go) / 2 - 90 * s; return { at, r, from: mid - 48 * s, to: mid + 14 * s, clear: 2.8 * r, side: s }; }
  const side = go < come ? -1 : 1;                          // 左へ曲がる岬は、左に見て回る
  // 円に沿って最後まで見続けると、去る向きから離れすぎて、後で慌てて振り向くことになる。突端を過ぎた所で円を離れる。
  const from = come - side * 90; return { at, r, from, to: from + PASS * (go - come), clear: 1.8 * r, side };
}
