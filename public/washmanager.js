/* A manager for all of the player's car washes, hired on the Managers tab of the report. Good ones buy supplies before a wash runs out, others
   only some time after it has had to close. */

const WASH_REPORT_REFILLS = 8;                       // the latest ones, listed in their report
/* What they have done. ranOut: how often a wash had to close for lack of supplies; reopened: how often they got one open again, and
   shut: the hours it was closed until then, for all of them together */
const newWashWork = () => ({ from: day.elapsed, mine: 0, customers: 0, refills: 0, spent: 0, utilities: 0, ranOut: 0, reopened: 0, shut: 0, income: 0, list: [] });

const hoursText = n => `${n} hour${n === 1 ? "" : "s"}`;

const washManager = {
  hired: null, sureUntil: 0,                         // hired: { name, stars, since, cost, work }, cost: what they have been paid so far
  mine: () => businesses.list.filter(b => b.kind === "wash"),
  share(b) { return this.hired && b.kind === "wash" ? skillOf(this.hired, "share") : 0; },
  hire(who) {
    if (this.hired || !this.mine().length) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newWashWork() };
    news.add(`🧑‍💼 🧽 ${this.hired.name} now manages your car washes ${starText(this.hired.stars)}, and will ${skillOf(this.hired, "late") ? `restock them about ${hoursText(skillOf(this.hired, "late"))} after they run out` : "keep them stocked"}.`);
    save();
  },
  /* After a second click */
  letGo() {
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; return; }
    this.sureUntil = 0;
    news.add(`👋 ${this.hired.name} no longer manages your car washes.`);
    this.hired = null;
    save();
  },
  update() {
    if (!this.hired) return;
    const late = skillOf(this.hired, "late");
    for (const w of this.mine()) {
      const shut = CarWashes.closed(w);
      if (shut && !Number.isFinite(w.outAt)) w.outAt = day.elapsed;
      const hours = shut ? day.elapsed - Math.max(w.outAt, this.hired.since) : 0;
      if (late && (!shut || hours < late)) continue;
      const low = Object.keys(SUPPLIES).filter(k => w.supplies[k] <= skillOf(this.hired, "refill"));
      if (!low.length) continue;
      const cost = CarWashes.refill(w, low, skillOf(this.hired, "price")), { work } = this.hired;
      if (!cost) continue;                           // not enough cash yet
      work.refills++; work.spent += cost;
      if (shut) { work.reopened++; work.shut += hours; }
      work.list.unshift({ at: day.elapsed, name: w.name, what: low.map(k => SUPPLIES[k].name).join(", "), cost });
      work.list.splice(WASH_REPORT_REFILLS);
      save();
    }
  },
  rows() {
    const { work: w, cost } = this.hired, hours = w.reopened ? w.shut / w.reopened : 0, mine = this.mine(), money = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.floor(n)))}`;
    const lowest = mine.flatMap(b => Object.keys(SUPPLIES).map(k => [b.supplies[k], SUPPLIES[k].name.toLowerCase(), b.name])).sort((a, b) => a[0] - b[0])[0];
    return [
      ["Cars washed", `${commas(w.mine + w.customers)}: ${commas(w.mine)} of yours, ${commas(w.customers)} customer${w.customers === 1 ? "" : "s"}`],
      ["Refills", commas(w.refills)],
      ["Spent on supplies", money(w.spent)],
      ["Water and electricity", money(w.utilities)],
      ["Times a wash ran out", commas(w.ranOut)],
      ["Average time to replace, after running out", !w.reopened ? "–" : hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min on the clock` : `${hours.toFixed(1)} hours on the clock`],
      ["Your car washes took in", money(w.income)],
      ["Manager's pay, all time", money(cost)],
      ["Left after costs and pay", money(w.income - w.spent - w.utilities - cost)],
      ["Saved on washing your own taxis", money(w.mine * (WASH_PRICE.other - WASH_PRICE.own))],
      ["Lowest stock now", lowest ? `${lowest[1]} at ${lowest[2]}, ${supplyPercent(lowest[0])}%` : "–"]
    ];
  },
  draw(on) {
    const { hired } = this, mine = this.mine(), part = managerCut(hired), sure = performance.now() < this.sureUntil;
    $("wash-manager").hidden = !on;
    $("wash-manager-report").hidden = !on || !hired;
    if (!on) return;
    const daily = `about $${commas(Math.round(mine.reduce((sum, b) => sum + businesses.perDay(b), 0) * payOf(hired)))} a day`;
    setText("wash-manager-text", hired ? `🧑‍💼 🧽 ${hired.name} manages your car washes for ${part} of their income: ${daily}, $${commas(Math.floor(hired.cost))} so far. You pay for supplies, water and electricity.`
      : `🧽 No car wash manager. One takes ${part} of the income of all your car washes${mine.length ? ` (${daily} for 3 stars)` : ""}, and buys supplies for you. With 4 or 5 stars they never run out; others let a wash close first, and restock it ${MANAGER_SKILL.late[2]} to ${MANAGER_SKILL.late[0]} hours later.`);
    setText("wash-manager-button", hired ? sure ? "Click again" : "Let go" : "Hire a random car wash manager");
    $("wash-manager-button").disabled = !hired && !mine.length;
    $("wash-manager-button").classList.toggle("sure", !!hired && sure);
    if (!hired) return;
    setText("wash-manager-title", `📋 🧑‍💼 🧽 How ${hired.name} is doing ${starText(hired.stars)}`);
    setText("wash-manager-from", `Managing for ${manager.time(hired.since)}.`);
    fillRows("wash-manager-rows", this.rows());
    fillRows("wash-manager-refills", hired.work.list.map(r => [timeAgo(r.at), r.name, r.what, `$${commas(r.cost)}`]));
    $("wash-manager-latest").hidden = !hired.work.list.length;
  },
  listen() { $("wash-manager-button").onclick = () => { if (this.hired) this.letGo(); else this.hire(); staff.draw(); }; },
  toSave() { return this.hired; },
  restore(s) {
    if (!s || typeof s.name !== "string" || !s.name) return;
    const work = newWashWork();
    for (const k in work) if (k !== "list" && s.work && Number.isFinite(s.work[k])) work[k] = s.work[k];
    if (s.work && Array.isArray(s.work.list)) work.list = s.work.list.filter(r => r && r.name && r.what && Number.isFinite(r.cost)).slice(0, WASH_REPORT_REFILLS);
    this.hired = { name: s.name, stars: starsOf(s.stars), since: +s.since || 0, cost: +s.cost || 0, work };
  }
};
/* Who gets a share of what a business takes in */
const bossOf = b => b.kind === "wash" ? washManager : b.kind === "station" ? stationManager : manager;
