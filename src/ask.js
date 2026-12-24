// 頼み: リンクを読み、書かれた意図を取り出す。書き方だけを見て、地名も地図も知らない。
//   ?from=Nemuro&to=Wakkanai&along=coast&sec=40&see=Cape+Shiretoko,Abashiri:orbit,Cape+Soya&end
// おかしな所は、直し方のわかる理由 { why, what } にして返す。
export const SECONDS = [15, 180];
const ALONG = ['coast', 'straight'], STYLE = ['low', 'high'], ACT = ['auto', 'orbit', 'pass'];

/** % の記号に変わった字を戻す。二重に変わっていても戻す。壊れていれば null。 */
function plain(s) {
  let v = s.replace(/\+/g, ' ');
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(v); i++) { try { v = decodeURIComponent(v); } catch { return null; } }
  return /%([0-9a-f]?)$/i.test(v) || v.includes('\ufffd') ? null : v.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '').trim();
}

/** search: location.search。頼みが書かれていなければ null。 */
export function read(search) {
  let q = search.replace(/^[?#]/, '').replace(/&(amp;)+/gi, '&');
  if (/^[^=&]*%3D/i.test(q)) q = q.replace(/%3D/gi, '=').replace(/%26/g, '&'); // 全体が % の記号に変わったリンク
  const got = {}, broken = [];
  for (const part of q.split('&')) { const i = part.indexOf('='), k = (i < 0 ? part : part.slice(0, i)).toLowerCase().trim(); if (!k) continue; const v = i < 0 ? '' : plain(part.slice(i + 1)); if (v === null) broken.push(k); else got[/^end\b/.test(k) ? 'end' : k] = v; }
  if (!['from', 'to', 'along', 'see', 'sec', 'style'].some((k) => k in got || broken.includes(k))) return null;

  const wrong = [], add = (why, what) => wrong.push({ why, what });
  if (!('end' in got)) add('cut');
  for (const k of broken) add('garbled', k);
  for (const k of ['from', 'to']) if (!got[k] && !broken.includes(k)) add('missing', k);
  const choose = (k, list, otherwise) => { const v = (got[k] || otherwise)?.toLowerCase(); if (v && !list.includes(v)) add(`${k}?`, got[k]); return v; };
  const along = choose('along', ALONG, 'straight'), style = choose('style', STYLE, 'low');
  let sec = null;
  if (got.sec) { const m = /^(\d+(?:\.\d+)?)\s*(s|sec|seconds|秒)?$/i.exec(got.sec); sec = m ? +m[1] : NaN; if (!(sec >= SECONDS[0] && sec <= SECONDS[1])) add('sec?', got.sec); }
  const see = (got.see ?? '').split(/[,、;|]/).map((s) => s.trim()).filter(Boolean).map((s) => { const [, name, act] = /^(.*?)(?::\s*([a-z]*))?$/i.exec(s), a = (act || 'auto').toLowerCase(); if (!ACT.includes(a)) add('act?', act); return { name: name.trim(), act: a }; });
  return { from: got.from, to: got.to, along, style, seconds: sec, see, lang: got.lang, wrong };
}
