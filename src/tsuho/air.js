// 空気: 地点の風と天気を、写真の上に描く(原稿も声も地図も知らない)。強い点滅はしない。
// 風は、地点のまわりの空間に置いた筋。吹いて来る方位から、風下へ、目より少し速く流れて追い越していく。速さと数は風力で決まる(実際の速さではなく、違いが見えるように強めてある)。
import { ride } from './course.js';
const FAINT = 0.45;                                          // 風の筋の濃さ。風は、主にカメラの動きで伝える
const TAU = 2 * Math.PI, BOX = 9;                           // BOX: 風を描く範囲の一辺 km
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }, mod = (x, n) => ((x % n) + n) % n, mix = (a, b, k) => a + (b - a) * k;
/** 風下の向き [東, 北]。from は、風が吹いて来る方位(度)。 */
export const leeward = (from) => { const a = ((from + 180) * Math.PI) / 180; return [Math.sin(a), Math.cos(a)]; };

/** 目の位置と向きから、空間の点 [東 km, 北 km, 高さ km](origin から)を画面へ写す関数を作る。遠さも返す。後ろの点は null。 */
export function eye({ lng, lat, alt, bearing, pitch }, origin, fov, w, h) {
  const R = Math.PI / 180, b = bearing * R, p = pitch * R, c = [(lng - origin[0]) * 111.32 * Math.cos(origin[1] * R), (lat - origin[1]) * 111.13, alt / 1000], f = h / 2 / Math.tan((fov * R) / 2);
  const to = [Math.sin(b) * Math.sin(p), Math.cos(b) * Math.sin(p), -Math.cos(p)], side = [Math.cos(b), -Math.sin(b), 0], up = [Math.sin(b) * Math.cos(p), Math.cos(b) * Math.cos(p), Math.sin(p)];
  const dot = (a, q) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
  return (q) => { const d = [q[0] - c[0], q[1] - c[1], q[2] - c[2]], z = dot(d, to); return z < 0.25 ? null : [w / 2 + (f * dot(d, side)) / z, h / 2 - (f * dot(d, up)) / z, z, f]; };
}

/** 風と雲を置く範囲の中心: 目の前 AHEAD km。[風下へ, 横へ] km。範囲は目について行くが、筋は空間に止まったまま流れる。 */
const AHEAD = 4.5, ahead = ([x0, y0], x, y) => [x0 * x + y0 * y + AHEAD, x0 * -y + y0 * x], near = (v, c, n) => c + mod(v - c + n / 2, n) - n / 2;

let puff; /** やわらかい雲の切れ端。一度だけ描いて使い回す。 */
const cloud = () => { if (puff) return puff; puff = Object.assign(document.createElement('canvas'), { width: 256, height: 128 }); const g = puff.getContext('2d'); for (let i = 0; i < 26; i++) { const x = 60 + 136 * rnd(i, 1), y = 46 + 36 * rnd(i, 2), r = 18 + 26 * rnd(i, 3), s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, '#ffffff30'); s.addColorStop(1, '#ffffff00'); g.fillStyle = s; g.fillRect(0, 0, 256, 128); } return puff; };

/** 天気ごとの、空の色(上から下へ)と、雲、雨、雪、霧、日ざしの量。にわか雨などは、ゆっくり強まったり弱まったりする。 */
const LOOK = {
  快晴: { sun: 1 }, 晴: { sun: 0.75, cloud: 0.25 }, くもり: { dim: ['#59636e', 0.42, 0.24], cloud: 1 }, 雨: { dim: ['#1d2a3a', 0.5, 0.36], cloud: 0.6, rain: 1 },
  雪: { dim: ['#aebccb', 0.42, 0.2], cloud: 0.4, snow: 1 }, 霧: { fog: 1 }, 霧雨: { dim: ['#3a4654', 0.4, 0.26], fog: 0.45, rain: 0.4 }, みぞれ: { dim: ['#3c4a5a', 0.46, 0.3], cloud: 0.5, rain: 0.55, snow: 0.55 },
};
export const lookOf = (sky) => { const s = (sky ?? '').replace(/^にわか|強し$/g, ''); return LOOK[/^晴/.test(s) ? '晴' : s] ?? null; };

