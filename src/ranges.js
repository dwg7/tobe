// まとめ読み: 一つの大きなファイルの、近い所への読み取りをまとめて一度に頼む(中身の形も地図も知らない)。
// 隣り合うタイルはファイルの中でも近くに並ぶので、頼む回数が減る。
const WINDOW = 6, GAP = 60e3, MOST = 1.5e6, WAIT = 15000;   // 頼みをためるミリ秒、間がこのバイト数までなら一緒に読む、一度に読む上限、待つ上限のミリ秒

/** [{ offset, length }] を、一度に読む組に分ける。返り値は { offset, length, parts: [元の頼み] } の列。 */
export function gather(asks) {
  const out = [];
  for (const a of [...asks].sort((x, y) => x.offset - y.offset)) {
    const g = out.at(-1), end = a.offset + a.length;
    if (g && a.offset - (g.offset + g.length) <= GAP && end - g.offset <= MOST) { g.length = Math.max(g.length, end - g.offset); g.parts.push(a); } else out.push({ offset: a.offset, length: a.length, parts: [a] });
  }
  return out;
}

/** PMTiles の部品に渡す読み手。count: 頼んだ回数と、受け取ったバイト数。 */
export class Ranges {
  constructor(url) { this.url = url; this.asks = []; this.count = { asked: 0, bytes: 0 }; }
  getKey() { return this.url; }
  getBytes(offset, length) { return new Promise((ok, ng) => { if (!this.asks.length) setTimeout(() => this.send(), WINDOW); this.asks.push({ offset, length, ok, ng }); }); }
  send() {
    const asks = this.asks; this.asks = [];
    for (const g of gather(asks)) this.read(g).then(({ data, etag }) => { for (const p of g.parts) p.ok({ data: data.slice(p.offset - g.offset, p.offset - g.offset + p.length), etag }); }, (e) => { for (const p of g.parts) p.ng(e); });
  }
  async read({ offset, length }) {
    this.count.asked++;
    const r = await fetch(this.url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` }, signal: AbortSignal.timeout(WAIT) }); if (r.status !== 206) { r.body?.cancel(); throw new Error(`${this.url} ${r.status}`); } // 全部が返って来たら、受け取らずにやめる
    const data = await r.arrayBuffer(); this.count.bytes += data.byteLength; return { data, etag: r.headers.get('etag') ?? undefined };
  }
}
