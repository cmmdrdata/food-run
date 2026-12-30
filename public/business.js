/* Restaurants and gas stations the player opens: any chain found on this map, placed anywhere a car can reach. */

const ORDER_PROFIT = 6;                              // for each order delivered from the player's own restaurant, on top of the delivery
const WALK_IN = { restaurant: 150, station: 200 };     // dollars a day on the clock from its own customers
const CROWDED_METERS = 1609.34;                      // the player's own businesses of the same kind this close share their customers
const CHOICES = 24;                                  // most names to offer
const MADE_UP = {                                    // for a map with no real ones
  restaurant: [["Harbor Burgers", ["burger", "fries"]], ["Captain's Catch", ["shrimp", "fries"]], ["Lakeside Pizza", ["pizza", "pasta"]], ["Taco Landing", ["taco", "burrito"]]],
  station: [["Lakeside Gas"], ["Quick Stop"]]
};

const businesses = {
  list: [], choice: null, sinceSaved: 0,

  /* Names on this map, the ones with the most branches first: [{ name, foods, branches }] */
  chains(kind) {
    const byName = new Map();
    for (const p of (kind === "station" ? Stations : Restaurants).list) {
      if (!p.name || p.owned) continue;
      const key = p.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), c = byName.get(key) || { name: p.name, foods: p.foods, branches: 0 };
      c.branches++;
      byName.set(key, c);
    }
    const all = [...byName.values()].sort((a, b) => b.branches - a.branches || a.name.localeCompare(b.name));
    const chains = all.filter(c => c.branches > 1);
    const found = (chains.length >= 6 ? chains : all).slice(0, CHOICES);
    return found.length ? found : MADE_UP[kind].map(([name, foods]) => ({ name, foods, branches: 0 }));
  },

  add(kind, name, foods, pos, saved = {}) {
    const lot = claimLot(map, pos, kind === "station" ? drawStation : drawRestaurant, kind === "station" ? stationInfo : restaurantInfo);
    const list = (kind === "station" ? Stations : Restaurants).list;
    Object.assign(lot, { kind, name, foods, address: "", id: list.length, scale: 1, owned: true, earned: saved.earned || 0, till: 0 });
    list.push(lot);
    this.list.push(lot);
    return lot;
  },
  perDay(b) {
    const sharing = this.list.filter(o => o.kind === b.kind && dist(o, b) < CROWDED_METERS).length;
    return WALK_IN[b.kind] / sharing;
  },
  take(b, amount) { cash += amount; gross += amount; b.earned += amount; },
  /* Customers come at the same times of day as orders do */
  update(dt) {
    if (!this.list.length) return;
    const share = day.demandAt(day.hour, false) / AVERAGE_DEMAND * dt / day.seconds;
    for (const b of this.list) {
      b.till += this.perDay(b) * share;
      const whole = Math.floor(b.till);
      if (whole) { b.till -= whole; this.take(b, whole); }
    }
    if ((this.sinceSaved += dt) > 30) { this.sinceSaved = 0; save(); }
  },
  sold(place) { if (place && place.owned) this.take(place, ORDER_PROFIT); },
  ownStationAt(pos) { return this.list.some(b => b.kind === "station" && dist(b, pos) < 20); },
  rows(b) { return b.owned ? [["Owner", "You"], ["Earned so far", `$${commas(b.earned)}`], ["From its customers", `About $${Math.round(this.perDay(b))} a day`]] : []; },

  toSave() { return this.list.map(b => ({ kind: b.kind, name: b.name, foods: b.foods, earned: b.earned, ...World.toLatLng(b) })); },
  restore(saved) {
    if (!Array.isArray(saved)) return;
    for (const s of saved) if (s && WALK_IN[s.kind]) this.add(s.kind, s.name, s.kind === "restaurant" ? (s.foods || []).filter(f => DISHES[f]) : undefined, World.fromLatLng(s), s);
  },

  // --- Buying ---
  show(on) {
    if (on) { showSettings(false); showReport(false); this.offer("restaurant"); this.offer("station"); }
    $("businesses").hidden = !on;
  },
  offer(kind) {
    $(`business-${kind}s`).replaceChildren(...this.chains(kind).map(c => {
      const b = document.createElement("button"), n = document.createElement("small");
      b.textContent = `${kind === "station" ? "⛽" : DISHES[(c.foods || [])[0]] ? DISHES[c.foods[0]].emoji : "🍴"} ${c.name} `;
      n.textContent = c.branches ? `×${c.branches}` : "";
      b.title = c.branches ? `${c.branches} already in this area` : "";
      b.append(n);
      b.onclick = () => {
        this.choice = { kind, ...c };
        this.show(false);
        startPlacing("business", `📍 Click the map where you want your new ${c.name} ($${commas(COST.business)}). Yours are green, others orange. Esc to cancel.`);
      };
      return b;
    }));
  },
  placeAt(pos) {
    const { kind, name, foods } = this.choice;
    if (onIsland(pos)) { setText("controls-text", `🏝️ Cars can't get to ${ISLAND.name}. Pick a spot on the mainland.`); return; }
    placing = null;
    if (cash < COST.business) { setText("controls-text", "💸 Not enough cash for that any more."); return; }
    cash -= COST.business;
    const lot = this.add(kind, name, foods, pos);
    setText("controls-text", HINT);
    news.add(`🎉 Your ${name} is open on ${streetOf(lot)}!`, null);
    save();
  },
  draw() {
    setText("business-count", this.list.length);
    setText("business-income", this.list.length ? `(about $${commas(Math.round(this.list.reduce((sum, b) => sum + this.perDay(b), 0)))} a day)` : "");
  },
  listen() {
    $("btn-business").onclick = () => this.show($("businesses").hidden);
    $("business-close").onclick = () => this.show(false);
  }
};
const AVERAGE_DEMAND = Array.from({ length: 24 }, (_, h) => day.demandAt(h, false)).reduce((a, b) => a + b) / 24;
