#!/usr/bin/env python3
"""Put the real gas stations, repair shops and restaurants in data/{stations,shops,restaurants}-raw.json (OpenStreetMap) on the map;
write public/places.js.

Each stays as close as it can to its true spot while keeping its drawing off the roads and the other buildings; where they are packed
together the buildings are drawn smaller. Stations go first, always full size. Invented ones from homes.js are kept only where no real one is near.
Run after build_homes.py. public/makemap.js does the same for places the player picks.
"""
import json
import math
import pathlib
import re
from collections import Counter, defaultdict

from build_map import S, W, N, E, road_class

ROOT = pathlib.Path(__file__).resolve().parent.parent
MY = 111195                                     # must match World in map.js
MX = MY * math.cos(math.radians((S + N) / 2))
WIDTH, HEIGHT = (E - W) * MX, (N - S) * MY
CELL = 100
HALF_WIDTH = {"residential": 4.5, "tertiary": 5.5, "secondary": 7, "primary": 8, "trunk": 9, "motorway": 9, "link": 4}     # as drawn
SIZES = [(1, 30), (0.75, 35), (0.55, 45), (0.4, 70), (0.3, 160)]        # scale, and how far it may move to fit
LOT = 17                                        # rough radius of a full-size lot
STATION_LOT = 20
KEEP_INVENTED, KEEP_SHOP = 1600, 2500           # metres from the nearest other restaurant or station, or repair shop

# Dishes are named in game.js. First match wins for names; every cuisine counts.
CUISINES = {
    "burger": ["burger", "fries"], "american": ["burger", "sandwich", "steak"], "sandwich": ["sandwich"], "deli": ["sandwich"], "chicken": ["chicken", "fries"],
    "wings": ["chicken"], "mexican": ["taco", "burrito"], "tex-mex": ["taco", "burrito"], "tacos": ["taco"], "pizza": ["pizza"], "coffee_shop": ["coffee"],
    "chinese": ["noodles", "takeout"], "asian": ["noodles", "takeout"], "mongolian_grill": ["noodles"], "donut": ["donut", "coffee"], "seafood": ["shrimp"],
    "cajun": ["shrimp"], "barbecue": ["bbq"], "texan": ["bbq"], "sushi": ["sushi"], "japanese": ["sushi", "noodles"], "hibachi": ["takeout"], "vietnamese": ["noodles"],
    "noodle": ["noodles"], "thai": ["noodles", "curry"], "italian": ["pasta", "pizza"], "juice": ["smoothie"], "smoothie": ["smoothie"], "breakfast": ["pancakes"],
    "pancake": ["pancakes"], "mediterranean": ["wrap", "salad"], "turkish": ["wrap"], "greek": ["wrap", "salad"], "bubble_tea": ["tea"], "tea": ["tea"], "ice_cream": ["icecream"],
    "grill": ["burger", "steak"], "bar_and_grill": ["burger", "chicken"], "steak_house": ["steak"], "steak": ["steak"], "salad": ["salad"], "indian": ["curry"],
    "nepalese": ["curry"], "bagel": ["bagel", "coffee"], "bakery": ["donut", "coffee"], "korean": ["takeout", "bbq"], "tofu": ["takeout"], "sausage": ["hotdog"],
    "hot_dog": ["hotdog", "fries"], "hawaiian": ["takeout"], "soda": ["smoothie"], "irish": ["burger", "fries"], "french": ["sandwich", "coffee"],
}
NAMES = [("pho ", ["noodles"]), ("noodle", ["noodles"]), ("pacific", ["noodles", "sushi"]), ("pizza", ["pizza", "pasta"]), ("wrap", ["wrap", "salad"]), ("donut", ["donut", "coffee"]),
         ("salata", ["salad"]), ("chopshop", ["salad", "sandwich"]), ("newk", ["sandwich", "salad"]), ("steak", ["steak"]), ("western", ["steak"]), ("lonesome", ["steak"]),
         ("garcia", ["taco", "burrito"]), ("rosa", ["taco", "burrito"]), ("betos", ["taco", "burrito"]), ("mojito", ["taco"]), ("barbe", ["bbq"]), ("bbq", ["bbq"]),
         ("egg", ["pancakes", "coffee"]), ("seven mile", ["pancakes", "coffee"]), ("caterina", ["pasta"]), ("sonic", ["burger", "hotdog"]), ("cafe", ["sandwich", "coffee"])]


