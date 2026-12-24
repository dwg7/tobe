// 地名: 書かれた名前から、場所を一つに決める。日本語、かな、ローマ字、英語の言い方で引ける(地図もリンクも知らない)。
// 一つに決まらないときは、勝手に選ばずに候補を返す。
const KM = 111.13, far = (a, b) => Math.hypot((a.at[0] - b.at[0]) * 111.32 * Math.cos((a.at[1] * Math.PI) / 180), (a.at[1] - b.at[1]) * KM);

// 名前の終わりと始めに付く、種類の言葉
const TAIL = { town: 'shi|cho|machi|mura|son|ku|city|town|village|ward', pref: 'ken|fu|to|do|prefecture|pref', cape: 'misaki|saki|zaki|hana|bana|cape|point', lake: 'ko|numa|gata|to|ike|lake', mountain: 'dake|take|yama|san|zan|sen|mountain|mt|mount|volcano', peninsula: 'hanto|peninsula', island: 'shima|jima|to|island|isle', sea: 'wan|kaikyo|suido|nada|kai|bay|strait|channel|sea', river: 'kawa|gawa|river', pass: 'toge|pass', region: 'shoto|retto|gunto|sanmyaku|sanchi|heiya|kogen|islands|mountains|plain|highlands' };
const HEAD = { cape: 'cape', lake: 'lake', mt: 'mountain', mount: 'mountain', island: 'island' };
const LAST = { town: /[市区町村]$/, pref: /[都府県]$/, peninsula: /半島$/, cape: /(岬|崎|埼|鼻)$/, island: /島$/, lake: /[湖沼潟池]$/ };
const RANK = ['pref', 'cape', 'island', 'lake', 'mountain', 'peninsula', 'village', 'sea', 'pass', 'river', 'region'];
const rank = (p) => (p.kind === 'town' ? { 市: 0, 区: 0, 町: 1, 村: 2 }[p.ja.at(-1)] ?? 2 : 3 + RANK.indexOf(p.kind));

// 書き方の揺れをならす。長音(ou, oo, ō)、撥音(mb, nb)、記号、竜と龍、ヶとケ。
const kana = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
export const ja = (s) => kana(s.normalize('NFKC').replace(/[\s・･.\-]/g, '').replace(/[ヶケがヵ]/g, 'ケ').replace(/竜/g, '龍').replace(/[埼﨑﨑嵜]/g, '崎').replace(/[ノの之]/g, 'ノ').replace(/驒/g, '騨').replace(/涛/g, '濤'));
const tokens = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'’`.]/g, '').toLowerCase().split(/[\s\-_・/]+/).filter(Boolean);
const fold = (list) => list.join('').replace(/o[ouh](?![aeiou])/g, 'o').replace(/oo|ou/g, 'o').replace(/uu/g, 'u').replace(/m(?=[bpm])/g, 'n').replace(/tch/g, 'cch');
const isJa = (s) => /[\u3040-\u30ff\u3400-\u9fff]/.test(s);

const cutJa = (name, kind) => (LAST[kind] && name.length > 1 && name.replace(LAST[kind], '').length ? name.replace(LAST[kind], '') : name);
const YOMI = /(みさき|ざき|さき|はな|ばな|こ|ぬま|さん|ざん|やま|だけ|たけ|しま|じま|とう|はんとう|し|ちょう|まち|むら|そん|く|けん)$/;
const mixed = (kanji, yomi) => ja(yomi.replace(YOMI, '') + (/半島$/.test(kanji) ? '半島' : kanji.at(-1))); // びわ湖、しれとこ岬
const NAMES = { cape: (s) => `Cape ${s}`, lake: (s) => `Lake ${s}`, mountain: (s) => `Mt. ${s}`, peninsula: (s) => `${s} Peninsula`, island: (s) => `${s} Island`, river: (s) => `${s} River`, pass: (s) => `${s} Pass` };
function english(roman, kind) {
  const w = roman.trim().split(/\s+/), tail = w.length > 1 && new RegExp(`^(${TAIL[kind] ?? '-'})$`, 'i').test(w.at(-1)), stem = tail ? w.slice(0, -1).join(' ') : w.join(' ');
  if (kind === 'town' || kind === 'pref' || !tail) return kind === 'cape' && !tail ? `Cape ${stem}` : stem;
  if (kind === 'sea') return `${stem} ${{ wan: 'Bay', kaikyo: 'Strait', suido: 'Channel' }[w.at(-1).toLowerCase()] ?? 'Sea'}`;
  return NAMES[kind]?.(stem) ?? w.join(' ');
}

