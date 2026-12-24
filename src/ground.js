// 地面: 飛ぶ前に、線の周りの粗い標高を取り、どこでも高さを答える。地図の読み込みに頼らないので、まだ見ていない所が0mにならない。
const DEG = Math.PI / 180;
const frac = (lng, lat, z) => [((lng + 180) / 360) * 2 ** z, ((1 - Math.log(Math.tan(lat * DEG) + 1 / Math.cos(lat * DEG)) / Math.PI) / 2) * 2 ** z];

/** 線の周り(margin km)にかかるタイルの番号。 */
export function around(line, z, margin) {
  const keys = new Set();
  for (const [lng, lat] of line) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) keys.add([z, ...frac(lng + (dx * margin) / 80, lat + (dy * margin) / 111, z).map(Math.floor)].join('/'));
  return [...keys];
}

async function read(buffer) {
  const im = await createImageBitmap(new Blob([buffer]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), n = im.width;
  const g = Object.assign(document.createElement('canvas'), { width: n, height: n }).getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, n, n).data, h = new Float32Array(n * n);
  for (let i = 0; i < h.length; i++) h[i] = d[4 * i] * 256 + d[4 * i + 1] + d[4 * i + 2] / 256 - 32768;
  return { n, h };
}

/** 取れなかったタイルが一枚でもあれば、どこが欠けたかを missing に返す。 */
export async function survey(keys, get, z, exaggeration) {
  const tiles = new Map(), missing = [];
  await Promise.all(keys.map(async (k) => { try { tiles.set(k, await read(await get(k))); } catch { missing.push(k); } }));
  const at = (t, x, y) => t.h[Math.min(t.n - 1, Math.max(0, y)) * t.n + Math.min(t.n - 1, Math.max(0, x))];
  /** その点の周り9つの中央値(1つの読み違いに引かれない)の、さらに周りでいちばん高い値。知らない所は null。 */
  const ground = (lng, lat) => {
    const [fx, fy] = frac(lng, lat, z), t = tiles.get([z, Math.floor(fx), Math.floor(fy)].join('/')); if (!t) return null;
    const x = Math.floor((fx % 1) * t.n), y = Math.floor((fy % 1) * t.n); let top = 0;
    for (const [ox, oy] of [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]]) {
      const v = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) v.push(at(t, x + ox + i, y + oy + j));
      top = Math.max(top, v.sort((a, b) => a - b)[4]);
    }
    return top * exaggeration;
  };
  return { ground, missing };
}
