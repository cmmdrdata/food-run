/* Hiring chefs away from competitors: the best ones on this map, and a few from made-up restaurants elsewhere in the region.
   The lower half of the Restaurants tab of the report. */

const OFFER_PRICE = { 2: 500, 3: 500, 4: 1000, 5: 1000 };        // by stars, paid only if they say yes
const OFFER_LUCK = { 2: 0.6, 3: 0.5, 4: 0.35, 5: 0.25 };         // the chance that they do
const OFFER_GAP_HOURS = 3;                                       // on the clock, before asking the same chef again
const LOCAL_CHEFS = 4, REGIONAL_CHEFS = [3, 4];                  // at most on this map; at least and at most from elsewhere
const NEW_REGIONAL_HOURS = 24;                                   // before a regional chef who was hired is replaced in the list
const REGIONAL_NAMES = ["The Copper Skillet", "Harborlight Grill", "Juniper & Rye", "Mama Odalys", "The Velvet Fork", "Saltgrass Kitchen", "Blue Heron Bistro",
  "Ember & Oak", "The Gilded Radish", "Lantern House", "Pepper Moon Cantina", "The Wandering Goat"];
const REGIONAL_TOWNS = ["Port Marlow", "Cedar Hollow", "Las Brisas", "Fallbrook Mills", "Dunmore Springs", "New Avalon", "Pine Bluff Bay", "Granite Pass"];

