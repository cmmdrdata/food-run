/* The chart of the solar panels on the Drones tab: what the drones' chargers use and what the panels make over the last 24 hours, and below it, on the same
   hours, how full the batteries are. What was used is worked out from what the charging cost: see stats.use and the book of each place's panels. */

const POWER_LOOK = { use: "#257de0", sun: "#f47230", battery: "#00b894", grid: "#e7e7e7", axis: "#c2c2c2", ink: "#666666" };
const POWER_EASE = 0.5;                              // hours on the clock over which "using now" is averaged, as drones charge in bursts

const powerChart = {
  levels: Array(24).fill(null),                      // by hour of the day: how full the batteries were at the end of it, 0 to 1
  best: null,                                        // kWh, the most there has been in all batteries together. Each place has its own.
  hour: null, recent: 0,                             // recent: kWh used lately, fading out
  at: null, shape: null,                             // the hour that is pointed at, and where things are on the chart
  pick: null,                                        // the base whose own numbers are shown. null: all of them together
  all: () => solar.plants().filter(s => s.sets && bases.includes(s.place)),
  get one() { return this.all().find(s => s.place === this.pick) || null; },
  plants() { const { one } = this; return one ? [one] : this.all(); },
  get using() { const { one } = this; return (one ? one.recent : this.recent) / POWER_EASE; },       // kW
  get making() { return this.plants().reduce((sum, s) => sum + s.making, 0); },
  get stored() { return this.plants().reduce((sum, s) => sum + s.charge, 0); },
  get room() { return this.plants().reduce((sum, s) => sum + s.room, 0); },
  /* A drone got this much, from the sun or the grid. s: the panels of the base it charged at, if that has them */
  used(kwh, s) {
    this.recent += kwh;
    if (!s) return;
    const h = Math.floor(day.hour);
    s.recent += kwh;
    if (s.used[h] !== null) s.used[h] += kwh;
  },
  /* The green lines start again from the charge there is now: of the base that is shown, or of them all */
  resetBest() {
    for (const s of this.plants()) s.best = s.charge;
    if (!this.one) this.best = this.stored;
    save();
    staff.draw();
  },
  /* Shows one base, or all of them when it is the one that is shown already */
  show(p) {
    this.pick = p && p !== this.pick && p.solar && p.solar.sets ? p : null;
    this.at = null;
    staff.draw();
    $("power").scrollIntoView({ block: "nearest" });
  },
  update(dt) {
    const h = Math.floor(day.hour);
    const all = this.all(), fade = Math.exp(-dt * 24 / day.seconds / POWER_EASE), room = all.reduce((sum, s) => sum + s.room, 0);
    this.recent *= fade;
    this.hour = h;
    this.levels[h] = room ? all.reduce((sum, s) => sum + s.charge, 0) / room : null;
    if (this.best === null) this.best = Math.max(0, ...this.levels) * room;      // older saves: the most of the last day
    this.best = Math.max(this.best, all.reduce((sum, s) => sum + s.charge, 0));
    for (const s of all) { s.recent *= fade; s.levels[h] = s.charge / s.room; }
  },
  /* kWh that all drones charged in that hour of the day. null: not known */
  fleetUse(h) {
    const t = stats.use[h];
    return t && t.drone ? (t.drone.energy + this.all().reduce((sum, s) => sum + s.book[h][1], 0)) / (ENERGY.charge / KWH) : null;
  },
  /* kWh the drones at one base charge in a day, or all of them without s. Hours in which the base's own weren't counted yet get its share of
     the fleet's, by the number of drones: then it is a guess. null: not known. */
  daily(s) {
    const now = Math.floor(day.hour), share = s ? drones.filter(d => d.home === s.place).length / Math.max(1, drones.length) : 1;
    let sum = 0, count = 0, guess = false;
    for (let h = 0; h < 24; h++) {
      if (h === now) continue;                       // not over yet
      const own = s ? s.used[h] : null, all = own === null ? this.fleetUse(h) : 0;
      if (own === null && all === null) continue;
      if (s && own === null) guess = true;
      sum += own === null ? all * share : own; count++;
    }
    return count >= 6 && sum > 0 ? { kwh: sum / count * 24, guess: guess || count < 23 } : null;
  },
  /* How long this many kWh last with what a day takes: "1.4 days" */
  daysText(kwh, daily) { const n = kwh / daily.kwh; return n < 0.05 ? kwh < 1 ? "0 days" : "under 0.1 days" : `${n < 10 ? n.toFixed(1) : commas(Math.round(n))} day${n.toFixed(1) === "1.0" ? "" : "s"}`; },
  /* For the table: [how long a full battery lasts, how long what is in it now does] */
  storage(s) {
    const daily = this.daily(s);
    return daily ? [`${daily.guess ? "About " : ""}${this.daysText(s.room, daily)}`, `${this.daysText(s.charge, daily)} left now`] : ["–", ""];
  },
  /* The 23 full hours before this one, and now: { hour, use, sun, level } in kW */
  points() {
    const now = Math.floor(day.hour), { one } = this, plants = this.plants(), list = [];
    for (let i = 23; i >= 1; i--) {
      const h = (now - i + 24) % 24;
      list.push({ hour: h, sun: plants.reduce((sum, s) => sum + s.book[h][0], 0), level: (one || this).levels[h],
        use: one ? one.used[h] : this.fleetUse(h) });
    }
    list.push({ now: true, hour: now, sun: this.making, use: this.using, level: this.room ? this.stored / this.room : null });
    return list;
  },
  draw(on) {
    on = on && this.plants().length > 0;
    $("power").hidden = !on;
    if (!on || !$("solar").open) return;
    const { making, using, stored, room, one } = this, are = one ? "battery is" : "batteries are", gap = making - using, share = room ? stored / room : 0, kw = n => `${commas(Math.round(n))} kW`;
    setText("power-name", one ? `⚡ ${lotName(one.place)}` : "⚡ All drone bases together");
    const homes = one ? drones.filter(d => d.home === one.place).length : 0;
    setText("power-about", one ? `${homes} drone${homes === 1 ? "" : "s"}, ${one.sets} set${one.sets === 1 ? "" : "s"} of panels, ${one.sets * SOLAR.kw} kW${one.packs ? `, ${one.packs} extra batter${one.packs === 1 ? "y" : "ies"}` : ""}${one.downUntil ? ". 🔧 Needs a repair" : ""}` : "Click a row in the table to see only that base, and again to go back.");
    $("power-all").hidden = !one;
    setText("power-battery-name", one ? "Battery" : "Batteries");
    setText("power-sun", kw(making));
    setText("power-use", kw(using));
    setText("power-battery", `${Math.round(share * 100)}%`);
    const daily = this.daily(one);
    setText("power-battery-more", `${commas(Math.round(stored))} of ${commas(room)} kWh${daily ? `. Full, it lasts ${daily.guess ? "about " : ""}${this.daysText(room, daily)}` : ""}`);
    $("power-meter").style.setProperty("--level", `${Math.round(share * 100)}%`);
    const best = room ? Math.min(1, Math.max(stored, (one || this).best) / room) : 0;
    $("power-meter").style.setProperty("--best", `${(best * 100).toFixed(1)}%`);
    setText("power-reset", one ? "Reset" : "Reset all");
    $("power-reset").title = `Start the green line${one ? "" : "s"} again from the charge now`;
    setText("power-best", `Highest so far: ${Math.round(best * 100)}%`);
    $("power-meter").className = share <= 0.2 ? "empty" : share <= 0.5 ? "half" : "";
    setText("power-flow", Math.abs(gap) < 3 ? "Making as much as the drones use." : gap > 0 ? share > 0.995 ? `☀️ ${kw(gap)} to spare: the ${are} full.` : `🔼 Charging the ${one ? "battery" : "batteries"} with about ${kw(gap)}.`
      : stored > 1 ? `🔽 The ${are} covering about ${kw(-gap)}.` : `🔌 The ${are} empty, so the grid covers about ${kw(-gap)}.`);
    const past = this.points().slice(0, -1).filter(p => p.use !== null), used = past.reduce((sum, p) => sum + p.use, 0), made = past.reduce((sum, p) => sum + p.sun, 0);
    setText("power-day", used ? `Last ${past.length} hours: the drones used ${commas(Math.round(used))} kWh, and the panels made ${commas(Math.round(made))} kWh, ${Math.round(made / used * 100)}% of that.` : "");
    $("power-new").hidden = !one || past.length >= 23;
    this.drawChart();
  },
  drawChart() {
    const box = $("power-chart"), W = Math.max(420, box.clientWidth), pts = this.points(), L = 44, R = 12, T = 8, H1 = 120, GAP = 26, H2 = 62, B = 20, H = T + H1 + GAP + H2 + B;
    const most = Math.max(20, ...pts.flatMap(p => [p.use || 0, p.sun])), step = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find(s => most / s <= 4) || 5000, top = Math.ceil(most / step) * step;
    const x = i => L + (W - L - R) * i / (pts.length - 1), y1 = v => T + H1 * (1 - v / top), T2 = T + H1 + GAP, y2 = v => T2 + H2 * (1 - v), n = v => v.toFixed(1);
    /* Lines, broken where nothing is known */
    const path = (key, y) => { let d = "", pen = false; pts.forEach((p, i) => { if (p[key] === null) { pen = false; return; } d += `${pen ? "L" : "M"}${n(x(i))} ${n(y(p[key]))}`; pen = true; }); return d; };
    const runs = (key, y, base) => { const all = []; let run = []; pts.forEach((p, i) => { if (p[key] === null) { if (run.length) all.push(run); run = []; } else run.push(i); }); if (run.length) all.push(run);
      return all.map(r => `M${n(x(r[0]))} ${n(base)}${r.map(i => `L${n(x(i))} ${n(y(pts[i][key]))}`).join("")}L${n(x(r.at(-1)))} ${n(base)}Z`).join(""); };
    const { use, sun, battery, grid, axis, ink } = POWER_LOOK, text = (tx, ty, t, anchor) => `<text x="${n(tx)}" y="${n(ty)}" text-anchor="${anchor}" fill="${ink}" font-size="11">${t}</text>`;
    const line = (y, c) => `<line x1="${L}" x2="${W - R}" y1="${n(y)}" y2="${n(y)}" stroke="${c}" stroke-width="1"/>`, end = (key, y, c) => pts.at(-1)[key] === null ? "" : `<circle cx="${n(x(pts.length - 1))}" cy="${n(y(pts.at(-1)[key]))}" r="4" fill="${c}" stroke="#fff" stroke-width="2"/>`;
    let s = "";
    for (let v = 0; v <= top; v += step) s += line(y1(v), v ? grid : axis) + text(L - 6, y1(v) + 4, `${commas(v)}${v === top ? " kW" : ""}`, "end");
    for (const v of [0, 0.5, 1]) s += line(y2(v), v ? grid : axis) + text(L - 6, y2(v) + 4, `${v * 100}%`, "end");
    pts.forEach((p, i) => { if (p.now) s += text(x(i), H - 5, "Now", "end"); else if (p.hour % 3 === 0 && i < pts.length - 2) s += text(x(i), H - 5, mechanics.clockText(p.hour), i ? "middle" : "start"); });
    s += text(L, T2 - 8, "Battery charge", "start");
    s += `<path d="${runs("sun", y1, y1(0))}" fill="${sun}" opacity=".14"/><path d="${path("sun", y1)}" fill="none" stroke="${sun}" stroke-width="2" stroke-linejoin="round"/>`;
    s += `<path d="${path("use", y1)}" fill="none" stroke="${use}" stroke-width="2" stroke-linejoin="round"/>`;
    s += `<path d="${runs("level", y2, y2(0))}" fill="${battery}" opacity=".18"/><path d="${path("level", y2)}" fill="none" stroke="${battery}" stroke-width="2" stroke-linejoin="round"/>`;
    s += end("sun", y1, sun) + end("use", y1, use) + end("level", y2, battery);
    if (this.at !== null && pts[this.at]) {
      const p = pts[this.at], X = n(x(this.at)), dot = (key, y, c) => p[key] === null ? "" : `<circle cx="${X}" cy="${n(y(p[key]))}" r="4" fill="${c}" stroke="#fff" stroke-width="2"/>`;
      s += `<line x1="${X}" x2="${X}" y1="${T}" y2="${T2 + H2}" stroke="${ink}" stroke-width="1"/>` + dot("sun", y1, sun) + dot("use", y1, use) + dot("level", y2, battery);
    }
    this.shape = { L, R, W, count: pts.length };
    const svg = $("power-svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("height", H);
    svg.innerHTML = s;
    this.drawTip(pts, x);
  },
  drawTip(pts, x) {
    const tip = $("power-tip"), p = this.at === null ? null : pts[this.at];
    tip.hidden = !p;
    if (!p) return;
    fillRows("power-tip-rows", [[p.now ? "Now" : `${mechanics.clockText(p.hour)}–${mechanics.clockText((p.hour + 1) % 24)}`, ""], ["Drones usage", p.use === null ? "Not known" : `${commas(Math.round(p.use))} kW`], ["Solar production", `${commas(Math.round(p.sun))} kW`], ["Battery", p.level === null ? "Not known" : `${Math.round(p.level * 100)}%`]]);
    const left = x(this.at) / this.shape.W * $("power-chart").clientWidth, right = left > $("power-chart").clientWidth / 2;
    tip.style.left = right ? "" : `${left + 12}px`;
    tip.style.right = right ? `${$("power-chart").clientWidth - left + 12}px` : "";
  },
  listen() {
    const box = $("power-chart"), point = i => { this.at = i; this.drawChart(); };
    box.onpointermove = e => {
      if (!this.shape) return;
      const r = box.getBoundingClientRect(), { L, R, W, count } = this.shape, at = (e.clientX - r.left) / r.width * W;
      point(Math.min(count - 1, Math.max(0, Math.round((at - L) / (W - L - R) * (count - 1)))));
    };
    box.onpointerleave = box.onblur = () => point(null);
    box.onkeydown = e => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by) return;
      e.preventDefault(); e.stopPropagation();
      point(Math.min(23, Math.max(0, (this.at ?? 24) + by)));
    };
    $("power-reset").onclick = () => this.resetBest();
    $("power-all").onclick = () => this.show(null);
    $("solar").addEventListener("toggle", () => staff.draw());
  },
  toSave() { return { levels: this.levels.map(v => v === null ? null : +v.toFixed(3)), recent: +this.recent.toFixed(2), best: this.best === null ? null : +this.best.toFixed(1), at: day.elapsed }; },
  restore(s) {
    if (!s) return;
    if (Array.isArray(s.levels) && s.levels.length === 24) this.levels = s.levels.map(v => v !== null && v >= 0 && v <= 1 ? v : null);
    if (s.recent > 0) this.recent = +s.recent;
    if (s.best > 0) this.best = +s.best;
  }
};