def dishes(t):
    found = [d for c in re.split(r"[;,]\s*", t.get("cuisine", "")) for d in CUISINES.get(c, [])]
    if not found:
        name = (t["name"] + " ").lower()
        found = next((d for word, d in NAMES if word in name), ["coffee"] if t["amenity"] == "cafe" else ["burger", "fries"])
    return list(dict.fromkeys(found))


def xy(lat, lon):
    return (lon - W) * MX, (lat - S) * MY


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    q = dx * dx + dy * dy
    t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / q)) if q else 0
    return math.hypot(px - ax - dx * t, py - ay - dy * t)


roads = defaultdict(list)
for e in json.loads((ROOT / "data/osm-raw.json").read_text())["elements"]:
    t = e.get("tags", {})
    if e["type"] != "way" or not ("highway" in t or t.get("railway") == "rail"):
        continue
    half = HALF_WIDTH[road_class(t["highway"])] if "highway" in t else 2
    line = [xy(p["lat"], p["lon"]) for p in e["geometry"] if p]
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        for cx in range(int((min(ax, bx) - 30) // CELL), int((max(ax, bx) + 30) // CELL) + 1):
            for cy in range(int((min(ay, by) - 30) // CELL), int((max(ay, by) + 30) // CELL) + 1):
                roads[cx, cy].append((ax, ay, bx, by, half))

homes_js = (ROOT / "public/homes.js").read_text()
read = lambda name: json.loads(re.search(rf"const {name} = (\[.*?\]);\n", homes_js, re.S)[1])
fixed = []
on_map = lambda x, y: 30 < x < WIDTH - 30 and 30 < y < HEIGHT - 30

placed, moved = [], []


def fits(x, y, scale, lot=LOT):
    r = lot * scale
    return (all(seg_dist(x, y, *s[:4]) >= s[4] + r for s in roads[int(x // CELL), int(y // CELL)])
            and all(math.hypot(x - a, y - b) >= r + q for a, b, q in fixed) and all(math.hypot(x - p[0], y - p[1]) >= r + LOT * p[2] for p in placed))


def find_spot(x, y, sizes, lot=LOT):
    ring = lambda r: [(x + r * math.cos(2 * math.pi * i / 16), y + r * math.sin(2 * math.pi * i / 16)) for i in range(16 if r else 1)]
    return next(((a, b, scale) for scale, far in sizes for r in range(0, far + 1, 3) for a, b in ring(r) if fits(a, b, scale, lot)), None)


def address(t):
    return f"{t['addr:housenumber']} {t['addr:street']}" if "addr:housenumber" in t and "addr:street" in t else ""


# --- Gas stations ---
stations, shops, shifts, seen = [], [], [], []


def load(name):
    raw = json.loads((ROOT / f"data/{name}-raw.json").read_text())["elements"]
    return [(e["tags"], *xy(e.get("center", e)["lat"], e.get("center", e)["lon"])) for e in raw]


raw = load("stations")
for t, x, y in sorted(raw, key=lambda s: "name" not in s[0]):                 # named first, as some are mapped twice
    name = t.get("name") or t.get("brand") or ""
    if t.get("access") == "private" or "propane" in name.lower() or not on_map(x, y) or any(math.hypot(x - a, y - b) < 45 for a, b in seen):
        continue
    seen.append((x, y))
    spot = find_spot(x, y, [(1, 90)], STATION_LOT)
    if not spot:
        print("no room:", name or "unnamed station")
        continue
    stations.append((round(spot[0], 1), round(spot[1], 1), None, re.sub("^Quicktrip$", "QuikTrip", name.strip()), address(t)))
    fixed.append((*spot[:2], STATION_LOT + 1))
    shifts.append(math.hypot(spot[0] - x, spot[1] - y))
real_stations = len(stations)
for x, y, deg in read("STATION_DATA"):
    if all(math.hypot(x - p[0], y - p[1]) >= KEEP_INVENTED for p in stations):
        stations.append((x, y, deg, "", ""))
        fixed.append((x, y, STATION_LOT + 1))

# --- Repair shops ---
for t, x, y in load("shops"):
    spot = on_map(x, y) and find_spot(x, y, [(1, 90)], STATION_LOT)
    if spot:
        shops.append((round(spot[0], 1), round(spot[1], 1), None, t.get("name", "").strip(), address(t)))
        fixed.append((*spot[:2], STATION_LOT + 1))
real_shops = len(shops)
for x, y, deg in read("SHOP_DATA"):
    if all(math.hypot(x - p[0], y - p[1]) >= KEEP_SHOP for p in shops) and all(math.hypot(x - a, y - b) >= 45 for a, b, _ in fixed):
        shops.append((x, y, deg, "", ""))
        fixed.append((x, y, STATION_LOT + 1))
print(f"{real_shops} real repair shops, {len(shops) - real_shops} invented kept")

# --- Restaurants ---
raw, found = json.loads((ROOT / "data/restaurants-raw.json").read_text())["elements"], []
for e in raw:
    t, c = e["tags"], e.get("center", e)
    if not t.get("name"):
        continue
    x, y = xy(c["lat"], c["lon"])
    if not on_map(x, y):
        continue
    key = re.sub(r"[^a-z0-9]", "", t["name"].lower())[:10]
    if any(key == k and math.hypot(x - a, y - b) < 150 for a, b, k, _ in found):          # mapped twice
        continue
    found.append((x, y, key, t))

for x, y, _, t in found:
    spot = find_spot(x, y, SIZES)
    if not spot:
        print("no room:", t["name"])
        continue
    placed.append((round(spot[0], 1), round(spot[1], 1), spot[2], t["name"].strip(), dishes(t), address(t)))
    moved.append(math.hypot(spot[0] - x, spot[1] - y))

real = len(placed)
for x, y, _ in read("RESTAURANT_DATA"):
    if all(math.hypot(x - p[0], y - p[1]) >= KEEP_INVENTED for p in placed):
        placed.append((x, y, 1, "", [], ""))

dump = lambda v: json.dumps(v, separators=(",", ":"), ensure_ascii=False)
(ROOT / "public/places.js").write_text(
    "// (c) OpenStreetMap contributors, ODbL, with a few invented ones to fill gaps. Built by tools/build_places.py\n"
    "// x, y, scale, name, dishes, address\nconst REAL_RESTAURANTS = " + dump(placed) + ";\n"
    "// x, y, street direction (invented ones only), name, address\nconst REAL_STATIONS = " + dump(stations) + ";\n"
    "// the same for repair shops\nconst REAL_SHOPS = " + dump(shops) + ";\n")
moved.sort()
print(f"{real} real, {len(placed) - real} invented kept. Moved: median {moved[len(moved) // 2]:.0f} m, 90% within {moved[int(len(moved) * .9)]:.0f} m, most {moved[-1]:.0f} m. "
      f"Sizes {dict(Counter(p[2] for p in placed))}\nDishes {Counter(d for p in placed for d in p[4]).most_common()}")
shifts.sort()
print(f"{real_stations} real stations, {len(stations) - real_stations} invented kept. Moved: median {shifts[len(shifts) // 2]:.0f} m, 90% within {shifts[int(len(shifts) * .9)]:.0f} m, most {shifts[-1]:.0f} m")
