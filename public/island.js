/* The lake map's island: no bridge and no car ferry, so only drones can deliver there.
   On maps without one, ISLAND is null and everything here stays out of the way. */

const ISLAND = MAP_DATA.island || null;
const ISLAND_SHARE = 0.25;                           // of all orders, when a drone base is close enough
const ISLAND_PAY = 1.5;                              // island customers pay this many times the usual

const inRing = (ring, p) => {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > p.y) !== (ring[j + 1] > p.y) && p.x < (ring[j] - ring[i]) * (p.y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) odd = !odd;
  }
  return odd;
};
const onIsland = p => !!ISLAND && inRing(ISLAND.ring, p);
const isIslandHome = id => !!ISLAND && id >= ISLAND.from;
const inWater = p => !onIsland(p) && map.areas.some(a => a.kind === "water" && a.rings.reduce((odd, r) => odd !== inRing(r, p), false));

/* A drone-only order from a restaurant near one of the bases, or null if none is near enough */
function islandOrder() {
  if (!ISLAND || Math.random() >= ISLAND_SHARE) return null;
  const base = bases[Math.floor(Math.random() * bases.length)], miles = settings.drone.range;
  const home = Homes.get(ISLAND.from + Math.floor(Math.random() * (Homes.count - ISLAND.from)));
  if (!home || dist(home, base) > miles * 1609.34) return null;
  return { place: Restaurants.randomNear(base, miles), to: { home, stop: Homes.kerbOf(home) } };
}

/* The closest point on any drawn street, for a base on the island, where cars never go */
function nearestIslandStreet(p) {
  let best = null;
  for (const r of map.roads) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const [ax, ay, bx, by] = r.p.slice(i, i + 4), q = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = q ? Math.min(1, Math.max(0, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / q)) : 0;
    const at = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, street: r.name };
    if (!best || dist(at, p) < dist(best, p)) best = at;
  }
  return best;
}

/* People can take the ferry; cars and hot food can't */
const FERRY_SECONDS = 70, FERRY_WAIT = 14;
const ferry = {
  marker: null,
  setUp() {
    if (!ISLAND) return;
    this.marker = map.addMarker({ pos: { x: 0, y: 0 }, paint: paintFerry, size: 26, zoomRange: [12, 40], metres: 30, z: 1,
      info: () => ({ title: "⛴️ Passenger ferry", status: `To and from ${ISLAND.name}`, rows: [["Cars", "Not allowed"], ["Food deliveries", "Drones only"]] }) });
    this.update();
  },
  update() {
    if (!this.marker) return;
    const [ax, ay, bx, by] = ISLAND.ferry, half = FERRY_SECONDS + FERRY_WAIT, t = clock % (2 * half), back = t >= half;
    let f = Math.min(1, Math.max(0, (t % half - FERRY_WAIT) / FERRY_SECONDS));
    f = f * f * (3 - 2 * f);
    if (back) f = 1 - f;
    this.marker.pos = { x: ax + (bx - ax) * f, y: ay + (by - ay) * f };
    this.marker.heading = Math.atan2(bx - ax, by - ay) + (back ? Math.PI : 0);
    this.marker.moving = f > 0.01 && f < 0.99;
  }
};
function paintFerry(g, m) {
  const box = (x, y, w, h, fill, r = 3) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  if (m.moving) {
    g.fillStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.moveTo(-14, 40); g.lineTo(14, 40); g.lineTo(26, 95); g.lineTo(-26, 95); g.fill();
  }
  g.fillStyle = "#1e3a5f"; g.beginPath();
  g.moveTo(0, -50); g.quadraticCurveTo(19, -34, 18, -12); g.lineTo(16, 46); g.lineTo(-16, 46); g.lineTo(-18, -12); g.quadraticCurveTo(-19, -34, 0, -50); g.fill();
  g.fillStyle = "#e8d9b5"; g.beginPath();
  g.moveTo(0, -43); g.quadraticCurveTo(14, -30, 14, -12); g.lineTo(12.5, 42); g.lineTo(-12.5, 42); g.lineTo(-14, -12); g.quadraticCurveTo(-14, -30, 0, -43); g.fill();
  box(-10, -16, 20, 46, "#f8fafc"); box(-10, -16, 20, 7, "#0f3057"); box(-6, 8, 12, 10, "#d62828"); box(-3, 10, 6, 6, "#1f2937");
}

