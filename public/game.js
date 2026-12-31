/* Neighborhood Food Run: game rules. Map, routing and drawing live in map.js. */

const START = { lat: 32.8553449, lng: -97.3243348 };
const SAVE_KEY = MAP_ID === "fortworth" ? "food_run_save_v1" : `food_run_save_${MAP_ID}_v1`;
const COST = { car: 50, drone: 100, base: 250, garage: 150, driver: 100, business: 10000 };   // driver: finding a new one after firing the last
const RESALE = { start: 0.75, perDay: 0.05, scrap: 0.1 };   // share of the price: when new, lost each day on the clock, at least
const GALLONS = 1, KWH = 5;             // per delivery's worth, which makes it $3 a gallon and 40¢ a kWh
const ENERGY = { gas: 3, charge: 2 };  // dollars per delivery's worth: a full tank for 5 deliveries is $15, a full battery for 3 is $6
const CARS_PER_GARAGE = 10, DRONES_FOR_BASE = 10, DRONES_PER_BASE = 20;     // drones needed before buying a base, and the most each one holds
const SERVICE_SECONDS = 30;
/* Fuel and charge are counted in deliveries, but used up by the distance: these are the miles in a typical one, which depend on the range in the settings.
   Measured by playing. Taxis also have passengers, and the trip home. */
const RUN_MILES = { car: range => 4 + 0.8 * range, drone: range => 1.6 * range };
const SMART_CHARGING = 3;             // from this version on, drones charge that far before they leave when orders are piling up
const RESTART_REST_HOURS = 6, RESTART_ENOUGH = 0.25;      // on the game clock, and a share of a full battery: see resting
const CHARGE_LIMIT = 0.8;             // batteries are only charged this far, except for a special package, or a hospital or airport ride, that takes more
const HOVER_USE = 0.25;               // a drone waiting in the air to land uses its battery at this share of what flying at the usual speed takes
const FUEL_RESERVE = 0.03;            // of a full tank or battery, kept for the trip to the gas station or the base
const COLD_DRAIN = 1.5;               // drones' batteries drain this much faster in an ice storm
const REPAIR_SECONDS = [120, 300];     // a repair takes a random time in this range
const DRONE_KNOTS = [20, 30, 45, 65, 78];     // top speed of each version in still air
const DRONE_VERSIONS = DRONE_KNOTS.length, RAINPROOF = 4, TWO_ORDERS = 3;         // from these versions on they fly in the rain, and carry two orders
const SECOND_ORDER = { saves: 0.15, late: 1.5, tries: 8 };           // worth picking up when it cuts the time for both by this share, and the first customer waits no longer than this many times what their food should take; how many of the closest to look at
const UPGRADE_SECONDS = [120, 180];  // at the base, for each version
const REPAIR_COST = [100, 300];       // and costs a random amount in this one
const NEWS = { most: 4, ms: 8000, letter: 80, hurry: 0.6 };      // messages at once, how long one stays up, and longer for each letter. hurry: the share of that when others are waiting
const WRECK_SECONDS = 5;              // a crashed taxi waits this long for the tow truck
/* Kinds of taxi, each an upgrade of the one before */
const TAXI_TIERS = [
  { name: "gas", cost: 0, body: "#f5c518", dark: "#8a6a00" },
  { name: "electric", cost: 200, body: "#2dd4bf", dark: "#0f766e" },
  { name: "self-driving", cost: 400, body: "#f1f5f9", dark: "#64748b" }
];
const CONVERT_HOURS = 24;                // in the shop for each step up, on the game clock
const KWH_PER_MILE = 0.333;            // electric taxis pay for the distance they drive, at the drones' price for a kWh
const ELECTRIC_REPAIRS = 0.5, ELECTRIC_BREAKDOWNS = 0.5;      // share of a gas taxi's time in the shop, and of its breakdowns
const BREAKDOWNS = { start: 0.1, perDay: 0.06, most: 1 };   // for each hour of driving: when new, added per day of age, at most
const STORM_RISK = { start: 0.5, perDay: 0.1, most: 3 };     // times the crash chances in the settings, which are for a drone 5 days old: when new, added per day of age, at most
const TICKETS_PER_HOUR = 1.5;         // for each hour a speeder drives
const TICKET_COST = [100, 250], TICKET_SECONDS = 4;
const TOW_SPEED = 0.6;                // share of normal speed while being towed
const NEARLY_DUE = 0.9;               // share of the time between repairs after which a quiet night will do
const DROP_OFF_SECONDS = 1.5;         // how long cars stop and drones hover at the customer's home
const CAR_METERS = 9;                // drawn length up close: about twice a real car, so it is still easy to spot
const DRONE_METERS = 10;             // the same for drones: far bigger than real ones, or they would vanish
const PICKUP_SECONDS = 1.5;           // how long drones hover at the restaurant
const SPOTLIGHT_METERS = 180;         // a drone's light comes on this close to where it is going
/* Tuned on 10,000 simulated deliveries so that about a quarter each get a full tip, half a tip, no tip, and money taken off */
const HOPES = [0.5, 1];               // customers want their food in this share of the time the trip really takes, random for each
const FRETTING = 0.6;                 // how fast frustration grows once it is late, as a share of the same time: higher is slower
const TEMPER = [0.8, 1.6], LEAST_TEMPER = 40;      // while nobody has taken the order: how long after that until they give up, as a share of the same time, random for each, and at least this many seconds
const PLAYER_THINKING = 5;            // seconds allowed for the player to click on the house after picking up the food
const TYPICAL_DETOUR = 1.3;           // roads are about this much longer than a straight line
const REACH_METERS = 33;              // how close counts as "arrived"
const PLAYER_MPS = 180;               // before the speed settings
const FLEET_MPS_AT_25MPH = 144, FLEET_KNOTS = 25 * 1609.34 / 1852;       // the normal speed: metres of map a second, and what the game calls it
// What real restaurants serve is in places.js. MENU is for the invented ones: every order picks from it at random.
const DISHES = {
  burger: { emoji: "🍔", name: "Hamburger" }, noodles: { emoji: "🍜", name: "Bowl of Noodles" }, pizza: { emoji: "🍕", name: "Pizza" }, fries: { emoji: "🍟", name: "Fries" },
  taco: { emoji: "🌮", name: "Tacos" }, bbq: { emoji: "🍖", name: "Barbecue" }, burrito: { emoji: "🌯", name: "Burrito" }, sandwich: { emoji: "🥪", name: "Sandwich" },
  chicken: { emoji: "🍗", name: "Chicken" }, steak: { emoji: "🥩", name: "Steak" }, sushi: { emoji: "🍣", name: "Sushi" }, takeout: { emoji: "🥡", name: "Rice Box" },
  curry: { emoji: "🍛", name: "Curry" }, pasta: { emoji: "🍝", name: "Pasta" }, shrimp: { emoji: "🍤", name: "Fried Shrimp" }, salad: { emoji: "🥗", name: "Salad" },
  wrap: { emoji: "🥙", name: "Wrap" }, hotdog: { emoji: "🌭", name: "Hot Dog" }, pancakes: { emoji: "🥞", name: "Pancakes" }, bagel: { emoji: "🥯", name: "Bagel" },
  donut: { emoji: "🍩", name: "Donuts" }, coffee: { emoji: "☕", name: "Coffee" }, tea: { emoji: "🧋", name: "Bubble Tea" }, smoothie: { emoji: "🥤", name: "Cold Drink" },
  icecream: { emoji: "🍦", name: "Ice Cream" }
};
const MENU = ["burger", "noodles", "pizza", "fries", "taco", "bbq"].map(d => DISHES[d]);
const HINT = "👉 Click on the food or the glowing house to route directly!";

const $ = id => document.getElementById(id);
const setText = (id, v) => { const el = $(id); v = String(v); if (el.textContent !== v) el.textContent = v; };
const commas = n => n.toLocaleString("en-US");
const menuOf = place => place && place.foods && place.foods.length ? place.foods.map(f => DISHES[f]) : MENU;
const randomDish = place => { const menu = menuOf(place); return menu[Math.floor(Math.random() * menu.length)]; };
const randInt = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));

const map = new MapView($("map"));
map.buildings.push(...Stations.list, ...Restaurants.list, ...Shops.list);

let cash = 0, gross = 0, expenses = 0, deliveries = 0;
let placing = null;                   // null | "base" | "garage" | "business"
let clock = 0;                        // game seconds since the page opened
let gameSpeed = 1;                    // scales everything: driving, flying, refuelling
let following = true;
let audioCtx = null;
let muted = false;

const bases = [], garages = [], cars = [], drones = [];
const bench = [];                     // drivers kept on after their taxi was sold, waiting for the next one

const player = {
  pos: Roads.snap(MAP_DATA.start ? { x: MAP_DATA.start[0], y: MAP_DATA.start[1] } : World.fromLatLng(START)),
  walker: null, fuel: settings.player.runs, service: 0, pause: 0, marker: null, pin: null
};
/* How long a customer has waited, and how long they expect to. The clock starts when a driver takes the order: `toFood` is the time
   from where that driver is to the restaurant, `trip` from there to the door. Until then (`taken` is false) they only wait to hear
   that someone is coming, for a typical delivery's time, and then give up. */
const newWait = (place, to) => ({ since: clock, placed: clock, taken: false, ...typicalTimes(place, to), hope: HOPES[0] + Math.random() * (HOPES[1] - HOPES[0]), temper: (TEMPER[0] + Math.random() * (TEMPER[1] - TEMPER[0])) * (ice.cold ? ICE_PATIENCE : 1) });
const expected = wait => wait.toFood + wait.trip;                 // what it should really take
const wanted = wait => expected(wait) * wait.hope;                // how long the customer is happy to wait
const temperOf = wait => Math.max(LEAST_TEMPER, expected(wait) * wait.temper);
function typicalTimes(place, to) {
  const fleet = [...cars, ...drones].filter(c => orders.inRange({ place, to }, c));
  const c = fleet.length && fleet.reduce((a, b) => dist(b.pos, place) < dist(a.pos, place) ? b : a), flies = c instanceof Drone;
  const speed = c ? FLEET_MPS_AT_25MPH * c.rules.speed * (flies ? 1 : roadFactor()) : PLAYER_MPS * settings.player.speed * roadFactor();
  const far = to ? dist(place, to.home) : 0.6 * (c ? c.rules.range : settings.player.range) * 1609.34, extra = flies ? 1 : TYPICAL_DETOUR;
  const time = m => c ? tripSeconds(m, speed) : m / speed;
  return { toFood: time(dist(c ? c.pos : player.pos, place) * extra), trip: time(far * extra) };
}
const RAMP_SECONDS = 1.5;             // taxis and drones take this long to get up to full speed, and to stop again
/* Seconds to cover a distance and stop at the end of it, now going at speed `v` */
function tripSeconds(meters, full, v = 0) {
  const a = full / RAMP_SECONDS, peak = Math.sqrt(a * meters + v * v / 2);
  if (meters <= 0) return 0;
  if (peak < v) return 2 * meters / v;                       // already slowing down
  if (peak <= full) return (2 * peak - v) / a;               // too short to reach full speed
  return meters / full + RAMP_SECONDS / 2 * (1 + (1 - v / full) ** 2);
}
/* Setting off again after the red lights among them */
const restartSeconds = stops => settings.lights.on ? stops * RAMP_SECONDS / 4 : 0;
/* How long a drive really takes: the road, plus the usual time at its red lights */
const lightSeconds = route => settings.lights.on ? (route.stops || []).length * GREEN_SECONDS / 4 : 0;
/* A driver sets off. If the food was lost on the way and this is another driver, the first promise stands. */
function promise(wait, toFood, trip) {
  if (!wait.taken) Object.assign(wait, { taken: true, held: false, since: clock, toFood, trip });
}
/* The player's order is promised when they set off, from wherever they are */
function promisePlayer() {
  if (goal.state !== "PICKUP" || goal.wait.taken) return;
  const time = (from, to) => {
    const route = planDrive(from, to);
    return route ? route.meters / (PLAYER_MPS * settings.player.speed * roadFactor()) + lightSeconds(route) : 0;
  };
  promise(goal.wait, time(player.pos, goal.pos) + PLAYER_THINKING, time(goal.pos, goal.dest.stop) + DROP_OFF_SECONDS);
}
const waited = wait => wait.held ? 0 : clock - wait.since;      // held: the player has it but has not set off

const newOrder = (place, to) => orderLog.came({ place, to, dish: randomDish(place), wait: newWait(place, to) });

const goal = { dish: null, wait: null, state: "PICKUP", pos: null, marker: null };

// --- Saving ---
function save() {
  if (savefile.leaving) return;
  const places = list => list.map(b => ({ ...World.toLatLng(b), name: b.name }));
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      cash, gross, expenses, deliveries, fuel: player.fuel, hour: day.hour,
      elapsed: day.elapsed, priceLevel: businesses.level, cars: cars.length, drones: drones.length, taxiHouses: cars.map(c => c.house.id),
      drivers: cars.map(c => ({ ...c.driverInfo, done: c.done, earned: c.earned, empty: c.empty || undefined, leaving: c.leaving || undefined, stuck: c.auto && c.stuckIn ? true : undefined, openSince: c.openSince ?? undefined, ...firmware.vehicleToSave(c), tier: c.tier, planned: c.due ? c.planned : undefined, convertHours: c.convertHours || undefined, fuel: +(c.service > 0 ? c.fullAt : c.runs).toFixed(2), unbilled: Math.round(c.unbilled), messy: c.messy || undefined, spill: c.spill || undefined, grime: c.grime ? +c.grime.toFixed(3) : undefined, carried: c.carried || undefined, washedAt: +c.washedAt.toFixed(2), number: c.number, born: c.born, place: garages.indexOf(c.home) })), bench,
      droneInfo: drones.map(d => ({ ...firmware.vehicleToSave(d), number: d.number, born: d.born, done: d.done, earned: d.earned, meters: Math.round(d.meters), place: bases.indexOf(d.home), fuel: +(d.service > 0 ? d.fullAt : d.runs).toFixed(2), version: d.version, due: d.due, upgradeLeft: Math.round(d.upgradeLeft) })),
      firmware: firmware.toSave(), crashedDrones: hangar.crashed,
      bases: places(bases), garages: places(garages), washes: CarWashes.toSave(), washBook: CarWashes.bookToSave(), washManager: washManager.toSave(), droneManager: droneManager.toSave(), fleetManager: fleetManager.toSave(), stationManager: stationManager.toSave(), mechanicManager: mechanicManager.toSave(), power: powerChart.toSave(), managers: managers.toSave(), attendants: attendants.toSave(), openedPlaces: businesses.openedToSave(), bids: bids.toSave(), businesses: businesses.toSave(), refusals: businesses.refusalsToSave(), chefs: chefs.toSave(), poach: poach.toSave(), manager: manager.toSave(),
      wear: { cars: cars.map(c => Math.round(c.wear)), drones: drones.map(d => Math.round(d.wear)) },
      mechanic: jobs.toSave(), trucks: trucks.toSave(), repairLog: repairLog.toSave(), orderLog: orderLog.toSave(), outages: outages.toSave(), solar: solar.toSave(), sky: sky.toSave(), faults: faults.toSave(), closures: closures.toSave(), crowds: crowds.toSave(), bank: bank.toSave(), loans: loans.toSave(), donations: donations.toSave(), baseDown: bases.map(b => b.downUntil || null),
      ice: ice.toSave(), stats: stats.toSave()
    }));
  } catch (e) { console.warn("Could not save the game:", e); }
}

function readSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; }
}

// --- Money ---
function earn(amount) { cash += amount; gross += amount; chaChing(); }
function payExpense(amount) {
  const paid = Math.min(cash, amount);  // gas and charging still go ahead when there is nothing left
  cash -= paid; expenses += paid;
}

function chaChing() {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    [987.77, 1318.51, 1567.98, 2093].forEach((freq, i) => {
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain(), t = now + i * 0.06;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + 0.35);
    });
  } catch (e) { console.log("Audio playback error:", e); }
}

// --- Buildings ---
function addBase(pos) { bases.push(claimLot(map, pos, drawDroneBase, baseInfo)); }
/* A drone base or garage: the player's name for it, or its number */
const lotName = b => b.name || (bases.includes(b) ? `Drone base ${bases.indexOf(b) + 1}` : `Garage ${garages.indexOf(b) + 1}`);
/* Where a new taxi goes: the garage with the fewest, the newest if there are several */
function emptiestGarage() {
  const count = g => cars.filter(c => c.home === g).length;
  return garages.reduce((best, g) => count(g) < CARS_PER_GARAGE && (!best || count(g) <= count(best)) ? g : best, null);
}
function addGarage(pos) { garages.push(claimLot(map, pos, drawGarage, garageInfo)); }

// --- Buying ---
let garageOnly = false;                // placing a garage without buying a taxi for it
function startPlacing(kind, text) {
  placing = kind;
  garageOnly = false;
  if (kind === "business") spots.findBusiness(businesses.choice); else spots.find(kind);
  setText("controls-text", text);
}

