/* Traffic lights where two main roads (tertiary or bigger) meet.
   The two crossing directions take turns, so one is always red. */

const GREEN_SECONDS = 6, YELLOW_SECONDS = 1;      // yellow is the end of the green; cars still go
const STOP_LINE = 38;                             // metres before the junction where cars wait (cars are drawn oversized)

const Lights = (() => {
  const nodes = new Map();                        // node -> { arms, roads: name -> {cls, heading} }
  for (const [cls, , , nameIx, ids] of MAP_DATA.roads) {
    const name = MAP_DATA.names[nameIx];
    if (cls < 1 || cls > 4 || !name) continue;
    ids.forEach((id, i) => {
      if (!nodes.has(id)) nodes.set(id, { arms: 0, roads: new Map() });
      const n = nodes.get(id), a = ids[Math.max(0, i - 1)], b = ids[Math.min(ids.length - 1, i + 1)];
      n.arms += i > 0 && i < ids.length - 1 ? 2 : 1;
      n.roads.set(name, { cls, heading: Math.atan2(Roads.X[b] - Roads.X[a], Roads.Y[b] - Roads.Y[a]) });
    });
  }
  const list = [], byNode = new Map();
  for (const [id, n] of nodes) {
    if (n.arms < 3 || n.roads.size < 2) continue;
    const biggest = [...n.roads.values()].sort((a, b) => b.cls - a.cls)[0];
    // Divided roads cross at several nodes: treat those as one junction.
    const p = { x: Roads.X[id], y: Roads.Y[id] };
    let light = list.find(l => dist(l, p) < 55);
    if (!light) {
      light = { x: p.x, y: p.y, axis: biggest.heading, offset: Math.random() * 2 * GREEN_SECONDS, points: [], roads: new Map() };
      list.push(light);
    }
    light.points.push(p);
    for (const [name, r] of n.roads) {              // true for roads along the main axis
      if (!light.roads.has(name)) light.roads.set(name, Math.abs(Math.cos(r.heading - light.axis)) > Math.SQRT1_2);
    }
    byNode.set(id, light);
  }
  for (const l of list) for (const k of ["x", "y"]) l[k] = l.points.reduce((s, p) => s + p[k], 0) / l.points.length;

  /* "green", "yellow" or "red" for traffic along the main axis (or across it). */
  function colour(light, along) {
    const t = (clock + light.offset) % (2 * GREEN_SECONDS), mainTurn = t < GREEN_SECONDS;
    if (mainTurn !== along) return "red";
    return t % GREEN_SECONDS > GREEN_SECONDS - YELLOW_SECONDS ? "yellow" : "green";
  }
  const untilChange = light => GREEN_SECONDS - (clock + light.offset) % GREEN_SECONDS;
  const isRed = (light, heading) =>
    !!settings.lights.on && colour(light, Math.abs(Math.cos(heading - light.axis)) > Math.SQRT1_2) === "red";

  /* Where a route has to watch for a light: [{ at: metres from the start, light, heading }] */
  function stopsOn(pts) {
    const stops = [];
    let gone = 0, last = null, lastAt = 0;
    for (let i = 1; i < pts.length; i++) {
      const step = dist(pts[i - 1], pts[i]);
      gone += step;
      const light = pts[i].node !== undefined && byNode.get(pts[i].node);
      if (!light || i === pts.length - 1) continue;
      if (light !== last || gone - lastAt > 150) {
        const at = gone - STOP_LINE;
        if (at > -1) {
          const heading = Math.atan2(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          stops.push({ at: Math.max(0, at), light, heading });
        }
      }
      last = light; lastAt = gone;
    }
    return stops;
  }
  return { list, colour, untilChange, isRed, stopsOn };
})();

/* Marker painter: a signal on each side of the junction. */
function paintLight(g, m) {
  const SHADE = { green: "#22c55e", yellow: "#facc15", red: "#ef4444" };
  for (const [x, y, along] of [[0, -32, true], [0, 32, true], [-32, 0, false], [32, 0, false]]) {
    g.fillStyle = "#1f2937"; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill();
    g.fillStyle = SHADE[Lights.colour(m.light, along)]; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill();
  }
}
