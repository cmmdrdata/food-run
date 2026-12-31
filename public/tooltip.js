/* Card shown while the mouse is over anything in the game: vehicles, buildings, homes, traffic lights. It follows the vehicle and
   lingers briefly after the mouse leaves, since vehicles move quickly. */

const TIP_LINGER_MS = 350, TIP_RENAMED_MS = 1200;          // how long a card stays once the mouse has left; after a rename, time to see it
const LOOK_SCALE = 2;                                       // how far to zoom in on something from the messages
const HOUSE_DELAY_MS = 350;                                 // houses are everywhere: wait until the mouse rests on one

const HOVER_PIXELS = 6, HOVER_SHARE = 0.4;                 // how close the mouse must be: a share of the size drawn, but at least this many pixels
const hoverReach = m => Math.max(HOVER_PIXELS, map.sizeOf(m) * HOVER_SHARE);

const miles = m => `${(m / 1609.34).toFixed(2)} mi`;
const seconds = s => `${Math.ceil(s)}s`;
const minutes = s => s < 60 ? `${Math.floor(s)}s` : `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, "0")}s`;
const fuelGauge = (level, icon, text) => ({
  level, gauge: `${icon} ${Math.round(level * 100)}% · ${text}`,
  color: level > 0.5 ? "#22c55e" : level > 0.25 ? "#f59e0b" : "#ef4444"
});

const MOODS = [                          // frustration up to, face, words, colour, change to pay
  [0.25, "😊", "Happy", "#22c55e", 0.25], [0.5, "🙂", "Patient", "#84cc16", 0.125], [0.75, "😐", "Getting impatient", "#f59e0b", 0],
  [1, "😠", "Annoyed", "#f97316", -0.25], [Infinity, "🤬", "Furious", "#ef4444", -0.5]
];
/* 0 to 1. Once a driver has the order it grows quickly at first, then levels off, reaching 1 at about 3 times FRETTING. */
function frustration(wait) {
  const late = Math.max(0, waited(wait) - wanted(wait));
  if (!wait.taken) return Math.min(1, late / temperOf(wait));
  return Math.min(1, 1.05 * (1 - Math.exp(-late / (expected(wait) * FRETTING * (ice.cold ? ICE_PATIENCE : 1)))));
}
/* Seconds until an order that hasn't been picked up is cancelled */
function cancelsIn(wait) {
  const gone = wait.held ? clock - wait.heldSince : waited(wait);
  return wanted(wait) + (wait.taken ? expected(wait) * FRETTING * (ice.cold ? ICE_PATIENCE : 1) * Math.log(21) : temperOf(wait)) - gone;
}
const moodOf = wait => MOODS.find(m => frustration(wait) < m[0]);
const payFor = (base, wait) => Math.round(base * (1 + moodOf(wait)[4]) * ice.pay);
function payText(wait) {
  const change = moodOf(wait)[4];
  return change > 0 ? `${change === MOODS[0][4] ? "Full" : "Half"} tip, +${change * 100}%` : change < 0 ? `${-change * 100}% taken off` : "No tip";
}
function moodGauge(wait) {
  const level = frustration(wait), [, face, words, color] = moodOf(wait);
  return { level, gauge: `${face} Frustration ${Math.floor(level * 100)}% · ${words}`, color };
}

function metresLeft(walker) {
  if (!walker || walker.finished) return 0;
  const { pts } = walker.route;
  let sum = -walker.along;
  for (let i = walker.i; i + 1 < pts.length; i++) sum += dist(pts[i], pts[i + 1]);
  return Math.max(0, sum);
}

/* What the card says: { title, status, rows } plus an optional gauge: { level 0..1, gauge, color } */
function playerInfo() {
  const max = settings.player.runs, dish = goal.dish ? `${goal.dish.emoji} ${goal.dish.name}` : "";
  const status = player.service > 0 ? `Refueling, ${seconds(player.service)} left`
    : player.pause > 0 ? `Dropping off ${dish}`
    : goal.state === "PICKUP" ? `Next: pick up ${dish}`
    : goal.state === "DELIVERY" ? `Delivering ${dish}` : "Needs gas";
  return {
    title: "🚗 Your car", status,
    ...fuelGauge(player.service > 0 ? 1 - player.service / (SERVICE_SECONDS * (player.fillTime || 1)) : Math.max(0, player.fuel) / max, "⛽",
      `${Math.max(0, player.fuel)} of ${max} deliveries left`),
    rows: [
      ["Distance to go", player.walker ? miles(metresLeft(player.walker)) : "–"],
      ["Speed", player.walker && !player.walker.atRed ? speedText(settings.player.speed, roadFactor(), slowRoads()) : "Stopped"],
      ["Deliveries", deliveries]
    ]
  };
}

function speedText(setting, factor, slowReason, fastReason) {
  const pct = Math.round(setting * factor * 100);
  const why = factor < 0.98 ? slowReason : factor > 1.02 ? fastReason : "";
  return `${pct}%${why ? ` (${why})` : ""}`;
}

const percent = v => `${+v.toFixed(1)}%`;
/* "1 crash, 2 tickets ($310)" */
function recordText({ crashes, tickets, fines, breakdowns }) {
  const some = (n, word) => `${n} ${word}${n === 1 ? "" : word === "crash" ? "es" : "s"}`;
  return [crashes && some(crashes, "crash"), tickets && `${some(tickets, "ticket")} ($${commas(fines)})`, breakdowns && some(breakdowns, "breakdown")]
    .filter(Boolean).join(", ") || "Clean";
}
/* How full the tank or battery is, from 0 to 1 */
const levelOf = c => Math.min(1, Math.max(0, c.service > 0 ? c.fullAt / c.rules.runs - c.service / (SERVICE_SECONDS * (c.fillTime || 1))
  : (c.runs + (["SHELTER", "IDLE", "UPGRADE"].includes(c.state) && c.runs < c.fullAt ? c.topUp || 0 : 0)) / c.rules.runs));

