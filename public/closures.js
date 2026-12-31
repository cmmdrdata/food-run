/* Now and then the city closes a stretch of the main highway for a bike race or a parade. Taxis go around when
   that is quicker, or else line up at the barrier until it is over. Those on it already get off at the next corner, or pull over if that is far.
   Drones fly over it, and the player may pass. */

const CLOSURE_EVERY_HOURS = [24, 72];                // on the game clock
const CLOSURE_SECONDS = [120, 240];                  // of play
const CLOSURE_REACH = [650, 1000];                   // metres to either side of the middle
const CLOSURE_HOURS = [8, 18];                       // they start in the daytime
const CLOSURE_NEAR_GARAGE = 4800;                    // the main highway is the biggest road this close to where the taxis live
const BARRIER_METRES = 14, BARRIER_LINE = 400;       // how far from the closed stretch they stop, and how far back the line is kept
const CLOSURE_LEAVE = 120;                           // metres a taxi that is on it may still drive to get off
const CLOSURE_KINDS = {
  race: { icon: "🚴", name: "bike race", mps: 11, gap: 16, who: ["🚴", "🚴", "🚴‍♀️", "🚴", "🚴‍♂️", "🚴", "🚴‍♀️", "🚴", "🚴", "🚴‍♂️", "🚴", "🚴‍♀️", "🚴", "🚴"] },
  parade: { icon: "🎉", name: "parade", mps: 2.5, gap: 24, who: ["🚩", "🥁", "🎺", "🎷", "💃", "🎈", "🤡", "🐎", "🐎", "🎪", "🎈", "🥁", "🎺", "🕺", "🚒"] }
};

const WHEELS = { apart: 0.6, down: 0.21 };          // of a racer, as shares of their size: from tire to tire, and from the middle down to the middle of the tires

