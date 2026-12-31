/* Game clock, and the queue of food orders that follows the time of day and the rain.
   Vehicles take orders from the queue; the player always has one of their own. */

const START_HOUR = 7.5;                              // a new game opens just before the breakfast rush
const RUSHES = [[7, 9, "Morning rush"], [11, 13, "Lunch rush"], [17, 19, "Dinner rush"]];
const NIGHT = [22, 6];
const EARLY_REPAIRS = [22, 4];                       // idle vehicles nearly due for repair go in these hours
const DEMAND = { rush: 1, normal: 0.5, night: 0.1 };
const RAIN_RUSH_DEMAND = 1.3, RAIN_NIGHT_DEMAND = 0.2;      // rain by day counts as a rush
const RUSH_ORDERS = { start: 15, garage: 3, base: 13 };     // orders a minute in a rush: to begin with, plus for each garage (or for every 5 taxis, if that is more) and extra base
const TAXIS_PER_BONUS = 5;

const day = {
  hour: START_HOUR, elapsed: 0,                      // elapsed: hours on the clock since the game began
  update(dt) {
    const hours = dt * 24 / this.seconds;
    this.hour = (this.hour + hours) % 24;
    this.elapsed += hours;
  },
  get seconds() { return settings.orders.day * 60; },      // of play in a day
  rushAt: hour => RUSHES.find(([from, to]) => hour >= from && hour < to) || null,
  nightAt: hour => hour >= NIGHT[0] || hour < NIGHT[1],
  get rush() { return this.rushAt(this.hour); },
  get night() { return this.nightAt(this.hour); },
  get earlyRepairs() { return this.hour >= EARLY_REPAIRS[0] || this.hour < EARLY_REPAIRS[1]; },
  demandAt(hour, wet) {
    if (this.rushAt(hour)) return wet ? RAIN_RUSH_DEMAND : DEMAND.rush;
    if (this.nightAt(hour)) return wet ? RAIN_NIGHT_DEMAND : DEMAND.night;
    return wet ? DEMAND.rush : DEMAND.normal;
  },
  get demand() { return this.demandAt(this.hour, rain.falling) * ice.demand; },
  /* A time when lots of orders are expected. */
  get busy() { return !!this.rush || ((rain.falling || ice.cold) && !this.night); },
  get label() {
    return this.rush ? this.rush[2] : this.night ? "Night, few orders" : ice.cold ? "Ice storm rush" : rain.falling ? "Rain rush" : "Normal demand";
  },
  get text() {
    const m = Math.floor(this.hour * 60), h = Math.floor(m / 60);
    return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  }
};

const PILING_SHARE = 0.1;                           // orders waiting for each taxi and drone, from which they are piling up
const ALONE_DEMAND = 0.4;                           // share of the usual orders while the player has no taxis or drones
const ISLAND_BADGE = { color: "#e0f2fe", ring: "#0284c7" };  // around food that is going to the island

