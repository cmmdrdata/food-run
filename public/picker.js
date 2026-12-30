/* The US map for choosing where to play. Loaded only when it is opened, with usmap.js and makemap.js. */

const AREA_MILES = 10;                                     // how far across a place is
const MAP_SERVER = "https://overpass-api.de/api/interpreter";     // free and shared: one request per place, and wait when it is busy
const BUSY = [429, 502, 503, 504], WAITS = [15, 30, 60];             // seconds before each new try
const TOP_ZOOM = 1200000;                                  // pixels for the width of the world

const picker = (() => {
  const $ = id => document.getElementById(id), canvas = $("picker-map"), g = canvas.getContext("2d");
  const places = [];
  for (let i = 0; i < US_PLACES.length; i += 4) places.push({ name: US_PLACES[i], state: US_PLACES[i + 1], lat: US_PLACES[i + 2], lng: US_PLACES[i + 3], rank: i / 4 });
  // Web Mercator, with the whole world 1 wide
  const X = lng => (lng + 180) / 360, Y = lat => 0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
  const lngOf = x => x * 360 - 180, latOf = y => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * 180 / Math.PI;
  for (const p of places) { p.x = X(p.lng); p.y = Y(p.lat); }
  const states = US_STATES.map(([code, rings]) => ({ code, rings: rings.map(r => { const out = []; for (let i = 0; i < r.length; i += 2) out.push([X(r[i]), Y(r[i + 1])]); return out; }) }));
  const VIEWS = { us: [-125, 24.3, -66.7, 49.6], ak: [-179, 54, -130, 71.5], hi: [-160.5, 18.7, -154.6, 22.4] };

  let options = {}, chosen = null, saved = null, busy = null, sureUntil = 0, w = 0, h = 0, drawing = false;
  const view = { x: 0.23, y: 0.38, zoom: 5000 };
  const sx = x => w / 2 + (x - view.x) * view.zoom, sy = y => h / 2 + (y - view.y) * view.zoom;

  const inStates = (x, y) => states.some(s => s.rings.reduce((odd, r) => {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
    return odd;
  }, false));
  const milesBetween = (a, b) => Math.hypot((a.lat - b.lat) * 69.1, (a.lng - b.lng) * 69.1 * Math.cos(a.lat * Math.PI / 180));
  /* What to call a spot: the best-known town inside the area, or else the closest one */
  function nameOf(p) {
    let best = null, near = null, nearD = Infinity;
    for (const c of places) {
      if (Math.abs(c.lat - p.lat) > 3) continue;
      const d = milesBetween(p, c);
      if (d < nearD) { nearD = d; near = c; }
      if (d < AREA_MILES / 2 && c.rank < US_KNOWN && (!best || c.rank < best.rank)) best = c;
    }
    const c = best || near;
    return { text: c ? `${best || nearD < AREA_MILES / 2 ? "" : "Near "}${c.name}, ${c.state}` : "Somewhere in the US", away: nearD };
  }

  // --- Drawing ---
  const redraw = () => { if (!drawing) { drawing = true; requestAnimationFrame(() => { drawing = false; draw(); }); } };
  function draw() {
    if ($("picker").hidden) return;
    const dpr = devicePixelRatio || 1;
    w = canvas.clientWidth; h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#dbe8f4"; g.fillRect(0, 0, w, h);
    g.lineJoin = "round"; g.fillStyle = "#f6f3ec"; g.strokeStyle = "#a9b4c0"; g.lineWidth = 1;
    for (const s of states) {
      g.beginPath();
      for (const r of s.rings) { r.forEach(([x, y], i) => i ? g.lineTo(sx(x), sy(y)) : g.moveTo(sx(x), sy(y))); g.closePath(); }
      g.fill(); g.stroke();
    }
    for (const a of areas.list()) square(a.box, a === saved || (saved && a.id === saved.id) ? "#15803d" : "#4d8f63", a.name);
    // Towns: the best known first, and more of them the closer you look
    const boxes = [], most = 90;
    g.font = "12px Arial, sans-serif"; g.textBaseline = "middle"; g.textAlign = "left";
    const limit = view.zoom < 9000 ? US_KNOWN : view.zoom < 40000 ? 1500 : view.zoom < 130000 ? 9000 : Infinity;
    for (const p of places) {
      if (p.rank >= limit || boxes.length >= most) break;
      const x = sx(p.x), y = sy(p.y);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const wide = g.measureText(p.name).width + 14;
      if (boxes.some(b => x < b[0] + b[2] && x + wide > b[0] && Math.abs(y - b[1]) < 15)) continue;
      boxes.push([x, y, wide]);
      g.fillStyle = "#475569"; g.beginPath(); g.arc(x, y, p.rank < US_KNOWN ? 3 : 2, 0, 7); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 3; g.strokeText(p.name, x + 6, y);
      g.fillStyle = "#1e293b"; g.fillText(p.name, x + 6, y);
    }
    if (chosen && !saved) square(chosen.box, "#dc2626");
  }
  function square([s, west, n, e], colour) {
    const x0 = sx(X(west)), x1 = sx(X(e)), y0 = sy(Y(n)), y1 = sy(Y(s)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) return;
    g.globalAlpha = 0.18; g.fillStyle = colour; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1;
    g.strokeStyle = colour; g.lineWidth = 2; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    if (x1 - x0 < 16) { g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.stroke(); }
  }
  function setZoom(zoom, px = w / 2, py = h / 2) {
    zoom = Math.min(TOP_ZOOM, Math.max(2500, zoom));
    const x = view.x + (px - w / 2) / view.zoom, y = view.y + (py - h / 2) / view.zoom;
    Object.assign(view, { zoom, x: x - (px - w / 2) / zoom, y: y - (py - h / 2) / zoom });
    redraw();
  }
  function show([west, south, east, north]) {
    w = canvas.clientWidth; h = canvas.clientHeight;
    view.x = (X(west) + X(east)) / 2; view.y = (Y(south) + Y(north)) / 2;
    view.zoom = Math.min(w / (X(east) - X(west)), h / (Y(south) - Y(north))) * 0.95;
    redraw();
  }

  // --- Choosing ---
  const say = (text, problem = false) => { $("picker-text").textContent = text; $("picker-text").classList.toggle("problem", problem); };
  const countText = c => `${c.restaurants.toLocaleString("en-US")} real restaurants, ${c.stations} gas stations and ${c.shops} repair shops, on ${c.streets.toLocaleString("en-US")} streets`;
  function buttons() {
    $("picker-go").textContent = saved ? `Play ${saved.name}` : "Download and play here";
    $("picker-go").disabled = !!busy || !(chosen || saved);
    $("picker-cancel").hidden = !busy;
    $("picker-remove").hidden = !saved || !!busy || saved.id === MAP_ID && !options.first;      // not the one being played
    const sure = performance.now() < sureUntil;
    $("picker-remove").textContent = sure ? "Click again: this deletes its saved game too" : "Remove";
    $("picker-remove").classList.toggle("sure", sure);
    $("picker-find").disabled = !!busy;
    redraw();
  }
  function choose(p) {
    if (busy) return;
    sureUntil = 0;
    saved = areas.list().find(a => p.lat > a.box[0] && p.lat < a.box[2] && p.lng > a.box[1] && p.lng < a.box[3]) || null;
    if (saved) { chosen = null; say(`${saved.name}: already downloaded, with ${countText(saved.counts)}.`); buttons(); return; }
    const name = nameOf(p);
    if (name.away > 15 && !inStates(X(p.lng), Y(p.lat))) { chosen = null; say("Pick a spot in the United States."); buttons(); return; }
    chosen = { name: name.text, lat: p.lat, lng: p.lng, box: MapMaker.boxAround(p, AREA_MILES) };
    say(`${chosen.name}: the red square is ${AREA_MILES} by ${AREA_MILES} miles. Click again to move it.`);
    buttons();
  }
  function goTo(p) {
    const wide = Math.min(w, h) * 0.2 * 360 / (AREA_MILES / 69.1 / Math.cos(p.lat * Math.PI / 180));        // close enough to see the towns around it
    Object.assign(view, { x: X(p.lng), y: Y(p.lat), zoom: Math.min(TOP_ZOOM, Math.max(view.zoom, wide)) });
    choose(p);
  }

  // --- Downloading ---
  const sleep = (seconds, signal) => new Promise((done, failed) => {
    const t = setTimeout(done, seconds * 1000);
    signal.addEventListener("abort", () => { clearTimeout(t); failed(new DOMException("Cancelled", "AbortError")); }, { once: true });
  });
  const offline = () => navigator.onLine === false;       // a busy server's refusal often looks like no answer at all
  class Problem extends Error {}
  async function download(box, signal) {
    for (let tries = 0; ; tries++) {
      let reply = null;
      try { reply = await fetch(MAP_SERVER, { method: "POST", body: new URLSearchParams({ data: MapMaker.query(box) }), signal }); }
      catch (e) { if (e.name === "AbortError") throw e; }
      if (reply && reply.ok) {
        const reader = reply.body.getReader(), chunks = [];
        for (let size = 0; ;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); size += value.length;
          say(`Downloading ${chosen.name}: ${(size / 1e6).toFixed(1)} MB so far`);
        }
        let raw;
        try { raw = JSON.parse(await new Blob(chunks).text()); } catch (e) { throw new Problem("The map server sent something unreadable. Try again in a minute."); }
        if (!raw.remark) return raw;                       // a remark means it gave up part of the way
      } else if (reply && !BUSY.includes(reply.status)) throw new Problem(`The map server refused the request (error ${reply.status}).`);
      if (tries >= WAITS.length) throw new Problem(offline() ? "You're offline. Connect to the internet and try again." : "The free map server is too busy right now. Try again in a few minutes.");
      for (let s = WAITS[tries]; s > 0; s--) {
        say(`${offline() ? "You're offline" : "The free map server is busy"}. Trying again in ${s} second${s === 1 ? "" : "s"}.`);
        await sleep(1, signal);
      }
      say(`Asking for the map of ${chosen.name} again`);
    }
  }
  async function get() {
    busy = new AbortController();
    $("picker-progress").hidden = false;
    buttons();
    try {
      say(`Asking for the map of ${chosen.name}. This can take a minute or two.`);
      const raw = await download(chosen.box, busy.signal), { signal } = busy;
      const { globals, counts } = await MapMaker.build(raw, chosen.box, async text => {
        say(`${text}…`);
        await new Promise(done => setTimeout(done, 20));     // let the page draw
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      });
      say("Saving the map…");
      const area = { id: chosen.id || `us_${chosen.lat.toFixed(3)}_${chosen.lng.toFixed(3)}`, name: chosen.name, box: chosen.box, counts };
      await areas.add(area, globals);
      saved = area; chosen = null;
      say(`${area.name} is ready: ${countText(counts)}.${counts.restaurants < 5 ? "\nThere are few real restaurants here, so invented ones fill the gaps." : ""}`);
    } catch (e) {
      if (e.name === "AbortError") say("Cancelled. Nothing was saved.");
      else if (e instanceof Problem || e instanceof MapMaker.TooEmpty) say(e.message, true);
      else { console.error(e); say("This place couldn't be made into a map. Try another spot.", true); }
    }
    busy = null;
    $("picker-progress").hidden = true;
    buttons();
  }
  function play(id) {
    if (options.leave) options.leave();
    try { localStorage.setItem("food_run_map", id); } catch (e) { say("Your browser won't remember the choice, so the map can't be changed.", true); return; }
    location.href = location.pathname;
  }

  // --- Controls ---
  const results = $("picker-results"), find = $("picker-find");
  const plain = s => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  function search() {
    const words = plain(find.value), out = [];
    if (words.length > 1) {
      for (const p of places) {                             // already best known first
        p.key = p.key || `${plain(p.name)} ${p.state.toLowerCase()}`;
        if (p.key.startsWith(words)) out.push(p);
        if (out.length >= 7) break;
      }
      out.sort((a, b) => (plain(b.name) === words) - (plain(a.name) === words) || a.rank - b.rank);
    }
    results.replaceChildren(...out.map((p, i) => {
      const b = document.createElement("button");
      b.textContent = `${p.name}, ${p.state}`; b.classList.toggle("first", !i);
      b.onclick = () => { results.hidden = true; find.value = b.textContent; goTo(p); };
      return b;
    }));
    results.hidden = !out.length;
  }
  find.oninput = search;
  find.onkeydown = e => { if (e.key === "Enter" && results.firstChild && !results.hidden) results.firstChild.click(); e.stopPropagation(); };
  const pointers = new Map();
  let moved = 0, pinch = 0;
  const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  canvas.onpointerdown = e => {
    if (e.button) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ }
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    results.hidden = true;
    if (pointers.size === 1) moved = 0;
    pinch = pointers.size === 2 ? gap() : 0;
  };
  canvas.onpointermove = e => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
    p.x = e.offsetX; p.y = e.offsetY; moved += Math.hypot(dx, dy);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = gap(); if (pinch) setZoom(view.zoom * d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; }
    else if (moved > 5) { view.x -= dx / view.zoom; view.y -= dy / view.zoom; redraw(); }
  };
  canvas.onpointercancel = e => pointers.delete(e.pointerId);
  canvas.onpointerup = e => {
    if (!pointers.delete(e.pointerId) || pointers.size || moved > 5) return;
    const p = { lng: lngOf(view.x + (e.offsetX - w / 2) / view.zoom), lat: latOf(view.y + (e.offsetY - h / 2) / view.zoom) };
    if (view.zoom * AREA_MILES / 69.1 / 360 < 40 && !busy) goTo(p); else choose(p);       // from far out, look closer first
  };
  canvas.addEventListener("wheel", e => { e.preventDefault(); setZoom(view.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.offsetX, e.offsetY); }, { passive: false });
  for (const b of $("picker-views").children) b.onclick = () => {
    const v = b.dataset.view;
    if (VIEWS[v]) show(VIEWS[v]); else setZoom(view.zoom * (v === "in" ? 2 : 0.5));
  };
  $("picker-go").onclick = () => saved ? play(saved.id) : get();
  $("picker-cancel").onclick = () => busy && busy.abort();
  $("picker-remove").onclick = async () => {
    if (performance.now() >= sureUntil) { sureUntil = performance.now() + 5000; buttons(); setTimeout(buttons, 5050); return; }
    const { id, name } = saved;
    saved = null; sureUntil = 0;
    await areas.remove(id).catch(e => console.warn("Could not remove the map data:", e));
    say(`${name} was removed.`);
    refreshReady(); buttons();
  };
  function close() { if (busy) busy.abort(); $("picker").hidden = true; }
  $("picker-close").onclick = close;
  addEventListener("keydown", e => { if (e.key === "Escape" && !$("picker").hidden && !options.first) close(); });
  addEventListener("resize", redraw);
  function refreshReady() {
    const built = Object.entries(MAPS).filter(([, m]) => !m.area).map(([id, m]) => [id, m.name]);
    $("picker-ready").replaceChildren(document.createTextNode("Ready to play: "), ...[...built, ...areas.list().map(a => [a.id, a.name])].map(([id, name]) => {
      const b = document.createElement("button");
      b.textContent = name; b.onclick = () => play(id);
      return b;
    }));
  }

  /* first: nothing is being played yet, so there is nothing to go back to. leave: called before moving to another map. */
  function open(how = {}) {
    options = how; chosen = saved = null; sureUntil = 0;
    $("picker").hidden = false;
    $("picker-close").hidden = !!how.first;
    refreshReady(); buttons(); show(VIEWS.us);
    say("Click the map or search for a town. It needs the internet once; after that you can play offline.");
    if (how.missing) { const a = areas.list().find(a => a.name === how.missing && a.id === MAP_ID); if (a) forget(a); }
    find.value = ""; find.focus();
  }
  /* Map data lost, but the saved game may still be there: offer the same square again */
  function forget(a) {
    const p = { lat: (a.box[0] + a.box[2]) / 2, lng: (a.box[1] + a.box[3]) / 2 };
    goTo(p);
    saved = null;
    chosen = { id: a.id, name: a.name, ...p, box: a.box };
    say(`The map of ${a.name} is no longer in this browser. Download it again to carry on with your saved game.`);
    buttons();
  }
  return { open };
})();
