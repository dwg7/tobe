// 計器: 方位のコンパスと、タイルの届き具合のタコメーター。どちらも地図に付ける部品を、好きな枠に置ける形で返す(旅も時刻も知らない)。
// タコメーターの部品は、数が変わるたびに絵を丸ごと作り直すので、針の CSS の動きが効かず飛ぶ。ここでは針を作り直さず、間引いた値へ CSS で回す。
import { NavigationControl } from 'maplibre-gl';
import { TileTachometerControl } from '../vendor/tile-tachometer/control.ts';
import { DEFAULT_RED_FROM, gaugeFraction, gaugeSvg } from '../vendor/tile-tachometer/gauge.ts';

const EVERY = 250, GLIDE = 700, PART = 0.35, NEAR = 0.01;   // 針を直す間隔と、回るのにかける時間(ミリ秒)、一度に近づく割合、着いたとみなす近さ(目盛り全体を1として)
/** 針の次の位置(0から1)。慣性があるように、目当てへ少しずつ近づく。 */
export const settle = (now, aim) => (Math.abs(aim - now) < NEAR ? aim : now + (aim - now) * PART);

class Tachometer extends TileTachometerControl {
  level = 0; timer = 0; warned = null;
  render() { if (this.root && !this.timer) this.timer = setTimeout(() => { this.timer = 0; this.step(); }, this.warned === null ? 0 : EVERY); }
  step() {
    if (!this.root) return; const d = this.status(), aim = gaugeFraction(d.waiting), warn = d.failed > 0;
    if (warn !== this.warned) { this.warned = warn; this.root.innerHTML = gaugeSvg({ waiting: 0, failed: d.failed }); this.needle = this.root.querySelector('.tt-needle'); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.needle.style.transition = `transform ${GLIDE}ms cubic-bezier(.3,.7,.3,1)`; }
    this.level = settle(this.level, aim); this.needle.style.transform = `rotate(${(-90 + 180 * this.level).toFixed(1)}deg)`; this.needle.classList.toggle('tt-needle-red', this.level >= gaugeFraction(DEFAULT_RED_FROM));
    if (this.root.title !== d.title) { this.root.title = d.title; this.root.setAttribute('aria-label', d.title); }
    if (this.level !== aim) this.render();
  }
  onRemove() { clearTimeout(this.timer); super.onRemove(); }
}

/** どちらも、枠に入れる要素を返す。 */
export const compass = (map) => new NavigationControl({ showZoom: false }).onAdd(map);
export const tachometer = (map) => Object.assign(new Tachometer({ theme: 'dark' }).onAdd(map), { role: 'img' });
