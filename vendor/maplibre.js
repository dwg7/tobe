// src/maplibre.ts
import {
  cameraOfMapView,
  compileTour,
  groundOf,
  isShotControlEvent,
  parseShotScript,
  playShots,
  ShotControl,
  timelineOnMap,
  zoomWarning,
  tourTrack
} from "./michiyuki.js";

// src/track-layer.ts
import { EARTH_CIRCUMFERENCE_METRES, mercator } from "./michiyuki.js";
function railsOf(track, options = {}) {
  const drop = options.drop ?? 0.5;
  const first = track[0];
  const origin = first ? mercator(first.lng, first.lat) : [0, 0];
  const out = [];
  const points = track.map((p) => {
    const [x, y] = mercator(p.lng, p.lat);
    const above = Math.max(1, p.up - p.look.up);
    return { x: x - origin[0], y: y - origin[1], z: p.up - above * drop, t: p.t, unit: 1 / (EARTH_CIRCUMFERENCE_METRES * Math.cos(p.lat * Math.PI / 180)), gauge: Math.min(60, Math.max(0.6, above * 0.035)) };
  });
  const quad = (a, b, nx, ny, side, width) => {
    const at = (p, offset) => [p.x + nx * offset * p.gauge * p.unit, p.y + ny * offset * p.gauge * p.unit, p.z * p.unit, p.t];
    const l = side - width / 2, r = side + width / 2;
    out.push(...at(a, l), ...at(a, r), ...at(b, l), ...at(b, l), ...at(a, r), ...at(b, r));
  };
  let last, sinceTie = 0;
  for (const p of points) {
    if (!last) {
      last = p;
      continue;
    }
    const dx = p.x - last.x, dy = p.y - last.y, flat = Math.hypot(dx, dy), metres = flat / p.unit;
    if (metres < p.gauge * 0.25 && Math.abs(p.z - last.z) < p.gauge * 0.25) continue;
    const cut = metres / Math.max(1e-3, p.t - last.t) > 2e3 && metres > 20 * p.gauge;
    if (!cut && flat > 0) {
      const nx = -dy / flat, ny = dx / flat;
      quad(last, p, nx, ny, -0.5, 0.08);
      quad(last, p, nx, ny, 0.5, 0.08);
      sinceTie += metres;
      if (sinceTie >= p.gauge * 2) {
        sinceTie = 0;
        const ahead = p.gauge * 0.18 * p.unit / flat;
        const q = { ...p, x: p.x + dx * ahead, y: p.y + dy * ahead };
        quad(p, q, nx, ny, 0, 1.4);
      }
    }
    last = p;
  }
  return { vertices: new Float32Array(out), origin };
}
var VERTEX = `#version 300 es
uniform mat4 matrix; in vec4 vertex; out float second;
void main() { second = vertex.w; gl_Position = matrix * vec4(vertex.xyz, 1.0); }`;
var FRAGMENT = `#version 300 es
precision mediump float; uniform float now; in float second; out vec4 color;
void main() { color = second >= now ? vec4(1.0, 0.55, 0.12, 0.7) : vec4(0.6, 0.58, 0.55, 0.4); }`;
var TrackLayer = class {
  constructor(id = "michiyuki-track") {
    this.id = id;
  }
  id;
  type = "custom";
  renderingMode = "3d";
  rails = { vertices: new Float32Array(0), origin: [0, 0] };
  now = 0;
  dirty = true;
  gl;
  program;
  buffer;
  array;
  repaint = () => {
  };
  setTrack(track, options) {
    this.rails = railsOf(track, options);
    this.dirty = true;
    this.repaint();
  }
  /** The tour second the camera is at: what comes before it is drawn as traveled. */
  setTime(t) {
    this.now = t;
    this.repaint();
  }
  onAdd(map, context) {
    const gl = context;
    this.gl = gl;
    this.repaint = () => map.triggerRepaint();
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`track layer: ${gl.getProgramInfoLog(program)}`);
    this.program = program;
    this.buffer = gl.createBuffer();
    this.array = gl.createVertexArray();
    gl.bindVertexArray(this.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const at = gl.getAttribLocation(program, "vertex");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.dirty = true;
  }
  onRemove() {
    const gl = this.gl;
    if (!gl) return;
    gl.deleteProgram(this.program);
    gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.array);
    this.gl = void 0;
    this.repaint = () => {
    };
  }
  render(context, input) {
    const gl = context;
    const { vertices, origin } = this.rails;
    if (!this.program || vertices.length === 0) return;
    const m = input.defaultProjectionData.mainMatrix;
    const matrix = Float32Array.from({ length: 16 }, (_, i) => i < 12 ? m[i] : m[i - 12] * origin[0] + m[i - 8] * origin[1] + m[i]);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.array);
    if (this.dirty) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      this.dirty = false;
    }
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, "matrix"), false, matrix);
    gl.uniform1f(gl.getUniformLocation(this.program, "now"), this.now);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    gl.bindVertexArray(null);
  }
};

