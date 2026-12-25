/** Pure gauge math and status wording. No DOM, no MapLibre. */

export interface TileStatus {
  /** Tiles on their way, queued ones included. */
  waiting: number;
  /** Tiles that failed: waiting does not bring them. */
  failed?: number;
}

export interface DescribedTiles {
  improving: boolean;
  waiting: number;
  failed: number;
  /** Tooltip / aria-label text. The count lives here, not on the dial. */
  title: string;
}

export const DEFAULT_MAX = 100;
export const DEFAULT_RED_FROM = 20;

const count = (n: number | undefined): number =>
  n !== undefined && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/**
 * Needle position as a fraction of the dial, logarithmic:
 * log(1+n)/log(1+max). Normal load (20-30 tiles) sits in the last third,
 * where the needle still moves; a pile-up past max pins it at the end.
 */
export function gaugeFraction(waiting: number, max: number = DEFAULT_MAX): number {
  const n = count(waiting);
  if (n === 0) return 0;
  return Math.min(1, Math.log(1 + n) / Math.log(1 + max));
}

/** Needle angle in degrees: -90 (rest, pointing left) to +90 (full). */
export function needleAngle(waiting: number, max: number = DEFAULT_MAX): number {
  return -90 + 180 * gaugeFraction(waiting, max);
}

export function isRed(waiting: number, redFrom: number = DEFAULT_RED_FROM): boolean {
  return count(waiting) >= redFrom;
}

/** Wording carried over from michiyuki's TileControl (CC0-1.0). */
export function describeTiles(status: TileStatus): DescribedTiles {
  const waiting = count(status.waiting);
  const failed = count(status.failed);
  const tiles = (n: number) => `${n} ${n === 1 ? "tile" : "tiles"}`;
  const words = [
    waiting > 0
      ? `${tiles(waiting)} loading: waiting will make the picture better`
      : "Nothing loading: waiting will not change the picture",
  ];
  if (failed > 0) words.push(`${tiles(failed)} failed`);
  return { improving: waiting > 0, waiting, failed, title: words.join(" · ") };
}

/** Map-source tiles plus host-reported tiles; either side may be absent. */
export function combineStatus(
  watched: TileStatus | null,
  reported: TileStatus | null,
): DescribedTiles {
  return describeTiles({
    waiting: (watched?.waiting ?? 0) + (reported?.waiting ?? 0),
    failed: (watched?.failed ?? 0) + (reported?.failed ?? 0),
  });
}

const point = (fraction: number, r: number, cx: number, cy: number): [number, number] => {
  const a = Math.PI * (1 - fraction);
  return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
};

const fmt = (n: number) => Math.round(n * 100) / 100;

/**
 * The dial as an SVG string (viewBox 0 0 100 64): arc, red zone from
 * `redFrom`, ticks at 0/5/10/20/50/100, needle, and a warning sign at the
 * needle's base when tiles failed. Colors come from CSS variables so the
 * light and dark themes share one drawing.
 */
export function gaugeSvg(
  status: TileStatus,
  options: { max?: number; redFrom?: number } = {},
): string {
  const max = options.max ?? DEFAULT_MAX;
  const redFrom = options.redFrom ?? DEFAULT_RED_FROM;
  const d = describeTiles(status);
  const [rx, ry] = point(gaugeFraction(redFrom, max), 40, 50, 52);
  const [ex, ey] = point(1, 40, 50, 52);
  let ticks = "";
  for (const v of [0, 5, 10, 20, 50, 100]) {
    if (v > max) continue;
    const [a, b] = point(gaugeFraction(v, max), 40, 50, 52);
    const [c, e] = point(gaugeFraction(v, max), 45, 50, 52);
    const cls = v >= redFrom ? "tt-tick tt-tick-red" : "tt-tick";
    ticks += `<line class="${cls}" x1="${fmt(a)}" y1="${fmt(b)}" x2="${fmt(c)}" y2="${fmt(e)}"/>`;
  }
  const angle = fmt(needleAngle(d.waiting, max));
  const needleCls = isRed(d.waiting, redFrom) ? "tt-needle tt-needle-red" : "tt-needle";
  const warn = d.failed > 0 ? `<text class="tt-warn" x="50" y="63" text-anchor="middle">⚠</text>` : "";
  return (
    `<svg viewBox="0 0 100 64" role="img" aria-hidden="true">` +
    `<path class="tt-arc" d="M10 52 A40 40 0 0 1 90 52"/>` +
    `<path class="tt-arc-red" d="M${fmt(rx)} ${fmt(ry)} A40 40 0 0 1 ${fmt(ex)} ${fmt(ey)}"/>` +
    ticks +
    `<g class="${needleCls}" style="transform:rotate(${angle}deg)">` +
    `<line x1="50" y1="52" x2="50" y2="18"/></g>` +
    `<circle class="tt-hub" cx="50" cy="52" r="4.5"/>` +
    warn +
    `</svg>`
  );
}
