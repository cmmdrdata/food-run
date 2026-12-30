/* Wind: drifts between random directions and speeds, with short gusts on top.
   heading is the compass direction it blows TOWARDS, in radians. */

const WIND_LIMIT_MPH = SETTING_LIMITS.max[1];
const WIND_MAX_SLOWDOWN = 0.7;             // a dead-on headwind at the limit leaves 30% speed
const HIGH_WIND_MPH = 30, HIGH_WIND_OVER_MPH = 20;     // a spell of high wind starts at the first and ends below the second
const WIND_MAX_BOOST = 0.5;                // a dead-on tailwind at the limit gives 150% speed

const wind = {
  heading: Math.random() * 2 * Math.PI, mph: 0,
  base: 0, targetHeading: 0, targetShare: 0, changeIn: 0,
  high: false,
  gustIn: 4, gustAge: 0, gustLength: 0, gustPower: 0,

  /* Returns true at the moment a spell of high wind starts. */
  update(dt) {
    if (!settings.wind.on) { this.mph = this.base = 0; this.high = false; return false; }
    const max = settings.wind.max;
    this.changeIn -= dt;
    if (this.changeIn <= 0) {
      this.changeIn = 15 + Math.random() * 25;
      this.targetHeading = Math.random() * 2 * Math.PI;
      this.targetShare = 0.1 + Math.random() * 0.75;    // of the maximum, leaving room for gusts
    }
    const turn = this.targetHeading - this.heading;
    this.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 0.4);
    this.base += (this.targetShare * max - this.base) * Math.min(1, dt * 0.5);

    this.gustIn -= dt;
    if (this.gustIn <= 0) {
      this.gustIn = 4 + Math.random() * 7;
      this.gustAge = 0;
      this.gustLength = 1.5 + Math.random() * 2;
      this.gustPower = 0.2 + Math.random() * 0.5;
    }
    this.gustAge += dt;
    const gust = this.gustAge < this.gustLength ? Math.sin(Math.PI * this.gustAge / this.gustLength) * this.gustPower : 0;
    this.mph = Math.min(max, this.base * (1 + gust));
    if (this.high) { this.high = this.mph >= HIGH_WIND_OVER_MPH; return false; }
    return this.high = this.mph >= HIGH_WIND_MPH;
  },

  /* Multiplier on a drone's speed when flying along `heading`:
     below 1 into the wind, above 1 with it, 1 for a pure side wind. */
  speedFactor(heading) {
    const along = Math.cos(heading - this.heading) * Math.min(1, this.mph / WIND_LIMIT_MPH);
    return 1 + along * (along < 0 ? WIND_MAX_SLOWDOWN : WIND_MAX_BOOST);
  },

  /* Weather reports name the direction wind comes FROM. */
  get from() {
    const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const deg = this.heading * 180 / Math.PI + 180;
    return names[((Math.round(deg / 45) % 8) + 8) % 8];
  },

  draw() {
    $("wind").hidden = !settings.wind.on;
    if (!settings.wind.on) return;
    const share = this.mph / settings.wind.max;
    setText("wind-text", `${Math.round(this.mph)} mph from ${this.from}${this.high ? " ⚠️" : ""}`);
    $("wind-arrow").style.transform = `rotate(${this.heading * 180 / Math.PI}deg)`;
    $("wind-level").style.width = `${share * 100}%`;
    $("wind-level").style.background = this.mph < 15 ? "#22c55e" : this.mph < HIGH_WIND_MPH ? "#f59e0b" : "#ef4444";
    setText("wind-max", settings.wind.max);
  }
};
