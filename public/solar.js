/* Solar panels and batteries for the player's drone bases and gas stations. They take a day to build, and then need a repair now and then, like
   the bases do but less often. At a base they charge the drones, and the grid covers the rest. The player's taxis already charge for free at the
   player's own gas stations, so there the power goes to customers. An ice outage doesn't stop a place whose panels work. */

const SOLAR = {
  price: 1500, kw: 60, kwh: 150,                     // for one set. kwh: the battery
  kept: 0.75,                                        // of what the panels are rated for: the rest is lost to heat, dirt, wiring and the battery
  days: 1,                                           // to build
  every: 12,                                         // days between repairs, on average
  most: 4,                                           // sets at a base. A station has room for one.
  battery: { price: 600, most: 4, wear: 0.1 },       // one more without panels, for a base that has some. As big as that of a set. wear: how much more often it all needs a repair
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
    this.packs = Math.min(SOLAR.battery.most, Math.max(0, number(saved.packs, 0)));      // batteries bought without panels
    this.packAt = number(saved.packAt, null);        // when the next one is ready
    this.builtAt = number(saved.builtAt, null);      // when the first set was ready
    this.guessed = saved.guessed === true;           // that is worked out from what they have made, for panels from before it was kept
    this.charge = number(saved.charge, 0);           // kWh in the battery
    this.money = number(saved.money, 0);             // saved or earned so far
    this.till = number(saved.till, 0);
    this.gridOutUntil = number(saved.gridOutUntil, null);
    this.book = Array.isArray(saved.book) && saved.book.length === 24 ? saved.book.map(b => Array.isArray(b) && b.every(Number.isFinite) ? b : [0, 0]) : Array.from({ length: 24 }, () => [0, 0]);     // by hour of the day: kWh made, dollars
    /* For the chart, by hour of the day: kWh its drones charged and how full the battery was. null: not known. recent: see powerChart. */
    const hours = list => Array.isArray(list) && list.length === 24 ? list.map(v => Number.isFinite(v) && v >= 0 ? v : null) : Array(24).fill(null);
    this.used = hours(saved.used);
    this.levels = hours(saved.levels);
    this.recent = Math.max(0, number(saved.recent, 0));
    this.best = Math.max(this.charge, number(saved.best, Math.max(0, ...this.levels) * this.room));      // kWh, the most there has been in the battery
    this.hour = null;
    this.downUntil = this.mechanicAt = this.sign = null;
    this.jobPassed = this.jobTried = false;
  }
  get x() { return this.place.x; }
  get y() { return this.place.y; }
  get stop() { return this.place.stop; }
  get name() { return `Solar at ${lotName(this.place)}`; }
  get works() { return this.sets > 0 && !this.downUntil; }
  get room() { return (this.sets + this.packs) * SOLAR.kwh; }
  /* kW, right now */
  get making() { return this.works ? this.sets * SOLAR.kw * SOLAR.kept * solar.sun(this.place) : 0; }
  get day() { return this.book.reduce((sum, b) => [sum[0] + b[0], sum[1] + b[1]], [0, 0]); }
  earn(dollars) { this.money += dollars; this.book[Math.floor(day.hour)][1] += dollars; }
  toSave() { const { sets, packs, packAt, doneAt, builtAt, guessed, charge, money, till, gridOutUntil, book, used, levels, recent, best } = this, short = v => v === null ? null : +v.toFixed(2); return { sets, packs, packAt, doneAt, builtAt, guessed, charge: +charge.toFixed(2), money: +money.toFixed(2), till, gridOutUntil, book: book.map(b => b.map(n => +n.toFixed(2))), used: used.map(short), levels: levels.map(short), recent: short(recent), best: short(best), down: !!this.downUntil }; }
}

