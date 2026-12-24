// 計画: 頼みの地名を場所に、道を線に直す。飛べない頼みは、理由と直し方にして返す(画面も時刻の割り振りも知らない)。
import { write } from './ask.js';
import { labelOf } from './place.js';
import { coastal, direct } from './route.js';
const same = (a, b) => a.id === b.id || a.ja === b.ja && a.pref === b.pref;

/** ask: read() の返り値。book: gazetteer()。shoreOf(番号): 島の輪を取る。返り値は { plan, skipped: [寄れない見どころ] } か { wrong: [{ why, what, … }] }。 */
export async function planOf(ask, book, shoreOf) {
  const wrong = [...ask.wrong], skipped = [], coast = ask.along === 'coast', put = (role, text, r) => wrong.push(r.many ? { why: 'many', what: text, role, list: r.many } : r.elsewhere ? { why: 'inland', what: text, role } : { why: 'unknown', what: text, role, list: r.like });
  const beach = (p) => p.shore >= 0 && p.off < 30;          // 海岸に沿うなら、海の近くの所だけ
  const ends = { from: ask.from && book.find(ask.from, coast ? beach : undefined), to: ask.to && book.find(ask.to, coast ? beach : undefined) };
  // 片方が決まっていれば、もう片方は、同じ島にあるほうを選ぶ。
  if (coast) for (const [a, b] of [['from', 'to'], ['to', 'from']]) if (ends[a]?.place && ends[b]?.many) { const isle = book.find(ask[b], (p) => beach(p) && p.shore === ends[a].place.shore); if (isle.place) ends[b] = isle; }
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

  const seconds = (km) => ask.seconds ?? Math.min(90, Math.max(30, 5 * Math.round((20 + km / 30) / 5)));
  const act = (p) => sights.find((s) => same(s, p))?.act ?? 'auto', middle = sights.filter((s, i) => !same(s, from) && !same(s, to) && sights.findIndex((x) => same(x, s)) === i);
  let way = coast ? coastal(await shoreOf(from.shore), from, to, middle) : direct(from, to, middle);
  skipped.push(...way.astray.map((p) => p.name));
  if (!way.sights.length) way.sights = scenic(way, book, from, to, seconds(way.km), coast);
  if (!coast && way.sights.some((s) => s.d > 12)) way = direct(from, to, way.sights); // 遠くの見どころを選んだら、そこを通る道に引き直す
  const show = ({ name, at, kind }, a) => ({ name, at, kind, act: a });
  return { plan: { seconds: seconds(way.km), style: ask.style, line: way.line, land: way.land, km: Math.round(way.km), sights: [show(from, act(from)), ...way.sights.map((s) => show(s, s.act)), show(to, act(to))] }, skipped };
}

/** 見どころが書かれていないとき、道のそばの岬と市から、間が空くように選ぶ。 */
function scenic(way, book, from, to, seconds, coast) {
  const n = Math.min(Math.floor(seconds / 12), Math.floor(way.km / 60)), out = [];
  if (n < 1) return out;
  const far = coast ? 4 : Math.min(80, Math.max(12, (way.km - 300) / 15)); // 長い道は海の上を行くことがあるので、道のりに応じて遠くまで探す
  const near = way.place(book.all.filter((p) => (p.kind === 'cape' || p.ja.endsWith('市') || (!coast && ['mountain', 'lake'].includes(p.kind))) && !same(p, from) && !same(p, to)), far);
  for (let k = 1; k <= n; k++) {
    const want = (way.km * k) / (n + 1), room = (way.km * 0.38) / (n + 1), fit = near.filter((p) => Math.abs(p.along - want) < room).sort((a, b) => score(a, want, room, far) - score(b, want, room, far))[0];
    if (fit) out.push({ ...fit, act: 'auto' });
  }
  return out;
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
    rail: () => ['鉄道に沿う飛び方は、まだありません。', 'いまは、海岸に沿うか、まっすぐ飛べます。'],
    'way?': (w) => [`「${w.what}」に沿う飛び方は、まだありません。`, '「海岸線を」か「まっすぐ」と書けます。'],
    'sec?': (w) => [`「${w.what}」では飛べません。`, '15秒から180秒までにしてください。'],
    unknown: (w) => [`${ROLE.ja[w.role]}の「${w.what}」が、地名の表に見つかりません。`, w.list.length ? 'この中に、行きたい所はありますか。' : '市町村、岬、島、湖、山の名前で書いてください。日本の中だけを飛べます。'],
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
    rail: () => ['Following a railway is not available yet.', 'For now you can follow the coast or go straight.'],
    'way?': (w) => [`Flying by "${w.what}" is not available yet.`, 'You can write "along-the-coast" or "straight".'],
    'sec?': (w) => [`A flight cannot last "${w.what}".`, 'Choose from 15 to 180 seconds.'],
    unknown: (w) => [`"${w.what}" (${ROLE.en[w.role]}) is not in the list of place names.`, w.list.length ? 'Did you mean one of these?' : 'Use the name of a city, cape, island, lake or mountain in Japan.'],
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
  if (['apart', 'inland', 'rail', 'way?'].includes(w.why) && ask.from && ask.to) return [to(ja ? 'まっすぐ飛ぶ' : 'Fly directly', { along: 'straight' })];
  if (w.why === 'fast' && w.need <= 180) return [to(ja ? `${w.need}秒で飛ぶ` : `Fly in ${w.need} seconds`, { seconds: w.need })];
  if (w.why === 'fast' && w.bare) return [to(ja ? '見どころを任せて飛ぶ' : 'Let the page choose the sights', { see: [] })];
  if (w.why === 'many' || w.why === 'unknown') return w.list.slice(0, 3).map((p) => to(labelOf(p, lang), ask.from === ask.to ? { from: labelOf(p, lang), to: labelOf(p, lang) } : { [w.role]: labelOf(p, lang) }));
  return [];
}

/** 頼みを、一文に戻す。開いた人が、何が飛ぶかを先に読める。 */
export function title({ sights, land, style, seconds }, lang) {
  const a = sights[0].name[lang], b = sights.at(-1).name[lang], how = { low: ['低く', 'low '], high: ['高く', 'high '] }[style] ?? ['', '']; // 頼まれていない高さは、言わない
  if (lang === 'ja') return a === b ? `${a}の海岸線を、${seconds}秒で${how[0]}一周せよ` : `${a}から${b}まで、${land ? '海岸線を' : ''}${seconds}秒で${how[0]}飛べ`;
  return a === b ? `Fly ${how[1]}around the coast of ${a} in ${seconds} seconds` : `Fly ${how[1]}${land ? 'along the coast ' : ''}from ${a} to ${b} in ${seconds} seconds`;
}
/** 寄れなかった見どころの知らせ。 */
export const leftOut = (skipped, lang) => (skipped.length ? (lang === 'ja' ? `地名の表にないか、道から遠いので、寄らなかった所: ${skipped.map((s) => s.ja ?? s).join('、')}` : `Not visited (not in the list of place names, or too far from the route): ${skipped.map((s) => s.en ?? s).join(', ')}`) : '');
