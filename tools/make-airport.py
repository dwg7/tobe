"""空港と滑走路の表を作る。滑走路の向きに沿って飛び立ち、降りるため。
入力: OurAirports の airports.csv と runways.csv(パブリックドメイン。https://github.com/davidmegginson/ourairports-data)
出力: data/airport.json
  [[IATA, 日本語の名前, 英語の名前, 日本語の呼び名, 英語の呼び名, 県の番号,
    [[番号, 経度, 緯度, 高さ m, 反対の番号, 経度, 緯度, 高さ m], …長い順]], …]
  呼び名の初めが ! のものは、それだけで空港を指す。ほかは、もう片方が空港のときだけ空港と読む。
使い方: python3 -I tools/make-airport.py airports.csv runways.csv data
"""
import csv, json, math, sys

# IATA: 日本語の名前/英語の名前/日本語の呼び名,…/英語の呼び名,…(「〜空港」「〜 Airport」から空港を除いた形は、書かなくてよい)
NAMES = '''
CTS 新千歳/New Chitose/!新千歳,千歳/!New Chitose,!Shin-Chitose,Chitose,Sapporo New Chitose
OKD 札幌丘珠/Sapporo Okadama/丘珠/Okadama
HKD 函館/Hakodate//
KUH たんちょう釧路/Kushiro/釧路/
OBO とかち帯広/Obihiro/帯広/Tokachi-Obihiro
AKJ 旭川/Asahikawa//
MMB 女満別/Memanbetsu//
SHB 中標津/Nakashibetsu/根室中標津/
WKJ 稚内/Wakkanai//
MBE オホーツク紋別/Monbetsu/紋別/
RIS 利尻/Rishiri//
OIR 奥尻/Okushiri//
AOJ 青森/Aomori//
MSJ 三沢/Misawa//
HNA 花巻/Hanamaki/いわて花巻/Iwate Hanamaki
AXT 秋田/Akita//
ONJ 大館能代/Odate-Noshiro//
SDJ 仙台/Sendai//
GAJ 山形/Yamagata/おいしい山形/
SYO 庄内/Shonai/おいしい庄内/
FKS 福島/Fukushima//
IBR 茨城/Ibaraki//
NRT 成田/Narita/成田国際,!NRT/!NRT,Tokyo Narita,Narita International
HND 羽田/Haneda/!羽田,東京国際/!Haneda,!HND,Tokyo Haneda,Tokyo International,Haneda International
OIM 大島/Oshima/東京大島/Izu Oshima
MYE 三宅島/Miyakejima//
HAC 八丈島/Hachijojima//
KIJ 新潟/Niigata//
SDS 佐渡/Sado//
TOY 富山/Toyama/富山きときと/Toyama Kitokito
KMQ 小松/Komatsu//
NTQ 能登/Noto/のと里山/Noto Satoyama
MMJ 松本/Matsumoto/信州まつもと/Shinshu-Matsumoto
FSZ 静岡/Shizuoka/富士山静岡/Mt. Fuji Shizuoka
NGO 中部国際/Chubu/中部,!セントレア/!Centrair,Chubu Centrair,Chubu Centrair International,Chubu International,Nagoya Chubu
NKM 名古屋/Nagoya/小牧,県営名古屋/Komaki
KIX 関西/Kansai/!関空,関西国際/!KIX,Kansai International
ITM 伊丹/Itami/大阪国際/Osaka Itami,Osaka International
UKB 神戸/Kobe//
SHM 南紀白浜/Nanki-Shirahama/白浜/Shirahama
TJH 但馬/Tajima/コウノトリ但馬/
TTJ 鳥取/Tottori/鳥取砂丘コナン/
YGJ 米子/Yonago/米子鬼太郎/
IZO 出雲/Izumo/出雲縁結び/
OKI 隠岐/Oki/隠岐世界ジオパーク/
IWJ 萩・石見/Hagi-Iwami/石見,萩石見/Iwami
OKJ 岡山/Okayama/岡山桃太郎/
HIJ 広島/Hiroshima//
IWK 岩国/Iwakuni/岩国錦帯橋/
UBJ 山口宇部/Yamaguchi-Ube/宇部/Ube
TKS 徳島/Tokushima/徳島阿波おどり/
TAK 高松/Takamatsu//
MYJ 松山/Matsuyama//
KCZ 高知/Kochi/高知龍馬/
FUK 福岡/Fukuoka/板付/
KKJ 北九州/Kitakyushu//
HSG 佐賀/Saga/九州佐賀国際/
NGS 長崎/Nagasaki//
KMJ 熊本/Kumamoto/阿蘇くまもと/
OIT 大分/Oita//
KMI 宮崎/Miyazaki/宮崎ブーゲンビリア/
KOJ 鹿児島/Kagoshima//
TSJ 対馬/Tsushima/対馬やまねこ/
IKI 壱岐/Iki//
FUJ 福江/Fukue/五島つばき,五島福江/Goto Fukue
AXJ 天草/Amakusa//
TNE 種子島/Tanegashima//
KUM 屋久島/Yakushima//
ASJ 奄美/Amami/奄美大島/
KKX 喜界/Kikai/喜界島/
TKN 徳之島/Tokunoshima//
OKE 沖永良部/Okinoerabu/沖永良部島/
RNJ 与論/Yoron/与論島/
OKA 那覇/Naha//
KJP 慶良間/Kerama//
UEO 久米島/Kumejima//
MMD 南大東/Minamidaito/南大東島/
KTD 北大東/Kitadaito/北大東島/
MMY 宮古/Miyako/宮古島/Miyakojima
SHI 下地島/Shimojishima/みやこ下地島/
TRA 多良間/Tarama/多良間島/
ISG 石垣/Ishigaki/新石垣,南ぬ島石垣,石垣島/New Ishigaki
OGN 与那国/Yonaguni/与那国島/
'''
# 地理院の空中写真と見比べて、中心線から10m以上ずれていた端の直し(東へ m、北へ m)。186の端を全部見た(2026-12-26)。
FIX = {'CTS 01L': (-13, 0), 'CTS 19R': (10, 0), 'IKI 02': (-33, 57), 'IKI 20': (-25, -70), 'KKX 07': (130, 109), 'KKX 25': (38, 57), 'TKN 01': (42, 6), 'TKN 19': (26, -9)}
SKIP = {'FUK 16R'}                                          # 新しい滑走路。空中写真に、まだ写っていない
rows = lambda f: csv.DictReader(open(f, encoding='utf-8'))
port = {r['iata_code']: r for r in rows(sys.argv[1]) if r['iso_country'] == 'JP' and r['iata_code'] and r['type'] != 'closed'}
ways = {}
for r in rows(sys.argv[2]): ways.setdefault(r['airport_ident'], []).append(r)
m = lambda feet, other: round(float(feet or other or 0) * 0.3048)

