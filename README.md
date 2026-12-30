# Neighborhood Food Run

Open `public/index.html` in a browser. No server or API key needed, and no internet except to download a new place in the US.

- `public/game.js`: game rules, prices and speeds (constants at the top)
- `public/settings.js`: the settings panel, its limits and defaults
- `public/wind.js`: wind, gusts and the wind meter
- `public/rain.js`: rain cycle, cloud shadows and raindrops
- `public/lightning.js`: lightning in showers, which can strike any drone in the air
- `public/ice.js`: ice storms, and which taxis drive in them
- `public/maintenance.js`: chargers at the drone bases, and bases closing for maintenance
- `public/orders.js`: game clock, rush hours and the order queue
- `public/sky.js`: darkness at night, headlights and daytime clouds
- `public/stats.js`: how vehicles spend their time, and advice on fleet size
- `public/staff.js`: the Restaurants and Taxis tabs of the report
- `public/hangar.js`: the Drones tab of the report: ages, crash risk, and retiring or replacing drones
- `public/rides.js`: passengers who need a taxi to the nearest hospital or airport, on the map or past its edge
- `public/poach.js`: hiring chefs away from competitors
- `public/review.js`: choosing which drivers to keep when taxis are sold
- `public/drivers.js`: names and driving habits for taxi drivers
- `public/tooltip.js`: the card shown when hovering over anything in the game
- `public/traffic.js`: traffic lights at major intersections
- `public/map.js`: map drawing, road snapping and routing
- `public/art.js`: drawn vehicles (cars and drones)
- `public/houses.js`: how homes look, and picking one to deliver to
- `public/stations.js`: gas station buildings and choosing the nearest
- `public/buildings.js`: restaurants and how popular each is, repair shops, garages and drone bases, and finding them a clear lot
- `public/island.js`: the lake map's island: drone-only orders, ferry, docks, trees and lake houses
- `public/island/`: the lake map's generated data, do not edit
- `public/homes.js`: generated home, gas station, restaurant and repair shop positions, do not edit
- `public/jobs.js`: repairs and drone base fixes the player can do as mini-games, and the mechanics
- `public/business.js`: restaurants and gas stations the player opens or buys, their prices, names, chefs and what they earn
- `public/washes.js`: car washes, and when taxis with passengers need one
- `public/manager.js`: the restaurant manager, who finds new chefs
- `public/washmanager.js`: the car wash manager, who buys supplies
- `public/dronemanager.js`: the drone manager, who replaces crashed drones
- `public/fleetmanager.js`: the fleet manager, who finds new taxi drivers
- `public/firmware.js`: drone names, and firmware releases and updates for drones and electric taxis
- `public/loans.js`: loans to competitors: haggling, payments and the Loans tab
- `public/bank.js`: interest on the player's cash
- `public/orderlog.js`: the chart of orders by the hour, under the clock
- `public/attendants.js`: gas station attendants, and the Gas stations tab of the report
- `public/managers.js`: the Managers page, their stars, and hiring them away from competitors
- `public/bids.js`: competitors who want to buy one of the player's businesses
- `public/spots.js`: suggested places for a new restaurant, gas station, car wash, garage or drone base
- `public/savefile.js`: saving a game to a signed file, and checking and loading one
- `public/picker.js`: the US map for picking a new place, and its download from OpenStreetMap's free Overpass server
- `public/makemap.js`: turns that download into a map to play on, in the browser
- `public/areas.js`: keeps downloaded places in the browser (IndexedDB)
- `public/usmap.js`: generated state outlines and towns, do not edit
- `public/places.js`: generated from real restaurants, gas stations and repair shops on OpenStreetMap, do not edit
- `public/landmarks.js`: generated from real hospitals and airports on OpenStreetMap, do not edit
- `public/addresses.js`: generated house numbers, do not edit
- `public/mapdata.js`: generated street data, do not edit
- `tools/build_map.py`: rebuilds `mapdata.js` from `data/osm-raw.json`
- `tools/build_homes.py`: rebuilds `homes.js` (invented houses, gas stations, restaurants and repair shops on real streets)
- `tools/build_places.py`: rebuilds `places.js` from `data/restaurants-raw.json`, `data/stations-raw.json` and `data/shops-raw.json` (queries in `data/*-query.txt`); run it after `build_homes.py`
- `tools/build_island.py`: rebuilds `public/island/` (an invented town, needs no data)
- `tools/build_usmap.py`: rebuilds `usmap.js` from the state outlines and place list in `data/census/`
- `tools/build_landmarks.py`: rebuilds `landmarks.js` from `data/rides-raw.json` (query in `data/rides-query.txt`, then cut down to the tags it uses)
- `tools/build_addresses.py`: rebuilds `addresses.js`; run it after `build_homes.py`
- `data/census/`: street address ranges, state outlines and the 2025 list of places from the US Census Bureau (public domain)
- `data/query.txt`: the Overpass query the raw data came from
- `original/`: version 14, the Google Maps one, with its API key removed

Custom start (replaces your save): `index.html?cash=1000&cars=3&drones=12`


## Map data

Streets, water, parks, restaurants, gas stations, repair shops, hospitals and airports are © OpenStreetMap contributors, under the Open Database License (ODbL): https://www.openstreetmap.org/copyright. The on-screen credit must stay.
Street address ranges are from the US Census Bureau (TIGER), public domain. Houses, orders and the lake island map are invented.
