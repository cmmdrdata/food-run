/* The Restaurants and Taxis tabs of the report: who works for the player, how they and their taxis do, and hiring and firing them from there.
   The table on the Drones tab is drawn here too; the rest of it is in hangar.js. */

const METERS_PER_NM = 1852;                             // drones go by nautical miles, taxis by ordinary ones

const staff = {
  groups: {}, groupRows: [],                         // for a tab with its rows in groups: { count, of: which group someone is in, title: [text, small print, class] }
  tab: "fleet", rows: new Map(), firing: null, editing: null,          // editing: the name being changed
  sort: { restaurants: { by: 2, down: true }, drivers: { by: 7, down: true }, drones: { by: 5, down: true }, washes: { by: 1, down: true }, stations: { by: 3, down: true }, loans: { by: 7, down: true } },

  /* The columns of each tab: a title, what to sort by, what to show as [text, small print, class], and for names the player can change, how */
  columns: {
    washes: [
      ["Car wash", w => w.name, w => [w.name, streetOf(w), "go"], { what: "car wash", most: 40, now: w => w.owned ? w.name : null, set: (w, name) => businesses.rename(w, name) }],
      ["Owner", w => w.owned ? 1 : 0, w => CarWashes.closed(w) ? ["You", "Closed: refill it", "bad"] : w.fault ? ["You", `🔧 ${w.fault.what}`, "bad"] : [w.owned ? "You" : "Competitor", ""]],
      ["Cars", w => { const t = CarWashes.totals(w); return t[0] + t[1]; }, w => { const [ours, customers] = CarWashes.totals(w); return [commas(ours + customers), `${commas(ours)} yours, ${commas(customers)} customers`]; }],
      ["Income", w => CarWashes.totals(w)[2], w => [`$${commas(CarWashes.totals(w)[2])}`, w.owned ? `${CarWashes.profit(w) < 0 ? "−" : ""}$${commas(Math.abs(Math.round(CarWashes.profit(w))))} profit` : ""]],
      ["Location", w => locationOf(w), w => [w.owned && !w.bought ? "New" : LOCATIONS[Math.min(4, Math.floor(locationOf(w) * 5))], `${commas(Popularity.homesNear(w))} homes near`]],
      ...Object.keys(SUPPLIES).map(k => [SUPPLIES[k].name, w => w.owned ? w.supplies[k] : 2, w => w.owned ? staff.supplyGauge(w, k) : ["–", ""]])
    ],
    loans: [
      ["Borrower", l => l.name, l => [l.name, l.street]],
      ["Credit", l => l.score, l => [l.score, loans.creditWord(l.score)]],
      ["Risk", l => l.risk, l => [`${Math.round(l.risk * 100)}%`, ""]],
      ["Lent", l => l.sum, l => [`$${commas(l.sum)}`, timeAgo(l.at)]],
      ["Interest", l => l.rate, l => [`${loans.text(l.rate)} a year`, `$${commas(l.interest)} so far`]],
      ["Still owed", l => l.balance, l => [`$${commas(l.balance)}`, ""]],
      ["Payments", l => l.pay, l => [`$${commas(l.pay)} a day`, `${l.made} of ${l.days} made`]],
      ["Status", l => l.done ? 0 : 1, l => loans.statusOf(l)]
    ],
    stations: [
      ["Gas station", b => b.name, b => [b.name, streetOf(b), "go"], { what: "gas station", most: 40, now: b => b.name, set: (b, name) => businesses.rename(b, name) }],
      ["Attendant", b => b.attendant ? b.attendant.name : "", b => b.attendant ? [b.attendant.name, `${manager.time(b.attendant.since)} here`] : ["Nobody", b.attendantQuit ? "The last one quit" : "", b.attendantQuit ? "bad" : ""],
        { what: "attendant", most: 24, now: b => b.attendant ? b.attendant.name : null, set: (b, name) => { if (b.attendant) b.attendant.name = name; save(); } }],
      ["Stars", b => b.attendant ? b.attendant.stars : 0, b => b.attendant ? [starText(b.attendant.stars), "", "stars"] : ["–", ""]],
      ["Income", b => staff.income(b), b => b.outUntil ? ["No power", `Ice: ${outages.text(b)}`, "bad"] : [`$${commas(Math.round(staff.income(b)))} a day`, b.fault ? `🔧 ${b.fault.what}` : `$${commas(b.earned)} so far`, b.fault ? "bad" : ""]],
      ["Pay", b => attendants.share(b), b => b.attendant ? [percentText(attendants.share(b)), `$${commas(b.attendant.cost)} so far`] : ["–", ""]],
      ["Fill-up", b => attendants.timeAt(b), b => [`${Math.round(SERVICE_SECONDS * attendants.timeAt(b))}s`, b.attendant ? `${commas(b.attendant.served)} taxi${b.attendant.served === 1 ? "" : "s"} so far` : ""]],
      ["Location", b => locationOf(b), b => [b.bought ? LOCATIONS[Math.min(4, Math.floor(locationOf(b) * 5))] : "New", `${commas(Popularity.homesNear(b))} homes near`]]
    ],
    restaurants: [
      ["Restaurant", b => b.name, b => [b.name, streetOf(b), "go"], { what: "restaurant", most: 40, now: b => b.name, set: (b, name) => businesses.rename(b, name) }],
      ["Stars", b => Popularity.count(b), b => [Popularity.stars(b), "", "stars"]],
      ["Income", b => staff.income(b), b => [`$${commas(Math.round(staff.income(b)))} a day`, b.fault ? `🔧 ${b.fault.what}` : `$${commas(b.earned)} so far`, b.fault ? "bad" : ""]],
      ["Chef", b => b.chefGone ? "" : chefs.name(b), b => b.chefGone ? ["No chef", "The last one quit", "bad"] : [chefs.name(b), `${chefs.tenure(b)} here, ${chefs.pay(b)}`],
        { what: "chef", most: 24, now: b => b.chefGone ? null : chefs.name(b), set: (b, name) => { b.chefName = name; save(); } }]
    ],
    drones: [
      ["Drone", d => d.number, d => [droneName(d.number), lotName(d.home), "go"]],
      ["Status", d => staff.droneStatus(d)[0], d => { const [text, small, kind = ""] = staff.droneStatus(d); return [text, small, `status ${kind}`.trim()]; }],
      ["Battery", d => levelOf(d), d => staff.gauge(d)],
      ["Version", d => d.version, d => [`v${d.version}`, d.due ? `Becoming v${d.planned}` : ""]],
      ["Firmware", d => d.firmware, d => firmware.cell(d)],
      ["Age", d => d.ageDays, d => [hangar.ageText(d.ageDays), ""]],
      ["Flown", d => d.meters, d => [`${staff.miles(d, METERS_PER_NM)} nm`, ""]],
      ["Crash in rain", d => hangar.risk(d, "rain"), d => [percent(hangar.risk(d, "rain")), d.rainproof ? "Lightning" : "", hangar.risky(d) && !d.rainproof ? "bad" : ""]],
      ["Crash in high wind", d => hangar.risk(d, "wind"), d => [percent(hangar.risk(d, "wind")), "", hangar.risky(d) ? "bad" : ""]],
      ["Sells for", d => d.resale, d => [`$${commas(d.resale)}`, ""]]
    ],
    drivers: [
      ["Taxi", c => c instanceof Car ? c.number : 1e9, c => c instanceof Car ? [`Taxi ${c.number}`, c.electric ? "Electric" : "Gas", "go"] : ["No taxi", ""]],
      ["Driver", c => c.auto ? "Self-driving" : c.driver || c.name, c => !(c instanceof Car) ? [c.name, "Waiting for a taxi"] : c.auto ? ["Self-driving", ""] : [c.driver, c.empty ? "" : c.leaving ? "Has quit" : `Age ${c.driverAge}${c.warnings ? `, warned ${c.warnings}×` : ""}`, c.needsDriver ? "bad" : ""],
        { what: "driver", most: 24, now: c => !(c instanceof Car) ? c.name : c.auto || c.needsDriver ? null : c.driver, set: (c, name) => { if (c instanceof Car) fleetManager.rename(c, name); else { c.name = name; save(); } } }],
      ["With you", c => c.empty || c.auto ? -1 : tenureDays(c), c => c.empty || c.auto ? ["–", ""] : [manager.time(c.hired), ""]],
      ["Status", c => staff.status(c)[0], c => { const [text, small, kind = ""] = staff.status(c); return [text, small, `status ${kind}`.trim()]; }],
      ["Fuel", c => c instanceof Car ? levelOf(c) : -1, c => c instanceof Car ? staff.gauge(c) : ["–", ""]],
      ["Dirt", c => c instanceof Car && settings.wash.on ? c.dirt : -1, c => c instanceof Car && settings.wash.on ? staff.dirtGauge(c) : ["–", ""]],
      ["Style", c => Object.keys(HABITS).indexOf(c.habit), c => c.empty || c.auto ? ["–", ""] : [HABITS[c.habit].text.split(/[,:]/)[0], QUIRKS[c.quirk || "none"].text, ["reckless", "speeder"].includes(c.habit) ? "bad" : ""]],
      ["Crashes", c => c.empty ? 0 : crashRate.of(c), c => { const word = c.empty ? "–" : crashRate.word(c); return [word, "", word === "High" ? "bad" : ""]; }],
      ["Tickets", c => staff.record(c).fines, c => c.auto ? ["–", ""] : [staff.record(c).tickets, staff.record(c).fines ? `$${commas(staff.record(c).fines)}` : ""]],
      ["Miles", c => c.meters || 0, c => [commas(Math.round((c.meters || 0) / 1609.34)), ""]],
      ["Taxi's age", c => c instanceof Car ? c.ageDays : -1, c => c instanceof Car ? [hangar.ageText(c.ageDays), ""] : ["–", ""]],
      ["Tips", c => staff.record(c).tips, c => c.empty || c.auto ? ["–", ""] : [`$${commas(staff.record(c).tips)}`, ""]]
    ]
  },
  /* A bar with the percentage above it: [text, small print, class, how full] */
  gauge(c) {
    const level = levelOf(c);
    return [`${c instanceof Drone || c.electric ? "🔋" : "⛽"} ${Math.round(level * 100)}%`, "", `gauge${level <= 0.2 ? " empty" : level <= 0.5 ? " half" : ""}`, level];
  },
  supplyGauge(w, k) {
    const level = w.supplies[k];
    return [`${SUPPLIES[k].icon} ${supplyPercent(level)}%`, "", `gauge${level <= SUPPLY_LOW ? " empty" : level <= 0.5 ? " half" : ""}`, level];
  },
  /* How dirty a taxi is. The bar fills up, so full is bad. */
  dirtGauge(c) {
    const level = c.dirt, share = Math.floor(level * 100);
    return [`🧽 ${share}%`, c.spill ? "Food spill" : c.messy ? "Messy" : "", `gauge${level >= 1 ? " empty" : level >= 0.5 ? " half" : ""}`, level];
  },
  /* What a drone is doing, like status() for taxis */
  droneStatus(d) {
    const dish = `${d.dish.emoji} ${d.dish.name}`, left = s => `${minutes(Math.ceil(s))} left`, parked = !!d.marker.parked, wet = rain.sleet ? "sleet" : "rain";
    if (d.state === "REPAIR") return d.repairLeft > 0 ? ["Shop: routine repair", jobs.waitsForNext(d) ? "Waits for the next mechanic" : left(d.repairLeft)] : ["Shop: routine repair", `Fixed, waiting for $${d.bill}`, "bad"];
    if (d.state === "TO_SHOP" && !d.down) return ["Going to the shop", "Routine repair"];
    if (d.down) return d.tooWindy ? [d.marker.landed ? "On the ground" : "Landing", "Too windy", "bad"] : ["Taking off", "The wind has dropped"];
    if (d.state === "UPGRADE") return parked ? [`Upgrading to v${d.version + 1}`, left(Math.max(1, d.upgradeLeft))] : ["Going to the base", `For its v${d.version + 1} upgrade`];
    if (d.pad && maintenance.isDown(d.pad) && d.runs < d.fullAt && (d.service > 0 || parked)) return ["Can't charge", "The base is down", "bad"];
    if (d.wantsCharge && !d.plugged) return ["Waiting to charge", "All chargers are busy"];
    if (d.service > 0 && !d.updating) return ["Charging", d.chargedFor ? `For ${d.chargedFor.dish.name.toLowerCase()}` : left(d.service)];
    const update = firmware.status(d);
    if (update) return update;
    if (d.fillingUp) return [`Charging to ${CHARGE_LIMIT * 100}%`, "Orders are piling up"];
    if (d.waitingTo) return [`Waiting to ${d.waitingTo}`, d.tooWindy && d.waitingTo !== "land" ? "Too windy" : "One drone at a time"];
    if (d.circling) return ["Circling", "Every base is full", "bad"];
    if (d.state === "SHELTER") return [parked ? `Waiting out the ${wet}` : "Going to the base", d.undelivered ? `With ${dish}` : parked ? "" : `Because of the ${wet}`];
    if (d.chargedFor) return ["Going to charge", `For ${d.chargedFor.dish.name.toLowerCase()}`];
    const crowd = d.dest && d.dest.crowd && crowds.serves(d) ? "For the crowd: " : "";
    if (d.state === "PICKUP") return ["Picking up", crowd + dish];
    if (d.state === "DELIVERY") return ["Delivering", crowd + (d.bag.length ? `${dish}, then ${d.bag[0].dish.emoji}` : dish)];
    if (d.state === "HOME") return ["Going to charge", ""];
    return [parked ? "At the base" : "Going to the base", d.tooWindy ? "Too windy" : d.tooDark ? "Until morning" : d.grounded ? `Because of the ${wet}` : "No orders"];
  },
  /* What a driver's taxi is doing, in a word or two: [text, small print, class] */
  status(c) {
    if (!(c instanceof Car)) return ["No taxi", ""];
    const why = { crash: "crash repair", breakdown: "breakdown" }[c.towedFor] || "routine repair", kind = c.due ? TAXI_TIERS[c.tier + 1].name : "";
    const dish = `${c.dish.emoji} ${c.dish.name}`, left = s => `${minutes(Math.ceil(s))} left`;
    if (c.converting) return ["Shop: conversion", `To ${kind}, ${Math.ceil(c.convertHours)}h left`];
    if (c.pulledOver) return ["Pulled over", "Speeding ticket", "bad"];
    if (c.stuckIn) return ["Stuck in garage", "The door won't open", "bad"];
    const update = firmware.status(c);
    if (update) return update;
    if (c.service > 0) return [c.electric ? "Charging" : "Getting gas", left(c.service)];
    const pet = c.ride && c.ride.pet ? ` + ${c.ride.pet.split(" ")[0]}` : "";
    if (closures.now && c.walker.held && closures.stops(c)) return ["Held up", `By the ${CLOSURE_KINDS[closures.now.kind].name}`, "bad"];
    const crowd = c.dest && c.dest.crowd ? "For the crowd: " : "";
    switch (c.state) {
      case "PICKUP": return ["Picking up", crowd + dish];
      case "DELIVERY": return ["Delivering", crowd + (c.bag.length ? `${dish}, then ${c.bag[0].dish.emoji}` : dish)];
      case "FETCH": return [`Passenger${pet}`, "Picking them up"];
      case "RIDE": return [`Passenger${pet}`, `To ${c.rideTo.emoji === "🏠" ? c.rideTo.name : c.rideTo.emoji === "🏥" ? "the hospital" : "the airport"}`];
      case "AWAY": return ["Off the map", `Back in ${minutes(Math.ceil(c.awayLeft))}`];
      case "HOME": return [c.electric ? "Going to charge" : "Going for gas", ""];
      case "TOWED": return c.wreckLeft > 0 ? [c.towedFor === "breakdown" ? "Broken down" : "Crashed", "Waiting for a tow", "bad"] : ["Being towed", c.forConversion ? `Conversion to ${kind}` : `To the shop: ${why}`, c.forConversion ? "" : "bad"];
      case "TO_WASH": return [WASH_WORDS[c.washFor], "On the way there"];
      case "WASH": return [WASH_WORDS[c.washFor], left(c.washLeft)];
      case "TO_SHOP": return ["Going to the shop", c.forConversion ? `Conversion to ${kind}` : "Routine repair"];
      case "REPAIR": return c.repairLeft > 0 ? [`Shop: ${why}`, jobs.waitsForNext(c) ? "Waits for the next mechanic" : left(c.repairLeft)] : [`Shop: ${why}`, `Fixed, waiting for $${c.bill}`, "bad"];
    }
    return c.marker.parked ? ["Parked", c.needsDriver ? "No driver" : ice.staysHome(c) ? "Until the ice melts" : "No orders"] : ["Going home", ice.staysHome(c) ? "Because of the ice" : c.needsDriver ? "" : "No orders"];
  },
  income: b => businesses.perDay(b) * businesses.kept(b),       // from its own customers, after the chef's and the manager's part
  miles: (c, unit = 1609.34) => ((c.meters || 0) / unit).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  record: c => ({ crashes: 0, tickets: 0, fines: 0, tips: 0, ...c.record }),
  list: tab => tab === "washes" ? [...CarWashes.list].sort((a, b) => !!b.owned - !!a.owned) : tab === "drones" ? drones : tab === "restaurants" ? businesses.list.filter(b => b.kind === "restaurant") : tab === "stations" ? attendants.mine() : tab === "loans" ? loans.listed : tab === "mechanics" ? jobs.crew : [...cars, ...bench],

  /* The buttons at the end of a row: [text, action, disabled, sure] */
  actions: {
    washes(w) {
      if (w.owned) { const cost = CarWashes.refillCost(w); return [[cost ? `Refill ($${commas(cost)})` : "Full", () => { if (CarWashes.refill(w)) save(); }, !cost || cash < cost], [businesses.sellText(w), () => businesses.sell(w), false, businesses.askedToSell(w)]]; }
      const price = businesses.priceOf(w), sure = businesses.asked(w), wait = businesses.refused(w);
      if (wait) return [[businesses.refusedText(w), null, true]];
      return [[sure ? "Click again" : `Offer $${commas(price)}`, () => businesses.buy(w), cash < price, sure]];
    },
    drones: () => [],
    loans: l => l.done === "lost" ? [["Remove", () => loans.remove([l])]] : [],
    stations(b) { const [text, off, sure] = attendants.button(b); return [[text, () => attendants.replace(b), off, sure]]; },
    restaurants(b) {
      if (!chefs.canReplace(b)) return [["Doing great", null, true]];
      const wait = b.chefGone ? 0 : chefs.trial(b);
      if (wait) return [[`On trial, ${Math.ceil(wait)}h`, null, true]];
      const sure = !b.chefGone && businesses.asked(b);
      return [[b.chefGone ? "Hire a chef" : sure ? "Click again" : "Fire and hire", () => chefs.replace(b), false, sure]];
    },
    drivers(c) {
      if (c.auto) return [];                                 // nobody to warn or fire
      const sure = staff.askedToFire(c);
      if (!(c instanceof Car)) return [["Buy a taxi", () => staff.buyFor(c), cash < Car.priceOf(staff.tier)], [sure ? "Click again" : "Fire", () => staff.fire(c), false, sure]];
      if (c.needsDriver && c.planned === 2) return [[c.converting ? `Self-driving in ${Math.ceil(c.convertHours + (2 - c.tier - 1) * CONVERT_HOURS)}h` : "Going to the shop", null, true]];
      if (c.needsDriver) return [[`Hire ($${COST.driver})`, () => c.fireDriver(), cash < COST.driver], [`Self-driving ($${autoPrice(c)})`, () => makeSelfDriving([c]), cash < autoPrice(c)]];
      const wait = c.warningWait;
      return [[!BETTER_HABIT[c.habit] ? "No need" : wait ? `Warn in ${Math.ceil(wait)}h` : "Warn", () => c.warnDriver(), !BETTER_HABIT[c.habit] || wait > 0],
        [sure ? "Click again" : "Fire", () => staff.fire(c), cash < COST.driver, sure]];
    }
  },
  tier: 0,                                                   // of the taxis to buy for drivers who are waiting
  buyFor(c) {
    buyCarFor(c, this.tier);
    if (placing === "garage") showReport(false);             // it needs a garage first, and that goes on the map
  },
  /* Drivers without a taxi, or taxis whose driver quit. Never both for long, as those waiting take over: see turnover. */
  drawWaiting() {
    const n = bench.length, empty = turnover.need().length, price = empty * COST.driver, full = cars.length >= garages.length * CARS_PER_GARAGE;
    $("staff-waiting").hidden = this.tab !== "drivers";
    setText("staff-need", empty ? `⚠ ${empty} taxi${empty === 1 ? " needs a driver" : "s need drivers"}.` : !n ? "✓ No taxi needs a driver, and no driver needs a taxi."
      : `✓ No taxi needs a driver. ⚠ ${n} driver${n === 1 ? " needs a taxi" : "s need taxis"}.${full ? ` Your garages are full: the next taxi comes with a free one${settings.garages.on ? "" : " to place"}.` : ""}`);
    $("staff-tier").parentElement.hidden = !n;
    $("staff-hire").hidden = !empty;
    setText("staff-hire", `Hire ${empty > 1 ? `${empty} drivers` : "a driver"} ($${commas(price)})`);
    $("staff-hire").disabled = cash < price;
    const auto = turnover.need().reduce((sum, c) => sum + autoPrice(c), 0);
    $("staff-auto").hidden = !empty;
    setText("staff-auto", `Make ${empty > 1 ? "them" : "it"} self-driving ($${commas(auto)})`);
    $("staff-auto").disabled = cash < auto;
  },
  /* A second click, as there is no undo */
  askedToFire(c) { const f = this.firing; return !!f && f.taxi === c && f.driver === c.driver && performance.now() < f.until; },
  fire(c) {
    if (!this.askedToFire(c)) { this.firing = { taxi: c, driver: c.driver, until: performance.now() + 5000 }; return; }
    this.firing = null;
    if (c instanceof Car) { c.fireDriver(); return; }
    const i = bench.indexOf(c);                              // waiting for a taxi: nobody to replace, so it's free
    if (i < 0) return;
    bench.splice(i, 1);
    news.add(`👋 ${c.name} was fired while waiting for a taxi.`);
    save();
  },

  summary: {
    washes(list) {
      if (!list.length) return "There are no car washes here. Open one with + Business.";
      const mine = list.filter(w => w.owned), sum = (of, i) => of.reduce((s, w) => s + CarWashes.totals(w)[i], 0), cars = n => `${commas(n)} car${n === 1 ? "" : "s"}`;
      const all = `${cars(sum(list, 0) + sum(list, 1))} in the last ${CarWashes.hours === 24 ? "24 hours" : CarWashes.hours === 1 ? "hour" : `${CarWashes.hours} hours`}: ${commas(sum(list, 0))} yours, ${commas(sum(list, 1))} customers.`;
      if (!mine.length) return `${all} None of the washes is yours yet.`;
      const income = sum(mine, 2), pay = income * washManager.share(mine[0]), left = Math.round(mine.reduce((s, w) => s + CarWashes.profit(w), 0));
      return `${all} Your ${mine.length === 1 ? "wash" : `${mine.length} washes`} took in $${commas(income)}, and made ${left < 0 ? "−" : ""}$${commas(Math.abs(left))} after supplies, water${pay ? ", electricity and your manager" : " and electricity"}.`;
    },
    drones: list => hangar.summary(list),
    stations: list => attendants.summary(list),
    loans: () => loans.summary(),
    restaurants(list) {
      if (!list.length) return "You don't have a restaurant yet. Buy one from its card on the map, or open one with + Business.";
      const sum = f => list.reduce((s, b) => s + f(b), 0), pay = sum(b => businesses.perDay(b) * chefs.share(b));
      return `${list.length} restaurant${list.length === 1 ? "" : "s"}: about $${commas(Math.round(sum(staff.income)))} a day from their own customers${pay ? `, after $${commas(Math.round(pay))} to chefs` : ""}${manager.hired ? `${pay ? " and" : ", after"} $${commas(Math.round(sum(b => businesses.perDay(b) * manager.share(b))))} to your manager` : ""}. Deliveries come on top.`;
    },
    drivers(all) {
      const list = all.filter(c => !c.empty && !c.auto), taxis = all.filter(c => c instanceof Car), auto = taxis.filter(c => c.auto).length;
      if (!all.length) return "You have no taxis.";
      const crashes = all.reduce((s, c) => s + staff.record(c).crashes, 0), risky = list.filter(c => ["reckless", "speeder"].includes(c.habit)).length;
      return `${taxis.length} taxi${taxis.length === 1 ? "" : "s"}, ${auto ? `${auto} of them self-driving, ` : ""}and ${list.length} driver${list.length === 1 ? "" : "s"}. ${crashes} crash${crashes === 1 ? "" : "es"} in all.${list.length ? ` ${risky || "None"} of the drivers ${risky === 1 ? "is" : "are"} reckless or speeding.` : ""}`;
    }
  },
  notes: {
    washes() {
      const { list } = CarWashes, all = list.reduce((s, w) => s + CarWashes.totals(w)[1], 0), mine = list.filter(w => w.owned).reduce((s, w) => s + CarWashes.totals(w)[1], 0), busy = CarWashes.busiest();
      return `${busy ? `Busiest hour: ${busy}. ` : ""}${all ? `You have ${Math.round(mine / all * 100)}% of the customers. ` : ""}${mine ? `Yours used ${commas(list.reduce((s, w) => s + CarWashes.totals(w)[4], 0))} gallons and ${commas(list.reduce((s, w) => s + CarWashes.totals(w)[5], 0))} kWh in that time: each car takes ${WASH_USE.gallons} gallons at ${WATER_PRICE * 100}¢ and ${WASH_USE.kwh} kWh at ${Math.round(ENERGY.charge / KWH * 100)}¢. ` : ""}Your taxis paid $${commas(stats.totals("car").washing)} for washes. Full stocks: ${Object.values(SUPPLIES).map(s => `${s.name.toLowerCase()} for ${commas(s.washes)} cars, $${s.price}`).join("; ")}. When you make an offer for a wash, its owner says yes ${BUY_YES * 100}% of the time, and you pay only then. After a no you can ask again in ${BUY_ASK_HOURS} hours. A wash of yours closes when it runs out of anything.`;
    },
    drones: () => hangar.note(),
    stations: () => attendants.note(),
    loans: () => loans.notes(),
    restaurants: () => `A new chef has a ${CHEF_LUCK * 100}% chance of 4–5 stars, and takes ${CHEF_SHARE * 100}% of the income per star. Chefs can be fired at 1–3 stars.`,
    drivers: () => `${cars.some(c => c.electric) ? `Electric taxis more than ${MOST_SKIPPED} firmware releases behind (the latest is ${firmware.name(firmware.latest)}) have to update before they take more work: ${UPDATE_SECONDS / 60} minutes, at their garage or while they charge. ` : ""}Crashes are low, average or high for how long they have been driving, next to your other taxis. Firing costs $${COST.driver} for a new driver with a random style, or nothing if they are waiting for a taxi. Drivers quit after about ${DRIVER_STAYS_DAYS} days on average. A warning improves the style ${WARNING_WORKS * 100}% of the time. Careful drivers get the most passengers and the biggest tips.`
  },

  /* Enter or clicking away keeps the new name, Escape leaves it as it was */
  startRename(who, cell, naming) {
    this.endRename(true);
    const { input } = cell, was = naming.now(who);
    this.editing = { who, cell, naming, was };
    input.value = was;
    cell.td.classList.add("editing");
    input.focus(); input.select();
  },
  endRename(keep) {
    if (!this.editing) return;
    const { who, cell, naming, was } = this.editing, name = cell.input.value.trim().replace(/\s+/g, " ");
    this.editing = null;                                    // first, as hiding the box fires blur
    cell.td.classList.remove("editing");
    if (keep && name && name !== was && naming.now(who) === was) naming.set(who, name);        // still the same chef
    this.draw();
  },

  show(tab) {
    this.endRename(true);
    this.tab = tab;
    for (const b of $("report-tabs").children) b.setAttribute("aria-pressed", String(b.dataset.tab === tab));
    $("report").classList.toggle("wide", tab !== "fleet");
    $("report").classList.toggle("wider", tab === "managers" || tab === "loans" || tab === "stations" || tab === "drivers" || tab === "drones" || tab === "washes" || tab === "mechanics");
    $("report").classList.toggle("taxis", tab === "drivers");
    $("report").classList.toggle("crew", tab === "mechanics");
    $("report-fleet").hidden = tab !== "fleet";
    $("report-staff").hidden = tab === "fleet" || tab === "managers";
    $("report-managers").hidden = tab !== "managers";
    this.rows.clear();
    this.groupRows = [];
    $("staff-rows").replaceChildren();
    if (tab !== "fleet" && tab !== "managers") this.head();
    this.draw();
  },
  head() {
    this.headings($("staff-head"), this.columns[this.tab].map(([title]) => title), this.sort[this.tab], true);
  },
  /* A row of headings to click. sort: { by: which column, down }, changed by a click. extra: an empty cell at the end, above the buttons */
  headings(head, titles, sort, extra) {
    const tr = document.createElement("tr");
    titles.forEach((title, i) => {
      const th = document.createElement("th"), b = document.createElement("button");
      th.scope = "col"; th.className = "sorts";
      if (sort.by === i) th.ariaSort = sort.down ? "descending" : "ascending";
      b.textContent = title + (sort.by === i ? sort.down ? " ▾" : " ▴" : "");
      b.title = `Sort by ${title.toLowerCase()}`;
      b.onclick = () => {
        Object.assign(sort, { by: i, down: sort.by === i ? !sort.down : i > 0 && !["Battery", "Fuel"].includes(title) });
        this.headings(head, titles, sort, extra);
        head.querySelectorAll("button")[i].focus();          // the clicked one was replaced
        this.draw();
      };
      th.append(b);
      tr.append(th);
    });
    if (extra) tr.append(document.createElement("td"));
    head.replaceChildren(tr);
  },
  sorted(list, value, down) {
    return list.map(who => [who, value(who)]).sort(([, a], [, b]) => (typeof a === "string" ? a.localeCompare(b) : a - b) * (down ? -1 : 1)).map(([who]) => who);
  },
  /* Rows stay the same elements from one drawing to the next, or a click could fall between two of them */
  draw() {
    if (this.tab === "fleet" || $("report").hidden) return;
    if (this.tab === "managers") { managers.draw(); return; }
    const { tab } = this, list = this.list(tab), { by, down } = this.sort[tab], value = this.columns[tab][by][1];
    setText("staff-summary", this.summary[tab](list));
    this.drawWaiting();
    hangar.draw(tab === "drones");
    poach.draw(tab === "restaurants");
    attendants.draw(tab === "stations");
    solar.draw(tab);
    mechanics.drawBar(tab === "mechanics");
    loans.drawPayments(tab === "loans");
    loans.drawLosses(tab === "loans");
    managers.drawLink(tab);
    setText("staff-note", this.notes[tab]());
    $("staff-table").hidden = $("staff-note").hidden = !list.length;
    const group = this.groups[tab], order = this.sorted(list, value, down);
    if (group) order.sort((a, b) => group.of(a) - group.of(b));             // the order within each group stays
    for (const who of this.rows.keys()) if (!order.includes(who)) { this.rows.get(who).tr.remove(); this.rows.delete(who); }
    order.forEach((who, i) => {
      const row = this.rows.get(who) || this.addRow(who);
      this.columns[tab].forEach(([, , look, naming], n) => {
        const [text, small, kind = "", level] = look(who), { big, little, td } = row.cells[n];
        if (big.textContent !== String(text)) big.textContent = text;
        if (little.textContent !== small) little.textContent = small;
        const looks = this.editing && this.editing.cell.td === td ? `${kind} editing`.trim() : kind;
        if (td.className !== looks) td.className = looks;
        if (level !== undefined) td.style.setProperty("--level", `${Math.round(level * 100)}%`);
        if (naming) row.cells[n].pen.hidden = !naming.now(who);
      });
      if (row.tick) row.tick.checked = hangar.picked.has(who);
      const acts = this.actions[tab](who);
      row.buttons.forEach((b, n) => { if (!acts[n]) b.hidden = true; });
      acts.forEach(([text, act, off, sure], n) => {
        const b = row.buttons[n];
        if (b.textContent !== text) b.textContent = text;
        b.hidden = false; b.disabled = !!off; b.onclick = act && (() => { act(); this.draw(); });
        b.classList.toggle("sure", !!sure);
      });
      if (!group) this.place(row.tr, i);
    });
    if (group) this.drawGroups(group, order);
  },
  place(tr, i) { if (!this.editing && $("staff-rows").children[i] !== tr) $("staff-rows").insertBefore(tr, $("staff-rows").children[i] || null); },
  /* A heading above the rows of each group, also when nobody is in it */
  drawGroups(group, order) {
    let at = 0;
    for (let g = 0; g < group.count; g++) {
      let tr = this.groupRows[g];
      if (!tr) {
        tr = this.groupRows[g] = document.createElement("tr");
        const th = document.createElement("th");
        th.colSpan = this.columns[this.tab].length + 1; th.scope = "rowgroup";
        th.append(document.createElement("span"), document.createElement("small"));
        tr.append(th);
      }
      const [text, small, kind] = group.title(g), [big, little] = tr.firstChild.children;
      if (big.textContent !== text) big.textContent = text;
      if (little.textContent !== small) little.textContent = small;
      if (tr.className !== `group ${kind}`) tr.className = `group ${kind}`;
      this.place(tr, at++);
      for (const who of order) if (group.of(who) === g) this.place(this.rows.get(who).tr, at++);
    }
  },
  addRow(who) {
    const tr = document.createElement("tr"), place = ["restaurants", "washes", "stations"].includes(this.tab) ? who : who.marker || null;
    const cells = this.columns[this.tab].map(([, , , naming], i) => {
      const td = document.createElement("td"), big = document.createElement(i === 0 && place ? "button" : "span"), little = document.createElement("small");
      if (i === 0 && place) { big.title = "Find on the map"; big.onclick = () => { showReport(false); tooltip.goTo(place); }; }
      const cell = { td, big, little };
      td.append(big);
      if (naming) {
        const pen = cell.pen = document.createElement("button"), input = cell.input = document.createElement("input");
        pen.className = "pen"; pen.textContent = "✎"; pen.title = pen.ariaLabel = `Change the ${naming.what}'s name`;
        pen.onclick = () => this.startRename(who, cell, naming);
        Object.assign(input, { maxLength: naming.most, ariaLabel: pen.title, autocomplete: "off", spellcheck: false });
        input.onblur = () => { if (this.editing && this.editing.cell === cell) this.endRename(true); };
        input.onkeydown = e => {
          e.stopPropagation();                               // Escape would close the report too
          if (e.key === "Enter" || e.key === "Escape") this.endRename(e.key === "Enter");
        };
        td.append(pen, input);
      }
      td.append(little);
      tr.append(td);
      return cell;
    });
    const tick = this.tab === "drones" ? hangar.tickBox(who) : null;
    if (tick) cells[0].td.prepend(tick);
    const last = document.createElement("td"), buttons = [0, 1, 2].map(() => { const b = document.createElement("button"); b.hidden = true; return b; });
    last.className = "do";
    last.append(...buttons);
    tr.append(last);
    const row = { tr, cells, buttons, tick };
    this.rows.set(who, row);
    return row;
  },
  /* Called once by game.js when everything has loaded */
  listen() {
    for (const b of $("report-tabs").children) b.onclick = () => this.show(b.dataset.tab);
    $("staff-tier").replaceChildren(...[0, 1].map(t => new Option(`${TAXI_TIERS[t].name[0].toUpperCase()}${TAXI_TIERS[t].name.slice(1)} ($${Car.priceOf(t)})`, t)));
    $("staff-hire").onclick = () => { turnover.hireAll(); this.draw(); };
    $("staff-auto").onclick = () => { makeSelfDriving(turnover.need()); this.draw(); };
    $("staff-tier").onchange = e => { this.tier = +e.target.value; this.draw(); };
  }
};
