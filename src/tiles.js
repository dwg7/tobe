// タイル: 使う順に先に取り、地図には手元から渡す。まだ来ていないものは、粗い絵が下に見える(地図も軌道も知らない)。
const blank = (color) => { let p; return () => (p ??= new Promise((r) => { const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }); const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 1, 1); c.toBlob(async (b) => r(await b.arrayBuffer()), 'image/png'); })); };

/** sources: { 名前: { url, none } か { get } }。get: 自分で読む関数。絵がなければ null を返す。none: 配信元に絵がない所(404)で代わりに使う色。なければ null を返す。 */
export function larder(sources, { lanes = 32, cache = 'default' } = {}) {
  const strays = [], have = new Map(), queue = [], count = { got: 0, bytes: 0, failed: 0, none: 0, late: 0, unplanned: 0 };
  const empty = Object.fromEntries(Object.entries(sources).filter(([, s]) => s.none).map(([k, s]) => [k, blank(s.none)]));
  let busy = 0;
  const fetchOne = async (item) => {
    const s = sources[item.key.split('/')[0]], at = item.key.split('/').slice(1);
    for (let tries = 0; ; tries++) {
      try {
        if (s.get) { const b = await s.get(...at, AbortSignal.timeout(12000)); b ? (count.got++, count.bytes += b.byteLength) : count.none++; return b; }
        const r = await fetch(s.url(...at), { cache, signal: AbortSignal.timeout(12000) });
        if (r.status === 404 || r.status === 204) { count.none++; return s.none ? await empty[item.key.split('/')[0]]() : null; }
        if (!r.ok) throw new Error(String(r.status));
        const b = await r.arrayBuffer(); count.got++; count.bytes += b.byteLength; return b;
      } catch (e) { if (tries >= 2) { count.failed++; throw e; } await new Promise((r) => setTimeout(r, 300 * 2 ** tries)); }
    }
  };
  const pump = () => {
    while (busy < lanes && queue.length) {
      const item = queue.shift(); if (item.started) continue;
      item.started = true; busy++;
      fetchOne(item).then((b) => { item.done = true; item.at = performance.now(); item.ok(b); }, (e) => { item.done = true; item.bad = true; item.ng(e); }).finally(() => { busy--; pump(); });
    }
  };
  const want = (key, need = 0, due = need) => {
    let it = have.get(key);
    if (!it) { it = { key, need, due }; it.data = new Promise((ok, ng) => { it.ok = ok; it.ng = ng; }); it.data.catch(() => {}); have.set(key, it); queue.push(it); }
    return it;
  };
  return {
    count, strays,
    get: (key) => want(key).data,
    /** [{ key, need, due }] を取り始める。need: 取る順。 due: 実際に使う秒(なければ need と同じ)。 */
    plan(list) { for (const { key, need, due } of list) want(key, need, due); queue.sort((a, b) => a.need - b.need); pump(); },
    /** まだ取り始めていないもののうち、test(名前) に合うものをやめる。 */
    drop(test) { for (let i = queue.length; i--;) { const it = queue[i]; if (!it.started && test(it.key)) { queue.splice(i, 1); have.delete(it.key); it.ng(new Error('dropped')); } } },
    /** 地図からの求め。手元になければ、いちばん先に取る。 */
    async serve(key) {
      const known = have.has(key), it = want(key);
      if (!known) { count.unplanned++; it.stray = true; strays.push(key); }
      if (!it.done) { count.late++; if (!it.started) { const i = queue.indexOf(it); queue.splice(i, 1); queue.unshift(it); pump(); } }
      return it.data;
    },
    /** まだの枚数。before 秒までに使うものだけ数える。 */
    left: (before = Infinity) => { let n = 0; for (const it of have.values()) if (!it.done && it.need <= before) n++; return n; },
    /** began(ms)に飛び始めて、使う時(due + slack 秒)に間に合わなかった枚数。 */
    slipped: (began, slack) => [...have.values()].filter((it) => !it.stray && it.due >= 0 && !(it.at <= began + (it.due + slack) * 1000)).length,
    slipTimes: (began, slack) => { const n = {}; for (const it of have.values()) if (!it.stray && it.due >= 0 && !(it.at <= began + (it.due + slack) * 1000)) { const k = Math.floor((it.due + slack) / 5) * 5; n[k] = (n[k] ?? 0) + 1; } return Object.entries(n).map(([k, v]) => `${k}s:${v}`).join(' '); },
    waiting: () => [...have.values()].filter((it) => !it.done).sort((a, b) => a.need - b.need),
  };
}

/** 飛びながら間に合うか。rate: 1秒に取れる枚数。待ち行列のどの一枚も、使う時までに届く見込みなら true。 */
export const inTime = (waiting, rate, margin = 1) => waiting.every((it, i) => (i + 1) / rate <= (it.due ?? it.need) - margin);
