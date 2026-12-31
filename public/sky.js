/* Night-time darkness, car headlights, and white clouds that drift over by day. */

const DAWN = [5, 7], DUSK = [19.5, 21.5];            // hours over which it gets light, and dark
const NIGHT_GROUND = 0.58, NIGHT_ALL = 0.14;         // ground goes darkest, so vehicles and signs stand out
const CLOUD_COUNT = [20, 120];                       // over the whole map, on the clearest day and the cloudiest
const CLOUDY_HOURS = [3, 9], CLOUDY_EASE = 2;        // hours until the weather turns, and how gradually
const CLOUD_DIMS = { haze: 0.5, over: 0.65 };        // share of the sunlight lost under a fully cloudy sky, and under the middle of a cloud on top of that
const CLOUD_SHADOW = 170;                            // metres to the side
const CLOUD_MPS = 20, CLOUD_ALPHA = 0.9;

const sky = {
  heading: null, clouds: [], sprites: null,
  cover: Math.random() ** 1.5, next: null, turnsAt: 0,     // how cloudy it is, from 0 to 1, what it is on its way to, and when that changes

  /* How much of each cloud is there: the last ones come and go with the weather */
  shown(i) { return Math.min(1, Math.max(0, CLOUD_COUNT[0] + (CLOUD_COUNT[1] - CLOUD_COUNT[0]) * this.cover - i)); },
  /* How deep in the shadow of a cloud a place is, from 0 to 1 */
  shade(p) {
    let light = 1;
    this.clouds.forEach((c, i) => {
      const x = (p.x - c.x - CLOUD_SHADOW) / (0.42 * c.size), y = (p.y - c.y + CLOUD_SHADOW) / (0.22 * c.size), d = x * x + y * y;
      if (d < 1) light *= 1 - Math.min(1, 1.6 * (1 - d)) * this.shown(i);
    });
    return 1 - light;
  },
  /* Share of the sunlight that gets through the clouds */
  lightAt(p) { return settings.clouds.on ? (1 - CLOUD_DIMS.haze * this.cover) * (1 - CLOUD_DIMS.over * this.shade(p)) : 1; },
  get text() {
    if (this.darkAt(day.hour)) return "🌙 Night";
    if (rain.strength > 0.3) return rain.sleet ? "🌨️ Sleet" : "🌧️ Rain";
    if (!settings.clouds.on || this.cover < 0.15) return "☀️ Clear sky";
    return `${this.cover < 0.35 ? "🌤️ A few clouds" : this.cover < 0.65 ? "⛅ Partly cloudy" : "☁️ Mostly cloudy"}`;
  },
  toSave() { return { cover: +this.cover.toFixed(3), next: this.next, turnsAt: this.turnsAt }; },
  restore(s) {
    if (!s || ![s.cover, s.next, s.turnsAt].every(Number.isFinite)) return;
    this.cover = Math.min(1, Math.max(0, s.cover)); this.next = Math.min(1, Math.max(0, s.next)); this.turnsAt = s.turnsAt;
  },

  /* 0 by day, 1 in the middle of the night, smooth in between */
  get darkness() { return this.darknessAt(day.hour); },
  /* Dark enough to need lights: from the middle of dusk to the middle of dawn, 8:30 PM to 6 AM */
  darkAt(hour) { return this.darknessAt(hour) >= 0.5; },
  darknessAt(h) {
    const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    return h < 12 ? 1 - ease((h - DAWN[0]) / (DAWN[1] - DAWN[0])) : ease((h - DUSK[0]) / (DUSK[1] - DUSK[0]));
  },

  /* A few puffy shapes, each with a matching shadow. */
  makeSprites() {
    return [0, 1, 2, 3].map(() => {
      const W = 512, H = 300, canvas = () => Object.assign(document.createElement("canvas"), { width: W, height: H });
      const white = canvas(), shadow = canvas(), g = white.getContext("2d"), s = shadow.getContext("2d");
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * 2 * Math.PI, d = Math.sqrt(Math.random());
        const r = 38 + Math.random() * 42 * (1.3 - d);
        const x = W / 2 + Math.cos(a) * d * (W / 2 - 90), y = H / 2 + Math.sin(a) * d * (H / 2 - 85);
        const f = g.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.1, x, y, r);
        f.addColorStop(0, "rgba(255,255,255,.85)"); f.addColorStop(0.55, "rgba(255,255,255,.55)"); f.addColorStop(1, "rgba(250,252,255,0)");
        g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      s.drawImage(white, 0, 0);
      s.globalCompositeOperation = "source-in"; s.fillStyle = "#1a2233"; s.fillRect(0, 0, W, H);
      return { white, shadow };
    });
  },

  update(dt) {
    const PAD = 900, w = World.width + 2 * PAD, h = World.height + 2 * PAD;
    // Every cloud shares one heading. It follows the day's wind, and only changes while it is dark.
    if (this.heading === null || this.darkness === 1) this.heading = wind.heading;
    if (this.next === null || day.elapsed >= this.turnsAt) { this.next = Math.random() ** 1.5; this.turnsAt = day.elapsed + between(CLOUDY_HOURS); }      // clearer more often than not
    this.cover += (this.next - this.cover) * (1 - Math.exp(-dt * 24 / day.seconds / CLOUDY_EASE));
    while (this.clouds.length < CLOUD_COUNT[1]) {
      this.clouds.push({ x: Math.random() * w - PAD, y: Math.random() * h - PAD, size: 450 + Math.random() * 650, shape: this.clouds.length % 4 });
    }
    const dx = Math.sin(this.heading) * CLOUD_MPS * dt, dy = Math.cos(this.heading) * CLOUD_MPS * dt;
    for (const c of this.clouds) {                   // off one edge, back on the other
      c.x = ((c.x + dx + PAD) % w + w) % w - PAD;
      c.y = ((c.y + dy + PAD) % h + h) % h - PAD;
    }
  },

  drawClouds(g, map, kind, alpha, offset) {
    alpha *= (1 - this.darkness) * (1 - rain.strength) * Math.min(1, 0.6 / map.scale);     // thinner close to the ground
    if (!settings.clouds.on || alpha < 0.01) return;
    this.sprites = this.sprites || this.makeSprites();
    for (const [i, c] of this.clouds.entries()) {
      const there = this.shown(i);
      if (!there) break;                             // nor are those after it
      const p = map.toScreen({ x: c.x + offset, y: c.y - offset }), w = c.size * map.scale, h = w * 300 / 512;
      if (p.x < -w / 2 || p.y < -h / 2 || p.x > map.w + w / 2 || p.y > map.h + h / 2) continue;
      g.globalAlpha = alpha * there;
      g.drawImage(this.sprites[c.shape][kind], p.x - w / 2, p.y - h / 2, w, h);
    }
    g.globalAlpha = 1;
  },
  tint(g, map, strength) {
    const a = this.darkness * strength;
    if (a > 0.003) { g.fillStyle = `rgba(8,14,44,${a})`; g.fillRect(0, 0, map.w, map.h); }
  },

  /* Two soft beams, drawn once in the car's own units (100 wide, front at -46) */
  makeBeam() {
    const c = Object.assign(document.createElement("canvas"), { width: 240, height: 240 }), g = c.getContext("2d");
    for (const x of [106, 134]) {
      const f = g.createRadialGradient(x, 236, 4, x, 236, 225);
      f.addColorStop(0, "rgba(255,240,190,.13)"); f.addColorStop(0.35, "rgba(255,236,175,.065)"); f.addColorStop(1, "rgba(255,232,165,0)");
      g.fillStyle = f;
      for (const spread of [0.08, 0.12, 0.16, 0.2, 0.24, 0.28, 0.32, 0.36, 0.4]) {     // stacked wedges give a soft edge
        g.beginPath(); g.moveTo(x, 238); g.arc(x, 236, 225, -Math.PI / 2 - spread, -Math.PI / 2 + spread); g.fill();
      }
    }
    return c;
  },
  drawHeadlights(g, map) {
    if (this.darkness < 0.02) return;
    this.beam = this.beam || this.makeBeam();
    g.globalCompositeOperation = "lighter"; g.globalAlpha = this.darkness;
    for (const m of map.markers) {
      if (m.paint !== paintCar || m.parked || m.servicing) continue;
      const p = map.toScreen(m.pos), size = map.sizeOf(m);
      if (p.x < -3 * size || p.y < -3 * size || p.x > map.w + 3 * size || p.y > map.h + 3 * size) continue;
      g.save(); g.translate(p.x, p.y); g.rotate(m.heading); g.scale(size / 100, size / 100);
      g.drawImage(this.beam, -120, -276);
      g.restore();
    }
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  },

  /* Under the vehicles and markers */
  drawGround(g, map) { this.drawClouds(g, map, "shadow", 0.13, CLOUD_SHADOW); this.tint(g, map, NIGHT_GROUND); this.drawHeadlights(g, map); },
  /* Over everything */
  drawAbove(g, map) { this.drawClouds(g, map, "white", CLOUD_ALPHA, 0); this.tint(g, map, NIGHT_ALL); }
};
