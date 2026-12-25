// いろいろな頼みを、画面なしで最後まで通す: node tools/tour.mjs ['#根室から/稚内まで/飛べ' … か、リンクを並べたファイル]
import { readFileSync } from 'node:fs';
import { read } from '../src/ask.js'; import { atlas } from '../src/atlas.js'; import called from '../src/called.js'; import { gazetteer } from '../src/place.js'; import { planOf, explain } from '../src/plan.js'; import also from '../src/also.js';
import { direct } from '../src/direct.js'; import { compile } from '../src/compile.js'; import { railway } from '../src/rail.js'; import { short } from '../src/fit.js'; import { airfields } from '../src/airport.js';
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url))), book = atlas(gazetteer(load('place.json'), also), called); const air = airfields(load('airport.json')); book.spots(load('spot.json'), load('place.json').pref);
let net; const railOf = async () => (net ??= railway(load('rail.json'))); book.stations((await railOf()).stations);
const LIST = process.argv[2]?.startsWith('#') ? process.argv.slice(2) : readFileSync(process.argv[2] ?? new URL('asks.txt', import.meta.url), 'utf8').split('\n').filter((l) => /^#[^# ]/.test(l));
for (const q of LIST) {
  const t0 = performance.now(), ask = read(q), ends = ask?.along === 'straight' ? air.ends(ask) : undefined, r = ask ? await planOf(ask, book, (n) => load(`shore/${n}.json`), railOf, ends) : { wrong: [] };
  if (!r.plan) { console.log('STOP ', q, '→', explain(r.wrong, 'ja').map((e) => `${e.why} ${e.how}`).join(' ')); continue; }
  const timed = (seconds) => planOf({ ...ask, seconds }, book, (n) => load(`shore/${n}.json`), railOf, ends), need = await short(r.plan, async (s) => (await timed(s)).plan);
  if (need <= 180 && need && !ask.seconds) Object.assign(r, await timed(need)); else if (need) { console.log('FAST ', q, '→', explain([{ why: 'fast', what: r.plan.seconds, need }], 'ja').map((e) => e.why + e.how).join()); continue; }
  if (r.skipped.length) console.log('      寄れない:', r.skipped.map((s) => s.ja ?? s).join());
  try {
    const f = direct(r.plan), m = compile(f, r.plan.line, () => 0), s = m.poses; let turn = 0; for (let i = 20; i < s.length; i++) turn = Math.max(turn, Math.abs(s[i].bearing - s[i - 20].bearing));
    console.log(turn > 60 || m.flow > 1.95 ? 'BAD  ' : 'fly  ', q, '→', `${r.plan.km}km ${r.plan.seconds}s`, `flow ${m.flow.toFixed(2)} top ${Math.max(...m.heights).toFixed(1)}km turn ${turn.toFixed(0)}°/s rho ${f.rho.toFixed(2)}`, f.sights.map((x) => x.name.ja + (x.kind ? '◎' : '')).join(' '), `${(performance.now() - t0).toFixed(0)}ms`);
  } catch (e) { console.log('BROKE', q, e.message); }
}
