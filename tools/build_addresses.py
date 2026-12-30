#!/usr/bin/env python3
"""Give each home an approximately true house number; write public/addresses.js.

Uses the US Census Bureau's TIGER/Line address ranges (public domain): the first
and last house number on each side of every block. A home gets the number at its
own position along the block, odd or even to suit its side of the street. Streets
missing from the file are numbered in step with the parallel streets next to them.
Run after build_homes.py, since it follows the order of HOME_DATA.
"""
import json
import math
import pathlib
import re
import statistics
import struct
import zipfile
from collections import Counter, defaultdict

from build_map import S, W, N, E

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "data/census/addrfeat.zip"      # tl_2025_48439_addrfeat.zip, Tarrant County
MY = 111195                                     # must match World in map.js
MX = MY * math.cos(math.radians((S + N) / 2))
KERB, CELL = 18.5, 100
NAMED_REACH, ANY_REACH = 70, 25                 # metres to a block of the same street, or of any name

SHORT = {"street": "st", "drive": "dr", "avenue": "ave", "road": "rd", "lane": "ln", "court": "ct", "circle": "cir",
         "boulevard": "blvd", "trail": "trl", "place": "pl", "parkway": "pkwy", "terrace": "ter", "highway": "hwy",
         "cove": "cv", "crossing": "xing", "point": "pt", "ridge": "rdg", "north": "n", "south": "s", "east": "e",
         "west": "w", "northeast": "ne", "northwest": "nw", "southeast": "se", "southwest": "sw", "way": "way",
         "square": "sq", "plaza": "plz", "freeway": "fwy", "expressway": "expy", "run": "run", "saint": "st"}


def key(name):
    return " ".join(SHORT.get(w, w) for w in re.sub(r"[^a-z0-9 ]", "", name.lower()).split())


def project(p, line):
    """Distance to a line, how far along it (0 to 1), and its direction there."""
    best, gone, total = (1e9, 0, (1, 0)), 0, sum(math.dist(a, b) for a, b in zip(line, line[1:])) or 1
    for a, b in zip(line, line[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        q = dx * dx + dy * dy
        if not q:
            continue
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / q))
        length = math.sqrt(q)
        d = math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)
        if d < best[0]:
            best = (d, (gone + t * length) / total, (dx / length, dy / length))
        gone += length
    return best


def read_blocks():
    z = zipfile.ZipFile(SOURCE)
    part = {n.rsplit(".", 1)[1]: z.read(n) for n in z.namelist() if n.endswith((".dbf", ".shp", ".shx"))}
    dbf, shp, shx = part["dbf"], part["shp"], part["shx"]
    count, head, size = struct.unpack("<IHH", dbf[4:12])
    fields, at, pos = {}, 32, 1
    while dbf[at] != 13:
        fields[dbf[at:at + 11].split(b"\0")[0].decode()] = (pos, dbf[at + 16])
        pos += dbf[at + 16]
        at += 32
    for i in range(count):
        start = struct.unpack(">i", shx[100 + 8 * i:104 + 8 * i])[0] * 2 + 8
        x0, y0, x1, y1 = struct.unpack("<4d", shp[start + 4:start + 36])
        if x1 < W or x0 > E or y1 < S or y0 > N:
            continue
        parts, points = struct.unpack("<2i", shp[start + 36:start + 44])
        flat = struct.unpack(f"<{2 * points}d", shp[start + 44 + 4 * parts:start + 44 + 4 * parts + 16 * points])
        row = dbf[head + i * size:head + (i + 1) * size]
        get = lambda k: row[fields[k][0]:sum(fields[k])].decode("latin1").strip()
        sides = {}
        for side in "LR":
            a, b = get(side + "FROMHN"), get(side + "TOHN")
            if a.isdigit() and b.isdigit():
                sides[side] = (int(a), int(b), get("ZIP" + side))
        if sides:
            yield key(get("FULLNAME")), [((x - W) * MX, (y - S) * MY) for x, y in zip(flat[::2], flat[1::2])], sides


