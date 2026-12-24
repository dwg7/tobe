"""日本中の線路を、道を引ける網にする。
入力: 国土数値情報 鉄道データ(国土交通省、CC BY 4.0)の RailroadSection と Station の GeoJSON、地球地図日本の都道府県 GeoJSON。
出力: data/rail.json
  station [[駅名, 都道府県の番号, 節の番号], …]
  node    節の位置。1万分の1度の整数で、前の節との差 [経度, 緯度, …]
  edge    [節, 節, 種類, 重さの分類, 途中の点(前の点との差)] 種類は 0 新幹線、1 JR、2 そのほか
  change  同じ駅の中の乗り換え [節, 節]
使い方: python3 -I tools/make-rail.py N02-24_RailroadSection.geojson N02-24_Station.geojson japan.geojson data/rail.json
"""
import json, math, sys
from collections import defaultdict
from shapely.geometry import LineString, Point, shape
from shapely.strtree import STRtree

# 特急や急行の通る、幹になる線。表にない線は、同じ道のりなら後回しにする。
MAIN = set('函館線 千歳線 室蘭線 石勝線 根室線 宗谷線 石北線 海峡線 東北線 常磐線 高崎線 上越線 信越線 羽越線 奥羽線 白新線 総武線 外房線 内房線 中央線 篠ノ井線 東海道線 北陸線 湖西線 高山線 紀勢線 関西線 阪和線 山陽線 山陰線 福知山線 伯備線 本四備讃線 予讃線 土讃線 高徳線 鹿児島線 日豊線 長崎線 佐世保線 久大線 豊肥線'.split())
sections, stations, prefs = (json.load(open(p))['features'] for p in sys.argv[1:4])
kind = lambda p: 0 if p['N02_002'] == '1' else 1 if p['N02_002'] == '2' else 2
key = lambda c: (round(c[0], 5), round(c[1], 5))

links = defaultdict(list)                                                   # 点 → [(隣の点, 種類, 幹か, 線)]
for f in sections:
    c, p = [key(q) for q in f['geometry']['coordinates']], f['properties']
    if p['N02_001'] in ('13', '17'): continue                                # ケーブルカーと、線路のないもの
    # 函館線の小樽と長万部の間は、いまは特急が通らない
    main = p['N02_003'] in MAIN and not (p['N02_003'] == '函館線' and 140.28 < c[0][0] < 141.0 and 42.55 < c[0][1] < 43.23)
    links[c[0]].append((c[-1], kind(p), main, c)); links[c[-1]].append((c[0], kind(p), main, c[::-1]))

stop, group = {}, defaultdict(list)
for f in stations:
    c, p = [key(q) for q in f['geometry']['coordinates']], f['properties']
    at = next((q for q in (c[0], c[-1]) if q in links), None)
    if at is None: continue
    stop.setdefault((p['N02_005'], at), p['N02_005g']); group[p['N02_005g']].append(at)

keep = {n for n, l in links.items() if len(l) != 2 or l[0][1:3] != l[1][1:3]} | {n for _, n in stop}
ids = {n: i for i, n in enumerate(sorted(keep))}
best = {}
for a in ids:
    for b, k, m, line in links[a]:
        path, prev = list(line), a
        while b not in ids:
            nxt = [l for l in links[b] if l[3] != path[-len(l[3]):][::-1]] or links[b][:1]
            if len(nxt) != 1: nxt = nxt[:1]
            b, line = nxt[0][0], nxt[0][3]; path += line[1:]
        if a == b: continue
        x = min((ids[a], ids[b], 0), (ids[b], ids[a], 1)); n = LineString(path).length
        if (x[0], x[1], k) not in best or best[x[0], x[1], k][0] > n: best[x[0], x[1], k] = (n, m, path[::-1] if x[2] else path)

E4 = lambda c: (round(c[0] * 1e4), round(c[1] * 1e4))
def steps(points, start=(0, 0)):
    out = []
    for q in points: out += [q[0] - start[0], q[1] - start[1]]; start = q
    return out
edge = []
for (a, b, k), (n, m, path) in sorted(best.items()):
    q = [E4(c) for c in LineString(path).simplify(0.00012).coords]
    edge.append([a, b, k, int(m), steps(q[1:-1], q[0])])

shapes = [(f['properties'], shape(f['geometry'])) for f in prefs]; tree = STRtree([g for _, g in shapes])
order = {f"{n}": i + 1 for i, n in enumerate('北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split())}
def pref(at):
    v = shapes[tree.nearest(Point(at))][0]
    return next(order[x] for x in v.values() if x in order) if any(x in order for x in v.values()) else v
station = [[name, pref(at), ids[at]] for name, at in sorted(stop)]
change = sorted({(min(ids[a], ids[b]), max(ids[a], ids[b])) for g in group.values() for a in g[:1] for b in g if a != b})
json.dump({'station': station, 'node': steps([E4(n) for n in sorted(keep)]), 'edge': edge, 'change': change}, open(sys.argv[4], 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(station), len(ids), len(edge), len(change))
