/* Hands-on jobs. Now and then the player is offered a repair to do themselves, as a quick mini-game: done well, it costs half as much and
   the vehicle is back at once. They can also drive to a drone base that is down and get it working. Neither has to be done: the shop
   takes over, but a base stays down until someone fixes it. Mechanics, once hired, do both instead. The game is paused while a mini-game is open. */

const JOB_SECONDS = 25, JOB_MISTAKES = 3;                   // time for a mini-game, and the mistake that ends it
const JOB_OFFER_SECONDS = 45;                               // how long an offer stays up
const JOB_PRICE = 0.5;                                      // share of the shop's bill that is still paid
const JOB_REACH = 45;                                       // metres from a base that count as being there
const MECHANIC = { wage: 250, fleet: 10, every: 300, hours: 1 };     // a day; vehicles for each one hired; seconds between repairs; hours on the clock to fix a base
const MECHANIC_STAYS_DAYS = 8;                // on average. Then one quits, at the end of a day that was paid for.

const JOB_GAMES = {
  car: [["bolts", "🛞 Change the tire", "Tighten the wheel nuts in order, 1 to 6."], ["needle", "🔧 Tune the engine", "Stop the needle in the green, 3 times."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the engine wires", "Move plugs until no wires cross."]],
  drone: [["needle", "🚁 Balance the new propeller", "Stop the needle in the green, 3 times."], ["bolts", "🚁 Fit a new motor", "Tighten the screws in order, 1 to 6."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the motor wires", "Move plugs until no wires cross."]],
  base: [["breakers", "⚡ Reset the breakers", "Watch the order they light up, then repeat it."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the charger wires", "Move plugs until no wires cross."]]
};
const BREAKERS = [["▲", "#dc2626"], ["●", "#2563eb"], ["■", "#15803d"], ["◆", "#a16207"]];
/* How hard the breakers are, picked at random: how many light up, and the seconds from one to the next */
const BREAKER_LEVELS = [["🟢 Easy", 3, 0.85], ["🟡 Normal", 4, 0.7], ["🟠 Hard", 5, 0.6], ["🔴 Expert", 6, 0.5]];
/* The part numbers: how many right answers it takes, the fewest and most digits, what they may have to divide by, and the seconds for all of them */
const DIVIDE_LEVELS = [["🟢 Easy", 4, [4, 4], [3], 30], ["🟡 Normal", 5, [4, 5], [3, 6], 35], ["🟠 Hard", 6, [5, 6], [3, 6], 35], ["🔴 Expert", 7, [6, 6], [3, 6, 6], 35]];
/* The wires: how many, the fewest crossings to begin with, and the seconds. There is always one empty socket. */
const TANGLE_LEVELS = [["🟢 Easy", 4, 3, 25], ["🟡 Normal", 5, 5, 35], ["🟠 Hard", 6, 7, 45], ["🔴 Expert", 7, 10, 60]];
const WIRE_COLORS = ["#c2410c", "#2563eb", "#15803d", "#7c3aed", "#a16207", "#be185d", "#0f766e"];
/* The sockets are in a ring, so two wires cross when just one end of the second is between the ends of the first */
function wiresCross(p, q) {
  const from = Math.min(...p), to = Math.max(...p), between = n => n > from && n < to;
  return between(q[0]) !== between(q[1]);
}
const crossings = wires => wires.reduce((sum, p, i) => sum + wires.slice(i + 1).filter(q => wiresCross(p, q)).length, 0);
/* Which sockets each wire is in, and the empty one. The empty one makes it possible to get any plug anywhere, so all can be solved. */
function newTangle(count, least) {
  let wires, empty;
  do {
    const order = mixed(Array.from({ length: 2 * count + 1 }, (_, i) => i));
    empty = order.pop();
    wires = Array.from({ length: count }, (_, i) => [order[2 * i], order[2 * i + 1]]);
  } while (crossings(wires) < least);
  return { wires, empty };
}
/* Half of them divide evenly. For 6, those that don't are often close: odd, or even but not a multiple of 3. */
function divideQuestion([least, most], by) {
  const digits = randInt(least, most), divisor = by[Math.floor(Math.random() * by.length)], even = Math.random() < 0.5;
  let n;
  do n = randInt(10 ** (digits - 1), 10 ** digits - 1); while ((n % divisor === 0) !== even || !even && divisor === 6 && n % 2 && n % 3);
  return { n, divisor, even };
}
const mixed = list => list.map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(p => p[1]);

/* Each mini-game fills `board` and calls hit(), miss() or win(). It may return a function to run every frame with the seconds passed,
   which returns true while the clock should wait. */
const MINI_GAMES = {
  bolts(board, { hit, miss, win }) {
    let next = 1;
    board.className = "bolts";
    mixed([1, 2, 3, 4, 5, 6]).forEach((n, i) => {
      const b = document.createElement("button"), turn = i * Math.PI / 3;
      b.textContent = n;
      b.style.left = `${50 + 36 * Math.sin(turn)}%`; b.style.top = `${50 - 36 * Math.cos(turn)}%`;
      b.onclick = () => {
        if (n !== next) { miss(); return; }
        b.disabled = true; next++;
        if (next > 6) win(); else hit();
      };
      board.append(b);
    });
  },
  needle(board, { hit, miss, win }) {
    const dial = document.createElement("div"), zone = document.createElement("i"), needle = document.createElement("b"), stop = document.createElement("button");
    let at = 0, turn = 0, left = 3, from = 0;
    const wide = 22, move = () => { from = 8 + Math.random() * (84 - wide); zone.style.left = `${from}%`; zone.style.width = `${wide}%`; };
    board.className = "needle";
    dial.append(zone, needle); board.append(dial, stop);
    stop.textContent = "Stop!";
    move();
    stop.onclick = () => {
      if (at < from || at > from + wide) { miss(); return; }
      if (!--left) { win(); return; }
      move(); hit();
    };
    return dt => { turn += dt * (1.9 + 0.4 * (3 - left)); at = 50 - 50 * Math.cos(turn); needle.style.left = `${at}%`; };
  },
  divide(board, { hit, miss, win, time }) {
    const [level, needed, digits, by, seconds] = DIVIDE_LEVELS[Math.floor(Math.random() * DIVIDE_LEVELS.length)];
    const make = (tag, cls, text = "") => { const e = document.createElement(tag); e.className = cls; e.textContent = text; board.append(e); return e; };
    let left = needed, q = null, started = false;
    board.className = "divide";
    setText("job-how", `${level}: get ${needed} right in ${seconds} seconds. Does the number divide evenly?`);
    time(seconds);
    const start = make("button", "start", "Start"), number = make("strong", "", "?"), ask = make("span", "", "\u00a0"), yes = make("button", "", "Yes"), no = make("button", "", "No"), told = make("small", "", `${left} to go`);
    told.setAttribute("role", "status");
    const next = () => { q = divideQuestion(digits, by); number.textContent = commas(q.n); ask.textContent = `Divides evenly by ${q.divisor}?`; };
    const answer = said => {
      const { n, divisor, even } = q, right = said === even;
      if (right && !--left) { win(); return; }
      if (right) hit(); else miss();
      const sum = String(n).split("").reduce((s, d) => s + +d, 0);
      told.textContent = `${right ? "Right!" : even ? `${commas(n)} does: its digits add up to ${sum}${divisor === 6 ? ", and it's even" : ""}.` : divisor === 6 && n % 2 ? `${commas(n)} doesn't: it's odd.` : `${commas(n)} doesn't: its digits add up to ${sum}.`} ${left} to go`;
      next();
    };
    yes.disabled = no.disabled = true;
    yes.onclick = () => answer(true);
    no.onclick = () => answer(false);
    start.onclick = () => { started = true; start.remove(); yes.disabled = no.disabled = false; next(); yes.focus(); };
    return () => !started;
  },
  tangle(board, { win, time, note }) {
    const [level, count, least, seconds] = TANGLE_LEVELS[Math.floor(Math.random() * TANGLE_LEVELS.length)], { wires, ...rest } = newTangle(count, least);
    const make = (tag, attributes, parent) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attributes) e.setAttribute(k, attributes[k]); parent.append(e); return e; };
    const spot = n => { const turn = 2 * Math.PI * n / (2 * count + 1); return [150 + 127 * Math.sin(turn), 150 - 127 * Math.cos(turn)]; };
    const start = document.createElement("button"), svg = make("svg", { viewBox: "0 0 300 300" }, board), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let { empty } = rest, moves = 0, started = false, solved = false, going = [];                  // going: plugs on their way, { i, end, from, to, t }
    board.className = "tangle";
    setText("job-how", `${level}: click a plug to move it to the empty socket. Get rid of every crossing.`);
    time(seconds);
    for (let n = 0; n <= 2 * count; n++) { const [cx, cy] = spot(n); make("circle", { cx, cy, r: 15, class: "socket" }, svg); }
    const lines = wires.map((_, i) => [make("line", { class: "edge" }, svg), make("line", { class: "wire", stroke: WIRE_COLORS[i] }, svg)]);
    const place = (i, end, [x, y]) => {
      for (const l of lines[i]) { l.setAttribute(`x${end + 1}`, x); l.setAttribute(`y${end + 1}`, y); }
      plugs[i][end].setAttribute("transform", `translate(${x} ${y})`);
    };
    const tell = () => {
      const n = crossings(wires);
      note(`${n} crossing${n === 1 ? "" : "s"} left · ${moves} move${moves === 1 ? "" : "s"}`);
      wires.forEach((w, i) => w.forEach((at, end) => plugs[i][end].setAttribute("aria-label", `Wire ${i + 1}, in socket ${at + 1}. Move it to socket ${empty + 1}`)));
    };
    const move = (i, end) => {
      if (!started || solved) return;
      const was = wires[i][end];
      going = going.filter(g => g.i !== i || g.end !== end);
      going.push({ i, end, from: spot(was), to: spot(empty), t: still ? 1 : 0 });
      wires[i][end] = empty; empty = was; moves++;
      solved = !crossings(wires);
      tell();
    };
    const plugs = wires.map((_, i) => [0, 1].map(end => {
      const g = make("g", { class: "plug", role: "button", tabindex: 0 }, svg);
      make("circle", { r: 14, fill: WIRE_COLORS[i] }, g);
      make("text", { "text-anchor": "middle", y: 5 }, g).textContent = i + 1;
      g.onclick = () => move(i, end);
      g.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); move(i, end); } };
      return g;
    }));
    wires.forEach((w, i) => w.forEach((at, end) => place(i, end, spot(at))));
    tell();
    start.className = "start"; start.textContent = "Start";
    start.onclick = () => { started = true; start.remove(); board.classList.remove("watching"); plugs[0][0].focus(); };
    board.classList.add("watching");
    board.append(start);
    return dt => {
      for (const g of going) {
        g.t = Math.min(1, g.t + dt / 0.2);
        const e = g.t * (2 - g.t);
        place(g.i, g.end, [0, 1].map(k => g.from[k] + (g.to[k] - g.from[k]) * e));
      }
      going = going.filter(g => g.t < 1);
      if (solved && !going.length) win();                    // once the last plug is in, so that it can be seen
      return !started || solved;
    };
  },
  breakers(board, { hit, miss, win }) {
    const [level, lights, pace] = BREAKER_LEVELS[Math.floor(Math.random() * BREAKER_LEVELS.length)];
    const order = Array.from({ length: lights }, () => Math.floor(Math.random() * 4)), start = document.createElement("button");
    let shown = -0.6, at = 0, watching = true, started = false;
    board.className = "breakers";
    setText("job-how", `${level}: watch ${lights} breakers light up, then repeat the order.`);
    start.className = "start"; start.textContent = "Start";
    start.onclick = () => { started = true; start.remove(); all[0].focus(); };
    board.append(start);
    const all = BREAKERS.map(([shape, color], i) => {
      const b = document.createElement("button");
      b.textContent = shape; b.style.color = color;
      b.onclick = () => {
        if (watching) return;
        if (i !== order[at]) { miss(); at = 0; shown = -0.6; watching = true; return; }
        if (++at === order.length) win(); else hit();
      };
      board.append(b);
      return b;
    });
    board.classList.add("watching");
    return dt => {
      if (!started) return true;                            // the clock waits for them too
      if (watching) {
        shown += dt;
        const step = Math.floor(shown / pace), lit = shown >= 0 && shown % pace < pace * 0.7 ? order[step] : -1;
        all.forEach((b, i) => b.classList.toggle("lit", i === lit));
        watching = step < order.length;
      }
      board.classList.toggle("watching", watching);
      return watching;
    };
  }
};

const jobs = {
  offer: null,                                              // { car, until } or { base }
  lastOffer: -Infinity, going: null,                        // going: the base the player is driving to
  game: null,                                               // the mini-game that is open
  crew: [],                                                 // mechanics: { paidUntil: hours on the game clock, saved: today, lastFix }
  letGoUntil: 0,

  // --- Offers ---
  /* Drone bases, and the solar panels at places of the player */
  fixable: () => [...bases, ...solar.plants()],
  baseToFix() { return this.fixable().find(b => maintenance.isDown(b) && !b.jobPassed && !onIsland(b)); },
  /* Can the player fix this base by driving there? One try each time it goes down, but as many as it takes with no mechanic to do it. */
  canFix: base => jobs.fixable().includes(base) && maintenance.isDown(base) && !onIsland(base) && (!jobs.crew.length || settings.jobs.on && !base.jobTried),
  /* The base that someone driving to `pos` is going to fix, if any */
  baseToFixAt(pos) { return this.fixable().find(b => this.canFix(b) && Math.min(dist(pos, b), dist(pos, b.stop)) < JOB_REACH) || null; },
  drivingText() { return this.going ? `Driving to fix ${lotName(this.going)} 🔧` : "Driving..."; },
  atBase: base => Math.min(dist(player.pos, base), dist(player.pos, base.stop)) < JOB_REACH,
  update(dt) {
    if (this.going && !this.canFix(this.going)) this.going = null;
    if (this.going && !player.walker && player.pause <= 0 && player.service <= 0) {
      const base = this.going;
      this.going = null;
      if (this.atBase(base)) { this.offer = null; this.play("base", base); return; }
    }
    if (this.crew.length) { this.offer = null; this.mechanicsWork(); return; }        // no offers, but the player can still drive to a base
    if (!settings.jobs.on) { this.offer = null; return; }
    const o = this.offer, broken = this.baseToFix();
    if (broken) { this.offer = { base: broken }; return; }
    if (o && o.base) this.offer = null;
    if (o && o.car) {
      if ([...cars, ...drones].includes(o.car) && o.car.state === "REPAIR" && o.car.repairLeft > 15 && clock < o.until) return;
      o.car.jobPassed = true;
      this.offer = null;
    }
    if (clock - this.lastOffer < settings.jobs.wait * 60) return;
    const car = [...cars, ...drones].find(c => c.state === "REPAIR" && !c.jobPassed && c.repairLeft > 60);
    if (!car) return;
    this.lastOffer = clock;
    this.offer = { car, until: clock + JOB_OFFER_SECONDS };
  },
  accept() {
    const o = this.offer;
    if (!o || this.game) return;
    if (o.car) { this.offer = null; this.play(o.car instanceof Drone ? "drone" : "car", o.car); return; }
    if (this.atBase(o.base) && !player.walker) { this.offer = null; this.play("base", o.base); return; }
    drivePlayerTo(o.base.stop);
  },
  pass() {
    if (this.offer) (this.offer.car || this.offer.base).jobPassed = true;
    this.offer = this.going = null;
  },

  // --- Mini-games ---
  play(kind, thing) {
    const [game, title, how] = JOB_GAMES[kind][Math.floor(Math.random() * JOB_GAMES[kind].length)], board = $("job-board");
    const g = this.game = { kind, thing, left: JOB_SECONDS, mistakes: 0, over: false };
    thing.jobPassed = thing.jobTried = true;                // one try
    setText("job-title", title);
    setText("job-how", how);
    board.replaceChildren();
    board.hidden = false;
    const flash = good => { board.classList.remove("good", "bad"); void board.offsetWidth; board.classList.add(good ? "good" : "bad"); };
    g.frame = MINI_GAMES[game](board, {
      hit: () => flash(true),
      miss: () => { if (g.over) return; flash(false); if (++g.mistakes >= JOB_MISTAKES) this.end(false); },
      win: () => this.end(true),
      time: seconds => { g.left = seconds; },            // instead of the usual
      note: text => { g.note = text; }                   // to show instead of the mistakes
    });
    setText("job-leave", kind !== "base" ? "Leave it to the shop" : this.crew.length ? "Leave it to the mechanic" : "Leave it");
    $("job-game").hidden = false;
    this.drawGame();
    (board.querySelector("button") || $("job-leave")).focus();
  },
  /* Called every frame while the game is paused for a mini-game */
  tick(dt) {
    const g = this.game;
    if (g.over) return;
    const waiting = g.frame && g.frame(dt) === true;
    if (!waiting && (g.left -= dt) <= 0) { g.left = 0; this.end(false); return; }
    this.drawGame();
  },
  drawGame() {
    const g = this.game;
    setText("job-score", `⏱️ ${Math.ceil(g.left)}s · ${g.note || `Mistakes: ${g.mistakes} of ${JOB_MISTAKES}`}`);
  },
  end(won) {
    const g = this.game, { kind, thing } = g;
    if (g.over) return;
    g.over = true;
    this.drawGame();
    $("job-board").hidden = true;
    let text;
    if (kind === "base") {
      if (won) maintenance.finish(thing);
      setStatus(won ? `You fixed ${lotName(thing)}!` : this.crew.length ? "Leaving it to the mechanic" : `${lotName(thing)} is still down`, won ? "idle" : "error");
      text = won ? thing instanceof SolarPlant ? "The panels are making power again." : "Its drones can charge again." : this.crew.length ? "Your mechanic will finish the job." : "It stays down. Click its sign on the map to try again, or hire a mechanic.";
    } else if (won) text = `You saved $${this.fix(thing)}, and ${whoText(thing)} is back on the job.`;
    else text = `The shop will finish the job at full price, $${thing.bill}.`;
    setText("job-title", won ? "✅ Fixed!" : g.left <= 0 ? "⏱️ Out of time" : "❌ That didn't work");
    setText("job-how", text);
    setText("job-leave", "Back to work");
    $("job-leave").focus();
    save();
  },
  close() {
    if (!this.game) return;
    this.game = null;
    $("job-game").hidden = true;
  },
  /* Finish a repair now for less. Returns what it saved. */
  fix(c) {
    const saved = c.bill - Math.ceil(c.bill * JOB_PRICE);
    c.bill -= saved;
    c.repairLeft = 0;
    return saved;
  },

  // --- Mechanics: each does one repair every so often, the longest one waiting ---
  get mostMechanics() { return Math.max(drones.length ? 1 : 0, Math.floor((cars.length + drones.length) / MECHANIC.fleet)); },      // always one for the drone bases
  get canHire() { return this.crew.length < this.mostMechanics && cash >= MECHANIC.wage; },
  hire() {
    if (!this.canHire) return;
    payExpense(MECHANIC.wage);
    this.crew.push({ paidUntil: day.elapsed + 24, saved: 0, lastFix: -Infinity });
    news.add(this.crew.length === 1 ? "🧑‍🔧 Your mechanic has started. They'll do repairs and fix drone bases for you." : `🧑‍🔧 Another mechanic has started. You have ${this.crew.length} now.`);
    save();
  },
  /* A second click, as the day's pay isn't returned. The one with the least of it left goes. */
  letGo() {
    if (!this.crew.length) return;
    if (performance.now() > this.letGoUntil) { this.letGoUntil = performance.now() + 5000; return; }
    this.letGoUntil = 0;
    this.crew.splice(this.crew.indexOf(this.crew.reduce((a, b) => b.paidUntil < a.paidUntil ? b : a)), 1);
    save();
  },
  mechanicsWork() {
    const before = this.crew.length;
    let left = 0;                                           // who quit by themselves
    this.crew = this.crew.filter(m => {
      if (day.elapsed < m.paidUntil) return true;
      if (Math.random() < 1 / MECHANIC_STAYS_DAYS) { left++; return false; }
      if (cash < MECHANIC.wage) return false;
      payExpense(MECHANIC.wage);
      m.paidUntil += 24; m.saved = 0;
      return true;
    });
    const quit = before - this.crew.length - left, now = this.crew.length;
    if (left) {
      news.add(`🧑‍🔧 ${left > 1 ? `${left} of your mechanics` : before === 1 ? "Your mechanic" : "One of your mechanics"} quit for another job. ${now ? `You have ${now} left.` : "You have none now, so a drone base that goes down will stay down."} Use + Mechanic to hire another.`);
      save();
    }
    if (quit) {
      news.add(`🧑‍🔧 ${before === 1 ? "Your mechanic" : `${quit} of your ${before} mechanics`} quit: there wasn't $${MECHANIC.wage} for their pay.`);
      save();
    }
    if (!this.crew.length) return;
    for (const base of this.fixable()) {
      if (!maintenance.isDown(base) || base === this.going) continue;       // the player is on the way
      if (!base.mechanicAt) base.mechanicAt = day.elapsed + MECHANIC.hours;
      if (day.elapsed < base.mechanicAt) continue;
      maintenance.finish(base);
      news.add(`🧑‍🔧 Your mechanic got ${lotName(base)} working again.`, base);
      save();
    }
    for (const m of this.crew) {
      if (!this.isFree(m)) continue;
      const inShop = [...cars, ...drones].filter(c => c.state === "REPAIR" && c.repairLeft > 0 && !c.converting);
      if (!inShop.length) return;
      m.lastFix = clock;
      m.saved += this.fix(inShop.reduce((a, b) => b.repairLeft > a.repairLeft ? b : a));
    }
  },
  isFree: m => clock - m.lastFix >= MECHANIC.every,
  toSave() { return this.crew.map(m => ({ paidUntil: m.paidUntil, saved: m.saved })); },
  /* Older saves have just the one */
  restore(saved) {
    for (const m of Array.isArray(saved) ? saved : [saved]) if (m && Number.isFinite(m.paidUntil)) this.crew.push({ paidUntil: m.paidUntil, saved: m.saved || 0, lastFix: -Infinity });
  },

  draw() {
    const o = this.offer, { crew } = this;
    $("job").hidden = !o;
    if (o && o.car) {
      const c = o.car;
      setText("job-text", `🔧 ${whoText(c)} is in the shop. Fix it yourself: save $${c.bill - Math.ceil(c.bill * JOB_PRICE)} and get it back right away.`);
      setText("job-yes", "Fix it");
      setText("job-no", `Leave it (${Math.max(0, Math.ceil(o.until - clock))}s)`);
    } else if (o) {
      const here = this.atBase(o.base) && !player.walker;
      setText("job-text", `🚧 ${lotName(o.base)} is down. ${here ? "You're there: fix it now." : this.going ? "You're on your way to fix it." : "Drive there to fix it yourself, or hire a mechanic."}`);
      setText("job-yes", here ? "Fix it" : "Drive there");
      setText("job-no", "Leave it");
      $("job-yes").hidden = !here && !!this.going;
    }
    if (!o || o.car) $("job-yes").hidden = false;
    $("mechanic-row").hidden = !crew.length && !this.canHire;
    const idle = crew.filter(m => this.isFree(m)).length;
    setText("mechanic-text", crew.length ? `${crew.length} of ${Math.max(crew.length, this.mostMechanics)}` : "None");
    setText("mechanic-saved", crew.length ? `(saved $${commas(crew.reduce((sum, m) => sum + m.saved, 0))} today${idle ? `, ${idle} free` : ""})` : "");
    setText("btn-mechanic", `+ Mechanic ($${MECHANIC.wage} a day)`);
    $("btn-mechanic").hidden = !this.canHire;
    $("btn-let-go").hidden = !crew.length;
    setText("btn-let-go", performance.now() < this.letGoUntil ? "Click again" : crew.length > 1 ? "Let one go" : "Let go");
  },
  listen() {
    $("job-yes").onclick = () => this.accept();
    $("job-no").onclick = () => this.pass();
    $("btn-mechanic").onclick = () => this.hire();
    $("btn-let-go").onclick = () => this.letGo();
    $("job-leave").onclick = () => { if (this.game && !this.game.over) this.end(false); else this.close(); };
    $("job-game").onkeydown = e => {
      e.stopPropagation();
      if (e.key === "Escape") $("job-leave").click();
    };
  }
};
