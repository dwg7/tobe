"""海岸のデータを作る。
入力: 地球地図日本(国土地理院)の都道府県 GeoJSON、Natural Earth の陸(サハリンの分だけ)。
出力: src/coast.json  line = 根室から稚内までの、飛ぶ目安の線(海岸から少し沖)。 sea = 沖の海を一色で塗る面(縁を6段でぼかす)。
使い方: python3 -I tools/make-coast.py japan.geojson ne_10m_land.geojson src/coast.json
"""
import json, math, sys
from shapely.geometry import shape, Point, box, LineString
from shapely.ops import unary_union, transform

LAT0 = 44.4
KX, KY = 111.32 * math.cos(math.radians(LAT0)), 111.13          # km / 度(この範囲だけの平らな近似)
km = lambda g: transform(lambda x, y, z=None: ([a * KX for a in x], [b * KY for b in y]) if hasattr(x, '__iter__') else (x * KX, y * KY), g)
deg = lambda x, y: [round(x / KX, 4), round(y / KY, 4)]

japan = [shape(f['geometry']) for f in json.load(open(sys.argv[1]))['features'] if f['properties']['nam_ja'] in ('北海道', '青森県')]
hokkaido = max((p for g in japan for p in g.geoms), key=lambda g: g.area)
FRAME = box(131, 41, 162, 56)
north = [shape(f['geometry']).buffer(0).intersection(box(131, 45.75, 162, 56)).simplify(0.01) for f in json.load(open(sys.argv[2]))['features']]

# 海岸そのものの長さ
ring = list(hokkaido.exterior.coords)[:-1]
near = lambda q: min(range(len(ring)), key=lambda i: math.hypot((ring[i][0] - q[0]) * KX, (ring[i][1] - q[1]) * KY))
a, b = near((145.583, 43.336)), near((141.678, 45.418))
coast = km(LineString(ring[b:a + 1]))
print('海岸の長さ km', round(coast.length))

# 飛ぶ目安: 8km より狭い入り江や砂嘴の内側を埋めた陸の、少し沖
R, OFF = 8, 0.3
hull = km(hokkaido).buffer(R).buffer(-R + OFF)
out = hull.exterior
A, B = Point(145.583 * KX, 43.336 * KY), Point(141.678 * KX, 45.418 * KY)
pa, pb = out.project(A), out.project(B)
def walk(p, q, sign):
    L = out.length; d = (q - p) * sign % L
    return [out.interpolate((p + sign * d * i / n) % L) for n in [int(d / 0.5)] for i in range(n + 1)]
line = min((walk(pa, pb, 1), walk(pa, pb, -1)), key=len)
line = LineString(line)
print('目安の線の長さ km', round(line.length))
line = line.simplify(0.05)

land = km(unary_union(japan + north).buffer(0))
sea = []
# 元の海岸線は100万分の1で、岬の先を数百メートル削ることがある。面を岸から離し、薄い所から重ねて、突端と波打ち際を写真のまま残す。
for d in (0.3, 0.45, 0.65, 0.95, 1.5, 2.5):
    g = km(FRAME).difference(land.buffer(d)).simplify(0.03 + d / 12)
    polys = g.geoms if hasattr(g, 'geoms') else [g]
    sea.append([[[deg(*p) for p in r.coords] for r in [q.exterior, *q.interiors] if LineString(r.coords).length > 8] for q in polys if q.area > 30])
json.dump({'line': [deg(*p) for p in line.coords], 'coast_km': round(coast.length), 'sea': sea}, open(sys.argv[3], 'w'), separators=(',', ':'))
print(len(line.coords), 'points')
