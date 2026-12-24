// 間に合うか: 頼まれた秒数で、景色が読める速さで飛べるかを見る。だめなら、何秒あれば飛べるかを答える。
import { direct } from './direct.js';
import { compile } from './compile.js';
const FLOW = 2, TOP = 45;                                   // 流れの速さと、高さ(km)の限り
const ok = (plan) => { try { const m = compile(direct(plan), plan.line, () => 0); return m.flow <= FLOW && Math.max(...m.heights) <= TOP; } catch { return false; } };
/** 飛べれば null。飛べなければ、飛べる秒数(180秒でもだめなら Infinity)。again(秒): その秒数の plan を作り直す。 */
export async function short(plan, again) {
  if (ok(plan)) return null;
  for (let s = Math.ceil((plan.seconds + 1) / 5) * 5; s <= 180; s += 5) if (ok(await again(s))) return s;
  return Infinity;
}
