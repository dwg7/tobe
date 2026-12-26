import * as maplibregl from 'maplibre-gl';
import { compileTour, mapViewOf, playShots } from '../vendor/michiyuki.js';
import { coarseGround, tilesAlong } from '../vendor/maplibre.js';
import { tongue } from './ask.js';
import { direct } from './direct.js';
import { compile } from './compile.js';
import { larder, inTime } from './tiles.js';
import { books, sheets, seen } from './album.js';
import { skin, night } from './skin.js';
import { scrub } from './scrub.js';
import { toner } from './tone.js';
import { compass } from './dials.js';
import { lens } from './lens.js';
import { notes } from './note.js';
import { pick, words } from './words.js';

/** 舞台: 旅(trip)を一つ受け取り、検査し、待ち、飛ばす。
 * trip(location, 言語, 題を出す関数) の返り値は { plan, sea, left } か { stop }。more: { label, href } 飛び終えた後に示す、別の道。ほかに、あれば使うもの:
 * flight 飛び方(なければ direct.js が決める)、sources と layers 写真の上に重ねる層、set(軌道) 軌道が決まったとき、show(時刻, 地図) 言葉と絵を自分で出す、
 * path 飛び方を軌道にする部品(ふだんは follow.js。なければ compile.js)、
 * sheets(縮尺のずれ) 写真の重ね方、relief 標高のいちばん細かい縮尺、lod 遠くをどれだけ粗くするか(MapLibre の calculateTileZoom)、
 * over(時刻, 地図) 地名のほかに、毎コマすること、
 * only: 画面の言葉を一つに決めるとき、その言語。
 * before: { seconds, view(秒, 飛び始めの視点, 幅, 高さ), cover(秒) } 飛び始めの間の、地図の視点。軌道の初めの seconds 秒に重ねる。
 * after: { seconds, view(秒, 初めの視点, 幅, 高さ), cover(秒) } 飛び終えた後に続ける、地図の視点。cover は写真が隠れる濃さ。 */
export async function stage(journey, { only } = {}) {
const $ = (id) => document.getElementById(id), now = () => performance.now(), opened = now();
const options = new URLSearchParams(location.search.replace(/&amp;/g, '&'));
addEventListener('hashchange', () => location.reload());                 // 頼みが変わったら、初めから
const lang = only ?? pick(options.get('lang') ?? tongue(location.hash), navigator.language), say = words(lang);
document.documentElement.lang = lang; $('make').textContent = say.make; $('make').href = `ask/?lang=${lang}`;
const stop = (why, how) => { document.body.dataset.state = 'stopped'; $('why').textContent = why; $('how').textContent = how; };
// 0. 頼みを読み、何を見せるかを決める。飛べない頼みなら、ここで理由を出して止まる。
const trip = await journey(location, lang, (title) => { document.title = $('ask').textContent = title; }).catch((e) => { console.error(e); return { stop: { why: say.map, how: say.again } }; });
if (trip.stop) { $('ask').textContent = ''; stop(trip.stop.why, trip.stop.how); $('fix').append(...(trip.stop.fixes ?? []).map(({ label, href }) => Object.assign(document.createElement('a'), { textContent: label, href }))); await new Promise(() => {}); }
const { plan, sea: seas } = trip; $('left').textContent = trip.left; if (trip.more) Object.assign($('more'), { textContent: trip.more.label, href: trip.more.href, hidden: false });
const SEA = '#16405f', COARSE = 8, SIDE = 12000, PATIENCE = 6000, AHEAD = 12, GIVE_UP = 20000;
const flight = trip.flight ?? direct(plan), after = trip.after, before = trip.before, whole = flight.seconds + (after?.seconds ?? 0);
const log = { frames: [], marks: {} }; window.tobe = { log };
const mark = (k) => { log.marks[k] = Math.round(now() - opened); };

const store = larder({
  photo: { url: books.photo.url }, wide: { url: books.wide.url }, north: { url: books.north.url }, night: { get: night.get },
  dem: { url: (z, x, y) => `https://stars.optgeo.org/mapterhorn-japan-bridge/${z}/${x}/${y}`, none: 'rgb(128,0,0)' },
}, { cache: options.has('fresh') ? 'reload' : 'default' }); // ?fresh: 端末に残ったタイルを使わずに測る
// 写真は現像してから渡す。
const rooms = [0, 1].map(() => new Worker(new URL(`develop.js${new URL(import.meta.url).search}`, document.baseURI))), jobs = new Map(); let turn = 0;
for (const w of rooms) w.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); data.error ? j.ng(new Error(data.error)) : j.ok(data.out); };
const work = (job) => new Promise((ok, ng) => { const id = ++turn; jobs.set(id, { ok, ng }); rooms[id % 2].postMessage({ id, ...job }); }), develop = (book, z, parts, tone) => work({ satellite: book.satellite(z), size: book.size, parts, tone, city: cities() });
const cities = () => !trip.sheets && prints.some((p) => p.id === 'close'); // 本州、四国、九州、沖縄のふだんの飛行か
let tones = null;                                           // 衛星画像を、道のそばの空中写真の色に合わせる(tone.js)。北海道は、低い間も高い間も一続きの写真なので使わない
window.tobe.store = store; window.tobe.night = night.count;
maplibregl.addProtocol('tobe', async ({ url }) => {
  const key = url.slice(7), [kind, z, x, y] = key.split('/');
  if (kind === 'dem' || kind === 'night') return { data: (await store.serve(key))?.slice(0) ?? new ArrayBuffer(0) };
  const [parts, tone] = await Promise.all([Promise.all(books[kind].parts(+z, +x, +y).map((k) => store.serve(`${kind}/${k}`))), kind === 'photo' && books.photo.satellite(+z) ? tones?.of(+z, +x, +y) : null]);
  return { data: await develop(books[kind], +z, parts, tone) };
});
maplibregl.setWorkerUrl(new URL('maplibre-gl-worker.mjs', document.baseURI).href);

