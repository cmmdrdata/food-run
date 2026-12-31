/* Special packages: now and then something urgent has to go by air, for a premium fee. Only v3 drones and newer can carry them.
   One of these is an order like any other whose "dish" has a fee, so the drone that has it handles it like food. */
const PACKAGE_VERSION = 3;                           // drones from this version on
const PACKAGE_HOURS = 2, SUPPLY_HOURS = 1;           // on the game clock, between packages on average: usually, and during an ice storm
const THANKS_HOURS = 1;                              // between the extra ones for the hospital after a large donation: see donations
const PACKAGE_FEE = { flat: 50, perMile: 10, most: 300, vary: 0.2 };      // vary: up or down, at random
const PACKAGE_PATIENCE = 150;                        // seconds until someone else is asked to bring it
const PACKAGE_BADGE = { color: "#ede9fe", ring: "#7c3aed" };
const PACKAGES = {
  medicine: { emoji: "💊", name: "Medicine" }, samples: { emoji: "🩸", name: "Lab samples" },
  parcel: { emoji: "📦", name: "Airport package" }, supplies: { emoji: "🧰", name: "Emergency supplies" }
};

const packages = {
  waiting: [],                                       // orders like those in `orders`, with `left`: seconds until they are gone
  due: 1, thanksDue: 0.5,

  able: d => d.version >= PACKAGE_VERSION && !d.due,
  /* The hospital or the airport, where it really is: drones don't need a road there */
  site(emoji) {
    const p = rides.places.find(q => q.emoji === emoji);
    if (!p) return null;
    const { x, y } = p.off ? p.real : p;
    return { x, y, name: p.name, emoji, stop: p.stop };
  },
  /* Where one of this kind goes from and to, near a drone's base */
  trip(kind, base) {
    const home = () => Homes.randomNear(base, settings.drone.range), site = this.site(kind === "parcel" ? "✈️" : "🏥");
    const asPlace = ({ home, stop }) => ({ x: home.x, y: home.y, stop, name: addressOf(home, stop) });
    if (kind === "supplies") {
      const shop = Stations.list.reduce((a, b) => dist(b, base) < dist(a, base) ? b : a);
      return { place: { x: shop.x, y: shop.y, stop: shop.stop, name: shop.name || "the gas station" }, dest: home() };
    }
    if (!site) return null;
    return kind === "medicine" ? { place: site, dest: home() } : { place: asPlace(home()), dest: { home: site, stop: site.stop, name: site.name, emoji: site.emoji } };
  },
  create(kind) {
    const fit = drones.filter(this.able);
    if (!fit.length) return null;
    const kinds = kind ? [kind] : ice.cold && Math.random() < 0.6 ? ["supplies"] : ["medicine", "samples", "parcel"].sort(() => Math.random() - 0.5);
    for (const k of kinds) {
      const d = fit[Math.floor(Math.random() * fit.length)], trip = this.trip(k, d.home);
      if (!trip) continue;
      const { place, dest } = trip, metres = dist(place, dest.home);
      if (dist(d.home, place) + metres + dist(dest.home, d.home) > d.rules.runs * d.metresPerRun * 0.9) continue;      // too far for a full battery
      const { flat, perMile, most, vary } = PACKAGE_FEE, fee = Math.round(Math.min(most, (flat + perMile * metres / 1609.34) * (1 - vary + 2 * vary * Math.random())));
      const order = { place, to: null, dest, dish: { ...PACKAGES[k], fee }, wait: newWait(place, dest), left: PACKAGE_PATIENCE };
      this.add(order);
      news.add(`${order.dish.emoji} Special package for a v${PACKAGE_VERSION} or newer drone: ${order.dish.name.toLowerCase()} from ${place.name} to ${this.goesTo(order)}, $${fee}.`, order.marker);
      return order;
    }
    return null;
  },
  siteName: ({ name }) => name.replace(/^the (.)/, (_, c) => `The ${c}`),
  goesTo: ({ dest }) => dest.name || addressOf(dest.home, dest.stop),
  add(order) {
    order.left = Math.max(order.left || 0, PACKAGE_PATIENCE);
    const { x, y } = order.place;
    order.marker = map.addMarker({ pos: { x, y }, emoji: order.dish.emoji, ...PACKAGE_BADGE, size: 24, zoomRange: [16, 46], z: 3, info: () => this.info(order) });
    this.waiting.push(order);
  },
  remove(order) {
    map.removeMarker(order.marker);
    this.waiting.splice(this.waiting.indexOf(order), 1);
    return order;
  },
  /* Without counting on a full battery being enough for anything */
  reaches: (d, order) => d.fuelFor([order.place, order.dest.home], 1),
  /* For a drone that has nothing to do: a package it can take right away, or null. If the battery is too low for any, it charges for one that no other is getting ready for. */
  takeFor(d) {
    const mine = this.waiting.includes(d.chargedFor) ? d.chargedFor : null;
    d.chargedFor = null;
    if (!this.able(d) || !this.waiting.length) return null;
    let best = mine && this.reaches(d, mine) ? mine : null;
    if (!best) for (const o of this.waiting) if (!this.beingPrepared(o) && this.reaches(d, o) && (!best || dist(o.place, d.pos) < dist(best.place, d.pos))) best = o;
    return best && this.remove(best);
  },
  beingPrepared(order) { return drones.some(d => d.chargedFor === order); },
  /* Off to charge all the way, for this one */
  prepare(d, order) {
    d.chargedFor = order;
    d.fullCharge = true;
    order.left = Math.max(order.left, PACKAGE_PATIENCE);
    d.unpark();
    d.goHome();
  },
  prepareFor(d) {
    if (!this.able(d) || maintenance.isDown(d.home)) return false;
    const order = this.waiting.find(o => !this.beingPrepared(o));
    if (!order || d.runs >= d.rules.runs * 0.95) return false;
    this.prepare(d, order);
    return true;
  },
  update(dt) {
    if (settings.packages.on && drones.some(this.able)) {
      this.due -= dt * 24 / day.seconds;
      if (this.due <= 0) this.due = this.create() ? -Math.log(1 - Math.random()) * (ice.cold ? SUPPLY_HOURS : PACKAGE_HOURS) : 0.25;
      if (donations.hospitalLeft && (this.thanksDue -= dt * 24 / day.seconds) <= 0) this.thanksDue = this.create(Math.random() < 0.5 ? "medicine" : "samples") ? -Math.log(1 - Math.random()) * THANKS_HOURS : 0.25;
    }
    for (const o of [...this.waiting]) {
      if ((o.left -= dt) > 0) continue;
      this.remove(o);
      news.add(`${o.dish.emoji} No drone was free, so the ${o.dish.name.toLowerCase()} went with someone else.`);
    }
    for (const d of drones) if (d.chargedFor && !this.waiting.includes(d.chargedFor)) { d.chargedFor = null; d.fullCharge = false; }
    if ((this.sinceDispatch = (this.sinceDispatch || 0) + dt) < 0.5) return;
    this.sinceDispatch = 0;
    for (const o of [...this.waiting]) {
      if (this.beingPrepared(o)) continue;
      const free = drones.filter(d => d.available && this.able(d)).sort((a, b) => dist(a.pos, o.place) - dist(b.pos, o.place)), ready = free.find(d => this.reaches(d, o));
      if (ready) ready.nextPickup(this.remove(o));
      else {
        const d = free.find(d => !maintenance.isDown(d.home));
        if (d) this.prepare(d, o);
      }
    }
  },

  info(o) {
    const d = drones.find(d => d.chargedFor === o);
    return { title: `${o.dish.emoji} ${o.dish.name}`, status: d ? `${droneName(d.number)} is charging up for it` : `Needs a v${PACKAGE_VERSION} or newer drone`,
      rows: [["Pick up at", o.place.name], ["Goes to", this.goesTo(o)], ["Distance", `${(dist(o.place, o.dest.home) / 1609.34).toFixed(1)} mi`], ["Fee", `$${o.dish.fee}`], ["Waits for", minutes(Math.max(0, o.left))]] };
  },
  /* The hospital or airport a package is on its way to */
  siteInfo(d, { name, emoji }) {
    return { title: `${emoji} ${name.replace(/^the (.)/, (_, c) => c.toUpperCase())}`, status: `${d.dish.emoji} ${d.dish.name} on the way`, rows: [["Coming with", whoText(d)], ["Fee", `$${d.dish.fee}`], ["Arriving", etaText(d, d.order.stop)]] };
  }
};
