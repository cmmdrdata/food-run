#!/usr/bin/env python3
"""Place invented gas stations, restaurants, repair shops and houses along real streets; write public/homes.js.

Each home faces its street and keeps clear of other roads, rails, water, parks,
shops, industry and other homes. Output is x, y (decimetres from the map's SW
corner) and the compass heading towards the street, repeated.
"""
import json
import math
import pathlib
import random
from collections import defaultdict

from build_map import S, W, N, E, area_kind, road_class, stitch

ROOT = pathlib.Path(__file__).resolve().parent.parent
MY = 111195                                     # must match World in map.js
MX = MY * math.cos(math.radians((S + N) / 2))
WIDTH, HEIGHT = (E - W) * MX, (N - S) * MY
SPACING, SETBACK, CELL = 19, 18.5, 60
HALF_WIDTH = {"residential": 4.5, "tertiary": 5.5, "secondary": 7, "primary": 8,
              "trunk": 12, "motorway": 16, "link": 5}
LINE_HALF = {"rail": 8, "river": 12, "stream": 4, "canal": 8, "runway": 80, "taxiway": 30}
STATION_SETBACK, STATION_BODY, STATION_GAP = 27, 17, 1000
SHOP_GAP = 2500                                 # metres between repair shops
RESTAURANT_GAP = 400                            # metres between restaurants; same lot size as a station
BODY = 8.5                                      # rough radius of a house


def pt(p):
    return ((p["lon"] - W) * MX, (p["lat"] - S) * MY)


def seg_dist(px, py, s):
    ax, ay, bx, by = s[:4]
    dx, dy = bx - ax, by - ay
    q = dx * dx + dy * dy
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / q)) if q else 0
    return math.hypot(px - ax - dx * t, py - ay - dy * t)


def inside(x, y, rings):
    odd = False
    for r in rings:
        for (ax, ay), (bx, by) in zip(r, r[1:] + r[:1]):
            if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                odd = not odd
    return odd


