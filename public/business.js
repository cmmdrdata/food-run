/* Restaurants, gas stations and car washes the player opens: any chain found on this map, placed anywhere a car can reach. */

const ORDER_PROFIT = 6;                              // for each order delivered from the player's own restaurant, on top of the delivery
const WALK_IN = { restaurant: 150, station: 200, wash: 200 };     // dollars a day on the clock from its own customers
const BUY_PRICE = [10000, 20000];                    // for a restaurant that is already open: each has its own price in this range
const BUY_WALK_IN = [250, 700];                      // and what it takes a day: from the least popular to the most
const STATION_PRICE = [10000, 25000], STATION_WALK_IN = [250, 625];      // for a gas station that is already there: from the worst location to the best
const WASH_COST = [10000, 25000], WASH_WALK_IN = [200, 600];              // the same for a car wash
const LOCATIONS = ["Quiet", "Fair", "Good", "Great", "Prime"];
const NEW_PRICE_INCOME = 3;                          // those bought at these prices take this many times as much; ones from when they were cheaper don't
const OLD_PRICE = 1000;                              // what opening one cost in saves that don't say
const CROWDED_METERS = 1609.34;                      // the player's own businesses of the same kind this close share their customers
const CHOICES = 24;                                  // most names to offer
const MADE_UP = {                                    // for a map with no real ones
  restaurant: [["Harbor Burgers", ["burger", "fries"]], ["Captain's Catch", ["shrimp", "fries"]], ["Lakeside Pizza", ["pizza", "pasta"]], ["Taco Landing", ["taco", "burrito"]]],
  station: [["Lakeside Gas"], ["Quick Stop"]], wash: [["Bubbles Car Wash"]]
};
const TRADES = {                                     // what differs between the kinds. price and walkIn: for one that is already there
  restaurant: { list: () => Restaurants.list, icon: "🍴", price: BUY_PRICE, walkIn: BUY_WALK_IN, mine: "My Restaurant" },
  station: { list: () => Stations.list, icon: "⛽", price: STATION_PRICE, walkIn: STATION_WALK_IN, mine: "My Gas Station" },
  wash: { list: () => CarWashes.list, icon: "🧽", price: WASH_COST, walkIn: WASH_WALK_IN, mine: "My Car Wash" }
};

/* Food from better restaurants earns more: this many times the usual, for 1 to 5 stars */
const STAR_PAY = [0.7, 0.85, 1, 1.25, 1.5];
const starPay = place => place && Restaurants.list.includes(place) ? STAR_PAY[Popularity.count(place) - 1] : 1;

