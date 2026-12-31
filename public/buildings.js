/* Restaurants, repair shops, garages and drone bases: fixed buildings drawn into the map.
   Drawn in metres around (0,0) with the street towards -y, like the gas stations. */

const OWN_SHARE = 3;                      // a restaurant the player owns gets this many times the orders of any other
const LOT_RADIUS = 20;                    // clear ground a garage or base needs
const ROAD_HALF_WIDTH = [4.5, 5.5, 7, 8, 9, 9, 4];                     // by road class
const LINE_HALF_WIDTH = { stream: 2, river: 6, rail: 3, taxiway: 8, runway: 23 };

/* Permanent buildings on main roads, with what the hover card needs: place, size and text. */
function roadsideBuildings(data, draw, info) {
  return data.map((row, id) => {
    const [x, y, deg] = row;
    if (deg === null) {                     // a real one
      const place = Object.assign(realLot(row), { id, draw });
      return Object.assign(place, { pos: place, size: 36 * START_SCALE, zoomRange: [0, Infinity], info: () => info(place) });
    }
    const heading = deg * Math.PI / 180;
    const stop = Roads.snap({ x: x + Math.sin(heading) * 27, y: y + Math.cos(heading) * 27 }, true);
    const place = { x, y, heading, stop, id, reach: 27, draw };
    return Object.assign(place, { pos: place, size: 36 * START_SCALE, zoomRange: [0, Infinity], info: () => info(place) });
  }).filter(b => b.scale || dist(b, b.stop) < 45);
}

/* Where worn-out taxis and drones are repaired. */
const Shops = (() => {
  const list = roadsideBuildings(typeof REAL_SHOPS === "undefined" ? SHOP_DATA : REAL_SHOPS, drawShop, p => shopInfo(p));
  const nearest = from => list.reduce((a, b) => dist(b, from) < dist(a, from) ? b : a);
  /* Where a car leaves the road for this shop: just outside its doors. */
  const door = s => ({ x: s.x + Math.sin(s.heading) * 9, y: s.y + Math.cos(s.heading) * 9, stop: s.stop });
  return { list, nearest, door };
})();

const Restaurants = (() => {
  const list = typeof REAL_RESTAURANTS === "undefined" ? roadsideBuildings(RESTAURANT_DATA, drawRestaurant, p => restaurantInfo(p)) : REAL_RESTAURANTS.map(real);
  for (const p of list) if (p.name) Homes.clear(p.x, p.y, p.x, p.y, h => dist(h, p) < 12 + 18 * p.scale);        // invented homes make way

  /* A restaurant from OpenStreetMap, turned to face its nearest street, which may be across a parking lot */
  function real([x, y, scale, name, foods, address], id) {
    const stop = Roads.snap({ x, y }, true), place = { x, y, heading: Math.atan2(stop.x - x, stop.y - y), stop, id, scale, name, foods, address, reach: dist({ x, y }, stop), draw: drawRestaurant };
    return Object.assign(place, { pos: place, size: 36 * START_SCALE * scale, zoomRange: [0, Infinity], info: () => restaurantInfo(place) });
  }

  /* How many orders it gets, compared with others */
  const share = r => (0.5 + Popularity.of(r)) * (r.owned ? OWN_SHARE : 1);
  /* A random restaurant within range, or the closest one if none is. */
  function randomNear(from, maxMiles) {
    const near = list.filter(r => dist(r, from) > 150 && dist(r.stop, from) > 150 && dist(r, from) <= maxMiles * 1609.34);
    if (near.length) {                      // popular ones and the player's own get more of the orders
      const total = near.reduce((sum, r) => sum + share(r), 0);
      let pick = Math.random() * total;
      for (const r of near) if ((pick -= share(r)) < 0) return r;
      return near.at(-1);
    }
    return list.reduce((a, b) => dist(a, from) < 150 || dist(b, from) >= 150 && dist(b, from) < dist(a, from) ? b : a);
  }
  return { list, randomNear, share };
})();

/* How popular each restaurant is, from 0 to 1: its place among all those on this map, going by the homes within a mile (60%), how many
   branches its name has (25%) and how fast its street is (15%). Popular ones get more orders and cost more to buy. */