let buyTier = 0;                      // picked next to the button: its place in TAXI_TIERS
let carFor = null;                    // a taxi for one of the drivers waiting, from the report: { who, tier }
const tierToBuy = () => carFor ? carFor.tier : buyTier;
function buyCarFor(who, tier) {
  if (placing) stopPlacing();
  carFor = { who, tier };
  buyCar();
}
/* The garage that comes with a taxi when the others are full, at the best spot. Returns whether it is there: the player may want to choose, see the settings. */
function freeGarage() {
  const spot = settings.garages.on && spots.best("garage");
  if (!spot) return false;
  addGarage(spot);
  news.add(`🏬 Your garages were full, so a free one was built on ${streetOf(garages.at(-1))}. It has room for ${CARS_PER_GARAGE} taxis.`, garages.at(-1));
  return true;
}
function buyCar() {
  if (placing === "garage") { stopPlacing(); return; }        // a second click on the button
  const tier = tierToBuy(), price = Car.priceOf(tier);
  if (cash < price) return;
  if (cars.length >= garages.length * CARS_PER_GARAGE && !freeGarage()) {
    startPlacing("garage", "🏬 Click ANYWHERE on the map to place your Garage for the new Car! Yours are yellow, the best spots are pink. Esc to cancel.");
    return;
  }
  cash -= price;
  const driverless = tier === 2, at = carFor ? Math.max(0, bench.indexOf(carFor.who)) : 0, [waiting] = driverless ? [] : bench.splice(at, 1);
  carFor = null;
       // drivers go on waiting for a taxi they can drive
  if (driverless) addCar(undefined, { ...NO_DRIVER, tier: 2, born: day.elapsed });
  else if (waiting) {
    addCar(waiting.house, { ...waiting, tier, born: day.elapsed, record: { ...waiting.record, breakdowns: 0 } });     // breakdowns are the old taxi's
    news.add(`🚖 ${waiting.name} is back at work in Taxi ${cars.at(-1).number}.`, cars.at(-1).marker);
  } else addCar(undefined, { tier, born: day.elapsed });
  sortCars();
  stats.drawn = 0;
  save();
}
function addCar(houseId, driver) {
  const home = (driver && garages[driver.place]) || emptiestGarage()
    || garages[garages.length - 1] || player.pos;
  cars.push(new Car(home, houseId, driver));
  restoreAge(cars.at(-1), driver);
  const c = cars.at(-1);
  if (c.auto && driver && driver.stuck) c.stuckIn = c.home;
  if (c.empty || c.stuckIn || c.auto && ice.cold) { c.pos = c.marker.pos = c.spot; c.goIdle(); c.marker.parked = true; }     // nobody to drive it, or a game loaded during an ice storm: already parked
  c.resumeConversion();
}
/* Number and age of a vehicle from a saved game. Older saves have no ages: count those vehicles as a few days old. */
const UNKNOWN_AGE_DAYS = 5;
function restoreAge(c, saved) {
  if (!saved) return;
  if (Number.isFinite(saved.number)) c.number = saved.number;
  c.born = Number.isFinite(saved.born) ? saved.born : day.elapsed - UNKNOWN_AGE_DAYS * 24;
  if (saved.done > 0) c.done = +saved.done;
  if (saved.earned > 0) c.earned = +saved.earned;
}
/* The house a taxi goes home to: the saved one, or one of its own close to the garage */
const TAXI_HOME_MILES = 0.75;
function taxiHouse(garage, id) {
  let house = Homes.get(id);
  for (let i = 0; i < 40 && !house; i++) {
    const { home } = Homes.randomNear(garage, TAXI_HOME_MILES);
    if (i === 39 || (HOUSE_NUMBERS[home.id] && !cars.some(c => c.house.id === home.id))) house = home;
  }
  const kerb = { x: house.x + Math.sin(house.heading) * 18.5, y: house.y + Math.cos(house.heading) * 18.5 };
  return { ...house, stop: Roads.snap(kerb, true) };
}
const landingSpots = () => bases.length * DRONES_PER_BASE;
const dronesAt = base => drones.filter(d => d.home === base);
/* The base with the fewest drones, or null when all are full */
function roomiestBase() {
  const base = bases.reduce((a, b) => dronesAt(b).length < dronesAt(a).length ? b : a);
  return dronesAt(base).length < DRONES_PER_BASE ? base : null;
}
/* Games from before the limit can have crowded bases: move the extra drones to any with room */
function spreadDrones() {
  for (const base of bases) for (const d of dronesAt(base).slice(DRONES_PER_BASE)) {
    const to = roomiestBase();
    if (!to) return;
    d.moveTo(to);
  }
}
/* Lowest version first, then oldest, which is the order they are sold in */
function sortDrones() { drones.sort((a, b) => a.planned - b.planned || a.born - b.born); }
const dronePrice = version => COST.drone * (2 ** version - 1);      // new: the same as a v1 with the upgrades
const upgradeCost = version => COST.drone * 2 ** version;           // from this version to the next
/* From a saved game */
function upgradesOf(info) {
  const version = Math.min(DRONE_VERSIONS, Math.max(1, info.version | 0)), due = Math.min(DRONE_VERSIONS - version, Math.max(0, info.due | 0));
  return { version, due, upgradeLeft: due ? +info.upgradeLeft || 0 : 0 };
}
/* A drone has its next version. Say so once, when the last one is done. */
let upgradesDone = 0;
function upgraded(drone) {
  if (!drone.due) upgradesDone++;
  stats.drawn = 0;
  if (!drones.some(d => d.due)) {
    news.add(upgradesDone > 1 ? `🚁 All ${upgradesDone} drone upgrades are done.` : `🚁 ${droneName(drone.number)} is now v${drone.version}.`, drone.marker);
    upgradesDone = 0;
  }
  save();
}
/* Send these drones to be upgraded by one version, as far as the money goes */
function upgradeDrones(list) {
  const done = {};
  for (const d of list) {
    if (!drones.includes(d) || d.planned >= DRONE_VERSIONS || cash < upgradeCost(d.planned)) continue;
    cash -= upgradeCost(d.planned);
    d.orderUpgrade();
    done[d.planned] = (done[d.planned] || 0) + 1;
  }
  setText("upgrades-done", Object.entries(done).map(([v, n]) => `✓ ${n} drone${n === 1 ? "" : "s"} going in for v${v}`).join(", "));
  sortDrones();
  stats.drawn = 0;
  save();
}
let buyVersion = 1;                   // picked next to the button
/* Plainest first, then oldest, which is the order they are sold in */
function sortCars() { cars.sort((a, b) => a.tier - b.tier || a.born - b.born); }
/* Turn these taxis into the next kind up, as far as the money goes. They go to a shop for it: see Car.goConvert */
function upgradeTaxis(list) {
  const done = {};
  for (const c of list) {
    const next = TAXI_TIERS[c.planned + 1];
    if (!cars.includes(c) || !next || cash < next.cost) continue;
    cash -= next.cost;
    c.planned++;
    done[next.name] = (done[next.name] || 0) + 1;
  }
  setText("upgrades-done", Object.entries(done).map(([name, n]) => `✓ ${n} taxi${n === 1 ? "" : "s"} going in to be made ${name}`).join(", "));
  sortCars();
  stats.drawn = 0;
  save();
}
/* What it costs to make a taxi drive itself: from gas, that includes making it electric */
const autoPrice = c => TAXI_TIERS.slice(c.planned + 1).reduce((sum, t) => sum + t.cost, 0);
/* All the way to self-driving, for taxis without a driver. None that there isn't enough money for. */
function makeSelfDriving(list) {
  for (const c of list) {
    const price = autoPrice(c);
    if (!cars.includes(c) || c.planned === 2 || cash < price) continue;
    cash -= price;
    c.planned = 2;
  }
  sortCars();
  stats.drawn = 0;
  save();
}
function buyDrone() {
  const price = dronePrice(buyVersion);
  if (cash < price && drones.length < landingSpots()) return;
  spreadDrones();
  const base = drones.length < landingSpots() && roomiestBase();     // never more drones than can all land at once
  if (!base) {
    if (cash >= COST.base) startPlacing("base", `📍 Your bases are full (${DRONES_PER_BASE} drones each). Click on the map to place a new one for $${COST.base}!`);
    else setText("controls-text", `⚡ Your bases are full (${DRONES_PER_BASE} drones each). A new base costs $${COST.base}.`);
    return;
  }
  if (cash < price) return;
  cash -= price;
  drones.push(new Drone(base, { version: buyVersion }));
  sortDrones();
  stats.drawn = 0;
  save();
}
/* Sell these taxis or drones out of `list`. Any orders they had go back in the queue. */
function sell(list, chosen) {
  for (const c of chosen) {
    const i = list.indexOf(c);
    if (i < 0) continue;                                     // gone since it was chosen
    list.splice(i, 1);
    if (c.hasOrder) c.returnOrder();
    map.removeMarker(c.targetMarker);
    map.removeMarker(c.marker);
    map.removeMarker(c.police);
    cash += c.resale;
  }
  stats.drawn = 0;
  save();
}
const takenNames = () => [...cars.map(c => c.driver), ...bench.map(b => b.name)];
function sellTaxis(taxis, keepDrivers) {
  bench.push(...keepDrivers.filter(c => cars.includes(c)).map(c => ({ ...c.driverInfo, house: c.house.id })));
  sell(cars, taxis);
}
/* Drivers who quit, and those waiting taking the taxis that need somebody */
const turnover = {
  update(dt) {
    for (const c of cars) {
      if (c.auto || c.planned === 2) continue;            // needs no driver, or soon won't
      if (c.needsDriver) {
        const next = bench.shift();
        if (next) {
          c.seat(next);
          news.add(`🚖 ${c.driver} is back at work in Taxi ${c.number}.`, c.marker);
          save();
        } else if (c.leaving && c.state === "IDLE" && c.marker.parked) c.vacate();
      } else if (Math.random() < dt / day.seconds / DRIVER_STAYS_DAYS) c.quit();
    }
  },
  need: () => cars.filter(c => c.planned < 2 && c.needsDriver),
  hireAll() { for (const c of this.need()) c.fireDriver(); },
  draw() {
    const n = this.need().length;
    $("btn-driver").hidden = !n;
    setText("btn-driver", `🧑‍✈️ ${n} need${n === 1 ? "s" : ""} a driver`);
  }
};
function stopPlacing() { carFor = null; if (placing) { placing = null; setText("controls-text", HINT); } }
/* A garage by itself. One also comes free with a taxi that has no room in the others: see buyCar */
function buyGarage() {
  if (placing === "garage") { stopPlacing(); return; }
  if (cash < COST.garage) return;
  startPlacing("garage", `🏬 Click ANYWHERE on the map to place a new Garage ($${COST.garage})! Yours are yellow, the best spots are pink. Esc to cancel.`);
  garageOnly = true;
}
function buyBase() {
  if (placing === "base") { stopPlacing(); return; }          // a second click on the button
  if (cash < COST.base || drones.length < DRONES_FOR_BASE) return;
  startPlacing("base", "📍 Click ANYWHERE on the map to place a new Drone Base! Yours are purple, the best spots are pink. Esc to cancel.");
}
/* While choosing a spot, dim the map and point out what is already there of the same kind. The player's own get a pulsing ring and a
   label, and show at the edge of the screen when out of view. Other people's restaurants or gas stations are plain orange. */
const PLACE_LOOKS = {                 // fill, ring, glow, label background
  spot: ["#db2777", "#ec4899", "251,207,232", "#9d174d"],
  restaurant: ["#16a34a", "#22c55e", "134,239,172", "#166534"], station: ["#0284c7", "#38bdf8", "186,230,253", "#075985"], wash: ["#0891b2", "#22d3ee", "165,243,252", "#155e75"],
  base: ["#9333ea", "#a855f7", "216,180,254", "#7e22ce"], garage: ["#ca8a04", "#eab308", "253,230,138", "#854d0e"], business: ["#16a34a", "#22c55e", "134,239,172", "#166534"]
};
function placedAlready() {
  const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const own = {
    restaurant: () => businesses.list.filter(b => b.kind === "restaurant").map(b => [b, b.name, "restaurant"]),
    station: () => businesses.list.filter(b => b.kind === "station").map(b => [b, b.name, "station"]),
    wash: () => businesses.list.filter(b => b.kind === "wash").map(b => [b, b.name, "wash"]),
    garage: () => garages.map(b => [b, (b.name ? `${b.name}: ` : "") + count(cars.filter(c => c.home === b).length, "taxi"), "garage"]),
    base: () => bases.map(b => [b, (b.name ? `${b.name}: ` : "") + count(drones.filter(d => d.home === b).length, "drone"), "base"])
  };
  if (!placing) return {
    own: owners.mine ? Object.keys(own).filter(kind => !hiddenKinds.has(kind)).flatMap(kind => own[kind]()) : [],
    others: owners.theirs ? Object.keys(TRADES).filter(kind => !hiddenKinds.has(kind)).flatMap(rivals) : []
  };
  const suggested = spots.list.map((s, i) => [s, s.text, "spot", i + 1]);
  if (placing !== "business") return { own: [...suggested, ...own[placing]()], others: [] };
  const list = TRADES[businesses.choice.kind].list();
  return { own: [...suggested, ...list.filter(b => b.owned).map(b => [b, b.name, "business"])], others: list.filter(b => !b.owned) };
}
const PLACE_ICONS = { base: "H", garage: "G", business: "★", restaurant: "🍴", station: "⛽", wash: "🧽" };
/* Whose businesses the key shows: the player's, their competitors' or both. Remembered between games. */
const owners = { mine: true, theirs: false, ...(() => { try { return JSON.parse(localStorage.getItem("food_run_key_owners")); } catch { return null; } })() };
const rivals = kind => TRADES[kind].list().filter(b => !b.owned);
const hiddenKinds = new Set();        // switched off by clicking them in the key
let showingOwned = false;             // the 🏪 button: what the player owns, coloured by type, and what competitors own, in orange
function showOwned(on) {
  showingOwned = on;
  $("btn-owned").setAttribute("aria-pressed", String(on));
  $("btn-owned").title = $("btn-owned").ariaLabel = on ? "Hide businesses" : "Show businesses";
  if (!placing) setText("controls-text", on ? "🏪 Click a business to see its card. Esc or the 🏪 button to go back to driving." : HINT);
  drawOwnedKey();
}
function drawOwnedKey() {
  $("owned-key").hidden = !showingOwned || !!placing;
  if ($("owned-key").hidden) return;
  const kinds = kind => businesses.list.filter(b => b.kind === kind).length;
  const mine = { restaurant: kinds("restaurant"), station: kinds("station"), wash: kinds("wash"), garage: garages.length, base: bases.length };
  for (const kind in mine) setText(`key-${kind}`, owners.mine ? commas(mine[kind]) : "");
  for (const kind in TRADES) setText(`key-their-${kind}`, owners.theirs ? commas(rivals(kind).length) : "");
  for (const b of $("owned-key").querySelectorAll("[data-owner]")) b.setAttribute("aria-pressed", String(owners[b.dataset.owner]));
  for (const kind of ["garage", "base"]) $("owned-key").querySelector(`[data-kind=${kind}]`).hidden = !owners.mine;      // competitors have none
}
/* While the key is up, only the businesses it points out can be hovered over or clicked. `keyMarks`: where they were last drawn. */
let keyMarks = [];
const keyOpen = () => showingOwned && !placing;
function businessAt(x, y) {
  let hit = null, best = Infinity;
  for (const m of keyMarks) {                                // the player's come first, so they win a tie
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= m.r + 4 && d < best) { best = d; hit = m.place; }
  }
  return hit;
}
function highlightPlaced() {
  $("map").style.cursor = placing ? "crosshair" : keyOpen() && map.mouse && businessAt(map.mouse.x, map.mouse.y) ? "pointer" : "";
  drawOwnedKey();
  keyMarks = [];
  if (!placing && !showingOwned) return;
  const g = map.ctx, pulse = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.5 : (Math.sin(performance.now() / 300) + 1) / 2;
  const { own, others } = placedAlready(), labels = [];
  const lot = 26 * map.scale, circle = (x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); };
  const marks = own.map(([b, text, kind, letter = PLACE_ICONS[kind]]) => {
    const s = map.toScreen(b), x = Math.min(map.w - 24, Math.max(24, s.x)), y = Math.min(map.h - 24, Math.max(24, s.y));
    const away = Math.hypot(s.x - x, s.y - y) > lot;
    return { place: b, text, kind, x: away ? x : s.x, y: away ? y : s.y, away, r: away ? 13 : kind === "spot" ? 18 : Math.max(18, lot), icon: away || lot < 18 || kind === "spot", letter };
  });
  spots.edge = marks.filter(m => m.away && m.kind === "spot");
  const small = lot < 12, dots = others.map(b => ({ ...map.toScreen(b), place: b, kind: businessKind(b) })).filter(s => s.x > -lot && s.y > -lot && s.x < map.w + lot && s.y < map.h + lot);
  g.save();
  g.beginPath(); g.rect(0, 0, map.w, map.h);
  g.fillStyle = `rgba(15,23,42,${placing ? 0.4 : 0.3})`; g.fill();
  g.beginPath();
  const dot = placing ? 5 : 10;
  if (keyOpen()) keyMarks = [...marks, ...dots.map(s => ({ place: s.place, x: s.x, y: s.y, r: small ? dot : lot }))];
  for (const s of dots) circle(s.x, s.y, small ? dot : lot);
  if (small) { g.fillStyle = "#f97316"; g.fill(); }
  g.strokeStyle = small ? "#fff" : "#fb923c"; g.lineWidth = small ? 1.5 : 4; g.stroke();
  g.textAlign = "center"; g.textBaseline = "middle";
  if (small && !placing) {
    g.font = "bold 11px Arial, sans-serif"; g.fillStyle = "#fff";
    for (const s of dots) g.fillText(PLACE_ICONS[s.kind], s.x, s.y + 1);
  }
  for (const { text, kind, x, y, away, r, icon, letter } of [...marks].reverse()) {       // the best suggestion last, so it is on top
    const [fill, ring, glow, dark] = PLACE_LOOKS[kind];
    g.beginPath(); g.arc(x, y, r + 5 + 7 * pulse, 0, 7);
    g.strokeStyle = `rgba(${glow},${0.9 - 0.6 * pulse})`; g.lineWidth = 5; g.stroke();
    g.beginPath(); g.arc(x, y, r, 0, 7);
    if (icon) { g.fillStyle = fill; g.fill(); }
    g.strokeStyle = icon ? "#fff" : ring; g.lineWidth = icon ? 2.5 : 5; g.stroke();
    if (icon) { g.font = `bold ${Math.round(r * 1.1)}px Arial, sans-serif`; g.fillStyle = "#fff"; g.fillText(letter, x, y + 1); }
    if (!away) labels.push([text, x, y + r + 16, dark]);
  }
  const drawn = [];
  for (const [text, x, top, dark] of labels.reverse()) {
    g.font = "bold 13px Arial, sans-serif";
    const w = g.measureText(text).width + 14;
    if (drawn.some(d => Math.abs(d.x - x) < (d.w + w) / 2 && Math.abs(d.top - top) < 22)) continue;      // no room: zoom in to read it
    drawn.push({ x, w, top });
    g.fillStyle = dark; g.beginPath(); g.roundRect(x - w / 2, top, w, 21, 10); g.fill();
    g.fillStyle = "#fff"; g.fillText(text, x, top + 11);
  }
  g.restore();
}
function placeAt(pos) {
  const away = spots.atEdge(map.toScreen(pos));
  if (away) { following = false; map.setCenter(away); return; }         // go and see it first
  pos = spots.clicked(pos);
  if (inWater(pos)) { setText("controls-text", "🌊 That's in the water. Pick a spot on land."); return; }
  if (placing === "business") { businesses.placeAt(pos); return; }
  if (placing === "garage" && onIsland(pos)) { setText("controls-text", `🏝️ Cars can't get to ${ISLAND.name}. Pick a spot on the mainland.`); return; }
  const kind = placing;
  placing = null;
  setText("controls-text", HINT);
  // Cash can drop (refuel, recharge) between pressing the button and clicking the map.
  if (cash < (kind === "base" ? COST.base : garageOnly ? COST.garage : Car.priceOf(tierToBuy()))) {
    setText("controls-text", "💸 Not enough cash for that any more.");
    return;
  }
  if (kind === "base") { cash -= COST.base; addBase(pos); spreadDrones(); save(); }
  else if (garageOnly) { cash -= COST.garage; addGarage(pos); stats.drawn = 0; save(); }
  else { addGarage(pos); buyCar(); }
}

