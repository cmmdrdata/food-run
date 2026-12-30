/* The Restaurants and Drivers tabs of the report: who works for the player, how they do, and hiring and firing them from there.
   The table on the Drones tab is drawn here too; the rest of it is in hangar.js. */

const METERS_PER_NM = 1852;                             // drones go by nautical miles, taxis by ordinary ones

const staff = {
  tab: "fleet", rows: new Map(), firing: null, editing: null,          // editing: the name being changed
  sort: { restaurants: { by: 2, down: true }, drivers: { by: 2, down: true }, drones: { by: 2, down: true } },

  /* The columns of each tab: a title, what to sort by, what to show as [text, small print, class], and for names the player can change, how */
  columns: {
    restaurants: [
      ["Restaurant", b => b.name, b => [b.name, streetOf(b), "go"], { what: "restaurant", most: 40, now: b => b.name, set: (b, name) => businesses.rename(b, name) }],
      ["Stars", b => Popularity.count(b), b => [Popularity.stars(b), "", "stars"]],
      ["Income", b => staff.income(b), b => [`$${commas(Math.round(staff.income(b)))} a day`, `$${commas(b.earned)} so far`]],
      ["Chef", b => b.chefGone ? "" : chefs.name(b), b => b.chefGone ? ["No chef", "The last one quit", "bad"] : [chefs.name(b), `${chefs.tenure(b)} here, ${chefs.pay(b)}`],
        { what: "chef", most: 24, now: b => b.chefGone ? null : chefs.name(b), set: (b, name) => { b.chefName = name; save(); } }]
    ],
    drones: [
      ["Drone", d => d.number, d => [`Drone ${d.number}`, lotName(d.home), "go"]],
      ["Version", d => d.version, d => [`v${d.version}`, d.due ? `Becoming v${d.planned}` : ""]],
      ["Age", d => d.ageDays, d => [hangar.ageText(d.ageDays), ""]],
      ["Flown", d => d.meters, d => [`${staff.miles(d, METERS_PER_NM)} nm`, ""]],
      ["Crash in rain", d => hangar.risk(d, "rain"), d => [percent(hangar.risk(d, "rain")), d.rainproof ? "Lightning" : "", hangar.risky(d) && !d.rainproof ? "bad" : ""]],
      ["Crash in high wind", d => hangar.risk(d, "wind"), d => [percent(hangar.risk(d, "wind")), "", hangar.risky(d) ? "bad" : ""]],
      ["Sells for", d => d.resale, d => [`$${commas(d.resale)}`, ""]]
    ],
    drivers: [
      ["Driver", c => c.driver || c.name, c => c instanceof Car ? [c.driver, `Taxi ${c.number}, ${c.empty ? "parked" : c.leaving ? "has quit" : `age ${c.driverAge}`}`, c.needsDriver ? "go bad" : "go"] : [c.name, "Waiting for a taxi"]],
      ["Style", c => Object.keys(HABITS).indexOf(c.habit), c => c.empty ? ["–", ""] : [HABITS[c.habit].text.split(/[,:]/)[0], "", ["reckless", "speeder"].includes(c.habit) ? "bad" : ""]],
      ["Crashes", c => staff.record(c).crashes, c => [staff.record(c).crashes, "", staff.record(c).crashes ? "bad" : ""]],
      ["Tickets", c => staff.record(c).fines, c => [staff.record(c).tickets, staff.record(c).fines ? `$${commas(staff.record(c).fines)}` : ""]],
      ["Miles", c => c.meters || 0, c => [staff.miles(c), ""]],
      ["Warned", c => c.warnings || 0, c => [c.warnings || 0, ""]]
    ]
  },
  income: b => businesses.perDay(b) * (1 - chefs.share(b)),       // from its own customers, after the chef's part
  miles: (c, unit = 1609.34) => ((c.meters || 0) / unit).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  record: c => ({ crashes: 0, tickets: 0, fines: 0, ...c.record }),
  list: tab => tab === "drones" ? drones : tab === "restaurants" ? businesses.list.filter(b => b.kind === "restaurant") : [...cars.filter(c => !c.auto), ...bench],

  /* The buttons at the end of a row: [text, action, disabled, sure] */
  actions: {
    drones: () => [],
    restaurants(b) {
      if (!chefs.canReplace(b)) return [["Doing great", null, true]];
      const wait = b.chefGone ? 0 : chefs.trial(b);
      if (wait) return [[`On trial, ${Math.ceil(wait)}h`, null, true]];
      const sure = !b.chefGone && businesses.asked(b);
      return [[b.chefGone ? "Hire a chef" : sure ? "Click again" : "Fire and hire", () => chefs.replace(b), false, sure]];
    },
    drivers(c) {
      const sure = staff.askedToFire(c);
      if (!(c instanceof Car)) return [["Buy a taxi", () => staff.buyFor(c), cash < Car.priceOf(staff.tier)], [sure ? "Click again" : "Fire", () => staff.fire(c), false, sure]];
      if (c.needsDriver) return [[`Hire ($${COST.driver})`, () => c.fireDriver(), cash < COST.driver]];
      const wait = c.warningWait;
      return [[!BETTER_HABIT[c.habit] ? "No need" : wait ? `Warn in ${Math.ceil(wait)}h` : "Warn", () => c.warnDriver(), !BETTER_HABIT[c.habit] || wait > 0],
        [sure ? "Click again" : "Fire", () => staff.fire(c), cash < COST.driver, sure]];
    }
  },
  tier: 0,                                                   // of the taxis to buy for drivers who are waiting
  buyFor(c) {
    buyCarFor(c, this.tier);
    if (placing === "garage") showReport(false);             // it needs a garage first, and that goes on the map
  },
  /* Drivers without a taxi, or taxis whose driver quit. Never both for long, as those waiting take over: see turnover. */
  drawWaiting() {
    const n = bench.length, empty = turnover.need().length, price = empty * COST.driver, full = cars.length >= garages.length * CARS_PER_GARAGE;
    $("staff-waiting").hidden = this.tab !== "drivers";
    setText("staff-need", empty ? `⚠ ${empty} taxi${empty === 1 ? " needs a driver" : "s need drivers"}.` : !n ? "✓ No taxi needs a driver, and no driver needs a taxi."
      : `✓ No taxi needs a driver. ⚠ ${n} driver${n === 1 ? " needs a taxi" : "s need taxis"}.${full ? " Your garages are full: the next taxi comes with a free one to place." : ""}`);
    $("staff-tier").parentElement.hidden = !n;
    $("staff-hire").hidden = !empty;
    setText("staff-hire", `Hire ${empty > 1 ? `${empty} drivers` : "a driver"} ($${commas(price)})`);
    $("staff-hire").disabled = cash < price;
  },
  /* A second click, as there is no undo */
  askedToFire(c) { const f = this.firing; return !!f && f.taxi === c && f.driver === c.driver && performance.now() < f.until; },
  fire(c) {
    if (!this.askedToFire(c)) { this.firing = { taxi: c, driver: c.driver, until: performance.now() + 5000 }; return; }
    this.firing = null;
    if (c instanceof Car) { c.fireDriver(); return; }
    const i = bench.indexOf(c);                              // waiting for a taxi: nobody to replace, so it's free
    if (i < 0) return;
    bench.splice(i, 1);
    news.add(`👋 ${c.name} was fired while waiting for a taxi.`);
    save();
  },

  summary: {
    drones: list => hangar.summary(list),
    restaurants(list) {
      if (!list.length) return "You don't have a restaurant yet. Buy one from its card on the map, or open one with + Business.";
      const sum = f => list.reduce((s, b) => s + f(b), 0), pay = sum(b => businesses.perDay(b) * chefs.share(b));
      return `${list.length} restaurant${list.length === 1 ? "" : "s"}: about $${commas(Math.round(sum(staff.income)))} a day from their own customers${pay ? `, after $${commas(Math.round(pay))} to chefs` : ""}. Deliveries come on top.`;
    },
    drivers(all) {
      const list = all.filter(c => !c.empty);
      if (!list.length) return "You have no drivers.";
      const crashes = list.reduce((s, c) => s + staff.record(c).crashes, 0), risky = list.filter(c => ["reckless", "speeder"].includes(c.habit)).length;
      return `${list.length} driver${list.length === 1 ? "" : "s"}, ${crashes} crash${crashes === 1 ? "" : "es"} in all. ${risky || "None"} ${risky === 1 ? "is" : "are"} reckless or speeding.`;
    }
  },
  notes: {
    drones: () => hangar.note(),
    restaurants: () => `A new chef has a ${CHEF_LUCK * 100}% chance of 4–5 stars, and takes ${CHEF_SHARE * 100}% of the income per star. Chefs can be fired at 1–3 stars.`,
    drivers: () => `Firing costs $${COST.driver} for a new driver with a random style, or nothing if they are waiting for a taxi. Drivers quit after about ${DRIVER_STAYS_DAYS} days on average. A warning improves the style ${WARNING_WORKS * 100}% of the time.`
  },

  /* Enter or clicking away keeps the new name, Escape leaves it as it was */
  startRename(who, cell, naming) {
    this.endRename(true);
    const { input } = cell, was = naming.now(who);
    this.editing = { who, cell, naming, was };
    input.value = was;
    cell.td.classList.add("editing");
    input.focus(); input.select();
  },
  endRename(keep) {
    if (!this.editing) return;
    const { who, cell, naming, was } = this.editing, name = cell.input.value.trim().replace(/\s+/g, " ");
    this.editing = null;                                    // first, as hiding the box fires blur
    cell.td.classList.remove("editing");
    if (keep && name && name !== was && naming.now(who) === was) naming.set(who, name);        // still the same chef
    this.draw();
  },

  show(tab) {
    this.endRename(true);
    this.tab = tab;
    for (const b of $("report-tabs").children) b.setAttribute("aria-pressed", String(b.dataset.tab === tab));
    $("report").classList.toggle("wide", tab !== "fleet");
    $("report-fleet").hidden = tab !== "fleet";
    $("report-staff").hidden = tab === "fleet";
    this.rows.clear();
    $("staff-rows").replaceChildren();
    if (tab !== "fleet") this.head();
    this.draw();
  },
  head() {
    const sort = this.sort[this.tab], tr = document.createElement("tr");
    this.columns[this.tab].forEach(([title], i) => {
      const th = document.createElement("th"), b = document.createElement("button");
      th.scope = "col";
      if (sort.by === i) th.ariaSort = sort.down ? "descending" : "ascending";
      b.textContent = title + (sort.by === i ? sort.down ? " ▾" : " ▴" : "");
      b.title = `Sort by ${title.toLowerCase()}`;
      b.onclick = () => {
        this.sort[this.tab] = { by: i, down: sort.by === i ? !sort.down : i > 0 };
        this.head();
        this.draw();
      };
      th.append(b);
      tr.append(th);
    });
    tr.append(document.createElement("td"));
    $("staff-head").replaceChildren(tr);
  },
  /* Rows stay the same elements from one drawing to the next, or a click could fall between two of them */
  draw() {
    if (this.tab === "fleet" || $("report").hidden) return;
    const { tab } = this, list = this.list(tab), { by, down } = this.sort[tab], value = this.columns[tab][by][1];
    setText("staff-summary", this.summary[tab](list));
    this.drawWaiting();
    hangar.draw(tab === "drones");
    poach.draw(tab === "restaurants");
    setText("staff-note", this.notes[tab]());
    $("staff-table").hidden = $("staff-note").hidden = !list.length;
    const order = list.map(who => [who, value(who)]).sort(([, a], [, b]) => (typeof a === "string" ? a.localeCompare(b) : a - b) * (down ? -1 : 1)).map(([who]) => who);
    for (const who of this.rows.keys()) if (!order.includes(who)) { this.rows.get(who).tr.remove(); this.rows.delete(who); }
    order.forEach((who, i) => {
      const row = this.rows.get(who) || this.addRow(who);
      this.columns[tab].forEach(([, , look, naming], n) => {
        const [text, small, kind = ""] = look(who), { big, little, td } = row.cells[n];
        if (big.textContent !== String(text)) big.textContent = text;
        if (little.textContent !== small) little.textContent = small;
        const looks = this.editing && this.editing.cell.td === td ? `${kind} editing`.trim() : kind;
        if (td.className !== looks) td.className = looks;
        if (naming) row.cells[n].pen.hidden = !naming.now(who);
      });
      if (row.tick) row.tick.checked = hangar.picked.has(who);
      const acts = this.actions[tab](who);
      row.buttons.forEach((b, n) => { if (!acts[n]) b.hidden = true; });
      acts.forEach(([text, act, off, sure], n) => {
        const b = row.buttons[n];
        if (b.textContent !== text) b.textContent = text;
        b.hidden = false; b.disabled = !!off; b.onclick = act && (() => { act(); this.draw(); });
        b.classList.toggle("sure", !!sure);
      });
      if (!this.editing && $("staff-rows").children[i] !== row.tr) $("staff-rows").insertBefore(row.tr, $("staff-rows").children[i] || null);
    });
  },
  addRow(who) {
    const tr = document.createElement("tr"), place = this.tab === "restaurants" ? who : who.marker;
    const cells = this.columns[this.tab].map(([, , , naming], i) => {
      const td = document.createElement("td"), big = document.createElement(i === 0 && place ? "button" : "span"), little = document.createElement("small");
      if (i === 0 && place) { big.title = "Find on the map"; big.onclick = () => { showReport(false); tooltip.goTo(place); }; }
      const cell = { td, big, little };
      td.append(big);
      if (naming) {
        const pen = cell.pen = document.createElement("button"), input = cell.input = document.createElement("input");
        pen.className = "pen"; pen.textContent = "✎"; pen.title = pen.ariaLabel = `Change the ${naming.what}'s name`;
        pen.onclick = () => this.startRename(who, cell, naming);
        Object.assign(input, { maxLength: naming.most, ariaLabel: pen.title, autocomplete: "off", spellcheck: false });
        input.onblur = () => { if (this.editing && this.editing.cell === cell) this.endRename(true); };
        input.onkeydown = e => {
          e.stopPropagation();                               // Escape would close the report too
          if (e.key === "Enter" || e.key === "Escape") this.endRename(e.key === "Enter");
        };
        td.append(pen, input);
      }
      td.append(little);
      tr.append(td);
      return cell;
    });
    const tick = this.tab === "drones" ? hangar.tickBox(who) : null;
    if (tick) cells[0].td.prepend(tick);
    const last = document.createElement("td"), buttons = [0, 1].map(() => { const b = document.createElement("button"); b.hidden = true; return b; });
    last.className = "do";
    last.append(...buttons);
    tr.append(last);
    const row = { tr, cells, buttons, tick };
    this.rows.set(who, row);
    return row;
  },
  /* Called once by game.js when everything has loaded */
  listen() {
    for (const b of $("report-tabs").children) b.onclick = () => this.show(b.dataset.tab);
    $("staff-tier").replaceChildren(...[0, 1].map(t => new Option(`${TAXI_TIERS[t].name[0].toUpperCase()}${TAXI_TIERS[t].name.slice(1)} ($${Car.priceOf(t)})`, t)));
    $("staff-hire").onclick = () => { turnover.hireAll(); this.draw(); };
    $("staff-tier").onchange = e => { this.tier = +e.target.value; this.draw(); };
  }
};
