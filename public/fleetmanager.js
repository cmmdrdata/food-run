/* A manager for the player's taxis with drivers, hired on the Managers tab of the report. When a driver quits, good ones find a new one at once,
   and others only some hours later.
   The more stars they have, the more applicants they see for each job, and they pick the best. They also warn reckless and speeding drivers,
   as often as the player could, and the ones with more stars get through to more of them. */

const WARN_EVERY_HOURS = 0.25;                       // on the game clock, between two warnings: one driver at a time
const FLEET_REPORT_NEW = 8;                          // the latest ones, listed in their report
const HABIT_RANK = ["careful", "steady", "speeder", "reckless"];       // best first
/* What they have done. habits: how many drivers they hired of each; warned: warnings given; improved: how many of those worked;
   filled: empty taxis they found somebody for; vacant: the hours those had no driver, for all of them together */
const newFleetWork = () => ({ from: day.elapsed, hired: 0, filled: 0, vacant: 0, warned: 0, improved: 0, spent: 0, income: 0, habits: Object.fromEntries(HABIT_RANK.map(h => [h, 0])), list: [] });

const fleetManager = {
  hired: null, sureUntil: 0, owed: 0, warnAt: 0,                // hired: { name, stars, since, cost, work }, cost: what they have been paid so far. owed: cents
  mine: () => cars.filter(c => !c.auto),
  hire(who) {
    if (this.hired || !this.mine().length) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newFleetWork() };
    this.owed = 0;
    news.add(`🧑‍💼 🚖 ${this.hired.name} is now your fleet manager ${starText(this.hired.stars)}. They will find new drivers when yours quit, and warn the reckless and speeding ones.`);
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
  /* Hours until they get round to this taxi */
  wait(c) { return Math.max(0, skillOf(this.hired, "late") - (day.elapsed - Math.max(c.openSince ?? day.elapsed, this.hired.since))); },
  /* Somebody new for this taxi. old: who quit just before. Returns whether they found one. */
  fill(c, old) {
    if (!this.hired || this.wait(c) > 0 || cash < COST.driver) return false;
    payExpense(COST.driver);
    this.hired.work.filled++;
    this.hired.work.vacant += day.elapsed - Math.max(c.openSince ?? day.elapsed, this.hired.since);
    c.openSince = null;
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
  /* The ones to warn, those who have waited longest first. Steady drivers are left in peace. */
  toWarn: () => cars.filter(c => !c.auto && !c.needsDriver && !c.leaving && ["reckless", "speeder"].includes(c.habit) && !c.warningWait).sort((a, b) => (a.warnedAt ?? -1) - (b.warnedAt ?? -1)),
  warn() {
    if (day.elapsed < this.warnAt && this.warnAt - day.elapsed <= WARN_EVERY_HOURS) return;
    const [c] = this.toWarn();
    if (!c) return;
    this.warnAt = day.elapsed + WARN_EVERY_HOURS;
    const { work, name } = this.hired;
    work.warned++;
    if (c.warnDriver({ name, works: skillOf(this.hired, "warned") })) work.improved++;
  },
  update() {
    for (const c of cars) c.openSince = c.needsDriver && c.planned < 2 ? c.openSince ?? day.elapsed : null;
    if (!this.hired) return;
    this.warn();
    if (bench.length) return;         // those who are waiting go first: see turnover
    for (const c of turnover.need()) if (!this.wait(c) && !this.fill(c)) return;
  },
  rows() {
    const { work: w, cost } = this.hired, money = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.floor(n)))}`, open = turnover.need().length, hours = w.filled ? w.vacant / w.filled : 0;
    const still = w.list.filter(r => cars.some(c => c.number === r.taxi && c.driver === r.name && !c.needsDriver)).length;
    return [
      ["Drivers hired", w.hired ? commas(w.hired) : "None yet"],
      ["Average time to find a driver", !w.filled ? "–" : hours < 0.02 ? "Right away" : hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min on the clock` : `${hours.toFixed(1)} hours on the clock`],
      ["What they are like", HABIT_RANK.filter(h => w.habits[h]).map(h => `${w.habits[h]} ${{ careful: "careful", steady: "steady", speeder: "speeding", reckless: "reckless" }[h]}`).join(", ") || "–"],
      ["Warnings given", w.warned ? `${commas(w.warned)}: ${commas(w.improved)} worked` : "None yet"],
      ["Reckless or speeding drivers now", commas(cars.filter(c => !c.auto && !c.needsDriver && ["reckless", "speeder"].includes(c.habit)).length)],
      ["Latest ones still with you", w.list.length ? `${still} of ${w.list.length}` : "–"],
      ["Taxis without a driver now", !open ? "None" : cash < COST.driver ? `${open}, not enough cash` : `${open}, the next one gets a driver in ${Math.max(1, Math.ceil(Math.min(...turnover.need().map(c => this.wait(c)))))}h`],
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
    setText("fleet-manager-text", hired ? `🧑‍💼 🚖 ${hired.name} finds new drivers and warns the reckless and speeding ones, for ${part} of what your taxis with drivers take in: ${daily}, $${commas(Math.floor(hired.cost))} so far. You pay the $${COST.driver} for each new driver.`
      : `🚖 No fleet manager. One takes ${part} of what your taxis with drivers take in${n ? ` (${daily} for 3 stars)` : ""}, finds a new driver when one quits, and warns reckless and speeding ones. More stars means better drivers and warnings that work more often. With 4 or 5 stars a taxi gets a new driver at once; others take ${MANAGER_SKILL.late[2]} to ${MANAGER_SKILL.late[0]} hours. You pay the $${COST.driver} for each new driver.`);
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
