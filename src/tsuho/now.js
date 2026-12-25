// いまの通報: 気象庁の観測(アメダス)と実況天気図から、放送原稿と同じ形の通報を組む(地図も画面も知らない)。
// 放送原稿がホームページに載るのは次の日の18時ごろなので、いちばん新しい天気は、こちらで組む。
import station from './station.json' with { type: 'json' };
import { WINDS } from './bulletin.js';

const AMEDAS = 'https://www.jma.go.jp/bosai/amedas/data', FEED = 'https://www.data.jma.go.jp/developer/xml/feed', ENOUGH = 20, WAIT = 12000; // ENOUGH: 通報を組むのに要る地点の数
/** 自動観測の天気の番号(気象庁の資料、表 0 20 212)を、放送の言葉にする。 */
const SKY = ['晴れ', 'くもり', '煙霧', '霧', '降水', '霧雨', '霧雨', '雨', '雨', 'みぞれ', '雪', '凍雨', '霧雪', 'にわか雨', 'にわか雪', 'ひょう', '雷'];
/** 風力0〜12の境目 m/秒(気象庁風力階級表)。 */
const BEAUFORT = [0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
const wide = (n) => String(n).replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace('-', 'ー');
const good = (v) => (v && v[0] !== null && v[0] !== undefined && !(v[1] >= 4) ? v[0] : null);                   // 欠けた値と、疑わしい値は使わない

/** 観測の一地点を、放送原稿の一行にする。 */
export function rowOf(name, m) {
  const temp = good(m.temp), t = temp === null ? '気温不明' : `${wide(Math.round(temp) || 0)}度`; if (name === '富士山') return { name, text: temp === null ? t : `気温${t}`, wind: null, sky: null, hPa: null };
  const speed = good(m.wind), way = good(m.windDirection), force = speed === null ? null : BEAUFORT.filter((b) => speed >= b).length, blows = force > 0 && way > 0, p = good(m.normalPressure), hPa = p === null ? null : wide(String(Math.round(p) % 100).padStart(2, '0')), sky = SKY[good(m.weather) ?? -1] ?? '天気不明';
  const wind = blows ? { from: (way % 16) * 22.5, force } : null, air = blows ? `${WINDS[way % 16]} 風力${wide(force)}` : force === 0 ? '風弱く' : '風向風力不明';
  return { name, text: `${air} ${sky} ${hPa === null ? '気圧不明' : `${hPa}ｈＰａ`} ${t}`, wind, sky, hPa };
}
export const rowsOf = (table) => Object.entries(station).filter(([, s]) => s.id && table[s.id]).map(([name, s]) => rowOf(name, table[s.id]));

const far = ({ at: [[lng, lat]] }) => Math.hypot((lng - 138) * 0.8, lat - 37); // 日本に近い順に読む
const KIND = { 温暖前線: 'warm', 寒冷前線: 'cold', 停滞前線: 'still', 閉塞前線: 'joined' };
const line = (s) => [...s.matchAll(/([+-][\d.]+)([+-][\d.]+)/g)].map(([, lat, lng]) => [+lng < 0 ? +lng + 360 : +lng, +lat]), thin = (p, most) => { const n = Math.max(1, Math.ceil((p.length - 1) / most)); return p.filter((_, i) => i % n === 0 || i === p.length - 1); };
/** 実況天気図の電文を { at: 日時, news, isobars: [{ hPa, line }] } にする。news は、原稿の漁業気象と同じ形。文は、位置、気圧、動きだけを、原稿の言い方で書く。 */
export function chartOf(xml) {
  const at = /<TargetDateTime>(.*?)</.exec(xml)?.[1]; if (!at) return null;
  const items = xml.split('<Item>').slice(1).map((x) => ({ x, type: /<Type>(.*?)</.exec(x)?.[1], line: line(/<jmx_eb:Line[^>]*>([^<]*)/.exec(x)?.[1] ?? '') })), news = [], isobars = [];
  for (const { x, type, line: l } of items) {
    if (type === '等圧線') isobars.push({ hPa: +/<jmx_eb:Pressure[^>]*>(\d+)/.exec(x)?.[1], line: thin(l, 60) });
    else if (KIND[type]) { const p = thin(l, 12); if (p.length > 1) news.push({ text: '', at: p, systems: [], fronts: [{ kind: KIND[type], line: type === '寒冷前線' ? p.reverse() : p }], isobar: null }); } // 電文の線は西から東で、寒冷前線だけは低気圧で終わる
    else if (/低気圧|高気圧|台風|低圧部/.test(type ?? '')) {
      const c = line(/<jmx_eb:Coordinate[^>]*>([^<]*)/.exec(x)?.[1] ?? '')[0], hPa = /<jmx_eb:Pressure[^>]*>(\d+)/.exec(x)?.[1]; if (!c || !hPa) continue;
      const [, how, kmh] = /<jmx_eb:Speed([^>]*)unit="km\/h">(\d*)</.exec(x) ?? [], way = /<jmx_eb:Direction[^>]*>(\d+)</.exec(x)?.[1], to = way === undefined ? null : WINDS[Math.round(way / 22.5) % 16], slow = /ゆっくり/.test(how ?? '');
      const lng = Math.round(c[0]), where = `北緯${wide(Math.round(c[1]))}度、${lng > 180 ? '西経' : '東経'}${wide(lng > 180 ? 360 - lng : lng)}度には、${wide(hPa)}ｈＰａの${type}があって、`;
      news.push({ text: where + (to && kmh ? `${to}へ毎時${wide(kmh)}キロで進んでいます。` : to && slow ? `${to}へゆっくり進んでいます。` : 'ほとんど停滞しています。'), at: [c], systems: [{ at: c, hPa: wide(hPa), kind: type === '高気圧' ? 'high' : 'low', name: type, move: to && kmh ? { to: +way, kmh: +kmh } : null }], fronts: [], isobar: null });
    }
  }
  return { at, isobars, news: [...news.filter((n) => n.fronts.length), ...news.filter((n) => n.systems.length).sort((a, b) => far(a) - far(b))] };
}

const get = async (url, kind = 'text') => { const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(WAIT) }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r[kind](); };
const clock = (iso) => { const [, y, m, d, h] = /(\d+)-(\d+)-(\d+)T(\d+)/.exec(iso).map(Number); return { date: [y, m, d], hour: h }; }; // 気象庁の日時は、日本時間で書いてある
/** 1時間前の時刻。iso は日本時間。 */
const before = (iso) => new Date(Date.parse(iso) - 3600e3 + 9 * 3600e3).toISOString().slice(0, 19) + '+09:00';

