"""天気図の陸を作る: Natural Earth 50m(パブリックドメイン)を、天気図の範囲だけに切る。
使い方: python3 -I tools/make-chart.py ne_50m_land.geojson data/chart.json
"""
import json, sys
from shapely.geometry import shape, box
from shapely.affinity import translate
from shapely.ops import unary_union
land = unary_union([shape(f['geometry']).buffer(0) for f in json.load(open(sys.argv[1]))['features']])
wide = unary_union([land, translate(land, 360)]).intersection(box(60, -20, 240, 80)).simplify(0.025)   # 180度の先は、180より大きい東経にする
out = [[[[round(x, 2), round(y, 2)] for x, y in r.coords] for r in [p.exterior, *p.interiors]] for p in wide.geoms if p.area > 0.01]
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
