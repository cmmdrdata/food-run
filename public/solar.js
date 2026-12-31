/* Solar panels and batteries for the player's drone bases and gas stations. They take a few days to build, and then need a repair now and then, like
   the bases do but less often. At a base they charge the drones, and the grid covers the rest. The player's taxis already charge for free at the
   player's own gas stations, so there the power goes to customers. An ice outage doesn't stop a place whose panels work. */

const SOLAR = {
  price: 1500, kw: 60, kwh: 150,                     // for one set: enough for about 10 drones. kwh: the battery
  kept: 0.75,                                        // of what the panels are rated for: the rest is lost to heat, dirt, wiring and the battery
  days: 3,                                           // to build
  every: 12,                                         // days between repairs, on average
  drones: 10, most: 2,                               // drones for each set, and the most sets at a base
  reserve: 0.5, sells: 30                            // a station keeps this share of its battery for an outage, and sells at most so many kWh an hour
};
const SOLAR_FEET = 3000;                             // square feet of panels in one set: 279 square metres, at 215 watts each
const SUN_UP = 6, SUN_DOWN = 20.5, SUN_BEST = 0.8;   // hours, and the most of its rating a panel gets on a clear day

/* The panels at one place. The names of what goes wrong with it are those of a base, so that a repair works the same: see maintenance and jobs. */
class SolarPlant {
  constructor(place, saved = {}) {
    const number = (v, other) => Number.isFinite(v) ? v : other;
    this.place = place;
    this.sets = Math.min(SOLAR.most, Math.max(0, number(saved.sets, 0)));
    this.doneAt = number(saved.doneAt, null);        // when the set that is being built is ready, in hours on the game clock
    this.charge = number(saved.charge, 0);           // kWh in the battery
    this.money = number(saved.money, 0);             // saved or earned so far
    this.till = number(saved.till, 0);
    this.gridOutUntil = number(saved.gridOutUntil, null);
    this.book = Array.isArray(saved.book) && saved.book.length === 24 ? saved.book.map(b => Array.isArray(b) && b.every(Number.isFinite) ? b : [0, 0]) : Array.from({ length: 24 }, () => [0, 0]);     // by hour of the day: kWh made, dollars
    this.hour = null;
    this.downUntil = this.mechanicAt = this.sign = null;
    this.jobPassed = this.jobTried = false;
  }
  get x() { return this.place.x; }
  get y() { return this.place.y; }
  get stop() { return this.place.stop; }
  get name() { return `Solar at ${lotName(this.place)}`; }
  get works() { return this.sets > 0 && !this.downUntil; }
  get room() { return this.sets * SOLAR.kwh; }
  /* kW, right now */
  get making() { return this.works ? this.sets * SOLAR.kw * SOLAR.kept * solar.sun() : 0; }
  get day() { return this.book.reduce((sum, b) => [sum[0] + b[0], sum[1] + b[1]], [0, 0]); }
  earn(dollars) { this.money += dollars; this.book[Math.floor(day.hour)][1] += dollars; }
  toSave() { const { sets, doneAt, charge, money, till, gridOutUntil, book } = this; return { sets, doneAt, charge: +charge.toFixed(2), money: +money.toFixed(2), till, gridOutUntil, book: book.map(b => b.map(n => +n.toFixed(2))), down: !!this.downUntil }; }
}