const orders = {
  waiting: [],                                       // { place, dish, wait, marker } nobody has taken yet
  due: 0, short: 0, sinceDispatch: 0, forIsland: 0,

  get perMinute() { return this.rushPerMinute * day.demand * (cars.length + drones.length ? 1 : ALONE_DEMAND); },
  get rushPerMinute() {
    return (RUSH_ORDERS.start + RUSH_ORDERS.garage * Math.max(garages.length, cars.length / TAXIS_PER_BONUS) + RUSH_ORDERS.base * Math.max(0, bases.length - 1)) * settings.orders.amount;
  },
  /* More are waiting than the fleet gets to soon */
  get piling() { return this.waiting.length >= Math.max(5, (cars.length + drones.length) * PILING_SHARE); },
  /* Orders with a `to` are for the island: drones only */
  inRange: (order, c) => [order.place, order.to && order.to.home, crowds.isFor(order) && order.dest.home].every(p => !p || dist(p, c.home) <= c.rules.range * 1609.34) && !(order.to && c instanceof Car),

  /* New orders come from restaurants around the bases and garages. */
  create() {
    const fleet = [...cars, ...drones];
    const far = islandOrder();
    if (far) { this.add(newOrder(far.place, far.to)); return; }
    if (!fleet.length) { this.add(newOrder(Restaurants.randomNear(bases[0], settings.player.range))); return; }      // just the player so far
    const c = fleet[Math.floor(Math.random() * fleet.length)];
    this.add(newOrder(Restaurants.randomNear(c.home, c.rules.range)));
  },
  add(order) {
    if (order.dish.fee) { packages.add(order); return; }
    const { x, y } = order.place;
    order.marker = map.addMarker({ pos: { x, y }, emoji: order.dish.emoji, ...(order.to ? ISLAND_BADGE : crowds.isFor(order) ? CROWD_BADGE : {}), size: 20, zoomRange: [11, 40], z: 2 });
    this.waiting.push(order);
  },
  remove(order) {
    map.removeMarker(order.marker);
    this.waiting.splice(this.waiting.indexOf(order), 1);
    return order;
  },
  /* Take the closest waiting order that passes the test, if any. */
  takeNearest(pos, test) {
    let best = null;
    for (const o of this.waiting) if (test(o) && (!best || dist(o.place, pos) < dist(best.place, pos))) best = o;
    return best && this.remove(best);
  },
  dispatch() {
    const all = [...this.waiting], forCrowd = all.filter(crowds.isFor);
    for (const order of forCrowd.length ? [...forCrowd, ...all.filter(o => !crowds.isFor(o))] : all) {
      let best = null;
      const crowd = crowds.isFor(order), far = c => dist(c.pos, order.place) + (crowd && !crowds.local(c) ? 1e6 : 0);      // those from around there first
      for (const c of [...cars, ...drones]) {
        if (c.available && this.inRange(order, c) && (!best || far(c) < far(best)) && c.hasFuelFor(order)) best = c;
      }
      if (best) best.nextPickup(this.remove(order)); else this.sendToFuel(order.place, c => this.inRange(order, c));
    }
  },
  /* Work is waiting that nobody has the fuel for: the closest idle taxi fills up. Drones charge at their base anyway. */
  sendToFuel(place, test, special) {
    let best = null;
    if (special && cars.some(c => c.chargedFor === special)) return;      // one is getting ready for them
    for (const c of cars) if (c.available && c.state === "IDLE" && test(c) && c.runs < c.rules.runs * (special ? 0.95 : 0.5) && (!best || dist(c.pos, place) < dist(best.pos, place))) best = c;
    if (!best) return;
    if (special) { best.chargedFor = special; best.fullCharge = true; special.left = Math.max(special.left, RIDE_PATIENCE); }
    best.unpark();
    best.goHome();
  },
  update(dt) {
    this.due -= dt * this.perMinute / 60;
    while (this.due <= 0) { this.create(); this.due -= Math.log(1 - Math.random()); }
    // Customers nobody has got to by the time they are furious cancel.
    for (const o of [...this.waiting]) if (frustration(o.wait) >= 1) { this.remove(o); orderLog.settle(o.wait, "missed"); }
    if ((this.sinceDispatch += dt) >= 0.5) { this.dispatch(); stats.sample(this.sinceDispatch); this.sinceDispatch = 0; }

    const free = [...cars, ...drones].filter(c => c.available).length, freeDrones = drones.filter(c => c.available).length;
    this.forIsland = this.waiting.filter(o => o.to).length;
    const shortNow = (free || cars.length + drones.length || cash >= COST.car) && (this.forIsland >= 3 && this.forIsland > freeDrones && !rain.falling || day.busy && this.waiting.length >= 3 && this.waiting.length > free);
    this.short = Math.min(8, Math.max(0, this.short + (shortNow ? dt : -dt)));
    if (this.short >= 4) this.warning = true; else if (this.short === 0) this.warning = false;
  },

  draw() {
    const icon = day.night ? "🌙" : day.hour < 8 ? "🌅" : day.hour >= 19 ? "🌆" : "☀️";
    setText("clock-time", `${icon} ${day.text}`);
    setText("clock-demand", day.label);
    $("clock").classList.toggle("busy", day.busy);
    $("need-vehicles").hidden = !this.warning;
    if (this.warning) {
      const grounded = drones.filter(d => d.grounded).length, share = `${Math.max(1, Math.round(100 * grounded / Math.max(1, drones.length)))}% of your drones`;
      setText("need-text", this.forIsland >= 3 && this.forIsland > this.waiting.length / 2 && !rain.falling
        ? `${this.forIsland} orders are waiting to go to ${ISLAND.name}, and only drones can get there. More drones needed!` : ice.phase === "icy" ? "Roads are iced over and orders are piling up. More drones needed!" : grounded && rain.sleet
        ? `${share} can't fly in the sleet and orders are piling up.` : grounded
        ? `${share} can't fly in the rain and orders are piling up. More taxis needed!`
        : "More orders than vehicles! More delivery vehicles needed.");
    }
  }
};
