/* Player-adjustable rules, remembered between visits. game.js reads `settings`. */

const SETTING_LIMITS = {                 // [min, max, step]
  speed: [0.2, 3, 0.1],                  // multiple of the normal speed
  range: [0.5, 10, 0.5],                 // miles
  runs: [1, 20, 1],                      // deliveries before refuelling or recharging
  repair: [0.1, 5, 0.1],                 // hours on the job before a repair
  day: [6, 120, 6],                      // minutes of play for 24 hours on the clock
  breakdowns: [0, 3, 0.5],               // multiple of the normal number
  tickets: [0, 3, 0.5],                  // multiple of the normal number
  amount: [0.2, 3, 0.1],                 // multiple of the normal number of orders
  droneCrash: [0, 20, 0.5],              // percent
  lightning: [0, 5, 0.1],                // percent
  crash: [0, 20, 1],                     // percent
  flat: [0, 20, 1], perMile: [0.5, 5, 0.5],          // dollars
  every: [1, 10, 1],                     // days on the clock between ice storms, on average
  messy: [0, 100, 5], pets: [0, 100, 5], // percent
  minutes: [0.5, 5, 0.5],                // of play
  maintenance: [0, 3, 0.5],              // multiple of the normal amount
  wait: [2, 30, 1],                      // minutes of play between repair jobs offered to the player
  stays: [4, 60, 4],                     // days on the clock before a mechanic quits, on average
  on: [0, 1, 1],                         // switch
  max: [5, 60, 5]                        // mph
};
const SETTING_DEFAULTS = {
  player: { speed: 1, range: 5, runs: 5 },
  car: { speed: 1, range: 5, runs: 5, repair: 1, breakdowns: 1, tickets: 1 },
  drone: { speed: 1, range: 5, runs: 3, repair: 1, maintenance: 1 },
  jobs: { on: 1, wait: 5, maintenance: 1 },
  mechanics: { stays: 16 },
  rides: { on: 1, flat: 8, perMile: 1, pets: 15 },
  wash: { on: 1, messy: 20, minutes: 2.5 },
  packages: { on: 1 },
  orders: { amount: 1, day: 24 },
  wind: { on: 1, max: 30, droneCrash: 1 },
  rain: { on: 1, droneCrash: 0.5, lightning: 0.2, crash: 3 },
  ice: { on: 1, every: 4, crash: 4 },
  garages: { on: 1 },
  donations: { on: 1 },
  crowds: { on: 1 },
  closures: { on: 1 },
  clouds: { on: 1 },
  lights: { on: 1 }
};
const SETTING_GROUPS = [
  ["player", "🚗 Your car", { speed: "Speed", range: "Max distance to next order", runs: "Refuel after" }],
  ["car", "🚖 Taxis", { speed: "Speed", range: "Max range from garage", runs: "Full tank or battery lasts about", repair: "Repairs after",
    breakdowns: "Breakdowns", tickets: "Speeding tickets" }],
  ["garages", "🏬 Garages", { on: "Put the free one for a new taxi at the best spot, without asking me" }],
  ["drone", "🚁 Drones", { speed: "Speed", range: "Max range from base", runs: "Full battery lasts about", repair: "Repairs after", maintenance: "Base maintenance" }],
  ["jobs", "🔧 Hands-on jobs", { on: "Offer me repairs to do myself", wait: "Repair offers at most every", maintenance: "Repairs at my businesses and garages" }],
  ["mechanics", "🧑‍🔧 Mechanics", { stays: "One stays with you for about" }],
  ["rides", "🧍 Passengers", { on: "Taxi rides", flat: "Everyday rides: flat fee", perMile: "Everyday rides: plus, for each mile", pets: "Passengers who bring a pet" }],
  ["wash", "🧽 Car washes", { on: "Taxis get dirty and need washing", messy: "Passengers who leave a mess", minutes: "A wash takes about" }],
  ["packages", "📦 Special packages", { on: "v3 and newer drones carry urgent packages" }],
  ["orders", "🕒 Clock and orders", { amount: "Number of orders", day: "Length of a day" }],
  ["wind", "💨 Wind", { on: "Wind affects drones", max: "Maximum wind speed", droneCrash: "Drone crash chance per spell of high wind (5 days old; older ones crash more)" }],
  ["rain", "🌧️ Rain", { on: "Rain showers", droneCrash: "Drone crash chance per shower (5 days old; older ones crash more)", lightning: "Lightning strike chance per shower, for each drone in the air", crash: "Taxi crash chance per shower" }],
  ["ice", "🧊 Ice storms", { on: "Ice storms", every: "About one every", crash: "Taxi crash chance per minute on the ice" }],
  ["donations", "💝 Charity", { on: "Charities ask for donations" }],
  ["crowds", "🎪 Crowds", { on: "Crowds gather at landmarks" }],
  ["closures", "🚴 Races and parades", { on: "Close the main highway now and then" }],
  ["clouds", "☁️ Clouds", { on: "Clouds drift over by day and dim solar panels" }],
  ["lights", "🚦 Traffic lights", { on: "Cars stop at red lights" }]
];

