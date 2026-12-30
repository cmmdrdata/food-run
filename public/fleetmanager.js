/* A manager for the player's taxis with drivers, hired on the Managers tab of the report. When a driver quits, they find a new one at once.
   The more stars they have, the more applicants they see for each job, and they pick the best. */

const FLEET_REPORT_NEW = 8;                          // the latest ones, listed in their report
const HABIT_RANK = ["careful", "steady", "speeder", "reckless"];       // best first
/* What they have done. habits: how many drivers they hired of each */
const newFleetWork = () => ({ from: day.elapsed, hired: 0, spent: 0, income: 0, habits: Object.fromEntries(HABIT_RANK.map(h => [h, 0])), list: [] });

const fleetManager = {
  hired: null, sureUntil: 0, owed: 0,                // hired: { name, stars, since, cost, work }, cost: what they have been paid so far. owed: cents
  mine: () => cars.filter(c => !c.auto),
  hire(who) {
    if (this.hired || !this.mine().length) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newFleetWork() };
    this.owed = 0;
    news.add(`🧑‍💼 🚖 ${this.hired.name} is now your fleet manager ${starText(this.hired.stars)}, and will find new drivers when yours quit.`);
    save();
  },
  /* After a second click */
  letGo() {
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; return; }
    this.sureUntil = 0;
    news.add(`👋 ${this.hired.name} is no longer your fleet manager.`);
    this.hired = null;
    save();
  },
  /* A taxi was paid for food or a passenger */
  earned(c, pay) {
    if (!this.hired || c.auto) return;
    this.hired.work.income += pay;
    this.owed += pay * skillOf(this.hired, "share");
    const part = Math.floor(this.owed + 1e-6);
    if (!part) return;
    this.owed = Math.max(0, this.owed - part);
    this.hired.cost += part;
    payExpense(part);
  },
  /* The best of the applicants: { habit, quirk }. Without a manager, whoever comes along. */
  pick() {
    const all = Array.from({ length: this.hired ? skillOf(this.hired, "applicants") : 1 }, () => ({ habit: newHabit(), quirk: quirkOf() }));
    const score = a => HABIT_RANK.indexOf(a.habit) * 2 + (a.quirk === "none" ? 0 : 1);
    return all.reduce((best, a) => score(a) < score(best) ? a : best);
  },
  /* Somebody new for this taxi, now. old: who quit just before. Returns whether they found one. */
  fill(c, old) {
    if (!this.hired || cash < COST.driver) return false;
    payExpense(COST.driver);
    c.seat(this.pick());
    this.note(c);
    news.add(`🧑‍✈️ ${old ? `${old} quit. ` : ""}${this.hired.name} hired ${c.driver} for Taxi ${c.number}: ${HABITS[c.habit].text.toLowerCase()}.`, c.marker);
    save();
    return true;
  },
  /* For their report. Also for the ones they find after the player fires someone. */
  note(c) {
    if (!this.hired) return;
    const { work } = this.hired;
    work.hired++; work.spent += COST.driver; work.habits[c.habit]++;
    work.list.unshift({ at: day.elapsed, name: c.driver, taxi: c.number, habit: c.habit, quirk: c.quirk });
    work.list.splice(FLEET_REPORT_NEW);
  },
  /* The player gives a driver another name */
  rename(c, name) {
    const r = this.hired && this.hired.work.list.find(r => r.taxi === c.number && r.name === c.driver);
    if (r) r.name = name;
    c.driver = name;
    save();
  },
  update() {
    if (!this.hired || bench.length) return;         // those who are waiting go first: see turnover
    for (const c of turnover.need()) if (!this.fill(c)) return;
  },
  rows() {
    const { work: w, cost } = this.hired, money = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.floor(n)))}`, open = turnover.need().length;
    const still = w.list.filter(r => cars.some(c => c.number === r.taxi && c.driver === r.name && !c.needsDriver)).length;
    return [
      ["Drivers hired", w.hired ? commas(w.hired) : "None yet"],
      ["What they are like", HABIT_RANK.filter(h => w.habits[h]).map(h => `${w.habits[h]} ${{ careful: "careful", steady: "steady", speeder: "speeding", reckless: "reckless" }[h]}`).join(", ") || "–"],
      ["Latest ones still with you", w.list.length ? `${still} of ${w.list.length}` : "–"],
      ["Taxis without a driver now", open ? `${open}, not enough cash` : "None"],
      ["Spent on finding drivers", money(w.spent)],
      ["Taxis with drivers took in", money(w.income)],
      ["Manager's pay, all time", money(cost)],
      ["Left after hiring and pay", money(w.income - w.spent - cost)]
    ];
  },
  income: () => stats.totals("gas").pay + stats.totals("electric").pay,
  draw(on) {
    const { hired } = this, part = managerCut(hired), sure = performance.now() < this.sureUntil, n = this.mine().length;
    $("fleet-manager").hidden = !on;
    $("fleet-manager-report").hidden = !on || !hired;
    if (!on) return;
    const daily = `about $${commas(Math.round(this.income() * payOf(hired)))} a day`;
    setText("fleet-manager-text", hired ? `🧑‍💼 🚖 ${hired.name} finds new drivers for ${part} of what your taxis with drivers take in: ${daily}, $${commas(Math.floor(hired.cost))} so far. You pay the $${COST.driver} for each new driver.`
      : `🚖 No fleet manager. One takes ${part} of what your taxis with drivers take in${n ? ` (${daily} for 3 stars)` : ""}, and finds a new driver as soon as one quits. More stars means better drivers. You pay the $${COST.driver} for each new driver.`);
    setText("fleet-manager-button", hired ? sure ? "Click again" : "Let go" : "Hire a random fleet manager");
    $("fleet-manager-button").disabled = !hired && !n;
    $("fleet-manager-button").classList.toggle("sure", !!hired && sure);
    if (!hired) return;
    setText("fleet-manager-title", `📋 🧑‍💼 🚖 How ${hired.name} is doing ${starText(hired.stars)}`);
    setText("fleet-manager-from", `Managing for ${manager.time(hired.since)}.`);
    fillRows("fleet-manager-rows", this.rows());
    fillRows("fleet-manager-new", hired.work.list.map(r => [timeAgo(r.at), r.name, `Taxi ${r.taxi}`, [HABITS[r.habit].text, QUIRKS[r.quirk].text].filter(Boolean).join(", ")]));
    $("fleet-manager-latest").hidden = !hired.work.list.length;
  },
  listen() { $("fleet-manager-button").onclick = () => { if (this.hired) this.letGo(); else this.hire(); staff.draw(); }; },
  toSave() { return this.hired; },
  restore(s) {
    if (!s || typeof s.name !== "string" || !s.name) return;
    const work = newFleetWork(), was = s.work || {};
    for (const k in work) if (Number.isFinite(work[k]) && Number.isFinite(was[k])) work[k] = was[k];
    for (const h in work.habits) work.habits[h] = was.habits && was.habits[h] | 0;
    if (Array.isArray(was.list)) work.list = was.list.filter(r => r && typeof r.name === "string" && HABIT_RANK.includes(r.habit) && QUIRKS[r.quirk] && [r.at, r.taxi].every(Number.isFinite)).slice(0, FLEET_REPORT_NEW);
    this.hired = { name: s.name, stars: starsOf(s.stars), since: +s.since || 0, cost: +s.cost || 0, work };
  }
};
