/* Neighborhood Food Run: game rules. Map, routing and drawing live in map.js. */

const START = { lat: 32.8553449, lng: -97.3243348 };
const SAVE_KEY = MAP_ID === "fortworth" ? "food_run_save_v1" : `food_run_save_${MAP_ID}_v1`;
const COST = { car: 50, drone: 100, base: 250, driver: 100, business: 1000 };   // driver: finding a new one after firing the last
const RESALE = { start: 0.75, perDay: 0.05, scrap: 0.1 };   // share of the price: when new, lost each day on the clock, at least
const ENERGY = { gas: 3, charge: 2 };  // dollars per delivery's worth: a full tank for 5 deliveries is $15, a full battery for 3 is $6
const CARS_PER_GARAGE = 5, DRONES_FOR_BASE = 10, DRONES_PER_BASE = 20;     // drones needed before buying a base, and the most each one holds
const SERVICE_SECONDS = 30;
const REPAIR_SECONDS = [120, 300];     // a repair takes a random time in this range
const REPAIR_COST = [100, 300];       // and costs a random amount in this one
const NEWS_MS = 9000;                 // how long a message stays up
const WRECK_SECONDS = 5;              // a crashed taxi waits this long for the tow truck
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
const FLEET_MPS_AT_25MPH = 144;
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
  return { toFood: dist(c ? c.pos : player.pos, place) * extra / speed, trip: far * extra / speed };
}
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

const newOrder = (place, to) => ({ place, to, dish: randomDish(place), wait: newWait(place, to) });

const goal = { dish: null, wait: null, state: "PICKUP", pos: null, marker: null };

