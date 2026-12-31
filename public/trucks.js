/* Maintenance trucks, one for each mechanic: from the repair shop where they wait to a drone base, solar panels or a business that needs a repair,
   and then to the next one, or to the closest shop. If the player gets there first, the truck turns around. They stop at red lights and go around
   closed streets like everybody else. Gas trucks fill up at a gas station; electric ones charge at the shop while they are parked. Both go in for
   service at a garage now and then. A truck stays when its mechanic leaves, for the next one. */

const TRUCK_WORK_HOURS = 0.5;                        // on the game clock, once it is there
const TRUCK_LENGTH = 11;                             // metres, as drawn up close
const TRUCK_TURNS = 14;                              // of a second: how quickly it follows a bend, like the cars
const TRUCK_TANK = { miles: 80, low: 20, fillHours: 0.25, chargeHours: 4, gas: 0.4, kwh: 0.6 };      // gas: dollars a mile, kwh: a mile
const TRUCK_SERVICE = { gas: { miles: 150, cost: 100 }, electric: { miles: 300, cost: 60 }, hours: 2, late: 1.3 };     // late: how far over it goes while repairs are waiting
const TRUCK_UPGRADE = { cost: 400, hours: 8 };       // to electric, at the shop

class Truck {
  constructor(saved = {}) {
    const number = (v, other) => Number.isFinite(v) && v >= 0 ? v : other, at = saved.lat !== undefined ? World.fromLatLng(saved) : (bases[0] || garages[0] || player.pos);
    this.number = number(saved.number, 1 + Math.max(0, ...trucks.fleet.map(t => t.number)));
    this.electric = saved.electric === true;
    this.fuel = Math.min(TRUCK_TANK.miles, number(saved.fuel, TRUCK_TANK.miles));      // in miles
    this.meters = number(saved.meters, 0);
    this.serviced = number(saved.serviced, 0);        // miles on it at the last service
    this.spent = number(saved.spent, 0);              // dollars, on everything but the upgrade
    this.cents = 0;
    this.convertLeft = Number.isFinite(saved.convertLeft) ? saved.convertLeft : null;      // hours until it is electric
    this.shop = Shops.nearest(at);
    this.pos = { x: this.shop.stop.x, y: this.shop.stop.y };
    Object.assign(this, { state: "PARKED", site: null, doneAt: null, retryAt: 0, room: Infinity, v: 0, seen: null, walker: null, marker: null });
  }
  get mechanic() { return jobs.crew.find(m => m.truck === this) || null; }
  get name() { return `Truck ${this.number}`; }
  get fullSpeed() { return this.mps * settings.car.speed * roadFactor(); }
  get miles() { return this.meters / 1609.34; }
  get plan() { return TRUCK_SERVICE[this.electric ? "electric" : "gas"]; }
  get serviceIn() { return this.plan.miles - (this.miles - this.serviced); }      // miles
  get out() { return this.state !== "PARKED"; }
  /* Can it be sent to a repair right now? */
  get free() { return (this.state === "PARKED" || this.state === "BACK") && this.convertLeft === null; }
  reaches(site) { return this.fuel >= TRUCK_TANK.miles * 0.95 || this.fuel > dist(this.pos, site) / 1609.34 * 1.6 + 3; }
  pay(dollars) {
    const owed = dollars + this.cents, whole = Math.floor(owed + 1e-6);
    this.cents = owed - whole;
    this.spent += whole;
    payExpense(whole);
  }
  /* Returns whether there is a way */
  drive(to) {
    this.seen = closures.now;
    const route = this.seen && planDrive(this.pos, to, this.seen.segs) || planDrive(this.pos, to);
    if (!route) return false;
    if (!this.marker) this.marker = map.addMarker({ pos: this.pos, heading: 0, paint: paintTruck, size: 46, zoomRange: [20, 27], metres: TRUCK_LENGTH, z: 5, info: () => this.info() });
    Object.assign(this.marker, { working: false, electric: this.electric });
    this.to = to;
    this.mps = Car.paceOn(route);
    this.walker = new Walker(route);
    return true;
  }
  go(state, place) {
    if (!this.drive(place.stop)) return false;
    this.state = state;
    this.place = place;
    if (state !== "GOING") this.site = null;
    return true;
  }
  sendTo(site) {
    if (!this.go("GOING", site)) return false;
    this.site = site;
    return true;
  }
  park() {
    if (this.marker) map.removeMarker(this.marker);
    this.shop = Shops.nearest(this.pos);
    this.pos = { x: this.shop.stop.x, y: this.shop.stop.y };
    Object.assign(this, { state: "PARKED", site: null, walker: null, marker: null, doneAt: null });
  }
  /* What it needs before anything else, if it does: it is on the way there then */
  upkeep() {
    if (day.elapsed < this.retryAt) return false;
    if (!this.electric && this.fuel < TRUCK_TANK.low) return this.getGas();
    if (this.serviceIn > 0 || this.serviceIn > this.plan.miles * (1 - TRUCK_SERVICE.late) && trucks.waiting().length) return false;
    const open = garages.filter(g => !g.fault), places = open.length ? open : Shops.list;
    return this.tryTo("TO_SERVICE", places);
  }
  getGas() { return this.tryTo("TO_FUEL", Stations.open()); }
  /* To the closest one. If no road goes there, it isn't tried again for a while. */
  tryTo(state, places) {
    const there = this.go(state, places.reduce((a, b) => dist(b, this.pos) < dist(a, this.pos) ? b : a));
    if (!there) this.retryAt = day.elapsed + 1;
    return there;
  }
  /* Done with something. The next repair is given out by trucks.dispatch(), also on the way back. */
  next() {
    this.site = null;
    if (this.mechanic && mechanics.onShift(this.mechanic) && this.upkeep()) return;
    if (!this.go("BACK", Shops.nearest(this.pos))) this.park();
  }
  arrive() {
    const wait = { GOING: ["WORKING", TRUCK_WORK_HOURS], TO_FUEL: ["FUELING", TRUCK_TANK.fillHours], TO_SERVICE: ["SERVICE", TRUCK_SERVICE.hours] }[this.state];
    if (!wait) { this.park(); return; }
    this.state = wait[0];
    this.doneAt = day.elapsed + wait[1];
    Object.assign(this.marker, { working: wait[0] === "WORKING", braking: false });
  }
  finish() {
    if (this.state === "WORKING") {
      const { site, mechanic } = this;
      maintenance.finish(site, "mechanic");
      if (mechanic) mechanic.calls++;
      news.add(`🧑‍🔧 ${mechanic ? mechanic.name : "Your mechanic"} got ${lotName(site)} working again.`, site);
    } else if (this.state === "FUELING") {
      if (!businesses.ownStationAt(this.place)) this.pay((TRUCK_TANK.miles - this.fuel) * TRUCK_TANK.gas);
      this.fuel = TRUCK_TANK.miles;
    } else {
      this.pay(this.plan.cost);
      this.serviced = this.miles;
    }
    this.next();
    save();
  }
  atShop(hours) {
    if (this.convertLeft !== null) {
      if ((this.convertLeft -= hours) > 0) return;
      Object.assign(this, { convertLeft: null, electric: true, fuel: TRUCK_TANK.miles });
      news.add(`🔋 ${this.name} is electric now.`);
      save();
      return;
    }
    if (this.electric && this.fuel < TRUCK_TANK.miles) {
      const more = Math.min(TRUCK_TANK.miles - this.fuel, TRUCK_TANK.miles * hours / TRUCK_TANK.chargeHours);
      this.fuel += more;
      this.pay(more * TRUCK_TANK.kwh * ENERGY.charge / KWH);
    }
    if (this.mechanic && mechanics.onShift(this.mechanic)) this.upkeep();
  }
  update(dt) {
    if (this.state === "PARKED") { this.atShop(dt * 24 / day.seconds); return; }
    if (!this.mechanic && this.state !== "BACK") { this.next(); return; }
    if (this.site && (!maintenance.isDown(this.site) || jobs.isMine(this.site) || !jobs.fixable().includes(this.site))) { this.next(); return; }
    if (this.state === "WORKING" || this.state === "FUELING" || this.state === "SERVICE") { if (day.elapsed >= this.doneAt) this.finish(); return; }
    if (closures.now && closures.now !== this.seen) this.drive(this.to);
    const step = this.fullSpeed * dt, held = this.room < step && queues.heldAtRed(this.walker), was = this.walker.gone;
    this.pos = this.marker.pos = this.walker.drive(held ? this.room : step);
    const gone = Math.max(0, this.walker.gone - was);
    this.meters += gone;
    this.fuel = Math.max(0, this.fuel - gone / 1609.34);
    if (held) this.walker.atRed = true;
    this.marker.braking = this.walker.atRed;
    if (this.walker.heading !== undefined) {
      const gap = this.walker.heading - this.marker.heading;
      this.marker.heading += Math.atan2(Math.sin(gap), Math.cos(gap)) * Math.min(1, dt * TRUCK_TURNS);
    }
    if (this.walker.finished) this.arrive();
  }
  /* [what it is doing, small print] */
  get doing() {
    const place = this.site && lotName(this.site), left = () => `${seconds(Math.max(1, (this.doneAt - day.elapsed) * day.seconds / 24))} left`;
    switch (this.state) {
      case "GOING": return ["On a call", `Driving to ${place}`];
      case "WORKING": return [`Fixing ${place}`, left()];
      case "TO_FUEL": return ["Getting gas", "On the way there"];
      case "FUELING": return ["Getting gas", left()];
      case "TO_SERVICE": return ["Truck service", "On the way there"];
      case "SERVICE": return ["Truck service", left()];
      case "BACK": return ["Driving back", "To the closest shop"];
    }
    return this.convertLeft !== null ? ["At the shop", `Truck electric in ${Math.ceil(this.convertLeft)}h`] : ["At the shop", ""];
  }
  info() {
    const [text, small] = this.doing, { mechanic } = this;
    return { title: `🛠️ ${this.name}, ${this.electric ? "electric" : "gas"}`, status: this.walker && this.walker.atRed ? "At a red light" : text,
      rows: [["Mechanic", mechanic ? mechanic.name : "–"], ...(small ? [["Now", small]] : []), [this.electric ? "Battery" : "Tank", `${Math.round(this.fuel / TRUCK_TANK.miles * 100)}%`],
        ["Next service", trucks.serviceText(this)], ...(this.doneAt ? [] : [["Arriving", etaText(this)]])] };
  }
  toSave() { const { number, electric, fuel, meters, serviced, spent, convertLeft } = this; return { ...World.toLatLng(this.pos), number, electric, fuel: +fuel.toFixed(2), meters: Math.round(meters), serviced: +serviced.toFixed(1), spent, convertLeft }; }
}