/* A drive to a place. If the place is off the road (it has a `stop` on the road),
   the car turns in from there; if the car itself is off the road, it pulls out first. */
function planDrive(from, to, closed) {
  const route = Roads.route(from, to.stop || to, closed);
  if (!route) return null;
  if (dist(from, route.pts[0]) > 1) { route.pts.unshift({ x: from.x, y: from.y }); route.segs.unshift(route.segs[0]); }
  if (to.stop) { route.pts.push(to); route.segs.push(route.segs.at(-1)); }
  route.stops = Lights.stopsOn(route.pts);
  return route;
}

/* Turn a car smoothly towards the way its route is heading. */
function steer(marker, walker, dt) {
  if (walker.heading === undefined) return;
  const gap = walker.heading - marker.heading;
  marker.heading += Math.atan2(Math.sin(gap), Math.cos(gap)) * Math.min(1, dt * 14);
}

// --- Player ---
function drivePlayerTo(pos) {
  if (player.service > 0 || player.pause > 0) return;
  if (goal.state === "REFUEL" && dist(pos, goal.pos) < 45) pos = goal.pos;   // clicked the station
  const fixing = pos === goal.pos ? null : jobs.baseToFixAt(pos);
  if (fixing) pos = fixing.stop;                             // clicked a drone base that is down
  const route = planDrive(player.pos, pos);
  if (!route) { setStatus("No road path found!", "error"); return; }
  jobs.going = fixing;
  promisePlayer();
  goal.told = false;
  player.walker = new Walker(route);
  map.removeMarker(player.pin);
  player.pin = map.addMarker({ pos, emoji: "🎯", size: 28, z: 2, fixed: true, info: pinInfo });
  following = true;
  setStatus(jobs.drivingText(), "driving");
}

const HOME_ZOOM = [8, 90];               // smallest and largest, in pixels, of the homes the fleet delivers to: zoomed out, no bigger than the vehicles
function addHomeMarker(home, glow, size, zoomRange, z, info) {
  if (home.at) return map.addMarker({ pos: { x: home.x, y: home.y }, emoji: "🙋", color: "#fff", ring: glow, size: size * 0.7, zoomRange: [Math.max(8, zoomRange[0] * 0.6), zoomRange[1] * 0.6], z, info });      // in a crowd
  return map.addMarker({ pos: { x: home.x, y: home.y }, heading: home.heading, home, glow, paint: paintGoalHome, size, zoomRange, z, info });
}

function addStationMarker({ x, y, heading, reach, owned }, extra) {
  return map.addMarker({ pos: { x, y }, heading, reach, owned, paint: paintStation, size: STATION_MARKER_SIZE * START_SCALE, zoomRange: [0, Infinity], z: 0, ...extra });
}

function setGoal(state, emoji, text, extra = {}) {
  map.removeMarker(goal.marker);
  goal.state = state;
  player.marker.cargo = state === "DELIVERY";
  if (state === "DELIVERY") {
    const { home, stop } = goal.dest;
    goal.pos = stop;                        // the kerb outside the customer's home
    goal.marker = addHomeMarker(home, "#f59e0b", 52, [20, 110], 3, () => homeInfo(home, stop, goal.dish, null));
  } else if (state === "REFUEL") {
    goal.pos = Stations.nearestPump(player.pos);
    goal.marker = addStationMarker(goal.pos.station, { glow: "#f59e0b", z: 2 });
  } else {
    const place = goal.place;
    goal.pos = place.stop;                  // the road outside the restaurant
    goal.marker = map.addMarker({ pos: { x: place.x, y: place.y }, emoji, size: 40, z: 3, ...extra });
  }
  goal.marker.onClick = () => drivePlayerTo(goal.pos);
  setText("target", text);
}
function spawnFood() {
  // Help with the queue if an order is waiting nearby; otherwise one comes in just for the player.
  const far = settings.player.range * 1609.34;
  const order = orders.takeNearest(player.pos, o => !o.to && dist(o.place, player.pos) <= far && dist(o.place.stop, player.pos) > 150)
    || newOrder(Restaurants.randomNear(player.pos, settings.player.range));
  const { emoji, name } = goal.dish = order.dish;
  goal.wait = order.wait;
  goal.place = order.place;
  goal.dest = order.dest || Homes.randomNear(order.place, settings.player.range);
  goal.wait.held = !goal.wait.taken;
  goal.wait.heldSince = clock;
  setGoal("PICKUP", emoji, `Pick up ${emoji} ${name}${order.place.name ? ` from ${order.place.name}` : ""}`, { size: 28, zoomRange: [18, 56] });
}
/* The player's customer cancels if the food isn't picked up in time, whether or not they have set off */
function checkPickup() {
  if (goal.state !== "PICKUP" || cancelsIn(goal.wait) > 0) return;
  const { dish, place, marker } = goal, spot = map.buildings.find(b => b.info && dist(b.pos, place) < 2);
  if (tooltip.pinned === marker) tooltip.unpin();
  player.walker = null;
  map.removeMarker(player.pin);
  orderLog.settle(goal.wait, "missed");
  if (!goal.told) news.add(`❌ Your order was cancelled: the ${dish.name.toLowerCase()}${place.name ? ` from ${place.name}` : ""} wasn't picked up in time.`, spot);
  goal.told = true;                                         // once is enough until they drive again
  setStatus("Order cancelled", "error");
  spawnFood();
}
function spawnDelivery() {
  setGoal("DELIVERY", null, `Deliver ${goal.dish.emoji} ${goal.dish.name} 🏠`);
}
function spawnGasStation() {
  setGoal("REFUEL", null, `Drive to Gas Station ⛽ (${Stations.nearestPump(player.pos).station.owned ? "yours, free" : `$${ENERGY.gas * (settings.player.runs - Math.max(0, player.fuel))}`})`);
  drivePlayerTo(goal.pos);
}

function finishDropOff() {
  const base = Math.round(randInt(10, 40) * starPay(goal.place) * crowds.feeds(goal.dest)), pay = payFor(base, goal.wait), extra = pay - base;
  earn(pay);
  orderLog.settle(goal.wait, "filled");
  crowds.served(goal.dest, pay);
  businesses.sold(goal.place);
  deliveries++;
  player.fuel--;
  save();
  setStatus(`Delivered! $${pay}${extra > 0 ? ` (with $${extra} tip)` : extra < 0 ? ` ($${-extra} knocked off)` : ""}`, "idle");
  if (player.fuel <= 0) spawnGasStation(); else spawnFood();
}

function updatePlayer(dt) {
  if (player.pause > 0) {
    player.pause -= dt;
    if (player.pause <= 0) finishDropOff();
    return;
  }
  if (player.service > 0) {
    player.service -= dt;
    if (player.service <= 0) {
      player.fuel = settings.player.runs;
      Object.assign(player.marker, { opacity: 1, servicing: false });
      setStatus("Refueled!", "idle");
      save();
      spawnFood();
    } else {
      setStatus(`Refueling (${Math.ceil(player.service)}s)...`, "refuel");
    }
    return;
  }
  if (player.walker) {
    const step = PLAYER_MPS * settings.player.speed * roadFactor() * dt, held = player.room < step && queues.heldAtRed(player.walker);
    player.pos = player.marker.pos = player.walker.drive(held ? player.room : step);
    if (held) player.walker.atRed = true;
    steer(player.marker, player.walker, dt);
    player.marker.braking = player.walker.atRed;
    if (player.walker.atRed) setStatus("Waiting at a red light", "refuel");
    else setStatus(jobs.drivingText(), "driving");
    if (following) map.setCenter(player.pos);
    if (player.walker.finished) {
      player.walker = null;
      map.removeMarker(player.pin);
      setStatus("Arrived!", "idle");
    }
  }
  if (dist(player.pos, goal.pos) > (goal.state === "REFUEL" ? 2 : REACH_METERS)) { checkPickup(); return; }
  // If this trip ends at the goal, pull right up to it first.
  if (player.walker && dist(player.walker.route.pts.at(-1), goal.pos) < 1) return;

  if (goal.state === "PICKUP") {
    promisePlayer();                                        // in case it was close enough without driving
    spawnDelivery();
  } else if (goal.state === "DELIVERY") {
    player.walker = null;
    map.removeMarker(player.pin);
    player.pause = DROP_OFF_SECONDS;
    setStatus("Dropping off food...", "driving");
  } else {
    player.walker = null;
    map.removeMarker(player.pin);
    stats.used.gas += GALLONS * (settings.player.runs - Math.max(0, player.fuel));
    if (!goal.pos.station.owned) payExpense(ENERGY.gas * (settings.player.runs - Math.max(0, player.fuel)));
    player.fillTime = goal.pos.station.owned ? attendants.timeAt(goal.pos.station) : 1;
    player.service = SERVICE_SECONDS * player.fillTime;
    Object.assign(player.marker, { opacity: 0.7, servicing: true });
  }
}

// --- Fleet: cars follow roads, drones fly straight ---
class Courier {
  constructor(home, pos, look, rules, energyPrice, extra) {
    Object.assign(this, extra);
    this.home = home; this.look = look; this.rules = rules;
    this.runs = Number.isFinite(this.fuel) ? Math.min(rules.runs, Math.max(0, this.fuel)) : this.fullAt;       // left in the tank or battery; fuel: from a saved game
    firmware.current(this);                 // a new one has the latest
    this.energyPrice = energyPrice;         // per delivery's worth
    this.service = 0;
    this.pause = 0;
    this.v = 0;                             // its speed right now, metres a second
    this.slowing = false;
    this.number = Math.max(0, ...(this instanceof Drone ? drones : cars).map(c => c.number)) + 1;     // stays the same if others are lost
    this.born = day.elapsed;                // when it was bought, in hours on the game clock
    this.crashIn = null;                    // seconds until this one crashes, if it is going to
    this.wear = 0;                          // seconds on the job since the last repair
    this.done = this.earned = 0;            // since it was bought
    this.dish = MENU[0];
    this.bag = [];                          // orders on board besides the one it is busy with: at most one
    this.bagMarker = null;
    this.targetMarker = null;
    this.topUp = 0;
    this.spot = this.parkingSpot();
    this.marker = map.addMarker({ pos, size: 36, z: 4, ...look.normal, info: () => courierInfo(this) });
    this.pos = pos;
    this.nextPickup();
  }
  /* Take on an order: the one given, or the closest one waiting. With none, go home. */
  nextPickup(order) {
    if (this.wear >= this.rules.repair * 3600) {
      if (order) orders.add(order);
      this.goForRepair();
      return;
    }
    order = order || crowds.takeFor(this) || orders.takeNearest(this.pos, o => orders.inRange(o, this) && this.hasFuelFor(o));
    if (!order) {
      if (this.wantsEarlyRepair) this.goForRepair(); else this.goIdle();
      return;
    }
    this.unpark();
    this.fetch(order);
  }
  // --- Fuel and charge: keep going until what is left is only enough to get to the gas station, or back to the base ---
  get metresPerRun() { return RUN_MILES[this instanceof Drone ? "drone" : "car"](this.rules.range) * 1609.34 / this.drain; }
  get drain() { return 1; }
  /* Where filling up stops, in deliveries */
  get fullAt() { return this.rules.runs * ((this instanceof Drone || this.electric) && !this.fullCharge ? CHARGE_LIMIT : 1); }
  burn(metres) { this.runs = Math.max(0, this.runs - metres / this.metresPerRun); }
  /* Enough to go to all of these places, and then to fill up? A full tank has to do for anything. `more`: metres besides. */
  fuelFor(places, more = 0) {
    if (this.runs >= (more ? this.rules.runs : this.fullAt) * 0.95) return true;
    let from = this.pos, metres = more / TYPICAL_DETOUR;
    for (const p of places) { metres += dist(from, p); from = p; }
    metres = (metres + this.toFuel(from)) * (this.look.toDoor ? 1 : TYPICAL_DETOUR);
    return this.runs - this.rules.runs * FUEL_RESERVE >= metres / this.metresPerRun;
  }
  /* For an order, or for a passenger */
  hasFuelFor(job) {
    if (job.stop) return this.fuelFor([job.stop, job.to.stop], 2 * job.to.off);      // off the map and back
    if (this.runs >= this.fullAt * 0.95) return true;
    if (!this.fuelFor([job.place])) return false;
    const to = job.to || (job.dest = job.dest || Homes.randomNear(this.home, this.rules.range));
    return this.fuelFor([job.place, to.home]);
  }
  buyFuel(missing) {
    const power = this.electric ? this.takeCharge() : null, full = power ? power.price : this.payForFuel(missing);
    const sunny = solar.use(this, power ? power.kwh : this instanceof Drone ? KWH * missing : 0), exact = full * (1 - sunny);
    const price = this instanceof Car && businesses.ownStationAt(this.pos) ? 0 : Math.floor(exact + 1e-6);
    if (sunny && this instanceof Drone) { this.cents += exact - price; (this.pad || this.home).solar.earn(full - exact); }
    payExpense(price);
    stats.add(this, "energy", price);
    if (power) stats.used.kwh += power.kwh; else stats.fill(this, missing);
  }
  goForRepair() {
    if (this.fuelFor([Shops.nearest(this.pos)])) { this.goToShop(); return; }
    this.unpark();
    this.goHome();
  }
  /* Pay for what is missing. Cents are carried over to the next time. */
  payForFuel(missing) {
    const owed = this.energyPrice * missing + (this.cents || 0), price = Math.floor(owed + 1e-6);
    this.cents = owed - price;
    return price;
  }
  /* `via`: the home where it drops off another order on the way from the restaurant */
  fetch(order, via) {
    map.removeMarker(this.targetMarker);
    this.state = "PICKUP";
    const { place } = order, pos = { x: place.x, y: place.y };
    this.place = place;
    this.to = order.to || null;             // set for island orders
    this.dest = order.to || order.dest || Homes.randomNear(this.home, this.rules.range);
    this.dish = order.dish;
    this.wait = order.wait;
    this.targetMarker = map.addMarker({ pos, emoji: this.dish.emoji, ...(this.dish.fee ? PACKAGE_BADGE : this.to ? ISLAND_BADGE : crowds.isFor(order) ? CROWD_BADGE : {}), size: 20, zoomRange: [11, 40], z: 2 });
    this.travelTo(this.look.toDoor ? pos : place.stop);
    if (this.wait.taken) return;
    const door = d => this.look.toDoor ? d.home : d.stop, from = this.look.toDoor ? pos : place.stop, drop = this.look.dropOffSeconds || 0;
    const trip = via ? this.secondsBetween(from, door(via)) + drop + this.secondsBetween(door(via), door(this.dest)) : this.secondsBetween(from, door(this.dest));
    promise(this.wait, this.travelSeconds + (this.look.pickupSeconds || 0), trip + drop);
  }

