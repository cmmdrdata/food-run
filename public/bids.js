/* Competitors who want one of the player's businesses. An offer stays on a card at the right until it is accepted, turned down or withdrawn. */

const BID_EVERY_HOURS = [12, 36];                    // on the clock, from the end of one offer to the next
const BID_LASTS_HOURS = 8;
const BID_SHARE = [0.8, 1.25];                       // of what the business is worth
const BID_KEEPS_DAYS = 7;                            // the new owner won't sell it back sooner, or the player could trade it round and round

const bids = {
  now: null, nextAt: null, sureUntil: 0, last: null,       // now: { place, buyer, price, until }. last: the business the one before was for

  plan() { this.nextAt = day.elapsed + BID_EVERY_HOURS[0] + (BID_EVERY_HOURS[1] - BID_EVERY_HOURS[0]) * Math.random(); },
  update() {
    if (this.nextAt === null) this.plan();
    if (this.now) {
      const { place, buyer } = this.now;
      if (!place.owned) this.end();                  // sold to somebody else
      else if (day.elapsed >= this.now.until) { news.add(`⌛ ${buyer} withdrew the offer for ${place.name}.`, place); this.end(); }
    } else if (day.elapsed >= this.nextAt && !loans.now) this.make();
    this.draw();
  },
  make() {
    const mine = businesses.list, others = mine.filter(b => b !== this.last), from = others.length ? others : mine;
    if (!from.length) { this.plan(); return; }
    const place = from[Math.floor(Math.random() * from.length)];
    const rivals = TRADES[place.kind].list().filter(r => !r.owned && r.name && r.name !== place.name), rival = rivals[Math.floor(Math.random() * rivals.length)];
    const price = Math.round(businesses.worth(place) * (BID_SHARE[0] + (BID_SHARE[1] - BID_SHARE[0]) * Math.random()) / 50) * 50;
    this.now = { place, buyer: rival ? `The owner of ${rival.name}` : "A competitor", price, until: day.elapsed + BID_LASTS_HOURS };
    save();
  },
  end() { this.last = this.now.place; this.now = null; this.sureUntil = 0; this.plan(); save(); },
  /* After a second click */
  accept() {
    if (!this.now || !this.now.place.owned) return;
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; this.draw(); return; }
    const { place, price } = this.now;
    businesses.release(place, price);
    place.refusedAt = day.elapsed + BID_KEEPS_DAYS * 24 - BUY_ASK_HOURS;
    this.end();
    this.draw();
  },
  reject() {
    if (!this.now) return;
    news.add(`👋 You turned down $${commas(this.now.price)} for ${this.now.place.name}.`, this.now.place);
    this.end();
    this.draw();
  },
  draw() {
    const o = this.now;
    $("bid").hidden = !o;
    if (!o) return;
    const { place, price } = o, worth = businesses.worth(place), daily = businesses.perDay(place) * businesses.kept(place), sure = performance.now() < this.sureUntil, h = Math.ceil(o.until - day.elapsed);
    setText("bid-text", `💼 ${o.buyer} wants to buy ${TRADES[place.kind].icon} ${place.name} on ${streetOf(place)}.`);
    fillRows("bid-rows", [
      ["Its income", `About $${commas(Math.round(daily))} a day`],
      ["Worth", `About $${commas(Math.round(worth / 100) * 100)}`],
      ["Their offer", `$${commas(price)} (${Math.round(price / worth * 100)}%)`],
      ["That is", daily >= 1 ? `${commas(Math.round(price / daily))} days of income` : "More than it earns"],
      ["Open for", `${h}h on the clock`]
    ]);
    setText("bid-yes", sure ? "Click again to sell" : `Accept $${commas(price)}`);
    $("bid-yes").classList.toggle("sure", sure);
  },
  listen() {
    $("bid-yes").onclick = () => this.accept();
    $("bid-no").onclick = () => this.reject();
    $("bid-text").onclick = () => { if (this.now) tooltip.goTo(this.now.place); };
  },
  toSave() {
    const o = this.now;
    return { nextAt: this.nextAt, now: o && { ...World.toLatLng(o.place), kind: o.place.kind, buyer: o.buyer, price: o.price, until: o.until } };
  },
  restore(s) {
    if (!s) return;
    if (Number.isFinite(s.nextAt)) this.nextAt = s.nextAt;
    const o = s.now;
    if (!o || !(o.price > 0) || !Number.isFinite(o.until)) return;
    const pos = World.fromLatLng(o), place = businesses.list.find(b => b.kind === o.kind && dist(b, pos) < 5);
    if (place) this.now = { place, buyer: String(o.buyer), price: o.price, until: o.until };
  }
};
