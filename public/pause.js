/* Pausing the game: nothing moves and no time passes, but the player can still look around, read the reports and buy things.
   Remembered, so a paused game is still paused after a reload. */
const pausing = {
  on: false, at: 0,                                // at: the moment it stopped, for what is drawn
  /* The time for things that move by themselves, like rotors and raindrops */
  now() { return this.on ? this.at : performance.now(); },
  set(on) {
    this.on = on;
    this.at = performance.now();
    const btn = $("btn-pause"), label = on ? "Resume the game (P)" : "Pause the game (P)";
    btn.textContent = on ? "▶" : "⏸";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    $("paused").hidden = !on;
    try { localStorage.setItem("food_run_paused", on ? "1" : ""); } catch (e) { /* not remembered */ }
  },
  listen() {
    $("btn-pause").onclick = () => this.set(!this.on);
    $("btn-resume").onclick = () => this.set(false);
    addEventListener("keydown", e => {
      if (e.key.toLowerCase() !== "p" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || jobs.game || !$("picker").hidden || e.target.closest && e.target.closest("input:not([type=range], [type=checkbox]), select, textarea")) return;
      this.set(!this.on);
    });
    let was = "";
    try { was = localStorage.getItem("food_run_paused"); } catch (e) { /* not remembered */ }
    if (was) this.set(true);
  }
};
