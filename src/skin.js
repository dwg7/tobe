// 地図の切り替え: 空中写真の代わりに、夜空の配色の地図(bvmap-nightsky)を敷く(旅も時刻も知らない)。
// 見た目は公開されているスタイルをそのまま使い、押されるまで取りに行かない。タイルは、国土地理院のサーバーにある一つの大きなファイル(PMTiles)から、要る所だけを読み、写真と同じ手元の棚を通す。
import { PMTiles } from 'pmtiles';
import { Ranges } from './ranges.js';
const STYLE = 'https://stars.optgeo.org/style/bvmap-nightsky', SEA = 'rgb(30,40,43)';
const FILE = 'https://cyberjapandata.gsi.go.jp/xyz/optimal_bvmap-v1/optimal_bvmap-v1.pmtiles'; const file = new Ranges(FILE); let book = null;
/** get: 一枚を読む。絵のない所は null。ファイルの目次は、初めて読むときに取り、使い回す。 */
export const night = { id: 'night', kind: 'night', minzoom: 4, maxzoom: 16, tileSize: 512, count: file.count, get: async (z, x, y) => (await (book ??= new PMTiles(file)).getZxy(+z, +x, +y))?.data ?? null };
const SKY = { 'sky-color': '#0b1620', 'horizon-color': '#33444a', 'fog-color': '#22303a', 'sky-horizon-blend': 0.75, 'horizon-fog-blend': 0.4, 'fog-ground-blend': 0.5 };

/** スタイルを、地図に足せる形にする。層の名前には印を付ける。 */
export const dress = (style) => ({
  glyphs: style.glyphs, sprite: style.sprite,
  source: { type: 'vector', tiles: ['tobe://night/{z}/{x}/{y}'], minzoom: night.minzoom, maxzoom: night.maxzoom },
  layers: style.layers.map((l) => ({ ...l, id: `night ${l.id}`, ...(l.source ? { source: night.id } : {}) })),
});

/** map に切り替えを付ける。below: 夜の地図の層を、この層の下に入れる。seas: 沖を塗る面の層。coarser: タイルの細かさを決める関数。
 * 返り値の turn(on) で切り替え、on で今どちらかがわかる。 */
export function skin(map, { seas, day, coarser }) {
  let layers = null, on = false; const show = (yes) => { for (const id of layers) map.setLayoutProperty(id, 'visibility', yes ? 'visible' : 'none'); };
  return {
    get on() { return on; },
    async turn(yes) {
      if (yes && !layers) {
        const d = dress(await (await fetch(STYLE, { signal: AbortSignal.timeout(12000) })).json());
        map.setGlyphs(d.glyphs); map.setSprite(d.sprite); map.addSource(night.id, d.source); if (coarser) map.getSource(night.id).calculateTileZoom = coarser;
        for (const l of d.layers) map.addLayer(l, seas[0]); layers = d.layers.map((l) => l.id);
      } else if (layers) show(yes);
      on = yes; map.setSky(on ? SKY : day.sky); // 沖の塗りは、夜の海の色にして上に残す(地図のない沖まで、海に見せる)
      seas.forEach((id) => map.setPaintProperty(id, 'fill-color', on ? SEA : day.sea));
    },
  };
}
