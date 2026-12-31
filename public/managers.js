/* The Managers tab of the report: how good the player's managers are, how they are doing, and hiring better ones away from competitors.
   The managers themselves are in manager.js, washmanager.js, dronemanager.js, fleetmanager.js, stationmanager.js and mechanicmanager.js. */

const MANAGER_LUCK = 0.3;                            // the chance that one who just comes along has 4 or 5 stars
const USUAL_MANAGER = 3;                             // stars. Everything works as it does without counting them.
/* What 1 to 5 stars do. yes: times the usual chance that a chef or an attendant takes the job. wait: times the usual time between two things they do.
   refill: what they buy more of when they restock: anything this low. late: hours they leave a car wash closed after it has run out,
   a taxi without a driver, or a gas station without an attendant. With 0 they restock as soon as something is that low, so it never closes, and hire at once. price: what they pay for supplies, as a share of the usual.
   replaces: the share of crashed drones they replace. applicants: how many drivers they see before they pick one.
   warned: the chance that a driver takes their warning to heart. The player's own warnings have the usual chance: see drivers.js */
const MANAGER_SKILL = {
  share: [0.03, 0.04, 0.05, 0.06, 0.07],             // their pay: of the income of what they manage
  yes: [0.6, 0.8, 1, 1.25, 1.6],
  wait: [6, 3, 1, 0.7, 0.4],
  refill: [0.03, 0.08, 0.15, 0.15, 0.15],
  late: [6, 3, 1, 0, 0],
  price: [1, 1, 1, 0.95, 0.9],
  replaces: [0.6, 0.7, 0.8, 0.9, 1],
  applicants: [1, 2, 3, 4, 5],
  warned: [0.15, 0.2, 0.25, 0.32, 0.4]
};
const skillOf = (hired, what) => MANAGER_SKILL[what][hired.stars - 1];
const payOf = hired => MANAGER_SKILL.share[(hired ? hired.stars : USUAL_MANAGER) - 1];
const percentText = share => `${Math.round(share * 100)}%`;
const managerCut = hired => hired ? percentText(payOf(hired)) : `${percentText(MANAGER_SKILL.share[0])} to ${percentText(MANAGER_SKILL.share[4])}, by their stars,`;
const starText = n => "★".repeat(n) + "☆".repeat(5 - n);
const starsOf = saved => Number.isInteger(saved) && saved >= 1 && saved <= 5 ? saved : USUAL_MANAGER;
/* Name and stars for a new one: `who`, or whoever comes along */
const newManager = who => who ? { name: who.name, stars: who.stars } : { name: chefs.newName(), stars: Math.random() < MANAGER_LUCK ? randInt(4, 5) : randInt(1, 3) };

const MANAGER_STAYS_DAYS = 2 * CHEF_STAYS_DAYS;       // on average, on the game clock
const MANAGER_CHECK_HOURS = 0.25;

const MANAGERS_LISTED = 2;                           // competitors' managers for each job. One of them always has 5 stars.
const TAXI_RIVALS = ["Checkered Cab Co.", "Gold Star Taxi", "Bayside Rides", "Metro Wheels", "Sunny Cab", "Roadrunner Taxi"];
const GARAGE_RIVALS = ["Ace Auto Repair", "Wrench & Sons", "Quick Lane Motors", "Bay 9 Garage", "Honest Hank's", "Turbo Tire & Lube"];
const DRONE_RIVALS = ["SkyHop Couriers", "Featherweight Air", "Bluebird Drones", "Rotor & Sons", "Cloudline Delivery", "Kitehawk Express"];