const closures = {
  now: null, next: null,                              // now: { kind, name, pos, reach, left, segs, path, long, signs, held }

  /* One road can have two names on the map, such as "San Luis Pass Road" and "Termini San Luis Pass Road", even one for each direction */
  sameRoad: (a, b) => a === b || !!a && (a.endsWith(` ${b}`) || b.endsWith(` ${a}`)) && Math.min(a.split(" ").length, b.split(" ").length) > 2,

  /* The streets a stretch covers, and the way the race or parade goes along it */
  build(kind, name, pos, reach, left) {
    const segs = new Set(), links = new Map(), at = n => ({ x: Roads.X[n], y: Roads.Y[n] });
    const link = (a, b) => { if (!links.has(a)) links.set(a, []); links.get(a).push(b); };
    Roads.segs.forEach((s, i) => {
      if (!this.sameRoad(s.name, name) || dist({ x: (Roads.X[s.a] + Roads.X[s.b]) / 2, y: (Roads.Y[s.a] + Roads.Y[s.b]) / 2 }, pos) > reach) return;
      segs.add(i); link(s.a, s.b); link(s.b, s.a);
    });
    if (!segs.size) return null;
    // From one end to the other: the farthest place from anywhere is an end
    const walk = start => {
      const gone = new Map([[start, 0]]), from = new Map(), todo = [start];
      let far = start;
      while (todo.length) {
        const n = todo.shift();
        if (gone.get(n) > gone.get(far)) far = n;
        for (const m of links.get(n)) if (!gone.has(m)) { gone.set(m, gone.get(n) + dist(at(n), at(m))); from.set(m, n); todo.push(m); }
      }
      return { far, from };
    };
    const middle = [...links.keys()].reduce((a, b) => dist(at(b), pos) < dist(at(a), pos) ? b : a), end = walk(middle).far, { far, from } = walk(end), path = [];
    for (let n = far; n !== undefined; n = from.get(n)) path.push(at(n));
    let long = 0;
    path.forEach((p, i) => { p.at = long += i ? dist(path[i - 1], p) : 0; });
    return { kind, name, pos, reach, left, segs, path, long, held: new Set(), signs: [] };
  },
  /* Somewhere on the main highway: the longest and fastest road where the taxis live */
  pick() {
    const near = garages.length ? garages : [player.pos], roads = new Map();
    Roads.segs.forEach(s => {
      const p = { x: Roads.X[s.a], y: Roads.Y[s.a] };
      if (!s.name || !near.some(g => dist(g, p) < CLOSURE_NEAR_GARAGE)) return;
      if (!roads.has(s.name)) roads.set(s.name, { name: s.name, score: 0, places: [] });
      const r = roads.get(s.name);
      r.score += s.len * s.mps ** 2;
      r.places.push(p);
    });
    const main = [...roads.values()].sort((a, b) => b.score - a.score)[0];
    return main && { name: main.name, pos: main.places[Math.floor(Math.random() * main.places.length)] };
  },
  open(c) {
    this.now = c;
    for (const p of [c.path[0], c.path.at(-1)]) c.signs.push(map.addMarker({ pos: { x: p.x, y: p.y }, emoji: "🚧", size: 26, zoomRange: [14, 60], z: 6 }));
    // Those already on the road look for another way
    for (const car of cars) {
      const w = car.walker;
      if (!car.bound || !w || w.finished || car.marker.parked || car.service > 0 || car.pause > 0 || car.wreckLeft > 0 || !this.stops(car)) continue;
      if (!c.segs.has(w.route.segs[w.i]) && !this.entry(w.route, w.i)) continue;
      car.travelTo(car.bound);
      if (car.state === "RIDE") car.leadOff();
      if (car.state === "TOWED") car.mps *= TOW_SPEED;
    }
  },
  start(kind = Math.random() < 0.5 ? "race" : "parade") {
    const place = !this.now && this.pick(), c = place && this.build(kind, place.name, place.pos, between(CLOSURE_REACH), between(CLOSURE_SECONDS));
    this.next = null;
    if (!c) return false;
    this.open(c);
    const { icon, name } = CLOSURE_KINDS[kind];
    news.add(`${icon} A ${name} has closed part of ${c.name} to taxis for about ${Math.max(2, Math.round(c.left / 60))} minutes.`, c);
    save();
    return true;
  },
  end() {
    const c = this.now, n = c.held.size;
    c.signs.forEach(s => map.removeMarker(s));
    this.now = null;
    for (const car of cars) if (car.walker) car.walker.barrier = null;
    news.add(`✅ The ${CLOSURE_KINDS[c.kind].name} is over and ${c.name} is open again.${n ? ` It held up ${n} taxi${n === 1 ? "" : "s"}.` : ""}`, c);
    save();
  },

  stops: car => !["REPAIR", "WASH", "UPDATE", "AWAY"].includes(car.state),
  /* Metres a route stays on the closed stretch, for one that begins there */
  inside({ pts, segs }) {
    let gone = 0;
    for (let i = 0; i < pts.length - 1 && this.now.segs.has(segs[i]); i++) gone += dist(pts[i], pts[i + 1]);
    return gone;
  },
  /* Where a route first enters the closed stretch, after point `from`: { at: metres from its start, node }. One that begins inside may leave. */
  entry({ pts, segs }, from = 0) {
    const closed = this.now.segs;
    for (let i = 0, gone = 0; i < pts.length - 1; gone += dist(pts[i], pts[i + 1]), i++)
      if (i > from && closed.has(segs[i]) && !closed.has(segs[i - 1])) return { at: Math.max(0, gone - BARRIER_METRES), node: pts[i].node };
    return null;
  },
  /* The way a taxi goes: around, if it has the fuel and that takes less time than waiting */
  plan(car, to) {
    const route = planDrive(car.pos, to);
    if (!this.now || !route || !this.stops(car) || !this.inside(route) && !this.entry(route)) return route;
    const around = planDrive(car.pos, to, this.now.segs);
    if (!around || this.entry(around) || this.inside(around) > CLOSURE_LEAVE || around.meters * 1.1 > car.runs * car.metresPerRun) return route;
    const time = r => tripSeconds(r.meters, Car.paceOn(r) * car.rules.speed * car.weatherFactor) + lightSeconds(r);
    return this.inside(route) || time(around) < Math.max(time(route), this.now.left) ? around : route;
  },
  /* Called when a taxi sets off */
  block(car) {
    const { route } = car.walker, on = this.now && this.stops(car);
    car.walker.barrier = !on ? null : this.inside(route) > CLOSURE_LEAVE ? { at: 0, node: car } : this.entry(route);
    if (car.walker.barrier) car.walker.barrier.stop = car.walker.barrier.at;
  },
  /* Seconds it will be held up on this trip */
  delay(car) {
    const b = this.now && car.walker.barrier;
    return b ? Math.max(0, this.now.left - tripSeconds(Math.max(0, b.at - car.walker.gone), car.fullSpeed, car.v)) : 0;
  },

  update(dt) {
    if (!settings.closures.on) { if (this.now) this.end(); this.next = null; return; }
    if (this.now) {
      if ((this.now.left -= dt) <= 0 || ice.cold) { this.end(); return; }
      this.lineUp();
      return;
    }
    if (this.next === null) this.next = day.elapsed + between(CLOSURE_EVERY_HOURS);
    if (day.elapsed >= this.next && day.hour >= CLOSURE_HOURS[0] && day.hour < CLOSURE_HOURS[1] && ice.phase === "clear") this.start();
  },
  /* One behind the other at each barrier, first come first served */
  lineUp() {
    const lines = new Map(), gap = queues.spacing;
    for (const car of cars) {
      const w = car.walker, b = w && w.barrier;
      if (!b) continue;
      if (!this.stops(car)) { w.barrier = null; continue; }
      if (b.at - w.gone > BARRIER_LINE) continue;
      if (!lines.has(b.node)) lines.set(b.node, []);
      lines.get(b.node).push(w);
      if (w.held) this.now.held.add(car);
    }
    for (const line of lines.values()) {
      line.sort((a, b) => (a.barrier.at - a.gone) - (b.barrier.at - b.gone));
      line.forEach((w, i) => { w.barrier.stop = Math.max(w.gone, w.barrier.at - i * gap); });
    }
  },
  waiting() { return cars.filter(c => c.walker && c.walker.held && c.walker.barrier).length; },

  // --- On the map: the closed stretch under the traffic, and whoever is on it above ---
  drawGround(g, m) {
    const c = this.now;
    if (!c) return;
    g.save();
    g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath();
    for (const i of c.segs) {
      const s = Roads.segs[i], a = m.toScreen({ x: Roads.X[s.a], y: Roads.Y[s.a] }), b = m.toScreen({ x: Roads.X[s.b], y: Roads.Y[s.b] });
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
    }
    g.strokeStyle = c.kind === "race" ? "rgba(249,115,22,.55)" : "rgba(219,39,119,.5)";
    g.lineWidth = Math.max(5, 13 * m.scale);
    g.stroke();
    g.restore();
  },
  /* The place so many metres along the way */
  along({ path, long }, at) {
    const d = Math.min(long, Math.max(0, at)), j = Math.max(1, path.findIndex(p => p.at >= d)), a = path[j - 1], b = path[j], t = (d - a.at) / Math.max(0.01, b.at - a.at);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  },
  draw(g, m) {
    const c = this.now;
    if (!c) return;
    const kind = CLOSURE_KINDS[c.kind], size = Math.min(34, Math.max(15, 26 * m.scale)), gap = Math.max(kind.gap, size * 0.95 / m.scale);
    const n = Math.min(kind.who.length, Math.floor(c.long / gap)), front = clock * kind.mps;
    g.save();
    g.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000";
    for (let i = 0; i < n; i++) {
      const at = ((front - i * gap) % c.long + c.long) % c.long, race = c.kind === "race";
      if (c.path.length < 2) break;
      // Racers lean with the road, so that both tires are on it
      const reach = race ? size * WHEELS.apart / 2 / m.scale : 1;
      const back = m.toScreen(this.along(c, at - reach)), ahead = m.toScreen(this.along(c, at + reach)), dx = ahead.x - back.x, dy = ahead.y - back.y;
      const far = Math.hypot(dx, dy) || 1, side = race ? (i % 3 - 1) * 2 * m.scale : 0;      // racers ride side by side
      const s = race ? { x: (back.x + ahead.x) / 2 - dy / far * side, y: (back.y + ahead.y) / 2 + dx / far * side } : m.toScreen(this.along(c, at));
      if (s.x < -size || s.y < -size || s.x > m.w + size || s.y > m.h + size) continue;
      const right = dx > 0;
      g.globalAlpha = Math.min(1, at / 40, (c.long - at) / 40);       // they come and go at the ends
      g.save();
      g.translate(s.x, s.y);
      if (race) g.rotate(Math.atan2(dy, dx) - (right ? 0 : Math.PI));
      if (right) g.scale(-1, 1);                              // these face left
      g.fillText(kind.who[i], 0, race ? -size * WHEELS.down : 0);
      g.restore();
    }
    g.restore();
  },
  drawCard() {
    const c = this.now;
    $("closure").hidden = !c;
    if (!c) return;
    const { icon, name } = CLOSURE_KINDS[c.kind], n = this.waiting(), s = Math.ceil(c.left);
    setText("closure-text", `${icon} ${name[0].toUpperCase()}${name.slice(1)} on ${c.name}`);
    setText("closure-left", `Closed to taxis for ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}. ${n ? `${n} held up` : "None held up"}`);
  },
  listen() {
    $("closure-text").onclick = () => { if (this.now) { following = false; map.setCenter(this.now.pos); } };
    $("closure-now").onclick = () => { if (settings.closures.on && !this.now) { this.start(); showSettings(false); } };
  },

  toSave() {
    const c = this.now;
    return { next: this.next, now: c && { kind: c.kind, name: c.name, ...World.toLatLng(c.pos), reach: c.reach, left: c.left } };
  },
  restore(s) {
    if (!s) return;
    if (Number.isFinite(s.next)) this.next = s.next;
    const c = s.now;
    if (!c || !CLOSURE_KINDS[c.kind] || !(c.left > 0)) return;
    const built = this.build(c.kind, c.name, World.fromLatLng(c), c.reach, c.left);
    if (built) this.open(built);
  }
};
