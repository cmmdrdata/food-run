/* The mechanics: who they are, what they do with their time, and the Mechanics tab of the report. What they do is in jobs.js, their trucks in trucks.js. */

const MECHANIC_WORK = ["calls", "shop", "truck", "idle"];      // what their time goes to: driving to repairs and doing them, vehicles in the shop, their truck, nothing

/* Each works one of these, every day: [name, from, to]. What they started they finish, even if it gets late. */
const SHIFTS = [["day", 7, 15], ["evening", 15, 23], ["night", 23, 7]], SHIFT_HOURS = 8;

const mechanics = {
  sure: null,                                               // who to let go at a second click: { who, until }
  make(saved = {}) {
    const number = v => Number.isFinite(v) && v >= 0 ? v : 0, good = b => Array.isArray(b) && b.length === MECHANIC_WORK.length && b.every(Number.isFinite), none = () => MECHANIC_WORK.map(() => 0);
    return {
      name: typeof saved.name === "string" && saved.name ? saved.name.slice(0, 24) : chefs.newName(),
      hired: Number.isFinite(saved.hired) ? saved.hired : day.elapsed,
      longer: saved.longer === true,                        // was here before this was kept
      paidUntil: Number.isFinite(saved.paidUntil) ? saved.paidUntil : day.elapsed + 24,
      saved: number(saved.saved), savedAll: number(saved.savedAll) || number(saved.saved), calls: number(saved.calls), vehicles: number(saved.vehicles),
      fixing: null,
      book: Array.isArray(saved.book) && saved.book.length === 24 && saved.book.every(good) ? saved.book : Array.from({ length: 24 }, none),      // hours, by hour of the day
      all: good(saved.all) ? saved.all : none(), hour: null,
      shift: SHIFTS[saved.shift] ? saved.shift : null,      // null until update() picks the one with the fewest
      truck: null, truckNumber: saved.truck, remote: null
    };
  },
  toSave: m => ({ name: m.name, shift: m.shift, hired: m.hired, longer: m.longer, paidUntil: m.paidUntil, saved: m.saved, savedAll: m.savedAll, calls: m.calls, vehicles: m.vehicles,
    book: m.book.map(b => b.map(n => +n.toFixed(3))), all: m.all.map(n => +n.toFixed(2)), truck: m.truck ? m.truck.number : null }),
  isNow: (i, h = day.hour) => { const [, from, to] = SHIFTS[i]; return from < to ? h >= from && h < to : h >= from || h < to; },
  onShift(m) { return this.isNow(this.shiftOf(m)); },
  onDuty: () => jobs.crew.filter(m => mechanics.onShift(m)),
  shiftOf(m) {
    if (m.shift === null) {
      const n = SHIFTS.map((_, i) => jobs.crew.filter(o => o.shift === i).length);
      m.shift = n.includes(0) ? n.indexOf(0) : repairLog.busiest() ?? n.indexOf(Math.min(...n));      // where nobody is, or where they are needed most
    }
    return m.shift;
  },
  clockText: h => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`,
  hoursText(i) { return `${this.clockText(SHIFTS[i][1])}–${this.clockText(SHIFTS[i][2])}`; },
  shiftText(m) { return SHIFTS[this.shiftOf(m)][0]; },
  /* When somebody is on duty again */
  nextStart() {
    const starts = jobs.crew.map(m => SHIFTS[this.shiftOf(m)][1]).sort((a, b) => (a - day.hour + 24) % 24 - (b - day.hour + 24) % 24);
    return starts.length ? this.clockText(starts[0]) : "you hire one";
  },
  empty: () => SHIFTS.map((_, i) => i).filter(i => !jobs.crew.some(m => mechanics.shiftOf(m) === i)),
  /* One of MECHANIC_WORK, or "off" */
  at(m) {
    const state = m.truck ? m.truck.state : "PARKED";
    if (m.remote || state === "GOING" || state === "WORKING" || state === "BACK") return "calls";
    if (state !== "PARKED") return "truck";
    if (!this.onShift(m)) return "off";
    return jobs.isFree(m) ? "idle" : "shop";
  },
  /* On the vehicle in the shop. At the end of the shift the next mechanic goes on with it. */
  work(m, dt) {
    const c = m.fixing, stop = () => { c.fixer = m.fixing = null; };
    if (c.fixer !== m || c.state !== "REPAIR" || c.converting || !(c instanceof Drone ? drones : cars).includes(c)) { m.fixing = null; return; }
    if (!this.onShift(m)) { stop(); return; }
    if (this.isOut(m)) return;                       // it waits until they are back from the call
    c.repairLeft = Math.max(0, c.repairLeft - dt);
    if (!c.repairLeft) { m.vehicles++; stop(); }
  },
  isOut: m => !!m.remote || !!m.truck && m.truck.out,
  update(dt) {
    const hours = dt * 24 / day.seconds, hour = Math.floor(day.hour);
    for (const m of jobs.crew) {
      if (m.hour !== hour) { if (m.hour !== null) m.book[hour] = MECHANIC_WORK.map(() => 0); m.hour = hour; }      // the same hour of yesterday makes way
      const i = MECHANIC_WORK.indexOf(this.at(m));
      if (i >= 0) { m.book[hour][i] += hours; m.all[i] += hours; }      // not the time they are off
      if (m.fixing) this.work(m, dt);
      const r = m.remote;
      if (!r) continue;
      if (!maintenance.isDown(r.site) || jobs.isMine(r.site)) m.remote = null;
      else if (day.elapsed >= r.doneAt) {
        maintenance.finish(r.site, "mechanic");
        m.calls++; m.remote = null;
        news.add(`🧑‍🔧 ${m.name} got ${lotName(r.site)} working again.`, r.site);
        save();
      }
    }
  },

  // --- The report ---
  /* Hours of the last 24, or of those since they started */
  day(m) { return m.book.reduce((sum, b) => sum.map((n, i) => n + b[i]), MECHANIC_WORK.map(() => 0)); },
  busy(times) { const all = times.reduce((a, b) => a + b, 0); return all ? 1 - times[3] / all : 0; },
  hours: h => h > 0 && h < 0.05 ? "0.1h" : `${h.toFixed(1)}h`,
  status(m) {
    if (m.remote) return [`Fixing ${lotName(m.remote.site)}`, "No road goes there"];
    if (m.truck && m.truck.out) return m.truck.doing;
    const small = m.truck ? m.truck.doing[1] : "";
    if (!this.onShift(m)) return ["Off duty", small || `Back at ${this.clockText(SHIFTS[m.shift][1])}`];
    return jobs.isFree(m) ? ["Idle", small || "Nothing to repair"] : [`Repairing ${m.fixing instanceof Drone ? "Drone" : "Taxi"} ${m.fixing.number}`, small || `${minutes(Math.ceil(m.fixing.repairLeft))} left`];
  },
  askedToLetGo(m) { return !!this.sure && this.sure.who === m && performance.now() < this.sure.until; },
  letGo(m) {
    if (!this.askedToLetGo(m)) { this.sure = { who: m, until: performance.now() + 5000 }; return; }
    this.sure = null;
    jobs.dismiss(m);
  },
  drawBar(on) {
    $("crew-bar").hidden = !on;
    repairLog.draw(on);
    if (!on) return;
    const spare = trucks.fleet.filter(t => !t.mechanic), most = Math.max(jobs.crew.length, jobs.mostMechanics), cost = trucks.fleet.reduce((sum, t) => sum + t.spent, 0);
    setText("crew-text", `🧑‍🔧 ${jobs.crew.length} of up to ${most} mechanics.${spare.length ? ` ${spare.length} truck${spare.length === 1 ? " is" : "s are"} waiting for a mechanic${spare.some(t => t.electric) ? `, ${spare.filter(t => t.electric).length} electric` : ""}.` : ""}${cost ? ` The trucks have cost $${commas(cost)} in fuel and service.` : ""}`);
    setText("crew-hire", `Hire a mechanic ($${MECHANIC.wage} a day)`);
    $("crew-hire").disabled = !jobs.canHire;
  },
  summary(list) {
    if (!list.length) return "You have no mechanics. The shops do your repairs at full price, and you fix your own buildings.";
    const share = this.busy(list.map(m => this.day(m)).reduce((a, b) => a.map((n, i) => n + b[i]))), wait = trucks.waiting().length;
    return `${list.length} mechanic${list.length === 1 ? "" : "s"}, busy ${Math.round(share * 100)}% of their shifts in the last 24 hours.${wait ? ` ${wait} repair${wait === 1 ? " is" : "s are"} waiting for one.` : ""}${share >= 0.6 ? repairLog.advice() : share <= 0.25 && list.length > 1 && list.every(m => mechanics.day(m).reduce((a, b) => a + b) > 6) && list.length > SHIFTS.length ? " One fewer could do the work." : ""}`;
  },
  note: () => `Each mechanic works an 8-hour shift a day, so it takes 3 to have somebody around the clock. A vehicle stays in the shop until a mechanic has finished it, up to ${Math.round(MECHANIC.every * 24 / day.seconds)} hours of work. At the end of a shift the next mechanic goes on with it, or the outside shop if nobody is on duty. A mechanic who is out on a repair finishes that first, and those come before the vehicles in the shop. Gas trucks fill up every ${TRUCK_TANK.miles - TRUCK_TANK.low} miles or so, free at your own stations, and need service every ${TRUCK_SERVICE.gas.miles} miles ($${TRUCK_SERVICE.gas.cost}). Electric ones charge while they are parked and need it every ${TRUCK_SERVICE.electric.miles} miles ($${TRUCK_SERVICE.electric.cost}). That is done at your garages. One stays for about ${settings.mechanics.stays} days on average, which you can change in the settings. The truck stays with you when a mechanic leaves.`,
  listen() { $("crew-hire").onclick = () => { jobs.hire(); staff.draw(); }; }
};

staff.sort.mechanics = { by: 3, down: true };
staff.groups.mechanics = {
  count: SHIFTS.length, of: m => mechanics.shiftOf(m),
  title: i => {
    const name = SHIFTS[i][0], crew = jobs.crew.filter(m => mechanics.shiftOf(m) === i).length, broke = repairLog.byShift()[i];
    return [`${["☀️", "🌆", "🌙"][i]} ${name[0].toUpperCase()}${name.slice(1)} shift, ${mechanics.hoursText(i)}`,
      `${crew ? `${crew} mechanic${crew === 1 ? "" : "s"}` : "Nobody works it"}${mechanics.isNow(i) ? ", on now" : ""}. ${broke} breakdown${broke === 1 ? "" : "s"} in the last 24 hours.`, crew ? "" : "nobody"];
  }
};
staff.columns.mechanics = [
  ["Mechanic", m => m.name, m => [m.name, `${mechanics.shiftText(m)[0].toUpperCase()}${mechanics.shiftText(m).slice(1)}, ${mechanics.hoursText(m.shift)}`, mechanics.at(m) === "off" ? "duty off" : "duty"], { what: "mechanic", most: 24, now: m => m.name, set: (m, name) => { m.name = name; save(); } }],
  ["With you", m => day.elapsed - m.hired, m => [`${manager.time(m.hired)}${m.longer ? "+" : ""}`, m.longer ? "or longer" : ""]],
  ["Doing now", m => mechanics.status(m)[0], m => [...mechanics.status(m), "status"]],
  ["Busy, last 24h", m => mechanics.busy(mechanics.day(m)), m => { const d = mechanics.day(m), share = mechanics.busy(d); return [`${Math.round(share * 100)}%`, mechanics.hours(d[0] + d[1] + d[2]), `gauge${share >= 0.9 ? " half" : ""}`, share]; }],
  ["Idle", m => 1 - mechanics.busy(mechanics.day(m)), m => { const d = mechanics.day(m); return [d.some(n => n) ? `${100 - Math.round(mechanics.busy(d) * 100)}%` : "–", mechanics.hours(d[3])]; }],
  ["Spent on", m => mechanics.day(m)[0], m => { const d = mechanics.day(m); return [`Calls ${mechanics.hours(d[0])}`, `Shop ${mechanics.hours(d[1])}, truck ${mechanics.hours(d[2])}`]; }],
  ["Repairs", m => m.calls + m.vehicles, m => [commas(m.calls + m.vehicles), `${commas(m.calls)} on calls`]],
  ["Saved", m => m.savedAll, m => [`$${commas(m.savedAll)}`, `$${commas(m.saved)} today`]],
  ["Truck", m => m.truck ? m.truck.fuel : 0, m => {
    const t = m.truck, level = t ? t.fuel / TRUCK_TANK.miles : 0;
    return t ? [`${t.electric ? "🔋" : "⛽"} ${Math.round(level * 100)}%`, `${t.name}, ${t.electric ? "electric" : "gas"}`, `gauge${level <= 0.25 ? " empty" : level <= 0.5 ? " half" : ""}`, level] : ["–", ""];
  }],
  ["Service in", m => m.truck ? m.truck.serviceIn : 0, m => m.truck ? [trucks.serviceText(m.truck).replace("In ", ""), `${commas(Math.round(m.truck.miles))} driven`, m.truck.serviceIn > 0 ? "" : "bad"] : ["–", ""]]
];
staff.summary.mechanics = list => mechanics.summary(list);
staff.notes.mechanics = () => mechanics.note();
staff.actions.mechanics = m => {
  const sure = mechanics.askedToLetGo(m), t = m.truck, go = [sure ? "Click again" : "Let go", () => mechanics.letGo(m), false, sure];
  const next = (mechanics.shiftOf(m) + 1) % SHIFTS.length, shift = [`To ${SHIFTS[next][0]} shift`, () => { m.shift = next; save(); }];
  return !t || t.electric || t.convertLeft !== null ? [shift, go] : [shift, [`Electric: $${TRUCK_UPGRADE.cost}`, () => trucks.upgrade(t), cash < TRUCK_UPGRADE.cost], go];
};