function courierInfo(c) {
  const isDrone = c instanceof Drone, max = c.rules.runs;
  const dish = `${c.dish.emoji} ${c.dish.name}`, parked = !!c.marker.parked;
  let status;
  if (isDrone && c.pad && maintenance.isDown(c.pad) && c.runs < c.fullAt && (c.service > 0 || (parked && !["REPAIR", "UPGRADE"].includes(c.state)))) status = "Can't charge: base is down for maintenance";
  else if (isDrone && c.wantsCharge && !c.plugged && c.state !== "UPGRADE") status = "Waiting for a charger";
  else if (c.service > 0) status = `${isDrone || c.electric ? "Charging" : "Refueling"}, ${seconds(c.service)} left`;
  else if (["FETCH", "RIDE", "AWAY"].includes(c.state)) status = rides.status(c);
  else if (c.state === "TO_WASH") status = `${WASH_WORDS[c.washFor]}: heading to ${c.wash.name}`;
  else if (c.state === "WASH") status = `${WASH_WORDS[c.washFor]} at ${c.wash.name}, ${minutes(Math.ceil(c.washLeft))} left`;
  else if (c.pause > 0) status = `${c.state === "PICKUP" ? "Loading" : "Dropping off"} ${dish}`;
  else if (c.state === "PICKUP") status = `Picking up ${dish}${c.place.name ? ` from ${c.place.name}` : ""}`;
  else if (c.state === "DELIVERY") status = `Delivering ${dish}${c.to ? ` to ${ISLAND.name}` : c.order && c.order.name ? ` to ${c.order.name}` : c.dest && c.dest.crowd ? ` to the ${c.dest.home.at.replace(/^\S+ (.)/, (_, l) => l.toLowerCase())}` : ""}`;
  else if (c.state === "HOME") status = isDrone ? "Returning to base to charge" : c.electric ? "Heading to a charger" : "Heading to a gas station";
  else if (c.state === "IDLE") status = c.empty ? "Parked: needs a driver" : c.leaving ? "The driver quit, and is parking it at home" : !isDrone && ice.staysHome(c) ? (parked ? "Parked at home until the ice melts" : "Heading home before it gets worse") : parked ? `Parked at ${homeName(c)}, no orders` : isDrone ? "No orders, returning to the base" : "No orders, heading home";
  else if (c.converting) status = `In the shop to be made ${TAXI_TIERS[c.tier + 1].name}, ${Math.ceil(c.convertHours)}h left`;
  else if (c.forConversion && ["TO_SHOP", "TOWED"].includes(c.state)) status = `${c.state === "TOWED" ? "Being towed" : "Heading"} to a shop to be made ${TAXI_TIERS[c.tier + 1].name}`;
  else if (c.state === "TOWED") status = c.wreckLeft > 0 ? `${c.towedFor === "breakdown" ? "Broken down" : `Crashed ${c.crashCause || "in the rain"}`}, waiting for a tow` : "Being towed to the repair shop";
  else if (c.state === "REPAIR") status = c.repairLeft > 0 ? `In the repair shop, ${minutes(Math.ceil(c.repairLeft))} left${jobs.fixerOf(c) ? `. ${c.fixer.name} is working on it` : jobs.waitsForNext(c) ? ", waiting for the next mechanic" : ""}` : `Fixed, waiting for $${c.bill}`;
  else if (c.state === "UPGRADE") status = parked ? `Being upgraded to v${c.version + 1}, ${minutes(Math.max(1, Math.ceil(c.upgradeLeft)))} left` : "Flying to the base for an upgrade";
  else if (c.state === "TO_SHOP") status = "Heading to the repair shop";
  else status = (parked ? `Waiting out the ${rain.sleet ? "sleet" : "rain"}` : `Flying home from the ${rain.sleet ? "sleet" : "rain"}`) + (c.undelivered ? ` with ${dish}` : "");
  if (c.bag.length && ["PICKUP", "DELIVERY"].includes(c.state)) status += c.state === "PICKUP" ? `, with ${c.bag[0].dish.emoji} already on board` : `, then ${c.bag[0].dish.emoji} ${c.bag[0].dish.name}`;
  if (isDrone && c.fillingUp) status = `Charging to ${CHARGE_LIMIT * 100}%, as orders are piling up`;
  if (isDrone && c.waitingTo) status = `Waiting for its turn to ${c.waitingTo}`;
  if (isDrone && c.down) status = c.marker.landed ? (c.tooWindy ? "On the ground until the wind drops" : "Wind has dropped, taking off") : c.tooWindy ? "Too windy: landing for safety" : "Wind has dropped, taking off";
  else if (isDrone && c.tooWindy && !c.flying && (c.waitingTo || c.state === "IDLE")) status = "Too windy to take off";
  else if (isDrone && c.tooDark && c.state === "IDLE" && !c.grounded) status = parked ? "At the base until morning: v1 can't fly at night" : "Getting dark: heading back to the base";
  else if (isDrone && c.circling) status = "Circling: every base is full";
  const update = firmware.status(c);
  if (update) status = `${update[0]}${firmware.installing(c) ? ` to ${firmware.name(firmware.latest)}, ${update[1]}` : ` for a ${update[1].toLowerCase()}`}`;
  if (c.stuckIn) status = `Stuck: the door of ${lotName(c.stuckIn)} won't open`;
  const level = levelOf(c);
  const atRed = !isDrone && c.walker.atRed && c.service <= 0 && c.pause <= 0;
  if (c.pulledOver) status = "Pulled over for speeding";
  if (atRed) status += " (red light)";
  const held = !isDrone && c.walker.held && !!closures.now && c.service <= 0 && c.pause <= 0;
  if (held) status += ` (held up by the ${CLOSURE_KINDS[closures.now.kind].name})`;
  const still = atRed || held || !!c.waitingTo || c.down > 0 || ["REPAIR", "WASH", "UPDATE"].includes(c.state) || c.pulledOver > 0 || (c.state === "TOWED" && c.wreckLeft > 0) || c.service > 0 || c.pause > 0 || parked || c.state === "AWAY";
  return {
    title: isDrone ? `🚁 ${droneName(c.number)} · v${c.version}` : `🚖 Taxi ${c.number}${c.auto ? " · Self-driving" : c.electric ? " · Electric" : ""}`,
    status, taxi: isDrone || c.auto ? null : c, drone: isDrone ? c : null, car: isDrone ? null : c,
    ...fuelGauge(Math.max(0, level), isDrone || c.electric ? "🔋" : "⛽", `about ${(c.runs * c.metresPerRun / (isDrone ? METERS_PER_NM : 1609.34)).toFixed(0)} ${isDrone ? "nm" : "mi"} left`),
    rows: [
      ...(c.hasOrder && c.dish.fee ? [["Fee", `$${c.dish.fee}`]] : []),
      ...(c.ride ? [["Fare", `$${c.ride.fare} for ${c.ride.miles.toFixed(1)} mi`], ...(c.ride.pet ? [["Pet on board", c.ride.pet]] : [])] : []),
      ["Distance to go", still && !atRed && !held ? "–" : miles(metresLeft(c.walker))],
      ["Speed", c.state === "AWAY" ? `${OFF_MAP_MPH} mph` : still ? "Stopped" : isDrone ? `${Math.round(c.topKnots * c.weatherFactor)} kn${c.weatherFactor < 0.98 ? " (headwind)" : c.weatherFactor > 1.02 ? " (tailwind)" : ""}`
        : speedText(c.rules.speed, c.weatherFactor, slowRoads(), "speeding")],
      ...(isDrone ? [] : [...(c.electric ? [["Runs on", `Electricity, ${KWH_PER_MILE * 1000} Wh a mile`]] : []), ...(c.auto || c.empty ? [] : [["Driver's age", c.driverAge], ["With you", manager.time(c.hired)]]), ...(c.empty ? [] : [["Driving style", HABITS[c.habit].text], ...(QUIRKS[c.quirk].text ? [["In the taxi", QUIRKS[c.quirk].text]] : [])]), ["Record", recordText(c.record)], ...(c.auto ? [["Parks at", c.home.name || "Its garage"]] : c.empty ? [["Parked at", addressOf(c.house, c.house.stop)]] : [["Warnings", c.warnings], ["Dependents", c.dependents], ["Home", addressOf(c.house, c.house.stop)]]), ["Miles driven", (c.meters / 1609.34).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })]]),
      ...(!isDrone && c.due ? [["Being made", `${TAXI_TIERS[c.planned].name}${c.forConversion ? "" : ", after this trip"}`]] : []),
      ...(isDrone && c.due ? [["Upgrading to", `v${c.planned}${c.state === "UPGRADE" ? "" : ", after this trip"}`]] : []),
      ["Carries", (isDrone ? c.version >= TWO_ORDERS : c.electric) ? `Up to 2 orders${isDrone ? ", or a special package" : ""}` : "1 order"],
      ...(firmware.has(c) ? [["Firmware", firmware.cell(c).join(": ").replace(/: (bad)?$/, "")]] : []),
      ["Deliveries", c.done], ["Earned", `$${commas(c.earned)}`],
      [isDrone ? "Age" : "Taxi's age", c.ageDays < 1 ? "New today" : `${Math.floor(c.ageDays)} day${c.ageDays < 2 ? "" : "s"}`], ...(isDrone ? [["Flies in", wind.limitOf(c.version) ? `Wind under ${Math.round(wind.limitOf(c.version))} mph${c.version < NIGHT_VERSION ? ", by day" : ""}` : "Any wind"], ["Crash risk", `${c.rainproof ? `${percent(settings.rain.lightning)} a shower (lightning)` : `${percent(c.crashChance("rain"))} a shower`}, ${percent(c.crashChance("wind"))} a high wind`]] : []), ["Would sell for", `$${c.resale}`],
      ["Next repair", c.wear >= c.rules.repair * 3600 ? "Due now" : `In ${Math.ceil(c.rules.repair * 60 - c.wear / 60)} min of work${c.wear >= NEARLY_DUE * c.rules.repair * 3600 ? ", or tonight" : ""}`]
    ]
  };
}

