/* A manager for all of the player's restaurants, hired on the Managers tab of the report. When a restaurant has no chef, they make offers
   to the 5-star chefs that can be hired (see poach), then the 4-star ones, one at a time, and take whoever comes along if none of those say yes. */

const MANAGER_STARS = 4;                             // the chefs they make offers to have at least this many. The best go first.
const MANAGER_EVERY_HOURS = 0.25;                    // on the clock, between one offer and the next

const MANAGER_REPORT_HIRES = 8;                      // the latest ones, listed in their report
const timeAgo = at => { const h = Math.floor(day.elapsed - at); return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`; };
/* Text for the cells of a table, which is only touched when something changed */
function fillRows(id, rows) {
  const body = $(id), key = JSON.stringify(rows);
  if (body.dataset.key === key) return;
  body.dataset.key = key;
  body.replaceChildren(...rows.map(row => { const tr = document.createElement("tr"); for (const text of row) tr.insertCell().textContent = text; return tr; }));
}
/* What they have done, from the day this was first counted. lucky: random ones with 4 or 5 stars; vacant: hours, for all of them together */
const newWork = () => ({ from: day.elapsed, offers: 0, yes: 0, random: 0, lucky: 0, spent: 0, vacant: 0, income: 0, hires: [] });

const manager = {
  hired: null, nextAt: 0, sureUntil: 0,              // hired: { name, stars, since, cost, work }, cost: what they have taken so far
  share(b) { return this.hired && b.kind === "restaurant" ? skillOf(this.hired, "share") : 0; },
  hire(who) {
    if (this.hired || !poach.mine().length) return;
    this.hired = { ...newManager(who), since: day.elapsed, cost: 0, work: newWork() };
    this.nextAt = day.elapsed + MANAGER_EVERY_HOURS;
    news.add(`🧑‍💼 🍽️ ${this.hired.name} now manages your restaurants ${starText(this.hired.stars)}, and will find you a new chef when one quits.`);
    save();
  },
  /* After a second click */
  letGo() {
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; return; }
    this.sureUntil = 0;
    news.add(`👋 ${this.hired.name} no longer manages your restaurants.`);
    this.hired = null;
    save();
  },
  update() {
    if (!this.hired) return;
    for (const r of poach.mine()) r.vacantSince = r.chefGone ? r.vacantSince ?? day.elapsed : null;
    if (day.elapsed < this.nextAt) return;
    const b = poach.mine().find(r => r.chefGone);
    if (!b) return;
    const { work } = this.hired, before = businesses.perDay(b) * businesses.kept(b), had = cash;
    this.nextAt = day.elapsed + MANAGER_EVERY_HOURS * skillOf(this.hired, "wait");
    const best = poach.list().filter(c => c.stars >= MANAGER_STARS && c.stars > Popularity.count(b) && cash >= OFFER_PRICE[c.stars] && !poach.wait(c)).sort((x, y) => y.stars - x.stars)[0];
    if (best) { work.offers++; poach.offer(best, b, skillOf(this.hired, "yes")); }
    else {
      const { buying } = businesses;                 // the player may be about to confirm something else
      chefs.replace(b);
      businesses.buying = buying;
    }
    if (b.chefGone) return;
    const stars = Popularity.count(b);
    if (best) { work.yes++; work.spent += had - cash; } else { work.random++; if (stars >= 4) work.lucky++; }
    work.vacant += day.elapsed - b.vacantSince;
    work.hires.unshift({ at: day.elapsed, chef: chefs.name(b), since: b.chefSince, to: b.name, stars, from: best ? best.place : null, gain: Math.round(businesses.perDay(b) * businesses.kept(b) - before) });
    work.hires.splice(MANAGER_REPORT_HIRES);
    b.vacantSince = null;
    save();
  },
  /* Rows for their report: [what, how much] */
  rows() {
    const { work: w, cost } = this.hired, filled = w.yes + w.random, mine = poach.mine(), open = mine.filter(b => b.chefGone).length;
    const share = (n, of) => of ? ` (${Math.round(n / of * 100)}%)` : "", hours = filled ? w.vacant / filled : 0;
    const there = w.hires.filter(h => mine.some(b => !b.chefGone && b.chefSince === h.since)), gain = there.reduce((sum, h) => sum + h.gain, 0);
    return [
      ["Chefs hired", filled ? `${filled}${open ? `, ${open} still to find` : ""}` : open ? "None yet, but looking" : "None yet: no chef has quit"],
      ["4–5 star chefs won over", `${w.yes}${share(w.yes, filled)}`],
      ["Random chefs", `${w.random}${w.random ? `, ${w.lucky} with 4–5 stars` : ""}`],
      ["Offers made", `${w.offers}, ${w.yes} said yes${share(w.yes, w.offers)}`],
      ["Average time to find a chef", filled ? hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min on the clock` : `${hours.toFixed(1)} hours on the clock` : "–"],
      ["Spent on offers", `$${commas(w.spent)}`],
      ["Your restaurants took in", `$${commas(Math.floor(w.income))}`],
      ["Manager's pay, all time", `$${commas(Math.floor(cost))}`],
      ["Average stars now", mine.length ? `${(mine.reduce((sum, b) => sum + Popularity.count(b), 0) / mine.length).toFixed(1)} of 5` : "–"],
      ["Recent hires still cooking", there.length ? `${there.length}, ${gain < 0 ? "−" : "+"}$${commas(Math.abs(gain))} a day compared with no chef` : "None"]
    ];
  },
  drawReport() {
    const { hired } = this;
    $("manager-report").hidden = !hired;
    if (!hired) return;
    const { work: w } = hired;
    setText("manager-title", `📋 🧑‍💼 🍽️ How ${hired.name} is doing ${starText(hired.stars)}`);
    setText("manager-from", `Managing for ${this.time(hired.since)}.${w.from - hired.since > 1 ? ` Chefs, offers and income have only been counted for ${this.time(w.from)}.` : ""}`);
    fillRows("manager-rows", this.rows());
    fillRows("manager-hires", w.hires.map(h => [timeAgo(h.at), h.chef, `for ${h.to}`, "★".repeat(h.stars) + "☆".repeat(5 - h.stars), h.from ? `From ${h.from}` : "Random hire"]));
    $("manager-latest").hidden = !w.hires.length;
  },
  time(since) {
    const hours = Math.max(0, Math.floor(day.elapsed - since)), days = Math.floor(hours / 24), n = days || hours;
    return n ? `${commas(n)} ${days ? "day" : "hour"}${n === 1 ? "" : "s"}` : "under an hour";
  },
  draw(on) {
    $("manager").hidden = !on;
    if (!on) { $("manager-report").hidden = true; return; }
    this.drawReport();
    const { hired } = this, mine = poach.mine(), part = managerCut(hired), sure = performance.now() < this.sureUntil;
    const daily = `about $${commas(Math.round(mine.reduce((sum, b) => sum + businesses.perDay(b), 0) * payOf(hired)))} a day`;
    const looking = mine.filter(b => b.chefGone).length;
    setText("manager-text", hired ? `🧑‍💼 🍽️ ${hired.name} manages your restaurants for ${part} of their income: ${daily}, $${commas(Math.floor(hired.cost))} so far. ${looking ? `Looking for ${looking === 1 ? "a chef" : `${looking} chefs`} now.` : "Every restaurant has a chef."}`
      : `🍽️ No restaurant manager. One takes ${part} of the income of all your restaurants${mine.length ? ` (${daily} for 3 stars)` : ""}. When a chef quits, they bid on 5-star chefs, then 4-star ones, and hire a random one if they all say no.`);
    setText("manager-button", hired ? sure ? "Click again" : "Let go" : "Hire a random restaurant manager");
    $("manager-button").disabled = !hired && !mine.length;
    $("manager-button").classList.toggle("sure", !!hired && sure);
  },
  listen() { $("manager-button").onclick = () => { if (this.hired) this.letGo(); else this.hire(); staff.draw(); }; },
  toSave() { return this.hired; },
  restore(s) {
    if (!s || typeof s.name !== "string" || !s.name) return;
    const work = newWork();
    for (const k in work) if (k !== "hires" && s.work && Number.isFinite(s.work[k])) work[k] = s.work[k];
    if (s.work && Array.isArray(s.work.hires)) work.hires = s.work.hires.filter(h => h && h.chef && h.to && h.stars >= 1 && h.stars <= 5).slice(0, MANAGER_REPORT_HIRES);
    this.hired = { name: s.name, stars: starsOf(s.stars), since: +s.since || 0, cost: +s.cost || 0, work };
  }
};
