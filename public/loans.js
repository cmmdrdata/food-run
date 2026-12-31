/* Loans to competitors. One comes along with the sum they want, and the two sides haggle over the interest until they agree or one of them gives up.
   They pay back the same amount every day on the clock, interest included. Each of those days counts as a month of the loan, for a yearly rate. Some never finish: how likely that is depends on their credit rating. */

const LOAN_SUMS = [40000, 200000], LOAN_STEP = 5000;
const LOAN_DAYS = [5, 7, 10, 14];                    // to pay it back
const LOAN_EVERY_HOURS = [12, 36], LOAN_LASTS_HOURS = 8;       // on the clock, from one request to the next; how long one stays open
const LOANS_AT_ONCE = 6;
const LOAN_GAIN = 0.003;                             // a day, of the sum: what the suggested rate should leave on average, after those who don't pay
const LOAN_TALKS = [3, 5];                           // how many of the player's offers they listen to
const LOAN_LIMIT = [0.85, 1.5], LOAN_OPENING = [0.45, 0.7];    // the most they would pay, times the suggested rate; what they start with, times that
const LOANS_LISTED = 12, LOAN_PAYMENTS_LISTED = 10;
const CREDIT = [[800, "Excellent"], [740, "Very good"], [670, "Good"], [580, "Fair"], [0, "Poor"]];

