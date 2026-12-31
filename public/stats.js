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
const USUAL_TIP = 0.01;                    // average change to pay: tips and money taken off nearly cancel out, see HOPES
const TRIP_SHARE = 0.55;                  // share of a vehicle's time per delivery that the customer waits through
const TYPICAL_CHARGE = 1.1;                // dollars of electricity an electric taxi uses per delivery
const USES = ["idle", "work", "service", "repair", "rain"];
const KINDS = {
  car: { one: "taxi", many: "taxis", price: () => COST.car, energy: () => cars.length ? cars.reduce((sum, c) => sum + (c.electric ? TYPICAL_CHARGE : ENERGY.gas), 0) / cars.length : ENERGY.gas, list: () => cars },
  drone: { one: "drone", many: "drones", price: () => COST.drone, energy: () => ENERGY.charge, list: () => drones }
};
const COLUMNS = { gas: "Gas", electric: "Electric", auto: "Self-driving", drone: "Drones" };      // of the fleet report: taxis by type, in TAXI_TIERS order
const typeOf = c => Object.keys(COLUMNS)[c.tier || 0];                                          // of a taxi
const kindOf = c => c instanceof Drone ? "drone" : "car";
const emptyTotals = () => ({ idle: 0, work: 0, service: 0, repair: 0, rain: 0, done: 0, pay: 0, energy: 0, repairs: 0, crashed: 0, fines: 0, breakdowns: 0, rides: 0, fares: 0, trips: 0, tripFares: 0, tips: 0, washes: 0, washing: 0, parcels: 0, parcelPay: 0, iceBusy: 0, iceDone: 0 });   // breakdowns: the part of repairs due to them; the part of done and pay from passengers: rides and fares to the hospital and airport, trips and tripFares elsewhere, and tips from both; parcels and parcelPay: from special packages; ice...: the part during ice storms, which say little about a typical day
const emptyUse = () => ({ time: 0, car: emptyTotals(), drone: emptyTotals(), gas: emptyTotals(), electric: emptyTotals(), auto: emptyTotals() });      // taxis count under their type too

const LOADING_KNOTS = 15;                      // deliveries go up with top speed plus this much, measured by playing a day with every version

