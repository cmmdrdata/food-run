/* Attendants at the player's gas stations, one for each: they fill up and charge the player's cars faster, wipe some of the dirt off meanwhile,
   and bring in more customers. How much depends on their stars. The Gas stations tab of the report, and hiring them away from competitors. */

/* For 1 to 5 stars. share: their pay, of the station's income. customers: how much more it takes in. time: to fill up, as a share of the usual.
   wipe: dirt they take off at each stop, where 1 is a taxi that needs a wash */
const ATTENDANT_SKILL = {
  share: [0.02, 0.04, 0.06, 0.08, 0.1],
  customers: [0, 0.05, 0.1, 0.15, 0.2],
  time: [0.9, 0.8, 2 / 3, 0.6, 0.5],
  wipe: [0.02, 0.04, 0.06, 0.08, 0.1]
};
const ATTENDANT_LUCK = 0.3;                          // the chance that one who just comes along has 4 or 5 stars
const ATTENDANT_STAYS_DAYS = 16;                     // on average, on the game clock
const ATTENDANT_TRIAL_HOURS = 12;                    // how long a new one gets before being fired
const ATTENDANT_PRICE = { 3: 100, 4: 200, 5: 300 };  // to hire one away from a competitor, by stars. Paid only if they say yes
const ATTENDANTS_LISTED = 4;                         // competitors' attendants. A full list has at least one with 5 stars.