const trucks = {
  fleet: [],
  /* Those on the road */
  get list() { return this.fleet.filter(t => t.walker); },
  going: site => trucks.fleet.find(t => t.site === site),
  serviceText: t => t.serviceIn > 0 ? `In ${Math.ceil(t.serviceIn)} mi` : "Due now",
  /* For a mechanic who has none: one that was left behind, an electric one first, or a new one */
  give(m) {
    const left = this.fleet.filter(t => !t.mechanic).sort((a, b) => b.electric - a.electric);
    if (!left.length) this.fleet.push(left[0] = new Truck());
    m.truck = left[0];
  },
  /* What is broken and nobody is seeing to */
  waiting() { return jobs.fixable().filter(s => maintenance.isDown(s) && !jobs.isMine(s) && !this.going(s) && !jobs.crew.some(m => m.remote && m.remote.site === s)); },
  /* The closest free mechanic goes, and one who is in the middle of a vehicle only if that is a lot closer */
  dispatch() {
    for (const site of this.waiting()) {
      const all = jobs.crew.filter(m => mechanics.onShift(m) && !m.remote && m.truck.free), free = all.filter(m => m.truck.reaches(site)), far = m => dist(m.truck.pos, site) + (jobs.isFree(m) ? 0 : 3000);
      if (!free.length) {                                  // too far for what they have left
        const gas = all.find(m => !m.truck.electric);
        if (gas && day.elapsed >= gas.truck.retryAt) gas.truck.getGas();
        continue;
      }
      const m = free.reduce((a, b) => far(b) < far(a) ? b : a);
      if (site.noRoad) { if (m.truck.state === "PARKED") m.remote = { site, doneAt: day.elapsed + MECHANIC.hours }; }      // no road goes there: they get a lift
      else if (!m.truck.sendTo(site)) site.noRoad = true;
    }
  },
  upgrade(t) {
    if (!t || t.electric || t.convertLeft !== null || cash < TRUCK_UPGRADE.cost) return;
    payExpense(TRUCK_UPGRADE.cost);
    t.convertLeft = TRUCK_UPGRADE.hours;                   // starts once it is back at the shop
    save();
  },
  update(dt) {
    for (const m of jobs.crew) if (!m.truck) this.give(m);
    if (jobs.crew.length) this.dispatch();
    for (const t of this.fleet) t.update(dt);
  },
  toSave() { return this.fleet.map(t => t.toSave()); },
  /* After the mechanics */
  restore(saved) {
    if (Array.isArray(saved)) for (const s of saved) if (s && Number.isFinite(s.lat) && Number.isFinite(s.lng)) this.fleet.push(new Truck(s));
    for (const m of jobs.crew) m.truck = this.fleet.find(t => t.number === m.truckNumber && !t.mechanic) || null;
  }
};

