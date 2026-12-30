/* Now and then a drone base goes down. Its drones can still fly on the charge they have, but none can charge there.
   It takes a mechanic to get it working again, or the player: without either it stays down. See jobs. */

const MAINTENANCE_EVERY_DAYS = 3;                    // for each base, on average
const MAINTENANCE_HOURS = [2, 5];                    // on the game clock: the longest it takes with a mechanic, who is usually quicker

const CHARGERS_PER_BASE = 10;

const RUNWAY_HURRY = 0.1;                                  // share of a full battery
const RUNWAY_SECONDS = 2, HOLD_METRES = 45;          // one landing or takeoff at a time takes this long, and how far out drones wait for it

/* Whose turn it is to land at or leave a base: first come, first served, but whoever is about to run out of power lands first. Ask on every update until the answer is yes. */
const runway = {
  ask(base, drone, dt) {
    const queue = base.queue = base.queue || [];
    if (!queue.includes(drone)) queue.push(drone);
    drone.asked = { base, at: clock };
    // Drop any that were lost, sold or changed their plans
    base.queue = queue.filter(d => drones.includes(d) && d.asked && d.asked.base === base && clock - d.asked.at <= Math.max(0.5, dt * 3));
    const l = base.lander;                                  // the last one told to land: still on its way down?
    if (l && l.cleared === base && drones.includes(l)) return false;
    const next = base.queue.filter(d => !d.at && d.runs < d.rules.runs * RUNWAY_HURRY).sort((a, b) => a.runs - b.runs)[0] || base.queue[0];
    if (next !== drone || clock < (base.runwayFree || 0)) return false;
    base.queue.splice(base.queue.indexOf(drone), 1);
    drone.asked = null;
    base.lander = drone.at ? null : drone;
    base.runwayFree = clock + RUNWAY_SECONDS;
    return true;
  },
  /* Seconds until a drone that joins the queue now gets its turn */
  wait: base => Math.max(0, (base.runwayFree || 0) - clock) + (base.queue || []).length * RUNWAY_SECONDS
};

/* Who gets to charge. Drones keep their charger until they are done; free ones go to empty drones first, then to whoever has waited longest. */
const chargers = {
  update() {
    for (const base of bases) {
      const here = drones.filter(d => d.pad === base), down = maintenance.isDown(base);
      for (const d of here) {
        if (!d.wantsCharge) { d.plugged = false; d.queuedAt = null; }
        else if (d.queuedAt === null) d.queuedAt = clock;
        if (down) d.plugged = false;
      }
      if (down) continue;
      const waiting = here.filter(d => d.wantsCharge && !d.plugged), free = CHARGERS_PER_BASE - here.filter(d => d.plugged).length;
      if (free <= 0 || !waiting.length) continue;
      waiting.sort((a, b) => (b.service > 0) - (a.service > 0) || a.queuedAt - b.queuedAt);
      for (const d of waiting.slice(0, free)) d.plugged = true;
    }
  }
};

const maintenance = {
  isDown: base => !!base.downUntil,
  start(base) {
    base.downUntil = day.elapsed + MAINTENANCE_HOURS[0] + Math.random() * (MAINTENANCE_HOURS[1] - MAINTENANCE_HOURS[0]);
    base.sign = map.addMarker({ pos: { x: base.x + 9, y: base.y + 9 }, emoji: "🚧", size: 22, zoomRange: [12, 60], z: 7,
      onClick: () => { if (jobs.offer && jobs.offer.base === base) jobs.accept(); else drivePlayerTo(base.stop); } });
    const n = drones.filter(d => d.home === base).length;
    news.add(`🚧 ${lotName(base)} is down for maintenance. Its ${n} drone${n === 1 ? "" : "s"} can't charge until ${jobs.crew.length ? "a mechanic has fixed it, in about an hour" : "you hire a mechanic or fix it yourself"}.`, base);
    save();
  },
  finish(base) {
    base.downUntil = base.mechanicAt = null;
    base.jobPassed = base.jobTried = false;
    map.removeMarker(base.sign);
    base.sign = null;
  },
  update(dt) {
    const hours = dt * 24 / day.seconds;
    for (const base of bases) {
      if (base.downUntil) {
        if (!jobs.crew.length) {                             // nobody is working on it: the time only counts from when a mechanic starts
          base.mechanicAt = null;
          base.downUntil = Math.max(base.downUntil, day.elapsed + MAINTENANCE_HOURS[0]);
        }
        if (base.downUntil > day.elapsed) continue;
        this.finish(base);
        news.add(`✅ ${lotName(base)} is working again.`, base);
        save();
      } else if (drones.some(d => d.home === base) && Math.random() < settings.drone.maintenance * hours / 24 / MAINTENANCE_EVERY_DAYS) this.start(base);
    }
  },
  /* A saved closure picks up where it was, without the message */
  restore(base, until) {
    if (!(until > 0)) return;
    this.start(base);
    base.downUntil = until;
    news.items.pop();
  }
};
