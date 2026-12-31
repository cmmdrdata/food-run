/* Crowds: each map has a few landmarks where people gather now and then, always the same ones. For a few hours that part of town orders
   three to five times as much, delivered to the crowd, and the drones and taxis from around there take those orders before any others.
   A charity may also hold a celebration there, to thank the player for a large donation: a bigger crowd, in groups that each order a lot. */

const CROWD_EVERY_HOURS = [12, 36];                  // on the game clock, from the end of one to the next
const CROWD_HOURS = [2, 5], CROWD_DEMAND = [3, 5];
const CROWD_START = [9, 20];                         // hours of the day at which one can begin
const CROWD_SHARE = 0.25;                            // a neighborhood gets one base's part of all orders, and no more than this
const CROWD_AREA = 3200;                             // metres: drones and taxis that live this close are "around there"
const CROWD_FOOD_MILES = 2.5;                        // how far away the restaurants they order from are
const LANDMARK_MILES = 1.5, LANDMARKS_APART = 900;   // miles from a base, and metres from each other
const CROWD_PEOPLE = 26, CROWD_SHORE = 7;            // how many are drawn, and metres they keep from the water
const PARTY = { emoji: "🎉", name: "Celebration", people: 60, demand: [6, 8], hours: [3, 5], in: [3, 8], from: 10, to: 18, apart: 6 };      // in: hours from the donation. from, to: when it can begin. apart: hours without another crowd before it
const GROUP = { from: 4, to: 12, each: 2 };          // people in a group at a celebration, and how many a usual order feeds: the rest costs extra
const CROWD_BADGE = { color: "#fef3c7", ring: "#f59e0b" };
const LANDMARKS = [
  { icon: "🏟️", name: "the stadium", events: [["🏈", "Football game"], ["⚾", "Baseball game"], ["⚽", "Soccer match"]] },
  { icon: "🎡", name: "the fairgrounds", events: [["🎠", "County fair"], ["🐎", "Rodeo"], ["🎪", "Circus"]] },
  { icon: "⛲", name: "the town square", events: [["🧺", "Farmers market"], ["🎨", "Art festival"], ["🌮", "Food festival"]] },
  { icon: "🎸", name: "the amphitheater", events: [["🎸", "Rock concert"], ["🎷", "Jazz festival"], ["🎤", "Music festival"]] },
  { icon: "🏛️", name: "the convention center", events: [["🦸", "Comic convention"], ["🎮", "Gaming expo"], ["🚗", "Car show"]] }
];

