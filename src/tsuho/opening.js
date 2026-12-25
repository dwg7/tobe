// 冒頭と結び: 放送の言い方と順で、初めと、つなぎと、終わりの言葉を決める(画面も声も知らない)。
// 手本は、ウィキペディア「気象通報」が書き留めている放送の言い方と、気象庁の放送原稿(「つづいて漁業気象です。」)。
// 局の名は名乗らない。観測から組んだものは「気象庁発表の気象通報」ではないので、「気象庁の観測による」「気象通報ツアー」と言う。
const wide = (n) => String(n).replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
/** 終わりの印「dwg7」の読み。声は綴りを読み違えるので、かなで渡す。parts は、画面の字と、その読み。替えるときは、ここだけ直す。少しゆっくり、静かに読む。 */
export const SIGN = { parts: [['d', 'ディー・'], ['w', 'ダブリュー・'], ['g', 'ジー、'], ['7', 'セブン。']], how: { rate: 0.85, volume: 0.75 } };
/** 放送での時刻の言い方。 */
export const hourOf = (h) => (h === 12 ? '正午' : h < 12 ? `午前${wide(h)}時` : `午後${wide(h - 12)}時`);
/** news: 通報。today: きょうの日付 [年, 月, 日](日本時間)。返り値は { lines: 冒頭の二文, next: 天気図へのつなぎ, last: 結び }。 */
export function opening({ date, hour, chart, news }, today) {
  const day = `${wide(date[1])}月${wide(date[2])}日`, at = `${date.every((v, i) => v === today[i]) ? '今日' : day}${hourOf(hour ?? 12)}の`, what = hour === undefined ? `気象庁発表の、${at}気象通報を` : `気象庁の観測による、${at}気象通報ツアーを`;
  return {
    lines: [`この時間は、${what}お伝えします。`, 'はじめに、各地の天気です。'], last: `${what}お伝えしました。`,
    next: chart ? `つづいて、${chart.date[2] === date[2] ? '' : `${wide(chart.date[1])}月${wide(chart.date[2])}日`}${hourOf(chart.hour)}の天気図です。` : news.length ? 'つづいて、漁業気象です。' : '',
  };
}
export const jst = (ms) => { const d = new Date(ms + 9 * 3600e3); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
