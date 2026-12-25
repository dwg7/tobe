// 早送りと巻き戻し: 画面の下端を横に引くと、その時刻へ動かす。作る人のための隠れた操作なので、説明は出さない(地図も旅も知らない)。
const GRIP = 44, START = 8;                                 // つかめる高さ px(端末の下の余白を除く)、引いたとみなす長さ px。それより短ければ、ふだんのタップのまま通す
/** rail: 下端の線。on: { hold() つかんだ, move(割合0〜1) 引いている, drop() 放した }。ok(): いま動かせるか。 */
export function scrub(rail, on, ok = () => true) {
  let from = null, held = false;
  const part = (x) => Math.min(1, Math.max(0, x / innerWidth)), end = (e) => { if (e.pointerId !== from?.id) return; if (held) { rail.classList.remove('held'); on.drop(); setTimeout(() => { held = false; }, 0); } from = null; };
  // 線そのものは細いので、画面全体で受けて、下端から始まった指だけを見る。端末の下の操作(ホームへ戻るなど)の幅は避ける。
  addEventListener('pointerdown', (e) => { const low = rail.getBoundingClientRect().bottom; held = false; from = e.isPrimary && ok() && e.clientY <= low && e.clientY > low - GRIP - parseFloat(getComputedStyle(rail).paddingBottom || 0) ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; }, true);
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== from?.id) return; const dx = Math.abs(e.clientX - from.x), dy = Math.abs(e.clientY - from.y);
    if (!held) { if (dy > START && dy > dx) { from = null; return; } if (dx < START) return; held = true; rail.classList.add('held'); on.hold(); }
    on.move(part(e.clientX));
  }, true);
  addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
  for (const type of ['selectstart', 'dragstart']) addEventListener(type, (e) => { if (from) e.preventDefault(); }, true); // 下の出典の文字を選んだり、つかんだりさせない
  addEventListener('click', (e) => { if (held) { e.stopPropagation(); e.preventDefault(); } }, true); // 引き終わりを、下にあるボタンのタップにしない
}
