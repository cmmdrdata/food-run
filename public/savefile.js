/* Saving a game to a file and loading it again. The file is binary:
     bytes 0-7     "FOODRUN1"
     bytes 8-72    the public key of the copy of the game that saved it (P-256, uncompressed)
     bytes 73-136  the signature of everything else in the file (ECDSA with SHA-256)
     the rest      the game, its settings and a downloaded map, as gzipped JSON
   The private key is made the first time it is needed and stays in this browser, which won't show it to anyone, this page included. There
   is none in the code, as anyone could read it there. So a good signature means that the file is just as it was saved; `mine` tells
   whether this copy of the game saved it. */

const savefile = (() => {
  const MAGIC = new TextEncoder().encode("FOODRUN1"), KEY_AT = MAGIC.length, KEY_BYTES = 65, SIGNATURE_AT = KEY_AT + KEY_BYTES, SIGNATURE_BYTES = 64;
  const DATA_AT = SIGNATURE_AT + SIGNATURE_BYTES, MOST_BYTES = 30e6, VERSION = 1;
  const CURVE = { name: "ECDSA", namedCurve: "P-256" }, SIGNING = { name: "ECDSA", hash: "SHA-256" };
  const MAP_PARTS = ["MAP_DATA", "HOME_DATA", "HOUSE_NUMBERS", "HOUSE_ZIPS", "ZIP_CODES", "REAL_RESTAURANTS", "REAL_STATIONS", "REAL_SHOPS"];
  const SETTINGS_KEY = "food_run_settings_v1", BACKUP_KEY = "food_run_before_load";
  const saveKeyOf = id => id === "fortworth" ? "food_run_save_v1" : areas.saveKey(id);
  class Problem extends Error {}                             // its message is for the player

  // --- The key ---
  const inKeys = async (mode, work) => {
    const db = await new Promise((done, failed) => {
      const ask = indexedDB.open("food_run_keys", 1);
      ask.onupgradeneeded = () => ask.result.createObjectStore("keys");
      ask.onsuccess = () => done(ask.result);
      ask.onerror = () => failed(ask.error);
    });
    try {
      return await new Promise((done, failed) => {
        const task = db.transaction("keys", mode), ask = work(task.objectStore("keys"));
        task.oncomplete = () => done(ask.result);
        task.onerror = task.onabort = () => failed(task.error);
      });
    } finally { db.close(); }
  };
  async function keys(make) {
    const had = await inKeys("readonly", s => s.get("signing"));
    if (had || !make) return had;
    const pair = await crypto.subtle.generateKey(CURVE, false, ["sign", "verify"]);        // false: the private key can't be read out
    await inKeys("readwrite", s => s.put(pair, "signing"));
    return pair;
  }
  const publicBytes = async pair => new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));

  // --- The file ---
  const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  const join = parts => {
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  };
  const signedPart = file => join([file.subarray(0, SIGNATURE_AT), file.subarray(DATA_AT)]);
  async function pack(content) {
    const pair = await keys(true), data = await through(new TextEncoder().encode(JSON.stringify(content)), new CompressionStream("gzip"));
    const head = join([MAGIC, await publicBytes(pair)]);
    const signature = new Uint8Array(await crypto.subtle.sign(SIGNING, pair.privateKey, join([head, data])));
    return join([head, signature, data]);
  }
  /* What is in a file, once its signature is found to be good */
  async function unpack(file) {
    if (file.length < DATA_AT || !MAGIC.every((b, i) => file[i] === b)) throw new Problem("This isn't a Food Run save file, or its beginning is damaged.");
    const publicKey = file.subarray(KEY_AT, SIGNATURE_AT);
    let good = false;
    try {
      const key = await crypto.subtle.importKey("raw", publicKey, CURVE, true, ["verify"]);
      good = await crypto.subtle.verify(SIGNING, key, file.subarray(SIGNATURE_AT, DATA_AT), signedPart(file));
    } catch (e) { /* the key itself is damaged */ }
    if (!good) throw new Problem("This file is damaged or was changed after it was saved, so it wasn't loaded. Your game is untouched.");
    let content;
    try { content = JSON.parse(new TextDecoder().decode(await through(file.subarray(DATA_AT), new DecompressionStream("gzip")))); }
    catch (e) { throw new Problem("This file can't be read."); }
    check(content);
    const own = await keys(false), ownBytes = own && await publicBytes(own);
    return { content, mine: !!ownBytes && ownBytes.every((b, i) => b === publicKey[i]) };
  }
  /* A signature says nothing about who made the file, so look at what is in it too */
  function check(c) {
    if (c && c.version > VERSION) throw new Problem("This file is from a newer version of the game.");
    const s = c && c.save, m = c && c.map, count = n => Number.isInteger(n) && n >= 0 && n <= 5000;
    const places = list => Array.isArray(list) && list.length <= 5000 && list.every(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
    const whole = s && m && [s.cash, s.gross, s.expenses, s.deliveries, s.fuel].every(Number.isFinite) && count(s.cars) && count(s.drones)
      && places(s.bases) && s.bases.length && places(s.garages) && typeof m.id === "string" && typeof m.name === "string";
    const known = whole && (m.area ? /^us_-?[\d.]+_-?[\d.]+$/.test(m.id) && m.area.id === m.id && m.globals && MAP_PARTS.every(k => m.globals[k] && typeof m.globals[k] === "object")
      : Object.hasOwn(MAPS, m.id) && !MAPS[m.id].area);
    if (!known) throw new Problem("This file doesn't hold a complete game.");
  }
  /* The game being played now, with its map if that was downloaded */
  async function current() {
    save();
    const game = readSave(), area = areas.list().find(a => a.id === MAP_ID);
    if (!game) throw new Problem("This browser isn't keeping your game, so there is nothing to save.");
    const map = { id: MAP_ID, name: MAPS[MAP_ID].name };
    if (area) {
      const globals = await areas.load(MAP_ID);
      Object.assign(map, { area, globals: Object.fromEntries(MAP_PARTS.map(k => [k, globals[k]])) });
    }
    return { version: VERSION, savedAt: Date.now(), map, save: game, settings: JSON.parse(localStorage.getItem(SETTINGS_KEY)) };
  }

  // --- Loading one ---
  let leaving = false;                                       // about to reload: the game on screen must not be saved over the one just loaded
  const put = (key, text) => { if (typeof text === "string") localStorage.setItem(key, text); else localStorage.removeItem(key); };
  function restart() { location.href = location.pathname; }
  async function load({ map, save: game, settings: rules }) {
    save();
    if (map.area && !areas.list().some(a => a.id === map.id)) await areas.add(map.area, Object.fromEntries(MAP_PARTS.map(k => [k, map.globals[k]])));
    const key = saveKeyOf(map.id);
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ map: MAP_ID, key, save: localStorage.getItem(key), settings: localStorage.getItem(SETTINGS_KEY) }));
    leaving = true;
    try {
      localStorage.setItem(key, JSON.stringify(game));
      put(SETTINGS_KEY, rules ? JSON.stringify(rules) : null);        // none: they were never changed
      localStorage.setItem("food_run_map", map.id);
    } catch (e) { undo(); return; }
    restart();
  }
  /* Back to how things were before the last load */
  function undo() {
    const b = JSON.parse(localStorage.getItem(BACKUP_KEY));
    if (!b) return;
    leaving = true;
    put(b.key, b.save);
    put(SETTINGS_KEY, b.settings);
    localStorage.setItem("food_run_map", b.map);
    localStorage.removeItem(BACKUP_KEY);
    restart();
  }

  // --- Buttons ---
  let found = null;                                          // a good file, waiting for a yes
  let undoUntil = 0;
  const UNDO_TEXT = "↩ Undo the last load";
  const say = (text, bad) => { setText("file-status", text); $("file-status").classList.toggle("bad", !!bad); };
  function ask(file) {
    found = file;
    $("file-sure").hidden = !file;
    $("file-undo").hidden = !!file || !localStorage.getItem(BACKUP_KEY);
  }
  const attempt = work => async () => {
    try { await work(); } catch (e) {
      ask(null);
      if (!(e instanceof Problem)) console.error(e);
      say(e instanceof Problem ? e.message : "That didn't work. Your game is untouched.", true);
    }
  };
  const nameNow = map => `food-run-${map.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${new Date().toLocaleDateString("sv")}.foodrun`;
  function listen() {
    ask(null);
    $("file-save").onclick = attempt(async () => {
      ask(null);
      say("Saving…");
      const content = await current(), bytes = await pack(content), link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      link.download = nameNow(content.map);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      say(`Signed and sent to your downloads: ${link.download} (${Math.ceil(bytes.length / 1024)} KB)`);
    });
    $("file-load").onclick = () => $("file-pick").click();
    $("file-pick").onchange = attempt(async () => {
      const [file] = $("file-pick").files;
      if (!file) return;
      ask(null);
      say("Checking the file…");
      const tooBig = file.size > MOST_BYTES, bytes = tooBig ? null : new Uint8Array(await file.arrayBuffer());
      $("file-pick").value = "";                             // so the same file can be picked again
      if (tooBig) throw new Problem("This file is too big to be a Food Run save.");
      const { content, mine } = await unpack(bytes), { save: s, map } = content;
      const n = (count, one) => `${commas(count)} ${one}${count === 1 ? "" : "s"}`;
      const saved = new Date(content.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
      say(`✓ The file is intact. It was saved by ${mine ? "this copy of the game" : "another copy of the game"}.\n${map.name}, ${saved}: $${commas(s.cash)}, ${n(s.cars, "taxi")}, ${n(s.drones, "drone")}, ${(s.businesses || []).length} business${(s.businesses || []).length === 1 ? "" : "es"}.\n`
        + `Loading it replaces your ${map.name} game and your settings. You can undo that.`);
      ask(content);
    });
    $("file-yes").onclick = attempt(async () => { const f = found; ask(null); if (f) { say("Loading…"); await load(f); } });
    $("file-no").onclick = () => { ask(null); say(""); };
    /* A second click, as everything played since the load is lost */
    $("file-undo").onclick = attempt(async () => {
      if (performance.now() < undoUntil) { undo(); return; }
      undoUntil = performance.now() + 5000;
      $("file-undo").textContent = "Click again: you lose what you've played since";
      setTimeout(() => { $("file-undo").textContent = UNDO_TEXT; }, 5000);
    });
  }
  return { listen, pack, unpack, current, get leaving() { return leaving; } };
})();
