// 頼み: リンクを読み、書かれた意図を取り出す。リンクは、頼みの文そのもの。書き方だけを見て、地名も地図も知らない。
//   #根室から/知床岬/網走を回って/宗谷岬/稚内まで/海岸線を/40秒で/低く/飛べ
//   #from-Nemuro/Cape-Shiretoko/around-Abashiri/Cape-Soya/to-Wakkanai/along-the-coast/in-40-seconds/low/fly
//   #佐渡島を一周/飛べ      #around-Sado-Island/fly      #札幌から/白老まで/JRで/飛べ      #from-Sapporo/to-Shiraoi/by-JR/fly
//   #姫路城を回って/飛べ      #around-Tokyo-Tower@35.659,139.745/fly
// 決まった言葉のほかは、すべて途中の見どころの名前として読む。名前の後ろの @緯度,経度 は、場所の見当(名前の一部として渡す)。最後の「飛べ」(fly)は、途中で切れていない印。
// おかしな所は、直し方のわかる理由 { why, what } にして返す。
export const SECONDS = [15, 180];

/** % の記号に変わった字を戻す。二重に変わっていても戻す。壊れていれば null。 */
function plain(s) {
  let v = s.replace(/&(amp;)+/gi, '&');
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(v); i++) { try { v = decodeURIComponent(v); } catch { return null; } }
  return /%([0-9a-f]?)$/i.test(v) || v.includes('\ufffd') ? null : v.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '').trim();
}

const END = /(飛(?:べ|んで|ぶ|びます|びたい)|行(?:け|く|って|きます|きたい|こう)|[/_\s-]fly)[\s/。.!)>\]」*]*$/i;
// 「飛べ」が本来の形。「札幌から白老までJRで行きます」のように、言ったままの終わり方も読む。
/** 頼みの言葉。飛べ なら日本語、fly なら英語。わからなければ null。 */
export const tongue = (hash) => { const m = END.exec(plain(hash) ?? ''); return m ? (/fly/i.test(m[1]) ? 'en' : 'ja') : null; };

// 日本語は、決まった言葉の後で切れるので、「根室から稚内まで、海岸線を40秒で低く飛べ」と続けて書いても読める。
const PHRASE = /(?<=[^/])(から|まで|を(?:回って|一周)(?:して)?|を(?:見て|見ながら|通って|経て))(?=[^/])|(海岸(?:線)?(?:沿い)?(?:を|に(?:沿って)?)|海沿い(?:を|に)|まっすぐ(?:に)?|(?:JR|鉄道|列車|電車|汽車|新幹線)(?:で|の線路(?:を|に沿って)|沿いに)|\d+(?:\.\d+)?(?:秒|分)(?:間)?(?:で|かけて)?|低く|高く)/gi;
const RULES = [
  [/^(.+)から$|^from[\s_-]+(.+)$/i, (a, x) => { a.from = x; }],
  [/^(.+)(?:まで|へ)$|^to[\s_-]+(.+)$/i, (a, x) => { a.to = x; }],
  [/^(.+?)を?(?:回って|一周)(?:して)?$|^around[\s_-]+(.+)$/i, (a, x) => { a.see.push({ name: x, act: 'orbit' }); }],
  [/^一周(?:して)?$/, (a) => { const s = a.see.at(-1); if (s) s.act = 'orbit'; }],
  [/^海(?:岸(?:線)?)?(?:沿い)?(?:を|に(?:沿って)?)?$|^(?:along|by|follow(?:ing)?)?[\s_-]*(?:the[\s_-]+)?(?:coast(?:line)?|sea|shore)$/i, (a) => { a.along = 'coast'; }],
  [/^まっすぐ(?:に)?$|^(?:straight|direct(?:ly)?)$/i, (a) => { a.along = 'straight'; }],
  [/^(低く|low)$/i, (a) => { a.style = 'low'; }], [/^(高く|high)$/i, (a) => { a.style = 'high'; }],
  [/^(?:in[\s_-]+)?(\d+(?:\.\d+)?)[\s_-]*(秒|分|s|sec(?:ond)?s?|m|min(?:ute)?s?)(?:間)?(?:で|かけて)?$/i, (a, n, unit) => { a.seconds = +n * (/^(分|m)/i.test(unit) ? 60 : 1); if (!(a.seconds >= SECONDS[0] && a.seconds <= SECONDS[1])) a.wrong.push({ why: 'sec?', what: n + unit }); }],
  [/^(JR|鉄道|列車|電車|汽車|新幹線)(?:で|の線路(?:を|に沿って)?|沿いに)?$|^(?:by|along)[\s_-]+(?:the[\s_-]+)?(rail(?:way|road)?|train|JR(?:[\s_-]+(?:line|train))?|shinkansen|bullet[\s_-]*train)$/i, (a, x) => { a.along = /^jr/i.test(x) ? 'jr' : /新幹線|shinkansen|bullet/i.test(x) ? 'shinkansen' : 'train'; }],
  [/^(?!北海道)(.*(?:川|道|街道|国道\d+号線?|道路|線))を$/, (a, x) => { a.wrong.push({ why: 'way?', what: x }); }], // 「長良川を」は、見どころではなく、たどる道
  [/^(.+)(?:で|に沿って)$|^(?:by|along)[\s_-]+(.+)$/i, (a, x) => { a.wrong.push({ why: 'way?', what: x }); }],
];