const headingTo = stop => !!player.walker && dist(player.walker.route.pts.at(-1), stop) < 1;      // is the player on the way there?
/* The usual time at the red lights still ahead */
function lightsLeft(walker) {
  const { stops, pts } = walker.route;
  if (!settings.lights.on || !stops) return 0;
  let long = 0;
  for (let i = 1; i < pts.length; i++) long += dist(pts[i - 1], pts[i]);
  const gone = long - metresLeft(walker);
  return stops.filter(s => s.at > gone).length * GREEN_SECONDS / 4;
}
/* How long until a taxi or drone (or the player, when `by` is null) reaches where it is going. */
function etaText(by, stop) {
  const { walker } = by || player;
  const pace = PLAYER_MPS * settings.player.speed * roadFactor();
  const onTheWay = by ? walker : headingTo(stop);
  return onTheWay ? `About ${seconds((by ? tripSeconds(metresLeft(walker), by.fullSpeed, by.v) : metresLeft(walker) / pace) + lightsLeft(walker))}` : "When you head over";
}
/* A parked vehicle's place name */
const homeName = c => c instanceof Drone ? "the base" : c.auto ? "the garage" : "home";
const whoText = by => by ? courierInfo(by).title : "🚗 You";

/* Orders waiting to be collected from a restaurant: the player's own, then the most fed-up customer first. */
function ordersAt(place) {
  const here = [...cars, ...drones].filter(c => c.state === "PICKUP" && c.place === place)
    .map(c => ({ dish: c.dish, wait: c.wait, to: c.to, who: whoText(c), eta: etaText(c, place.stop) }));
  if (goal.state === "PICKUP" && goal.place === place) {
    here.push({ mine: true, dish: goal.dish, wait: goal.wait, who: whoText(null), eta: etaText(null, place.stop) });
  }
  for (const o of orders.waiting) if (o.place === place) here.push({ dish: o.dish, wait: o.wait, to: o.to, who: "Nobody yet", eta: o.to ? "Needs a drone" : "Needs a vehicle" });
  return here.sort((a, b) => !!b.mine - !!a.mine || frustration(b.wait) - frustration(a.wait));
}
function restaurantInfo(place) {
  const here = ordersAt(place), n = here.length, street = Roads.segs[place.stop.seg].name, menu = menuOf(place);
  return {
    title: place.name ? `${menu[0].emoji} ${place.name}` : street ? `🍴 Restaurant on ${street}` : "🍴 Restaurant",
    status: n ? `${n} order${n > 1 ? "s" : ""} waiting for pickup` : "No orders waiting",
    ...(n ? moodGauge(here.reduce((a, b) => frustration(b.wait) > frustration(a.wait) ? b : a).wait) : {}),
    rows: [...(place.name ? [["Address", place.address || (street ? `Near ${street}` : "Unknown")], ["Serves", menu.map(d => d.name).join(", ")]] : []), ...businesses.rows(place)],
    shop: place,
    orders: here.map(({ mine, dish, wait, to, who, eta }) => ({ mine, texts: [
      `${dish.emoji} ${dish.name}${to ? " 🏝️" : ""}`, who,
      ...(wait.held ? [] : [wait.taken ? `Waiting ${minutes(waited(wait))}` : `${minutes(clock - wait.placed)} ago`, eta]),
      ...(wait.taken ? ["Wants it within", minutes(wanted(wait))] : []),
      ...(mine || who === "Nobody yet" ? ["Cancels in", minutes(Math.max(0, cancelsIn(wait)))] : []),
      ...(mine && !headingTo(place.stop) ? ["👉 Click to drive there", ""] : [])
    ] }))
  };
}