// src/tile-watch.ts
function watchTiles(map, report) {
  const pending = /* @__PURE__ */ new Set();
  let failed = 0, said = "";
  const say = () => {
    for (const tile of pending) {
      if (tile.state === "errored") {
        pending.delete(tile);
        failed++;
      } else if (tile.state === "loaded" || tile.state === "unloaded") pending.delete(tile);
    }
    const key = `${pending.size} ${failed}`;
    if (key !== said) {
      said = key;
      report({ waiting: pending.size, failed });
    }
  };
  const handlers = {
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
    idle: () => say()
  };
  const events = map;
  for (const [type, listener] of Object.entries(handlers)) events.on(type, listener);
  say();
  return () => {
    for (const [type, listener] of Object.entries(handlers)) events.off(type, listener);
  };
}

// src/tiles-status.ts
function describeTiles(status) {
  const count = (n) => n !== void 0 && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  const waiting = count(status.waiting), failed = count(status.failed);
  const tiles = (n) => `${n} ${n === 1 ? "tile" : "tiles"}`;
  const words = [waiting > 0 ? `${tiles(waiting)} loading: waiting will make the picture better` : "Nothing loading: waiting will not change the picture"];
  if (failed > 0) words.push(`${tiles(failed)} failed`);
  return { improving: waiting > 0, waiting, failed, title: words.join(" · ") };
}

// src/tile-control.ts
var TileControl = class {
  root = document.createElement("div");
  bar = document.createElement("div");
  count = document.createElement("span");
  watch;
  unwatch = null;
  watched = null;
  reported = null;
  stripes;
  constructor(options = {}) {
    this.watch = options.watch !== false;
    this.root.className = "maplibregl-ctrl maplibregl-ctrl-group";
    this.root.dataset.shotControl = "1";
    Object.assign(this.root.style, { padding: "6px 8px", font: "12px/1.4 system-ui, sans-serif", width: "200px", background: "rgba(255,255,255,0.92)", display: "none" });
    const row = document.createElement("div");
    Object.assign(row.style, { display: "flex", alignItems: "center", gap: "6px" });
    Object.assign(this.bar.style, { flex: "1", height: "4px", borderRadius: "2px" });
    this.count.style.whiteSpace = "nowrap";
    row.append(this.bar, this.count);
    this.root.append(row);
  }
  /** Shows the host's own tiles (loaded outside the map's sources); null: the host has nothing more to say. */
  tiles(status) {
    this.reported = status;
    this.render();
  }
  render() {
    if (!this.watched && !this.reported) {
      this.root.style.display = "none";
      return;
    }
    const d = describeTiles({
      waiting: (this.watched?.waiting ?? 0) + (this.reported?.waiting ?? 0),
      failed: (this.watched?.failed ?? 0) + (this.reported?.failed ?? 0)
    });
    this.root.style.display = "block";
    this.root.title = d.title;
    this.root.setAttribute("aria-label", d.title);
    const text = `▦ ${d.waiting}${d.failed ? ` ⚠ ${d.failed}` : ""}`;
    if (this.count.textContent !== text) this.count.textContent = text;
    if (this.root.dataset.improving === String(d.improving)) return;
    this.root.dataset.improving = String(d.improving);
    this.stripes?.cancel();
    this.stripes = void 0;
    Object.assign(this.bar.style, d.improving ? { background: "repeating-linear-gradient(-45deg, #f5a524 0 7px, #f9c04f 7px 14px)", backgroundSize: "20px 100%" } : { background: "#8aa0b8", backgroundSize: "auto" });
    if (d.improving) this.stripes = this.bar.animate?.([{ backgroundPosition: "0 0" }, { backgroundPosition: "20px 0" }], { duration: 600, iterations: Infinity });
  }
  onAdd(map) {
    if (this.watch) this.unwatch = watchTiles(map, (status) => {
      this.watched = status;
      this.render();
    });
    return this.root;
  }
  onRemove() {
    this.unwatch?.();
    this.unwatch = null;
    this.stripes?.cancel();
    this.root.remove();
  }
};

