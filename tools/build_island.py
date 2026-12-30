#!/usr/bin/env python3
"""Make up a lake town with an island that has no bridge; write public/island/{mapdata,homes,addresses}.js.

Same formats as the Fort Worth files, plus MAP_DATA.start, .island, .docks and .trees. Everything here is invented.
The island's streets are numbered after the mainland's (index >= scc), so cars can never be sent there.
"""
import json
import math
import pathlib
import random
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
RNG = random.Random(11)
W, H = 9000, 7200                                   # metres
S, WEST, SCALE, MY = 30.0, -100.0, 1e6, 111195
N = S + H / MY
MX = MY * math.cos(math.radians((S + N) / 2))
EAST = WEST + W / MX
CLASSES = ["residential", "tertiary", "secondary", "primary", "trunk", "motorway", "link"]
MPH = [25, 35, 40, 45]
HALF = [4.5, 5.5, 7, 8]
CELL = 60
ISLE = (6350, 3650)

ROWS = ["Lakeshore Drive", "Heron Lane", "Driftwood Street", "Pelican Way", "Willow Bend", "Sandpiper Street", "Anchor Lane", "Cattail Court",
        "Harbor Avenue", "Birch Street", "Juniper Lane", "Magnolia Street", "Dogwood Drive", "Sycamore Street", "Laurel Lane", "Aspen Way",
        "Lake Highway", "Orchard Street", "Meadow Lane", "Clover Street", "Foxglove Drive", "Prairie Street", "Quail Run", "Bluebird Lane",
        "Mill Road", "Cooper Street", "Mason Lane", "Weaver Street", "Tanner Drive", "Fletcher Street", "Potter Lane", "Sawyer Street",
        "Ridge Road", "Summit Street", "Hillcrest Lane", "Valley View Drive", "Canyon Street", "Overlook Lane"]
CROSS = ["Boathouse Road", "Alder Street", "Bay Street", "Cedar Street", "Dune Lane", "Regatta Road", "Elm Street", "Fern Lane", "Grove Street", "Hazel Lane",
         "Marina Boulevard", "Iris Street", "Jetty Lane", "Kestrel Street", "Lilac Lane", "Main Street", "Maple Street", "Nautical Lane", "Oak Street", "Pine Lane",
         "Schoolhouse Road", "Quarry Street", "Rose Lane", "Spruce Street", "Tidewater Lane", "Lighthouse Road", "Union Street", "Violet Lane", "Walnut Street", "Yarrow Lane",
         "Park Road", "Zinnia Street", "Mallard Lane", "Osprey Street"]


def shore(y):
    return 3900 + 260 * math.sin(y / 900 + 0.6) + 150 * math.sin(y / 410 + 2) + 55 * math.sin(y / 170)


def town(u, v):
    """u metres inland from the shore, v metres along it: streets follow the shore near the water and straighten out inland"""
    k = math.exp(-u / 1300)
    return shore(v) * k + 3900 * (1 - k) - u, v + 22 * math.sin(u / 330 + v / 700)


def isle(t, k):
    """A point on the island: angle t, k = 1 at the shore, 0 in the middle"""
    r = 830 * (1 + 0.16 * math.cos(2 * t + 0.7) + 0.09 * math.sin(3 * t + 1) + (0.045 * math.sin(7 * t) + 0.02 * math.sin(13 * t + 2)) * k ** 4)
    return ISLE[0] + 1.3 * r * k * math.cos(t), ISLE[1] + r * k * math.sin(t)


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    q = dx * dx + dy * dy
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / q)) if q else 0
    return math.hypot(px - ax - dx * t, py - ay - dy * t)


def inside(x, y, ring):
    odd = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            odd = not odd
    return odd


# --- Streets: (class, name, [(key, x, y), ...]). Shared keys are junctions. ---
streets, isle_streets = [], []


def cls_row(i):
    return {0: 1, 8: 2, 16: 3, 24: 1, 32: 1}.get(i, 0)


