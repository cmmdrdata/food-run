/* Lightning in rain showers. Most of it is just for show, but it can strike any drone in the air, whatever its version or age. */

const BOLT_SECONDS = 0.7;                      // how long one stays on screen
const FAR_BOLT_SECONDS = [4, 12];              // between those that hit nothing
const SHOWER_SECONDS = (RAIN_SECONDS[0] + RAIN_SECONDS[1]) / 2;

const lightning = {
  bolts: [], nextFar: 0, still: matchMedia("(prefers-reduced-motion: reduce)"),

  get active() { return rain.falling && !rain.sleet && rain.strength > 0.5; },
  /* The setting is the chance over an average shower spent in the air, in percent */
  chance: seconds => 1 - (1 - settings.rain.lightning / 100) ** (seconds / SHOWER_SECONDS),

  update(dt) {
    if (!rain.falling || rain.sleet) return;
    const p = this.chance(dt);
    for (const d of drones.filter(d => d.flying)) if (Math.random() < p) this.strike(d);
  },
  strike(d) {
    this.add({ ...d.pos }, true);
    this.thunder();
    d.crash("after being struck by lightning", `⚡ ${droneName(d.number)} was struck by lightning and can't be repaired.`);
  },

  /* `pos` is on the map; the shape is in pixels above it, so that it looks the same at any zoom */
  add(pos, hit) {
    const line = (x, y, up, spread) => {
      const pts = [[x, y]];
      for (let gone = 0; gone < up;) { const h = 14 + Math.random() * 22; gone += h; x += (Math.random() - 0.5) * spread; y -= h; pts.push([x, y]); }
      return pts;
    };
    const main = line(0, 0, 420, 44), fork = main[3 + Math.floor(Math.random() * 4)];
    const side = Math.random() < 0.5 ? -1 : 1, branch = [fork];
    for (let i = 1; i < 5; i++) branch.push([fork[0] + side * i * (10 + Math.random() * 8), fork[1] + i * (12 + Math.random() * 8)]);
    this.bolts.push({ pos, hit, main, branch, at: performance.now() });
  },
  draw(g, map) {
    const now = performance.now();
    if (this.active && now > this.nextFar) {                 // in real time, so that a high game speed doesn't make it flicker
      if (this.nextFar) this.add(map.toWorld(Math.random() * map.w, (0.35 + Math.random() * 0.6) * map.h), false);
      this.nextFar = now + between(FAR_BOLT_SECONDS) * 1000;
    }
    this.bolts = this.bolts.filter(b => now - b.at < BOLT_SECONDS * 1000);
    if (!this.bolts.length) return;
    g.save();
    g.lineCap = g.lineJoin = "round";
    for (const b of this.bolts) {
      const fade = Math.min(1, 1 - (now - b.at) / 1000 / BOLT_SECONDS), p = map.toScreen(b.pos);
      if (!this.still.matches) { g.fillStyle = `rgba(235,240,255,${0.1 * fade})`; g.fillRect(0, 0, map.w, map.h); }      // one soft glow, no flicker
      const path = pts => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(p.x + x, p.y + y) : g.moveTo(p.x + x, p.y + y)); g.stroke(); };
      const size = b.hit ? 1.4 : 0.8;
      g.globalAlpha = fade * (b.hit ? 1 : 0.7);
      g.strokeStyle = "rgba(129,140,248,.45)"; g.lineWidth = 9 * size; path(b.main);
      g.strokeStyle = "#fff"; g.lineWidth = 2.6 * size; path(b.main);
      g.lineWidth = 1.4 * size; path(b.branch);
      if (b.hit) {
        const r = 34 * (1.2 - fade * 0.4), f = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        f.addColorStop(0, "rgba(255,255,255,.95)"); f.addColorStop(0.4, "rgba(253,224,71,.6)"); f.addColorStop(1, "rgba(253,224,71,0)");
        g.fillStyle = f; g.beginPath(); g.arc(p.x, p.y, r, 0, 2 * Math.PI); g.fill();
      }
      g.globalAlpha = 1;
    }
    g.restore();
  },
  /* A low rumble, for strikes that hit a drone */
  thunder() {
    if (muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const rate = audioCtx.sampleRate, buffer = audioCtx.createBuffer(1, rate * 2, rate), data = buffer.getChannelData(0), now = audioCtx.currentTime;
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = audioCtx.createBufferSource(), low = audioCtx.createBiquadFilter(), gain = audioCtx.createGain();
      noise.buffer = buffer;
      low.type = "lowpass"; low.frequency.setValueAtTime(700, now); low.frequency.exponentialRampToValueAtTime(70, now + 1.6);
      gain.gain.setValueAtTime(0.3, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
      noise.connect(low); low.connect(gain); gain.connect(audioCtx.destination);
      noise.start(now); noise.stop(now + 2);
    } catch (e) { /* no sound */ }
  }
};