function shopInfo(shop) {
  const inside = vehiclesIn(shop).sort((a, b) => a.repairLeft - b.repairLeft), n = inside.length;
  const street = Roads.segs[shop.stop.seg].name;
  return {
    title: shop.name ? `🔧 ${shop.name}` : street ? `🔧 Repair shop on ${street}` : "🔧 Repair shop",
    status: n ? `${n} vehicle${n > 1 ? "s" : ""} in for repair` : "No vehicles in for repair",
    rows: [...(shop.name ? [["Address", shop.address || (street ? `Near ${street}` : "Unknown")]] : []), ...inside.flatMap(c => [
      [whoText(c), c.converting ? `${Math.ceil(c.convertHours)}h left` : c.repairLeft > 0 ? `${minutes(Math.ceil(c.repairLeft))} left` : "Fixed"],
      c.converting ? ["Being made", TAXI_TIERS[c.tier + 1].name] : ["Bill", c.repairLeft > 0 ? `$${c.bill}` : `$${c.bill}, waiting for cash`]
    ])]
  };
}

/* A home waiting for food. `by` is a taxi or drone, or null when it is the player's order. */
/* `later`: the order for this home, when `by` has it on board but is busy with another one first */
function homeInfo(home, stop, dish, by, later) {
  const who = whoText(by), sheltering = by && by.state === "SHELTER", order = later || by || goal;
  const pause = later ? 0 : (by || player).pause, { wait } = order;
  let status = later ? "On board, after another order" : "Waiting for delivery", eta = later ? "After the other order" : etaText(by, stop);
  if (pause > 0) { status = `${dish.fee ? dish.name : "Food"} is at the door`; eta = "Now"; }
  else if (by && by.down) { status = "Delayed by wind"; eta = "After the wind drops"; }
  else if (sheltering) { const what = rain.sleet ? "sleet" : "rain"; status = `Delayed by ${what}`; eta = `After the ${what}`; }
  return {
    title: home.at || `🏠 ${addressOf(home, stop)}`, status,
    ...moodGauge(wait),
    rows: [...zipRow(home), ["Ordered", `${dish.emoji} ${dish.name}`], ...(order.place && order.place.name ? [["From", order.place.name]] : []), ["Wants it within", minutes(wanted(wait))], ["Waiting for", minutes(waited(wait))], ["Brought by", who], ["Arriving", eta], ["Pay if delivered now", payText(wait)], ...(by && order.to ? [["Island delivery", `+${Math.round(ISLAND_PAY * 100 - 100)}%`]] : []), ...(ice.pay > 1 ? [["Ice storm pay", `+${Math.round(ice.pay * 100 - 100)}%`]] : [])]
  };
}

const streetOf = place => place.stop.street || Roads.segs[place.stop.seg].name || "an unnamed road";
const listCars = list => list.map(c => whoText(c)).join(", ");

