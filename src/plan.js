// 計画: 頼みの地名を場所に、道を線に直す。飛べない頼みは、理由と直し方にして返す(画面も時刻の割り振りも知らない)。
import { write } from './ask.js';
import { labelOf } from './place.js';
import { nameOf, pin, pinned } from './atlas.js';
import { around } from './circle.js';
import { PREF } from './rail.js';
import { LANDMARKS } from './airport.js';
import STOPS from './stops.js';
import { coastal, direct, flown, tracked } from './route.js';
const RAIL = { jr: 'JR', train: '鉄道', shinkansen: '新幹線' };
const same = (a, b) => a.id === b.id || a.ja === b.ja && a.pref === b.pref;

/** ask: read() の返り値。book: gazetteer()。shoreOf(番号): 島の輪を取る。railOf(): 線路の網(railway())を取る。air: 空港と読める出発と到着(airport.js の ends())。返り値は { plan, skipped: [寄れない見どころ] } か { wrong: [{ why, what, … }] }。 */
export async function planOf(ask, book, shoreOf, railOf, air) {
  if (RAIL[ask.along]) return byRail(ask, book, await railOf());
  const wrong = [...ask.wrong], skipped = [], coast = ask.along === 'coast', put = (role, text, r) => wrong.push(r.abroad ? { why: 'abroad', what: text, role } : r.many ? { why: 'many', what: text, role, list: r.many } : r.elsewhere ? { why: 'inland', what: text, role } : { why: r.vague ? 'vague' : 'unknown', what: text, role, list: r.like });
  const beach = (p) => p.shore >= 0 && p.off < 30;          // 海岸に沿うなら、海の近くの所だけ
  const lone = !!ask.from && ask.from === ask.to;             // 行き先が一つだけ
  if (lone) { const r = book.find(ask.from); if (r.many) return { wrong: [...ask.wrong, { why: 'many', what: ask.from, role: 'from', list: r.many }] }; if (r.place && !ringed(r.place)) return ask.wrong.length ? { wrong } : { plan: single(ask, r.place), skipped }; } // 島の海岸を一周するのでなければ、その所を回り込む
  const ends = { from: air?.from ? { place: air.from } : ask.from && book.find(ask.from, coast ? beach : undefined), to: air?.to ? { place: air.to } : ask.to && book.find(ask.to, coast ? beach : undefined) };
  // 片方が決まっていれば、もう片方は、同じ島にあるほうを選ぶ。
  if (coast) for (const [a, b] of [['from', 'to'], ['to', 'from']]) if (ends[a]?.place && ends[b]?.many) { const isle = book.find(ask[b], (p) => beach(p) && p.shore === ends[a].place.shore); if (isle.place) ends[b] = isle; }
  // 片方が決まっていれば、もう片方は、飛び抜けて近いほうを選ぶ(岡山から豊島)。
  for (const [a, b] of [['from', 'to'], ['to', 'from']]) if (ends[a]?.place && ends[b]?.many) { const c = ends[a].place.at, away = (p) => 90 * Math.hypot(p.at[0] - c[0], p.at[1] - c[1]), [p, q] = [...ends[b].many].sort((x, y) => away(x) - away(y)); if (away(p) < 150 && away(q) > 4 * away(p)) ends[b] = { place: p }; }
  for (const k of ask.from === ask.to ? ['from'] : ['from', 'to']) if (ends[k] && !ends[k].place) put(k, ask[k], ends[k]);
  const from = ends.from?.place, to = ends.to?.place;
  if (from && to) {
    if (coast && from.shore !== to.shore) wrong.push({ why: 'apart', a: from, b: to });
    if (!coast && same(from, to) && !ask.see.length) wrong.push({ why: 'nowhere', what: ask.from });
  }

  // 見どころ。同じ名前がいくつもあれば、出発と到着を結ぶあたりにいちばん近いものにする。
  const sights = [];
  for (const { name, act } of ask.see) {
    const found = book.match(name); if (sights.length && found.length && found.every((p) => p.kind === 'pref') && /^[a-z]/i.test(name)) continue; // 「Abashiri, Hokkaido」の後ろ半分
    if (!from || !to) continue;
    const off = (p) => Math.hypot(p.at[0] - from.at[0], p.at[1] - from.at[1]) + Math.hypot(p.at[0] - to.at[0], p.at[1] - to.at[1]), r = book.along(name, (p) => 90 * off(p));
    if (r.place) sights.push({ ...r.place, act }); else skipped.push(name); // 見どころが一つ欠けても、道は飛べる
  }
  if (wrong.length || !from || !to) return { wrong };

  const seconds = lasting(ask);
  const act = (p) => sights.find((s) => same(s, p))?.act ?? 'auto', middle = sights.filter((s, i) => !same(s, from) && !same(s, to) && sights.findIndex((x) => same(x, s)) === i);
  let way = coast ? coastal(await shoreOf(from.shore), from, to, middle) : air?.from || air?.to ? flown(from, to, middle) : direct(from, to, middle);
  skipped.push(...way.astray.map((p) => p.name));
  if (!way.sights.length) way.sights = way.runways ? below(way, book, from, to) : scenic(way, book, from, to, seconds(way.km), coast);
  if (!coast && !way.runways && way.sights.some((s) => s.d > 12)) way = direct(from, to, way.sights); // 遠くの見どころを選んだら、そこを通る道に引き直す
  const show = ({ name, at, kind }, a) => ({ name, at, kind: KEEP.has(kind) ? kind : 'town', act: a, ...(KEEP.has(kind) || kind === 'town' ? {} : { small: true }) }), field = (p, a, k) => ({ ...show(p, a), ...(way.runways?.[k] ? { runway: way.runways[k] } : {}) });
  return { plan: { seconds: seconds(way.km), style: ask.style, line: way.line, land: way.land, km: Math.round(way.km), sights: [field(from, act(from), 'from'), ...way.sights.map((s) => show(s, s.act)), field(to, act(to), 'to')] }, skipped };
}

