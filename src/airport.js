// 空港: 出発と到着が空港を指しているかを決める(地図も時刻も知らない)。
// 「成田」のように町とも読める名前は、もう片方がはっきり空港のときだけ、空港と読む(新千歳から成田まで)。
import { PREF } from './rail.js';
import { nameOf } from './atlas.js';
const flat = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s\-_・･.,'’]/g, '');
const TAIL = /(国際)?(空港|飛行場)$|(international)?airport$/;
const TOWN = new Set(['大島', '名古屋', 'oshima', 'nagoya']); // 空港ではなく、町や島と読むほうがふつうの名前

/** 空の旅で、下に見える名前。上空から見て分かる、よく知られた所だけにする。 */
export const LANDMARKS = new Set(('札幌市 函館市 青森市 盛岡市 仙台市 秋田市 山形市 福島市 水戸市 宇都宮市 前橋市 横浜市 新潟市 富山市 金沢市 福井市 甲府市 長野市 岐阜市 静岡市 浜松市 名古屋市 津市 京都市 大阪市 神戸市 奈良市 和歌山市 鳥取市 松江市 岡山市 広島市 山口市 徳島市 高松市 松山市 高知市 福岡市 佐賀市 長崎市 熊本市 大分市 宮崎市 鹿児島市 那覇市 '
  + '下北半島 津軽半島 男鹿半島 牡鹿半島 房総半島 三浦半島 伊豆半島 能登半島 渥美半島 知多半島 志摩半島 国東半島 島原半島 大隅半島 薩摩半島 積丹半島 渡島半島 十和田湖 田沢湖 猪苗代湖 霞ヶ浦 諏訪湖 浜名湖 琵琶湖 中海 宍道湖 サロマ湖 支笏湖 洞爺湖 岩手山 鳥海山 蔵王山 磐梯山 富士山 浅間山 御嶽山 白山 大山 石鎚山 阿蘇山 佐渡島 隠岐諸島 淡路島 小豆島 屋久島 種子島 奄美大島 徳之島 沖永良部島 与論島 利尻山 襟裳岬 潮岬 室戸岬 足摺岬 竜飛崎 大間崎 犬吠埼 御前崎').split(' '));

/** table: data/airport.json */
export function airfields(table) {
  const sure = new Map(), maybe = new Map();
  for (const [code, ja, en, jas, ens, pref, runways] of table) {
    const [a, b] = [runways[0].slice(1, 3), runways[0].slice(5, 7)], p = { id: `空${code}`, ja, roman: en, name: { ja, en }, at: [0, 1].map((i) => (a[i] + b[i]) / 2), kind: 'airport', pref: PREF[pref - 1], prefEn: '', runways };
    for (const n of [ja, en, ...jas, ...ens]) { const own = n.startsWith('!'), k = flat(n.replace('!', '')), stem = k.replace(TAIL, ''); if (own) sure.set(k, p); sure.set(k === stem ? `${stem}空港` : k, p); for (const t of ['空港', '国際空港', '飛行場', 'airport', 'internationalairport']) if (!sure.has(stem + t)) sure.set(stem + t, p); if (!TOWN.has(stem)) maybe.set(stem, p); }
  }
  /** 返り値は { from, to }。空港でない端は undefined。 */
  const ends = ({ from, to }) => {
    if (!from || !to || from === to) return {};
    const [a, b] = [from, to].map((s) => flat(nameOf(s))), [x, y] = [sure.get(a), sure.get(b)], out = { from: x ?? (y && maybe.get(a)), to: y ?? (x && maybe.get(b)) };
    return out.from && out.from === out.to ? {} : out;
  };
  return { ends };
}
