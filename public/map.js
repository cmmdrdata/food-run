/* Local map engine: projection, road snapping, routing and drawing.
   World coordinates are metres: x east and y north of the map's SW corner. */

const World = (() => {
  const [S, W, N, E] = MAP_DATA.bbox;
  const MY = 111195, MX = MY * Math.cos((S + N) / 2 * Math.PI / 180);
  const kx = MX / MAP_DATA.scale, ky = MY / MAP_DATA.scale;
  return {
    width: (E - W) * MX, height: (N - S) * MY, kx, ky,
    fromLatLng: p => ({ x: (p.lng - W) * MX, y: (p.lat - S) * MY }),
    toLatLng: p => ({ lat: S + p.y / MY, lng: W + p.x / MX }),
    clamp(p) {
      return { x: Math.min(this.width, Math.max(0, p.x)), y: Math.min(this.height, Math.max(0, p.y)) };
    },
    contains(p) { return p.x >= 0 && p.y >= 0 && p.x <= this.width && p.y <= this.height; }
  };
})();

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const Roads = (() => {
  const n = MAP_DATA.nodes.length / 2, scc = MAP_DATA.scc;
  const X = new Float64Array(n), Y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    X[i] = MAP_DATA.nodes[2 * i] * World.kx;
    Y[i] = MAP_DATA.nodes[2 * i + 1] * World.ky;
  }

  // Drivable segments: only those between mutually reachable nodes.
  const segs = [];
  for (const [cls, oneway, mph, name, ids] of MAP_DATA.roads) {
    for (let i = 0; i + 1 < ids.length; i++) {
      const a = ids[i], b = ids[i + 1];
      if (a >= scc || b >= scc) continue;
      const len = Math.hypot(X[b] - X[a], Y[b] - Y[a]);
      segs.push({ a, b, oneway: !!oneway, len, mps: mph * 0.44704, street: cls <= 3, name: MAP_DATA.names[name] });
    }
  }
  const adj = Array.from({ length: scc }, () => []);
  segs.forEach((s, i) => {
    adj[s.a].push({ to: s.b, seg: i });
    if (!s.oneway) adj[s.b].push({ to: s.a, seg: i });
  });

  const CELL = 250, cols = Math.ceil(World.width / CELL) + 1, rows = Math.ceil(World.height / CELL) + 1;
  const grid = Array.from({ length: cols * rows }, () => []);
  segs.forEach((s, i) => {
    const x0 = Math.min(X[s.a], X[s.b]) / CELL | 0, x1 = Math.max(X[s.a], X[s.b]) / CELL | 0;
    const y0 = Math.min(Y[s.a], Y[s.b]) / CELL | 0, y1 = Math.max(Y[s.a], Y[s.b]) / CELL | 0;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) grid[cy * cols + cx].push(i);
  });

  function project(i, p) {
    const s = segs[i], dx = X[s.b] - X[s.a], dy = Y[s.b] - Y[s.a];
    let t = s.len ? ((p.x - X[s.a]) * dx + (p.y - Y[s.a]) * dy) / (s.len * s.len) : 0;
    t = Math.min(1, Math.max(0, t));
    return { x: X[s.a] + dx * t, y: Y[s.a] + dy * t, seg: i, t };
  }

  /* Nearest point on a road. streetsOnly skips highways and ramps. */
  function snap(p, streetsOnly = false) {
    p = World.clamp(p);
    const cx = p.x / CELL | 0, cy = p.y / CELL | 0;
    let best = null, bestD = Infinity;
    for (let r = 0; r < Math.max(cols, rows); r++) {
      if (best && bestD <= (r - 1) * CELL) break;
      for (let y = cy - r; y <= cy + r; y++) {
        if (y < 0 || y >= rows) continue;
        const edge = y === cy - r || y === cy + r;
        for (let x = cx - r; x <= cx + r; x += edge || r === 0 ? 1 : 2 * r) {
          if (x < 0 || x >= cols) continue;
          for (const i of grid[y * cols + x]) {
            if (streetsOnly && !segs[i].street) continue;
            const q = project(i, p), d = dist(p, q);
            if (d < bestD) { bestD = d; best = q; }
          }
        }
      }
    }
    return best;
  }

  // --- A* on travel time ---
  const MAX_MPS = 70 * 0.44704;
  const cost = new Float64Array(scc), stamp = new Int32Array(scc), done = new Int32Array(scc);
  const prevNode = new Int32Array(scc), prevSeg = new Int32Array(scc);
  let run = 0;

  function push(h, f, v) {
    let i = h.length; h.push(null);
    while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= f) break; h[i] = h[p]; i = p; }
    h[i] = [f, v];
  }
  function pop(h) {
    const top = h[0], last = h.pop(), n = h.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && h[c + 1][0] < h[c][0]) c++;
        if (h[c][0] >= last[0]) break;
        h[i] = h[c]; i = c;
      }
      h[i] = last;
    }
    return top;
  }

  /* Route between two places. Keeps a vehicle on the segment it is already
     driving (from.seg), so it never hops between a bridge and the road below.
     Returns { pts, segs, meters, seconds }; segs[i] joins pts[i] to pts[i+1]. */
  function route(from, to, closed = null) {              // closed: segments to stay off, or get off soon
    const a = from.seg === undefined ? snap(from) : project(from.seg, from);
    const b = to.seg === undefined ? snap(to) : project(to.seg, to);
    const sa = segs[a.seg], sb = segs[b.seg];

    if (a.seg === b.seg && (!sa.oneway || b.t >= a.t)) {
      const meters = dist(a, b);
      return { pts: [a, b], segs: [a.seg], meters, seconds: meters / sa.mps };
    }

    run++;
    const heap = [];
    const h = v => Math.hypot(X[v] - b.x, Y[v] - b.y) / MAX_MPS;
    const relax = (v, c, pn, ps) => {
      if (stamp[v] === run && cost[v] <= c) return;
      stamp[v] = run; cost[v] = c; prevNode[v] = pn; prevSeg[v] = ps;
      push(heap, c + h(v), v);
    };
    relax(sa.b, (1 - a.t) * sa.len / sa.mps, -1, a.seg);
    if (!sa.oneway) relax(sa.a, a.t * sa.len / sa.mps, -1, a.seg);

    let endNode = -1, endCost = Infinity;
    while (heap.length) {
      const [f, v] = pop(heap);
      if (f >= endCost) break;
      if (done[v] === run) continue;
      done[v] = run;
      if (v === sb.a) {
        const c = cost[v] + b.t * sb.len / sb.mps;
        if (c < endCost) { endCost = c; endNode = v; }
      }
      if (v === sb.b && !sb.oneway) {
        const c = cost[v] + (1 - b.t) * sb.len / sb.mps;
        if (c < endCost) { endCost = c; endNode = v; }
      }
      for (const e of adj[v]) {
        const s = segs[e.seg];
        if (done[e.to] !== run) relax(e.to, cost[v] + s.len / s.mps * (closed && closed.has(e.seg) ? 50 : 1), v, e.seg);
      }
    }
    if (endNode < 0) return null;

    const pts = [b], used = [b.seg];
    for (let v = endNode; v !== -1; v = prevNode[v]) {
      pts.push({ x: X[v], y: Y[v], node: v });
      used.push(prevSeg[v]);
    }
    pts.push(a);
    pts.reverse(); used.reverse();
    let meters = 0, seconds = 0;
    for (let i = 1; i < pts.length; i++) { const m = dist(pts[i - 1], pts[i]); meters += m; seconds += m / segs[used[i - 1]].mps; }
    return { pts, segs: used, meters, seconds: closed ? seconds : endCost };
  }

  /* Driving time from a place to every node, in seconds, with no traffic */
  function secondsFrom(from) {
    const a = from.seg === undefined ? snap(from) : project(from.seg, from), sa = segs[a.seg];
    const best = new Float64Array(scc).fill(Infinity), heap = [];
    const relax = (v, c) => { if (c < best[v]) { best[v] = c; push(heap, c, v); } };
    relax(sa.b, (1 - a.t) * sa.len / sa.mps);
    if (!sa.oneway) relax(sa.a, a.t * sa.len / sa.mps);
    while (heap.length) {
      const [c, v] = pop(heap);
      if (c > best[v]) continue;
      for (const e of adj[v]) relax(e.to, c + segs[e.seg].len / segs[e.seg].mps);
    }
    return best;
  }

  /* Random street location between 0.2 and maxMiles away (straight line). */
  function randomNear(from, maxMiles) {
    let fallback = null;
    for (let i = 0; i < 200; i++) {
      const m = (0.2 + Math.random() * Math.max(0, maxMiles - 0.2)) * 1609.34;
      const ang = Math.random() * 2 * Math.PI;
      const p = { x: from.x + m * Math.cos(ang), y: from.y + m * Math.sin(ang) };
      if (!World.contains(p)) continue;
      const q = snap(p, true);
      fallback = q;
      if (dist(p, q) < 300 && dist(from, q) > 150 && dist(from, q) <= maxMiles * 1609.34) return q;
    }
    return fallback || snap(from, true);
  }

  return { X, Y, segs, snap, route, randomNear, secondsFrom };
})();

