/* Automated car washes. Taxis that carry passengers have to go to one now and then: once a day, and right after a messy passenger.
   Drivers with messy habits need them more often: see QUIRKS. Any taxi that crashes with food on board needs one too, once it is repaired.
   A map comes with a few made-up ones on its busier roads, which are for sale; the player can also open new ones: see business. */

const WASH_PRICE = { own: 2, other: 10 };            // dollars for a taxi. Paying customers at the player's pay `other` too.
const WASH_VARY = 0.2;                               // a wash takes the time in the settings, up to this share more or less
const WASH_EVERY_HOURS = 24;                         // on the game clock, for a taxi that has had passengers since the last one
const WASH_OWN_METERS = 800;                         // how much further a taxi goes to use one of the player's
const WASH_STATIONS = 5, WASH_COUNT = [3, 10];       // one for so many gas stations, but at least and at most
const WASH_NAMES = ["Bubbles Car Wash", "Sparkle Car Wash", "Splash Car Wash", "Suds Car Wash", "Shiny Car Wash", "Rainbow Car Wash", "Squeaky Clean Car Wash", "Soapy's Car Wash", "Mirror Finish Car Wash", "Foam & Go Car Wash"];
const WASH_WORDS = { daily: "Daily wash", extra: "Extra wash", messy: "Messy passenger wash", spill: "Food spill wash" };

/* What a wash uses up. washes: how many cars a full stock is enough for; price: of a full stock. The player has to refill their own. */
const SUPPLIES = {
  soap: { name: "Soap", icon: "🧴", washes: 400, price: 200 },
  wax: { name: "Wax", icon: "✨", washes: 600, price: 180 },
  brushes: { name: "Brushes", icon: "🧹", washes: 2000, price: 400 }
};
/* What each car takes. Power costs the same as for the fleet. */
const WASH_USE = { gallons: 40, kwh: 1 }, WATER_PRICE = 0.01;         // dollars a gallon, sewer included
const washBill = (gallons, kwh) => gallons * WATER_PRICE + kwh * ENERGY.charge / KWH;
/* 100% only when it is really full, and 0% only when it has run out */
const supplyPercent = level => level > 0 ? Math.max(1, Math.floor(level * 100 + 1e-6)) : 0;
const SUPPLY_LOW = 0.2;                              // time to warn the player
const newBook = () => Array.from({ length: 24 }, () => [0, 0, 0, 0, 0, 0]);       // for each hour: the player's taxis, customers, dollars taken in, dollars spent on supplies, gallons, kWh