function light(g, w, h, look, k) {
  if (look.dim) { const [c, a, b] = look.dim, s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, c); s.addColorStop(1, c); g.globalAlpha = k * a; g.fillStyle = s; g.fillRect(0, 0, w, h * 0.5); g.globalAlpha = 1; const e = g.createLinearGradient(0, h * 0.5, 0, h), hex = (x) => c + Math.round(255 * k * x).toString(16).padStart(2, '0'); e.addColorStop(0, hex(a)); e.addColorStop(1, hex(b)); g.fillStyle = e; g.fillRect(0, h * 0.5, w, h * 0.5); }
  if (look.sun) { const r = Math.hypot(w, h) * 0.95, s = g.createRadialGradient(w * 0.86, h * 0.02, 0, w * 0.86, h * 0.02, r), v = look.sun * k; s.addColorStop(0, `rgba(255,246,214,${0.85 * v})`); s.addColorStop(0.12, `rgba(255,236,186,${0.42 * v})`); s.addColorStop(0.45, `rgba(255,226,160,${0.17 * v})`); s.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = s; g.fillRect(0, 0, w, h); }
}

function clouds(g, w, h, see, k, amount, wind, ground, air, eyeAt) {
  const [x, y] = leeward(wind?.from ?? 270), [ca, cc] = ahead(eyeAt, x, y), v = 0.12 + 0.08 * (wind?.force ?? 0), n = Math.round(4 + 12 * amount), span = 14;
  for (let i = 0; i < n; i++) {
    const a = near(rnd(i, 4) * span + v * air, ca, span), c = near(rnd(i, 5) * span, cc, span), q = see([x * a - y * c, y * a + x * c, ground + 1.15 + 0.5 * rnd(i, 6)]); if (!q || q[2] < 1.6) continue;
    const wide = (q[3] * (1.6 + 1.6 * rnd(i, 7))) / q[2], soft = Math.min(1, (q[2] - 1.6) / 1.5) * Math.min(1, Math.max(0, (0.66 * h - q[1]) / (0.14 * h))); g.globalAlpha = k * soft * (0.45 + 0.4 * amount) * Math.sin((Math.PI * (a - ca + span / 2)) / span); g.drawImage(cloud(), q[0] - wide / 2, q[1] - wide / 4, wide, wide / 2);
  }
  g.globalAlpha = 1; // 下の言葉には、雲をかけない
}

function streaks(g, see, wind, k, force, ground, air, eyeAt) {
  const [x, y] = leeward(wind.from), [ca, cc] = ahead(eyeAt, x, y), n = Math.round(14 + 9 * force), v = 1.25 * ride(force), long = 0.35 + 0.16 * force; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = near(rnd(i, 8) * BOX + v * (0.8 + 0.4 * rnd(i, 9)) * air, ca, BOX), c = near(rnd(i, 10) * BOX, cc, BOX), z = ground + 0.12 + 0.75 * rnd(i, 11) ** 1.5, soft = Math.sin((Math.PI * (a - ca + BOX / 2)) / BOX);
    let last = null; for (let j = 0; j <= 5; j++) {
      const s = a - long * (1 - j / 5), bend = c + 0.02 * Math.sin(s * 2.1 + i), q = see([x * s - y * bend, y * s + x * bend, z]);
      if (q && last) { g.strokeStyle = `rgba(255,255,255,${(k * soft * FAINT * (j / 5) ** 1.3).toFixed(3)})`; g.lineWidth = Math.min(3.2, Math.max(0.9, 7 / q[2])) * (0.5 + j / 10); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(q[0], q[1]); g.stroke(); } last = q;
    }
  }
}