const lasting = (ask) => (km) => ask.seconds ?? Math.min(90, Math.max(30, 5 * Math.round((20 + km / 30) / 5)));

/** 線路に沿う計画。出発と到着は駅にする。町や英字の名前なら、いちばん近い駅。 */
function byRail(ask, book, rails) {
  const by = ask.along, wrong = [...ask.wrong], skipped = [], gap = (a, b) => Math.hypot((a[0] - b[0]) * 90, (a[1] - b[1]) * 111);
  const prefs = [...new Set(book.all.map((p) => p.pref))].filter(Boolean);
  /** 書かれた名前に合う駅。返り値は { list, place, r }。 */
  const look = (written) => {
    const { name: text, at } = pinned(written);
    const pref = prefs.find((n) => text.startsWith(n) && text.length > n.length), name = pref ? text.slice(pref.length) : text, shin = /^shin[\s-]+(.+)$/i.exec(text);
    const list = rails.find(name, by).map((s) => dress(s, book)).filter((s) => !pref || s.pref === pref); if (list.length) return { list: at ? [list.reduce((a, b) => (gap(b.at, at) < gap(a.at, at) ? b : a))] : list };
    const flat = (s) => s.toLowerCase().replace(/[^a-z]|(?:station|sta)$/g, ''), own = STOPS.find(([en]) => flat(en) === flat(text)), called = own && rails.find(own[1], by)[0]; if (called) return { list: [{ ...dress(called, book), roman: own[0], name: { ja: called.ja, en: own[0] } }] };
    if (shin) { const p = book.find(shin[1]).place, s = p && rails.find(`新${p.name.ja}`, by)[0]; if (s) return { list: [{ ...dress(s, book), name: { ja: s.ja, en: `Shin-${p.name.en}` } }] }; }
    const r = book.find(at ? written : text.replace(/(?:駅|[\s-]+sta(?:tion)?)$/i, '')); if (!r.place) return { list: [], r };
    const s = rails.near(r.place.at, by, [r.place.name.ja, r.place.ja]); return { list: s ? [dress(s, book, r.place)] : [], r, place: r.place };
  };
  /** 同じ名前の駅がいくつもあれば、もう片方のすぐ近く(60km)の駅、次に、その名前の市の駅を選ぶ。 */
  const settle = (text, list, other) => {
    if (list.length < 2) return list[0];
    const close = other ? list.filter((s) => gap(s.at, other.at) < 60 && gap(s.at, other.at) > 1) : []; if (close.length === 1) return close[0];
    const city = book.find(text, (p) => p.ja.endsWith('市')).place, home = city && list.filter((s) => gap(s.at, city.at) < 15); return home?.length === 1 ? home[0] : undefined;
  };
  const known = () => ['from', 'to'].every((k) => book.find(ask[k]).place); // 線路をやめても、地名として飛べるか
  const found = {}; for (const k of ['from', 'to']) if (ask[k]) found[k] = look(ask[k]);
  const only = (k) => (found[k]?.list.length === 1 ? found[k].list[0] : undefined), ends = {};
  for (const [k, o] of [['from', 'to'], ['to', 'from']]) {
    const f = found[k]; if (!f) continue;
    ends[k] = settle(ask[k], f.list, only(o)); if (ends[k]) continue;
    wrong.push(f.list.length ? { why: 'many', what: ask[k], role: k, list: f.list } : f.place ? { why: 'nostation', what: ask[k], role: k, by, air: known() } : f.r.many ? { why: 'many', what: ask[k], role: k, list: f.r.many } : { why: f.r.vague ? 'vague' : 'unknown', what: ask[k], role: k, list: f.r.like ?? [] });
  }
  const { from, to } = ends; if (from && to && gap(from.at, to.at) < 0.5) wrong.push({ why: 'nowhere', what: ask.from });
  if (wrong.length || !from || !to) return { wrong };

  // 途中に書かれた駅は、通る。駅でない所(湖、岬、山)は、そばを通るときに見る。
  const stops = [], sights = [], away = (p) => gap(p.at, from.at) + gap(p.at, to.at);
  for (const { name, act } of ask.see) {
    const s = rails.find(nameOf(name), by).map((x) => dress(x, book)).sort((a, b) => away(a) - away(b))[0], p = book.along(name, (x) => 90 * Math.hypot(x.at[0] - from.at[0], x.at[1] - from.at[1]) + 90 * Math.hypot(x.at[0] - to.at[0], x.at[1] - to.at[1])).place;
    const at = s && (!p || gap(s.at, p.at) < 30 || away(s) < away(p)) ? s : p && p.kind === 'town' ? { ...(rails.near(p.at, by, [p.name.ja]) ?? { at: p.at }), ...{ name: p.name, kind: p.kind, id: p.id, pref: p.pref, ja: p.ja } } : p;
    if (!at) { skipped.push(name); continue; }
    if (at.nodes) stops.push(at); sights.push({ ...at, act });
  }
  const r = rails.route(from, to, stops, by); if (!r) return { wrong: [{ why: 'norail', a: from, b: to, by, air: known() }] };
  const way = tracked(r.line, sights.filter((s, i) => !same(s, from) && !same(s, to) && sights.findIndex((x) => same(x, s)) === i)), seconds = lasting(ask)(way.km);
  // 駅や町は、線路が通る所だけ。山や湖は、車窓から見える近さまで。
  const passed = (p) => p.d <= (p.kind === 'town' ? 5 : 40); skipped.push(...[...way.astray, ...way.sights.filter((p) => !passed(p))].map((p) => p.name)); way.sights = way.sights.filter(passed);
  // 間が空くと、高く上がって線路が見えなくなる。空いた所には、沿線の町を足す。
  const more = scenic(way, book, from, to, seconds, true, 25).filter((p) => way.sights.every((s) => Math.abs(s.along - p.along) > 30));
  way.sights = [...way.sights, ...more].sort((a, b) => a.along - b.along);
  // 回らずに、線路の上を通る。離れた山や湖は、車窓のように、線路の上から見る。
  const show = ({ name, at, kind, d }, act) => ({ name, at, kind, act: act === 'auto' ? 'along' : act, ...(act === 'auto' && kind !== 'town' && d > 1 ? { look: at } : {}) });
  return { plan: { seconds, style: ask.style, rail: by, track: r.line, line: way.line, land: null, km: Math.round(way.km), sights: [show(from, 'auto'), ...way.sights.map((s) => show(s, s.act)), { ...show(to, 'auto'), small: true }] }, skipped };
}
/** 駅を、地名と同じ形にする。place: もとになった町(あれば)。英語の名前は、同じ名前の町から借りる。 */
function dress(s, book, place) {
  const p = place ?? book.match(s.ja).find((x) => Math.hypot(x.at[0] - s.at[0], x.at[1] - s.at[1]) < 0.3), own = p?.name.ja === s.ja || p?.ja === s.ja;
  return { ...s, id: `駅${s.n}`, kind: 'town', pref: PREF[s.pref - 1], prefEn: p?.prefEn ?? '', roman: own ? p.name.en : s.ja, name: { ja: s.ja, en: own ? p.name.en : s.ja }, ja: `${s.ja}駅` };
}

