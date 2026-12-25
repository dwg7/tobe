// 色合わせ: 衛星画像(13以下)の色を、道のそばの空中写真(14)に寄せる量を決める(通信も画面も知らない)。
// 空中写真の明るさは、撮影ごとに数kmで変わるので、一つの式では合わない。飛行で使う写真どうしを同じ場所で見比べ、その差を、まわりへならして広げる。
const REACH = 3, SPREAD = 1.3, DOUBT = 0.12;                 // 縮尺13のタイルを1とする長さ。見比べた所から、これより遠くは元の色のまま
export const FROM = 12;                                     // これより粗い写真は、遠くにしか出ないので、合わせない

/** planned: 飛行で使う写真の名前('photo/14/x/y')の列。compare(衛星の名前, 空中写真の名前, 横, 縦): 色の差 [赤, 緑, 青] か null。横と縦は、衛星のどの四分の一か。 */
export function toner(planned, compare) {
  const has = new Set(planned), spots = new Map();
  for (const key of planned) {
    const [kind, z, x, y] = key.split('/'), up = `photo/13/${x >> 1}/${y >> 1}`; if (kind !== 'photo' || z !== '14' || !has.has(up) || spots.has(up)) continue;
    spots.set(up, { u: +x / 2 + 0.25, v: +y / 2 + 0.25, air: key, sat: up, x: x & 1, y: y & 1 });
  }
  const list = [...spots.values()], ask = (s) => (s.gap ??= compare(s.sat, s.air, s.x, s.y).then((g) => (s.done = g ?? false), () => (s.done = false)));
  const reach = (z, x, y) => { const n = 2 ** (13 - z); return list.filter((s) => s.u > x * n - REACH && s.u < (x + 1) * n + REACH && s.v > y * n - REACH && s.v < (y + 1) * n + REACH); };
  return {
    /** その衛星画像に要る、見比べる空中写真の名前。 */
    needs: (z, x, y) => reach(z, x, y).map((s) => s.air),
    /** タイルに足す色。{ n, add: n×n の点ごとの [赤, 緑, 青] } か null。wait: 写真が来るのを待つ長さ ms。間に合わない所は使わない。 */
    async of(z, x, y, wait = 1500) {
      const near = z < FROM ? [] : reach(z, x, y); if (!near.length) return null;
      await Promise.race([Promise.all(near.map(ask)), new Promise((r) => setTimeout(r, wait))]);
      const span = 2 ** (13 - z), n = 4 * span + 1, add = new Float32Array(3 * n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const u = x * span + (i * span) / (n - 1), v = y * span + (j * span) / (n - 1); let w = DOUBT; const s = [0, 0, 0];
        for (const p of near) { if (!p.done) continue; const d = Math.hypot(p.u - u, p.v - v); if (d >= REACH) continue; const g = Math.exp(-(d * d) / (2 * SPREAD * SPREAD)) * (1 - d / REACH); w += g; for (let c = 0; c < 3; c++) s[c] += g * p.done[c]; }
        for (let c = 0; c < 3; c++) add[3 * (j * n + i) + c] = s[c] / w;
      }
      return { n, add };
    },
  };
}
