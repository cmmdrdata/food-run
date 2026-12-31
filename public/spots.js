/* Suggests where to put a new restaurant or gas station (see findBusiness), garage or drone base. For the last two: where the trips from restaurants to customers are shortest, so more
   deliveries fit in a day. Being close to many restaurants turned out not to matter: vehicles seldom start from home. */
const SPOT_COUNT = 3, SPOT_GRID = 500, SPOTS_APART = 1600, SPOTS_CLOSEST = 400;      // metres: between the places tried, and between suggestions: closer when there is no room left
const SPOT_FOOD = 60, SPOT_HOMES = 400;                         // how many restaurants and streets to measure between
const SPOT_NAMES = ["Best spot", "2nd best", "3rd best"];

const spots = {
  list: [],                                          // { x, y, text } while placing something, best first
  trips: null,
  /* Some restaurants and streets from all over the map, and how far it is to fly between them */
  measure() {
    if (this.trips) return this.trips;
    const all = [...Restaurants.list].sort((a, b) => a.x - b.x), step = Math.max(1, all.length / SPOT_FOOD);
    const food = Array.from({ length: Math.min(SPOT_FOOD, all.length) }, (_, i) => all[Math.floor(i * step)]);
    const homes = [], side = Math.ceil(Math.sqrt(SPOT_HOMES));
    for (let i = 0; i < side * side; i++) {
      const p = { x: World.width * (i % side + 0.5) / side, y: World.height * (Math.floor(i / side) + 0.5) / side }, stop = Roads.snap(p, true);
      if (dist(stop, p) < World.width / side) homes.push(stop);
    }
    this.trips = { food, homes, drive: [], fly: food.map(r => homes.map(h => dist(r, h))) };
    return this.trips;
  },
  /* Driving times from the next restaurant, as they take a while: a few at a time after the game loads, the rest when needed */
  driveNext() {
    const { food, homes, drive } = this.measure();
    if (drive.length === food.length) return false;
    const to = Roads.secondsFrom(food[drive.length].stop);
    drive.push(homes.map(h => { const s = Roads.segs[h.seg]; return Math.min(to[s.a], to[s.b]); }));
    return true;
  },
  warmUp() { if (this.driveNext()) setTimeout(() => this.warmUp(), 150); },
  /* The average trip for a garage or base at `p`. Customers are mostly close to it: see Homes.randomNear. */
  tripAt(p, kind) {
    const { food, homes, drive, fly } = this.measure(), table = kind === "base" ? fly : drive;
    const reach = settings[kind === "base" ? "drone" : "car"].range * 1609.34, near = [];
    homes.forEach((h, i) => { const d = dist(h, p); if (d <= reach) near.push(i, 1 / Math.max(d, 400)); });
    let sum = 0, weight = 0;
    food.forEach((r, k) => {
      if (dist(r, p) > reach) return;
      const share = Restaurants.share(r);
      for (let i = 0; i < near.length; i += 2) { sum += share * near[i + 1] * table[k][near[i]]; weight += share * near[i + 1]; }
    });
    return weight ? sum / weight : Infinity;
  },
  /* Restaurants, gas stations and car washes: where the player's total income would rise the most, allowing for customers taken from their others */
  findBusiness(choice) {
    this.clear();
    const tries = [], better = (a, b) => b.gain - a.gain || b.draw - a.draw;
    const consider = (p, stop) => Object.assign(p, businesses.forecast(choice, { ...p, stop }));
    for (let x = SPOT_GRID / 2; x < World.width; x += SPOT_GRID) for (let y = SPOT_GRID / 2; y < World.height; y += SPOT_GRID) {
      const street = Roads.snap({ x, y }, true);
      if (dist(street, { x, y }) <= SPOT_GRID && !onIsland(street)) tries.push(consider({ x: street.x, y: street.y }, street));
    }
    tries.sort(better);
    const crowded = p => this.list.some(s => dist(s, p) < CROWDED_METERS);
    for (const t of tries) {
      if (this.list.length === SPOT_COUNT) break;
      if (crowded(t)) continue;
      const lot = findLot(map, t);
      if (!lot || inWater(lot) || onIsland(lot) || crowded(lot)) continue;
      const spot = consider({ ...lot }, Roads.snap(lot, true));
      if (spot.gain > t.gain - 20) this.list.push(spot);           // else the free lot is too close to another of the player's
    }
    this.list.sort(better);
    this.list.forEach((s, i) => {
      s.text = `${SPOT_NAMES[i]}: ${s.stars ? `${s.stars} star${s.stars === 1 ? "" : "s"}, ` : ""}${s.gain < 0 ? "−" : "+"}$${commas(Math.abs(Math.round(s.gain)))} a day`;
    });
  },
  find(kind, apart = SPOTS_APART) {
    while (kind !== "base" && this.driveNext());
    const own = kind === "base" ? bases : garages, tries = [];
    for (let x = SPOT_GRID / 2; x < World.width; x += SPOT_GRID) for (let y = SPOT_GRID / 2; y < World.height; y += SPOT_GRID) {
      const trip = this.tripAt({ x, y }, kind);
      if (trip < Infinity) tries.push({ x, y, trip });
    }
    tries.sort((a, b) => a.trip - b.trip);
    this.clear();
    const crowded = p => [...this.list, ...own].some(s => dist(s, p) < apart);
    for (const t of tries) {
      if (this.list.length === SPOT_COUNT) break;
      if (crowded(t)) continue;
      const street = Roads.snap(t, true);
      if (dist(street, t) > SPOT_GRID || onIsland(street)) continue;
      const lot = findLot(map, street);              // just where the building will go
      if (!lot || inWater(lot) || onIsland(lot) || crowded(lot)) continue;
      this.list.push({ ...lot, trip: this.tripAt(lot, kind) });
    }
    if (!this.list.length && apart / 2 >= SPOTS_CLOSEST) { this.find(kind, apart / 2); return; }
    this.list.sort((a, b) => a.trip - b.trip);
    const usual = own.reduce((sum, o) => sum + this.tripAt(o, kind), 0) / own.length;
    this.list.forEach((s, i) => {
      const shorter = Math.round(100 * (1 - s.trip / usual));
      s.text = shorter > 0 ? `${SPOT_NAMES[i]}: trips ${shorter}% shorter` : SPOT_NAMES[i];
    });
  },
  /* The best one, without showing any on the map */
  best(kind) { this.find(kind); const [spot] = this.list; this.clear(); return spot; },
  clear() { this.list = []; this.edge = []; },
  edge: [],                                          // those out of view, with where their markers are on the edge of the screen
  atEdge(p) { const m = this.edge.find(m => Math.hypot(m.x - p.x, m.y - p.y) < 24); return m && m.place; },
  /* The suggestion that was clicked, or else the place itself */
  clicked(pos) { return this.list.find(s => dist(s, pos) * map.scale < 24) || pos; }
};
