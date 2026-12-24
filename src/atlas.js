// 地図帳: 書かれた場所を、何段かで決める(画面も通信も知らない)。
//   1. 地名の表(place.js)  2. 名所と区の表(data/spot.json)と、その呼び名(called.js)  3. 駅  4. 書いた人が添えた位置(名前@緯度,経度)
// 表にある所は表の位置を使い、添えられた位置は、同じ名前の中から選ぶためと、表にない所のために使う。生成AIの位置は、有名でない所では数十 km ずれることがある。
import { ja as tidy } from './place.js';
import STOPS from './stops.js';
const CLOSE = 30, SEA = 45;                                 // 添えられた位置と表の位置が、同じ所と見なせる離れ(km)。いちばん近い地名からこれより遠ければ、日本の外
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111.13);
const flat = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\b|mount\b/g, (m) => (m === 'the' ? '' : 'mt')).replace(/[^a-z0-9]/g, '');
const HALT = /駅$|[\s-]station$/i;                          // 「東京駅」は、東京都ではなく駅を指す
// 同じ名前がいくつもあっても、ふつうはそこを指すもの。
const KNOWN = { 松島: '宮城県松島町', Matsushima: '宮城県松島町', Tsushima: '長崎県対馬', Teshima: '香川県豊島', Enoshima: '神奈川県江の島' }, known = (text) => KNOWN[text] ?? text;
const isJa = (s) => /[\u3040-\u30ff\u3400-\u9fff]/.test(s);

/** 「名前@緯度,経度」を分ける。緯度と経度が逆でも、日本では値が重ならないので直せる。 */
export function pinned(text) {
  const m = /^(.*?)@(-?[\d.]+),(-?[\d.]+)$/.exec(text); if (!m) return { name: text, at: null };
  const [a, b] = [+m[2], +m[3]]; return { name: m[1].trim(), at: a > 90 && b < 90 ? [a, b] : [b, a] };
}
export const nameOf = (text) => pinned(text).name;

const KINDS = [['cape', /(岬|崎|埼|鼻)$|^cape\b|\bcape$/i], ['peninsula', /半島$|peninsula$/i], ['island', /島$|\bisland$/i], ['lake', /[湖沼池潟]$|^lake\b|\blake$/i], ['mountain', /[山岳峰]$|^(mt|mount)\b/i]];
const EN = [[/^(.+?)[\s-]+castle$/i, '城'], [/^(.+?)[\s-]+(?:onsen|hot springs?)$/i, '温泉'], [/^(.+?)[\s-]+airport$/i, '空港'], [/^(.+?)[\s-]+dam$/i, 'ダム']];