/** 雨と雪は、目の前の空間に降らせる。横への流れは、画面から見た風下。 */
function falling(g, w, h, look, k, side, air) {
  const n = Math.round((w * h) / 1500);
  if (look.rain) { g.strokeStyle = `rgba(214,230,246,${0.42 * k})`; g.lineCap = 'round'; for (let i = 0; i < Math.min(340, n) * look.rain; i++) { const d = 0.45 + 0.55 * rnd(i, 1), y = mod(rnd(i, 2) + air * 1.5 * d, 1.15) * h - 0.1 * h, x = mod(rnd(i, 3) * 1.3 * w + side * 0.32 * y, 1.3 * w) - 0.15 * w, l = 32 * d; g.lineWidth = 0.7 + d; g.beginPath(); g.moveTo(x, y); g.lineTo(x + side * 0.32 * l, y + l); g.stroke(); } }
  if (look.snow) { g.fillStyle = '#fff'; for (let i = 0; i < Math.min(220, n) * look.snow; i++) { const d = 0.35 + 0.65 * rnd(i, 1), y = mod(rnd(i, 2) + air * 0.12 * d, 1.1) * h - 0.05 * h, x = mod(rnd(i, 3) * 1.2 * w + side * 60 * air * d + 14 * Math.sin(air * 0.9 + i), 1.2 * w) - 0.1 * w; g.globalAlpha = k * (0.4 + 0.5 * d); g.beginPath(); g.arc(x, y, 0.8 + 2.4 * d, 0, TAU); g.fill(); } g.globalAlpha = 1; }
}
function fog(g, w, h, k, air) { const s = g.createLinearGradient(0, 0, 0, h), b = 0.03 * Math.sin(air * 0.4); s.addColorStop(0, `rgba(226,232,236,${0.72 * k})`); s.addColorStop(0.5, `rgba(222,229,234,${(0.62 + b) * k})`); s.addColorStop(1, `rgba(214,222,229,${0.24 * k})`); g.fillStyle = s; g.fillRect(0, 0, w, h); }
/** 気温: 氷点下なら画面の縁が白く凍え、暑ければ縁が暖かく色づく。 */
function warmth(g, w, h, temp, k) { const cold = Math.min(1, Math.max(0, (3 - temp) / 15)), hot = Math.min(1, Math.max(0, (temp - 18) / 14)), a = Math.max(cold * 0.75, hot * 0.34) * k; if (!a) return; const c = cold ? '226,242,255' : '255,170,84', s = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56); s.addColorStop(0, `rgba(${c},0)`); s.addColorStop(1, `rgba(${c},${a})`); g.fillStyle = s; g.fillRect(0, 0, w, h); }

/**
 * 一地点の空気を描く。row: { wind, sky, temp }、at: 地点、ground: 地面の高さ m、pose: 目の姿勢、fov: 縦の画角。
 * k: { wind, force, sky, temp } それぞれの現れ具合(0から1)。air: 流れた秒。still: 動きを減らす設定なら true。
 */
export function breathe(g, w, h, { row, at, ground, pose, fov, k, air, still }) {
  const see = eye(pose, at, fov, w, h), eyeAt = [(pose.lng - at[0]) * 111.32 * Math.cos((at[1] * Math.PI) / 180), (pose.lat - at[1]) * 111.13], base = ground / 1000, look = lookOf(row.sky), wave = /^にわか/.test(row.sky ?? '') ? 0.72 + 0.28 * Math.sin(air * 0.8) : 1, sky = k.sky * wave;
  if (look && sky) { light(g, w, h, look, sky); if (look.cloud) clouds(g, w, h, see, sky, look.cloud, row.wind, base, air, eyeAt); if (look.fog) fog(g, w, h, sky * look.fog, air); }
  if (row.wind && k.wind) streaks(g, see, row.wind, k.wind, mix(0.6, row.wind.force, k.force), base, air, eyeAt);
  if (look && sky && !still && (look.rain || look.snow)) { const b = (pose.bearing * Math.PI) / 180, [x, y] = row.wind ? leeward(row.wind.from) : [0, 0]; falling(g, w, h, look, sky, (x * Math.cos(b) - y * Math.sin(b)) * Math.min(1.6, 0.25 + 0.22 * (row.wind?.force ?? 0)), air); }
  if (row.temp !== null && k.temp) warmth(g, w, h, row.temp, k.temp);
}

/** 地点の間を移るときにくぐる雲。k: 濃さ。rush: 進む向きへ流れる筋を足すなら true。まぶしくならないように、白ではなく灰色にする。 */
export function plunge(g, w, h, k, air, rush) {
  g.globalAlpha = k; g.fillStyle = '#93a9bb'; g.fillRect(0, 0, w, h); const c = [w / 2, h * 0.3], far = Math.hypot(w, h);
  if (rush) for (let i = 0; i < 26; i++) { const a = TAU * rnd(i, 21), s = mod(rnd(i, 22) + air * 1.4, 1), r = far * (0.08 + 0.9 * s * s), l = far * (0.03 + 0.16 * s); g.globalAlpha = k * 0.3 * Math.sin(Math.PI * s); g.strokeStyle = '#dfe8ee'; g.lineWidth = 1 + 5 * s; g.lineCap = 'round'; g.beginPath(); g.moveTo(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)); g.lineTo(c[0] + (r + l) * Math.cos(a), c[1] + (r + l) * Math.sin(a)); g.stroke(); }
  g.globalAlpha = 1;
}
