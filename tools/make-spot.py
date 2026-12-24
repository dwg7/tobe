"""名所と、政令市の区の表を作る。地名集日本にない、城、寺社、温泉、橋、施設などを引くため。
入力: rtcode337/travel-log-data の tourist/spots.csv(名前と位置だけを使う。ウィキペディア日本語版 CC BY-SA 4.0 と Wikidata CC0)、
      Geolonia 住所データ latest.csv(CC BY 4.0)、地球地図日本の都道府県 GeoJSON、data/shore/index.json(先に make-japan.py)、data/place.json
出力: data/spot.json
  spot [[名前, 括弧の中の断り, 経度, 緯度, 都道府県の番号, 知られ方 0(よく知られる)〜4, 種類, 島の番号, 海岸までの km], …]
  ward [[名前, ローマ字, 経度, 緯度, 都道府県の番号, 島の番号, 海岸までの km], …]
使い方: python3 -I tools/make-spot.py spots.csv latest.csv japan.geojson data
"""
import csv, json, math, re, sys
from collections import defaultdict
from statistics import median
from shapely.geometry import shape, Point, Polygon
from shapely.ops import unary_union
import shapely

KY, out = 111.13, sys.argv[4]
feats = json.load(open(sys.argv[3]))['features']; number = {v: int(k) for k, v in json.load(open(f'{out}/place.json'))['pref'].items()}
japan = unary_union([shape(f['geometry']).buffer(0).buffer(1e-5) for f in feats]).buffer(-1e-5)
islands = [p for p in sorted((Polygon(p.exterior) for p in japan.geoms), key=lambda p: -p.area) if p.area * 111.32 * math.cos(math.radians(p.centroid.y)) * KY >= 3]
assert len(islands) == len(json.load(open(f'{out}/shore/index.json'))); tree = shapely.STRtree(islands)     # make-japan.py と同じ順、同じ番号
def shore(lng, lat):
    q, kx = Point(lng, lat), 111.32 * math.cos(math.radians(lat)); flat = lambda g: shapely.transform(g, lambda a: a * [kx, KY])
    i = int(tree.nearest(q)); off = flat(islands[i].exterior).distance(flat(q)); return [i, round(off, 1)] if islands[i].contains(q) or off < 6 else [-1, -1]

KIND = {'山': 'mountain', '温泉': 'onsen', '城跡・史跡': 'castle', '寺院': 'temple', '神社': 'temple'}
def kind(r):
    n = re.sub(r'\s*[(（].*', '', r['name'])
    for end, k in (('[^半]島$', 'island'), ('半島$', 'peninsula'), ('[岬崎埼鼻]$', 'cape'), ('[湖沼池潟]$', 'lake'), ('[山岳峰]$', 'mountain')):
        if re.search(end, n) and r['series'] in ('自然', '山', ''): return k
    return KIND.get(r['series'], 'spot')
spot = []
for r in csv.DictReader(open(sys.argv[1])):
    m = re.fullmatch(r'(.+?)\s*[(（](.+?)[)）]', r['name']); name, note = m.groups() if m else (r['name'], '')
    lng, lat = round(float(r['lng']), 4), round(float(r['lat']), 4)
    spot.append([name, note, lng, lat, number[r['region']], 'ABCDE'.index(r['rank']), kind(r), *shore(lng, lat)])

wards = defaultdict(list)
for r in csv.DictReader(open(sys.argv[2])):
    if re.fullmatch(r'.+市.+区', r['市区町村名']) and r['緯度']: wards[r['市区町村名'], r['市区町村名ローマ字'], r['都道府県名']].append((float(r['経度']), float(r['緯度'])))
ward = []
for (n, roman, p), at in wards.items():
    lng, lat = (round(median(a[i] for a in at), 4) for i in (0, 1)); ward.append([n, roman.title(), lng, lat, number[p], *shore(lng, lat)])
json.dump({'spot': spot, 'ward': ward}, open(f'{out}/spot.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(spot), 'spots', len(ward), 'wards')