/** hash: location.hash。頼みが書かれていなければ null。 */
export function read(hash) {
  const raw = hash.replace(/^#/, ''); if (!raw.trim()) return null;
  const a = { from: null, to: null, along: null, style: null, seconds: null, see: [], wrong: [] }, text = plain(raw);
  if (text === null) { a.wrong.push({ why: 'garbled' }); return a; }
  if (!END.test(text)) a.wrong.push({ why: 'cut' });
  const body = text.replace(END, '').replace(/\s*@\s*\(?\s*(-?\d+(?:\.\d+)?)\s*[,、_\s]\s*(-?\d+(?:\.\d+)?)\s*\)?/g, '@$1|$2'), ja = /[\u3040-\u30ff\u3400-\u9fff]/.test(body);
  for (const part of (ja ? body.replace(/\s/g, ' ').replace(PHRASE, (m, after) => (after ? `${m}/` : `/${m}/`)) : body).split(/[/、,;]/)) {
    const s = part.trim().replace(/^[\s_-]+|[\s_-]+$/g, '').replace(/(@-?[\d.]+)\|/, '$1,'); if (!s) continue;
    const hit = RULES.map(([re, act]) => [re.exec(s), act]).find(([m]) => m);
    if (hit) hit[1](a, ...hit[0].slice(1).filter((x) => x !== undefined).map((x) => x.trim())); else a.see.push({ name: s.replace(/^(?:past|via|see)[\s_-]+/i, '').replace(/を(?:見て|見ながら|通って|経て)?$|の$/, ''), act: 'auto' });
  }
  // 「長良川を/河口から」の河口は、長良川の河口。
  const river = [...a.see.map((s) => s.name), ...a.wrong.filter((w) => w.why === 'way?').map((w) => w.what), a.from, a.to].find((n) => n && !n.includes('@') && /.川$|.[\s_-]river$/i.test(n));
  const ofRiver = (n) => (n && river ? n.replace(/^(河口|源流|水源|上流|中流|下流)$/, `${river}の$1`).replace(/^(?:the[\s_-]+)?(?:river[\s_-]+)?(mouth|source)$/i, `$1 of the ${river.replace(/^the[\s_-]+/i, '')}`) : n);
  a.from = ofRiver(a.from); a.to = ofRiver(a.to); for (const s of a.see) s.name = ofRiver(s.name);
  const spaced = (n) => (/[\u3040-\u30ff\u3400-\u9fff]/.test(n) ? n : n.replace(/^[^@]+/, (x) => x.replace(/[-_]+/g, ' '))); // 英語の名前の - は、空白の代わり
  for (const k of ['from', 'to']) if (a[k]) a[k] = spaced(a[k]);
  for (const x of a.see) x.name = spaced(x.name);
  // 行き先が一つだけなら、そこを見せる。出発も到着もなく、いくつか並んでいれば、最初から最後まで飛ぶ。
  if (!a.from && a.to) a.from = a.see.length ? a.see.shift().name : a.to;
  if (!a.from && !a.to && a.see.length > 1 && !a.see.some((s) => s.act === 'orbit')) { a.from = a.see.shift().name; a.to = a.see.pop().name; }
  if (!a.from && !a.to && a.see.length === 1) a.see[0].act = 'orbit';
  if (a.from && a.from === a.to && !a.along) a.along = 'coast';
  // 出発も到着もなく、「〜を一周」「〜を回って」があれば、そこを一回りする。
  const loop = !a.from && !a.to && a.see.findIndex((s) => s.act === 'orbit'); if (loop !== false && loop >= 0) { a.from = a.to = a.see[loop].name; a.see.splice(loop, 1); a.along = 'coast'; }
  a.along ??= 'straight';
  if (!a.wrong.some((w) => w.why === 'cut')) for (const k of ['from', 'to']) if (!a[k]) a.wrong.push({ why: 'missing', what: k });
  return a;
}

const WAY = { ja: { coast: '海岸線を', jr: 'JRで', train: '鉄道で', shinkansen: '新幹線で' }, en: { coast: 'along-the-coast', jr: 'by-JR', train: 'by-train', shinkansen: 'by-shinkansen' } };
/** 頼みを、リンクの文に戻す。read の逆。 */
export function write({ from, to, along, style, seconds, see }, lang) {
  const loop = from === to && along === 'coast', dash = (s) => s.trim().replace(/^[^@]+/, (x) => x.replace(/,?\s+/g, '-')), sights = see.map((s) => (lang === 'ja' ? s.name + (s.act === 'orbit' ? 'を回って' : '') : (s.act === 'orbit' ? 'around-' : '') + dash(s.name)));
  const parts = lang === 'ja'
    ? [loop ? `${from}を${/島(@|$)/.test(from) ? '一周' : '回って'}` : `${from}から`, ...sights, !loop && `${to}まで`, !loop && WAY.ja[along], seconds && `${seconds}秒で`, { low: '低く', high: '高く' }[style], '飛べ']
    : [loop ? `around-${dash(from)}` : `from-${dash(from)}`, ...sights, !loop && `to-${dash(to)}`, !loop && WAY.en[along], seconds && `in-${seconds}-seconds`, style, 'fly'];
  return `#${parts.filter(Boolean).join('/')}`;
}