// --- Drawn into the map: docks, paths and trees ---
const Scenery = {
  trees: MAP_DATA.trees || [],                       // x, y and radius in decimetres, repeated
  clear(spot, stop) {                                // make room for a building
    const keep = [];
    for (let i = 0; i < this.trees.length; i += 3) {
      const [x, y] = this.trees.slice(i, i + 2);
      if (dist({ x, y }, spot) > 25 && distToSegment({ x, y }, spot.x, spot.y, stop.x, stop.y) > 9) keep.push(x, y, this.trees[i + 2]);
    }
    this.trees = keep;
  },
  draw(g, k, dpr, sx, sy, w, h) {
    if (!ISLAND || k < 0.1) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (k >= 0.3) {
      g.strokeStyle = "#ddcfae"; g.lineWidth = 1.4 * k; g.beginPath();
      for (const [ax, ay, bx, by] of MAP_DATA.paths) { g.moveTo(sx(ax), sy(ay)); g.lineTo(sx(bx), sy(by)); }
      g.stroke();
      for (const [x, y, deg, length, boat] of MAP_DATA.docks) {
        const px = sx(x), py = sy(y), a = deg * Math.PI / 180, far = 40 * k;
        if (px < -far || py < -far || px > w + far || py > h + far) continue;
        g.save(); g.translate(px, py); g.rotate(a); g.scale(k, k);
        g.fillStyle = "rgba(20,40,60,.25)"; g.fillRect(-0.3, -length + 0.8, 2.6, length + 2);
        g.fillStyle = "#a9825a"; g.fillRect(-1.1, -length, 2.2, length + 4); g.fillRect(-3.4, -length, 6.8, 3.4);
        g.strokeStyle = "rgba(60,40,20,.35)"; g.lineWidth = 0.2; g.beginPath();
        for (let i = -length; i < 3; i += 1) { g.moveTo(-1.1, i); g.lineTo(1.1, i); }
        g.stroke();
        for (let b = 0; b < boat; b++) {
          const bx = b ? -4 : 4, by = -length * 0.55;
          g.fillStyle = ["#f8fafc", "#b91c1c", "#1d4ed8", "#0f766e"][(x + y + b | 0) % 4]; g.beginPath();
          g.moveTo(bx, by - 4.2); g.quadraticCurveTo(bx + 1.7, by - 1.5, bx + 1.4, by + 3.4); g.lineTo(bx - 1.4, by + 3.4); g.quadraticCurveTo(bx - 1.7, by - 1.5, bx, by - 4.2); g.fill();
          g.fillStyle = "#e8dcc4"; g.fillRect(bx - 0.8, by - 1, 1.6, 3.4);
          g.fillStyle = "#94a3b8"; g.fillRect(bx - 0.8, by - 0.6, 1.6, 0.6);
        }
        g.restore();
      }
    }
    const t = this.trees, seen = [];
    for (let i = 0; i < t.length; i += 3) {
      const x = sx(t[i]), y = sy(t[i + 1]), r = Math.max(0.8, t[i + 2] / 10 * k);
      if (x > -r && y > -r && x < w + r && y < h + r) seen.push([x, y, r, (t[i] * 7 + t[i + 1] * 13) % 4]);
    }
    const LEAF = ["#4f7f45", "#5f8f4e", "#47723f", "#6b9a55"], TOP = ["#6e9e5e", "#7fae69", "#5f8f53", "#8cb873"];
    const dots = (pick, fill, dx, dy, size) => {
      g.fillStyle = fill; g.beginPath();
      for (const [x, y, r, c] of seen) if (pick < 0 || c === pick) { g.moveTo(x + dx * r + r * size, y + dy * r); g.arc(x + dx * r, y + dy * r, r * size, 0, 7); }
      g.fill();
    };
    if (k >= 0.3) dots(-1, "rgba(30,45,30,.25)", 0.25, 0.32, 1);
    LEAF.forEach((c, i) => dots(i, c, 0, 0, 1));
    if (k >= 0.6) TOP.forEach((c, i) => dots(i, c, -0.22, -0.22, 0.58));
  }
};

// --- Lake houses, in metres around (0,0) with the street towards -y and the water, if any, towards +y ---
const LAKE_ROOFS = [[112, 82, 60], [84, 100, 118], [72, 98, 80], [136, 62, 52], [78, 78, 82], [128, 122, 112], [156, 128, 92]];
const LAKE_SHADES = LAKE_ROOFS.map(c => Array.from({ length: 16 }, (_, i) => `rgb(${c.map(v => Math.min(255, Math.round(v * (0.74 + i * 0.045)))).join(",")})`));

