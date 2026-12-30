/* Now and then a well-known charity asks for a large donation, in the game's money. The request stays on a card until the player gives or says no, or it runs out. */

const DONATION_EVERY_HOURS = [24, 72];               // on the game clock, from the end of one request to the next
const DONATION_LASTS_HOURS = 10;
const DONATION_SHARE = [0.05, 0.25];                 // of the cash the player has
const DONATION_SUMS = [2000, 250000], DONATION_LEAST_CASH = 10000;      // nobody asks a player with less
const CHARITIES = [
  ["🩸", "The American Red Cross", "disaster relief"], ["🏥", "St. Jude Children's Research Hospital", "children's cancer care"],
  ["🥫", "Feeding America", "food banks"], ["🔨", "Habitat for Humanity", "building homes"],
  ["🔔", "The Salvation Army", "shelters and meals"], ["🩺", "Doctors Without Borders", "medical care in emergencies"],
  ["🧒", "UNICEF", "helping children worldwide"], ["🐼", "The World Wildlife Fund", "protecting wildlife"],
  ["🐶", "The ASPCA", "animal rescue"], ["🌠", "Make-A-Wish", "wishes for sick children"],
  ["🍲", "Meals on Wheels America", "meals for older people"], ["🏅", "Special Olympics", "sports for all abilities"]
];

const donations = {
  now: null, nextAt: null, last: -1, given: 0, times: 0, sureUntil: 0,      // now: { who, sum, until }. given: since the game began

  plan() { this.nextAt = day.elapsed + between(DONATION_EVERY_HOURS); },
  update() {
    if (!settings.donations.on) { this.now = null; this.nextAt = null; this.draw(); return; }
    if (this.nextAt === null) this.plan();
    if (this.now) {
      if (day.elapsed >= this.now.until) { news.add(`⌛ ${CHARITIES[this.now.who][1]} didn't hear back from you.`); this.end(); }
    } else if (day.elapsed >= this.nextAt && !bids.now && !loans.now && cash >= DONATION_LEAST_CASH) this.make();
    this.draw();
  },
  make() {
    let who = Math.floor(Math.random() * (CHARITIES.length - 1));
    if (this.last >= 0 && who >= this.last) who++;           // not the same one twice in a row
    const [least, most] = DONATION_SUMS, raw = Math.min(most, Math.max(least, cash * between(DONATION_SHARE))), step = raw >= 20000 ? 1000 : 500;
    this.now = { who, sum: Math.round(raw / step) * step, until: day.elapsed + DONATION_LASTS_HOURS };
    save();
  },
  end() { this.last = this.now.who; this.now = null; this.sureUntil = 0; this.plan(); save(); this.draw(); },
  /* After a second click */
  give() {
    if (!this.now || cash < this.now.sum) return;
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; this.draw(); return; }
    const { who, sum } = this.now;
    payExpense(sum);
    this.given += sum;
    this.times++;
    news.add(`💝 ${CHARITIES[who][1]} thanks you for the $${commas(sum)} toward ${CHARITIES[who][2]}.`);
    this.end();
  },
  decline() {
    if (!this.now) return;
    news.add(`👋 You said no to ${CHARITIES[this.now.who][1]} this time.`);
    this.end();
  },
  draw() {
    const o = this.now;
    $("donation").hidden = !o;
    if (!o) return;
    const [icon, name, cause] = CHARITIES[o.who], able = cash >= o.sum, sure = able && performance.now() < this.sureUntil;
    setText("donation-text", `${icon} ${name} asks for a donation for ${cause}.`);
    fillRows("donation-rows", [
      ["They ask for", `$${commas(o.sum)}`],
      ["That is", able ? `${Math.max(1, Math.round(o.sum / cash * 100))}% of your cash` : "More than you have"],
      ...(this.given ? [["Given so far", `$${commas(this.given)}`]] : []),
      ["Open for", `${Math.ceil(o.until - day.elapsed)}h on the clock`]
    ]);
    setText("donation-yes", sure ? "Click again to give" : `Give $${commas(o.sum)}`);
    $("donation-yes").disabled = !able;
    $("donation-yes").classList.toggle("sure", sure);
  },
  /* For the balance sheet */
  worthRows() { return this.given ? [["Donations", `${this.times} to charity`, -this.given]] : []; },
  listen() {
    $("donation-yes").onclick = () => this.give();
    $("donation-no").onclick = () => this.decline();
  },
  toSave() { const { now, nextAt, last, given, times } = this; return { now, nextAt, last, given, times }; },
  restore(s) {
    if (!s) return;
    if (Number.isFinite(s.nextAt)) this.nextAt = s.nextAt;
    if (CHARITIES[s.last]) this.last = s.last;
    if (s.given > 0) { this.given = s.given; this.times = s.times || 1; }
    if (s.now && CHARITIES[s.now.who] && s.now.sum > 0 && Number.isFinite(s.now.until)) this.now = { ...s.now };
  }
};
