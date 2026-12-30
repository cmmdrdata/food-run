/* Turns a download from OpenStreetMap into a map to play on: streets joined into a network, water, real restaurants, gas stations
   and repair shops, and invented homes. The same job tools/*.py do for Fort Worth, for any place the player picks.
   MapMaker.build() returns the globals that mapdata.js, homes.js, addresses.js and places.js define for the built-in maps. */

const MapMaker = (() => {
  const MY = 111195, SCALE = 1e6;                          // MY must match World in map.js
  const CLASSES = ["residential", "tertiary", "secondary", "primary", "trunk", "motorway", "link"];
  const MPH = [25, 35, 40, 45, 55, 65, 35];
  const DRAWN_HALF = [4.5, 5.5, 7, 8, 9, 9, 4], CLEAR_HALF = [4.5, 5.5, 7, 8, 12, 16, 5];       // half widths: as drawn, and to keep clear
  const LINE_HALF = { rail: 8, river: 12, stream: 4, canal: 8, runway: 80, taxiway: 30 };
  const CELL = 60, SPACING = 19, SETBACK = 18.5, BODY = 8.5;                                    // homes
  const LOT = 17, BIG_LOT = 20, LOT_SETBACK = 27;                                               // businesses
  const SIZES = [[1, 30], [0.75, 35], [0.55, 45], [0.4, 70], [0.3, 160]];                       // scale, and how far it may move to fit
  const FILL_GAP = { station: 2400, restaurant: 1600, shop: 3500 };                             // invented ones only where none is this near
  const MOST_RESTAURANTS = 1500;                                                                // more would slow the game down
  const LEAST = { nodes: 200, homes: 60 };                                                      // too empty to play below this

  const DISHES_BY_CUISINE = {
    burger: "burger fries", american: "burger sandwich steak", sandwich: "sandwich", deli: "sandwich", cuban: "sandwich", chicken: "chicken fries", wings: "chicken", soul_food: "chicken", southern: "chicken",
    mexican: "taco burrito", "tex-mex": "taco burrito", tacos: "taco", latin_american: "taco burrito", burrito: "burrito", pizza: "pizza", coffee_shop: "coffee", coffee: "coffee", chinese: "noodles takeout",
    asian: "noodles takeout", mongolian_grill: "noodles", ramen: "noodles", noodle: "noodles", vietnamese: "noodles", thai: "noodles curry", donut: "donut coffee", dessert: "icecream donut",
    seafood: "shrimp", fish: "shrimp", fish_and_chips: "shrimp fries", cajun: "shrimp", caribbean: "chicken curry", barbecue: "bbq", bbq: "bbq", texan: "bbq", sushi: "sushi", japanese: "sushi noodles", poke: "sushi",
    hawaiian: "takeout", filipino: "takeout", korean: "takeout bbq", hibachi: "takeout", tofu: "takeout", italian: "pasta pizza", pasta: "pasta", italian_pizza: "pizza", juice: "smoothie", smoothie: "smoothie", soda: "smoothie",
    breakfast: "pancakes", brunch: "pancakes coffee", pancake: "pancakes", crepe: "pancakes", diner: "pancakes burger", mediterranean: "wrap salad", middle_eastern: "wrap", lebanese: "wrap", falafel: "wrap", kebab: "wrap",
    turkish: "wrap", greek: "wrap salad", bubble_tea: "tea", tea: "tea", ice_cream: "icecream", frozen_yogurt: "icecream", grill: "burger steak", bar_and_grill: "burger chicken", steak_house: "steak", steak: "steak",
    salad: "salad", healthy: "salad", vegetarian: "salad", vegan: "salad", indian: "curry", pakistani: "curry", nepalese: "curry", ethiopian: "curry", bagel: "bagel coffee", bakery: "donut coffee", sausage: "hotdog",
    hot_dog: "hotdog fries", irish: "burger fries", pub: "burger fries", french: "sandwich coffee", peruvian: "chicken", spanish: "shrimp"
  };
  const DISHES_BY_NAME = [["pizz", "pizza"], ["pho", "noodles"], ["noodle", "noodles"], ["ramen", "noodles"], ["thai", "noodles curry"], ["china", "noodles takeout"], ["wok", "noodles takeout"], ["sushi", "sushi"],
    ["taco", "taco"], ["taqueria", "taco burrito"], ["mexican", "taco burrito"], ["burrito", "burrito"], ["donut", "donut coffee"], ["doughnut", "donut coffee"], ["bagel", "bagel coffee"], ["bbq", "bbq"], ["barbe", "bbq"],
    ["smokehouse", "bbq"], ["steak", "steak"], ["sub", "sandwich"], ["deli", "sandwich"], ["wrap", "wrap"], ["salad", "salad"], ["egg", "pancakes"], ["pancake", "pancakes"], ["waffle", "pancakes"], ["wing", "chicken"],
    ["chicken", "chicken"], ["crab", "shrimp"], ["seafood", "shrimp"], ["fish", "shrimp"], ["trattoria", "pasta pizza"], ["ristorante", "pasta pizza"], ["curry", "curry"], ["india", "curry"], ["ice cream", "icecream"],
    ["creamery", "icecream"], ["juice", "smoothie"], ["smoothie", "smoothie"], ["coffee", "coffee"], ["café", "coffee sandwich"], ["cafe", "coffee sandwich"], ["diner", "pancakes burger"]];
  function dishes(t) {
    const found = (t.cuisine || "").split(/[;,]\s*/).flatMap(c => (DISHES_BY_CUISINE[c] || "").split(" ")).filter(Boolean);
    if (!found.length) {
      const name = t.name.toLowerCase(), hit = DISHES_BY_NAME.find(([word]) => name.includes(word));
      found.push(...(hit ? hit[1] : t.amenity === "cafe" ? "coffee" : "burger fries").split(" "));
    }
    return [...new Set(found)];
  }

  /* The area `miles` across around a point: [south, west, north, east] */
  function boxAround({ lat, lng }, miles) {
    const half = miles * 1609.34 / 2, dLat = half / MY, dLng = half / (MY * Math.cos(lat * Math.PI / 180));
    return [lat - dLat, lng - dLng, lat + dLat, lng + dLng].map(v => +v.toFixed(5));
  }
  const query = box => `[out:json][timeout:180][bbox:${box.join(",")}];
(
 way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"];
 way[natural~"^(water|coastline)$"]; relation[natural=water];
 way[waterway~"^(river|stream|canal)$"];
 way[leisure~"^(park|golf_course|nature_reserve)$"];
 way[landuse~"^(industrial|retail|commercial|cemetery|grass|forest)$"];
 way[railway=rail]; way[aeroway~"^(runway|taxiway)$"];
);
out body geom;
(nwr[amenity~"^(restaurant|fast_food|cafe|fuel)$"]; nwr[shop~"^(car_repair|tyres)$"];);
out tags center;`;

  // --- Geometry ---
  const roadClass = h => h.endsWith("_link") ? 6 : Math.max(0, CLASSES.indexOf(h));
  function mph(tags, cls) {
    const m = /^(\d+)(\s*mph)?$/.exec(tags.maxspeed || "");
    return m ? Math.trunc(Math.max(10, Math.min(70, m[2] ? +m[1] : m[1] * 0.621))) : MPH[cls];
  }
  function areaKind(t) {
    if (t.natural === "water") return "water";
    if (["park", "golf_course", "nature_reserve"].includes(t.leisure) || ["cemetery", "grass", "forest"].includes(t.landuse)) return "green";
    if (["retail", "commercial"].includes(t.landuse)) return "shops";
    return t.landuse === "industrial" ? "industrial" : null;
  }
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / q)) : 0;
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }
  /* Join the ways of a lake's outline end to end */
  function stitch(parts) {
    const rings = [];
    parts = parts.filter(p => p.length > 1);
    while (parts.length) {
      let ring = parts.pop();
      for (let grown = true; grown && !same(ring[0], ring.at(-1));) {
        const end = ring.at(-1), i = parts.findIndex(p => same(p[0], end) || same(p.at(-1), end));
        grown = i >= 0;
        if (grown) { const [p] = parts.splice(i, 1); ring = ring.concat((same(p[0], end) ? p : p.reverse()).slice(1)); }
      }
      if (ring.length > 3) rings.push(ring);
    }
    return rings;
  }
  /* A filled shape cut down to the rectangle x0..x1, y0..y1 */
  function clipRing(ring, [x0, y0, x1, y1]) {
    for (const [axis, limit, sign] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
      const inside = p => (p[axis] - limit) * sign >= 0, out = [];
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length], a = inside(p), b = inside(q);
        if (a) out.push(p);
        if (a !== b) { const f = (limit - p[axis]) / (q[axis] - p[axis]), c = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; c[axis] = limit; out.push(c); }
      });
      ring = out;
      if (!ring.length) break;
    }
    return ring;
  }
  /* The part of a segment inside the rectangle, as shares of its length, or null */
  function clipSeg(a, b, [x0, y0, x1, y1]) {
    let lo = 0, hi = 1;
    for (const [p, d, min, max] of [[a[0], b[0] - a[0], x0, x1], [a[1], b[1] - a[1], y0, y1]]) {
      if (!d) { if (p < min || p > max) return null; continue; }
      const s = (min - p) / d, e = (max - p) / d;
      lo = Math.max(lo, Math.min(s, e)); hi = Math.min(hi, Math.max(s, e));
    }
    return lo < hi ? [lo, hi] : null;
  }

  /* The sea, from coastlines, which are drawn with land on their left. Returns rings to fill even-odd, or null when there is no coast. */
  function sea(ways, rect) {
    const [x0, y0, x1, y1] = rect, w = x1 - x0, h = y1 - y0, round = 2 * (w + h);
    const starts = new Map(ways.map(p => [p[0].join(), p])), chains = [];
    const ends = new Set(ways.map(p => p.at(-1).join()));
    const follow = first => {
      let chain = first.slice();
      starts.delete(first[0].join());
      for (let next; (next = starts.get(chain.at(-1).join()));) { starts.delete(next[0].join()); chain = chain.concat(next.slice(1)); }
      chains.push(chain);
    };
    for (const p of ways) if (starts.has(p[0].join()) && !ends.has(p[0].join())) follow(p);
    for (const p of ways) if (starts.has(p[0].join())) follow(p);               // closed loops

    const isIn = p => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
    const pieces = [], islands = [];
    for (let chain of chains) {
      const closed = chain.length > 3 && same(chain[0], chain.at(-1));
      if (closed) {
        const out = chain.findIndex(p => !isIn(p));
        if (out < 0) { islands.push(chain); continue; }
        chain = chain.slice(out, -1).concat(chain.slice(0, out + 1));
      }
      let piece = null;
      for (let i = 0; i + 1 < chain.length; i++) {
        const a = chain[i], b = chain[i + 1], cut = clipSeg(a, b, rect), at = f => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        if (!cut) { piece = null; continue; }
        if (cut[0] > 0) piece = [at(cut[0])];
        if (piece) piece.push(at(cut[1]));
        if (cut[1] < 1) { if (piece) pieces.push(piece); piece = null; }
      }
    }
    if (!pieces.length && !islands.length) return null;
    // Around the edge, counter-clockwise from the south-west corner
    const place = ([x, y]) => {
      const d = [y - y0, x1 - x, y1 - y, x - x0].map(Math.abs), side = d.indexOf(Math.min(...d));
      return [x - x0, w + y - y0, w + h + x1 - x, 2 * w + h + y1 - y][side];
    };
    const corners = [[0, [x0, y0]], [w, [x1, y0]], [w + h, [x1, y1]], [2 * w + h, [x0, y1]]], back = (from, to) => (((from - to) % round) + round) % round;
    const left = new Set(pieces), rings = [];
    while (left.size) {
      const first = left.values().next().value, ring = [];
      for (let piece = first; piece;) {
        left.delete(piece);
        ring.push(...piece);
        const exit = place(piece.at(-1));                    // follow the edge clockwise, water on the right, to the next piece in
        const next = [first, ...left].reduce((a, b) => back(exit, place(b[0])) < back(exit, place(a[0])) ? b : a);
        const gone = back(exit, place(next[0]));
        ring.push(...corners.map(([t, c]) => [back(exit, t), c]).filter(([d]) => d < gone).sort((a, b) => a[0] - b[0]).map(c => c[1]));
        piece = next === first ? null : next;
      }
      rings.push(ring);
    }
    const area = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
    if (!rings.length && islands.some(r => area(r) > 0)) rings.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    return rings.concat(islands);
  }

  class Grid {
    constructor(size) { this.size = size; this.cells = new Map(); }
    key(x, y) { return Math.floor(x / this.size) * 100003 + Math.floor(y / this.size); }
    at(x, y) { return this.cells.get(this.key(x, y)) || []; }
    add(item, x0, y0, x1 = x0, y1 = y0) {
      for (let cx = Math.floor(x0 / this.size); cx <= Math.floor(x1 / this.size); cx++) for (let cy = Math.floor(y0 / this.size); cy <= Math.floor(y1 / this.size); cy++) {
        const k = cx * 100003 + cy;
        if (this.cells.has(k)) this.cells.get(k).push(item); else this.cells.set(k, [item]);
      }
    }
    /* Everything stored as a point within `r` */
    near(x, y, r) {
      const out = [];
      for (let cx = Math.floor((x - r) / this.size); cx <= Math.floor((x + r) / this.size); cx++) for (let cy = Math.floor((y - r) / this.size); cy <= Math.floor((y + r) / this.size); cy++) {
        for (const p of this.cells.get(cx * 100003 + cy) || []) if (Math.hypot(p.x - x, p.y - y) < r) out.push(p);
      }
      return out;
    }
  }
  /* A filled shape that can be tested quickly however long its outline is */
  class Shape {
    constructor(kind, rings) {
      this.kind = kind; this.bands = new Map();
      this.box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of rings) r.forEach((a, i) => {
        const b = r[(i + 1) % r.length], { box } = this;
        box[0] = Math.min(box[0], a[0]); box[1] = Math.min(box[1], a[1]); box[2] = Math.max(box[2], a[0]); box[3] = Math.max(box[3], a[1]);
        if (a[1] === b[1]) return;
        for (let k = Math.floor(Math.min(a[1], b[1]) / CELL); k <= Math.floor(Math.max(a[1], b[1]) / CELL); k++) {
          if (!this.bands.has(k)) this.bands.set(k, []);
          this.bands.get(k).push(a[0], a[1], b[0], b[1]);
        }
      });
    }
    has(x, y) {
      const e = this.bands.get(Math.floor(y / CELL)) || [];
      let odd = false;
      for (let i = 0; i < e.length; i += 4) if ((e[i + 1] > y) !== (e[i + 3] > y) && x < (e[i + 2] - e[i]) * (y - e[i + 1]) / (e[i + 3] - e[i + 1]) + e[i]) odd = !odd;
      return odd;
    }
  }

  /* Which junctions can all reach each other by legal driving: the biggest such group (Tarjan's method, without recursion) */
  function biggestGroup(n, next) {
    const order = new Int32Array(n).fill(-1), low = new Int32Array(n), on = new Uint8Array(n), at = new Int32Array(n), stack = [];
    let count = 0, best = [];
    for (let root = 0; root < n; root++) {
      if (order[root] >= 0) continue;
      const path = [root];
      while (path.length) {
        const v = path.at(-1);
        if (order[v] < 0) { order[v] = low[v] = count++; stack.push(v); on[v] = 1; }
        let deeper = false;
        while (at[v] < next[v].length) {
          const u = next[v][at[v]++];
          if (order[u] < 0) { path.push(u); deeper = true; break; }
          if (on[u]) low[v] = Math.min(low[v], order[u]);
        }
        if (deeper) continue;
        path.pop();
        if (path.length) low[path.at(-1)] = Math.min(low[path.at(-1)], low[v]);
        if (low[v] === order[v]) {
          const group = [];
          for (let u; u !== v;) { u = stack.pop(); on[u] = 0; group.push(u); }
          if (group.length > best.length) best = group;
        }
      }
    }
    return new Set(best);
  }

  function shuffled(list) {                                // the same way every time
    let state = 7;
    const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
  }
  const degrees = (dx, dy) => (Math.round(Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360;
  const tenth = v => Math.round(v * 10) / 10;

  /* `step(text)` is awaited between stages, so the page can show how far it has got */
  async function build(raw, box, step = async () => {}) {
    const [S, W, N, E] = box, MX = MY * Math.cos((S + N) / 2 * Math.PI / 180), WIDTH = (E - W) * MX, HEIGHT = (N - S) * MY;
    const metres = p => [(p.lon - W) * MX, (p.lat - S) * MY], units = ([x, y]) => [Math.round(x / MX * SCALE), Math.round(y / MY * SCALE)];
    const frame = [-50, -50, WIDTH + 50, HEIGHT + 50];

    await step("Joining up the streets");
    const nodes = [], nodeIndex = new Map(), roads = [], areas = [], lines = [], coast = [], homeStreets = [], mainRoads = [], sideRoads = [], pois = [];
    const drawn = new Grid(CELL), clear = new Grid(CELL), shapes = new Grid(CELL);
    const block = (grid, line, half, pad) => {
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i], [bx, by] = line[i + 1], r = half + pad;
        if (Math.max(ax, bx) < 0 || Math.max(ay, by) < 0 || Math.min(ax, bx) > WIDTH || Math.min(ay, by) > HEIGHT) continue;
        grid.add([ax, ay, bx, by, half], Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r);
      }
    };
    const addArea = (kind, rings) => {
      rings = rings.map(r => clipRing(same(r[0], r.at(-1)) ? r.slice(0, -1) : r, frame)).filter(r => r.length > 2);
      if (!rings.length) return;
      areas.push([kind, rings.map(r => [...r, r[0]].flatMap(units))]);
      const shape = new Shape(kind, rings);
      shapes.add(shape, ...shape.box);
    };
    for (const e of raw.elements) {
      const t = e.tags || {};
      if (!e.geometry && !e.members) { if (t.amenity || t.shop) pois.push([t, ...metres(e.center || e)]); continue; }
      if (e.type === "relation") {
        const rings = stitch(e.members.filter(m => m.geometry).map(m => m.geometry.filter(Boolean).map(metres)));
        if (areaKind(t) && rings.length) addArea(areaKind(t), rings);
        continue;
      }
      if (!e.geometry) continue;
      const line = e.geometry.filter(Boolean).map(metres);
      if (t.highway) {
        const cls = roadClass(t.highway), shut = ["private", "no"].includes(t.access) || t.area === "yes";
        block(drawn, line, DRAWN_HALF[cls], 30); block(clear, line, CLEAR_HALF[cls], LOT);
        if (shut) continue;
        const reverse = t.oneway === "-1", ids = reverse ? e.nodes.slice().reverse() : e.nodes, points = reverse ? line.slice().reverse() : line;
        const oneway = ["yes", "1", "true", "-1"].includes(t.oneway) || cls === 5 || t.junction === "roundabout";
        let run = [];
        const finish = () => { if (run.length > 1) roads.push([cls, +oneway, mph(t, cls), t.name || "", run]); run = []; };
        points.forEach(([x, y], i) => {                      // split where a road leaves the area
          if (x < 0 || y < 0 || x > WIDTH || y > HEIGHT) { finish(); return; }
          let n = nodeIndex.get(ids[i]);
          if (n === undefined) { n = nodes.length; nodeIndex.set(ids[i], n); nodes.push([x, y]); }
          if (run.at(-1) !== n) run.push(n);
        });
        finish();
        if (["residential", "living_street"].includes(t.highway)) homeStreets.push([line, t.name || ""]);
        if (cls >= 1 && cls <= 3) mainRoads.push(line); else if (cls === 0) sideRoads.push(line);
      } else if (t.natural === "coastline") coast.push(line);
      else if (t.railway || t.waterway || t.aeroway) {
        const kind = t.railway || t.waterway || t.aeroway;
        lines.push([kind === "canal" ? "stream" : kind, line.flatMap(units)]);
        block(clear, line, LINE_HALF[kind], LOT);
        if (kind === "rail") block(drawn, line, 2, 30);
      } else if (areaKind(t) && line.length > 3) addArea(areaKind(t), [line]);
    }
    const water = coast.length ? sea(coast, frame) : null;
    if (water) addArea("water", water);
    for (const line of coast) block(clear, line, 6, LOT);

    const next = nodes.map(() => []);
    for (const [, oneway, , , run] of roads) for (let i = 0; i + 1 < run.length; i++) {
      next[run[i]].push(run[i + 1]);
      if (!oneway) next[run[i + 1]].push(run[i]);
    }
    const linked = biggestGroup(nodes.length, next);
    if (linked.size < LEAST.nodes) throw new MapMaker.TooEmpty("There are too few streets here to deliver on.");
    const order = [...nodes.keys()].sort((a, b) => linked.has(b) - linked.has(a)), index = new Int32Array(nodes.length);
    order.forEach((n, i) => { index[n] = i; });
    const names = [...new Set(roads.map(r => r[3]))].sort(), nameIndex = new Map(names.map((n, i) => [n, i]));

    // --- Businesses ---
    await step("Placing restaurants, gas stations and repair shops");
    const lots = new Grid(100), counts = {};                 // every business so far: { x, y, r }
    const inShape = (x, y, ...kinds) => shapes.at(x, y).some(s => (!kinds.length || kinds.includes(s.kind)) && s.has(x, y));
    const fits = (x, y, r) => x > 30 && y > 30 && x < WIDTH - 30 && y < HEIGHT - 30
      && drawn.at(x, y).every(s => segDist(x, y, s[0], s[1], s[2], s[3]) >= s[4] + r) && lots.near(x, y, r + 21).every(l => Math.hypot(l.x - x, l.y - y) >= r + l.r);
    function findSpot(x, y, sizes, lot) {
      for (const [scale, far] of sizes) for (let r = 0; r <= far; r += 3) for (let i = 0; i < (r ? 16 : 1); i++) {
        const a = Math.PI * i / 8, p = [x + r * Math.cos(a), y + r * Math.sin(a)];
        if (fits(...p, lot * scale)) return [...p, scale];
      }
      return null;
    }
    const address = t => t["addr:housenumber"] && t["addr:street"] ? `${t["addr:housenumber"]} ${t["addr:street"]}` : "";
    const onMap = ([, x, y]) => x > 30 && y > 30 && x < WIDTH - 30 && y < HEIGHT - 30;
    const named = pois.filter(onMap).sort((a, b) => !!b[0].name - !!a[0].name);        // some are mapped twice: keep the one with a name
    function realOnes(test, twice) {
      const seen = new Grid(200), out = [];
      for (const [t, x, y] of named) {
        if (!test(t)) continue;
        const name = (t.name || t.brand || "").trim(), key = name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 10);
        if (seen.near(x, y, 150).some(p => (key && p.key === key) || Math.hypot(p.x - x, p.y - y) < twice)) continue;
        seen.add({ x, y, key }, x, y);
        out.push([t, x, y, name]);
      }
      return out;
    }
    const big = list => list.flatMap(([t, x, y, name]) => {
      const spot = findSpot(x, y, [[1, 90]], BIG_LOT);
      if (!spot) return [];
      lots.add({ x: spot[0], y: spot[1], r: BIG_LOT + 1 }, spot[0], spot[1]);
      return [[tenth(spot[0]), tenth(spot[1]), null, name, address(t)]];
    });
    const stations = big(realOnes(t => t.amenity === "fuel" && t.access !== "private" && !/propane/i.test(t.name || ""), 45));
    const shops = big(realOnes(t => ["car_repair", "tyres"].includes(t.shop) && t.access !== "private", 25));
    const restaurants = [];
    for (const [t, x, y, name] of shuffled(realOnes(t => t.name && ["restaurant", "fast_food", "cafe"].includes(t.amenity), 0)).slice(0, MOST_RESTAURANTS)) {
      const spot = findSpot(x, y, SIZES, LOT);
      if (!spot) continue;
      lots.add({ x: spot[0], y: spot[1], r: LOT * spot[2] }, spot[0], spot[1]);
      restaurants.push([tenth(spot[0]), tenth(spot[1]), spot[2], name, dishes(t), address(t)]);
    }
    Object.assign(counts, { restaurants: restaurants.length, stations: stations.length, shops: shops.length });

    // Invented ones where there is no real one near: along main roads, shopping areas first, or side streets if that is all there is
    const roadside = list => shuffled(list.flatMap(line => line.slice(1).flatMap((b, i) => {
      const a = line[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length, out = [];
      for (let k = 0; k < Math.floor(length / 40); k++) for (const side of [1, -1]) {
        const at = (k + 0.5) * 40, ox = -uy * side, oy = ux * side;
        out.push([a[0] + ux * at + ox * LOT_SETBACK, a[1] + uy * at + oy * LOT_SETBACK, degrees(-ox, -oy)]);
      }
      return out;
    }))).filter(([x, y]) => x > 60 && y > 60 && x < WIDTH - 60 && y < HEIGHT - 60);
    const good = (x, y) => clear.at(x, y).every(s => segDist(x, y, s[0], s[1], s[2], s[3]) >= s[4] + LOT) && !inShape(x, y, "water", "green") && lots.near(x, y, 45).length === 0;
    const spots = roadside(mainRoads), extra = roadside(sideRoads);
    const byShops = spots.map(s => [s, inShape(s[0], s[1], "shops")]).sort((a, b) => b[1] - a[1]).map(s => s[0]);
    function fill(list, gap, from, make) {
      const near = new Grid(gap);
      for (const p of list) near.add({ x: p[0], y: p[1] }, p[0], p[1]);
      for (const source of [from, extra]) {
        if (source === extra && list.length) break;
        for (const [x, y, deg] of source) {
          if (near.near(x, y, gap).length || !good(x, y)) continue;
          near.add({ x, y }, x, y); lots.add({ x, y, r: BIG_LOT + 1 }, x, y);
          list.push(make(tenth(x), tenth(y), deg));
        }
      }
    }
    fill(stations, FILL_GAP.station, spots, (x, y, deg) => [x, y, deg, "", ""]);
    fill(shops, FILL_GAP.shop, spots, (x, y, deg) => [x, y, deg, "", ""]);
    fill(restaurants, FILL_GAP.restaurant, byShops, (x, y) => [x, y, 1, "", [], ""]);
    if (!stations.length || !shops.length || !restaurants.length) throw new MapMaker.TooEmpty("There is no room here for shops and restaurants.");

    // --- Homes, numbered in step with where they are: about 800 to the mile, odd on the north and east sides ---
    await step("Building homes");
    const spread = new Map();                                // which way each street mostly runs
    for (const [line, name] of homeStreets) {
      const s = spread.get(name) || [0, 0];
      for (let i = 1; i < line.length; i++) { s[0] += Math.abs(line[i][0] - line[i - 1][0]); s[1] += Math.abs(line[i][1] - line[i - 1][1]); }
      spread.set(name, s);
    }
    const homes = [], numbers = [], near = new Grid(CELL), used = new Set();
    let centre = null, fromCentre = Infinity, done = 0;
    for (const [line, name] of homeStreets) {
      if (++done % 1500 === 0) await step(`Building homes: ${Math.round(100 * done / homeStreets.length)}%`);
      const s = spread.get(name), eastWest = s[0] > s[1];
      let at = 13, gone = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, ay] = line[i], [bx, by] = line[i + 1], length = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / length, uy = (by - ay) / length;
        for (; length && at <= gone + length; at += SPACING) for (const side of [1, -1]) {
          const d = at - gone, ox = -uy * side, oy = ux * side, x = ax + ux * d + ox * SETBACK, y = ay + uy * d + oy * SETBACK;
          if (!(x > 10 && y > 10 && x < WIDTH - 10 && y < HEIGHT - 10)) continue;
          if (clear.at(x, y).some(q => segDist(x, y, q[0], q[1], q[2], q[3]) < q[4] + BODY) || near.near(x, y, 16.5).length || lots.near(x, y, 32).length || inShape(x, y)) continue;
          near.add({ x, y }, x, y);
          homes.push(Math.round(x * 10), Math.round(y * 10), degrees(-ox, -oy));
          let number = 100 + 2 * Math.floor((eastWest ? x : y) / 1609.34 * 400) + ((eastWest ? oy : ox) > 0 ? 1 : 0);
          while (used.has(`${name}|${number}`)) number += 2;
          used.add(`${name}|${number}`);
          numbers.push(number);
          const c = Math.hypot(x - WIDTH / 2, y - HEIGHT / 2);
          if (c < fromCentre) { fromCentre = c; centre = { x: x - ox * SETBACK, y: y - oy * SETBACK }; }
        }
        gone += length;
      }
    }
    if (numbers.length < LEAST.homes) throw new MapMaker.TooEmpty("There are too few homes here to deliver to.");
    // Start in the middle, unless the food is somewhere else
    const closest = restaurants.reduce((a, b) => Math.hypot(b[0] - centre.x, b[1] - centre.y) < Math.hypot(a[0] - centre.x, a[1] - centre.y) ? b : a);
    const start = Math.hypot(closest[0] - centre.x, closest[1] - centre.y) < 1600 ? centre : { x: closest[0], y: closest[1] };

    return {
      counts: { ...counts, homes: numbers.length, streets: names.length },
      globals: {
        MAP_DATA: {
          bbox: box, scale: SCALE, classes: CLASSES, scc: linked.size, nodes: order.flatMap(n => units(nodes[n])), names, areas, lines, start: [tenth(start.x), tenth(start.y)],
          roads: roads.map(([cls, oneway, speed, name, run]) => [cls, oneway, speed, nameIndex.get(name), run.map(n => index[n])])
        },
        HOME_DATA: homes, HOUSE_NUMBERS: numbers, HOUSE_ZIPS: [], ZIP_CODES: [""],
        REAL_RESTAURANTS: restaurants, REAL_STATIONS: stations, REAL_SHOPS: shops
      }
    };
  }
  return { boxAround, query, build, sea, TooEmpty: class extends Error {} };
})();
