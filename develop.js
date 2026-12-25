// 現像: 写真タイルを、地図に渡す絵にする(Worker の中で動く)。
// 衛星画像(9から13)は青く、空中写真(14以上)は緑が濃い。衛星画像を空中写真の色に寄せて、継ぎ目を目立たなくする。
// 森や海の係数は、北海道の6か所で両方の平均の色を測って決めた。空中写真の真っ黒と真っ白な所(写真のない所)は、透明にして、下の衛星画像を見せる。
// 街や畑の明るい所は、衛星画像では明るすぎる。本州、四国、九州、沖縄の18か所で測ると、空中写真ではどこも 140〜155 に収まるので、灰色に寄せて抑える。雪と雲だけは白いまま残す。
// 都心の明るい屋根は、1点だけ見ると雪と同じ白さなので、まわり(縦横8つに分けた広さ。13なら約500m)の平均も白いときだけ、雪とみなす。ビルの影も、まわりが暗いときだけ海とみなす。
const part = (v, from, to) => Math.min(1, Math.max(0, (v - from) / (to - from))), mix = (a, b, t) => a + (b - a) * t;
const CELLS = 8;
/** 一辺 n の絵を CELLS ますに分けた、暗い色の平均。返り値は、点(x, y)のまわりの平均を、ますの間をならして答える関数。 */
const around = (d, n) => {
  const cell = n / CELLS, sum = new Float32Array(CELLS * CELLS), at = (x, y) => sum[Math.min(CELLS - 1, Math.max(0, y)) * CELLS + Math.min(CELLS - 1, Math.max(0, x))];
  for (let i = 0, k = 0; i < d.length; i += 4, k++) sum[Math.floor(Math.floor(k / n) / cell) * CELLS + Math.floor((k % n) / cell)] += Math.min(d[i], d[i + 1], d[i + 2]) / (cell * cell);
  const near = (x, y) => { const u = x / cell - 0.5, v = y / cell - 0.5, a = Math.floor(u), b = Math.floor(v); return mix(mix(at(a, b), at(a + 1, b), u - a), mix(at(a, b + 1), at(a + 1, b + 1), u - a), v - b); };
  return Object.assign(near, { mean: sum.reduce((a, b) => a + b) / sum.length });
};
/** 海の濃さ(0から1)。衛星画像の海は、森より青い。 */
const sea = (r, g, b) => part(b - g, 4, 14) * (1 - part(r, 50, 80));
/** city: まわりを見て、屋根と雪を見分けるか(北海道と気象通報では使わない)。tone: 足す色。{ n, add: n×n の点ごとの [赤, 緑, 青] }。海と雪には足さない。 */
const paint = (d, sat, n, tone, city) => {
  const near = sat && city && around(d, n), more = [0, 0, 0];
  const white = near ? 175 + 40 * part(near.mean, 110, 145) : 0; // 雪とみなす、まわりの白さ。タイル全体が明るい所(大阪など)は街なので、ほぼ真っ白な広い面だけを雪とみなす
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (sat) {
      const k = i / 4, about = city ? near(k % n, Math.floor(k / n)) : 255;
      const low = Math.min(r, g, b), snow = low > 205 ? part(low, 205, 240) * part(about, white, white + 30) : 0, town = part(low, 75, 130), field = 1 - town, l = 0.3 * r + 0.6 * g + 0.1 * b, flat = 62 + 0.46 * l;
      d[i] = mix(field * (0.75 * r + 0.34 * g + 8) + town * (flat + 0.5 * (r - l) + 5), r, snow);
      d[i + 1] = mix(field * (0.93 * g + 10) + town * (flat + 0.5 * (g - l)), g, snow);
      d[i + 2] = mix(field * (0.66 * b + 10) + town * (flat + 0.5 * (b - l) - 4), b, snow);
      if (tone) {
        const m = tone.n - 1, u = ((k % n) / n) * m, v = (Math.floor(k / n) / n) * m, x = Math.floor(u), y = Math.floor(v), at = 3 * (y * tone.n + x), down = 3 * tone.n, keep = (1 - snow) * (1 - sea(r, g, b) * (1 - part(about, 30, 60)));
        for (let c = 0; c < 3; c++) { more[c] = mix(mix(tone.add[at + c], tone.add[at + 3 + c], u - x), mix(tone.add[at + down + c], tone.add[at + down + 3 + c], u - x), v - y); d[i + c] += keep * more[c] * (more[c] < 0 ? part(d[i + c], 0, 120) : 1); } // 暗い所(川や影)は、暗くしすぎない
        const shade = part(b - r, 15, 40) * part(b - g, 0, 10) * part(about, 60, 90) * (1 - part(l, 60, 100)), grey = 0.3 * d[i] + 0.6 * d[i + 1] + 0.1 * d[i + 2]; for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], grey, 0.8 * shade); // 街の中のビルの影は、青みを抜く(川は緑が勝つので、そのまま)
      }
    }
    else if (r + g + b < 24 || r + g + b > 759) d[i + 3] = 0;
  }
};
const pixels = async (bytes, size) => { const g = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true }), im = await createImageBitmap(new Blob([bytes])); g.drawImage(im, 0, 0, size, size); im.close(); return g.getImageData(0, 0, size, size).data; };
/** 同じ場所の、現像した衛星画像と空中写真の、平均の色の差。陸が少なければ null。 */
const compare = async ([low, high], [qx, qy]) => {
  const raw = await pixels(low, 256), air = await pixels(high, 128), sat = raw.slice(), sum = [0, 0, 0]; let count = 0; paint(sat, true, 256, null, true);
  for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) {
    const a = 4 * ((y + 128 * qy) * 256 + x + 128 * qx), b = 4 * (y * 128 + x), l = air[b] + air[b + 1] + air[b + 2];
    if (l < 24 || l > 740 || Math.min(sat[a], sat[a + 1], sat[a + 2]) > 220 || sea(raw[a], raw[a + 1], raw[a + 2]) > 0.3) continue;
    for (let c = 0; c < 3; c++) sum[c] += air[b + c] - sat[a + c]; count++;
  }
  return count > 600 ? sum.map((v) => Math.max(-70, Math.min(70, v / count))) : null;
};
self.onmessage = async ({ data: { id, satellite, size, parts, tone, city, pair, quarter } }) => {
  try {
    if (pair) return self.postMessage({ id, out: await compare(pair, quarter) });
    const n = Math.sqrt(parts.length), c = new OffscreenCanvas(size, size), g = c.getContext('2d', { willReadFrequently: true });
    await Promise.all(parts.map(async (p, i) => { if (p) { const im = await createImageBitmap(new Blob([p])); g.drawImage(im, ((i % n) * size) / n, (Math.floor(i / n) * size) / n, size / n, size / n); im.close(); } }));
    const im = g.getImageData(0, 0, size, size); paint(im.data, satellite, size, tone, city); g.putImageData(im, 0, 0);
    const out = c.transferToImageBitmap(); self.postMessage({ id, out }, [out]);
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