// src/coarse-ground.ts
var DEG = Math.PI / 180;
var M_PER_DEG = 4007501668557849e-8 / 360;
var among = (lng, lat, z) => {
  const n = 2 ** z, l = Math.min(85.05, Math.max(-85.05, lat)) * DEG;
  return [((lng + 180) / 360 % 1 + 1) % 1 * n, Math.min(n - 1e-9, Math.max(0, (1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2 * n))];
};
function tilesAlong(line, z, margin_m) {
  const keys = /* @__PURE__ */ new Set();
  const add = (lng, lat) => {
    const dLat = margin_m / M_PER_DEG, dLng = dLat / Math.max(0.05, Math.cos(lat * DEG));
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const [x, y] = among(lng + i * dLng, lat + j * dLat, z);
      keys.add(`${z}/${Math.floor(x)}/${Math.floor(y)}`);
    }
  };
  line.forEach((b, k) => {
    const a = line[Math.max(0, k - 1)], [ax, ay] = among(a[0], a[1], z), [bx, by] = among(b[0], b[1], z);
    const tile = 360 / 2 ** z * M_PER_DEG * Math.cos(b[1] * DEG), n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 4 * Math.max(1, Math.min(8, tile / Math.max(1, 4 * margin_m)))));
    for (let i = 1; i <= n; i++) add(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n);
  });
  return [...keys];
}
async function loadTile(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.arrayBuffer();
}
async function decodeImage(bytes) {
  const image = await createImageBitmap(new Blob([bytes]), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const g = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  return { size: image.width, data: g.getImageData(0, 0, image.width, image.height).data };
}
async function coarseGround(line, o) {
  const { minzoom = 0, maxzoom = 12, maxTiles = 15, margin_m = 1e4, load = loadTile, decode = decodeImage } = o;
  if (!line.length) throw new Error("coarseGround: the line has no points");
  let zoom = minzoom, asked = tilesAlong(line, zoom, margin_m);
  while (zoom < maxzoom) {
    const finer = tilesAlong(line, zoom + 1, margin_m);
    if (finer.length > maxTiles) break;
    zoom++;
    asked = finer;
  }
  const read = /* @__PURE__ */ new Map(), missing = [];
  await Promise.all(asked.map(async (key) => {
    try {
      const [z, x, y] = key.split("/");
      const { size, data } = await decode(await load(o.tiles.replace("{z}", z).replace("{x}", x).replace("{y}", y)));
      if (!(size > 0) || data.length !== size * size * 4) throw new Error("not a square image");
      const h = new Float32Array(size * size);
      for (let i = 0; i < h.length; i++) {
        const r = data[4 * i], g = data[4 * i + 1], b = data[4 * i + 2];
        h[i] = o.encoding === "mapbox" ? (r * 65536 + g * 256 + b) / 10 - 1e4 : r * 256 + g + b / 256 - 32768;
      }
      read.set(key, { size, h });
    } catch {
      missing.push(key);
    }
  }));
  const ground = (lng, lat) => {
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    const [x, y] = among(lng, lat, zoom), tile = read.get(`${zoom}/${Math.floor(x)}/${Math.floor(y)}`);
    if (!tile) return null;
    const { size, h } = tile, last = size - 1;
    const px = Math.min(last, Math.max(0, x % 1 * size - 0.5)), py = Math.min(last, Math.max(0, y % 1 * size - 0.5));
    const i = Math.min(Math.max(0, last - 1), Math.floor(px)), j = Math.min(Math.max(0, last - 1), Math.floor(py)), f = px - i, g = py - j;
    const at = (a, b) => h[Math.min(last, b) * size + Math.min(last, a)];
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  };
  return { ground, zoom, asked, missing };
}

// src/tour-tiles.ts
import { mapViewOf, sampleTimeline } from "./michiyuki.js";
var TILED = /* @__PURE__ */ new Set(["raster", "raster-dem", "vector"]);
function tourTiles(map, tour, options = {}) {
  const timeline = "timeline" in tour ? tour.timeline : tour, dt = options.dt ?? Math.max(1 / 60, timeline.duration / 6e3), fov = options.fov_deg;
  if (!(dt > 0)) throw new Error("tourTiles: dt must be positive");
  const style = map.getStyle(), terrain = map.getTerrain(), first = /* @__PURE__ */ new Map();
  const drawn = /* @__PURE__ */ new Map();
  for (const layer of style.layers) if (layer.source && layer.layout?.visibility !== "none") drawn.set(layer.source, [...drawn.get(layer.source) ?? [], layer]);
  const sources = Object.keys(style.sources).flatMap((id) => {
    const source = map.getSource(id), isTerrain = terrain?.source === id;
    if (!source || !TILED.has(source.type) || !isTerrain && !drawn.has(id) || options.sources && !options.sources.includes(id)) return [];
    return [{ id, source, isTerrain }];
  });
  const need = (source, z, x, y, at) => {
    const key = `${source}/${z}/${x}/${y}`;
    if (!first.has(key)) first.set(key, { source, z, x, y, at });
  };
  const height = map.getCanvas().clientHeight, maxPitch = map.getMaxPitch();
  const before = { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), elevation: map.getCenterElevation() };
  const clamped = map.getCenterClampedToGround(), fovBefore = map.getVerticalFieldOfView();
  map.setCenterClampedToGround(false);
  if (fov !== void 0) map.setVerticalFieldOfView(fov);
  try {
    const n = Math.max(1, Math.ceil(timeline.duration / dt - 1e-9));
    for (let k = 0; k <= n; k++) {
      const t = Math.min(timeline.duration, k * dt);
      map.jumpTo(mapViewOf(sampleTimeline(timeline, t).camera, height, maxPitch, fov));
      const zoom = map.getZoom();
      for (const { id, source, isTerrain } of sources) {
        if (!isTerrain && !drawn.get(id).some((l) => zoom >= (l.minzoom ?? 0) && zoom < (l.maxzoom ?? Infinity))) continue;
        const tiles = map.coveringTiles({
          tileSize: isTerrain ? source.tileSize * 2 : source.tileSize,
          minzoom: source.minzoom,
          maxzoom: source.maxzoom,
          roundZoom: isTerrain ? false : source.roundZoom ?? false,
          // What MapLibre also gives its own choice, though the public type leaves it out.
          terrain: map.terrain,
          calculateTileZoom: source.calculateTileZoom
        });
        for (const tile of tiles) {
          if (source.hasTile && !source.hasTile(tile)) continue;
          const { z, x, y } = tile.canonical;
          const at = Math.max(0, t - dt);
          need(id, z, x, y, at);
          if (isTerrain && z > source.minzoom) for (const up of [z - 1, Math.max(source.minzoom, Math.min(z, 5))]) need(id, up, x >> z - up, y >> z - up, at);
        }
      }
    }
  } finally {
    if (fov !== void 0) map.setVerticalFieldOfView(fovBefore);
    map.jumpTo(before);
    map.setCenterClampedToGround(clamped);
  }
  return [...first.values()].sort((a, b) => a.at - b.at);
}

