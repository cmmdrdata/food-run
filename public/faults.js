/* Now and then something breaks at one of the player's restaurants, gas stations or car washes. It earns half as much from its own customers until a
   mechanic or the player has fixed it. At a garage the door gets stuck: the self-driving taxis parked there and those in for an update can't get out. The names of what goes wrong are those of a base, so that a repair works the same: see maintenance and jobs. */

const FAULT_EVERY_DAYS = 10, DOOR_EVERY_DAYS = 20;   // for each business and each garage, on average
const FAULT_INCOME = 0.5;                            // what is left of its income
const FAULTS = {
  restaurant: ["The oven broke", "The refrigerator quit", "The grill won't light", "The dishwasher is leaking"],
  station: ["A gas pump broke", "The card reader quit", "A charger won't start", "The air pump is leaking"],
  wash: ["A brush is stuck", "The water pump broke", "The conveyor is jammed", "The dryer quit"],
  garage: ["The door is stuck"]
};

class Fault {
  constructor(place, what) {
    Object.assign(this, { place, what, downUntil: true, mechanicAt: null, jobPassed: false, jobTried: false });
    this.sign = map.addMarker({ pos: { x: place.x + 10, y: place.y + 10 }, emoji: "🔧", size: 20, zoomRange: [12, 60], z: 7,
      onClick: () => { if (jobs.offer && jobs.offer.base === this) jobs.accept(); else drivePlayerTo(this.stop); } });
  }
  get x() { return this.place.x; }
  get y() { return this.place.y; }
  get stop() { return this.place.stop; }
  get name() { return lotName(this.place); }
  get kind() { return faults.kindOf(this.place); }
}

const faults = {
  kindOf: b => garages.includes(b) ? "garage" : b.kind,
  places: () => [...businesses.list, ...garages],
  list: () => faults.places().filter(b => b.fault && b.fault.downUntil).map(b => b.fault),
  income: b => b.fault ? FAULT_INCOME : 1,
  start(b) {
    const garage = garages.includes(b), kinds = FAULTS[this.kindOf(b)], what = kinds[Math.floor(Math.random() * kinds.length)];
    b.fault = new Fault(b, what);
    if (garage) for (const c of cars) if (c.auto && c.home === b && c.state === "IDLE" && c.marker.parked || c.state === "UPDATE" && c.garage === b) c.stuckIn = b;
    const n = garage ? this.stuck(b).length : 0;
    news.add(`🔧 ${what} at ${lotName(b)} on ${streetOf(b)}. ${!garage ? "It earns half as much" : n ? `${n} taxi${n === 1 ? "" : "s"} can't get out` : "No taxi can go in for an update"} until ${jobs.crew.length ? "a mechanic has fixed it" : "you hire a mechanic or fix it yourself"}.`, b);
    save();
  },
  stuck: garage => cars.filter(c => c.stuckIn === garage),
  /* Where a taxi goes for an update: its own garage, or the closest one with a door that opens */
  garageFor(c) {
    const open = garages.filter(g => !g.fault);
    return c.home.fault && open.length ? open.reduce((a, b) => dist(b, c.pos) < dist(a, c.pos) ? b : a) : c.home;
  },
  /* Without a word: it is fixed, or the place was sold */
  clear(b) {
    if (!b.fault) return;
    map.removeMarker(b.fault.sign);
    b.fault.downUntil = b.fault.sign = null;
    b.fault = null;
    for (const c of this.stuck(b)) { c.stuckIn = null; if (c.state === "UPDATE" && !c.updating) c.leaveGarage(); }
  },
  update(dt) {
    const share = settings.jobs.maintenance * dt / day.seconds;
    for (const b of this.places()) {
      if (b.fault) { if (!maintenance.isDown(b.fault)) this.clear(b); }
      else if (!b.outUntil && !(b.kind === "wash" && CarWashes.closed(b)) && Math.random() < share / (garages.includes(b) ? DOOR_EVERY_DAYS : FAULT_EVERY_DAYS)) this.start(b);
    }
  },
  letOut() { for (const c of cars) if (c.stuckIn && !c.stuckIn.fault) c.stuckIn = null; },
  toSave: () => faults.list().map(f => ({ ...World.toLatLng(f.place), what: f.what })),
  restore(saved) {
    if (!Array.isArray(saved)) { this.letOut(); return; }
    for (const s of saved) {
      if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lng)) continue;
      const pos = World.fromLatLng(s), b = this.places().find(b => !b.fault && dist(b, pos) < 5);
      if (b && FAULTS[this.kindOf(b)].includes(s.what)) b.fault = new Fault(b, s.what);
    }
    this.letOut();
  }
};
