// 現像: 写真タイルを、地図に渡す絵にする(Worker の中で動く)。
// 衛星画像(9から13)は青く、空中写真(14以上)は緑が濃い。衛星画像を空中写真の色に寄せて、継ぎ目を目立たなくする。
// 森や海の係数は、北海道の6か所で両方の平均の色を測って決めた。空中写真の真っ黒と真っ白な所(写真のない所)は、透明にして、下の衛星画像を見せる。
// 街や畑の明るい所は、衛星画像では明るすぎる。本州、四国、九州、沖縄の18か所で測ると、空中写真ではどこも 140〜155 に収まるので、灰色に寄せて抑える。雪と雲だけは白いまま残す。
const part = (v, from, to) => Math.min(1, Math.max(0, (v - from) / (to - from))), mix = (a, b, t) => a + (b - a) * t;
const paint = (d, sat) => {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (sat) {
      const low = Math.min(r, g, b), snow = part(low, 205, 240), town = part(low, 75, 130), field = 1 - town, l = 0.3 * r + 0.6 * g + 0.1 * b, flat = 62 + 0.46 * l;
      d[i] = mix(field * (0.75 * r + 0.34 * g + 8) + town * (flat + 0.5 * (r - l) + 5), r, snow);
      d[i + 1] = mix(field * (0.93 * g + 10) + town * (flat + 0.5 * (g - l)), g, snow);
      d[i + 2] = mix(field * (0.66 * b + 10) + town * (flat + 0.5 * (b - l) - 4), b, snow);
    }
    else if (r + g + b < 24 || r + g + b > 759) d[i + 3] = 0;
  }
};
self.onmessage = async ({ data: { id, satellite, size, parts } }) => {
  try {
    const n = Math.sqrt(parts.length), c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true });
    await Promise.all(parts.map(async (p, i) => { if (p) { const im = await createImageBitmap(new Blob([p])); g.drawImage(im, ((i % n) * size) / n, (Math.floor(i / n) * size) / n, size / n, size / n); im.close(); } }));
    const im = g.getImageData(0, 0, size, size); paint(im.data, satellite); g.putImageData(im, 0, 0);
    const out = c.transferToImageBitmap(); self.postMessage({ id, out }, [out]);
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
