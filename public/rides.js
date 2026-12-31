/* Passengers. Most just want to go from one address to another: they come and go with the food orders, at the same times of day.
   Now and then someone needs a taxi to the nearest real hospital or airport. If that is off the map, the taxi drives out of
   sight, is gone for as long as the rest of the trip takes, and comes back the same way. */
const RIDE_HOURS = 4, RIDE_GAP = 1;                   // on the game clock: between passengers on average, and at least
const RIDE_PATIENCE = 120;                           // seconds a passenger waits for a taxi to say it is coming
const RIDE_FARE = { least: 100, most: 300, perMile: 10, vary: 0.3 };      // vary: up or down, at random
const BOARD_SECONDS = 2;
const AIRPORT_MILES = [4, 10], OFF_MAP_MPH = 55;     // from the edge of the map, for an invented one
const FURTHEST_MILES = 40;                           // no rides to anywhere further off
const EXIT_METERS = 300;                             // how far past the edge a taxi is still drawn, while it fades
const EVERYDAY_SHARE = 0.35, EVERYDAY_LEAST = 0.4;    // everyday rides for each food order, and the shortest trip in miles
const RIDE_TRUST = { careful: 8, steady: 3, auto: 3, speeder: 1, reckless: 0.5 };      // how likely each driving style is to be asked, for taxis equally close
const NEARBY_METERS = 1500;                          // being closer than this matters little
const PETS = ["🐕 Dog", "🐕 Dog", "🐈 Cat", "🐈 Cat", "🐇 Rabbit", "🦜 Parrot"];      // what some passengers bring along
const PET_DIRT = 0.3;                                // how much of the way to a wash one adds
const PET_FEE = 10;                                  // dollars on top of the fare
const PASSENGER_BADGE = { color: "#fef9c3", ring: "#ca8a04" };