/* Chefs. Now and then one quits a restaurant with 4 or 5 stars, which drops it to 2 or 3. A new chef might bring the stars back. */
const CHEF_STAYS_DAYS = 8;                           // on average, on the game clock
const CHEF_SHARE = 0.01, CHEF_LUCK = 0.3;            // what a chef the player hired takes of the restaurant's income for each star it has, and the chance of 4 or 5 stars
const CHEF_TRIAL_HOURS = 12;                         // how long a new chef gets before being fired
const CHEF_CHECK_SECONDS = 5;
const chefs = {
  since: 0,
  /* Always the same number from 0 to 1 for a place, so the chefs who came with the map are too */
  roll(r, n) { return Math.abs(Math.sin(Math.round(r.x) * 12.9898 + Math.round(r.y) * 78.233 + n * 37.719) * 43758.5453) % 1; },
  /* Who the chef is and when they started, for one that nobody has written down yet. Most came with the map and have been there for days;
     at a restaurant the player opened it was some time since the game began. */
  meet(r) {
    if (r.chefGone) return;
    if (!r.chefName) r.chefName = `${FIRST_NAMES[Math.floor(this.roll(r, 1) * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(this.roll(r, 2) * LAST_NAMES.length)]}`;
    if (!Number.isFinite(r.chefSince)) r.chefSince = r.owned && !r.bought ? day.elapsed * this.roll(r, 3) : -24 * (3 + 27 * this.roll(r, 3));
  },
  name(r) { this.meet(r); return r.chefName; },
  newName: () => newDriverName([...takenNames(), ...businesses.list.map(b => b.chefName), ...(poach.regional || []).map(c => c.name)]),
  /* How long the chef has worked there */
  tenure(r) {
    this.meet(r);
    const hours = Math.max(0, Math.floor(day.elapsed - r.chefSince)), days = Math.floor(hours / 24), n = days || hours;
    return n ? `${commas(n)} ${days ? "day" : "hour"}${n === 1 ? "" : "s"}` : "Under an hour";
  },
  pay: r => r.chefShare > 0 ? `takes ${Math.round(chefs.share(r) * 100)}%` : "no cut",
  setStars(r, least, most) { r.popularity = (randInt(least, most) - 1 + 0.1 + 0.8 * Math.random()) / 5; r.chefChanged = true; },
  update(dt) {
    if ((this.since += dt) < CHEF_CHECK_SECONDS) return;
    const days = this.since / day.seconds;
    this.since = 0;
    for (const r of Restaurants.list) {
      if (Popularity.count(r) >= 4) { if (Math.random() < days / CHEF_STAYS_DAYS) this.quit(r); }
      else if (r.chefGone && !r.owned && Math.random() < days) {     // the game's restaurants try a new one about once a day
        if (Math.random() < CHEF_LUCK) { this.setStars(r, 4, 5); Object.assign(r, { chefGone: false, chefName: this.newName(), chefSince: day.elapsed }); }
      }
    }
  },
  leave(r) {
    this.setStars(r, 2, 3);
    Object.assign(r, { chefGone: true, chefShare: 0, chefSince: null, chefName: null });
  },
  quit(r) {
    const before = Popularity.count(r), who = this.name(r), stayed = this.tenure(r).toLowerCase();
    this.leave(r);
    if (!r.owned) return;
    news.add(`👨‍🍳 ${who} quit as chef at ${r.name} after ${stayed}! It dropped from ${before} to ${Popularity.count(r)} stars. ${manager.hired ? `${manager.hired.name} is looking for a new one.` : "Click here to hire a new one."}`, r);
    save();
  },
  /* The warning at the right stays until it is closed, or every restaurant has a chef again. A manager sees to it without one. */
  warnings() {
    const mine = businesses.list.filter(b => b.kind === "restaurant");
    for (const b of mine) if (!b.chefGone) b.hush = null;
    return manager.hired ? [] : mine.filter(b => b.chefGone && !b.hush);
  },
  drawWarning() {
    const list = this.warnings(), n = list.length;
    $("no-chef").hidden = !n;
    if (!n) return;
    setText("no-chef-text", `👨‍🍳 ${n === 1 ? "A restaurant of yours has" : `${n} of your restaurants have`} no chef`);
    fillRows("no-chef-rows", list.map(b => [`${b.name}, ${streetOf(b)}`, `down to ${Popularity.count(b)}★`]));
  },
  listen() {
    $("no-chef-find").onclick = () => { poach.target = this.warnings()[0] || null; showReport(true); staff.show("restaurants"); };
    $("no-chef-close").onclick = () => { for (const b of this.warnings()) b.hush = "no chef"; this.drawWarning(); save(); };
  },
  /* Hours until the new chef can be fired */
  trial: r => r.chefShare > 0 && Number.isFinite(r.chefSince) ? Math.max(0, r.chefSince + CHEF_TRIAL_HOURS - day.elapsed) : 0,
  canReplace(r) { return r.owned && r.kind === "restaurant" && (r.chefGone || Popularity.count(r) <= 3); },
  /* The part of the income that goes to the chef. The one who came with the restaurant takes none. `chefShare` is over 0 for one the player hired. */
  share: r => r.chefShare > 0 ? CHEF_SHARE * Popularity.count(r) : 0,
  /* What the button on the card says */
  offer(r) {
    const wait = r.chefGone ? 0 : this.trial(r), share = `${CHEF_SHARE * 100}% of income per star`;
    if (wait) return { text: `New chef on trial, ${Math.ceil(wait)}h left`, off: true };
    if (r.chefGone) return { text: `Hire a chef: ${share}` };
    return businesses.asked(r) ? { text: `Click again: takes ${share}`, sure: true } : { text: `Fire the chef: ${CHEF_LUCK * 100}% chance of 4–5 stars` };
  },
  /* Hire one, firing the chef who is there now after a second click */
  replace(r) {
    if (!this.canReplace(r) || this.offer(r).off) return;
    if (!r.chefGone && !businesses.asked(r)) { businesses.buying = { place: r, until: performance.now() + 5000 }; return; }
    businesses.buying = null;
    const old = r.chefGone ? null : this.name(r);
    Object.assign(r, { chefGone: false, chefShare: CHEF_SHARE, chefSince: day.elapsed, chefName: this.newName() });
    const start = old ? `${old} was fired. ${r.chefName}, the new chef at ${r.name},` : `${r.chefName}, the new chef at ${r.name},`;
    if (Math.random() < CHEF_LUCK) {
      this.setStars(r, 4, 5);
      news.add(`🎉 ${start} is a hit: ${Popularity.count(r)} stars!`, r);
    } else news.add(`😕 ${start} is nothing special. Still ${Popularity.count(r)} star${Popularity.count(r) === 1 ? "" : "s"}.`, r);
    save();
  },
  rows: r => r.chefGone ? [["Chef", "None: the last one quit"]] : [["Chef", chefs.name(r)], ["Time there", chefs.tenure(r)],
    ...(r.owned ? [["Chef's cut", r.chefShare > 0 ? `${Math.round(chefs.share(r) * 100)}% of its income` : "None"]] : [])],
  /* The game's restaurants that have changed; the player's are saved with the businesses */
  toSave: () => Restaurants.list.flatMap((r, i) => r.chefChanged && !r.owned && !r.opened ? [[i, +r.popularity.toFixed(3), r.chefGone ? 1 : 0, r.chefName || null, r.chefSince ?? null]] : []),
  restore(saved) {
    if (!Array.isArray(saved)) return;
    for (const [i, popularity, gone, name, since] of saved) {
      const r = Restaurants.list[i];
      if (r && popularity >= 0 && popularity <= 1) Object.assign(r, { popularity, chefGone: !!gone, chefChanged: true, chefName: name ? String(name) : null, chefSince: Number.isFinite(since) ? since : null });
    }
  }
};
const chefInfo = b => ({ chefGone: !!b.chefGone, chefShare: +b.chefShare || 0, chefSince: Number.isFinite(b.chefSince) ? b.chefSince : null, chefName: b.chefName ? String(b.chefName) : null });

