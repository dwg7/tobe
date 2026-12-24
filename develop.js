// 現像: 写真タイルを、地図に渡す絵にする(Worker の中で動く)。
// 衛星画像(9から13)は青く、空中写真(14以上)は緑が濃い。衛星画像を空中写真の色に寄せて、継ぎ目を目立たなくする。
// 係数は、北海道の6か所で両方の平均の色を測って決めた。真っ黒な所(写真のない海)は、透明にする。
const paint = (d, z) => {
  const sat = z <= 13;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (sat) { d[i] = 1.05 * r + 0.42 * g; d[i + 1] = 1.08 * g + 4; d[i + 2] = 0.84 * b; }
    else if (r + g + b < 12) d[i + 3] = 0;
  }
};
self.onmessage = async ({ data: { id, z, parts } }) => {
  try {
    const n = Math.sqrt(parts.length), c = new OffscreenCanvas(256, 256), g = c.getContext('2d', { willReadFrequently: true });
    await Promise.all(parts.map(async (p, i) => { if (p) { const im = await createImageBitmap(new Blob([p])); g.drawImage(im, ((i % n) * 256) / n, (Math.floor(i / n) * 256) / n, 256 / n, 256 / n); im.close(); } }));
    const im = g.getImageData(0, 0, 256, 256); paint(im.data, z); g.putImageData(im, 0, 0);
    const out = c.transferToImageBitmap(); self.postMessage({ id, out }, [out]);
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