// --- Saving ---
function save() {
  const places = list => list.map(World.toLatLng);
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      cash, gross, expenses, deliveries, fuel: player.fuel, hour: day.hour,
      elapsed: day.elapsed, cars: cars.length, drones: drones.length, taxiHouses: cars.map(c => c.house.id),
      drivers: cars.map(c => ({ ...c.driverInfo, number: c.number, born: c.born, place: garages.indexOf(c.home) })), bench,
      droneInfo: drones.map(d => ({ number: d.number, born: d.born, place: bases.indexOf(d.home) })),
      bases: places(bases), garages: places(garages), businesses: businesses.toSave(),
      wear: { cars: cars.map(c => Math.round(c.wear)), drones: drones.map(d => Math.round(d.wear)) },
      mechanic: jobs.toSave(), cancelled: orders.cancelled, baseDown: bases.map(b => b.downUntil || null),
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
function addGarage(pos) { garages.push(claimLot(map, pos, drawGarage, garageInfo)); }

// --- Buying ---
function startPlacing(kind, text) { placing = kind; setText("controls-text", text); }

function buyCar() {
  if (cash < COST.car) return;
  if (cars.length >= garages.length * CARS_PER_GARAGE) {
    startPlacing("garage", "🏬 Click ANYWHERE on the map to place your Garage for the new Car! Esc to cancel.");
    return;
  }
  cash -= COST.car;
  const waiting = bench.shift();
  if (waiting) {
    addCar(waiting.house, { ...waiting, born: day.elapsed, record: { ...waiting.record, breakdowns: 0 } });     // breakdowns are the old taxi's
    news.add(`🚖 ${waiting.name} is back at work in Taxi ${cars.at(-1).number}.`, cars.at(-1).marker);
  } else addCar();
  stats.drawn = 0;
  save();
}
function addCar(houseId, driver) {
  const home = (driver && garages[driver.place]) || garages.find(g => cars.filter(c => c.home === g).length < CARS_PER_GARAGE)
    || garages[garages.length - 1] || player.pos;
  cars.push(new Car(home, houseId, driver));
  restoreAge(cars.at(-1), driver);
}
/* Number and age of a vehicle from a saved game. Older saves have no ages: count those vehicles as a few days old. */
const UNKNOWN_AGE_DAYS = 5;
function restoreAge(c, saved) {
  if (!saved) return;
  if (Number.isFinite(saved.number)) c.number = saved.number;
  c.born = Number.isFinite(saved.born) ? saved.born : day.elapsed - UNKNOWN_AGE_DAYS * 24;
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
function buyDrone() {
  if (cash < COST.drone) return;
  spreadDrones();
  const base = drones.length < landingSpots() && roomiestBase();     // never more drones than can all land at once
  if (!base) {
    if (cash >= COST.base) startPlacing("base", `📍 Your bases are full (${DRONES_PER_BASE} drones each). Click on the map to place a new one for $${COST.base}!`);
    else setText("controls-text", `⚡ Your bases are full (${DRONES_PER_BASE} drones each). A new base costs $${COST.base}.`);
    return;
  }
  cash -= COST.drone;
  drones.push(new Drone(base));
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
function stopPlacing() { if (placing) { placing = null; setText("controls-text", HINT); } }
function buyBase() {
  if (placing === "base") { stopPlacing(); return; }          // a second click on the button
  if (cash < COST.base || drones.length < DRONES_FOR_BASE) return;
  startPlacing("base", "📍 Click ANYWHERE on the map to place a new Drone Base! Yours are in purple. Esc to cancel.");
}
/* While choosing a spot, dim the map and point out what is already there of the same kind. The player's own get a pulsing ring and a
   label, and show at the edge of the screen when out of view. Other people's restaurants or gas stations are plain orange. */
const PLACE_LOOKS = {                 // fill, ring, glow, label background
  base: ["#9333ea", "#a855f7", "216,180,254", "#7e22ce"], garage: ["#ca8a04", "#eab308", "253,230,138", "#854d0e"], business: ["#16a34a", "#22c55e", "134,239,172", "#166534"]
};
function placedAlready() {
  const count = (n, what) => `${n} ${what}${n === 1 ? "" : "s"}`;
  if (placing === "base") return { icon: "H", own: bases.map(b => [b, count(drones.filter(d => d.home === b).length, "drone")]), others: [] };
  if (placing === "garage") return { icon: "G", own: garages.map(b => [b, count(cars.filter(c => c.home === b).length, "taxi")]), others: [] };
  const { list } = businesses.choice.kind === "station" ? Stations : Restaurants;
  return { icon: "★", own: list.filter(b => b.owned).map(b => [b, b.name]), others: list.filter(b => !b.owned) };
}
function highlightPlaced() {
  $("map").style.cursor = placing ? "crosshair" : "";
  if (!placing) return;
  const g = map.ctx, pulse = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.5 : (Math.sin(performance.now() / 300) + 1) / 2;
  const [fill, ring, glow, dark] = PLACE_LOOKS[placing], { icon: letter, own, others } = placedAlready();
  const lot = 26 * map.scale, circle = (x, y, r) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); };
  const spots = own.map(([b, text]) => {
    const s = map.toScreen(b), x = Math.min(map.w - 24, Math.max(24, s.x)), y = Math.min(map.h - 24, Math.max(24, s.y));
    const away = Math.hypot(s.x - x, s.y - y) > lot;
    return { text, x: away ? x : s.x, y: away ? y : s.y, away, r: away ? 13 : Math.max(18, lot), icon: away || lot < 18 };
  });
  const small = lot < 12, dots = others.map(b => map.toScreen(b)).filter(s => s.x > -lot && s.y > -lot && s.x < map.w + lot && s.y < map.h + lot);
  g.save();
  g.beginPath(); g.rect(0, 0, map.w, map.h);
  g.fillStyle = "rgba(15,23,42,0.4)"; g.fill();
  g.beginPath();
  for (const s of dots) circle(s.x, s.y, small ? 5 : lot);
  if (small) { g.fillStyle = "#f97316"; g.fill(); }
  g.strokeStyle = small ? "#fff" : "#fb923c"; g.lineWidth = small ? 1.5 : 4; g.stroke();
  g.textAlign = "center"; g.textBaseline = "middle";
  for (const { text, x, y, away, r, icon } of spots) {
    g.beginPath(); g.arc(x, y, r + 5 + 7 * pulse, 0, 7);
    g.strokeStyle = `rgba(${glow},${0.9 - 0.6 * pulse})`; g.lineWidth = 5; g.stroke();
    g.beginPath(); g.arc(x, y, r, 0, 7);
    if (icon) { g.fillStyle = fill; g.fill(); }
    g.strokeStyle = icon ? "#fff" : ring; g.lineWidth = icon ? 2.5 : 5; g.stroke();
    if (icon) { g.font = `bold ${Math.round(r * 1.1)}px Arial, sans-serif`; g.fillStyle = "#fff"; g.fillText(letter, x, y + 1); }
    if (away) continue;
    g.font = "bold 13px Arial, sans-serif";
    const w = g.measureText(text).width + 14, top = y + r + 16;
    g.fillStyle = dark; g.beginPath(); g.roundRect(x - w / 2, top, w, 21, 10); g.fill();
    g.fillStyle = "#fff"; g.fillText(text, x, top + 11);
  }
  g.restore();
}
function placeAt(pos) {
  if (inWater(pos)) { setText("controls-text", "🌊 That's in the water. Pick a spot on land."); return; }
  if (placing === "business") { businesses.placeAt(pos); return; }
  if (placing === "garage" && onIsland(pos)) { setText("controls-text", `🏝️ Cars can't get to ${ISLAND.name}. Pick a spot on the mainland.`); return; }
  const kind = placing;
  placing = null;
  setText("controls-text", HINT);
  // Cash can drop (refuel, recharge) between pressing the button and clicking the map.
  if (cash < (kind === "base" ? COST.base : COST.car)) {
    setText("controls-text", "💸 Not enough cash for that any more.");
    return;
  }
  if (kind === "base") { cash -= COST.base; addBase(pos); spreadDrones(); save(); }
  else { addGarage(pos); buyCar(); }
}

/* A drive to a place. If the place is off the road (it has a `stop` on the road),
   the car turns in from there; if the car itself is off the road, it pulls out first. */
function planDrive(from, to) {
  const route = Roads.route(from, to.stop || to);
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
  const route = planDrive(player.pos, pos);
  if (!route) { setStatus("No road path found!", "error"); return; }
  jobs.going = null;                                         // off somewhere else, unless jobs says otherwise
  promisePlayer();
  goal.told = false;
  player.walker = new Walker(route);
  map.removeMarker(player.pin);
  player.pin = map.addMarker({ pos, emoji: "🎯", size: 28, z: 2, fixed: true, info: pinInfo });
  following = true;
  setStatus("Driving...", "driving");
}

function addHomeMarker(home, glow, size, zoomRange, z, info) {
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
    goal.marker = addHomeMarker(home, "#f59e0b", 52, [44, 110], 3, () => homeInfo(home, stop, goal.dish, null));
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
  orders.cancelled++;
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
  const base = randInt(10, 40), pay = payFor(base, goal.wait), extra = pay - base;
  earn(pay);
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
    player.pos = player.marker.pos = player.walker.drive(PLAYER_MPS * settings.player.speed * roadFactor() * dt);
    steer(player.marker, player.walker, dt);
    player.marker.braking = player.walker.atRed;
    if (player.walker.atRed) setStatus("Waiting at a red light", "refuel");
    else setStatus("Driving...", "driving");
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
    if (!goal.pos.station.owned) payExpense(ENERGY.gas * (settings.player.runs - Math.max(0, player.fuel)));
    player.service = SERVICE_SECONDS;
    Object.assign(player.marker, { opacity: 0.7, servicing: true });
  }
}

