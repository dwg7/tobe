import * as maplibregl from 'maplibre-gl';
import { compileTour, mapViewOf, playShots } from '../vendor/michiyuki.js';
import { tongue } from './ask.js';
import { journey } from './journey.js';
import { direct } from './direct.js';
import { compile } from './compile.js';
import { around, survey } from './ground.js';
import { larder, inTime } from './tiles.js';
import { books, sheets, seen } from './album.js';
import { lens } from './lens.js';
import { notes } from './note.js';
import { report as bulletin } from './weather.js';
import { choose, captionAt, source } from './caption.js';
import { pick, words } from './words.js';

const $ = (id) => document.getElementById(id), now = () => performance.now(), opened = now();
const options = new URLSearchParams(location.search.replace(/&amp;/g, '&'));
addEventListener('hashchange', () => location.reload());                 // 頼みが変わったら、初めから
const lang = pick(options.get('lang') ?? tongue(location.hash), navigator.language), say = words(lang);
document.documentElement.lang = lang; $('make').textContent = say.make; $('make').href = `ask/?lang=${lang}`;
const stop = (why, how) => { document.body.dataset.state = 'stopped'; $('why').textContent = why; $('how').textContent = how; };
// 0. 頼みを読み、何を見せるかを決める。飛べない頼みなら、ここで理由を出して止まる。
const trip = await journey(location, lang, (title) => { document.title = $('ask').textContent = title; }).catch((e) => { console.error(e); return { stop: { why: say.map, how: say.again } }; });
if (trip.stop) { $('ask').textContent = ''; stop(trip.stop.why, trip.stop.how); $('fix').append(...(trip.stop.fixes ?? []).map(({ label, href }) => Object.assign(document.createElement('a'), { textContent: label, href }))); await new Promise(() => {}); }
const { plan, sea: seas } = trip; $('left').textContent = trip.left;
const SEA = '#16405f', COARSE = 8, PATIENCE = 6000, AHEAD = 12, GIVE_UP = 20000;
const flight = direct(plan);
const log = { frames: [], marks: {} }; window.tobe = { log };
const mark = (k) => { log.marks[k] = Math.round(now() - opened); };

const store = larder({
  photo: { url: books.photo.url }, north: { url: books.north.url },
  dem: { url: (z, x, y) => `https://stars.optgeo.org/mapterhorn-japan-bridge/${z}/${x}/${y}`, none: 'rgb(128,0,0)' },
}, { cache: options.has('fresh') ? 'reload' : 'default' }); // ?fresh: 端末に残ったタイルを使わずに測る
// 写真は現像してから渡す。
const rooms = [0, 1].map(() => new Worker(new URL(`develop.js${new URL(import.meta.url).search}`, location.href))), jobs = new Map(); let turn = 0;
for (const w of rooms) w.onmessage = ({ data }) => { const j = jobs.get(data.id); jobs.delete(data.id); data.error ? j.ng(new Error(data.error)) : j.ok(data.out); };
const develop = (book, z, parts) => new Promise((ok, ng) => { const id = ++turn; jobs.set(id, { ok, ng }); rooms[id % 2].postMessage({ id, satellite: book.satellite(z), size: book.size, parts }); });
window.tobe.store = store;
maplibregl.addProtocol('tobe', async ({ url }) => {
  const key = url.slice(7), [kind, z, x, y] = key.split('/');
  if (kind === 'dem') return { data: (await store.serve(key)).slice(0) };
  return { data: await develop(books[kind], +z, await Promise.all(books[kind].parts(+z, +x, +y).map((k) => store.serve(`${kind}/${k}`)))) };
});
maplibregl.setWorkerUrl(new URL('maplibre-gl-worker.mjs', location.href).href);

