/* Ice storms: a rare event for the whole map. A few hours' warning, then sleet that grounds the drones while the roads freeze,
   then clear skies over icy roads, when drones can fly but taxis crawl and crash, then a thaw. Times are hours on the game clock. */

const ICE_HOURS = { warning: 3, sleet: 1.5, icy: 6, thaw: 1 };
const ICE_ROAD_SPEED = 0.35;                         // share of normal speed on fully iced roads
const ICE_DEMAND = 1.5, ICE_PATIENCE = 1.5;          // people stay in and order more, and know it will be slow
const STORM_PAY = 1.5;                               // customers pay this many times the usual while the roads are icy
const LAST_ORDERS_HOURS = 0.5;                       // taxis that will stay home take no new orders this long before the sleet
const ICE_CHOICES = { park: "All stay home", careful: "Careful ones drive", all: "All drive" };

const ice = {
  phase: "clear", until: null, choice: "careful", crashes: 0,        // until: when this phase ends, on day.elapsed

  get cold() { return this.phase === "sleet" || this.phase === "icy" || this.phase === "thaw"; },
  get left() { return Math.max(0, this.until - day.elapsed); },
  /* How iced over the roads are, 0 to 1 */
  get cover() {
    return this.phase === "icy" ? 1 : this.phase === "sleet" ? 1 - this.left / ICE_HOURS.sleet : this.phase === "thaw" ? this.left / ICE_HOURS.thaw : 0;
  },
  get roadFactor() { return 1 - (1 - ICE_ROAD_SPEED) * this.cover; },
  get demand() { return this.cold ? ICE_DEMAND : 1; },
  get pay() { return this.cold ? STORM_PAY : 1; },

  /* Is this taxi's driver told to stay off the roads? */
  staysHome(car) {
    if (!this.cold && !(this.phase === "warning" && this.left < LAST_ORDERS_HOURS)) return false;
    return car.auto || this.choice === "park" || (this.choice === "careful" && car.habit !== "careful");
  },
  choose(choice) {
    this.choice = choice;
    cars.forEach(c => c.obeyIce());
    save();
  },

  /* The next one: a random number of days away, at an hour that puts the icy part in the daytime */
  plan() {
    const days = settings.ice.every * (0.6 + 0.8 * Math.random()), at = day.elapsed + days * 24, hourThen = (day.hour + days * 24) % 24;
    this.phase = "clear";
    this.until = Math.max(day.elapsed + 6, at - hourThen + 3 + Math.random() * 8);
  },
  /* Bring one on now, with little warning */
  startNow() { if (this.phase === "clear") this.warn(LAST_ORDERS_HOURS); },
  warn(hours) {
    this.phase = "warning"; this.until = day.elapsed + hours; this.crashes = 0;
    news.add(`🧊 Ice storm coming in about ${hours < 1 ? "half an hour" : `${hours} hours`}. Choose which taxis drive, and get your drones ready.`);
    save();
  },

  update() {
    if (!settings.ice.on) {
      if (this.cold) rain.endSleet();
      this.phase = "clear"; this.until = null;
      return;
    }
    if (this.until === null) this.plan();
    if (day.elapsed < this.until) return;
    if (this.phase === "clear") this.warn(ICE_HOURS.warning);
    else if (this.phase === "warning") {
      this.next("sleet");
      rain.startSleet();
      cars.forEach(c => c.obeyIce());
      news.add("🌨️ Sleet is falling. Drones are grounded, the roads are freezing over, and drone bases and gas stations may lose power.");
    } else if (this.phase === "sleet") {
      this.next("icy");
      rain.endSleet();
      news.add(`🚁 The sleet is ending. Roads are solid ice, but drones can fly. Every delivery pays ${Math.round(STORM_PAY * 100 - 100)}% extra.`);
    } else if (this.phase === "icy") {
      this.next("thaw");
      news.add("🌤️ The ice is starting to melt.");
    } else {
      const n = this.crashes;
      this.plan();
      news.add(`✅ The roads are clear again. ${n ? `${n} taxi${n === 1 ? "" : "s"} crashed on the ice.` : "No taxis crashed on the ice."}`);
    }
    save();
  },
  next(phase) { this.phase = phase; this.until = day.elapsed + ICE_HOURS[phase]; },

  toSave() { return { phase: this.phase, until: this.until, choice: this.choice, crashes: this.crashes }; },
  restore(s) {
    if (!s) return;
    if (ICE_CHOICES[s.choice]) this.choice = s.choice;
    if (!Number.isFinite(s.until) || !(s.phase === "clear" || ICE_HOURS[s.phase])) return;
    Object.assign(this, { phase: s.phase, until: s.until, crashes: s.crashes || 0 });
    if (this.phase === "sleet") rain.startSleet();
  },

  /* Sparkles drifting off the ice, drawn over everything */
  drawSky(g, map) {
    if (this.cover < 0.1) return;
    const t = performance.now() / 1000;
    g.fillStyle = "#fff";
    for (let i = 0; i < 40; i++) {
      const a = Math.sin(t * (0.8 + (i % 5) * 0.3) + i * 2.4) * this.cover;
      if (a <= 0.3) continue;
      g.globalAlpha = (a - 0.3) * 0.9;
      const x = (i * 0.61803399 % 1) * map.w, y = (i * 0.75487767 % 1) * map.h, r = 1 + i % 3 * 0.5;
      g.fillRect(x - r * 2, y - 0.5, r * 4, 1); g.fillRect(x - 0.5, y - r * 2, 1, r * 4);
    }
    g.globalAlpha = 1;
  },

  draw() {
    $("ice").hidden = this.phase === "clear";
    if (this.phase === "clear") return;
    const h = this.left, time = h >= 1 ? `${Math.round(h * 2) / 2}h` : `${Math.max(1, Math.ceil(h * 60))} min`;
    setText("ice-text", { warning: `🧊 Ice storm in ${time}`, sleet: `🌨️ Sleet, ${time} left. ${rain.groundedText()}`,
      icy: `🧊 Icy roads for ${time}. Drones can fly`, thaw: `🌤️ Ice melting, ${time} left` }[this.phase]);
    for (const c in ICE_CHOICES) $(`ice-${c}`).setAttribute("aria-pressed", String(this.choice === c));
    const n = cars.filter(c => !c.auto && !c.needsDriver && (ice.choice === "all" || (ice.choice === "careful" && c.habit === "careful"))).length;
    setText("ice-count", cars.length ? `${n} of ${cars.length} taxis on the road` : "You have no taxis to worry about");
    setText("ice-down", outages.summary());
    $("ice-down").hidden = !outages.summary();
  },
  /* Called once by game.js when everything has loaded */
  listen() {
    for (const c in ICE_CHOICES) { setText(`ice-${c}`, ICE_CHOICES[c]); $(`ice-${c}`).onclick = () => this.choose(c); }
    $("ice-now").onclick = () => { if (settings.ice.on) { this.startNow(); showSettings(false); } };
  }
};

/* What the weather does to cars, and why */
const roadFactor = () => (rain.sleet ? 1 : rain.roadFactor) * ice.roadFactor;
const slowRoads = () => ice.cover > 0.05 ? "icy roads" : "wet roads";
