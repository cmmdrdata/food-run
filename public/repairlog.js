/* Every repair of the last 24 hours: how long it took from breaking down to working again, and who did it. For the panel on the Mechanics tab, which
   holds the repairs there are against the time the mechanics have. Conversions and upgrades aren't repairs. */

const REPAIR_BY = { mechanic: "mechanics", shop: "shops", you: "you", self: "came back by themselves" };
const REPAIRS_KNOWN_HOURS = 3;                       // on the game clock, before the work of a day can be guessed from it
const CALL_HOURS = 1.2;                              // that a call takes a mechanic, until it is known

const repairLog = {
  list: [],                                          // { at, hours, call, by, save }. save: what a mechanic saves, or would have saved, on a vehicle
  older: [],                                         // those from just before that, for the start of the trend: see repairchart.js
  from: null,                                        // when this began
  since: new Map(),                                  // what is down now, and since when

  add(entry) { this.list.push({ at: day.elapsed, ...entry }); },
  /* A vehicle goes into the shop, and comes out again */
  came(c) { c.shopAt = day.elapsed; c.fixedBy = null; c.couldSave = c.bill - Math.ceil(c.bill * JOB_PRICE); },
  left(c) {
    if (!Number.isFinite(c.shopAt)) return;
    this.add({ hours: day.elapsed - c.shopAt, call: false, by: c.fixedBy || "shop", save: c.couldSave || 0 });
    c.shopAt = c.fixedBy = null;
  },
  /* A drone base, solar panels, a business or a garage door works again */
  fixed(site, by) {
    if (!this.since.has(site)) return;
    this.add({ hours: day.elapsed - this.since.get(site), call: true, by, save: 0 });
    this.since.delete(site);
  },
  update() {
    if (this.from === null) this.from = day.elapsed;
    const down = jobs.fixable().filter(maintenance.isDown);
    for (const s of down) if (!this.since.has(s)) this.since.set(s, day.elapsed);
    for (const s of this.since.keys()) if (!down.includes(s)) this.since.delete(s);       // sold
    while (this.list.length && this.list[0].at < day.elapsed - 24) this.older.push(this.list.shift());
    while (this.older.length && this.older[0].at < day.elapsed - 24 - TREND_OVER) this.older.shift();
  },

  average(list) { return list.length ? list.reduce((sum, r) => sum + r.hours, 0) / list.length : null; },
  /* What there is to do right now */
  now() {
    const inShop = [...cars, ...drones].filter(c => c.state === "REPAIR" && c.repairLeft > 0 && !c.converting);
    return { calls: trucks.waiting().length, going: jobs.fixable().filter(maintenance.isDown).length, shop: inShop.length };
  },
  /* The hours of work in a day for mechanics who did it all, and those they have. null: too early to tell */
  load() {
    const span = this.from === null ? 0 : Math.min(24, day.elapsed - this.from);
    if (span < REPAIRS_KNOWN_HOURS) return null;
    const { crew } = jobs, done = crew.reduce((sum, m) => sum + m.calls, 0), each = done >= 3 ? crew.reduce((sum, m) => sum + m.all[0], 0) / done : CALL_HOURS;
    const vehicles = this.list.filter(r => !r.call), calls = this.list.length - vehicles.length, shopHours = MECHANIC.every * 24 / day.seconds;
    const need = (vehicles.length * shopHours + calls * each) * 24 / span, have = crew.length * SHIFT_HOURS;
    const missed = vehicles.filter(r => r.by === "shop"), save = vehicles.length ? vehicles.reduce((sum, r) => sum + r.save, 0) / vehicles.length : 0;
    return { need, have, all: Math.ceil(need / SHIFT_HOURS - 0.05), extra: Math.min(missed.length * 24 / span, SHIFT_HOURS / shopHours) * save };      // extra: dollars a day that one more would save
  },

  /* How many of the vehicles and buildings broke down during each shift */
  byShift() { return SHIFTS.map((_, i) => this.list.filter(r => mechanics.isNow(i, ((r.at - r.hours - day.elapsed + day.hour) % 24 + 48) % 24)).length); },
  /* The shift with the most of them for each mechanic. null: too few to tell */
  busiest() {
    if (this.list.length < 8) return null;
    const each = this.byShift().map((n, i) => n / Math.max(0.5, jobs.crew.filter(m => m.shift === i).length));
    return each.indexOf(Math.max(...each));
  },

  // --- On the Mechanics tab ---
  draw(on) {
    $("repair-load").hidden = !on;
    repairChart.draw(on);
    if (!on) return;
    const now = this.now(), free = jobs.crew.filter(m => mechanics.at(m) === "idle").length, load = this.load(), time = h => h === null ? "–" : h < 0.05 ? "at once" : mechanics.hours(h);
    const calls = this.list.filter(r => r.call), vehicles = this.list.filter(r => !r.call);
    setText("load-now", commas(now.going + now.shop));
    setText("load-now-more", now.going + now.shop ? `${now.shop} vehicle${now.shop === 1 ? "" : "s"} in the shop, ${now.going} building${now.going === 1 ? "" : "s"}${now.calls ? ` (${now.calls} waiting)` : ""}` : "Everything works");
    const duty = mechanics.onDuty().length, gaps = mechanics.empty();
    setText("load-free", `${duty} of ${jobs.crew.length}`);
    setText("load-free-more", !jobs.crew.length ? "You have none" : duty ? free ? `${free} free` : "Busy" : `Next one at ${mechanics.nextStart()}`);
    setText("load-shifts", !jobs.crew.length ? "" : gaps.length ? `⚠️ Covers ${24 - gaps.length * SHIFT_HOURS} of 24 hours. Nobody works ${gaps.map(i => mechanics.hoursText(i)).join(" or ")}, so repairs wait then.` : "✅ Somebody is on duty all 24 hours.");
    $("load-shifts").classList.toggle("gap", gaps.length > 0);
    setText("load-time", time(this.average(this.list)).replace("at once", "At once"));
    setText("load-time-more", this.list.length ? `Vehicles ${time(this.average(vehicles))}, buildings ${time(this.average(calls))}` : "No repairs finished yet");
    const share = load && load.need ? Math.min(1, load.have / load.need) : load ? 1 : 0, bar = $("load-work");
    setText("load-work", load ? `${Math.round(load.need)}h needed, ${load.have}h available` : "Counting…");
    bar.style.setProperty("--level", `${Math.round(share * 100)}%`);
    bar.className = !load || share >= 0.9 ? "" : share < 0.5 ? "low" : "half";
    setText("load-work-more", !load ? `Known after ${REPAIRS_KNOWN_HOURS} hours of repairs` : !load.need ? "No repairs lately" : `${Math.round(share * 100)}% covered. ${load.all} mechanic${load.all === 1 ? "" : "s"} could do it all`);
    const who = Object.keys(REPAIR_BY).map(by => [by, this.list.filter(r => r.by === by).length]).filter(([, n]) => n);
    setText("load-who", who.length ? `Repairs in the last 24 hours: ${this.list.length}. By ${who.map(([by, n]) => by === "self" ? `themselves ${n}` : `${REPAIR_BY[by]} ${n}`).join(", ")}.` : "");
  },
  /* For the line at the top of the tab */
  advice() {
    const load = this.load();
    if (!load || jobs.crew.length >= jobs.mostMechanics || load.have >= load.need) return "";
    const extra = Math.round(load.extra / 10) * 10;
    return ` One more would save about $${commas(extra)} a day on shop bills and cost $${MECHANIC.wage}${extra > MECHANIC.wage * 1.1 ? ", so it pays" : extra < MECHANIC.wage * 0.9 ? ", but get vehicles back sooner" : ": about even, but vehicles are back sooner"}.${this.busiest() === null ? "" : ` The ${SHIFTS[this.busiest()][0]} shift needs help most: ${this.byShift()[this.busiest()]} of the ${this.list.length} breakdowns came then.`}`;
  },

  /* A site has no number of its own, so by its kind and where it is */
  toSave() { return { from: this.from, list: [...this.older, ...this.list].map(r => ({ ...r, at: +r.at.toFixed(2), hours: +r.hours.toFixed(2) })), since: [...this.since].map(([s, at]) => ({ ...World.toLatLng(s), kind: s.constructor.name, at })) }; },
  /* After everything that can be down */
  restore(saved) {
    if (!saved) return;
    if (Number.isFinite(saved.from)) this.from = saved.from;
    if (Array.isArray(saved.list)) this.list = saved.list.filter(r => r && Number.isFinite(r.at) && Number.isFinite(r.hours) && REPAIR_BY[r.by]).map(r => ({ ...r, call: !!r.call, save: +r.save || 0 }));
    const down = jobs.fixable().filter(maintenance.isDown);
    for (const o of Array.isArray(saved.since) ? saved.since : []) {
      if (!o || !Number.isFinite(o.lat) || !Number.isFinite(o.lng) || !Number.isFinite(o.at)) continue;
      const pos = World.fromLatLng(o), s = down.find(s => s.constructor.name === o.kind && !this.since.has(s) && dist(s, pos) < 5);
      if (s) this.since.set(s, o.at);
    }
  }
};