  // --- Two orders in one trip: pick up both, then deliver them one after the other ---
  get canTakeTwo() { return false; }
  /* Another order that is worth getting before delivering the one just loaded, and which of the two to deliver first */
  findSecond() {
    if (!this.canTakeTwo || this.bag.length || this.dish.fee) return null;
    const longer = this.look.toDoor ? 1 : TYPICAL_DETOUR, speed = this.fullSpeed, leg = (a, b) => tripSeconds(dist(a, b) * longer, speed);
    const load = this.look.pickupSeconds || 0, drop = this.look.dropOffSeconds || 0, first = this.dest.home;
    const latest = expected(this.wait) * SECOND_ORDER.late - waited(this.wait);
    const near = orders.waiting.filter(o => orders.inRange(o, this)).sort((a, b) => dist(a.place, this.pos) - dist(b.place, this.pos)).slice(0, SECOND_ORDER.tries);
    let best = null;
    for (const order of near) {
      const second = (order.to || (order.dest = order.dest || Homes.randomNear(this.home, this.rules.range))).home, there = leg(this.pos, order.place) + load;
      const apart = leg(this.pos, first) + drop + leg(first, order.place) + load + leg(order.place, second);
      for (const firstFirst of [true, false]) {
        const [a, b] = firstFirst ? [first, second] : [second, first], both = there + leg(order.place, a) + drop + leg(a, b);
        if ((firstFirst ? there + leg(order.place, first) : both) > latest || both > apart * (1 - SECOND_ORDER.saves)) continue;
        if ((!best || apart - both > best.saved) && this.fuelFor([order.place, a, b, a])) best = { order, firstFirst, saved: apart - both };
      }
    }
    return best;
  }
  /* The food is on board: get a second order, or go and deliver */
  loaded() {
    if (this.bag.length) {
      if (this.firstFirst) this.swapOrders();
    } else {
      const second = this.findSecond();
      if (second) {
        this.firstFirst = second.firstFirst;
        this.putAway();
        this.fetch(orders.remove(second.order), this.firstFirst ? this.bag[0].dest : null);
        return;
      }
    }
    this.nextDelivery();
  }
  /* Put the order it is busy with away for later, or take the other one out again */
  putAway() {
    const { place, to, dest, dish, wait } = this, order = { place, to, dest, dish, wait };
    this.bag.push(order);
    map.removeMarker(this.bagMarker);
    this.bagMarker = addHomeMarker(dest.home, this.look.glow, 34, HOME_ZOOM, 2, () => homeInfo(dest.home, dest.stop, dish, this, order));
  }
  takeOut() {
    Object.assign(this, this.bag.shift());
    if (this.bag.length) return;
    map.removeMarker(this.bagMarker);
    this.bagMarker = null;
  }
  swapOrders() { const other = this.bag.shift(); this.putAway(); Object.assign(this, other); }
  deliverRest() { this.takeOut(); this.nextDelivery(); }
  /* Leave the order it was on its way to get for someone else. True if it has another on board to deliver. */
  dropPickup() {
    this.giveBack();
    if (!this.bag.length) return false;
    this.pause = 0;
    this.deliverRest();
    return true;
  }
  nextDelivery(order = this.dest) {
    map.removeMarker(this.targetMarker);
    this.state = "DELIVERY";
    this.order = order;
    const { home, stop } = order;
    this.targetMarker = order.name ? map.addMarker({ pos: { x: home.x, y: home.y }, emoji: order.emoji, ...PACKAGE_BADGE, size: 24, zoomRange: [16, 46], z: 2, info: () => packages.siteInfo(this, order) })
      : addHomeMarker(home, this.look.glow, 34, HOME_ZOOM, 2, () => homeInfo(home, stop, this.dish, this));
    this.travelTo(this.look.toDoor ? { x: home.x, y: home.y } : stop);   // drones land at the house
  }
  goHome() {
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.state = "HOME";
    if (this.look.returning) Object.assign(this.marker, this.look.returning);
    this.travelTo(this.servicePlace());
  }
  servicePlace() { return this.spot; }
  /* How long the trip it is starting will take, in today's weather */
  get travelSeconds() { return tripSeconds(metresLeft(this.walker), this.fullSpeed, this.v) + lightSeconds(this.walker.route) + restartSeconds((this.walker.route.stops || []).length); }
  get fullSpeed() { return this.mps * this.rules.speed * this.weatherFactor; }
  /* Go along the route: speeding up from a standstill, and slowing down for its end, a red light, or a point `room` metres ahead */
  move(dt, room = this.room === undefined ? Infinity : this.room) {
    const w = this.walker, full = this.fullSpeed, a = full / RAMP_SECONDS, before = this.v;
    const left = Math.max(0, Math.min(metresLeft(w), room, w.toRed(full * (RAMP_SECONDS + dt))));
    let gone = 0;
    for (let t = dt; t > 1e-9 && gone < left; t -= 0.02) {   // small steps, so that a high game speed changes nothing
      const h = Math.min(t, 0.02);
      this.v = Math.min(this.v + a * h, full, Math.max(full * 0.04, Math.sqrt(2 * a * (left - gone))));
      gone = Math.min(left, gone + this.v * h);
    }
    this.pos = this.marker.pos = w.drive(gone < left || left === room ? gone : left + 0.01);      // just past the mark, so it counts as there
    if (gone >= left) this.v = 0;
    if (left === room && !this.v && this.room !== undefined && queues.heldAtRed(w)) w.atRed = true;       // in line behind others
    this.slowing = this.v < before;
  }

  // --- No orders: go home or to the base, or get a repair that is nearly due out of the way at night ---
  get wantsEarlyRepair() {
    return !this.updating && day.earlyRepairs && this.wear >= NEARLY_DUE * this.rules.repair * 3600 && cash >= REPAIR_COST[1];
  }
  get available() { return this.service <= 0 && !firmware.holds(this) && (this.state === "IDLE" || (this.state === "HOME" && this.runs > 0)); }
  unpark() { Object.assign(this.marker, { parked: false, opacity: 1 }); }
  goIdle() {
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.state = "IDLE";
    this.travelTo(this.spot);
  }
  idle(dt) {
    if (this.wantsEarlyRepair) { this.goForRepair(); return; }
    if (this.marker.parked) return;
    this.wear += dt;
    this.move(dt);
    if (this.walker.finished) this.marker.parked = true;
  }

  // --- Repairs: into the nearest shop, out again once fixed and paid for ---
  goToShop() {
    this.unpark();
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.state = "TO_SHOP";
    this.shop = Shops.nearest(this.pos);
    this.travelTo(this.look.toDoor ? { x: this.shop.x, y: this.shop.y } : Shops.door(this.shop));
  }
  /* Give a customer whose food never arrived a new order at the same restaurant. They keep waiting. */
  returnOrder() {
    this.giveBack();
    while (this.bag.length) { this.takeOut(); this.giveBack(false); }
  }
  giveBack(fetching = this.state === "PICKUP") {
    if (fetching) Object.assign(this.wait, { taken: false, since: this.wait.placed });      // nothing lost: the next driver makes a new promise
    orders.add({ place: this.place, dish: this.dish, wait: this.wait, to: this.to, dest: this.dest });
  }
  get hasOrder() { return this.state === "PICKUP" || this.state === "DELIVERY" || !!this.undelivered; }
  enterShop() {
    this.state = "REPAIR";
    this.marker.towed = false;
    this.repairLeft = between(REPAIR_SECONDS) * (this.electric ? ELECTRIC_REPAIRS : 1);
    this.bill = randInt(...REPAIR_COST);
    this.begun = false; this.fixer = null;  // by a mechanic: see jobs.take
    this.jobPassed = false;                 // the player can be offered this one: see jobs
    repairLog.came(this);
    map.removeMarker(this.marker);          // out of sight, inside the building
  }
  repair(dt) {
    if (!jobs.holds(this)) this.repairLeft = Math.max(0, this.repairLeft - dt);
    if (this.repairLeft > 0 || cash < this.bill) return;     // not fixed yet, or can't be paid for yet
    payExpense(this.bill);
    stats.add(this, "repairs", this.bill);
    if (this.towedFor === "breakdown") stats.add(this, "breakdowns", this.bill);
    repairLog.left(this);
    this.begun = false; this.fixer = null;
    this.towedFor = null;
    this.wear = 0;
    this.shop = null;
    map.markers.add(this.marker);
    this.nextPickup();
    save();
  }
  finishDropOff() {
    const { fee } = this.dish, base = fee || randInt(10, 20) * starPay(this.place) * (this.to ? ISLAND_PAY : 1) * crowds.feeds(this.dest);
    let pay = payFor(base, this.wait), tip = Math.round(Math.max(0, pay - base));
    if (this.habit === "careful") { const more = Math.round(tip * (CAREFUL_TIP - 1)); tip += more; pay += more; }
    if (this.record) this.record.tips = (this.record.tips || 0) + tip;
    earn(pay);
    orderLog.settle(this.wait, "filled");
    crowds.served(this.dest, pay);
    businesses.sold(this.place);
    this.earned += pay;
    if (this instanceof Drone) droneManager.earned(pay); else if (this instanceof Car) fleetManager.earned(this, pay);
    stats.add(this, "pay", pay);
    stats.add(this, "done", 1);
    this.done++;
    if (fee) {
      stats.add(this, "parcels", 1);
      stats.add(this, "parcelPay", pay);
      news.add(`${this.dish.emoji} ${droneName(this.number)} delivered the ${this.dish.name.toLowerCase()} to ${packages.goesTo(this)}: $${pay}.`, this.marker);
    }
    if (this.bag.length) this.deliverRest(); else if (this.runs <= 0) this.goHome(); else this.nextPickup();
    save();
  }
  get offDuty() { return this.service > 0 || this.state === "HOME"; }
  get ageDays() { return (day.elapsed - this.born) / 24; }
  /* What it would sell for: less every day, down to a scrap value */
  get resale() { return Math.round(this.price * Math.max(RESALE.scrap, RESALE.start - RESALE.perDay * this.ageDays)); }
  get price() { return this instanceof Drone ? COST.drone : Car.priceOf(this.planned); }

  update(dt) {
    if (this.state === "REPAIR") { this.repair(dt); return; }
    if (this.state === "WASH") { this.washing(dt); return; }
    if (this.state === "UPDATE") { this.runs = Math.max(this.runs, Math.min(this.fullAt, this.runs + dt * this.rules.runs / SERVICE_SECONDS)); return; }
    if (this.service > 0) {
      this.service -= dt;
      if (this.service <= 0 && this.updating > 0) this.service = 1e-6;       // charged, but not updated yet
      if (this.service <= 0) {
        this.runs = Math.max(this.runs, this.fullAt);
        this.fullCharge = false;
        Object.assign(this.marker, this.look.normal, { opacity: 1 });
        this.nextPickup();
      }
      return;
    }
    if (this.state === "IDLE") { this.idle(dt); return; }
    this.wear += dt;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) { if (this.state === "PICKUP") this.loaded(); else if (this.ride) this.rideReady(); else this.finishDropOff(); }
      return;
    }
    this.move(dt);
    if (!this.walker.finished) return;
    if (this.ride) { this.rideArrived(); return; }

    if (this.state === "PICKUP") {
      if (this.look.pickupSeconds) this.pause = this.look.pickupSeconds;
      else this.loaded();
    } else if (this.state === "DELIVERY") {
      if (this.look.dropOffSeconds) this.pause = this.look.dropOffSeconds;
      else this.finishDropOff();
    } else if (this.state === "TO_SHOP" || this.state === "TOWED") {
      this.enterShop();
    } else if (this.state === "TO_UPDATE") {
      this.enterGarage();
    } else if (this.state === "TO_WASH") {
      this.enterWash();
    } else {
      // Pay and wait for as much as is missing: all of it when empty, less for a top-up
      const missing = Math.max(0, this.fullAt - this.runs);
      this.buyFuel(missing);
      this.fillTime = attendants.serve(this);
      this.service = SERVICE_SECONDS * this.fillTime * missing / this.rules.runs;
      Object.assign(this.marker, this.look.service);
      save();
    }
  }
}

