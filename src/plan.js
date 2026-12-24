// 計画: 頼みの地名を場所に、道を線に直す。飛べない頼みは、理由と直し方にして返す(画面も時刻の割り振りも知らない)。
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
  for (const k of ['from', 'to']) if (ends[k] && !ends[k].place) put(k, ask[k], ends[k]);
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
  const way = coast ? coastal(await shoreOf(from.shore), from, to, middle) : direct(from, to, middle);
  skipped.push(...way.astray.map((p) => p.name));
  if (!way.sights.length) way.sights = scenic(way, book, from, to, seconds(way.km), coast);
  const show = ({ name, at, kind }, a) => ({ name, at, kind, act: a });
  return { plan: { seconds: seconds(way.km), style: ask.style, line: way.line, land: way.land, km: Math.round(way.km), sights: [show(from, act(from)), ...way.sights.map((s) => show(s, s.act)), show(to, act(to))] }, skipped };
}

/** 見どころが書かれていないとき、道のそばの岬と市から、間が空くように選ぶ。 */
function scenic(way, book, from, to, seconds, coast) {
  const n = Math.min(Math.floor(seconds / 12), Math.floor(way.km / 60)), out = [];
  if (n < 1) return out;
  const near = way.place(book.all.filter((p) => (p.kind === 'cape' || p.ja.endsWith('市') || (!coast && ['mountain', 'lake'].includes(p.kind))) && !same(p, from) && !same(p, to)), coast ? 4 : 12);
  for (let k = 1; k <= n; k++) {
    const want = (way.km * k) / (n + 1), room = (way.km * 0.38) / (n + 1), fit = near.filter((p) => Math.abs(p.along - want) < room).sort((a, b) => score(a, want, room) - score(b, want, room))[0];
    if (fit) out.push({ ...fit, act: 'auto' });
  }
  return out;
}
const score = (p, want, room) => Math.abs(p.along - want) / room + (p.kind === 'cape' ? 0 : 0.7);


// 理由と直し方の言葉。
const list = (l, lang) => l.slice(0, 4).map((p) => labelOf(p, lang)).join(lang === 'ja' ? '、' : ' / ');
const ROLE = { ja: { from: '出発', to: '到着', see: '見どころ' }, en: { from: 'start', to: 'destination', see: 'sight' } };
const SAY = {
  ja: {
    cut: () => ['リンクが、途中で切れているようです。', '最後が end で終わるリンクを、まるごと開いてください。'],
    garbled: (w) => [`リンクの ${w.what} の字が、壊れています。`, '地名をローマ字で書いたリンクを、もう一度作ってもらってください。'],
    missing: (w) => [w.what === 'from' ? '出発する所が、書かれていません。' : '着く所が、書かれていません。', `リンクに ${w.what}=地名 を足してください。`],
    'along?': (w) => [`「${w.what}」に沿う飛び方は、まだありません。`, 'along は coast（海岸）か straight（まっすぐ）です。'],
    'style?': (w) => [`「${w.what}」という飛び方は、ありません。`, 'style は low（低く）か high（高く）です。'],
    'sec?': (w) => [`「${w.what}」秒では飛べません。`, 'sec は 15 から 180 までの数にしてください。'],
    'act?': (w) => [`「${w.what}」という見せ方は、ありません。`, '地名の後に付けられるのは :orbit（回り込む）か :pass（通り過ぎる）です。'],
    unknown: (w) => [`${ROLE.ja[w.role]}の「${w.what}」が、地名の表に見つかりません。`, w.list.length ? `近い名前: ${list(w.list, 'ja')}` : '市町村、岬、島、湖、山の名前で書いてください。日本の中だけを飛べます。'],
    many: (w) => [`「${w.what}」は、いくつもあります。`, `どれかを選んで書いてください: ${list(w.list, 'ja')}`],
    inland: (w) => [`「${w.what}」は、海岸から離れています。`, '海のそばの地名にするか、along=straight にしてください。'],
    apart: (w) => [`${w.a.name.ja}と${w.b.name.ja}は別の島なので、海岸でつながっていません。`, 'along=straight にすると、まっすぐ飛べます。'],
    nowhere: () => ['出発と到着が、同じ所です。', '到着を変えるか、島なら along=coast で一周にしてください。'],
    fast: (w) => [`${w.what}秒では、速すぎて景色が読めません。`, w.need > 180 ? '近い所どうしにしてください。' : `sec=${w.need} 以上にするか、近い所どうしにしてください。`],
  },
  en: {
    cut: () => ['This link seems to be cut off.', 'Open the whole link. It should finish with "end".'],
    garbled: (w) => [`The text for "${w.what}" in this link is damaged.`, 'Ask for the link again, with place names in plain English letters.'],
    missing: (w) => [w.what === 'from' ? 'This link has no starting place.' : 'This link has no destination.', `Add ${w.what}=place to the link.`],
    'along?': (w) => [`Flying along "${w.what}" is not available yet.`, 'along can be coast or straight.'],
    'style?': (w) => [`There is no style called "${w.what}".`, 'style can be low or high.'],
    'sec?': (w) => [`A flight cannot last "${w.what}" seconds.`, 'sec must be a number from 15 to 180.'],
    'act?': (w) => [`There is no "${w.what}" way to show a place.`, 'After a place name you can add :orbit or :pass.'],
    unknown: (w) => [`"${w.what}" (${ROLE.en[w.role]}) is not in the list of place names.`, w.list.length ? `Similar names: ${list(w.list, 'en')}` : 'Use the name of a city, cape, island, lake or mountain in Japan.'],
    many: (w) => [`There is more than one "${w.what}".`, `Please choose one: ${list(w.list, 'en')}`],
    inland: (w) => [`"${w.what}" is far from the coast.`, 'Choose a place by the sea, or use along=straight.'],
    apart: (w) => [`${w.a.name.en} and ${w.b.name.en} are on different islands, so no coast connects them.`, 'Use along=straight to fly directly.'],
    nowhere: () => ['The start and the destination are the same place.', 'Change the destination, or use along=coast to go around an island.'],
    fast: (w) => [`${w.what} seconds is too fast to see anything.`, w.need > 180 ? 'Choose places closer together.' : `Use sec=${w.need} or more, or choose places closer together.`],
  },
};
export const explain = (wrong, lang) => wrong.map((w) => { const [why, how] = SAY[lang][w.why](w); return { why, how }; });

