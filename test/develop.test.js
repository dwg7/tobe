import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const paint = new Function('self', `${readFileSync(new URL('../src/develop.js', import.meta.url), 'utf8')};return paint`)({});
const N = 64, tile = (at) => { const d = new Uint8ClampedArray(N * N * 4); for (let i = 0; i < N * N; i++) d.set([...at(i % N, Math.floor(i / N)), 255], 4 * i); return d; };
const dot = (d, x, y) => [...d.slice(4 * (y * N + x), 4 * (y * N + x) + 3)];
const roof = (x, y) => (x === 32 && y === 32 ? [250, 250, 250] : [110, 110, 110]);

test('街の中の白い屋根は抑え、一面の雪は白いまま残す', () => {
  const town = tile(roof), snow = tile(() => [250, 250, 250]); paint(town, true, N, null, true); paint(snow, true, N, null, true);
  assert.ok(Math.max(...dot(town, 32, 32)) < 200); assert.deepEqual(dot(snow, 32, 32), [250, 250, 250]);
});
test('明るい街の、屋根の多い一角は雪とみなさず、暗い山の雪渓は白いまま残す', () => {
  const patch = (rest) => tile((x, y) => (x >= 16 && x < 40 && y >= 16 && y < 40 ? ((x + y) % 5 ? [250, 250, 250] : [90, 90, 90]) : rest)), city = patch([165, 165, 165]), hill = patch([60, 60, 60]);
  paint(city, true, N, null, true); paint(hill, true, N, null, true);
  assert.ok(dot(city, 28, 28)[0] < 200); assert.ok(dot(hill, 28, 28)[0] > 235);
});
test('北海道と気象通報では、まわりを見ずに、白い点をそのまま残す', () => { const d = tile(roof); paint(d, true, N); assert.deepEqual(dot(d, 32, 32), [250, 250, 250]); });
