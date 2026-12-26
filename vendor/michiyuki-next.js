// src/limits.ts
var DEFAULT_LIMITS = { maxBearingRateDps: 15 };
var DEFAULT_TRACK_MOTION = { cruise: 40, lateralAccel: 4, accel: 2, headingRate: 15, radius: 40, timeScale: 1, window: 25 };
var DEFAULT_MAX_BEARING_RATE_DPS = 3;
var EYE_LIMITS = { speed_mps: 10, accel_mps2: 2.5, bearing_dps: 15, pitch_dps: 10 };
var FOLLOW_MAX_GRADIENT = 0.15;
var FOLLOW_VERTICAL_ACCEL = 2.5;
var TRACK_LIMITS = {
  follow: { lateralAccel: 3, accel: 2.5, headingRate: 10, gazeRate: 15 },
  travel: { lateralAccel: 3, accel: 2.5, headingRate: 10 },
  orbit: { lateralAccel: 2, accel: 1 }
};

// src/camera.ts
var EARTH_CIRCUMFERENCE_METRES = 2 * Math.PI * 6378137;
var FOV = 0.6435011087932844;
var FOV_RANGE_DEG = [0.1, 150];
function tanHalfFov(fovDeg) {
  if (fovDeg === void 0) return Math.tan(FOV / 2);
  if (!(fovDeg >= FOV_RANGE_DEG[0] && fovDeg <= FOV_RANGE_DEG[1])) throw new Error(`fov_deg must be between ${FOV_RANGE_DEG[0]} and ${FOV_RANGE_DEG[1]}`);
  return Math.tan(fovDeg * Math.PI / 360);
}
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var mercator = (lng, lat) => {
  const x = (lng + 180) / 360;
  const s = Math.sin(lat * Math.PI / 180);
  const y = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  return [x, y];
};
function distanceForZoom(zoom, heightPx, lat, fovDeg) {
  const K = EARTH_CIRCUMFERENCE_METRES * Math.cos(lat * Math.PI / 180);
  const ppm = 512 * 2 ** zoom / K;
  return heightPx / 2 / tanHalfFov(fovDeg) / ppm;
}
function zoomForDistance(distance, heightPx, lat, fovDeg) {
  const K = EARTH_CIRCUMFERENCE_METRES * Math.cos(lat * Math.PI / 180);
  return Math.log2(heightPx / 2 / tanHalfFov(fovDeg) / distance * K / 512);
}
function cameraModel(view) {
  const K = EARTH_CIRCUMFERENCE_METRES * Math.cos(view.lat * Math.PI / 180);
  const [mx, my] = mercator(view.lng, view.lat);
  const th = view.bearing * Math.PI / 180;
  const ph = view.pitch * Math.PI / 180;
  const f = [Math.sin(th) * Math.sin(ph), Math.cos(th) * Math.sin(ph), -Math.cos(ph)];
  const right = [Math.cos(th), -Math.sin(th), 0];
  const up = [right[1] * f[2] - right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1] - right[1] * f[0]];
  const tanHalf = tanHalfFov(view.fov_deg);
  const distance = distanceForZoom(view.zoom, view.height, view.lat, view.fov_deg);
  const position = [-f[0] * distance, -f[1] * distance, view.centreZ - f[2] * distance];
  return { K, mx, my, f, right, up, position, pxPerUnit: view.height / 2 / tanHalf };
}
function effectiveZoom(camera, point) {
  const rel = [point[0] - camera.position[0], point[1] - camera.position[1], point[2] - camera.position[2]];
  const depth = dot(rel, camera.f);
  if (depth <= 0) return Infinity;
  return Math.log2(camera.pxPerUnit / depth * camera.K / 512);
}
function visibleBounds(view, maxDistance = 2e4) {
  const c = cameraModel(view);
  const lngs = [];
  const lats = [];
  const W = view.width, H = view.height;
  const push = (e, n) => {
    const X = c.mx + e / c.K;
    const Y = c.my - n / c.K;
    lngs.push(X * 360 - 180);
    lats.push(Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) * 180 / Math.PI);
  };
  for (const [sx, sy] of [[0, 0], [W / 2, 0], [W, 0], [0, H], [W / 2, H], [W, H]]) {
    const kx = (sx - W / 2) / c.pxPerUnit;
    const ky = -(sy - H / 2) / c.pxPerUnit;
    const dir = [c.f[0] + kx * c.right[0] + ky * c.up[0], c.f[1] + kx * c.right[1] + ky * c.up[1], c.f[2] + kx * c.right[2] + ky * c.up[2]];
    let t = dir[2] < 0 ? (view.centreZ - c.position[2]) / dir[2] : Infinity;
    const horizontal2 = Math.hypot(dir[0], dir[1]);
    if (!(t * horizontal2 <= maxDistance)) t = maxDistance / Math.max(horizontal2, 1e-9);
    push(c.position[0] + t * dir[0], c.position[1] + t * dir[1]);
    if (view.groundAt && dir[2] < 0 && sy === H) {
      const step = GROUND_STEP_M / Math.max(horizontal2, 1e-9);
      for (let s = step; s < t; s += step) {
        const e = c.position[0] + s * dir[0], n = c.position[1] + s * dir[1], z = c.position[2] + s * dir[2];
        const X = c.mx + e / c.K, Y = c.my - n / c.K;
        const g = view.groundAt(X * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) * 180 / Math.PI);
        if (g !== null && g !== void 0 && z <= g + (view.canopy ?? CANOPY_M)) {
          push(e, n);
          break;
        }
      }
    }
  }
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}
var CANOPY_M = 85;
var GROUND_STEP_M = 25;

// src/timed-follow.ts
var DEG = Math.PI / 180;
var M_PER_DEG = 4007501668557849e-8 / 360;
var CLIMB = 0.35;
var FLOW = 2.4;
var MAX_FLOW = 3.3;
var TOP_M = 26e3;
var RAMP_S = 1.5;
var SMOOTH_HEIGHTS = 1.5;
var SMOOTH_MAX_M = 4e3;
var ROUND_HEIGHTS = 2.8;
var ROUND_DPS = 20;
var GAZE_DPS = 44;
var SWING_IN_S = 3.4;
var SWING_OUT_S = 3.4;
var ARRIVE_LEAD_S = 1;
var LATE_DEG = 10;
var LEAD_STEP_S = 0.5;
var LEAD_MAX_S = 3;
var ROUND_SLOWER = [2, 1.5, 1];
var ROUND_REACH = 1.5;
var HOLD_FROM = 2.4;
var LET_GO = [1.7, 0.8];
var clamp = (x, a, b) => Math.min(b, Math.max(a, x));
var smooth = (x) => {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
};
var turn = (a) => ((a + 180) % 360 + 360) % 360 - 180;
var gap = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
var headingOf = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]) / DEG;
function resample(p, step) {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + gap(p[i - 1], p[i]));
  const L = s[s.length - 1], n = Math.max(2, Math.round(L / step)), out = [];
  for (let k = 0, i = 1; k <= n; k++) {
    const d = L * k / n;
    while (i < p.length - 1 && s[i] < d) i++;
    const f = (d - s[i - 1]) / (s[i] - s[i - 1] || 1), a = p[i - 1], b = p[i];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}
function gaussian(v, sigma) {
  if (sigma < 0.3 || v.length < 3) return [...v];
  const n = v.length - 1, half = Math.ceil(3 * sigma), w = [];
  let sum = 0;
  for (let k = 0; k <= half; k++) {
    w.push(Math.exp(-0.5 * (k / sigma) ** 2));
    sum += k ? 2 * w[k] : w[k];
  }
  const at2 = (i) => i < 0 ? 2 * v[0] - v[Math.min(n, -i)] : i > n ? 2 * v[n] - v[Math.max(0, 2 * n - i)] : v[i];
  return v.map((x, i) => {
    let y = w[0] * x;
    for (let k = 1; k <= half; k++) y += w[k] * (at2(i - k) + at2(i + k));
    return y / sum;
  });
}
var gaussian2 = (p, sigma) => {
  const x = gaussian(p.map((q) => q[0]), sigma), y = gaussian(p.map((q) => q[1]), sigma);
  return x.map((v, i) => [v, y[i]]);
};
function nearest(p, q) {
  let best = 0;
  for (let i = 1; i < p.length; i++) if (gap(p[i], q) < gap(p[best], q)) best = i;
  return best;
}
function arcRound(p, c, R2, dir) {
  const i = nearest(p, c), away = 1.8 * R2;
  let a = i, b = i;
  while (a > 0 && gap(p[a], c) < away) a--;
  while (b < p.length - 1 && gap(p[b], c) < away) b++;
  const lean = (q) => Math.acos(Math.min(1, R2 / Math.max(gap(q, c), 1))) / DEG;
  const from = headingOf(c, p[a]) + dir * lean(p[a]), to = headingOf(c, p[b]) - dir * lean(p[b]);
  return { a, b, from, sweep: (dir * (to - from) % 360 + 360) % 360 };
}
var onCircle = (c, R2, bearing) => [c[0] + R2 * Math.sin(bearing * DEG), c[1] + R2 * Math.cos(bearing * DEG)];
function steady(b, most) {
  const chase = (a) => {
    let x = a[0];
    return a.map((v) => x += clamp(v - x, -most, most));
  };
  const go = chase(b), back = chase([...b].reverse()).reverse();
  return go.map((v, i) => (v + back[i]) / 2);
}
function timedFollow(o) {
  const lat0 = o.line[o.line.length >> 1][1], kx = M_PER_DEG * Math.cos(lat0 * DEG);
  const into = (q) => [q[0] * kx, q[1] * M_PER_DEG], out = (q) => [q[0] / kx, q[1] / M_PER_DEG];
  const raw = o.line.map(into);
  const lowest = Math.min(o.height, ...o.stops.map((s) => s.height));
  let rawLength = 0;
  for (let i = 1; i < raw.length; i++) rawLength += gap(raw[i - 1], raw[i]);
  const step = Math.max(rawLength / 6e3, Math.min(rawLength / 400, lowest / 3));
  const kept = [...o.stops], dropped = [];
  for (; ; ) {
    for (const slower of ROUND_SLOWER) {
      const laid = layOut(kept, slower);
      if (laid.flow <= MAX_FLOW || !kept.length && slower === 1) return fly(laid);
    }
    const least = Math.min(...kept.map((s) => s.priority));
    for (let i = kept.length - 1; i >= 0; i--) if (kept[i].priority === least) {
      dropped.push(kept[i].name);
      kept.splice(i, 1);
      break;
    }
  }
  function layOut(stops, roundSlower) {
    let p = resample(raw, step);
    const arcs = stops.map((s2) => {
      if (!s2.pass) return null;
      const c = into(s2.at), r = s2.radius ?? ROUND_HEIGHTS * s2.height, sigma = Math.min(SMOOTH_MAX_M, SMOOTH_HEIGHTS * s2.height);
      let R2 = r;
      for (let k = 0; k < 20; k++) R2 = Math.min(2 * r, r * Math.exp(sigma * sigma / (2 * R2 * R2)));
      const sides = [1, -1].map((dir) => {
        const arc2 = arcRound(p, c, R2, dir);
        let sea = 0;
        for (let k = 0; k <= 12; k++) {
          const q = out(onCircle(c, r, arc2.from + dir * arc2.sweep * k / 12));
          if (o.isSea(q[0], q[1])) sea++;
        }
        return { ...arc2, dir, sea };
      });
      const [clockwise, counter] = sides;
      const more = clockwise.sea === counter.sea ? clockwise.sweep >= counter.sweep ? clockwise : counter : clockwise.sea > counter.sea ? clockwise : counter;
      const arc = s2.pass === "left" ? clockwise : s2.pass === "right" ? counter : s2.pass === "sea" ? more : more === clockwise ? counter : clockwise;
      const n = Math.max(6, Math.ceil(arc.sweep * DEG * R2 / step));
      const round = Array.from({ length: n + 1 }, (_, k) => onCircle(c, R2, arc.from + arc.dir * arc.sweep * k / n));
      p = resample([...p.slice(0, arc.a + 1), ...round, ...p.slice(arc.b)], step);
      const held = Math.min(arc.sweep, ROUND_DPS * s2.hold);
      return { c, R: R2, mid: onCircle(c, R2, arc.from + arc.dir * arc.sweep / 2), half: held * DEG * R2 / 2 };
    });
    let length = 0;
    const s = [0];
    for (let i = 1; i < p.length; i++) s.push(length += gap(p[i - 1], p[i]));
    const holds = stops.map((q, i) => {
      const arc = arcs[i], k = nearest(p, arc ? arc.mid : into(q.at)), half = arc ? arc.half : 0.3 * q.height * q.hold;
      const before = arc || q.ahead ? 0 : Math.sqrt(Math.max(0, (HOLD_FROM * q.height) ** 2 - gap(p[k], into(q.at)) ** 2));
      const c = Math.max(Math.min(s[k], half), s[k] - before);
      return { stop: q, u0: Math.max(0, c - half), u1: Math.min(length, c + half) };
    }).sort((x, y) => x.u0 - y.u0);
    for (let i = 1; i < holds.length; i++) if (holds[i].u0 < holds[i - 1].u1) {
      const m = (holds[i].u0 + holds[i - 1].u1) / 2;
      holds[i - 1].u1 = Math.max(holds[i - 1].u0, m);
      holds[i].u0 = Math.min(holds[i].u1, m);
    }
    const near2 = p.map((_, i) => holds.reduce((h, q) => Math.min(h, q.stop.height + CLIMB * Math.max(0, q.u0 - s[i], s[i] - q.u1)), Infinity));
    const slower = p.map((q) => arcs.reduce((m, a) => a ? Math.max(m, 1 + (roundSlower - 1) * smooth((ROUND_REACH * a.R - gap(q, a.c)) / (0.6 * a.R))) : m, 1));
    const costs = (top2) => {
      const c = [0];
      for (let i = 1; i < p.length; i++) {
        const d = s[i] - s[i - 1], held = holds.reduce((x, q) => x + Math.max(0, Math.min(s[i], q.u1) - Math.max(s[i - 1], q.u0)), 0);
        c.push(c[i - 1] + Math.max(0, d - held) * (slower[i] + slower[i - 1]) / 2 / Math.min(top2, (near2[i] + near2[i - 1]) / 2));
      }
      return c;
    };
    const left = o.seconds - RAMP_S - holds.reduce((x, q) => x + q.stop.hold, 0);
    const flowAt = (top2) => left > 0 ? costs(top2)[p.length - 1] / left : Infinity;
    let top = o.height;
    while (flowAt(top) > FLOW && top * 1.03 < TOP_M) top *= 1.03;
    return { p, s, length, holds, near: near2, top, flow: flowAt(top), cost: costs(top) };
  }
  function fly(l) {
    const { p, s, length, holds, near: near2, top, flow } = l, last = p.length - 1;
    const when = s.map((u, i2) => (flow > 0 ? l.cost[i2] / flow : 0) + holds.reduce((t, q) => t + q.stop.hold * (q.u1 > q.u0 ? clamp((u - q.u0) / (q.u1 - q.u0), 0, 1) : u >= q.u1 ? 1 : 0), 0));
    const total = when[last];
    const n = Math.max(2, Math.ceil(o.seconds / 0.05 - 1e-9)), dt = o.seconds / n, T = Array.from({ length: n + 1 }, (_, k) => k * dt);
    const ramp = Math.min(RAMP_S, o.seconds / 2), whole = o.seconds - ramp;
    const eased = (t) => {
      const up = (x) => x < ramp ? x * x / (2 * ramp) : x - ramp / 2;
      return (t < o.seconds / 2 ? up(t) : whole - up(o.seconds - t)) / whole * total;
    };
    let i = 1;
    const run = T.map((t) => {
      const x = eased(t);
      while (i < last && when[i] < x) i++;
      const f = clamp((x - when[i - 1]) / (when[i] - when[i - 1] || 1), 0, 1);
      return s[i - 1] + (s[i] - s[i - 1]) * f;
    });
    const between = (v, u) => {
      const f = clamp(u / length * last, 0, last), k = Math.min(last - 1, Math.floor(f));
      return v[k] + (v[k + 1] - v[k]) * (f - k);
    };
    const lnh = near2.map((h) => Math.log(Math.min(top, h)));
    const at2 = gaussian(run, 0.45 / dt), heights = gaussian(run.map((u) => between(lnh, u)), 0.45 / dt).map(Math.exp);
    const sigmaOf = (h) => Math.min(SMOOTH_MAX_M, SMOOTH_HEIGHTS * h);
    const first = Math.max(sigmaOf(lowest), step / 2), octaves = Math.max(1, Math.ceil(Math.log2(Math.max(2, SMOOTH_MAX_M / first))));
    const widths = Array.from({ length: octaves + 1 }, (_, k) => gaussian2(p, first * 2 ** k / step));
    const lineAt = (u, h) => {
      const f = clamp(Math.log2(sigmaOf(h) / first), 0, octaves), k = Math.min(octaves - 1, Math.floor(f)), g = f - k;
      const x = clamp(u / length * last, 0, last), m = Math.min(last - 1, Math.floor(x)), e = x - m;
      const on = (w2) => [w2[m][0] + (w2[m + 1][0] - w2[m][0]) * e, w2[m][1] + (w2[m + 1][1] - w2[m][1]) * e];
      const a = on(widths[k]), b = on(widths[k + 1]), beyond = u - length;
      const q = [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g];
      if (beyond <= 0) return q;
      const z = widths[octaves], w = headingOf(z[Math.max(0, last - Math.max(2, Math.round(2 * h / step)))], z[last]) * DEG;
      return [q[0] + beyond * Math.sin(w), q[1] + beyond * Math.cos(w)];
    };
    const eye = gaussian2(at2.map((u, k) => lineAt(u, heights[k])), 0.25 / dt);
    let unknown = 0, seen = 0;
    const under = eye.map((q) => {
      const g = o.ground(...out(q));
      if (g === null) unknown++;
      else seen = g;
      return g ?? seen;
    });
    const span2 = Math.round(1 / dt);
    const base = gaussian(under.map((_, k) => {
      let m = -Infinity;
      for (let j = Math.max(0, k - span2); j <= Math.min(n, k + span2); j++) m = Math.max(m, under[j]);
      return m;
    }), 0.5 / dt);
    const alt = eye.map((_, k) => Math.max(base[k], under[k]) + heights[k]);
    const timeOf = (u) => {
      let a = 0, b = n;
      while (b - a > 1) {
        const m = a + b >> 1;
        if (at2[m] < u) a = m;
        else b = m;
      }
      return T[b];
    };
    const held = holds.map((q) => {
      const c = into(q.stop.at), g = q.stop.alt ?? o.ground(q.stop.at[0], q.stop.at[1]) ?? 0;
      return { ...q, c, g, off: void 0, kept: 1, t0: q.u0 <= 0 ? 0 : timeOf(q.u0), t1: q.u1 >= length ? o.seconds : timeOf(q.u1) };
    });
    const gaze = (lead2) => {
      const bearing = [], pitch2 = [];
      for (const a of held) {
        a.off = void 0;
        a.kept = 1;
      }
      for (let k = 0; k <= n; k++) {
        const q = eye[k], h = heights[k], t = T[k];
        const ahead = headingOf(q, lineAt(at2[k] + Math.max(2 * step, h * Math.tan(o.pitch * DEG)), h));
        let b = ahead, v = o.pitch;
        for (const [j, a] of held.entries()) {
          const w = (a.t0 <= 0 ? 1 : smooth((t - a.t0 + SWING_IN_S + (a.t1 >= o.seconds ? ARRIVE_LEAD_S : 0) + lead2[j]) / SWING_IN_S)) * (a.t1 >= o.seconds ? 1 : smooth((a.t1 + SWING_OUT_S - t) / SWING_OUT_S));
          if (!w || a.stop.ahead) continue;
          if (!a.stop.pass && t >= a.t0) a.kept = Math.min(a.kept, smooth((gap(q, a.c) / h - LET_GO[1]) / (LET_GO[0] - LET_GO[1])));
          const aside = turn(headingOf(q, a.c) - ahead);
          a.off = a.off === void 0 ? aside : a.off + turn(aside - a.off);
          b += (a.off - (b - ahead)) * w * a.kept;
          v += (clamp(Math.atan2(gap(q, a.c), Math.max(1, alt[k] - a.g)) / DEG, 0, 84) - v) * w * a.kept;
        }
        bearing.push(k ? bearing[k - 1] + turn(b - bearing[k - 1]) : b);
        pitch2.push(v);
      }
      return { bearing, pitch: pitch2, look: gaussian(steady(bearing, GAZE_DPS * dt), 0.35 / dt) };
    };
    const lead = held.map(() => 0);
    let gazed = gaze(lead);
    held.forEach((a, j) => {
      if (!a.stop.pass || a.stop.ahead) return;
      const k = Math.round(a.t0 / dt), late = (g) => Math.abs(turn(g.bearing[k] - g.look[k])) > LATE_DEG;
      if (!late(gazed)) return;
      for (let s2 = LEAD_STEP_S; s2 <= LEAD_MAX_S; s2 += LEAD_STEP_S) {
        const tried = gaze(lead.map((x, i2) => i2 === j ? s2 : x));
        if (!late(tried)) {
          lead[j] = s2;
          gazed = tried;
          return;
        }
      }
    });
    const { look, pitch } = gazed, tilt = gaussian(pitch, 0.35 / dt);
    const eyes = eye.map((q, k) => {
      const [lng, lat] = out(q);
      return [+lng.toFixed(7), +lat.toFixed(7), +alt[k].toFixed(2), +((look[k] % 360 + 360) % 360).toFixed(3), +clamp(tilt[k], 0, 84).toFixed(3)];
    });
    const during = (a, bad) => {
      for (let k = 0; k <= n; k++) if (T[k] >= a.t0 && T[k] <= a.t1 && bad(k)) return true;
      return false;
    };
    const wrongSide = held.filter((a) => (a.stop.pass === "sea" || a.stop.pass === "land") && during(a, (k) => o.isSea(eyes[k][0], eyes[k][1]) !== (a.stop.pass === "sea")));
    const hidden = held.filter((a) => !a.stop.ahead && during(a, (k) => {
      for (let j = 1; j < 16; j++) {
        const f = j / 16, x = [eye[k][0] + (a.c[0] - eye[k][0]) * f, eye[k][1] + (a.c[1] - eye[k][1]) * f];
        const g = o.ground(...out(x));
        if (g !== null && g > alt[k] + (a.g - alt[k]) * f + 1) return true;
      }
      return false;
    }));
    let minClearance = Infinity;
    alt.forEach((z, k) => {
      minClearance = Math.min(minClearance, z - under[k]);
    });
    return {
      step_s: dt,
      eyes,
      length,
      top: Math.max(...heights),
      flow,
      dropped,
      minClearance,
      unknownGround: unknown,
      stops: held.map((a) => ({ name: a.stop.name, from_s: +a.t0.toFixed(2), to_s: +a.t1.toFixed(2) })),
      wrongSide: wrongSide.map((a) => a.stop.name),
      hidden: hidden.map((a) => a.stop.name)
    };
  }
}