const Popularity = (() => {
  const MILE = 1609.34, CELL = 200;
  const weightOf = [0.6, 0.25, 0.15], nameKey = name => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  let homes = null, branches = null, ranks = null;
  function homesNear(p) {
    if (!homes) {
      homes = new Map();
      for (let i = 0; i < HOME_DATA.length; i += 3) {
        const key = `${HOME_DATA[i] / 10 / CELL | 0},${HOME_DATA[i + 1] / 10 / CELL | 0}`;
        homes.set(key, (homes.get(key) || 0) + 1);
      }
    }
    const reach = Math.ceil(MILE / CELL), cx = p.x / CELL | 0, cy = p.y / CELL | 0;
    let n = 0;
    for (let x = cx - reach; x <= cx + reach; x++) for (let y = cy - reach; y <= cy + reach; y++) {
      if (Math.hypot((x + 0.5) * CELL - p.x, (y + 0.5) * CELL - p.y) <= MILE) n += homes.get(`${x},${y}`) || 0;
    }
    return n;
  }
  /* Share of a sorted list that is below v, counting ties as half */
  function rank(sorted, v) {
    let below = 0, same = 0;
    for (const s of sorted) if (s < v) below++; else if (s === v) same++; else break;
    return sorted.length ? (below + same / 2) / sorted.length : 0.5;
  }
  function setUp() {
    const all = Restaurants.list.filter(r => !(r.owned && !r.bought)), sort = list => list.sort((a, b) => a - b);
    branches = new Map();
    for (const r of all) if (r.name) branches.set(nameKey(r.name), (branches.get(nameKey(r.name)) || 0) + 1);
    ranks = [homesNear, branchesOf, speedOf].map(f => sort(all.map(f)));
    ranks.push(sort(all.map(blend)));
  }
  const branchesOf = r => (r.name && branches.get(nameKey(r.name))) || 1;
  const speedOf = r => Roads.segs[r.stop.seg] ? Roads.segs[r.stop.seg].mps : 0;
  const blend = r => [homesNear, branchesOf, speedOf].reduce((sum, f, i) => sum + weightOf[i] * rank(ranks[i], f(r)), 0);
  /* Worked out once for each, so a new name doesn't change it */
  function of(r) {
    if (!ranks) setUp();
    if (r.popularity === undefined) r.popularity = rank(ranks[3], blend(r));
    return r.popularity;
  }
  const count = r => Math.min(5, 1 + Math.floor(of(r) * 5));
  const stars = r => { const n = count(r); return "★".repeat(n) + "☆".repeat(5 - n); };
  return { of, count, stars, homesNear: r => r.homesNear ?? (r.homesNear = homesNear(r)) };
})();

function distToSegment(p, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
  const t = q ? Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.y - ay) * dy) / q)) : 0;
  return Math.hypot(p.x - ax - dx * t, p.y - ay - dy * t);
}

/* The closest spot to `pos` that is clear of roads, rails, water and other buildings.
   Homes in the way make room. A spot found once is found again when a save is loaded. */