const KEEP = new Set(['cape', 'peninsula', 'mountain', 'island', 'lake', 'pref', 'sea', 'river', 'pass', 'region', 'village']); // 城や寺や駅は、町と同じように見せる
const MAIN = ['本州', '北海道', '九州', '四国'];
/** 海岸を一周できる島か。本州などの一部である所(桜島など)は、そこだけを回り込む。 */
const ringed = (p) => p.shore >= 0 && (p.shore < MAIN.length ? MAIN.includes(p.ja) : p.kind === 'island' || p.ja === '沖縄県');
/** 行き先が一つだけの計画。 */
function single(ask, p) {
  const seconds = ask.seconds ?? 30, sight = { name: p.name, at: p.at, kind: p.kind, act: 'orbit' }, { line, km } = around({ ...sight, style: ask.style });
  return { circle: true, seconds, style: ask.style, line, land: null, km: Math.round(km), sights: [sight] };
}

/** 見どころが書かれていないとき、道のそばの岬と市から、間が空くように選ぶ。 */
function scenic(way, book, from, to, seconds, coast, every = 60) {
  const n = Math.min(Math.floor(seconds / 12), Math.floor(way.km / every)), out = [];
  if (n < 1) return out;
  const far = coast ? 4 : Math.min(80, Math.max(12, (way.km - 300) / 15)); // 長い道は海の上を行くことがあるので、道のりに応じて遠くまで探す
  const near = way.place(book.all.filter((p) => (p.kind === 'cape' || p.ja.endsWith('市') || (!coast && ['mountain', 'lake'].includes(p.kind))) && !same(p, from) && !same(p, to)), far);
  for (let k = 1; k <= n; k++) {
    const want = (way.km * k) / (n + 1), room = (way.km * 0.38) / (n + 1), fit = near.filter((p) => Math.abs(p.along - want) < room).sort((a, b) => score(a, want, room, far) - score(b, want, room, far))[0];
    if (fit) out.push({ ...fit, act: 'auto' });
  }
  return out;
}
/** 空の旅は、頼まれなければ寄り道しない。下に見える、よく知られた所の名前だけを出す。両端に近い所は、離陸と着陸に忙しいので除く。 */
function below(way, book, from, to) {
  const out = [], near = way.place(book.all.filter((p) => LANDMARKS.has(p.ja) && !same(p, from) && !same(p, to)), 45).filter((p) => p.along > 60 && p.along < way.km - 60);
  for (const p of near.sort((a, b) => a.d - b.d)) if (out.length < 4 && out.every((q) => Math.abs(q.along - p.along) > Math.max(70, way.km * 0.17))) out.push({ ...p, act: 'pass' });
  return out.sort((a, b) => a.along - b.along);
}
const score = (p, want, room, far) => Math.abs(p.along - want) / room + (far > 12 ? p.d / far : 0) + (p.kind === 'cape' ? 0 : 0.7);