const CarWashes = {
  list: [], hour: null, since: null,                 // since: when counting began, in hours on the game clock
  build(pos, name) {
    const lot = claimLot(map, pos, drawCarWash, washInfo);
    Object.assign(lot, { kind: "wash", name, address: "", id: this.list.length, scale: 1, supplies: { soap: 1, wax: 1, brushes: 1 }, book: newBook(), customers: 0, taxis: 0, gallons: 0, kwh: 0, owed: 0 });
    this.list.push(lot);
    map.addMarker({ pos: { x: lot.x + 14, y: lot.y + 11 }, shop: lot, paint: paintShopCount, fill: "#0891b2", size: 14, zoomRange: [16, 56], z: 3 });
    return lot;
  },
  /* The ones that come with the map. Kept in the saved game, so they stay where they are. */
  setUp(saved) {
    if (Array.isArray(saved)) { for (const s of saved) this.build(World.fromLatLng(s), String(s.name)); return; }
    const count = Math.min(WASH_COUNT[1], Math.max(WASH_COUNT[0], Math.round(Stations.list.length / WASH_STATIONS)));
    const spots = Stations.list.filter(s => !s.owned || s.bought).map(s => s.stop).filter(p => !onIsland(p));
    // Close to the middle first, then each time as far as possible from the others
    const far = p => this.list.length ? Math.min(...this.list.map(w => dist(w, p))) : -dist(p, { x: World.width / 2, y: World.height / 2 });
    while (this.list.length < count && spots.length) {
      const [p] = spots.splice(spots.indexOf(spots.reduce((a, b) => far(b) > far(a) ? b : a)), 1), lot = findLot(map, p);
      if (lot && !inWater(lot) && !onIsland(lot) && dist(lot, p) < 250) this.build(lot, WASH_NAMES[this.list.length % WASH_NAMES.length]);
    }
  },
  /* The closest one, or one of the player's if it isn't much further */
  nearest(from) {
    const far = w => dist(w, from) + (w.owned ? 0 : WASH_OWN_METERS);
    return this.list.filter(w => !this.closed(w)).reduce((a, b) => far(b) < far(a) ? b : a);
  },
  /* One of the player's that has run out of something. Competitors look after their own. */
  closed: w => w.owned && Object.values(w.supplies).some(level => level <= 0),
  anyOpen() { return this.list.some(w => !this.closed(w)); },

  // --- Counting cars, and using up supplies ---
  update(dt) {
    const hour = Math.floor(day.hour);
    if (this.since === null) this.since = day.elapsed;
    if (hour !== this.hour) {                         // the same hour of yesterday makes way
      this.hour = hour;
      for (const w of this.list) w.book[hour] = [0, 0, 0, 0, 0, 0];
    }
    const share = day.demandAt(day.hour, false) / AVERAGE_DEMAND * dt / day.seconds;
    for (const w of this.list) {                      // the player's are in businesses.update
      if (w.owned) continue;
      w.till = (w.till || 0) + businesses.walkIn(w) / (1 + businesses.close(w)) * share;
      const cars = Math.floor(w.till / WASH_PRICE.other);
      if (cars) { w.till -= cars * WASH_PRICE.other; this.washed(w, false, cars); }
    }
  },
  /* `ours`: the player's taxis, or else paying customers */
  washed(w, ours, cars = 1) {
    const now = w.book[Math.floor(day.hour)];
    now[ours ? 0 : 1] += cars;
    w[ours ? "taxis" : "customers"] += cars;
    if (!ours || !w.owned) now[2] += cars * WASH_PRICE.other;
    if (!w.owned) return;
    const { hired } = washManager, gallons = cars * WASH_USE.gallons, kwh = cars * WASH_USE.kwh;
    now[4] += gallons; now[5] += kwh;
    w.gallons += gallons; w.kwh += kwh;
    w.owed += washBill(gallons, kwh);
    const bill = Math.floor(w.owed + 1e-6);           // whole dollars. The rest is carried over.
    if (bill) { w.owed = Math.max(0, w.owed - bill); payExpense(bill); w.earned -= bill; }
    if (hired) hired.work.utilities += washBill(gallons, kwh);
    if (hired) hired.work[ours ? "mine" : "customers"] += cars;
    for (const k in SUPPLIES) {
      const before = w.supplies[k], after = before - cars / SUPPLIES[k].washes;
      w.supplies[k] = after < 1e-6 ? 0 : after;
      if (before > 0 && !w.supplies[k]) {
        if (!Number.isFinite(w.outAt)) w.outAt = day.elapsed;                        // since when it has been closed
        if (hired) hired.work.ranOut++;
      }
    }
  },
  refillCost: (w, what = Object.keys(SUPPLIES)) => Math.ceil(what.reduce((sum, k) => sum + (1 - w.supplies[k]) * SUPPLIES[k].price, 0) - 1e-6),
  /* Returns what it cost: 0 if there was nothing to do, or not enough cash */
  refill(w, what, price = 1) {
    const cost = Math.ceil(this.refillCost(w, what) * price);
    if (!w.owned || !cost || cash < cost) return 0;
    payExpense(cost);
    w.earned -= cost;
    w.book[Math.floor(day.hour)][3] += cost;
    for (const k of what || Object.keys(SUPPLIES)) w.supplies[k] = 1;
    if (!this.closed(w)) w.outAt = null;
    return cost;
  },
  /* Over the last 24 hours */
  totals: w => w.book.reduce((sum, h) => sum.map((n, i) => n + h[i]), [0, 0, 0, 0, 0, 0]),
  /* Over the last 24 hours, after supplies, water, electricity and the manager */
  profit(w) { const [, , income, supplies, gallons, kwh] = this.totals(w); return income * (1 - washManager.share(w)) - supplies - washBill(gallons, kwh); },
  /* The part of what a customer pays that goes to supplies, water and electricity */
  get costShare() { return (Object.values(SUPPLIES).reduce((sum, s) => sum + s.price / s.washes, 0) + washBill(WASH_USE.gallons, WASH_USE.kwh)) / WASH_PRICE.other; },
  get hours() { return Math.min(24, Math.max(1, Math.ceil(day.elapsed - (this.since ?? day.elapsed)))); },
  busiest() {
    const cars = Array.from({ length: 24 }, (_, h) => this.list.reduce((sum, w) => sum + w.book[h][0] + w.book[h][1], 0)), most = Math.max(...cars), h = cars.indexOf(most);
    return most ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}, with ${commas(most)} car${most === 1 ? "" : "s"}` : null;
  },
  needing: () => businesses.list.filter(b => b.kind === "wash" && (CarWashes.closed(b) || !washManager.hired && Object.values(b.supplies).some(level => level <= SUPPLY_LOW))),
  /* The warning at the right stays until it is closed or there is nothing left to warn about. It comes back for another wash, or when one that was
     running low has to close. hush: what the player closed it for */
  warnings() {
    const need = this.needing();
    for (const w of this.list) if (w.hush && !need.includes(w)) w.hush = null;
    return need.filter(w => w.hush !== "closed" && !(w.hush === "low" && !this.closed(w)));
  },
  drawWarning() {
    const list = this.warnings(), low = w => Object.keys(SUPPLIES).filter(k => w.supplies[k] <= SUPPLY_LOW).map(k => `${SUPPLIES[k].name.toLowerCase()} ${supplyPercent(w.supplies[k])}%`).join(", ");
    $("supplies").hidden = !list.length;
    if (!list.length) return;
    const shut = list.filter(this.closed).length, cost = list.reduce((sum, w) => sum + this.refillCost(w), 0);
    setText("supplies-text", shut ? `🚫 ${shut === 1 ? "A car wash of yours has" : `${shut} of your car washes have`} closed: out of supplies` : `🧴 ${list.length === 1 ? "A car wash of yours is" : `${list.length} of your car washes are`} low on supplies`);
    fillRows("supplies-rows", list.map(w => [`${w.name}, ${streetOf(w)}`, low(w)]));
    setText("supplies-refill", cash < cost ? `You need $${commas(cost)}` : `Refill for $${commas(cost)}`);
    $("supplies-refill").disabled = cash < cost;
  },
  listen() {
    $("supplies-refill").onclick = () => { for (const w of this.warnings()) this.refill(w); this.drawWarning(); save(); };
    $("supplies-close").onclick = () => { for (const w of this.warnings()) w.hush = this.closed(w) ? "closed" : "low"; this.drawWarning(); save(); };
  },
  drawNeed() {
    this.drawWarning();
    const need = this.needing(), shut = need.filter(this.closed).length, n = shut || need.length;
    $("btn-supplies").hidden = !n;
    setText("btn-supplies", `🧴 ${n} car wash${n === 1 ? "" : "es"} ${shut ? "closed: no supplies" : `need${n === 1 ? "s" : ""} supplies`}`);
  },
  bookToSave() {
    return { hour: this.hour, since: this.since, washes: this.list.map(w => ({ ...World.toLatLng(w), supplies: w.supplies, outAt: w.outAt, book: w.book, customers: w.customers, taxis: w.taxis, gallons: w.gallons, kwh: w.kwh, owed: w.owed, hush: w.hush || undefined })) };
  },
  restoreBook(s) {
    if (!s || !Array.isArray(s.washes)) return;
    if (Number.isInteger(s.hour)) this.hour = s.hour;
    if (Number.isFinite(s.since)) this.since = s.since;
    for (const saved of s.washes) {
      const pos = World.fromLatLng(saved), w = this.list.find(w => dist(w, pos) < 5);
      if (!w) continue;
      for (const k in SUPPLIES) if (saved.supplies && saved.supplies[k] >= 0 && saved.supplies[k] <= 1) w.supplies[k] = saved.supplies[k];
      if (Array.isArray(saved.book) && saved.book.length === 24 && saved.book.every(h => Array.isArray(h) && [4, 6].includes(h.length) && h.every(Number.isFinite))) w.book = saved.book.map(h => h.length === 4 ? [...h, 0, 0] : h);
      for (const k of ["customers", "gallons", "kwh", "owed"]) w[k] = +saved[k] || 0;
      w.taxis = +saved.taxis || 0;
      w.outAt = Number.isFinite(saved.outAt) ? saved.outAt : null;
      if (["low", "closed"].includes(saved.hush)) w.hush = saved.hush;
    }
  },
  price: wash => wash.owned ? WASH_PRICE.own : WASH_PRICE.other,
  seconds: () => settings.wash.minutes * 60 * (1 - WASH_VARY + 2 * WASH_VARY * Math.random()),
  toSave() { return this.list.filter(w => !w.owned || w.bought).map(w => ({ ...World.toLatLng(w), name: w.name })); }
};

/* For the last 24 hours, except the last row */
function washCosts(wash) {
  const [, , income, supplies, gallons, kwh] = CarWashes.totals(wash), money = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.round(n)))}`, boss = income * washManager.share(wash);
  return [["Income, 24h", money(income)], ["💧 Water", `${commas(gallons)} gal, ${money(-washBill(gallons, 0))}`], ["⚡ Electricity", `${commas(kwh)} kWh, ${money(-washBill(0, kwh))}`],
    ["Supplies bought", money(-supplies)], ...(boss ? [["Manager", money(-boss)]] : []), ["Profit, 24h", money(CarWashes.profit(wash))],
    ["Water, all time", `${commas(wash.gallons)} gal`], ["Power, all time", `${commas(wash.kwh)} kWh`]];
}