const GROWTH = 0.03, GROWTH_MINUTES = 10;              // businesses gain value: this share every so many minutes of play at normal speed

const BUY_YES = 0.5, BUY_ASK_HOURS = 3;               // the chance that the owner of a business sells, and hours on the clock before asking again
const SELL_SHARE = [0.7, 0.8];                        // of its value, for a car wash the player sells
const businessKind = b => b.kind || (Stations.list.includes(b) ? "station" : "restaurant");

/* How good the location of a gas station or car wash is, from 0 to 1: its place among those that came with the map, going by the homes within a
   mile (70%) and how fast its street is (30%) */
const locationOf = station => {
  if (station.location === undefined) {
    const all = TRADES[businessKind(station)].list().filter(s => !s.owned || s.bought), speed = s => Roads.segs[s.stop.seg] ? Roads.segs[s.stop.seg].mps : 0;
    const most = f => Math.max(1e-9, ...all.map(f)), homes = most(Popularity.homesNear), fastest = most(speed);
    const score = s => 0.7 * Popularity.homesNear(s) / homes + 0.3 * speed(s) / fastest;
    const scored = all.map(s => [s, score(s)]).sort((a, b) => a[1] - b[1]);
    scored.forEach(([s], i) => { s.location = scored.length > 1 ? i / (scored.length - 1) : 0.5; });
  }
  return station.location;
};