/** 直し方が一つのリンクで済むなら、押せば飛べる形にする。おかしな所が二つ以上あるときは、出さない。 */
export function fixes(wrong, lang, search) {
  if (wrong.length !== 1) return [];
  const [w] = wrong, to = (label, key, value) => { const q = new URLSearchParams(search.replace(/&(amp;)+/g, '&')); q.set(key, value); q.delete('end'); return { label, href: `?${q}&end` }; }, ja = lang === 'ja';
  if (w.why === 'apart' || w.why === 'inland') return [to(ja ? 'まっすぐ飛ぶ' : 'Fly directly', 'along', 'straight')];
  if (w.why === 'fast' && w.need <= 180) return [to(ja ? `${w.need}秒で飛ぶ` : `Fly in ${w.need} seconds`, 'sec', w.need)];
  if (w.why === 'many' || w.why === 'unknown') return w.list.slice(0, 3).map((p) => to(labelOf(p, lang), w.role, labelOf(p, lang)));
  return [];
}

/** 頼みを、一文に戻す。開いた人が、何が飛ぶかを先に読める。 */
export function title({ sights, land, style, seconds }, lang) {
  const a = sights[0].name[lang], b = sights.at(-1).name[lang], high = style === 'high';
  if (lang === 'ja') return a === b ? `${a}の海岸線を、${seconds}秒で${high ? '高く' : '低く'}一周せよ` : `${a}から${b}まで、${land ? '海岸線を' : ''}${seconds}秒で${high ? '高く' : '低く'}飛べ`;
  return a === b ? `Fly ${high ? 'high' : 'low'} around the coast of ${a} in ${seconds} seconds` : `Fly ${high ? 'high' : 'low'} ${land ? 'along the coast ' : ''}from ${a} to ${b} in ${seconds} seconds`;
}
/** 寄れなかった見どころの知らせ。 */
export const leftOut = (skipped, lang) => (skipped.length ? (lang === 'ja' ? `地名の表にないか、道から遠いので、寄らなかった所: ${skipped.map((s) => s.ja ?? s).join('、')}` : `Not visited (not in the list of place names, or too far from the route): ${skipped.map((s) => s.en ?? s).join(', ')}`) : '');