const solar = {
  rows: new Map(),
  places: () => [...bases, ...attendants.mine()],
  plants() { return this.places().filter(p => p.solar).map(p => p.solar); },
  works: p => !!p.solar && p.solar.works,
  /* How much of the most they could make: by the hour, and less under clouds, in the rain or during an ice storm */
  sun(place) {
    const h = day.hour;
    if (h <= SUN_UP || h >= SUN_DOWN) return 0;
    return SUN_BEST * Math.sin(Math.PI * (h - SUN_UP) / (SUN_DOWN - SUN_UP)) ** 2 * Math.min(1 - 0.75 * rain.strength, sky.lightAt(place)) * (ice.cold ? 0.5 : 1);
  },

  // --- Buying and building ---
  most: p => bases.includes(p) ? SOLAR.most : 1,
  nth: n => ["1st", "2nd", "3rd", "4th"][n - 1],
  canAdd(p) { return !p.solar || p.solar.doneAt === null && p.solar.sets < this.most(p); },
  left: (s, at = s.doneAt) => { const h = Math.max(1, Math.ceil(at - day.elapsed)), days = Math.floor(h / 24); return days ? `${days}d ${h % 24}h` : `${h}h`; },
  start(p) {
    cash -= SOLAR.price;
    p.solar = p.solar || new SolarPlant(p);
    p.solar.doneAt = day.elapsed + SOLAR.days * 24;
    map.drawn = null;
  },
  buy(p) {
    if (!this.canAdd(p) || cash < SOLAR.price) return;
    this.start(p);
    news.add(`☀️ Solar panels and a battery are being built at ${lotName(p)}. They'll be ready in ${SOLAR.days} day${SOLAR.days === 1 ? "" : "s"}.`, p);
    save();
  },
  open(tab) { return (tab === "drones" ? bases : attendants.mine()).filter(p => this.canAdd(p)); },
  buyAll(tab) {
    const list = this.open(tab).slice(0, Math.floor(cash / SOLAR.price));
    if (!list.length) return;
    for (const p of list) this.start(p);
    news.add(`☀️ Solar panels and batteries are being built at ${list.length} place${list.length === 1 ? "" : "s"}. They'll be ready in ${SOLAR.days} day${SOLAR.days === 1 ? "" : "s"}.`);
    save();
  },

  /* Just a battery, for a base with panels */
  canAddBattery: p => bases.includes(p) && !!p.solar && p.solar.sets > 0 && p.solar.packAt === null && p.solar.packs < SOLAR.battery.most,
  buyBatteries(places) {
    const list = places.filter(this.canAddBattery).slice(0, Math.floor(cash / SOLAR.battery.price));
    if (!list.length) return;
    for (const p of list) { cash -= SOLAR.battery.price; p.solar.packAt = day.elapsed + SOLAR.days * 24; }
    map.drawn = null;
    news.add(`🔋 ${list.length === 1 ? `Another battery is being installed at ${lotName(list[0])}. It'll` : `Batteries are being installed at ${list.length} bases. They'll`} be ready in ${SOLAR.days} day${SOLAR.days === 1 ? "" : "s"}.`, list.length === 1 ? list[0] : undefined);
    save();
  },
  batteryButton(p) {
    const s = p.solar;
    if (s && s.packAt !== null) return [`🔋 Ready in ${this.left(s, s.packAt)}`, true];
    if (s && s.packs >= SOLAR.battery.most) return [`All ${SOLAR.battery.most} batteries`, true];
    return [`Add battery $${commas(SOLAR.battery.price)}`, !this.canAddBattery(p) || cash < SOLAR.battery.price];
  },

  // --- Power ---
  /* A drone or taxi charges this many kWh. Returns which share of it the player doesn't have to buy from the grid. */
  use(c, kwh) {
    const p = c instanceof Drone ? c.pad || c.home : c instanceof Car ? attendants.mine().find(b => dist(b, c.pos) < 20) : null, s = p && p.solar;
    if (c instanceof Drone && kwh > 0) powerChart.used(kwh, bases.includes(p) ? s : null);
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
    news.add(`🚧 The solar panels at ${lotName(s.place)} need a repair. ${bases.includes(s.place) ? "Its drones charge from the grid" : "It runs on the grid"} until ${jobs.crew.length ? "a mechanic has fixed them" : "you hire a mechanic or fix them yourself"}.`, s.place);
    save();
  },
  signFor: s => map.addMarker({ pos: { x: s.x - 9, y: s.y + 11 }, emoji: "🔧", size: 20, zoomRange: [12, 60], z: 7,
    onClick: () => { if (jobs.offer && jobs.offer.base === s) jobs.accept(); else drivePlayerTo(s.stop); } }),
  update(dt) {
    const hours = dt * 24 / day.seconds, hour = Math.floor(day.hour);
    for (const s of this.plants()) {
      if (s.hour !== hour) { if (s.hour !== null) { s.book[hour] = [0, 0]; s.used[hour] = 0; } s.hour = hour; }      // the same hour of yesterday makes way
      if (s.doneAt !== null && day.elapsed >= s.doneAt) {
        s.doneAt = null; s.sets++;
        if (s.builtAt === null) s.builtAt = day.elapsed;
        map.drawn = null;
        news.add(`☀️ The solar panels and battery at ${lotName(s.place)} are ready.`, s.place);
        save();
      }
      if (s.packAt !== null && day.elapsed >= s.packAt) {
        s.packAt = null; s.packs++;
        map.drawn = null;
        news.add(`🔋 The new battery at ${lotName(s.place)} is ready. It has room for ${commas(s.room)} kWh now.`, s.place);
        save();
      }
      if (s.gridOutUntil && day.elapsed >= s.gridOutUntil) s.gridOutUntil = null;
      if (s.downUntil && !jobs.crew.length) s.mechanicAt = null;
      if (!s.works) continue;
      const made = s.making * hours;
      s.charge = Math.min(s.room, s.charge + made);
      s.best = Math.max(s.best, s.charge);
      s.book[hour][0] += made;
      if (!bases.includes(s.place) && !s.gridOutUntil) this.sell(s, hours);
      if (Math.random() < settings.drone.maintenance * hours / 24 / SOLAR.every * (1 + s.packs * SOLAR.battery.wear)) this.breakDown(s);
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
    return `${s.sets} set${s.sets === 1 ? "" : "s"}, ${s.sets * SOLAR.kw} kW${s.packs ? `, +${s.packs} batter${s.packs === 1 ? "y" : "ies"}` : ""}${s.doneAt !== null ? `, more in ${this.left(s)}` : ""}`;
  },
  /* Of the first set, if there are more */
  age(s) {
    if (!s || !s.sets || s.builtAt === null) return "–";
    const days = Math.max(0, day.elapsed - s.builtAt) / 24;
    return s.guessed ? `About ${Math.max(1, Math.round(days))} day${Math.round(days) > 1 ? "s" : ""}` : hangar.ageText(days);
  },
  makingText: s => `${Math.round(s.making)} kW${s.making && settings.clouds.on && sky.shade(s.place) > 0.3 ? " ☁️" : ""}`,      // a cloud is passing over
  battery: s => s && s.sets ? `${Math.round(s.charge / s.room * 100)}% of ${s.room} kWh` : "–",
  /* For the card of a base or station */
  infoRows(p) {
    const s = p.solar;
    if (!s) return [];
    const [made, money] = s.day, base = bases.includes(p);
    return [["Solar panels", this.status(p)], ...(s.sets ? [["Making now", this.makingText(s)], ["Battery", this.battery(s)], [base ? "Solar saved today" : "Solar earned today", `$${commas(Math.round(money))} (${commas(Math.round(made))} kWh made)`]] : []),
      ...(s.gridOutUntil ? [["Grid", "Out because of the ice"]] : [])];
  },
  button(p) {
    const s = p.solar;
    if (s && s.doneAt !== null) return ["Being built", true];
    if (!this.canAdd(p)) return [bases.includes(p) ? `All ${SOLAR.most} sets` : "Installed", true];
    return [`${s ? `Add ${this.nth(s.sets + 1)} set` : "Install"} $${commas(SOLAR.price)}`, cash < SOLAR.price];
  },
  drawCard(p) {
    const b = $("tip-solar");
    $("tip-battery").hidden = !p || !this.canAddBattery(p);
    $("tip-battery").disabled = cash < SOLAR.battery.price;
    setText("tip-battery", `🔋 Just another battery for $${commas(SOLAR.battery.price)}`);
    $("tip-power").hidden = !(bases.includes(p) && p.solar && p.solar.sets);
    this.onCard = p || null;
    b.hidden = !p || !this.canAdd(p);
    if (b.hidden) return;
    setText("tip-solar", `☀️ ${p.solar ? `${this.nth(p.solar.sets + 1)} set of panels and battery` : "Solar panels and battery"} for $${commas(SOLAR.price)}`);
    b.disabled = cash < SOLAR.price;
  },
  draw(tab) {
    const on = tab === "drones" || tab === "stations" && attendants.mine().length > 0;
    $("solar").hidden = !on;
    powerChart.draw(tab === "drones");
    if (!on) return;
    const list = tab === "drones" ? bases : attendants.mine(), open = this.open(tab), n = Math.min(open.length, Math.max(1, Math.floor(cash / SOLAR.price)));
    setText("solar-title", `☀️ Solar panels and batteries: ${list.filter(p => p.solar && p.solar.sets).length} of ${list.length} ${tab === "drones" ? "drone bases" : "gas stations"}${list.some(p => p.solar && p.solar.downUntil) ? ", 🔧 repair needed" : ""}`);
    setText("solar-sky", sky.text);
    $("solar-all").hidden = open.length < 2;
    $("solar-all").disabled = cash < SOLAR.price;
    const some = open.slice(0, n), more = some.filter(p => p.solar).length, next = new Set(some.map(p => p.solar ? p.solar.sets + 1 : 1));      // more: those that have a set already
    setText("solar-all", `${!more ? "Install" : more === n && next.size === 1 ? `Add a ${this.nth([...next][0])} set` : "Add a set"} at ${n === list.length ? "all " : ""}${n} ${tab === "drones" ? "base" : "station"}${n === 1 ? "" : "s"} for $${commas(n * SOLAR.price)}`);
    const room = list.filter(this.canAddBattery), many = Math.min(room.length, Math.max(1, Math.floor(cash / SOLAR.battery.price)));
    $("solar-batteries").hidden = tab !== "drones" || room.length < 2;
    $("solar-batteries").disabled = cash < SOLAR.battery.price;
    setText("solar-batteries", `🔋 Just a battery at ${many === list.length ? "all " : ""}${many} base${many === 1 ? "" : "s"} for $${commas(many * SOLAR.battery.price)}`);
    $("solar-storage").hidden = tab !== "drones";
    setText("solar-money", tab === "drones" ? "Saved, last 24h" : "Earned, last 24h");
    for (const [p, tr] of this.rows) if (!list.includes(p)) { tr.remove(); this.rows.delete(p); }
    list.forEach((p, i) => {
      const tr = this.rows.get(p) || this.addRow(p), s = p.solar, [made, money] = s ? s.day : [0, 0], [text, off] = this.button(p), b = tr.querySelector(".do button"), ready = s && s.sets;
      const texts = [bases.includes(p) ? lotName(p) : `${p.name}, ${streetOf(p)}`, this.status(p), this.age(s), ready ? this.makingText(s) : "–", this.battery(s), ready ? `${commas(Math.round(made))} kWh` : "–", ready ? `$${commas(Math.round(money))}` : "–", ready ? `$${commas(Math.round(s.money))}` : "–"];
      texts.forEach((t, k) => { const td = tr.cells[k < 5 ? k : k + 1], cell = td.firstElementChild || td; if (cell.textContent !== t) cell.textContent = t; });
      const [lasts, left] = ready && tab === "drones" ? powerChart.storage(s) : ["–", ""], [big, small] = tr.cells[5].children;
      if (big.textContent !== lasts) big.textContent = lasts;
      if (small.textContent !== left) small.textContent = left;
      tr.cells[5].hidden = tab !== "drones";
      const level = ready ? s.charge / s.room : 0, can = !!ready && bases.includes(p);
      tr.tabIndex = can ? 0 : -1;
      tr.ariaSelected = String(can && powerChart.pick === p);
      tr.cells[0].querySelector(".pen").hidden = !bases.includes(p);
      tr.className = `${can ? "can" : ""}${can && powerChart.pick === p ? " picked" : ""}`;
      // A station's is meant to be half full
      tr.cells[4].className = ready ? `gauge${level <= 0.2 ? " empty" : level <= (bases.includes(p) ? 0.5 : 0.45) ? " half" : ""}` : "";
      tr.cells[4].style.setProperty("--level", `${Math.round(level * 100)}%`);
      const best = ready ? Math.min(1, s.best / s.room) : 0;
      tr.cells[4].style.setProperty("--best", `${(best * 100).toFixed(1)}%`);
      tr.cells[4].title = ready ? `Highest so far: ${Math.round(best * 100)}%` : "";
      if (b.textContent !== text) b.textContent = text;
      b.disabled = off;
      const [words, no] = this.batteryButton(p), more = tr.querySelectorAll(".do button")[1];
      more.hidden = !ready || !bases.includes(p);
      if (more.textContent !== words) more.textContent = words;
      more.disabled = no;
      if ($("solar-rows").children[i] !== tr) $("solar-rows").insertBefore(tr, $("solar-rows").children[i] || null);
    });
    const what = `One set has ${SOLAR.kw} kW of panels, about ${commas(SOLAR_FEET)} square feet, and a ${SOLAR.kwh} kWh battery. It takes ${SOLAR.days} day${SOLAR.days === 1 ? "" : "s"} to build and needs a repair about every ${SOLAR.every} days, by a mechanic or by you.`;
    setText("solar-note", tab === "drones" ? `${what} It makes about 200 kWh on an average day, and less than half of that when it is overcast. The grid covers the rest. Storage is how long a full battery would run a base's drones without any sun. A base has room for ${SOLAR.most} sets, and for ${SOLAR.battery.most} batteries without panels, of ${SOLAR.kwh} kWh each. They store more but don't make any power. Clouds and rain make less power, and a ☁️ means one is passing over. An ice outage doesn't stop the chargers while the panels work.`
      : `${what} Your own taxis already charge for free at your stations, so the power is sold to customers. Half the battery is kept for ice outages, when the station stays open and charges your taxis.`);
  },
  /* The pencil behind a base's name, and the box to type in: see staff.startRename */
  renamer(p, td) {
    const pen = document.createElement("button"), input = document.createElement("input"), cell = { td, input };
    pen.className = "pen"; pen.textContent = "✎"; pen.title = pen.ariaLabel = "Change the base's name";
    pen.onclick = () => staff.startRename(p, cell, { now: lotName, set: (b, name) => businesses.rename(b, name) });
    Object.assign(input, { maxLength: 24, ariaLabel: pen.title, autocomplete: "off", spellcheck: false });
    input.onblur = () => { if (staff.editing && staff.editing.cell === cell) staff.endRename(true); };
    input.onkeydown = e => {
      e.stopPropagation();                             // Escape would close the report too
      if (e.key === "Enter" || e.key === "Escape") staff.endRename(e.key === "Enter");
    };
    return [pen, input];
  },
  addRow(p) {
    const tr = document.createElement("tr"), b = document.createElement("button");
    for (let i = 0; i < 9; i++) tr.insertCell();
    /* A click on the row shows this base on the chart, and another one all of them again */
    const toggle = () => { if (tr.classList.contains("can")) powerChart.show(p); };
    tr.onclick = e => { if (!e.target.closest(".do, .pen, input")) toggle(); };
    tr.onkeydown = e => { if (e.target === tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(); } };
    tr.cells[0].append(document.createElement("span"), ...this.renamer(p, tr.cells[0]));
    tr.cells[4].append(document.createElement("span"));      // the battery, with a bar below
    tr.cells[5].append(document.createElement("span"), document.createElement("small"));      // how long it lasts
    const last = tr.insertCell();
    last.className = "do";
    const more = document.createElement("button");
    more.title = `Room for ${SOLAR.kwh} kWh more, without panels`;
    more.onclick = () => { this.buyBatteries([p]); staff.draw(); };
    last.append(b, more);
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
    const spots = bases.includes(p) ? [[[-18, 15, 36, 7.75]], [[19, -14, 7.75, 36]], [[-26.75, -14, 7.75, 36]], [[-18, 23.75, 36, 7.75]]] : [[[-6.2, 5.6, 21.4, 6.5], [-11, -8.4, 22, 6.3]]];
    spots.forEach((list, i) => { if (i < s.sets || i === s.sets && s.doneAt !== null) for (const r of list) panels(...r, i < s.sets); });
    if (bases.includes(p)) [-17.5, -11, 5.5, 12].forEach((x, i) => {                 // those without panels, along the front
      if (i > s.packs || i === s.packs && s.packAt === null) return;
      g.fillStyle = i < s.packs ? "#f8fafc" : "#c8a675"; g.fillRect(x, -17.6, 5.5, 2.8);
      g.strokeStyle = "#475569"; g.lineWidth = 0.25; g.strokeRect(x, -17.6, 5.5, 2.8);
      if (i < s.packs) { g.fillStyle = "#22c55e"; g.fillRect(x + 0.5, -16.5, 4.5, 0.7); }
    });
    if (s.sets && bases.includes(p)) { g.fillStyle = "#f8fafc"; g.fillRect(3, 10.4, 5.5, 2.4); g.fillStyle = "#22c55e"; g.fillRect(3.5, 11.3, 4.5, 0.6); }      // the battery
  },
  listen() {
    $("solar-all").onclick = () => { this.buyAll(staff.tab); staff.draw(); };
    $("tip-power").onclick = () => {
      const p = this.onCard;
      if (!p) return;
      showReport(true);
      staff.show("drones");
      $("solar").open = true;
      powerChart.pick = null;
      powerChart.show(p);
    };
    $("tip-battery").onclick = () => { if (this.onCard) this.buyBatteries([this.onCard]); };
    $("solar-batteries").onclick = () => { this.buyBatteries(bases); staff.draw(); };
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
      const s = p.solar = new SolarPlant(p, o);
      if (s.sets && s.builtAt === null) { s.guessed = s.money > s.day[1] * 1.01; s.builtAt = day.elapsed - (s.guessed && s.day[1] > 0 ? s.money / s.day[1] * 24 : 0); }
      if (o.down && p.solar.sets) { p.solar.downUntil = true; p.solar.sign = this.signFor(p.solar); }
    }
    map.drawn = null;
  }
};
