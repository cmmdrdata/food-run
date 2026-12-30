/* How the fleet spends its time and money over the last 24 hours on the clock, and whether more or fewer vehicles would pay.
   The advice is live: it plays a typical day forward for the fleet as it is and for bigger and smaller ones, using today's
   demand, prices and settings, and how quickly this fleet has been delivering. */

const PAYBACK_DAYS = 3;                    // a new vehicle should earn its price back within this many days
const MOST_AT_ONCE = 30, MOST_SOLD = 10;    // largest change suggested in one go
const BUSY_DAY = 1.25;                     // before suggesting a sale, check the fleet could still cope with this many times the usual orders
const TYPICAL = { car: 0.018, drone: 0.021 };              // deliveries a second when busy, until this fleet's own pace is known
const TYPICAL_WEIGHT = 1500;               // busy seconds before the fleet's own pace counts for more than the typical one
const MOVING_SHARE = 0.8;                  // of a taxi's working time: the rest is red lights and drop-offs, when nothing breaks
const WORTH_SAYING = 0.005;                // ignore changes that would make less difference than this share of profit
const STEP_SECONDS = 5;                    // of the forecast
const QUEUE_SHARE = 0.15;                  // vehicles take the closest order, so those served have waited less than the whole queue
const TRIP_SHARE = 0.55;                  // share of a vehicle's time per delivery that the customer waits through
const USES = ["idle", "work", "service", "repair", "rain"];
const KINDS = {
  car: { one: "taxi", many: "taxis", price: () => COST.car, energy: () => ENERGY.gas, list: () => cars },
  drone: { one: "drone", many: "drones", price: () => COST.drone, energy: () => ENERGY.charge, list: () => drones }
};
const kindOf = c => c instanceof Drone ? "drone" : "car";
const emptyTotals = () => ({ idle: 0, work: 0, service: 0, repair: 0, rain: 0, done: 0, pay: 0, energy: 0, repairs: 0, crashed: 0, fines: 0, breakdowns: 0, iceBusy: 0, iceDone: 0 });   // breakdowns: the part of repairs due to them; ice...: the part during ice storms, which say little about a typical day
const emptyUse = () => ({ time: 0, car: emptyTotals(), drone: emptyTotals() });