// --- Fleet: cars follow roads, drones fly straight ---
class Courier {
  constructor(home, pos, look, rules, energyPrice, extra) {
    Object.assign(this, extra);
    this.home = home; this.look = look; this.rules = rules; this.runs = rules.runs;
    this.energyPrice = energyPrice;         // per delivery's worth
    this.service = 0;
    this.pause = 0;
    this.number = Math.max(0, ...(this instanceof Drone ? drones : cars).map(c => c.number)) + 1;     // stays the same if others are lost
    this.born = day.elapsed;                // when it was bought, in hours on the game clock
    this.crashIn = null;                    // seconds until this one crashes, if it is going to
    this.wear = 0;                          // seconds on the job since the last repair
    this.done = this.earned = 0;            // since the page was opened
    this.dish = MENU[0];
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
      this.goToShop();
      return;
    }
    order = order || orders.takeNearest(this.pos, o => orders.inRange(o, this));
    if (!order) {
      if (this.wantsEarlyRepair) this.goToShop(); else this.goIdle();
      return;
    }
    this.unpark();
    map.removeMarker(this.targetMarker);
    this.state = "PICKUP";
    const { place } = order, pos = { x: place.x, y: place.y };
    this.place = place;
    this.to = order.to || null;             // set for island orders
    this.dest = order.to || order.dest || Homes.randomNear(this.home, this.rules.range);
    this.dish = order.dish;
    this.wait = order.wait;
    this.targetMarker = map.addMarker({ pos, emoji: this.dish.emoji, ...(this.to ? ISLAND_BADGE : {}), size: 20, zoomRange: [11, 40], z: 2 });
    this.travelTo(this.look.toDoor ? pos : place.stop);
    if (this.wait.taken) return;
    const door = this.look.toDoor ? this.dest.home : this.dest.stop;
    promise(this.wait, this.travelSeconds + (this.look.pickupSeconds || 0), this.secondsBetween(this.look.toDoor ? pos : place.stop, door) + (this.look.dropOffSeconds || 0));
  }
  nextDelivery(order = this.dest) {
    map.removeMarker(this.targetMarker);
    this.state = "DELIVERY";
    this.order = order;
    const { home, stop } = order;
    this.targetMarker = addHomeMarker(home, this.look.glow, 34, [22, 90], 2, () => homeInfo(home, stop, this.dish, this));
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
  get travelSeconds() { return metresLeft(this.walker) / (this.mps * this.rules.speed * this.weatherFactor) + lightSeconds(this.walker.route); }

  // --- No orders: go home or to the base, or get a repair that is nearly due out of the way at night ---
  get wantsEarlyRepair() {
    return day.earlyRepairs && this.wear >= NEARLY_DUE * this.rules.repair * 3600 && cash >= REPAIR_COST[1];
  }
  get available() { return this.service <= 0 && (this.state === "IDLE" || (this.state === "HOME" && this.runs > 0)); }
  unpark() { Object.assign(this.marker, { parked: false, opacity: 1 }); }
  goIdle() {
    map.removeMarker(this.targetMarker);
    this.targetMarker = null;
    this.state = "IDLE";
    this.travelTo(this.spot);
  }
  idle(dt) {
    if (this.wantsEarlyRepair) { this.goToShop(); return; }
    if (this.marker.parked) return;
    this.wear += dt;
    this.pos = this.marker.pos = this.walker.drive(this.mps * this.rules.speed * this.weatherFactor * dt);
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
    if (this.state === "PICKUP") Object.assign(this.wait, { taken: false, since: this.wait.placed });      // nothing lost: the next driver makes a new promise
    orders.add({ place: this.place, dish: this.dish, wait: this.wait, to: this.to, dest: this.dest });
  }
  get hasOrder() { return this.state === "PICKUP" || this.state === "DELIVERY" || !!this.undelivered; }
  enterShop() {
    this.state = "REPAIR";
    this.marker.towed = false;
    this.repairLeft = REPAIR_SECONDS[0] + Math.random() * (REPAIR_SECONDS[1] - REPAIR_SECONDS[0]);
    this.bill = randInt(...REPAIR_COST);
    this.jobPassed = false;                 // the player can be offered this one: see jobs
    map.removeMarker(this.marker);          // out of sight, inside the building
  }
  repair(dt) {
    this.repairLeft = Math.max(0, this.repairLeft - dt);
    if (this.repairLeft > 0 || cash < this.bill) return;     // not fixed yet, or can't be paid for yet
    payExpense(this.bill);
    stats.add(this, "repairs", this.bill);
    if (this.towedFor === "breakdown") stats.add(this, "breakdowns", this.bill);
    this.towedFor = null;
    this.wear = 0;
    this.shop = null;
    map.markers.add(this.marker);
    this.nextPickup();
    save();
  }
  finishDropOff() {
    const pay = payFor(randInt(10, 20) * (this.to ? ISLAND_PAY : 1), this.wait);
    earn(pay);
    businesses.sold(this.place);
    this.earned += pay;
    stats.add(this, "pay", pay);
    stats.add(this, "done", 1);
    this.done++;
    this.useCharge();
    if (this.runs <= 0) this.goHome(); else this.nextPickup();
    save();
  }
  useCharge() { this.runs--; }
  get offDuty() { return this.service > 0 || this.state === "HOME"; }
  get ageDays() { return (day.elapsed - this.born) / 24; }
  /* What it would sell for: less every day, down to a scrap value */
  get resale() { return Math.round(this.price * Math.max(RESALE.scrap, RESALE.start - RESALE.perDay * this.ageDays)); }
  get price() { return this instanceof Drone ? COST.drone : COST.car; }

  update(dt) {
    if (this.state === "REPAIR") { this.repair(dt); return; }
    if (this.service > 0) {
      this.service -= dt;
      if (this.service <= 0) {
        this.runs = this.rules.runs;
        Object.assign(this.marker, this.look.normal, { opacity: 1 });
        this.nextPickup();
      }
      return;
    }
    if (this.state === "IDLE") { this.idle(dt); return; }
    this.wear += dt;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) { if (this.state === "PICKUP") this.nextDelivery(); else this.finishDropOff(); }
      return;
    }
    this.pos = this.marker.pos = this.walker.drive(this.mps * this.rules.speed * this.weatherFactor * dt);
    if (!this.walker.finished) return;

    if (this.state === "PICKUP") {
      if (this.look.pickupSeconds) this.pause = this.look.pickupSeconds;
      else this.nextDelivery();
    } else if (this.state === "DELIVERY") {
      if (this.look.dropOffSeconds) this.pause = this.look.dropOffSeconds;
      else this.finishDropOff();
    } else if (this.state === "TO_SHOP" || this.state === "TOWED") {
      this.enterShop();
    } else {
      // Pay and wait for as much as is missing: all of it when empty, less for a top-up
      const missing = Math.max(0, this.rules.runs - Math.max(0, this.runs));
      const price = this instanceof Car && businesses.ownStationAt(this.pos) ? 0 : this.energyPrice * missing;
      payExpense(price);
      stats.add(this, "energy", price);
      this.service = SERVICE_SECONDS * missing / this.rules.runs;
      Object.assign(this.marker, this.look.service);
      save();
    }
  }
}

