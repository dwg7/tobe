// 旅: リンクから、飛ぶ計画と、海を塗る面をそろえる。リンクに頼みがなければ、最初の一本にする。データはここで取る。
import { read, write, tongue } from './ask.js';
import { gazetteer } from './place.js';
import { planOf, explain, fixes, title, leftOut, missed, aloft } from './plan.js';
import { short } from './fit.js';
import { unseen, longer } from './longer.js';
import { railway } from './rail.js';
import also from './also.js';
import { atlas } from './atlas.js';
import { airfields } from './airport.js';
import called from './called.js';
import coast from './coast.json';
import { first, whole, WHOLE } from './flight.js';
import cells from './sea.json' with { type: 'json' };

const RAILS = new Set(['jr', 'train', 'shinkansen']);
const CELL = 3, REACH = 1.6;                                // 海の面の一区画(度)。道からこの度数より近い区画は、細かい面を使う
const query = new URL(import.meta.url).search;
export const load = async (f) => { for (let i = 0; ; i++) { try { const r = await fetch(`data/${f}${query}`); if (!r.ok) throw new Error(`${f} ${r.status}`); return await r.json(); } catch (e) { if (i >= 2) throw e; await new Promise((r) => setTimeout(r, 400 * 2 ** i)); } } };

/** 海を塗る面6段。道の近くは細かく、遠くは粗く。reach: 近いとみなす度数。 */
export async function seaAround(line, reach = REACH) {
  const near = new Set(), key = (v) => Math.floor(v / CELL) * CELL;
  for (const [x, y] of line) for (const dx of [-reach, 0, reach]) for (const dy of [-reach, 0, reach]) near.add(`${key(x + dx)}_${key(y + dy)}`);
  const far = await load('sea/far.json'), index = cells.filter((k) => near.has(k) && far[k]), fine = new Map();
  await Promise.all(index.map(async (k) => { try { const r = await fetch(`data/sea/${k}.json${query}`); if (r.ok) fine.set(k, await r.json()); } catch { /* 粗い面のまま */ } })); // 島のない区画には細かい面がないので、頼まない(cells は、ある区画の表)
  return [0, 1, 2, 3, 4, 5].map((i) => Object.keys(far).flatMap((k) => (fine.get(k) ?? far[k])[i]));
}

/** size: 画面の [幅, 高さ]。返り値は { plan, sea, left: 寄れなかった所の知らせ, more: { label, href } 見せきれる長さの道へのリンク } か { stop: { why, how, fixes: [{ label, href }] } }。named: 題が決まったら呼ぶ。 */
export async function journey({ search, hash }, lang, named, size) {
  const ask = read(hash);
  if (!ask && /[?&]from=/.test(search)) { const [{ why, how }] = explain([{ why: 'old' }], lang); return { stop: { why, how } }; }
  if (!ask) { const plan = first(coast.line); named(title(plan, lang)); const m = missed(unseen(plan, size), plan.seconds, WHOLE, lang); return { plan, sea: coast.sea, left: m?.text ?? '', more: m && { label: m.label, href: write(whole(lang), lang) } }; }
  const fail = (wrong) => { const all = explain(wrong, lang); return { stop: { why: all.map((e) => e.why).slice(0, 2).join('\n'), how: all.map((e) => e.how).slice(0, 2).join('\n'), fixes: fixes(wrong, lang, ask) } }; };
  for (const why of ['cut', 'garbled']) if (ask.wrong.some((w) => w.why === why)) return fail([{ why }]);
  const [place, fields] = await Promise.all([load('place.json'), ask.along === 'straight' ? load('airport.json').then(airfields) : null]), air = fields?.ends(ask), book = atlas(gazetteer(place, also), called), rings = {}, shoreOf = (n) => (rings[n] ??= load(`shore/${n}.json`));
  let net = null; const railOf = () => (net ??= load('rail.json').then(railway));
  // 地名の表で足りないときだけ、名所の表と、駅の表を取る。
  const rest = { ...ask, from: air?.from ? null : ask.from, to: air?.to ? null : ask.to }; // 空港は、もう決まっている
  if (book.lacks(rest)) book.spots(await load('spot.json'), place.pref);
  if (!RAILS.has(ask.along) && book.lacks(rest, true)) book.stations((await railOf()).stations);
  const timed = (seconds) => planOf({ ...ask, seconds }, book, shoreOf, railOf, air);
  let made = await planOf(ask, book, shoreOf, railOf, air); if (made.wrong) return fail(made.wrong);
  let need = await short(made.plan, async (seconds) => (await timed(seconds)).plan);
  if (need <= 180 && need && !ask.seconds) { made = await timed(need); need = null; } // 秒数が任されていれば、足りる長さにする
  // 頼まれた見どころが見せきれないとき。秒数が任されていれば、見せきれる長さに延ばす。決まっていれば、そのまま飛び、延ばした道を最後に示す。
  let miss = need || !ask.see.length ? [] : unseen(made.plan, size), more = null;
  if (miss.length) { const all = await longer(made.plan, async (s) => (await timed(s)).plan, size); if (all && !ask.seconds) { made = { ...made, plan: all }; miss = []; } else more = all?.seconds; }
  const m = missed(miss, made.plan.seconds, more, lang);
  named(title(made.plan, lang));
  if (need) {
    const bare = need > 180 && ask.see.length ? (await planOf({ ...ask, see: [] }, book, shoreOf, railOf, air)).plan : null; // 寄り道が遠すぎるだけなら、そう言う
    return fail([{ why: 'fast', what: made.plan.seconds, need, bare: !!bare && !(await short(bare, async () => null)) }]);
  }
  return { plan: made.plan, sea: await seaAround(made.plan.line), ...(more ? { more: { label: m.label, href: write({ ...ask, seconds: more }, tongue(hash) ?? lang) } } : {}), left: [m?.text, leftOut(made.skipped, lang), made.plan.sights.some((s) => s.runway) && aloft(lang)].filter(Boolean).join('\n') };
}
