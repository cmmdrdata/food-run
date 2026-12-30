/* Hands-on jobs. Now and then the player is offered a repair to do themselves, as a quick mini-game: done well, it costs half as much and
   the vehicle is back at once. They can also drive to a drone base that is down and get it working. Neither has to be done: the shop and
   the crew take over. A mechanic, once hired, does both instead. The game is paused while a mini-game is open. */

const JOB_SECONDS = 25, JOB_MISTAKES = 3;                   // time for a mini-game, and the mistake that ends it
const JOB_OFFER_SECONDS = 45;                               // how long an offer stays up
const JOB_PRICE = 0.5;                                      // share of the shop's bill that is still paid
const JOB_REACH = 45;                                       // metres from a base that count as being there
const MECHANIC = { wage: 250, fleet: 10, every: 300, hours: 1 };     // a day; vehicles needed first; seconds between repairs; hours on the clock to fix a base

const JOB_GAMES = {
  car: [["bolts", "🛞 Change the tire", "Tighten the wheel nuts in order, 1 to 6."], ["needle", "🔧 Tune the engine", "Stop the needle in the green, 3 times."]],
  drone: [["needle", "🚁 Balance the new propeller", "Stop the needle in the green, 3 times."], ["bolts", "🚁 Fit a new motor", "Tighten the screws in order, 1 to 6."]],
  base: [["cables", "🔌 Reconnect the chargers", "Click a plug, then the socket that matches."], ["breakers", "⚡ Reset the breakers", "Watch the order they light up, then repeat it."]]
};
const CABLES = [["▲", "#dc2626"], ["●", "#2563eb"], ["■", "#15803d"], ["◆", "#a16207"]];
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
  cables(board, { hit, miss, win }) {
    let held = null, left = CABLES.length;
    board.className = "cables";
    for (const side of ["Plug", "Socket"]) {
      const column = document.createElement("div");
      for (const [shape, color] of mixed(CABLES)) {
        const b = document.createElement("button");
        b.textContent = `${side === "Plug" ? "🔌 " : ""}${shape}${side === "Socket" ? " ▢" : ""}`;
        b.style.color = color;
        b.setAttribute("aria-label", `${side} ${shape}`);
        b.onclick = () => {
          if (held && held.side !== side) {
            const other = held.b, match = held.shape === shape;
            other.classList.remove("held"); held = null;
            if (!match) { miss(); return; }
            b.disabled = other.disabled = true;
            if (!--left) win(); else hit();
            return;
          }
          if (held) held.b.classList.remove("held");
          held = { side, shape, b };
          b.classList.add("held");
        };
        column.append(b);
      }
      board.append(column);
    }
  },
  breakers(board, { hit, miss, win }) {
    const order = Array.from({ length: 4 }, () => Math.floor(Math.random() * 4));
    let shown = -0.6, at = 0, watching = true;
    board.className = "breakers";
    const all = CABLES.map(([shape, color], i) => {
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
    return dt => {
      if (watching) {
        shown += dt;
        const step = Math.floor(shown / 0.7), lit = shown >= 0 && shown % 0.7 < 0.5 ? order[step] : -1;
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
  mechanic: null,                                           // { paidUntil } in hours on the game clock
  lastFix: -Infinity, letGoUntil: 0,

  // --- Offers ---
  baseToFix() { return bases.find(b => maintenance.isDown(b) && !b.jobPassed && !onIsland(b)); },
  atBase: base => Math.min(dist(player.pos, base), dist(player.pos, base.stop)) < JOB_REACH,
  update(dt) {
    if (this.mechanic) { this.offer = this.going = null; this.mechanicWorks(); return; }
    if (!settings.jobs.on) { this.offer = this.going = null; return; }
    const o = this.offer, broken = this.baseToFix();
    if (this.going && !(maintenance.isDown(this.going) && !this.going.jobPassed)) this.going = null;
    if (this.going && !player.walker && player.pause <= 0 && player.service <= 0) {
      const base = this.going;
      this.going = null;
      if (this.atBase(base)) { this.offer = null; this.play("base", base); return; }
    }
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
    if (player.walker) this.going = o.base;
  },
  pass() {
    if (this.offer) (this.offer.car || this.offer.base).jobPassed = true;
    this.offer = this.going = null;
  },

  // --- Mini-games ---
  play(kind, thing) {
    const [game, title, how] = JOB_GAMES[kind][Math.floor(Math.random() * JOB_GAMES[kind].length)], board = $("job-board");
    const g = this.game = { kind, thing, left: JOB_SECONDS, mistakes: 0, over: false };
    thing.jobPassed = true;                                 // one try
    setText("job-title", title);
    setText("job-how", how);
    board.replaceChildren();
    board.hidden = false;
    const flash = good => { board.classList.remove("good", "bad"); void board.offsetWidth; board.classList.add(good ? "good" : "bad"); };
    g.frame = MINI_GAMES[game](board, {
      hit: () => flash(true),
      miss: () => { if (g.over) return; flash(false); if (++g.mistakes >= JOB_MISTAKES) this.end(false); },
      win: () => this.end(true)
    });
    setText("job-leave", kind === "base" ? "Leave it to the crew" : "Leave it to the shop");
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
    setText("job-score", `⏱️ ${Math.ceil(g.left)}s · Mistakes: ${g.mistakes} of ${JOB_MISTAKES}`);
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
      text = won ? "Its drones can charge again." : "The crew will finish the job. It stays down a while longer.";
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

  // --- The mechanic ---
  get canHire() { return !this.mechanic && cars.length + drones.length >= MECHANIC.fleet && cash >= MECHANIC.wage; },
  hire() {
    if (!this.canHire) return;
    payExpense(MECHANIC.wage);
    this.mechanic = { paidUntil: day.elapsed + 24, saved: 0 };
    this.lastFix = -Infinity;
    news.add("🧑‍🔧 Your mechanic has started. They'll do repairs and fix drone bases for you.");
    save();
  },
  /* A second click, as the day's pay isn't returned */
  letGo() {
    if (performance.now() > this.letGoUntil) { this.letGoUntil = performance.now() + 5000; return; }
    this.letGoUntil = 0;
    this.mechanic = null;
    save();
  },
  mechanicWorks() {
    const m = this.mechanic;
    if (day.elapsed >= m.paidUntil) {
      if (cash < MECHANIC.wage) {
        this.mechanic = null;
        news.add(`🧑‍🔧 Your mechanic quit: there wasn't $${MECHANIC.wage} for their pay.`);
        save();
        return;
      }
      payExpense(MECHANIC.wage);
      m.paidUntil += 24; m.saved = 0;
    }
    for (const base of bases) {
      if (!maintenance.isDown(base)) continue;
      if (!base.mechanicAt) base.mechanicAt = day.elapsed + MECHANIC.hours;
      if (day.elapsed < base.mechanicAt) continue;
      maintenance.finish(base);
      news.add(`🧑‍🔧 Your mechanic got drone base ${bases.indexOf(base) + 1} working again.`, base);
      save();
    }
    if (clock - this.lastFix < MECHANIC.every) return;
    const inShop = [...cars, ...drones].filter(c => c.state === "REPAIR" && c.repairLeft > 0);
    if (!inShop.length) return;
    this.lastFix = clock;
    m.saved += this.fix(inShop.reduce((a, b) => b.repairLeft > a.repairLeft ? b : a));
  },
  toSave() { return this.mechanic; },
  restore(m) { if (m && Number.isFinite(m.paidUntil)) this.mechanic = { paidUntil: m.paidUntil, saved: m.saved || 0 }; },

  draw() {
    const o = this.offer, m = this.mechanic;
    $("job").hidden = !o;
    if (o && o.car) {
      const c = o.car;
      setText("job-text", `🔧 ${whoText(c)} is in the shop. Fix it yourself: save $${c.bill - Math.ceil(c.bill * JOB_PRICE)} and get it back right away.`);
      setText("job-yes", "Fix it");
      setText("job-no", `Leave it (${Math.max(0, Math.ceil(o.until - clock))}s)`);
    } else if (o) {
      const here = this.atBase(o.base) && !player.walker;
      setText("job-text", `🚧 Drone base ${bases.indexOf(o.base) + 1} is down. ${here ? "You're there: fix it now." : this.going ? "You're on your way to fix it." : "Drive there to fix it yourself, or wait for the crew."}`);
      setText("job-yes", here ? "Fix it" : "Drive there");
      setText("job-no", "Leave it");
      $("job-yes").hidden = !here && !!this.going;
    }
    if (!o || o.car) $("job-yes").hidden = false;
    $("mechanic-row").hidden = !m && !this.canHire;
    setText("mechanic-text", m ? `saved $${commas(m.saved)} today` : "None");
    setText("btn-mechanic", !m ? `+ Mechanic ($${MECHANIC.wage} a day)` : performance.now() < this.letGoUntil ? "Click again to let go" : "Let go");
  },
  listen() {
    $("job-yes").onclick = () => this.accept();
    $("job-no").onclick = () => this.pass();
    $("btn-mechanic").onclick = () => { if (this.mechanic) this.letGo(); else this.hire(); };
    $("job-leave").onclick = () => { if (this.game && !this.game.over) this.end(false); else this.close(); };
    $("job-game").onkeydown = e => {
      e.stopPropagation();
      if (e.key === "Escape") $("job-leave").click();
    };
  }
};
