// 合格の一本: 根室から稚内まで、海岸線を40秒で低く飛べ。
// ここに書くのは、何を見せるかだけ。どう飛ぶかは direct.js が決める。
const PLAN = {
  seconds: 40, style: 'low', land: 'left',
  from: [145.655, 43.362],                                  // 街の東の沖から始め、根室の街を見て飛び出す
  sights: [
    { name: { ja: '根室', en: 'Nemuro' }, kind: 'town', at: [145.565, 43.326] },
    { name: { ja: '野付半島', en: 'Notsuke Peninsula' }, kind: 'peninsula', act: 'pass', at: [145.33, 43.59] },
    { name: { ja: '知床岬', en: 'Cape Shiretoko' }, kind: 'cape', at: [145.335, 44.342] },
    { name: { ja: '網走', en: 'Abashiri' }, kind: 'town', at: [144.265, 44.02] },
    { name: { ja: 'サロマ湖', en: 'Lake Saroma' }, kind: 'lake', at: [143.85, 44.17] },
    { name: { ja: '宗谷岬', en: 'Cape Soya' }, kind: 'cape', at: [141.9365, 45.5225] },
    { name: { ja: '稚内', en: 'Wakkanai' }, kind: 'town', at: [141.678, 45.418], look: [141.242, 45.179] }, // 最後は利尻山を望む
  ],
};
/** line: 根室から稚内までの、海岸の少し沖の線(coast.json)。 */
export const first = (line) => ({ ...PLAN, line: [PLAN.from, ...line] });
