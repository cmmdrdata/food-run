/* Interest on the player's cash. It adds up all day, and is paid at midnight on the clock. */

const INTEREST_A_DAY = 0.0001;                       // 0.01% of the cash

const bank = {
  due: 0, paid: 0, hour: null,                       // due: dollars so far today, with cents. paid: since the game began
  update(dt) {
    this.due += Math.max(0, cash) * INTEREST_A_DAY * dt / day.seconds;
    if (this.hour !== null && day.hour < this.hour) this.pay();
    this.hour = day.hour;
  },
  /* Whole dollars. The cents stay for the next day. */
  pay() {
    const amount = Math.floor(this.due + 1e-6);
    if (!amount) return;
    this.due = Math.max(0, this.due - amount);
    this.paid += amount;
    cash += amount; gross += amount;
    news.add(`🏦 Your cash earned $${commas(amount)} in interest today.`);
    save();
  },
  draw() { $("cash-line").title = `Earns ${INTEREST_A_DAY * 100}% interest a day, paid at midnight. $${this.due.toFixed(2)} so far today${this.paid ? `, $${commas(this.paid)} paid in all` : ""}.`; },
  toSave() { return { due: this.due, paid: this.paid }; },
  restore(s) {
    if (!s) return;
    if (s.due >= 0) this.due = +s.due;
    if (s.paid >= 0) this.paid = +s.paid;
  }
};