const sea = (i) => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: seas[i] } }, maxzoom: 12, tolerance: 0.6 });
const { fov: FOV, shift: SHIFT, tilt } = lens(innerWidth, innerHeight);
const lowest = Math.min(...flight.sights.map((s) => s.height ?? Infinity)), near = lowest < 0.8; // 着いた街や駅、回る城で、建物が読めるほど低いか
// 滑走路のそばは平らなので、標高は粗くてよい(量が半分になる)
const prints = trip.sheets?.(SHIFT) ?? sheets(plan.line, SHIFT, near);                            // 重ねる写真。下から順
const style = {
  version: 8,
  sources: {
    ...(plan.track ? { track: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: plan.track } }, tolerance: 0.2 } } : {}),
    ...Object.fromEntries(prints.map(({ id, kind, minzoom, maxzoom, tileSize }) => [id, { type: 'raster', tiles: [`tobe://${kind}/{z}/{x}/{y}`], minzoom, maxzoom, tileSize }])),
    dem: { type: 'raster-dem', tiles: ['tobe://dem/{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 5, maxzoom: trip.relief ?? (lowest < 0.6 && !flight.sights.some((s) => s.leg) ? 13 : near ? 11 : 10) },
    ...Object.fromEntries(seas.map((_, i) => [`sea${i}`, sea(i)])), ...trip.sources,
  },
  layers: [
    { id: 'base', type: 'background', paint: { 'background-color': SEA } },
    ...prints.map(({ id, from = 0 }) => ({ id, type: 'raster', source: id, minzoom: from, layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-saturation': 0.1, 'raster-contrast': 0.06 } })),
    ...[0.5, 0.55, 0.6, 0.6, 0.6, 1].map((o, i) => ({ id: `sea${i}`, type: 'fill', source: `sea${i}`, paint: { 'fill-color': SEA, 'fill-opacity': o, 'fill-antialias': false } })),
    ...(plan.track ? [{ id: 'track', type: 'line', source: 'track', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 2.5, 'line-opacity': 0.8 } }] : []), // たどっている線路
    ...(trip.layers ?? []),
  ],
  terrain: { source: 'dem', exaggeration: flight.exaggeration },
  sky: { 'sky-color': '#5a94cb', 'horizon-color': '#dfeaf0', 'fog-color': '#a9c6da', 'sky-horizon-blend': 0.75, 'horizon-fog-blend': 0.4, 'fog-ground-blend': 0.5 },
};

/** 旅が決めた写真の細かさ(lod)を、地図の部品の形にする。 */
const coarser = (map) => (zoom, flat, up, center) => trip.lod(zoom, flat, up, center, map.getCenterElevation() / (40075017 * Math.cos((map.getCenter().lat * Math.PI) / 180)));
/** 軌道のどこで、どのタイルが要るか。地図の部品に、その時の視点で聞く。景色がほとんど動いていない時は飛ばす。
 * only: 調べる層。since: ここから先だけ。rest: 画面が固まらないように、ときどき譲る関数(なければ一息に調べる)。 */
async function needs(map, tour, height, viewAt, { only, since = 0, rest } = {}) {
  const first = new Map(), d = tour.duration, from = viewAt(since); let seen_ = null, began = performance.now();
  for (let t = since; t <= d; t += 0.1) {
    if (hidden(t)) continue;
    const v = viewAt(t), [x, y] = [v.center.lng ?? v.center[0], v.center.lat ?? v.center[1]], s = seen_; if (s && t - s.t < 1 && (Math.hypot((x - s.x) * Math.cos((y * Math.PI) / 180), y - s.y) * 2 ** v.zoom) / 360 < 0.12 && Math.abs(v.zoom - s.zoom) < 0.1 && Math.abs(v.bearing - s.bearing) < 2 && Math.abs(v.pitch - s.pitch) < 2) continue;
    seen_ = { t, x, y, zoom: v.zoom, bearing: v.bearing, pitch: v.pitch };
    if (rest && performance.now() - began > 40) { await rest(); began = performance.now(); }
    map.jumpTo(v);
    for (const sheet of only ?? [{ id: 'dem' }, ...prints]) {
      const { id, kind = id, from: low = 0 } = sheet, s = style.sources[id] ?? sheet; if (map.getZoom() < low - 0.05 || !seen(sheet, height(t))) continue;
      for (const { canonical: c } of map.coveringTiles({ tileSize: id === 'dem' ? 2 * s.tileSize : s.tileSize, minzoom: s.minzoom, maxzoom: s.maxzoom, roundZoom: s.type === 'raster', terrain: map.terrain, ...(trip.lod && s.type !== 'raster-dem' ? { calculateTileZoom: coarser(map) } : {}) }))
        for (const k of id === 'dem' || id === night.id ? [`${c.z}/${c.x}/${c.y}`] : books[kind].parts(c.z, c.x, c.y)) if (!first.has(`${kind}/${k}`)) first.set(`${kind}/${k}`, t);
    }
  }
  map.jumpTo(from);
  // 地図は、手前の粗いタイルも別に求める。粗い写真は2段上まで、標高は一番上まで足しておく。
  const early = (key, need) => { if (!(first.get(key) <= need)) first.set(key, need); }, coarse = (key) => { const [kind, z] = key.split('/'); return !!books[kind]?.coarse(+z); };
  for (const [key, need] of [...first]) {
    const [kind, z, x, y] = key.split('/').map((v, i) => (i ? +v : v));
    if (kind === 'dem') for (let n = 1; z - n >= 5; n++) early(`dem/${z - n}/${x >> n}/${y >> n}`, need);
    else if (books[kind]) for (const k of books[kind].above(z, x, y)) early(`${kind}/${k}`, need);
  }
  return [...first].map(([key, t]) => ({ key, need: Math.max(0, t - (coarse(key) ? AHEAD : 0.8)), due: Math.max(0, t - 0.8) })); // 粗い写真は、使う時よりずっと先に取る
}
const view = (camera, h) => mapViewOf(camera, h, 85, FOV);
/** 飛び始める前と飛び終えた後、写真がすっかり隠れているか。 */
const hidden = (t) => (!!after && t > flight.seconds && after.cover(t - flight.seconds) >= 1) || (!!before && t < before.seconds && before.cover(t) >= 1);
/** 視点を、軌道ではなく旅が決める時か。 */
const away = (t) => (!!after && t > flight.seconds) || (!!before && t < before.seconds);
/** michiyuki に渡す地図。旅が決める視点(later)があればそれにするほかは、地図そのもの。 */
const staged = (map, later) => new Proxy(map, { get: (m, k) => (k === 'jumpTo' ? (v) => m.jumpTo(later() ?? v) : typeof m[k] === 'function' ? m[k].bind(m) : m[k]) });

/** 目の前の山が地平線にかかるなら、山の手前にもやを置かない。24km 先までの地面を、見ている向きに調べる。 */
function open({ lng, lat, alt, bearing }, ground) {
  const b = (bearing * Math.PI) / 180, k = Math.cos((lat * Math.PI) / 180), at = (d) => ground(lng + (Math.sin(b) * d) / 111 / k, lat + (Math.cos(b) * d) / 111) ?? 0;
  const rise = (list) => Math.max(...list.map((d) => (at(d) - alt) / (d * 1000)));
  const near = rise([3, 4.5, 6, 8, 10, 12]) + 0.05, far = rise([14, 17, 20, 24]) - 0.02; // 遠い山は、目の高さよりはっきり高いときだけ(線路から見る富士山)
  return 1 - 0.8 * Math.min(1, Math.max(0, near / 0.04, far / 0.04));
}
/** 地図が描く地平線は、本当の地平線より少し手前で終わる。その縁を、もやで隠す。式は MapLibre の地平線と同じ。 */
function veilHorizon(map, pose, ground) {
  $('haze').style.opacity = open(pose, ground);
  const h = map.getCanvas().clientHeight, up = ((90 - map.getPitch()) * Math.PI) / 180, half = Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360);
  const real = Math.tan(up - 0.0131), drawn = Math.min(Math.tan(up) * 0.85, real), lift = Math.min(1, (real - drawn) / 0.03) * h * 0.032; // 下を見るほど、描かれる縁は本当の地平線から離れて目立つ。もやの濃い所を、縁に重ねる
  $('haze').style.transform = `translateY(${(h / 2) * (1 - drawn / half) - lift}px)`;
}

async function start() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 1. 粗い標高。地図の用意と同時に始める。
  const keys = tilesAlong(plan.line, COARSE, SIDE), asked = keys.map((k) => ({ key: `dem/${k}`, need: -1 }));
  store.plan(asked);
  const map = new maplibregl.Map({ container: 'map', style, center: plan.line[0], zoom: 9, pitch: 70, maxPitch: 85, interactive: false, attributionControl: false, fadeDuration: 0, canvasContextAttributes: { antialias: false }, pixelRatio: Math.min(devicePixelRatio, 2), maxTileCacheSize: 400 });
  map.setVerticalFieldOfView(FOV);
  window.tobe.map = map;
  map.on('error', (e) => { (log.errors ??= []).length < 20 && log.errors.push(String(e.error?.message ?? e.error)); });
  const [{ ground, missing }] = await Promise.all([coarseGround(plan.line, { tiles: 'dem/{z}/{x}/{y}', load: store.get, minzoom: COARSE, maxzoom: COARSE, margin_m: SIDE }), new Promise((r) => map.once('style.load', r))]);
  if (trip.lod) for (const { id } of prints) map.getSource(id).calculateTileZoom = coarser(map);
  mark('ground');
  if (missing.length) return stop(say.ground, say.again);

  // 2. 軌道にして、飛ぶ前に検査する。
  const made = (trip.path ?? compile)(flight, plan.line, ground, { tilt }), viewport = { width: map.getCanvas().clientWidth, height: map.getCanvas().clientHeight, fov_deg: FOV };
  if (after) made.script.shots.push({ type: 'eye', easing: 'linear', duration_s: after.seconds, to: made.poses.at(-1) }); // 続きの間も、michiyuki の時計で動かす
  const tour = compileTour(made.script, { viewport, world: { ground } });
  mark('compiled');
  const room = made.eyes.map((e, i) => made.alt[i] - (ground(...e) ?? Infinity)), low = Math.min(...room);
  Object.assign(log, { seconds: tour.duration, clearance: Math.round(low), unknown: made.eyes.filter((e) => ground(...e) === null).length });
  Object.assign(window.tobe, { tour, made, ground });
  if (room.some((r, i) => r < (made.floor?.[i] ?? 300)) || log.unknown || Math.abs(tour.duration - whole) > 0.05) return stop(say.unsafe, say.review);

  const camera = (t) => view(tour.sample(t).camera, viewport.height), landing = after && camera(flight.seconds), { width: W, height: H } = viewport, viewAt = (t) => (!away(t) ? camera(t) : t > flight.seconds ? after.view(t - flight.seconds, landing, W, H) : before.view(t, camera(before.seconds), W, H));
  $('dials').append(compass(map)); // 見るだけ
  trip.set?.(made, ground, map);

  let clock = 0;
  /** 高さに合わせて、写真を入れ替える。 */
  const height = (t) => made.heights[Math.min(made.heights.length - 1, Math.round(t / made.step))], laid = {};
  const lay = (t) => { for (const p of prints) { const o = hidden(t) || cloth.on ? 0 : Math.round(seen(p, height(t)) * 50) / 50; if (laid[p.id] === o) continue; if (!!laid[p.id] !== !!o || !(p.id in laid)) map.setLayoutProperty(p.id, 'visibility', o ? 'visible' : 'none'); if (o) map.setPaintProperty(p.id, 'raster-opacity', o); laid[p.id] = o; } };

  // 写真と夜の地図の切り替え。使わない方のタイルは、取るのをやめる。
  const cloth = skin(map, { seas: seas.map((_, i) => `sea${i}`), day: { sky: style.sky, sea: SEA }, coarser: trip.lod && coarser(map) }), label = () => { const [text, long] = cloth.on ? say.day : say.night; $('skin').textContent = text; $('skin').setAttribute('aria-label', long); }; let day = [];
  const change = async () => {
    const b = $('skin'), on = !cloth.on; b.disabled = true;
    store.drop((k) => k.startsWith('night/') !== on && !k.startsWith('dem/')); store.plan(on ? await needs(map, tour, height, viewAt, { only: [night], since: clock }) : day.filter(({ due }) => due >= clock - 1)); // 夜の地図の分は、押されてから調べる
    await cloth.turn(on).then(() => { document.body.classList.toggle('night', on); label(); lay(clock); }, (e) => { console.error(e); (log.errors ??= []).push(String(e)); });
    b.disabled = false;
  };
  $('skin').onclick = (e) => { e.stopPropagation(); change(); };

  // 3. 使う順にタイルを取り、最後まで間に合う見込みになったら飛ぶ。待つのは6秒まで。
  map.setCenterClampedToGround(false);
  map.triggerRepaint = () => {}; // 調べる間に譲っても、途中の視点を描かせない
  const list = await needs(map, tour, height, viewAt, { rest: () => new Promise((r) => setTimeout(r)) }); delete map.triggerRepaint; map.triggerRepaint(); log.planned = list.length; log.kinds = list.reduce((o, { key }) => { const k = key.split('/').slice(0, 2).join(' '); o[k] = (o[k] ?? 0) + 1; return o; }, {}); mark('planned');
  if (cities()) {
    tones = toner(list.map((t) => t.key), async (...keys) => work({ pair: await Promise.all(keys.slice(0, 2).map(store.get)), quarter: keys.slice(2) }));
    const by = new Map(list.map((t) => [t.key, t])); // 見比べる空中写真は、合わせる衛星画像と一緒に取る
    for (const t of list) { const [kind, z, x, y] = t.key.split('/'); if (kind === 'photo' && z === '13') for (const k of tones.needs(13, +x, +y)) by.get(k).need = Math.min(by.get(k).need, t.need); }
  }
  day = list; label(); $('skin').hidden = false;
  store.plan(list);
  lay(0); // 道が決まるまで、写真を取りに行かせない
  const began = now(), got0 = store.count.got;
  let ready = false;
  while (!ready) {
    await new Promise((r) => setTimeout(r, 120));
    const spent = now() - began, bad = store.count.failed, rate = Math.max(1, (store.count.got + store.count.none - got0) / (spent / 1000)), base = store.left(0), first = store.left(5);
    ready = !base && ((!first && inTime(store.waiting(), rate)) || spent > PATIENCE); // 先の12秒ぶんの粗い写真があれば、6秒で飛ぶ。残りは飛びながら先に取る
    if (bad > 20 || (ready && bad > 3)) return stop(say.map, say.again);
    $('bar').style.transform = `scaleX(${Math.min(1, spent / PATIENCE)})`;
    if (!ready && spent > GIVE_UP) return stop(say.map, say.again);
  }
  if (!map.loaded()) await Promise.race([new Promise((r) => map.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]);
  mark('ready'); log.leftAtStart = store.left(); log.atStart = { ...store.count };

  // 4. 飛ぶ。
  const note = notes(made.cues.map((c) => ({ ...c, name: c.name[lang] })), flight.seconds); let handle = null, last = 0;
  const tell = (t) => {
    const n = note(t), el = $('note'); el.style.opacity = n ? n.seen : 0; if (n && el.textContent !== n.name) el.textContent = n.name;
  };
  const pose = (t) => { const x = Math.min(made.poses.length - 1.001, Math.max(0, t / made.step)), i = Math.floor(x), [a, b] = [made.poses[i], made.poses[i + 1]]; return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + (k === 'bearing' ? ((b[k] - v + 540) % 360) - 180 : b[k] - v) * (x - i)])); };
  const frame = (t) => {
    clock = t; const rate = trip.show ? trip.show(t, map, pose(t)) : tell(t); trip.over?.(t, map); if (rate && document.body.dataset.state === 'flying') handle?.setRate(rate); // 旅が速さを返したら、時計をそれに合わせる(道は変わらない)
    $('bar').style.transform = `scaleX(${t / tour.duration})`;
    lay(t); veilHorizon(map, made.poses[Math.min(made.poses.length - 1, Math.round(t / made.step))], ground);
    const c = now(); if (last && log.frames.length < 20000) log.frames.push([+t.toFixed(2), +(c - last).toFixed(1)]); last = c;
  };
  const state = (s) => { document.body.dataset.state = s; trip.state?.(s); $('go').setAttribute('aria-label', say[s] ?? ''); last = 0; };
  // ?info を付けると、飛び終えた後に数字を出す(実機で確かめるため)。
  const report = () => {
    const f = log.frames.filter(([, ms]) => ms < 2000).map(([, ms]) => ms).sort((a, b) => a - b), at = (p) => f[Math.floor(f.length * p)] ?? 0;
    log.sum = { wait_s: log.marks.ready / 1000, fps: Math.round(1000 / at(0.5)), slow5_ms: at(0.95), over50ms: f.filter((x) => x > 50).length, frames: f.length, tiles: log.planned, slipped: store.slipped(log.t0, 0.8), slipped_at: store.slipTimes(log.t0, 0.8), unplanned: store.count.unplanned, failed: store.count.failed, MB: +(store.count.bytes / 1e6).toFixed(1), clearance_m: log.clearance, screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}` };
    if (options.has('info')) { $('info').hidden = false; $('info').textContent = Object.entries(log.sum).map(([k, v]) => `${k} ${v}`).join('\n'); }
  };
  const fly = () => { log.t0 ??= now(); state('flying'); handle = playShots(staged(map, () => (away(clock) ? viewAt(clock) : null)), tour.script, { groundAt: ground, fov_deg: FOV, ignoreInput: () => true, onFrame: frame, onEnd: (r) => { if (r === 'done') { state('ended'); log.after ??= { ...store.count }; mark('done'); report(); } } }); };
  const press = () => { const s = document.body.dataset.state; if (s === 'flying') { handle.setRate(0); state('paused'); } else if (s === 'paused') { state('flying'); handle.setRate(1); } else if (s === 'ended' || s === 'waiting') fly(); };
  $('go').onclick = (e) => { e.stopPropagation(); press(); };
  $('map').onclick = () => { if (['flying', 'paused'].includes(document.body.dataset.state)) press(); };
  document.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target === document.body) { e.preventDefault(); press(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && document.body.dataset.state === 'flying') press(); });
  // 下端を横に引くと、早送りと巻き戻し。放すと、飛んでいたなら続きから飛ぶ。
  let going = false;
  scrub($('rail'), { hold() { going = document.body.dataset.state === 'flying'; window.tobe.show(clock); }, move(p) { handle.seek(Math.min(p * tour.duration, tour.duration - 0.05)); }, drop() { if (going) press(); } }, () => ['flying', 'paused', 'waiting', 'ended'].includes(document.body.dataset.state));
  window.tobe.show = (t) => { if (!handle || document.body.dataset.state === 'ended') fly(); state('paused'); handle.setRate(0); handle.seek(t); }; window.tobe.play = () => handle.setRate(1);
  mark('fly');
  if (calm || document.hidden || options.has('wait')) { map.jumpTo(viewAt(0)); frame(0); state('waiting'); } else fly();
}
await start().catch((e) => { console.error(e); stop(say.broke, `${say.again} (${e.message})`); });
}
