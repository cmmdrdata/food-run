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

const DRONE_COLOURS = ["#e8ebef", "#7dd3fc", "#fbbf24", "#c084fc"];      // by version
function paintDrone(g, m, now) {
  if (m.spotlight > 0 && sky.darkness > 0.01) paintSpotlight(g, m.spotlight);
  const spinning = m.battery !== "charging" && !m.parked && !m.landed;
  const lift = spinning ? 9 : 2;                // shadow sits further away in flight
  const rotors = [[-30, -28], [30, -28], [-30, 28], [30, 28]];
  const circle = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); };
  const arms = () => {
    g.beginPath();
    for (const [x, y] of rotors) { g.moveTo(x * 0.25, y * 0.3); g.lineTo(x, y); }
    g.stroke();
  };
  const body = () => { g.beginPath(); g.roundRect(-11, -20, 22, 40, 9); };
  g.lineCap = "round";
  if (m.hovering) { const bob = 1 + 0.06 * Math.sin(now * 0.012); g.scale(bob, bob); }

  // Ground shadow, always cast down-right on screen whatever the heading
  g.save();
  g.rotate(-m.heading); g.translate(lift, lift * 1.3); g.rotate(m.heading);
  g.fillStyle = g.strokeStyle = "rgba(0,0,0,.22)";
  g.lineWidth = 7; arms(); body(); g.fill();
  for (const [x, y] of rotors) { circle(x, y, 13); g.fill(); }
  g.restore();

  // Arms
  g.strokeStyle = "#1f2329"; g.lineWidth = 8; arms();
  g.strokeStyle = "#4b525c"; g.lineWidth = 3.5; arms();

  // Delivery box slung under the body
  if (m.cargo) {
    g.fillStyle = "#c08a4e"; g.strokeStyle = "#7c5326"; g.lineWidth = 2;
    g.beginPath(); g.rect(-23, -13, 46, 30); g.fill(); g.stroke();
  }

  // Body shell, top highlight and battery hatch
  body(); g.fillStyle = DRONE_COLOURS[(m.version || 1) - 1]; g.fill();
  g.strokeStyle = "#3a4048"; g.lineWidth = 2.5; g.stroke();
  g.fillStyle = "#aab1bb"; g.beginPath(); g.roundRect(-6, -4, 12, 18, 3); g.fill();

  // Camera at the nose, battery light at the tail
  g.fillStyle = "#14171b"; circle(0, -17, 5.5); g.fill();
  g.fillStyle = "#6aa9e0"; circle(-1.2, -18.2, 1.9); g.fill();
  g.fillStyle = BATTERY_LIGHT[m.battery]; circle(0, 15, 4); g.fill();

  // Motors and propellers
  rotors.forEach(([x, y], i) => {
    if (spinning) {
      circle(x, y, 19); g.fillStyle = "rgba(70,80,95,.16)"; g.fill();
      g.strokeStyle = "rgba(50,58,70,.35)"; g.lineWidth = 1; g.stroke();
    }
    const dir = i === 0 || i === 3 ? 1 : -1;
    const a = spinning ? dir * now * 0.021 + i : dir * 0.6;
    const dx = Math.cos(a) * 18, dy = Math.sin(a) * 18;
    g.strokeStyle = spinning ? "rgba(25,29,35,.6)" : "#23272d"; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(x - dx, y - dy); g.lineTo(x + dx, y + dy); g.stroke();
    g.fillStyle = "#14171b"; circle(x, y, 5); g.fill();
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