const sea = (i) => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: seas[i] } }, maxzoom: 12, tolerance: 0.6 });
const { fov: FOV, shift: SHIFT, tilt } = lens(innerWidth, innerHeight);
const prints = sheets(plan.line, SHIFT);                            // 重ねる写真。下から順
const style = {
  version: 8,
  sources: {
    ...(plan.track ? { track: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: plan.track } }, tolerance: 0.2 } } : {}),
    ...Object.fromEntries(prints.map(({ id, kind, minzoom, maxzoom, tileSize }) => [id, { type: 'raster', tiles: [`tobe://${kind}/{z}/{x}/{y}`], minzoom, maxzoom, tileSize }])),
    dem: { type: 'raster-dem', tiles: ['tobe://dem/{z}/{x}/{y}'], tileSize: 512, encoding: 'terrarium', minzoom: 5, maxzoom: 10 },
    ...Object.fromEntries(seas.map((_, i) => [`sea${i}`, sea(i)])),
  },
  layers: [
    { id: 'base', type: 'background', paint: { 'background-color': SEA } },
    ...prints.map(({ id, from = 0 }) => ({ id, type: 'raster', source: id, minzoom: from, layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0, 'raster-saturation': 0.1, 'raster-contrast': 0.06 } })),
    ...[0.5, 0.55, 0.6, 0.6, 0.6, 1].map((o, i) => ({ id: `sea${i}`, type: 'fill', source: `sea${i}`, paint: { 'fill-color': SEA, 'fill-opacity': o, 'fill-antialias': false } })),
    ...(plan.track ? [{ id: 'track', type: 'line', source: 'track', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 2.5, 'line-opacity': 0.8 } }] : []), // たどっている線路
  ],
  terrain: { source: 'dem', exaggeration: flight.exaggeration },
  sky: { 'sky-color': '#5a94cb', 'horizon-color': '#dfeaf0', 'fog-color': '#a9c6da', 'sky-horizon-blend': 0.75, 'horizon-fog-blend': 0.4, 'fog-ground-blend': 0.5 },
};

/** 軌道のどこで、どのタイルが要るか。地図の部品に、その時の視点で聞く。 */
function needs(map, tour, height) {
  const first = new Map(), h = map.getCanvas().clientHeight, d = tour.duration;
  const from = view(tour.sample(0).camera, h);
  for (let t = 0; t <= d; t += 0.1) {
    map.jumpTo(view(tour.sample(t).camera, h));
    for (const sheet of [{ id: 'dem' }, ...prints]) {
      const { id, kind = id, from: low = 0 } = sheet, s = style.sources[id]; if (map.getZoom() < low - 0.05 || !seen(sheet, height(t))) continue;
      for (const { canonical: c } of map.coveringTiles({ tileSize: s.tileSize, minzoom: s.minzoom, maxzoom: s.maxzoom, roundZoom: s.type === 'raster', terrain: map.terrain }))
        for (const k of id === 'dem' ? [`${c.z}/${c.x}/${c.y}`] : books[kind].parts(c.z, c.x, c.y)) if (!first.has(`${kind}/${k}`)) first.set(`${kind}/${k}`, t);
    }
  }
  map.jumpTo(from);
  // 地図は、手前の粗いタイルも別に求める。粗い写真は2段上まで、標高は一番上まで足しておく。
  const early = (key, need) => { if (!(first.get(key) <= need)) first.set(key, need); }, coarse = (key) => { const [kind, z] = key.split('/'); return !!books[kind]?.coarse(+z); };
  for (const [key, need] of [...first]) {
    const [kind, z, x, y] = key.split('/').map((v, i) => (i ? +v : v));
    if (kind === 'dem') for (let n = 1; z - n >= 5; n++) early(`dem/${z - n}/${x >> n}/${y >> n}`, need);
    else for (const k of books[kind].above(z, x, y)) early(`${kind}/${k}`, need);
  }
  return [...first].map(([key, t]) => ({ key, need: Math.max(0, t - (coarse(key) ? AHEAD : 0.8)), due: Math.max(0, t - 0.8) })); // 粗い写真は、使う時よりずっと先に取る
}
const shift = (v) => ({ ...v, zoom: v.zoom + SHIFT }), view = (camera, h) => shift(mapViewOf(camera, h, 85));
/** michiyuki に渡す地図。画角の分だけ縮尺をずらすほかは、地図そのもの。 */
const staged = (map) => new Proxy(map, { get: (m, k) => (k === 'jumpTo' ? (v) => m.jumpTo(shift(v)) : typeof m[k] === 'function' ? m[k].bind(m) : m[k]) });