const poach = {
  regional: null, asked: new Map(), target: null, told: "", rows: new Map(), refillAt: 0,        // asked: chef's name -> when, on day.elapsed

  mine: () => businesses.list.filter(b => b.kind === "restaurant"),
  /* Where the next one goes: what the player picked, or else the one with the fewest stars */
  get goesTo() {
    const mine = this.mine();
    return mine.includes(this.target) ? this.target : mine.reduce((a, b) => !a || Popularity.count(b) < Popularity.count(a) ? b : a, null);
  },

  newRegional(least = 2) {
    const pick = (list, used) => { const left = list.filter(n => !used.includes(n)); return left[Math.floor(Math.random() * left.length)]; };
    const now = this.regional;
    return { name: chefs.newName(), place: pick(REGIONAL_NAMES, now.map(c => c.place)), town: pick(REGIONAL_TOWNS, now.map(c => c.town)), stars: randInt(least, 5) };
  },
  /* Never fewer than three, and always somebody with 4 or 5 stars */
  fill() {
    if (!this.regional) { this.regional = []; this.refillAt = 0; }
    const [least, most] = REGIONAL_CHEFS, good = () => this.regional.some(c => c.stars >= 4);
    if (this.regional.length < most && day.elapsed >= this.refillAt) while (this.regional.length < most) this.regional.push(this.newRegional());
    while (this.regional.length < least) this.regional.push(this.newRegional());
    if (!good()) {
      if (this.regional.length >= most) this.regional.pop();
      this.regional.push(this.newRegional(4));
    }
  },
  /* The best on this map, those close to the player's restaurants first */
  local() {
    const mine = this.mine(), far = r => mine.length ? Math.min(...mine.map(b => dist(b, r))) : 0;
    return Restaurants.list.filter(r => !r.owned && !r.chefGone && Popularity.count(r) >= 4)
      .map(r => ({ r, stars: Popularity.count(r), far: far(r) })).sort((a, b) => b.stars - a.stars || a.far - b.far).slice(0, LOCAL_CHEFS)
      .map(({ r, stars }) => ({ name: chefs.name(r), place: r.name, stars, shop: r }));
  },
  list() { this.fill(); return [...this.local(), ...[...this.regional].sort((a, b) => b.stars - a.stars)]; },
  /* Hours until this chef can be asked again */
  wait(c) { return this.asked.has(c.name) ? Math.max(0, this.asked.get(c.name) + OFFER_GAP_HOURS - day.elapsed) : 0; },

  /* `b`: the restaurant they are for. The manager says which. `luck`: times the usual chance of a yes */
  offer(c, b = this.goesTo, luck = 1) {
    const price = OFFER_PRICE[c.stars];
    if (!b || cash < price || this.wait(c) || Popularity.count(b) >= c.stars) return;
    if (Math.random() >= OFFER_LUCK[c.stars] * luck) {
      this.asked.set(c.name, day.elapsed);
      this.told = `🙅 ${c.name} turned ${manager.hired && b.chefGone ? `the job at ${b.name}` : "you"} down. You can ask again in ${OFFER_GAP_HOURS} hours.`;
    } else {
      const old = b.chefGone ? null : chefs.name(b);
      this.asked.delete(c.name);
      payExpense(price);
      if (c.shop) chefs.leave(c.shop);
      else { this.regional = this.regional.filter(o => o !== c); this.refillAt = day.elapsed + NEW_REGIONAL_HOURS; }
      chefs.setStars(b, c.stars, c.stars);
      Object.assign(b, { chefGone: false, chefShare: CHEF_SHARE, chefSince: day.elapsed, chefName: c.name });
      if (b === this.target) this.target = null;
      this.told = `🎉 ${c.name} said yes! ${b.name} now has ${c.stars} stars${old ? `, and ${old} was let go` : ""}.`;
      news.add(`🎉 ${c.name} left ${c.place} to cook at ${b.name}: ${c.stars} stars!`, b);
    }
    save();
    staff.draw();
  },

  draw(on) {
    $("poach").hidden = $("staff-mine").hidden = !on;
    if (!on) return;
    const mine = this.mine(), b = this.goesTo, list = this.list(), select = $("poach-for");
    const key = JSON.stringify(mine.map(m => [m.name, Popularity.count(m), !!m.chefGone]));
    if (select.dataset.key !== key) {
      select.dataset.key = key;
      select.replaceChildren(...mine.map((m, i) => new Option(`${m.name} (${Popularity.count(m)}★${m.chefGone ? ", no chef" : ""})`, i)));
    }
    if (b && +select.value !== mine.indexOf(b)) select.value = mine.indexOf(b);
    select.parentElement.hidden = !b;
    setText("poach-now", !b ? "You need a restaurant of your own first." : b.chefGone ? "It has no chef now." : `Replaces ${chefs.name(b)}.`);
    setText("poach-told", this.told);
    for (const [name, row] of this.rows) if (!list.some(c => c.name === name)) { row.tr.remove(); this.rows.delete(name); }
    list.forEach((c, i) => {
      const row = this.rows.get(c.name) || this.addRow(c.name), price = OFFER_PRICE[c.stars], wait = this.wait(c);
      const show = [c.name, c.place, c.shop ? streetOf(c.shop) : `Regional, in ${c.town}`, "★".repeat(c.stars) + "☆".repeat(5 - c.stars), `${Math.round(c.stars * CHEF_SHARE * 100)}%`, `${Math.round(OFFER_LUCK[c.stars] * 100)}%`];
      row.texts.forEach((el, n) => { if (el.textContent !== show[n]) el.textContent = show[n]; });
      row.place.disabled = !c.shop;
      row.place.title = c.shop ? "Find on the map" : "";
      row.place.onclick = () => { showReport(false); tooltip.goTo(c.shop); };
      const noGain = b && Popularity.count(b) >= c.stars, text = wait ? `Ask in ${Math.ceil(wait)}h` : noGain ? "No better" : `Offer $${commas(price)}`;
      if (row.button.textContent !== text) row.button.textContent = text;
      row.button.disabled = !b || wait > 0 || noGain || cash < price;
      row.button.title = !b ? "" : noGain ? `${b.name} already has ${Popularity.count(b)} stars` : cash < price ? "Not enough money" : "You only pay if they say yes";
      row.button.onclick = () => this.offer(c);
      if ($("poach-rows").children[i] !== row.tr) $("poach-rows").insertBefore(row.tr, $("poach-rows").children[i] || null);
    });
  },
  addRow(name) {
    const make = tag => document.createElement(tag), tr = make("tr");
    const chef = make("span"), place = make("button"), where = make("small"), stars = make("span"), takes = make("span"), luck = make("span"), button = make("button");
    for (const [cls, ...inside] of [["", chef], ["go", place, where], ["stars", stars], ["", takes], ["", luck], ["do", button]]) {
      const td = make("td");
      td.className = cls;
      td.append(...inside);
      tr.append(td);
    }
    const row = { tr, place, button, texts: [chef, place, where, stars, takes, luck] };
    this.rows.set(name, row);
    return row;
  },
  /* Called once by game.js when everything has loaded */
  listen() {
    $("poach-for").onchange = e => { this.target = this.mine()[+e.target.value] || null; staff.draw(); };
    setText("poach-note", `You pay only if they say yes, and then they take their part of that restaurant's income. They answer at random. A chef who says no can be asked again after ${OFFER_GAP_HOURS} hours on the clock. Good chefs still quit after about ${CHEF_STAYS_DAYS} days on average.`);
  },

  toSave() { return { regional: this.regional, refillAt: this.refillAt, asked: [...this.asked].filter(([, at]) => at + OFFER_GAP_HOURS > day.elapsed) }; },
  restore(saved) {
    if (!saved) return;
    const text = v => typeof v === "string" && v.length > 0;
    if (Array.isArray(saved.regional)) {
      this.regional = saved.regional.filter(c => c && text(c.name) && text(c.place) && text(c.town) && OFFER_PRICE[c.stars]).slice(0, REGIONAL_CHEFS[1])
        .map(({ name, place, town, stars }) => ({ name, place, town, stars }));
    }
    if (Number.isFinite(saved.refillAt)) this.refillAt = saved.refillAt;
    if (Array.isArray(saved.asked)) this.asked = new Map(saved.asked.filter(a => Array.isArray(a) && text(a[0]) && Number.isFinite(a[1])));
  }
};