/* A white truck with tool boxes, a ladder and a flashing light, seen from above. Drawn to the same measure as the cars. */
function paintTruck(g, m) {
  const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  g.save(); g.rotate(-m.heading); g.translate(3, 4); g.rotate(m.heading); box(-22, -46, 44, 92, 8, "rgba(0,0,0,.28)"); g.restore();
  for (const x of [-24, 18]) for (const y of [-36, 18]) box(x, y, 6, 17, 2, "#17191d");
  box(-21, -14, 42, 60, 3, "#f8fafc"); g.strokeStyle = "#475569"; g.lineWidth = 2; g.stroke();       // the bed
  box(-21, -46, 42, 30, 10, m.electric ? "#0d9488" : "#ea580c"); g.strokeStyle = m.electric ? "#134e4a" : "#7c2d12"; g.stroke();                       // the cab
  box(-16, -35, 32, 9, 3, "#26333f");
  box(-18, -44, 8, 4, 2, "#fff7c9"); box(10, -44, 8, 4, 2, "#fff7c9");
  box(-19, -10, 9, 52, 2, "#cbd5e1"); box(10, -10, 9, 52, 2, "#cbd5e1");                             // tool boxes
  g.strokeStyle = "#ca8a04"; g.lineWidth = 2.5; g.beginPath();                                       // the ladder
  for (const x of [-5, 5]) { g.moveTo(x, -10); g.lineTo(x, 42); }
  for (let y = -4; y < 42; y += 8) { g.moveTo(-5, y); g.lineTo(5, y); }
  g.stroke();
  box(-18, 42, 9, 4, 1, m.braking ? "#ff2a2a" : "#b91c1c"); box(9, 42, 9, 4, 1, m.braking ? "#ff2a2a" : "#b91c1c");
  const on = lightning.still.matches || Date.now() % 700 < 350;
  if (on) { g.fillStyle = "rgba(253,224,71,.35)"; g.beginPath(); g.arc(0, -21, m.working ? 20 : 13, 0, 7); g.fill(); }
  box(-11, -24, 22, 6, 2, on ? "#fde047" : "#f59e0b");
}
