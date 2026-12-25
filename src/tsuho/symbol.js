// 天気記号: 日本式の記号を描く(原稿の形も地図も知らない)。丸の中が天気、矢の向きが風の吹いて来る方、羽の数が風力。wind.grow: 矢がどこまで伸びたか(0から1)。
const TAU = 2 * Math.PI;
const KNOWN = /^(快晴|晴れ?|くもり|雨|雪|霧|天気不明|不明)$/;
/** 描ける天気なら true。知らない天気は、推測で描かない。にわか雨などは、右下に小さく「ニ」を添える。 */
const split = (sky) => { const m = /^(にわか)?(.+)$/.exec(sky || '不明'); return { base: m[2], sudden: !!m[1] }; };
export const drawable = (sky) => KNOWN.test(split(sky).base);

/** g: 2D の描画先。(x, y): 丸の中心。r: 丸の半径。ink: 線の色。paper: 丸の地の色。north: 北を、画面の上から右へ何度の向きに描くか。 */
export function symbol(g, x, y, r, { sky, wind }, ink = '#fff', paper = '#0d2f52', north = 0) {
  const { base, sudden } = split(sky);
  g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = ink; g.lineWidth = Math.max(1, r * 0.17); g.lineCap = 'round'; g.lineJoin = 'round';
  if (wind) {
    const a = ((wind.from + north) * Math.PI) / 180, u = [Math.sin(a), -Math.cos(a)], v = [-u[1], u[0]], far = r + 3 * r * (wind.grow ?? 1), step = r * 0.52;
    g.beginPath(); g.moveTo(u[0] * r, u[1] * r); g.lineTo(u[0] * far, u[1] * far);
    for (let i = 0; i < wind.force; i++) { const side = i < 6 ? 1 : -1, d = far - (i % 6) * step; g.moveTo(u[0] * d, u[1] * d); g.lineTo(u[0] * (d + r * 0.45) + v[0] * side * r * 1.25, u[1] * (d + r * 0.45) + v[1] * side * r * 1.25); }
    g.stroke();
  }
    const ring = (k, fill) => { g.beginPath(); g.arc(0, 0, r * k, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } };
  ring(1, sky && base === '雨' ? ink : paper); g.stroke(); g.fillStyle = ink; if (!sky) return void g.restore(); // 天気をまだ読んでいなければ、丸は空けておく
  const line = (...p) => { g.beginPath(); for (const [a, b, c, d] of p) { g.moveTo(a * r, b * r); g.lineTo(c * r, d * r); } g.stroke(); };
  if (/^晴/.test(base)) line([0, -1, 0, 1]);
  else if (base === 'くもり') { ring(0.55); g.stroke(); }
  else if (base === '雪') line([0, -1, 0, 1], [-0.87, -0.5, 0.87, 0.5], [-0.87, 0.5, 0.87, -0.5]);
  else if (base === '霧') ring(0.35, ink);
  else if (/不明$/.test(base)) line([-0.7, -0.7, 0.7, 0.7], [-0.7, 0.7, 0.7, -0.7]);
  if (sudden) { g.font = `700 ${r * 1.1}px "Hiragino Sans","Noto Sans JP",sans-serif`; g.fillText('ニ', r * 0.9, r * 1.4); }
  g.restore();
}
