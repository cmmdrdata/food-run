# Neighborhood Food Run

Open `public/index.html` in a browser. No server, internet or API key needed.

- `public/game.js`: game rules, prices and speeds (constants at the top)
- `public/settings.js`: the settings panel, its limits and defaults
- `public/wind.js`: wind, gusts and the wind meter
- `public/rain.js`: rain cycle, cloud shadows and raindrops
- `public/ice.js`: ice storms, and which taxis drive in them
- `public/maintenance.js`: chargers at the drone bases, and bases closing for maintenance
- `public/orders.js`: game clock, rush hours and the order queue
- `public/sky.js`: darkness at night, headlights and daytime clouds
- `public/stats.js`: how vehicles spend their time, and advice on fleet size
- `public/review.js`: choosing which drivers to keep when taxis are sold
- `public/drivers.js`: names and driving habits for taxi drivers
- `public/tooltip.js`: the card shown when hovering over anything in the game
- `public/traffic.js`: traffic lights at major intersections
- `public/map.js`: map drawing, road snapping and routing
- `public/art.js`: drawn vehicles (cars and drones)
- `public/houses.js`: how homes look, and picking one to deliver to
- `public/stations.js`: gas station buildings and choosing the nearest
- `public/buildings.js`: restaurants, repair shops, garages and drone bases, and finding them a clear lot
- `public/island.js`: the lake map's island: drone-only orders, ferry, docks, trees and lake houses
- `public/island/`: the lake map's generated data, do not edit
- `public/homes.js`: generated home, gas station, restaurant and repair shop positions, do not edit
- `public/places.js`: generated from real restaurants and gas stations on OpenStreetMap, do not edit
- `public/addresses.js`: generated house numbers, do not edit
- `public/mapdata.js`: generated street data, do not edit
- `tools/build_map.py`: rebuilds `mapdata.js` from `data/osm-raw.json`
- `tools/build_homes.py`: rebuilds `homes.js` (invented houses, gas stations, restaurants and repair shops on real streets)
- `tools/build_places.py`: rebuilds `places.js` from `data/restaurants-raw.json` and `data/stations-raw.json` (queries in `data/*-query.txt`); run it after `build_homes.py`
- `tools/build_island.py`: rebuilds `public/island/` (an invented town, needs no data)
- `tools/build_addresses.py`: rebuilds `addresses.js`; run it after `build_homes.py`
- `data/census/`: street address ranges from the US Census Bureau, TIGER/Line 2025 (public domain)
- `data/query.txt`: the Overpass query the raw data came from
- `original/`: version 14, the Google Maps one, with its API key removed

Custom start (replaces your save): `index.html?cash=1000&cars=3&drones=12`


## Map data

Streets, water, parks, restaurants and gas stations are © OpenStreetMap contributors, under the Open Database License (ODbL): https://www.openstreetmap.org/copyright. The on-screen credit must stay.
Street address ranges are from the US Census Bureau (TIGER), public domain. Houses, orders and the lake island map are invented.
