// 画角: 縦長の画面では左右が狭くなるので、左右が26度を下回らないように縦の画角を広げ、その分だけ下を見る。
const half = (deg) => Math.tan((deg * Math.PI) / 360);
export const NARROW = 36.87;                                // michiyuki が決めている縦の画角
export function lens(w, h) {
  const fov = Math.min(56, Math.max(NARROW, (Math.atan(half(26) * (h / w)) * 360) / Math.PI));
  return { fov, tilt: (fov - NARROW) / 4, shift: Math.log2(half(NARROW) / half(fov)) }; // shift: 画角を変えてもカメラの場所を保つ、縮尺のずれ
}