def main():
    raw = json.loads((ROOT / "data/osm-raw.json").read_text())
    segs, areas, streets = defaultdict(list), defaultdict(list), []
    main_roads = []

    def cells(x0, y0, x1, y1, pad=0):
        for cx in range(int((min(x0, x1) - pad) // CELL), int((max(x0, x1) + pad) // CELL) + 1):
            for cy in range(int((min(y0, y1) - pad) // CELL), int((max(y0, y1) + pad) // CELL) + 1):
                yield cx, cy

    for e in raw["elements"]:
        t = e.get("tags", {})
        if e["type"] == "relation":
            flat = stitch([[pt(p) for p in m["geometry"] if p] for m in e["members"] if m.get("geometry")])
            rings = [list(zip(r[::2], r[1::2])) for r in flat]
        else:
            line = [pt(p) for p in e["geometry"] if p]
            rings = [line]
            half = None
            if "highway" in t:
                half = HALF_WIDTH[road_class(t["highway"])]
                if t["highway"] in ("residential", "living_street") and t.get("access") not in ("private", "no"):
                    streets.append(line)
                if t["highway"] in ("tertiary", "secondary", "primary"):
                    main_roads.append(line)
            else:
                half = LINE_HALF.get(t.get("railway") or t.get("waterway") or t.get("aeroway"))
            if half:
                for (ax, ay), (bx, by) in zip(line, line[1:]):
                    for c in cells(ax, ay, bx, by, half + STATION_BODY):
                        segs[c].append((ax, ay, bx, by, half))
                continue
        if area_kind(t) and rings:
            xs = [x for r in rings for x, _ in r]
            ys = [y for r in rings for _, y in r]
            for c in cells(min(xs), min(ys), max(xs), max(ys)):
                areas[c].append((area_kind(t), rings))

    # Gas stations: spread out along main roads, on clear ground
    spots = []
    for line in main_roads:
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            length = math.hypot(bx - ax, by - ay)
            for k in range(int(length // 40)):
                f = (k + 0.5) * 40 / length
                ux, uy = (bx - ax) / length, (by - ay) / length
                for side in (1, -1):
                    ox, oy = -uy * side, ux * side
                    spots.append((ax + (bx - ax) * f + ox * STATION_SETBACK,
                                  ay + (by - ay) * f + oy * STATION_SETBACK, ox, oy))
    random.Random(7).shuffle(spots)
    # Restaurants use the same rules, closer together, shopping areas first
    def in_shops(s):
        return any(kind == "shops" and inside(s[0], s[1], r) for kind, r in areas[int(s[0] // CELL), int(s[1] // CELL)])

    def clear(x, y):
        c = (int(x // CELL), int(y // CELL))
        return (60 < x < WIDTH - 60 and 60 < y < HEIGHT - 60
                and not any(seg_dist(x, y, s) < s[4] + STATION_BODY for s in segs[c])
                and not any(kind in ("water", "green") and inside(x, y, r) for kind, r in areas[c]))

    stations, restaurants = [], []
    for x, y, ox, oy in spots:
        if any(math.hypot(x - s[0], y - s[1]) < STATION_GAP for s in stations):
            continue
        if clear(x, y):
            stations.append((x, y, round(math.degrees(math.atan2(-ox, -oy))) % 360))
    for x, y, ox, oy in sorted(spots, key=in_shops, reverse=True):
        if any(math.hypot(x - s[0], y - s[1]) < 45 for s in stations):
            continue
        if any(math.hypot(x - s[0], y - s[1]) < RESTAURANT_GAP for s in restaurants):
            continue
        if clear(x, y):
            restaurants.append((x, y, round(math.degrees(math.atan2(-ox, -oy))) % 360))
    shops = []
    for x, y, ox, oy in spots:
        if any(math.hypot(x - s[0], y - s[1]) < 45 for s in stations + restaurants):
            continue
        if any(math.hypot(x - s[0], y - s[1]) < SHOP_GAP for s in shops):
            continue
        if clear(x, y):
            shops.append((x, y, round(math.degrees(math.atan2(-ox, -oy))) % 360))

    homes, near = [], defaultdict(list)
    for line in streets:
        nxt, gone = 13.0, 0.0
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            length = math.hypot(bx - ax, by - ay)
            while length and nxt <= gone + length:
                f = (nxt - gone) / length
                ux, uy = (bx - ax) / length, (by - ay) / length
                for side in (1, -1):
                    ox, oy = -uy * side, ux * side
                    x, y = ax + (bx - ax) * f + ox * SETBACK, ay + (by - ay) * f + oy * SETBACK
                    if not (10 < x < WIDTH - 10 and 10 < y < HEIGHT - 10):
                        continue
                    c = (int(x // CELL), int(y // CELL))
                    if any(seg_dist(x, y, s) < s[4] + BODY for s in segs[c]):
                        continue
                    if any(math.hypot(x - hx, y - hy) < 16.5 for cx in (-1, 0, 1) for cy in (-1, 0, 1)
                           for hx, hy in near.get((c[0] + cx, c[1] + cy), ())):
                        continue
                    if any(math.hypot(x - s[0], y - s[1]) < 32 for s in stations + restaurants + shops):
                        continue
                    if any(inside(x, y, r) for _, r in areas[c]):
                        continue
                    near[c].append((x, y))
                    homes += [round(x * 10), round(y * 10), round(math.degrees(math.atan2(-ox, -oy))) % 360]
                nxt += SPACING
            gone += length

    dest = ROOT / "public/homes.js"
    dest.write_text("// Invented homes, gas stations, restaurants and repair shops on real streets, by tools/build_homes.py\n"
                    "const HOME_DATA = " + json.dumps(homes, separators=(",", ":")) + ";\n"
                    "const STATION_DATA = " + json.dumps([[round(x, 1), round(y, 1), h] for x, y, h in stations]) + ";\n"
                    "const RESTAURANT_DATA = " + json.dumps([[round(x, 1), round(y, 1), h] for x, y, h in restaurants]) + ";\n"
                    "const SHOP_DATA = " + json.dumps([[round(x, 1), round(y, 1), h] for x, y, h in shops]) + ";\n")
    print(f"{len(stations)} gas stations, {len(restaurants)} restaurants, {len(shops)} repair shops, {len(homes) // 3} homes, {dest.stat().st_size / 1e6:.1f} MB")


main()
