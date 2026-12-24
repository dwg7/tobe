"""全国の海岸と、海を塗る面を作る。
入力: 地球地図日本(国土地理院)の都道府県 GeoJSON、Natural Earth の陸(日本の外の分だけ)。
出力: data/shore/<番号>.json  島ごとの、海岸の少し沖を回る輪。陸はいつも進む向きの左。
        fine = 3km、wide = 8km より狭い入り江を埋めた輪。
      data/shore/index.json   島の一覧(大きい順)
      data/sea/<経度>_<緯度>.json  3度四方ごとの、沖の海を塗る面(縁を6段でぼかす)
      data/sea/far.json       同じ面の粗い版。遠くを塗る
使い方: python3 -I tools/make-japan.py japan.geojson ne_10m_land.geojson data
"""
import json, math, os, sys
from shapely.geometry import shape, box, Polygon, LineString
from shapely.geometry.polygon import orient
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree

KY = 111.13
def plane(lat0):
    kx = 111.32 * math.cos(math.radians(lat0))
    return (lambda g: transform(lambda x, y, z=None: (x * kx, y * KY), g)), (lambda g: transform(lambda x, y, z=None: (x / kx, y / KY), g))
rounded = lambda ring, n: [[round(x, n), round(y, n)] for x, y in ring]
polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and not p.is_empty]
def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(data, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))

prefs = [shape(f['geometry']).buffer(0) for f in json.load(open(sys.argv[1]))['features']]
japan = unary_union([p.buffer(1e-5) for p in prefs]).buffer(-1e-5)          # 県境のすき間を閉じる
out = sys.argv[3]

# 島ごとの輪
islands = sorted((Polygon(p.exterior) for p in polys(japan)), key=lambda p: -p.area)
index = []
for p in islands:
    to, back = plane(p.centroid.y); q = to(p)
    if q.area < 3: continue                                                  # 3km2 より小さい島は回らない
    ring = lambda r: rounded(orient(back(max(polys(q.buffer(r).buffer(-r + 0.3)), key=lambda g: g.area).simplify(0.06))).exterior.coords, 4)
    k = len(index)
    save(f'{out}/shore/{k}.json', {'fine': ring(3), 'wide': ring(8)})
    index.append({'box': [round(v, 3) for v in p.bounds], 'km': round(q.exterior.length)})
save(f'{out}/shore/index.json', index)
print(len(index), 'islands', [i['km'] for i in index[:6]])

# 海: 日本と、周りの国の陸から離れるほど濃く塗る
FRAME, CELL = box(120, 21, 156, 51), 3
near = unary_union([p.buffer(0.15) for p in polys(japan)])
abroad = [shape(f['geometry']).buffer(0).intersection(FRAME) for f in json.load(open(sys.argv[2]))['features']]
abroad = [q.simplify(0.01) for g in abroad for q in polys(g) if not q.intersects(near)]
land = polys(japan.simplify(0.0005)) + abroad
# 国の外の陸のうち、日本に近すぎて捨てたものがあれば、数だけ知らせる
tree = STRtree(land)
far = {}
for lng in range(120, 156, CELL):
    for lat in range(21, 51, CELL):
        cell = box(lng, lat, lng + CELL, lat + CELL); to, back = plane(lat + CELL / 2)
        around = [land[i] for i in tree.query(cell.buffer(0.06))]
        ground = to(unary_union(around)) if around else None
        steps, rough = [], []
        for d in (0.3, 0.45, 0.65, 0.95, 1.5, 2.5):
            g = to(cell); g = g.difference(ground.buffer(d)) if ground is not None and not ground.is_empty else g
            g = polys(g); fine = [back(p.simplify(0.04 + d / 40)) for p in g if p.area > 1]
            steps.append([[rounded(r.coords, 4) for r in [p.exterior, *p.interiors] if len(r.coords) > 3] for p in fine])
            rough.append([[rounded(r.coords, 3) for r in [p.exterior, *p.interiors] if Polygon(to(r)).area > 4] for p in (back(p.simplify(1)) for p in g if p.area > 20)])
        name = f'{lng}_{lat}'
        if any(i.intersects(cell) for i in islands): save(f'{out}/sea/{name}.json', steps)
        far[name] = rough
save(f'{out}/sea/far.json', far)