const NO_DRIVER = { name: "Self-driving", habit: "auto", age: 0, dependents: 0 };
class Car extends Courier {
  constructor(garage, houseId, driver = {}) {
    super(garage, Roads.randomNear(garage, 0.2), {
      normal: { paint: paintCar, ...Car.colours(driver.tier | 0), taxi: true, servicing: false, size: 40, zoomRange: [16, 22], metres: CAR_METERS },
      service: { servicing: true, opacity: 0.7 },
      glow: "#eab308", dropOffSeconds: DROP_OFF_SECONDS
    }, settings.car, ENERGY.gas, {
      tier: Math.min(TAXI_TIERS.length - 1, Math.max(0, driver.tier | 0)),
      planned: Math.min(TAXI_TIERS.length - 1, Math.max(0, driver.tier | 0, driver.planned | 0)),       // the kind it is being turned into, or already is
      convertHours: +driver.convertHours || 0,       // left of the step it is in the shop for
      quirk: driver.empty || driver.tier === 2 ? "none" : quirkOf(driver.quirk),
      grime: +driver.grime || 0,            // dirt from the driver and from pets since the last wash
      spill: !!driver.spill,                // crashed with food on board
      messy: !!driver.messy, carried: !!driver.carried,        // left dirty by a passenger; had passengers since the last wash
      washedAt: Number.isFinite(driver.washedAt) ? driver.washedAt : day.elapsed - Math.random() * WASH_EVERY_HOURS,
      unbilled: +driver.unbilled || 0,      // electric: metres driven since it last paid for charging
      house: taxiHouse(garage, houseId),
      fuel: driver.fuel,
      driver: driver.name || newDriverName(takenNames()),
      meters: driver.meters || 0,           // driven by this driver, ever
      hired: hiredAt(driver),               // or since when it has been driving itself
      habit: HABITS[driver.habit] ? driver.habit : newHabit(),
      record: { crashes: 0, tickets: 0, fines: 0, breakdowns: 0, ...driver.record },
      leaving: !!driver.leaving,            // the driver has quit, and is bringing the taxi home first
      empty: !!driver.empty                 // no driver: parked until one is hired
    });
    this.warnings = driver.warnings || 0;
    this.openSince = Number.isFinite(driver.openSince) ? driver.openSince : null;    // since when it has had no driver, in hours on the game clock
    this.warnedAt = Number.isFinite(driver.warnedAt) ? driver.warnedAt : null;    // hours on the game clock
    this.driverAge = Number.isInteger(driver.age) ? driver.age : newDriverAge(this.habit);
    this.dependents = Number.isInteger(driver.dependents) ? driver.dependents : newDependents(this.habit);
  }
  static colours(tier) { const t = TAXI_TIERS[tier] || TAXI_TIERS[0]; return { body: t.body, dark: t.dark, auto: tier === 2 }; }
  static priceOf(tier) { return TAXI_TIERS.slice(0, tier + 1).reduce((sum, t) => sum + t.cost, COST.car); }
  get electric() { return this.tier >= 1; }
  get canTakeTwo() { return this.electric && !this.due && !this.staysPut; }
  get auto() { return this.tier === 2; }                     // drives itself: nobody at the wheel
  // --- Turning it into the next kind: a day in the shop for each step ---
  get due() { return this.planned > this.tier; }
  get canConvert() { return this.due && (this.needsDriver || !ice.staysHome(this)); }
  /* It drives there, or gets towed if it has no driver */
  goConvert() {
    this.goToShop();
    this.forConversion = true;
    if (!this.needsDriver) return;
    Object.assign(this, { state: "TOWED", towedFor: null, wreckLeft: 0 });
    this.startTow();
  }
  enterShop() {
    super.enterShop();
    if (this.due && this.forConversion) this.startConversion();
  }
  startConversion() {
    Object.assign(this, { converting: true, shopAt: null, bill: 0, jobPassed: true, towedFor: null, wear: 0, convertHours: this.convertHours || CONVERT_HOURS });
    this.repairLeft = this.convertHours * day.seconds / 24;
  }
  repair(dt) {
    if (!this.converting) { super.repair(dt); return; }
    this.convertHours = Math.max(0, this.convertHours - dt * 24 / day.seconds);
    this.repairLeft = this.convertHours * day.seconds / 24;
    if (this.convertHours > 0) return;
    this.upgrade();
    if (this.due) { this.startConversion(); save(); return; }      // on to the next step
    this.converting = this.forConversion = false;
    this.shop = null;
    news.add(`${this.auto ? "🤖" : "🔌"} Taxi ${this.number} is out of the shop, and now ${this.auto ? "drives itself" : "electric"}.`, this.marker);
    map.markers.add(this.marker);
    if (this.needsDriver) {                                  // the shop brings it back
      this.pos = this.marker.pos = this.spot;
      super.goIdle();
      this.marker.parked = true;
    } else this.nextPickup();
    save();
  }
  /* A loaded game: back into the shop it was in */
  resumeConversion() {
    if (!this.due || !this.convertHours) return;
    if (this.hasOrder) this.returnOrder();
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.shop = Shops.nearest(this.pos);
    this.pos = this.marker.pos = Shops.door(this.shop);
    this.unpark();
    this.forConversion = true;
    this.enterShop();
  }
  /* Gas to electric, or electric to self-driving. The driver of a self-driving one waits for another taxi. */
  upgrade() {
    this.tier++;
    this.unbilled = 0;
    firmware.current(this);
    Object.assign(this.look.normal, Car.colours(this.tier));
    Object.assign(this.marker, Car.colours(this.tier));
    if (!this.auto) return;
    if (!this.empty && !this.leaving) bench.push({ ...this.driverInfo, house: this.house.id });
    this.empty = this.leaving = false;
    Object.assign(this, { driver: NO_DRIVER.name, habit: NO_DRIVER.habit, quirk: "none", driverAge: 0, dependents: 0, warnings: 0, warnedAt: null, pulledOver: 0,
      meters: 0, hired: day.elapsed, record: { crashes: 0, tickets: 0, fines: 0, breakdowns: this.record.breakdowns } });
    map.removeMarker(this.police);
    this.spot = this.parkingSpot();
    if (this.state === "IDLE") { this.unpark(); this.goIdle(); }
    this.obeyIce();
  }
  /* The bill for the miles since the last charge. Cents are carried over to the next one. */
  takeCharge() {
    const kwh = this.unbilled / 1609.34 * KWH_PER_MILE, owed = kwh * ENERGY.charge / KWH + (this.cents || 0), price = Math.floor(owed);
    this.cents = owed - price;
    this.unbilled = 0;
    return { kwh, price };
  }
  /* All there is to know about the driver, for saving or for moving them to another taxi */
  get driverInfo() {
    return { name: this.driver, hired: +this.hired.toFixed(2), meters: Math.round(this.meters), habit: this.habit, quirk: this.quirk, age: this.driverAge, dependents: this.dependents,
      warnings: this.warnings, warnedAt: this.warnedAt, record: this.record };
  }
  /* Hours until this driver can be warned again */
  get warningWait() { return this.warnedAt === null ? 0 : Math.max(0, this.warnedAt + WARNING_GAP_HOURS - day.elapsed); }
  /* by: the fleet manager, { name, works: the chance }, if it isn't the player. Only their warnings that work make the news. Returns whether it did. */
  warnDriver(by) {
    const better = BETTER_HABIT[this.habit];
    if (!better || this.warningWait > 0) return false;
    this.warnings++;
    this.warnedAt = day.elapsed;
    const works = Math.random() < (by ? by.works : WARNING_WORKS);
    if (works) this.habit = better;
    if (works || !by) news.add(works ? `✅ ${this.driver} took ${by ? `${by.name}'s` : "the"} warning to heart. New driving style: ${HABITS[better].text.toLowerCase()}.` : `🙄 ${this.driver} shrugged off the warning.`);
    save();
    return works;
  }
  /* Let the driver go. A new one, with their own name, habits and home, takes over the same taxi and whatever it was doing. */
  fireDriver() {
    if (cash < COST.driver || this.needsDriver && this.planned === 2) return;
    const old = this.empty ? null : this.driver;
    payExpense(COST.driver);
    this.seat(fleetManager.pick());
    fleetManager.note(this);
    news.add(old ? `👋 ${old} was fired. ${this.driver} now drives Taxi ${this.number}.` : `🧑‍✈️ ${this.driver} now drives Taxi ${this.number}.`, this.marker);
    save();
  }
  /* Put someone behind the wheel: a driver who was waiting, or somebody new */
  seat(who = {}) {
    const habit = HABITS[who.habit] ? who.habit : newHabit();
    Object.assign(this, { empty: false, leaving: false, driver: who.name || newDriverName(takenNames()), habit, quirk: quirkOf(who.quirk),
      driverAge: Number.isInteger(who.age) ? who.age : newDriverAge(habit), dependents: Number.isInteger(who.dependents) ? who.dependents : newDependents(habit),
      warnings: who.warnings || 0, warnedAt: Number.isFinite(who.warnedAt) ? who.warnedAt : null, meters: who.meters || 0, hired: hiredAt(who), done: 0, earned: 0,
      record: { crashes: 0, tickets: 0, fines: 0, ...who.record, breakdowns: this.record.breakdowns } });      // breakdowns are the taxi's
    this.house = taxiHouse(this.home, who.house);
    this.spot = this.parkingSpot();
    if (this.state === "IDLE") { this.unpark(); this.goIdle(); }
  }
  /* The driver has had enough. One who is waiting takes over on the spot; otherwise they finish this delivery and park the taxi at home. */
  quit() {
    const old = this.driver, next = bench.shift();
    if (next) {
      this.seat(next);
      news.add(`👋 ${old} quit. ${this.driver}, who was waiting, now drives Taxi ${this.number}.`, this.marker);
    } else if (!fleetManager.fill(this, old)) {
      this.leaving = true;
      const { hired } = fleetManager, late = hired ? skillOf(hired, "late") : 0;
      news.add(late ? `👋 ${old} quit. ${hired.name} will find a new driver for Taxi ${this.number} in about ${hoursText(late)}.` : `👋 ${old} quit. Taxi ${this.number} needs a new driver: hire one, or make it self-driving, in the 📊 report.`, this.marker);
      if (this.state === "PICKUP" && this.service <= 0 && !this.pulledOver && !this.dropPickup()) super.goIdle();
      else if (this.state === "FETCH" && !this.pulledOver) this.dropRide();
    }
    save();
  }
  /* Parked, and the driver who quit has gone */
  vacate() {
    Object.assign(this, { empty: true, leaving: false, driver: "No driver", habit: "steady", quirk: "none", driverAge: 0, dependents: 0, warnings: 0, warnedAt: null, meters: 0,
      record: { crashes: 0, tickets: 0, fines: 0, breakdowns: this.record.breakdowns } });
    save();
  }
  get needsDriver() { return this.empty || this.leaving; }
  /* No new orders for it */
  get staysPut() { return this.needsDriver || !!this.stuckIn || ice.staysHome(this); }      // stuckIn: the garage whose door won't open
  /* On the driveway of the taxi's own house */
  parkingSpot() {
    if (this.auto) {                                          // at its garage, side by side
      const g = this.home, taken = new Set(cars.filter(c => c !== this && c.auto && c.home === g).map(c => c.slot));
      this.slot = Array.from({ length: CARS_PER_GARAGE }, (_, n) => n).find(n => !taken.has(n)) || 0;
      if (g.heading === undefined) return this.pos || { x: g.x, y: g.y, stop: g.stop };
      const side = (this.slot % 5 - 2) * 6, out = this.slot < 5 ? 15 : 9, c = Math.cos(g.heading), n = Math.sin(g.heading);       // the second row is closer to the doors
      return { x: g.x + side * c + out * n, y: g.y - side * n + out * c, stop: g.stop };
    }
    const { x, y, heading, stop, id } = this.house, c = Math.cos(heading), n = Math.sin(heading);
    const s = houseStyle(id), px = s.side * (s.w / 2 - 3.2), py = -10.5;
    return { x: x + px * c - py * n, y: y - px * n - py * c, stop };
  }
  /* No orders: head home, or fill up first if there wouldn't be enough left for that afterwards */
  goIdle() {
    if (!this.staysPut && !this.fuelFor([this.spot])) this.goHome(); else super.goIdle();
  }
  toFuel(from) { return Stations.open().reduce((least, s) => Math.min(least, dist(from, s)), Infinity); }
  /* The distances so far were guesses. When it could be close, look at the real roads before setting off. */
  sureOfFuel(from, to, more = 0) {
    if (this.fuelFor([from, to, from], more)) return true;
    const pump = Stations.open().reduce((a, b) => dist(b, to) < dist(a, to) ? b : a), stops = [this.pos, from, to, pump.stop];
    let metres = more;
    for (let i = 0; i < 3; i++) { const route = Roads.route(stops[i], stops[i + 1]); metres += route ? route.meters : 0; }
    return this.runs - this.rules.runs * FUEL_RESERVE >= metres / this.metresPerRun;
  }
  fetch(order, via) {
    order.dest = order.dest || Homes.randomNear(this.home, this.rules.range);
    if (!this.bag.length && !this.sureOfFuel(order.place.stop, (order.to || order.dest).stop)) { orders.add(order); this.goHome(); return; }
    super.fetch(order, via);
  }
  // --- Ice storms: drivers told to stay home finish the delivery they are on, then park until the ice is gone ---
  get available() { return super.available && !this.staysPut && !this.washDue && !rides.waiting.includes(this.chargedFor); }
  get wantsEarlyRepair() { return super.wantsEarlyRepair && !this.staysPut; }
  nextPickup(order) {
    if (this.canConvert) {
      if (order) orders.add(order);
      this.goConvert();
      return;
    }
    if (!this.staysPut && firmware.holds(this)) {
      if (order) orders.add(order);
      this.goUpdate();
      return;
    }
    if (!this.staysPut && this.washDue) {
      if (order) orders.add(order);
      this.goWash();
      return;
    }
    if (!this.staysPut) {
      const special = this.chargedFor;                       // the passenger it charged up for, if they are still waiting
      this.chargedFor = null;
      if (special && !order && rides.waiting.includes(special) && this.hasFuelFor(special)) { this.startRide(rides.take(special, this)); return; }
      const ride = !order && this.wear < this.rules.repair * 3600 && rides.takeNearest(this);
      if (ride) this.startRide(ride); else super.nextPickup(order);
      return;
    }
    if (order) orders.add(order);
    super.goIdle();
  }
  // --- Firmware: see firmware. It is updated in the garage, where it charges too, or while it is at a charger anyway. ---
  goUpdate() {
    const garage = faults.garageFor(this), { stop } = garage;
    this.unpark();
    if (!this.fuelFor([stop])) { this.goHome(); return; }
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.garage = garage;
    this.state = "TO_UPDATE";
    this.travelTo(stop);
  }
  enterGarage() {
    if (this.garage && this.garage.fault && garages.some(g => !g.fault)) { this.goUpdate(); return; }      // the door is stuck: on to another
    this.state = "UPDATE";
    this.v = 0;
    this.updating = this.updating || UPDATE_SECONDS;
    this.buyFuel(Math.max(0, this.fullAt - this.runs));
    map.removeMarker(this.marker);                           // out of sight, inside
    save();
  }
  leaveGarage() {
    if (this.stuckIn) return;                                // see faults
    map.markers.add(this.marker);
    this.nextPickup();
  }
  // --- Washing: see washes. It waits until the taxi has nothing else to do, except for charging up for a passenger. ---
  get washDue() {
    if (!settings.wash.on || !CarWashes.anyOpen() || rides.waiting.includes(this.chargedFor)) return null;
    return this.spill ? "spill" : this.messy ? "messy" : this.dirt < 1 ? null : this.carried && day.elapsed - this.washedAt >= WASH_EVERY_HOURS ? "daily" : "extra";
  }
  /* From 0 to 1, when it needs a wash. Passengers, their pets, spilled food and drivers with messy habits make it dirty. */
  get dirt() { return this.messy || this.spill ? 1 : Math.min(1, this.grime + (this.carried ? Math.max(0, day.elapsed - this.washedAt) / WASH_EVERY_HOURS : 0)); }
  goWash() {
    const wash = CarWashes.nearest(this.pos), kind = this.washDue;
    this.unpark();
    if (!this.fuelFor([wash.stop])) { this.goHome(); return; }
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    Object.assign(this, { state: "TO_WASH", wash, washFor: kind });
    this.travelTo(Shops.door(wash));
  }
  enterWash() {
    if (CarWashes.closed(this.wash)) { this.nextPickup(); return; }      // it closed while they were on the way: try another
    Object.assign(this, { state: "WASH", washLeft: CarWashes.seconds(), v: 0 });
    map.removeMarker(this.marker);                           // out of sight, inside
  }
  washing(dt) {
    if ((this.washLeft -= dt) > 0) return;
    const price = CarWashes.price(this.wash);
    payExpense(price);
    stats.add(this, "washing", price);
    stats.add(this, "washes", 1);
    CarWashes.washed(this.wash, true);
    Object.assign(this, { spill: false, messy: false, carried: false, grime: 0, washedAt: day.elapsed, wash: null, washFor: null });
    map.markers.add(this.marker);
    this.nextPickup();
    save();
  }
  get offDuty() { return super.offDuty || ["TO_WASH", "WASH", "TO_UPDATE", "UPDATE"].includes(this.state); }
  // --- Passengers: see rides ---
  startRide(ride) {
    this.unpark();
    if (!this.sureOfFuel(ride.stop, ride.to.stop, 2 * ride.to.off)) { rides.add(ride); this.goHome(); return; }
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.ride = ride;
    this.rideTo = ride.to;
    this.state = "FETCH";
    this.travelTo(ride.stop);
  }
  rideArrived() {
    if (this.state === "RIDE" && this.rideTo.off) this.leaveMap(); else this.pause = BOARD_SECONDS;
  }
  /* The passenger has got in or out */
  rideReady() {
    if (this.state === "RIDE") { this.payRide(); this.afterRide(); return; }
    rides.onBoard(this.ride);
    this.marker.passenger = true;
    this.state = "RIDE";
    this.travelTo(this.rideTo.stop);
    this.leadOff();
  }
  leadOff() {
    if (!this.rideTo.off) return;
    const { route } = this.walker;                           // on past the edge of the map
    route.pts.push(this.rideTo.past);
    route.segs.push(route.segs.at(-1));
  }
  leaveMap() {
    this.state = "AWAY";
    this.v = 0;
    this.mps = FLEET_MPS_AT_25MPH * OFF_MAP_MPH / 25;
    this.awayMeters = 2 * this.rideTo.off;                   // there and back
    map.removeMarker(this.marker);
  }
  get awayLeft() { return this.awayMeters / this.fullSpeed; }      // seconds
  away(dt) {
    this.wear += dt;
    const gone = Math.min(this.awayMeters, this.fullSpeed * dt);
    this.awayMeters -= gone;
    this.meters += gone;
    this.burn(gone);
    if (this.electric) this.unbilled += gone;
    if (this.runs <= this.rules.runs * FUEL_RESERVE || this.awayMeters <= 0 && !this.fuelFor([])) {      // it fills up out there, or on the way back
      this.buyFuel(Math.max(0, this.fullAt - this.runs));
      this.runs = Math.max(this.runs, this.fullAt);
    }
    if (this.ride && this.awayMeters <= this.rideTo.off) this.payRide();
    if (this.awayMeters > 0) return;
    this.marker.heading += Math.PI;
    map.markers.add(this.marker);
    news.add(`🚖 Taxi ${this.number} is back from ${this.rideTo.name}.`, this.marker);
    this.afterRide();
  }
  payRide() {
    const { fare, to, everyday, pet } = this.ride, tip = rides.tip(this.ride, this);
    this.ride = null;
    this.marker.passenger = false;
    this.carried = true;
    if (pet) this.grime = Math.min(1, this.grime + PET_DIRT);
    if (Math.random() * 100 < settings.wash.messy) this.messy = true;
    earn(fare + tip);
    this.earned += fare + tip;
    this.record.tips = (this.record.tips || 0) + tip;
    this.done++;
    fleetManager.earned(this, fare + tip);
    stats.add(this, "pay", fare + tip);
    stats.add(this, everyday ? "tripFares" : "fares", fare);
    stats.add(this, everyday ? "trips" : "rides", 1);
    stats.add(this, "tips", tip);
    stats.add(this, "done", 1);
    if (!everyday) news.add(`${to.emoji} Taxi ${this.number} took a passenger to ${to.name}: $${fare}${tip ? ` and a $${tip} tip` : ""}.`, to.off ? null : this.marker);
    save();
  }
  afterRide() { if (this.runs <= 0) this.goHome(); else this.nextPickup(); }
  get hasOrder() { return super.hasOrder || !!this.ride; }
  returnOrder() { if (this.ride) rides.giveBack(this); else super.returnOrder(); }
  /* On its way to a passenger, but it can't go on: they wait for another taxi */
  dropRide() { this.returnOrder(); this.pause = 0; super.goIdle(); }
  /* Called when the ice arrives, or the player changes who drives */
  obeyIce() {
    if (!ice.staysHome(this) || this.service > 0 || this.pulledOver) return;
    if (this.state === "PICKUP") { if (!this.dropPickup()) super.goIdle(); }
    else if (this.state === "FETCH") this.dropRide();
    else if (["TO_WASH", "TO_UPDATE"].includes(this.state) || this.state === "HOME" && this.runs > 0) super.goIdle();
  }
  travelTo(pos) {
    const route = closures.plan(this, pos);
    this.bound = pos;
    this.mps = Car.paceOn(route);
    this.room = Infinity;
    this.walker = new Walker(route);
    closures.block(this);
    this.marker.cargo = this.state === "DELIVERY" || this.bag.length > 0;
  }
  static paceOn(route) { return FLEET_MPS_AT_25MPH * Math.min(65, Math.max(25, route.meters / Math.max(1, route.seconds) * 2.23694)) / 25; }
  secondsBetween(from, to) {
    const route = planDrive(from, to);
    return route ? tripSeconds(route.meters, Car.paceOn(route) * this.rules.speed * this.weatherFactor) + lightSeconds(route) + restartSeconds((route.stops || []).length) : 0;
  }
  get travelSeconds() { return super.travelSeconds + closures.delay(this); }
  servicePlace() { return Stations.nearestPump(this.pos); }
  get weatherFactor() { return roadFactor() * (this.state === "TOWED" ? 1 : HABITS[this.habit].speed); }
  /* Called when rain starts: a few taxis will crash if they are driving when their moment comes. */
  rainStarts() { this.crashIn = !rain.sleet && Math.random() * 100 < settings.rain.crash * HABITS[this.habit].crash ? Math.random() * 25 : null; }
  get driving() {
    return !this.marker.parked && this.service <= 0 && this.pause <= 0 && !this.pulledOver && !this.walker.atRed && !this.walker.held && !["REPAIR", "TOWED", "AWAY", "WASH", "UPDATE"].includes(this.state);
  }
  crash(cause = "in the rain") {
    this.crashCause = cause;
    if (ice.cold) ice.crashes++;
    this.record.crashes++;
    this.stopForTow("crash");
    news.add(`💥 ${this.auto ? `Self-driving Taxi ${this.number} crashed` : `${this.driver} crashed Taxi ${this.number}`} ${cause}. A tow truck is on its way.`, this.marker);
  }
  /* The older the taxi, the more often it breaks down */
  static breakdownsPerHour(days) { return settings.car.breakdowns * Math.min(BREAKDOWNS.most, BREAKDOWNS.start + BREAKDOWNS.perDay * days); }
  get breakdownsPerHour() { return Car.breakdownsPerHour(this.ageDays) * this.breakdownShare; }
  get breakdownShare() { return this.electric ? ELECTRIC_BREAKDOWNS : 1; }
  /* Trade it in for a new one. The driver stays, and carries on with any order. */
  replace() {
    cash += this.resale - this.price;
    this.born = day.elapsed;
    this.wear = this.record.breakdowns = 0;
    Object.assign(this, { spill: false, messy: false, carried: false, grime: 0, washedAt: day.elapsed });
    if (!["TO_SHOP", "TOWED", "REPAIR"].includes(this.state)) return;
    this.wreckLeft = 0;                                      // no need for the shop now
    this.converting = this.forConversion = false;             // but back in if it was being converted
    this.shop = this.towedFor = null;
    Object.assign(this.marker, { wrecked: false, broken: false, towed: false });
    map.markers.add(this.marker);
    this.nextPickup();
  }
  breakDown() {
    this.record.breakdowns++;
    this.stopForTow("breakdown");
    news.add(`🔧 Taxi ${this.number} broke down (${this.auto ? "self-driving" : this.driver}). A tow truck is on its way.`, this.marker);
  }
  getTicket() {
    const fine = randInt(...TICKET_COST);
    this.pulledOver = TICKET_SECONDS;
    this.v = 0;
    this.police = map.addMarker({ pos: { x: this.pos.x + 9, y: this.pos.y - 9 }, emoji: "🚓", size: 18, zoomRange: [14, 34], z: 5 });
    this.record.tickets++;
    this.record.fines += fine;
    payExpense(fine);
    stats.add(this, "fines", fine);
    news.add(`🚓 ${this.driver} got a $${fine} speeding ticket in Taxi ${this.number}.`, this.marker);
  }
  stopForTow(reason) {
    this.forConversion = false;                               // has to be repaired first
    this.towedFor = reason;
    this.v = 0;
    this.crashIn = null;
    if (reason === "crash" && (this.state === "DELIVERY" || this.bag.length)) this.spill = true;
    if (this.hasOrder) this.returnOrder();
    this.pause = 0;
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.state = "TOWED";
    this.wreckLeft = WRECK_SECONDS;
    Object.assign(this.marker, { wrecked: reason === "crash", broken: reason === "breakdown", cargo: false, braking: false });
  }
  startTow() {
    this.shop = Shops.nearest(this.pos);
    this.travelTo(Shops.door(this.shop));
    this.mps *= TOW_SPEED;
    Object.assign(this.marker, { wrecked: false, broken: false, towed: true });
  }
  update(dt) {
    if (this.state === "AWAY") { this.grime = Math.min(1, this.grime + QUIRKS[this.quirk].dirt * dt / day.seconds); this.away(dt); return; }
    if (this.canConvert && this.service <= 0 && !this.pulledOver && (this.state === "IDLE" || this.state === "HOME" && this.runs > 0)) this.goConvert();
    if (this.state === "IDLE" && !this.pulledOver && !this.staysPut && !this.updating && this.washDue) this.goWash();
    if (!this.marker.parked && !["REPAIR", "WASH", "UPDATE"].includes(this.state)) this.grime = Math.min(1, this.grime + QUIRKS[this.quirk].dirt * dt / day.seconds);
    if (!rain.falling) this.crashIn = null;
    if (this.crashIn !== null && (this.crashIn -= dt) <= 0 && this.driving) this.crash();
    if (ice.cover > 0 && this.driving && Math.random() < settings.ice.crash / 100 * HABITS[this.habit].crash * ice.cover * dt / 60) this.crash("on the ice");
    if (this.pulledOver) {
      this.pulledOver = Math.max(0, this.pulledOver - dt);
      if (!this.pulledOver) map.removeMarker(this.police);
      return;
    }
    if (this.driving && this.state !== "TO_SHOP") {
      const hours = dt / 3600;
      if (Math.random() < this.breakdownsPerHour * hours) this.breakDown();
      else if (HABITS[this.habit].tickets && !rain.falling && !ice.cold && Math.random() < TICKETS_PER_HOUR * settings.car.tickets * hours) { this.getTicket(); return; }
    }
    if (this.state === "TOWED" && this.wreckLeft > 0) {
      this.wreckLeft -= dt;
      if (this.wreckLeft <= 0) this.startTow();
      return;
    }
    this.slowing = false;
    const walker = this.walker, from = this.pos, towed = this.state === "TOWED";
    super.update(dt);
    if (!towed) { this.meters += dist(from, this.pos); this.burn(dist(from, this.pos)); if (this.electric) this.unbilled += dist(from, this.pos); }
    this.marker.braking = this.walker.atRed || this.walker.held || this.slowing;
    if (this.service <= 0) steer(this.marker, walker, dt);
    const past = rides.outside(this.pos);                    // fades as it leaves the map, and as it comes back
    if (past || rides.outside(from)) this.marker.opacity = Math.max(0, 1 - past / EXIT_METERS);
  }
}

const LEVEL_SECONDS = 3;                 // before it arrives, a drone starts to level out
const FLY_LEAN = 0.24, WIND_LEAN = 0.34, WIND_LEAN_MPH = 40, MOST_LEAN = 0.6;      // radians: a v4 at full speed (and half as much for flying at all), in wind of so many mph, and the most forward
const NIGHT_VERSION = 2;                  // the first drones that fly in the dark
const WIND_LANDING_SECONDS = 2, WIND_GIVE_UP_SECONDS = 10;      // to come down or go up when it is too windy; on the ground before leaving an order for others
const LANDED = { size: 5, zoomRange: [5, 40] };     // drones on the pad are drawn small enough to sit side by side

class Drone extends Courier {
  constructor(base, { version = 1, due = 0, upgradeLeft = 0, fuel } = {}) {
    super(base, base, {
      normal: { paint: paintDrone, battery: "ok", size: 26, zoomRange: [10, 26], metres: DRONE_METERS, z: 6 },
      returning: { battery: "low" },
      service: { battery: "charging", opacity: 0.85, parked: true, ...LANDED },
      glow: "#a855f7", toDoor: true, pickupSeconds: PICKUP_SECONDS, dropOffSeconds: DROP_OFF_SECONDS
    }, settings.drone, ENERGY.charge, { version, due, upgradeLeft, fuel, at: base, cleared: null });       // due: versions paid for but not fitted yet
    this.marker.version = version;
  }
  /* Each version flies faster, and v4 and v5 fly in the rain */
  get boost() { return DRONE_KNOTS[this.version - 1] / FLEET_KNOTS; }
  get topKnots() { return DRONE_KNOTS[this.version - 1] * this.rules.speed; }
  get canTakeTwo() { return this.version >= TWO_ORDERS && !this.due && !this.grounded && !this.tooWindy && !this.tooDark; }
  /* The rain started while it dropped off the first one: the second has to wait */
  deliverRest() {
    super.deliverRest();
    if (!this.grounded || this.state !== "DELIVERY") return;
    this.undelivered = this.order;
    this.takeShelter();
  }
  get rainproof() { return this.version >= RAINPROOF; }
  get grounded() { return rain.falling && (rain.sleet || !this.rainproof); }
  /* v1 has no lights. It finishes the order it has, then stays at its base until morning. */
  get tooDark() { return this.version < NIGHT_VERSION && sky.darkAt(day.hour); }
  get tooWindy() { return wind.tooStrong(this.version); }
  get planned() { return this.version + this.due; }        // once its upgrades are done
  get price() { return dronePrice(this.planned); }          // with its upgrades