const settings = (() => {
  const KEY = "food_run_settings_v1";
  const values = structuredClone(SETTING_DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    for (const who in values) for (const what in values[who]) {
      const v = saved[who] && saved[who][what], [min, max] = SETTING_LIMITS[what];
      if (Number.isFinite(v)) values[who][what] = Math.min(max, Math.max(min, v));
    }
  } catch (e) { /* unreadable: keep the defaults */ }

  const store = () => {
    try { localStorage.setItem(KEY, JSON.stringify(values)); } catch (e) { /* not remembered */ }
  };
  const show = (what, v) => what === "on" ? (v ? "On" : "Off") : what === "max" ? `${v} mph` : ["speed", "amount", "breakdowns", "tickets", "maintenance"].includes(what) ? `${v.toFixed(1)}x`
    : ["crash", "droneCrash", "lightning", "messy", "pets"].includes(what) ? `${v}%`
    : what === "flat" || what === "perMile" ? `$${v.toFixed(2)}`
    : what === "every" || what === "stays" ? `${v} day${v === 1 ? "" : "s"}`
    : ["day", "wait", "minutes"].includes(what) ? `${v} min`
    : what === "repair" ? (v < 1 ? `${Math.round(v * 60)} min` : `${v.toFixed(1)} hr`) + " of play"
    : what === "range" ? `${v.toFixed(1)} mi` : `${v} deliver${v === 1 ? "y" : "ies"}`;

  /* onRunsChange(who, difference) lets the game adjust fuel already in use. */
  function buildPanel(panel, onRunsChange) {
    const body = panel.querySelector(".settings-body"), refresh = [];
    function set(who, what, v) {
      const change = v - values[who][what];
      values[who][what] = v;
      if (what === "runs" && change) onRunsChange(who, change);
    }
    for (const [who, title, rows] of SETTING_GROUPS) {
      const group = document.createElement("fieldset"), legend = document.createElement("legend");
      legend.textContent = title;
      group.append(legend);
      for (const what in rows) {
        const label = document.createElement("label"), name = document.createElement("span");
        const value = document.createElement("strong"), input = document.createElement("input");
        name.textContent = rows[what];
        const isSwitch = what === "on";
        input.type = isSwitch ? "checkbox" : "range";
        input.autocomplete = "off";
        [input.min, input.max, input.step] = SETTING_LIMITS[what];
        input.dataset.setting = `${who}.${what}`;
        const update = () => {
          if (isSwitch) input.checked = !!values[who][what];
          else input.value = values[who][what];
          value.textContent = show(what, values[who][what]);
          if (!isSwitch) input.setAttribute("aria-valuetext", value.textContent);
        };
        input.oninput = () => { set(who, what, isSwitch ? Number(input.checked) : Number(input.value)); update(); store(); };
        refresh.push(update);
        update();
        label.append(name, value, input);
        group.append(label);
      }
      body.append(group);
    }
    panel.querySelector(".settings-reset").onclick = () => {
      for (const who in values) for (const what in values[who]) set(who, what, SETTING_DEFAULTS[who][what]);
      refresh.forEach(f => f());
      store();
    };
  }
  return { ...values, buildPanel };
})();
