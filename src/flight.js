// 合格の一本: 根室から稚内まで、海岸線を40秒で低く飛べ。
// 見どころの選び方と数字は、この一本のために目で決めた値。書式の一般化は後の仕事。
// lean: 陸の見える側へ目を振る角度(度、左が負)。
// height: 地面からの高さ km。 along: 低く保つ道のり km。 look: 見る所。 round: 見どころの周りを回る円弧。
export default {
  seconds: 40, exaggeration: 1.5, pitch: 75, rho: 0.62, lean: -8,
  from: [145.655, 43.362],                                  // 街の東の沖から始め、根室の街を見て飛び出す
  sights: [
    { name: { ja: '根室', en: 'Nemuro' }, at: [145.583, 43.33], look: [145.565, 43.326], height: 1.3, along: 6, swing: [0.1, 1.8] },
    { name: { ja: '野付半島', en: 'Notsuke Peninsula' }, at: [145.33, 43.59], over: [145.37, 43.57], height: 2.2, along: 8 },
    { name: { ja: '知床岬', en: 'Cape Shiretoko' }, at: [145.333, 44.344], over: [145.38, 44.36], look: [145.27, 44.265], height: 2.4, along: 16, round: { at: [145.29, 44.29], r: 7.5, from: 95, to: -50 }, swing: [2, 1.5] },
    { name: { ja: '網走', en: 'Abashiri' }, at: [144.265, 44.02], over: [144.235, 43.985], look: true, height: 1.3, along: 10, slow: 2.2, round: { r: 4.6, from: 135, to: 228, clear: 13 }, swing: [2, 3.4] },
    { name: { ja: 'サロマ湖', en: 'Lake Saroma' }, at: [143.85, 44.17], height: 4, along: 6 },
    { name: { ja: '宗谷岬', en: 'Cape Soya' }, at: [141.937, 45.523], over: [141.95, 45.54], look: [141.92, 45.49], height: 1.7, along: 9, round: { at: [141.92, 45.49], r: 5.5, from: 70, to: -40 }, swing: [2, 1.5] },
    { name: { ja: '稚内', en: 'Wakkanai' }, at: [141.678, 45.418], look: [141.242, 45.179], height: 1.8, along: 4 },
  ],
};