const rides = {
  waiting: [],                                       // { home, stop, to, miles, fare, left, marker } no taxi is coming yet
  places: [], due: RIDE_GAP + 1, sinceDispatch: 0, everydayDue: 1,

  setUp() {
    this.places = MAP_ID === "island" ? [] : [this.find(US_AIRPORTS, "✈️"), this.find(US_HOSPITALS, "🏥")].filter(Boolean);
    if (!this.places.length) this.places = this.invent();
    for (const p of this.places) {
      const twin = this.places.find(q => q !== p && q.marker && dist(q, p) < 120), along = p.past && p.past.y === p.y ? [0, 120] : [120, 0];      // two that share a road out: signs side by side
      p.marker = map.addMarker({ pos: twin ? { x: p.x + along[0], y: p.y + along[1] } : { x: p.x, y: p.y }, emoji: p.emoji, color: "#ffffff", ring: "#dc2626", size: 24, zoomRange: [16, 60], z: 2, info: () => this.placeInfo(p) });
    }
  },
  /* The closest one to the middle of the map: { name, emoji, x, y, stop, off }, where `off` is how far it is past the edge of the map by road.
     Of the few closest in a straight line, the one with the shortest way there: another may be just across the water. */
  find(list, emoji) {
    const middle = { x: World.width / 2, y: World.height / 2 };
    const near = list.map(([name, lat, lng]) => { const p = World.fromLatLng({ lat, lng }); return { name, ...p, away: dist(p, middle) }; })
      .filter(p => p.away <= FURTHEST_MILES * 1609.34).sort((a, b) => a.away - b.away).slice(0, 12);
    let best = null;
    for (const p of near) {
      const out = World.contains(p) ? null : this.wayOut(p), way = out ? dist(middle, out) * TYPICAL_DETOUR + out.off : p.away * TYPICAL_DETOUR;
      if (!best || way < best.way) best = { ...p, out, way };
    }
    if (!best) return null;
    const { name, x, y } = best, place = { name, emoji, real: { x, y } };
    if (best.out) return Object.assign(place, best.out);
    if (emoji === "🏥") { const built = this.build(best); if (built) return Object.assign(place, built); }
    const stop = Roads.snap(best, true);
    return Object.assign(place, { x: stop.x, y: stop.y, stop, off: 0 });
  },
  /* A hospital building close to there, if there is room */
  build(p) {
    const lot = findLot(map, p);
    if (!lot || inWater(lot) || onIsland(lot)) return null;
    const { x, y, stop } = claimLot(map, lot, drawHospital, () => this.placeInfo(this.places.find(q => q.emoji === "🏥")));
    return { x, y, stop, off: 0 };
  },
  /* The best road out of the map towards a place, by the time it takes from the middle of the map */
  wayOut(to) {
    const { near, all, times } = this.ends = this.ends || this.roadEnds(), seconds = e => times[e.n] + dist(e, to) * TYPICAL_DETOUR / e.mps;
    const { x, y, edge } = near.length ? near.reduce((a, b) => seconds(b) < seconds(a) ? b : a) : all.reduce((a, b) => b.edge < a.edge ? b : a), past = { x, y };
    if (edge === x) past.x = -EXIT_METERS; else if (edge === y) past.y = -EXIT_METERS;
    else if (edge === World.width - x) past.x = World.width + EXIT_METERS; else past.y = World.height + EXIT_METERS;
    return { x, y, stop: Roads.snap({ x, y }), past, off: dist({ x, y }, to) * TYPICAL_DETOUR };
  },
  roadEnds() {
    const { X, Y, segs } = Roads, ends = new Map();
    for (const s of segs) for (const n of [s.a, s.b]) {
      const e = ends.get(n);
      if (e) e.mps = Math.max(e.mps, s.mps);
      else ends.set(n, { n, x: X[n], y: Y[n], mps: s.mps, edge: Math.min(X[n], Y[n], World.width - X[n], World.height - Y[n]) });
    }
    const all = [...ends.values()].filter(e => !onIsland(e)), near = all.filter(e => e.edge < 350);
    return { near, all, times: Roads.secondsFrom({ x: World.width / 2, y: World.height / 2 }) };
  },
  /* For the lake island, and maps with nothing real nearby. The same places every time that map is played. */
  invent() {
    let seed = 7;
    for (const ch of MAP_ID) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const angle = random() * 2 * Math.PI, far = World.width / 2 + World.height / 2 + (AIRPORT_MILES[0] + random() * (AIRPORT_MILES[1] - AIRPORT_MILES[0])) * 1609.34;
    const real = { x: World.width / 2 + far * Math.cos(angle), y: World.height / 2 + far * Math.sin(angle) }, places = [{ name: "the airport", emoji: "✈️", real, ...this.wayOut(real) }];
    for (let i = 0; i < 60 && places.length < 2; i++) {
      const street = Roads.snap({ x: World.width * (0.15 + 0.7 * random()), y: World.height * (0.15 + 0.7 * random()) }, true), built = onIsland(street) ? null : this.build(street);
      if (built) places.push({ name: "the hospital", emoji: "🏥", ...built });
    }
    return places;
  },
  /* How far outside the map a place is, in metres */
  outside: p => Math.hypot(Math.max(0, -p.x, p.x - World.width), Math.max(0, -p.y, p.y - World.height)),
  fare(miles) {
    const { least, most, perMile, vary } = RIDE_FARE;
    return Math.round(Math.min(most, least + miles * perMile * (1 - vary + 2 * vary * Math.random())));
  },

  create(to = this.places[Math.floor(Math.random() * this.places.length)]) {
    const working = cars.filter(c => !c.needsDriver);
    if (!working.length || !to) return null;
    const { home, stop } = Homes.randomNear(working[Math.floor(Math.random() * working.length)].home, settings.car.range);
    const route = Roads.route(stop, to.stop);
    if (!route) return null;
    const miles = (route.meters + to.off) / 1609.34, ride = { home, stop, to, miles, ...this.withPet(this.fare(miles)), left: RIDE_PATIENCE };
    this.add(ride);
    news.add(`${to.emoji} A passenger${ride.pet ? ` with a ${ride.pet.split(" ")[1].toLowerCase()}` : ""} needs a taxi to ${to.name}: ${miles.toFixed(1)} miles for $${ride.fare}.`, ride.marker);
    return ride;
  },
  /* From one address to another near the garage of one of the taxis */
  createEveryday() {
    const working = cars.filter(c => !c.needsDriver);
    if (!working.length) return null;
    const near = working[Math.floor(Math.random() * working.length)].home, { home, stop } = Homes.randomNear(near, settings.car.range);
    for (let i = 0; i < 6; i++) {
      const end = Homes.randomNear(near, settings.car.range), route = Roads.route(stop, end.stop), miles = route ? route.meters / 1609.34 : 0;
      if (miles < EVERYDAY_LEAST) continue;
      const ride = { home, stop, miles, everyday: true, left: RIDE_PATIENCE, ...this.withPet(Math.round(settings.rides.flat + settings.rides.perMile * miles)),
        to: { name: addressOf(end.home, end.stop), emoji: "🏠", x: end.stop.x, y: end.stop.y, stop: end.stop, off: 0 } };
      this.add(ride);
      return ride;
    }
    return null;
  },
  get everydayPerMinute() { return orders.perMinute * EVERYDAY_SHARE * cars.length / Math.max(1, cars.length + drones.length); },
  /* The fare, and the pet if this passenger brings one */
  withPet(fare) {
    const pet = Math.random() * 100 < settings.rides.pets ? PETS[Math.floor(Math.random() * PETS.length)] : null;
    return { pet, fare: fare + (pet ? PET_FEE : 0) };
  },
  tip(ride, car) {
    const [from, to] = RIDE_TIPS[car.habit];
    return Math.round(ride.fare * (from + (to - from) * Math.random()));
  },
  /* Everyday passengers only ask taxis whose garage is in range, like restaurants do */
  asks: (r, c) => !r.everyday || dist(r.stop, c.home) <= c.rules.range * 1609.34,
  add(ride) {
    ride.by = null;
    if (!ride.marker) ride.marker = map.addMarker({ pos: { x: ride.stop.x, y: ride.stop.y }, emoji: "🧍", ...PASSENGER_BADGE, size: 24, zoomRange: [16, 46], z: 3, info: () => this.info(ride) });
    this.waiting.push(ride);
  },
  take(ride, car) {
    this.waiting.splice(this.waiting.indexOf(ride), 1);
    ride.by = car;
    return ride;
  },
  /* For a taxi that has just finished something. Passengers hold out for a careful driver at first, then take anyone. */
  takeNearest(car) {
    let best = null;
    const food = orders.waiting.reduce((least, o) => orders.inRange(o, car) ? Math.min(least, dist(o.place, car.pos)) : least, Infinity);      // everyday passengers wait their turn with the food
    for (const r of this.waiting) if (this.asks(r, car) && car.hasFuelFor(r) && (!r.everyday || dist(r.stop, car.pos) < food) && (r.left < RIDE_PATIENCE / 2 || Math.random() < RIDE_TRUST[car.habit] / RIDE_TRUST.careful) && (!best || dist(r.stop, car.pos) < dist(best.stop, car.pos))) best = r;
    return best && this.take(best, car);
  },
  /* One of the free taxis, at random: careful drivers and those close by are the most likely */
  choose(ride) {
    const free = cars.filter(c => c.available && this.asks(ride, c) && c.hasFuelFor(ride)).map(c => [c, RIDE_TRUST[c.habit] / (NEARBY_METERS + dist(c.pos, ride.stop))]);
    let pick = Math.random() * free.reduce((sum, [, w]) => sum + w, 0);
    for (const [c, w] of free) if ((pick -= w) < 0) return c;
    return free.length ? free.at(-1)[0] : null;
  },
  onBoard(ride) { map.removeMarker(ride.marker); ride.marker = null; },
  /* The taxi can't finish it: the passenger waits for another, by the road if they were already on their way */
  giveBack(car) {
    const ride = car.ride;
    car.ride = null;
    car.marker.passenger = false;
    if (car.state === "AWAY") return;                 // off the map: they find another way
    if (!ride.marker) { ride.stop = Roads.snap(car.pos); ride.home = { ...ride.stop, id: -1 }; }
    ride.left = RIDE_PATIENCE;
    this.add(ride);
  },
  update(dt) {
    if (settings.rides.on && !ice.cold && cars.some(c => !c.needsDriver)) {
      this.due -= dt * 24 / day.seconds;
      if (this.due <= 0) {
        this.create();
        this.due = RIDE_GAP - Math.log(1 - Math.random()) * (RIDE_HOURS - RIDE_GAP);
      }
      this.everydayDue -= dt * this.everydayPerMinute / 60;
      while (this.everydayDue <= 0) { this.createEveryday(); this.everydayDue -= Math.log(1 - Math.random()); }
    }
    for (const r of [...this.waiting]) {
      if ((r.left -= dt) > 0) continue;
      this.waiting.splice(this.waiting.indexOf(r), 1);
      this.onBoard(r);
      if (!r.everyday) news.add(`${r.to.emoji} No taxi was free, so the passenger to ${r.to.name} found another ride.`);
    }
    if ((this.sinceDispatch += dt) < 0.5) return;
    this.sinceDispatch = 0;
    for (const r of [...this.waiting]) {
      const chosen = this.choose(r);
      if (chosen) chosen.startRide(this.take(r, chosen)); else orders.sendToFuel(r.stop, c => this.asks(r, c), r.everyday ? null : r);
    }
  },

  /* A small card above each taxi with a passenger on board, saying where they are going */
  drawSigns(g, m) {
    g.save();
    g.font = "bold 11px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    for (const c of cars) {
      if (c.state !== "RIDE" || c.ride.everyday || !map.markers.has(c.marker)) continue;
      const { name, emoji } = c.rideTo, text = `${emoji} ${name.replace(/^the (.)/, (_, l) => l.toUpperCase()).replace("International", "Intl")}`;
      const s = m.toScreen(c.pos), w = g.measureText(text).width + 14, h = 19, y = s.y - m.sizeOf(c.marker) / 2 - h - 7;
      if (s.x < -w || s.y < -40 || s.x > m.w + w || s.y > m.h + 40) continue;
      g.globalAlpha = c.marker.opacity;
      g.beginPath(); g.moveTo(s.x - 5, y + h - 1); g.lineTo(s.x + 5, y + h - 1); g.lineTo(s.x, y + h + 5); g.closePath();
      g.fillStyle = PASSENGER_BADGE.ring; g.fill();
      g.beginPath(); g.roundRect(s.x - w / 2, y, w, h, 5);
      g.fillStyle = PASSENGER_BADGE.color; g.fill();
      g.strokeStyle = PASSENGER_BADGE.ring; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = "#1f2937"; g.fillText(text, s.x, y + h / 2 + 0.5);
    }
    g.restore();
  },

  // --- Cards ---
  status(c) {
    const r = c.ride, to = c.rideTo;
    if (c.state === "FETCH") return c.pause > 0 ? "Passenger getting in" : `Picking up a passenger for ${to.name}`;
    if (c.state === "RIDE") return c.pause > 0 ? `Dropping off at ${to.name}` : `Taking a passenger to ${to.name}`;
    return `${r ? `Off the map, driving to ${to.name}` : `Off the map, coming back from ${to.name}`}: back in ${minutes(Math.ceil(c.awayLeft))}`;
  },
  info(r) {
    return {
      title: "🧍 Passenger", status: r.by ? r.by.pause > 0 ? "Getting in" : "Waiting for the taxi" : "Needs a taxi",
      rows: [["Waiting at", addressOf(r.home, r.stop)], ["Going to", `${r.to.emoji} ${r.to.name}`], ["Trip", `${r.miles.toFixed(1)} mi`], ["Fare", `$${r.fare}`], ...(r.pet ? [["Brings a pet", r.pet], ["Pet fee", `$${PET_FEE}, in the fare`]] : []),
        ...(r.by ? [["Taxi", whoText(r.by)], ["Arriving", r.by.pause > 0 ? "Now" : etaText(r.by, r.stop)]] : [["Gives up in", minutes(r.left)]])]
    };
  },
  placeInfo(p) {
    const coming = cars.filter(c => c.ride && c.ride.to === p).length;
    const { name, off, real } = p, title = name.replace(/^the (.)/, (_, c) => c.toUpperCase());
    const way = off && ["east", "northeast", "north", "northwest", "west", "southwest", "south", "southeast"][Math.round(Math.atan2(real.y - p.y, real.x - p.x) / (Math.PI / 4) + 8) % 8];
    return { title: `${p.emoji} ${title}`, status: off ? `Off the map: about ${(off / 1609.34).toFixed(1)} miles ${way} by road` : "Passengers come here by taxi",
      rows: [["Taxis on the way", coming], ...(p.off ? [["Coming back", cars.filter(c => c.state === "AWAY" && !c.ride && c.rideTo === p).length]] : []), ...(p.emoji === "🏥" && donations.hospitalLeft ? [["Extra deliveries", `For ${hoursText(Math.ceil(donations.hospitalLeft))} more`]] : [])] };
  }
};

/* A white block with a red cross on the roof, and a wing on each side */
function drawHospital(g, b) {
  const pen = buildingPen(g, b);
  pen.shadow(-17, -9, 34, 17, 3);
  pen.rect(-17, -9, 34, 13, "#e2e8f0", 1);
  pen.rect(-8, -9, 16, 17, "#f8fafc", 1);
  pen.rect(-5, 8, 10, 3, "#dc2626", 0.5);
  pen.rect(-1.5, -6, 3, 10, "#dc2626"); pen.rect(-5, -2.5, 10, 3, "#dc2626");
}
