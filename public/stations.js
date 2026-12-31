/* Gas stations: permanent buildings on main roads where cars refuel.
   Drawn in metres around (0,0) with the street towards -y. */

const PUMP_SPOTS = [[-5.5, -4], [5.5, -4], [0, -4]];       // where a car can stand, in station metres

/* For stations that have no name on the map. Always given out in this order, so that each keeps its own. */
const STATION_NAMES = ["Sunrise Fuel", "Lone Star Pump", "Pelican Fuel", "Gulf Breeze Gas", "Driftwood Gas", "Sandpiper Stop", "Seawall Service", "Blue Marlin Gas",
  "Lighthouse Gas", "Palm Tree Fuel", "Red Snapper Stop", "Tumbleweed Gas", "Anchor Fuel", "Coral Corner Gas", "Mockingbird Gas", "Bluebonnet Fuel", "Dolphin Gas", "High Tide Fuel"];

/* A business from OpenStreetMap, turned to face its nearest street. Invented homes make way. */
function realLot([x, y, , name, address]) {
  const stop = Roads.snap({ x, y }, true), reach = dist({ x, y }, stop);
  Homes.clear(x, y, x, y, h => dist(h, { x, y }) < 30);
  return { x, y, heading: Math.atan2(stop.x - x, stop.y - y), stop, reach, name, address, scale: 1 };
}

const Stations = (() => {
  const list = typeof REAL_STATIONS === "undefined" ? STATION_DATA.map(invented).filter(s => dist(s, s.stop) < 45)
    : REAL_STATIONS.map(s => s[2] === null ? real(s) : invented(s));
  list.filter(s => !s.name).forEach((s, i) => {
    const round = Math.floor(i / STATION_NAMES.length);
    Object.assign(s, { nameless: true, name: STATION_NAMES[i % STATION_NAMES.length] + (round ? ` ${round + 1}` : "") });
  });

  function invented([x, y, deg]) {
    const heading = deg * Math.PI / 180;
    const stop = Roads.snap({ x: x + Math.sin(heading) * 27, y: y + Math.cos(heading) * 27 }, true);
    return finish({ x, y, heading, stop });
  }
  function real(data) { return finish(realLot(data)); }
  function finish(station) {
    return Object.assign(station, { draw: drawStation, pos: station, size: 36 * START_SCALE, zoomRange: [0, Infinity], info: () => stationInfo(station) });
  }

  /* Those that have power: see outages */
  function open() { const on = list.filter(s => !s.outUntil); return on.length ? on : list; }
  /* A pump at the closest station that is open. `stop` is the place on the road to turn in from. */
  function nearestPump(from) {
    const on = open();
    let best = on[0];
    for (const s of on) if (dist(from, s) < dist(from, best)) best = s;
    const [px, py] = PUMP_SPOTS[Math.floor(Math.random() * PUMP_SPOTS.length)];
    const c = Math.cos(best.heading), n = Math.sin(best.heading);
    return { x: best.x + px * c - py * n, y: best.y - px * n - py * c, stop: best.stop, station: best };
  }
  return { list, open, nearestPump };
})();

/* Marker painter for the station the player is heading to: same place, same size, plus a glow. */
const STATION_UNITS = 2.6;                                 // markers are 100 units wide
const STATION_MARKER_SIZE = 100 / STATION_UNITS;           // metres across, so it matches the map exactly
function paintStation(g, m) {
  g.scale(STATION_UNITS, STATION_UNITS);
  g.lineJoin = "round";
  for (const [width, alpha] of [[7, 0.25], [4, 0.5], [1.8, 1]]) {
    g.globalAlpha = m.opacity * alpha;
    g.strokeStyle = m.glow; g.lineWidth = width; g.beginPath(); g.roundRect(-18, -14, 36, 28, 2); g.stroke();
  }
  g.globalAlpha = m.opacity;
  drawStation(g, m);
}

/* The building itself, in metres. Drawn into the map like the houses. */
const OWN_LOT = "#22a05a";            // the ground at restaurants and gas stations the player owns
function drawStation(g, m) {
  const rect = (x, y, w, h, fill, r = 0) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  const shadow = (x, y, w, h, d) => {                      // falls to the south-east on screen
    g.save(); g.rotate(-m.heading); g.translate(d, d * 1.3); g.rotate(m.heading);
    rect(x, y, w, h, "rgba(20,24,32,.3)", 0.6); g.restore();
  };

  // Lot, kerb islands and parking bays
  const reach = m.reach || 24;
  if (reach < 60) for (const x of [-15, 8]) rect(x, -reach, 7, reach - 13, "#8b9099");     // driveways to the road
  rect(-18, -14, 36, 28, m.owned ? OWN_LOT : "#8b9099", 2);
  rect(-6, -14, 12, 1.6, "#6fa35c", 0.6);
  g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 0.3; g.beginPath();
  for (let x = -16.5; x <= -9.9; x += 3.2) { g.moveTo(x, 4); g.lineTo(x, 9); }
  g.stroke();

  // Shop: flat roof with a parapet, a red front fascia, windows and rooftop units
  shadow(-7, 4, 23, 9, 1.2);
  rect(-7, 4, 23, 9, "#d8d4cb", 0.4);
  rect(-6.2, 5.6, 21.4, 6.6, "#c4bfb4", 0.3);
  rect(-7, 3.4, 23, 1.7, "#d62828");
  rect(-2, 3.1, 13, 0.6, "#bfe3f5");
  rect(-3.5, 7.2, 3.4, 2.8, "#9aa0a8", 0.3); rect(9.5, 8, 2.8, 2.6, "#9aa0a8", 0.3);

  // Pump islands under a see-through canopy, so the car filling up stays visible
  for (const x of [-9, -2.8, 2.8, 9]) {
    rect(x - 0.7, -8, 1.4, 8, "#d9dbde", 0.7);
    for (const y of [-6.6, -3]) { rect(x - 0.6, y, 1.2, 1.7, "#d62828", 0.2); rect(x - 0.35, y + 0.3, 0.7, 0.6, "#eaf6ff"); }
  }
  shadow(-11.5, -9, 23, 10, 0.9);
  rect(-11.5, -9, 23, 10, "rgba(255,255,255,.42)", 0.5);
  g.strokeStyle = "#d62828"; g.lineWidth = 0.9; g.beginPath(); g.roundRect(-11.5, -9, 23, 10, 0.5); g.stroke();

  solar.paint(g, m);

  // Price sign by the road, always upright
  g.save(); g.translate(14.8, -10.5); g.rotate(-m.heading);
  rect(-2.6, -2.6, 5.2, 5.2, "#d62828", 0.8);
  g.font = '4px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("⛽", 0, 0.3);
  g.restore();
}
