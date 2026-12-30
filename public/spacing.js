/* Drones heading for the same place spread out as they get there, so they don't cover each other. Only where they are drawn changes:
   they still arrive, pick up, drop off and land at the same moments. */

const SPREAD_SECONDS = 3;                           // before it gets to its destination, a drone starts to make room
const SPREAD_GAP = { least: 11, most: 50 };         // metres between two of them. Zoomed out they are drawn bigger, so they need more.
const SPREAD_MOST = 110;                            // metres, the furthest one moves aside
const SPREAD_SPEED = 2.5;                           // how quickly they move over
const SPREAD_ROUNDS = 6;

const spacing = {
  /* 0 far from its destination, or on the ground, to 1 when it is there. A drone that may land comes back in line with the pad. */
  share(d) {
    if (!d.flying || !d.walker) return 0;
    const left = metresLeft(d.walker), near = Math.max(0, 1 - left / (d.fullSpeed * SPREAD_SECONDS));
    return Math.min(1, near * 2) * (d.landing && d.cleared ? Math.min(1, left / HOLD_METRES) : 1);
  },
  update(dt) {
    const list = [];
    for (const d of drones) {
      d.aside = d.aside || { x: 0, y: 0, toX: 0, toY: 0, share: 0 };         // x, y: how far it is drawn from its real place; toX, toY: where it should be
      const a = d.aside;
      a.share = this.share(d);
      if (a.share > 0) list.push(d);
      else if (!d.marker.landed) a.toX = a.toY = 0;
      const back = Math.max(0, 1 - dt * 0.8);                                // drifts back when there is room again
      if (a.share > 0) { a.toX *= back; a.toY *= back; }
    }
    if (list.length > 1) this.separate(list);
    const ease = Math.min(1, dt * SPREAD_SPEED);
    for (const d of drones) {
      const a = d.aside;
      if (!d.marker.landed) {                                                // one that sits out the wind stays put
        const k = d.at || d.marker.parked ? 1 : ease;
        a.x += (a.toX * a.share - a.x) * k;
        a.y += (a.toY * a.share - a.y) * k;
      }
      d.marker.pos = Math.abs(a.x) + Math.abs(a.y) < 0.05 ? d.pos : { x: d.pos.x + a.x, y: d.pos.y + a.y };
    }
  },
  /* Moves both over until they are far enough apart when one is at `from` and the other at `to` */
  push(p, q, from, to, gap) {
    const a = p.aside, b = q.aside;
    let x = to.x + b.toX - from.x - a.toX, y = to.y + b.toY - from.y - a.toY, far = Math.hypot(x, y);
    if (far >= gap) return;
    if (far < 0.5) { const turn = (p.number + q.number) * 2.4; x = Math.cos(turn); y = Math.sin(turn); far = 1; }      // in the same spot
    const half = (gap - far) / 2 / far;
    a.toX -= x * half; a.toY -= y * half;
    b.toX += x * half; b.toY += y * half;
  },
  separate(list) {
    const gap = Math.min(SPREAD_GAP.most, Math.max(SPREAD_GAP.least, map.sizeOf(list[0].marker) / map.scale));
    /* Where it will be hovering. Drones that go to a base wait their turn on the way there, so for those only where they are counts. */
    const ends = list.map(d => d.landing ? null : d.walker.route.pts.at(-1));
    for (let n = 0; n < SPREAD_ROUNDS; n++) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      this.push(list[i], list[j], list[i].pos, list[j].pos, gap);
      if (ends[i] && ends[j]) this.push(list[i], list[j], ends[i], ends[j], gap);
    }
    for (const { aside: a } of list) {
      const far = Math.hypot(a.toX, a.toY);
      if (far > SPREAD_MOST) { a.toX *= SPREAD_MOST / far; a.toY *= SPREAD_MOST / far; }
    }
  }
};