function stationInfo(station) {
  const here = c => dist(c.pos, station) < 20;
  const busy = cars.filter(c => c.service > 0 && here(c)).map(c => [whoText(c), `${seconds(c.service)} left`]);
  if (player.service > 0 && here(player)) busy.unshift([whoText(null), `${seconds(player.service)} left`]);
  const coming = cars.filter(c => c.state === "HOME" && c.service <= 0 && dist(c.walker.route.pts.at(-1), station) < 20).length
    + (goal.state === "REFUEL" && goal.pos.station === station && player.service <= 0 ? 1 : 0);
  return {
    shop: station,
    solar: station.owned ? station : null,
    title: station.name ? `⛽ ${station.name}` : `⛽ Gas station on ${streetOf(station)}`,
    status: station.outUntil ? `🚧 No power because of the ice: ${outages.text(station)}` : busy.length ? `${busy.length} car${busy.length > 1 ? "s" : ""} refueling` : "No cars refueling",
    rows: [...(station.name || station.address ? [["Address", station.address || `Near ${streetOf(station)}`]] : []), ...businesses.rows(station), ...(station.owned ? solar.infoRows(station) : []), ...busy, ["On the way", coming], ...(station.owned ? [["Gas for your cars", "Free"]] : [["Gas price", `$${ENERGY.gas} per delivery`], ["Full taxi tank", `$${ENERGY.gas * settings.car.runs}`]])]
  };
}

/* "6212 Glen Springs Trail": approximate, from Census block ranges */
function addressOf(home, stop) {
  const street = stop.street || (stop.seg !== undefined && Roads.segs[stop.seg].name), number = HOUSE_NUMBERS[home.id];
  return !street ? "House on an unnamed road" : number ? `${number} ${street}` : `House on ${street}`;
}
const zipRow = home => ZIP_CODES[HOUSE_ZIPS[home.id]] ? [["ZIP code", ZIP_CODES[HOUSE_ZIPS[home.id]]]] : [];

/* What a garage's taxis or a base's drones are up to */
function fleetRows(list) {
  const parked = list.filter(c => c.marker.parked || (c.service > 0 && c instanceof Drone)).length;
  const repair = list.filter(c => c.state === "REPAIR").length;
  return [[list[0] instanceof Car ? "Parked at home" : "Parked here", parked], ["Out working", list.length - parked - repair], ["In for repairs", repair],
    ["Deliveries", list.reduce((s, c) => s + c.done, 0)], ["Earned", `$${commas(list.reduce((s, c) => s + c.earned, 0))}`]];
}
function garageInfo(garage) {
  const list = cars.filter(c => c.home === garage);
  return {
    renames: garage,
    title: `🏬 ${garage.name || `Garage on ${streetOf(garage)}`}`,
    status: `Runs ${list.length} of ${CARS_PER_GARAGE} taxis`, rows: [...(garage.name ? [["Street", streetOf(garage)]] : []), ...(garage.fault ? [["🔧 Needs a repair", "The door is stuck"], ["Taxis stuck inside", faults.stuck(garage).length]] : []), ...fleetRows(list)]
  };
}
function baseInfo(base) {
  const list = drones.filter(d => d.home === base), here = drones.filter(d => d.pad === base);
  const charging = here.filter(d => d.plugged).length;
  return {
    renames: base,
    solar: base,
    title: `⚡ ${base.name || `Drone base on ${streetOf(base)}`}`,
    status: maintenance.isDown(base) ? `🚧 Down: ${trucks.going(base) ? "a mechanic is on it" : jobs.crew.length ? mechanics.onDuty().length ? "waiting for a mechanic" : `no mechanic until ${mechanics.nextStart()}` : "needs a mechanic, or fix it yourself"}` : `Home to ${list.length} of ${DRONES_PER_BASE} drones`,
    rows: [...(base.name ? [["Street", streetOf(base)]] : []), ...(maintenance.isDown(base) ? [["Drones", list.length]] : []), ["Charging", `${charging} of ${CHARGERS_PER_BASE} chargers`], ["Waiting for a charger", here.filter(d => d.wantsCharge && !d.plugged).length],
      ["Landed", `${here.filter(d => d.marker.parked).length} of ${DRONES_PER_BASE} spots`], ["Waiting to land", drones.filter(d => d.pad === base && d.waitingTo === "land").length],
      ["Waiting to take off", drones.filter(d => d.at === base && d.waitingTo === "take off").length], ...fleetRows(list).slice(1), ["Full charge", `$${Math.round(ENERGY.charge * settings.drone.runs * CHARGE_LIMIT)}`], ...solar.infoRows(base)]
  };
}

function lightInfo(light) {
  const SHOW = { green: "🟢 Green", yellow: "🟡 Yellow", red: "🔴 Red" };
  const waiting = [player, ...cars].filter(c => {
    const w = c.walker;
    return w && w.atRed && c.state !== "REPAIR" && w.route.stops[w.nextStop].light === light;
  });
  return {
    title: "🚦 Traffic light",
    status: waiting.length ? `Waiting: ${listCars(waiting.map(c => c === player ? null : c))}` : "Nobody waiting",
    rows: [...[...light.roads].map(([name, along]) => [name, SHOW[Lights.colour(light, along)]]),
      ["Changes in", seconds(Lights.untilChange(light))]]
  };
}

function pinInfo() {
  return {
    title: "🎯 Where you're heading",
    status: goal.state === "REFUEL" ? "To fill up with gas" : `${goal.state === "PICKUP" ? "Next: pick up" : "Delivering"} ${goal.dish.emoji} ${goal.dish.name}`,
    rows: [["Distance to go", miles(metresLeft(player.walker))]]
  };
}