/** 目の前の山が地平線にかかるなら、山の手前にもやを置かない。24km 先までの地面を、見ている向きに調べる。 */
function open({ lng, lat, alt, bearing }, ground) {
  const b = (bearing * Math.PI) / 180, k = Math.cos((lat * Math.PI) / 180), at = (d) => ground(lng + (Math.sin(b) * d) / 111 / k, lat + (Math.cos(b) * d) / 111) ?? 0;
  const rise = (list) => Math.max(...list.map((d) => (at(d) - alt) / (d * 1000)));
  const near = rise([3, 4.5, 6, 8, 10]) + 0.05, far = rise([14, 17, 20, 24]) - 0.02; // 遠い山は、目の高さよりはっきり高いときだけ(線路から見る富士山)
  return 1 - 0.8 * Math.min(1, Math.max(0, near / 0.04, far / 0.04));
}
/** 地図が描く地平線は、本当の地平線より少し手前で終わる。その縁を、もやで隠す。式は MapLibre の地平線と同じ。 */
function veilHorizon(map, pose, ground) {
  $('haze').style.opacity = open(pose, ground);
  const h = map.getCanvas().clientHeight, up = ((90 - map.getPitch()) * Math.PI) / 180, half = Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360);
  $('haze').style.transform = `translateY(${(h / 2) * (1 - Math.min(Math.tan(up) * 0.85, Math.tan(up - 0.0131)) / half)}px)`;
}

