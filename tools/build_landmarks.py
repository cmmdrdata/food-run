#!/usr/bin/env python3
"""Write public/landmarks.js: hospitals with an emergency room and public airports in the US, where taxi passengers want to go.

From data/rides-raw.json, downloaded from OpenStreetMap (ODbL) with the Overpass query in data/rides-query.txt.
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
NOT_PUBLIC = re.compile(r"\b(air force|space force|army|naval|navy|marine corps|coast guard|airfield|air ?park|air ?strip|heliport|helipad|seaplane|farm|ranch|private|gliderport|base|closed|former)\b", re.I)


def rows(elements):
    seen, out = set(), []
    for e in elements:
        name, at = re.sub(r"\s+", " ", e["tags"].get("name", "")).strip(), e.get("center", e)
        key = (name.lower(), round(at["lat"], 1), round(at["lon"], 1))      # some are mapped twice
        if name and key not in seen:
            seen.add(key)
            out.append([name, round(at["lat"], 4), round(at["lon"], 4)])
    return sorted(out, key=lambda r: (r[1], r[2], r[0]))


def public(tags):
    return (re.search(r"\bairport\b", tags.get("name", ""), re.I) and not NOT_PUBLIC.search(tags["name"]) and tags.get("access") not in ("private", "no", "military")
            and not re.search("military|private|airfield|seaplane", tags.get("aerodrome:type", "")) and re.fullmatch("[A-Z]{3}", tags.get("iata", "")))


elements = json.loads((ROOT / "data/rides-raw.json").read_text())["elements"]
hospitals = rows(e for e in elements if e["tags"].get("amenity") == "hospital")
airports = rows(e for e in elements if e["tags"].get("aeroway") == "aerodrome" and public(e["tags"]))
text = "// Real hospitals and airports, © OpenStreetMap contributors (ODbL), by tools/build_landmarks.py. [name, latitude, longitude]\n"
for name, found in (("US_HOSPITALS", hospitals), ("US_AIRPORTS", airports)):
    text += f"const {name} = {json.dumps(found, ensure_ascii=False, separators=(',', ':'))};\n"
(ROOT / "public/landmarks.js").write_text(text)
print(len(hospitals), "hospitals,", len(airports), "airports")