/* The ordinary house under the mouse, if any */
function houseAt(sx, sy) {
  if (map.scale < 0.3) return null;                         // not drawn any further out
  const p = map.toWorld(sx, sy), reach = Math.max(6, 3 / map.scale);
  let best = null, bestD = reach;
  Homes.each(p.x - reach, p.y - reach, p.x + reach, p.y + reach, h => {
    const d = dist(h, p);
    if (d < bestD) { bestD = d; best = h; }
  });
  if (!best) return null;
  return {
    house: best.id, pos: { x: best.x, y: best.y }, size: 20 * START_SCALE, zoomRange: [0, Infinity],
    info: () => ({ title: `🏠 ${addressOf({ id: best.id }, Homes.kerbOf(best))}`, status: "No order right now", rows: [...(isIslandHome(best.id) ? [["Deliveries", "Drones only"]] : []), ...zipRow({ id: best.id }),
      ...cars.filter(c => !c.auto && !c.empty && c.house.id === best.id).flatMap(c => [["Home of", c.driver], ["Drives", whoText(c)]])] })
  };
}

const tooltip = {
  marker: null, until: 0, house: null, houseSince: 0, pinned: null,         // pinned: card kept open, with the map following it
  closed: null,                                           // card closed with its button: stays away until the mouse has left that thing
  shop: null,                                             // restaurant or gas station on the card that is for sale or the player's
  named: null,                                            // whatever on the card can be renamed
  taxi: null, held: false, editing: null, firing: null,                   // taxi on the card, mouse on the card, taxi being renamed
  /* What is under the mouse: vehicles and customers first, then lights and buildings, then houses. */
  find({ x, y }, now) {
    if (keyOpen()) { this.house = null; return businessAt(x, y); }
    const shown = m => m.info && !(map.scale < m.minScale);
    const p = map.toWorld(x, y), away = m => dist(m.pos, p);
    let hit = map.markerAt(x, y, m => shown(m) && !m.fixed, this.marker, map.markers, hoverReach);
    if (hit) {                                              // pointing at a building with a vehicle beside it
      const lot = map.buildings.find(b => away(b) < Math.max(14, HOVER_PIXELS / map.scale));
      if (lot && away(lot) < away(hit)) hit = lot;
    }
    hit = hit || map.markerAt(x, y, m => shown(m), this.marker, [...map.buildings, ...[...map.markers].filter(m => m.fixed)], hoverReach);
    if (hit) { this.house = null; return hit; }
    const house = houseAt(x, y);
    if (!house || !this.house || house.house !== this.house.house) { this.house = house; this.houseSince = now; }
    return this.house && now - this.houseSince >= HOUSE_DELAY_MS ? this.house : null;
  },
  exists(m) { return map.markers.has(m) || map.buildings.includes(m) || m === this.house; },
  /* Zoom in on a vehicle and keep it in view with its card open, until the map is clicked or dragged, or Escape is pressed */
  goTo(marker) {
    if (!this.canPin(marker)) return;
    if (this.editing) this.endRename(true);
    following = false;
    this.held = false;
    this.marker = this.pinned = marker;
    map.setScale(Math.max(map.scale, LOOK_SCALE));
    map.setCenter(marker.pos);
    this.draw();
  },
  /* A vehicle in the shop is off the map but still has a card; one that was sold doesn't */
  canPin(m) { return this.exists(m) || [...cars, ...drones].some(c => c.marker === m); },
  unpin() {
    if (!this.pinned) return;
    this.pinned = null;
    this.held = false;
    this.until = 0;
  },
  close() {
    if (this.editing) this.endRename(false);
    this.closed = this.marker;
    this.unpin();
    this.marker = this.taxi = this.firing = null;
    this.held = false; this.until = 0;
    $("tip").hidden = true;
  },
  wasClosed(m) { return !!this.closed && (m === this.closed || (m.house !== undefined && m.house === this.closed.house)); },
  /* Keep a pinned vehicle in the middle, low enough for its card to fit above it */
  followPinned() {
    const y = Math.min(map.h - 90, Math.max(map.h / 2, $("tip").offsetHeight + map.sizeOf(this.pinned) / 2 + 24)), { pos } = this.pinned;
    map.setCenter({ x: pos.x, y: pos.y + (y - map.h / 2) / map.scale });
  },
  /* Firing takes a second click, as there is no undo */
  askedToFire(c) { return !!this.firing && this.firing.taxi === c && this.firing.driver === c.driver && performance.now() < this.firing.until; },
  fire() {
    const c = this.taxi;
    if (!c) return;
    if (!c.needsDriver && !this.askedToFire(c)) { this.firing = { taxi: c, driver: c.driver, until: performance.now() + 5000 }; return; }
    this.firing = null;
    c.fireDriver();
  },
  /* Renaming a driver or one of the player's businesses: click the name, type, then Enter or click away. Escape leaves it as it was. */
  nameOf: c => c instanceof Courier ? c.driver : c.name || (bases.includes(c) || garages.includes(c) ? lotName(c) : ""),
  startRename() {
    const input = $("tip-name-input");
    this.editing = this.named;
    input.maxLength = this.taxi ? 24 : 40;
    input.value = this.nameOf(this.editing);
    $("tip-name").hidden = true; input.hidden = false;
    input.focus(); input.select();
  },
  endRename(keep) {
    const c = this.editing, name = $("tip-name-input").value.trim().replace(/\s+/g, " ");
    if (!c) return;
    this.editing = null;                                    // first, as hiding the box fires blur
    if (keep && name && name !== this.nameOf(c)) { if (c instanceof Courier) fleetManager.rename(c, name); else businesses.rename(c, name); }
    $("tip-name-input").hidden = true; $("tip-name").hidden = false;
    this.until = performance.now() + TIP_RENAMED_MS;
  },
  /* A restaurant's orders, in a box that scrolls. Text is changed in place so the box stays where it was scrolled to. */
  drawOrders(list) {
    const box = $("tip-orders"), fit = (el, n, tag) => {
      while (el.children.length > n) el.lastChild.remove();
      while (el.children.length < n) el.append(document.createElement(tag));
    };
    box.hidden = !list.length;
    fit(box, list.length, "div");
    list.forEach(({ mine, texts }, i) => {
      const entry = box.children[i];
      if (entry.classList.toggle("mine", !!mine)) { entry.tabIndex = 0; entry.setAttribute("role", "button"); }
      else { entry.removeAttribute("tabindex"); entry.removeAttribute("role"); }
      fit(entry, texts.length, "span");
      texts.forEach((t, j) => { if (entry.children[j].textContent !== t) entry.children[j].textContent = t; });
    });
    if (this.listed !== this.marker) { this.listed = this.marker; box.scrollTop = 0; }
  },
  /* The mouse is on its way to the card, to use its buttons: moving, and getting closer to it */
  towardsCard(mouse) {
    const last = this.lastMouse;
    if (!mouse || !last || (mouse.x === last.x && mouse.y === last.y)) return false;
    const r = $("tip").getBoundingClientRect(), from = $("map").getBoundingClientRect();
    const away = p => { const x = p.x + from.left, y = p.y + from.top; return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); };
    return away(mouse) < away(last);
  },
  draw() {
    const el = $("tip"), now = performance.now(), mouse = map.mouse;
    if (placing) {                                          // nothing pops up while choosing a spot on the map
      if (this.editing) this.endRename(true);
      this.unpin();
      this.marker = this.taxi = this.house = null; this.held = false; el.hidden = true;
      return;
    }
    const still = this.editing || this.held;                // stop following the taxi while the card is in use
    if (this.pinned && !this.canPin(this.pinned)) this.unpin();
    if (still || this.pinned || (this.shop && businesses.asked(this.shop))) this.until = now + TIP_LINGER_MS;
    let over = !still && !this.pinned && mouse && this.find(mouse, now);
    if (over && this.wasClosed(over)) over = null;
    else if (mouse) this.closed = null;
    if (over) {
      this.marker = over;
      this.until = now + TIP_LINGER_MS;
    } else if (!el.hidden && this.marker && this.towardsCard(mouse)) this.until = now + TIP_LINGER_MS;
    this.lastMouse = mouse && { x: mouse.x, y: mouse.y };
    if (!this.marker || (!this.editing && !this.pinned && (now > this.until || !this.exists(this.marker) || !map.isVisible(this.marker.pos)))) {
      this.marker = this.taxi = null; this.held = false; el.hidden = true;
      return;
    }
    const i = this.marker.info(), level = Math.min(1, Math.max(0, i.level || 0));
    setText("tip-title", i.title);
    setText("tip-status", i.status);
    $("tip-fuel").hidden = $("tip-gauge").hidden = !i.gauge;
    setText("tip-fuel", i.gauge || "");
    $("tip-level").style.width = `${level * 100}%`;
    $("tip-level").style.background = i.color;
    this.taxi = i.taxi || null;
    this.shop = i.shop || null;
    const named = this.named = (i.taxi && !i.taxi.empty && i.taxi) || i.renames || (i.shop && i.shop.owned && i.shop) || null;
    $("tip-driver").hidden = !named;
    if (named) {
      setText("tip-who", i.taxi ? "Driver" : "Name");
      setText("tip-name", `${this.nameOf(named)} ✎`);
      $("tip-name").title = $("tip-name-input").ariaLabel = i.taxi ? "Change this driver's name" : "Change its name";
    }
    const sale = i.shop && !i.shop.owned;
    solar.drawCard(i.solar);
    this.drone = i.drone || null;
    this.car = i.car || null;
    const better = i.car && TAXI_TIERS[i.car.planned + 1];
    const chef = i.shop && chefs.canReplace(i.shop), refill = i.shop && i.shop.owned && i.shop.kind === "wash", helper = i.shop && i.shop.owned && i.shop.kind === "station";
    const next = i.drone && i.drone.planned < DRONE_VERSIONS;
    $("tip-buy").hidden = !sale && !next && !better && !chef && !refill && !helper;
    $("tip-sell").hidden = !refill;
    if (refill) {
      setText("tip-sell", businesses.askedToSell(i.shop) ? `Click again to sell for $${commas(businesses.selling.price)}` : `Sell for $${commas(businesses.sellPrice(i.shop))} (${Math.round(businesses.sellPrice(i.shop) / businesses.worth(i.shop) * 100)}% of its value)`);
      $("tip-sell").classList.toggle("sure", businesses.askedToSell(i.shop));
    }
    if (refill) {
      const cost = CarWashes.refillCost(i.shop);
      setText("tip-buy", cost ? `Refill supplies for $${commas(cost)}` : "Supplies are full");
      $("tip-buy").disabled = !cost || cash < cost;
      $("tip-buy").classList.remove("sure");
    }
    if (helper) {
      const [text, off, sure] = attendants.button(i.shop);
      setText("tip-buy", text === "Doing great" ? "The attendant is doing great" : text);
      $("tip-buy").disabled = off;
      $("tip-buy").classList.toggle("sure", sure);
    }
    if (chef) {
      const { text, off, sure } = chefs.offer(i.shop);
      setText("tip-buy", text);
      $("tip-buy").disabled = !!off;
      $("tip-buy").classList.toggle("sure", !!sure);
    }
    if (better) {
      setText("tip-buy", `Make it ${better.name} for $${better.cost}`);
      $("tip-buy").disabled = cash < better.cost;
      $("tip-buy").classList.remove("sure");
    }
    if (next) {
      const v = i.drone.planned, cost = upgradeCost(v);
      setText("tip-buy", `Upgrade to v${v + 1} for $${commas(cost)}${v + 1 === RAINPROOF ? ": flies in rain" : v + 1 > RAINPROOF ? `: ${Math.round((DRONE_KNOTS[v] / DRONE_KNOTS[v - 1] - 1) * 100)}% faster` : ""}`);
      $("tip-buy").disabled = cash < cost;
      $("tip-buy").classList.remove("sure");
    }
    if (sale) {
      const price = businesses.priceOf(i.shop), short = price - cash, wait = businesses.refused(i.shop);
      setText("tip-buy", wait ? businesses.refusedText(i.shop) : short > 0 ? `Costs $${commas(price)}: $${commas(short)} more needed` : businesses.asked(i.shop) ? `Click again to offer $${commas(price)}` : `Offer $${commas(price)}`);
      $("tip-buy").disabled = short > 0 || wait > 0;
      $("tip-buy").classList.toggle("sure", businesses.asked(i.shop));
    }
    $("tip-buttons").hidden = !i.taxi;
    if (i.taxi) {
      const wait = i.taxi.warningWait, better = BETTER_HABIT[i.taxi.habit];
      $("tip-warn").hidden = i.taxi.needsDriver;
      setText("tip-warn", !better ? "Nothing to warn about" : wait ? `Warn again in ${Math.ceil(wait)}h` : "Warn driver");
      $("tip-warn").disabled = !better || wait > 0;
      const sure = this.askedToFire(i.taxi);
      setText("tip-fire", cash < COST.driver ? `New one is $${COST.driver}` : i.taxi.needsDriver && i.taxi.planned === 2 ? "Needs no driver soon" : i.taxi.needsDriver ? `Hire a driver ($${COST.driver})` : sure ? "Click again to fire" : `Fire (new one $${COST.driver})`);
      $("tip-fire").disabled = cash < COST.driver || i.taxi.needsDriver && i.taxi.planned === 2;
      $("tip-fire").classList.toggle("sure", sure);
    }
    const rows = $("tip-rows"), text = JSON.stringify(i.rows);
    if (rows.dataset.text !== text) {
      rows.dataset.text = text;
      rows.replaceChildren(...i.rows.flatMap(([k, v]) => {
        const dt = document.createElement("dt"), dd = document.createElement("dd");
        dt.textContent = k; dd.textContent = v;
        return [dt, dd];
      }));
    }
    this.drawOrders(i.orders || []);
    const wasHidden = el.hidden;
    el.hidden = false;
    if (this.pinned) this.followPinned();
    if (still && !wasHidden) return;
    const s = map.toScreen(this.marker.pos), gap = map.sizeOf(this.marker) / 2 + 8;
    const w = el.offsetWidth, h = el.offsetHeight;
    const above = s.y - gap - h > 8, beside = !above && s.y + gap + h > map.h - 8;      // too tall for above or below: beside it, never on top of the mouse
    const x = beside ? (s.x + gap + w < map.w - 8 ? s.x + gap : Math.max(8, s.x - gap - w)) : Math.min(map.w - w - 8, Math.max(8, s.x - w / 2));
    const y = above ? s.y - gap - h : beside ? Math.max(8, Math.min(map.h - h - 8, s.y - h / 2)) : s.y + gap;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
};