const stats = {
  use: Array(24).fill(null),                                // one entry per hour of the day, the latest time round
  nowUse: emptyUse(), hour: null, drawn: 0, confirming: null,         // confirming: a sale waiting for a second click
  toSell: { car: null, drone: null },

  used: { gas: 0, kwh: 0 },                          // gallons and kWh since the game began, the player's car included
  /* A vehicle got gas or charge for this many deliveries */
  fill(c, amount) { if (c instanceof Drone) this.used.kwh += KWH * amount; else this.used.gas += GALLONS * amount; },

  /* What a vehicle is doing: exactly one of USES */
  doing(c) {
    if (["REPAIR", "TO_SHOP", "TOWED", "UPGRADE"].includes(c.state)) return "repair";
    if (c.service > 0 || ["HOME", "TO_WASH", "WASH", "TO_UPDATE", "UPDATE"].includes(c.state) || firmware.installing(c) || (c instanceof Drone && c.marker.parked && c.marker.battery === "charging")) return "service";
    return c.state === "SHELTER" || c instanceof Drone && (c.down > 0 || c.tooWindy || c.tooDark && c.state === "IDLE") ? "rain" : c.state === "IDLE" ? "idle" : "work";
  },
  add(c, what, amount) {
    this.nowUse[kindOf(c)][what] += amount;
    if (kindOf(c) === "car") this.nowUse[typeOf(c)][what] += amount;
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
      if (c.empty || c.converting) continue;                                 // not waiting for an order: it has no driver
      const does = this.doing(c), t = this.nowUse[kindOf(c)];
      t[does] += dt;
      if (kindOf(c) === "car") this.nowUse[typeOf(c)][does] += dt;
      if (ice.cold && (does === "work" || does === "service")) t.iceBusy += dt;
    }
    this.nowUse.time += dt;
  },

  totals(kind) {
    const sum = emptyTotals();
    for (const b of [...this.use, this.nowUse]) if (b && b[kind]) for (const k in sum) sum[k] += b[kind][k] || 0;
    return sum;
  },
  get daySeconds() { return settings.orders.day * 60; },

  /* What one busy vehicle manages: deliveries a second, and the cost of each */
  pace(kind) {
    const t = this.totals(kind), k = KINDS[kind], rules = kind === "car" ? settings.car : settings.drone;
    const boost = kind === "drone" && drones.length ? drones.reduce((sum, d) => sum + d.boost, 0) / drones.length : 1;
    const trips = (t.done - t.iceDone + TYPICAL[kind] * rules.speed * boost * TYPICAL_WEIGHT) / (t.work + t.service - t.iceBusy + TYPICAL_WEIGHT);
    const repairs = (REPAIR_COST[0] + REPAIR_COST[1]) / 2 / (rules.repair * 3600), away = (REPAIR_SECONDS[0] + REPAIR_SECONDS[1]) / 2 + 30;
    return {
      trips: trips * (1 - away / (rules.repair * 3600 + away)),          // less the time spent at the shop
      cost: k.energy() + repairs / trips + (t.crashed * k.price() + t.fines + t.breakdowns) / Math.max(100, t.done)
    };
  },

  /* Profit in a typical day with this many taxis and drones. Orders queue up, are served as fast as the fleet can manage, and
     are lost once customers run out of patience. */
  forecast(carCount, droneCount, pace, busier = 1) {
    const { car } = pace;
    let { drone } = pace;
    const clear = (CLEAR_SECONDS[0] + CLEAR_SECONDS[1]) / 2 + CLOUD_SECONDS, cycle = clear + (RAIN_SECONDS[0] + RAIN_SECONDS[1]) / 2;
    const perSecond = orders.rushPerMinute / 60 * busier, length = this.daySeconds, start = 4;       // from the quietest hour
    const share = ISLAND && bases.length ? ISLAND_SHARE : 0;           // of orders that only drones can take
    const proof = Math.min(droneCount, drones.filter(d => d.rainproof).length);      // these also fly in the rain
    // Older versions can't fly in strong wind. Any new drones are v1, and the ones sold first are at the front.
    // Faster ones deliver more, though loading and landing take them all the same time: `pace` is for the average of those there are now.
    const useful = v => LOADING_KNOTS + DRONE_KNOTS[v - 1], now = drones.length ? drones.reduce((sum, d) => sum + useful(d.version), 0) / drones.length : useful(1);
    const flyable = v => (settings.wind.on && WIND_FLYABLE[v] || 1) * useful(v) / now, kept = drones.slice(Math.max(0, drones.length - droneCount));
    const calm = droneCount ? (kept.reduce((sum, d) => sum + flyable(d.version), 0) + (droneCount - kept.length) * flyable(1)) / droneCount : 1;
    drone = { ...drone, trips: drone.trips * calm };
    // and only stay out after dark from the next version on
    const lit = calm * droneCount ? kept.reduce((sum, d) => sum + (d.version >= NIGHT_VERSION ? flyable(d.version) : 0), 0) / (calm * droneCount) : 1;
    let near = 0, far = 0, profit = 0;
    for (let t = 0; t < length; t += STEP_SECONDS) {
      const wet = settings.rain.on && t % cycle >= clear;
      const hour = (start + t / length * 24) % 24, flying = wet ? proof : droneCount * (sky.darkAt(hour) ? lit : 1);
      const byCar = carCount * car.trips, byDrone = flying * drone.trips, able = byCar + byDrone;
      const came = perSecond * day.demandAt(hour, wet) * STEP_SECONDS;
      near += came * (1 - share); far += came * share;
      // Drones take whatever is closest, so island orders only get their share of them until the rest are served
      const fly = byDrone * STEP_SECONDS, spare = Math.max(0, fly + byCar * STEP_SECONDS - near);
      const farServed = Math.min(far, fly, Math.max(spare, far ? fly * far / (near + far) : 0)), drones = fly - farServed, taxis = byCar * STEP_SECONDS;
      const nearServed = Math.min(near, drones + taxis), served = farServed + nearServed;
      far -= farServed; near -= nearServed;
      const usual = carCount * car.trips + drone.trips * (settings.rain.on ? proof + (droneCount - proof) * clear / cycle : droneCount);
      // Orders nobody takes are lost once their customers are out of patience
      const trip = TRIP_SHARE * (carCount + droneCount) / (carCount * car.trips + droneCount * drone.trips), happy = trip * (HOPES[0] + HOPES[1]) / 2;
      const temper = Math.max(LEAST_TEMPER, trip * (TEMPER[0] + TEMPER[1]) / 2), patience = happy + temper;
      far = Math.min(far, (usual - carCount * car.trips) * patience);
      near = Math.min(near, usual * patience);                           // the rest give up
      if (!served) continue;
      profit += 15 * (1 + USUAL_TIP) * (nearServed + farServed * ISLAND_PAY) - farServed * drone.cost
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
    const visits = (days, share) => {
      const rate = MOVING_SHARE * share * Car.breakdownsPerHour(days + PAYBACK_DAYS / 2);
      return hours * (rate ? rate / (1 - Math.exp(-rate * settings.car.repair)) : 1 / settings.car.repair);
    };
    const best = { list: [], price: 0, daily: 0, money: 0 };
    for (const c of cars) {
      const price = c.price - c.resale, daily = (visits(c.ageDays, c.breakdownShare) - visits(0, c.breakdownShare)) * each, money = daily * PAYBACK_DAYS - price;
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
    if (!$("upgrades").hidden) this.drawUpgrades(now);
    if ($("report").hidden) return;
    staff.draw();
    setText("report-advice", advice ? `${advice.act ? "💡 " : ""}${advice.text}.` : "Buy a taxi or a drone to see how it does.");
    const soFar = this.nowUse.time / (this.daySeconds / 24), hours = this.use.filter(Boolean).length + soFar;
    setText("report-period", hours >= 24 ? "Over the last 24 hours on the clock." : `Over the last ${Math.max(1, Math.round(hours))} hour${Math.round(hours) > 1 ? "s" : ""} on the clock.`);
    setText("used-gas", `${commas(Math.round(this.used.gas))} gallons`);
    setText("used-kwh", `${commas(Math.round(this.used.kwh))} kWh`);
    const swap = this.worthReplacing(), swaps = swap.list.length;
    $("replace-row").hidden = !swaps;
    if (swaps) setText("replace-taxis", `Replace ${swaps === 1 ? "oldest taxi" : `${swaps} oldest taxis`} for $${commas(swap.price)}`);
    $("report-bench").hidden = !bench.length;
    setText("report-bench", `Drivers waiting for a taxi: ${bench.map(b => b.name).join(", ")}. They take the next gas or electric ones you buy.`);
    // Older hours don't say which type each taxi was
    const typed = this.use.filter(b => b && b.gas).length;
    $("report-typed").hidden = !cars.length || typed + soFar >= hours - 0.01;
    setText("report-typed", `Taxi types: only the last ${Math.max(1, Math.round(typed + soFar))} hour${Math.round(typed + soFar) > 1 ? "s" : ""} so far.`);
    for (const col in COLUMNS) {
      const drone = col === "drone", t = this.totals(col), all = USES.reduce((sum, u) => sum + t[u], 0);        // seconds, for all of them together
      const have = drone ? drones.length : cars.filter(c => typeOf(c) === col).length;
      for (const cell of $("report").querySelectorAll(`[data-col=${col}]`)) cell.hidden = !drone && !have && !all;
      setText(`report-${col}-have`, commas(have));
      if (col !== "gas") setText(`report-${col}-firmware`, firmware.share(drone ? drones : cars.filter(c => c.tier === (col === "auto" ? 2 : 1))));
      for (const u of USES) setText(`report-${col}-${u}`, all && (drone || u !== "rain") ? `${Math.round(t[u] / all * 100)}%` : "–");
      const each = v => all ? v / all * this.daySeconds : 0, cash = v => !all ? "–" : `${Math.round(v) < 0 ? "−" : ""}$${commas(Math.abs(Math.round(v)))}`;
      const costs = t.energy + t.repairs + t.washing + t.fines + t.crashed * KINDS[drone ? "drone" : "car"].price();
      setText(`report-${col}-done`, all ? commas(Math.round(each(t.done))) : "–");
      if (drone) setText("report-drone-parcels", t.parcels ? `${commas(t.parcels)} for $${commas(t.parcelPay)}` : "0");
      if (!drone) {
        setText(`report-${col}-trips`, t.trips ? `${commas(t.trips)} for $${commas(t.tripFares)}` : "0");
        setText(`report-${col}-rides`, t.rides ? `${commas(t.rides)} for $${commas(t.fares)}` : "0");
        setText(`report-${col}-washes`, t.washes ? `${commas(t.washes)} for $${commas(t.washing)}` : "0");
        setText(`report-${col}-tips`, col === "auto" ? "–" : `$${commas(t.tips)}`);
      }
      setText(`report-${col}-pay`, cash(each(t.pay)));
      setText(`report-${col}-energy`, cash(each(t.energy)));
      setText(`report-${col}-repairs`, cash(each(t.repairs)));
      setText(`report-${col}-costs`, cash(each(costs)));
      setText(`report-${col}-profit`, cash(each(t.pay - costs)));
    }
    for (const kind in KINDS) {
      const list = KINDS[kind].list();
      const n = this.sellCount(kind), going = list.slice(0, n), { one, many } = KINDS[kind];
      const mixed = kind === "drone" ? drones.some(d => d.planned > 1) : cars.some(c => c.tier);       // sold from the lowest version up
      const asking = this.confirming && this.confirming.kind === kind && this.confirming.n === n && now < this.confirming.until;
      $(`sell-${kind}`).disabled = !list.length;
      $(`less-${kind}`).disabled = n <= 1;
      $(`more-${kind}`).disabled = n >= list.length;
      setText(`sell-${kind}`, !list.length ? `No ${many} to sell` : `${asking ? "Click again to sell" : "Sell"} ${mixed ? n === 1 ? one : `${n} ${many}` : n === 1 ? `oldest ${one}` : `${n} oldest ${many}`} for $${commas(going.reduce((sum, c) => sum + c.resale, 0))}`);
      $(`sell-${kind}`).classList.toggle("sure", !!asking);
      const names = going.slice(0, 3).map(c => kind === "car" ? `Taxi ${c.number} (${c.auto ? "self-driving" : c.empty ? "no driver" : c.driver}${c.tier === 1 ? ", electric" : ""})` : `${droneName(c.number)}${mixed ? ` v${c.version}` : ""}`);
      setText(`who-${kind}`, (mixed ? kind === "car" ? "Gas first: " : "Lowest version first: " : "") + names.join(", ") + (n > 3 ? ` and ${n - 3} more` : ""));
    }
  },

  /* Drones to upgrade from this version: the newest, as they will last longest, and no more than there is money for */
  toUpgrade(version, most) {
    const list = drones.filter(d => d.planned === version).sort((a, b) => b.born - a.born);
    return list.slice(0, Math.min(most, Math.floor(cash / upgradeCost(version))));
  },
  /* To electric: the newest first. To self-driving: those with the riskiest drivers first. */
  taxisToUpgrade(tier, most) {
    const list = cars.filter(c => c.planned === tier).sort((a, b) => (tier ? HABITS[b.habit].crash - HABITS[a.habit].crash : 0) || b.born - a.born);
    return list.slice(0, Math.min(most, Math.floor(cash / TAXI_TIERS[tier + 1].cost)));
  },
  upgrading: null,                                   // asked to upgrade them all, and until when a second click does it
  drawUpgrades(now) {
    const due = drones.filter(d => d.due), working = due.filter(d => d.upgradeLeft > 0);
    const usual = (UPGRADE_SECONDS[0] + UPGRADE_SECONDS[1]) / 2, left = d => (d.upgradeLeft || usual) + (d.due - 1) * usual;
    $("upgrades-now").hidden = !due.length;
    if (due.length) setText("upgrades-now", `🔧 ${working.length} at the base, ${due.length - working.length} on the way. All done in about ${Math.ceil(Math.max(...due.map(left)) / 60)} min.`);
    const rows = [];
    for (let v = 1; v < DRONE_VERSIONS; v++) rows.push([v, drones.filter(d => d.planned === v).length, drones.filter(d => d.planned === v && d.due).length, this.toUpgrade(v, Infinity).length, upgradeCost(v)]);
    for (const t of [0, 1]) rows.push([`taxi${t}`, cars.filter(c => c.planned === t).length, cars.filter(c => c.planned === t && c.due).length, this.taxisToUpgrade(t, Infinity).length, TAXI_TIERS[t + 1].cost]);
    for (const [v, have, coming, all, cost] of rows) {
      const sure = this.upgrading && this.upgrading.v === v && now < this.upgrading.until, n = sure ? Math.min(all, this.upgrading.n) : all;
      setText(`upgrades-${v}`, `· you have ${have}${coming ? `, ${coming} still being upgraded` : ""}`);
      for (const some of [1, 10]) {
        setText(`upgrade-${v}-${some}`, `${some} for $${commas(some * cost)}`);
        $(`upgrade-${v}-${some}`).disabled = all < some;
      }
      setText(`upgrade-${v}-all`, sure ? `Sure? $${commas(n * cost)}` : !all ? "All" : `${all === have ? "All" : "Most"} ${n} for $${commas(n * cost)}`);
      $(`upgrade-${v}-all`).disabled = !all;
      $(`upgrade-${v}-all`).classList.toggle("sure", !!sure);
    }
  },

  /* For the saved game */
  toSave() { return { use: this.use, used: this.used, now: this.nowUse, hour: this.hour }; },
  restore(s) {
    if (s && Array.isArray(s.use) && s.use.length === 24) this.use = s.use;
    if (s && s.now && Number.isInteger(s.hour) && s.hour >= 0 && s.hour < 24) {      // the hour that was under way
      const was = s.now, now = emptyUse();
      for (const k in now) if (k === "time") now.time = +was.time || 0; else for (const what in now[k]) now[k][what] = was[k] && +was[k][what] || 0;
      this.nowUse = now; this.hour = s.hour;
    }
    if (s && s.used) this.used = { gas: +s.used.gas || 0, kwh: +s.used.kwh || 0 };
    else this.used = { gas: this.totals("car").energy / ENERGY.gas * GALLONS, kwh: this.totals("drone").energy / ENERGY.charge * KWH };      // a save from before this was counted: go by the last 24 hours
  }
};