const loans = {
  now: null, nextAt: null, sureUntil: 0, shown: null,          // now: the request on the card. shown: the one the rate box was filled in for
  list: [],                                          // the latest first: { name, street, score, risk, sum, days, rate, pay, balance, made, at, nextAt, paid, interest, done, hidden }. hidden: the player took it off the report
  log: [],                                           // the latest payments: { at, name, amount, interest }, or { at, name, lost }
  book: { received: 0, interest: 0, lost: 0 },       // since the game began

  between: ([least, most]) => least + (most - least) * Math.random(),
  tenth: rate => Math.round(rate * 12000) / 12000,   // rates are kept as shares for each payment. By the year they go in steps of 0.1%.
  yearly: rate => +(rate * 1200).toFixed(1),
  text: rate => `${loans.yearly(rate)}%`,
  creditWord: score => CREDIT.find(([least]) => score >= least)[1],
  /* The chance that somebody with this rating stops paying at some point */
  riskOf: score => Math.round((0.01 + 0.55 * ((850 - score) / 550) ** 2) * 100) / 100,
  get active() { return this.list.filter(l => !l.done); },
  get owed() { return this.active.reduce((sum, l) => sum + l.balance, 0); },

  /* The same amount every day */
  payment: (sum, rate, days) => rate > 0 ? Math.ceil(sum * rate / (1 - (1 + rate) ** -days)) : Math.ceil(sum / days),
  /* The chance that they stop on any one day */
  dailyRisk: (risk, days) => 1 - (1 - risk) ** (1 / days),
  /* What it leaves on average, counting those who don't pay */
  expected(sum, rate, days, risk) {
    const pay = this.payment(sum, rate, days), stays = 1 - this.dailyRisk(risk, days);
    let total = -sum;
    for (let k = 1; k <= days; k++) total += pay * stays ** k;
    return total;
  },
  suggest(sum, days, risk) {
    const step = 0.005 / 12;                         // half a percent a year
    let rate = step;
    while (rate < 0.3 && this.expected(sum, rate, days, risk) < sum * LOAN_GAIN * days) rate = this.tenth(rate + step);
    return rate;
  },

  // --- A request, and haggling ---
  plan() { this.nextAt = day.elapsed + this.between(LOAN_EVERY_HOURS); },
  make() {
    const names = new Set(this.list.filter(l => !l.done || l.done === "lost").map(l => l.name));
    const from = Object.keys(TRADES).flatMap(kind => TRADES[kind].list().filter(b => !b.owned && b.name && !names.has(b.name)).map(place => ({ kind, place })));
    if (!from.length || cash < LOAN_SUMS[0] || this.active.length >= LOANS_AT_ONCE) { this.plan(); return; }
    const { kind, place } = from[Math.floor(Math.random() * from.length)];
    const sum = Math.round(this.between([LOAN_SUMS[0], Math.min(LOAN_SUMS[1], cash)]) / LOAN_STEP - 0.5) * LOAN_STEP, days = LOAN_DAYS[Math.floor(Math.random() * LOAN_DAYS.length)];
    const score = Math.round(420 + 210 * (Math.random() + Math.random())), risk = this.riskOf(score), fair = this.suggest(sum, days, risk);
    const most = Math.max(0.001, this.tenth(fair * this.between(LOAN_LIMIT)));
    this.now = { place, kind, name: place.name, street: streetOf(place), sum: Math.max(LOAN_SUMS[0], sum), days, score, risk, fair, most, theirs: Math.max(0.001, this.tenth(most * this.between(LOAN_OPENING))),
      asked: null, left: randInt(...LOAN_TALKS), until: day.elapsed + LOAN_LASTS_HOURS, said: "" };
    save();
  },
  end() { this.now = null; this.sureUntil = 0; this.plan(); save(); this.draw(); },
  /* The player asks for this rate. They agree, come closer, or walk away. */
  ask(rate) {
    const o = this.now;
    if (!o || !(rate > 0) || cash < o.sum) return;
    rate = this.tenth(rate);
    if (o.asked !== null && rate > o.asked) { o.said = `“You asked for ${this.text(o.asked)} before. I won't talk about more.”`; this.draw(); return; }
    if (rate <= o.theirs) { this.agree(rate); return; }
    o.left -= rate > o.most * 2 ? 2 : 1;             // far too much annoys them
    if (o.left <= 0) {
      if (rate <= o.most) this.agree(rate);
      else { news.add(`🚪 ${o.name} couldn't agree with you on a loan and walked away.`, o.place); this.end(); }
      return;
    }
    o.asked = rate;
    o.theirs = Math.max(o.theirs, this.tenth(o.theirs + (Math.min(rate, o.most) - o.theirs) * this.between([0.35, 0.6])));
    if (rate <= o.theirs) { this.agree(rate); return; }
    o.said = o.left === 1 ? `“${this.text(o.theirs)}, and I'll hear one more offer.”` : rate > o.most * 2 ? `“${this.text(rate)}? That's robbery! ${this.text(o.theirs)}.”` : `“Too much for me. How about ${this.text(o.theirs)}?”`;
    save();
    this.draw();
  },
  /* Their rate, after a second click */
  accept() {
    if (!this.now || cash < this.now.sum) return;
    if (performance.now() > this.sureUntil) { this.sureUntil = performance.now() + 5000; this.draw(); return; }
    this.agree(this.now.theirs);
  },
  reject() {
    if (!this.now) return;
    news.add(`👋 You turned down ${this.now.name}'s request for a loan.`, this.now.place);
    this.end();
  },
  agree(rate) {
    const { place, name, street, sum, days, score, risk } = this.now, pay = this.payment(sum, rate, days);
    cash -= sum;                                     // not an expense: they owe it to the player
    this.list.unshift({ name, street, score, risk, sum, days, rate, pay, balance: sum, made: 0, at: day.elapsed, nextAt: day.elapsed + 24, paid: 0, interest: 0, done: null });
    this.trim();
    news.add(`🤝 Agreed at ${this.text(rate)} a year! You lent ${name} $${commas(sum)}, and they'll pay $${commas(pay)} a day for ${days} days.`, place);
    this.end();
  },
  /* Forget the oldest ones that are over */
  trim() {
    for (const hidden of [false, true]) {
      const these = this.list.filter(l => !!l.hidden === hidden), over = new Set(these.slice().reverse().filter(l => l.done).slice(0, Math.max(0, these.length - LOANS_LISTED)));
      this.list = this.list.filter(l => !over.has(l));
    }
  },
  get listed() { return this.list.filter(l => !l.hidden); },
  /* Off the report. It is still known who didn't pay, so they don't get to ask again, and book.lost keeps the loss. */
  remove(which) {
    for (const l of which) if (l.done === "lost") l.hidden = true;
    this.trim();
    save();
    staff.draw();
  },

  // --- Paying back ---
  collect(l) {
    if (Math.random() < this.dailyRisk(l.risk, l.days)) {
      const lost = l.balance;
      expenses += lost;
      this.book.lost += lost;
      Object.assign(l, { done: "lost", lost, balance: 0 });
      this.note({ at: day.elapsed, name: l.name, lost });
      news.add(`💸 ${l.name} can't pay back your loan. You lost the $${commas(lost)} they still owed.`);
      return;
    }
    const interest = Math.round(l.balance * l.rate), amount = l.made + 1 >= l.days ? l.balance + interest : Math.min(l.pay, l.balance + interest);
    l.made++;
    l.balance -= amount - interest; l.paid += amount; l.interest += interest; l.nextAt += 24;
    cash += amount; gross += interest;               // the rest is the player's own money coming back
    this.book.received += amount; this.book.interest += interest;
    this.note({ at: day.elapsed, name: l.name, amount, interest });
    if (l.balance <= 0) l.done = "paid";
    chaChing();
    news.add(l.done ? `🎉 ${l.name} paid off your loan! You made $${commas(l.interest)} in interest.` : `💵 ${l.name} paid $${commas(amount)} on your loan, $${commas(interest)} of it interest.`);
  },
  note(entry) { this.log.unshift(entry); this.log.splice(LOAN_PAYMENTS_LISTED); },
  update() {
    if (this.nextAt === null) this.nextAt = day.elapsed + 1;       // the first one comes soon
    let changed = false;
    for (const l of this.active) while (!l.done && day.elapsed >= l.nextAt) { this.collect(l); changed = true; }
    if (changed) save();
    if (this.now) {
      if (day.elapsed >= this.now.until) { news.add(`⌛ ${this.now.name} went to someone else for the loan.`, this.now.place); this.end(); }
    } else if (day.elapsed >= this.nextAt && !bids.now) this.make();       // one card at a time
    this.draw();
  },

  // --- On screen ---
  draw() {
    const o = this.now;
    $("loan").hidden = !o;
    if (!o) { this.shown = null; return; }
    const input = $("loan-rate");
    if (this.shown !== o) { this.shown = o; input.value = this.yearly(o.fair); }
    const typed = this.tenth(input.value / 1200), rate = typed > 0 && typed < 1 ? typed : o.fair, short = cash < o.sum, sure = performance.now() < this.sureUntil;
    const pay = this.payment(o.sum, rate, o.days), gain = Math.round(this.expected(o.sum, rate, o.days, o.risk) / 100) * 100;
    setText("loan-text", `🤝 ${o.name} on ${o.street} wants to borrow $${commas(o.sum)} from you.`);
    fillRows("loan-rows", [
      ["Pays it back in", `${o.days} months`],
      ["A month is", "1 game day"],
      ["Credit rating", `${o.score}, ${this.creditWord(o.score).toLowerCase()}`],
      ["Risk of not paying", `${Math.round(o.risk * 100)}%`],
      ["Suggested", `${this.text(o.fair)} a year`],
      ["They offer", `${this.text(o.theirs)} a year`],
      [`At ${this.text(rate)} you get`, `$${commas(pay)} a day`],
      ["Interest in all", `$${commas(Math.max(0, pay * o.days - o.sum))}`],
      ["Average with risk", `${gain < 0 ? "−" : "+"}$${commas(Math.abs(gain))}`],
      ["Open for", `${Math.ceil(o.until - day.elapsed)} hours`]
    ]);
    setText("loan-said", o.said);
    $("loan-said").hidden = !o.said;
    $("loan-ask").disabled = short || !(typed > 0 && typed < 1);
    setText("loan-yes", short ? "Not enough cash" : sure ? "Click again to lend" : `Accept ${this.text(o.theirs)}`);
    $("loan-yes").disabled = short;
    $("loan-yes").classList.toggle("sure", sure);
  },
  /* The interest that is still to come if this one is paid back to the end */
  toCome(l) {
    let balance = l.balance, sum = 0;
    for (let made = l.made; balance > 0 && made < l.days; made++) {
      const interest = Math.round(balance * l.rate), amount = made + 1 >= l.days ? balance + interest : Math.min(l.pay, balance + interest);
      balance -= amount - interest; sum += interest;
    }
    return sum;
  },
  /* On the Loans tab, above the table: what the loans that weren't paid back cost in all */
  drawLosses(on) {
    const { lost, interest } = this.book, bad = this.listed.filter(l => l.done === "lost").length, net = interest - lost;
    const { active } = this, more = active.reduce((sum, l) => sum + this.toCome(l), 0), end = net + more, signed = n => `${n < 0 ? "−" : "+"}$${commas(Math.abs(n))}`;
    $("loan-losses").hidden = !on || !lost && !active.length;
    $("loan-losses").classList.toggle("fine", end >= 0);
    setText("loan-lost", lost ? `Total lost on defaulted loans: $${commas(lost)}` : "No loans lost so far");
    $("loan-end").hidden = !active.length;
    setText("loan-end", `Projected ${end < 0 ? "loss" : "profit"} if ${active.length === 1 ? "the running loan is" : `all ${active.length} running loans are`} paid back: ${signed(end)}`);
    $("loan-more").hidden = !active.length;
    setText("loan-more", `That counts $${commas(more)} of interest still to come. If ${active.length === 1 ? "it stops" : "they all stopped"} paying now instead: ${signed(net - this.owed)}.`);
    setText("loan-net", `With the $${commas(interest)} of interest you made, that's ${signed(net)} so far.`);
    $("loan-clear").hidden = !bad;
    setText("loan-clear", bad === 1 ? "Remove the defaulted loan" : `Remove all ${bad} defaulted loans`);
  },
  /* On the Loans tab, under the table of loans */
  drawPayments(on) {
    $("loan-payments").hidden = !on || !this.log.length;
    if (on) fillRows("loan-payment-rows", this.log.map(p => [timeAgo(p.at), p.name, p.lost ? "Stopped paying" : `$${commas(p.interest)} of it interest`, p.lost ? `−$${commas(p.lost)}` : `+$${commas(p.amount)}`]));
  },
  statusOf(l) {
    if (l.done === "paid") return ["Paid off", `$${commas(l.interest)} made`, ""];
    if (l.done === "lost") return ["Didn't pay", `$${commas(l.lost)} lost`, "bad"];
    return ["Paying", `Next in ${Math.max(1, Math.ceil(l.nextAt - day.elapsed))}h`, ""];
  },
  summary() {
    const { active, book } = this;
    if (!this.list.length) return "You haven't lent any money. Competitors come to you when they need a loan.";
    const daily = active.reduce((sum, l) => sum + l.pay, 0);
    return `${active.length || "No"} loan${active.length === 1 ? "" : "s"} running${active.length ? `: you're owed $${commas(this.owed)}, and get $${commas(daily)} a day` : ""}.${book.lost ? "" : ` So far you made $${commas(book.interest)} in interest.`}`;
  },
  notes: () => "Interest is by the year, and each game day counts as a month of the loan: at 12% a year, 1% of what they still owe is added each day. Payments are the same every day, starting a day after you agree. When someone stops paying, you lose what they still owe. The suggested rate leaves you a small profit on average, after that risk.",
  /* For the net worth panel: rows that add up to what loans did to the profit */
  worthRows() {
    const { received, interest, lost } = this.book, rows = [];
    if (received) rows.push(["Loan payments", "from competitors", received], ["Your own money back", "in those payments", interest - received]);
    if (lost) rows.push(["Loans not paid back", "", -lost]);
    return rows;
  },
  listen() {
    const input = $("loan-rate"), ask = () => { this.ask(input.value / 1200); if (this.now) input.value = this.yearly(this.now.asked || this.now.fair); };
    $("loan-ask").onclick = ask;
    $("loan-clear").onclick = () => this.remove(this.listed);
    $("loan-yes").onclick = () => this.accept();
    $("loan-no").onclick = () => this.reject();
    input.oninput = () => this.draw();
    input.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter" && !$("loan-ask").disabled) ask(); };
    $("loan-text").onclick = () => { if (this.now && this.now.place) tooltip.goTo(this.now.place); };
  },

  toSave() {
    const o = this.now;
    return { nextAt: this.nextAt, list: this.list, log: this.log, book: this.book, now: o && { ...o, place: undefined, ...World.toLatLng(o.place) } };
  },
  restore(s) {
    if (!s) return;
    const ok = (o, ...keys) => o && typeof o.name === "string" && keys.every(k => Number.isFinite(o[k]));
    if (Number.isFinite(s.nextAt)) this.nextAt = s.nextAt;
    if (Array.isArray(s.list)) this.list = s.list.filter(l => ok(l, "score", "risk", "sum", "days", "rate", "pay", "balance", "made", "at", "nextAt", "paid", "interest"));
    if (Array.isArray(s.log)) this.log = s.log.filter(p => ok(p, "at") && (p.lost > 0 || p.amount > 0 && p.interest >= 0));
    for (const k in this.book) if (s.book && s.book[k] >= 0) this.book[k] = +s.book[k];
    const o = s.now;
    if (!ok(o, "sum", "days", "score", "risk", "fair", "most", "theirs", "left", "until") || !TRADES[o.kind]) return;
    const pos = World.fromLatLng(o), place = TRADES[o.kind].list().find(b => !b.owned && dist(b, pos) < 5);
    if (place) this.now = { ...o, place, said: String(o.said || ""), street: streetOf(place) };
  }
};