function findLot(map, pos) {
  const FAR = 400, lines = [], water = [];
  const nearby = (b, pad) => b[0] - pad < pos.x && b[2] + pad > pos.x && b[1] - pad < pos.y && b[3] + pad > pos.y;
  const addLine = (p, half) => {
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (distToSegment(pos, p[i], p[i + 1], p[i + 2], p[i + 3]) < FAR + 60) lines.push([p[i], p[i + 1], p[i + 2], p[i + 3], half]);
    }
  };
  for (const r of map.roads) if (nearby(r.box, FAR + 60)) addLine(r.p, ROAD_HALF_WIDTH[r.cls]);
  for (const l of map.lines) if (nearby(l.box, FAR + 60)) addLine(l.p, LINE_HALF_WIDTH[l.kind]);
  for (const a of map.areas) {
    if (a.kind !== "water" || !nearby(a.box, FAR + 60)) continue;
    water.push(a.rings);
    a.rings.forEach(r => addLine(r, 0));
  }
  const wet = (rings, p) => {
    let odd = false;
    for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if ((r[i + 1] > p.y) !== (r[j + 1] > p.y) && p.x < (r[j] - r[i]) * (p.y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
    }
    return odd;
  };
  const clear = p => p.x > 25 && p.y > 25 && p.x < World.width - 25 && p.y < World.height - 25
    && map.buildings.every(b => dist(b, p) >= 42 - 0.01)
    && lines.every(l => distToSegment(p, ...l) >= l[4] + LOT_RADIUS - 0.01)
    && !water.some(rings => wet(rings, p));

  let spot = null;
  for (let r = 0; r <= FAR && !spot; r += 6) {
    const n = Math.max(1, Math.round(2 * Math.PI * r / 8));
    for (let i = 0; i < n && !spot; i++) {
      const a = 2 * Math.PI * i / n, p = { x: pos.x + r * Math.cos(a), y: pos.y + r * Math.sin(a) };
      if (clear(p)) spot = p;
    }
  }
  return spot;
}
/* Put a building there */
function claimLot(map, pos, draw, info) {
  const spot = findLot(map, pos) || { x: pos.x, y: pos.y };
  const stop = onIsland(spot) ? nearestIslandStreet(spot) : Roads.snap(spot, true);
  Scenery.clear(spot, stop);
  const lot = { ...spot, stop, heading: Math.atan2(stop.x - spot.x, stop.y - spot.y), reach: dist(spot, stop), draw };
  Object.assign(lot, { pos: lot, size: 36 * START_SCALE, zoomRange: [0, Infinity], info: () => info(lot) });
  Homes.clear(spot.x, spot.y, stop.x, stop.y, h => dist(h, spot) < 32 || distToSegment(h, spot.x, spot.y, stop.x, stop.y) < 13);
  map.buildings.push(lot);
  map.drawn = null;                       // redraw the map with the new building on it
  return lot;
}

// --- How they look ---
function buildingPen(g, b) {
  const rect = (x, y, w, h, fill, r = 0) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  return {
    rect,
    shadow(x, y, w, h, d) {               // falls to the south-east on screen
      g.save(); g.rotate(-b.heading); g.translate(d, d * 1.3); g.rotate(b.heading);
      rect(x, y, w, h, "rgba(20,24,32,.3)", 0.6); g.restore();
    },
    line(colour, width, ...p) {
      g.strokeStyle = colour; g.lineWidth = width; g.beginPath();
      for (let i = 0; i < p.length; i += 4) { g.moveTo(p[i], p[i + 1]); g.lineTo(p[i + 2], p[i + 3]); }
      g.stroke();
    },
    sign(emoji, x, y, size, back) {       // always upright
      g.save(); g.translate(x, y); g.rotate(-b.heading);
      if (back) rect(-size * 0.7, -size * 0.7, size * 1.4, size * 1.4, back, size * 0.25);
      g.fillStyle = "#000";
      g.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(emoji, 0, size * 0.08);
      g.restore();
    }
  };
}

const AWNINGS = ["#d62828", "#2a7f62", "#e07a1f", "#30569c", "#8a3a86"];
function drawRestaurant(g, b) {
  const { rect, shadow, line, sign } = buildingPen(g, b), colour = AWNINGS[b.id % AWNINGS.length];
  if (b.reach < 60) rect(-3.5, -b.reach, 7, b.reach - 12 * (b.scale || 1), "#8b9099");
  if (b.scale) g.scale(b.scale, b.scale);
  rect(-17, -13, 34, 26, b.owned ? OWN_LOT : "#8b9099", 2);
  line("rgba(255,255,255,.75)", 0.3, ...[-15, -11.8, -8.6, 8.6, 11.8, 15].flatMap(x => [x, -12, x, -7]));
  shadow(-13, -3, 26, 14, 1.3);
  rect(-13, -3, 26, 14, "#cfc6b8", 0.5);
  rect(-12, -2, 24, 12, "#b9ae9d", 0.4);
  for (let i = 0; i < 13; i++) rect(-13 + 2 * i, -5.2, 2, 2.6, i % 2 ? "#fff8ee" : colour);
  rect(7.5, 5.5, 3, 3, "#8f969e", 0.4); rect(-10.5, 6, 2.4, 2.4, "#8f969e", 1.2);
  sign(b.foods && b.foods.length ? DISHES[b.foods[0]].emoji : "🍴", 0, 4, 6, colour);
}