// src/shot-packing.ts
var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var LNG_LAT_Q = { div: 1e7, dec: 7 };
var ALT_Q = { div: 1e3, dec: 3 };
var METRE_Q = { div: 100, dec: 2 };
var SPEED_Q = { div: 1, dec: 0 };
var TIME_Q = { div: 1e3, dec: 3 };
function packArray(values, quantum) {
  const out = [];
  let prev = 0;
  for (const v of values) {
    const q = Math.round(v * quantum.div);
    out.push(q - prev);
    prev = q;
  }
  return out;
}
function unpackArray(values, quantum, where) {
  if (!Array.isArray(values)) throw new Error(`${where}: a packed array must be an array`);
  const out = [];
  let acc = 0;
  for (const v of values) {
    if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${where}: packed values are integers`);
    acc += v;
    out.push(Number((acc / quantum.div).toFixed(quantum.dec)));
  }
  return out;
}
var packTrack = (shot) => {
  const out = { ...shot };
  const path = shot.path;
  if (!Array.isArray(path)) throw new Error("packShotScript: a track's path must be an array");
  const lng = packArray(path.map((p) => p[0]), LNG_LAT_Q);
  const lat = packArray(path.map((p) => p[1]), LNG_LAT_Q);
  const withAlt = Array.isArray(path[0]) && path[0].length === 3;
  const alt = withAlt ? packArray(path.map((p) => p[2]), ALT_Q) : void 0;
  out.path = lng.map((_, k) => alt ? [lng[k], lat[k], alt[k]] : [lng[k], lat[k]]);
  if (Array.isArray(shot.speeds_mps)) out.speeds_mps = packArray(shot.speeds_mps, SPEED_Q);
  if (Array.isArray(shot.leads_m)) out.leads_m = packArray(shot.leads_m, METRE_Q);
  if (Array.isArray(shot.drops_m)) out.drops_m = packArray(shot.drops_m, METRE_Q);
  if (isObject(shot.timing)) {
    const t = { ...shot.timing };
    if (Array.isArray(t.t)) t.t = packArray(t.t, TIME_Q);
    if (Array.isArray(t.s)) t.s = packArray(t.s, METRE_Q);
    out.timing = t;
  }
  return out;
};
var unpackTrack = (shot, where) => {
  const out = { ...shot };
  const path = shot.path;
  if (!Array.isArray(path)) throw new Error(`${where}: a track's path must be an array`);
  const lng = unpackArray(path.map((p) => p[0]), LNG_LAT_Q, `${where}: path`);
  const lat = unpackArray(path.map((p) => p[1]), LNG_LAT_Q, `${where}: path`);
  const withAlt = Array.isArray(path[0]) && path[0].length === 3;
  const alt = withAlt ? unpackArray(path.map((p) => p[2]), ALT_Q, `${where}: path`) : void 0;
  out.path = lng.map((v, k) => alt ? [v, lat[k], alt[k]] : [v, lat[k]]);
  if (Array.isArray(shot.speeds_mps)) out.speeds_mps = unpackArray(shot.speeds_mps, SPEED_Q, `${where}: speeds_mps`);
  if (Array.isArray(shot.leads_m)) out.leads_m = unpackArray(shot.leads_m, METRE_Q, `${where}: leads_m`);
  if (Array.isArray(shot.drops_m)) out.drops_m = unpackArray(shot.drops_m, METRE_Q, `${where}: drops_m`);
  if (isObject(shot.timing)) {
    const t = { ...shot.timing };
    if (Array.isArray(t.t)) t.t = unpackArray(t.t, TIME_Q, `${where}: timing.t`);
    if (Array.isArray(t.s)) t.s = unpackArray(t.s, METRE_Q, `${where}: timing.s`);
    out.timing = t;
  }
  return out;
};
var POSE_Q = [LNG_LAT_Q, LNG_LAT_Q, METRE_Q, TIME_Q, TIME_Q];
var mapPoses = (shot, where, pack) => {
  const eyes = shot.eyes;
  if (!Array.isArray(eyes) || !eyes.every((q) => Array.isArray(q) && q.length === 5)) throw new Error(`${where}: eyes must be rows of five numbers`);
  const columns = POSE_Q.map((q, c) => {
    const values = eyes.map((row) => row[c]);
    return pack ? packArray(values, q) : unpackArray(values, q, `${where}: eyes`);
  });
  return { ...shot, eyes: eyes.map((_, k) => columns.map((col) => col[k])) };
};
var mapShots = (script, pack) => {
  if (!isObject(script) || !Array.isArray(script.shots)) throw new Error("a shot script is an object with a `shots` array");
  const shots = script.shots.map((raw, i) => {
    if (isObject(raw) && raw.type === "poses") return mapPoses(raw, `shot ${i + 1}`, pack);
    if (!isObject(raw) || raw.type !== "track") return raw;
    return pack ? packTrack(raw) : unpackTrack(raw, `shot ${i + 1}`);
  });
  return { ...script, shots };
};
function packShotScript(script) {
  if (isObject(script) && script.packed !== void 0) throw new Error("packShotScript: the script is already packed");
  return { ...mapShots(script, true), packed: "delta1" };
}
function unpackShotScript(script) {
  if (!isObject(script)) throw new Error("a shot script is an object with a `shots` array");
  if (script.packed !== "delta1") throw new Error(`unpackShotScript: unknown packing ${JSON.stringify(script.packed)}`);
  const { packed: _packed, ...rest } = mapShots(script, false);
  return rest;
}

// src/track-motion.ts
function roundCorners(xy, extra, radius) {
  if (radius <= 0 || xy.length < 3) return { xy: xy.map((p) => [p[0], p[1]]), extra: [...extra] };
  const out = [[xy[0][0], xy[0][1]]];
  const ex = [extra[0]];
  for (let i = 1; i < xy.length - 1; i++) {
    const a = xy[i - 1], v = xy[i], b = xy[i + 1];
    const la = Math.hypot(v[0] - a[0], v[1] - a[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]);
    const d = Math.min(radius, la / 2, lb / 2);
    if (d <= 0) continue;
    const p0 = [v[0] + (a[0] - v[0]) * d / la, v[1] + (a[1] - v[1]) * d / la];
    const p2 = [v[0] + (b[0] - v[0]) * d / lb, v[1] + (b[1] - v[1]) * d / lb];
    const e0 = extra[i] + (extra[i - 1] - extra[i]) * d / la, e2 = extra[i] + (extra[i + 1] - extra[i]) * d / lb;
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, u = 1 - t;
      out.push([u * u * p0[0] + 2 * u * t * v[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * v[1] + t * t * p2[1]]);
      ex.push(u * u * e0 + 2 * u * t * extra[i] + t * t * e2);
    }
  }
  out.push([xy[xy.length - 1][0], xy[xy.length - 1][1]]);
  ex.push(extra[extra.length - 1]);
  return { xy: out, extra: ex };
}
function arcLengths(xy) {
  const s = [0];
  for (let i = 1; i < xy.length; i++) s.push(s[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  return s;
}
function segmentAt(arc, c) {
  let lo = 1, hi = arc.length - 1;
  while (lo < hi) {
    const mid = lo + hi >> 1;
    if (arc[mid] < c) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function speedProfile(xy, s0, s1, m, step = 2, window = m.window, caps, gaze) {
  const arc = arcLengths(xy);
  const total = arc[arc.length - 1];
  const capAt = (s) => {
    if (!caps) return Infinity;
    const c = Math.min(total, Math.max(0, s));
    const i = segmentAt(arc, c);
    const a = arc[i - 1], b = arc[i], f = b > a ? (c - a) / (b - a) : 0;
    return caps[i - 1] + (caps[i] - caps[i - 1]) * f;
  };
  const at2 = (s) => {
    const c = Math.min(total, Math.max(0, s));
    const i = segmentAt(arc, c);
    const a = arc[i - 1], b = arc[i], f = b > a ? (c - a) / (b - a) : 0;
    return [xy[i - 1][0] + (xy[i][0] - xy[i - 1][0]) * f, xy[i - 1][1] + (xy[i][1] - xy[i - 1][1]) * f];
  };
  const heading = (s) => {
    const p = at2(s + window), q = at2(s - window);
    return Math.atan2(p[1] - q[1], p[0] - q[0]);
  };
  const curvatureAt = (s) => {
    let d = Math.abs(heading(s + step / 2) - heading(s - step / 2));
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d / step;
  };
  const n = Math.max(2, Math.ceil((s1 - s0) / step) + 1);
  const ss = Array.from({ length: n }, (_, i) => s0 + (s1 - s0) * i / (n - 1));
  const ds = (s1 - s0) / (n - 1);
  const omega = m.headingRate * Math.PI / 180;
  const gazeOmega = m.gazeRate === void 0 ? Infinity : m.gazeRate * Math.PI / 180;
  const gazeTurn = (s) => {
    if (!gaze || gazeOmega === Infinity) return 0;
    let d = Math.abs(gaze(s + step / 2) - gaze(s - step / 2)) % (2 * Math.PI);
    if (d > Math.PI) d = 2 * Math.PI - d;
    return d / step;
  };
  const vmax = ss.map((s) => {
    const k = curvatureAt(s), g = gazeTurn(s);
    return Math.min(m.cruise, capAt(s), k > 0 ? Math.sqrt(m.lateralAccel / k) : Infinity, k > 0 ? omega / k : Infinity, g > 0 ? gazeOmega / g : Infinity);
  });
  vmax[0] = 0;
  vmax[n - 1] = 0;
  const v = [...vmax];
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * m.accel * ds));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * m.accel * ds));
  const t = [0];
  for (let i = 1; i < n; i++) {
    const mean = (v[i - 1] + v[i]) / 2;
    t.push(t[i - 1] + (mean > 1e-6 ? ds / mean : Math.sqrt(2 * ds / m.accel)));
  }
  return { t, s: ss, v };
}
function arcAt(profile, time) {
  const { t, s } = profile;
  if (time <= 0) return s[0];
  if (time >= t[t.length - 1]) return s[s.length - 1];
  let lo = 0, hi = t.length - 1;
  while (hi - lo > 1) {
    const mid = lo + hi >> 1;
    if (t[mid] <= time) lo = mid;
    else hi = mid;
  }
  const span2 = t[hi] - t[lo], tau = time - t[lo];
  const v0 = profile.v?.[lo], v1 = profile.v?.[hi];
  if (v0 !== void 0 && v1 !== void 0 && v0 + v1 > 1e-6) return s[lo] + v0 * tau + (v1 - v0) * tau * tau / (2 * span2);
  return s[lo] + (s[hi] - s[lo]) * tau / span2;
}

// src/joint-blend.ts
var DEG2 = Math.PI / 180;
var M_PER_DEG2 = 4007501668557849e-8 / 360;
function toVec(c) {
  const out = c.distance * Math.sin(c.pitch * DEG2), base = c.elevation ?? 0;
  return [
    c.lng - out * Math.sin(c.bearing * DEG2) / (M_PER_DEG2 * Math.cos(c.lat * DEG2)),
    c.lat - out * Math.cos(c.bearing * DEG2) / M_PER_DEG2,
    base + c.distance * Math.cos(c.pitch * DEG2),
    c.bearing,
    c.pitch,
    Math.log(c.distance)
  ];
}
function fromVec(v, elevation) {
  const distance = Math.exp(v[5]), pitch = Math.min(89.5, Math.max(0, v[4])), out = distance * Math.sin(pitch * DEG2);
  return {
    lng: v[0] + out * Math.sin(v[3] * DEG2) / (M_PER_DEG2 * Math.cos(v[1] * DEG2)),
    lat: v[1] + out * Math.cos(v[3] * DEG2) / M_PER_DEG2,
    distance,
    pitch,
    bearing: v[3],
    ...elevation ? { elevation: v[2] - distance * Math.cos(pitch * DEG2) } : {}
  };
}
var near = (a, b) => b + 360 * Math.round((a - b) / 360);
function blendOf(sample, t, window, maxHalf) {
  const half = Math.min(window / 2, maxHalf);
  if (!(half > 0)) return void 0;
  const a = t - half, b = t + half, h = Math.min(0.05, half / 4);
  const at2 = (time, ref) => {
    const v = toVec(sample(time));
    if (ref) v[3] = near(ref[3], v[3]);
    return v;
  };
  const p0 = at2(a), p1 = at2(b, p0);
  const before = at2(a - h, p0), after = at2(a + h, p0), before1 = at2(b - h, p1), after1 = at2(b + h, p1);
  const m0 = p0.map((_, i) => (after[i] - before[i]) / (2 * h));
  const m1 = p1.map((_, i) => (after1[i] - before1[i]) / (2 * h));
  const elevation = sample(a).elevation !== void 0 && sample(b).elevation !== void 0;
  return { from: a, to: b, p0, m0, p1, m1, elevation };
}
function blended(j, time) {
  const L = j.to - j.from, s = Math.min(1, Math.max(0, (time - j.from) / L)), s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const v = j.p0.map((_, i) => h00 * j.p0[i] + h10 * L * j.m0[i] + h01 * j.p1[i] + h11 * L * j.m1[i]);
  return fromVec(v, j.elevation);
}

// src/shot-player.ts
var EASINGS = {
  linear: (u) => u,
  easeIn: (u) => u * u * u,
  easeOut: (u) => 1 - (1 - u) ** 3,
  easeInOut: (u) => u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
};
function ease(easing, u) {
  return EASINGS[easing](Math.min(1, Math.max(0, u)));
}
var POSES_CURVE_M = 1;
var EYE_LOOK_M = [100, 5e3];
function eyeOf(c) {
  const h = c.distance * Math.sin(c.pitch * DEG3);
  const lat = c.lat - h * Math.cos(c.bearing * DEG3) / (EARTH_RADIUS_M * DEG3);
  const lng = c.lng - h * Math.sin(c.bearing * DEG3) / (EARTH_RADIUS_M * DEG3 * Math.cos(lat * DEG3));
  return { lng, lat, alt: (c.elevation ?? 0) + c.distance * Math.cos(c.pitch * DEG3), bearing: c.bearing, pitch: c.pitch };
}
function cameraAtEye(eye, ground = 0) {
  const p = eye.pitch * DEG3;
  const distance = Math.min(EYE_LOOK_M[1], Math.max(EYE_LOOK_M[0], (eye.alt - ground) / Math.max(Math.cos(p), 0.5)));
  const h = distance * Math.sin(p);
  const lat = eye.lat + h * Math.cos(eye.bearing * DEG3) / (EARTH_RADIUS_M * DEG3);
  const lng = eye.lng + h * Math.sin(eye.bearing * DEG3) / (EARTH_RADIUS_M * DEG3 * Math.cos(eye.lat * DEG3));
  return { lng, lat, distance, pitch: eye.pitch, bearing: eye.bearing, elevation: eye.alt - distance * Math.cos(p) };
}
var isObject2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var finite = (v) => typeof v === "number" && Number.isFinite(v);
function readPoses(raw, where) {
  const { step_s, eyes } = raw;
  if (!finite(step_s) || !(step_s > 0)) throw new Error(`${where}: step_s must be a positive number`);
  if (!Array.isArray(eyes) || eyes.length < 2) throw new Error(`${where}: poses needs eyes, at least two [lng, lat, alt, bearing, pitch]`);
  const rows = eyes.map((q, k) => {
    if (!Array.isArray(q) || q.length !== 5 || !q.every(finite)) throw new Error(`${where}: eye ${k + 1} must be [lng, lat, alt, bearing, pitch]`);
    if (!(q[4] >= 0 && q[4] <= 85)) throw new Error(`${where}: eye ${k + 1}: pitch must be between 0 and 85`);
    return [q[0], q[1], q[2], q[3], q[4]];
  });
  return { step_s, eyes: rows };
}
function poseAt(eyes, u) {
  const last = eyes.length - 1;
  const x = Math.min(last, Math.max(0, u * last));
  const i = Math.min(last - 1, Math.floor(x)), t = x - i;
  const p1 = eyes[i], p2 = eyes[i + 1], p0 = eyes[i - 1] ?? p1, p3 = eyes[i + 2] ?? p2;
  const turn3 = (from, to) => ((to - from) % 360 + 540) % 360 - 180;
  const b1 = p1[3], b2 = b1 + turn3(b1, p2[3]), b0 = b1 - turn3(p0[3], b1), b3 = b2 + turn3(b2, p3[3]);
  const v0 = [p0[0], p0[1], p0[2], b0, p0[4]], v1 = [p1[0], p1[1], p1[2], b1, p1[4]], v2 = [p2[0], p2[1], p2[2], b2, p2[4]], v3 = [p3[0], p3[1], p3[2], b3, p3[4]];
  const d = v1.map((v, k) => v2[k] - v);
  const a = d.map((dk, k) => i > 0 ? (v2[k] - v0[k]) / 2 - dk : 0);
  const b = d.map((dk, k) => i + 2 <= last ? (v3[k] - v1[k]) / 2 - dk : 0);
  const bend = (s) => d.map((_, k) => a[k] * s * (1 - s) * (1 - s) - b[k] * s * s * (1 - s));
  const metres = (e2) => Math.hypot(e2[0] * DEG3 * EARTH_RADIUS_M * Math.cos(p1[1] * DEG3), e2[1] * DEG3 * EARTH_RADIUS_M, e2[2]);
  const far = Math.max(metres(bend(0.25)), metres(bend(0.5)), metres(bend(0.75)));
  const keep = far > POSES_CURVE_M * 0.98 ? POSES_CURVE_M * 0.98 / far : 1;
  const e = bend(t);
  const [lng, lat, alt, bearing, pitch] = v1.map((v, k) => v + d[k] * t + keep * e[k]);
  return { lng, lat, alt, bearing, pitch: Math.min(85, Math.max(0, pitch)) };
}
function parseShotScript(json) {
  if (isObject2(json) && json.packed !== void 0) json = unpackShotScript(json);
  if (!isObject2(json) || !Array.isArray(json.shots)) throw new Error("a shot script is an object with a `shots` array");
  const warnings = [];
  const shots = json.shots.map((raw, i) => {
    const where = `shot ${i + 1}`;
    if (!isObject2(raw)) throw new Error(`${where}: not an object`);
    const num = (o, k, required = false) => {
      const v = o[k];
      if (v === void 0 && !required) return void 0;
      if (!finite(v)) throw new Error(`${where}: ${k} must be a number`);
      return v;
    };
    const point = (k, required) => {
      const v = raw[k];
      if (v === void 0 && !required) return void 0;
      if (!isObject2(v) || !finite(v.lng) || !finite(v.lat)) throw new Error(`${where}: ${k} must be { lng, lat }`);
      return { lng: v.lng, lat: v.lat };
    };
    const spec = (k) => {
      const v = raw[k] ?? {};
      if (!isObject2(v)) throw new Error(`${where}: ${k} must be an object`);
      const out = {};
      for (const f of ["zoom", "pitch", "bearing", "alt_m", "radius_m", "range_m"]) {
        const x = num(v, f);
        if (x !== void 0) out[f] = x;
      }
      return out;
    };
    const planned = raw.type === "track" && raw.motion !== void 0;
    const poses = raw.type === "poses" ? readPoses(raw, where) : void 0;
    const duration_s = poses ? (poses.eyes.length - 1) * poses.step_s : planned ? num(raw, "duration_s") ?? 1 : num(raw, "duration_s", true);
    if (poses && raw.duration_s !== void 0 && !(Math.abs(num(raw, "duration_s") - duration_s) <= 1e-6)) throw new Error(`${where}: duration_s of a poses shot is (eyes - 1) * step_s, ${duration_s}; leave it out`);
    if (poses && raw.easing !== void 0 && raw.easing !== "linear") warnings.push(`${where}: a poses shot states its own times; easing is not used`);
    if (!(duration_s > 0)) throw new Error(`${where}: duration_s must be positive`);
    const easing = poses ? "linear" : raw.easing ?? "easeInOut";
    if (!(easing in EASINGS)) throw new Error(`${where}: easing must be one of ${Object.keys(EASINGS).join(", ")}`);
    const join = num(raw, "join_s");
    if (join !== void 0 && !(join > 0)) throw new Error(`${where}: join_s must be positive`);
    if (join !== void 0 && i === 0) warnings.push(`${where}: join_s joins a shot to the one before; the first shot has none`);
    if (raw.caption !== void 0 && typeof raw.caption !== "string") throw new Error(`${where}: caption must be a string`);
    const base = { duration_s, easing, ...join !== void 0 ? { join_s: join } : {}, ...typeof raw.caption === "string" && raw.caption !== "" ? { caption: raw.caption } : {} };
    switch (raw.type) {
      case "hold":
        return { ...base, type: "hold", look_at: point("look_at", true), camera: spec("camera") };
      case "crane": {
        const from = spec("from"), to = spec("to");
        if (to.alt_m === void 0) throw new Error(`${where}: crane needs to.alt_m`);
        return { ...base, type: "crane", look_at: point("look_at", true), from: from.alt_m !== void 0 ? { alt_m: from.alt_m } : {}, to: { alt_m: to.alt_m } };
      }
      case "traverse": {
        const from = point("from_look_at", false);
        return { ...base, type: "traverse", ...from ? { from_look_at: from } : {}, to_look_at: point("to_look_at", true), camera: spec("camera") };
      }
      case "orbit": {
        const camera = spec("camera");
        if (camera.alt_m !== void 0 && camera.radius_m !== void 0 && camera.pitch !== void 0) {
          const implied = Math.atan2(camera.radius_m, camera.alt_m) * 180 / Math.PI;
          if (Math.abs(implied - camera.pitch) > 0.5) {
            warnings.push(`${where}: orbit gives alt_m ${camera.alt_m}, radius_m ${camera.radius_m} and pitch ${camera.pitch}; the camera stands at that height and radius, which looks down at ${implied.toFixed(1)} degrees, so pitch is not used`);
          }
        }
        return { ...base, type: "orbit", look_at: point("look_at", true), camera, sweep_deg: num(raw, "sweep_deg") ?? 360 };
      }
      case "dolly": {
        const to = spec("to");
        if (to.range_m === void 0 || !(to.range_m > 0)) throw new Error(`${where}: dolly needs a positive to.range_m`);
        return { ...base, type: "dolly", look_at: point("look_at", true), to: { range_m: to.range_m } };
      }
      case "eye": {
        const pose = (k, required) => {
          const v = raw[k];
          if (v === void 0 && !required) return void 0;
          if (!isObject2(v) || !finite(v.lng) || !finite(v.lat) || !finite(v.alt) || !finite(v.bearing) || !finite(v.pitch)) throw new Error(`${where}: ${k} must be { lng, lat, alt, bearing, pitch }`);
          if (!(v.pitch >= 0 && v.pitch <= 85)) throw new Error(`${where}: ${k}.pitch must be between 0 and 85`);
          return { lng: v.lng, lat: v.lat, alt: v.alt, bearing: v.bearing, pitch: v.pitch };
        };
        const from = pose("from", false), rise_m = num(raw, "rise_m");
        if (rise_m !== void 0 && !(rise_m >= 0)) throw new Error(`${where}: rise_m must not be negative`);
        return { ...base, type: "eye", ...from ? { from } : {}, to: pose("to", true), ...rise_m !== void 0 ? { rise_m } : {} };
      }
      case "poses":
        return { ...base, type: "poses", ...poses };
      case "track": {
        const path = raw.path;
        if (!Array.isArray(path) || path.length < 2) throw new Error(`${where}: track needs a path of at least two [lng, lat, alt?] points`);
        const points = path.map((q, k) => {
          if (!Array.isArray(q) || q.length !== 2 && q.length !== 3 || !q.every(finite)) throw new Error(`${where}: path point ${k + 1} must be [lng, lat] or [lng, lat, alt]`);
          return q.length === 3 ? [q[0], q[1], q[2]] : [q[0], q[1]];
        });
        const withAlt = points.filter((q) => q.length === 3).length;
        if (withAlt !== 0 && withAlt !== points.length) throw new Error(`${where}: either every path point has a height or none has`);
        if (!(localPath(points).length > 0)) throw new Error(`${where}: the path has no length`);
        const alt_m = num(raw, "alt_m", true);
        if (!(alt_m > 0)) throw new Error(`${where}: alt_m must be positive`);
        const lead_m = num(raw, "lead_m") ?? 0;
        if (lead_m < 0) throw new Error(`${where}: lead_m must not be negative`);
        const shot = { ...base, type: "track", path: points, offset_m: num(raw, "offset_m") ?? 0, alt_m, lead_m };
        if (raw.level_gaze !== void 0) {
          if (typeof raw.level_gaze !== "boolean") throw new Error(`${where}: level_gaze must be true or false`);
          shot.level_gaze = raw.level_gaze;
        }
        const lead_end_m = num(raw, "lead_end_m");
        if (lead_end_m !== void 0) {
          if (lead_end_m < 0) throw new Error(`${where}: lead_end_m must not be negative`);
          shot.lead_end_m = lead_end_m;
        }
        const perPoint = (k) => {
          const v = raw[k];
          if (v === void 0) return void 0;
          if (!(Array.isArray(v) && v.length === points.length && v.every((x) => finite(x) && x >= 0))) throw new Error(`${where}: ${k} must give a number of 0 or more for each path point`);
          return v;
        };
        const leads = perPoint("leads_m"), drops = perPoint("drops_m");
        if (leads) shot.leads_m = leads;
        if (drops) shot.drops_m = drops;
        const endLead = () => {
          if (!shot.leads_m) return;
          const lp = localPath(shot.path), v = shot.leads_m;
          for (let i2 = 1; i2 < v.length; i2++) if (v[i2 - 1] - v[i2] > lp.arc[i2] - lp.arc[i2 - 1] + 1e-6) throw new Error(`${where}: leads_m shrinks faster than the path runs at point ${i2 + 1}: the gaze would go back`);
          let lo = 0, hi = lp.length;
          for (let k = 0; k < 60; k++) {
            const mid = (lo + hi) / 2;
            if (mid + alongPath(lp, v, mid).v < lp.length) lo = mid;
            else hi = mid;
          }
          shot.lead_m = v[0];
          shot.lead_end_m = lp.length - (lo + hi) / 2;
        };
        if (raw.motion === void 0) endLead();
        const poi = point("look_at", false);
        if (poi) {
          const alt = raw.look_at.alt;
          if (alt !== void 0 && !finite(alt)) throw new Error(`${where}: look_at.alt must be a number`);
          shot.look_at = alt === void 0 ? poi : { ...poi, alt };
        }
        if (raw.pois !== void 0) {
          if (!Array.isArray(raw.pois) || !raw.pois.every((q) => Array.isArray(q) && (q.length === 2 || q.length === 3 || q.length === 5 && q[4] > q[3] && q[3] >= 0) && q.every(finite))) throw new Error(`${where}: pois must be [lng, lat], [lng, lat, alt] or [lng, lat, alt, near_m, far_m] (far_m larger) points`);
          if (poi) warnings.push(`${where}: pois are not used with look_at`);
          shot.pois = raw.pois.map(([lng, lat, alt, near_m, far_m]) => ({ lng, lat, ...alt !== void 0 ? { alt } : {}, ...far_m !== void 0 ? { near_m, far_m } : {} }));
          shot.pois_near_m = num(raw, "pois_near_m") ?? 300;
          shot.pois_far_m = num(raw, "pois_far_m") ?? 700;
          const swing = num(raw, "pois_smooth_s");
          if (swing !== void 0) {
            if (!(swing > 0)) throw new Error(`${where}: pois_smooth_s must be positive`);
            shot.pois_smooth_s = swing;
          }
          if (!(shot.pois_far_m > shot.pois_near_m && shot.pois_near_m >= 0)) throw new Error(`${where}: pois_far_m must be larger than pois_near_m`);
        }
        const maxPitch = num(raw, "max_pitch_deg");
        if (maxPitch !== void 0) {
          if (!(maxPitch > 0 && maxPitch < 90)) throw new Error(`${where}: max_pitch_deg must be between 0 and 90`);
          if (!poi) warnings.push(`${where}: max_pitch_deg is used with look_at only`);
          shot.max_pitch_deg = maxPitch;
        }
        const place2 = num(raw, "frame_place");
        if (place2 !== void 0) {
          if (!(place2 >= 0 && place2 <= 1)) throw new Error(`${where}: frame_place must be between 0 and 1`);
          if (!poi) warnings.push(`${where}: frame_place is used with look_at only`);
          shot.frame_place = place2;
        }
        if (raw.motion !== void 0) {
          const m = raw.motion;
          if (!isObject2(m)) throw new Error(`${where}: motion must be an object`);
          const motion = {
            cruise: num(m, "cruise_mps") ?? DEFAULT_TRACK_MOTION.cruise,
            lateralAccel: num(m, "lateral_accel_mps2") ?? DEFAULT_TRACK_MOTION.lateralAccel,
            accel: num(m, "accel_mps2") ?? DEFAULT_TRACK_MOTION.accel,
            headingRate: num(m, "heading_dps") ?? DEFAULT_TRACK_MOTION.headingRate,
            radius: num(m, "round_m") ?? DEFAULT_TRACK_MOTION.radius,
            timeScale: num(m, "time_scale") ?? DEFAULT_TRACK_MOTION.timeScale,
            window: num(m, "window_m") ?? DEFAULT_TRACK_MOTION.window,
            ...m.gaze_dps !== void 0 ? { gazeRate: num(m, "gaze_dps") } : {}
          };
          if (!(motion.cruise > 0 && motion.lateralAccel > 0 && motion.accel > 0 && motion.headingRate > 0 && motion.radius >= 0 && motion.timeScale > 0 && motion.window > 0 && (motion.gazeRate === void 0 || motion.gazeRate > 0))) throw new Error(`${where}: motion limits must be positive`);
          const lp = localPath(points);
          const r = roundCorners(lp.xy, points.map((q) => q[2] ?? 0), motion.radius);
          const speeds = raw.speeds_mps;
          if (speeds !== void 0 && !(Array.isArray(speeds) && speeds.length === points.length && speeds.every((v) => finite(v) && v > 0))) throw new Error(`${where}: speeds_mps must give a positive speed for each path point`);
          const caps = speeds === void 0 ? void 0 : roundCorners(lp.xy, speeds, motion.radius).extra;
          shot.path = r.xy.map(([x, y], i2) => withAlt ? [lp.lng0 + x / lp.kx, lp.lat0 + y / lp.ky, r.extra[i2]] : [lp.lng0 + x / lp.kx, lp.lat0 + y / lp.ky]);
          if (shot.leads_m) shot.leads_m = roundCorners(lp.xy, shot.leads_m, motion.radius).extra;
          if (shot.drops_m) shot.drops_m = roundCorners(lp.xy, shot.drops_m, motion.radius).extra;
          endLead();
          const rounded = localPath(shot.path);
          const end = Math.max(0, rounded.length - Math.min(shot.lead_end_m ?? shot.lead_m, rounded.length));
          const at2 = shot.look_at ? { x: (shot.look_at.lng - rounded.lng0) * rounded.kx, y: (shot.look_at.lat - rounded.lat0) * rounded.ky } : void 0;
          const leadM = Math.min(shot.lead_m, rounded.length), leadEndM = Math.min(shot.lead_end_m ?? shot.lead_m, rounded.length);
          const gaze = (s) => {
            const base2 = alongPath(rounded, rounded.arc, s);
            const ahead = shot.leads_m ? alongPath(rounded, shot.leads_m, s).v : leadM + (leadEndM - leadM) * (end > 0 ? Math.min(1, Math.max(0, s / end)) : 1);
            const to = at2 ?? alongPath(rounded, rounded.arc, s + ahead);
            return Math.atan2(to.y - base2.y, to.x - base2.x);
          };
          const timing = speedProfile(rounded.xy, 0, end, motion, 2, motion.window, caps, gaze);
          shot.motion = motion;
          shot.timing = timing;
          shot.duration_s = Math.max(0.1, timing.t[timing.t.length - 1] / motion.timeScale);
          if (raw.duration_s !== void 0) warnings.push(`${where}: track with motion takes ${shot.duration_s.toFixed(1)} s from its plan; duration_s is not used`);
        }
        return shot;
      }
      default:
        throw new Error(`${where}: type ${JSON.stringify(raw.type)} is not played (hold, crane, traverse, orbit, dolly, track and eye are)`);
    }
  });
  return { shots, warnings };
}
var DEG3 = Math.PI / 180;
var lerp = (a, b, t) => a + (b - a) * t;
var lerpLog = (a, b, t) => a * (b / a) ** t;
var lerpBearing = (a, b, t) => a + (((b - a) % 360 + 540) % 360 - 180) * t;
var horizontal = (c) => c.distance * Math.sin(c.pitch * DEG3);
var altitude = (c) => c.distance * Math.cos(c.pitch * DEG3);
function resolveCamera(spec, base, look, heightPx) {
  let pitch = spec.pitch ?? base.pitch;
  let distance = base.distance;
  if (spec.zoom !== void 0) distance = distanceForZoom(spec.zoom, heightPx, look.lat);
  else if (spec.range_m !== void 0) distance = spec.range_m;
  else if (spec.alt_m !== void 0 && spec.radius_m !== void 0) {
    distance = Math.hypot(spec.alt_m, spec.radius_m);
    pitch = Math.atan2(spec.radius_m, spec.alt_m) / DEG3;
  } else if (spec.alt_m !== void 0) distance = spec.alt_m / Math.max(Math.cos(pitch * DEG3), 1e-6);
  else if (spec.radius_m !== void 0) distance = spec.radius_m / Math.max(Math.sin(pitch * DEG3), 1e-6);
  return { lng: look.lng, lat: look.lat, distance, pitch, bearing: spec.bearing ?? base.bearing };
}
var TRACK_TANGENT_HALF_WIDTH_M = 25;
var POI_SMOOTH_S = 3;
var POI_SMOOTH_DT_S = 0.25;
var POI_MAX_PITCH_DEG = 83;
var OWN_REACH_RELEASE = 0.2;
var TRACK_MIN_HEIGHT_M = 1;
var TRACK_LOOK_MAX_PITCH_DEG = 70;
var TRACK_LOOK_FRAME_PLACE = 0.9;
var EARTH_RADIUS_M = 6378137;
function localPath(path) {
  const [lng0, lat0] = path[0];
  const ky = EARTH_RADIUS_M * DEG3, kx = ky * Math.cos(lat0 * DEG3);
  const xy = path.map(([lng, lat]) => [(lng - lng0) * kx, (lat - lat0) * ky]);
  const arc = [0];
  for (let i = 1; i < xy.length; i++) arc.push(arc[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  return { lng0, lat0, kx, ky, xy, arc, length: arc[arc.length - 1] };
}
function alongPath(p, values, s) {
  const t = Math.min(p.length, Math.max(0, s));
  const i = segmentAt(p.arc, t);
  const a = p.arc[i - 1], b = p.arc[i];
  const f = b > a ? (t - a) / (b - a) : 0;
  return { x: lerp(p.xy[i - 1][0], p.xy[i][0], f), y: lerp(p.xy[i - 1][1], p.xy[i][1], f), v: lerp(values[i - 1], values[i], f) };
}
var TRAVERSE_PULL_BACK = 0.5;
function buildTimeline(shots, start, heightPx, groundAt) {
  const segments = [];
  let prev = start;
  let t = 0;
  for (const shot of shots) {
    const e = (u) => ease(shot.easing, u);
    let at2;
    switch (shot.type) {
      case "hold": {
        const c = resolveCamera(shot.camera, prev, shot.look_at, heightPx);
        at2 = () => c;
        break;
      }
      case "crane": {
        const h = horizontal(prev), bearing = prev.bearing;
        const a0 = shot.from.alt_m ?? altitude(prev), a1 = shot.to.alt_m;
        at2 = (u) => {
          const a = lerp(a0, a1, e(u));
          return { ...shot.look_at, distance: Math.hypot(h, a), pitch: Math.atan2(h, a) / DEG3, bearing };
        };
        break;
      }
      case "traverse": {
        const a = shot.from_look_at ?? { lng: prev.lng, lat: prev.lat };
        const from = { ...prev, ...a };
        const to = resolveCamera(shot.camera, prev, shot.to_look_at, heightPx);
        at2 = (u) => {
          const k = e(u);
          return {
            lng: lerp(from.lng, to.lng, k),
            lat: lerp(from.lat, to.lat, k),
            distance: lerpLog(from.distance, to.distance, k) * (1 + TRAVERSE_PULL_BACK * Math.sin(Math.PI * k)),
            pitch: lerp(from.pitch, to.pitch, k),
            bearing: lerpBearing(from.bearing, to.bearing, k)
          };
        };
        break;
      }
      case "orbit": {
        const c = resolveCamera(shot.camera, prev, shot.look_at, heightPx);
        const b0 = prev.bearing;
        at2 = (u) => ({ ...c, bearing: b0 + shot.sweep_deg * e(u) });
        break;
      }
      case "track": {
        at2 = trackCamera(shot, groundAt, e);
        break;
      }
      case "eye": {
        const a = shot.from ?? eyeOf(prev), b = shot.to;
        at2 = (u) => {
          const k = e(u);
          const eye = {
            lng: lerp(a.lng, b.lng, k),
            lat: lerp(a.lat, b.lat, k),
            alt: lerp(a.alt, b.alt, k) + (shot.rise_m ?? 0) * 4 * k * (1 - k),
            bearing: lerpBearing(a.bearing, b.bearing, k),
            pitch: lerp(a.pitch, b.pitch, k)
          };
          return cameraAtEye(eye, groundAt?.(eye.lng, eye.lat) ?? 0);
        };
        break;
      }
      case "poses": {
        at2 = (u) => {
          const eye = poseAt(shot.eyes, u);
          return cameraAtEye(eye, groundAt?.(eye.lng, eye.lat) ?? 0);
        };
        break;
      }
      case "dolly": {
        const { distance: d0, pitch, bearing } = prev;
        at2 = (u) => ({ ...shot.look_at, distance: lerpLog(d0, shot.to.range_m, e(u)), pitch, bearing });
        break;
      }
    }
    if (groundAt && shot.type !== "track" && shot.type !== "eye" && shot.type !== "poses") {
      const flat = at2;
      const a = flat(0), b = flat(1);
      const sameAsBefore = a.lng === prev.lng && a.lat === prev.lat;
      const e0 = (sameAsBefore ? prev.elevation : void 0) ?? groundAt(a.lng, a.lat) ?? prev.elevation ?? 0;
      const e1 = a.lng === b.lng && a.lat === b.lat ? e0 : groundAt(b.lng, b.lat) ?? e0;
      at2 = (u) => ({ ...flat(u), elevation: lerp(e0, e1, e(u)) });
    }
    segments.push({ shot, start: t, duration: shot.duration_s, at: at2 });
    t += shot.duration_s;
    prev = at2(1);
  }
  const joints = [];
  const raw = (time) => sampleSegments(segments, time, start).camera;
  for (let i = 1; i < segments.length; i++) {
    const s = segments[i], window = s.shot.join_s;
    if (window === void 0) continue;
    const j = blendOf(raw, s.start, window, Math.min(segments[i - 1].duration, s.duration) / 2);
    if (j) joints.push(j);
  }
  return { segments, duration: t, start, end: prev, ...joints.length ? { joints } : {} };
}
function trackCamera(shot, groundAt, e) {
  const p = localPath(shot.path);
  const given = shot.path[0].length === 3;
  const heights = shot.path.map((q) => given ? q[2] : groundAt?.(q[0], q[1]) ?? Number.NaN);
  const known = heights.findIndex((h) => Number.isFinite(h));
  for (let i = 0; i < heights.length; i++) {
    if (!Number.isFinite(heights[i])) heights[i] = i > 0 && i > known ? heights[i - 1] : known >= 0 ? heights[known] : 0;
  }
  const lead = Math.min(shot.lead_m, p.length), leadEnd = Math.min(shot.lead_end_m ?? shot.lead_m, p.length), w = shot.motion?.window ?? TRACK_TANGENT_HALF_WIDTH_M;
  const sEnd = p.length - leadEnd;
  const { leads_m: leads, drops_m: drops } = shot;
  const leadAt = (s) => leads ? alongPath(p, leads, s).v : lead + (leadEnd - lead) * (sEnd > 0 ? Math.min(1, Math.max(0, s / sEnd)) : 1);
  const poi = shot.look_at ? { x: (shot.look_at.lng - p.lng0) * p.kx, y: (shot.look_at.lat - p.lat0) * p.ky, v: shot.look_at.alt ?? groundAt?.(shot.look_at.lng, shot.look_at.lat) ?? 0 } : void 0;
  const pois = (shot.pois ?? []).map((q) => ({ x: (q.lng - p.lng0) * p.kx, y: (q.lat - p.lat0) * p.ky, v: q.alt ?? groundAt?.(q.lng, q.lat) ?? 0, near: q.near_m ?? shot.pois_near_m ?? 300, far: q.far_m ?? shot.pois_far_m ?? 700, own: q.far_m !== void 0 }));
  const frame = (s) => {
    const base = alongPath(p, heights, s);
    const look = poi ?? alongPath(p, heights, s + leadAt(s));
    const ahead = alongPath(p, heights, s + w), behind = alongPath(p, heights, s - w);
    const tx = ahead.x - behind.x, ty = ahead.y - behind.y, tn = Math.hypot(tx, ty) || 1;
    return { base, look, tx, ty, tn, cx: base.x + shot.offset_m * ty / tn, cy: base.y - shot.offset_m * tx / tn };
  };
  const smooth2 = (t) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };
  const GAZE_FULL = Math.cos(145 * DEG3), GAZE_NONE = Math.cos(165 * DEG3);
  const poiOffset = ({ look, tx, ty, tn, cx, cy }) => {
    let pull = 0, wsum = 0, gx = 0, gy = 0, gv = 0;
    const ln = Math.hypot(look.x - cx, look.y - cy);
    for (const q of pois) {
      const d = Math.hypot(q.x - cx, q.y - cy), ahead = d > 0 ? ((q.x - cx) * tx + (q.y - cy) * ty) / (d * tn) : 1;
      const gaze = d > 0 && ln > 0 ? ((q.x - cx) * (look.x - cx) + (q.y - cy) * (look.y - cy)) / (d * ln) : 1;
      const k = smooth2((q.far - d) / (q.far - q.near)) * smooth2((ahead + (q.own ? OWN_REACH_RELEASE : 0.9)) / 0.7) * smooth2((gaze - GAZE_NONE) / (GAZE_FULL - GAZE_NONE));
      if (k <= 0) continue;
      pull = Math.max(pull, k);
      wsum += k;
      gx += k * q.x;
      gy += k * q.y;
      gv += k * q.v;
    }
    if (pull === 0) return { a: 0, dr: 0, dv: 0 };
    const lx = look.x - cx, ly = look.y - cy, qx = gx / wsum - cx, qy = gy / wsum - cy;
    const turn3 = (Math.atan2(qx, qy) - Math.atan2(lx, ly) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    return { a: turn3 * pull, dr: (Math.hypot(qx, qy) - Math.hypot(lx, ly)) * pull, dv: (gv / wsum - look.v) * pull };
  };
  const planned = shot.timing && pois.length > 0 ? shot.timing : void 0;
  const offsetAt = (() => {
    if (!planned) return void 0;
    const end = planned.t[planned.t.length - 1], n = Math.max(2, Math.ceil(end / POI_SMOOTH_DT_S) + 1), dt = end / (n - 1);
    const raw = Array.from({ length: n }, (_, i) => poiOffset(frame(arcAt(planned, i * dt))));
    const out = raw.map((_, i) => {
      const swing = shot.pois_smooth_s ?? POI_SMOOTH_S;
      const edge = smooth2(Math.min(i * dt, (n - 1 - i) * dt) / swing);
      const sigma = Math.min(swing, i * dt / 3, (n - 1 - i) * dt / 3);
      if (sigma < dt) return { a: edge * raw[i].a, dr: edge * raw[i].dr, dv: edge * raw[i].dv };
      const half = Math.ceil(3 * sigma / dt);
      let ws = 0, a = 0, dr = 0, dv = 0;
      for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) {
        const k = Math.exp(-0.5 * ((j - i) * dt / sigma) ** 2);
        ws += k;
        a += k * raw[j].a;
        dr += k * raw[j].dr;
        dv += k * raw[j].dv;
      }
      return { a: edge * a / ws, dr: edge * dr / ws, dv: edge * dv / ws };
    });
    return (t) => {
      const f = Math.min(n - 1, Math.max(0, t / dt)), i = Math.min(n - 2, Math.floor(f)), k = f - i, x = out[i], y = out[i + 1];
      return { a: x.a + (y.a - x.a) * k, dr: x.dr + (y.dr - x.dr) * k, dv: x.dv + (y.dv - x.dv) * k };
    };
  })();
  return (u) => {
    const time = u * shot.duration_s * (shot.motion?.timeScale ?? 1);
    const s = shot.timing ? arcAt(shot.timing, time) : e(u) * sEnd;
    const f = frame(s);
    const { base, cx, cy, tx, ty } = f;
    const own = poi ? f.look : drops ? { ...f.look, v: base.v + shot.alt_m - alongPath(p, drops, s).v } : shot.level_gaze ? { ...f.look, v: base.v } : f.look;
    let look = own;
    if (pois.length > 0) {
      const off = offsetAt ? offsetAt(time) : poiOffset(f);
      if (off.a !== 0 || off.dr !== 0 || off.dv !== 0) {
        const lx = look.x - cx, ly = look.y - cy;
        const a = Math.atan2(lx, ly) + off.a, r = Math.max(1, Math.hypot(lx, ly) + off.dr);
        look = { x: cx + r * Math.sin(a), y: cy + r * Math.cos(a), v: look.v + off.dv };
      }
    }
    let aim = look;
    let dx = look.x - cx, dy = look.y - cy, h = Math.hypot(dx, dy);
    let camera = base.v + shot.alt_m;
    if (!poi && look !== own && h > 0) {
      const pathPitch = Math.atan2(Math.hypot(own.x - cx, own.y - cy), Math.max(TRACK_MIN_HEIGHT_M, camera - own.v));
      const cap = Math.max(POI_MAX_PITCH_DEG * DEG3, pathPitch);
      if (Math.atan2(h, Math.max(TRACK_MIN_HEIGHT_M, camera - aim.v)) > cap) aim = { ...aim, v: camera - h / Math.tan(cap) };
    }
    if (poi) {
      const maxPitch = (shot.max_pitch_deg ?? TRACK_LOOK_MAX_PITCH_DEG) * DEG3, above = (shot.frame_place ?? TRACK_LOOK_FRAME_PLACE) * (FOV / 2);
      const up = Math.max(TRACK_MIN_HEIGHT_M, camera - poi.v);
      if (Math.atan2(h, up) > maxPitch + above) camera = poi.v + h / Math.tan(maxPitch + above);
      const reach = Math.max(TRACK_MIN_HEIGHT_M, camera - poi.v) * Math.tan(maxPitch);
      if (h > reach) {
        const f2 = reach / h, x = cx + dx * f2, y = cy + dy * f2;
        const g = groundAt?.(p.lng0 + x / p.kx, p.lat0 + y / p.ky);
        aim = { x, y, v: g ?? poi.v };
        dx *= f2;
        dy *= f2;
        h = reach;
      }
    }
    const v = Math.max(TRACK_MIN_HEIGHT_M, camera - aim.v);
    const bearing = (h > 0.01 ? Math.atan2(dx, dy) : Math.atan2(tx, ty)) / DEG3;
    return {
      lng: p.lng0 + aim.x / p.kx,
      lat: p.lat0 + aim.y / p.ky,
      distance: Math.hypot(h, v),
      pitch: Math.atan2(h, v) / DEG3,
      bearing,
      ...groundAt ? { elevation: aim.v } : {}
    };
  };
}
function sampleTimeline(timeline, time) {
  const sample = sampleSegments(timeline.segments, time, timeline.start);
  for (const j of timeline.joints ?? []) if (time > j.from && time < j.to) return { camera: blended(j, time), index: sample.index };
  return sample;
}
function sampleSegments(segments, time, start) {
  if (segments.length === 0) return { camera: start, index: -1 };
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (time < s.start + s.duration || i === segments.length - 1) {
      return { camera: s.at((time - s.start) / s.duration), index: i };
    }
  }
  return { camera: segments[segments.length - 1].at(1), index: segments.length - 1 };
}
function mapViewOf(camera, heightPx, maxPitch = 85, fovDeg) {
  return {
    center: [camera.lng, camera.lat],
    zoom: zoomForDistance(camera.distance, heightPx, camera.lat, fovDeg),
    pitch: Math.min(maxPitch, Math.max(0, camera.pitch)),
    bearing: camera.bearing,
    ...camera.elevation !== void 0 ? { elevation: camera.elevation } : {}
  };
}
function cameraOfMapView(view, heightPx, fovDeg) {
  return {
    lng: view.lng,
    lat: view.lat,
    distance: distanceForZoom(view.zoom, heightPx, view.lat, fovDeg),
    pitch: view.pitch,
    bearing: view.bearing,
    ...view.elevation !== void 0 ? { elevation: view.elevation } : {}
  };
}
var MAX_FRAME_S = 0.25;
var browserFrames = {
  request: (callback) => globalThis.requestAnimationFrame(callback),
  cancel: (id) => globalThis.cancelAnimationFrame(id)
};
var INTERRUPTS = ["pointerdown", "wheel", "touchstart", "keydown"];
function timelineOnMap(map, script, groundAtOption, fovDeg) {
  const c = map.getCenter();
  const heightPx = map.getCanvas().clientHeight;
  const terrain = !!map.getTerrain?.() && !!map.queryTerrainElevation && !!map.getCenterElevation;
  const eyes = script.shots.some((s) => s.type === "eye" || s.type === "poses");
  const ownsHeight = (terrain || !!groundAtOption || eyes) && !!map.setCenterClampedToGround;
  const wasClamped = map.getCenterClampedToGround?.() ?? true;
  const groundAt = !ownsHeight ? void 0 : groundAtOption ?? (terrain ? (lng, lat) => map.queryTerrainElevation({ lng, lat }) : () => 0);
  const startElevation = !ownsHeight ? void 0 : groundAtOption ? groundAtOption(c.lng, c.lat) ?? map.getCenterElevation?.() ?? 0 : map.getCenterElevation?.() ?? 0;
  const view = { lng: c.lng, lat: c.lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), ...startElevation !== void 0 ? { elevation: startElevation } : {} };
  const timeline = buildTimeline(script.shots, cameraOfMapView(view, heightPx, fovDeg === void 0 ? void 0 : map.getVerticalFieldOfView?.()), heightPx, groundAt);
  if (ownsHeight) map.setCenterClampedToGround(false);
  return { timeline, restore: () => {
    if (ownsHeight) map.setCenterClampedToGround(wasClamped);
  } };
}
function zoomWarning(timeline, heightPx, maxZoom, dt = 0.5, fovDeg) {
  if (maxZoom === void 0) return void 0;
  let needed = -Infinity;
  for (let t = 0; t <= timeline.duration; t += dt) {
    const c = sampleTimeline(timeline, t).camera;
    needed = Math.max(needed, zoomForDistance(c.distance, heightPx, c.lat, fovDeg));
  }
  if (!(needed > maxZoom + 0.01)) return void 0;
  return `the tour needs zoom ${needed.toFixed(1)} but the map's maxZoom is ${maxZoom}: where it is closer than that the camera stands farther back; create the map with maxZoom ${Math.ceil(needed)} or more`;
}
function playShots(map, script, options = {}) {
  const fov = options.fov_deg;
  if (fov !== void 0 && !map.setVerticalFieldOfView) throw new Error("fov_deg: this map has no setVerticalFieldOfView");
  if (fov !== void 0 && !(fov >= FOV_RANGE_DEG[0] && fov <= FOV_RANGE_DEG[1])) throw new Error(`fov_deg must be between ${FOV_RANGE_DEG[0]} and ${FOV_RANGE_DEG[1]}`);
  const { timeline, restore } = timelineOnMap(map, script, options.groundAt, fov);
  const container = map.getContainer();
  const frames = options.frames ?? browserFrames;
  const tooClose = zoomWarning(timeline, map.getCanvas().clientHeight, map.getMaxZoom?.(), void 0, fov);
  if (tooClose) (options.onWarning ?? ((m) => globalThis.console?.warn(`michiyuki: ${m}`)))(tooClose);
  let frame = 0, last, rate = finiteRate(options.rate ?? 1), shown = -1, ended = false, lastAhead = -Infinity;
  let time = rate < 0 ? timeline.duration : 0;
  const end = (reason) => {
    if (ended) return;
    ended = true;
    frames.cancel(frame);
    for (const type of INTERRUPTS) container.removeEventListener(type, onUser, { capture: true });
    restore();
    options.onEnd?.(reason);
  };
  const onUser = (event) => {
    if (!options.ignoreInput?.(event)) end("user");
  };
  for (const type of INTERRUPTS) container.addEventListener(type, onUser, { capture: true });
  const tick = (now) => {
    if (ended) return;
    time = Math.min(timeline.duration, Math.max(0, time + (last === void 0 ? 0 : Math.min(MAX_FRAME_S, (now - last) / 1e3) * rate)));
    last = now;
    const { camera, index } = sampleTimeline(timeline, time);
    if (index !== shown && index >= 0) {
      shown = index;
      options.onShot?.(index, script.shots[index]);
    }
    options.onFrame?.(Math.min(time, timeline.duration), timeline.duration);
    if (options.onAhead && now - lastAhead >= (options.aheadEvery ?? 500)) {
      lastAhead = now;
      const h = map.getCanvas().clientHeight, maxPitch = map.getMaxPitch();
      const views = rate === 0 ? [] : (options.ahead ?? [1.5, 3]).map((dt) => time + dt * rate).filter((t) => t > 0 && t < timeline.duration).map((t) => mapViewOf(sampleTimeline(timeline, t).camera, h, maxPitch, fov));
      if (views.length > 0) options.onAhead(views);
    }
    if (fov !== void 0 && map.getVerticalFieldOfView?.() !== fov) map.setVerticalFieldOfView(fov);
    map.jumpTo(mapViewOf(camera, map.getCanvas().clientHeight, map.getMaxPitch(), fov));
    if (time >= timeline.duration && rate > 0) {
      end("done");
      return;
    }
    frame = frames.request(tick);
  };
  frame = frames.request(tick);
  const handle = (() => end("stopped"));
  handle.setRate = (r) => {
    rate = finiteRate(r);
  };
  handle.seek = (t) => {
    if (Number.isFinite(t)) {
      time = Math.min(timeline.duration, Math.max(0, t));
      lastAhead = -Infinity;
    }
  };
  handle.time = () => time;
  handle.rate = () => rate;
  handle.duration = timeline.duration;
  return handle;
}
var finiteRate = (r) => Number.isFinite(r) ? r : 1;
var PLAYBACK_RATES = [-4, -2, -1, 0.5, 1, 2, 3, 4, 8];
var seconds = (s) => `${Math.floor(s)}`;
var at = (t, total) => total >= 60 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}` : seconds(t);
var span = (total) => total >= 60 ? at(total, total) : `${seconds(total)} s`;
var scriptDuration = (script) => script.shots.reduce((n, s) => n + s.duration_s, 0);
function describePlayback(state) {
  switch (state.kind) {
    case "loading":
      return { text: "Shots: loading…", progress: 0 };
    case "host":
      return { text: state.text, progress: state.progress ?? 0, ...state.button ? { button: state.button } : {}, ...state.lamp ?? (state.busy ? "amber" : void 0) ? { lamp: state.lamp ?? "amber" } : {} };
    case "ready":
      return { text: `Camera tour: ${state.count} shots, ${span(state.duration)}`, button: "Play tour", progress: 0 };
    case "error":
      return { text: `Shots: ${state.message}`, progress: 0 };
    case "playing": {
      const r = state.rate ?? 1;
      const mark = r === 0 ? "⏸ Paused" : r < 0 ? `◀◀ ${-r}×` : r === 1 ? "▶ Playing" : `▶▶ ${r}×`;
      return { text: `${mark} ${state.index + 1}/${state.count} · ${state.type} · ${at(state.time, state.duration)} / ${span(state.duration)}`, button: "Stop", progress: state.time / state.duration, lamp: "green" };
    }
    case "done":
      return { text: `■ Finished (${span(state.duration)})`, button: "Replay", progress: 1 };
    case "user":
      return { text: `⏸ Stopped by your input at ${at(state.time, state.duration)} / ${span(state.duration)}`, button: "Replay", progress: state.time / state.duration };
    case "stopped":
      return { text: `■ Stopped at ${at(state.time, state.duration)} / ${span(state.duration)}`, button: "Replay", progress: state.time / state.duration };
  }
}

// src/flight-log.ts
var DEG4 = Math.PI / 180;
var R = 6378137;
var CUT_JUMP_M = 1;
var CUT_TURN_DEG = 0.5;
function placeOf(c, lng0, lat0) {
  const le = (c.lng - lng0) * R * DEG4 * Math.cos(lat0 * DEG4), ln = (c.lat - lat0) * R * DEG4;
  const h = c.distance * Math.sin(c.pitch * DEG4), v = c.distance * Math.cos(c.pitch * DEG4);
  return { e: le - h * Math.sin(c.bearing * DEG4), n: ln - h * Math.cos(c.bearing * DEG4), up: (c.elevation ?? 0) + v, le, ln };
}
function cutAt(timeline, k) {
  const before = timeline.segments[k - 1], after = timeline.segments[k];
  if (timeline.joints?.some((j) => after.start > j.from && after.start < j.to)) return null;
  const a = before.at(1), b = after.at(0);
  const p = placeOf(a, a.lng, a.lat), q = placeOf(b, a.lng, a.lat);
  const jump = Math.hypot(q.e - p.e, q.n - p.n, q.up - p.up);
  const turned = Math.max(Math.abs(turn2(a.bearing, b.bearing)), Math.abs(b.pitch - a.pitch));
  return jump > CUT_JUMP_M || turned > CUT_TURN_DEG ? { t: after.start, shot: k, jump, turn: turned } : null;
}
function sampleFlight(timeline, dt = 0.1) {
  const out = [];
  const first = sampleTimeline(timeline, 0).camera;
  const lat0 = first.lat, lng0 = first.lng;
  let shot = -1;
  for (let t = 0; t <= timeline.duration + 1e-9; t += dt) {
    const { camera: c, index } = sampleTimeline(timeline, t);
    const cuts = [];
    if (out.length) for (let k = shot + 1; k <= index; k++) {
      const cut = cutAt(timeline, k);
      if (cut) cuts.push(cut);
    }
    shot = index;
    out.push({ t, shot: index, ...placeOf(c, lng0, lat0), bearing: c.bearing, pitch: c.pitch, ...cuts.length ? { cuts } : {} });
  }
  return out;
}
var turn2 = (a, b) => ((b - a) % 360 + 540) % 360 - 180;
function flightStats(s, cutSpeed = Infinity) {
  const n = s.length;
  if (n < 2) return { shots: [], cuts: [] };
  const dt = s[1].t - s[0].t;
  const speed = [], cut = [];
  const cuts = [];
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(s[i].e - s[i - 1].e, s[i].n - s[i - 1].n, s[i].up - s[i - 1].up);
    const joints = s[i].cuts ?? [], fast = d / dt > cutSpeed;
    const isCut = joints.length > 0 || fast;
    cut.push(isCut);
    speed.push(isCut ? NaN : d / dt);
    for (const c of joints) cuts.push({ t: +c.t.toFixed(2), shot: c.shot, jump: Math.round(c.jump), turn: +c.turn.toFixed(1) });
    if (!joints.length && fast) cuts.push({ t: +s[i].t.toFixed(2), shot: s[i].shot, jump: Math.round(d), turn: +Math.abs(turn2(s[i - 1].bearing, s[i].bearing)).toFixed(1) });
  }
  const vel = (i) => [(s[i].e - s[i - 1].e) / dt, (s[i].n - s[i - 1].n) / dt, (s[i].up - s[i - 1].up) / dt];
  const acc = new Array(n).fill(NaN), accV = new Array(n);
  for (let i = 2; i < n; i++) {
    if (cut[i - 1] || cut[i - 2]) continue;
    const a = vel(i), b = vel(i - 1);
    accV[i] = [(a[0] - b[0]) / dt, (a[1] - b[1]) / dt, (a[2] - b[2]) / dt];
    acc[i] = Math.hypot(...accV[i]);
  }
  const jerk = new Array(n).fill(NaN);
  for (let i = 3; i < n; i++) if (accV[i] && accV[i - 1]) jerk[i] = Math.hypot(accV[i][0] - accV[i - 1][0], accV[i][1] - accV[i - 1][1], accV[i][2] - accV[i - 1][2]) / dt;
  const rows = /* @__PURE__ */ new Map();
  const row = (k) => {
    let r = rows.get(k);
    if (!r) {
      r = { shot: k, maxSpeed: 0, meanSpeed: 0, maxAccel: 0, maxJerk: 0, maxBearingRate: 0, maxPitchRate: 0, maxLookSpeed: 0, minHeight: Infinity, maxPitch: 0, sum: 0, count: 0 };
      rows.set(k, r);
    }
    return r;
  };
  for (let i = 1; i < n; i++) {
    for (const k of [s[i].shot, -1]) {
      const r = row(k);
      r.minHeight = Math.min(r.minHeight, s[i].up);
      r.maxPitch = Math.max(r.maxPitch, s[i].pitch);
      if (cut[i - 1]) continue;
      const v = speed[i - 1];
      r.maxSpeed = Math.max(r.maxSpeed, v);
      r.sum += v;
      r.count++;
      if (Number.isFinite(acc[i])) r.maxAccel = Math.max(r.maxAccel, acc[i]);
      if (Number.isFinite(jerk[i])) r.maxJerk = Math.max(r.maxJerk, jerk[i]);
      r.maxBearingRate = Math.max(r.maxBearingRate, Math.abs(turn2(s[i - 1].bearing, s[i].bearing)) / dt);
      r.maxPitchRate = Math.max(r.maxPitchRate, Math.abs(s[i].pitch - s[i - 1].pitch) / dt);
      r.maxLookSpeed = Math.max(r.maxLookSpeed, Math.hypot(s[i].le - s[i - 1].le, s[i].ln - s[i - 1].ln) / dt);
    }
  }
  const shots = [...rows.values()].sort((a, b) => a.shot - b.shot).map(({ sum, count, ...r }) => ({ ...r, meanSpeed: count ? sum / count : 0 }));
  return { shots, cuts };
}

// src/director-plan.ts
var DEFAULT_PITCH_DEG = 70;
var DEFAULT_MAX_GROUND_FLOW = 0.5;
var SEA_BEARING_STEP_DEG = 5;
var EASE_IN_OUT_PEAK = 3;
var DEG5 = Math.PI / 180;
var EARTH_RADIUS_M2 = 6378137;
function local(o, p) {
  return [(p[0] - o.lng) * DEG5 * EARTH_RADIUS_M2 * Math.cos(o.lat * DEG5), (p[1] - o.lat) * DEG5 * EARTH_RADIUS_M2];
}
function unlocal(o, e, n) {
  return [o.lng + e / (DEG5 * EARTH_RADIUS_M2 * Math.cos(o.lat * DEG5)), o.lat + n / (DEG5 * EARTH_RADIUS_M2)];
}
function geodesicM(a, b) {
  const lat1 = a[1] * DEG5, lat2 = b[1] * DEG5;
  const dLat = lat2 - lat1, dLng = (b[0] - a[0]) * DEG5;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function geodesicPoint(a, b, f) {
  if (f <= 0) return [a[0], a[1]];
  if (f >= 1) return [b[0], b[1]];
  const lat1 = a[1] * DEG5, lat2 = b[1] * DEG5, dLng = (b[0] - a[0]) * DEG5;
  const d = geodesicM(a, b) / EARTH_RADIUS_M2;
  if (d < 1e-12) return [a[0], a[1]];
  const s = Math.sin(d), wa = Math.sin((1 - f) * d) / s, wb = Math.sin(f * d) / s;
  const x = wa * Math.cos(lat1) + wb * Math.cos(lat2) * Math.cos(dLng);
  const y = wb * Math.cos(lat2) * Math.sin(dLng);
  const z = wa * Math.sin(lat1) + wb * Math.sin(lat2);
  return [a[0] + Math.atan2(y, x) / DEG5, Math.atan2(z, Math.hypot(x, y)) / DEG5];
}
function centroid(ring) {
  const o = { lng: ring[0][0], lat: ring[0][1] };
  const p = ring.map((q) => local(o, q));
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length];
    const k = x0 * y1 - x1 * y0;
    a += k;
    cx += (x0 + x1) * k;
    cy += (y0 + y1) * k;
  }
  if (Math.abs(a) < 1e-9) return [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];
  return unlocal(o, cx / (3 * a), cy / (3 * a));
}
function densify(ring, step = 20) {
  const o = { lng: ring[0][0], lat: ring[0][1] };
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const [ax, ay] = local(o, a), [bx, by] = local(o, b);
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push(unlocal(o, ax + (bx - ax) * k / n, ay + (by - ay) * k / n));
  }
  return out;
}
function fillOf(view, ring, by = "frame") {
  const c = cameraModel(view);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [lng, lat] of ring) {
    const [X, Y] = mercator(lng, lat);
    const rel = [(X - c.mx) * c.K - c.position[0], -(Y - c.my) * c.K - c.position[1], view.centreZ - c.position[2]];
    const depth = rel[0] * c.f[0] + rel[1] * c.f[1] + rel[2] * c.f[2];
    if (depth <= 1) return Infinity;
    const sx = (rel[0] * c.right[0] + rel[1] * c.right[1] + rel[2] * c.right[2]) / depth * c.pxPerUnit;
    const sy = (rel[0] * c.up[0] + rel[1] * c.up[1] + rel[2] * c.up[2]) / depth * c.pxPerUnit;
    x0 = Math.min(x0, sx);
    x1 = Math.max(x1, sx);
    y0 = Math.min(y0, sy);
    y1 = Math.max(y1, sy);
  }
  return by === "width" ? (x1 - x0) / view.width : Math.max((x1 - x0) / view.width, (y1 - y0) / view.height);
}
function distanceForFill(look, centreZ, bearing, pitch, ring, fill, width, height, by = "frame", fovDeg) {
  const view = (zoom) => ({ lng: look.lng, lat: look.lat, zoom, bearing, pitch, width, height, centreZ, fov_deg: fovDeg });
  let lo = 6, hi = 22;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (fillOf(view(mid), ring, by) < fill) lo = mid;
    else hi = mid;
  }
  return distanceForZoom((lo + hi) / 2, height, look.lat, fovDeg);
}
function place(look, centreZ, bearing, pitch, ring, fill, ctx) {
  const distance = distanceForFill(look, centreZ, bearing, pitch, ring, fill, ctx.width, ctx.height, "frame", ctx.fov_deg);
  const r = distance * Math.sin(pitch * DEG5);
  const cameraAt = unlocal(look, -Math.sin(bearing * DEG5) * r, -Math.cos(bearing * DEG5) * r);
  let sea = 0;
  const n = 24;
  for (let i = 0; i < n; i++) {
    const k = 1 - (i + 0.5) / n / 2;
    const p = unlocal(look, -Math.sin(bearing * DEG5) * r * k, -Math.cos(bearing * DEG5) * r * k);
    if (ctx.isSea(p[0], p[1])) sea++;
  }
  return { bearing, pitch, distance, cameraAt, overSea: ctx.isSea(cameraAt[0], cameraAt[1]), seaShare: sea / n };
}
function seaBearing(look, centreZ, pitch, ring, fill, ctx) {
  const tried = [];
  for (let b = 0; b < 360; b += SEA_BEARING_STEP_DEG) tried.push(place(look, centreZ, b, pitch, ring, fill, ctx));
  const ok = tried.filter((p) => p.overSea);
  if (!ok.length) return null;
  const best = Math.max(...ok.map((p) => p.seaShare));
  const good = tried.map((p) => p.overSea && p.seaShare >= best - 0.05);
  let bestStart = -1, bestLen = 0;
  const n = tried.length;
  for (let s = 0; s < n; s++) {
    if (!good[s] || good[(s - 1 + n) % n]) continue;
    let len = 0;
    while (len < n && good[(s + len) % n]) len++;
    if (len > bestLen) {
      bestLen = len;
      bestStart = s;
    }
  }
  if (bestStart < 0) return tried.find((p, i) => good[i]) ?? null;
  return tried[(bestStart + Math.floor((bestLen - 1) / 2)) % n];
}
function dollyDuration(d0, d1, maxGroundFlow, pitchDeg) {
  return Math.ceil(EASE_IN_OUT_PEAK * Math.abs(Math.log(d1 / d0)) / (maxGroundFlow * Math.cos(pitchDeg * DEG5)) * 10) / 10;
}
function bearingTo(a, b) {
  const [e, n] = local({ lng: a[0], lat: a[1] }, b);
  return (Math.atan2(e, n) / DEG5 % 360 + 360) % 360;
}
function distanceTo(a, b) {
  const [e, n] = local({ lng: a[0], lat: a[1] }, b);
  return Math.hypot(e, n);
}
function toward(p, bearing, d) {
  const q = unlocal({ lng: p[0], lat: p[1] }, Math.sin(bearing * DEG5) * d, Math.cos(bearing * DEG5) * d);
  return [+q[0].toFixed(6), +q[1].toFixed(6)];
}
function fillAt(look, centreZ, bearing, r, h, ring, ctx, by = "frame") {
  const distance = Math.hypot(r, h), pitch = Math.atan2(r, h) / DEG5;
  return fillOf({ lng: look.lng, lat: look.lat, zoom: zoomForDistance(distance, ctx.height, look.lat, ctx.fov_deg), bearing, pitch, width: ctx.width, height: ctx.height, centreZ, fov_deg: ctx.fov_deg }, ring, by);
}
function radiusForFillAtHeight(look, centreZ, bearing, h, ring, fill, ctx, by = "frame") {
  let lo = Math.log(5), hi = Math.log(5e4);
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (fillAt(look, centreZ, bearing, Math.exp(mid), h, ring, ctx, by) > fill) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}
function sightOf(look, bearing, r, ctx) {
  const cameraAt = unlocal(look, -Math.sin(bearing * DEG5) * r, -Math.cos(bearing * DEG5) * r);
  let sea = 0;
  const n = 24;
  for (let i = 0; i < n; i++) {
    const k = 1 - (i + 0.5) / n / 2;
    const p = unlocal(look, -Math.sin(bearing * DEG5) * r * k, -Math.cos(bearing * DEG5) * r * k);
    if (ctx.isSea(p[0], p[1])) sea++;
  }
  return { cameraAt, overSea: ctx.isSea(cameraAt[0], cameraAt[1]), seaShare: sea / n };
}
function highestGround(a, b, ctx, step = 50) {
  const o = { lng: a[0], lat: a[1] };
  const [e, n] = local(o, b);
  const k = Math.max(1, Math.ceil(Math.hypot(e, n) / step));
  let top = -Infinity;
  for (let i = 0; i <= k; i++) {
    const p = unlocal(o, e * i / k, n * i / k);
    top = Math.max(top, ctx.ground(p[0], p[1]) ?? 0);
  }
  return top;
}
var round1 = (x) => Math.round(x * 10) / 10;
var ORBIT_STEP_DEG = 5;
var ARRIVAL_LEG_M = 500;
var ROUND_STEP_DEG = 35;
var DEFAULT_CLEARANCE_M = 100;
var STRUCTURE_FAR = 12;
var STRUCTURE_NEAR = 6;
function eyeDuration(a, b, rise, speed, pace) {
  const way = Math.hypot(distanceTo([a.lng, a.lat], [b.lng, b.lat]), Math.abs(b.alt - a.alt) + 2 * rise);
  const turn3 = Math.abs(((b.bearing - a.bearing) % 360 + 540) % 360 - 180), tilt = Math.abs(b.pitch - a.pitch);
  const t = Math.max(
    EASE_IN_OUT_PEAK * way / (speed * pace),
    Math.sqrt(12 * way / (EYE_LIMITS.accel_mps2 * pace * pace)),
    EASE_IN_OUT_PEAK * turn3 / (EYE_LIMITS.bearing_dps * pace),
    EASE_IN_OUT_PEAK * tilt / (EYE_LIMITS.pitch_dps * pace)
  );
  return Math.ceil(t * 10 - 1e-9) / 10;
}
var FOLLOW_STEP_M = 5;
var FOLLOW_SMOOTH_M = 200;
var FOLLOW_CAMERA_ADVANCE = [0.3, 1.7];
function framingAlong(keys, a) {
  let i = 1;
  while (i < keys.length - 1 && keys[i].a < a) i++;
  const k0 = keys[i - 1], k1 = keys[i];
  const u = k1.a > k0.a ? Math.min(1, Math.max(0, (a - k0.a) / (k1.a - k0.a))) : 1, e = u * u * (3 - 2 * u);
  const h = k0.h + (k1.h - k0.h) * e, p = k0.p + (k1.p - k0.p) * e;
  return { h, p, lead: h * Math.tan(p * DEG5), after: i };
}
var MIN_JOIN_S = 2;
var JOIN_PITCH_DPS = 1;
function followPath(line, keys, ctx, smoothM = FOLLOW_SMOOTH_M) {
  const o = { lng: line[0][0], lat: line[0][1] };
  const carried = line.every((p) => p.length === 3);
  const kept = [];
  for (const p of line) {
    if (kept.length && geodesicM(kept[kept.length - 1].at, p) <= 0.5) continue;
    kept.push({ at: [p[0], p[1]], h: p.length === 3 ? p[2] : 0 });
  }
  const back = framingAlong(keys, 0).lead;
  const [a, b] = [kept[0].at, kept[1].at];
  const [ae, an] = local(o, a), [be, bn] = local(o, b), d = Math.hypot(be - ae, bn - an);
  const pts = [unlocal(o, ae - (be - ae) / d * back, an - (bn - an) / d * back), ...kept.map((p) => p.at)];
  const lineH = [kept[0].h, ...kept.map((p) => p.h)];
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + geodesicM(pts[i - 1], pts[i]));
  const total = arc[arc.length - 1];
  const n = Math.max(2, Math.ceil(total / FOLLOW_STEP_M) + 1), ds = total / (n - 1);
  let j = 1;
  const sampled = [], sampledH = [];
  for (let i = 0; i < n; i++) {
    const s = i * ds;
    while (j < arc.length - 1 && arc[j] < s) j++;
    const f = arc[j] > arc[j - 1] ? Math.min(1, (s - arc[j - 1]) / (arc[j] - arc[j - 1])) : 0;
    sampled.push(local(o, geodesicPoint(pts[j - 1], pts[j], f)));
    sampledH.push(lineH[j - 1] + (lineH[j] - lineH[j - 1]) * f);
  }
  const w = carried ? 0 : Math.ceil(FOLLOW_SMOOTH_M / ds), half = Math.floor(Math.ceil(smoothM / ds) / 2);
  const mean = (v) => {
    const at3 = (k) => k < 0 ? 2 * v[0] - v[Math.min(n - 1, -k)] : k > n - 1 ? 2 * v[n - 1] - v[Math.max(0, 2 * (n - 1) - k)] : v[k];
    return v.map((_, i) => {
      let sum = 0;
      for (let k = i - half; k <= i + half; k++) sum += at3(k);
      return sum / (2 * half + 1);
    });
  };
  const x = mean(mean(sampled.map((p) => p[0]))), y = mean(mean(sampled.map((p) => p[1])));
  const at2 = x.map((e, i) => {
    const [lng, lat] = unlocal(o, e, y[i]);
    return [+lng.toFixed(7), +lat.toFixed(7)];
  });
  const arcS = [0];
  for (let i = 1; i < n; i++) arcS.push(arcS[i - 1] + geodesicM(at2[i - 1], at2[i]));
  const length = arcS[n - 1];
  const gaze = [];
  let error;
  for (let i = 0; i < n; i++) {
    const along = i * ds - back;
    if (along < -ds) continue;
    const f = framingAlong(keys, along);
    const s = arcS[i] - f.lead, before = gaze[gaze.length - 1];
    if (before && along > 0 && !error) {
      const advance = (s - before.s) / (arcS[i] - (before.s + before.lead));
      if (advance < FOLLOW_CAMERA_ADVANCE[0] || advance > FOLLOW_CAMERA_ADVANCE[1]) error = `the framing changes too fast between points ${keys[f.after - 1].point} and ${keys[f.after].point} (the look-ahead goes from ${Math.round(keys[f.after - 1].h * Math.tan(keys[f.after - 1].p * DEG5))} to ${Math.round(keys[f.after].h * Math.tan(keys[f.after].p * DEG5))} m over ${Math.round(keys[f.after].a - keys[f.after - 1].a)} m of line)`;
    }
    gaze.push({ s, lead: f.lead, h: f.h });
  }
  let g = 1;
  const eased = arcS.map((s) => {
    while (g < gaze.length - 1 && gaze[g].s < s) g++;
    const p = gaze[g - 1], q = gaze[g];
    const f = q.s > p.s ? Math.min(1, Math.max(0, (s - p.s) / (q.s - p.s))) : 1;
    return { lead: p.lead + (q.lead - p.lead) * f, h: p.h + (q.h - p.h) * f };
  });
  const leads = mean(mean(eased.map((v) => v.lead))), drops = mean(mean(eased.map((v) => v.h)));
  const here = leads.map((lead, i) => ({ lead, h: drops[i] }));
  const ground = carried ? mean(mean(sampledH)) : at2.map((p) => ctx.ground(p[0], p[1]) ?? 0);
  let seen = 0;
  const top = ground.map((_, i) => {
    while (seen < n - 1 && arcS[seen] < arcS[i] + here[i].lead) seen++;
    let t = -Infinity;
    for (let k = Math.max(0, i - w); k <= Math.min(n - 1, seen + w); k++) t = Math.max(t, ground[k]);
    return t;
  });
  for (let i = 1; i < n; i++) top[i] = Math.max(top[i], top[i - 1] - FOLLOW_MAX_GRADIENT * ds);
  for (let i = n - 2; i >= 0; i--) top[i] = Math.max(top[i], top[i + 1] - FOLLOW_MAX_GRADIENT * ds);
  const camera = mean(mean(top)).map((c, i) => c + here[i].h);
  return { at: at2, camera, clearance: camera.map((c, i) => c - ground[i]), leads: here.map((v) => v.lead), drops: here.map((v) => v.h), length, ...error ? { error } : {} };
}
function compilePlan(plan, ctx) {
  const diagnostics = [];
  const shots = [];
  const reports = [];
  const maxGroundFlow = plan.defaults?.max_ground_flow ?? DEFAULT_MAX_GROUND_FLOW;
  const clearance = plan.defaults?.clearance_m ?? DEFAULT_CLEARANCE_M;
  const bearingRate = plan.defaults?.max_bearing_rate_dps ?? DEFAULT_MAX_BEARING_RATE_DPS;
  const bearings = /* @__PURE__ */ new Map();
  const err = (layer, beat, message) => {
    diagnostics.push({ severity: "error", layer, beat, message });
  };
  const warn = (layer, beat, message) => {
    diagnostics.push({ severity: "warning", layer, beat, message });
  };
  const lookOf = (subject) => {
    const [lng, lat] = subject.look_at ?? centroid(subject.footprint);
    return { lng: +lng.toFixed(6), lat: +lat.toFixed(6) };
  };
  const placeAt = (name) => plan.places?.[name];
  const standing = (name, beat) => {
    const s = plan.subjects[name];
    if (!s?.structure) {
      err("subject", beat, `"${name}" is not a standing subject (it needs structure)`);
      return null;
    }
    const look = lookOf(s);
    const foot = ctx.ground(look.lng, look.lat) ?? 0;
    const top = s.structure.top_m ?? ctx.top?.(look.lng, look.lat, s.structure.radius_m) ?? null;
    if (top === null) {
      err("subject", beat, `the height of "${name}" is not known: compile with the tiles (--tiles) or give structure.top_m`);
      return null;
    }
    if (top <= foot) {
      err("subject", beat, `"${name}" does not stand above its ground (top ${Math.round(top)} m, ground ${Math.round(foot)} m)`);
      return null;
    }
    return { name, look, foot, top };
  };
  let prev = null;
  const frames = /* @__PURE__ */ new Map();
  let eye = null;
  const frameOf = (i) => {
    if (frames.has(i)) return frames.get(i);
    frames.set(i, null);
    const beat = plan.beats[i];
    const subject = beat ? plan.subjects[beat.subject] : void 0;
    if (!beat || beat.motion.type !== "orbit" || !subject || subject.footprint.length < 3) return null;
    const ring = densify(subject.footprint);
    const look = lookOf(subject);
    const centreZ = ctx.ground(look.lng, look.lat) ?? 0;
    const next = plan.beats[i + 1], prevBeat = plan.beats[i - 1];
    const firstVia = next?.motion.type === "travel" ? placeAt(next.motion.via[0]?.place ?? "") : void 0;
    const sweepFrom = (start2) => {
      const asked = beat.motion.sweep_deg;
      if (!firstVia) return asked;
      const exit = bearingTo([look.lng, look.lat], firstVia.at);
      return asked + (((exit - (start2 + asked)) % 360 + 540) % 360 - 180);
    };
    const here = prev;
    if (prevBeat && prevBeat.motion.type !== "travel" && prevBeat.motion.type !== "orbit" && here && here.subject === beat.subject) {
      const fillGiven = beat.framing?.fill;
      const start2 = (here.bearing % 360 + 360) % 360, sweep2 = sweepFrom(start2), end2 = ((start2 + sweep2) % 360 + 360) % 360;
      const r12 = fillGiven !== void 0 && fillGiven > 0 ? radiusForFillAtHeight(look, centreZ, end2, here.h, ring, fillGiven, ctx, beat.framing?.fill_by ?? "frame") : here.r;
      const f2 = { look, centreZ, h: Math.round(here.h), r0: Math.round(here.r), r1: Math.round(r12), start: start2, end: end2, sweep: sweep2 };
      frames.set(i, f2);
      return f2;
    }
    const sweep0 = beat.motion.sweep_deg;
    const fill = beat.framing?.fill;
    if (!(fill !== void 0 && fill > 0)) {
      err("framing", i, "an orbit needs framing.fill");
      return null;
    }
    const fillBy = beat.framing?.fill_by ?? "frame";
    const from = beat.framing?.from;
    const pitch0 = beat.framing?.pitch_deg ?? plan.defaults?.pitch_deg ?? DEFAULT_PITCH_DEG;
    const arrivingFrom = prevBeat?.motion.type === "travel" ? placeAt(prevBeat.motion.via[prevBeat.motion.via.length - 1]?.place ?? "") : void 0;
    let start;
    if (from !== void 0 && from !== "sea") start = from.bearing_deg;
    else if (from === void 0 && arrivingFrom) start = bearingTo(arrivingFrom.at, [look.lng, look.lat]);
    else if (from === void 0 && firstVia) start = bearingTo([look.lng, look.lat], firstVia.at) - sweep0;
    else {
      const s = seaBearing(look, centreZ, pitch0, ring, fill, ctx);
      if (!s) {
        err("framing", i, `no bearing puts the camera over the sea at fill ${fill}`);
        return null;
      }
      start = s.bearing;
    }
    start = (start % 360 + 360) % 360;
    const sweep = sweepFrom(start);
    const end = ((start + sweep) % 360 + 360) % 360;
    let h, r1;
    if (beat.framing?.height_m !== void 0) {
      h = beat.framing.height_m;
      r1 = radiusForFillAtHeight(look, centreZ, end, h, ring, fill, ctx, fillBy);
    } else {
      const d = distanceForFill(look, centreZ, end, pitch0, ring, fill, ctx.width, ctx.height, fillBy, ctx.fov_deg);
      h = d * Math.cos(pitch0 * DEG5);
      r1 = d * Math.sin(pitch0 * DEG5);
    }
    const f = { look, centreZ, h: Math.round(h), r0: Math.round(r1), r1: Math.round(r1), start, end, sweep };
    frames.set(i, f);
    return f;
  };
  if (!plan.beats.length) err("plan", null, "the plan has no beats");
  const beatStarts = [];
  plan.beats.forEach((beat, i) => {
    beatStarts.push(shots.length);
    const m = beat.motion;
    const pace = beat.timing?.pace ?? 1;
    if (!(pace > 0)) {
      err("timing", i, "pace must be positive");
      return;
    }
    const flowLimit = maxGroundFlow * pace;
    const pace2 = (a) => Math.round(a * pace * pace * 1e3) / 1e3;
    const eyeBefore = eye;
    eye = null;
    if (m.type === "eye") {
      prev = null;
      const pitch2 = beat.framing?.pitch_deg;
      if (!(pitch2 !== void 0 && pitch2 >= 0 && pitch2 <= 85)) {
        err("framing", i, "an eye needs framing.pitch_deg between 0 and 85");
        return;
      }
      const height = beat.framing?.height_m;
      if (height === void 0 === (m.alt_m === void 0)) {
        err("framing", i, "an eye needs framing.height_m (above the ground) or motion.alt_m (above sea level), one of them");
        return;
      }
      const ground = ctx.ground(m.at[0], m.at[1]);
      if (ground === null && height !== void 0) warn("framing", i, "the ground under the eye is not known and taken as 0 m");
      const alt = m.alt_m ?? round1((ground ?? 0) + height);
      const above = alt - (ground ?? 0);
      if (!(above > 0)) {
        err("framing", i, `the eye is not above the ground (${Math.round(alt)} m, ground ${Math.round(ground ?? 0)} m)`);
        return;
      }
      if (m.speed_mps !== void 0 && !(m.speed_mps > 0)) {
        err("motion", i, "speed_mps must be positive");
        return;
      }
      const to = { lng: m.at[0], lat: m.at[1], alt, bearing: m.bearing_deg, pitch: pitch2 };
      const rise = m.rise_m ?? 0;
      const from2 = eyeBefore ?? to;
      const moves = eyeBefore !== null && JSON.stringify(eyeBefore) !== JSON.stringify(to);
      const length = distanceTo([from2.lng, from2.lat], [to.lng, to.lat]);
      let duration2 = beat.timing?.duration_s;
      if (moves) {
        const planned = eyeDuration(from2, to, rise, m.speed_mps ?? EYE_LIMITS.speed_mps, pace);
        if (duration2 !== void 0 && duration2 < planned) warn("timing", i, `duration ${duration2} s is faster than the eye's limits allow (${planned} s); ${planned} s used`);
        duration2 = Math.max(duration2 ?? 0, planned);
      } else {
        if (!(duration2 !== void 0 && duration2 > 0)) {
          err("timing", i, "an eye that does not fly from the one before needs timing.duration_s");
          return;
        }
        duration2 = round1(duration2 / pace);
      }
      let lowest = Infinity;
      for (let k = 0; k <= 20; k++) {
        const u = k / 20;
        const g = ctx.ground(from2.lng + (to.lng - from2.lng) * u, from2.lat + (to.lat - from2.lat) * u) ?? 0;
        lowest = Math.min(lowest, from2.alt + (to.alt - from2.alt) * u + (moves ? rise * 4 * u * (1 - u) : 0) - g);
      }
      if (lowest < 1) warn("motion", i, `the eye's way comes within ${lowest.toFixed(1)} m of the ground`);
      shots.push({ type: "eye", subject: beat.subject, intent: beat.purpose, from: from2, to, ...moves && rise ? { rise_m: rise } : {}, duration_s: duration2, easing: moves ? "easeInOut" : "linear" });
      const c = cameraAtEye(to, ground ?? 0);
      reports.push({
        beat: i,
        motion: "eye",
        look_at: [+c.lng.toFixed(6), +c.lat.toFixed(6)],
        bearing: Math.round(to.bearing),
        pitch: round1(pitch2),
        range_m: Math.round(c.distance),
        height_m: round1(above),
        camera_at: [to.lng, to.lat],
        camera_over_sea: ctx.isSea(to.lng, to.lat),
        sea_share: 0,
        fill: null,
        duration_s: duration2,
        ...moves ? { length_m: Math.round(length), min_clearance_m: round1(lowest) } : {}
      });
      eye = to;
      return;
    }
    if (m.type === "follow") {
      prev = null;
      const line = plan.lines?.[m.line];
      if (!line) {
        err("motion", i, `unknown line "${m.line}" (the plan names ${Object.keys(plan.lines ?? {}).join(", ") || "none"})`);
        return;
      }
      if (line.path.some((p2) => p2.length === 3) && !line.path.every((p2) => p2.length === 3)) {
        err("motion", i, `line "${m.line}": heights on some of its points only (all of a line's points carry a height, or none do)`);
        return;
      }
      if (line.path.length < 2 || distanceTo(line.path[0], line.path[1]) < 0.5) {
        err("motion", i, `line "${m.line}" needs at least two points apart`);
        return;
      }
      const h = beat.framing?.height_m;
      if (!(h !== void 0 && h > 0)) {
        err("framing", i, "a follow needs framing.height_m");
        return;
      }
      const pitch2 = beat.framing?.pitch_deg ?? plan.defaults?.pitch_deg ?? DEFAULT_PITCH_DEG;
      if (!(pitch2 > 0 && pitch2 < 85)) {
        err("framing", i, "a follow needs framing.pitch_deg between 0 and 85");
        return;
      }
      if (m.speed_mps !== void 0 && !(m.speed_mps > 0)) {
        err("motion", i, "speed_mps must be positive");
        return;
      }
      if (m.smooth_m !== void 0 && !(m.smooth_m > 0)) {
        err("motion", i, "smooth_m must be positive");
        return;
      }
      if (m.stops) {
        const seconds2 = beat.timing?.duration_s;
        if (!(seconds2 !== void 0 && seconds2 > 3)) {
          err("timing", i, "a follow with stops needs timing.duration_s, more than 3 seconds");
          return;
        }
        if (line.path.some((p2) => p2.length === 3)) {
          err("motion", i, `line "${m.line}": a follow with stops takes its heights from the ground, not from the line`);
          return;
        }
        const unused = ["speed_mps", "framing_at", "landmarks", "swing_s", "smooth_m"].filter((k2) => m[k2] !== void 0);
        if (unused.length) warn("motion", i, `not used by a follow with stops: ${unused.join(", ")}`);
        if (beat.timing?.pace !== void 0) warn("timing", i, "a follow with stops takes its duration_s; pace is not used");
        const stops = [];
        for (const q of m.stops) {
          const s = plan.subjects[q.subject];
          if (!s) {
            err("subject", i, `stops: unknown subject "${q.subject}"`);
            return;
          }
          if (!(q.hold_s > 0) || !(q.height_m > 0) || !((q.radius_m ?? 1) > 0)) {
            err("motion", i, `stops: ${q.subject} needs a positive hold_s and height_m (and radius_m, when given)`);
            return;
          }
          if (q.pass !== void 0 && !["sea", "land", "left", "right"].includes(q.pass)) {
            err("motion", i, `stops: ${q.subject}: pass is sea, land, left or right`);
            return;
          }
          if (q.gaze !== void 0 && q.gaze !== "stop" && q.gaze !== "ahead") {
            err("motion", i, `stops: ${q.subject}: gaze is stop or ahead`);
            return;
          }
          const at2 = lookOf(s), st = s.structure ? standing(q.subject, i) : void 0;
          if (s.structure && !st) return;
          stops.push({ name: q.subject, at: [at2.lng, at2.lat], height: q.height_m, hold: q.hold_s, priority: q.priority ?? 0, ...q.pass ? { pass: q.pass } : {}, ...q.gaze === "ahead" ? { ahead: true } : {}, ...q.radius_m !== void 0 ? { radius: q.radius_m } : {}, ...st ? { alt: (st.foot + st.top) / 2 } : {} });
        }
        const f2 = timedFollow({ line: line.path, seconds: seconds2, height: h, pitch: pitch2, stops, ground: ctx.ground, isSea: ctx.isSea });
        if (f2.dropped.length) warn("timing", i, `${seconds2} s do not hold every stop: dropped ${f2.dropped.join(", ")}`);
        if (f2.flow > MAX_FLOW) warn("timing", i, `${Math.round(f2.length / 1e3)} km in ${seconds2} s goes by at ${f2.flow.toFixed(1)} heights per second (comfortable: ${MAX_FLOW} at most)`);
        for (const name of f2.wrongSide) warn("motion", i, `${name}: the camera is not over the ${m.stops.find((q) => q.subject === name).pass} all the while it is held`);
        for (const name of f2.hidden) warn("framing", i, `${name}: the ground hides it for part of the time it is held`);
        if (f2.unknownGround) warn("motion", i, `the ground is unknown under ${f2.unknownGround} of ${f2.eyes.length} poses; the height of the one before is used`);
        shots.push({ type: "poses", subject: beat.subject, intent: beat.purpose, step_s: f2.step_s, eyes: f2.eyes });
        const e = f2.eyes[f2.eyes.length - 1], end2 = { lng: e[0], lat: e[1], alt: e[2], bearing: e[3], pitch: e[4] };
        const c = cameraAtEye(end2, ctx.ground(e[0], e[1]) ?? 0);
        reports.push({
          beat: i,
          motion: "follow",
          look_at: [+c.lng.toFixed(6), +c.lat.toFixed(6)],
          bearing: Math.round(end2.bearing),
          pitch: round1(end2.pitch),
          range_m: Math.round(c.distance),
          height_m: h,
          camera_at: [+e[0].toFixed(5), +e[1].toFixed(5)],
          camera_over_sea: ctx.isSea(e[0], e[1]),
          sea_share: 0,
          fill: null,
          duration_s: seconds2,
          length_m: Math.round(f2.length),
          min_clearance_m: Math.round(f2.minClearance),
          stops: f2.stops,
          top_m: Math.round(f2.top)
        });
        eye = end2;
        return;
      }
      if (beat.timing?.duration_s !== void 0) warn("timing", i, "a follow's seconds come from its speed; duration_s is not used (pace, speed_mps)");
      const along = [0];
      for (let k2 = 1; k2 < line.path.length; k2++) along.push(along[k2 - 1] + geodesicM(line.path[k2 - 1], line.path[k2]));
      const given = /* @__PURE__ */ new Map();
      for (const q of m.framing_at ?? []) {
        if (!(Number.isInteger(q.point) && q.point >= 1 && q.point <= line.path.length)) {
          err("framing", i, `framing_at: line "${m.line}" has points 1 to ${line.path.length}, not ${q.point}`);
          return;
        }
        if (given.has(q.point)) {
          err("framing", i, `framing_at: point ${q.point} is given twice`);
          return;
        }
        if (!((q.height_m ?? h) > 0) || !((q.pitch_deg ?? pitch2) > 0 && (q.pitch_deg ?? pitch2) < 85)) {
          err("framing", i, `framing_at: point ${q.point} needs a positive height_m and a pitch_deg between 0 and 85`);
          return;
        }
        given.set(q.point, q);
      }
      const keys = [.../* @__PURE__ */ new Set([1, ...given.keys(), line.path.length])].sort((x, y) => x - y).map((point) => ({ point, a: along[point - 1], h: given.get(point)?.height_m ?? h, p: given.get(point)?.pitch_deg ?? pitch2 }));
      const varies = keys.some((k2) => k2.h !== keys[0].h || k2.p !== keys[0].p);
      const f = followPath(line.path, keys, ctx, m.smooth_m);
      if (f.error) {
        err("framing", i, f.error);
        return;
      }
      const first = keys[0], last = keys[keys.length - 1];
      const lead = first.h * Math.tan(first.p * DEG5), leadEnd = last.h * Math.tan(last.p * DEG5);
      const cap = m.speed_mps !== void 0 ? m.speed_mps * pace : Infinity;
      const step = f.length / (f.camera.length - 1), k50 = Math.max(1, Math.round(50 / step));
      const bend = f.camera.map((c, n) => n < k50 || n + k50 >= f.camera.length ? 0 : Math.abs(f.camera[n - k50] - 2 * c + f.camera[n + k50]) / (k50 * step) ** 2);
      const upDown = pace2(FOLLOW_VERTICAL_ACCEL);
      const speeds = f.clearance.map((c, n) => Math.max(5, Math.round(Math.min(cap, flowLimit * c, bend[n] > 0 ? Math.sqrt(upDown / bend[n]) : Infinity))));
      const pois = [];
      let reach;
      for (const lm of m.landmarks ?? []) {
        const s = plan.subjects[lm.subject];
        if (!s) {
          err("subject", i, `landmarks: unknown subject "${lm.subject}"`);
          return;
        }
        const near2 = lm.near_m ?? 300, far = lm.far_m ?? 700;
        if (!(far > near2 && near2 >= 0)) {
          err("motion", i, `landmarks: far_m must be larger than near_m (${lm.subject})`);
          return;
        }
        if (!reach && (lm.near_m !== void 0 || lm.far_m !== void 0)) reach = { near: near2, far };
        const where = lookOf(s), foot = ctx.ground(where.lng, where.lat) ?? 0;
        let alt = foot;
        if (s.structure) {
          const st = standing(lm.subject, i);
          if (!st) return;
          alt = st.foot + (lm.height_share ?? 0.5) * (st.top - st.foot);
        }
        pois.push([where.lng, where.lat, +alt.toFixed(1)]);
      }
      let cruise = 0;
      for (const v of speeds) if (v > cruise) cruise = v;
      shots.push({
        type: "track",
        subject: beat.subject,
        intent: beat.purpose,
        path: f.at.map((p2, k2) => [p2[0], p2[1], +(f.camera[k2] - first.h).toFixed(3)]),
        speeds_mps: speeds,
        offset_m: 0,
        alt_m: Math.round(first.h * 10) / 10,
        lead_m: Math.round(lead),
        ...pois.length ? { pois, ...reach ? { pois_near_m: reach.near, pois_far_m: reach.far } : {}, ...m.swing_s !== void 0 ? { pois_smooth_s: m.swing_s } : {} } : {},
        ...varies ? { leads_m: f.leads.map((v) => +v.toFixed(2)), drops_m: f.drops.map((v) => +v.toFixed(2)) } : { level_gaze: true },
        motion: { cruise_mps: cruise, lateral_accel_mps2: pace2(TRACK_LIMITS.follow.lateralAccel), accel_mps2: pace2(TRACK_LIMITS.follow.accel), heading_dps: round1(TRACK_LIMITS.follow.headingRate * pace), gaze_dps: round1(TRACK_LIMITS.follow.gazeRate * pace), round_m: 0, time_scale: 1 }
      });
      const end = f.at[f.at.length - 1];
      const k = Math.max(0, Math.min(f.at.length - 1, Math.round((f.length - leadEnd) / f.length * (f.at.length - 1))));
      let minClearance = Infinity;
      for (let q = 0; q <= k; q++) if (f.clearance[q] < minClearance) minClearance = f.clearance[q];
      const bearing = bearingTo(f.at[k], end);
      reports.push({
        beat: i,
        motion: "follow",
        look_at: end,
        bearing: Math.round(bearing),
        pitch: round1(last.p),
        range_m: Math.round(last.h / Math.cos(last.p * DEG5)),
        height_m: last.h,
        ...varies ? { framed: keys.map((q) => ({ point: q.point, height_m: q.h, pitch_deg: q.p, lead_m: Math.round(q.h * Math.tan(q.p * DEG5)) })) } : {},
        camera_at: [+f.at[k][0].toFixed(5), +f.at[k][1].toFixed(5)],
        camera_over_sea: ctx.isSea(f.at[k][0], f.at[k][1]),
        sea_share: +sightOf({ lng: end[0], lat: end[1] }, bearing, leadEnd, ctx).seaShare.toFixed(2),
        fill: null,
        duration_s: null,
        length_m: Math.round(f.length - lead),
        min_clearance_m: Math.round(minClearance)
      });
      eye = { lng: f.at[k][0], lat: f.at[k][1], alt: f.camera[k], bearing, pitch: last.p };
      return;
    }
    if (m.type === "travel") {
      const clearance2 = m.clearance_m ?? plan.defaults?.clearance_m ?? DEFAULT_CLEARANCE_M;
      const a = frameOf(i - 1), b = frameOf(i + 1);
      if (!a || !b) {
        err("motion", i, "a travel joins an orbit before it to an orbit after it (E046)");
        prev = null;
        return;
      }
      const L = a.r1, hA = a.h;
      const S = [a.look.lng, a.look.lat], O = [b.look.lng, b.look.lat];
      const W = toward(S, a.end + 180, L);
      const Le = b.r0;
      const Qj = toward(O, b.start + 180, Le), Qa = toward(O, b.start + 180, Le + ARRIVAL_LEG_M);
      const pts = [{ at: W, cam: a.centreZ + hA, flow: flowLimit, name: "start" }, { at: S, cam: a.centreZ + hA, flow: flowLimit, name: plan.beats[i - 1].subject }];
      const used = /* @__PURE__ */ new Map();
      for (const v of m.via) {
        const pl = placeAt(v.place);
        if (!pl) {
          err("motion", i, `unknown place "${v.place}" (the plan names ${Object.keys(plan.places ?? {}).join(", ") || "none"})`);
          continue;
        }
        const flow = v.max_ground_flow !== void 0 ? v.max_ground_flow * pace : flowLimit;
        let height = v.height_m ?? null;
        if (v.of !== void 0 || v.height_share !== void 0) {
          if (v.of === void 0 || v.height_share === void 0) err("motion", i, `place "${v.place}": of and height_share go together`);
          else {
            const s = standing(v.of, i);
            if (s) {
              height = Math.round(s.foot + v.height_share * (s.top - s.foot));
              used.set(s.name, s);
            }
          }
        }
        if (v.round) {
          const entry = bearingTo(pl.at, pts[pts.length - 1].at);
          const n = Math.max(1, Math.floor(Math.abs(v.round.sweep_deg) / ROUND_STEP_DEG));
          for (let k = 0; k <= n; k++) {
            const ang = entry + v.round.sweep_deg * k / n;
            pts.push({ at: toward(pl.at, ang, v.round.radius_m), cam: height, flow, name: `${v.place} ${Math.round((ang % 360 + 360) % 360)}` });
          }
        } else pts.push({ at: pl.at, cam: height, flow, name: v.place });
      }
      const Qp = toward(O, b.start + 180, Le + 1);
      const lastAt = pts[pts.length - 1].at;
      const lastOut = distanceTo(O, lastAt);
      if (lastOut > Le + ARRIVAL_LEG_M + 100) pts.push({ at: Qa, cam: null, flow: flowLimit, name: "arrival" });
      else if (lastOut < Le + 50) warn("motion", i, `the last place (${pts[pts.length - 1].name}) is within ${Math.round(Le + 50)} m of ${plan.beats[i + 1].subject}, inside the orbit's stand-off: the route turns back to the joint`);
      pts.push(
        { at: Qp, cam: b.centreZ + b.h, flow: flowLimit, name: "joint" },
        { at: Qj, cam: b.centreZ + b.h, flow: flowLimit, name: "joint" },
        { at: O, cam: b.centreZ + b.h, flow: flowLimit, name: plan.beats[i + 1].subject }
      );
      const cams = pts.map((p2, k) => p2.cam ?? Math.round(Math.max(highestGround(pts[Math.max(0, k - 1)].at, p2.at, ctx), highestGround(p2.at, pts[Math.min(pts.length - 1, k + 1)].at, ctx)) + clearance2));
      const groundAt = pts.map((p2) => ctx.ground(p2.at[0], p2.at[1]) ?? 0);
      const path = pts.map((p2, k) => [p2.at[0], p2.at[1], round1(cams[k] - hA)]);
      path[1][2] = round1(a.centreZ);
      path[path.length - 1][2] = round1(b.centreZ);
      const speeds = pts.map((p2, k) => Math.max(5, Math.round(p2.flow * Math.max(30, cams[k] - groundAt[k]))));
      const clears = pts.map((_, k) => cams[k] - groundAt[k]);
      const camPoints = clears.slice(0, -1);
      const minClear = Math.min(...camPoints);
      if (minClear < clearance2 / 2) warn("motion", i, `the camera passes ${Math.round(minClear)} m over the ground at ${pts[camPoints.indexOf(minClear)].name} (DEM ground; structures are not in it)`);
      const destination = plan.beats[i + 1].subject;
      const onTheWay = m.look_on_the_way ?? [];
      const names = plan.subjects[destination]?.structure && !onTheWay.includes(destination) ? [...onTheWay, destination] : onTheWay;
      const pois = names.map((name) => {
        const pl = placeAt(name);
        if (pl) return [pl.at[0], pl.at[1], pl.alt_m ?? ctx.ground(pl.at[0], pl.at[1]) ?? 0];
        const subject2 = plan.subjects[name];
        if (subject2?.structure) {
          const s = standing(name, i);
          if (!s) return null;
          used.set(name, s);
          const h = s.top - s.foot;
          return [s.look.lng, s.look.lat, round1(s.foot + h / 2), Math.round(STRUCTURE_NEAR * h), Math.round(STRUCTURE_FAR * h)];
        }
        if (subject2) {
          const l = lookOf(subject2);
          return [l.lng, l.lat, ctx.ground(l.lng, l.lat) ?? 0];
        }
        err("motion", i, `look_on_the_way: unknown place or subject "${name}"`);
        return null;
      }).filter((p2) => p2 !== null);
      let length = 0;
      for (let k = 1; k < pts.length; k++) length += distanceTo(pts[k - 1].at, pts[k].at);
      shots.push({
        type: "track",
        subject: beat.subject,
        intent: beat.purpose,
        path,
        speeds_mps: speeds,
        offset_m: 0,
        alt_m: hA,
        lead_m: L,
        ...Le !== L ? { lead_end_m: Le } : {},
        ...pois.length ? { pois, pois_near_m: 300, pois_far_m: 600 } : {},
        motion: { cruise_mps: Math.max(...speeds), lateral_accel_mps2: pace2(TRACK_LIMITS.travel.lateralAccel), accel_mps2: pace2(TRACK_LIMITS.travel.accel), heading_dps: round1(TRACK_LIMITS.travel.headingRate * pace), round_m: 150, time_scale: 1 }
      });
      const sight = sightOf(b.look, b.start, Le, ctx);
      reports.push({
        beat: i,
        motion: "travel",
        look_at: O,
        bearing: Math.round(b.start),
        pitch: round1(Math.atan2(Le, b.h) / DEG5),
        range_m: Math.round(Math.hypot(Le, b.h)),
        height_m: b.h,
        camera_at: [+Qj[0].toFixed(5), +Qj[1].toFixed(5)],
        camera_over_sea: sight.overSea,
        sea_share: +sight.seaShare.toFixed(2),
        fill: null,
        duration_s: null,
        length_m: Math.round(length),
        min_clearance_m: Math.round(minClear),
        ...used.size ? { structures: [...used.values()].map((u) => ({ name: u.name, foot_m: Math.round(u.foot), top_m: Math.round(u.top) })) } : {}
      });
      prev = null;
      return;
    }
    const subject = plan.subjects[beat.subject];
    if (!subject) {
      err("subject", i, `unknown subject "${beat.subject}" (the plan names ${Object.keys(plan.subjects).join(", ") || "none"})`);
      return;
    }
    if (subject.footprint.length < 3) {
      err("subject", i, `subject "${beat.subject}" needs a footprint of at least 3 points`);
      return;
    }
    if (m.type === "orbit") {
      const f = frameOf(i);
      if (!f) {
        if (!diagnostics.some((d) => d.beat === i)) err("framing", i, "the orbit could not be placed");
        return;
      }
      const sweep = f.sweep;
      const n = Math.max(1, Math.ceil(Math.abs(sweep) / ORBIT_STEP_DEG));
      const S = [f.look.lng, f.look.lat];
      const path = Array.from({ length: n + 1 }, (_, k) => [...toward(S, f.start + 180 + sweep * k / n, f.r0 + (f.r1 - f.r0) * k / n), round1(f.centreZ)]);
      let length = 0;
      for (let k = 1; k < path.length; k++) length += distanceTo([path[k - 1][0], path[k - 1][1]], [path[k][0], path[k][1]]);
      const cruise = Math.max(5, Math.round(bearingRate * pace * DEG5 * Math.max(f.r0, f.r1)));
      const pitchEnd = Math.atan2(f.r1, f.h) / DEG5, pitchStart = Math.atan2(f.r0, f.h) / DEG5;
      shots.push({
        type: "track",
        subject: beat.subject,
        intent: beat.purpose,
        path,
        offset_m: 0,
        alt_m: f.h,
        lead_m: 0,
        look_at: { ...f.look, alt: round1(f.centreZ) },
        max_pitch_deg: Math.min(89, Math.ceil(Math.max(pitchStart, pitchEnd) + 4)),
        motion: { cruise_mps: cruise, lateral_accel_mps2: pace2(TRACK_LIMITS.orbit.lateralAccel), accel_mps2: pace2(TRACK_LIMITS.orbit.accel), heading_dps: round1(bearingRate * pace * 1.5), round_m: 0, time_scale: 1 }
      });
      const sight = sightOf(f.look, f.end, f.r1, ctx);
      reports.push({
        beat: i,
        motion: "orbit",
        look_at: S,
        bearing: Math.round(f.end),
        pitch: round1(pitchEnd),
        range_m: Math.round(Math.hypot(f.r1, f.h)),
        height_m: f.h,
        camera_at: [+sight.cameraAt[0].toFixed(5), +sight.cameraAt[1].toFixed(5)],
        camera_over_sea: sight.overSea,
        sea_share: +sight.seaShare.toFixed(2),
        fill: beat.framing?.fill ?? null,
        duration_s: null,
        length_m: Math.round(length),
        sweep_deg: Math.round(sweep)
      });
      prev = { subject: beat.subject, look: f.look, bearing: f.end, pitch: pitchEnd, distance: Math.hypot(f.r1, f.h), r: f.r1, h: f.h };
      return;
    }
    if (m.type === "crane") {
      const h1 = beat.framing?.height_m;
      if (!prev || prev.subject !== beat.subject) {
        err("motion", i, "a crane continues the beat before it on the same subject (E046)");
        return;
      }
      if (!(h1 !== void 0 && h1 > 0)) {
        err("framing", i, "a crane needs framing.height_m");
        return;
      }
      const planned = Math.ceil(EASE_IN_OUT_PEAK * Math.abs(Math.log(h1 / prev.h)) / flowLimit * 10) / 10;
      let duration2 = beat.timing?.duration_s;
      if (duration2 !== void 0 && duration2 < planned) warn("timing", i, `duration ${duration2} s is faster than the ground-flow limit allows (${planned} s); ${planned} s used`);
      duration2 = Math.max(duration2 ?? 0, planned);
      shots.push({ type: "crane", subject: beat.subject, intent: beat.purpose, look_at: prev.look, to: { alt_m: h1 }, duration_s: duration2, easing: "easeInOut" });
      const pitch2 = Math.atan2(prev.r, h1) / DEG5;
      const sight = sightOf(prev.look, prev.bearing, prev.r, ctx);
      reports.push({
        beat: i,
        motion: "crane",
        look_at: [prev.look.lng, prev.look.lat],
        bearing: Math.round(prev.bearing),
        pitch: round1(pitch2),
        range_m: Math.round(Math.hypot(prev.r, h1)),
        height_m: h1,
        camera_at: [+sight.cameraAt[0].toFixed(5), +sight.cameraAt[1].toFixed(5)],
        camera_over_sea: sight.overSea,
        sea_share: +sight.seaShare.toFixed(2),
        fill: null,
        duration_s: duration2
      });
      prev = { ...prev, pitch: pitch2, distance: Math.hypot(prev.r, h1), h: h1 };
      return;
    }
    if (m.type === "hold" && beat.framing?.fill === void 0 && prev && prev.subject === beat.subject) {
      if (!(beat.timing?.duration_s !== void 0 && beat.timing.duration_s > 0)) {
        err("timing", i, "a hold needs timing.duration_s");
        return;
      }
      const duration2 = round1(beat.timing.duration_s / pace);
      const range2 = Math.round(prev.distance * 10) / 10;
      shots.push({ type: "hold", subject: beat.subject, intent: beat.purpose, look_at: prev.look, camera: { bearing: +prev.bearing.toFixed(2), pitch: +prev.pitch.toFixed(2), range_m: range2 }, duration_s: duration2, easing: "linear" });
      const sight = sightOf(prev.look, prev.bearing, prev.r, ctx);
      reports.push({
        beat: i,
        motion: "hold",
        look_at: [prev.look.lng, prev.look.lat],
        bearing: Math.round(prev.bearing),
        pitch: round1(prev.pitch),
        range_m: Math.round(range2),
        height_m: Math.round(prev.h),
        camera_at: [+sight.cameraAt[0].toFixed(5), +sight.cameraAt[1].toFixed(5)],
        camera_over_sea: sight.overSea,
        sea_share: +sight.seaShare.toFixed(2),
        fill: null,
        duration_s: duration2
      });
      return;
    }
    const fill = beat.framing?.fill;
    if (!(fill !== void 0 && fill > 0)) {
      err("framing", i, "fill must be positive");
      return;
    }
    const ring = densify(subject.footprint);
    const look = lookOf(subject);
    const centreZ = ctx.ground(look.lng, look.lat) ?? 0;
    let pitch = beat.framing?.pitch_deg ?? plan.defaults?.pitch_deg ?? DEFAULT_PITCH_DEG;
    const from = beat.framing?.from ?? plan.defaults?.from ?? "sea";
    let p;
    if (m.type === "dolly") {
      if (!prev || prev.subject !== beat.subject) {
        err("motion", i, "a dolly continues the beat before it on the same subject (v0)");
        return;
      }
      pitch = prev.pitch;
      p = place(look, centreZ, prev.bearing, pitch, ring, fill, ctx);
    } else {
      const sideKey = `${beat.subject} ${JSON.stringify(from)}`;
      const known = bearings.get(sideKey);
      if (known !== void 0) p = place(look, centreZ, known, pitch, ring, fill, ctx);
      else if (from === "sea") p = seaBearing(look, centreZ, pitch, ring, fill, ctx);
      else p = place(look, centreZ, from.bearing_deg, pitch, ring, fill, ctx);
      if (!p) {
        err("framing", i, `no bearing puts the camera over the sea at fill ${fill} and pitch ${pitch} (try a larger fill or another side)`);
        return;
      }
      bearings.set(sideKey, p.bearing);
    }
    if (!p.overSea && from === "sea") warn("framing", i, `the camera ends over land (${p.cameraAt[0].toFixed(5)}, ${p.cameraAt[1].toFixed(5)}), not the sea`);
    const range = Math.round(p.distance);
    let duration = beat.timing?.duration_s;
    if (m.type === "dolly") {
      const planned = dollyDuration(prev.distance, range, flowLimit, pitch);
      if (duration !== void 0 && duration < planned) warn("timing", i, `duration ${duration} s is faster than the ground-flow limit allows (${planned} s); ${planned} s used`);
      duration = Math.max(duration ?? 0, planned);
      if (duration === 0) {
        warn("motion", i, "the dolly does not move (same framing as the beat before); dropped");
        return;
      }
      shots.push({ type: "dolly", subject: beat.subject, intent: beat.purpose, look_at: look, to: { range_m: range }, duration_s: duration, easing: "easeInOut" });
    } else {
      if (!(duration !== void 0 && duration > 0)) {
        err("timing", i, "a hold needs timing.duration_s");
        return;
      }
      shots.push({ type: "hold", subject: beat.subject, intent: beat.purpose, look_at: look, camera: { bearing: p.bearing, pitch, range_m: range }, duration_s: duration = round1(duration / pace), easing: "linear" });
    }
    reports.push({
      beat: i,
      motion: m.type,
      look_at: [look.lng, look.lat],
      bearing: p.bearing,
      pitch,
      range_m: range,
      height_m: Math.round(range * Math.cos(pitch * DEG5)),
      camera_at: [+p.cameraAt[0].toFixed(5), +p.cameraAt[1].toFixed(5)],
      camera_over_sea: p.overSea,
      sea_share: +p.seaShare.toFixed(2),
      fill,
      duration_s: duration
    });
    prev = { subject: beat.subject, look, bearing: p.bearing, pitch, distance: range, r: range * Math.sin(pitch * DEG5), h: range * Math.cos(pitch * DEG5) };
  });
  reports.forEach((r, k) => {
    const j = plan.beats[r.beat]?.timing?.join_s;
    if (j === void 0 || !shots[k]) return;
    if (!(j > 0)) {
      err("timing", r.beat, "join_s must be positive");
      return;
    }
    if (r.beat === 0) warn("timing", r.beat, "join_s joins a beat to the one before; the first beat has none");
    shots[k].join_s = j;
  });
  if (!diagnostics.some((d) => d.severity === "error")) reports.forEach((r, k) => {
    if (r.motion !== "travel" || k === 0 || !shots[k] || plan.beats[r.beat]?.timing?.join_s !== void 0) return;
    const pair = parseShotScript(JSON.parse(JSON.stringify({ shots: [shots[k - 1], shots[k]] }))).shots;
    const { segments } = buildTimeline(pair, cameraOfMapView({ lng: 0, lat: 0, zoom: 14, bearing: 0, pitch: 60 }, ctx.height), ctx.height, ctx.ground);
    const a = segments[0].at(1), b = segments[1].at(0), [p, q] = [a, b].map((c) => {
      const out = c.distance * Math.sin(c.pitch * DEG5);
      return { at: toward([c.lng, c.lat], c.bearing + 180, out), up: (c.elevation ?? 0) + c.distance * Math.cos(c.pitch * DEG5) };
    });
    const pitch = Math.abs(b.pitch - a.pitch), bearing = Math.abs(((b.bearing - a.bearing) % 360 + 540) % 360 - 180);
    if (Math.max(pitch, bearing) <= CUT_TURN_DEG && Math.hypot(distanceTo(p.at, q.at), q.up - p.up) <= CUT_JUMP_M) return;
    shots[k].join_s = Math.ceil(10 * Math.max(MIN_JOIN_S, 1.5 * pitch / JOIN_PITCH_DPS, 1.5 * bearing / bearingRate)) / 10;
  });
  plan.beats.forEach((beat, i) => {
    if (typeof beat.caption !== "string" || beat.caption === "") return;
    for (let k = beatStarts[i] ?? 0; k < (beatStarts[i + 1] ?? shots.length); k++) shots[k].caption = beat.caption;
  });
  return { shots, reports, diagnostics };
}
function shotScriptOf(plan, result, source) {
  return {
    _note: `Compiled from the director plan ${source} (E044, director-plan.ts of michiyuki): edit the plan, not this file. ${plan.intent ?? ""}`.trim(),
    _plan: source,
    shots: result.shots
  };
}
function zoomOfRange(range, heightPx, lat) {
  return zoomForDistance(range, heightPx, lat);
}