const managers = {
  roles: {
    restaurants: { icon: "🍽️", name: "Restaurants", job: "restaurant manager", boss: manager, has: () => poach.mine().length, needs: "a restaurant",
      rivals: () => Restaurants.list.filter(r => !r.owned).map(r => r.name),
      income: () => poach.mine().reduce((sum, b) => sum + businesses.perDay(b), 0),
      does: s => `Chefs say yes ${MANAGER_SKILL.yes[s - 1]}× as often` },
    washes: { icon: "🧽", name: "Car washes", job: "car wash manager", boss: washManager, has: () => washManager.mine().length, needs: "a car wash",
      rivals: () => CarWashes.list.filter(w => !w.owned).map(w => w.name),
      income: () => washManager.mine().reduce((sum, b) => sum + businesses.perDay(b), 0),
      does: s => MANAGER_SKILL.late[s - 1] ? `Restocks ${MANAGER_SKILL.late[s - 1]}h after running out` : `Never runs out, ${Math.round((1 - MANAGER_SKILL.price[s - 1]) * 100)}% off supplies` },
    drones: { icon: "🚁", name: "Drones", job: "drone manager", boss: droneManager, has: () => drones.length + hangar.crashed.length, needs: "a drone",
      rivals: () => DRONE_RIVALS,
      income: () => stats.totals("drone").pay,
      does: s => `Replaces ${percentText(MANAGER_SKILL.replaces[s - 1])} of crashed drones` },
    drivers: { icon: "🚖", name: "Drivers", job: "fleet manager", boss: fleetManager, has: () => fleetManager.mine().length, needs: "a taxi with a driver",
      rivals: () => TAXI_RIVALS,
      income: () => fleetManager.income(),
      does: s => `${MANAGER_SKILL.applicants[s - 1] > 1 ? `Best of ${MANAGER_SKILL.applicants[s - 1]} drivers` : "First driver"} ${MANAGER_SKILL.late[s - 1] ? `after ${MANAGER_SKILL.late[s - 1]}h` : "at once"}, warnings ${percentText(MANAGER_SKILL.warned[s - 1])}` },
    stations: { icon: "⛽", name: "Gas stations", job: "gas station manager", boss: stationManager, has: () => stationManager.mine().length, needs: "a gas station",
      rivals: () => { const named = Stations.list.filter(s => !s.owned && s.name).map(s => s.name); return named.length >= MANAGERS_LISTED ? named : STATION_NAMES; },
      income: () => stationManager.mine().reduce((sum, b) => sum + businesses.perDay(b), 0),
      does: s => `Hires ${MANAGER_SKILL.late[s - 1] ? `after ${MANAGER_SKILL.late[s - 1]}h` : "at once"}, yes ${MANAGER_SKILL.yes[s - 1]}× as often` },
    mechanics: { icon: "🧑‍🔧", name: "Mechanics", job: "mechanic manager", boss: mechanicManager, has: () => jobs.mostMechanics, needs: "a drone or 10 taxis",
      rivals: () => GARAGE_RIVALS, pay: hired => mechanicManager.pay(hired),
      does: s => `Replaces ${MANAGER_SKILL.late[s - 1] ? `after ${MANAGER_SKILL.late[s - 1]}h` : "at once"}${MECHANIC_MANAGER_KEEPS[s - 1] > 1 ? `, they stay ${MECHANIC_MANAGER_KEEPS[s - 1]}× as long` : ""}` }
  },
  quits: {}, checkAt: 0,                             // quits: by role, who left and has not been replaced: { name, stars, stayed }, until the warning is closed
  market: [], refillAt: {}, asked: new Map(), told: "", rows: new Map(),       // market: { name, role, place, stars }. asked: name -> when they said no

  update() {
    const hours = day.elapsed - this.checkAt;
    if (hours < MANAGER_CHECK_HOURS) return;
    this.checkAt = day.elapsed;
    for (const role in this.roles) {
      if (this.roles[role].boss.hired) delete this.quits[role];
      if (this.roles[role].boss.hired && Math.random() < Math.min(1, hours) / 24 / MANAGER_STAYS_DAYS) this.quit(role);
    }
  },
  quit(role) {
    const { boss, job } = this.roles[role], { name, stars, since } = boss.hired, stayed = manager.time(since);
    boss.hired = null;
    boss.sureUntil = 0;
    this.quits[role] = { name, stars, stayed };
    news.add(`👋 ${this.roles[role].icon} ${name} quit as your ${job} after ${stayed}!`);
    save();
  },
  /* The warning at the right stays until it is closed, or there is a new one */
  drawWarning() {
    const list = Object.keys(this.roles).filter(r => this.quits[r] && !this.roles[r].boss.hired), n = list.length;
    $("no-manager").hidden = !n;
    if (!n) return;
    setText("no-manager-text", `🧑‍💼 ${list.map(r => this.roles[r].icon).join(" ")} ${n === 1 ? `Your ${this.roles[list[0]].job} quit` : `${n} of your managers quit`}`);
    fillRows("no-manager-rows", list.map(r => { const { name, stars, stayed } = this.quits[r]; return [`${this.roles[r].icon} ${name} ${starText(stars)}`, `${n > 1 ? `${this.roles[r].job}, ` : ""}after ${stayed}`]; }));
  },

  fill() {
    for (const role in this.roles) {
      const here = () => this.market.filter(m => m.role === role);
      if (here().length >= MANAGERS_LISTED || day.elapsed < (this.refillAt[role] || 0)) continue;
      while (here().length < MANAGERS_LISTED) {
        const used = here().map(m => m.place), all = this.roles[role].rivals().filter(n => n && !used.includes(n));
        let name;
        do name = chefs.newName(); while (this.market.some(m => m.name === name));
        this.market.push({ name, role, place: all[Math.floor(Math.random() * all.length)] || "A competitor", stars: here().some(m => m.stars === 5) ? randInt(3, 4) : 5 });
      }
    }
  },
  /* Hours until this one can be asked again */
  wait(m) { return this.asked.has(m.name) ? Math.max(0, this.asked.get(m.name) + OFFER_GAP_HOURS - day.elapsed) : 0; },
  offer(m) {
    const role = this.roles[m.role], { boss } = role, price = OFFER_PRICE[m.stars], old = boss.hired;
    if (cash < price || this.wait(m) || !role.has() || old && old.stars >= m.stars) return;
    if (Math.random() >= OFFER_LUCK[m.stars]) {
      this.asked.set(m.name, day.elapsed);
      this.told = `🙅 ${m.name} turned you down. You can ask again in ${OFFER_GAP_HOURS} hours.`;
    } else {
      payExpense(price);
      this.market = this.market.filter(o => o !== m);
      this.refillAt[m.role] = day.elapsed + NEW_REGIONAL_HOURS;
      boss.hired = null;
      boss.hire(m);
      this.told = `🎉 ${m.name} left ${m.place} to work for you${old ? `, and ${old.name} was let go` : ""}.`;
    }
    save();
    this.draw();
  },

  // --- On screen ---
  draw() {
    this.fill();
    manager.draw(true); washManager.draw(true); droneManager.draw(true); fleetManager.draw(true); stationManager.draw(true); mechanicManager.draw(true);
    if (!this.renaming) fillRows("managers-now", Object.values(this.roles).map(({ icon, name, boss: { hired }, income, pay, does }) => hired
      ? [`${icon} ${name}`, `🧑‍💼 ${icon} ${hired.name}`, starText(hired.stars), does(hired.stars), manager.time(hired.since), pay ? `$${commas(pay(hired))} a day` : `${percentText(payOf(hired))}: $${commas(Math.round(income() * payOf(hired)))} a day`, `$${commas(Math.floor(hired.cost))}`]
      : [`${icon} ${name}`, "Nobody", "–", "–", "–", "–", "–"]));
    this.addPens();
    setText("managers-told", this.told);
    for (const [m, tr] of this.rows) if (!this.market.includes(m)) { tr.remove(); this.rows.delete(m); }
    const order = Object.keys(this.roles);
    [...this.market].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || b.stars - a.stars).forEach((m, i) => {
      const tr = this.rows.get(m) || this.addRow(m), b = tr.querySelector("button"), role = this.roles[m.role], { hired } = role.boss, price = OFFER_PRICE[m.stars], wait = this.wait(m);
      const noGain = hired && hired.stars >= m.stars, text = wait ? `Ask in ${Math.ceil(wait)}h` : !role.has() ? "Not needed" : noGain ? "No better" : `Offer $${commas(price)}`;
      if (b.textContent !== text) b.textContent = text;
      b.disabled = wait > 0 || !role.has() || noGain || cash < price;
      b.title = !role.has() ? `You need ${role.needs} first` : noGain ? `${hired.name} already has ${hired.stars} stars` : cash < price ? "Not enough money" : `You only pay if they say yes${hired ? `. ${hired.name} would be let go` : ""}`;
      if ($("managers-rows").children[i] !== tr) $("managers-rows").insertBefore(tr, $("managers-rows").children[i] || null);
    });
  },
  /* A pencil next to each manager's name, to change it. The table stays as it is until that is done. */
  renaming: null,
  addPens() {
    Object.values(this.roles).forEach(({ boss, job }, i) => {
      const td = $("managers-now").rows[i].cells[1];
      if (!boss.hired || td.querySelector("button")) return;
      const pen = document.createElement("button");
      pen.className = "pen"; pen.textContent = "✎"; pen.title = pen.ariaLabel = `Change your ${job}'s name`;
      pen.onclick = () => this.startRename(boss, td, pen.title);
      td.append(pen);
    });
  },
  startRename(boss, td, label) {
    const input = document.createElement("input"), who = boss.hired;
    this.renaming = who;
    Object.assign(input, { value: who.name, maxLength: 24, ariaLabel: label, autocomplete: "off", spellcheck: false });
    const end = keep => {
      if (this.renaming !== who) return;
      this.renaming = null;                          // first, as taking the box away fires blur
      const name = input.value.trim().replace(/\s+/g, " ");
      if (keep && name) { who.name = name; save(); }
      delete $("managers-now").dataset.key;          // so that the table is made again
      this.draw();
    };
    input.onblur = () => end(true);
    input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") end(e.key === "Enter"); };      // Escape would close the report too
    td.replaceChildren(input);
    input.focus(); input.select();
  },
  addRow(m) {
    const tr = document.createElement("tr"), b = document.createElement("button"), role = this.roles[m.role];
    for (const [text, cls] of [[`🧑‍💼 ${role.icon} ${m.name}`, ""], [m.place, ""], [`${role.icon} ${role.name}`, ""], [starText(m.stars), "stars"], [role.does(m.stars), "skill"], [role.pay ? `$${role.pay(m)} a day` : percentText(payOf(m)), ""], [`${Math.round(OFFER_LUCK[m.stars] * 100)}%`, ""]]) {
      const td = tr.insertCell();
      td.textContent = text; td.className = cls;
    }
    const last = tr.insertCell();
    last.className = "do";
    last.append(b);
    b.onclick = () => this.offer(m);
    this.rows.set(m, tr);
    return tr;
  },
  /* On the tab of what they manage: who it is, and the way here */
  drawLink(tab) {
    const role = this.roles[tab];
    $("manager-link").hidden = !role;
    if (!role) return;
    const { hired } = role.boss;
    setText("manager-link-text", hired ? `🧑‍💼 ${role.icon} Managed by ${hired.name} ${starText(hired.stars)}` : `🧑‍💼 ${role.icon} No ${role.job}`);
    setText("manager-link-go", hired ? "See how they're doing" : "Hire one");
  },
  listen() {
    $("no-manager-close").onclick = () => { this.quits = {}; this.drawWarning(); save(); };
    $("no-manager-find").onclick = () => {
      showReport(true);
      staff.show("managers");
      const panel = $("report");                     // down to the first job without one
      const row = ["manager", "wash-manager", "drone-manager", "fleet-manager", "station-manager", "mechanic-manager"].map($).find((el, i) => this.quits[Object.keys(this.roles)[i]] && !Object.values(this.roles)[i].boss.hired);
      if (row) panel.scrollTop += row.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
    };
    /* Straight to the report of the one who manages what this tab is about */
    $("manager-link-go").onclick = () => {
      const report = $({ restaurants: "manager-report", washes: "wash-manager-report", drones: "drone-manager-report", drivers: "fleet-manager-report", stations: "station-manager-report", mechanics: "mechanic-manager-report" }[staff.tab]);
      staff.show("managers");
      if (report.hidden) return;
      for (const id of ["manager-report", "wash-manager-report", "drone-manager-report", "fleet-manager-report", "station-manager-report", "mechanic-manager-report"]) $(id).open = $(id) === report;      // only that one
      const panel = $("report");
      panel.scrollTop += report.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
    };
    setText("managers-note", `Managers take 1% more of the income for each star: ${percentText(MANAGER_SKILL.share[0])} with one, ${percentText(MANAGER_SKILL.share[4])} with five. A mechanic manager gets $${MECHANIC_MANAGER_PAY} a day for each star instead. One who just comes along has a ${MANAGER_LUCK * 100}% chance of 4–5 stars. Competitors' managers cost money only if they say yes, and take the place of the one you have. After a no, you can ask again in ${OFFER_GAP_HOURS} hours. Managers quit after about ${MANAGER_STAYS_DAYS} days on average.`);
  },
  toSave() { return { quits: this.quits, market: this.market, refillAt: this.refillAt, asked: [...this.asked].filter(([, at]) => at + OFFER_GAP_HOURS > day.elapsed) }; },
  restore(s) {
    if (!s) return;
    const text = v => typeof v === "string" && v.length > 0;
    if (Array.isArray(s.market)) this.market = s.market.filter(m => m && text(m.name) && text(m.place) && this.roles[m.role] && OFFER_PRICE[m.stars]).map(({ name, role, place, stars }) => ({ name, role, place, stars }));
    for (const role in this.roles) if (s.refillAt && Number.isFinite(s.refillAt[role])) this.refillAt[role] = s.refillAt[role];
    for (const role in this.roles) { const q = s.quits && s.quits[role]; if (q && text(q.name) && text(q.stayed) && starsOf(q.stars) === q.stars) this.quits[role] = q; }
    if (Array.isArray(s.asked)) this.asked = new Map(s.asked.filter(a => Array.isArray(a) && text(a[0]) && Number.isFinite(a[1])));
  }
};
