/* Game clock, and the queue of food orders that follows the time of day and the rain.
   Vehicles take orders from the queue; the player always has one of their own. */

const START_HOUR = 7.5;                              // a new game opens just before the breakfast rush
const RUSHES = [[7, 9, "Morning rush"], [11, 13, "Lunch rush"], [17, 19, "Dinner rush"]];
const NIGHT = [22, 6];
const EARLY_REPAIRS = [22, 4];                       // idle vehicles nearly due for repair go in these hours
const DEMAND = { rush: 1, normal: 0.5, night: 0.1 };
const RAIN_RUSH_DEMAND = 1.3, RAIN_NIGHT_DEMAND = 0.2;      // rain by day counts as a rush
const RUSH_ORDERS = { start: 15, garage: 3, base: 13 };     // orders a minute in a rush: to begin with, plus for each garage and extra base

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

const ALONE_DEMAND = 0.4;                           // share of the usual orders while the player has no taxis or drones
const ISLAND_BADGE = { color: "#e0f2fe", ring: "#0284c7" };  // around food that is going to the island

const orders = {
  waiting: [],                                       // { place, dish, wait, marker } nobody has taken yet
  cancelled: 0, lastHour: 0,                         // orders cancelled since midnight
  due: 0, short: 0, sinceDispatch: 0, forIsland: 0,

  get perMinute() { return this.rushPerMinute * day.demand * (cars.length + drones.length ? 1 : ALONE_DEMAND); },
  get rushPerMinute() {
    return (RUSH_ORDERS.start + RUSH_ORDERS.garage * garages.length + RUSH_ORDERS.base * Math.max(0, bases.length - 1)) * settings.orders.amount;
  },
  /* Orders with a `to` are for the island: drones only */
  inRange: (order, c) => [order.place, order.to && order.to.home].every(p => !p || dist(p, c.home) <= c.rules.range * 1609.34) && !(order.to && c instanceof Car),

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
    const { x, y } = order.place;
    order.marker = map.addMarker({ pos: { x, y }, emoji: order.dish.emoji, ...(order.to ? ISLAND_BADGE : {}), size: 20, zoomRange: [11, 40], z: 2 });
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
    for (const order of [...this.waiting]) {
      let best = null;
      for (const c of [...cars, ...drones]) {
        if (c.available && this.inRange(order, c) && (!best || dist(c.pos, order.place) < dist(best.pos, order.place))) best = c;
      }
      if (best) best.nextPickup(this.remove(order));
    }
  },
  update(dt) {
    if (day.hour < this.lastHour) this.cancelled = 0;
    this.lastHour = day.hour;
    this.due -= dt * this.perMinute / 60;
    while (this.due <= 0) { this.create(); this.due -= Math.log(1 - Math.random()); }
    // Customers nobody has got to by the time they are furious cancel.
    for (const o of [...this.waiting]) if (frustration(o.wait) >= 1) { this.remove(o); this.cancelled++; }
    if ((this.sinceDispatch += dt) >= 0.5) { this.dispatch(); stats.sample(this.sinceDispatch); this.sinceDispatch = 0; }

    const free = [...cars, ...drones].filter(c => c.available).length, freeDrones = drones.filter(c => c.available).length;
    this.forIsland = this.waiting.filter(o => o.to).length;
    const shortNow = (free || cars.length + drones.length || cash >= COST.car) && (this.forIsland >= 3 && this.forIsland > freeDrones && !rain.falling || day.busy && this.waiting.length >= 3 && this.waiting.length > free);
    this.short = Math.min(8, Math.max(0, this.short + (shortNow ? dt : -dt)));
    if (this.short >= 4) this.warning = true; else if (this.short === 0) this.warning = false;
  },

  draw() {
    const n = this.waiting.length, icon = day.night ? "🌙" : day.hour < 8 ? "🌅" : day.hour >= 19 ? "🌆" : "☀️";
    setText("clock-time", `${icon} ${day.text}`);
    setText("clock-demand", day.label);
    setText("clock-orders", `${n} order${n === 1 ? "" : "s"} waiting${this.cancelled ? ` · ${commas(this.cancelled)} cancelled` : ""}`);
    $("clock").classList.toggle("busy", day.busy);
    $("need-vehicles").hidden = !this.warning;
    if (this.warning) {
      setText("need-text", this.forIsland >= 3 && this.forIsland > this.waiting.length / 2 && !rain.falling
        ? `${this.forIsland} orders are waiting to go to ${ISLAND.name}, and only drones can get there. More drones needed!` : ice.phase === "icy" ? "Roads are iced over and orders are piling up. More drones needed!" : rain.sleet
        ? "Drones can't fly in the sleet and orders are piling up." : rain.falling
        ? "Drones can't fly in the rain and orders are piling up. More taxis needed!"
        : "More orders than vehicles! More delivery vehicles needed.");
    }
  }
};