// src/plan-revise.ts
var REVISION_WORDS = ["lower", "higher", "slower", "faster", "closer", "farther", "other-side"];
var HEIGHT_STEP = 3 / 4;
var PACE_STEP = 3 / 4;
var FILL_STEP = 1.3;
var PITCH_STEP_DEG = 5;
var FLATTEST_PITCH_DEG = 83;
var STEEPEST_PITCH_DEG = 30;
var round2 = (x) => Math.round(x * 100) / 100;
function parseRevisions(text) {
  return text.split(/[;,]/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const [where, word, ...rest] = s.split(/\s+/);
    const beat = where === "all" ? "all" : Number(where);
    if (rest.length || beat !== "all" && !(Number.isInteger(beat) && beat >= 1) || !REVISION_WORDS.includes(word ?? ""))
      throw new Error(`"${s}": a revision is "<beat number or all> <${REVISION_WORDS.join("|")}>"`);
    return { beat, word };
  });
}
var alone = (b) => b.motion.type === "travel" || b.motion.type === "follow" || b.motion.type === "eye";
function runHead(beats, i) {
  while (i > 0 && !alone(beats[i]) && !alone(beats[i - 1]) && beats[i - 1].subject === beats[i].subject) i--;
  return i;
}
function revisePlan(plan, revisions, reports) {
  const out = structuredClone(plan);
  const changes = [], refused = [];
  const reportOf = (i) => reports.find((r) => r.beat === i);
  const set = (i, object, field, key, to) => {
    const o = object;
    const from = o[key];
    if (JSON.stringify(from) === JSON.stringify(to)) return;
    o[key] = to;
    changes.push({ beat: i + 1, field, from: from ?? null, to });
  };
  for (const { beat, word } of revisions) {
    const wanted = beat === "all" ? out.beats.map((_, i) => i) : [beat - 1];
    const done = /* @__PURE__ */ new Set();
    for (const i of wanted) {
      const b = out.beats[i];
      if (!b) {
        refused.push(`${beat} ${word}: the plan has ${out.beats.length} beats`);
        continue;
      }
      const refuse = (why) => {
        if (beat !== "all") refused.push(`${beat} ${word}: ${why}`);
      };
      const down = word === "lower";
      if (word === "slower" || word === "faster") {
        const timing = b.timing ??= {};
        set(i, timing, "timing.pace", "pace", round2((timing.pace ?? 1) * (word === "slower" ? PACE_STEP : 1 / PACE_STEP)));
        continue;
      }
      if (b.motion.type === "follow" && word !== "lower" && word !== "higher") {
        refuse("a follow flies its line; only its height and pace are revised");
        continue;
      }
      if (b.motion.type === "eye") {
        if (word !== "lower" && word !== "higher" || b.framing?.height_m === void 0) {
          refuse("an eye is revised in its pace, and in its height when the framing gives it");
          continue;
        }
      }
      if (b.motion.type === "follow") {
        const k = word === "lower" ? HEIGHT_STEP : 1 / HEIGHT_STEP;
        b.motion.framing_at?.forEach((v, n) => {
          if (v.height_m !== void 0) set(i, v, `motion.framing_at[${n}].height_m`, "height_m", Math.round(v.height_m * k));
        });
      }
      if (b.motion.type === "travel") {
        if (word !== "lower" && word !== "higher") {
          refuse("a travel has no framing; revise the beats at its ends");
          continue;
        }
        const k = down ? HEIGHT_STEP : 1 / HEIGHT_STEP;
        set(i, b.motion, "motion.clearance_m", "clearance_m", Math.round((b.motion.clearance_m ?? out.defaults?.clearance_m ?? DEFAULT_CLEARANCE_M) * k));
        b.motion.via.forEach((v, n) => {
          if (v.height_m !== void 0) set(i, v, `motion.via[${n}].height_m`, "height_m", Math.round(v.height_m * k));
          if (v.height_share !== void 0) set(i, v, `motion.via[${n}].height_share`, "height_share", round2(v.height_share * k));
        });
        continue;
      }
      const head = runHead(out.beats, i);
      const own = b.framing ?? {};
      let t = i;
      if (word === "other-side") t = head;
      else if (word === "closer" || word === "farther") t = own.fill !== void 0 ? i : head;
      else if (own.height_m === void 0) t = head;
      if (done.has(t)) continue;
      done.add(t);
      const target = out.beats[t];
      if (target.motion.type === "travel") {
        refuse("the beat has nothing of its own to change");
        continue;
      }
      const framing = target.framing ??= {};
      const report = reportOf(t);
      if (word === "closer" || word === "farther") {
        if (framing.fill === void 0) {
          refuse(`beat ${t + 1} has no fill`);
          continue;
        }
        set(t, framing, "framing.fill", "fill", round2(framing.fill * (word === "closer" ? FILL_STEP : 1 / FILL_STEP)));
      } else if (word === "other-side") {
        if (!report) {
          refuse(`beat ${t + 1} did not compile`);
          continue;
        }
        const start = report.bearing - (report.sweep_deg ?? 0);
        set(t, framing, "framing.from", "from", { bearing_deg: (Math.round(start + 180) % 360 + 360) % 360 });
      } else if (framing.height_m !== void 0 || target.motion.type === "crane") {
        const h = framing.height_m ?? report?.height_m;
        if (h === void 0) {
          refuse(`beat ${t + 1} did not compile`);
          continue;
        }
        set(t, framing, "framing.height_m", "height_m", Math.round(h * (down ? HEIGHT_STEP : 1 / HEIGHT_STEP)));
      } else {
        const pitch = framing.pitch_deg ?? out.defaults?.pitch_deg ?? DEFAULT_PITCH_DEG;
        const to = Math.min(FLATTEST_PITCH_DEG, Math.max(STEEPEST_PITCH_DEG, pitch + (down ? PITCH_STEP_DEG : -PITCH_STEP_DEG)));
        if (to === pitch) {
          refuse(`the pitch is already at its limit (${pitch} degrees)`);
          continue;
        }
        set(t, framing, "framing.pitch_deg", "pitch_deg", to);
      }
    }
  }
  return { plan: out, changes, refused };
}

