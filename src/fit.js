// 間に合うか: 頼まれた秒数で、景色が読める速さで飛べるかを見る。だめなら、何秒あれば飛べるかを答える。
import { direct } from './direct.js';
import { compile } from './compile.js';
const FLOW = 2, TOP = 45, FAR = 90;                          // 流れの速さと、高さ(km)の限り。列島の縦断のように、時間をかけても高く上がるほど遠い道だけ、FAR まで許す
const ok = (plan, top) => { try { const m = compile(direct(plan), plan.line, () => 0); return m.flow <= FLOW && Math.max(...m.heights) <= top; } catch { return false; } };
/** 飛べれば null。飛べなければ、飛べる秒数(180秒でもだめなら Infinity)。again(秒): その秒数の plan を作り直す。 */
export async function short(plan, again) {
  if (ok(plan, TOP)) return null;
  const top = ok(await again(180) ?? plan, TOP) ? TOP : FAR; if (ok(plan, top)) return null;
  for (let s = Math.ceil((plan.seconds + 1) / 5) * 5; s <= 180; s += 5) if (ok(await again(s) ?? plan, top)) return s;
  return Infinity;
}
