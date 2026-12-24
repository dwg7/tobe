// 現像: 写真タイルを、地図に渡す絵にする(Worker の中で動く)。
// 衛星画像(9から13)は青く、空中写真(14以上)は緑が濃い。衛星画像を空中写真の色に寄せて、継ぎ目を目立たなくする。
// 係数は、北海道の6か所で両方の平均の色を測って決めた。空中写真の真っ黒と真っ白な所(写真のない所)は、透明にして、下の衛星画像を見せる。
const paint = (d, sat) => {
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (sat) {
      const keep = Math.min(1, Math.max(0, (Math.min(r, g, b) - 130) / 70)), k = 1 - keep; // 雪と雲は、白いまま残す
      d[i] = keep * r + k * (0.75 * r + 0.34 * g + 8); d[i + 1] = keep * g + k * (0.93 * g + 10); d[i + 2] = keep * b + k * (0.66 * b + 10);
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
