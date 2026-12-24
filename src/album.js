// 写真帳: どの配信元の写真を、どの縮尺で、どの高さのときに使うかを決める(通信も画面も知らない)。どちらも国土地理院の写真。
const range = (minzoom, maxzoom, tileSize) => ({ minzoom, maxzoom, tileSize });
const split = (z, x, y, n) => Array.from({ length: n * n }, (_, i) => [z, x * n + (i % n), y * n + Math.floor(i / n)].join('/'));

const FAR = 9;
/** size: 地図に渡す絵の大きさ。satellite: 色を直す縮尺。parts: 地図の1枚を作る、配信元のタイル。coarse: 先に取る粗い縮尺。above: 一緒に要る、もっと粗いタイル。 */
export const books = {
  // 地理院タイル(全国)。9から13は衛星画像、14から空中写真。9より小さい縮尺は別の写真になるので、9を縮めて作る。
  photo: {
    url: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`,
    size: 256, satellite: (z) => z <= 13, coarse: (z) => z <= FAR,
    parts: (z, x, y) => { const n = 2 ** Math.max(0, FAR - z); return split(Math.max(z, FAR), x, y, n); },
    above: (z, x, y) => (z === FAR ? split(FAR, x >> 2, y >> 2, 4) : []),
  },
  // kitaphoto17(北海道)。地理院の空中写真を、引いた縮尺まで縮めたもの。縮尺が変わっても同じ写真で、1枚が地理院タイルの4枚分ある。
  north: {
    url: (z, x, y) => `https://stars.optgeo.org/kitaphoto17/${z}/${x}/${y}`,
    size: 512, satellite: () => false, coarse: (z) => z <= 8,
    parts: (z, x, y) => [`${z}/${x}/${y}`],
    above: (z, x, y) => (z === 8 ? [`7/${x >> 1}/${y >> 1}`, `6/${x >> 2}/${y >> 2}`] : []),
  },
};

/**
 * 重ねる写真を、下から順に返す。from と to は、出しておく地図の縮尺。shift は画角による縮尺のずれ。
 * 北海道では、高く飛ぶ間は衛星画像(色がそろっている)、低く飛ぶ間は空中写真(細かいが、撮った年で色が違う)。降りるにつれて入れ替わる。
 */
export function sheets(line, shift) {
  const low = 14 + shift, a = 11.3 + shift, b = 12.2 + shift;
  const sat = [{ id: 'far', kind: 'photo', ...range(7, FAR, 256) }, { id: 'photo', kind: 'photo', ...range(FAR + 1, 14, 512) }];
  if (!line.every(([lng, lat]) => lng > 139.2 && lng < 149 && lat > 41.85 && lat < 45.8)) return [...sat, { id: 'close', kind: 'photo', ...range(15, 15, 512), from: low }];
  const seen = ['interpolate', ['linear'], ['zoom'], a, 0, b, 1];
  return [...sat.map((s) => ({ ...s, to: b + 0.05 })), { id: 'northfar', kind: 'north', ...range(6, 8, 512), from: a, seen }, { id: 'north', kind: 'north', ...range(9, 13, 1024), from: a, seen }, { id: 'northclose', kind: 'north', ...range(14, 14, 1024), from: low }];
}
