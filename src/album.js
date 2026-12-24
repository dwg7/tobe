// 写真帳: どの配信元の写真を、どの縮尺で、何枚から一枚にして使うかを決める(通信も画面も知らない)。どちらも国土地理院の写真。
const range = (minzoom, maxzoom, tileSize) => ({ minzoom, maxzoom, tileSize });
const key = (z, x, y) => `photo/${z}/${x}/${y}`;
const split = (z, x, y, n) => Array.from({ length: n * n }, (_, i) => [x * n + (i % n), y * n + Math.floor(i / n)]);

// 地理院タイル(全国)。9から13は衛星画像、14から空中写真。9より小さい縮尺は別の写真になるので、9を縮めて作る。
const FAR = 9;
const national = {
  url: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`,
  size: 256, satellite: (z) => z <= 13, far: range(7, FAR, 256), photo: range(FAR + 1, 14, 512), close: range(15, 15, 512),
  parts: (z, x, y) => { const n = 2 ** Math.max(0, FAR - z); return split(z, x, y, n).map(([i, j]) => key(Math.max(z, FAR), i, j)); },
  coarse: (z) => z <= FAR,
  above: (z, x, y) => (z === FAR ? split(7, x >> 2, y >> 2, 4).map(([i, j]) => key(FAR, i, j)) : []),
};
// kitaphoto17(北海道)。地理院の空中写真を、引いた縮尺まで縮めて作ったもの。縮尺を変えても写真が変わらず、1枚が4枚分ある。
const north = {
  url: (z, x, y) => `https://stars.optgeo.org/kitaphoto17/${z}/${x}/${y}`,
  size: 512, satellite: () => false, far: range(6, 8, 512), photo: range(9, 13, 1024), close: range(14, 14, 1024),
  parts: (z, x, y) => [key(z, x, y)],
  coarse: (z) => z <= 8,
  above: (z, x, y) => (z === 8 ? [key(7, x >> 1, y >> 1), key(6, x >> 2, y >> 2)] : []),
};
/** 道のどこからも、遠くまで北海道の写真で足りるなら north。 */
export const album = (line) => (line.every(([lng, lat]) => lng > 139.2 && lng < 149 && lat > 41.85 && lat < 45.8) ? north : national);