// 理由と直し方の言葉。
const ROLE = { ja: { from: '出発', to: '到着', see: '見どころ' }, en: { from: 'start', to: 'destination', see: 'sight' } };
const SAY = {
  ja: {
    cut: () => ['リンクが、途中で切れているようです。', '最後が「飛べ」で終わるリンクを、まるごと開いてください。'],
    garbled: () => ['リンクの字が、途中で壊れています。', 'リンクを、もう一度作ってもらってください。'],
    old: () => ['このリンクは、前の書き方です。', '「自分のツアーを頼む」から、新しい説明で作り直してください。'],
    missing: (w) => (w.what === 'from' ? ['出発する所が、書かれていません。', '「根室から」のように足してください。'] : ['着く所が、書かれていません。', '「稚内まで」のように足してください。']),
    norail: (w) => [`${w.a.name.ja}から${w.b.name.ja}まで、${RAIL[w.by]}の線路ではつながっていません。`, w.air ? 'まっすぐなら飛べます。' : '線路のつながる駅にしてください。'],
    nostation: (w) => [`「${w.what}」の近くに、${w.by === 'train' ? '' : 'JRの'}駅が見つかりません。`, w.air ? '駅のある町にするか、まっすぐ飛んでください。' : '駅のある町にしてください。'],
    'way?': (w) => [`「${w.what}」に沿う飛び方は、まだありません。`, '「海岸線を」「JRで」「鉄道で」「まっすぐ」と書けます。'],
    'sec?': (w) => [`「${w.what}」では飛べません。`, '15秒から180秒までにしてください。'],
    unknown: (w) => [`${ROLE.ja[w.role]}の「${nameOf(w.what)}」が、どこか分かりません。`, w.list.length ? 'この中に、行きたい所はありますか。' : `生成AIに「${nameOf(w.what)}の位置も添えて」と頼み直してください。`],
    vague: (w) => [`${ROLE.ja[w.role]}の「${w.what}」だけでは、どこか決められません。`, `${w.list.length ? 'この中になければ、' : ''}生成AIに「${w.what}の位置も添えて」と頼み直してください。`],
    abroad: (w) => [`「${nameOf(w.what)}」は、日本の外のようです。`, '日本の中だけを飛べます。'],
    many: (w) => [`「${w.what}」は、いくつもあります。`, 'どれかを選んでください。'],
    inland: (w) => [`「${w.what}」は、海岸から離れています。`, '海のそばの地名にするか、まっすぐ飛んでください。'],
    apart: (w) => [`${w.a.name.ja}と${w.b.name.ja}は別の島なので、海岸でつながっていません。`, 'まっすぐなら飛べます。'],
    nowhere: () => ['出発と到着が、同じ所です。', '到着を変えるか、島なら「〜を一周」と書いてください。'],
    fast: (w) => [`${w.what}秒では、速すぎて景色が読めません。`, w.need > 180 ? (w.bare ? '見どころを道の近くから選び直せば、飛べます。' : '近い所どうしにしてください。') : `${w.need}秒あれば飛べます。`],
  },
  en: {
    cut: () => ['This link seems to be cut off.', 'Open the whole link. It should finish with "fly".'],
    garbled: () => ['The text of this link is damaged.', 'Ask for the link again.'],
    old: () => ['This link is written in the old form.', 'Use "Make your own" to get the new instructions.'],
    missing: (w) => (w.what === 'from' ? ['This link has no starting place.', 'Add one, such as "from-Nemuro".'] : ['This link has no destination.', 'Add one, such as "to-Wakkanai".']),
    norail: (w) => [`No ${w.by === 'train' ? 'railway' : 'JR line'} connects ${w.a.name.en} and ${w.b.name.en}.`, w.air ? 'You can fly directly.' : 'Choose stations that a railway connects.'],
    nostation: (w) => [`There is no ${w.by === 'train' ? '' : 'JR '}station near "${w.what}".`, w.air ? 'Choose a town with a station, or fly directly.' : 'Choose a town with a station.'],
    'way?': (w) => [`Flying by "${w.what}" is not available yet.`, 'You can write "along-the-coast", "by-JR", "by-train" or "straight".'],
    'sec?': (w) => [`A flight cannot last "${w.what}".`, 'Choose from 15 to 180 seconds.'],
    unknown: (w) => [`I do not know where "${nameOf(w.what)}" (${ROLE.en[w.role]}) is.`, w.list.length ? 'Did you mean one of these?' : `Ask the AI again, adding "include the position of ${nameOf(w.what)}".`],
    vague: (w) => [`"${w.what}" (${ROLE.en[w.role]}) does not say which one.`, `${w.list.length ? 'If it is not one of these, ask' : 'Ask'} the AI again, adding "include the position of ${w.what}".`],
    abroad: (w) => [`"${nameOf(w.what)}" seems to be outside Japan.`, 'You can fly within Japan only.'],
    many: (w) => [`There is more than one "${w.what}".`, 'Please choose one.'],
    inland: (w) => [`"${w.what}" is far from the coast.`, 'Choose a place by the sea, or fly directly.'],
    apart: (w) => [`${w.a.name.en} and ${w.b.name.en} are on different islands, so no coast connects them.`, 'You can fly directly.'],
    nowhere: () => ['The start and the destination are the same place.', 'Change the destination, or write "around-" and the name of an island.'],
    fast: (w) => [`${w.what} seconds is too fast to see anything.`, w.need > 180 ? (w.bare ? 'Choose sights closer to the route.' : 'Choose places closer together.') : `It takes ${w.need} seconds.`],
  },
};
export const explain = (wrong, lang) => wrong.map((w) => { const [why, how] = SAY[lang][w.why](w); return { why, how }; });