def estimate(homes, found, skip=()):
    """Number the homes on streets with no Census range from known parallel streets nearby.
    homes: (x, y, facing, street, way, metres along the way). Returns {index: found entry}."""
    near, todo, out = defaultdict(list), defaultdict(list), {}
    for i, (x, y, face, street, way, _) in enumerate(homes):
        if found[i] and street not in skip:
            near[int(x // 200), int(y // 200)].append(i)
        elif street:
            todo[street, way].append(i)
    for (street, _), members in todo.items():
        guesses, zips, odd = [], Counter(), Counter()
        for i in members:
            x, y, face, _, _, along = homes[i]
            best = None
            for cx in range(-3, 4):
                for cy in range(-3, 4):
                    for j in near[int(x // 200) + cx, int(y // 200) + cy]:
                        ox, oy, of = homes[j][0] - x, homes[j][1] - y, homes[j][2]
                        dot = face[0] * of[0] + face[1] * of[1]
                        if abs(dot) < 0.94:                                     # not a parallel street
                            continue
                        across, sideways = abs(ox * face[0] + oy * face[1]), abs(ox * face[1] - oy * face[0])
                        score = across + 4 * sideways
                        if best is None or score < best[0]:
                            best = (score, j, dot)
            if best:
                number, _, _, parity, zipcode, _ = found[best[1]]
                guesses.append((along, number))
                zips[zipcode] += 1
                # Which side is odd, judged by the compass direction the home faces
                odd[parity if best[2] > 0 else 1 - parity, round(math.atan2(*face) / math.pi * 2) % 4] += 1
        if not guesses:
            continue
        # A steady climb along the street: its direction from the guesses, about 4 per house lot
        mid = statistics.median(a for a, _ in guesses)
        low = [n for a, n in guesses if a <= mid]
        high = [n for a, n in guesses if a >= mid]
        slope = 0.24 if statistics.median(high) >= statistics.median(low) else -0.24
        base = statistics.median(n - slope * a for a, n in guesses)
        for i in members:
            face, along = homes[i][2], homes[i][5]
            way = round(math.atan2(*face) / math.pi * 2) % 4
            votes = [odd[p, way] + odd[1 - p, (way + 2) % 4] for p in (0, 1)]
            want = max(100, base + slope * along)
            out[i] = (want, want - 60, want + 60, int(votes[1] > votes[0]), zips.most_common(1)[0][0], street)
    return out


def main():
    text = (ROOT / "public/homes.js").read_text()
    flat = json.loads(re.search(r"HOME_DATA = (\[.*?\]);", text).group(1))

    def spread(grid, line, item, pad):
        cells = set()
        for a, b in zip(line, line[1:]):
            for cx in range(int((min(a[0], b[0]) - pad) // CELL), int((max(a[0], b[0]) + pad) // CELL) + 1):
                for cy in range(int((min(a[1], b[1]) - pad) // CELL), int((max(a[1], b[1]) + pad) // CELL) + 1):
                    cells.add((cx, cy))
        for c in cells:
            grid[c].append(item)

    blocks, streets = defaultdict(list), defaultdict(list)
    for block in read_blocks():
        spread(blocks, block[1], block, NAMED_REACH)
    for e in json.loads((ROOT / "data/osm-raw.json").read_text())["elements"]:
        t = e.get("tags", {})
        if e["type"] == "way" and "highway" in t and t.get("name"):
            line = [((p["lon"] - W) * MX, (p["lat"] - S) * MY) for p in e["geometry"] if p]
            spread(streets, line, (key(t["name"]), line, e["id"]), 5)

    homes, found, stats = [], [], Counter()
    for i in range(0, len(flat), 3):
        x, y, h = flat[i] / 10, flat[i + 1] / 10, math.radians(flat[i + 2])
        face = (math.sin(h), math.cos(h))
        kerb = (x + face[0] * KERB, y + face[1] * KERB)
        cell = (int(kerb[0] // CELL), int(kerb[1] // CELL))
        near = min(((*project(kerb, line)[:2], name, way, line) for name, line, way in streets[cell]), default=(9,))
        street = way_id = None
        along = 0
        if near[0] < 3:
            _, t, street, way_id, line = near
            along = t * sum(math.dist(a, b) for a, b in zip(line, line[1:]))
        homes.append((x, y, face, street, way_id, along))
        best = None
        for name, line, sides in blocks[cell]:
            d, t, way = project(kerb, line)
            same = name == street
            if d > (NAMED_REACH if same else ANY_REACH):
                continue
            cross = way[0] * face[1] - way[1] * face[0]          # facing left of travel means the home is on the right
            if not same and abs(cross) < 0.8:                    # a cross street
                continue
            side = "R" if cross > 0 else "L"
            rank = (not same, side not in sides, d)
            if best is None or rank < best[0]:
                best = (rank, t, side, sides, name)
        if not best:
            found.append(None)
            continue
        (other, borrowed, _), t, side, sides, name = best
        stats["another street's name" if other else "other side's range" if borrowed else "matched street and side"] += 1
        a, b, zipcode = sides[side] if side in sides else next(iter(sides.values()))
        lo, hi, parity = min(a, b), max(a, b), a % 2 if side in sides else 1 - a % 2
        found.append((a + t * (b - a), lo, hi, parity, zipcode, name))

    guessed = estimate(homes, found)
    stats["estimated from parallel streets"] = len(guessed)
    for i, f in guessed.items():
        found[i] = f
    stats["no number"] = found.count(None)

    # Two homes on a street never share a number: step to the nearest free one on the same side
    used, numbers = set(), []
    for f in found:
        if not f:
            numbers.append((0, ""))
            continue
        want, lo, hi, parity, zipcode, name = f
        n = max(1, 2 * round((want - parity) / 2) + parity)
        for step in range(200):
            tries = [n + 2 * step, n - 2 * step]
            free = [c for c in tries if c > 0 and (name, zipcode, c) not in used]
            inside = [c for c in free if lo - 1 <= c <= hi + 1]
            if inside or (free and step > (hi - lo) // 2 + 1):
                n = (inside or free)[0]
                stats["outside its block's range"] += not inside
                break
        used.add((name, zipcode, n))
        numbers.append((n, zipcode))

    zips = sorted({z for _, z in numbers})
    dest = ROOT / "public/addresses.js"
    dest.write_text("// Approximate house numbers, in HOME_DATA order, by tools/build_addresses.py\n"
                    "// From US Census Bureau TIGER/Line 2025 address ranges (public domain)\n"
                    f"const ZIP_CODES = {json.dumps(zips)};\n"
                    "const HOUSE_NUMBERS = " + json.dumps([n for n, _ in numbers], separators=(",", ":")) + ";\n"
                    "const HOUSE_ZIPS = " + json.dumps([zips.index(z) for _, z in numbers], separators=(",", ":")) + ";\n")
    print(len(numbers), "homes", dict(stats), zips, f"{dest.stat().st_size / 1e6:.1f} MB")


main()
