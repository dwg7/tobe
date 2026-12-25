import type { IControl, Map as MapLibreMap } from "maplibre-gl";
import {
  combineStatus,
  gaugeSvg,
  DEFAULT_MAX,
  DEFAULT_RED_FROM,
  type DescribedTiles,
  type TileStatus,
} from "./gauge.ts";
import { watchTiles } from "./watch.ts";

export type TachometerTheme = "auto" | "light" | "dark";

export interface TileTachometerOptions {
  /** Count the map's own source tiles from its events. Default true.
   *  With false, only host-reported tiles (tiles()) are shown. */
  watch?: boolean;
  /** Full-scale tile count. Default 100. */
  max?: number;
  /** Waiting count where the red zone starts. Default 20. */
  redFrom?: number;
  /** "auto" follows prefers-color-scheme. Default "auto". */
  theme?: TachometerTheme;
  /** Hide the control while nothing is loading and nothing failed.
   *  Default false: the needle rests at zero, like an idling tachometer. */
  hideWhenIdle?: boolean;
}

/**
 * A tachometer for tile loading: one question, whether waiting will make
 * the picture better. The needle shows tiles on their way on a logarithmic
 * dial; the count itself is in the tooltip, not on the dial.
 */
export class TileTachometerControl implements IControl {
  private readonly watch: boolean;
  private readonly max: number;
  private readonly redFrom: number;
  private readonly hideWhenIdle: boolean;
  private theme: TachometerTheme;
  private root: HTMLDivElement | null = null;
  private unwatch: (() => void) | null = null;
  private watched: TileStatus | null = null;
  private reported: TileStatus | null = null;
  private lastSvg = "";

  constructor(options: TileTachometerOptions = {}) {
    this.watch = options.watch !== false;
    this.max = options.max ?? DEFAULT_MAX;
    this.redFrom = options.redFrom ?? DEFAULT_RED_FROM;
    this.hideWhenIdle = options.hideWhenIdle === true;
    this.theme = options.theme ?? "auto";
  }

  /** Report tiles the host loads itself, outside the map's sources.
   *  null: the host has nothing more to say. */
  tiles(status: TileStatus | null): void {
    this.reported = status;
    this.render();
  }

  /** Switch theme at runtime; "auto" follows prefers-color-scheme. */
  setTheme(theme: TachometerTheme): void {
    this.theme = theme;
    if (this.root) this.root.dataset.theme = theme;
  }

  getTheme(): TachometerTheme {
    return this.theme;
  }

  /** Current combined status, as the tooltip words it. */
  status(): DescribedTiles {
    return combineStatus(this.watched, this.reported);
  }

  onAdd(map: MapLibreMap): HTMLElement {
    const root = document.createElement("div");
    root.className = "maplibregl-ctrl maplibregl-ctrl-group tile-tachometer";
    root.dataset.theme = this.theme;
    this.root = root;
    this.lastSvg = "";
    if (this.watch) {
      this.unwatch = watchTiles(map, (status) => {
        this.watched = status;
        this.render();
      });
    }
    this.render();
    return root;
  }

  onRemove(): void {
    this.unwatch?.();
    this.unwatch = null;
    this.root?.remove();
    this.root = null;
  }

  private render(): void {
    if (!this.root) return;
    const d = this.status();
    const idle = d.waiting === 0 && d.failed === 0;
    this.root.style.display = this.hideWhenIdle && idle ? "none" : "";
    this.root.title = d.title;
    this.root.setAttribute("aria-label", d.title);
    this.root.dataset.improving = String(d.improving);
    const svg = gaugeSvg(d, { max: this.max, redFrom: this.redFrom });
    if (svg !== this.lastSvg) {
      this.lastSvg = svg;
      this.root.innerHTML = svg;
    }
  }
}