/** 直し方が一つのリンクで済むなら、押せば飛べる形にする。おかしな所が二つ以上あるときは、出さない。 */
export function fixes(wrong, lang, ask) {
  if (wrong.length !== 1) return [];
  const [w] = wrong, ja = lang === 'ja', to = (label, change) => ({ label, href: write({ ...ask, ...change }, lang) });
  if (w.why === 'cut' && ask.from && ask.to) return [to(ja ? 'このまま飛ぶ' : 'Fly anyway', {})];
  if (w.why === 'way?' && /線$|line$/i.test(w.what) && ask.from && ask.to) return [to(ja ? 'JRで飛ぶ' : 'Fly by JR', { along: 'jr' }), to(ja ? '鉄道で飛ぶ' : 'Fly by train', { along: 'train' })];
  if (w.air === false) return [];
  if (['apart', 'inland', 'norail', 'nostation', 'way?'].includes(w.why) && ask.from && ask.to) return [to(ja ? 'まっすぐ飛ぶ' : 'Fly directly', { along: 'straight' })];
  if (w.why === 'fast' && w.need <= 180) return [to(ja ? `${w.need}秒で飛ぶ` : `Fly in ${w.need} seconds`, { seconds: w.need })];
  if (w.why === 'fast' && w.bare) return [to(ja ? '見どころを任せて飛ぶ' : 'Let the page choose the sights', { see: [] })];
  if (['many', 'unknown', 'vague'].includes(w.why)) return w.list.slice(0, 3).map((p) => { const text = p.pin ? pin(p) : labelOf(p, lang), label = labelOf(p, lang) + (p.note ? (lang === 'ja' ? `（${p.note}）` : ` (${p.note})`) : ''); return to(label, ask.from === ask.to ? { from: text, to: text } : { [w.role]: text }); });
  return [];
}

