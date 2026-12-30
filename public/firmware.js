/* Drones' names, and firmware for drones and electric taxis. A release comes out every other day at midnight, and is named after its date: yymmdd.
   Vehicles install the latest one while they charge or wait at a base or garage, when it's quiet. One that has fallen too far behind
   gets no more work: it goes in and is updated first. */

const DRONE_NAMES = ["Speedy", "Biscuit", "Pip", "Zippy", "Noodle", "Buzz", "Peanut", "Waffles", "Dash", "Pickles", "Bumble", "Sprout", "Comet", "Mochi", "Turbo", "Button",
  "Skye", "Muffin", "Jet", "Tater", "Doodle", "Rocket", "Bean", "Whirly", "Nugget", "Breezy", "Olive", "Bolt", "Dumpling", "Scout", "Pogo", "Marshmallow",
  "Ziggy", "Cupcake", "Falcon", "Pebbles", "Hopper", "Pudding", "Swoosh", "Clover", "Gizmo", "Tofu", "Feather", "Popcorn", "Sparky", "Dottie", "Kiwi", "Tumble",
  "Flapjack", "Twinkle", "Churro", "Robin", "Snickers", "Blip", "Poppy", "Sunny", "Hiccup", "Truffle", "Zoomie", "Maple", "Bubbles", "Fidget", "Cricket", "Pickle"];
/* A drone keeps its number for life, and so its name */
const droneName = number => `${DRONE_NAMES[(number * 37 + 12) % DRONE_NAMES.length]} ${number}`;

const RELEASE_HOURS = 48;                            // on the clock, from one release to the next
const MOST_SKIPPED = 2;                              // releases a vehicle can be behind and still work
const UPDATE_SECONDS = 120;                          // of play
const UPDATES_AT_ONCE = 0.15;                        // the most of the fleet that updates early, before it has to
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* On each vehicle: firmware (which release it has, counted from the first), and updating (seconds left, or 0) */
const firmware = {
  midnight: null, first: null, told: null,           // midnight: when the first came out, in hours on the clock. first: its date, as a time. told: the last one announced

  /* The first day that this is played counts as the date it really is */
  start() {
    const now = new Date();
    this.midnight = day.elapsed - day.hour;
    this.first = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  },
  get latest() {
    if (this.midnight === null) this.start();
    return Math.floor((day.elapsed - this.midnight) / RELEASE_HOURS + 1e-9);
  },
  /* yymmdd */
  name(n) { return new Date(this.first + n * RELEASE_HOURS * 3600000).toISOString().slice(2, 10).replaceAll("-", ""); },
  get today() {
    const { latest } = this, d = new Date(this.first + Math.floor((day.elapsed - this.midnight) / 24 + 1e-9) * 86400000);
    return latest === null ? "" : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
  },

  has: c => c instanceof Drone || c.electric,
  behind(c) { return Math.max(0, this.latest - c.firmware); },
  tooOld(c) { return this.has(c) && this.behind(c) > MOST_SKIPPED; },
  /* No new work for it: it is being updated, or has to be */
  holds(c) { return c.updating > 0 || this.tooOld(c); },
  /* Where it can be updated: on the ground at a base, in a garage, or at a charger */
  docked(c) {
    if (c instanceof Drone) return !!c.marker.parked && !!c.at && c.state !== "REPAIR";
    return c.state === "UPDATE" || c.state === "HOME" && c.service > 0 || c.state === "IDLE" && c.auto && !!c.marker.parked;
  },
  installing(c) { return c.updating > 0 && this.docked(c); },
  current(c) { c.firmware = this.latest; c.updating = 0; },

  update(dt) {
    const { latest } = this, all = [...cars, ...drones].filter(this.has);
    if (this.told === null) this.told = latest;
    if (latest > this.told) {
      this.told = latest;
      const old = all.filter(c => this.tooOld(c)).length;
      if (all.length) news.add(`📡 Firmware ${this.name(latest)} is out for ${drones.length ? "drones" : ""}${drones.length && all.length > drones.length ? " and " : ""}${all.length > drones.length ? "electric taxis" : ""}.${old ? ` ${old} ${old === 1 ? "has" : "have"} to update before taking more orders.` : ""}`);
    }
    const quiet = day.night || !orders.waiting.length;
    let busy = all.filter(c => c.updating > 0).length;
    for (const c of all) {
      if (!this.docked(c)) {
        if (c instanceof Car && c.state === "IDLE" && !c.pulledOver && !c.staysPut && this.tooOld(c)) c.goUpdate();
        continue;
      }
      if (c.updating > 0) {
        if ((c.updating -= dt) > 0) continue;
        this.current(c);
        if (c.state === "UPDATE") c.leaveGarage();
        save();
      } else if (this.tooOld(c) || this.behind(c) && !c.chargedFor && !c.undelivered && busy < all.length * UPDATES_AT_ONCE && (quiet || c instanceof Drone && c.grounded)) {
        c.updating = UPDATE_SECONDS;
        busy++;
      }
    }
  },

  /* For the report: [text, small print, class] */
  cell(c) {
    if (!this.has(c)) return ["–", ""];
    const n = this.behind(c);
    return [this.name(c.firmware), this.installing(c) ? "Updating" : this.holds(c) ? "Too old" : n ? `${n} behind` : "Latest", this.tooOld(c) ? "bad" : ""];
  },
  /* How many of these are up to date */
  share(list) { return list.length ? `${commas(list.filter(c => !this.behind(c)).length)} of ${commas(list.length)}` : "–"; },
  /* What it is doing about it: [text, small print], or null */
  status(c) {
    if (this.installing(c)) return ["Updating firmware", `${minutes(Math.ceil(c.updating))} left${c.service > 0.01 || c.runs < c.fullAt * 0.98 && c.state !== "IDLE" ? ", charging" : ""}`];
    if (c.state === "TO_UPDATE") return ["Going to the garage", "Firmware update"];
    return c instanceof Drone && c.state === "IDLE" && this.holds(c) && !c.marker.parked && !c.waitingTo ? ["Going to the base", "Firmware update"] : null;
  },

  toSave() { return this.midnight === null ? null : { midnight: this.midnight, first: this.first }; },
  restore(s) { if (s && Number.isFinite(s.midnight) && Number.isFinite(s.first)) { this.midnight = s.midnight; this.first = s.first; } },
  vehicleToSave: c => ({ firmware: c.firmware, updating: Math.ceil(c.updating) || undefined }),
  /* Those from before there was any have one of the last few */
  restoreVehicle(c, s) {
    c.firmware = s && Number.isInteger(s.firmware) ? Math.min(this.latest, s.firmware) : this.latest - randInt(0, MOST_SKIPPED);
    c.updating = s && s.updating > 0 ? Math.min(UPDATE_SECONDS, s.updating) : 0;
  }
};
