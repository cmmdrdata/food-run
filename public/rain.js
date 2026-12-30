/* Rain. One cycle: clear -> clouds roll in -> rain -> clouds roll out while the
   last rain falls -> clear. Shadows sweep across the ground in the wind's direction. */

const CLOUD_SECONDS = 5;                       // shadows arrive this long before rain, and leave this long before it stops
const CLEAR_SECONDS = [45, 120], RAIN_SECONDS = [30, 60];
const WET_ROAD_SPEED = 0.6;                    // share of normal speed cars keep in full rain
const between = ([lo, hi]) => lo + Math.random() * (hi - lo);

const rain = {
  phase: "clear", left: between([25, 60]), heading: 0, drift: 0, strength: 0,
  sleet: false,                                // falling as part of an ice storm, which decides when it ends

  get falling() { return this.phase === "rain" || this.phase === "clearing"; },

  /* Cars ease down as the rain builds and back up as it fades. */
  get roadFactor() { return 1 - (1 - WET_ROAD_SPEED) * this.strength; },

  startSleet() {
    this.sleet = true;
    if (this.falling) { this.phase = "rain"; this.left = Infinity; }
    else if (this.phase === "clear") { this.phase = "clouding"; this.left = CLOUD_SECONDS; this.heading = wind.heading; this.drift = 0; }
  },
  endSleet() {
    if (!this.sleet) return;
    this.phase = "clearing"; this.left = CLOUD_SECONDS;
  },

  /* Returns true at the moment rain starts. */
  update(dt) {
    this.strength += ((this.falling ? 1 : 0) - this.strength) * Math.min(1, dt * 2.5);
    if (!settings.rain.on && !this.sleet) {
      if (this.phase !== "clear") { this.phase = "clear"; this.left = between(CLEAR_SECONDS); }
      this.strength = 0;
      return false;
    }
    if (this.phase === "clear" && ice.cold) return false;     // too cold for rain
    this.drift += dt * 45;
    this.left -= dt;
    if (this.left > 0) return false;
    if (this.phase === "clear") {
      this.phase = "clouding"; this.left = CLOUD_SECONDS;
      this.heading = wind.heading; this.drift = 0;
    } else if (this.phase === "clouding") {
      this.phase = "rain"; this.left = this.sleet ? Infinity : between(RAIN_SECONDS) - CLOUD_SECONDS;
      return true;
    } else if (this.phase === "rain") {
      this.phase = "clearing"; this.left = CLOUD_SECONDS;
    } else {
      this.phase = "clear"; this.left = between(CLEAR_SECONDS); this.sleet = false;
    }
    return false;
  },

  /* A seamless tile of soft cloud shadow. */
  makeTile() {
    const c = document.createElement("canvas"), n = c.width = c.height = 512, g = c.getContext("2d");
    g.fillStyle = "rgba(24,32,48,.24)"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 34; i++) {
      const x = Math.random() * n, y = Math.random() * n, r = 45 + Math.random() * 85;
      for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
        const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        f.addColorStop(0, "rgba(18,24,38,.26)"); f.addColorStop(1, "rgba(18,24,38,0)");
        g.fillStyle = f; g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
    }
    return c;
  },

  drawShadows(g, map) {
    if (this.phase === "clear") return;
    const LOW = 4, w = Math.ceil(map.w / LOW), h = Math.ceil(map.h / LOW);   // soft shapes need few pixels
    this.tile = this.tile || this.makeTile();
    this.layer = this.layer || document.createElement("canvas");
    if (this.layer.width !== w || this.layer.height !== h) { this.layer.width = w; this.layer.height = h; }
    const s = this.layer.getContext("2d"), dx = Math.sin(this.heading), dy = -Math.cos(this.heading);

    // Tile fixed to the ground plus drift, sized to suit the zoom
    const metres = 1500 * Math.pow(2, Math.round(Math.log2(0.5 / map.scale)));
    const o = map.toScreen({ x: dx * this.drift, y: -dy * this.drift });
    const k = metres * map.scale / 512 / LOW;
    const pattern = s.createPattern(this.tile, "repeat");
    pattern.setTransform(new DOMMatrix([k, 0, 0, k, o.x / LOW, o.y / LOW]));
    s.globalCompositeOperation = "copy"; s.fillStyle = pattern; s.fillRect(0, 0, w, h);

    // Soft edge sweeping across the view
    if (this.phase !== "rain") {
      const SOFT = 0.4, edge = (1 - this.left / CLOUD_SECONDS) * (1 + SOFT);
      const reach = Math.abs(w * dx) + Math.abs(h * dy);
      const at = f => [w / 2 + dx * reach * (f - 0.5), h / 2 + dy * reach * (f - 0.5)];
      const m = s.createLinearGradient(...at(edge - SOFT), ...at(edge));
      const arriving = this.phase === "clouding";
      m.addColorStop(0, `rgba(0,0,0,${arriving ? 1 : 0})`);
      m.addColorStop(1, `rgba(0,0,0,${arriving ? 0 : 1})`);
      s.globalCompositeOperation = "destination-in"; s.fillStyle = m; s.fillRect(0, 0, w, h);
    }
    g.drawImage(this.layer, 0, 0, w * LOW, h * LOW);
  },

  drawDrops(g, map) {
    if (this.strength < 0.02) return;
    const now = performance.now() / 1000, slant = Math.sin(wind.heading) * wind.mph / 60 * 0.8;
    const count = Math.round(map.w * map.h / 3200 * this.strength), W = map.w + 80, H = map.h + 60;
    g.beginPath();
    for (let i = 0; i < count; i++) {
      const a = (i * 0.61803399) % 1, b = (i * 0.75487767) % 1, len = 11 + (i % 5) * 3;
      const y = (b * H + now * (750 + (i % 7) * 60) * (this.sleet ? 0.45 : 1)) % H;
      const x = (((a * W + y * slant) % W) + W) % W - 40;
      const l = this.sleet ? len * 0.3 : len;
      g.moveTo(x, y - 40); g.lineTo(x + l * slant, y - 40 + l);
    }
    g.strokeStyle = this.sleet ? "rgba(255,255,255,.9)" : "rgba(214,230,250,.6)"; g.lineWidth = this.sleet ? 2.4 : 1.2; g.lineCap = "round"; g.stroke();
  },

  groundedText() {
    if (!drones.length) return "Drones grounded";
    const down = drones.filter(d => d.grounded).length, up = drones.length - down;
    return `🚁 ${down} drone${down === 1 ? "" : "s"} grounded, ${up} can fly`;
  },
  drawBadge() {
    const text = { clear: "", clouding: "☁️ Clouds rolling in", rain: `🌧️ Raining, roads slow. ${this.groundedText()}`, clearing: `🌦️ Rain ending soon.${this.falling ? ` ${this.groundedText()}` : ""}` }[this.phase];
    $("rain").hidden = !text || this.sleet;           // the ice storm has its own panel
    if (text) setText("rain", text);
  }
};