/** 頼みを、一文に戻す。開いた人が、何が飛ぶかを先に読める。 */
export function title({ sights, land, rail, style, seconds, circle }, lang) {
  if (circle) return lang === 'ja' ? `${sights[0].name.ja}を、${seconds}秒で回って見せよ` : `Circle ${sights[0].name.en} in ${seconds} seconds`;
  const a = sights[0].name[lang], b = sights.at(-1).name[lang], how = { low: ['低く', 'low '], high: ['高く', 'high '] }[style] ?? ['', '']; // 頼まれていない高さは、言わない
  if (lang === 'ja') return a === b ? `${a}の海岸線を、${seconds}秒で${how[0]}一周せよ` : `${a}から${b}まで、${land ? '海岸線を' : rail ? `${RAIL[rail]}の線路を` : ''}${seconds}秒で${how[0]}飛べ`;
  return a === b ? `Fly ${how[1]}around the coast of ${a} in ${seconds} seconds` : `Fly ${how[1]}${land ? 'along the coast ' : rail ? `along the ${{ jr: 'JR line', train: 'railway', shinkansen: 'Shinkansen' }[rail]} ` : ''}from ${a} to ${b} in ${seconds} seconds`;
}
/** 寄れなかった見どころの知らせ。 */
export const leftOut = (skipped, lang) => (skipped.length ? (lang === 'ja' ? `場所が分からないか、道から遠いので、寄らなかった所: ${skipped.map((s) => s.ja ?? nameOf(s)).join('、')}` : `Not visited (place unknown, or too far from the route): ${skipped.map((s) => s.en ?? nameOf(s)).join(', ')}`) : '');
/** 時間が足りずに見せられない見どころの知らせ。more: 全部見える秒数(なければ、秒数の問題ではない)。 */
export const missed = (names, seconds, more, lang) => (names.length ? { text: lang === 'ja' ? `${more ? `${seconds}秒では、` : ''}見せられなかった所: ${names.map((n) => n.ja).join('、')}` : `Not shown${more ? ` in ${seconds} seconds` : ''}: ${names.map((n) => n.en).join(', ')}`, label: more ? (lang === 'ja' ? `${more}秒で、ぜんぶ見る` : `See it all in ${more} seconds`) : '' } : null);
/** 空の旅の断り。 */
export const aloft = (lang) => (lang === 'ja' ? '滑走路の位置と向きは、実物に合わせました。空の道は、実際の航路ではありません。' : 'The runways are real. The route between them is not an actual flight path.');