def cls_cross(j):
    return {0: 1, 5: 1, 10: 2, 15: 1, 20: 1, 25: 2, 30: 1}.get(j, 0)


def u_of(i):
    return 70 + 104 * i


def v_of(j):
    return 120 + 212 * j


PARKS = [(900, 1650, 2480, 3080), (1810, 2520, 5050, 5880), (2650, 3400, 1200, 1980), (180, 860, 5470, 6060)]      # u, u, v, v


def in_park(u, v):
    return any(a - 5 < u < b + 5 and c - 5 < v < d + 5 for a, b, c, d in PARKS)


def link(fixed, a, b, along_v, cls, name):
    pts, steps = [], max(2, round((b - a) / 35))
    for s in range(steps + 1):
        w = a + (b - a) * s / steps
        u, v = (fixed, w) if along_v else (w, fixed)
        pts.append(((round(u), round(v)), *town(u, v)))
    if all(60 < x < W and 40 < y < H - 40 for _, x, y in pts):
        streets.append((cls, name, pts))


for i, name in enumerate(ROWS):
    for j in range(len(CROSS) - 1):
        c, mid = cls_row(i), (u_of(i), (v_of(j) + v_of(j + 1)) / 2)
        if c or not (in_park(*mid) or RNG.random() < 0.13):
            link(u_of(i), v_of(j), v_of(j + 1), True, c, name)
for j, name in enumerate(CROSS):
    for i in range(len(ROWS) - 1):
        c, mid = cls_cross(j), ((u_of(i) + u_of(i + 1)) / 2, v_of(j))
        if c or not (in_park(*mid) or RNG.random() < 0.3):
            link(v_of(j), u_of(i), u_of(i + 1), False, c, name)

