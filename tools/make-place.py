"""地名の表を作る。
入力: 地名集日本(国土地理院・海上保安庁)の CSV(sorami/gazetter-of-japan が PDF から起こしたもの)、地球地図日本の都道府県 GeoJSON、data/shore/index.json(先に make-japan.py)
出力: data/place.json  [漢字, かな, ローマ字, 経度, 緯度, 種類, 都道府県の番号, 島の番号, 海岸までの km]
原典の位置は1分(約1.8km)刻み。岬だけは、そばの海岸線でいちばん突き出た所に合わせる。
使い方: python3 -I tools/make-place.py gazetteer-of-japan.csv japan.geojson data
"""
import csv, json, math, sys
from shapely.geometry import shape, Point, Polygon
from shapely.ops import unary_union
import shapely

KIND = {'Municipality': 'town', 'Populated area': 'village', 'Mountain': 'mountain', 'Pass': 'pass', 'Cape': 'cape', 'River': 'river', 'Lake': 'lake', 'Sea Area': 'sea', 'Island': 'island'}
KY = 111.13
feats = json.load(open(sys.argv[2]))['features']
prefs = [(f['properties']['nam_ja'], f['properties']['id'], shape(f['geometry']).buffer(0)) for f in feats]
japan = unary_union([g.buffer(1e-5) for *_, g in prefs]).buffer(-1e-5)
index = json.load(open(f'{sys.argv[3]}/shore/index.json'))
islands = sorted((Polygon(p.exterior) for p in japan.geoms), key=lambda p: -p.area)
def numbered():                                             # make-japan.py と同じ順、同じ番号
    k = 0
    for p in islands:
        kx = 111.32 * math.cos(math.radians(p.centroid.y))
        if p.area * kx * KY < 3: continue
        yield k, p; k += 1
islands = [p for _, p in numbered()]; assert len(islands) == len(index)
tree = shapely.STRtree(islands)

def flat(g, lat): kx = 111.32 * math.cos(math.radians(lat)); return shapely.transform(g, lambda a: a * [kx, KY])
def tip(lng, lat, isle):
    """岬の突端: 2.5km 以内の海岸線で、周り6kmの陸の重心からいちばん遠い、岬の向きにある点。"""
    kx = 111.32 * math.cos(math.radians(lat)); q = Point(lng * kx, lat * KY); land = flat(isle.intersection(Point(lng, lat).buffer(0.2)), lat)
    body = land.intersection(q.buffer(6))
    if body.is_empty: return lng, lat
    c = body.centroid; near = [p for g in getattr(land, 'geoms', [land]) for p in g.exterior.coords if math.hypot(p[0] - q.x, p[1] - q.y) < 2.5]
    if not near: return lng, lat
    ux, uy = q.x - c.x, q.y - c.y; n = math.hypot(ux, uy) or 1
    x, y = max(near, key=lambda p: ((p[0] - c.x) * ux + (p[1] - c.y) * uy) / n - 0.3 * math.hypot(p[0] - q.x, p[1] - q.y))
    return x / kx, y / KY

rows, moved = [], []
for r in csv.DictReader(open(sys.argv[1])):
    kind = KIND.get(r['class']) or (None if r['class'].startswith('Under') else 'region')
    if not kind: continue
    lng, lat = float(r['lng']), float(r['lat']); q = Point(lng, lat); p = flat(q, lat)
    if kind == 'region' and r['kanji'].endswith('半島'): kind = 'peninsula'
    if kind == 'town' and r['kanji'][-1] in '都道府県' and r['kanji'] in [n for n, *_ in prefs] : kind = 'pref'
    i = int(tree.nearest(q)); isle = islands[i]; off = flat(isle.exterior, lat).distance(p); on = isle.contains(q)
    if not on and off > 6: i = -1
    if i >= 0 and kind == 'cape' and r['kanji'][-1] in '岬崎埼鼻':
        a = tip(lng, lat, isle); moved.append((round(flat(Point(a), lat).distance(p), 1), r['kanji'])); lng, lat = a
    pref = min(prefs, key=lambda f: f[2].distance(q)); pref = pref[1] if pref[2].distance(q) < 0.3 else 0
    rows.append([r['kanji'], r['kana'], r['roman'], round(lng, 4), round(lat, 4), kind, pref, i, round(off, 1) if i >= 0 else -1])
json.dump({'pref': {f[1]: f[0] for f in prefs}, 'place': rows}, open(f'{sys.argv[3]}/place.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'places', sum(r[7] < 0 for r in rows), 'without an island'); print('moved most:', sorted(moved)[-8:])