// src/tour-lint.ts
var GRID_X = 9;
var GRID_Y = 7;
function inverseMercator(X, Y) {
  return [X * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) * 180 / Math.PI];
}
function checkFrame(view, o) {
  const c = cameraModel(view);
  const [camLng, camLat] = inverseMercator(c.mx + c.position[0] / c.K, c.my - c.position[1] / c.K);
  const g = o.ground(camLng, camLat, view.zoom);
  const lookAtSea = (o.isSea ?? (() => false))(view.lng, view.lat);
  const maxDistance = o.maxDistance ?? 2e4;
  const isSea = o.isSea ?? (() => false);
  let seen = 0, land = 0, onData = 0;
  for (let i = 0; i < GRID_X; i++) {
    for (let j = 0; j < GRID_Y; j++) {
      const sx = (i + 0.5) / GRID_X * view.width, sy = (j + 0.5) / GRID_Y * view.height;
      const kx = (sx - view.width / 2) / c.pxPerUnit, ky = -(sy - view.height / 2) / c.pxPerUnit;
      const dir = [c.f[0] + kx * c.right[0] + ky * c.up[0], c.f[1] + kx * c.right[1] + ky * c.up[1], c.f[2] + kx * c.right[2] + ky * c.up[2]];
      if (dir[2] >= 0) continue;
      const s = (view.centreZ - c.position[2]) / dir[2];
      const e = c.position[0] + s * dir[0], n = c.position[1] + s * dir[1];
      if (Math.hypot(e - c.position[0], n - c.position[1]) > maxDistance) continue;
      seen++;
      const [lng, lat] = inverseMercator(c.mx + e / c.K, c.my - n / c.K);
      if (isSea(lng, lat)) continue;
      land++;
      if (o.hasData(lng, lat)) onData++;
    }
  }
  return {
    zoom: view.zoom,
    clearance: g === null ? null : c.position[2] - g,
    altitude: c.position[2],
    lookAtHasData: lookAtSea || o.hasData(view.lng, view.lat),
    lookAtSea,
    dataShare: land === 0 ? 1 : onData / land,
    seaShare: seen === 0 ? 0 : (seen - land) / seen
  };
}
function lintTimeline(timeline, o) {
  const dt = o.dt ?? 0.1;
  const frames = [];
  for (let t = 0; t <= timeline.duration + 1e-9; t += dt) {
    const { camera, index } = sampleTimeline(timeline, t);
    const v = mapViewOf(camera, o.height, void 0, o.fov_deg);
    const view = { lng: v.center[0], lat: v.center[1], zoom: v.zoom, bearing: v.bearing, pitch: v.pitch, width: o.width, height: o.height, centreZ: v.elevation ?? 0, fov_deg: o.fov_deg };
    frames.push({ t: +t.toFixed(3), shot: index, lng: +view.lng.toFixed(5), lat: +view.lat.toFixed(5), ...checkFrame(view, o) });
  }
  return { frames, shots: summarize(frames), diagnostics: diagnose(frames, o) };
}
function summarize(frames) {
  const by = /* @__PURE__ */ new Map();
  for (const f of frames) by.set(f.shot, [...by.get(f.shot) ?? [], f]);
  return [...by.entries()].map(([shot, fs]) => {
    const known = fs.map((f) => f.clearance).filter((x) => x !== null);
    return {
      shot,
      frames: fs.length,
      minClearance: known.length ? Math.min(...known) : null,
      minDataShare: Math.min(...fs.map((f) => f.dataShare)),
      lookAtNoData: fs.filter((f) => !f.lookAtHasData).length,
      lookAtSea: fs.filter((f) => f.lookAtSea).length,
      groundUnknown: fs.filter((f) => f.clearance === null).length
    };
  });
}
function diagnose(frames, o) {
  const min = o.minClearance ?? 15;
  const share = o.minDataShare ?? 0.5;
  const rules = [
    {
      check: "clearance",
      test: (f) => f.clearance === null ? null : f.clearance < 0 ? { severity: "error", value: f.clearance } : f.clearance < min ? { severity: "warning", value: f.clearance } : null,
      worse: Math.min,
      message: (w) => w < 0 ? `camera ${(-w).toFixed(1)} m below the ground` : `camera ${w.toFixed(1)} m above the ground (under ${min} m: the demo lowers the pitch while playing)`
    },
    { check: "ground-unknown", test: (f) => f.clearance === null ? { severity: "warning", value: 0 } : null, worse: Math.min, message: () => "ground under the camera unknown (not safe)" },
    { check: "look-at-no-data", test: (f) => f.lookAtHasData ? null : { severity: "error", value: 0 }, worse: Math.min, message: () => "the camera looks at land without data" },
    { check: "data-share", test: (f) => f.dataShare < share ? { severity: "warning", value: f.dataShare } : null, worse: Math.min, message: (w) => `only ${(w * 100).toFixed(0)} % of the land in the frame has data` }
  ];
  const out = [];
  for (const r of rules) {
    let run = null;
    for (const f of frames) {
      const hit = r.test(f);
      if (hit && run && run.shot === f.shot) {
        run.to = f.t;
        run.worst = r.worse(run.worst, hit.value);
        if (hit.severity === "error") run.severity = "error";
        continue;
      }
      if (run) {
        run.message = r.message(run.worst);
        out.push(run);
        run = null;
      }
      if (hit) run = { severity: hit.severity, check: r.check, shot: f.shot, at: [f.lng, f.lat], from: f.t, to: f.t, worst: hit.value, message: "" };
    }
    if (run) {
      run.message = r.message(run.worst);
      out.push(run);
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

// src/tour.ts
var TourError = class extends Error {
  constructor(diagnostics) {
    super(diagnostics.map((d) => `${d.layer}${d.beat === null ? "" : `, beat ${d.beat + 1}`}: ${d.message}`).join("; "));
    this.diagnostics = diagnostics;
  }
  diagnostics;
};
var isPlan = (input) => typeof input === "object" && input !== null && "beats" in input;
function defaultStart(shots, reports, height) {
  const r = reports[0];
  if (r) return cameraOfMapView({ lng: r.look_at[0], lat: r.look_at[1], zoom: zoomForDistance(r.range_m, height, r.look_at[1]), bearing: r.bearing, pitch: r.pitch }, height);
  const s = shots[0];
  const at2 = s === void 0 ? { lng: 0, lat: 0 } : s.type === "track" ? { lng: s.path[0][0], lat: s.path[0][1] } : s.type === "traverse" ? s.from_look_at ?? s.to_look_at : s.type === "eye" ? s.from ?? s.to : s.type === "poses" ? { lng: s.eyes[0][0], lat: s.eyes[0][1] } : s.look_at;
  return cameraOfMapView({ lng: at2.lng, lat: at2.lat, zoom: 15, bearing: 0, pitch: 60 }, height);
}
function compileTour(input, o) {
  const world = o.world ?? {};
  let reports = [], diagnostics = [], json = input;
  if (isPlan(input)) {
    const result = compilePlan(input, {
      width: o.viewport.width,
      height: o.viewport.height,
      fov_deg: o.viewport.fov_deg,
      ground: world.ground ?? (() => null),
      isSea: world.isSea ?? (() => false),
      ...world.top ? { top: world.top } : {}
    });
    const errors = result.diagnostics.filter((d) => d.severity === "error");
    if (errors.length) throw new TourError(errors);
    ({ reports, diagnostics } = result);
    json = { shots: result.shots };
  }
  const script = parseShotScript(json);
  reports = reports.map((r, k) => r.duration_s === null ? { ...r, duration_s: +script.shots[k].duration_s.toFixed(1) } : r);
  const timeline = buildTimeline(script.shots, o.start ?? defaultStart(script.shots, reports, o.viewport.height), o.viewport.height, world.ground);
  return {
    script,
    timeline,
    duration: timeline.duration,
    reports,
    diagnostics,
    sample: (t) => sampleTimeline(timeline, t),
    check(limits = DEFAULT_LIMITS) {
      const flight = flightStats(sampleFlight(timeline, 0.1));
      const turning = flight.shots.filter((s) => s.shot >= 0 && s.maxBearingRate > limits.maxBearingRateDps).map((s) => ({ shot: s.shot, bearingRateDps: s.maxBearingRate }));
      const over = [];
      for (const [measure, key, limit] of [["speed", "maxSpeed", limits.maxSpeedMps], ["accel", "maxAccel", limits.maxAccelMps2], ["jerk", "maxJerk", limits.maxJerkMps3]]) {
        if (limit === void 0) continue;
        for (const s of flight.shots) if (s.shot >= 0 && s[key] > limit) over.push({ shot: s.shot, measure, value: s[key], limit });
      }
      const notChecked = [];
      let lint = null;
      const ground = world.ground;
      if (ground) lint = lintTimeline(timeline, { width: o.viewport.width, height: o.viewport.height, fov_deg: o.viewport.fov_deg, ground, hasData: world.hasData ?? (() => true), ...world.isSea ? { isSea: world.isSea } : {} });
      else notChecked.push("clearance");
      if (!ground || !world.hasData) notChecked.push("data-edge");
      const cuts = flight.cuts.map((c) => {
        const at2 = sampleTimeline(timeline, c.t).camera;
        return {
          severity: "warning",
          check: "cut",
          shot: c.shot,
          at: [+at2.lng.toFixed(5), +at2.lat.toFixed(5)],
          from: c.t,
          to: c.t,
          worst: c.jump,
          message: `the camera jumps ${c.jump} m and turns ${c.turn} degrees between shots; the step is left out of speeds and turning rates`
        };
      });
      return { flight, turning, over, lint, diagnostics: [...lint?.diagnostics ?? [], ...cuts], notChecked };
    }
  };
}
function reviseTour(plan, revisions, tour) {
  return revisePlan(plan, revisions, tour.reports);
}

// src/shot-control.ts
var SIGNS = {
  "Play tour": "M3 1.5v9l7.5-4.5z",
  Stop: "M2 2h8v8H2z",
  Replay: "M6 1.5a4.5 4.5 0 1 0 4.5 4.5H9a3 3 0 1 1-3-3v2l3.5-2.75L6 -0.5z",
  Pause: "M2.5 2h2.5v8H2.5zM7 2h2.5v8H7z",
  Resume: "M3 1.5v9l7.5-4.5z"
};
function sign(button, name) {
  if (button.dataset.sign === name) return;
  button.dataset.sign = name;
  button.title = name;
  button.setAttribute("aria-label", name);
  button.innerHTML = `<svg viewBox="0 -1 12 13" width="12" height="13" aria-hidden="true" style="display:block;fill:currentColor"><path d="${SIGNS[name]}"/></svg>`;
}
var clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
var isShotControlEvent = (event) => event.target instanceof Element && event.target.closest("[data-shot-control]") !== null;
var ShotControl = class {
  root = document.createElement("div");
  text = document.createElement("div");
  /** A lamp before the text: green while the tour plays, amber while the host is busy (describePlayback). */
  lamp = document.createElement("span");
  label = document.createElement("span");
  bar = document.createElement("div");
  button = document.createElement("button");
  track = document.createElement("div");
  pause = document.createElement("button");
  rates = document.createElement("select");
  row = document.createElement("div");
  status = document.createElement("div");
  playing = false;
  pathButton = document.createElement("button");
  pathShown = false;
  /** Called when the path button is pressed, with whether the path is to be shown. The button appears once this is set (`setPath`). */
  onPath = () => {
  };
  paused = false;
  stripes;
  /** Called when the button is pressed (Stop or Replay, as shown). */
  onButton = () => {
  };
  /** Called with the fraction of the tour [0, 1] when the bar is clicked or dragged while playing. */
  onSeek = () => {
  };
  /** Called with the playback rate chosen (the menu, or the pause button: 0 and back). */
  onRate = () => {
  };
  /** The rate the menu shows (kept across plays). */
  rate = 1;
  constructor() {
    this.root.className = "maplibregl-ctrl maplibregl-ctrl-group";
    this.root.dataset.shotControl = "1";
    Object.assign(this.root.style, { padding: "6px 8px", font: "12px/1.4 system-ui, sans-serif", width: "200px", background: "rgba(255,255,255,0.92)" });
    const track = this.track;
    Object.assign(track.style, { height: "10px", background: "var(--ui-track, #ddd)", margin: "4px 0", borderRadius: "3px", overflow: "hidden", touchAction: "none" });
    Object.assign(this.bar.style, { height: "100%", width: "0%", background: "#2a6fdb", pointerEvents: "none" });
    track.append(this.bar);
    const seekAt = (e) => {
      const r = track.getBoundingClientRect();
      if (r.width > 0) this.onSeek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    };
    track.addEventListener("pointerdown", (e) => {
      if (!this.playing) return;
      track.setPointerCapture(e.pointerId);
      seekAt(e);
      const move = (m) => seekAt(m);
      const up = () => {
        track.removeEventListener("pointermove", move);
        track.removeEventListener("pointerup", up);
        track.removeEventListener("pointercancel", up);
      };
      track.addEventListener("pointermove", move);
      track.addEventListener("pointerup", up);
      track.addEventListener("pointercancel", up);
    });
    Object.assign(this.pause.style, { width: "auto", height: "auto", padding: "5px 9px", font: "inherit", cursor: "pointer", marginLeft: "6px" });
    this.pause.type = "button";
    sign(this.pause, "Pause");
    this.pause.addEventListener("click", () => {
      this.paused = !this.paused;
      sign(this.pause, this.paused ? "Resume" : "Pause");
      this.onRate(this.paused ? 0 : this.rate);
    });
    Object.assign(this.rates.style, { font: "inherit", marginLeft: "6px" });
    this.rates.title = "Playback rate (negative: backward)";
    for (const r of PLAYBACK_RATES) {
      const o = document.createElement("option");
      o.value = String(r);
      o.textContent = r < 0 ? `◀◀ ${-r}×` : `${r}×`;
      this.rates.append(o);
    }
    this.rates.value = "1";
    this.rates.addEventListener("change", () => {
      this.rate = Number(this.rates.value);
      this.paused = false;
      sign(this.pause, "Pause");
      this.onRate(this.rate);
    });
    Object.assign(this.button.style, { width: "auto", height: "auto", padding: "5px 11px", font: "inherit", cursor: "pointer" });
    this.button.type = "button";
    this.button.addEventListener("click", () => this.onButton());
    Object.assign(this.lamp.style, { display: "inline-block", width: "9px", height: "9px", borderRadius: "50%", marginRight: "6px", verticalAlign: "baseline" });
    this.lamp.setAttribute("aria-hidden", "true");
    this.text.append(this.lamp, this.label);
    const row = this.row;
    Object.assign(row.style, { display: "flex", alignItems: "center" });
    Object.assign(this.pathButton.style, { width: "auto", height: "auto", padding: "5px 9px", font: "inherit", cursor: "pointer", marginLeft: "6px", display: "none" });
    this.pathButton.type = "button";
    this.pathButton.innerHTML = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" style="display:block;fill:none;stroke:currentColor;stroke-width:1.4"><path d="M3.5 0 1 12M8.5 0 11 12M2.9 3h6.2M2.2 6.5h7.6M1.5 10h9"/></svg>';
    this.pathButton.addEventListener("click", () => {
      this.setPath(!this.pathShown);
      this.onPath(this.pathShown);
    });
    row.append(this.button, this.pause, this.rates, this.pathButton);
    this.status.append(this.text, track);
    this.root.append(this.status, row);
    this.status.dataset.shotControl = "1";
    this.show({ kind: "loading" });
  }
  /** Shows the path button and its state. */
  setPath(shown) {
    this.pathShown = shown;
    this.pathButton.style.display = "inline-block";
    this.pathButton.setAttribute("aria-pressed", String(shown));
    this.pathButton.title = shown ? "Hide the path" : "Show the path";
    this.pathButton.setAttribute("aria-label", this.pathButton.title);
    this.pathButton.style.background = shown ? "#ffd9ad" : "";
  }
  /** Shows a playback state. */
  show(state) {
    const d = describePlayback(state);
    const time = state.kind === "playing" || state.kind === "user" || state.kind === "stopped" ? `${clock(state.time)} / ${clock(state.duration)}` : state.kind === "ready" || state.kind === "done" ? clock(state.duration) : void 0;
    this.label.textContent = time ?? d.text;
    this.text.title = time === void 0 ? "" : d.text;
    this.lamp.hidden = d.lamp === void 0;
    this.lamp.style.display = d.lamp === void 0 ? "none" : "inline-block";
    const amber = d.lamp === "amber";
    this.lamp.style.background = amber ? "#f5a524" : "#2fa84f";
    this.lamp.style.boxShadow = amber ? "0 0 6px #f5a524" : "none";
    this.root.title = state.kind === "host" ? state.title ?? "" : "";
    const striped = state.kind === "host" && state.busy === true && state.progress === void 0;
    this.stripes?.cancel();
    this.stripes = void 0;
    Object.assign(this.bar.style, striped ? { width: "100%", background: "repeating-linear-gradient(-45deg, #f5a524 0 7px, #f9c04f 7px 14px)", backgroundSize: "20px 100%" } : { width: `${Math.round(Math.min(1, Math.max(0, d.progress)) * 100)}%`, background: amber ? "#f5a524" : "#2a6fdb" });
    if (striped) this.stripes = this.bar.animate?.([{ backgroundPosition: "0 0" }, { backgroundPosition: "20px 0" }], { duration: 600, iterations: Infinity });
    this.button.hidden = d.button === void 0;
    this.button.style.display = d.button === void 0 ? "none" : "inline-block";
    if (d.button) sign(this.button, d.button);
    const wasPlaying = this.playing;
    this.playing = state.kind === "playing";
    this.pause.style.display = this.playing ? "inline-block" : "none";
    if (this.playing && !wasPlaying) {
      this.paused = false;
      sign(this.pause, "Pause");
    }
    this.rates.hidden = state.kind === "loading" || state.kind === "error" || state.kind === "host";
    this.track.style.cursor = this.playing ? "pointer" : "default";
    this.track.title = this.playing ? "Click or drag to move along the tour" : "";
  }
  /**
   * Layout C (layout-c.ts): the buttons and the status as two parts, to be placed apart (controls on the left, status in the bottom);
   * the control is then not added to the map.
   */
  parts() {
    this.root.style.width = "auto";
    this.root.dataset.shotControl = "1";
    this.row.dataset.shotControl = "1";
    this.status.dataset.shotControl = "1";
    this.row.style.flexWrap = "wrap";
    this.row.style.gap = "6px";
    return { controls: this.row, display: this.status };
  }
  onAdd() {
    return this.root;
  }
  onRemove() {
    this.root.remove();
  }
};

// src/ground.ts
function groundOf(map) {
  return (lng, lat) => {
    if (!map.getTerrain()) return 0;
    const h = map.queryTerrainElevation({ lng, lat });
    return typeof h === "number" && Number.isFinite(h) ? h : null;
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

// src/tour-track.ts
var DEG6 = Math.PI / 180;
var M_PER_DEG3 = EARTH_CIRCUMFERENCE_METRES / 360;
function trackPointAt(timeline, t) {
  const c = sampleTimeline(timeline, t).camera;
  const out = c.distance * Math.sin(c.pitch * DEG6), base = c.elevation ?? 0;
  return {
    t,
    lng: c.lng - out * Math.sin(c.bearing * DEG6) / (M_PER_DEG3 * Math.cos(c.lat * DEG6)),
    lat: c.lat - out * Math.cos(c.bearing * DEG6) / M_PER_DEG3,
    up: base + c.distance * Math.cos(c.pitch * DEG6),
    look: { lng: c.lng, lat: c.lat, up: base }
  };
}
function tourTrack(timeline, step = 0.2, max = 6e3) {
  const n = Math.max(1, Math.min(max - 1, Math.ceil(timeline.duration / step)));
  return Array.from({ length: n + 1 }, (_, i) => trackPointAt(timeline, timeline.duration * i / n));
}
export {
  CANOPY_M,
  CUT_JUMP_M,
  CUT_TURN_DEG,
  DEFAULT_CLEARANCE_M,
  DEFAULT_LIMITS,
  DEFAULT_MAX_BEARING_RATE_DPS,
  DEFAULT_MAX_GROUND_FLOW,
  DEFAULT_PITCH_DEG,
  DEFAULT_TRACK_MOTION,
  EARTH_CIRCUMFERENCE_METRES,
  EYE_LIMITS,
  EYE_LOOK_M,
  FOLLOW_CAMERA_ADVANCE,
  FOLLOW_MAX_GRADIENT,
  FOLLOW_SMOOTH_M,
  FOLLOW_STEP_M,
  FOLLOW_VERTICAL_ACCEL,
  FOV,
  FOV_RANGE_DEG,
  GROUND_STEP_M,
  MAX_FRAME_S,
  OWN_REACH_RELEASE,
  PLAYBACK_RATES,
  POI_MAX_PITCH_DEG,
  POI_SMOOTH_DT_S,
  POI_SMOOTH_S,
  POSES_CURVE_M,
  REVISION_WORDS,
  SEA_BEARING_STEP_DEG,
  STRUCTURE_FAR,
  STRUCTURE_NEAR,
  ShotControl,
  TRACK_LIMITS,
  TRACK_LOOK_FRAME_PLACE,
  TRACK_LOOK_MAX_PITCH_DEG,
  TRACK_MIN_HEIGHT_M,
  TRACK_TANGENT_HALF_WIDTH_M,
  TRAVERSE_PULL_BACK,
  TourError,
  arcAt,
  arcLengths,
  buildTimeline,
  cameraAtEye,
  cameraModel,
  cameraOfMapView,
  centroid,
  checkFrame,
  compilePlan,
  compileTour,
  describePlayback,
  describeTiles,
  distanceForFill,
  distanceForZoom,
  dollyDuration,
  dot,
  ease,
  effectiveZoom,
  eyeDuration,
  eyeOf,
  fillOf,
  flightStats,
  groundOf,
  isShotControlEvent,
  lintTimeline,
  mapViewOf,
  mercator,
  packShotScript,
  parseRevisions,
  parseShotScript,
  playShots,
  radiusForFillAtHeight,
  resolveCamera,
  revisePlan,
  reviseTour,
  roundCorners,
  sampleFlight,
  sampleTimeline,
  scriptDuration,
  segmentAt,
  shotScriptOf,
  speedProfile,
  timelineOnMap,
  tourTrack,
  trackPointAt,
  unpackShotScript,
  visibleBounds,
  zoomForDistance,
  zoomOfRange,
  zoomWarning
};