function paintLakeHouse(g, home, detail) {
  const kind = ISLAND.kinds[home.id - ISLAND.from], r = (Math.imul(home.id + 1, 2654435761) >>> 0) / 4294967296;
  const pick = n => Math.floor(r * n * 991) % n, side = pick(2) ? 1 : -1, shades = LAKE_SHADES[pick(LAKE_SHADES.length)], h = home.heading;
  const tone = facing => shades[Math.round(7.5 + 7.5 * Math.cos(h + facing + Math.PI / 4))];
  const FRONT = tone(0), RIGHT = tone(Math.PI / 2), BACK = tone(Math.PI), LEFT = tone(-Math.PI / 2);
  const poly = (fill, ...p) => { g.fillStyle = fill; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const rect = (x, y, w, d, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, d); };
  /* Two-sided roof with its ridge along x or y */
  const gableX = (x, y, w, d) => { rect(x, y, w, d / 2, FRONT); rect(x, y + d / 2, w, d / 2, BACK); };
  const gableY = (x, y, w, d) => { rect(x, y, w / 2, d, LEFT); rect(x + w / 2, y, w / 2, d, RIGHT); };
  const [w, d] = [[9.5, 8], [12, 7.5], [15, 9]][kind], drive = side * (w / 2 + (kind === 2 ? -3 : 1.8));

  rect(drive - 1.6, -19, 3.2, 19 - (kind === 2 ? d / 2 : 1), "#d9ccb0");                  // gravel drive
  if (detail) {
    g.save(); g.rotate(-h); g.translate(1.2, 1.6); g.rotate(h); g.fillStyle = "rgba(30,40,30,.28)";
    g.fillRect(-w / 2, -d / 2, w, d);
    if (kind === 1) g.fillRect(-side * w / 2 + (side > 0 ? 0 : -5.5), -d / 2, 5.5, d + 5);
    if (kind === 2) g.fillRect(-3, -d / 2 - 2.5, 6, d + 2.5);
    g.restore();
  }
  const planks = (x, y, pw, pd) => {
    rect(x, y, pw, pd, "#b08a62");
    if (!detail) return;
    g.strokeStyle = "rgba(70,45,25,.3)"; g.lineWidth = 0.15; g.beginPath();
    for (let i = x + 0.8; i < x + pw; i += 0.8) { g.moveTo(i, y); g.lineTo(i, y + pd); }
    g.stroke();
  };
  if (kind === 0) {                                                                       // cottage with a front porch
    planks(-w / 2 + 0.8, -d / 2 - 2, w - 1.6, 2.2);
    gableX(-w / 2, -d / 2, w, d);
  } else if (kind === 1) {                                                                // L shape around a patio
    const wing = side > 0 ? -w / 2 : w / 2 - 5.5;
    rect(side > 0 ? wing + 5.5 : -w / 2, d / 2, w - 5.5, 4, "#cfc8ba");
    gableX(-w / 2, -d / 2, w, d); gableY(wing, 0, 5.5, d / 2 + 5);
  } else {                                                                                // big house with a deck towards the lake
    planks(-w / 2 + 1, d / 2 - 0.2, w - 2, 4.8);
    const a = w / 2 - 4;
    poly(FRONT, -w / 2, -d / 2, w / 2, -d / 2, a, 0, -a, 0); poly(BACK, -w / 2, d / 2, w / 2, d / 2, a, 0, -a, 0);
    poly(LEFT, -w / 2, -d / 2, -w / 2, d / 2, -a, 0); poly(RIGHT, w / 2, -d / 2, w / 2, d / 2, a, 0);
    poly(LEFT, -3, -d / 2 - 2.5, 0, -d / 2 - 2.5, 0, 0, -3, -d / 2 + 3); poly(RIGHT, 3, -d / 2 - 2.5, 0, -d / 2 - 2.5, 0, 0, 3, -d / 2 + 3);
    if (detail) {
      const ux = side * 3.6, uy = d / 2 + 2.4;                                            // umbrella over the table
      g.fillStyle = "rgba(30,40,30,.25)"; g.beginPath(); g.arc(ux + 0.4, uy + 0.5, 1.4, 0, 7); g.fill();
      g.fillStyle = ["#d62828", "#0f766e", "#f8fafc"][pick(3)]; g.beginPath(); g.arc(ux, uy, 1.4, 0, 7); g.fill();
      rect(-side * 4.6 - 0.9, uy - 0.5, 1.8, 0.7, "#f1ece0");
    }
  }
  if (!detail) return;
  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 0.25; g.beginPath();
  if (kind === 2) { g.moveTo(-w / 2 + 4, 0); g.lineTo(w / 2 - 4, 0); g.moveTo(0, -d / 2 - 2.5); g.lineTo(0, 0); }
  else { g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); }
  g.stroke();
  g.strokeStyle = "rgba(30,25,20,.45)"; g.lineWidth = 0.3; g.strokeRect(-w / 2, -d / 2, w, d);
  rect(side * (w / 2 - 2.6) - 0.6, 1.2, 1.3, 1.5, "#8a8078");                               // stone chimney
}
