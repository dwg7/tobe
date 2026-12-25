// 冒頭: 放送原稿の言い方と順で、初めの言葉とつなぎの言葉を決める(画面も声も知らない)。
// 原稿は「気象庁発表の○月○日正午の気象通報です。」「初めに今日正午の各地の天気は、」「つづいて漁業気象です。」。観測から組んだものは原稿ではないので、そう名乗らない。
const wide = (n) => String(n).replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
/** 放送での時刻の言い方。 */
export const hourOf = (h) => (h === 12 ? '正午' : h < 12 ? `午前${wide(h)}時` : `午後${wide(h - 12)}時`);
/** news: 通報。today: きょうの日付 [年, 月, 日](日本時間)。返り値は { lines: 冒頭の文, next: 天気図へのつなぎ }。 */
export function opening({ date, hour, chart, news }, today) {
  const at = hourOf(hour ?? 12), day = `${wide(date[1])}月${wide(date[2])}日`, now = date.every((v, i) => v === today[i]) ? '今日' : '';
  const lines = [hour === undefined ? `気象庁発表の、${day}${at}の気象通報です。` : `気象庁の観測による、${day}${at}の、気象通報ツアーです。`, `初めに、${now || day}${at}の各地の天気は、`];
  return { lines, next: chart ? `つづいて、${chart.date[2] === date[2] ? '' : `${wide(chart.date[1])}月${wide(chart.date[2])}日`}${hourOf(chart.hour)}の天気図です。` : news.length ? 'つづいて、漁業気象です。' : '' };
}
export const jst = (ms) => { const d = new Date(ms + 9 * 3600e3); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; };