async function start() {
  const news = options.has('news') ? bulletin() : Promise.resolve(null); // 気象通報。ふだんは出さない(本人の方針、2026-12-25)。?news を付けたときだけ。飛行は、これを待たない
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 1. 粗い標高。地図の用意と同時に始める。
  const keys = around(plan.line, COARSE, 12), asked = keys.map((k) => ({ key: `dem/${k}`, need: -1 }));
  store.plan(asked);
  const map = new maplibregl.Map({ container: 'map', style, center: plan.line[0], zoom: 9, pitch: 70, maxPitch: 85, interactive: false, attributionControl: false, fadeDuration: 0, canvasContextAttributes: { antialias: false }, pixelRatio: Math.min(devicePixelRatio, 2), maxTileCacheSize: 400 });
  map.setVerticalFieldOfView(FOV);
  window.tobe.map = map;
  map.on('error', (e) => { (log.errors ??= []).length < 20 && log.errors.push(String(e.error?.message ?? e.error)); });
  const [{ ground, missing }] = await Promise.all([survey(keys, (k) => store.get(`dem/${k}`), COARSE, flight.exaggeration), new Promise((r) => map.once('style.load', r))]);
  mark('ground');
  if (missing.length) return stop(say.ground, say.again);

  // 2. 軌道にして、飛ぶ前に検査する。
  const made = compile(flight, plan.line, ground, { tilt }), viewport = { width: map.getCanvas().clientWidth, height: map.getCanvas().clientHeight };
  const tour = compileTour(made.script, { viewport, world: { ground } });
  mark('compiled');
  const room = made.eyes.map((e, i) => made.alt[i] - (ground(...e) ?? Infinity)), low = Math.min(...room);
  Object.assign(log, { seconds: tour.duration, clearance: Math.round(low), unknown: made.eyes.filter((e) => ground(...e) === null).length });
  Object.assign(window.tobe, { tour, made, ground });
  if (low < 300 || log.unknown || Math.abs(tour.duration - flight.seconds) > 0.05) return stop(say.unsafe, say.review);

  /** 高さに合わせて、写真を入れ替える。 */
  const height = (t) => made.heights[Math.min(made.heights.length - 1, Math.round(t / made.step))], laid = {};
  const lay = (t) => { for (const p of prints) { const o = Math.round(seen(p, height(t)) * 50) / 50; if (laid[p.id] === o) continue; if (!!laid[p.id] !== !!o || !(p.id in laid)) map.setLayoutProperty(p.id, 'visibility', o ? 'visible' : 'none'); if (o) map.setPaintProperty(p.id, 'raster-opacity', o); laid[p.id] = o; } };

  // 3. 使う順にタイルを取り、最後まで間に合う見込みになったら飛ぶ。待つのは6秒まで。
  map.setCenterClampedToGround(false);
  const list = needs(map, tour, height); log.planned = list.length; mark('planned');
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
  const note = notes(made.cues.map((c) => ({ ...c, name: c.name[lang] })), tour.duration); let handle = null, last = 0, caption = () => null;
  news.then((n) => { if (!n) return; const list = choose(n, (t) => made.eyes[Math.min(made.eyes.length - 1, Math.round(t / made.step))], tour.duration, made.cues.map((c, i) => ({ at: plan.sights[i].at, from: c.from }))); log.caption = list; if (!list.length) return; caption = captionAt(list); $('when').textContent = source(n); document.body.classList.add('news'); }).catch((e) => console.error(e));
  const frame = (t) => {
    const n = note(t), el = $('note'); el.style.opacity = n ? n.seen : 0; if (n && el.textContent !== n.name) el.textContent = n.name;
    const line = caption(t); $('news').style.opacity = line ? line.seen : 0; if (line && $('said').textContent !== line.text) { $('said').textContent = line.text; $('said').className = line.text.includes(' ') ? 'row' : ''; }
    $('bar').style.transform = `scaleX(${t / tour.duration})`;
    lay(t); veilHorizon(map, made.poses[Math.min(made.poses.length - 1, Math.round(t / made.step))], ground);
    const c = now(); if (last && log.frames.length < 20000) log.frames.push([+t.toFixed(2), +(c - last).toFixed(1)]); last = c;
  };
  const state = (s) => { document.body.dataset.state = s; $('go').setAttribute('aria-label', say[s] ?? ''); last = 0; };
  // ?info を付けると、飛び終えた後に数字を出す(実機で確かめるため)。
  const report = () => {
    const f = log.frames.filter(([, ms]) => ms < 2000).map(([, ms]) => ms).sort((a, b) => a - b), at = (p) => f[Math.floor(f.length * p)] ?? 0;
    log.sum = { wait_s: log.marks.ready / 1000, fps: Math.round(1000 / at(0.5)), slow5_ms: at(0.95), over50ms: f.filter((x) => x > 50).length, frames: f.length, tiles: log.planned, slipped: store.slipped(log.t0, 0.8), slipped_at: store.slipTimes(log.t0, 0.8), unplanned: store.count.unplanned, failed: store.count.failed, MB: +(store.count.bytes / 1e6).toFixed(1), clearance_m: log.clearance, screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}` };
    if (options.has('info')) { $('info').hidden = false; $('info').textContent = Object.entries(log.sum).map(([k, v]) => `${k} ${v}`).join('\n'); }
  };
  const fly = () => { log.t0 ??= now(); state('flying'); handle = playShots(staged(map), tour.script, { groundAt: ground, ignoreInput: () => true, onFrame: frame, onEnd: (r) => { if (r === 'done') { state('ended'); log.after ??= { ...store.count }; mark('done'); report(); } } }); };
  const press = () => { const s = document.body.dataset.state; if (s === 'flying') { handle.setRate(0); state('paused'); } else if (s === 'paused') { state('flying'); handle.setRate(1); } else if (s === 'ended' || s === 'waiting') fly(); };
  $('go').onclick = (e) => { e.stopPropagation(); press(); };
  $('map').onclick = () => { if (['flying', 'paused'].includes(document.body.dataset.state)) press(); };
  document.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target === document.body) { e.preventDefault(); press(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && document.body.dataset.state === 'flying') press(); });
  window.tobe.show = (t) => { if (!handle || document.body.dataset.state === 'ended') fly(); state('paused'); handle.setRate(0); handle.seek(t); }; window.tobe.play = () => handle.setRate(1);
  mark('fly');
  if (calm || document.hidden || options.has('wait')) { map.jumpTo(view(tour.sample(0).camera, viewport.height)); veilHorizon(map, made.poses[0], ground); state('waiting'); } else fly();
}
start().catch((e) => { console.error(e); stop(say.broke, `${say.again} (${e.message})`); });