const stats = {
  use: Array(24).fill(null),                                // one entry per hour of the day, the latest time round
  nowUse: emptyUse(), hour: null, drawn: 0, confirming: null,         // confirming: a sale waiting for a second click
  toSell: { car: null, drone: null },

  /* What a vehicle is doing: exactly one of USES */
  doing(c) {
    if (["REPAIR", "TO_SHOP", "TOWED"].includes(c.state)) return "repair";
    if (c.service > 0 || c.state === "HOME" || (c instanceof Drone && c.marker.parked && c.marker.battery === "charging")) return "service";
    return c.state === "SHELTER" ? "rain" : c.state === "IDLE" ? "idle" : "work";
  },
  add(c, what, amount) {
    this.nowUse[kindOf(c)][what] += amount;
    if (what === "done" && ice.cold) this.nowUse[kindOf(c)].iceDone += amount;
  },

  /* Called every half second or so */
  sample(dt) {
    const h = Math.floor(day.hour);
    if (this.hour === null) this.hour = h;
    if (h !== this.hour) {                                   // the hour is complete: it replaces yesterday's
      this.use[this.hour] = this.nowUse;
      this.nowUse = emptyUse(); this.hour = h;
    }
    for (const c of [...cars, ...drones]) {
      const does = this.doing(c), t = this.nowUse[kindOf(c)];
      t[does] += dt;
      if (ice.cold && (does === "work" || does === "service")) t.iceBusy += dt;
    }
    this.nowUse.time += dt;
  },

  totals(kind) {
    const sum = emptyTotals();
    for (const b of [...this.use, this.nowUse]) if (b) for (const k in sum) sum[k] += b[kind][k] || 0;
    return sum;
  },
  get daySeconds() { return settings.orders.day * 60; },

  /* What one busy vehicle manages: deliveries a second, and the cost of each */
  pace(kind) {
    const t = this.totals(kind), k = KINDS[kind], rules = kind === "car" ? settings.car : settings.drone;
    const trips = (t.done - t.iceDone + TYPICAL[kind] * rules.speed * TYPICAL_WEIGHT) / (t.work + t.service - t.iceBusy + TYPICAL_WEIGHT);
    const repairs = (REPAIR_COST[0] + REPAIR_COST[1]) / 2 / (rules.repair * 3600), away = (REPAIR_SECONDS[0] + REPAIR_SECONDS[1]) / 2 + 30;
    return {
      trips: trips * (1 - away / (rules.repair * 3600 + away)),          // less the time spent at the shop
      cost: k.energy() + repairs / trips + (t.crashed * k.price() + t.fines + t.breakdowns) / Math.max(100, t.done)
    };
  },

  /* The average change to pay for this much frustration: customers differ, so it slides from one mood to the next */
  usualTip(share) {
    let last = null;
    for (const [upTo, , , , tip] of MOODS) {
      const middle = Math.min(1, upTo) - 0.125;
      if (share <= middle || upTo >= 1) return last ? last.tip + (tip - last.tip) * Math.min(1, (share - last.middle) / (middle - last.middle)) : tip;
      last = { middle, tip };
    }
  },

  /* Profit in a typical day with this many taxis and drones. Orders queue up, are served as fast as the fleet can manage, and
     are lost once customers run out of patience. */
  forecast(carCount, droneCount, pace, busier = 1) {
    const { car, drone } = pace, patience = (PATIENCE_SECONDS[0] + PATIENCE_SECONDS[1]) / 2;
    const clear = (CLEAR_SECONDS[0] + CLEAR_SECONDS[1]) / 2 + CLOUD_SECONDS, cycle = clear + (RAIN_SECONDS[0] + RAIN_SECONDS[1]) / 2;
    const perSecond = orders.rushPerMinute / 60 * busier, length = this.daySeconds, start = 4;       // from the quietest hour
    const share = ISLAND && bases.length ? ISLAND_SHARE : 0;           // of orders that only drones can take
    let near = 0, far = 0, profit = 0;
    for (let t = 0; t < length; t += STEP_SECONDS) {
      const wet = settings.rain.on && t % cycle >= clear;
      const byCar = carCount * car.trips, byDrone = wet ? 0 : droneCount * drone.trips, able = byCar + byDrone;
      const came = perSecond * day.demandAt((start + t / length * 24) % 24, wet) * STEP_SECONDS;
      near += came * (1 - share); far += came * share;
      // Drones take whatever is closest, so island orders only get their share of them until the rest are served
      const fly = byDrone * STEP_SECONDS, spare = Math.max(0, fly + byCar * STEP_SECONDS - near);
      const farServed = Math.min(far, fly, Math.max(spare, far ? fly * far / (near + far) : 0)), drones = fly - farServed, taxis = byCar * STEP_SECONDS;
      const nearServed = Math.min(near, drones + taxis), served = farServed + nearServed;
      far -= farServed; near -= nearServed;
      const usual = carCount * car.trips + droneCount * drone.trips * (settings.rain.on ? clear / cycle : 1);
      far = Math.min(far, (usual - carCount * car.trips) * patience);
      near = Math.min(near, usual * patience);                           // the rest give up
      if (!served) continue;
      const wait = QUEUE_SHARE * (near + far) / usual + TRIP_SHARE * (byCar / car.trips + byDrone / drone.trips) / able;
      const tip = this.usualTip(wait / patience);
      profit += 15 * (1 + tip) * (nearServed + farServed * ISLAND_PAY) - farServed * drone.cost
        - (nearServed ? nearServed * (taxis * car.cost + drones * drone.cost) / (taxis + drones) : 0);
    }
    return profit;
  },

  /* Taxis whose breakdowns cost so much more than a new one's that trading them in pays for itself within PAYBACK_DAYS */
  worthReplacing() {
    const t = this.totals("car"), all = USES.reduce((sum, u) => sum + t[u], 0);
    const working = all > TYPICAL_WEIGHT ? (t.work + t.repair / 4) / all : 0.7;    // on the road, as wear is counted
    const hours = this.daySeconds / 3600 * working, away = (REPAIR_SECONDS[0] + REPAIR_SECONDS[1]) / 2 + 60;
    const each = (REPAIR_COST[0] + REPAIR_COST[1]) / 2 + away * working * TYPICAL.car * 14;     // the bill, and deliveries missed
    /* Trips to the shop in a day. A breakdown also puts off the next regular repair. */
    const visits = days => {
      const rate = MOVING_SHARE * Car.breakdownsPerHour(days + PAYBACK_DAYS / 2);
      return hours * (rate ? rate / (1 - Math.exp(-rate * settings.car.repair)) : 1 / settings.car.repair);
    };
    const best = { list: [], price: 0, daily: 0, money: 0 };
    for (const c of cars) {
      const price = COST.car - c.resale, daily = (visits(c.ageDays) - visits(0)) * each, money = daily * PAYBACK_DAYS - price;
      if (money < 5 || best.price + price > cash) continue;
      best.list.push(c); best.price += price; best.daily += daily; best.money += money;
    }
    return best;
  },

  /* The one change that makes the most difference over PAYBACK_DAYS, if any does */
  suggest() {
    if (!cars.length && !drones.length) return null;
    const pace = { car: this.pace("car"), drone: this.pace("drone") }, now = this.forecast(cars.length, drones.length, pace);
    const nowBusy = this.forecast(cars.length, drones.length, pace, BUSY_DAY);
    const least = Math.max(20, WORTH_SAYING * now * PAYBACK_DAYS);
    let best = null;
    for (const kind in KINDS) {
      const { price, list } = KINDS[kind], old = list().map(c => c.resale);
      const forecast = (n, busier) => this.forecast(cars.length + (kind === "car" ? n : 0), drones.length + (kind === "drone" ? n : 0), pace, busier);
      const consider = (act, count, daily, money, newBases = 0) => { if (money > (best ? best.money : least)) best = { act, kind, count, daily, money, newBases }; };
      const extraBases = n => kind === "drone" ? Math.max(0, Math.ceil((drones.length + n) / DRONES_PER_BASE) - bases.length) : 0;
      let back = 0;
      for (let n = 1; n <= MOST_AT_ONCE; n++) {
        const more = forecast(n, 1) - now;
        consider("add", n, more, more * PAYBACK_DAYS - n * price() - extraBases(n) * COST.base, extraBases(n));
        if (n > MOST_SOLD || n > old.length || n === cars.length + drones.length) continue;   // never the whole fleet
        const less = Math.min(0, forecast(-n, BUSY_DAY) - nowBusy, forecast(-n, 1) - now);
        back += old[n - 1];
        consider("sell", n, less, back + less * PAYBACK_DAYS);
      }
    }
    const swap = this.worthReplacing(), swaps = swap.list.length;
    if (swaps && swap.money > (best ? best.money : 20)) {
      return { act: "replace", kind: "car", count: swaps, daily: swap.daily, money: swap.money,
        text: `Replace your ${swaps === 1 ? "oldest taxi" : `${swaps} oldest taxis`}: saves about $${commas(Math.round(swap.daily))} a day in breakdowns for $${commas(swap.price)}` };
    }
    if (!best) return { text: "Your fleet is about the right size" };
    const { act, kind, count, daily } = best, name = `${count} ${count === 1 ? KINDS[kind].one : KINDS[kind].many}`;
    const money = `$${commas(Math.abs(Math.round(daily)))}`;
    const back = KINDS[kind].list().slice(0, count).reduce((sum, c) => sum + c.resale, 0);
    best.text = act === "add" ? `Add ${name}${best.newBases ? ` and ${best.newBases} base${best.newBases === 1 ? "" : "s"}` : ""}: about ${money} more profit a day for $${commas(count * KINDS[kind].price() + best.newBases * COST.base)}`
      : `Sell ${name}: get $${commas(back)} back, and ${Math.round(daily) < 0 ? `lose only about ${money} a day` : "lose little or no profit"}`;
    return best;
  },

  /* How many the Sell button would sell: the player's choice, else what is suggested, else one */
  sellCount(kind) {
    const a = this.advice, wanted = this.toSell[kind] || (a && a.act === "sell" && a.kind === kind ? a.count : 1);
    return Math.max(1, Math.min(wanted, KINDS[kind].list().length));
  },

  draw() {
    const now = performance.now();
    if (this.drawn && now - this.drawn < 1000) return;
    this.drawn = now;
    const advice = this.advice = this.suggest();
    $("advice").hidden = !(advice && advice.act);
    if (advice && advice.act) setText("advice", `💡 ${advice.text}`);
    if ($("report").hidden) return;
    setText("report-advice", advice ? `${advice.act ? "💡 " : ""}${advice.text}.` : "Buy a taxi or a drone to see how it does.");
    const hours = this.use.filter(Boolean).length + this.nowUse.time / (this.daySeconds / 24), perDay = 24 / Math.max(0.5, hours);
    setText("report-period", hours >= 24 ? "Over the last 24 hours on the clock." : `Over the last ${Math.max(1, Math.round(hours))} hour${Math.round(hours) > 1 ? "s" : ""} on the clock.`);
    const swap = this.worthReplacing(), swaps = swap.list.length;
    $("replace-row").hidden = !swaps;
    if (swaps) setText("replace-taxis", `Replace ${swaps === 1 ? "oldest taxi" : `${swaps} oldest taxis`} for $${commas(swap.price)}`);
    $("report-bench").hidden = !bench.length;
    setText("report-bench", `Drivers waiting for a taxi: ${bench.map(b => b.name).join(", ")}. They take the next ones you buy.`);
    for (const kind in KINDS) {
      const t = this.totals(kind), list = KINDS[kind].list(), all = USES.reduce((sum, u) => sum + t[u], 0);
      for (const u of USES) setText(`report-${kind}-${u}`, all && !(kind === "car" && u === "rain") ? `${Math.round(t[u] / all * 100)}%` : "–");
      const each = v => list.length ? `$${commas(Math.round(v * perDay / list.length))}` : "–";
      const lost = t.crashed * KINDS[kind].price();
      setText(`report-${kind}-pay`, each(t.pay));
      setText(`report-${kind}-costs`, each(t.energy + t.repairs + t.fines + lost));
      const n = this.sellCount(kind), going = list.slice(0, n), { one, many } = KINDS[kind];
      const asking = this.confirming && this.confirming.kind === kind && this.confirming.n === n && now < this.confirming.until;
      $(`sell-${kind}`).disabled = !list.length;
      $(`less-${kind}`).disabled = n <= 1;
      $(`more-${kind}`).disabled = n >= list.length;
      setText(`sell-${kind}`, !list.length ? `No ${many} to sell` : `${asking ? "Click again to sell" : "Sell"} ${n === 1 ? `oldest ${one}` : `${n} oldest ${many}`} for $${commas(going.reduce((sum, c) => sum + c.resale, 0))}`);
      $(`sell-${kind}`).classList.toggle("sure", !!asking);
      const names = going.slice(0, 3).map(c => kind === "car" ? `Taxi ${c.number} (${c.driver})` : `Drone ${c.number}`);
      setText(`who-${kind}`, names.join(", ") + (n > 3 ? ` and ${n - 3} more` : ""));
    }
  },

  /* For the saved game */
  toSave() { return { use: this.use }; },
  restore(s) { if (s && Array.isArray(s.use) && s.use.length === 24) this.use = s.use; }
};
