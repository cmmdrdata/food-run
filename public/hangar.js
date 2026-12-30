/* The Drones tab of the report: versions, ages and crash risk, and retiring drones or replacing them with new ones of any version */

const MOST_CRASHED = 100;                           // on the list of crashed ones

const hangar = {
  picked: new Set(), version: 3, days: 10, asking: null, checks: null,          // days: to tick those at least this old. version: of the replacements. asking: waiting for a second click.

  list(v) { return v ? drones.filter(d => d.version === v) : drones; },
  get old() { return drones.filter(d => d.ageDays >= this.days); },
  /* Percent, as on the card */
  risk: (d, weather) => weather === "rain" && d.rainproof ? settings.rain.lightning : d.crashChance(weather),
  ageText: days => days < 1 ? "New today" : `${Math.floor(days)} day${days < 2 ? "" : "s"}`,
  risky: d => d.ageDays >= (1 - STORM_RISK.start) / STORM_RISK.perDay * 2,        // twice the age that the settings give the chances for
  average: (list, f) => list.length ? list.reduce((sum, d) => sum + f(d), 0) / list.length : 0,

  // --- Crashed drones: kept on a list until the player replaces them or takes them off it ---
  crashed: [],                                       // { number, version, cause, place, at, deliveries } the latest first. at: hours on the clock
  addCrash(d, cause) {
    this.crashed.unshift({ number: d.number, version: d.version, cause, place: this.placeOf(d.pos), at: day.elapsed, deliveries: d.done });
    this.crashed.length = Math.min(this.crashed.length, MOST_CRASHED);
    droneManager.crashed(cause);
  },
  /* Roughly where: the closest street with a name */
  placeOf(p) {
    if (rides.outside(p) > 100) return `Off the map, ${(rides.outside(p) / 1609.34).toFixed(1)} miles out`;
    const street = Roads.segs[Roads.snap(p, true).seg].name, over = inWater(p) ? "Over water" : onIsland(p) ? `On ${ISLAND.name}` : "";
    return street ? `${over ? `${over}, near` : "Near"} ${street}` : over || "By an unnamed road";
  },
  restore(saved) {
    this.crashed = !Array.isArray(saved) ? [] : saved.filter(c => c && Number.isFinite(c.number) && dronePrice(c.version) > 0 && c.version <= DRONE_VERSIONS)
      .map(c => ({ number: c.number, version: c.version, cause: String(c.cause), place: String(c.place), at: +c.at || 0, deliveries: +c.deliveries || 0, ...(typeof c.missed === "boolean" && { missed: c.missed }) })).slice(0, MOST_CRASHED);
  },
  forget(list) { this.crashed = this.crashed.filter(c => !list.includes(c)); save(); },
  /* Buys a new one of the same version for each, as far as the money and the room at the bases go. Returns the ones it replaced. */
  rebuy(list) {
    const done = [];
    spreadDrones();
    for (const c of list) {
      const base = roomiestBase(), price = dronePrice(c.version);
      if (!base || cash < price) break;
      cash -= price;
      drones.push(new Drone(base, { version: c.version }));
      done.push(c);
    }
    if (!done.length) return done;
    sortDrones();
    stats.drawn = 0;
    news.add(done.length === 1 ? `🚁 ${droneName(done[0].number)} was replaced with a new v${done[0].version}: say hello to ${droneName(Math.max(...drones.map(d => d.number)))}.` : `🚁 Replaced ${done.length} crashed drones.`);
    this.forget(done);
    return done;
  },
  /* What the two small tables are sorted by, and what each of their columns sorts on */
  crashSort: { by: 3, down: true }, versionSort: { by: 0, down: false },
  crashValues: [c => droneName(c.number), c => c.version, c => c.cause.includes("lightning") ? "Struck by lightning" : `Crashed ${c.cause}`, c => c.at, c => c.place],
  versionValues: [v => v, v => hangar.list(v).length, v => DRONE_KNOTS[v - 1], v => hangar.average(hangar.list(v), d => d.ageDays), v => Math.max(...hangar.list(v).map(d => d.ageDays)),
    v => hangar.average(hangar.list(v), d => hangar.risk(d, "rain")), v => hangar.average(hangar.list(v), d => hangar.risk(d, "wind"))],
  agoText(c) { const h = Math.max(0, day.elapsed - c.at); return h < 1 ? "Just now" : h < 24 ? `${Math.floor(h)}h ago` : `${Math.floor(h / 24)} day${h < 48 ? "" : "s"} ago`; },
  drawCrashed(on) {
    const list = this.crashed, n = list.length, room = landingSpots() - drones.length, all = list.reduce((sum, c) => sum + dronePrice(c.version), 0);
    $("crashed").hidden = !on || !n;
    if ($("crashed").hidden) return;
    const versions = Array.from({ length: DRONE_VERSIONS }, (_, i) => [i + 1, list.filter(c => c.version === i + 1).length]).filter(([, k]) => k).map(([v, k]) => `${k} v${v}`).join(", ");
    setText("crashed-title", `💥 ${n} crashed drone${n === 1 ? "" : "s"}: ${versions}`);
    setText("crashed-replace", `Replace all: $${commas(all)}`);
    $("crashed-replace").disabled = cash < all || room < n;
    $("crashed-replace").title = room < n ? `Your bases only have room for ${Math.max(0, room)} more` : cash < all ? `You need $${commas(all - cash)} more` : "";
    for (const [c, row] of this.crashRows) if (!list.includes(c)) { row.tr.remove(); this.crashRows.delete(c); }
    staff.sorted(list, this.crashValues[this.crashSort.by], this.crashSort.down).forEach((c, i) => {
      const row = this.crashRows.get(c) || this.addCrashRow(c), price = dronePrice(c.version), ago = this.agoText(c);
      if (row.ago.textContent !== ago) row.ago.textContent = ago;
      row.buy.disabled = room < 1 || cash < price;
      row.buy.title = room < 1 ? "Your bases are full" : cash < price ? `You need $${commas(price - cash)} more` : "";
      if ($("crashed-rows").children[i] !== row.tr) $("crashed-rows").insertBefore(row.tr, $("crashed-rows").children[i] || null);
    });
  },
  crashRows: new Map(),
  addCrashRow(c) {
    const tr = document.createElement("tr"), cell = (text, small) => {
      const td = tr.insertCell(), little = document.createElement("small");
      little.textContent = small;
      td.append(text, little);
      return little;
    };
    cell(droneName(c.number), `${c.deliveries} deliver${c.deliveries === 1 ? "y" : "ies"}`);
    cell(`v${c.version}`, "");
    cell(c.cause.includes("lightning") ? "Struck by lightning" : `Crashed ${c.cause}`, "");
    const ago = tr.insertCell();
    cell(c.place, "");
    const last = tr.insertCell(), buy = document.createElement("button"), remove = document.createElement("button");
    last.className = "do";
    buy.textContent = `Replace: $${commas(dronePrice(c.version))}`;
    buy.onclick = () => { this.rebuy([c]); staff.draw(); };
    remove.textContent = "Remove"; remove.title = "Take it off this list";
    remove.onclick = () => { this.forget([c]); staff.draw(); };
    last.append(buy, remove);
    const row = { tr, ago, buy };
    this.crashRows.set(c, row);
    return row;
  },

  summary(list) {
    if (!list.length) return "You have no drones.";
    const lost = list.reduce((sum, d) => sum + this.risk(d, "wind"), 0) / 100;
    return `${list.length} drone${list.length === 1 ? "" : "s"}, ${this.average(list, d => d.ageDays).toFixed(1)} days old on average. With all of them in the air, a spell of high wind would bring down about ${lost.toFixed(1)}.`;
  },
  note: () => `Today is ${firmware.today}. The latest firmware is ${firmware.name(firmware.latest)}: a new one comes out every ${RELEASE_HOURS / 24} days, and a drone more than ${MOST_SKIPPED} behind has to update, for ${UPDATE_SECONDS / 60} minutes at a base, before it takes more orders. When orders pile up, v${SMART_CHARGING} and newer drones charge to ${CHARGE_LIMIT * 100}% before they leave; otherwise a drone leaves with just enough. Max speed is in knots, in still air: a tailwind adds to it and a headwind slows a drone down. Crash risk is for each shower or spell of high wind (${HIGH_WIND_MPH} mph) that catches a drone in the air. It grows with age, up to ${STORM_RISK.most / STORM_RISK.start} times that of a new one. v4 and v5 fly through the rain, where only lightning (${percent(settings.rain.lightning)} a shower at any age) and sleet can bring it down. Lightning can also strike the others on their way to shelter.`,

  pick(list, on) {
    for (const d of list) if (on) this.picked.add(d); else this.picked.delete(d);
    this.asking = null;
    staff.draw();
  },
  /* Only those, whatever was ticked before */
  pickOld() {
    this.picked.clear();
    this.pick(this.old, true);
  },
  get chosen() { return drones.filter(d => this.picked.has(d)); },
  /* What replacing them costs, less what the old ones sell for */
  cost(list) { return list.reduce((sum, d) => sum + dronePrice(this.version) - d.resale, 0); },
  /* A second click, as there is no undo. Only counts for the same drones and the same version. */
  sure(what) { const a = this.asking; return !!a && a.what === what && performance.now() < a.until && a.list.length === this.chosen.length && a.list.every(d => this.picked.has(d)); },
  act(what) {
    const list = this.chosen;
    if (!list.length || (what === "replace" && cash < this.cost(list))) return;
    if (!this.sure(what)) { this.asking = { what, list, until: performance.now() + 5000 }; staff.draw(); return; }
    this.asking = null;
    this.picked.clear();
    const n = `${list.length} drone${list.length === 1 ? "" : "s"}`;
    if (what === "retire") {
      const back = list.reduce((sum, d) => sum + d.resale, 0);
      sell(drones, list);
      news.add(`🚁 Retired ${n} for $${commas(back)}.`);
    } else {
      list.forEach(d => d.swap(this.version));
      sortDrones();
      stats.drawn = 0;
      news.add(`🚁 Replaced ${n} with new v${this.version}s.`);
      save();
    }
    staff.draw();
  },

  draw(on) {
    this.drawCrashed(on);
    $("hangar").hidden = !on || !drones.length;
    for (const d of this.picked) if (!drones.includes(d)) this.picked.delete(d);
    if ($("hangar").hidden) return;
    const list = this.chosen, n = list.length, cost = this.cost(list), back = list.reduce((sum, d) => sum + d.resale, 0);
    const old = this.old.length;
    setText("hangar-old", old ? `Tick ${old === 1 ? "that 1 drone" : `those ${old} drones`}` : "No drones that old");
    $("hangar-old").disabled = !old;
    setText("hangar-count", n ? `${n} ticked` : "Tick some drones");
    setText("hangar-retire", this.sure("retire") ? "Click again" : n ? `Retire: get $${commas(back)}` : "Retire");
    setText("hangar-replace", this.sure("replace") ? "Click again" : !n ? "Replace" : cost < 0 ? `Replace: get $${commas(-cost)}` : `Replace: $${commas(cost)}`);
    $("hangar-retire").disabled = !n;
    $("hangar-replace").disabled = !n || cash < cost;
    $("hangar-replace").title = n && cash < cost ? `You need $${commas(cost - cash)} more` : "The old ones are traded in";
    for (const what of ["retire", "replace"]) $(`hangar-${what}`).classList.toggle("sure", this.sure(what));
    this.checks.forEach(({ tr, box, cells }, i) => {
      const all = this.list(i + 1), ticked = all.filter(d => this.picked.has(d)).length;
      tr.hidden = !all.length;
      if (!all.length) return;
      box.checked = ticked === all.length; box.indeterminate = ticked > 0 && ticked < all.length;
      const show = [all.length, `${+all[0].topKnots.toFixed(1)} kn`, this.ageText(this.average(all, d => d.ageDays)), this.ageText(Math.max(...all.map(d => d.ageDays))),
        percent(this.average(all, d => this.risk(d, "rain"))), percent(this.average(all, d => this.risk(d, "wind")))];
      cells.forEach((td, n) => { if (td.textContent !== String(show[n])) td.textContent = show[n]; });
    });
    const { by, down } = this.versionSort, rows = $("hangar-versions");
    staff.sorted(this.checks.map((_, i) => i + 1).filter(v => this.list(v).length), this.versionValues[by], down).forEach((v, i) => {
      const { tr } = this.checks[v - 1];
      if (rows.children[i] !== tr) rows.insertBefore(tr, rows.children[i] || null);
    });
  },
  /* A tick box in front of a drone's name */
  tickBox(d) {
    const box = document.createElement("input");
    box.type = "checkbox"; box.ariaLabel = droneName(d.number);
    box.onchange = () => this.pick([d], box.checked);
    return box;
  },
  /* Called once by game.js when everything has loaded */
  listen() {
    this.checks = Array.from({ length: DRONE_VERSIONS }, (_, i) => {
      const tr = document.createElement("tr"), th = document.createElement("th"), label = document.createElement("label"), box = document.createElement("input");
      box.type = "checkbox";
      box.onchange = () => this.pick(this.list(i + 1), box.checked);
      label.append(box, ` All v${i + 1}`);
      th.scope = "row"; th.append(label);
      const cells = Array.from({ length: 6 }, () => document.createElement("td"));
      tr.append(th, ...cells);
      return { tr, box, cells };
    });
    staff.headings($("hangar-head"), ["Version", "Drones", "Max speed", "Average age", "Oldest", "Crash in rain", "Crash in high wind"], this.versionSort);
    staff.headings($("crashed-head"), ["Drone", "Version", "What happened", "When", "Where"], this.crashSort, true);
    $("hangar-versions").replaceChildren(...this.checks.map(c => c.tr));
    $("hangar-version").replaceChildren(...Array.from({ length: DRONE_VERSIONS }, (_, i) => new Option(`v${i + 1} ($${commas(dronePrice(i + 1))})`, i + 1)));
    $("hangar-version").value = this.version;
    $("hangar-version").onchange = e => { this.version = +e.target.value; this.asking = null; staff.draw(); };
    const days = $("hangar-days");
    days.value = this.days;
    days.oninput = () => { if (days.value !== "" && days.validity.valid) { this.days = +days.value; staff.draw(); } };
    days.onblur = () => { days.value = this.days; };          // back to the last one that made sense
    days.onkeydown = e => { if (e.key !== "Escape") e.stopPropagation(); if (e.key === "Enter") this.pickOld(); };
    $("crashed-replace").onclick = () => { this.rebuy([...this.crashed]); staff.draw(); };
    $("crashed-clear").onclick = () => { this.forget(this.crashed); staff.draw(); };
    $("hangar-old").onclick = () => this.pickOld();
    $("hangar-retire").onclick = () => this.act("retire");
    $("hangar-replace").onclick = () => this.act("replace");
  }
};
