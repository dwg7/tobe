// 見せきれるか: 頼まれた見どころが全部見える、いちばん短い秒数を探す。画面も通信も知らない。
import { direct } from './direct.js';
import { follow, same } from './follow.js';
const MOST = 120, NEARLY = 0.4;                             // 延ばすのは、この秒数まで。見どころの足りない秒数の合計が、これより小さければよい
const flat = () => 0;

/** この計画で見せられない見どころ(出発と到着のほか)の名前。 */
export function unseen(plan, size) {
  if (plan.circle) return [];
  const f = direct(plan); if (same(f) || f.sights.slice(1, -1).every((s) => s.stay !== undefined)) return [];
  return follow(f, plan.line, flat, { size, start: false }).unseen.filter((n) => n !== plan.sights[0].name);
}
/** 全部が見える秒数の計画。なければ null。again(秒): その秒数の計画を作り直す。 */
export async function longer(plan, again, size) {
  for (let s = 5 * Math.floor(plan.seconds / 5) + 5; s <= MOST; s += 5) {
    const p = await again(s); if (!p) continue;
    const f = direct(p); if (f.sights.slice(1, -1).some((x) => x.stay === undefined)) continue; // まだ、寄る時間がない
    const made = follow(f, p.line, flat, { size, start: false }); if (made.kept && made.lack < NEARLY && made.unseen.every((n) => n === p.sights[0].name)) return p;
  }
  return null;
}