class Car extends Courier {
  constructor(garage, houseId, driver = {}) {
    super(garage, Roads.randomNear(garage, 0.2), {
      normal: { paint: paintCar, body: "#f5c518", dark: "#8a6a00", taxi: true, servicing: false, size: 40, zoomRange: [16, 22], metres: CAR_METERS },
      service: { servicing: true, opacity: 0.7 },
      glow: "#eab308", dropOffSeconds: DROP_OFF_SECONDS
    }, settings.car, ENERGY.gas, {
      house: taxiHouse(garage, houseId),
      driver: driver.name || newDriverName(takenNames()),
      meters: driver.meters || 0,           // driven by this driver, ever
      habit: HABITS[driver.habit] ? driver.habit : newHabit(),
      record: { crashes: 0, tickets: 0, fines: 0, breakdowns: 0, ...driver.record }
    });
    this.warnings = driver.warnings || 0;
    this.warnedAt = Number.isFinite(driver.warnedAt) ? driver.warnedAt : null;    // hours on the game clock
    this.driverAge = Number.isInteger(driver.age) ? driver.age : newDriverAge(this.habit);
    this.dependents = Number.isInteger(driver.dependents) ? driver.dependents : newDependents(this.habit);
  }
  /* All there is to know about the driver, for saving or for moving them to another taxi */
  get driverInfo() {
    return { name: this.driver, meters: Math.round(this.meters), habit: this.habit, age: this.driverAge, dependents: this.dependents,
      warnings: this.warnings, warnedAt: this.warnedAt, record: this.record };
  }
  /* Hours until this driver can be warned again */
  get warningWait() { return this.warnedAt === null ? 0 : Math.max(0, this.warnedAt + WARNING_GAP_HOURS - day.elapsed); }
  warnDriver() {
    const better = BETTER_HABIT[this.habit];
    if (!better || this.warningWait > 0) return;
    this.warnings++;
    this.warnedAt = day.elapsed;
    const works = Math.random() < WARNING_WORKS;
    if (works) this.habit = better;
    news.add(works ? `✅ ${this.driver} took the warning to heart. New driving style: ${HABITS[better].text.toLowerCase()}.` : `🙄 ${this.driver} shrugged off the warning.`);
    save();
  }
  /* Let the driver go. A new one, with their own name, habits and home, takes over the same taxi and whatever it was doing. */
  fireDriver() {
    if (cash < COST.driver) return;
    const old = this.driver;
    payExpense(COST.driver);
    this.driver = newDriverName(takenNames());
    this.habit = newHabit();
    this.driverAge = newDriverAge(this.habit);
    this.dependents = newDependents(this.habit);
    this.warnings = 0;
    this.warnedAt = null;
    this.record = { crashes: 0, tickets: 0, fines: 0, breakdowns: this.record.breakdowns };    // breakdowns are the taxi's
    this.meters = this.done = this.earned = 0;
    this.house = taxiHouse(this.home);
    this.spot = this.parkingSpot();
    if (this.state === "IDLE") { this.unpark(); this.goIdle(); }
    news.add(`👋 ${old} was fired. ${this.driver} now drives Taxi ${this.number}.`);
    save();
  }
  /* On the driveway of the taxi's own house */
  parkingSpot() {
    const { x, y, heading, stop, id } = this.house, c = Math.cos(heading), n = Math.sin(heading);
    const s = houseStyle(id), px = s.side * (s.w / 2 - 3.2), py = -10.5;
    return { x: x + px * c - py * n, y: y - px * n - py * c, stop };
  }
  /* No orders: fill up first if the tank isn't full, then head home */
  goIdle() {
    if (this.runs < this.rules.runs && !ice.staysHome(this)) this.goHome(); else super.goIdle();
  }
  // --- Ice storms: drivers told to stay home finish the delivery they are on, then park until the ice is gone ---
  get available() { return super.available && !ice.staysHome(this); }
  get wantsEarlyRepair() { return super.wantsEarlyRepair && !ice.staysHome(this); }
  nextPickup(order) {
    if (!ice.staysHome(this)) { super.nextPickup(order); return; }
    if (order) orders.add(order);
    super.goIdle();
  }
  /* Called when the ice arrives, or the player changes who drives */
  obeyIce() {
    if (!ice.staysHome(this) || this.service > 0 || this.pulledOver) return;
    if (this.state === "PICKUP") { this.returnOrder(); super.goIdle(); }
    else if (this.state === "HOME" && this.runs > 0) super.goIdle();
  }
  travelTo(pos) {
    const route = planDrive(this.pos, pos);
    this.mps = Car.paceOn(route);
    this.walker = new Walker(route);
    this.marker.cargo = this.state === "DELIVERY";
  }
  static paceOn(route) { return FLEET_MPS_AT_25MPH * Math.min(65, Math.max(25, route.meters / Math.max(1, route.seconds) * 2.23694)) / 25; }
  secondsBetween(from, to) {
    const route = planDrive(from, to);
    return route ? route.meters / (Car.paceOn(route) * this.rules.speed * this.weatherFactor) + lightSeconds(route) : 0;
  }
  servicePlace() { return Stations.nearestPump(this.pos); }
  get weatherFactor() { return roadFactor() * (this.state === "TOWED" ? 1 : HABITS[this.habit].speed); }
  /* Called when rain starts: a few taxis will crash if they are driving when their moment comes. */
  rainStarts() { this.crashIn = !rain.sleet && Math.random() * 100 < settings.rain.crash * HABITS[this.habit].crash ? Math.random() * 25 : null; }
  get driving() {
    return !this.marker.parked && this.service <= 0 && this.pause <= 0 && !this.pulledOver && !this.walker.atRed && !["REPAIR", "TOWED"].includes(this.state);
  }
  crash(cause = "in the rain") {
    this.crashCause = cause;
    if (ice.cold) ice.crashes++;
    this.record.crashes++;
    this.stopForTow("crash");
    news.add(`💥 ${this.driver} crashed Taxi ${this.number} ${cause}. A tow truck is on its way.`, this.marker);
  }
  /* The older the taxi, the more often it breaks down */
  static breakdownsPerHour(days) { return settings.car.breakdowns * Math.min(BREAKDOWNS.most, BREAKDOWNS.start + BREAKDOWNS.perDay * days); }
  get breakdownsPerHour() { return Car.breakdownsPerHour(this.ageDays); }
  /* Trade it in for a new one. The driver stays, and carries on with any order. */
  replace() {
    cash += this.resale - COST.car;
    this.born = day.elapsed;
    this.wear = this.record.breakdowns = 0;
    if (!["TO_SHOP", "TOWED", "REPAIR"].includes(this.state)) return;
    this.wreckLeft = 0;                                      // no need for the shop now
    this.shop = this.towedFor = null;
    Object.assign(this.marker, { wrecked: false, broken: false, towed: false });
    map.markers.add(this.marker);
    this.nextPickup();
  }
  breakDown() {
    this.record.breakdowns++;
    this.stopForTow("breakdown");
    news.add(`🔧 Taxi ${this.number} broke down (${this.driver}). A tow truck is on its way.`, this.marker);
  }
  getTicket() {
    const fine = randInt(...TICKET_COST);
    this.pulledOver = TICKET_SECONDS;
    this.police = map.addMarker({ pos: { x: this.pos.x + 9, y: this.pos.y - 9 }, emoji: "🚓", size: 18, zoomRange: [14, 34], z: 5 });
    this.record.tickets++;
    this.record.fines += fine;
    payExpense(fine);
    stats.add(this, "fines", fine);
    news.add(`🚓 ${this.driver} got a $${fine} speeding ticket in Taxi ${this.number}.`, this.marker);
  }
  stopForTow(reason) {
    this.towedFor = reason;
    this.crashIn = null;
    if (this.state === "PICKUP" || this.state === "DELIVERY") this.returnOrder();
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
    const walker = this.walker, from = this.pos, towed = this.state === "TOWED";
    super.update(dt);
    if (!towed) this.meters += dist(from, this.pos);
    this.marker.braking = this.walker.atRed;
    if (this.service <= 0) steer(this.marker, walker, dt);
  }
}

