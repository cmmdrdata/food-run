/* The homes: where they are, and how one looks from above.
   Houses are drawn in metres around (0,0) with the street towards -y. */

const Homes = (() => {
  const n = HOME_DATA.length / 3, CELL = 250, cols = Math.ceil(World.width / CELL) + 1;
  const cells = new Map();
  const at = i => ({ x: HOME_DATA[3 * i] / 10, y: HOME_DATA[3 * i + 1] / 10, heading: HOME_DATA[3 * i + 2] * Math.PI / 180, id: i });
  for (let i = 0; i < n; i++) {
    const key = (HOME_DATA[3 * i + 1] / 10 / CELL | 0) * cols + (HOME_DATA[3 * i] / 10 / CELL | 0);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  const cleared = new Set();              // homes that made way for a garage or base
  function each(x0, y0, x1, y1, fn) {
    for (let cy = Math.max(0, y0 / CELL | 0); cy <= y1 / CELL; cy++) {
      for (let cx = Math.max(0, x0 / CELL | 0); cx <= Math.min(cols - 1, x1 / CELL); cx++) {
        const list = cells.get(cy * cols + cx);
        if (list) for (const i of list) if (!cleared.has(i)) fn(at(i));
      }
    }
  }
  function clear(ax, ay, bx, by, test) {
    each(Math.min(ax, bx) - 40, Math.min(ay, by) - 40, Math.max(ax, bx) + 40, Math.max(ay, by) + 40,
      h => { if (test(h)) cleared.add(h.id); });
  }
  /* A home near a random street spot, plus where a car should stop for it. */
  function randomNear(from, maxMiles) {
    for (let tries = 0; tries < 60; tries++) {
      const p = Roads.randomNear(from, maxMiles);
      let best = null, bestD = 150;
      each(p.x - 150, p.y - 150, p.x + 150, p.y + 150, h => {
        const d = dist(h, p);
        if (d < bestD) { bestD = d; best = h; }
      });
      if (best && dist(best, from) <= maxMiles * 1609.34) {
        const kerb = { x: best.x + Math.sin(best.heading) * 18.5, y: best.y + Math.cos(best.heading) * 18.5 };
        return { home: best, stop: Roads.snap(kerb, true) };
      }
    }
    const stop = Roads.randomNear(from, maxMiles);
    return { home: { ...stop, heading: 0, id: -1 }, stop };
  }
  /* The street outside a home. Island streets are only drawn, so they come with just their name. */
  function kerbOf(home, back = 18.5) {
    const kerb = { x: home.x + Math.sin(home.heading) * back, y: home.y + Math.cos(home.heading) * back };
    return isIslandHome(home.id) ? { ...kerb, street: MAP_DATA.names[ISLAND.streets[home.id - ISLAND.from]] } : Roads.snap(kerb, true);
  }
  const get = id => id >= 0 && id < n && !cleared.has(id) ? at(id) : null;
  return { count: n, get, kerbOf, each, clear, randomNear };
})();

const ROOFS = [[122, 116, 110], [92, 88, 86], [140, 112, 88], [108, 82, 66], [156, 140, 118], [98, 104, 114], [150, 98, 76]];
// ROOF_SHADES[colour][0 darkest .. 15 lightest]
const ROOF_SHADES = ROOFS.map(c => Array.from({ length: 16 }, (_, i) =>
  `rgb(${c.map(v => Math.min(255, Math.round(v * (0.72 + i * 0.04)))).join(",")})`));

/* Which look a home has. Fixed per home, so it never changes between redraws. */
function houseStyle(id) {
  const r = (Math.imul(id + 1, 2654435761) >>> 0) / 4294967296, pick = k => Math.floor(r * k * 997) % k;
  return { roof: pick(ROOFS.length), side: pick(2) ? 1 : -1, w: 12.5 + pick(4), tree: pick(3), chimney: pick(5) < 2 };
}

function paintHouse(g, home, detail) {
  if (isIslandHome(home.id)) { paintLakeHouse(g, home, detail); return; }
  const s = houseStyle(home.id), shades = ROOF_SHADES[s.roof], h = home.heading;
  const l = -s.w / 2, r = s.w / 2, front = -5, back = 5;
  const gx = s.side * (s.w / 2 - 3.2);                    // garage centre line
  // Light comes from the north-west; facing is the direction a roof plane tilts.
  const tone = facing => shades[Math.round(7.5 + 7.5 * Math.cos(h + facing + Math.PI / 4))];
  const poly = (fill, ...p) => {
    g.fillStyle = fill; g.beginPath(); g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath(); g.fill();
  };
  const FRONT = 0, RIGHT = Math.PI / 2, BACK = Math.PI, LEFT = -Math.PI / 2;

  g.fillStyle = "#dedad2"; g.fillRect(gx - 2.4, -14.5, 4.8, 7);     // driveway

  if (!detail) {
    g.fillStyle = tone(FRONT); g.fillRect(l, front, s.w, 5); g.fillRect(gx - 3, -8, 6, 4);
    g.fillStyle = tone(BACK); g.fillRect(l, 0, s.w, 5);
    return;
  }

  // Shadow falls to the south-east on screen whatever the heading
  g.save();
  g.rotate(-h); g.translate(1.1, 1.5); g.rotate(h);
  g.fillStyle = "rgba(40,45,35,.25)";
  g.fillRect(l, front, s.w, 10); g.fillRect(gx - 3.2, -8.5, 6.4, 4);
  g.restore();

  g.fillStyle = "#e6e2da"; g.fillRect(-s.side * 1.5 - 0.6, -14.5, 1.2, 9.5);   // front path

  // Main hip roof
  const a = l + 4.6, b = r - 4.6;
  poly(tone(FRONT), l, front, r, front, b, 0, a, 0);
  poly(tone(BACK), l, back, r, back, b, 0, a, 0);
  poly(tone(LEFT), l, front, l, back, a, 0);
  poly(tone(RIGHT), r, front, r, back, b, 0);
  // Garage wing, gable end to the street
  poly(tone(LEFT), gx - 3.2, -8.5, gx, -8.5, gx, -2, gx - 3.2, front);
  poly(tone(RIGHT), gx + 3.2, -8.5, gx, -8.5, gx, -2, gx + 3.2, front);

  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 0.25;          // ridge lines
  g.beginPath(); g.moveTo(a, 0); g.lineTo(b, 0); g.moveTo(gx, -8.5); g.lineTo(gx, -2); g.stroke();
  g.strokeStyle = "rgba(30,25,20,.45)"; g.lineWidth = 0.3;              // eaves
  g.beginPath();
  g.moveTo(l, front); g.lineTo(l, back); g.lineTo(r, back); g.lineTo(r, front);
  g.lineTo(gx + 3.2, front); g.lineTo(gx + 3.2, -8.5); g.lineTo(gx - 3.2, -8.5); g.lineTo(gx - 3.2, front);
  g.closePath(); g.stroke();
  if (s.chimney) { g.fillStyle = "#8d4f3c"; g.fillRect(-s.side * 3 - 0.6, 1.4, 1.3, 1.3); }

  if (s.tree) {
    const tx = -s.side * (s.w / 2 - 1.5), ty = s.tree === 1 ? -10.5 : 8.6, size = s.tree === 1 ? 2.3 : 2.8;
    for (const [dx, dy, k, fill] of [[0.5, 0.6, 1, "rgba(40,45,35,.22)"], [0, 0, 1, "#5f8f4e"], [-0.6, -0.5, 0.6, "#7fae69"]]) {
      g.fillStyle = fill; g.beginPath(); g.arc(tx + dx, ty + dy, size * k, 0, 7); g.fill();
    }
  }
}

/* Marker painter: the customer's house, enlarged, with a glowing outline. */
function paintGoalHome(g, m) {
  g.scale(4.6, 4.6);                          // markers are 100 units wide, houses about 20 m
  g.translate(0, 2);
  g.lineJoin = "round";
  for (const [width, alpha] of [[5, 0.25], [3, 0.5], [1.3, 1]]) {
    g.strokeStyle = m.glow; g.lineWidth = width; g.globalAlpha = m.opacity * alpha;
    g.beginPath(); g.rect(-8, -8.7, 16, 14.2); g.stroke();
  }
  g.globalAlpha = m.opacity;
  g.fillStyle = "#cfe3bd"; g.fillRect(-8, -8.7, 16, 14.2);
  g.save(); g.beginPath(); g.rect(-8, -8.7, 16, 14.2); g.clip();
  if (isIslandHome(m.home.id)) g.scale(0.82, 0.82);         // lake houses are bigger
  paintHouse(g, m.home, true);
  g.restore();
}