/* Called once by game.js when everything has loaded */
function listenToCard() {
  const drive = e => {                                        // the player's own order on a restaurant's list
    if (!e.target.closest(".mine") || goal.state !== "PICKUP") return;
    tooltip.unpin();                                          // the map follows the car instead
    drivePlayerTo(goal.pos);
  };
  $("tip-orders").onclick = drive;
  $("tip-orders").onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); drive(e); } };
  for (const type of ["pointerenter", "pointermove", "pointerdown"]) $("tip").addEventListener(type, () => { if (tooltip.marker) tooltip.held = true; });
  $("tip").addEventListener("pointerleave", () => { tooltip.held = false; });
  $("tip-close").onclick = () => tooltip.close();
  $("tip-warn").onclick = () => { if (tooltip.taxi) tooltip.taxi.warnDriver(); };
  $("tip-fire").onclick = () => tooltip.fire();
  $("tip-name").onclick = () => { if (tooltip.named) tooltip.startRename(); };
  $("tip-sell").onclick = () => { if (tooltip.shop) businesses.sell(tooltip.shop); };
  $("tip-buy").onclick = () => { if (tooltip.drone) upgradeDrones([tooltip.drone]); else if (tooltip.car) upgradeTaxis([tooltip.car]); else if (tooltip.shop && tooltip.shop.owned && tooltip.shop.kind === "wash") { if (CarWashes.refill(tooltip.shop)) save(); } else if (tooltip.shop && tooltip.shop.owned && tooltip.shop.kind === "station") attendants.replace(tooltip.shop); else if (tooltip.shop && tooltip.shop.owned) chefs.replace(tooltip.shop); else if (tooltip.shop) businesses.buy(tooltip.shop); };
  $("tip-name-input").onblur = () => tooltip.endRename(true);
  $("tip-name-input").onkeydown = e => {
    e.stopPropagation();                                      // Escape here shouldn't close the settings too
    if (e.key === "Enter") tooltip.endRename(true);
    if (e.key === "Escape") tooltip.endRename(false);
  };
}
