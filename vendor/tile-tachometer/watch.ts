import type { TileStatus } from "./gauge.ts";

/** The slice of a MapLibre map this module needs; a fake can stand in for tests. */
export interface TileEventSource {
  on(type: string, listener: (event: TileEvent) => void): unknown;
  off(type: string, listener: (event: TileEvent) => void): unknown;
}

export interface TileEvent {
  tile?: { state?: string };
}

/**
 * Count the map's own tiles on their way, from its public events
 * (dataloading / data / dataabort / error). Queued tiles count: a tile is
 * pending from dataloading until it loads, unloads, aborts, or errors.
 * Semantics carried over from michiyuki's tile-watch (CC0-1.0).
 * Returns the unwatch function.
 */
export function watchTiles(
  map: TileEventSource,
  report: (status: TileStatus) => void,
): () => void {
  const pending = new Set<object>();
  let failed = 0;
  let said = "";
  const say = () => {
    for (const tile of pending) {
      const state = (tile as { state?: string }).state;
      if (state === "errored") {
        pending.delete(tile);
        failed++;
      } else if (state === "loaded" || state === "unloaded") {
        pending.delete(tile);
      }
    }
    const key = `${pending.size} ${failed}`;
    if (key !== said) {
      said = key;
      report({ waiting: pending.size, failed });
    }
  };
  const handlers: Record<string, (event: TileEvent) => void> = {
    dataloading: (e) => {
      if (e.tile) {
        pending.add(e.tile);
        say();
      }
    },
    data: (e) => {
      if (e.tile) {
        pending.delete(e.tile);
        say();
      }
    },
    dataabort: (e) => {
      if (e.tile) {
        pending.delete(e.tile);
        say();
      }
    },
    error: (e) => {
      if (e.tile) {
        pending.delete(e.tile);
        failed++;
        say();
      }
    },
    render: () => {
      if (pending.size > 0) say();
    },
    idle: () => say(),
  };
  for (const [type, listener] of Object.entries(handlers)) map.on(type, listener);
  say();
  return () => {
    for (const [type, listener] of Object.entries(handlers)) map.off(type, listener);
  };
}