/* On each of the player's stations: attendant { name, stars, since, cost, served }, and attendantQuit { name, stars, stayed } until the warning is closed */
const attendants = {
  market: [], refillAt: 0, asked: new Map(), told: "", target: null, checkAt: 0, rows: new Map(),       // market: { name, place, stars }

  mine: () => businesses.list.filter(b => b.kind === "station"),
  skill: (b, what) => ATTENDANT_SKILL[what][b.attendant.stars - 1],
  /* The part of the station's income that goes to them */
  share(b) { return b.owned && b.attendant ? this.skill(b, "share") : 0; },
  /* How many times the usual income */
  draws(b) { return b.owned && b.attendant ? 1 + this.skill(b, "customers") : 1; },
  timeAt(b) { return b && b.attendant ? this.skill(b, "time") : 1; },
  /* One of the player's taxis starts to fill up here. Returns how long it takes, as a share of the usual. */
  serve(c) {
    const b = c instanceof Car && this.mine().find(b => b.attendant && dist(b, c.pos) < 20);
    if (!b) return 1;
    b.attendant.served++;
    if (!c.messy && !c.spill) {                      // those take a real wash
      const off = this.skill(b, "wipe"), grime = Math.min(c.grime, off);
      c.grime -= grime;
      if (c.carried) c.washedAt = Math.min(day.elapsed, c.washedAt + (off - grime) * WASH_EVERY_HOURS);
    }
    return this.timeAt(b);
  },
  newName() {
    let name;
    do name = chefs.newName(); while (this.market.some(m => m.name === name) || this.mine().some(b => b.attendant && b.attendant.name === name));
    return name;
  },

  // --- Hiring, firing and quitting ---
  seat(b, name, stars) { b.attendant = { name, stars, since: day.elapsed, cost: 0, served: 0 }; b.attendantQuit = null; b.attendantOwed = 0; b.noHelpSince = null; },
  trial: b => b.attendant ? Math.max(0, b.attendant.since + ATTENDANT_TRIAL_HOURS - day.elapsed) : 0,
  /* What the button says: [text, off, sure] */
  button(b) {
    if (!b.attendant) return ["Hire an attendant", false, false];
    if (b.attendant.stars >= 4) return ["Doing great", true, false];
    const wait = this.trial(b), sure = businesses.asked(b);
    return wait ? [`On trial, ${Math.ceil(wait)}h`, true, false] : [sure ? "Click again" : "Fire and hire", false, sure];
  },
  /* Whoever comes along, instead of the one who is there now after a second click */
  replace(b) {
    if (!b.owned || b.kind !== "station" || this.button(b)[1]) return;
    if (b.attendant && !businesses.asked(b)) { businesses.buying = { place: b, until: performance.now() + 5000 }; return; }
    businesses.buying = null;
    const old = b.attendant && b.attendant.name, stars = Math.random() < ATTENDANT_LUCK ? randInt(4, 5) : randInt(1, 3);
    this.seat(b, this.newName(), stars);
    news.add(`${stars >= 4 ? "🎉" : "🧑‍🔧"} ${old ? `${old} was fired. ` : ""}${b.attendant.name} is the new attendant at ${b.name}: ${starText(stars)}`, b);
    save();
  },
  quit(b) {
    const { name, stars, since } = b.attendant, stayed = manager.time(since);
    b.attendant = null;
    b.attendantQuit = { name, stars, stayed };
    b.noHelpSince = day.elapsed;
    const { hired } = stationManager, late = hired ? skillOf(hired, "late") : 0;
    news.add(`👋 ${name} quit as attendant at ${b.name} after ${stayed}!${hired ? ` ${hired.name} will look for a new one${late ? ` in about ${hoursText(late)}` : " now"}.` : ""}`, b);
    save();
  },
  update() {
    const hours = day.elapsed - this.checkAt;
    if (hours < 0.25) return;
    this.checkAt = day.elapsed;
    for (const b of this.mine()) if (b.attendant && Math.random() < Math.min(1, hours) / 24 / ATTENDANT_STAYS_DAYS) this.quit(b);
  },

  // --- Competitors' attendants ---
  fill() {
    if (this.market.length >= ATTENDANTS_LISTED || day.elapsed < this.refillAt) return;       // the place of one who was hired stays empty for a day
    const named = [...new Set(Stations.list.filter(s => !s.owned && s.name).map(s => s.name))], places = named.length < ATTENDANTS_LISTED ? [...named, ...STATION_NAMES] : named;
    while (this.market.length < ATTENDANTS_LISTED) {
      const free = places.filter(p => !this.market.some(m => m.place === p)), from = free.length ? free : places;
      this.market.push({ name: this.newName(), place: from[Math.floor(Math.random() * from.length)] , stars: this.market.some(m => m.stars === 5) ? randInt(3, 4) : 5 });
    }
  },
  wait(m) { return this.asked.has(m.name) ? Math.max(0, this.asked.get(m.name) + OFFER_GAP_HOURS - day.elapsed) : 0; },
  /* Where the next one goes: what the player picked, or else one without an attendant, or the one with the fewest stars */
  get goesTo() {
    const mine = this.mine(), stars = b => b.attendant ? b.attendant.stars : 0;
    return mine.includes(this.target) ? this.target : mine.reduce((a, b) => !a || stars(b) < stars(a) ? b : a, null);
  },
  /* The gas station manager makes offers too: for a station they pick, and with their own luck */
  offer(m, b = this.goesTo, luck = 0) {
    const price = ATTENDANT_PRICE[m.stars];
    if (!b || cash < price || this.wait(m) || b.attendant && b.attendant.stars >= m.stars) return;
    if (Math.random() >= OFFER_LUCK[m.stars] * (luck || 1)) {
      this.asked.set(m.name, day.elapsed);
      this.told = `🙅 ${m.name} turned ${luck ? `the job at ${b.name}` : "you"} down. You can ask again in ${OFFER_GAP_HOURS} hours.`;
    } else {
      const old = b.attendant && b.attendant.name;
      payExpense(price);
      this.market = this.market.filter(o => o !== m);
      this.refillAt = day.elapsed + NEW_REGIONAL_HOURS;
      this.seat(b, m.name, m.stars);
      if (b === this.target) this.target = null;
      this.told = `🎉 ${m.name} left ${m.place} to work at ${b.name}${old ? `, and ${old} was let go` : ""}.`;
      if (luck) news.add(`🎉 ${m.name} left ${m.place} to work at ${b.name}: ${starText(m.stars)}`, b);
    }
    save();
    staff.draw();
  },

  // --- On screen ---
  effects: s => `Fills up in ${Math.round(SERVICE_SECONDS * ATTENDANT_SKILL.time[s - 1])}s, +${Math.round(ATTENDANT_SKILL.customers[s - 1] * 100)}% customers, wipes off ${Math.round(ATTENDANT_SKILL.wipe[s - 1] * 100)}% dirt`,
  /* For the station's card */
  infoRows(b) {
    if (!b.owned || b.kind !== "station") return [];
    const a = b.attendant;
    return a ? [["Attendant", a.name], ["Their stars", starText(a.stars)], ["Fills up in", `${Math.round(SERVICE_SECONDS * this.timeAt(b))}s instead of ${SERVICE_SECONDS}s`], ["Attendant's cut", percentText(this.share(b))]] : [["Attendant", "None"]];
  },
  summary(list) {
    if (!list.length) return "You don't have a gas station yet. Buy one from its card on the map, or open one with + Business.";
    const sum = f => list.reduce((s, b) => s + f(b), 0), with_ = list.filter(b => b.attendant).length, served = sum(b => b.attendant ? b.attendant.served : 0);
    return `${list.length} gas station${list.length === 1 ? "" : "s"}, ${with_ || "none"} with an attendant: about $${commas(Math.round(sum(staff.income)))} a day.${served ? ` Your attendants have filled up ${commas(served)} of your taxis.` : ""}`;
  },
  note: () => `An attendant takes ${percentText(ATTENDANT_SKILL.share[0])} of the station's income for each star. They fill up or charge your cars faster, wipe some of the dirt off your taxis meanwhile, and bring in more customers. One who just comes along has a ${ATTENDANT_LUCK * 100}% chance of 4–5 stars. They quit after about ${ATTENDANT_STAYS_DAYS} days on average.`,
  draw(on) {
    $("attendant-market").hidden = !on;
    if (!on) return;
    this.fill();
    const mine = this.mine(), b = this.goesTo, select = $("attendant-for"), now = b && b.attendant;
    const key = JSON.stringify(mine.map(m => [m.name, streetOf(m), m.attendant && m.attendant.stars]));
    if (select.dataset.key !== key) {
      select.dataset.key = key;
      select.replaceChildren(...mine.map((m, i) => new Option(`${m.name}, ${streetOf(m)} (${m.attendant ? `${m.attendant.stars}★` : "nobody"})`, i)));
    }
    if (b && +select.value !== mine.indexOf(b)) select.value = mine.indexOf(b);
    select.parentElement.hidden = !b;
    setText("attendant-now", !b ? "You need a gas station of your own first." : now ? `Replaces ${now.name}.` : "It has no attendant now.");
    setText("attendant-told", this.told);
    for (const [m, tr] of this.rows) if (!this.market.includes(m)) { tr.remove(); this.rows.delete(m); }
    [...this.market].sort((x, y) => y.stars - x.stars).forEach((m, i) => {
      const tr = this.rows.get(m) || this.addRow(m), button = tr.querySelector("button"), price = ATTENDANT_PRICE[m.stars], wait = this.wait(m), noGain = now && now.stars >= m.stars;
      const text = wait ? `Ask in ${Math.ceil(wait)}h` : noGain ? "No better" : `Offer $${commas(price)}`;
      if (button.textContent !== text) button.textContent = text;
      button.disabled = !b || wait > 0 || noGain || cash < price;
      button.title = !b ? "" : noGain ? `${now.name} already has ${now.stars} stars` : cash < price ? "Not enough money" : "You only pay if they say yes";
      if ($("attendant-rows").children[i] !== tr) $("attendant-rows").insertBefore(tr, $("attendant-rows").children[i] || null);
    });
  },
  addRow(m) {
    const tr = document.createElement("tr"), button = document.createElement("button");
    for (const [text, cls] of [[m.name, ""], [m.place, ""], [starText(m.stars), "stars"], [this.effects(m.stars), "wrap"], [percentText(ATTENDANT_SKILL.share[m.stars - 1]), ""], [`${Math.round(OFFER_LUCK[m.stars] * 100)}%`, ""]]) {
      const td = tr.insertCell();
      td.textContent = text; td.className = cls;
    }
    const last = tr.insertCell();
    last.className = "do";
    last.append(button);
    button.onclick = () => this.offer(m);
    this.rows.set(m, tr);
    return tr;
  },
  /* The warning at the right stays until it is closed, or they have all been replaced */
  drawWarning() {
    const list = stationManager.hired ? [] : this.mine().filter(b => b.attendantQuit && !b.attendant), n = list.length;
    $("no-attendant").hidden = !n;
    if (!n) return;
    setText("no-attendant-text", `🧑‍🔧 ${n === 1 ? "A gas station attendant" : `${n} gas station attendants`} quit`);
    fillRows("no-attendant-rows", list.map(b => [`${b.attendantQuit.name} ${starText(b.attendantQuit.stars)}`, `${b.name}, after ${b.attendantQuit.stayed}`]));
  },
  listen() {
    $("attendant-for").onchange = e => { this.target = this.mine()[+e.target.value] || null; staff.draw(); };
    $("no-attendant-find").onclick = () => { this.target = this.mine().find(b => b.attendantQuit && !b.attendant) || null; showReport(true); staff.show("stations"); };
    $("no-attendant-close").onclick = () => { for (const b of this.mine()) b.attendantQuit = null; this.drawWarning(); save(); };
  },

  /* With the station it is at */
  placeToSave: b => b.kind === "station" ? { attendant: b.attendant || undefined, attendantQuit: b.attendantQuit || undefined, noHelpSince: b.noHelpSince ?? undefined } : {},
  restorePlace(b, s) {
    const ok = p => p && typeof p.name === "string" && p.name && Number.isInteger(p.stars) && p.stars >= 1 && p.stars <= 5;
    if (ok(s.attendant)) b.attendant = { name: s.attendant.name, stars: s.attendant.stars, since: +s.attendant.since || 0, cost: +s.attendant.cost || 0, served: +s.attendant.served || 0 };
    if (ok(s.attendantQuit)) b.attendantQuit = { name: s.attendantQuit.name, stars: s.attendantQuit.stars, stayed: String(s.attendantQuit.stayed) };
    if (Number.isFinite(s.noHelpSince) && !b.attendant) b.noHelpSince = s.noHelpSince;
  },
  toSave() { return { market: this.market, refillAt: this.refillAt, asked: [...this.asked].filter(([, at]) => at + OFFER_GAP_HOURS > day.elapsed) }; },
  restore(s) {
    this.checkAt = day.elapsed;
    if (!s) return;
    const text = v => typeof v === "string" && v.length > 0;
    if (Array.isArray(s.market)) this.market = s.market.filter(m => m && text(m.name) && text(m.place) && ATTENDANT_PRICE[m.stars]).map(({ name, place, stars }) => ({ name, place: place === "A competitor" ? STATION_NAMES[Math.floor(Math.random() * STATION_NAMES.length)] : place, stars }));
    if (Number.isFinite(s.refillAt)) this.refillAt = s.refillAt;
    if (Array.isArray(s.asked)) this.asked = new Map(s.asked.filter(a => Array.isArray(a) && text(a[0]) && Number.isFinite(a[1])));
  }
};
