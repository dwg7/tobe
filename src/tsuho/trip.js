// 旅: 最新の気象通報を取り、各地の天気を訪ねる飛び方と、天気図をそろえる。リンクの中身は見ない。
import { load, seaAround } from '../journey.js';
import { latest } from './bulletin.js';
import { course, visits } from './course.js';
import { light } from '../album.js';
import { timing, rise, cover, draw, saying } from './chart.js';
import { symbol, drawable } from './symbol.js';

const SAY = {
  ja: { title: ([y, m, d]) => `気象通報\n${y}年${m}月${d}日 正午`, when: ([, m, d]) => `気象庁発表 ${m}月${d}日正午の気象通報`, none: '気象通報を取れませんでした。', odd: '気象通報を読めませんでした。', again: '電波のよい所で、もう一度開いてください。', later: '原稿の形が変わったのかもしれません。' },
  en: { title: ([y, m, d]) => `Japan's weather bulletin\nnoon, ${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, when: ([y, m, d]) => `JMA weather bulletin, noon JST, ${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')} (read in Japanese)`, none: 'The weather bulletin could not be loaded.', odd: 'The weather bulletin could not be read.', again: 'Please open this page again on a better connection.', later: 'Its format may have changed.' },
};
const LEAD = 1.3, TAIL = 0.9, FADE = 0.35;                  // 地点の言葉を、低くなる何秒前から、離れて何秒後まで出すか
const NOW = { duration: 0 };
const LAND = '#2b5a80', PAPER = '#0d2f52', GRID = '#ffffff2e';
/** 写真の細かさ。本当の遠さで決め、斜めに見る遠くほど粗くする。地図の部品は、目の高さを視点の中心から測る(中心は空中にある)ので、中心の高さ lift を足す。長さは、地図の幅を1とした値。 */
const lod = (zoom, flat, up, center, lift) => { const high = up + lift, d = Math.hypot(flat, high); return zoom + Math.log2(center / d) - 0.5 * Math.log2(Math.min(8, d / high)); };
const $ = (id) => document.getElementById(id);

export async function trip(_, lang, named) {
  const say = SAY[lang], stop = (why, how) => ({ stop: { why, how } });
  const [news, land] = await Promise.all([latest().catch((e) => { console.error(e); return undefined; }), load('chart.json')]);
  if (news === undefined) return stop(say.none, say.again);
  const list = news ? visits(news.rows) : []; if (list.length < 5) return stop(say.odd, say.later);
  named(say.title(news.date)); $('when').textContent = say.when(news.date); document.body.classList.add('news');
  const flight = course(list), chart = timing(news.news), g = $('chart').getContext('2d'), m = $('mark').getContext('2d');
  const grid = [...Array.from({ length: 19 }, (_, i) => [[60 + 10 * i, -20], [60 + 10 * i, 80]]), ...Array.from({ length: 11 }, (_, i) => [[60, -20 + 10 * i], [240, -20 + 10 * i]])];
  const shape = (type, coordinates) => ({ type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type, coordinates } } });
  let cues = [], name = null, faded = -1, clean = true, flat = false;

  /** 地点の名前と、その行。 */
  function station(t) {
    const i = cues.findIndex((c) => t >= c.from && t <= c.to), c = cues[i], seen = c ? Math.min(1, (t - c.from) / FADE, (c.to - t) / FADE) : 0;
    $('note').style.opacity = seen; $('mark').style.opacity = c && list[i].sky && drawable(list[i].sky) ? seen : 0;
    if (c && name !== i) { name = i; $('note').textContent = c.name[lang]; $('said').textContent = list[i].text; $('said').className = 'row'; m.setTransform(2, 0, 0, 2, 0, 0); m.clearRect(0, 0, 96, 96); if (list[i].sky && drawable(list[i].sky)) symbol(m, 48, 48, 10, list[i], '#fff', '#0d2f52cc'); }
    return seen;
  }
  return {
    plan: { line: flight.line }, left: '', flight, sea: await seaAround(flight.line),
    sheets: light, relief: 9, lod,
    sources: { land: shape('MultiPolygon', land), grid: shape('MultiLineString', grid) },
    layers: [{ id: 'paper', type: 'background', paint: { 'background-color': PAPER, 'background-opacity': 0, 'background-opacity-transition': NOW } }, { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': LAND, 'fill-opacity': 0, 'fill-opacity-transition': NOW, 'fill-antialias': false } }, { id: 'grid', type: 'line', source: 'grid', paint: { 'line-color': GRID, 'line-width': 1, 'line-opacity': 0, 'line-opacity-transition': NOW } }],
    after: { seconds: chart.seconds, view: rise, cover },
    /** 軌道が決まったら呼ぶ。地点の言葉を出す時を決める。 */
    set(made) { cues = made.cues.map((c, i, all) => ({ name: c.name, from: i ? c.from - LEAD : 0.3, to: i === all.length - 1 ? flight.seconds + 0.8 : c.to + TAIL })); },
    /** 時刻 t の言葉と天気図。 */
    show(t, map) {
      const after = t - flight.seconds, line = after > 0 ? saying(chart.words, after) : null, seen = station(t);
      $('news').style.opacity = 1; $('said').style.opacity = line ? line.seen : seen;
      if (line && $('said').textContent !== line.text) { $('said').textContent = line.text; $('said').className = ''; name = null; }
      const o = after > 0 ? cover(after) : 0; if (!!o !== flat) { flat = !!o; map.setTerrain(flat ? null : { source: 'dem', exaggeration: 1 }); } // 天気図は平ら。地形の上に重ねると、変わる途中の絵が残る
      if (o !== faded) { faded = o; map.setPaintProperty('paper', 'background-opacity', o); map.setPaintProperty('land', 'fill-opacity', o); map.setPaintProperty('grid', 'line-opacity', o); }
      if (!o && clean) return;
      const c = $('chart'), k = Math.min(devicePixelRatio, 2), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); clean = !o;
      if (o) draw(g, after, news, chart.marks, (p) => { const q = map.project(p); return [q.x, q.y]; });
    },
  };
}