  get drain() { return ice.cold ? COLD_DRAIN : 1; }
  toFuel(from) { return dist(from, this.home); }
  meters = 0;                                              // flown since it was new
  move(dt, room) {
    const { x, y } = this.pos;
    super.move(dt, room);
    this.meters += dist({ x, y }, this.pos);
    this.burn(dist({ x, y }, this.pos));
  }
  /* Trade it in for a new one of any version, which carries on with any order */
  swap(version) {
    cash += this.resale - dronePrice(version);
    Object.assign(this, { version, firmware: firmware.latest, updating: 0, due: 0, upgradeLeft: 0, born: day.elapsed, meters: 0, wear: 0, crashIn: null, windCrashIn: null });
    this.marker.version = version;
    this.mps = FLEET_MPS_AT_25MPH * this.boost;
    if (!["TO_SHOP", "REPAIR", "UPGRADE"].includes(this.state)) return;
    this.shop = null;                                      // no need for the shop or the upgrade now
    map.markers.add(this.marker);
    this.nextPickup();
  }

  // --- Upgrades: finish the order it has, fly to the base, and stay there for a while for each version ---
  orderUpgrade() {
    this.due++;
    if (this.state === "IDLE" || (this.state === "HOME" && this.service <= 0 && this.runs > 0) || (this.state === "SHELTER" && !this.undelivered)) this.goUpgrade();
  }
  goUpgrade() {
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.marker.spotlight = 0;
    this.state = "UPGRADE";
    this.topUp = 0;
    if (this.marker.parked && this.pad) { Object.assign(this.marker, { opacity: 0.85, ...LANDED }); return; }
    this.unpark();
    this.claimPad();
    this.travelTo(this.spot);
    if (this.grounded && this.crashIn === null) this.riskCrash();
  }
  workOnUpgrade(dt) {
    if (!this.marker.parked) {
      this.wear += dt;
      this.move(dt);
      if (this.walker.finished) Object.assign(this.marker, { parked: true, opacity: 0.85, ...LANDED });
      return;
    }
    this.topUpAtBase(dt);
    if (this.upgradeLeft <= 0) this.upgradeLeft = between(UPGRADE_SECONDS);
    if ((this.upgradeLeft -= dt) > 0) return;
    this.upgradeLeft = 0;
    this.due--;
    this.marker.version = ++this.version;
    upgraded(this);
    if (!this.due) this.nextPickup();
  }
  /* Book a place to land, kept until take-off: at its own base, or the closest other one with room, preferably one that is working.
     With none free it gets no `pad`, and circles near its own base until there is one. */
  claimPad() {
    if (this.pad) return true;
    const room = b => drones.filter(d => d !== this && d.pad === b).length < DRONES_PER_BASE;
    const others = () => bases.filter(room).sort((a, b) => maintenance.isDown(a) - maintenance.isDown(b) || dist(a, this.pos) - dist(b, this.pos));
    this.pad = room(this.home) ? this.home : others()[0] || null;
    if (this.pad) this.spot = this.parkingSpot();
    else {
      const a = this.number * 2.4;
      this.spot = { x: this.home.x + 48 * Math.cos(a), y: this.home.y + 48 * Math.sin(a) };
    }
    return !!this.pad;
  }
  goHome() { this.claimPad(); super.goHome(); }

  // --- One drone at a time lands at or leaves a base. `at`: the base it is on the ground at, if any. ---
  touchDown() {
    if (this.at || !this.pad || !this.walker.finished || dist(this.pos, this.spot) > 2) return;
    this.at = this.pad;
    this.cleared = null;
  }
  get landing() { return !!this.pad && ["HOME", "IDLE", "SHELTER", "UPGRADE"].includes(this.state) && dist(this.walker.route.pts.at(-1), this.spot) < 1; }
  /* True while it has to wait: on the ground to take off, or in the air near the base to land */
  mustWait(dt) {
    this.touchDown();
    this.waitingTo = null;
    if (this.service > 0 || this.marker.parked || this.pause > 0 || this.state === "REPAIR") return false;
    if (this.state === "SHELTER" && !this.grounded) return false;          // the rain is over: about to go back to work
    const landing = this.landing;
    if (this.at) {
      if (landing && this.pad === this.at) return false;                  // staying: at most moving over to another spot
      if (this.tooWindy) { this.waitingTo = "take off"; return true; }
      if (!runway.ask(this.at, this, dt)) { this.waitingTo = "take off"; return true; }
      if (!landing) this.pad = null;                                      // its place is free now
      this.at = null;
      return false;
    }
    if (!landing || this.cleared !== this.pad) this.cleared = null;
    if (!landing || this.cleared) return false;
    const room = metresLeft(this.walker) - HOLD_METRES - this.number % 4 * 8;      // to where it would wait
    if (room > this.fullSpeed * (RAMP_SECONDS / 2 + dt)) return false;
    if (runway.ask(this.pad, this, dt)) { this.cleared = this.pad; return false; }
    this.waitingTo = "land";
    if (room > 0) this.move(dt, room); else this.v = 0;
    return true;
  }
  /* Customers are promised a time that allows for the queue to take off */
  get travelSeconds() { return super.travelSeconds + (this.at ? runway.wait(this.at) : 0); }
  moveTo(base) {
    this.home = base;
    if (this.service > 0 || (this.state === "UPGRADE" && this.marker.parked)) return;                          // finish charging where it is
    this.pad = null;
    this.claimPad();
    if (this.state === "IDLE") { this.unpark(); this.goIdle(); }
    else if (this.state === "SHELTER") { this.unpark(); this.travelTo(this.spot); }
    else if (this.state === "UPGRADE" || (this.state === "HOME" && this.service <= 0)) this.travelTo(this.spot);
  }
  /* Spread around the landing pad */
  parkingSpot() {
    const base = this.pad || this.home, taken = new Set(drones.filter(d => d !== this && d.pad === base).map(d => d.slot));
    let n = 0;
    while (taken.has(n)) n++;
    this.slot = n;
    const r = 11 * Math.sqrt((n % DRONES_PER_BASE) / DRONES_PER_BASE);
    return { x: base.x + r * Math.cos(n * 2.4), y: base.y + r * Math.sin(n * 2.4) };
  }
  travelTo(pos) {
    this.mps = FLEET_MPS_AT_25MPH * this.boost;
    this.marker.cargo = this.state === "DELIVERY" || this.bag.length > 0;
    if (dist(this.pos, pos) > 1) this.marker.heading = Math.atan2(pos.x - this.pos.x, pos.y - this.pos.y);
    this.walker = new Walker({ pts: [this.pos, pos], segs: [undefined] });
  }
  get weatherFactor() { return wind.speedFactor(this.marker.heading); }
  /* Tilts forward to fly, more the faster it goes, and into the wind to hold its course. Slowly levels out as it arrives, and tilts again as it speeds up. */
  lean(dt) {
    const m = this.marker, now = m.lean = m.lean || { side: 0, front: 0 }, flying = !m.parked && !m.landed && !this.at && this.service <= 0, full = this.fullSpeed;
    const near = flying && this.v > 0 && this.walker ? Math.min(1, tripSeconds(metresLeft(this.walker), full, this.v) / LEVEL_SECONDS) : 0;
    const share = Math.min(this.v / full, near * near * (3 - 2 * near));                 // 0 is level
    const from = wind.heading - m.heading, push = WIND_LEAN * Math.min(1, wind.mph / WIND_LEAN_MPH);
    const fly = FLY_LEAN * (0.5 + Math.min(1.2, full / (FLEET_MPS_AT_25MPH * DRONE_KNOTS[3] / FLEET_KNOTS)));
    const ease = Math.min(1, dt * 5);
    now.side += (-Math.sin(from) * push * share - now.side) * ease;
    now.front += (Math.min(MOST_LEAN, Math.max(fly * 0.4, fly - Math.cos(from) * push)) * share - now.front) * ease;
  }
  secondsBetween(from, to) { return tripSeconds(dist(from, to), FLEET_MPS_AT_25MPH * this.boost * this.rules.speed * wind.speedFactor(Math.atan2(to.x - from.x, to.y - from.y))); }
  plugged = false; queuedAt = null;                        // at a charger, and since when it has needed one: see chargers
  /* After the game is loaded every drone is at its base at once. Those with enough left top up over the next hours, or after a flight, so they
     don't empty the solar batteries all together. */
  restUntil = 0;
  get resting() { return day.elapsed < this.restUntil && !this.fullCharge && this.runs > this.rules.runs * RESTART_ENOUGH; }
  get wantsCharge() {
    if (this.service <= 0 && this.resting) return false;
    return this.service > 0 || (this.marker.parked && this.runs < this.fullAt && ["IDLE", "SHELTER", "UPGRADE"].includes(this.state));
  }
  /* Smart ones (v3 and up) finish charging first when orders are piling up: one longer stop costs less time than many short ones.
     Otherwise, and for the others, just enough for the order will do. */
  get fillingUp() { return this.version >= SMART_CHARGING && orders.piling && this.marker.parked && this.plugged && this.runs < this.fullAt * 0.98; }
  hasFuelFor(job) { return !this.fillingUp && super.hasFuelFor(job); }
  get circling() { return !this.pad && this.service <= 0 && this.walker.finished && ["HOME", "IDLE", "SHELTER", "UPGRADE"].includes(this.state); }
  get offDuty() { return super.offDuty || this.marker.battery === "charging"; }
  /* Batteries drain faster in the cold */

  // --- Rain: fly home, wait it out, then finish any delivery already on board ---
  nextPickup(order) {
    if (this.due) {
      if (order) orders.add(order);
      this.goUpgrade();
      return;
    }
    if (!this.grounded && !this.tooWindy && !this.tooDark) {
      if (firmware.holds(this)) {
        if (order) orders.add(order);
        this.goIdle();
        return;
      }
      if (!order && this.wear < this.rules.repair * 3600) {   // a special package comes first
        order = packages.takeFor(this);
        if (!order && packages.prepareFor(this)) return;
      }
      super.nextPickup(order);
      return;
    }
    if (order) orders.add(order);
    if (this.grounded) this.takeShelter(); else this.goIdle();
  }
  get available() { return super.available && !packages.waiting.includes(this.chargedFor) && !this.grounded && !this.tooWindy && !this.tooDark && !this.down && !this.due; }
  get wantsEarlyRepair() { return super.wantsEarlyRepair && !this.grounded && !this.tooWindy && !this.tooDark; }