/* Moves along a route at a given speed. */
class Walker {
  constructor(route) {
    this.route = route; this.i = 0; this.along = 0;
    this.gone = 0; this.nextStop = 0; this.atRed = false;
    this.barrier = null; this.held = false;             // see closures
  }
  /* Like advance, but holds at red lights listed in route.stops. */
  drive(meters) {
    const stops = this.route.stops || [];
    this.atRed = false;
    const room = this.barrier ? Math.max(0, this.barrier.stop - this.gone) : Infinity;
    this.held = meters >= room;
    if (this.held) meters = room;
    while (this.nextStop < stops.length && this.gone + meters >= stops[this.nextStop].at) {
      const s = stops[this.nextStop];
      if (Lights.isRed(s.light, s.heading)) {
        meters = Math.max(0, s.at - this.gone);
        this.atRed = true;
        break;
      }
      this.nextStop++;
    }
    this.gone += meters;
    return this.advance(meters);
  }
  /* Metres to the first red light within reach, or Infinity */
  toRed(reach) {
    const stops = this.route.stops || [], room = this.barrier ? Math.max(0, this.barrier.stop - this.gone) : Infinity;
    for (let n = this.nextStop; n < stops.length && stops[n].at - this.gone <= reach; n++) if (Lights.isRed(stops[n].light, stops[n].heading)) return Math.min(room, Math.max(0, stops[n].at - this.gone));
    return room;
  }
  get finished() { return this.i >= this.route.pts.length - 1; }
  advance(meters) {
    const { pts, segs } = this.route;
    this.along += meters;
    while (!this.finished) {
      const p = pts[this.i], q = pts[this.i + 1], len = dist(p, q);
      if (this.along < len) {
        const t = this.along / len;
        this.heading = Math.atan2(q.x - p.x, q.y - p.y);      // clockwise from north
        return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, seg: segs[this.i] };
      }
      this.along -= len;
      this.i++;
    }
    const last = pts[pts.length - 1];
    return { x: last.x, y: last.y, seg: segs[segs.length - 1] };
  }
}

