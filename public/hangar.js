/* The Drones tab of the report: versions, ages and crash risk, and retiring drones or replacing them with new ones of any version */

const hangar = {
  picked: new Set(), version: 3, days: 10, asking: null, checks: null,          // days: to tick those at least this old. version: of the replacements. asking: waiting for a second click.

  list(v) { return v ? drones.filter(d => d.version === v) : drones; },
  get old() { return drones.filter(d => d.ageDays >= this.days); },
  /* Percent, as on the card */
  risk: (d, weather) => weather === "rain" && d.rainproof ? settings.rain.lightning : d.crashChance(weather),
  ageText: days => days < 1 ? "New today" : `${Math.floor(days)} day${days < 2 ? "" : "s"}`,
  risky: d => d.ageDays >= (1 - STORM_RISK.start) / STORM_RISK.perDay * 2,        // twice the age that the settings give the chances for
  average: (list, f) => list.length ? list.reduce((sum, d) => sum + f(d), 0) / list.length : 0,

  summary(list) {
    if (!list.length) return "You have no drones.";
    const lost = list.reduce((sum, d) => sum + this.risk(d, "wind"), 0) / 100;
    return `${list.length} drone${list.length === 1 ? "" : "s"}, ${this.average(list, d => d.ageDays).toFixed(1)} days old on average. With all of them in the air, a spell of high wind would bring down about ${lost.toFixed(1)}.`;
  },
  note: () => `Max speed is in knots, in still air: a tailwind adds to it and a headwind slows a drone down. Crash risk is for each shower or spell of high wind (${HIGH_WIND_MPH} mph) that catches a drone in the air. It grows with age, up to ${STORM_RISK.most / STORM_RISK.start} times that of a new one. v4 flies through the rain, where only lightning (${percent(settings.rain.lightning)} a shower at any age) and sleet can bring it down. Lightning can also strike the others on their way to shelter.`,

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
  },
  /* A tick box in front of a drone's name */
  tickBox(d) {
    const box = document.createElement("input");
    box.type = "checkbox"; box.ariaLabel = `Drone ${d.number}`;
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
    $("hangar-versions").replaceChildren(...this.checks.map(c => c.tr));
    $("hangar-version").replaceChildren(...Array.from({ length: DRONE_VERSIONS }, (_, i) => new Option(`v${i + 1} ($${commas(dronePrice(i + 1))})`, i + 1)));
    $("hangar-version").value = this.version;
    $("hangar-version").onchange = e => { this.version = +e.target.value; this.asking = null; staff.draw(); };
    const days = $("hangar-days");
    days.value = this.days;
    days.oninput = () => { if (days.value !== "" && days.validity.valid) { this.days = +days.value; staff.draw(); } };
    days.onblur = () => { days.value = this.days; };          // back to the last one that made sense
    days.onkeydown = e => { if (e.key !== "Escape") e.stopPropagation(); if (e.key === "Enter") this.pickOld(); };
    $("hangar-old").onclick = () => this.pickOld();
    $("hangar-retire").onclick = () => this.act("retire");
    $("hangar-replace").onclick = () => this.act("replace");
  }
};