  // --- Too much wind for a v1 or v2: land right there, wait for it to drop, then carry on ---
  down = 0; downFor = 0;                                   // 0 in the air to 1 on the ground, and seconds there
  /* True while it is landing, on the ground or taking off again */
  sitOut(dt) {
    if (!this.down) {                                      // finish a pickup, a drop-off or a landing at the base, and get off the water first
      if (!this.tooWindy || !this.flying || this.pause > 0 || this.cleared || inWater(this.pos)) return false;
      this.downFor = 0;
    }
    this.waitingTo = null;
    this.marker.hovering = false;
    if (this.v > this.fullSpeed * 0.05) { this.move(dt, this.v ** 2 * RAMP_SECONDS / 2 / this.fullSpeed); this.down = this.down || 0.01; return true; }      // slow down
    this.v = 0;
    this.down = Math.min(1, Math.max(0, this.down + (this.tooWindy ? dt : -dt) / WIND_LANDING_SECONDS));
    this.marker.landed = this.down >= 1;
    if (this.marker.landed) {
      this.marker.spotlight = 0;
      this.downFor += dt;
      if (this.state === "PICKUP" && this.downFor > WIND_GIVE_UP_SECONDS && !this.dropPickup()) this.goIdle();      // someone else can fetch it
    } else this.marker.hovering = true;
    return this.down > 0;
  }
  goIdle() { this.topUp = 0; this.claimPad(); super.goIdle(); }
  unpark() {
    super.unpark();
    this.restUntil = 0;
    this.touchDown();
    if (!this.at) this.pad = null;                         // on the ground it keeps its place until it takes off
    const { size, zoomRange } = this.look.normal;
    Object.assign(this.marker, { battery: "ok", size, zoomRange });
  }
  idle(dt) {
    super.idle(dt);
    if (this.marker.parked) { Object.assign(this.marker, { opacity: 0.85, ...LANDED }); this.topUpAtBase(dt); }
  }
  /* Called when rain starts. Drones mid drop-off finish it first. */
  recall() {
    if (!this.grounded) return;
    if ((this.state === "HOME" && this.service <= 0) || (this.state === "UPGRADE" && !this.marker.parked)) this.riskCrash();     // already flying back
    if (this.state === "PICKUP") this.pause = 0;                          // leave the food for someone else
    if (this.service > 0 || this.pause > 0 || ["HOME", "REPAIR", "UPGRADE"].includes(this.state)) return;
    if (this.state === "PICKUP" && this.dropPickup()) return;             // it takes shelter with the other order it has
    if (this.state === "DELIVERY") this.undelivered = this.order;
    this.takeShelter();
  }
  takeShelter() {
    this.marker.spotlight = 0;
    if (!this.undelivered) {                              // a waiting customer's home stays lit
      map.removeMarker(this.targetMarker);
      this.targetMarker = null;
    }
    this.state = "SHELTER";
    this.topUp = 0;
    this.claimPad();
    this.launchIn = Math.random() * 2;                    // so they don't all lift off together
    this.travelTo(this.spot);
    this.marker.cargo = !!this.undelivered;
    if (!this.marker.parked) this.riskCrash();
  }
  /* Percent, for each shower or spell of high wind it is caught in. Older drones are frailer. */
  crashChance(weather) { return settings[weather].droneCrash * Math.min(STORM_RISK.most, STORM_RISK.start + STORM_RISK.perDay * this.ageDays); }
  /* A few drones never make it back: pick a moment somewhere along the flight home. */
  riskCrash() {
    if (this.at) { this.crashIn = null; return; }          // still on the ground
    const flight = tripSeconds(metresLeft(this.walker), this.fullSpeed, this.v);
    this.crashIn = Math.random() * 100 < this.crashChance("rain") ? flight * (0.1 + 0.8 * Math.random()) : null;
  }
  /* Called when a spell of high wind starts: a few of the drones in the air will be blown down. */
  windRises() { this.windCrashIn = this.flying && Math.random() * 100 < this.crashChance("wind") ? Math.random() * 6 : null; }
  get flying() { return !this.at && !this.marker.landed && !this.marker.parked && this.service <= 0 && this.state !== "REPAIR"; }
  crash(cause = rain.sleet ? "in the sleet" : "in the rain", text = `💥 ${droneName(this.number)} crashed ${cause} and can't be repaired.`) {
    if (this.hasOrder) this.returnOrder();
    hangar.addCrash(this, cause);
    stats.add(this, "crashed", this.price / COST.drone);      // counted in new drones
    map.removeMarker(this.targetMarker);
    map.removeMarker(this.marker);
    drones.splice(drones.indexOf(this), 1);
    const title = `💥 Wreck of ${droneName(this.number)}${this.version > 1 ? ` (v${this.version})` : ""}`;
    wrecks.push({ left: 30, marker: map.addMarker({
      pos: this.pos, emoji: "💥", size: 24, zoomRange: [14, 48], z: 3, fixed: true,
      info: () => ({ title, status: `Crashed ${cause}, beyond repair`, rows: [["Deliveries", this.done], ["Earned", `$${commas(this.earned)}`]] })
    }) });
    news.add(text, wrecks.at(-1).marker);
    if (tooltip.pinned === this.marker) tooltip.goTo(wrecks.at(-1).marker);     // being watched: stay with the wreck
    save();
  }
  /* Staying up costs power too. With none left it falls. */
  waitInAir(dt) {
    if (this.marker.hovering) this.burn(FLEET_MPS_AT_25MPH * HOVER_USE * dt);
    if (this.runs <= 0) this.crash("after its battery ran out");
  }
  waitOutRain(dt) {
    if (!this.grounded) {
      if (this.marker.parked && (this.launchIn -= dt) > 0) return;
      this.unpark();
      const order = this.undelivered;
      this.undelivered = null;
      if (order) this.nextDelivery(order); else this.nextPickup();
    } else if (!this.marker.parked) {
      this.move(dt);
      if (this.walker.finished) Object.assign(this.marker, { parked: true, opacity: 0.85, ...LANDED });
    } else {
      this.topUpAtBase(dt);
    }
  }
  /* Top-up at the normal charging rate and price, while parked; the light turns green when full. */
  topUpAtBase(dt) {
    if (this.resting) { this.marker.battery = "ok"; return; }
    if (this.runs < this.fullAt && !this.plugged) { this.marker.battery = "low"; return; }
    if (this.runs < this.fullAt) {
      this.marker.battery = "charging";
      this.topUp += dt * this.rules.runs / SERVICE_SECONDS;
      const part = Math.min(1, this.fullAt - this.runs);      // a delivery's worth at a time, and then the rest
      if (this.topUp >= part) { this.topUp = 0; this.runs = part < 1 ? this.fullAt : this.runs + 1; this.buyFuel(part); }
    } else {
      this.marker.battery = "ok";
    }
  }
  update(dt) {
    this.touchDown();
    if (!this.grounded || this.marker.parked) this.crashIn = null;
    if (this.crashIn !== null && !this.marker.landed && (this.crashIn -= dt) <= 0) { this.crash(); return; }
    if (this.windCrashIn && (this.windCrashIn -= dt) <= 0) {
      this.windCrashIn = null;
      if (this.flying) { this.crash("in high wind"); return; }
    }
    if (this.service > 0) {
      this.marker.battery = this.plugged ? "charging" : "low";
      if (!this.plugged) return;                           // waiting for a charger, or for the base to be working
    }
    if (this.sitOut(dt)) return;
    this.marker.hovering = false;
    if (this.mustWait(dt)) {
      this.marker.hovering = !this.at && !this.v;
      if (this.waitingTo === "land") this.waitInAir(dt);
      return;
    }
    if (!this.pad && this.service <= 0 && (["HOME", "IDLE", "UPGRADE"].includes(this.state) || (this.state === "SHELTER" && this.grounded))) {
      if (this.claimPad()) this.travelTo(this.spot);
      else {                                                 // no room anywhere: fly to the waiting place and circle
        this.wear += dt;
        this.move(dt);
        this.marker.hovering = this.walker.finished;
        this.waitInAir(dt);
        return;
      }
    }
    if (this.state === "UPGRADE") { this.workOnUpgrade(dt); return; }
    if (this.state === "SHELTER") { this.waitOutRain(dt); return; }
    const from = this.pos;
    super.update(dt);
    const past = rides.outside(this.pos);                    // fades as it leaves the map, like the taxis
    if (past || rides.outside(from)) this.marker.opacity = Math.max(0, 1 - past / EXIT_METERS);
    this.marker.hovering = this.pause > 0;
    const picking = this.state === "PICKUP";
    if (this.pause > 0) {                                  // box attached or released halfway
      this.marker.cargo = this.bag.length > 0 || (picking ? this.pause < PICKUP_SECONDS / 2 : this.pause > DROP_OFF_SECONDS / 2);
    }
    const near = 1 - metresLeft(this.walker) / SPOTLIGHT_METERS;
    this.marker.spotlight = !picking && this.state !== "DELIVERY" ? 0 : this.pause > 0 ? 1 : Math.max(0, near);
  }
}

const wrecks = [];                      // { left: seconds to show it, marker }

/* Short messages under the clock. Those about something on the map can be clicked to go and look at it. */
const news = {
  items: [], waiting: 0, drawn: 0,                 // the first few of the items are up, and the rest wait for room. waiting: how many
  add(text, marker) { this.items.push({ text, marker, up: 0 }); },
  /* Time only counts while a message is up, and stands still under the mouse, while the game is paused and while it isn't drawn */
  time: n => NEWS.ms + NEWS.letter * n.text.length,
  draw() {
    const el = $("news"), now = performance.now();
    const passed = el.matches(":hover") || pausing.on ? 0 : Math.min(250, now - this.drawn), share = this.items.length > NEWS.most ? NEWS.hurry : 1;
    this.drawn = now;
    this.items = this.items.filter((n, i) => i >= NEWS.most || (n.up += passed) < this.time(n) * share);
    const shown = this.items.slice(0, NEWS.most), waiting = this.items.length - shown.length;
    el.hidden = !shown.length;
    if (this.shown && this.waiting === waiting && this.shown.length === shown.length && this.shown.every((n, i) => n === shown[i])) return;
    this.shown = shown;
    this.waiting = waiting;
    const more = document.createElement("small");
    more.textContent = `${waiting} more to come`;
    el.replaceChildren(...shown.map(({ text, marker }) => {
      const line = document.createElement(marker ? "button" : "div");
      line.textContent = text;
      if (marker) { line.title = "Go and look"; line.onclick = () => tooltip.goTo(marker); }
      return line;
    }), ...(waiting ? [more] : []));
  }
};
const vehiclesIn = shop => [...cars, ...drones].filter(c => c.state === "REPAIR" && c.shop === shop || c.state === "WASH" && c.wash === shop);

// --- Net worth: cash, what the vehicles would sell for, and what the buildings cost ---
function worthRows() {
  const rows = [["Cash", "", cash]], sum = (list, value) => list.reduce((total, x) => total + value(x), 0);
  const add = (name, list, value) => { if (list.length) rows.push([name, `× ${commas(list.length)}`, sum(list, value)]); };
  TAXI_TIERS.forEach((t, i) => add(`Taxis, ${t.name}`, cars.filter(c => c.tier === i), c => c.resale));
  for (let v = 1; v <= DRONE_VERSIONS; v++) add(`Drones, v${v}`, drones.filter(d => d.planned === v), d => d.resale);
  add("Garages", garages, () => COST.garage);
  add("Drone bases", bases, () => COST.base);
  add("Solar panels and batteries", solar.plants(), s => SOLAR.price * (s.sets + (s.doneAt !== null ? 1 : 0)) + SOLAR.battery.price * (s.packs + (s.packAt !== null ? 1 : 0)));
  const worth = b => businesses.worth(b);
  add("Restaurants", businesses.list.filter(b => b.kind === "restaurant"), worth);
  add("Gas stations", businesses.list.filter(b => b.kind === "station"), worth);
  add("Car washes", businesses.list.filter(b => b.kind === "wash"), worth);
  add("Loans owed to you", loans.active, l => l.balance);
  return rows;
}
const dollars = n => `${n < 0 ? "−" : ""}$${commas(Math.abs(Math.round(n)))}`;
function fillTable(body, rows) {
  const key = JSON.stringify(rows);
  if (body.dataset.key === key) return;
  body.dataset.key = key;
  body.replaceChildren(...rows.map(([name, note, amount, total]) => {
    const tr = document.createElement("tr"), a = tr.insertCell(), b = tr.insertCell(), small = document.createElement("span");
    small.textContent = note;
    a.append(name + " ", small);
    b.textContent = dollars(amount);
    if (total) tr.className = "total";
    return tr;
  }));
}
function drawWorth() {
  const rows = worthRows(), total = rows.reduce((sum, r) => sum + r[2], 0);
  setText("net-worth", commas(Math.round(total)));
  if ($("worth").hidden) return;
  fillTable($("worth-rows"), [...rows, ["Net worth", "", total, true]]);
  fillTable($("worth-past"), [["Money earned", bank.paid ? `with $${commas(bank.paid)} interest` : "", gross - loans.book.interest], ...loans.worthRows(), ["Running costs", "fuel, charging, repairs, wages, fines", loans.book.lost + donations.given - expenses], ...donations.worthRows(), ["Profit", "before buying anything", gross - expenses, true]]);
}

// --- HUD ---
function setStatus(text, cls) {
  setText("status", text);
  $("status").className = "status-badge status-" + cls;
}

function updateHUD() {
  setText("available-cash", commas(cash));
  drawWorth();
  setText("player-fuel", player.fuel);
  setText("player-fuel-max", settings.player.runs);
  setText("score", deliveries);
  setText("driver-count", cars.length + 1);
  setText("garage-count", garages.length);
  const full = drones.length >= landingSpots();
  setText("drone-count", `${drones.length} of ${landingSpots()}`);
  const price = dronePrice(buyVersion), short = !full && cash < price;
  setText("btn-drone", full ? "Bases full" : `+ Drone ($${commas(price)})`);
  $("btn-drone").disabled = short;
  $("btn-drone").title = full ? "Every landing spot is taken: add a base first" : short ? `You need $${commas(price - cash)} more for a v${buyVersion}` : `Buy a v${buyVersion} drone ($${commas(price)})`;
  for (const o of $("drone-version").options) if (o.disabled !== (cash < dronePrice(+o.value))) o.disabled = !o.disabled;
  setText("base-count", bases.length);
  setText("refueling-car-count", cars.filter(c => c.offDuty).length + (player.service > 0 ? 1 : 0));
  setText("charging-drone-count", drones.filter(d => d.offDuty).length);
  setText("repair-count", [...cars, ...drones].filter(c => c.state === "REPAIR").length);
  setText("goal-dist", (dist(player.pos, goal.pos) / 1609.34).toFixed(2));

  const show = (id, on) => { $(id).style.display = on ? "inline-block" : "none"; };
  const taxi = Car.priceOf(buyTier), kind = TAXI_TIERS[buyTier].name;
  setText("btn-hire", `+ Car ($${commas(taxi)})`);
  $("btn-hire").disabled = cash < taxi;
  $("btn-hire").title = cash < taxi ? `You need $${commas(taxi - cash)} more for ${buyTier === 1 ? "an" : "a"} ${kind} taxi` : `Buy ${buyTier === 1 ? "an" : "a"} ${kind} taxi ($${commas(taxi)})`;
  for (const o of $("taxi-tier").options) if (o.disabled !== (cash < Car.priceOf(+o.value))) o.disabled = !o.disabled;
  show("btn-hire", cash >= COST.car);
  show("taxi-tier", cash >= COST.car);
  show("btn-drone", cash >= COST.drone);
  show("drone-version", cash >= COST.drone);
  show("btn-garage", cash >= COST.garage);
  setText("drone-versions", Array.from({ length: DRONE_VERSIONS }, (_, i) => [i + 1, drones.filter(d => d.version === i + 1).length]).filter(([, n]) => n).map(([v, n]) => `${n} v${v}`).join(", ") || "–");
  const busy = drones.filter(d => d.due).length;
  setText("drones-upgrading", busy ? `(Upgrading: ${busy})` : "");
  setText("taxi-tiers", TAXI_TIERS.map((t, i) => [t.name, cars.filter(c => c.tier === i).length]).filter(([, n]) => n).map(([name, n]) => `${n} ${name}`).join(", ") || "–");
  show("btn-upgrade-taxis", cars.some(c => c.tier < 2));
  show("btn-upgrade", drones.some(d => d.planned < DRONE_VERSIONS || d.due));
  show("btn-base", cash >= COST.base && drones.length >= DRONES_FOR_BASE);
  show("btn-business", cash >= COST.business);
  businesses.draw();
  turnover.draw();
  jobs.draw();

  wind.draw();
  rain.drawBadge();
  ice.draw();
  closures.drawCard();
  crowds.drawCard();
  orders.draw();
  orderLog.draw();
  bank.draw();
  news.draw();
  stats.draw();

  const arrow = $("offscreen-arrow");
  if (map.isVisible(goal.pos)) {
    arrow.style.display = "none";
  } else {
    const deg = Math.atan2(goal.pos.x - map.center.x, goal.pos.y - map.center.y) * 180 / Math.PI;
    arrow.style.display = "block";
    const size = Math.min(1.2, Math.max(0.4, Math.sqrt(map.scale)));      // grows and shrinks with the map, but stays easy to see
    arrow.style.transform = `rotate(${deg}deg) translateY(${-Math.max(45, 85 * size)}px) scale(${size})`;
  }
}

// --- Start-up ---
function setUpGame() {
  addBase(player.pos);
  const q = new URLSearchParams(location.search);
  const num = (key, min) => Math.max(min, parseInt(q.get(key), 10) || 0);

  // ?cash=1000&cars=3&drones=12 starts a custom game (and replaces the save).
  if (["cash", "cars", "drones"].some(k => q.has(k))) {
    cash = gross = num("cash", 0);
    const extraCars = num("cars", 1) - 1, droneCount = num("drones", 0);
    const around = (i, n, r) => World.clamp({
      x: player.pos.x + r * Math.cos(2 * Math.PI * i / n), y: player.pos.y + r * Math.sin(2 * Math.PI * i / n)
    });
    const g = Math.ceil(extraCars / CARS_PER_GARAGE), b = Math.floor(droneCount / DRONES_FOR_BASE);
    for (let i = 0; i < g; i++) addGarage(around(i, g, 650));
    for (let i = 0; i < b; i++) addBase(around(i + 1, b + 1, 550));
    CarWashes.setUp();
    for (let i = 0; i < extraCars; i++) addCar();
    for (let i = 0; i < droneCount; i++) drones.push(new Drone(bases[i % bases.length]));
    save();
    return;
  }

  const s = readSave();
  if (!s) { CarWashes.setUp(); return; }
  ({ cash, gross, expenses, deliveries } = s);
  if (Number.isFinite(s.hour)) day.hour = s.hour;
  if (Number.isFinite(s.elapsed)) day.elapsed = s.elapsed;
  firmware.restore(s.firmware);
  stats.restore(s.stats);
  ice.restore(s.ice);
  if (Array.isArray(s.bench)) bench.push(...s.bench.filter(b => b && b.name).map(b => ({ ...b, quirk: quirkOf(b.quirk), hired: hiredAt(b) })));
  player.fuel = Math.min(s.fuel, settings.player.runs);
  s.bases.slice(1).forEach(p => addBase(World.fromLatLng(p)));
  s.garages.forEach(p => addGarage(World.fromLatLng(p)));
  s.bases.forEach((p, i) => { if (p.name) bases[i].name = String(p.name); });
  s.garages.forEach((p, i) => { if (p.name) garages[i].name = String(p.name); });
  if (s.priceLevel > 0) businesses.level = s.priceLevel;
  chefs.restore(s.chefs);
  poach.restore(s.poach);
  manager.restore(s.manager);
  hangar.restore(s.crashedDrones);
  if (s.washes) CarWashes.setUp(s.washes);                   // before the businesses, as some may be the player's
  businesses.restoreOpened(s.openedPlaces);                  // the same goes for these
  businesses.restore(s.businesses);
  bids.restore(s.bids);
  loans.restore(s.loans);
  donations.restore(s.donations);
  washManager.restore(s.washManager);
  droneManager.restore(s.droneManager);
  fleetManager.restore(s.fleetManager);
  stationManager.restore(s.stationManager);
  mechanicManager.restore(s.mechanicManager);
  powerChart.restore(s.power);
  managers.restore(s.managers);
  managers.checkAt = day.elapsed;
  attendants.restore(s.attendants);
  if (!s.washes) CarWashes.setUp();                          // a save from before there were any: they go where there is room
  CarWashes.restoreBook(s.washBook);
  businesses.restoreRefusals(s.refusals);
  outages.restore(s.outages);
  closures.restore(s.closures);
  crowds.restore(s.crowds);
  for (let i = 0; i < s.cars; i++) addCar(s.taxiHouses && s.taxiHouses[i], (s.drivers && s.drivers[i]) || {});
  cars.forEach((c, i) => firmware.restoreVehicle(c, s.drivers && s.drivers[i]));
  for (let i = 0; i < s.drones; i++) {
    const info = (s.droneInfo && s.droneInfo[i]) || {};
    drones.push(new Drone(bases[info.place] || bases[i % bases.length], { ...upgradesOf(info), fuel: info.fuel }));
    restoreAge(drones.at(-1), info);
    firmware.restoreVehicle(drones.at(-1), info);
    drones.at(-1).meters = info.meters > 0 ? info.meters : 0;
  }
  spreadDrones();
  for (const d of drones) d.restUntil = day.elapsed + Math.random() * RESTART_REST_HOURS;
  orderLog.restore(s.orderLog);
  bank.restore(s.bank);
  jobs.restore(s.mechanic);
  trucks.restore(s.trucks);
  solar.restore(s.solar);
  sky.restore(s.sky);
  faults.restore(s.faults);
  if (Array.isArray(s.baseDown)) bases.forEach((b, i) => maintenance.restore(b, s.baseDown[i]));
  repairLog.restore(s.repairLog);
  // Older saves have no wear: spread it out so they don't all need the shop at once.
  const restore = (list, wear) => list.forEach((c, i) => {
    c.wear = wear && Number.isFinite(wear[i]) ? wear[i] : Math.random() * c.rules.repair * 3600;
  });
  restore(cars, s.wear && s.wear.cars);
  restore(drones, s.wear && s.wear.drones);
}

function update(dt) {
  clock += dt;
  day.update(dt);
  bank.update(dt);
  sky.update(dt);
  rides.update(dt);
  packages.update(dt);
  crowds.update(dt);
  orders.update(dt);
  ice.update();
  maintenance.update(dt);
  faults.update(dt);
  solar.update(dt);
  chargers.update();
  businesses.update(dt);
  manager.update();
  CarWashes.update(dt);
  washManager.update();
  droneManager.update();
  bids.update();
  loans.update();
  donations.update();
  managers.update();
  attendants.update();
  stationManager.update();
  mechanicManager.update(dt);
  powerChart.update(dt);
  firmware.update(dt);
  jobs.update(dt);
  trucks.update(dt);
  mechanics.update(dt);
  repairLog.update();
  turnover.update(dt);
  fleetManager.update();
  if (wind.update(dt)) drones.forEach(d => d.windRises());
  if (rain.update(dt)) {
    drones.forEach(d => d.recall());
    cars.forEach(c => c.rainStarts());
  }
  lightning.update(dt);
  for (const w of [...wrecks]) {
    if ((w.left -= dt) > 0) continue;
    map.removeMarker(w.marker);
    wrecks.splice(wrecks.indexOf(w), 1);
  }
  ferry.update();
  queues.update();
  closures.update(dt);
  updatePlayer(dt);
  cars.forEach(c => c.update(dt));
  [...drones].forEach(d => { d.update(dt); d.lean(dt); });     // a copy, since a crash removes one
  spacing.update(dt);
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (jobs.game) jobs.tick(dt); else if (!pausing.on) update(dt * gameSpeed);      // paused during a mini-game too
  updateHUD();
  tooltip.draw();
  map.setFrost(ice.cover);
  map.draw(player.walker && [player.pos, ...player.walker.route.pts.slice(player.walker.i + 1)]);
  highlightPlaced();
  requestAnimationFrame(frame);
}

function setMinimized(on) {
  const btn = $("btn-min"), label = (on ? "Expand" : "Minimize") + " scoreboard";
  $("hud").classList.toggle("minimized", on);
  btn.textContent = on ? "+" : "−";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.setAttribute("aria-expanded", String(!on));
  try { localStorage.setItem("food_run_hud_min", on ? "1" : ""); } catch (e) { /* not remembered */ }
}
$("btn-min").onclick = () => setMinimized(!$("hud").classList.contains("minimized"));
try { setMinimized(!!localStorage.getItem("food_run_hud_min")); } catch (e) { /* start expanded */ }

function setMuted(on) {
  const btn = $("btn-mute");
  muted = on;
  btn.textContent = on ? "🔇" : "🔊";
  btn.title = on ? "Turn sound on" : "Mute sound";
  btn.setAttribute("aria-pressed", String(on));
  if (audioCtx) on ? audioCtx.suspend() : audioCtx.resume();       // cuts off a sound already playing
  try { localStorage.setItem("food_run_muted", on ? "1" : ""); } catch (e) { /* not remembered */ }
}
$("btn-mute").onclick = () => setMuted(!muted);
pausing.listen();
try { setMuted(!!localStorage.getItem("food_run_muted")); } catch (e) { /* start with sound */ }

function showSettings(on) {
  if (on) { showReport(false); showUpgrades(false); showWorth(false); businesses.show(false); }
  $("settings").hidden = !on;
  $("btn-settings").setAttribute("aria-expanded", String(on));
}
function showUpgrades(on) {
  if (on) { showSettings(false); showReport(false); showWorth(false); businesses.show(false); }
  $("upgrades").hidden = !on;
  $("btn-upgrade").setAttribute("aria-expanded", String(on));
  setText("upgrades-done", "");
  stats.upgrading = null;
  stats.drawn = 0;
}
function showWorth(on) {
  if (on) { showSettings(false); showReport(false); showUpgrades(false); businesses.show(false); }
  $("worth").hidden = !on;
  $("btn-worth").setAttribute("aria-expanded", String(on));
}
function showReport(on) {
  if (on) { showSettings(false); showUpgrades(false); showWorth(false); }
  $("report").hidden = !on;
  $("btn-report").setAttribute("aria-expanded", String(on));
  stats.confirming = stats.toSell.car = stats.toSell.drone = null;
  stats.drawn = 0;                                           // fill it in straight away
}
for (const b of $("owned-key").querySelectorAll("[data-owner]")) b.onclick = () => {
  owners[b.dataset.owner] = !owners[b.dataset.owner];
  localStorage.setItem("food_run_key_owners", JSON.stringify(owners));
  drawOwnedKey();
};
for (const b of $("owned-key").querySelectorAll("[data-kind]")) b.onclick = () => {
  const { kind } = b.dataset;
  if (!hiddenKinds.delete(kind)) hiddenKinds.add(kind);
  b.setAttribute("aria-pressed", String(!hiddenKinds.has(kind)));
};
$("btn-owned").onclick = () => showOwned(!showingOwned);
$("btn-report").onclick = () => showReport($("report").hidden);
$("advice").onclick = () => showReport(true);
$("report-close").onclick = () => showReport(false);
function replaceTaxis(list) {
  for (const c of list) if (cash >= c.price - c.resale) c.replace();
  sortCars();
  stats.drawn = 0;
  save();
}
/* One line of the upgrades panel: for 1, 10 or all of them. `list(most)`: those to upgrade, as far as the money goes. */
function upgradeRow(box, v, title, list, upgrade) {
  const row = document.createElement("div");
  row.className = "upgrade-row";
  row.innerHTML = `<div>${title} <span id="upgrades-${v}"></span></div><button id="upgrade-${v}-1"></button><button id="upgrade-${v}-10"></button><button id="upgrade-${v}-all"></button>`;
  box.append(row);
  for (const n of [1, 10]) $(`upgrade-${v}-${n}`).onclick = () => upgrade(list(n));
  $(`upgrade-${v}-all`).onclick = () => {
    const all = list(Infinity), sure = stats.upgrading;
    if (all.length > 1 && !(sure && sure.v === v && performance.now() < sure.until)) stats.upgrading = { v, until: performance.now() + 5000, n: all.length };
    else { upgrade(sure && sure.v === v ? all.slice(0, sure.n) : all); stats.upgrading = null; }
    stats.drawn = 0;
  };
}
for (let v = 1; v < DRONE_VERSIONS; v++) upgradeRow($("upgrade-rows"), v, `v${v} → <b>v${v + 1}</b>, $${upgradeCost(v)} each`, n => stats.toUpgrade(v, n), upgradeDrones);
for (const t of [0, 1]) upgradeRow($("upgrade-taxi-rows"), `taxi${t}`, `${t ? "Electric" : "Gas"} → <b>${TAXI_TIERS[t + 1].name}</b>, $${TAXI_TIERS[t + 1].cost} each`, n => stats.taxisToUpgrade(t, n), upgradeTaxis);
$("btn-upgrade-taxis").onclick = () => showUpgrades($("upgrades").hidden);
$("btn-driver").onclick = () => { showReport(true); staff.show("drivers"); };
$("btn-supplies").onclick = () => { showReport(true); staff.show("washes"); };
$("btn-chef").onclick = () => {                              // each click goes to the next one
  const need = businesses.list.filter(b => b.chefGone);
  if (need.length) tooltip.goTo(need[(need.indexOf(tooltip.pinned) + 1) % need.length]);
};
$("btn-worth").onclick = () => showWorth($("worth").hidden);
$("worth-close").onclick = () => showWorth(false);
$("btn-upgrade").onclick = () => showUpgrades($("upgrades").hidden);
$("upgrades-close").onclick = () => showUpgrades(false);
$("replace-taxis").onclick = () => replaceTaxis(stats.worthReplacing().list);
for (const kind in KINDS) {
  const step = by => { stats.confirming = null; stats.toSell[kind] = stats.sellCount(kind) + by; stats.drawn = 0; };
  $(`less-${kind}`).onclick = () => step(-1);
  $(`more-${kind}`).onclick = () => step(1);
  $(`sell-${kind}`).onclick = () => {
    const n = stats.sellCount(kind), sure = stats.confirming;
    if (kind === "car") {
      const going = cars.slice(0, n);
      if (going.some(c => !c.auto && !c.needsDriver)) { review.start(going); return; }
    }      // decide about the drivers first
    if (n > 1 && !(sure && sure.kind === kind && sure.n === n && performance.now() < sure.until)) {     // there is no undo: ask first
      stats.confirming = { kind, n, until: performance.now() + 5000 };
      stats.toSell[kind] = n;
      stats.drawn = 0;
      return;
    }
    stats.confirming = stats.toSell[kind] = null;
    sell(KINDS[kind].list(), KINDS[kind].list().slice(0, n));
  };
}
$("btn-settings").onclick = () => showSettings($("settings").hidden);
$("settings").querySelector(".settings-close").onclick = () => showSettings(false);
addEventListener("keydown", e => { if (e.key === "Escape") { if (placing) stopPlacing(); else showOwned(false); showSettings(false); showReport(false); showUpgrades(false); showWorth(false); businesses.show(false); tooltip.unpin(); } });

// A bigger or smaller tank counts straight away, except for anyone already due a stop.
settings.buildPanel($("settings"), (who, change) => {
  const adjust = runs => runs > 0 ? Math.max(1, runs + change) : runs;
  if (who === "player") player.fuel = adjust(player.fuel);
  else (who === "car" ? cars : drones).forEach(c => { c.runs = Math.min(adjust(c.runs), c.rules.runs); });
});

listenToCard();
businesses.listen();
jobs.listen();
review.listen();
ice.listen();
closures.listen();
crowds.listen();
savefile.listen();
staff.listen();
hangar.listen();
poach.listen();
manager.listen();
washManager.listen();
droneManager.listen();
fleetManager.listen();
stationManager.listen();
mechanicManager.listen();
powerChart.listen();
repairChart.listen();
solar.listen();
mechanics.listen();
bids.listen();
loans.listen();
donations.listen();
managers.listen();
attendants.listen();
orderLog.listen();
CarWashes.listen();
chefs.listen();
for (const id in MAPS) {
  const btn = document.createElement("button");
  btn.textContent = MAPS[id].name;
  btn.setAttribute("aria-pressed", String(id === MAP_ID));
  btn.onclick = () => {
    if (id === MAP_ID) return;
    save();
    try { localStorage.setItem("food_run_map", id); } catch (e) { return; }        // can't be remembered, so can't be switched
    location.href = location.pathname;
  };
  $("map-choices").append(btn);
}
if (ISLAND) $("attribution").textContent = "Made-up map";
$("btn-hire").onclick = () => { if (placing !== "garage") carFor = null; buyCar(); };
TAXI_TIERS.forEach((t, i) => $("taxi-tier").add(new Option(t.name[0].toUpperCase() + t.name.slice(1), i)));
try { buyTier = Math.min(TAXI_TIERS.length - 1, Math.max(0, localStorage.getItem("food_run_buy_tier") | 0)); } catch (e) { /* gas */ }
$("taxi-tier").value = buyTier;
$("taxi-tier").onchange = e => {
  buyTier = +e.target.value;
  try { localStorage.setItem("food_run_buy_tier", buyTier); } catch (err) { /* not remembered */ }
};
$("btn-drone").onclick = buyDrone;
for (let v = 1; v <= DRONE_VERSIONS; v++) $("drone-version").add(new Option(`v${v}`, v));
try { buyVersion = Math.min(DRONE_VERSIONS, Math.max(1, localStorage.getItem("food_run_buy_version") | 0)); } catch (e) { /* v1 */ }
$("drone-version").value = buyVersion;
$("drone-version").onchange = e => {
  buyVersion = +e.target.value;
  try { localStorage.setItem("food_run_buy_version", buyVersion); } catch (err) { /* not remembered */ }
};
$("btn-garage").onclick = buyGarage;
$("btn-base").onclick = buyBase;
$("btn-zoom-in").onclick = () => map.zoomAt(1.5);
$("btn-zoom-out").onclick = () => map.zoomAt(1 / 1.5);
$("btn-follow").onclick = () => { tooltip.unpin(); following = true; map.setCenter(player.pos); };
$("speedSlider").oninput = e => {
  gameSpeed = parseFloat(e.target.value);
  setText("speedVal", gameSpeed.toFixed(1));
};
map.drawGround = (g, m) => { closures.drawGround(g, m); sky.drawGround(g, m); rain.drawShadows(g, m); };
map.drawSky = (g, m) => { closures.draw(g, m); crowds.draw(g, m); sky.drawAbove(g, m); rain.drawDrops(g, m); lightning.draw(g, m); ice.drawSky(g, m); rides.drawSigns(g, m); };
map.onDrag = () => { following = false; tooltip.unpin(); };
/* The taxi, drone or player's car drawn at this spot. Drones on the pad only count once they are big enough to tell apart. */
const PARKED_DRONE_PIXELS = 10;
function vehicleAt(pos) {
  const { x, y } = map.toScreen(pos), all = new Set([player.marker, ...cars.map(c => c.marker),
    ...drones.map(d => d.marker).filter(m => !m.parked || map.sizeOf(m) >= PARKED_DRONE_PIXELS)]);
  const hit = map.markerAt(x, y, m => all.has(m));
  if (!hit) return null;
  const s = map.toScreen(hit.pos);
  return Math.hypot(s.x - x, s.y - y) <= map.sizeOf(hit) / 2 + 4 ? hit : null;     // close misses are for driving
}
map.onClick = (pos, marker) => {
  if (keyOpen()) {
    const s = map.toScreen(pos), place = businessAt(s.x, s.y);
    if (place) tooltip.goTo(place); else tooltip.unpin();      // anywhere else only closes a card that is open
    return;
  }
  const vehicle = !placing && !marker && vehicleAt(pos);
  if (vehicle) { tooltip.goTo(vehicle); return; }
  if (tooltip.pinned) { tooltip.unpin(); return; }           // the first click only closes the card
  if (placing) placeAt(pos);
  else if (marker) marker.onClick();
  else if (onIsland(pos)) setStatus("Only drones can reach the island", "error");
  else drivePlayerTo(pos);
};

$("new-place").onclick = () => { showSettings(false); openPicker({ leave: save }); };

player.marker = map.addMarker({ pos: player.pos, paint: paintCar, body: "#2563eb", dark: "#14357f", size: 46, zoomRange: [22, 26], metres: CAR_METERS, z: 5, info: playerInfo });
map.setCenter(player.pos);
for (const light of Lights.list) {
  const m = map.addMarker({ pos: light, light, heading: light.axis, paint: paintLight, size: 26, zoomRange: [10, 40], z: 1, fixed: true, info: () => lightInfo(light) });
  Object.defineProperty(m, "minScale", { get: () => settings.lights.on ? 0.1 : Infinity });   // hidden when switched off
}
for (const shop of Shops.list) {
  map.addMarker({ pos: { x: shop.x + 14, y: shop.y + 11 }, shop, paint: paintShopCount, size: 14, zoomRange: [16, 56], z: 3 });
}
ferry.setUp();
setUpGame();
crowds.setUp();
rides.setUp();
for (let i = Math.max(4, (cars.length + drones.length) * day.demand); i > 0; i--) orders.create();   // some orders are already in
if (player.fuel <= 0) spawnGasStation(); else spawnFood();
requestAnimationFrame(frame);
setTimeout(() => spots.warmUp(), 3000);