/* Longest nearly straight stretch of a road, as start and end offsets into p. */
function straightest(p) {
  let best = -1, from = 0, to = 2;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dir = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]);
    let j = i + 2;
    while (j + 3 < p.length) {
      const turn = Math.atan2(p[j + 3] - p[j + 1], p[j + 2] - p[j]) - dir;
      if (Math.cos(turn) < 0.985) break;
      j += 2;
    }
    const d = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]);
    if (d > best) { best = d; from = i; to = j; }
  }
  return [from, to];
}

/* Two "#rrggbb" colours blended: 0 is all a, 1 is all b */
function mixColours(a, b, share) {
  const at = (c, i) => parseInt(c.slice(i, i + 2), 16);
  return `rgb(${[1, 3, 5].map(i => Math.round(at(a, i) + (at(b, i) - at(a, i)) * share)).join(",")})`;
}

const START_SCALE = 0.5;

class MapView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.base = document.createElement("canvas");
    this.center = { x: World.width / 2, y: World.height / 2 };
    this.scale = START_SCALE;               // CSS pixels per metre
    this.markers = new Set();
    this.buildings = [];                    // { x, y, heading, draw } drawn into the map at true size
    this.onClick = null;
    this.onDrag = null;
    this.mouse = null;                      // where the mouse is over the map, if it is
    this.drawGround = null;                 // called under the markers
    this.drawSky = null;                    // called over everything
    this.sprites = new Map();
    this.frost = 0;                         // 0 to 1: how white the ground is
    this.drawn = null;
    this.prepare();
    this.bindInput();
    addEventListener("resize", () => this.resize());
    this.resize();
  }

  prepare() {
    const box = (get, n) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const [x, y] = get(i);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      return [x0, y0, x1, y1];
    };
    const ring = flat => Float32Array.from(flat, (v, i) => v * (i % 2 ? World.ky : World.kx));
    const boxOf = r => box(i => [r[2 * i], r[2 * i + 1]], r.length / 2);
    this.roads = MAP_DATA.roads.map(([cls, , , name, ids]) => {
      const p = new Float32Array(ids.length * 2);
      ids.forEach((id, i) => { p[2 * i] = Roads.X[id]; p[2 * i + 1] = Roads.Y[id]; });
      return { cls, name: MAP_DATA.names[name], p, box: boxOf(p) };
    });
    const order = { industrial: 0, shops: 1, green: 2, water: 3, sand: 4, land: 5 };
    this.areas = MAP_DATA.areas.map(([kind, rings]) => {
      const rs = rings.map(ring), b = rs.map(boxOf);
      return { kind, rings: rs, box: box(i => b[i >> 1].slice(i % 2 * 2, i % 2 * 2 + 2), b.length * 2) };
    }).sort((a, b) => order[a.kind] - order[b.kind]);
    this.lines = MAP_DATA.lines.map(([kind, flat]) => { const p = ring(flat); return { kind, p, box: boxOf(p) }; });
  }

  resize() {
    this.dpr = window.devicePixelRatio || 1;
    this.w = this.canvas.clientWidth || innerWidth;
    this.h = this.canvas.clientHeight || innerHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.drawn = null;
    this.setScale(this.scale);
  }

  setScale(s) {
    const min = Math.min(this.w / World.width, this.h / World.height);
    this.scale = Math.min(4, Math.max(min, s));
  }
  zoomAt(factor, sx = this.w / 2, sy = this.h / 2) {
    const before = this.toWorld(sx, sy);
    this.setScale(this.scale * factor);
    const after = this.toWorld(sx, sy);
    this.setCenter({ x: this.center.x + before.x - after.x, y: this.center.y + before.y - after.y });
  }
  setCenter(p) { this.center = World.clamp(p); }
  toScreen(p) { return { x: this.w / 2 + (p.x - this.center.x) * this.scale, y: this.h / 2 - (p.y - this.center.y) * this.scale }; }
  toWorld(sx, sy) { return { x: this.center.x + (sx - this.w / 2) / this.scale, y: this.center.y - (sy - this.h / 2) / this.scale }; }
  isVisible(p) { const s = this.toScreen(p); return s.x >= 0 && s.y >= 0 && s.x <= this.w && s.y <= this.h; }

  bindInput() {
    const c = this.canvas, pointers = new Map();
    let moved = 0, pinch = 0;
    const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    c.addEventListener("pointerdown", e => {
      if (e.button) return;
      try { c.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
      pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pointers.size === 1) moved = 0;
      if (pointers.size === 2) { pinch = gap(); moved = 99; }
    });
    c.addEventListener("pointerleave", () => { this.mouse = null; });
    c.addEventListener("pointermove", e => {
      if (e.pointerType !== "touch") this.mouse = { x: e.offsetX, y: e.offsetY };
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
      p.x = e.offsetX; p.y = e.offsetY;
      moved += Math.hypot(dx, dy);
      if (pointers.size === 2) {
        const g = gap(), [a, b] = [...pointers.values()];
        if (pinch && g) this.zoomAt(g / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = g;
      } else if (moved > 5) {
        this.setCenter({ x: this.center.x - dx / this.scale, y: this.center.y + dy / this.scale });
        if (this.onDrag) this.onDrag();
      }
    });
    c.addEventListener("pointerup", e => {
      if (pointers.delete(e.pointerId) && !pointers.size && moved <= 5) this.click(e.offsetX, e.offsetY);
    });
    c.addEventListener("pointercancel", e => pointers.delete(e.pointerId));
    c.addEventListener("wheel", e => {
      e.preventDefault();
      this.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.offsetX, e.offsetY);
    }, { passive: false });
  }

  /* Nearest marker under a screen point that passes the test. `prefer` wins if it is also under it. */
  markerAt(sx, sy, test, prefer = null, list = this.markers, reach = m => Math.max(18, this.sizeOf(m) / 2 + 4)) {
    let hit = null, best = Infinity;
    for (const m of list) {
      if (!test(m)) continue;
      const s = this.toScreen(m.pos), d = Math.hypot(s.x - sx, s.y - sy);
      // Parked vehicles need a closer aim, so the building they are at can be picked too
      if (d >= (m.parked ? Math.max(4, this.sizeOf(m) * 0.3) : reach(m))) continue;
      if (m === prefer) return m;
      if (d < best) { best = d; hit = m; }
    }
    return hit;
  }
  click(sx, sy) {
    const hit = this.markerAt(sx, sy, m => m.onClick);
    if (this.onClick) this.onClick(World.clamp(this.toWorld(sx, sy)), hit);
  }

  addMarker(opts) {
    const m = { opacity: 1, size: 36, color: null, ring: null, paint: null, heading: 0, z: 0, minScale: 0, onClick: null, ...opts };
    this.markers.add(m);
    return m;
  }
  /* Markers with a zoomRange [min, max] grow and shrink with the map;
     their size is what they measure at the starting zoom. */
  sizeOf(m) {
    if (!m.zoomRange) return m.size;
    const size = Math.min(m.zoomRange[1], Math.max(m.zoomRange[0], m.size * this.scale / START_SCALE));
    return Math.max(size, (m.metres || 0) * this.scale);    // up close, `metres` keeps it in proportion to the streets
  }
  removeMarker(m) { if (m) this.markers.delete(m); }

  sprite(m) {
    const full = m.zoomRange ? m.zoomRange[1] : m.size;     // drawn once at full size, then scaled down
    const key = [m.emoji, m.color, m.ring, full, this.dpr].join("|");
    let s = this.sprites.get(key);
    if (!s) {
      s = document.createElement("canvas");
      s.width = s.height = Math.ceil(full * this.dpr);
      const g = s.getContext("2d"), r = s.width / 2;
      if (m.color) {
        g.beginPath(); g.arc(r, r, r * 0.9, 0, 7);
        g.fillStyle = m.color; g.fill();
        if (m.ring) { g.strokeStyle = m.ring; g.lineWidth = r * 0.12; g.stroke(); }
      }
      g.font = `${s.width * (m.color ? 0.52 : 0.76)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000";
      g.fillText(m.emoji, r, r * 1.08);
      this.sprites.set(key, s);
    }
    return s;
  }

  /* Whiten the ground a step at a time, since each step redraws the map */
  setFrost(cover) {
    const f = Math.round(cover * 5) / 5;
    if (f !== this.frost) { this.frost = f; this.drawn = null; }
  }

  /* The street map is drawn to a larger off-screen canvas and reused until the
     camera nears its edge or the zoom changes. */
  renderBase() {
    const PAD = 300, c = this.base, k = this.scale;
    const w = this.w + 2 * PAD, h = this.h + 2 * PAD;
    if (c.width !== Math.round(w * this.dpr) || c.height !== Math.round(h * this.dpr)) {
      c.width = Math.round(w * this.dpr); c.height = Math.round(h * this.dpr);
    }
    const g = c.getContext("2d"), cx = this.center.x, cy = this.center.y;
    const view = [cx - w / 2 / k, cy - h / 2 / k, cx + w / 2 / k, cy + h / 2 / k];
    const seen = b => b[0] <= view[2] && b[2] >= view[0] && b[1] <= view[3] && b[3] >= view[1];
    const sx = x => w / 2 + (x - cx) * k, sy = y => h / 2 - (y - cy) * k;
    const trace = p => {
      g.moveTo(sx(p[0]), sy(p[1]));
      for (let i = 2; i < p.length; i += 2) g.lineTo(sx(p[i]), sy(p[i + 1]));
    };
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = "#c9ccd1"; g.fillRect(0, 0, w, h);
    g.save();
    g.beginPath(); g.rect(sx(0), sy(World.height), World.width * k, World.height * k); g.clip();
    g.fillStyle = "#f3f1ec"; g.fillRect(0, 0, w, h);

    const FILL = { green: "#cfe8c4", water: "#a5cdf0", shops: "#f7e6da", industrial: "#e7e4ea", sand: "#efe3c0", land: "#cfe3b6" };
    for (const a of this.areas) {
      if (!seen(a.box)) continue;
      g.beginPath(); a.rings.forEach(trace);
      if (ISLAND && (a.kind === "water" || a.kind === "sand")) {       // a beach along the shore, and shallows around the island
        g.strokeStyle = a.kind === "water" ? "#efe3c0" : "#bfe3ec"; g.lineWidth = (a.kind === "water" ? 18 : 60) * k; g.lineJoin = "round"; g.stroke();
      }
      g.fillStyle = FILL[a.kind]; g.fill("evenodd");
    }
    g.lineJoin = g.lineCap = "round";
    const LINE = { stream: ["#a5cdf0", 4], river: ["#a5cdf0", 12], rail: ["#a8a5a0", 3], taxiway: ["#d4d2d8", 15], runway: ["#c2c0c8", 45] };
    for (const l of this.lines) {
      if (!seen(l.box)) continue;
      g.beginPath(); trace(l.p);
      g.strokeStyle = LINE[l.kind][0]; g.lineWidth = Math.max(1, LINE[l.kind][1] * k); g.stroke();
    }

    if (k >= 0.3) {
      const d = this.dpr, detail = k >= 1, q = 18 * k, homes = [];
      Homes.each(view[0] - 18, view[1] - 18, view[2] + 18, view[3] + 18, home => {
        const x = sx(home.x), y = sy(home.y);
        if (x > -q && y > -q && x < w + q && y < h + q) homes.push([home, x * d, y * d]);
      });
      const each = paint => {
        for (const [home, x, y] of homes) {
          const c = Math.cos(home.heading) * k * d, s = Math.sin(home.heading) * k * d;
          g.setTransform(c, s, -s, c, x, y);
          paint(home);
        }
      };
      g.fillStyle = "#d3e6c3";                          // all lawns first, under every house
      each(home => { if (!isIslandHome(home.id)) g.fillRect(-10, -14, 20, 27); });
      each(home => paintHouse(g, home, detail));
      g.setTransform(d, 0, 0, d, 0, 0);
    }

    if (k >= 0.08) {
      const d = this.dpr;
      for (const s of this.buildings) {
        const x = sx(s.x), y = sy(s.y), q = Math.max(30, s.reach || 0) * k;
        if (x < -q || y < -q || x > w + q || y > h + q) continue;
        const c = Math.cos(s.heading) * k * d, n = Math.sin(s.heading) * k * d;
        g.setTransform(c, n, -n, c, x * d, y * d);
        s.draw(g, s);
      }
      g.setTransform(d, 0, 0, d, 0, 0);
    }

    Scenery.draw(g, k, this.dpr, sx, sy, w, h);
    if (this.frost) { g.fillStyle = `rgba(240,247,255,${0.55 * this.frost})`; g.fillRect(0, 0, w, h); }

    // class: [width in metres, minimum px, fill, casing]; indexes match MAP_DATA.classes
    const STYLE = [
      [9, 0.6, "#ffffff", "#d3cfc6"], [11, 1.2, "#ffffff", "#c4bfb4"], [14, 1.8, "#fdf0b8", "#d9c06a"],
      [16, 2.2, "#fde293", "#d3ab45"], [18, 2.5, "#fbc98a", "#cf8f45"], [18, 2.8, "#f7ad72", "#c97938"],
      [8, 1, "#fbd3ab", "#d09a62"]
    ];
    const vis = STYLE.map(() => []);
    for (const r of this.roads) if (seen(r.box)) vis[r.cls].push(r);
    const DRAW = [0, 1, 6, 2, 3, 4, 5];
    for (const pass of [0, 1]) {
      if (!pass && k < 0.12) continue;
      for (const c of DRAW) {
        const [m, min, fill, casing] = STYLE[c], width = Math.max(min, m * k);
        g.beginPath(); vis[c].forEach(r => trace(r.p));
        g.strokeStyle = pass ? (k < 0.12 && c < 2 ? casing : fill) : casing;
        if (pass && this.frost) g.strokeStyle = mixColours(g.strokeStyle, "#bfdcf2", 0.8 * this.frost);      // a sheet of ice
        g.lineWidth = pass ? width : width + 2; g.stroke();
      }
    }
    if (k > 0.12) this.drawLabels(g, vis, sx, sy, w, h);
    if (k >= 0.9) this.drawNames(g, sx, sy, w, h);
    g.restore();
    this.drawn = { x: cx, y: cy, scale: k, w, h, pad: PAD, at: performance.now() };
  }

  /* Names under the buildings that have one, where they fit */
  drawNames(g, sx, sy, w, h) {
    const k = this.scale, placed = [];
    g.font = "bold 11px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "top"; g.lineWidth = 3;
    for (const b of this.buildings) {
      if (!b.name) continue;
      const x = sx(b.x), y = sy(b.y) + 17 * (b.scale || 1) * k + 2;
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const label = b.owned ? `★ ${b.name}` : b.name, tw = g.measureText(label).width;
      if (placed.some(p => Math.abs(p.x - x) < (p.tw + tw) / 2 + 4 && Math.abs(p.y - y) < 13)) continue;
      placed.push({ x, y, tw });
      g.strokeStyle = "rgba(255,255,255,.95)"; g.strokeText(label, x, y);
      g.fillStyle = b.draw === drawDroneBase ? "#7e22ce" : b.draw === drawGarage ? "#854d0e" : b.owned ? "#15803d" : "#9a3412"; g.fillText(label, x, y);
    }
  }

  drawLabels(g, vis, sx, sy, w, h) {
    const k = this.scale, placed = [], size = k > 1 ? 13 : 11;
    g.font = `600 ${size}px Arial, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 3;
    const classes = k > 0.45 ? [5, 4, 3, 2, 1, 0] : k > 0.25 ? [5, 4, 3, 2, 1] : [5, 4, 3, 2];
    for (const c of classes) for (const r of vis[c]) {
      if (!r.name) continue;
      const [i, j] = r.label || (r.label = straightest(r.p));
      const x0 = sx(r.p[i]), y0 = sy(r.p[i + 1]), x1 = sx(r.p[j]), y1 = sy(r.p[j + 1]);
      const tw = g.measureText(r.name).width;
      if (Math.hypot(x1 - x0, y1 - y0) < tw * 0.8) continue;
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
      if (x < 0 || y < 0 || x > w || y > h) continue;
      if (placed.some(q => Math.hypot(q.x - x, q.y - y) < (q.name === r.name ? 350 : (q.tw + tw) / 2 + 6))) continue;
      placed.push({ x, y, tw, name: r.name });
      let ang = Math.atan2(y1 - y0, x1 - x0);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
      g.save(); g.translate(x, y); g.rotate(ang);
      g.strokeStyle = "rgba(255,255,255,.9)"; g.strokeText(r.name, 0, 0);
      g.fillStyle = "#4b4a47"; g.fillText(r.name, 0, 0);
      g.restore();
    }
  }

  draw(routePts) {
    let b = this.drawn;
    const off = b && Math.max(Math.abs(b.x - this.center.x), Math.abs(b.y - this.center.y)) * this.scale;
    if (!b || off > b.pad * 0.9 || (b.scale !== this.scale && performance.now() - b.at > 80)) {
      this.renderBase(); b = this.drawn;
    }
    const g = this.ctx, f = this.scale / b.scale;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = "#c9ccd1"; g.fillRect(0, 0, this.w, this.h);
    const o = this.toScreen(b);
    g.drawImage(this.base, o.x - b.w * f / 2, o.y - b.h * f / 2, b.w * f, b.h * f);

    if (routePts && routePts.length > 1) {
      g.beginPath();
      routePts.forEach((p, i) => { const s = this.toScreen(p); i ? g.lineTo(s.x, s.y) : g.moveTo(s.x, s.y); });
      g.lineJoin = g.lineCap = "round";
      g.strokeStyle = "rgba(37,99,235,.55)"; g.lineWidth = Math.max(5, 7 * this.scale); g.stroke();
    }
    g.imageSmoothingQuality = "high";
    if (this.drawGround) this.drawGround(g, this);
    const onScreen = [...this.markers].filter(m => {
      if (this.scale < m.minScale) return false;
      const s = this.toScreen(m.pos), r = this.sizeOf(m) / 2;
      return s.x > -r && s.y > -r && s.x < this.w + r && s.y < this.h + r;
    });
    for (const m of onScreen.sort((a, b) => a.z - b.z)) {
      const s = this.toScreen(m.pos), size = this.sizeOf(m), r = size / 2;
      g.globalAlpha = m.opacity;
      if (m.paint) {
        g.save();
        g.translate(s.x, s.y); g.rotate(m.heading); g.scale(size / 100, size / 100);
        m.paint(g, m, performance.now());
        g.restore();
        continue;
      }
      g.drawImage(this.sprite(m), s.x - r, s.y - r, size, size);
    }
    g.globalAlpha = 1;
    if (this.drawSky) this.drawSky(g, this);
  }
}