function washInfo(wash) {
  const inside = vehiclesIn(wash), n = inside.length;
  return {
    shop: wash,
    title: `🧽 ${wash.name}`, status: CarWashes.closed(wash) ? "🚫 Closed: out of supplies" : n ? `Washing ${n} taxi${n > 1 ? "s" : ""}` : "No taxis being washed",
    rows: [["Address", `Near ${streetOf(wash)}`], ...businesses.rows(wash), ["Price", `$${CarWashes.price(wash)} yours, $${WASH_PRICE.other} others`],
      ["Cars, 24h", (([ours, customers]) => `${commas(ours)} yours, ${commas(customers)} others`)(CarWashes.totals(wash))],
      ...(wash.owned ? Object.keys(SUPPLIES).map(k => [`${SUPPLIES[k].icon} ${SUPPLIES[k].name}`, `${supplyPercent(wash.supplies[k])}%`]) : []),
      ...(wash.owned ? washCosts(wash) : []),
      ["On the way", cars.filter(c => c.state === "TO_WASH" && c.wash === wash).length],
      ...inside.map(c => [whoText(c), `${WASH_WORDS[c.washFor]}, ${minutes(Math.ceil(c.washLeft))} left`])]
  };
}

/* A long tunnel with the brushes showing at both ends, and lanes to queue in */
function drawCarWash(g, b) {
  const { rect, shadow, line, sign } = buildingPen(g, b);
  if (b.reach < 60) rect(-10, -b.reach, 20, b.reach - 12, "#8b9099");
  rect(-18, -14, 36, 28, b.owned ? OWN_LOT : "#8b9099", 2);
  line("rgba(255,255,255,.75)", 0.3, -6, -13, -6, -6, 6, -13, 6, -6);
  shadow(-15, -4, 30, 15, 1.5);
  rect(-15, -4, 30, 15, "#0e7490", 0.5);
  rect(-14, -3, 28, 13, "#22b8cf", 0.4);
  for (let x = -14; x < 14; x += 4) rect(x, -3, 2, 13, "#67d4e4");
  rect(-6, -5.6, 12, 2.4, "#1f2937", 0.2);
  for (const x of [-4.4, -1.5, 1.4, 4.3]) { g.beginPath(); g.arc(x, -4.4, 1.1, 0, 7); g.fillStyle = x < 0 ? "#f472b6" : "#facc15"; g.fill(); }
  sign("🧽", 0, 4, 7, "#f8fafc");
}