function drawShop(g, b) {
  const { rect, shadow, line, sign } = buildingPen(g, b);
  if (b.reach < 60) rect(-10, -b.reach, 20, b.reach - 12, "#8b9099");
  rect(-18, -14, 36, 28, "#8b9099", 2);
  shadow(-16, -4, 32, 16, 1.5);
  rect(-16, -4, 32, 16, "#b45309", 0.5);
  rect(-15, -3, 30, 14, "#d97706", 0.4);
  for (const x of [-14.5, -4.5, 5.5]) {   // open bays with a car lift in each
    rect(x, -5.4, 9, 2.6, "#1f2937", 0.2);
    line("#facc15", 0.4, x + 2.5, -5, x + 2.5, -3.2, x + 6.5, -5, x + 6.5, -3.2);
  }
  for (const [x, y] of [[-16, -12], [-13.6, -12], [-14.8, -10]]) {     // tyre pile
    g.beginPath(); g.arc(x, y, 1.1, 0, 7); g.fillStyle = "#111827"; g.fill();
    g.beginPath(); g.arc(x, y, 0.45, 0, 7); g.fillStyle = "#9aa0a8"; g.fill();
  }
  sign("🔧", 0, 4, 8, "#f8fafc");
}

/* Marker painter: how many vehicles are in a shop. Nothing when it is empty. */
function paintShopCount(g, m) {
  const n = vehiclesIn(m.shop).length;
  if (!n) return;
  g.beginPath(); g.arc(0, 0, 44, 0, 7);
  g.fillStyle = m.fill || "#dc2626"; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 9; g.stroke();
  g.fillStyle = "#fff"; g.font = `bold ${n > 9 ? 48 : 60}px Arial, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(n, 0, 4);
}

function drawGarage(g, b) {
  const { rect, shadow, line, sign } = buildingPen(g, b);
  rect(-10, -b.reach, 20, b.reach - 12, "#8b9099");
  rect(-18, -14, 36, 28, "#8b9099", 2);
  shadow(-16, -5, 32, 17, 1.5);
  rect(-16, -5, 32, 17, "#2f7d4a", 0.5);
  rect(-15, -4, 30, 15, "#3f9a5e", 0.4);
  line("rgba(0,0,0,.14)", 0.35, ...[-10, -5, 0, 5, 10].flatMap(x => [x, -4, x, 11]));
  for (const x of [-14.5, -4.5, 5.5]) {   // three roll-up doors
    rect(x, -6.2, 9, 2, "#e8eaed", 0.2);
    line("#9aa0a8", 0.25, x + 0.4, -5.2, x + 8.6, -5.2);
  }
  line("rgba(250,204,21,.9)", 0.4, -5, -13, -5, -7, 5, -13, 5, -7);
  sign("🚖", 0, 3.5, 8, "#f8fafc");
}

function drawDroneBase(g, b) {
  const { rect, shadow, line, sign } = buildingPen(g, b);
  rect(-3, -b.reach, 6, b.reach - 12, "#8b9099");
  rect(-18, -14, 36, 28, "#5d6875", 2);
  line("rgba(255,255,255,.35)", 0.3, -17, -13, 17, -13, 17, -13, 17, 13, 17, 13, -17, 13, -17, 13, -17, -13);
  // Landing pad in the middle, where the drones come down
  g.lineWidth = 0.9; g.strokeStyle = "#38bdf8"; g.fillStyle = "#334155";
  g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); g.stroke();
  line("#e2e8f0", 1.3, -2.8, -4, -2.8, 4, 2.8, -4, 2.8, 4, -2.8, 0, 2.8, 0);
  // Hut with solar panels
  shadow(-16.5, 1, 6.5, 11, 1);
  rect(-16.5, 1, 6.5, 11, "#cbd5e1", 0.4);
  for (const y of [2, 5.3, 8.6]) rect(-15.6, y, 4.7, 2.6, "#1e3a8a", 0.2);
  // Chargers
  for (const x of [11, 14]) for (const y of [-11, 8]) rect(x, y, 1.8, 3, "#22c55e", 0.4);
  sign("⚡", -13, -9, 4.5, "#0284c7");
  solar.paint(g, b);
}