out = []
for line in NAMES.strip().split('\n'):
    code, rest = line.split(' ', 1); ja, en, ja2, en2 = rest.split('/'); a = port[code]
    list_ = [r for r in ways.get(a['ident'], []) if r['closed'] == '0' and r['le_latitude_deg'] and r['he_latitude_deg'] and float(r['length_ft'] or 0) >= 1900 and f"{code} {r['le_ident']}" not in SKIP]
    # 短い補助の滑走路や、消えた滑走路は使わない
    most = max((float(r['length_ft']) for r in list_), default=0); list_ = sorted((r for r in list_ if float(r['length_ft']) > 0.6 * most), key=lambda r: -float(r['length_ft']))
    if not list_: print('滑走路の位置がない:', code, ja); continue
    def end(r, s):
        east, north = FIX.get(f"{code} {r[s + '_ident']}", (0, 0)); lat = float(r[s + '_latitude_deg'])
        return [r[s + '_ident'], round(float(r[s + '_longitude_deg']) + east / 111320 / math.cos(math.radians(lat)), 5), round(lat + north / 111130, 5), m(r[s + '_elevation_ft'], a['elevation_ft'])]
    out.append([code, ja + '空港', en + ' Airport', [s for s in ja2.split(',') if s], [s for s in en2.split(',') if s], int(a['iso_region'][3:]), [end(r, 'le') + end(r, 'he') for r in list_]])
with open(f'{sys.argv[3]}/airport.json', 'w', encoding='utf-8') as f: f.write('[' + ',\n'.join(json.dumps(o, ensure_ascii=False, separators=(',', ':')) for o in out) + ']\n')
print(len(out), '空港')