const businesses = {
  list: [], choice: null, sinceSaved: 0,

  /* Names on this map, the ones with the most branches first: [{ name, foods, branches }] */
  chains(kind) {
    const byName = new Map();
    for (const p of TRADES[kind].list()) {
      if (!p.name || p.owned || p.nameless) continue;       // nameless: the map had no name for it
      const key = p.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), c = byName.get(key) || { name: p.name, foods: p.foods, branches: 0 };
      c.branches++;
      byName.set(key, c);
    }
    const all = [...byName.values()].sort((a, b) => b.branches - a.branches || a.name.localeCompare(b.name));
    const chains = all.filter(c => c.branches > 1);
    const found = (chains.length >= 6 ? chains : all).slice(0, CHOICES);
    return found.length ? found : MADE_UP[kind].map(([name, foods]) => ({ name, foods, branches: 0 }));
  },

  /* The level when the player got it. Older saves don't say: count from now. */
  levelOf(saved) { return saved.level > 0 ? saved.level : this.level; },
  add(kind, name, foods, pos, saved = {}) {
    if (kind === "wash") {
      const lot = Object.assign(CarWashes.build(pos, name), { owned: true, earned: saved.earned || 0, till: 0, level: this.levelOf(saved), paid: saved.paid ?? COST.business });
      this.list.push(lot);
      return lot;
    }
    const lot = this.build(kind, name, foods, pos, saved);
    Object.assign(lot, { owned: true, earned: saved.earned || 0, till: 0, level: this.levelOf(saved), paid: saved.paid ?? COST.business });
    this.list.push(lot);
    return lot;
  },
  /* A new restaurant or gas station, nobody's yet */
  build(kind, name, foods, pos, saved) {
    const lot = claimLot(map, pos, kind === "station" ? drawStation : drawRestaurant, kind === "station" ? stationInfo : restaurantInfo);
    const list = (kind === "station" ? Stations : Restaurants).list;
    Object.assign(lot, { kind, name, foods, address: "", id: list.length, scale: 1, opened: true, popularity: saved.popularity, ...chefInfo(saved) });
    list.push(lot);
    return lot;
  },
  /* How many of the player's are within a mile, counting itself once it is theirs */
  close(b) { return this.list.filter(o => o.kind === businessKind(b) && dist(o, b) < CROWDED_METERS).length; },
  perDay(b) {
    if (b.kind === "wash" && CarWashes.closed(b) || b.outUntil) return 0;
    const sharing = this.close(b);
    return (b.bought ? this.walkIn(b) : WALK_IN[b.kind] * starPay(b) * this.incomeOf(b)) * attendants.draws(b) * faults.income(b) / sharing;
  },
  between: ([least, most], b) => least + (most - least) * (businessKind(b) === "restaurant" ? Popularity.of(b) : locationOf(b)),
  /* What opening one at `p` (which has its `stop`) would add to the player's income a day. `draw` settles ties: more customers around. */
  forecast({ kind, name }, p) {
    const near = this.list.filter(o => o.kind === kind && dist(o, p) < CROWDED_METERS), place = { ...p, name };
    const stars = kind === "restaurant" ? Popularity.count(place) : 0;
    const own = WALK_IN[kind] * NEW_PRICE_INCOME * (stars ? STAR_PAY[stars - 1] : 1) / (near.length + 1);
    const lost = near.reduce((sum, o) => sum + this.perDay(o) * (1 - chefs.share(o) - attendants.share(o)) / (this.close(o) + 1), 0);
    return { stars, gain: (own - lost) * (kind === "wash" ? 1 - CarWashes.costShare : 1), draw: stars ? Popularity.of(place) : Popularity.homesNear(place) };
  },
  incomeOf: b => b.owned && b.paid < BUY_PRICE[0] ? 1 : NEW_PRICE_INCOME,
  walkIn(b) { return this.between(TRADES[businessKind(b)].walkIn, b) * this.incomeOf(b); },
  level: 1,                                               // how far values and prices have risen since the game began
  /* What the game wants for one of its businesses, and more the longer the game has been going. Gas stations and car washes go by location; a restaurant's
     is picked at random but always the same for that one. */
  priceOf(b) {
    if (businessKind(b) !== "restaurant") return Math.round(this.between(TRADES[businessKind(b)].price, b) * this.level / 50) * 50;
    const roll = Math.abs(Math.sin(Math.round(b.x) * 12.9898 + Math.round(b.y) * 78.233) * 43758.5453) % 1;
    return Math.round((BUY_PRICE[0] + (BUY_PRICE[1] - BUY_PRICE[0]) * roll) * this.level / 50) * 50;
  },
  /* What one of the player's is worth now: what it cost, growing for as long as they have had it */
  worth(b) {
    return b.paid * this.level / b.level;
  },
  /* Make a restaurant, gas station or car wash on the map the player's */
  own(place, name, saved = {}) {
    if (saved.popularity >= 0) Object.assign(place, { popularity: saved.popularity, ...chefInfo(saved) });
    const kind = businessKind(place);
    if (kind === "restaurant") Popularity.of(place); else locationOf(place);        // while it has its first name
    if (kind !== "wash" && !place.opened) place.mapName = place.name;
    Object.assign(place, { kind, name: name || place.name || TRADES[kind].mine, owned: true, bought: true, earned: saved.earned || 0, till: 0, level: this.levelOf(saved) });
    place.paid = Number.isFinite(saved.paid) ? saved.paid : this.priceOf(place);
    this.list.push(place);
    map.drawn = null;                                       // redraw it in the player's colour
  },
  /* Hours until an owner who said no can be asked again */
  refused: b => Number.isFinite(b.refusedAt) ? Math.max(0, b.refusedAt + BUY_ASK_HOURS - day.elapsed) : 0,
  /* What the button says until then */
  refusedText(b) { const h = Math.ceil(this.refused(b)); return h > BUY_ASK_HOURS ? `New owner: ask in ${Math.ceil(h / 24)} day${h > 24 ? "s" : ""}` : `Said no: ask in ${h}h`; },
  /* Restaurants and gas stations the player opened and then sold, which the map doesn't have */
  openedToSave() {
    return [...Restaurants.list, ...Stations.list].filter(b => b.opened && (!b.owned || b.bought))
      .map(b => ({ kind: b.kind, name: b.name, foods: b.foods, popularity: b.popularity, ...chefInfo(b), ...World.toLatLng(b) }));
  },
  restoreOpened(saved) {
    if (!Array.isArray(saved)) return;
    for (const s of saved) if (s && ["restaurant", "station"].includes(s.kind)) {
      this.build(s.kind, String(s.name), s.kind === "restaurant" ? (s.foods || []).filter(f => DISHES[f]) : undefined, World.fromLatLng(s), s);
    }
  },
  refusalsToSave() {
    return Object.keys(TRADES).flatMap(kind => TRADES[kind].list().filter(b => !b.owned && this.refused(b)).map(b => ({ kind, at: b.refusedAt, ...World.toLatLng(b) })));
  },
  restoreRefusals(saved) {
    if (!Array.isArray(saved)) return;
    for (const s of saved) {
      if (!s || !TRADES[s.kind] || !Number.isFinite(s.at)) continue;
      const pos = World.fromLatLng(s), b = TRADES[s.kind].list().find(b => !b.owned && dist(b, pos) < 5);
      if (b) b.refusedAt = s.at;
    }
  },
  /* Takes a second click, as it is a lot of money */
  asked(place) { return !!this.buying && this.buying.place === place && performance.now() < this.buying.until; },
  buy(place) {
    const price = this.priceOf(place);
    if (place.owned || cash < price || this.refused(place)) return;
    if (!this.asked(place)) { this.buying = { place, until: performance.now() + 5000 }; return; }
    this.buying = null;
    if (Math.random() >= BUY_YES) {
      place.refusedAt = day.elapsed;
      news.add(`🙅 The owner of ${place.name} on ${streetOf(place)} turned down your $${commas(price)}. You can ask again in ${BUY_ASK_HOURS} hours.`, place);
      save();
      return;
    }
    cash -= price;
    this.own(place, null, { paid: price });
    if (place.kind === "wash") Object.assign(place, { book: newBook(), customers: 0, taxis: 0 });      // what it did before is not the player's
    news.add(`🎉 You bought ${place.name} for $${commas(price)}!`, place);
    save();
  },
  /* What somebody would pay for one of the player's car washes: part of its value, with another offer each day */
  sellPrice(b) {
    const roll = Math.abs(Math.sin(Math.round(b.x) * 12.9898 + Math.round(b.y) * 78.233 + Math.floor(day.elapsed / 24) * 37.719) * 43758.5453) % 1;
    return Math.round(this.worth(b) * (SELL_SHARE[0] + (SELL_SHARE[1] - SELL_SHARE[0]) * roll));
  },
  askedToSell(b) { return !!this.selling && this.selling.place === b && performance.now() < this.selling.until; },
  /* After a second click, for the price on the button at the first. It stays open as a competitor. */
  sell(b) {
    if (!b.owned || b.kind !== "wash") return;
    if (!this.askedToSell(b)) { this.selling = { place: b, price: this.sellPrice(b), until: performance.now() + 5000 }; return; }
    const { price } = this.selling;
    this.selling = null;
    this.release(b, price);
  },
  /* Hand one of the player's to a competitor, who keeps it open */
  release(b, price) {
    const { kind } = b;
    cash += price;                                        // like buying one, not part of the profit
    this.list.splice(this.list.indexOf(b), 1);
    news.add(`🤝 You sold ${b.name} on ${streetOf(b)} for $${commas(price)}.`, b);
    Object.assign(b, { owned: false, bought: false, refusedAt: null, earned: 0, till: 0, paid: undefined, level: undefined, managerOwed: 0, chefOwed: 0, chefShare: 0, hush: null, attendant: null, attendantQuit: null, attendantOwed: 0, noHelpSince: null });
    faults.clear(b);
    if (b.solar) { map.removeMarker(b.solar.sign); b.solar = null; }
    if (kind === "restaurant") b.chefChanged = true;       // so that its stars and chef are saved
    if (b.mapName !== undefined) b.name = b.mapName;       // back to what the map calls it
    if (kind === "wash") Object.assign(b, { gallons: 0, kwh: 0, owed: 0, book: newBook(), customers: 0, taxis: 0, supplies: { soap: 1, wax: 1, brushes: 1 }, outAt: null });
    map.drawn = null;
    if (washManager.hired && !washManager.mine().length) {
      news.add(`👋 ${washManager.hired.name} left, as you have no car washes to manage.`);
      washManager.hired = null;
    }
    if (stationManager.hired && !stationManager.mine().length) {
      news.add(`👋 ${stationManager.hired.name} left, as you have no gas stations to manage.`);
      stationManager.hired = null;
    }
    save();
  },
  sellText(b) { return this.askedToSell(b) ? "Click again" : `Sell ($${commas(this.sellPrice(b))})`; },
  rename(b, name) { b.name = name; map.drawn = null; save(); },
  /* What is left of its income after the chef or attendant and the manager, and what a car wash uses up */
  kept: b => 1 - chefs.share(b) - attendants.share(b) - bossOf(b).share(b) - (b.kind === "wash" ? CarWashes.costShare : 0),
  /* Income, less the chef's share and the manager's. Cents are carried over. */
  take(b, amount) {
    b.chefOwed = (b.chefOwed || 0) + amount * chefs.share(b);
    b.managerOwed = (b.managerOwed || 0) + amount * bossOf(b).share(b);
    b.attendantOwed = (b.attendantOwed || 0) + amount * attendants.share(b);
    const chef = Math.floor(b.chefOwed), boss = Math.floor(b.managerOwed), helper = Math.floor(b.attendantOwed), paid = chef + boss + helper;
    b.chefOwed -= chef;
    b.managerOwed -= boss;
    b.attendantOwed -= helper;
    if (helper) b.attendant.cost += helper;
    if (boss) bossOf(b).hired.cost += boss;
    if (bossOf(b).share(b)) bossOf(b).hired.work.income += amount;
    cash += amount - paid; gross += amount; expenses += paid; b.earned += amount - paid;
  },
  /* Customers come at the same times of day as orders do */
  update(dt) {
    chefs.update(dt);
    this.level *= (1 + GROWTH) ** (dt / 60 / GROWTH_MINUTES);
    if (!this.list.length) return;
    const share = day.demandAt(day.hour, false) / AVERAGE_DEMAND * dt / day.seconds;
    for (const b of this.list) {
      b.till += this.perDay(b) * share;
      const each = b.kind === "wash" ? WASH_PRICE.other : 1, whole = Math.floor(b.till / each) * each;      // a car wash is paid by the car
      if (whole) { b.till -= whole; this.take(b, whole); if (b.kind === "wash") CarWashes.washed(b, false, whole / each); }
    }
    if ((this.sinceSaved += dt) > 30) { this.sinceSaved = 0; save(); }
  },
  sold(place) { if (place && place.owned) this.take(place, Math.round(ORDER_PROFIT * starPay(place))); },
  ownStationAt(pos) { return this.list.some(b => b.kind === "station" && dist(b, pos) < 20); },
  rows(b) {
    const popular = Restaurants.list.includes(b) ? [["Popularity", Popularity.stars(b)], ["Its food earns", starPay(b) === 1 ? "The usual" : `${Math.round(Math.abs(starPay(b) - 1) * 100)}% ${starPay(b) > 1 ? "more" : "less"}`], ...chefs.rows(b), ["Homes within a mile", commas(Popularity.homesNear(b))]]
      : !b.owned || b.bought ? [["Location", LOCATIONS[Math.min(4, Math.floor(locationOf(b) * 5))]], ["Homes within a mile", commas(Popularity.homesNear(b))]] : [];
    if (!b.owned) return popular.length ? [...popular, ["Would earn you", `About $${commas(Math.round(this.walkIn(b) / (1 + this.close(b)) * (businessKind(b) === "wash" ? 1 - CarWashes.costShare : 1)))} a day`]] : [];
    return [["Owner", "You"], ...(b.fault ? [["🔧 Needs a repair", `${b.fault.what}: half its income`]] : []), ["Worth", `$${commas(Math.round(this.worth(b)))}`], ["Earned so far", `$${commas(b.earned)}`], ["From its customers", `About $${commas(Math.round(this.perDay(b) * this.kept(b)))} a day`], ...attendants.infoRows(b), ...popular];
  },

  toSave() { return this.list.map(b => (b.kind === "restaurant" && chefs.meet(b), { kind: b.kind, name: b.name, foods: b.foods, earned: b.earned, level: b.level, paid: b.paid, bought: b.bought, popularity: b.popularity, ...(b.kind === "restaurant" ? { ...chefInfo(b), hush: b.hush || undefined } : attendants.placeToSave(b)), ...World.toLatLng(b) })); },
  restore(saved) {
    if (!Array.isArray(saved)) return;
    for (const s of saved) {
      if (!s || !WALK_IN[s.kind]) continue;
      const pos = World.fromLatLng(s), there = s.bought && TRADES[s.kind].list().find(r => !r.owned && dist(r, pos) < 5);
      const b = there || this.add(s.kind, s.name, s.kind === "restaurant" ? (s.foods || []).filter(f => DISHES[f]) : undefined, pos, { paid: OLD_PRICE, ...s });
      if (there) this.own(there, s.name, s);
      if (s.kind === "restaurant" && s.hush) b.hush = s.hush;
      if (s.kind === "station") attendants.restorePlace(b, s);
    }
  },

  // --- Buying ---
  show(on) {
    if (on) { showSettings(false); showReport(false); showUpgrades(false); showWorth(false); this.offer("restaurant"); this.offer("station"); this.offer("wash"); }
    $("businesses").hidden = !on;
  },
  offer(kind) {
    $(`business-${kind}${kind === "wash" ? "es" : "s"}`).replaceChildren(...this.chains(kind).map(c => {
      const b = document.createElement("button"), n = document.createElement("small");
      b.textContent = `${kind !== "restaurant" ? TRADES[kind].icon : DISHES[(c.foods || [])[0]] ? DISHES[c.foods[0]].emoji : "🍴"} ${c.name} `;
      n.textContent = c.branches ? `×${c.branches}` : "";
      b.title = c.branches ? `${c.branches} already in this area` : "";
      b.append(n);
      b.onclick = () => {
        this.choice = { kind, ...c };
        this.show(false);
        startPlacing("business", `📍 Click the map where you want your new ${c.name} ($${commas(COST.business)}). The best spots are pink, yours are green, others orange. Esc to cancel.`);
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
    const lot = this.add(kind, name, foods, pos, { chefSince: day.elapsed, chefName: chefs.newName() });
    setText("controls-text", HINT);
    news.add(`🎉 Your ${name} is open on ${streetOf(lot)}!`, null);
    save();
  },
  draw() {
    setText("business-count", this.list.length);
    setText("business-income", this.list.length ? `(about $${commas(Math.round(this.list.reduce((sum, b) => sum + this.perDay(b) * this.kept(b), 0)))} a day)` : "");
    CarWashes.drawNeed();
    chefs.drawWarning();
    managers.drawWarning();
    attendants.drawWarning();
    const need = this.list.filter(b => b.chefGone).length;
    $("btn-chef").hidden = !need;
    setText("btn-chef", `👨‍🍳 ${need} need${need === 1 ? "s" : ""} a chef`);
  },
  listen() {
    $("btn-business").onclick = () => this.show($("businesses").hidden);
    $("business-close").onclick = () => this.show(false);
  }
};
const AVERAGE_DEMAND = Array.from({ length: 24 }, (_, h) => day.demandAt(h, false)).reduce((a, b) => a + b) / 24;
