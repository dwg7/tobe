// 合格の一本: 根室から稚内まで、海岸線を40秒で低く飛べ。
// 見どころの選び方は、この一本のために目で決めた。回り方と時間配分は、ページが計算する。
// kind: cape は岬(外側を回る)、town は街(陸の側へ回り込む)。 r: 回る半径 km。 height: 地面からの高さ km。
// stay: そこに使う秒数。ない所は、名前だけ出して通り過ぎる。 along: 低く保つ道のり km。 look: 見る所。
export default {
  seconds: 40, exaggeration: 1.5, pitch: 75, rho: 0.62,
  lean: -8,                                                 // 陸の見える側へ目を振る角度(度、左が負)
  from: [145.655, 43.362],                                  // 街の東の沖から始め、根室の街を見て飛び出す
  sights: [
    { name: { ja: '根室', en: 'Nemuro' }, at: [145.583, 43.33], look: [145.565, 43.326], height: 1.3, stay: 1.2, along: 6, swing: [0.1, 1.8] },
    { name: { ja: '野付半島', en: 'Notsuke Peninsula' }, at: [145.33, 43.59] },
    { name: { ja: '知床岬', en: 'Cape Shiretoko' }, kind: 'cape', at: [145.335, 44.342], r: 4.5, height: 1.7, stay: 4.5 },
    { name: { ja: '網走', en: 'Abashiri' }, kind: 'town', at: [144.265, 44.02], r: 3.6, height: 1.3, stay: 4.5 },
    { name: { ja: 'サロマ湖', en: 'Lake Saroma' }, at: [143.85, 44.17] },
    { name: { ja: '宗谷岬', en: 'Cape Soya' }, kind: 'cape', at: [141.9365, 45.5225], r: 4.2, height: 1.5, stay: 4 },
    { name: { ja: '稚内', en: 'Wakkanai' }, at: [141.678, 45.418], look: [141.242, 45.179], height: 1.8, stay: 1.5, along: 4 },
  ],
};