const solar = {
  rows: new Map(),
  places: () => [...bases, ...attendants.mine()],
  plants() { return this.places().filter(p => p.solar).map(p => p.solar); },
  works: p => !!p.solar && p.solar.works,
  /* How much of the most they could make: by the hour, and less in the rain or during an ice storm */
  sun() {
    const h = day.hour;
    if (h <= SUN_UP || h >= SUN_DOWN) return 0;
    return SUN_BEST * Math.sin(Math.PI * (h - SUN_UP) / (SUN_DOWN - SUN_UP)) ** 2 * (1 - 0.75 * rain.strength) * (ice.cold ? 0.5 : 1);
  },

  // --- Buying and building ---
  /* How many sets this place can use. More drones need more. */
  most: p => bases.includes(p) ? Math.min(SOLAR.most, Math.max(1, Math.ceil(drones.filter(d => d.home === p).length / SOLAR.drones))) : 1,
  canAdd(p) { return !p.solar || p.solar.doneAt === null && p.solar.sets < this.most(p); },
  left: s => { const h = Math.max(1, Math.ceil(s.doneAt - day.elapsed)), days = Math.floor(h / 24); return days ? `${days}d ${h % 24}h` : `${h}h`; },
  start(p) {
    cash -= SOLAR.price;
    p.solar = p.solar || new SolarPlant(p);
    p.solar.doneAt = day.elapsed + SOLAR.days * 24;
    map.drawn = null;
  },
  buy(p) {
    if (!this.canAdd(p) || cash < SOLAR.price) return;
    this.start(p);
    news.add(`☀️ Solar panels and a battery are being built at ${lotName(p)}. They'll be ready in ${SOLAR.days} days.`, p);
    save();
  },
  open(tab) { return (tab === "drones" ? bases : attendants.mine()).filter(p => this.canAdd(p)); },
  buyAll(tab) {
    const list = this.open(tab).slice(0, Math.floor(cash / SOLAR.price));
    if (!list.length) return;
    for (const p of list) this.start(p);
    news.add(`☀️ Solar panels and batteries are being built at ${list.length} place${list.length === 1 ? "" : "s"}. They'll be ready in ${SOLAR.days} days.`);
    save();
  },

  // --- Power ---
  /* A drone or taxi charges this many kWh. Returns which share of it the player doesn't have to buy from the grid. */
  use(c, kwh) {
    const p = c instanceof Drone ? c.pad || c.home : c instanceof Car ? attendants.mine().find(b => dist(b, c.pos) < 20) : null, s = p && p.solar;
    if (!s || !s.works || !(kwh > 0) || !bases.includes(p) && !s.gridOutUntil) return 0;      // at a station it's only for outages
    const got = Math.min(s.charge, kwh);
    s.charge -= got;
    return got / kwh;
  },
  /* The ice cut the power here, but the panels and the battery take over */
  carry(p) {
    const s = p.solar;
    if (s.gridOutUntil) return;
    s.gridOutUntil = day.elapsed + OUTAGE_HOURS[0] + Math.random() * (OUTAGE_HOURS[1] - OUTAGE_HOURS[0]);
    news.add(`🔋 The ice cut the power at ${lotName(p)}, but its solar battery keeps it running.`, p);
  },
  breakDown(s) {
    s.downUntil = true;                              // until somebody has fixed it
    s.sign = this.signFor(s);
    news.add(`🚧 The solar panels at ${lotName(s.place)} need a repair. ${bases.includes(s.place) ? "Its drones charge from the grid" : "It runs on the grid"} until ${jobs.crew.length ? "a mechanic has fixed them, in about an hour" : "you hire a mechanic or fix them yourself"}.`, s.place);
    save();
  },
  signFor: s => map.addMarker({ pos: { x: s.x - 9, y: s.y + 11 }, emoji: "🔧", size: 20, zoomRange: [12, 60], z: 7,
    onClick: () => { if (jobs.offer && jobs.offer.base === s) jobs.accept(); else drivePlayerTo(s.stop); } }),
  update(dt) {
    const hours = dt * 24 / day.seconds, hour = Math.floor(day.hour);
    for (const s of this.plants()) {
      if (s.hour !== hour) { if (s.hour !== null) s.book[hour] = [0, 0]; s.hour = hour; }      // the same hour of yesterday makes way
      if (s.doneAt !== null && day.elapsed >= s.doneAt) {
        s.doneAt = null; s.sets++;
        map.drawn = null;
        news.add(`☀️ The solar panels and battery at ${lotName(s.place)} are ready.`, s.place);
        save();
      }
      if (s.gridOutUntil && day.elapsed >= s.gridOutUntil) s.gridOutUntil = null;
      if (s.downUntil && !jobs.crew.length) s.mechanicAt = null;
      if (!s.works) continue;
      const made = s.making * hours;
      s.charge = Math.min(s.room, s.charge + made);
      s.book[hour][0] += made;
      if (!bases.includes(s.place) && !s.gridOutUntil) this.sell(s, hours);
      if (Math.random() < settings.drone.maintenance * hours / 24 / SOLAR.every) this.breakDown(s);
    }
  },
  /* To customers who charge their cars at one of the player's stations. The manager and the attendant get their share. */
  sell(s, hours) {
    const kwh = Math.min(s.charge - SOLAR.reserve * s.room, SOLAR.sells * hours * day.demand);
    if (kwh <= 0) return;
    s.charge -= kwh;
    s.till += kwh * ENERGY.charge / KWH;
    const whole = Math.floor(s.till);
    if (!whole) return;
    s.till -= whole;
    businesses.take(s.place, whole);
    s.earn(whole);
  },

  // --- On screen ---
  status(p) {
    const s = p.solar;
    if (!s) return "Not installed";
    if (s.downUntil) return "🔧 Needs a repair";
    if (!s.sets) return `Being built: ${this.left(s)}`;
    return `${s.sets * SOLAR.kw} kW${s.doneAt !== null ? `, more in ${this.left(s)}` : ""}`;
  },
  battery: s => s && s.sets ? `${Math.round(s.charge / s.room * 100)}% of ${s.room} kWh` : "–",
  /* For the card of a base or station */
  infoRows(p) {
    const s = p.solar;
    if (!s) return [];
    const [made, money] = s.day, base = bases.includes(p);
    return [["Solar panels", this.status(p)], ...(s.sets ? [["Making now", `${Math.round(s.making)} kW`], ["Battery", this.battery(s)], [base ? "Solar saved today" : "Solar earned today", `$${commas(Math.round(money))} (${commas(Math.round(made))} kWh made)`]] : []),
      ...(s.gridOutUntil ? [["Grid", "Out because of the ice"]] : [])];
  },
  button(p) {
    const s = p.solar;
    if (s && s.doneAt !== null) return ["Being built", true];
    if (!this.canAdd(p)) return ["Installed", true];
    return [`${s ? "Add more" : "Install"} $${commas(SOLAR.price)}`, cash < SOLAR.price];
  },
  drawCard(p) {
    const b = $("tip-solar");
    this.onCard = p || null;
    b.hidden = !p || !this.canAdd(p);
    if (b.hidden) return;
    setText("tip-solar", `☀️ ${p.solar ? "More solar panels" : "Solar panels and battery"} for $${commas(SOLAR.price)}`);
    b.disabled = cash < SOLAR.price;
  },
  draw(tab) {
    const on = tab === "drones" || tab === "stations" && attendants.mine().length > 0;
    $("solar").hidden = !on;
    if (!on) return;
    const list = tab === "drones" ? bases : attendants.mine(), open = this.open(tab), n = Math.min(open.length, Math.max(1, Math.floor(cash / SOLAR.price)));
    setText("solar-title", `☀️ Solar panels and batteries: ${list.filter(p => p.solar && p.solar.sets).length} of ${list.length} ${tab === "drones" ? "drone bases" : "gas stations"}${list.some(p => p.solar && p.solar.downUntil) ? ", 🔧 repair needed" : ""}`);
    $("solar-all").hidden = open.length < 2;
    $("solar-all").disabled = cash < SOLAR.price;
    setText("solar-all", `Install at ${n === open.length ? "all" : ""} ${n} for $${commas(n * SOLAR.price)}`.replace("  ", " "));
    setText("solar-money", tab === "drones" ? "Saved, last 24h" : "Earned, last 24h");
    for (const [p, tr] of this.rows) if (!list.includes(p)) { tr.remove(); this.rows.delete(p); }
    list.forEach((p, i) => {
      const tr = this.rows.get(p) || this.addRow(p), s = p.solar, [made, money] = s ? s.day : [0, 0], [text, off] = this.button(p), b = tr.querySelector("button"), ready = s && s.sets;
      const texts = [bases.includes(p) ? lotName(p) : `${p.name}, ${streetOf(p)}`, this.status(p), ready ? `${Math.round(s.making)} kW` : "–", this.battery(s), ready ? `${commas(Math.round(made))} kWh` : "–", ready ? `$${commas(Math.round(money))}` : "–", ready ? `$${commas(Math.round(s.money))}` : "–"];
      texts.forEach((t, k) => { if (tr.cells[k].textContent !== t) tr.cells[k].textContent = t; });
      if (b.textContent !== text) b.textContent = text;
      b.disabled = off;
      if ($("solar-rows").children[i] !== tr) $("solar-rows").insertBefore(tr, $("solar-rows").children[i] || null);
    });
    const what = `One set has ${SOLAR.kw} kW of panels, about ${commas(SOLAR_FEET)} square feet, and a ${SOLAR.kwh} kWh battery. It takes ${SOLAR.days} days to build and needs a repair about every ${SOLAR.every} days, by a mechanic or by you.`;
    setText("solar-note", tab === "drones" ? `${what} That is enough for about ${SOLAR.drones} drones, and the grid covers the rest. An ice outage doesn't stop the chargers while the panels work.`
      : `${what} Your own taxis already charge for free at your stations, so the power is sold to customers. Half the battery is kept for ice outages, when the station stays open and charges your taxis.`);
  },
  addRow(p) {
    const tr = document.createElement("tr"), b = document.createElement("button");
    for (let i = 0; i < 7; i++) tr.insertCell();
    const last = tr.insertCell();
    last.className = "do";
    last.append(b);
    b.onclick = () => { this.buy(p); staff.draw(); };
    this.rows.set(p, tr);
    return tr;
  },
  /* Panels on the map, to scale: behind a drone base, or on the roofs of a gas station */
  paint(g, p) {
    const s = p.solar;
    if (!s) return;
    const panels = (x, y, w, h, ready) => {
      g.fillStyle = ready ? "#1e3a8a" : "#c8a675"; g.fillRect(x, y, w, h);
      g.strokeStyle = ready ? "#93c5fd" : "#8a6a3c"; g.lineWidth = 0.18; g.beginPath();
      for (let i = x; i <= x + w + 0.01; i += w / Math.round(w / 2)) { g.moveTo(i, y); g.lineTo(i, y + h); }
      for (let j = y; j <= y + h + 0.01; j += h / Math.round(h / 2)) { g.moveTo(x, j); g.lineTo(x + w, j); }
      g.stroke();
    };
    const spots = bases.includes(p) ? [[[-18, 15, 36, 7.75]], [[19, -14, 7.75, 36]]] : [[[-6.2, 5.6, 21.4, 6.5], [-11, -8.4, 22, 6.3]]];
    spots.forEach((list, i) => { if (i < s.sets || i === s.sets && s.doneAt !== null) for (const r of list) panels(...r, i < s.sets); });
    if (s.sets && bases.includes(p)) { g.fillStyle = "#f8fafc"; g.fillRect(3, 10.4, 5.5, 2.4); g.fillStyle = "#22c55e"; g.fillRect(3.5, 11.3, 4.5, 0.6); }      // the battery
  },
  listen() {
    $("solar-all").onclick = () => { this.buyAll(staff.tab); staff.draw(); };
    $("tip-solar").onclick = () => { if (this.onCard) this.buy(this.onCard); };
  },
  toSave() { return this.plants().map(s => ({ ...World.toLatLng(s.place), ...s.toSave() })); },
  restore(saved) {
    if (!Array.isArray(saved)) return;
    const places = this.places();
    for (const o of saved) {
      if (!o || !Number.isFinite(o.lat) || !Number.isFinite(o.lng)) continue;
      const pos = World.fromLatLng(o), p = places.find(p => !p.solar && dist(p, pos) < 5);
      if (!p) continue;
      p.solar = new SolarPlant(p, o);
      if (o.down && p.solar.sets) { p.solar.downUntil = true; p.solar.sign = this.signFor(p.solar); }
    }
    map.drawn = null;
  }
};