/** data/place.json を、引ける形にする。also: [[別の書き方, 表にある漢字名, 変えるところ], …] */
export function gazetteer({ pref, place }, also = []) {
  const all = place.map(([kanji, yomi, roman, lng, lat, kind, p, shore, off], id) => {
    const w = tokens(roman), tail = w.length > 1 && new RegExp(`^(${TAIL[kind]})$`).test(w.at(-1));
    return { id, ja: kanji, yomi, roman, at: [lng, lat], kind, pref: pref[p] ?? '', shore, off, name: { ja: cutJa(kanji, kind === 'town' || (kind === 'pref' && kanji !== '北海道') ? kind : ''), en: english(roman, kind) },
      full: [ja(kanji), ja(yomi), fold(w), mixed(kanji, yomi)], stem: [ja(cutJa(kanji, kind)), ja(yomi), tail ? fold(w.slice(0, -1)) : fold(w).replace(/(misaki|zaki)$/, kind === 'cape' ? '' : '$&'), ...(/[ヶケがガ].$/.test(kanji) ? [fold(w).replace(/ga(take|dake|mine|hana|saki)$/, '')] : [])] };
  });
  for (const [name, kanji, more] of also) {
    const p = all.find((x) => x.ja === kanji || x.pref + x.ja === kanji); if (!p) throw new Error(`also: ${kanji}`);
    all.push({ ...p, ...more, ...(more?.kind ? { ja: name, pref: '', id: name, roman: more.name.en } : {}), full: [ja(name), '', more ? fold(tokens(more.name.en)) : ''], stem: [ja(name)] });
  }
  const prefs = Object.values(pref).map((n) => { const p = all.find((x) => x.kind === 'pref' && x.ja === n); return { ja: n, en: p.stem[2], show: p.name.en }; });
  for (const x of all) x.prefEn = prefs.find((p) => p.ja === x.pref)?.show ?? '';

  /** 書かれた名前に合う所の全部。よく合うものだけを残す。 */
  function match(text) {
    let q = text.normalize('NFKC').trim(), area = null;
    if (isJa(q)) {
      const p = prefs.find((x) => q.startsWith(x.ja) && q.length > x.ja.length); if (p) { area = p.ja; q = q.slice(p.ja.length).replace(/^[\s,、]+/, ''); }
      const k = ja(q), hit = (f) => all.filter((x) => (!area || x.pref === area) && [x[f][0], x[f][1], f === 'full' ? x.full[3] : 0].includes(k)), full = hit('full');
      return full.length ? full : hit('stem');
    }
    const parts = q.split(',').map((s) => s.trim()).filter((s) => s && !/^japan$/i.test(s));
    if (parts.length > 1) { const p = prefs.find((x) => x.en === fold(tokens(parts.at(-1).replace(/\b(prefecture|ken|fu)$/i, '')))); if (p) { area = p.ja; } q = parts[0]; }
    let w = tokens(q); const inArea = (x) => !area || x.pref === area || x.ja === area;
    const all3 = fold(w), full = all.filter((x) => inArea(x) && x.full[2] === all3); if (full.length && w.length > 1) return full;
    let kinds = null;                                       // 「Cape Soya」「Soya Misaki」の、種類の言葉を外す
    if (w.length > 1 && HEAD[w[0]]) { kinds = [HEAD[w[0]]]; w = w.slice(1); }
    if (w.length > 1) { const k = Object.keys(TAIL).filter((t) => new RegExp(`^(${TAIL[t]})$`).test(w.at(-1))); if (k.length && (!kinds || kinds.some((x) => k.includes(x)))) { kinds ??= k; w = w.slice(0, -1); } }
    const s = fold(w), stem = all.filter((x) => inArea(x) && (!kinds || kinds.includes(x.kind)) && (x.stem.slice(2).includes(s) || x.stem[1] === s || x.full[2] === s));
    if (stem.length || full.length) return stem.length ? stem : full;
    for (const [p, rest] of [[w.at(-1), w.slice(0, -1)], [w[0], w.slice(1)]]) { const own = !area && rest.length && prefs.find((x) => x.en === fold([p])); if (own) return match(`${rest.join(' ')}, ${own.en}`); } // 「Fuchu Hiroshima」
    const ga = /^(.+?)ga(shima|jima)$/.exec(s); return ga ? match(`${ga[1]} island`) : []; // 佐渡が島
  }

  /** 候補を一つにする。near: 近くにあるはずの所(あれば)。返り値は { place } か { many } か { none, like }。 */
  function find(text, keep = () => true) {
    const found = match(text), hits = found.filter(keep).sort((a, b) => rank(a) - rank(b));
    if (!found.length) return { none: true, like: like(text) };
    if (!hits.length) return { none: true, like: [], elsewhere: found };
    const best = hits.filter((x, i) => rank(x) === rank(hits[0]) && (!i || far(x, hits[0]) > 3)); // 3km より近ければ、同じ所の別の書き方
    if (best.length === 1 && (rank(best[0]) === 0 || best[0].kind === 'pref' || hits.every((x) => ['river', 'sea', 'pass', 'region'].includes(x.kind) || far(x, best[0]) < 40))) return { place: best[0] };
    return hits.length === 1 ? { place: hits[0] } : { many: hits };
  }

  /** 道の途中の所。 同じ名前がいくつもあれば、away(離れ km)がいちばん小さい所のまとまりから選ぶ。 */
  function along(text, away) {
    const hits = match(text); if (!hits.length) return { none: true, like: like(text) };
    const one = hits.reduce((a, b) => (away(b) < away(a) - 1 ? b : a)); // 川や海は、同じ名前の町や岬に譲る
    return { place: hits.filter((p) => far(p, one) < 40).sort((a, b) => rank(a) - rank(b))[0] };
  }

  /** 似た名前。書き間違いの直し方を示すため。 */
  function like(text) {
    const j = isJa(text), q = j ? ja(text) : fold(tokens(text).filter((t) => !HEAD[t])), limit = Math.max(1, Math.floor(q.length / (j ? 2 : 3)));
    const score = (x) => Math.min(...(j ? [x.full[0], x.stem[0]] : [x.full[2] ?? '', x.stem[2] ?? '']).map((n) => edits(q, n, limit)));
    return all.map((x) => [score(x), rank(x), x]).filter(([s]) => s <= limit).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 3).map(([, , x]) => x);
  }
  return { find, along, match, all };
}

function edits(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return 99;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row.at(-1);
}

/** 人に見せる、ほかと区別できる名前。リンクにもそのまま書ける。 */
export const labelOf = (p, lang) => (lang === 'ja' ? `${p.kind === 'pref' ? '' : p.pref}${p.ja}` : `${p.roman}${p.prefEn && p.kind !== 'pref' ? `, ${p.prefEn}` : ''}`);