// src/maplibre.ts
var idle = (map) => map.loaded() ? Promise.resolve() : new Promise((resolve) => {
  map.once("idle", () => resolve());
});
function countedGround(map, report) {
  const ground = groundOf(map);
  const bounds = map.getBounds(), ready = map.areTilesLoaded();
  return (lng, lat) => {
    const h = ground(lng, lat);
    report.samples++;
    if (h === null || h === 0 || !ready || !bounds.contains([lng, lat])) report.unverified++;
    return h;
  };
}
async function attachTour(map, options) {
  if (options.url === void 0 === (options.tour === void 0)) throw new Error("attachTour: give one of url and tour");
  const control = options.control === false ? null : new ShotControl();
  if (control) {
    map.addControl(control, options.control || "top-right");
    control.show({ kind: "loading" });
  }
  const fov = options.play?.fov_deg;
  let input;
  let script, compiled = null, terrain = null;
  let warnings = [];
  let handle = null;
  const build = async () => {
    await idle(map);
    warnings = [];
    compiled = null;
    terrain = null;
    if (typeof input === "object" && input !== null && "beats" in input) {
      const canvas = map.getCanvas();
      const hasTerrain = !!map.getTerrain();
      let ground = options.groundAt;
      if (!ground && hasTerrain) ground = countedGround(map, terrain = { samples: 0, unverified: 0 });
      const c = map.getCenter();
      compiled = compileTour(input, {
        viewport: { width: canvas.clientWidth, height: canvas.clientHeight, fov_deg: fov },
        world: { ...options.world, ground: ground ? (lng, lat) => ground(lng, lat) ?? null : () => 0 },
        start: cameraOfMapView({ lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }, canvas.clientHeight, fov === void 0 ? void 0 : map.getVerticalFieldOfView())
      });
      script = compiled.script;
      warnings.push(...compiled.diagnostics.map((d) => `${d.layer}${d.beat === null ? "" : `, beat ${d.beat + 1}`}: ${d.message}`));
      if (terrain && terrain.unverified > 0) warnings.push(`terrain was not ready when the plan was compiled: ${terrain.unverified} of ${terrain.samples} ground heights are unverified (recompile() after it has loaded, or compile ahead of time)`);
    } else {
      const parsed = parseShotScript(input);
      script = parsed;
      warnings.push(...parsed.warnings);
    }
  };
  const layer = new TrackLayer();
  let pathShown = options.path !== void 0 && options.path !== false;
  const lay = () => {
    const { timeline, restore } = timelineOnMap(map, script, options.groundAt, fov);
    restore();
    layer.setTrack(tourTrack(timeline), typeof options.path === "object" ? options.path : void 0);
  };
  const showPath = (shown) => {
    pathShown = shown;
    if (shown) {
      if (!handle) {
        lay();
        layer.setTime(0);
      }
      if (!map.getLayer(layer.id)) map.addLayer(layer);
    } else if (map.getLayer(layer.id)) map.removeLayer(layer.id);
    control?.setPath(shown);
  };
  const warnZoom = (timeline) => {
    const message = zoomWarning(timeline, map.getCanvas().clientHeight, map.getMaxZoom?.(), void 0, fov);
    if (message && !warnings.includes(message)) warnings.push(message);
  };
  const timelineNow = () => {
    const laid = timelineOnMap(map, script, options.groundAt, fov);
    laid.restore();
    return laid.timeline;
  };
  const length = () => script.shots.reduce((sum, shot) => sum + shot.duration_s, 0);
  const ready = () => control?.show({ kind: "ready", count: script.shots.length, duration: length() });
  const stop = () => {
    handle?.();
  };
  const play = () => {
    stop();
    if (pathShown) lay();
    let index = 0;
    const extra = options.play ?? {};
    const ground = options.groundAt;
    const started = playShots(map, script, {
      ...extra,
      ...ground ? { groundAt: ground } : {},
      rate: extra.rate ?? control?.rate ?? 1,
      ignoreInput: (event) => isShotControlEvent(event) || (extra.ignoreInput?.(event) ?? false),
      onShot: (i, shot) => {
        index = i;
        extra.onShot?.(i, shot);
      },
      onFrame: (time, duration) => {
        control?.show({ kind: "playing", index, count: script.shots.length, type: script.shots[index].type, time, duration, rate: handle?.rate() ?? 1 });
        layer.setTime(time);
        extra.onFrame?.(time, duration);
      },
      onEnd: (reason) => {
        handle = null;
        control?.show(reason === "done" ? { kind: "done", duration: started.duration } : { kind: reason, time: started.time(), duration: started.duration });
        extra.onEnd?.(reason);
      }
    });
    handle = started;
    return started;
  };
  if (control) {
    control.onButton = () => {
      if (handle) stop();
      else play();
    };
    control.onSeek = (fraction) => handle?.seek(fraction * handle.duration);
    control.onRate = (rate) => handle?.setRate(rate);
    control.onPath = (shown) => showPath(shown);
  }
  try {
    if (options.url !== void 0) {
      const response = await fetch(options.url);
      if (!response.ok) throw new Error(`${options.url}: HTTP ${response.status}`);
      input = await response.json();
    } else input = options.tour;
    await build();
    warnZoom(timelineNow());
  } catch (error) {
    control?.show({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    throw error;
  }
  ready();
  showPath(pathShown);
  return {
    get script() {
      return script;
    },
    get compiled() {
      return compiled;
    },
    get terrain() {
      return terrain;
    },
    get warnings() {
      return warnings;
    },
    control,
    showPath,
    play,
    stop,
    async recompile() {
      stop();
      control?.show({ kind: "loading" });
      await build();
      warnZoom(timelineNow());
      ready();
      showPath(pathShown);
    },
    remove() {
      stop();
      showPath(false);
      if (control) map.removeControl(control);
    }
  };
}
export {
  TileControl,
  TrackLayer,
  attachTour,
  coarseGround,
  railsOf,
  tilesAlong,
  tourTiles,
  watchTiles
};
