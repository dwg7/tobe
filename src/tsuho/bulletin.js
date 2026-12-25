// 気象通報: 気象庁の放送原稿を読み、各地の天気、船舶の報告、漁業気象に分ける(地図も時刻も画面も知らない)。言葉は、空白と改行のほかは変えない。
const LATEST = 'https://www.data.jma.go.jp/yoho/gyogyou/day1_12.txt';
const digits = (s) => +s.normalize('NFKC').replace('ー', '-');
export const WINDS = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
const ROW = /^(.+?)\s+(風弱く|風向・?風力\s*不明|[東西南北]+\s+風力\s*[０-９]+)\s+(\S.*)$/;
const PLACE = /北緯([０-９]+)度、?(東経|西経)([０-９]+)度|（([０-９]+)、(東経|西経)?([０-９]+)）/;
const SHIP = /^(\S+)\s+の\s+北緯\s*([０-９]+)度\s+(東経|西経)\s*([０-９]+)度\s+(風弱く|風向・?風力\s*不明|[東西南北]+\s+風力\s*[０-９]+)\s*\n\s*（天気）\s*(\S+)\s*（気圧）\s*(\S+)/gm;

/** 座標。西経は、180度より大きい東経にする。 */
const place = (lat, ew, lng) => [ew === '西経' ? 360 - digits(lng) : digits(lng), digits(lat)];
const placeOf = (m) => (m[1] ? place(m[1], m[2], m[3]) : place(m[4], m[5], m[6]));
const points = (s) => [...s.matchAll(new RegExp(PLACE, 'g'))].map(placeOf);
/** 風: { from: 吹いて来る方位(度)、force: 風力 }。弱い、わからないときは null。 */
const windOf = (s) => { const m = /^([東西南北]+)\s*風力\s*([０-９]+)/.exec(s), i = m ? WINDS.indexOf(m[1]) : -1; return i < 0 ? null : { from: i * 22.5, force: digits(m[2]) }; };
/** 気圧は、読み上げのとおり下二桁。わからなければ null。 */
const low2 = (s) => { const m = /^([０-９]+)ｈＰａ/.exec(s ?? ''); return m ? m[1] : null; };

/** 各地の天気の一行。text は、空白だけを詰めた原稿の言葉。 */
function row(line) {
  const m = ROW.exec(line); if (!m) { const t = /^(富\s*士\s*山)\s+(気温\S+)/.exec(line); return t && { name: t[1].replace(/\s/g, ''), text: t[2], wind: null, sky: null, hPa: null }; }
  const [, name, wind, rest] = m, [sky, hPa] = rest.trim().split(/\s+/);
  return { name: name.replace(/\s/g, ''), text: `${wind} ${rest.trim()}`.replace(/風力\s+/, '風力').replace(/\s+/g, ' ').replace(/ 気温/, ' 気温'), wind: windOf(wind), sky, hPa: low2(hPa) };
}

const FRONTS = { 温暖: 'warm', 寒冷: 'cold', 停滞: 'still', 閉塞: 'joined' };
/** 一段落の中の前線。「中心から」「ここから」「〜度から」で始まり、読まれる点を順につなぐ。 */
function frontsOf(p) {
  const out = [], word = new RegExp(`${PLACE.source}|中心から|ここから|これから|(温暖|寒冷|停滞|閉塞)前線(?:が|となって)|。`, 'g');
  let center = null, next = null, from = null, cur = null;
  for (const m of p.matchAll(word)) {
    const after = p.slice(m.index + m[0].length);
    if (m[1] || m[4]) {
      const at = placeOf(m);
      if (/^には、/.test(after)) { center = at; cur = null; } else if (/^から/.test(after)) { next = at; cur = null; } else if (cur) cur.line.push(at);
    } else if (m[0] === '中心から') { next = center; cur = null; } else if (/^こ/.test(m[0])) { next = cur?.line.at(-1) ?? null; cur = null; } else if (m[0] === '。') { cur = null; next = null; from = null; } else {
      const start = m[0].endsWith('となって') ? cur?.line.at(-1) : next ?? from; if (!start) { cur = null; continue; }
      from = start; next = null; cur = { kind: FRONTS[m[7]], line: [start] }; out.push(cur);
    }
  }
  return out.filter((f) => f.line.length > 1);
}
/** 一段落の中の低気圧と高気圧。 */
const systemsOf = (p) => [...p.matchAll(new RegExp(`(?:${PLACE.source})には、([０-９]+)ｈＰａの([^。、]*?)(低気圧|高気圧|台風[^、。]*?)があって(?:、(?:([東西南北]+)へ(?:毎時)?([０-９]+)キロ)?)?`, 'g'))].map((m) => ({ at: placeOf(m), hPa: m[7], kind: m[9] === '高気圧' ? 'high' : 'low', name: m[9], move: WINDS.includes(m[10]) ? { to: WINDS.indexOf(m[10]) * 22.5, kmh: digits(m[11]) } : null }));

/**
 * 原稿の全文から { date: [年, 月, 日], rows, ships, news }。読めなければ null。
 * rows: [{ name, text, wind, sky, hPa }] 各地の天気。ships: [{ at, wind, sky, hPa }] 船舶の報告。
 * news: [{ text: 段落の最初の文, at: その文の座標, systems, fronts, isobar: { hPa, line } | null }] 漁業気象の段落。
 */
export function parse(source) {
  const src = source.replace(/\r/g, ''), when = /([０-９]{4})年([０-９]{1,2})月([０-９]{1,2})日正午/.exec(src); if (!when) return null;
  const cut = src.search(/漁業気象通報放送原稿\s*その２/), one = cut < 0 ? src : src.slice(0, cut), two = cut < 0 ? '' : src.slice(cut).split('\n').slice(1).filter((l) => !/^（[０-９年月日]+正午）\s*$/.test(l)).join('\n'); // 途中のページの見出しは読まない
  const rows = one.replace(/^([^\s（）]+)\n(?=\s{8,}\S)/gm, '$1 ').split('\n').map((l) => row(l.replace(/^(ウラジオストク)(?=\S)/, '$1 ').trimEnd())).filter(Boolean);
  const ships = [...one.matchAll(SHIP)].map(([, , lat, ew, lng, wind, sky, hPa]) => ({ at: place(lat, ew, lng), wind: windOf(wind), sky, hPa: low2(hPa) }));
  const news = two.split(/\n(?=[ \u3000]{1,})/).map((p) => p.replace(/\s/g, '')).filter((p) => p.includes('。') && !p.startsWith('つづいて')).map((p) => {
    const text = /^[^。]+。/.exec(p)[0], iso = /([０-９]+)ｈＰａの等圧線は/.exec(text);
    return { text, at: points(text), systems: systemsOf(p), fronts: frontsOf(p), isobar: iso ? { hPa: iso[1], line: points(text) } : null };
  });
  return { date: when.slice(1, 4).map(digits), rows, ships, news };
}

/** いちばん新しい原稿を取る。取れなければ例外、読めなければ null。端末に残った古いものは使わない。 */
export async function latest() {
  const r = await fetch(LATEST, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`bulletin ${r.status}`);
  return parse(new TextDecoder('shift_jis').decode(await r.arrayBuffer()));
}
