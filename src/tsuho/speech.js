// 読み方: 原稿の一行を、画面の言葉ひとつずつと、放送のように読む言葉に直す(声も画面も時刻も知らない)。
// 声が読み違えそうな地名と方位だけ、かなで渡す(地名の読みは station.json の yomi)。ほかは漢字のまま渡すほうが、抑揚が自然になる。
import station from './station.json' with { type: 'json' };

const WIND = { 北: '北', 南: '南', 東: '東', 西: '西', 北東: 'ほくとう', 北西: 'ほくせい', 南東: 'なんとう', 南西: 'なんせい', 北北東: 'ほくほくとう', 東北東: 'とうほくとう', 東南東: 'とうなんとう', 南南東: 'なんなんとう', 南南西: 'なんなんせい', 西南西: 'せいなんせい', 西北西: 'せいほくせい', 北北西: 'ほくほくせい' };
const plain = (s) => s.normalize('NFKC').replace(/hPa/g, 'ヘクトパスカル').replace(/ー(?=\d)/g, 'マイナス');
const kindOf = (w) => (WIND[w] ? 'wind' : /^風力/.test(w) ? 'force' : /^(風弱く|風向)/.test(w) ? 'calm' : /ｈＰａ|^気圧/.test(w) ? 'hPa' : /度$|^気温/.test(w) ? 'temp' : 'sky');

/** 画面の言葉。向きには「の風」を付け、気圧は四桁、気温は ℃ で書く(持ち主の指示)。声は、放送と同じく原稿の下二桁で読む。 */
const written = (w) => { const k = kindOf(w), n = w.normalize('NFKC'); if (k === 'wind') return `${w}の風`; const p = /^(\d+)hPa$/.exec(n); if (p) return `${p[1].length > 2 ? p[1] : (+p[1] < 50 ? 1000 : 900) + +p[1]}hPa`; const d = /^(気温)?(ー?)(\d+)度$/.exec(n); return d ? `${d[1] ? '気温 ' : ''}${d[2] ? '−' : ''}${d[3]}℃` : w; };

/** 読むのにかかる、およその長さ(秒)。漢字は長く、かなは短く、句読点は間になる。 */
export const lasting = (s) => 0.35 + [...s].reduce((a, c) => a + (/[、。]/.test(c) ? 0.32 : /\d/.test(c) ? 0.3 : /[一-龠]/.test(c) ? 0.24 : /[ゃゅょっー]/.test(c) ? 0.07 : 0.125), 0);

/** 一地点の読み。返り値は { text: 声に渡す文, need: 秒, words: [{ text: 画面の言葉, kind, at: 読み始める割合 }] }。初めの言葉は「石垣島では」。 */
export function reading(row) {
  const say = (w) => (kindOf(w) === 'wind' ? `${WIND[w]}の風` : plain(w)), name = `${station[row.name]?.yomi ?? row.name}では、`, list = row.text.split(' '), parts = list.map((w, i) => say(w) + (i < list.length - 1 ? '、' : '。'));
  const long = [name, ...parts].map((s) => lasting(s) - 0.35), all = long.reduce((a, b) => a + b, 0); let sum = 0;
  return { text: name + parts.join(''), need: all + 0.35, words: [`${row.name}では`, ...list].map((w, i) => { const at = sum / all; sum += long[i]; return i ? { text: written(w), kind: kindOf(w), at } : { text: w, kind: 'name', at }; }) };
}
/** 画面の字と読みの組 parts を、一続きに読む。rate: 読む速さ。返り値の形は reading と同じ。 */
export function spelled(parts, rate = 1) {
  const long = parts.map(([, s]) => lasting(s) - 0.35), all = long.reduce((a, b) => a + b, 0); let sum = 0;
  return { text: parts.map(([, s]) => s).join(''), need: (all + 0.35) / rate, words: parts.map(([text], i) => { const at = sum / all; sum += long[i]; return { text, at }; }) };
}
/** 漁業気象の文の読み。 */
export const sentence = (s) => { const text = plain(s); return { text, need: lasting(text) }; };
/** 気温の数字。わからなければ null。 */
export const degrees = (row) => { const m = /(ー?)([０-９]+)度$/.exec(row.text); return m ? (m[1] ? -1 : 1) * +m[2].normalize('NFKC') : null; };
