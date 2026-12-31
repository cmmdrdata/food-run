/* Hands-on jobs. Now and then the player is offered a repair to do themselves, as a quick mini-game: done well, it costs half as much and
   the vehicle is back at once. They can also drive to a drone base that is down and get it working. Neither has to be done: the shop
   takes over, but a base stays down until someone fixes it. Mechanics, once hired, do both instead. The game is paused while a mini-game is open. */

const JOB_SECONDS = 25, JOB_MISTAKES = 3;                   // time for a mini-game, and the mistake that ends it
const JOB_OFFER_SECONDS = 45;                               // how long an offer stays up
const JOB_PRICE = 0.5;                                      // share of the shop's bill that is still paid
const JOB_REACH = 45;                                       // metres from a base that count as being there
const MECHANIC = { wage: 250, fleet: 10, every: 100, hours: 1 };     // a day; vehicles for each one hired; seconds between repairs; hours on the clock to fix a base

const JOB_GAMES = {
  car: [["bolts", "🛞 Change the tire", "Tighten the wheel nuts in order, 1 to 6."], ["needle", "🔧 Tune the engine", "Stop the needle in the green, 3 times."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the engine wires", "Move plugs until no wires cross."]],
  drone: [["needle", "🚁 Balance the new propeller", "Stop the needle in the green, 3 times."], ["bolts", "🚁 Fit a new motor", "Tighten the screws in order, 1 to 6."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the motor wires", "Move plugs until no wires cross."]],
  restaurant: [["breakers", "⚡ Reset the kitchen's breakers", "Watch the order they light up, then repeat it."], ["pipes", "🚰 Connect the dishwasher's pipes", "Turn the pipes until the water gets through."], ["bolts", "🍳 Bolt the new part in", "Tighten the bolts in order, 1 to 6."], ["needle", "🌡️ Set the temperature", "Stop the needle in the green, 3 times."], ["tangle", "🔌 Untangle the kitchen wires", "Move plugs until no wires cross."]],
  station: [["needle", "⛽ Set the pump's pressure", "Stop the needle in the green, 3 times."], ["pipes", "⛽ Connect the pump's pipes", "Turn the pipes until the gas gets through."], ["short", "⚡ Find the short in the charger", "Test spots to find the short circuit."], ["bolts", "⛽ Bolt the new part on", "Tighten the bolts in order, 1 to 6."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the pump wires", "Move plugs until no wires cross."]],
  wash: [["bolts", "🧽 Bolt the brush back on", "Tighten the bolts in order, 1 to 6."], ["needle", "💧 Set the water pressure", "Stop the needle in the green, 3 times."], ["pipes", "🚰 Connect the water pipes", "Turn the pipes until the water gets through."], ["breakers", "⚡ Reset the breakers", "Watch the order they light up, then repeat it."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."]],
  garage: [["bolts", "🚪 Bolt the door's track back on", "Tighten the bolts in order, 1 to 6."], ["needle", "🚪 Balance the door's spring", "Stop the needle in the green, 3 times."], ["breakers", "⚡ Reset the door opener", "Watch the order they light up, then repeat it."], ["short", "⚡ Find the short in the opener", "Test spots to find the short circuit."], ["tangle", "🔌 Untangle the opener's wires", "Move plugs until no wires cross."]],
  base: [["short", "⚡ Find the short circuit", "Test spots to find the short circuit."], ["breakers", "⚡ Reset the breakers", "Watch the order they light up, then repeat it."], ["divide", "🔢 Check the part numbers", "Say which numbers divide evenly."], ["tangle", "🔌 Untangle the charger wires", "Move plugs until no wires cross."]]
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

/* The pipes: how many across and down, and the seconds */
const PIPE_LEVELS = [["🟢 Easy", 3, 20], ["🟡 Normal", 4, 30], ["🟠 Hard", 5, 45], ["🔴 Expert", 6, 60]];
const PIPE_SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];         // up, right, down, left
/* Where the water gets to, coming in from the left at the top left, and whether it leaves to the right at the bottom right.
   pipes: { ends, turns }, the two sides it opens to before it is turned, and the quarter turns. */
function pipeFlow(pipes, n) {
  const wet = new Set();
  let x = 0, y = 0, from = 3;
  while (x >= 0 && y >= 0 && x < n && y < n) {
    const i = y * n + x, ends = pipes[i].ends.map(side => (side + pipes[i].turns) % 4);
    if (wet.has(i) || !ends.includes(from)) break;
    wet.add(i);
    const to = ends[0] === from ? ends[1] : ends[0];
    if (i === n * n - 1 && to === 1) return { wet, through: true };
    x += PIPE_SIDES[to][0]; y += PIPE_SIDES[to][1];
    from = (to + 2) % 4;
  }
  return { wet, through: false };
}
/* A route is made first and the pipes are chosen to fit it, so all can be solved. The rest are there to mislead.
   route: which pipe, and the two sides it has to open to, from the first to the last */
function newPipes(n) {
  const seen = new Set(), route = [];
  const go = (x, y) => {
    if (x < 0 || y < 0 || x >= n || y >= n || seen.has(y * n + x)) return false;
    seen.add(y * n + x);
    route.push([x, y]);
    if (y * n + x === n * n - 1 || mixed(PIPE_SIDES).some(([dx, dy]) => go(x + dx, y + dy))) return true;
    route.pop();
    return false;
  };
  go(0, 0);
  const side = (a, b) => PIPE_SIDES.findIndex(([dx, dy]) => a[0] + dx === b[0] && a[1] + dy === b[1]);
  const way = route.map((at, k) => ({ i: at[1] * n + at[0], sides: [k ? side(at, route[k - 1]) : 3, k < route.length - 1 ? side(at, route[k + 1]) : 1] }));
  let pipes;
  do {
    pipes = Array.from({ length: n * n }, () => ({ ends: Math.random() < 0.6 ? [0, 1] : [0, 2], turns: randInt(0, 3) }));
    for (const { i, sides: [a, b] } of way) pipes[i].ends = (a + b) % 2 ? [0, 1] : [0, 2];
  } while (pipeFlow(pipes, n).through);
  return { pipes, route: way };
}
/* The short circuits: how many across and down, how many shorts, tests and seconds. Good play needs at most 3, 3, 7 and 7 tests. */
const SHORT_LEVELS = [["🟢 Easy", 5, 1, 6, 30], ["🟡 Normal", 7, 1, 4, 40], ["🟠 Hard", 5, 2, 9, 60], ["🔴 Expert", 7, 2, 8, 75]];
const stepsApart = (a, b, n) => Math.abs(a % n - b % n) + Math.abs(Math.floor(a / n) - Math.floor(b / n));
const JOB_LOOK = { won: 0.6, lost: 1.8, pipe: 0.14, needle: 0.7 };       // seconds to see how it ended, for each pipe of the solution, and where the needle stopped

/* Each mini-game fills `board` and calls hit(), miss(), win() or lose(). It may return a function to run every frame with the seconds passed,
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
  needle(board, { hit, miss, win, note }) {
    const dial = document.createElement("div"), zone = document.createElement("i"), needle = document.createElement("b"), stop = document.createElement("button"), start = document.createElement("button");
    const wide = 22, need = 3;
    let at = 0, turn = 0, done = 0, missed = 0, from = 0, started = false, look = null, good = false;      // look: the seconds left to see where it stopped
    const move = () => {                                     // away from the needle
      do from = 8 + Math.random() * (84 - wide); while (Math.abs(from + wide / 2 - at) < wide);
      zone.style.left = `${from}%`; zone.style.width = `${wide}%`;
    };
    const tell = () => note(`${done} of ${need} done · Mistakes: ${missed} of ${JOB_MISTAKES}`);
    board.className = "needle watching";
    start.className = "start"; start.textContent = "Start";
    needle.style.left = "0%";
    dial.append(zone, needle); board.append(start, dial, stop);
    stop.textContent = "Stop!";
    move(); tell();
    /* Counts when the button is pressed, not when it is let go: the needle would be somewhere else by then */
    const press = () => {
      if (!started || look !== null) return;
      good = at >= from - 1 && at <= from + wide + 1;          // the needle is this thick
      if (good) done++; else missed++;
      look = JOB_LOOK.needle;
      needle.className = good ? "good" : "bad";
      stop.textContent = good ? "✓ In the green" : at < from ? "✗ Left of the green" : "✗ Right of the green";
      tell();
      if (good) hit(); else if (missed < JOB_MISTAKES) miss();
    };
    stop.onpointerdown = e => { if (e.button === 0) press(); };
    stop.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!e.repeat) press(); } };
    stop.onclick = e => { if (!e.detail) press(); };           // a screen reader
    start.onclick = () => { started = true; start.remove(); board.classList.remove("watching"); stop.focus(); };
    return dt => {
      if (!started) return true;
      if (look !== null) {
        if ((look -= dt) > 0) return true;
        look = null;
        if (done === need) { win(); return true; }
        if (missed === JOB_MISTAKES) { miss(); return true; }
        needle.className = ""; stop.textContent = "Stop!";
        if (good) move();
      }
      turn += dt * (1.9 + 0.4 * done);
      at = 50 - 50 * Math.cos(turn);
      needle.style.left = `${at}%`;
    };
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
  pipes(board, { win, lose, time, note, timeUp }) {
    const [level, n, seconds] = PIPE_LEVELS[Math.floor(Math.random() * PIPE_LEVELS.length)], { pipes, route } = newPipes(n);
    const make = (tag, attributes, parent) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attributes) e.setAttribute(k, attributes[k]); parent.append(e); return e; };
    const start = document.createElement("button");
    let started = false, turns = 0, look = null, solving = null;      // look: the seconds left to see the water run. solving: how many pipes of the solution are in place.
    board.className = "pipes watching";
    setText("job-how", `${level}: click a pipe to turn it. Bring the water from the top left to the bottom right. You don't need every pipe.`);
    time(seconds);
    start.className = "start"; start.textContent = "Start";
    board.append(start);
    const svg = make("svg", { viewBox: `-22 0 ${n * 60 + 44} ${n * 60}` }, board);
    make("rect", { x: -22, y: 22, width: 24, height: 16, class: "wet" }, svg);
    const out = make("rect", { x: n * 60 - 2, y: n * 60 - 38, width: 24, height: 16 }, svg);
    const show = () => {
      const { wet, through } = pipeFlow(pipes, n);
      pipes.forEach((p, i) => {
        p.part.style.transform = `rotate(${p.turns * 90}deg)`;
        p.part.classList.toggle("wet", wet.has(i));
        p.button.setAttribute("aria-label", `Row ${Math.floor(i / n) + 1}, column ${i % n + 1}: ${p.ends[1] === 2 ? "straight pipe" : "bend"}${wet.has(i) ? " with water" : ""}. Turn it`);
      });
      out.classList.toggle("wet", through);
      if (solving === null) note(`${turns} turn${turns === 1 ? "" : "s"}`);
      return through;
    };
    const turn = p => {
      if (!started || look !== null || solving !== null) return;
      p.turns++; turns++;
      if (show()) look = JOB_LOOK.won;
    };
    pipes.forEach((p, i) => {
      const g = p.button = make("g", { class: "pipe", role: "button", tabindex: 0, transform: `translate(${i % n * 60 + 30} ${Math.floor(i / n) * 60 + 30})` }, svg);
      make("rect", { x: -28, y: -28, width: 56, height: 56, rx: 5, class: "tile" }, g);
      p.part = make("path", { d: p.ends[1] === 2 ? "M0 -28V28" : "M0 -28V0H28" }, g);
      g.onclick = () => turn(p);
      g.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); turn(p); } };
    });
    show();
    start.onclick = () => { started = true; start.remove(); board.classList.remove("watching"); pipes[0].button.focus(); };
    timeUp(() => {
      solving = 0; look = 0;
      setText("job-title", "⏱️ Out of time");
      setText("job-how", "This is the way through.");
      note(`${route.length} of the ${n * n} pipes are needed`);
    });
    return dt => {
      if (look !== null && (look -= dt) <= 0) {
        if (solving === null) win();
        else if (solving === route.length) lose(true);
        else {
          const { i, sides } = route[solving++], p = pipes[i];
          while (!sides.every(s => p.ends.some(e => (e + p.turns) % 4 === s))) p.turns++;
          p.button.classList.add("way");
          show();
          look = JOB_LOOK.pipe;
        }
      }
      return !started || look !== null;
    };
  },
  short(board, { hit, win, lose, time, note }) {
    const [level, n, count, most, seconds] = SHORT_LEVELS[Math.floor(Math.random() * SHORT_LEVELS.length)], start = document.createElement("button");
    let bad = mixed(Array.from({ length: n * n }, (_, i) => i)).slice(0, count), tests = most, started = false, look = null, won = false;
    board.className = "short watching";
    board.style.setProperty("--across", n);
    setText("job-how", `${level}: find ${count === 1 ? "the short" : "both shorts"} in ${most} tests. Each number is how many steps away the ${count === 1 ? "short" : "nearest one"} is, not counting diagonally.`);
    time(seconds);
    start.className = "start"; start.textContent = "Start";
    board.append(start);
    const tell = () => note(`${tests} test${tests === 1 ? "" : "s"} left${count > 1 ? ` · ${count - bad.length} of ${count} found` : ""}`);
    const mark = (i, text, cls, label) => { spots[i].textContent = text; spots[i].className = cls; spots[i].setAttribute("aria-label", `Row ${Math.floor(i / n) + 1}, column ${i % n + 1}: ${label}`); };
    const test = i => {
      if (!started || look !== null || spots[i].className) return;
      tests--;
      if (bad.includes(i)) {
        bad = bad.filter(b => b !== i);
        mark(i, "✓", "found", "short found");
        hit();
      } else {
        const steps = Math.min(...bad.map(b => stepsApart(b, i, n)));
        mark(i, steps, "told", `${steps} step${steps === 1 ? "" : "s"} away`);
      }
      tell();
      won = !bad.length;
      if (!won && !tests) bad.forEach(b => mark(b, "⚡", "lost", "the short was here"));
      if (won || !tests) look = won ? JOB_LOOK.won : JOB_LOOK.lost;
    };
    const spots = Array.from({ length: n * n }, (_, i) => {
      const b = document.createElement("button");
      b.onclick = () => test(i);
      board.append(b);
      return b;
    });
    spots.forEach((_, i) => mark(i, "", "", "test it"));
    tell();
    start.onclick = () => { started = true; start.remove(); board.classList.remove("watching"); spots[0].focus(); };
    return dt => {
      if (look !== null && (look -= dt) <= 0) (won ? win : lose)();
      return !started || look !== null;
    };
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
  crew: [],                                                 // mechanics: { paidUntil: hours on the game clock, saved: today, fixing: the vehicle they are on }
  letGoUntil: 0,

  // --- Offers ---
  /* Drone bases, and the solar panels and broken things at places of the player */
  fixable: () => [...bases, ...solar.plants(), ...faults.list()],
  baseToFix() { return this.fixable().find(b => maintenance.isDown(b) && !b.jobPassed && !onIsland(b)); },
  /* Can the player fix this base by driving there? One try each time it goes down, but as many as it takes with no mechanic to do it. */
  canFix: base => jobs.fixable().includes(base) && maintenance.isDown(base) && !onIsland(base) && (!jobs.crew.length || settings.jobs.on && !base.jobTried),
  /* The base that someone driving to `pos` is going to fix, if any */
  baseToFixAt(pos) { return [...(this.offer && this.offer.base ? [this.offer.base] : []), ...this.fixable()].find(b => this.canFix(b) && Math.min(dist(pos, b), dist(pos, b.stop)) < JOB_REACH) || null; },
  drivingText() { return this.going ? `Driving to fix ${lotName(this.going)} 🔧` : "Driving..."; },
  atBase: base => Math.min(dist(player.pos, base), dist(player.pos, base.stop)) < JOB_REACH,
  update(dt) {
    if (this.going && !this.canFix(this.going)) this.going = null;
    if (this.going && !player.walker && player.pause <= 0 && player.service <= 0) {
      const base = this.going;
      this.going = null;
      if (this.atBase(base)) { this.offer = null; this.play("base", base); return; }
    }
    this.makeOffer();                                        // the player gets first pick
    if (this.crew.length) this.mechanicsWork();
  },
  makeOffer() {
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
    const car = [...cars, ...drones].find(c => c.state === "REPAIR" && !c.jobPassed && !c.begun && c.repairLeft > 60);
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
    const games = JOB_GAMES[thing instanceof Fault ? thing.kind : kind], [game, title, how] = games[Math.floor(Math.random() * games.length)], board = $("job-board");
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
      lose: keep => this.end(false, keep),                // keep: leave the board where it can be seen
      timeUp: f => { g.timeUp = f; },                    // instead of ending at once. It has to call lose() later.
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
    if (!waiting && !g.over && (g.left -= dt) <= 0) {
      g.left = 0;
      if (!g.timeUp) { this.end(false); return; }
      g.timeUp();
      g.timeUp = null;
    }
    if (g.over) return;
    this.drawGame();
  },
  drawGame() {
    const g = this.game;
    setText("job-score", `⏱️ ${Math.ceil(g.left)}s · ${g.note || `Mistakes: ${g.mistakes} of ${JOB_MISTAKES}`}`);
  },
  end(won, keep = false) {
    const g = this.game, { kind, thing } = g;
    if (g.over) return;
    g.over = true;
    this.drawGame();
    $("job-board").hidden = !keep;
    let text;
    if (kind === "base") {
      if (won) maintenance.finish(thing, "you");
      setStatus(won ? `You fixed ${lotName(thing)}!` : this.crew.length ? "Leaving it to the mechanic" : `${lotName(thing)} is still down`, won ? "idle" : "error");
      text = won ? thing instanceof Fault ? thing.kind === "garage" ? "Its door opens again." : "It earns the usual again." : thing instanceof SolarPlant ? "The panels are making power again." : "Its drones can charge again." : this.crew.length ? "Your mechanic will finish the job." : "It stays down. Click its sign on the map to try again, or hire a mechanic.";
    } else if (won) text = `You saved $${this.fix(thing, "you")}, and ${whoText(thing)} is back on the job.`;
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
  fix(c, by) {
    c.fixedBy = by;
    const saved = c.bill - Math.ceil(c.bill * JOB_PRICE);
    c.bill -= saved;
    c.repairLeft = 0;
    return saved;
  },

  // --- Mechanics: each does one repair every so often, the longest one waiting ---
  get mostMechanics() { return Math.max(drones.length ? SHIFTS.length : 0, Math.floor((cars.length + drones.length) / MECHANIC.fleet)); },      // always one for each shift, for the drone bases
  get canHire() { return this.crew.length < this.mostMechanics && cash >= MECHANIC.wage; },
  hire() {
    if (!this.canHire) return null;
    payExpense(MECHANIC.wage);
    const m = mechanics.make(), place = mechanicManager.take();
    if (place) m.shift = place.shift;
    this.crew.push(m);
    trucks.give(m);
    news.add(this.crew.length === 1 ? `🧑‍🔧 ${m.name} has started as your mechanic, on the ${mechanics.shiftText(m)} shift. They'll do repairs and fix your buildings for you.` : `🧑‍🔧 ${m.name} has started as a mechanic, on the ${mechanics.shiftText(m)} shift. You have ${this.crew.length} now.`);
    save();
    return m;
  },
  /* A second click, as the day's pay isn't returned. The one with the least of it left goes. */
  letGo() {
    if (!this.crew.length) return;
    if (performance.now() > this.letGoUntil) { this.letGoUntil = performance.now() + 5000; return; }
    this.letGoUntil = 0;
    this.dismiss(this.crew.reduce((a, b) => b.paidUntil < a.paidUntil ? b : a));
  },
  dismiss(m) {
    if (!this.crew.includes(m)) return;
    this.crew.splice(this.crew.indexOf(m), 1);
    save();
  },
  mechanicsWork() {
    const before = this.crew.length;
    const gone = [];                                        // who quit by themselves
    let left = 0;
    this.crew = this.crew.filter(m => {
      if (day.elapsed < m.paidUntil) return true;
      if (Math.random() < 1 / settings.mechanics.stays / mechanicManager.keeps()) { left++; mechanicManager.quit(m); gone.push(`${m.name}, after ${manager.time(m.hired)}`); return false; }
      if (cash < MECHANIC.wage) { mechanicManager.quit(m); return false; }
      payExpense(MECHANIC.wage);
      m.paidUntil += 24; m.saved = 0;
      return true;
    });
    const quit = before - this.crew.length - left, now = this.crew.length;
    if (left) {
      news.add(`🧑‍🔧 ${left > 1 ? `${left} of your mechanics` : before === 1 ? "Your mechanic" : "One of your mechanics"} quit for another job: ${gone.join("; ")}. ${now ? `You have ${now} left.` : "You have none now, so a drone base that goes down will stay down."} ${mechanicManager.hired ? `${mechanicManager.hired.name} will hire another.` : "Use + Mechanic to hire another."}`);
      save();
    }
    if (quit) {
      news.add(`🧑‍🔧 ${before === 1 ? "Your mechanic" : `${quit} of your ${before} mechanics`} quit: there wasn't $${MECHANIC.wage} for their pay.`);
      save();
    }
    if (!this.crew.length) return;
    for (const m of this.crew) {
      if (!this.isFree(m) || mechanics.isOut(m) || !mechanics.onShift(m)) continue;
      const inShop = [...cars, ...drones].filter(c => c.state === "REPAIR" && c.repairLeft > 0 && !c.converting && !this.fixerOf(c) && !this.isMine(c)), begun = inShop.filter(c => c.begun);
      if (!inShop.length) return;
      this.take(m, (begun.length ? begun : inShop).reduce((a, b) => b.repairLeft > a.repairLeft ? b : a));      // what the last shift left comes first
    }
  },
  /* What the player is on the way to or working on, or a vehicle that is on offer: not for the mechanics */
  isMine(thing) { return thing === this.going || !!this.game && !this.game.over && this.game.thing === thing || !!this.offer && this.offer.car === thing; },
  isFree: m => !m.fixing,
  /* Who is working on this vehicle. null: nobody, or the mechanic has left */
  fixerOf(c) { return c.fixer && this.crew.includes(c.fixer) ? c.fixer : null; },
  /* A mechanic starts on a vehicle, or goes on with what another one started. It stays in the shop until it is done: see mechanics.work */
  take(m, c) {
    if (!c.begun) {
      const saved = c.bill - Math.ceil(c.bill * JOB_PRICE);
      c.bill -= saved; m.saved += saved; m.savedAll += saved;
      c.begun = true; c.fixedBy = "mechanic";
      c.repairLeft = Math.min(c.repairLeft, MECHANIC.every);
    }
    c.fixer = m; m.fixing = c;
  },
  /* The outside shop leaves it alone: a mechanic works on it, or it waits for one to go on with it. With nobody on duty the shop finishes it. */
  holds(c) { return !!this.fixerOf(c) || !!c.begun && mechanics.onDuty().length > 0; },
  waitsForNext(c) { return this.holds(c) && !this.fixerOf(c); },
  toSave() { return this.crew.map(mechanics.toSave); },
  /* Older saves have just the one */
  restore(saved) {
    for (const m of Array.isArray(saved) ? saved : [saved]) if (m && Number.isFinite(m.paidUntil)) this.crew.push(mechanics.make({ ...m, longer: m.longer === true || !Number.isFinite(m.hired) }));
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
      setText("job-text", `${o.base instanceof Fault ? `🔧 ${o.base.what} at ${o.base.name}.` : `🚧 ${lotName(o.base)} is down.`} ${here ? "You're there: fix it now." : this.going ? "You're on your way to fix it." : this.crew.length ? `Drive there to fix it yourself, or leave it to a mechanic.${trucks.going(o.base) ? " Their truck is on its way." : ""}` : "Drive there to fix it yourself, or hire a mechanic."}`);
      setText("job-yes", here ? "Fix it" : "Drive there");
      setText("job-no", "Leave it");
      $("job-yes").hidden = !here && !!this.going;
    }
    if (!o || o.car) $("job-yes").hidden = false;
    $("mechanic-row").hidden = !crew.length && !this.canHire;
    const idle = crew.filter(m => mechanics.at(m) === "idle").length;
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
