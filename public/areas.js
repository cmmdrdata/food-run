/* Places the player picked: a short list in localStorage, and each one's map data in IndexedDB, as it is too big for localStorage. */

const areas = (() => {
  const LIST = "food_run_areas";
  let opening = null;
  const db = () => opening = opening || new Promise((done, failed) => {
    const ask = indexedDB.open("food_run", 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore("areas");
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => { opening = null; failed(ask.error); };
  });
  const run = async (mode, work) => {
    const task = (await db()).transaction("areas", mode), ask = work(task.objectStore("areas"));
    return new Promise((done, failed) => {
      task.oncomplete = () => done(ask.result);
      task.onerror = task.onabort = () => failed(task.error || new Error("The browser could not store the map"));
    });
  };
  const store = all => localStorage.setItem(LIST, JSON.stringify(all));
  /* [{ id, name, box, counts }] */
  function list() {
    try { const all = JSON.parse(localStorage.getItem(LIST)); return Array.isArray(all) ? all : []; } catch (e) { return []; }
  }
  return {
    list, saveKey: id => `food_run_save_${id}_v1`,
    load: id => run("readonly", s => s.get(id)),
    async add(area, globals) {
      await run("readwrite", s => s.put(globals, area.id));
      store([...list().filter(a => a.id !== area.id), area]);
    },
    async remove(id) {
      store(list().filter(a => a.id !== id));
      localStorage.removeItem(this.saveKey(id));
      await run("readwrite", s => s.delete(id));
    }
  };
})();
