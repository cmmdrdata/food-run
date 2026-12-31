/* The trend of the time repairs take, on the Mechanics tab: a dot for each repair of the last 24 hours, and a line for the average of the four hours before
   each moment. The shifts are marked, to see when repairs get slow. */

const TREND_LOOK = { line: "#257de0", grid: "#e7e7e7", axis: "#c2c2c2", ink: "#666666", band: "#f6f7f9" };
const TREND_OVER = 4, TREND_STEP = 0.5;              // hours: what each point of the line is the average of, and between two points
const TREND_COMPARE = 6, TREND_SAME = 0.15;          // hours: the latest against those before. Less of a difference than this share is no change.

const repairChart = {
  at: null, shape: null,
  /* Repairs finished in the hours from `far` to `near` ago */
  between: (far, near) => [...repairLog.older, ...repairLog.list].filter(r => day.elapsed - r.at < far && day.elapsed - r.at >= near),
  points() {
    const list = [];
    for (let ago = 24; ago >= 0; ago -= TREND_STEP) { const some = this.between(ago + TREND_OVER, ago); list.push({ ago, count: some.length, hours: repairLog.average(some) }); }
    return list;
  },
  trend() {
    const now = repairLog.average(this.between(TREND_COMPARE, 0)), before = repairLog.average(this.between(TREND_COMPARE * 2, TREND_COMPARE));
    if (now === null || before === null) return ["", "Not enough repairs yet to see a trend."];
    const change = before ? now / before - 1 : 0, text = `${mechanics.hours(now)} over the last ${TREND_COMPARE} hours, ${mechanics.hours(before)} in the ${TREND_COMPARE} before.`;
    return Math.abs(change) < TREND_SAME ? ["", `➡️ Holding steady: ${text}`] : change > 0 ? ["worse", `📈 Getting slower: ${text}`] : ["better", `📉 Getting faster: ${text}`];
  },
  draw(on) {
    on = on && repairLog.list.length > 1;
    $("repair-trend").hidden = !on;
    if (!on) return;
    const [kind, text] = this.trend();
    setText("trend-text", text);
    $("trend-text").className = kind;
    this.drawChart();
  },
  drawChart() {
    const box = $("trend-chart"), W = Math.max(420, box.clientWidth), pts = this.points(), L = 40, R = 12, T = 20, H1 = 120, B = 20, H = T + H1 + B, { line, grid, axis, ink, band } = TREND_LOOK;
    const most = Math.max(2, ...repairLog.list.map(r => r.hours), ...pts.map(p => p.hours || 0)), step = [1, 2, 5, 10, 20, 50].find(s => most / s <= 5) || 100, top = Math.ceil(most / step) * step;
    const x = ago => L + (W - L - R) * (1 - ago / 24), y = v => T + H1 * (1 - v / top), n = v => v.toFixed(1), text = (tx, ty, t, anchor) => `<text x="${n(tx)}" y="${n(ty)}" text-anchor="${anchor}" fill="${ink}" font-size="11">${t}</text>`;
    let s = "";
    SHIFTS.forEach(([name, from, to], i) => {
      const crew = jobs.crew.filter(m => mechanics.shiftOf(m) === i).length, start = (day.hour - from + 24) % 24;      // hours since it last started
      for (const began of [start + 24, start]) {
        const a = Math.min(24, began), b = Math.max(0, began - SHIFT_HOURS);
        if (a <= b) continue;
        if (i === 1) s += `<rect x="${n(x(a))}" y="${T}" width="${n(x(b) - x(a))}" height="${H1}" fill="${band}"/>`;
        else if (a < 24) s += `<line x1="${n(x(a))}" x2="${n(x(a))}" y1="${T}" y2="${T + H1}" stroke="${grid}"/>`;
        if (x(b) - x(a) > 90) s += text((x(a) + x(b)) / 2, 12, `${name[0].toUpperCase()}${name.slice(1)} shift: ${crew}`, "middle");
      }
    });
    for (let v = 0; v <= top; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${n(y(v))}" y2="${n(y(v))}" stroke="${v ? grid : axis}"/>` + text(L - 6, y(v) + 4, `${v}h`, "end");
    for (let ago = day.hour % 3; ago < 23.5; ago += 3) if (ago > 1.2) s += text(x(ago), H - 5, mechanics.clockText(Math.round(day.hour - ago + 24) % 24), "middle");
    s += text(W - R, H - 5, "Now", "end");
    for (const r of repairLog.list) s += `<circle cx="${n(x(Math.min(24, day.elapsed - r.at)))}" cy="${n(y(r.hours))}" r="3" fill="${line}" opacity=".3"/>`;
    let d = "", pen = false;
    for (const p of pts) { if (p.hours === null) { pen = false; continue; } d += `${pen ? "L" : "M"}${n(x(p.ago))} ${n(y(p.hours))}`; pen = true; }
    s += `<path d="${d}" fill="none" stroke="${line}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    const dot = p => p.hours === null ? "" : `<circle cx="${n(x(p.ago))}" cy="${n(y(p.hours))}" r="4" fill="${line}" stroke="#fff" stroke-width="2"/>`;
    s += dot(pts.at(-1));
    const p = this.at === null ? null : pts[this.at], tip = $("trend-tip");
    if (p) s += `<line x1="${n(x(p.ago))}" x2="${n(x(p.ago))}" y1="${T}" y2="${T + H1}" stroke="${ink}"/>` + dot(p);
    this.shape = { L, R, W, count: pts.length };
    const svg = $("trend-svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("height", H);
    svg.innerHTML = s;
    tip.hidden = !p;
    if (!p) return;
    const h = (day.hour - p.ago + 48) % 24, half = Math.floor(h * 2) / 2;
    fillRows("trend-tip-rows", [[p.ago ? `About ${Math.floor(half) % 12 || 12}:${half % 1 ? "30" : "00"} ${half < 12 ? "AM" : "PM"}` : "Now", ""], ["Average time to repair", p.hours === null ? "–" : mechanics.hours(p.hours)], [`Repairs in those ${TREND_OVER} hours`, String(p.count)]]);
    const at = x(p.ago) / W * box.clientWidth, right = at > box.clientWidth / 2;
    tip.style.left = right ? "" : `${at + 12}px`;
    tip.style.right = right ? `${box.clientWidth - at + 12}px` : "";
  },
  listen() {
    const box = $("trend-chart"), point = i => { this.at = i; this.drawChart(); };
    box.onpointermove = e => {
      if (!this.shape) return;
      const r = box.getBoundingClientRect(), { L, R, W, count } = this.shape;
      point(Math.min(count - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (count - 1)))));
    };
    box.onpointerleave = box.onblur = () => point(null);
    box.onkeydown = e => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by || !this.shape) return;
      e.preventDefault(); e.stopPropagation();
      point(Math.min(this.shape.count - 1, Math.max(0, (this.at ?? this.shape.count) + by)));
    };
  }
};