const crowds = {
  places: [], now: null, next: null, party: null, due: 0, last: -1,      // places: { kind, x, y, stop, marker }; now: { place, emoji, name, times, until, id, served, paid, party }
                                                            // party: { place, at, who } the celebration that is planned

  /* Called once the game is loaded: a map without landmarks gets some, near the bases so that there are drones around */
  setUp() {
    for (let kind = this.places.length; kind < LANDMARKS.length; kind++) {
      let best = null, bestApart = -1;
      for (let i = 0; i < 40; i++) {
        const p = Roads.randomNear(bases[Math.floor(Math.random() * bases.length)], LANDMARK_MILES);
        if (!p || onIsland(p)) continue;
        const apart = Math.min(LANDMARKS_APART, ...[...this.places, ...bases].map(q => dist(p, q)));
        if (apart > bestApart) { best = p; bestApart = apart; }
        if (apart >= LANDMARKS_APART) break;
      }
      if (best) this.addPlace(kind, best);
    }
  },
  addPlace(kind, { x, y }) {
    const stop = Roads.snap({ x, y }, true), place = { kind, x: stop.x, y: stop.y, stop };
    place.marker = map.addMarker({ pos: { x: place.x, y: place.y }, emoji: LANDMARKS[kind].icon, color: "#ffffff", ring: "#f59e0b", size: 30, zoomRange: [18, 60], z: 3, info: () => this.info(place) });
    this.places.push(place);
  },
  /* Where people stand: fixed spots around the landmark, on dry land and not on top of a house */
  spots(place) {
    if (place.spots) return place.spots;
    const list = [], dry = p => [[0, 0], [CROWD_SHORE, 0], [-CROWD_SHORE, 0], [0, CROWD_SHORE], [0, -CROWD_SHORE]].every(([x, y]) => !inWater({ x: p.x + x, y: p.y + y }));
    for (let i = 0; i < 400 && list.length < PARTY.people; i++) {
      const a = i * 2.39996, r = 24 + 9 * Math.sqrt(i), p = { x: place.x + r * Math.cos(a), y: place.y + r * Math.sin(a) };
      let free = World.contains(p) && dry(p);
      if (free) Homes.each(p.x - 11, p.y - 11, p.x + 11, p.y + 11, h => { if (dist(h, p) < 11) free = false; });
      if (free) list.push(p);
    }
    return place.spots = list.length ? list : [{ x: place.x, y: place.y }];
  },
  /* The ones that are taken now */
  standing(place) { return this.spots(place).slice(0, this.now && this.now.party ? PARTY.people : CROWD_PEOPLE); },
  title: ({ emoji, name, place }) => `${emoji} ${name} at ${LANDMARKS[place.kind].name}`,

  pick() { const others = this.places.filter((p, i) => i !== this.last || this.places.length < 2); return others[Math.floor(Math.random() * others.length)]; },
  /* A celebration, by the charity that is called this */
  plan(who) {
    const place = this.pick();
    if (!settings.crowds.on || this.party || !place) return false;
    let wait = between(PARTY.in);
    const hour = (day.hour + wait) % 24;
    if (hour < PARTY.from || hour > PARTY.to) wait += (PARTY.from - hour + 24) % 24 + 3 * Math.random();
    this.party = { place, at: day.elapsed + wait, who };
    news.add(`🎉 ${who} is throwing a celebration at ${LANDMARKS[place.kind].name} to thank you, ${this.partyText()}. Big groups are coming, and they'll be hungry!`, place.marker);
    save();
    return true;
  },
  partyText() {
    const h = day.hour + Math.max(0, this.party.at - day.elapsed), at = Math.round(h * 2) / 2 % 24;
    return this.party.at <= day.elapsed ? "soon" : `${h >= 24 ? "tomorrow" : "today"} at about ${Math.floor(at) % 12 || 12}:${at % 1 ? "30" : "00"} ${at < 12 ? "AM" : "PM"}`;
  },
  celebrate() {
    const { place } = this.party;
    this.party = this.next = null;
    this.last = this.places.indexOf(place);
    this.now = { place, emoji: PARTY.emoji, name: PARTY.name, party: true, times: Math.round(between(PARTY.demand) * 2) / 2, until: day.elapsed + between(PARTY.hours), id: Math.round(day.elapsed * 1000), served: 0, paid: 0 };
    this.due = 0;
    news.add(`${this.title(this.now)}, to thank you! That part of town orders ${this.now.times} times as much until about ${this.endText()}, for groups of ${GROUP.from} to ${GROUP.to}.`, place.marker);
    save();
  },
  /* How many times the usual price somebody there pays */
  feeds: dest => dest && dest.group ? dest.group / GROUP.each : 1,
  start() {
    const place = this.pick();
    this.next = null;
    if (this.now || !place) return false;
    const { events } = LANDMARKS[place.kind], [emoji, name] = events[Math.floor(Math.random() * events.length)];
    this.last = this.places.indexOf(place);
    this.now = { place, emoji, name, times: Math.round(between(CROWD_DEMAND) * 2) / 2, until: day.elapsed + between(CROWD_HOURS), id: Math.round(day.elapsed * 1000), served: 0, paid: 0 };
    this.due = 0;
    news.add(`${this.title(this.now)}! That part of town orders ${this.now.times} times as much until about ${this.endText()}.`, place.marker);
    save();
    return true;
  },
  end() {
    const { place, served, paid } = this.now;
    news.add(`👋 The crowd is leaving ${LANDMARKS[place.kind].name}. You brought them ${served} order${served === 1 ? "" : "s"}${served ? ` for $${commas(paid)}` : ""}.`, place.marker);
    this.now = null;
    save();
  },
  endText() {
    const h = Math.round((day.hour + this.now.until - day.elapsed) * 2) / 2 % 24;
    return `${Math.floor(h) % 12 || 12}:${h % 1 ? "30" : "00"} ${h < 12 ? "AM" : "PM"}`;
  },

  /* The extra orders a minute, on top of what that part of town gets anyway */
  get perMinute() { return this.now ? orders.rushPerMinute * day.demand * Math.min(CROWD_SHARE, 1 / Math.max(1, bases.length)) * (this.now.times - 1) : 0; },
  update(dt) {
    if (!settings.crowds.on) { if (this.now) this.end(); this.next = this.party = null; return; }
    if (this.now) {
      if (day.elapsed >= this.now.until || ice.cold) { this.end(); return; }
      this.due -= dt * this.perMinute / 60;
      while (this.due <= 0) { this.order(); this.due -= Math.log(1 - Math.random()); }
      return;
    }
    if (this.party) {
      if (day.elapsed >= this.party.at && day.hour >= CROWD_START[0] && day.hour < CROWD_START[1] && ice.phase === "clear") { this.celebrate(); return; }
      if (this.party.at - day.elapsed < PARTY.apart) return;      // nothing else just before it
    }
    if (this.next === null) this.next = day.elapsed + between(CROWD_EVERY_HOURS);
    if (day.elapsed >= this.next && day.hour >= CROWD_START[0] && day.hour < CROWD_START[1] && ice.phase === "clear") this.start();
  },
  /* Food for someone in the crowd */
  order() {
    const { place, id, party } = this.now, spots = this.standing(place), group = party ? GROUP.from + Math.floor(Math.random() * (GROUP.to - GROUP.from + 1)) : 0, { x, y } = spots[Math.floor(Math.random() * spots.length)];
    const home = { x, y, heading: 0, id: -1, at: `${this.title(this.now)}${group ? `, group of ${group}` : ""}` };
    const order = newOrder(Restaurants.randomNear(place, CROWD_FOOD_MILES));
    order.dest = { home, stop: place.stop, crowd: id, group };
    orders.add(order);
  },
  isFor: order => !!(order.dest && order.dest.crowd),
  /* Drones and taxis from around there */
  local(c) { return !!this.now && (dist(c.home, this.now.place) < CROWD_AREA || dist(c.pos, this.now.place) < CROWD_AREA / 2); },
  /* For one that is looking for work: the crowd comes first */
  takeFor(c) { return this.local(c) ? orders.takeNearest(c.pos, o => this.isFor(o) && orders.inRange(o, c) && c.hasFuelFor(o)) : null; },
  served(dest, pay) {
    if (!this.now || !dest || dest.crowd !== this.now.id) return;
    this.now.served++;
    this.now.paid += pay;
  },
  /* Is this drone or taxi bringing the crowd something? */
  serves: c => c.hasOrder && !c.ride && [c.dest, ...c.bag.map(o => o.dest)].some(t => t && t.crowd),
  busy: list => list.filter(crowds.serves).length,
  busyText() { return [[drones, "drone"], [cars, "taxi"]].map(([list, word]) => { const n = this.busy(list); return `${n} ${word}${n === 1 ? "" : "s"}`; }).join(" and "); },

  info(place) {
    const { icon, name, events } = LANDMARKS[place.kind], on = this.now && this.now.place === place ? this.now : null;
    return { title: `${icon} ${name[4].toUpperCase()}${name.slice(5)}`, status: on ? `${on.emoji} ${on.name} until about ${this.endText()}` : this.party && this.party.place === place ? `🎉 Celebration ${this.partyText()}` : "Nothing on right now",
      rows: on ? [["Orders", `${on.times} times as many`], ["Waiting", orders.waiting.filter(this.isFor).length], ["Drones on it", this.busy(drones)], ["Taxis on it", this.busy(cars)], ["Delivered", on.served], ["Earned", `$${commas(on.paid)}`]]
        : [["Street", streetOf(place)], ["Known for", events.map(e => e[0]).join(" ")]] };
  },
  drawCard() {
    const c = this.now;
    $("crowd").hidden = !c && !this.party;
    if (!c && this.party) {
      setText("crowd-text", this.title({ ...PARTY, place: this.party.place }));
      setText("crowd-more", `${this.partyText()[0].toUpperCase()}${this.partyText().slice(1)}, thanks to your donation`);
    }
    if (!c) return;
    const waiting = orders.waiting.filter(this.isFor).length;
    setText("crowd-text", this.title(c));
    setText("crowd-more", `${c.times}x the orders until ${this.endText()}. ${this.busyText()} on it, ${waiting} waiting`);
  },
  /* The people, standing around */
  draw(g, m) {
    const c = this.now;
    if (!c || m.scale < 0.3) return;                         // too small to see from far away: the landmark's sign is enough
    const s = m.toScreen(c.place), far = 250 * m.scale;
    if (s.x < -far || s.y < -far || s.x > m.w + far || s.y > m.h + far) return;
    const size = Math.max(7, 7 * m.scale), who = ["🧍", "🧍‍♀️", "🙋", "🧍‍♂️", "🙋‍♀️", "💃", "🕺"];      // they grow and shrink with the streets
    g.save();
    g.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#000";
    this.standing(c.place).forEach((spot, i) => {
      const p = m.toScreen(spot), hop = lightning.still.matches ? 0 : Math.max(0, Math.sin(clock * 3 + i * 1.7)) * size * 0.15;
      g.fillText(who[i % who.length], p.x, p.y - hop);
    });
    g.restore();
  },
  listen() {
    $("crowd-text").onclick = () => { const c = this.now || this.party; if (c) tooltip.goTo(c.place.marker); };
    $("crowd-now").onclick = () => { if (settings.crowds.on && !this.now) { this.start(); showSettings(false); } };
  },

  toSave() {
    const c = this.now;
    return { places: this.places.map(p => ({ ...World.toLatLng(p), kind: p.kind })), next: this.next, last: this.last, party: this.party && { ...this.party, place: this.places.indexOf(this.party.place) }, now: c && { ...c, place: this.places.indexOf(c.place) } };
  },
  restore(s) {
    if (!s || !Array.isArray(s.places)) return;
    for (const p of s.places) if (LANDMARKS[p.kind]) this.addPlace(p.kind, World.fromLatLng(p));
    if (Number.isFinite(s.next)) this.next = s.next;
    if (Number.isInteger(s.last)) this.last = s.last;
    if (s.party && this.places[s.party.place] && Number.isFinite(s.party.at)) this.party = { ...s.party, place: this.places[s.party.place] };
    const place = s.now && this.places[s.now.place];
    if (place && s.now.until > day.elapsed) this.now = { ...s.now, place };
  }
};