TAU = 2 * math.pi
RINGS = [(0.87, "Island Loop", 144), (0.62, "Cedar Hollow Road", 96), (0.36, "Pine Circle", 72)]
for k, name, n in RINGS:
    pts = [(("r", k, m % n * 720 // n), *isle(TAU * m / n, k)) for m in range(n + 1)]
    isle_streets.append((0, name, pts))
LANES = [("Ferry Street", 180, 0.36, 0.87), ("Loon Lane", 45, 0.36, 0.87), ("Otter Trail", 110, 0.62, 0.87), ("Fern Hollow Lane", 235, 0.36, 0.87),
         ("Bayberry Lane", 300, 0.36, 0.87), ("Moss Lane", 0, 0.62, 0.87), ("Owl Lane", 150, 0.36, 0.62), ("Chapel Lane", 75, 0.36, 0.62)]
for name, deg, a, b in LANES:
    pts = []
    for s in range(13):
        k, bend = a + (b - a) * s / 12, 5 * math.sin(math.pi * s / 12)
        key = ("r", a, deg * 2) if s == 0 else ("r", b, deg * 2) if s == 12 else (name, s)
        pts.append((key, *isle(math.radians(deg + bend), k)))
    isle_streets.append((0, name, pts))

# Keep the mainland streets that all join up
adj = defaultdict(set)
for _, _, p in streets:
    for a, b in zip(p, p[1:]):
        adj[a[0]].add(b[0])
        adj[b[0]].add(a[0])
seen, stack = {(70, v_of(10))}, [(70, v_of(10))]
while stack:
    for m in adj[stack.pop()]:
        if m not in seen:
            seen.add(m)
            stack.append(m)
streets = [s for s in streets if s[2][0][0] in seen]

index, nodes = {}, []


def lonlat(x, y):
    return [round(x / MX * SCALE), round(y / MY * SCALE)]


def number(street_list):
    out = []
    for cls, name, p in street_list:
        for key, x, y in p:
            if key not in index:
                index[key] = len(index)
                nodes.extend(lonlat(x, y))
        out.append([cls, 0, MPH[cls], names.index(name), [index[key] for key, _, _ in p]])
    return out


names = sorted({s[1] for s in streets + isle_streets})
roads = number(streets)
scc = len(index)
roads += number(isle_streets)

# --- Ground ---
flat = lambda ring: [v for x, y in ring for v in lonlat(x, y)]
ys = range(150, H - 149, 30)
coast = [(shore(y), y) for y in ys]
north = [(x, H - 170 - 80 * math.sin(x / 480) - 40 * math.sin(x / 170)) for x in range(4600, W - 200, 60)]
east = [(W - 220 - 90 * math.sin(y / 600) - 40 * math.sin(y / 210), y) for y in range(H - 260, 250, -60)]
south = [(x, 190 + 70 * math.sin(x / 530) + 35 * math.sin(x / 190)) for x in range(W - 260, 4500, -60)]
lake = coast + north + east + south
outline = [isle(TAU * m / 240, 1) for m in range(240)]
grass = [isle(TAU * m / 240, 1 - 13 / 900) for m in range(240)]
inland = [(shore(y) - 26, y) for y in range(0, H + 1, 30)]
wood = inland + [(W, H), (W, 0)]
park_rings = []
for a, b, c, d in PARKS:
    a, b, c, d = a - 60, b + 60, c + 25, d - 25
    ring = [town(u, c) for u in range(a, b, 40)] + [town(b, v) for v in range(c, d, 40)] + \
        [town(u, d) for u in range(b, a, -40)] + [town(a, v) for v in range(d, c, -40)]
    park_rings.append(ring)
shops_uv = [(95, 470, v_of(9) + 30, v_of(11) - 30), (930, 1290, v_of(14) + 30, v_of(17) - 30), (1760, 2080, v_of(4) + 20, v_of(6) - 20), (930, 1250, v_of(24) + 20, v_of(26) - 20)]
shop_rings = [[town(a, c), town((a + b) / 2, c), town(b, c), town(b, (c + d) / 2), town(b, d), town((a + b) / 2, d), town(a, d), town(a, (c + d) / 2)]
              for a, b, c, d in shops_uv]
areas = [["shops", [flat(r)]] for r in shop_rings] + [["green", [flat(wood)]]] + [["green", [flat(r)]] for r in park_rings] + \
    [["water", [flat(lake + lake[:1]), flat(outline + outline[:1])]], ["sand", [flat(outline + outline[:1])]], ["land", [flat(grass)]]]

# --- What is near what ---
near_roads = defaultdict(list)
for cls, _, p in streets + isle_streets:
    for (_, ax, ay), (_, bx, by) in zip(p, p[1:]):
        for cx in range(int((min(ax, bx) - 30) // CELL), int((max(ax, bx) + 30) // CELL) + 1):
            for cy in range(int((min(ay, by) - 30) // CELL), int((max(ay, by) + 30) // CELL) + 1):
                near_roads[cx, cy].append((ax, ay, bx, by, HALF[cls]))


def off_road(x, y, gap):
    return all(seg_dist(x, y, *s[:4]) >= s[4] + gap for s in near_roads[int(x // CELL), int(y // CELL)])


def facing(ox, oy):
    return round(math.degrees(math.atan2(-ox, -oy))) % 360


def walk(p, first, step):
    """Points every `step` metres: x, y and the unit vector along the street"""
    nxt, gone = first, 0.0
    for (_, ax, ay), (_, bx, by) in zip(p, p[1:]):
        length = math.hypot(bx - ax, by - ay)
        while length and nxt <= gone + length:
            f = (nxt - gone) / length
            yield ax + (bx - ax) * f, ay + (by - ay) * f, (bx - ax) / length, (by - ay) / length, nxt
            nxt += step
        gone += length


# --- Businesses on the main roads ---
spots = [(x - uy * s * 27, y + ux * s * 27, -uy * s, ux * s) for cls, _, p in streets if cls
         for x, y, ux, uy, _ in walk(p, 40, 40) for s in (1, -1)]
RNG.shuffle(spots)
blocked = [r for r in park_rings]


def lot(x, y):
    return 60 < x < W and 60 < y < H - 60 and x < shore(y) - 45 and off_road(x, y, 17) and not any(inside(x, y, r) for r in blocked)


def choose(candidates, gap, taken):
    out = []
    for x, y, ox, oy in candidates:
        if all(math.hypot(x - a, y - b) >= 45 for a, b, _ in taken) and all(math.hypot(x - a, y - b) >= gap for a, b, _ in out) and lot(x, y):
            out.append((round(x, 1), round(y, 1), facing(ox, oy)))
    return out


stations = choose(spots, 1000, [])
restaurants = choose(sorted(spots, key=lambda s: not any(inside(s[0], s[1], r) for r in shop_rings)), 330, stations)
shops = choose(spots, 2300, stations + restaurants)
business = stations + restaurants + shops

# --- Homes ---
homes, numbers, placed = [], [], defaultdict(list)


def free(x, y, gap):
    c = (int(x // CELL), int(y // CELL))
    return not any(math.hypot(x - a, y - b) < gap for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in placed.get((c[0] + i, c[1] + j), ()))


def place(x, y, heading, no):
    placed[int(x // CELL), int(y // CELL)].append((x, y))
    homes.extend([round(x * 10), round(y * 10), heading])
    numbers.append(no)


for cls, name, p in streets:
    if cls > 1:
        continue
    (u0, v0), row = p[0][0], name in ROWS
    for x, y, ux, uy, d in walk(p, 16, 20):
        for s in (1, -1):
            ox, oy = -uy * s, ux * s
            hx, hy = x + ox * 18.5, y + oy * 18.5
            if not (30 < hx and 20 < hy < H - 20 and hx < shore(hy) - 32) or not off_road(hx, hy, 8.5) or not free(hx, hy, 16.5):
                continue
            if any(math.hypot(hx - a, hy - b) < 32 for a, b, _ in business) or any(inside(hx, hy, r) for r in park_rings + shop_rings):
                continue
            place(hx, hy, facing(ox, oy), 100 + 2 * int(((v0 if row else u0) + d) / 10) + (s > 0))
mainland = len(numbers)

# The island: cottages in the woods, and bigger houses with docks along the water
kinds, home_street, docks, paths = [], [], [], []
for cls, name, p in isle_streets:
    loop = name == "Island Loop"
    for x, y, ux, uy, d in walk(p, 20, 1.5):
        for s in (1, -1):
            ox, oy = -uy * s, ux * s
            lakeside = loop and ox * (x - ISLE[0]) + oy * (y - ISLE[1]) > 0
            back = (27 if lakeside else 21) + 3 * math.sin(d / 37 + s)
            hx, hy = x + ox * back, y + oy * back
            if RNG.random() < 0.25 or not off_road(hx, hy, 11) or not free(hx, hy, 31 if lakeside else 27) or not inside(hx, hy, grass):
                continue
            kind = 2 if lakeside and RNG.random() < 0.65 else RNG.choice([0, 0, 1])
            place(hx, hy, (facing(ox, oy) + RNG.randint(-9, 9)) % 360, 10 + 2 * int(d / 14) + (s > 0))
            kinds.append(kind)
            home_street.append(names.index(name))
            if not lakeside or RNG.random() < 0.35:
                continue
            far = next((r for r in range(10, 170, 2) if not inside(hx + ox * r, hy + oy * r, outline)), None)
            if far:
                sx, sy = hx + ox * far, hy + oy * far
                docks.append([round(sx, 1), round(sy, 1), round(math.degrees(math.atan2(ox, oy))) % 360, RNG.choice([16, 20, 24]), RNG.choice([0, 1, 1, 2])])
                paths.append([round(v, 1) for v in (hx + ox * 8, hy + oy * 8, sx, sy)])
fy = v_of(15)
a = min(range(240), key=lambda m: outline[m][0])
ferry = [round(v, 1) for v in (shore(fy) + 34, fy, outline[a][0] - 34, outline[a][1])]
docks.append([round(shore(fy), 1), round(fy, 1), 90, 22, 0])
docks.append([round(outline[a][0], 1), round(outline[a][1], 1), 270, 22, 0])
for y in list(range(int(v_of(10)) - 110, int(v_of(10)) + 111, 22)):                  # marina
    docks.append([round(shore(y), 1), y, 90, 26, RNG.choice([1, 2])])

# --- Trees ---
trees, tree_cells = [], defaultdict(list)


def plant(x, y, gap):
    c = (int(x // CELL), int(y // CELL))
    if not off_road(x, y, 5) or not free(x, y, 15) or any(math.hypot(x - a, y - b) < gap for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in tree_cells.get((c[0] + i, c[1] + j), ())):
        return
    if any(math.hypot(x - q[0], y - q[1]) < 28 for q in business) or any(seg_dist(x, y, *q) < 4 for q in paths):
        return
    tree_cells[c].append((x, y))
    trees.extend([round(x), round(y), RNG.randint(24, 52)])


for _ in range(9000):
    t, k = RNG.uniform(0, TAU), math.sqrt(RNG.random()) * 0.97
    if k > 0.16 or RNG.random() < 0.15:
        plant(*isle(t, k), 9)
island_trees = len(trees) // 3
for ring in park_rings:
    xs, yy = [q[0] for q in ring], [q[1] for q in ring]
    for _ in range(1400):
        x, y = RNG.uniform(min(xs), max(xs)), RNG.uniform(min(yy), max(yy))
        if inside(x, y, ring) and math.sin(x / 90) + math.sin(y / 110 + 1) > -0.3:
            plant(x, y, 11)
for _ in range(9000):                                                                 # the far banks
    x, y = RNG.uniform(4350, W), RNG.choice([RNG.uniform(0, 330), RNG.uniform(H - 330, H), RNG.uniform(0, H)])
    if not inside(x, y, lake) and not inside(x, y, outline):
        plant(x, y, 11)

data = {
    "bbox": [S, WEST, round(N, 7), round(EAST, 7)], "scale": SCALE, "classes": CLASSES, "scc": scc, "nodes": nodes, "names": names, "roads": roads,
    "areas": areas, "lines": [],
    "start": [round(shore(v_of(10)) - 75), round(v_of(10))],
    "island": {"name": "Heron Island", "from": mainland, "kinds": kinds, "streets": home_street, "ring": [round(v, 1) for q in outline for v in q], "ferry": ferry},
    "docks": docks, "paths": paths, "trees": trees,
}
out = ROOT / "public/island"
dump = lambda v: json.dumps(v, separators=(",", ":"))
(out / "mapdata.js").write_text("// A made-up lake town and island, by tools/build_island.py\nconst MAP_DATA = " + dump(data) + ";\n")
(out / "homes.js").write_text("// Made up, by tools/build_island.py\nconst HOME_DATA = " + dump(homes) + ";\nconst STATION_DATA = " + dump(stations)
                              + ";\nconst RESTAURANT_DATA = " + dump(restaurants) + ";\nconst SHOP_DATA = " + dump(shops) + ";\n")
(out / "addresses.js").write_text("// Made up, by tools/build_island.py\nconst ZIP_CODES = [\"\"];\nconst HOUSE_NUMBERS = " + dump(numbers) + ";\nconst HOUSE_ZIPS = [];\n")
print(f"{len(roads)} roads, {scc} mainland nodes, {len(stations)} gas stations, {len(restaurants)} restaurants, {len(shops)} repair shops, "
      f"{mainland} mainland homes, {len(kinds)} island homes, {len(docks)} docks, {island_trees}+{len(trees) // 3 - island_trees} trees, crossing {ferry[2] - ferry[0]:.0f} m")