/** book: gazetteer()。called: [[正式な名前, 日本語の呼び名, 英語の名前], …] */
export function atlas(book, called = []) {
  const prefs = [...new Set(book.all.map((p) => p.pref))].filter(Boolean), names = new Map(), points = [];
  const put = (k, p) => { const l = names.get(k) ?? []; if (k && !l.some((q) => q.id === p.id)) names.set(k, [...l, p]); };
  const areaOf = (n) => book.all.find((p) => p.pref === n)?.prefEn ?? '';
  /** 名所と区を足す。 */
  function spots({ spot, ward }, prefOf) {
    const byName = new Map();
    spot.forEach(([name, note, lng, lat, pref, grade, kind, shore, off], i) => {
      const p = { id: `名${i}`, ja: name, note, roman: name, at: [lng, lat], kind, pref: prefOf[pref] ?? '', prefEn: areaOf(prefOf[pref]), grade, shore, off, pin: true, name: { ja: name, en: name } };
      points.push(p); put(tidy(name), p); byName.set(name, [...(byName.get(name) ?? []), p]);
    });
    ward.forEach(([name, roman, lng, lat, pref, shore, off], i) => {
      const w = roman.split(' '), en = `${w.slice(2, -1).join(' ')}, ${w[0]}`, p = { id: `区${i}`, ja: name, roman: en, at: [lng, lat], kind: 'town', pref: prefOf[pref] ?? '', prefEn: areaOf(prefOf[pref]), grade: 1, shore, off, pin: true, name: { ja: name, en } };
      points.push(p); put(tidy(name), p); put(tidy(name.replace(/^.+?市/, '')), p); for (const k of [`${w.slice(2, -1).join('')}${w[0]}`, `${w.slice(2).join('')}${w[0]}`, `${w[0]}${w.slice(2, -1).join('')}`]) put(k.toLowerCase(), p);
    });
    for (const [name, ja, en] of called) {
      const p = [...(byName.get(name) ?? [])].sort((a, b) => a.grade - b.grade)[0]; if (!p) throw new Error(`called: ${name}`);
      if (en) p.name.en = p.roman = en.split('/')[0];
      for (const n of ja.split('/')) put(tidy(n), { ...p, name: { ...p.name, ja: n } }); for (const n of en.split('/')) put(flat(n), p);
    }
  }
  /** 駅を足す。list は [{ ja, at, pref }]。 */
  const stations = (list) => list.forEach((s, i) => { const near = around(s.at), p = { id: `停${i}`, ja: s.ja, roman: s.ja, at: s.at, kind: 'town', pref: s.pref, prefEn: areaOf(s.pref), grade: 3, station: true, shore: near.shore, off: near.off, pin: true, name: { ja: `${s.ja}駅`, en: (STOPS.find(([, n]) => n === s.ja)?.[0] ?? book.match(s.ja)[0]?.name.en ?? s.ja)+ (book.match(s.ja).length || STOPS.some(([, n]) => n === s.ja) ? ' Station' : '') } }; put(`駅${tidy(s.ja.replace(/駅$/, ''))}`, p); for (const [en, n] of STOPS) if (n === s.ja && !names.has(flat(en))) put(flat(en), p); });

  const around = (at) => { let best, d = Infinity; for (const p of [...book.all, ...points]) if (p.shore !== undefined) { const k = km(at, p.at); if (k < d) { d = k; best = p; } } return { ...best, away: d }; };
  /** 名所と駅の表から引く。返り値は、名前の合う所の全部。 */
  function listed(text) {
    if (!isJa(text)) {
      if (HALT.test(text)) { const ja = names.get(flat(text.replace(HALT, '')))?.find((p) => p.station)?.ja ?? book.match(text.replace(HALT, ''))[0]?.name.ja, s = ja && names.get(`駅${tidy(ja)}`); if (s) return distinct(s); }
      const hit = names.get(flat(text)) ?? names.get(flat(text).replace(/(?:station|sta)$/, '')); if (hit) return hit;
      for (const [re, tail] of EN) { const m = re.exec(text), out = m ? book.match(m[1]).flatMap((p) => names.get(tidy(p.name.ja + tail)) ?? []) : []; if (out.length) return out; }
      return [];
    }
    const pref = prefs.find((n) => text.startsWith(n) && text.length > n.length), q = pref ? text.slice(pref.length) : text, on = (l) => (l ?? []).filter((p) => !pref || p.pref === pref);
    const hit = on(names.get(tidy(q))); if (hit.length && !/駅$/.test(q)) return hit;
    const stop = on(names.get(`駅${tidy(q.replace(/駅$/, ''))}`)); return stop.length ? distinct(stop).map((p) => (HALT.test(text) ? p : { ...p, name: { ja: p.ja, en: p.name.en.replace(/ Station$/, '') } })) : hit;
  }
  const distinct = (l) => l.filter((p, i) => l.findIndex((q) => km(q.at, p.at) < 3) === i);
  /** 「世田谷区三軒茶屋」のように、市区町村から書かれた名前。前の市区町村のそばにあるものだけを返す。 */
  function within(text) {
    const m = isJa(text) && /^(.+?[市区町村])(.+)$/.exec(text); if (!m) return [];
    const town = [...book.match(m[1]), ...listed(m[1])]; if (!town.length) return [];
    const inner = [...book.match(m[2]), ...listed(m[2]), ...within(m[2])].filter((p) => town.some((t) => km(t.at, p.at) < CLOSE)); return distinct(inner);
  }

  /** 書かれた所に合う場所の全部。 */
  function match(written) {
    const text = known(written);
    const { name, at } = pinned(text), base = name && !(HALT.test(name) && listed(name).length) ? book.match(name) : [];
    if (!at) {
      if (base.length) return base;
      const list = listed(name).sort((a, b) => a.grade - b.grade); if (!list.length) return within(name);
      return list.length === 1 || list[1].grade - list[0].grade >= 2 ? [list[0]] : list.filter((p) => p.grade - list[0].grade < 2); // 飛び抜けて知られた所があれば、それを指す
    }
    const near = around(at); if (!(near.away < SEA)) return [];
    const list = [...base, ...listed(name)].map((p) => [km(p.at, at) - (p.kind === 'town' && !p.station ? 1 : 0), p]).filter(([d]) => d < CLOSE).sort((a, b) => a[0] - b[0]); if (list.length) return [list[0][1]];
    const kind = KINDS.find(([, re]) => re.test(name))?.[0] ?? 'spot', label = name || near.name.ja;
    return [{ id: `@${at}`, ja: label, roman: label, at, kind, pref: '', prefEn: '', shore: near.away < 15 ? near.shore : -1, off: near.away < 15 ? near.off : -1, pin: true, own: true, name: { ja: label, en: label } }];
  }
  const plain = (text) => !pinned(text).at && !HALT.test(text) && book.match(text).length;
  function find(written, keep = () => true) {
    const text = known(written);
    if (plain(text)) return book.find(text, keep);
    const found = match(text), hits = found.filter(keep), { name, at } = pinned(text);
    if (!found.length) return { none: true, abroad: !!at, like: at ? [] : like(name) };
    if (!hits.length) return { none: true, like: [], elsewhere: found };
    return hits.length === 1 ? { place: hits[0] } : { many: hits };
  }
  function along(written, away) {
    const text = known(written);
    if (plain(text)) return book.along(text, away);
    const hits = match(text); return hits.length ? { place: hits.reduce((a, b) => (away(b) < away(a) - 1 ? b : a)) } : { none: true, like: [] };
  }
  /** 似た名前。書かれた名前を含む名所を先に、よく知られた順で。 */
  function like(name) {
    const q = tidy(name), part = isJa(name) && q.length > 1 ? points.filter((p) => { const t = tidy(p.ja); return t.includes(q) || (t.length > 2 && q.includes(t)); }).sort((a, b) => a.grade - b.grade) : [];
    return [...part, ...(book.find(name).like ?? [])].slice(0, 3);
  }
  /** まだ引けない名前が、ask の中にあるか。 */
  const lacks = (ask, names) => [ask.from, ask.to, ...ask.see.map((s) => s.name)].filter(Boolean).some((t) => (!names && pinned(t).at) || HALT.test(nameOf(t)) || !match(t).length); // names: 位置の添えてある所は、もう数えない
  return { find, along, match, all: book.all, spots, stations, lacks, points };
}
/** 押せばその所へ飛べる、リンクの中での書き方。 */
export const pin = (p) => `${p.ja}@${p.at[1].toFixed(3)},${p.at[0].toFixed(3)}`;
