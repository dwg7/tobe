// 気象通報: 気象庁の放送原稿を読み、地点の行と、海域の文に分ける(地図も時刻も画面も知らない)。言葉は、空白と改行のほかは変えない。
const URL_OF = (n) => `https://www.data.jma.go.jp/yoho/gyogyou/day${n}_12.txt`;
const digits = (s) => +s.normalize('NFKC');
const ROW = /^(.+?)\s+(風弱く|風向・?風力\s*不明|[東西南北]+\s+風力\s*[０-９]+)\s+(\S.*)$/;

/** 文の中の座標。「北緯５７度、東経１５１度」と「（４９、１４７）」。 */
function points(s) {
  const out = [];
  for (const [, lat, ew, lng] of s.matchAll(/北緯([０-９]+)度、?(東経|西経)([０-９]+)度/g)) out.push([ew === '東経' ? digits(lng) : 360 - digits(lng), digits(lat)]);
  for (const [, lat, lng] of s.matchAll(/（([０-９]+)、([０-９]+)）/g)) out.push([digits(lng), digits(lat)]);
  return out;
}

/** 原稿の全文から { date: [年, 月, 日], rows: [{ name, text }], says: [{ text, at }] }。says は、段落の最初の文だけ(続きの文は、前の文がないと通じない)。読めなければ null。 */
export function parse(source) {
  const src = source.replace(/\r/g, ''), when = /([０-９0-9]{4})年([０-９0-9]{1,2})月([０-９0-9]{1,2})日正午/.exec(src); if (!when) return null;
  const cut = src.search(/漁業気象通報放送原稿\s*その２/), one = cut < 0 ? src : src.slice(0, cut), two = cut < 0 ? '' : src.slice(cut).split('\n').slice(1).join('\n');
  const rows = one.split('\n').map((l) => ROW.exec(l.trimEnd())).filter(Boolean).map(([, name, wind, rest]) => ({ name: name.replace(/\s/g, ''), text: `${name.replace(/\s/g, '')} ${`${wind} ${rest}`.replace(/風力\s+/, '風力').replace(/\s+/g, ' ')}` }));
  const says = two.split(/\n(?=[ \u3000]{1,})/).map((p) => /^[^。]+。/.exec(p.replace(/\s/g, ''))?.[0]).filter(Boolean).map((text) => ({ text, at: points(text) }));
  return { date: when.slice(1, 4).map(digits), rows, says };
}

/** 新しい原稿を取る。取れない、読めない、3日以上前のものなら null。 */
export async function report(now = new Date()) {
  try {
    const r = await fetch(URL_OF(1), { signal: AbortSignal.timeout(8000) }); if (!r.ok) return null;
    const made = parse(new TextDecoder('shift_jis').decode(await r.arrayBuffer())); if (!made) return null;
    const [y, m, d] = made.date, age = (now - Date.UTC(y, m - 1, d, 3)) / 864e5; // 正午は、世界時の3時
    return age > -1 && age < 3 ? made : null;
  } catch { return null; }
}
