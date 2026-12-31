/* A manager for the player's mechanics, hired on the Managers tab of the report. When a mechanic quits, they hire another for the same shift: good ones
   at once, others some hours later. Mechanics stay longer with 4 or 5 stars. Those the player lets go aren't replaced. */

const MECHANIC_MANAGER_PAY = 25;                     // dollars a day for each star
const MECHANIC_MANAGER_KEEPS = [1, 1, 1, 1.25, 1.5];       // times the usual time that a mechanic stays
const MECHANIC_REPORT_HIRES = 8;
const newMechanicWork = () => ({ hires: 0, vacant: 0, list: [] });      // vacant: hours that those shifts had nobody, for all of them together

const mechanicManager = {
  hired: null, sureUntil: 0, due: 0,                 // hired: { name, stars, since, cost, work }. due: cents of their pay
  open: [],                                          // shifts of mechanics who quit: { shift, who, at }
  pay: hired => MECHANIC_MANAGER_PAY * (hired ? hired.stars : USUAL_MANAGER),
  keeps() { return this.hired ? MECHANIC_MANAGER_KEEPS[this.hired.stars - 1] : 1; },
  hire(who) {
    if (this.hired) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newMechanicWork() };
    const late = skillOf(this.hired, "late");
    news.add(`🧑‍💼 🧑‍🔧 ${this.hired.name} now manages your mechanics ${starText(this.hired.stars)}, and will hire a new one ${late ? `about ${hoursText(late)} after one quits` : "as soon as one quits"}.`);
    save();
  },
  /* After a second click */
  letGo() {
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; return; }
    this.sureUntil = 0;
    news.add(`👋 ${this.hired.name} no longer manages your mechanics.`);
    this.hired = null;
    save();
  },
  quit(m) { this.open.push({ shift: mechanics.shiftOf(m), who: m.name, at: day.elapsed }); },
  /* A new mechanic takes the place of the first one who quit */
  take() { return this.open.shift() || null; },
  since(o) { return day.elapsed - Math.max(o.at, this.hired.since); },
  wait(o) { return Math.max(0, skillOf(this.hired, "late") - this.since(o)); },
  update(dt) {
    while (this.open.length && jobs.crew.length + this.open.length > jobs.mostMechanics) this.open.pop();      // fewer vehicles need fewer mechanics
    if (!this.hired) return;
    this.due += this.pay(this.hired) * dt / day.seconds;
    const whole = Math.floor(this.due);
    if (whole) { this.due -= whole; this.hired.cost += whole; payExpense(whole); }
    const o = this.open[0];
    if (!o || this.wait(o) || !jobs.canHire) return;
    const { work } = this.hired, vacant = this.since(o), m = jobs.hire();
    if (!m) return;
    work.hires++; work.vacant += vacant;
    work.list.unshift({ at: day.elapsed, name: m.name, instead: o.who, shift: m.shift });
    work.list.splice(MECHANIC_REPORT_HIRES);
    save();
  },
  rows() {
    const { work: w, cost } = this.hired, hours = w.hires ? w.vacant / w.hires : 0, gaps = mechanics.empty(), next = this.open.length ? Math.ceil(this.wait(this.open[0])) : 0;
    return [
      ["Mechanics hired", w.hires ? commas(w.hires) : "None yet"],
      ["Average time to replace one", !w.hires ? "–" : hours < 0.02 ? "Right away" : hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min on the clock` : `${hours.toFixed(1)} hours on the clock`],
      ["Places to fill now", !this.open.length ? "None" : next ? `${this.open.length}, hires in ${next}h` : cash < MECHANIC.wage ? `${this.open.length}, waiting for $${MECHANIC.wage}` : `${this.open.length}, hiring now`],
      ["Shifts with nobody", gaps.length ? gaps.map(i => mechanics.hoursText(i)).join(", ") : "None"],
      ["A mechanic stays about", `${Math.round(settings.mechanics.stays * this.keeps())} days`],
      ["Manager's pay, all time", `$${commas(Math.floor(cost))}`]
    ];
  },
  draw(on) {
    const { hired } = this, sure = performance.now() < this.sureUntil, n = jobs.crew.length, gone = this.open.length;
    $("mechanic-manager").hidden = !on;
    $("mechanic-manager-report").hidden = !on || !hired;
    if (!on) return;
    setText("mechanic-manager-text", hired ? `🧑‍💼 🧑‍🔧 ${hired.name} manages your ${n} mechanic${n === 1 ? "" : "s"} for $${this.pay(hired)} a day, $${commas(Math.floor(hired.cost))} so far. ${gone ? `${gone} place${gone === 1 ? "" : "s"} to fill.` : "Nobody needs replacing."}`
      : `🧑‍🔧 No mechanic manager. One costs $${MECHANIC_MANAGER_PAY} a day for each star. When a mechanic quits, they hire another for the same shift: at once with 4 or 5 stars, others after ${MANAGER_SKILL.late[2]} to ${MANAGER_SKILL.late[0]} hours.${gone ? ` ${gone} place${gone === 1 ? " is" : "s are"} open now.` : ""}`);
    setText("mechanic-manager-button", hired ? sure ? "Click again" : "Let go" : "Hire a random mechanic manager");
    $("mechanic-manager-button").disabled = !hired && !jobs.mostMechanics;
    $("mechanic-manager-button").classList.toggle("sure", !!hired && sure);
    if (!hired) return;
    setText("mechanic-manager-title", `📋 🧑‍💼 🧑‍🔧 How ${hired.name} is doing ${starText(hired.stars)}`);
    setText("mechanic-manager-from", `Managing for ${manager.time(hired.since)}.`);
    fillRows("mechanic-manager-rows", this.rows());
    fillRows("mechanic-manager-new", hired.work.list.map(r => [timeAgo(r.at), r.name, `${SHIFTS[r.shift][0]} shift`, `for ${r.instead}`]));
    $("mechanic-manager-latest").hidden = !hired.work.list.length;
  },
  listen() { $("mechanic-manager-button").onclick = () => { if (this.hired) this.letGo(); else this.hire(); staff.draw(); }; },
  toSave() { return { hired: this.hired, open: this.open }; },
  restore(s) {
    if (!s) return;
    if (Array.isArray(s.open)) this.open = s.open.filter(o => o && SHIFTS[o.shift] && typeof o.who === "string" && Number.isFinite(o.at));
    const h = s.hired;
    if (!h || typeof h.name !== "string" || !h.name) return;
    const work = newMechanicWork(), w = h.work || {};
    for (const k of ["hires", "vacant"]) if (Number.isFinite(w[k])) work[k] = w[k];
    if (Array.isArray(w.list)) work.list = w.list.filter(r => r && r.name && r.instead && Number.isFinite(r.at) && SHIFTS[r.shift]).slice(0, MECHANIC_REPORT_HIRES);
    this.hired = { name: h.name, stars: starsOf(h.stars), since: +h.since || 0, cost: +h.cost || 0, work };
  }
};
