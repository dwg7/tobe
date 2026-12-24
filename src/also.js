// 地名集日本の名前とは別の、よく使われる書き方。位置は書かない(表にある名前に結ぶだけ)。
// 大きな島は表にないので、海のそばの市から始まる島として扱う。
const isle = (ja, en) => ({ name: { ja, en }, kind: 'island' }), called = (ja, en) => ({ name: { ja, en } });
export default [
  ['野付半島', '野付崎', called('野付半島', 'Notsuke Peninsula')], ['桜島', '鹿児島県北岳', called('桜島', 'Sakurajima')],
  ['Iwo Jima', '東京都硫黄島', called('硫黄島', 'Iwo Jima')], ['Iwoto', '東京都硫黄島'], ['Tsushima Island', '長崎県対馬'],
  ['竜飛岬', '龍飛崎'], ['禄剛崎', '珠洲岬'], ['禄剛埼', '珠洲岬'], ['芦ノ湖', '芦ノ湖', called('芦ノ湖', 'Lake Ashi')], ['大間岬', '大間崎'], ['犬吠岬', '犬吠埼'], ['宮島', '厳島', called('宮島', 'Miyajima')], ['沖縄本島', '沖縄島'],
  ['四国', '高松市', isle('四国', 'Shikoku')], ['九州', '福岡市', isle('九州', 'Kyushu')], ['本州', '東京都', isle('本州', 'Honshu')],
];
