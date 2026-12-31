/* A manager for all of the player's gas stations, hired on the Managers tab of the report. When a station has no attendant, they make offers to
   competitors' attendants (see attendants.js), the best first, and take whoever comes along if none of those say yes. Good ones start at once, others
   only some hours later. */

const STATION_MANAGER_STARS = 4;                     // the attendants they make offers to have at least this many
const STATION_REPORT_HIRES = 8;                      // the latest ones, listed in their report
/* What they have done. yes: offers that worked; lucky: random ones with 4 or 5 stars; vacant: the hours those stations had nobody, for all of them together */
const newStationWork = () => ({ from: day.elapsed, offers: 0, yes: 0, random: 0, lucky: 0, spent: 0, vacant: 0, income: 0, list: [] });

const stationManager = {
  hired: null, sureUntil: 0, nextAt: 0,              // hired: { name, stars, since, cost, work }, cost: what they have been paid so far
  mine: () => attendants.mine(),
  share(b) { return this.hired && b.kind === "station" ? skillOf(this.hired, "share") : 0; },
  hire(who) {
    if (this.hired || !this.mine().length) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newStationWork() };
    this.nextAt = 0;
    const late = skillOf(this.hired, "late");
    news.add(`🧑‍💼 ⛽ ${this.hired.name} now manages your gas stations ${starText(this.hired.stars)}, and will find a new attendant ${late ? `about ${hoursText(late)} after one quits` : "as soon as one quits"}.`);
    save();
  },
  /* After a second click */
  letGo() {
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; return; }
    this.sureUntil = 0;
    news.add(`👋 ${this.hired.name} no longer manages your gas stations.`);
    this.hired = null;
    save();
  },
  /* How long this station has had nobody, as far as this manager is concerned, and the hours until they do something about it */
  open(b) { return day.elapsed - Math.max(b.noHelpSince ?? day.elapsed, this.hired.since); },
  wait(b) { return Math.max(0, skillOf(this.hired, "late") - this.open(b)); },
  update() {
    const mine = this.mine();
    for (const b of mine) b.noHelpSince = b.attendant ? null : b.noHelpSince ?? day.elapsed;
    if (!this.hired || day.elapsed < this.nextAt && this.nextAt - day.elapsed < 24) return;
    const b = mine.find(b => !b.attendant && !this.wait(b));
    if (!b) return;
    const { work } = this.hired, vacant = this.open(b), had = cash;
    this.nextAt = day.elapsed + MANAGER_EVERY_HOURS * skillOf(this.hired, "wait");
    attendants.fill();
    const best = attendants.market.filter(m => m.stars >= STATION_MANAGER_STARS && cash >= ATTENDANT_PRICE[m.stars] && !attendants.wait(m)).sort((x, y) => y.stars - x.stars)[0];
    if (best) { work.offers++; attendants.offer(best, b, skillOf(this.hired, "yes")); }
    else attendants.replace(b);
    if (!b.attendant) return;
    const { name, stars, since } = b.attendant;
    if (best) { work.yes++; work.spent += had - cash; } else { work.random++; if (stars >= 4) work.lucky++; }
    work.vacant += vacant;
    work.list.unshift({ at: day.elapsed, name, since, to: b.name, stars, from: best ? best.place : null });
    work.list.splice(STATION_REPORT_HIRES);
    save();
  },
  rows() {
    const { work: w, cost } = this.hired, mine = this.mine(), filled = w.yes + w.random, empty = mine.filter(b => !b.attendant), hours = filled ? w.vacant / filled : 0;
    const money = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.floor(n)))}`, share = (n, of) => of ? ` (${Math.round(n / of * 100)}%)` : "";
    const next = empty.length ? Math.ceil(Math.min(...empty.map(b => this.wait(b)))) : 0;
    return [
      ["Attendants hired", filled ? commas(filled) : "None yet"],
      ["4–5 star attendants won over", `${w.yes}${share(w.yes, filled)}`],
      ["Random attendants", `${w.random}${w.random ? `, ${w.lucky} with 4–5 stars` : ""}`],
      ["Offers made", `${w.offers}, ${w.yes} said yes${share(w.yes, w.offers)}`],
      ["Average time to find an attendant", !filled ? "–" : hours < 0.02 ? "Right away" : hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min on the clock` : `${hours.toFixed(1)} hours on the clock`],
      ["Stations without an attendant now", !empty.length ? "None" : next ? `${empty.length}, starts looking in ${next}h` : `${empty.length}, looking now`],
      ["Average stars now", mine.some(b => b.attendant) ? `${(mine.reduce((sum, b) => sum + (b.attendant ? b.attendant.stars : 0), 0) / (mine.length - empty.length)).toFixed(1)} of 5` : "–"],
      ["Spent on offers", money(w.spent)],
      ["Your gas stations took in", money(w.income)],
      ["Manager's pay, all time", money(cost)],
      ["Left after offers and pay", money(w.income - w.spent - cost)]
    ];
  },
  draw(on) {
    const { hired } = this, mine = this.mine(), part = managerCut(hired), sure = performance.now() < this.sureUntil;
    $("station-manager").hidden = !on;
    $("station-manager-report").hidden = !on || !hired;
    if (!on) return;
    const daily = `about $${commas(Math.round(mine.reduce((sum, b) => sum + businesses.perDay(b), 0) * payOf(hired)))} a day`, empty = mine.filter(b => !b.attendant).length;
    setText("station-manager-text", hired ? `🧑‍💼 ⛽ ${hired.name} manages your gas stations for ${part} of their income: ${daily}, $${commas(Math.floor(hired.cost))} so far. ${empty ? `${empty} station${empty === 1 ? " needs" : "s need"} an attendant.` : "Every station has an attendant."}`
      : `⛽ No gas station manager. One takes ${part} of the income of all your gas stations${mine.length ? ` (${daily} for 3 stars)` : ""}. When an attendant quits, they bid on 5-star ones, then 4-star ones, and hire a random one if they all say no. With 4 or 5 stars they start at once; others after ${MANAGER_SKILL.late[2]} to ${MANAGER_SKILL.late[0]} hours.`);
    setText("station-manager-button", hired ? sure ? "Click again" : "Let go" : "Hire a random gas station manager");
    $("station-manager-button").disabled = !hired && !mine.length;
    $("station-manager-button").classList.toggle("sure", !!hired && sure);
    if (!hired) return;
    setText("station-manager-title", `📋 🧑‍💼 ⛽ How ${hired.name} is doing ${starText(hired.stars)}`);
    setText("station-manager-from", `Managing for ${manager.time(hired.since)}.`);
    fillRows("station-manager-rows", this.rows());
    fillRows("station-manager-new", hired.work.list.map(r => [timeAgo(r.at), r.name, `for ${r.to}`, starText(r.stars), r.from ? `From ${r.from}` : "Random hire"]));
    $("station-manager-latest").hidden = !hired.work.list.length;
  },
  listen() { $("station-manager-button").onclick = () => { if (this.hired) this.letGo(); else this.hire(); staff.draw(); }; },
  toSave() { return this.hired; },
  restore(s) {
    if (!s || typeof s.name !== "string" || !s.name) return;
    const work = newStationWork();
    for (const k in work) if (k !== "list" && s.work && Number.isFinite(s.work[k])) work[k] = s.work[k];
    if (s.work && Array.isArray(s.work.list)) work.list = s.work.list.filter(r => r && r.name && r.to && Number.isFinite(r.at) && r.stars >= 1 && r.stars <= 5).slice(0, STATION_REPORT_HIRES);
    this.hired = { name: s.name, stars: starsOf(s.stars), since: +s.since || 0, cost: +s.cost || 0, work };
  }
};
