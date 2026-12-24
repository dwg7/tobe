// 言葉: 気象通報のうち、この道に関わるものを選び、いつ出すかを決める(通信も画面も知らない)。時刻だけで決まるので、止めても戻しても同じに見える。
import station from './station.json' with { type: 'json' };
const SPEED = 9, LEAST = 3.5, GAP = 0.6, FADE = 0.4, NEAR = 40, FIRST = 1; // 1秒の字数、最短の秒数、間、出入り、地点までの km、最初の秒
// 海の名前と、その中ほどの位置、およその広がり(km)。文が道に関わるかを見るためだけの目安。
const SEAS = { オホーツク海: [146, 47.5, 480], 日本海北部: [139, 43.5, 360], 日本海中部: [136.5, 39.5, 300], 日本海西部: [132, 37, 300], 千島近海: [149, 45.5, 320], 北海道の東: [147.5, 42.5, 280], 三陸沖: [143, 39.5, 220], 関東の東: [143, 36, 250], 関東の南東: [142, 34, 250], 東海道沖: [137.5, 33.8, 220], 四国沖: [133.5, 32, 220], 九州の南: [130, 30, 250], 日本の南: [137, 30, 480], 瀬戸内海: [133.3, 34.2, 180], 東シナ海: [127, 29.5, 480], 沖縄近海: [127.8, 26.3, 250] };
const JAPAN_SEA = ['日本海北部', '日本海中部', '日本海西部'], CENTER = 500; // CENTER: 低気圧や高気圧の中心までの、およその近さ(km)
const HARD = /着氷|霧|強い風|しけ|雷|突風/;
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.3 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111.1);
const length = (s) => Math.max(LEAST, [...s].length / SPEED);

/** report: weather.js の返り値。where(t): 時刻 t の [経度, 緯度]。end: 飛行の秒数。sights: [{ at, from }] 見どころと、それを見始める時刻。返り値は [{ text, from, to }]。 */
export function choose({ rows, says }, where, end, sights = []) {
  const T = Array.from({ length: Math.floor(end * 2) + 1 }, (_, i) => i / 2), closest = (d) => T.map((t) => [d(where(t)), t]).reduce((a, b) => (b[0] < a[0] ? b : a));
  const free = [], fits = (from, to) => from >= FIRST && to <= end + 0.01 && free.every((c) => to + GAP <= c.from + 0.01 || from >= c.to + GAP - 0.01);
  // 願う時刻にいちばん近い、空いた所へ入れる。4秒より離れるなら出さない(文は、どこでもよい)。
  const put = (text, want, slack) => { const need = length(text); for (let off = 0; off <= slack; off += 0.5) for (const from of [want + off, want - off]) if (fits(from, from + need)) { free.push({ text, from, to: from + need }); return true; } return false; };

  for (const r of rows) { const at = station[r.name]; if (!at) continue; const [d, t] = closest((q) => km(q, at)); const seen = sights.find((x) => km(x.at, at) < 15); if (d < NEAR) put(r.text, Math.min(Math.max(FIRST, seen ? seen.from : t - 1), end - length(r.text)), 4); }
  // 等圧線の文は座標の列で、地図に線を引くためのもの。言葉としては出さない。
  const near = says.filter((s) => !s.text.includes('等圧線')).map((s) => {
    // 座標のある文は、その場所で見る。ない文は、海の名前で見る。ただ「日本海」とあれば、北部、中部、西部のどれでもよい。
    const named = Object.keys(SEAS).filter((n) => s.text.includes(n)), seas = /日本海(?![北中西南]部)/.test(s.text) ? [...named, ...JAPAN_SEA] : named;
    const spots = (s.at.length ? s.at.map((p) => [...p, CENTER]) : seas.map((n) => SEAS[n])).map(([x, y, r]) => closest((q) => km(q, [x, y]) / r)).sort((a, b) => a[0] - b[0]);
    return spots.length && spots[0][0] <= 1 ? { text: s.text, t: spots[0][1], score: spots[0][0] - (HARD.test(s.text) ? 1 : 0) } : null;
  }).filter(Boolean).sort((a, b) => a.score - b.score);
  const most = Math.max(1, Math.round(end / 20)); let n = 0; // 文は20秒に一つまで。景色の邪魔をしない
  for (const s of near) if (n < most && length(s.text) <= 0.25 * end && put(s.text, s.t - length(s.text) / 2, end)) n++;
  return free.sort((a, b) => a.from - b.from);
}

/** いつの原稿か。出典を兼ねる。 */
export const source = ({ date: [, m, d] }) => `気象庁発表 ${m}月${d}日正午の気象通報`;
/** 時刻 t に出す言葉。 */
export const captionAt = (list) => (t) => { const c = list.find((x) => t >= x.from && t <= x.to); return c ? { text: c.text, seen: Math.min(1, (t - c.from) / FADE, (c.to - t) / FADE) } : null; };
