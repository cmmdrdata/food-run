#!/usr/bin/env python3
"""Write public/usmap.js: state outlines and every city and town in the US, for picking where to play.

From the US Census Bureau (public domain): data/census/states.zip is cb_2025_us_state_20m.zip, data/census/places.zip is
2025_Gaz_place_national.zip. Neither gives populations, so BIG lists the best-known cities to label first; the rest go by land area.
"""
import json
import pathlib
import re
import struct
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
BIG = """New York NY|Los Angeles CA|Chicago IL|Houston TX|Phoenix AZ|Philadelphia PA|Dallas TX|San Francisco CA|Seattle WA|Denver CO|Washington DC|Boston MA|Atlanta GA|Miami FL|
Minneapolis MN|Detroit MI|New Orleans LA|Las Vegas NV|Portland OR|Salt Lake City UT|Kansas City MO|St. Louis MO|Nashville-Davidson metropolitan government (balance) TN|Charlotte NC|San Antonio TX|San Diego CA|Austin TX|
Indianapolis city (balance) IN|Columbus OH|Cleveland OH|Pittsburgh PA|Memphis TN|Oklahoma City OK|Albuquerque NM|El Paso TX|Tucson AZ|Jacksonville FL|Orlando FL|Tampa FL|Milwaukee WI|Omaha NE|Boise City ID|Billings MT|
Fargo ND|Sioux Falls SD|Cheyenne WY|Spokane WA|Sacramento CA|San Jose CA|Fresno CA|Reno NV|Anchorage AK|Fairbanks AK|Juneau AK|Urban Honolulu HI|Hilo HI|Fort Worth TX|Lubbock TX|Amarillo TX|Corpus Christi TX|Tulsa OK|
Little Rock AR|Wichita KS|Des Moines IA|Madison WI|Louisville/Jefferson County metro government (balance) KY|Cincinnati OH|Baltimore MD|Richmond VA|Virginia Beach VA|Raleigh NC|Charleston SC|Savannah GA|Birmingham AL|Mobile AL|Jackson MS|
Baton Rouge LA|Shreveport LA|Knoxville TN|Buffalo NY|Rochester NY|Albany NY|Hartford CT|Providence RI|Portland ME|Burlington VT|Manchester NH|Newark NJ|Wilmington DE|Charleston WV|Grand Rapids MI|Duluth MN|Rapid City SD|
Bismarck ND|Missoula MT|Eugene OR|Bakersfield CA|Long Beach CA|Colorado Springs CO|Grand Junction CO|Santa Fe NM|Flagstaff AZ|Midland TX|Laredo TX|Springfield MO|Lincoln NE|Cedar Rapids IA|Green Bay WI|Toledo OH|
Fort Wayne IN|Lexington-Fayette urban county KY|Chattanooga TN|Huntsville AL|Montgomery AL|Tallahassee FL|Pensacola FL|Key West FL|Columbia SC|Greensboro NC|Norfolk VA|Syracuse NY|San Juan zona urbana PR"""
SUFFIX = re.compile(r" (city and borough|consolidated government|metro government|unified government|metropolitan government|zona urbana|comunidad|municipality|city|town|village|borough|CDP)( \(balance\))?$")
RENAME = {"Nashville-Davidson metropolitan government (balance)": "Nashville", "Louisville/Jefferson County metro government (balance)": "Louisville",
          "Lexington-Fayette urban county": "Lexington", "Urban Honolulu CDP": "Honolulu", "Boise City city": "Boise"}
MOVED = {"San Francisco CA": (37.77, -122.43)}     # the Census puts its middle out at sea, between the city and its far islands


def states():
    z = zipfile.ZipFile(ROOT / "data/census/states.zip")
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
        parts, points = struct.unpack("<2i", shp[start + 36:start + 44])
        first = [*struct.unpack(f"<{parts}i", shp[start + 44:start + 44 + 4 * parts]), points]
        flat = struct.unpack(f"<{2 * points}d", shp[start + 44 + 4 * parts:start + 44 + 4 * parts + 16 * points])
        row = dbf[head + i * size:head + (i + 1) * size]
        code = row[fields["STUSPS"][0]:sum(fields["STUSPS"])].decode().strip()
        # Alaska's far islands cross the date line: keep them on its side of the map
        yield [code, [[round(v - 360 if k % 2 == 0 and v > 0 else v, 2) for k, v in enumerate(flat[2 * a:2 * b])] for a, b in zip(first, first[1:])]]


def places():
    big = [b.strip() for b in BIG.replace("\n", "").split("|")]
    text = zipfile.ZipFile(ROOT / "data/census/places.zip").read("2025_Gaz_place_national.txt").decode("utf-8-sig")
    rows = [[c.strip() for c in line.split("|")] for line in text.splitlines()]
    col = {name: i for i, name in enumerate(rows[0])}
    out = []
    for r in rows[1:]:
        if len(r) < len(col):
            continue
        full, state = r[col["NAME"]], r[col["USPS"]]
        name = RENAME.get(full) or SUFFIX.sub("", full)
        keys = {f"{full} {state}", f"{SUFFIX.sub('', full)} {state}", f"{name} {state}", f"Urban {name} {state}"}
        rank = next((i for i, b in enumerate(big) if b in keys or SUFFIX.sub("", b[:-3]) + b[-3:] in keys), len(big))
        incorporated = not full.endswith("CDP")
        out.append((rank, not incorporated, -float(r[col["ALAND_SQMI"]]), name.replace(" (balance)", ""), state,
                    *MOVED.get(f"{name} {state}", (round(float(r[col["INTPTLAT"]]), 3), round(float(r[col["INTPTLONG"]]), 3)))))
    out.sort()
    missed = set(range(len(big))) - {o[0] for o in out}
    print("not found:", [big[i] for i in missed])
    return [v for o in out for v in o[3:]], sum(o[0] < len(big) for o in out)


outlines, (flat, known) = list(states()), places()
dump = lambda v: json.dumps(v, separators=(",", ":"), ensure_ascii=False)
dest = ROOT / "public/usmap.js"
dest.write_text("// State outlines and places from the US Census Bureau (public domain), by tools/build_usmap.py\n"
                f"// [code, rings of longitude and latitude]\nconst US_STATES = {dump(outlines)};\n"
                f"// name, state, latitude, longitude, repeated; best known first\nconst US_PLACES = {dump(flat)};\nconst US_KNOWN = {known};\n")
print(len(outlines), "states,", len(flat) // 4, "places,", known, f"well known, {dest.stat().st_size / 1e6:.1f} MB")
