/* Before taxis are sold: go through their drivers one card at a time and keep each one or let them go.
   Kept drivers wait in `bench` (game.js) and take the next taxis that are bought. */

const REVIEW_ROWS = ["Driver's age", "Driving style", "Record", "Warnings", "Dependents", "Home", "Miles driven", "Deliveries", "Earned", "Taxi's age", "Would sell for"];

const review = {
  taxis: [], keep: [], at: 0,                              // keep: true, false, or undefined while undecided

  start(taxis) {
    this.driverless = taxis.filter(c => c.auto || c.needsDriver);             // nobody to decide about: just sold with the rest
    taxis = taxis.filter(c => !c.auto && !c.needsDriver);
    if (!taxis.length) return;
    Object.assign(this, { taxis: [...taxis], keep: [], at: 0 });
    $("review").hidden = false;
    this.draw();
    $("review-keep").focus();
  },
  close() { $("review").hidden = true; this.taxis = []; },
  choose(keep) { this.keep[this.at++] = keep; this.draw(); },
  chooseRest(keep) {
    for (; this.at < this.taxis.length; this.at++) this.keep[this.at] = keep;
    this.draw();
  },
  back() { if (this.at > 0) { this.at--; this.draw(); } else this.close(); },
  confirm() {
    const { taxis, keep, driverless } = this;
    this.close();
    sellTaxis([...taxis, ...driverless], taxis.filter((c, i) => keep[i]));
  },

  draw() {
    const { taxis, keep, at } = this, n = taxis.length, done = at >= n;
    setText("review-step", done ? "Ready to sell" : `Driver ${at + 1} of ${n}`);
    $("review-choices").hidden = $("review-rest").hidden = done;
    $("review-confirm").hidden = !done;
    setText("review-back", at ? "Back" : "Cancel");
    let rows;
    if (done) {
      const names = want => taxis.filter((c, i) => keep[i] === want).map(c => c.driver).join(", ") || "Nobody";
      const selling = [...taxis, ...this.driverless], n = selling.length, cashBack = selling.reduce((sum, c) => sum + c.resale, 0);
      setText("review-name", `${n} taxi${n === 1 ? "" : "s"} for $${commas(cashBack)}`);
      rows = [["Keeping", names(true)], ["Letting go", names(false)]];
      setText("review-note", keep.includes(true) ? "Drivers you keep will wait, and take the next taxis you buy." : "There is no undo.");
      setText("review-confirm", `Sell ${n} taxi${n === 1 ? "" : "s"}`);
    } else {
      const c = taxis[at];
      setText("review-name", `${c.driver}, Taxi ${c.number}`);
      rows = courierInfo(c).rows.filter(([name]) => REVIEW_ROWS.includes(name));
      setText("review-note", "The taxi is sold either way.");
      $("review-keep").classList.toggle("chosen", keep[at] === true);
      $("review-drop").classList.toggle("chosen", keep[at] === false);
      const left = n - at;
      $("review-rest").hidden = left < 2;
      setText("review-keep-rest", `Keep all ${left}`);
      setText("review-drop-rest", `Let all ${left} go`);
    }
    $("review-rows").replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = k; dd.textContent = v;
      return [dt, dd];
    }));
  },

  /* Called once by game.js when everything has loaded */
  listen() {
    $("review-keep").onclick = () => this.choose(true);
    $("review-drop").onclick = () => this.choose(false);
    $("review-keep-rest").onclick = () => this.chooseRest(true);
    $("review-drop-rest").onclick = () => this.chooseRest(false);
    $("review-back").onclick = () => this.back();
    $("review-confirm").onclick = () => this.confirm();
    $("review").onkeydown = e => { if (e.key === "Escape") { e.stopPropagation(); this.close(); } };
  }
};