const LANDED = { size: 5, zoomRange: [5, 40] };     // drones on the pad are drawn small enough to sit side by side

class Drone extends Courier {
  constructor(base) {
    super(base, base, {
      normal: { paint: paintDrone, battery: "ok", size: 26, zoomRange: [10, 26], metres: DRONE_METERS, z: 6 },
      returning: { battery: "low" },
      service: { battery: "charging", opacity: 0.85, parked: true, ...LANDED },
      glow: "#a855f7", toDoor: true, pickupSeconds: PICKUP_SECONDS, dropOffSeconds: DROP_OFF_SECONDS
    }, settings.drone, ENERGY.charge);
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
  moveTo(base) {
    this.home = base;
    if (this.service > 0) return;                          // finish charging where it is
    this.pad = null;
    this.claimPad();
    if (this.state === "IDLE") { this.unpark(); this.goIdle(); }
    else if (this.state === "SHELTER") { this.unpark(); this.travelTo(this.spot); }
    else if (this.state === "HOME" && this.service <= 0) this.travelTo(this.spot);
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
    this.mps = FLEET_MPS_AT_25MPH;
    this.marker.cargo = this.state === "DELIVERY";
    if (dist(this.pos, pos) > 1) this.marker.heading = Math.atan2(pos.x - this.pos.x, pos.y - this.pos.y);
    this.walker = new Walker({ pts: [this.pos, pos], segs: [undefined] });
  }
  get weatherFactor() { return wind.speedFactor(this.marker.heading); }
  secondsBetween(from, to) { return dist(from, to) / (FLEET_MPS_AT_25MPH * this.rules.speed * wind.speedFactor(Math.atan2(to.x - from.x, to.y - from.y))); }
  plugged = false; queuedAt = null;                        // at a charger, and since when it has needed one: see chargers
  get wantsCharge() {
    return this.service > 0 || (this.marker.parked && this.runs < this.rules.runs && (this.state === "IDLE" || this.state === "SHELTER"));
  }
  get circling() { return !this.pad && this.service <= 0 && this.walker.finished && ["HOME", "IDLE", "SHELTER"].includes(this.state); }
  get offDuty() { return super.offDuty || this.marker.battery === "charging"; }
  /* Batteries drain faster in the cold */
  useCharge() { this.runs -= ice.cold && Math.random() < COLD_BATTERY ? 2 : 1; }

  // --- Rain: fly home, wait it out, then finish any delivery already on board ---
  nextPickup(order) {
    if (!rain.falling) { super.nextPickup(order); return; }
    if (order) orders.add(order);
    this.takeShelter();
  }
  get available() { return super.available && !rain.falling; }
  get wantsEarlyRepair() { return super.wantsEarlyRepair && !rain.falling; }
  goIdle() { this.topUp = 0; this.claimPad(); super.goIdle(); }
  unpark() {
    super.unpark();
    this.pad = null;
    const { size, zoomRange } = this.look.normal;
    Object.assign(this.marker, { battery: "ok", size, zoomRange });
  }
  idle(dt) {
    super.idle(dt);
    if (this.marker.parked) { Object.assign(this.marker, { opacity: 0.85, ...LANDED }); this.topUpAtBase(dt); }
  }
  /* Called when rain starts. Drones mid drop-off finish it first. */
  recall() {
    if (this.state === "HOME" && this.service <= 0) this.riskCrash();     // already flying back
    if (this.state === "PICKUP") this.pause = 0;                          // leave the food for someone else
    if (this.service > 0 || this.pause > 0 || this.state === "HOME" || this.state === "REPAIR") return;
    if (this.state === "DELIVERY") this.undelivered = this.order;
    if (this.state === "PICKUP") this.returnOrder();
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
    const flight = metresLeft(this.walker) / (this.mps * this.rules.speed * this.weatherFactor);
    this.crashIn = Math.random() * 100 < this.crashChance("rain") ? flight * (0.1 + 0.8 * Math.random()) : null;
  }
  /* Called when a spell of high wind starts: a few of the drones in the air will be blown down. */
  windRises() { this.windCrashIn = this.flying && Math.random() * 100 < this.crashChance("wind") ? Math.random() * 6 : null; }
  get flying() { return !this.marker.parked && this.service <= 0 && this.state !== "REPAIR"; }
  crash(cause = rain.sleet ? "in the sleet" : "in the rain") {
    if (this.hasOrder) this.returnOrder();
    stats.add(this, "crashed", 1);
    map.removeMarker(this.targetMarker);
    map.removeMarker(this.marker);
    drones.splice(drones.indexOf(this), 1);
    const title = `💥 Wreck of Drone ${this.number}`;
    wrecks.push({ left: 30, marker: map.addMarker({
      pos: this.pos, emoji: "💥", size: 24, zoomRange: [14, 48], z: 3, fixed: true,
      info: () => ({ title, status: `Crashed ${cause}, beyond repair`, rows: [["Deliveries", this.done], ["Earned", `$${commas(this.earned)}`]] })
    }) });
    news.add(`💥 Drone ${this.number} crashed ${cause} and can't be repaired.`, wrecks.at(-1).marker);
    if (tooltip.pinned === this.marker) tooltip.goTo(wrecks.at(-1).marker);     // being watched: stay with the wreck
    save();
  }
  waitOutRain(dt) {
    if (!rain.falling) {
      if (this.marker.parked && (this.launchIn -= dt) > 0) return;
      this.unpark();
      const order = this.undelivered;
      this.undelivered = null;
      if (order) this.nextDelivery(order); else this.nextPickup();
    } else if (!this.marker.parked) {
      this.pos = this.marker.pos = this.walker.advance(this.mps * this.rules.speed * this.weatherFactor * dt);
      if (this.walker.finished) Object.assign(this.marker, { parked: true, opacity: 0.85, ...LANDED });
    } else {
      this.topUpAtBase(dt);
    }
  }
  /* Top-up at the normal charging rate and price, while parked; the light turns green when full. */
  topUpAtBase(dt) {
    if (this.runs < this.rules.runs && !this.plugged) { this.marker.battery = "low"; return; }
    if (this.runs < this.rules.runs) {
      this.marker.battery = "charging";
      this.topUp += dt * this.rules.runs / SERVICE_SECONDS;
      if (this.topUp >= 1) { this.topUp -= 1; this.runs++; payExpense(this.energyPrice); stats.add(this, "energy", this.energyPrice); }
    } else {
      this.marker.battery = "ok";
    }
  }
  update(dt) {
    if (!rain.falling || this.marker.parked) this.crashIn = null;
    if (this.crashIn !== null && (this.crashIn -= dt) <= 0) { this.crash(); return; }
    if (this.windCrashIn && (this.windCrashIn -= dt) <= 0) {
      this.windCrashIn = null;
      if (this.flying) { this.crash("in high wind"); return; }
    }
    if (this.service > 0) {
      this.marker.battery = this.plugged ? "charging" : "low";
      if (!this.plugged) return;                           // waiting for a charger, or for the base to be working
    }
    this.marker.hovering = false;
    if (!this.pad && this.service <= 0 && (this.state === "HOME" || this.state === "IDLE" || (this.state === "SHELTER" && rain.falling))) {
      if (this.claimPad()) this.travelTo(this.spot);
      else {                                                 // no room anywhere: fly to the waiting place and circle
        this.wear += dt;
        this.pos = this.marker.pos = this.walker.advance(this.mps * this.rules.speed * this.weatherFactor * dt);
        this.marker.hovering = this.walker.finished;
        return;
      }
    }
    if (this.state === "SHELTER") { this.waitOutRain(dt); return; }
    super.update(dt);
    this.marker.hovering = this.pause > 0;
    const picking = this.state === "PICKUP";
    if (this.pause > 0) {                                  // box attached or released halfway
      this.marker.cargo = picking ? this.pause < PICKUP_SECONDS / 2 : this.pause > DROP_OFF_SECONDS / 2;
    }
    const near = 1 - metresLeft(this.walker) / SPOTLIGHT_METERS;
    this.marker.spotlight = !picking && this.state !== "DELIVERY" ? 0 : this.pause > 0 ? 1 : Math.max(0, near);
  }
}

const wrecks = [];                      // { left: seconds to show it, marker }

/* Short messages under the clock. Those about something on the map can be clicked to go and look at it. */
const news = {
  items: [],
  add(text, marker) { this.items.push({ text, marker, until: performance.now() + NEWS_MS }); },
  draw() {
    const el = $("news"), now = performance.now();
    if (el.matches(":hover")) for (const n of this.items) n.until = Math.max(n.until, now + 1000);     // don't vanish under the mouse
    this.items = this.items.filter(n => n.until > now).slice(-3);
    el.hidden = !this.items.length;
    if (this.shown && this.shown.length === this.items.length && this.shown.every((n, i) => n === this.items[i])) return;
    this.shown = this.items;
    el.replaceChildren(...this.items.map(({ text, marker }) => {
      const line = document.createElement(marker ? "button" : "div");
      line.textContent = text;
      if (marker) { line.title = "Go and look"; line.onclick = () => tooltip.goTo(marker); }
      return line;
    }));
  }
};
const vehiclesIn = shop => [...cars, ...drones].filter(c => c.state === "REPAIR" && c.shop === shop);

// --- HUD ---
function setStatus(text, cls) {
  setText("status", text);
  $("status").className = "status-badge status-" + cls;
}

function updateHUD() {
  setText("available-cash", commas(cash));
  setText("net-worth", commas(gross - expenses));
  setText("player-fuel", player.fuel);
  setText("player-fuel-max", settings.player.runs);
  setText("score", deliveries);
  setText("driver-count", cars.length + 1);
  setText("garage-count", garages.length);
  const full = drones.length >= landingSpots();
  setText("drone-count", `${drones.length} of ${landingSpots()}`);
  setText("btn-drone", full ? "Bases full" : `+ Drone ($${COST.drone})`);
  $("btn-drone").title = full ? "Every landing spot is taken: add a base first" : `Buy a drone ($${COST.drone})`;
  setText("base-count", bases.length);
  setText("refueling-car-count", cars.filter(c => c.offDuty).length + (player.service > 0 ? 1 : 0));
  setText("charging-drone-count", drones.filter(d => d.offDuty).length);
  setText("repair-count", [...cars, ...drones].filter(c => c.state === "REPAIR").length);
  setText("goal-dist", (dist(player.pos, goal.pos) / 1609.34).toFixed(2));

  const show = (id, on) => { $(id).style.display = on ? "inline-block" : "none"; };
  show("btn-hire", cash >= COST.car);
  show("btn-drone", cash >= COST.drone);
  show("btn-base", cash >= COST.base && drones.length >= DRONES_FOR_BASE);
  show("btn-business", cash >= COST.business);
  businesses.draw();
  jobs.draw();

  wind.draw();
  rain.drawBadge();
  ice.draw();
  orders.draw();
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
    for (let i = 0; i < extraCars; i++) addCar();
    for (let i = 0; i < droneCount; i++) drones.push(new Drone(bases[i % bases.length]));
    save();
    return;
  }

