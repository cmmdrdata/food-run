#!/usr/bin/env python3
"""Turn data/osm-raw.json (Overpass output) into public/mapdata.js.

Nodes that can all reach each other by legal driving are numbered first
(0..scc-1), so the game can route between any two of them without failing.
"""
import json
import pathlib
import re
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
S, W, N, E = 32.78, -97.42, 32.92, -97.25   # must match data/query.txt
SCALE = 1e6

CLASSES = ["residential", "tertiary", "secondary", "primary", "trunk", "motorway", "link"]
MPH = {"residential": 25, "tertiary": 35, "secondary": 40, "primary": 45,
       "trunk": 55, "motorway": 65, "link": 35}


def road_class(h):
    if h.endswith("_link"):
        return "link"
    return "residential" if h in ("unclassified", "living_street") else h


def speed(tags, cls):
    m = re.match(r"(\d+)(\s*mph)?$", tags.get("maxspeed", ""))
    if not m:
        return MPH[cls]
    v = int(m[1]) if m[2] else int(m[1]) * 0.621
    return int(max(10, min(70, v)))


def xy(p):
    return [round((p["lon"] - W) * SCALE), round((p["lat"] - S) * SCALE)]


def flat(geom):
    return [v for p in geom if p for v in xy(p)]


def stitch(parts):
    """Join relation member ways end to end into closed rings."""
    parts = [p for p in parts if len(p) > 1]
    rings = []
    while parts:
        ring = parts.pop()
        grown = True
        while ring[0] != ring[-1] and grown:
            grown = False
            for i, p in enumerate(parts):
                if p[0] == ring[-1]:
                    ring = ring + p[1:]
                elif p[-1] == ring[-1]:
                    ring = ring + p[::-1][1:]
                else:
                    continue
                parts.pop(i)
                grown = True
                break
        if len(ring) > 3:
            rings.append([v for pt in ring for v in pt])
    return rings


def reach(start, adj):
    seen, stack = {start}, [start]
    while stack:
        for m in adj[stack.pop()]:
            if m not in seen:
                seen.add(m)
                stack.append(m)
    return seen


def area_kind(t):
    if t.get("natural") == "water":
        return "water"
    if t.get("leisure") in ("park", "golf_course", "nature_reserve") or \
            t.get("landuse") in ("cemetery", "grass", "forest"):
        return "green"
    if t.get("landuse") in ("retail", "commercial"):
        return "shops"
    if t.get("landuse") == "industrial":
        return "industrial"
    return None


def main():
    raw = json.loads((ROOT / "data/osm-raw.json").read_text())
    coords, roads, areas, lines = {}, [], [], []

    for e in raw["elements"]:
        t = e.get("tags", {})
        if e["type"] == "relation":
            kind = area_kind(t)
            if kind:
                rings = stitch([[xy(p) for p in m["geometry"] if p]
                                for m in e["members"] if m.get("geometry")])
                if rings:
                    areas.append([kind, rings])
            continue
        geom = e["geometry"]
        if "highway" in t:
            if t.get("access") in ("private", "no") or t.get("area") == "yes":
                continue
            cls = road_class(t["highway"])
            pts = list(zip(e["nodes"], geom))
            one = t.get("oneway")
            if one == "-1":
                pts.reverse()
            oneway = one in ("yes", "1", "true", "-1") or cls == "motorway" or \
                t.get("junction") == "roundabout"
            run = []
            for nid, p in pts + [(None, None)]:      # split where a road leaves the box
                if p and S <= p["lat"] <= N and W <= p["lon"] <= E:
                    coords[nid] = xy(p)
                    if not run or run[-1] != nid:
                        run.append(nid)
                else:
                    if len(run) > 1:
                        roads.append((cls, oneway, speed(t, cls), t.get("name", ""), run))
                    run = []
        elif t.get("railway") == "rail":
            lines.append(["rail", flat(geom)])
        elif "waterway" in t:
            lines.append([t["waterway"] if t["waterway"] == "river" else "stream", flat(geom)])
        elif "aeroway" in t:
            lines.append([t["aeroway"], flat(geom)])
        else:
            kind = area_kind(t)
            if kind and len(geom) > 3:
                areas.append([kind, [flat(geom)]])

    fwd, back = defaultdict(list), defaultdict(list)
    for _, oneway, _, _, run in roads:
        for a, b in zip(run, run[1:]):
            fwd[a].append(b)
            back[b].append(a)
            if not oneway:
                fwd[b].append(a)
                back[a].append(b)
    best, tried = set(), set()
    for n in coords:
        if n not in tried:
            comp = reach(n, fwd) & reach(n, back)
            tried |= comp
            if len(comp) > len(best):
                best = comp
            if len(best) > len(coords) / 2:
                break

    order = [n for n in coords if n in best] + [n for n in coords if n not in best]
    index = {n: i for i, n in enumerate(order)}
    names = sorted({r[3] for r in roads})
    name_ix = {n: i for i, n in enumerate(names)}

    out = {
        "bbox": [S, W, N, E], "scale": SCALE, "classes": CLASSES, "scc": len(best),
        "nodes": [v for n in order for v in coords[n]],
        "names": names,
        "roads": [[CLASSES.index(c), int(o), s, name_ix[n], [index[i] for i in run]]
                  for c, o, s, n, run in roads],
        "areas": areas, "lines": lines,
    }
    dest = ROOT / "public/mapdata.js"
    dest.write_text("// Map data (c) OpenStreetMap contributors, ODbL. Built by tools/build_map.py\n"
                    "const MAP_DATA = " + json.dumps(out, separators=(",", ":")) + ";\n")
    print(f"{len(roads)} roads, {len(order)} nodes, {len(best)} mutually reachable, "
          f"{len(areas)} areas, {dest.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
