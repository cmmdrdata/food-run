/* The chart under the clock: how many orders came in each hour, and what became of them. An order counts for the hour it came in,
   however late it is delivered, so the parts of a bar always add up to it. */

const LOG_HOURS = 12;                                // how many are shown, the current one included
const LOG_BAR_PIXELS = 44;                           // the height of the tallest
const LOG_PARTS = [["missed", "missed"], ["open", "open"], ["filled", "filled"]];      // from the top down

const orderLog = {
  hours: [],                                         // the latest last: { hour, came, filled, missed }
  picked: null, drawn: "",                           // picked: the one the mouse is on

  get now() {
    const hour = Math.floor(day.hour);
    if (!this.hours.length || this.hours.at(-1).hour !== hour) {
      this.hours.push({ hour, came: 0, filled: 0, missed: 0 });
      this.hours.splice(0, this.hours.length - LOG_HOURS);
    }
    return this.hours.at(-1);
  },
  /* A new order. Its `wait` stays with it whoever delivers it. */
  came(order) { order.wait.log = this.now; order.wait.log.came++; return order; },
  /* what: filled or missed. Packages aren't counted. */
  settle(wait, what) {
    if (!wait || !wait.log) return;
    wait.log[what]++;
    wait.log = null;
  },

  text: hour => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`,
  count: (h, part) => part === "open" ? Math.max(0, h.came - h.filled - h.missed) : h[part],
  draw() {
    this.now;                                        // an hour without orders gets its place too
    const { hours } = this, one = hours.includes(this.picked) ? this.picked : null, shown = one ? [one] : hours;
    const key = JSON.stringify([hours, one && hours.indexOf(one), orders.waiting.length]);
    if (key === this.drawn) return;
    this.drawn = key;
    const total = f => shown.reduce((sum, h) => sum + f(h), 0), came = total(h => h.came), many = `${commas(came)} order${came === 1 ? "" : "s"}`;
    setText("clock-orders", one ? `${many} at ${this.text(one.hour)}` : `${many} since ${this.text(hours[0].hour)} · ${commas(orders.waiting.length)} waiting`);
    for (const [part, word] of LOG_PARTS) setText(`log-${part}`, `${commas(total(h => this.count(h, part)))} ${word}`);
    const most = Math.max(5, ...hours.map(h => h.came)), first = LOG_HOURS - hours.length;
    [...$("log-bars").children].forEach((slot, i) => {
      const h = hours[i - first], [bar, label] = slot.children;
      slot.classList.toggle("picked", !!h && h === one);
      LOG_PARTS.forEach(([part], n) => { bar.children[n].style.height = `${h ? this.count(h, part) / most * LOG_BAR_PIXELS : 0}px`; });
      const text = h && h.hour % 3 === 0 ? this.text(h.hour).replace(" ", "").toLowerCase() : "";
      if (label.textContent !== text) label.textContent = text;
    });
    $("log-bars").ariaLabel = `Orders by the hour. ${hours.map(h => `${this.text(h.hour)}: ${h.came} orders, ${h.filled} filled, ${h.missed} missed`).join(". ")}`;
  },
  /* Called once by game.js when everything has loaded */
  listen() {
    $("log-bars").replaceChildren(...Array.from({ length: LOG_HOURS }, (_, i) => {
      const slot = document.createElement("div"), bar = document.createElement("div"), label = document.createElement("small");
      bar.append(...LOG_PARTS.map(([part]) => { const s = document.createElement("i"); s.className = part; return s; }));
      slot.append(bar, label);
      slot.onpointerenter = () => { this.picked = this.hours[i - (LOG_HOURS - this.hours.length)] || null; this.draw(); };
      return slot;
    }));
    $("log-bars").onpointerleave = () => { this.picked = null; this.draw(); };
  },

  /* Orders on the way aren't saved, so only the settled ones count */
  toSave() { return this.hours.map(h => [h.hour, h.filled, h.missed]); },
  restore(s) {
    if (!Array.isArray(s)) return;
    const whole = n => Number.isInteger(n) && n >= 0;
    this.hours = s.filter(h => Array.isArray(h) && h.length === 3 && h.every(whole) && h[0] < 24).slice(-LOG_HOURS).map(([hour, filled, missed]) => ({ hour, came: filled + missed, filled, missed }));
  }
};