/** いちばん新しい正時の観測。天気は正時にだけ付くので、まだ付いていなければ、1時間戻る。 */
async function observed() {
  let at = (await get(`${AMEDAS}/latest_time.txt`)).trim().replace(/T(\d+):.*$/, 'T$1:00:00+09:00');
  for (let i = 0; i < 3; i++, at = before(at)) { const table = await get(`${AMEDAS}/map/${at.slice(0, 19).replace(/\D/g, '')}.json`, 'json').catch(() => ({})), rows = rowsOf(table); if (rows.filter((r) => r.sky && r.sky !== '天気不明').length >= ENOUGH) return { ...clock(at), rows }; }
  throw new Error('amedas');
}
/** いちばん新しい実況天気図。なければ null。 */
async function charted() {
  for (const f of ['regular.xml', 'regular_l.xml']) { const feed = await get(`${FEED}/${f}`), urls = [...feed.matchAll(/https:[^<"]*?(\d{14})_\d+_VZSA50_\d+\.xml/g)].sort((a, b) => b[1] - a[1]); if (urls.length) return chartOf(await get(urls[0][0])); }
  return null;
}
/** 観測と天気図から組んだ通報。形は bulletin.js の parse と同じで、hour(観測の時)、chart(天気図の { date, hour })、isobars を足す。 */
export async function now() {
  const [seen, map] = await Promise.all([observed(), charted().catch((e) => { console.error(e); return null; })]);
  return { ...seen, ships: [], news: map?.news ?? [], isobars: map?.isobars ?? [], chart: map && clock(map.at) };
}
