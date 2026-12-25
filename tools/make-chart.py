"""天気図の陸を作る: Natural Earth 50m(パブリックドメイン)を、地球儀で見える南緯40度から北だけに切る。
使い方: python3 -I tools/make-chart.py ne_50m_land.geojson data/chart.json
"""
import json, sys
from shapely.geometry import shape, box
from shapely.ops import unary_union
land = unary_union([shape(f['geometry']).buffer(0) for f in json.load(open(sys.argv[1]))['features']])
wide = land.intersection(box(-180, -40, 180, 90)).simplify(0.04)
out = [[[[round(x, 2), round(y, 2)] for x, y in r.coords] for r in [p.exterior, *p.interiors]] for p in wide.geoms if p.area > 0.01]
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