  const s = readSave();
  if (!s) return;
  ({ cash, gross, expenses, deliveries } = s);
  if (Number.isFinite(s.hour)) day.hour = s.hour;
  if (Number.isFinite(s.elapsed)) day.elapsed = s.elapsed;
  stats.restore(s.stats);
  ice.restore(s.ice);
  if (Array.isArray(s.bench)) bench.push(...s.bench.filter(b => b && b.name));
  player.fuel = Math.min(s.fuel, settings.player.runs);
  s.bases.slice(1).forEach(p => addBase(World.fromLatLng(p)));
  s.garages.forEach(p => addGarage(World.fromLatLng(p)));
  businesses.restore(s.businesses);
  for (let i = 0; i < s.cars; i++) addCar(s.taxiHouses && s.taxiHouses[i], (s.drivers && s.drivers[i]) || {});
  for (let i = 0; i < s.drones; i++) {
    const info = (s.droneInfo && s.droneInfo[i]) || {};
    drones.push(new Drone(bases[info.place] || bases[i % bases.length]));
    restoreAge(drones.at(-1), info);
  }
  spreadDrones();
  orders.cancelled = s.cancelled || 0;
  jobs.restore(s.mechanic);
  if (Array.isArray(s.baseDown)) bases.forEach((b, i) => maintenance.restore(b, s.baseDown[i]));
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
  sky.update(dt);
  orders.update(dt);
  ice.update();
  maintenance.update(dt);
  chargers.update();
  businesses.update(dt);
  jobs.update(dt);
  if (wind.update(dt)) drones.forEach(d => d.windRises());
  if (rain.update(dt)) {
    drones.forEach(d => d.recall());
    cars.forEach(c => c.rainStarts());
  }
  for (const w of [...wrecks]) {
    if ((w.left -= dt) > 0) continue;
    map.removeMarker(w.marker);
    wrecks.splice(wrecks.indexOf(w), 1);
  }
  ferry.update();
  updatePlayer(dt);
  cars.forEach(c => c.update(dt));
  [...drones].forEach(d => d.update(dt));     // a copy, since a crash removes one
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  if (jobs.game) jobs.tick(dt); else update(dt * gameSpeed);      // paused during a mini-game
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
try { setMuted(!!localStorage.getItem("food_run_muted")); } catch (e) { /* start with sound */ }

function showSettings(on) {
  if (on) { showReport(false); businesses.show(false); }
  $("settings").hidden = !on;
  $("btn-settings").setAttribute("aria-expanded", String(on));
}
function showReport(on) {
  if (on) showSettings(false);
  $("report").hidden = !on;
  $("btn-report").setAttribute("aria-expanded", String(on));
  stats.confirming = stats.toSell.car = stats.toSell.drone = null;
  stats.drawn = 0;                                           // fill it in straight away
}
$("btn-report").onclick = () => showReport($("report").hidden);
$("advice").onclick = () => showReport(true);
$("report-close").onclick = () => showReport(false);
function replaceTaxis(list) {
  for (const c of list) if (cash >= COST.car - c.resale) c.replace();
  cars.sort((a, b) => a.born - b.born);                      // the list runs from oldest to newest
  stats.drawn = 0;
  save();
}
$("replace-taxis").onclick = () => replaceTaxis(stats.worthReplacing().list);
for (const kind in KINDS) {
  const step = by => { stats.confirming = null; stats.toSell[kind] = stats.sellCount(kind) + by; stats.drawn = 0; };
  $(`less-${kind}`).onclick = () => step(-1);
  $(`more-${kind}`).onclick = () => step(1);
  $(`sell-${kind}`).onclick = () => {
    const n = stats.sellCount(kind), sure = stats.confirming;
    if (kind === "car") { review.start(cars.slice(0, n)); return; }      // decide about the drivers first
    if (n > 1 && !(sure && sure.kind === kind && sure.n === n && performance.now() < sure.until)) {     // there is no undo: ask first
      stats.confirming = { kind, n, until: performance.now() + 5000 };
      stats.toSell[kind] = n;
      stats.drawn = 0;
      return;
    }
    stats.confirming = stats.toSell[kind] = null;
    sell(drones, drones.slice(0, n));
  };
}
$("btn-settings").onclick = () => showSettings($("settings").hidden);
$("settings").querySelector(".settings-close").onclick = () => showSettings(false);
addEventListener("keydown", e => { if (e.key === "Escape") { stopPlacing(); showSettings(false); showReport(false); businesses.show(false); tooltip.unpin(); } });

// A bigger or smaller tank counts straight away, except for anyone already due a stop.
settings.buildPanel($("settings"), (who, change) => {
  const adjust = runs => runs > 0 ? Math.max(1, runs + change) : runs;
  if (who === "player") player.fuel = adjust(player.fuel);
  else (who === "car" ? cars : drones).forEach(c => { c.runs = adjust(c.runs); });
});

listenToCard();
businesses.listen();
jobs.listen();
review.listen();
ice.listen();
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
$("btn-hire").onclick = buyCar;
$("btn-drone").onclick = buyDrone;
$("btn-base").onclick = buyBase;
$("btn-zoom-in").onclick = () => map.zoomAt(1.5);
$("btn-zoom-out").onclick = () => map.zoomAt(1 / 1.5);
$("btn-follow").onclick = () => { tooltip.unpin(); following = true; map.setCenter(player.pos); };
$("speedSlider").oninput = e => {
  gameSpeed = parseFloat(e.target.value);
  setText("speedVal", gameSpeed.toFixed(1));
};
map.drawGround = (g, m) => { sky.drawGround(g, m); rain.drawShadows(g, m); };
map.drawSky = (g, m) => { sky.drawAbove(g, m); rain.drawDrops(g, m); ice.drawSky(g, m); };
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
  const m = map.addMarker({ pos: light, light, heading: light.axis, paint: paintLight, size: 42, zoomRange: [24, 90], z: 1, fixed: true, info: () => lightInfo(light) });
  Object.defineProperty(m, "minScale", { get: () => settings.lights.on ? 0.1 : Infinity });   // hidden when switched off
}
for (const shop of Shops.list) {
  map.addMarker({ pos: { x: shop.x + 14, y: shop.y + 11 }, shop, paint: paintShopCount, size: 14, zoomRange: [16, 56], z: 3 });
}
ferry.setUp();
setUpGame();
for (let i = Math.max(4, (cars.length + drones.length) * day.demand); i > 0; i--) orders.create();   // some orders are already in
if (player.fuel <= 0) spawnGasStation(); else spawnFood();
requestAnimationFrame(frame);
