// 線路: 駅の名前から駅を決め、駅と駅の間の線路をたどる(時刻も地図も知らない)。
// 網は国土数値情報の鉄道データから作る(tools/make-rail.py)。運行の本数や列車の行き先は、持っていない。
const KM = 111.13, km = (a, b) => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * KM);
const lengthOf = (p) => p.reduce((s, q, i) => (i ? s + km(p[i - 1], q) : 0), 0);
const CHANGE = 6, SIDE = 1.4, OTHER = 1.1, FAST = 0.8, NEAR = 15; // 乗り換えの重さ(km)、JRの幹でない線、JRでない線、新幹線の重さ、町から駅まで(km)
const [SHINKANSEN, JR] = [0, 1];
/** 使える線路。JRで、鉄道で、新幹線で。 */
const USE = { jr: (k) => k <= JR, train: () => true, shinkansen: (k) => k <= JR };
export const PREF = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');
const tidy = (s) => s.normalize('NFKC').replace(/\s/g, '').replace(/[ケがヶヵ]/g, 'ヶ').replace(/駅$/, '');

export function railway({ station, node, edge, change }) {
  const at = [], links = []; let x = 0, y = 0;
  for (let i = 0; i < node.length; i += 2) { x += node[i]; y += node[i + 1]; at.push([x / 1e4, y / 1e4]); links.push([]); }
  edge.forEach(([a, b, kind, main, bend], i) => {
    const line = [at[a]]; let [u, v] = at[a].map((n) => Math.round(n * 1e4)); for (let j = 0; j < bend.length; j += 2) { u += bend[j]; v += bend[j + 1]; line.push([u / 1e4, v / 1e4]); } line.push(at[b]);
    const e = { i, kind, main, line, km: lengthOf(line) }; links[a].push({ to: b, e }); links[b].push({ to: a, e, back: true });
  });
  for (const [a, b] of change) { links[a].push({ to: b }); links[b].push({ to: a }); }
  const all = station.map(([ja, pref, n]) => ({ ja, pref, n, at: at[n], key: tidy(ja) }));

  /** その使い方で停まる駅を、近いもの(3km)ごとにまとめる。返り値は [{ ja, pref, at, nodes }]。 */
  function named(list, by) {
    const out = [];
    for (const s of list) { if (!links[s.n].some(({ e }) => e && USE[by](e.kind))) continue; const o = out.find((q) => q.key === s.key && km(q.at, s.at) < 3); if (o) o.nodes.push(s.n); else out.push({ ...s, nodes: [s.n] }); }
    return out;
  }
  const find = (name, by) => named(all.filter((s) => s.key === tidy(name)), by);
  /** 所 p のそばの駅。同じ名前の駅があれば、それを選ぶ。 */
  function near(p, by, alike = []) {
    const list = named(all.filter((s) => km(s.at, p) < NEAR), by); if (!list.length) return null;
    return alike.map(tidy).map((k) => list.find((s) => s.key === k)).find(Boolean) ?? list.reduce((a, b) => (km(b.at, p) < km(a.at, p) ? b : a));
  }

  /** a から b まで、いちばん自然な線路。返り値は { line, edges, weight, end } か null(つながっていない)。 */
  function between(from, goal, by) {
    const cost = new Map(from.map((n) => [n, 0])), came = new Map(), heap = from.map((n) => [0, n]), ends = new Set(goal), done = new Set();
    const push = (v) => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let m = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [w, n] = pop(); if (done.has(n)) continue; done.add(n);
      if (ends.has(n)) {
        const legs = []; for (let k = n; came.has(k); k = came.get(k)[0]) legs.unshift(came.get(k)[1]);
        const line = []; for (const l of legs) if (l.e) { const p = l.back ? [...l.e.line].reverse() : l.e.line; line.push(...(line.length ? p.slice(1) : p)); }
        return { line, edges: legs.filter((l) => l.e).map((l) => l.e.i), weight: w, end: n };
      }
      for (const l of links[n]) {
        if (l.e && !USE[by](l.e.kind)) continue;
        const c = w + (l.e ? l.e.km * (l.e.kind === SHINKANSEN ? { jr: FAST, train: 1, shinkansen: 0.25 }[by] : l.e.kind !== JR ? OTHER : l.e.main ? 1 : SIDE) : CHANGE);
        if (c < (cost.get(l.to) ?? Infinity)) { cost.set(l.to, c); came.set(l.to, [n, l]); push([c, l.to]); }
      }
    }
    return null;
  }

  /** from から、stops を順に通って to まで。引き返すことになる途中の駅は、通らない。 */
  function route(from, to, stops, by) {
    let whole = between(from.nodes, to.nodes, by); if (!whole) return null;
    const via = [];
    for (const s of stops) {
      const legs = [], seen = new Set(); let start = from.nodes, ok = true;
      for (const q of [...via, s, to]) { const leg = between(start, q.nodes, by); if (!leg || leg.edges.some((i) => seen.has(i))) { ok = false; break; } leg.edges.forEach((i) => seen.add(i)); legs.push(leg); start = [leg.end]; }
      if (ok && legs.reduce((a, l) => a + l.weight, 0) < 2 * whole.weight + 20) { via.push(s); whole.now = legs.flatMap((l) => l.line); }
    }
    return { line: whole.now ?? whole.line, via };
  }
  return { find, near, route, stations: all.map((s) => ({ ja: s.ja, at: s.at, pref: PREF[s.pref - 1] })) };
}
