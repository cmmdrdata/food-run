/* Drawn vehicles. Each painter draws around (0,0), facing up, about 100 units wide. */

const BATTERY_LIGHT = { ok: "#22c55e", low: "#f59e0b", charging: "#38bdf8" };

/* The pool of light under a drone at night. It tightens and brightens as the drone arrives. */
function paintSpotlight(g, strength) {
  const r = 290 - 80 * strength, f = g.createRadialGradient(0, 0, 0, 0, 0, r);
  f.addColorStop(0, "rgba(255,246,190,.55)"); f.addColorStop(0.55, "rgba(255,232,120,.42)");
  f.addColorStop(0.85, "rgba(255,214,70,.28)"); f.addColorStop(1, "rgba(255,214,70,0)");
  g.save();
  g.globalAlpha *= strength * sky.darkness;
  g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.restore();
}

const DRONE_COLOURS = ["#e8ebef", "#7dd3fc", "#fbbf24", "#c084fc", "#4ade80"];      // by version
const DRONE_DEPTH = 0.011;                    // how much bigger a part looks for each unit it is nearer to the viewer
const roundedBox = (x, y, w, h, r) => [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]]
  .flatMap(([cx, cy, q]) => [0, 1, 2, 3, 4].map(k => { const a = (q + k / 4) * Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
const DRONE_SHAPES = { body: roundedBox(-11, -20, 22, 40, 9), hatch: roundedBox(-6, -4, 12, 18, 3), box: roundedBox(-23, -13, 46, 30, 1) };
const DRONE_ROTORS = [[-30, -28], [30, -28], [-30, 28], [30, 28]];
const ROUND = Array.from({ length: 18 }, (_, i) => [Math.cos(i * Math.PI / 9), Math.sin(i * Math.PI / 9)]);

/* One solid thing, seen from above: every part goes through at(), so all of it tilts together.
   m.lean: { side, front } in radians, to the right and forward */
function paintDrone(g, m, now) {
  if (m.spotlight > 0 && sky.darkness > 0.01) paintSpotlight(g, m.spotlight);
  const spinning = m.battery !== "charging" && !m.parked && !m.landed;
  const lift = spinning ? 9 : 2;                // shadow sits further away in flight
  const { side, front } = m.lean || { side: 0, front: 0 }, ss = Math.sin(side), sf = Math.sin(front), cs = Math.cos(side), cf = Math.cos(front);
  /* Where a point of the drone shows up. z: height above the middle of the body. The low side is further away, so smaller. */
  const at = (x, y, z = 0) => { const near = 1 + (y * sf - x * ss + z * cs * cf) * DRONE_DEPTH; return [(x * cs + z * ss) * near, (y * cf - z * sf) * near]; };
  const line = (points, z) => { points.forEach(([x, y], i) => { const [a, b] = at(x, y, z); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
  const shape = (points, z) => { g.beginPath(); line(points, z); g.closePath(); };
  const circle = (x, y, r, z) => shape(ROUND.map(([a, b]) => [x + a * r, y + b * r]), z);
  const solid = (points, from, to, fill) => { g.fillStyle = fill; for (let z = from; z < to; z += 2) { shape(points, z); g.fill(); } };      // its sides
  const arms = () => { g.beginPath(); for (const [x, y] of DRONE_ROTORS) line([[x * 0.25, y * 0.3], [x, y]], 0); g.stroke(); };
  g.lineCap = "round"; g.lineJoin = "round";
  if (m.hovering) { const bob = 1 + 0.06 * Math.sin(now * 0.012); g.scale(bob, bob); }

  // Ground shadow, always cast down-right on screen whatever the heading
  g.save();
  g.rotate(-m.heading); g.translate(lift, lift * 1.3); g.rotate(m.heading);
  g.fillStyle = g.strokeStyle = "rgba(0,0,0,.22)";
  g.lineWidth = 7; arms(); shape(DRONE_SHAPES.body, 0); g.fill();
  for (const [x, y] of DRONE_ROTORS) { circle(x, y, 13, 0); g.fill(); }
  g.restore();

  // Delivery box slung under the body
  if (m.cargo) {
    solid(DRONE_SHAPES.box, -26, -10, "#7c5326");
    shape(DRONE_SHAPES.box, -10); g.fillStyle = "#c08a4e"; g.fill();
    g.strokeStyle = "#7c5326"; g.lineWidth = 2; g.stroke();
  }

  // Underside of the body, then the arms
  solid(DRONE_SHAPES.body, -10, 0, "#23282f");
  g.strokeStyle = "#1f2329"; g.lineWidth = 8; arms();
  g.strokeStyle = "#4b525c"; g.lineWidth = 3.5; arms();

  // Body shell and battery hatch
  const TOP = 8, colour = DRONE_COLOURS[(m.version || 1) - 1];
  solid(DRONE_SHAPES.body, 0, TOP, "#3a4048");
  shape(DRONE_SHAPES.body, TOP); g.fillStyle = colour; g.fill();
  const steep = Math.hypot(ss, sf);
  if (steep > 0.02) {                           // light on the high end, shade on the low one
    const [x, y] = [ss / steep * 20, -sf / steep * 20], f = g.createLinearGradient(-x, -y, x, y), much = Math.min(0.5, steep * 1.3);
    f.addColorStop(0, `rgba(255,255,255,${much})`); f.addColorStop(0.45, "rgba(255,255,255,0)"); f.addColorStop(1, `rgba(0,0,0,${much})`);
    g.fillStyle = f; g.fill();
  }
  g.strokeStyle = "#3a4048"; g.lineWidth = 2.5; g.stroke();
  shape(DRONE_SHAPES.hatch, TOP); g.fillStyle = "#aab1bb"; g.fill();

  // Camera at the nose, battery light at the tail
  g.fillStyle = "#14171b"; circle(0, -17, 5.5, TOP); g.fill();
  g.fillStyle = "#6aa9e0"; circle(-1.2, -18.2, 1.9, TOP); g.fill();
  g.fillStyle = BATTERY_LIGHT[m.battery]; circle(0, 15, 4, TOP); g.fill();

  // Motors and propellers
  DRONE_ROTORS.forEach(([x, y], i) => {
    solid(ROUND.map(([a, b]) => [x + a * 5, y + b * 5]), 0, TOP, "#14171b");
    if (spinning) {
      circle(x, y, 19, TOP); g.fillStyle = "rgba(70,80,95,.16)"; g.fill();
      g.strokeStyle = "rgba(50,58,70,.35)"; g.lineWidth = 1; g.stroke();
    }
    const dir = i === 0 || i === 3 ? 1 : -1;
    const a = spinning ? dir * now * 0.021 + i : dir * 0.6;
    const dx = Math.cos(a) * 18, dy = Math.sin(a) * 18;
    g.strokeStyle = spinning ? "rgba(25,29,35,.6)" : "#23272d"; g.lineWidth = 3.5;
    g.beginPath(); line([[x - dx, y - dy], [x + dx, y + dy]], TOP); g.stroke();
    g.fillStyle = "#14171b"; circle(x, y, 5, TOP); g.fill();
  });
}

/* Car seen from above. Marker options: body and dark (colours), taxi, cargo, servicing. */
function paintCar(g, m) {
  const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  const shape = (pts, fill) => {
    g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath(); g.fillStyle = fill; g.fill();
  };

  // Shadow, always cast down-right on screen whatever the heading
  g.save();
  g.rotate(-m.heading); g.translate(3, 4); g.rotate(m.heading);
  box(-22, -46, 44, 92, 14, "rgba(0,0,0,.28)");
  g.restore();

  // Tyres and mirrors
  for (const x of [-23, 17]) for (const y of [-33, 17]) box(x, y, 6, 16, 2, "#17191d");
  box(-27, -14, 7, 5, 2, m.dark); box(20, -14, 7, 5, 2, m.dark);

  // Body
  g.beginPath(); g.roundRect(-21, -46, 42, 92, [15, 15, 11, 11]);
  g.fillStyle = m.body; g.fill(); g.strokeStyle = m.dark; g.lineWidth = 2.5; g.stroke();
  g.lineWidth = 1.5; g.beginPath();
  g.moveTo(-11, -42); g.lineTo(-13, -21); g.moveTo(11, -42); g.lineTo(13, -21); g.stroke();

  // Glass, then the roof on top
  shape([[-17, -19], [17, -19], [13, -6], [-13, -6]], "#26333f");
  shape([[-13, 23], [13, 23], [16, 33], [-16, 33]], "#26333f");
  shape([[-18, -14], [-15, -4], [-15, 21], [-18, 29]], "#26333f");
  shape([[18, -14], [15, -4], [15, 21], [18, 29]], "#26333f");
  box(-14, -7, 28, 31, 5, m.body);
  shape([[-14, -18], [-5, -18], [-8, -8], [-11, -8]], "rgba(255,255,255,.28)");

  // Lights
  box(-18, -45, 9, 5, 2, "#fff7c9"); box(9, -45, 9, 5, 2, "#fff7c9");
  box(-18, 41, 9, 4, 2, "#dc2626"); box(9, 41, 9, 4, 2, "#dc2626");

  if (m.braking) {                              // glowing brake lights
    for (const x of [-13.5, 13.5]) {
      g.fillStyle = "rgba(255,30,30,.35)"; g.beginPath(); g.arc(x, 46, 17, 0, 7); g.fill();
      box(x - 7, 40, 14, 8, 3, "#ff2a2a");
    }
  }

  if (m.auto) {                                 // sensors on the roof instead of a taxi sign
    box(-11, -4, 22, 9, 3, "#1e293b");
    g.fillStyle = "#38bdf8"; g.beginPath(); g.arc(0, 0.5, 3.5, 0, 7); g.fill();
  } else if (m.taxi) {
    for (let i = 0; i < 6; i++) for (const x of [-14, 10.5]) box(x, -6 + i * 5, 3.5, 2.5, 0, "#1f2329");
    box(-8, -3, 16, 7, 2, "#fffbe6");
    g.strokeStyle = "#1f2329"; g.lineWidth = 1; g.stroke();
  }
  if (m.cargo) {                                // insulated food bag on the roof
    box(-8, 7, 16, 14, 2, "#c2301f");
    g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-8, 14); g.lineTo(8, 14); g.stroke();
  }
  if (m.passenger) {                            // someone in the back seat
    g.fillStyle = "#7c3aed"; g.beginPath(); g.arc(5, 25, 6.5, 0, 7); g.fill();
    g.fillStyle = "#f2c9a1"; g.beginPath(); g.arc(5, 23, 4, 0, 7); g.fill();
  }
  if (m.towed) {                                // tow truck in front, facing the same way
    for (const x of [-25, 18]) for (const y of [-136, -80]) box(x, y, 7, 18, 2, "#17191d");
    box(-3, -72, 6, 30, 1, "#4b5563");          // tow bar
    box(-22, -100, 44, 34, 4, "#9ca3af"); box(-17, -95, 34, 24, 2, "#6b7280");
    box(-22, -148, 44, 46, 10, "#ea580c");
    shape([[-17, -136], [17, -136], [14, -126], [-14, -126]], "#26333f");
    box(-15, -112, 30, 6, 2, Date.now() % 700 < 350 ? "#fde047" : "#f59e0b");      // flashing beacon
  }
  if (m.wrecked || m.broken) {
    g.save(); g.rotate(-m.heading);
    g.font = '60px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000"; g.fillText(m.broken ? "🔧" : "💥", 0, 3);
    g.restore();
  }
  if (m.servicing) {
    g.rotate(-m.heading);
    g.font = '44px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("⛽", 0, 3);
  }
}
