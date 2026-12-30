/* A manager for the player's drones, hired on the Managers tab of the report. They replace a crashed drone with a new one of the
   same version, at once. How many of them they get to depends on their stars. The player can replace the ones they miss. */

const DRONE_REPORT_NEW = 8;                          // the latest ones, listed in their report
/* What they have done. hours: from crash to replacement, for all of them together; versions: how many of each were bought */
const newDroneWork = () => ({ from: day.elapsed, replaced: 0, missed: 0, spent: 0, hours: 0, income: 0, wind: 0, lightning: 0, rain: 0, battery: 0, versions: Array(DRONE_VERSIONS).fill(0), list: [] });

const droneManager = {
  hired: null, sureUntil: 0, owed: 0,     // hired: { name, stars, since, cost, work }, cost: what they have been paid so far. owed: cents
  hire(who) {
    if (this.hired || !drones.length && !hangar.crashed.length) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newDroneWork() };
    for (const c of hangar.crashed) delete c.missed;         // a new one looks at all of them again
    this.owed = 0;
    news.add(`🧑‍💼 🚁 ${this.hired.name} now manages your drones ${starText(this.hired.stars)}, and will replace ${percentText(skillOf(this.hired, "replaces"))} of the ones that crash.`);
    save();
  },
  /* After a second click */
  letGo() {
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; return; }
    this.sureUntil = 0;
    news.add(`👋 ${this.hired.name} no longer manages your drones.`);
    this.hired = null;
    save();
  },
  /* A drone was paid for a delivery */
  earned(pay) {
    if (!this.hired) return;
    this.hired.work.income += pay;
    this.owed += pay * skillOf(this.hired, "share");
    const part = Math.floor(this.owed + 1e-6);
    if (!part) return;
    this.owed = Math.max(0, this.owed - part);
    this.hired.cost += part;
    payExpense(part);
  },
  crashed(cause) {
    if (this.hired) this.hired.work[["wind", "lightning", "battery"].find(k => cause.includes(k)) || "rain"]++;
  },
  /* The crashed ones they will replace. c.missed: true or false once they have looked at it */
  todo() { return hangar.crashed.filter(c => !c.missed); },
  /* What keeps them from replacing the ones on the list */
  get stuck() {
    const list = this.todo();
    return !list.length ? "" : !bases.length || drones.length >= landingSpots() ? "your bases are full" : list.every(c => cash < dronePrice(c.version)) ? "not enough cash" : "";
  },
  update() {
    if (!this.hired || !hangar.crashed.length) return;
    const { work } = this.hired, missed = [];
    for (const c of hangar.crashed) if (c.missed === undefined && (c.missed = Math.random() >= skillOf(this.hired, "replaces"))) missed.push(c);
    if (missed.length) {
      work.missed += missed.length;
      news.add(`🤷 ${this.hired.name} missed ${missed.length === 1 ? droneName(missed[0].number) : `${missed.length} crashed drones`}. You can replace ${missed.length === 1 ? "it" : "them"} on the Drones tab.`);
      save();
    }
    if (this.stuck) return;
    const c = this.todo().findLast(c => cash >= dronePrice(c.version)), had = cash;       // the one that has waited longest
    if (!c || !hangar.rebuy([c]).length) return;
    const cost = had - cash, hours = day.elapsed - Math.max(c.at, this.hired.since);
    work.replaced++; work.spent += cost; work.hours += hours; work.versions[c.version - 1]++;
    work.list.unshift({ at: day.elapsed, old: c.number, now: Math.max(...drones.map(d => d.number)), version: c.version, cause: c.cause, cost });
    work.list.splice(DRONE_REPORT_NEW);
    save();
  },
  rows() {
    const { work: w, cost } = this.hired, money = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.floor(n)))}`, left = this.todo().length, looked = w.replaced + w.missed, hours = w.replaced ? w.hours / w.replaced : 0;
    const crashes = [["high wind", w.wind], ["lightning", w.lightning], ["rain or sleet", w.rain], ["an empty battery", w.battery]].filter(([, n]) => n), total = crashes.reduce((sum, [, n]) => sum + n, 0);
    const flying = w.list.filter(r => drones.some(d => d.number === r.now && d.born === r.at)).length;
    return [
      ["Drones replaced", w.replaced ? `${commas(w.replaced)}: ${w.versions.map((n, i) => n ? `${n} v${i + 1}` : "").filter(Boolean).join(", ")}` : "None yet"],
      ["Missed, left for you", looked ? `${commas(w.missed)} (${Math.round(w.missed / looked * 100)}%)` : "None"],
      ["Still to replace", left ? `${left}${this.stuck ? `, ${this.stuck}` : ""}` : "None"],
      ["Average time to replace one", !w.replaced ? "–" : hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min on the clock` : `${hours.toFixed(1)} hours on the clock`],
      ["Crashes", total ? `${commas(total)}: ${crashes.map(([why, n]) => `${n} from ${why}`).join(", ")}` : "None"],
      ["Latest ones still flying", w.list.length ? `${flying} of ${w.list.length}` : "–"],
      ["Spent on new drones", money(w.spent)],
      ["Your drones took in", money(w.income)],
      ["Manager's pay, all time", money(cost)],
      ["Left after new drones and pay", money(w.income - w.spent - cost)]
    ];
  },
  draw(on) {
    const { hired } = this, part = managerCut(hired), sure = performance.now() < this.sureUntil, left = hangar.crashed;
    $("drone-manager").hidden = !on;
    $("drone-manager-report").hidden = !on || !hired;
    if (!on) return;
    const daily = `about $${commas(Math.round(stats.totals("drone").pay * payOf(hired)))} a day`;
    const first = left.length ? ` ${left.length === 1 ? "One is" : `${left.length} are`} waiting now: up to $${commas(left.reduce((sum, c) => sum + dronePrice(c.version), 0))}.` : "";
    setText("drone-manager-text", hired ? `🧑‍💼 🚁 ${hired.name} manages your drones for ${part} of what they take in: ${daily}, $${commas(Math.floor(hired.cost))} so far. You pay for the new drones.`
      : `🚁 No drone manager. One takes ${part} of what your drones take in (${daily} for 3 stars), and replaces ${percentText(MANAGER_SKILL.replaces[0])} to ${percentText(MANAGER_SKILL.replaces[4])} of the ones that crash with a new one of the same version, at once. You pay for the drones.${first}`);
    setText("drone-manager-button", hired ? sure ? "Click again" : "Let go" : "Hire a random drone manager");
    $("drone-manager-button").disabled = !hired && !drones.length && !left.length;
    $("drone-manager-button").classList.toggle("sure", !!hired && sure);
    if (!hired) return;
    setText("drone-manager-title", `📋 🧑‍💼 🚁 How ${hired.name} is doing ${starText(hired.stars)}`);
    setText("drone-manager-from", `Managing for ${manager.time(hired.since)}.`);
    fillRows("drone-manager-rows", this.rows());
    fillRows("drone-manager-new", hired.work.list.map(r => [timeAgo(r.at), `${droneName(r.now)}, v${r.version}`, `For ${droneName(r.old)}: ${r.cause.includes("lightning") ? "struck by lightning" : `crashed ${r.cause}`}`, `$${commas(r.cost)}`]));
    $("drone-manager-latest").hidden = !hired.work.list.length;
  },
  listen() { $("drone-manager-button").onclick = () => { if (this.hired) this.letGo(); else this.hire(); staff.draw(); }; },
  toSave() { return this.hired; },
  restore(s) {
    if (!s || typeof s.name !== "string" || !s.name) return;
    const work = newDroneWork(), was = s.work || {};
    for (const k in work) if (Number.isFinite(work[k]) && Number.isFinite(was[k])) work[k] = was[k];
    if (Array.isArray(was.versions)) work.versions = work.versions.map((n, i) => was.versions[i] | 0);
    if (Array.isArray(was.list)) work.list = was.list.filter(r => r && typeof r.cause === "string" && [r.at, r.old, r.now, r.version, r.cost].every(Number.isFinite)).slice(0, DRONE_REPORT_NEW);
    this.hired = { name: s.name, stars: starsOf(s.stars), since: +s.since || 0, cost: +s.cost || 0, work };
  }
};
