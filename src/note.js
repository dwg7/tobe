// 注記: 地名を、読める長さだけ出す。いつ出すかは時刻だけで決まるので、止めても戻しても同じに見える。
const HOLD = 2.4, START = 1.8, EARLY = 0.6, FADE = 0.45;
export function notes(cues, end) {
  const list = cues.map((c, i) => { const from = !i ? 0.4 : i === cues.length - 1 ? Math.min(c.from - EARLY, end - HOLD - FADE) : c.from - EARLY; return { name: c.name, from, to: i === cues.length - 1 ? end + 1 : Math.max(c.to, from + (c.start ? START : HOLD)) }; });
  return (t) => { const c = list.find((n) => t >= n.from && t <= n.to); return c ? { name: c.name, seen: Math.min(1, (t - c.from) / FADE, (c.to - t) / FADE) } : null; };
}
