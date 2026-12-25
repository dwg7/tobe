// 結び: 飛び終えた後、地球儀が見える所まで引いて、飛んだ道を見せる。頼まれた秒数の飛行には触らない。動きを減らす設定では付けない。
import { frameOf } from './tsuho/chart.js';
import { load } from './journey.js';
const RISE = 4.5, HOLD = 3.5, WIDE = 7;                     // 引く秒、見せる秒、道の周りに空ける度数の下限
const ease = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); }, mix = (a, b, f) => a + (b - a) * f;
const cover = (t) => ease((t - RISE * 0.32) / (RISE * 0.2)); // 写真が、地球儀の絵に変わる濃さ。引ききる前に替えて、写真の継ぎ目を見せない
const shape = (type, coordinates) => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type, coordinates } } });
/** 層と、その濃さを決める属性。はじめは見えない。land と main は世界の粗い陸。main は大陸で、海を塗る面が大陸の岸まで届かない所を覆う。日本のまわりは、海を塗る面(sea0)の残りを陸にして、細かい海岸線を見せる。 */
const LAYERS = [
  ['paper', 'background', { 'background-color': '#0d2f52' }, ['background-opacity']], ['land', 'fill', { 'fill-color': '#2b5a80', 'fill-antialias': false }, ['fill-opacity']],
  ['patch', 'fill', { 'fill-color': '#2b5a80', 'fill-antialias': false }, ['fill-opacity']], ['shore', 'fill', { 'fill-color': '#0d2f52', 'fill-antialias': false }, ['fill-opacity'], 'sea0'],
  ['main', 'fill', { 'fill-color': '#2b5a80', 'fill-antialias': false }, ['fill-opacity']], ['grid', 'line', { 'line-color': '#ffffff2e', 'line-width': 1 }, ['line-opacity']],
  ['flown', 'line', { 'line-color': '#ffd84d', 'line-width': 3 }, ['line-opacity']], ['spots', 'circle', { 'circle-radius': 4.5, 'circle-color': '#fff', 'circle-stroke-color': '#0d2f52', 'circle-stroke-width': 1.5 }, ['circle-opacity', 'circle-stroke-opacity']],
];

/** journey の返り値に、結びを足す。 */
export const withCoda = (journey) => async (...a) => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return journey(...a);
  const [trip, land] = await Promise.all([journey(...a), load('chart.json').catch(() => [])]); if (trip.stop) return trip;
  const { plan } = trip, span = (i) => { const v = plan.line.map((p) => p[i]), [low, high] = [Math.min(...v), Math.max(...v)], half = Math.max(WIDE, 0.8 * (high - low)); return [(low + high) / 2 - half, (low + high) / 2 + half]; };
  const [x, y] = [span(0), span(1)], box = [x[0], y[0], x[1], y[1]], up = Array.from({ length: 36 }, (_, i) => [[10 * i - 180, -80], [10 * i - 180, 80]]), over = Array.from({ length: 17 }, (_, i) => Array.from({ length: 73 }, (_, j) => [5 * j - 180, 10 * i - 80]));
  let [w, s, e, n] = [180, 90, -180, -90]; for (const [ring] of trip.sea[0]) for (const [lng, lat] of ring) { w = Math.min(w, lng); e = Math.max(e, lng); s = Math.min(s, lat); n = Math.max(n, lat); } // 海を塗る面がある四角
  let flat = false, was = -1;
  return { ...trip,
    sources: { ...trip.sources, land: shape('MultiPolygon', land), main: shape('MultiPolygon', land.filter(([ring]) => Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])) > 30)), patch: shape('Polygon', [[[w, s], [e, s], [e, n], [w, n], [w, s]]]), grid: shape('MultiLineString', [...up, ...over]), flown: shape('LineString', plan.line), spots: shape('MultiPoint', plan.sights.map((s) => s.at)) },
    layers: [...(trip.layers ?? []), ...LAYERS.map(([id, type, paint, fades, source = id]) => ({ id, type, ...(type === 'background' ? {} : { source }), paint: { ...paint, ...Object.fromEntries(fades.flatMap((f) => [[f, 0], [`${f}-transition`, { duration: 0 }]])) } }))],
    after: { seconds: RISE + HOLD, cover, view(t, from, w, h) {
      const to = frameOf(w, h, box), k = ease(t / RISE), zoom = mix(from.zoom, to.zoom, k), wide = (z) => 2 ** -z, f = k >= 1 ? 1 : (wide(zoom) - wide(from.zoom)) / (wide(to.zoom) - wide(from.zoom)); // 引いた分だけ、中心を寄せる
      return { zoom, center: [from.center.lng ?? from.center[0], from.center.lat ?? from.center[1]].map((v, i) => mix(v, to.center[i], f)), pitch: from.pitch * (1 - ease(t / (RISE * 0.75))), bearing: from.bearing * (1 - k), elevation: (from.elevation ?? 0) * (1 - k) };
    } },
    /** 地球儀に替え、道を描く。替えるときは狭い所を見ているので、平らな地図と同じ絵。 */
    over(t, map) {
      const o = t > plan.seconds ? cover(t - plan.seconds) : 0; if (o === was) return; was = o;
      if (!!o !== flat) { flat = !!o; map.setTerrain(flat ? null : { source: 'dem', exaggeration: 1 }); map.setProjection({ type: flat ? 'globe' : 'mercator' }); document.getElementById('haze').style.visibility = flat ? 'hidden' : ''; }
      for (const [id, , , fades] of LAYERS) for (const f of fades) map.setPaintProperty(id, f, o);
    } };
};
