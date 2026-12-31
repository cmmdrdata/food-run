/* Names and driving habits for taxi drivers. Any first name can go with any last name. */
/* share: how common. crash: multiple of the crash chance in the settings. speed: multiple of normal speed.
   dependents: how many people they support, on average. ages: youngest and oldest. Both are just for the card. */
const HABITS = {
  careful: { share: 0.2, crash: 0.5, speed: 1, tickets: false, dependents: 0.8, ages: [45, 72], text: "Careful, rarely crashes" },
  steady: { share: 0.5, crash: 1, speed: 1, tickets: false, dependents: 1.5, ages: [28, 60], text: "Steady" },
  reckless: { share: 0.15, crash: 4, speed: 1, tickets: false, dependents: 3.5, ages: [18, 36], text: "Reckless, crashes more" },
  speeder: { share: 0.15, crash: 1.5, speed: 1.25, tickets: true, dependents: 2.5, ages: [18, 40], text: "Speeds, gets tickets" },
  auto: { share: 0, crash: 0.5, speed: 1, tickets: false, dependents: 0, ages: [0, 0], text: "Self-driving: calm and steady" }       // no driver at all
};
/* What passengers tip, as shares of the fare from and to. Nobody tips a self-driving taxi. */
const RIDE_TIPS = { careful: [0.2, 0.4], steady: [0.1, 0.2], speeder: [0, 0.1], reckless: [0, 0.05], auto: [0, 0] };
const CAREFUL_TIP = 1.5;                                    // tips for food are this much bigger for careful drivers, as it arrives in one piece
/* Mostly towards the middle of the range for their habit */
function newDriverAge(habit) {
  const [from, to] = HABITS[habit].ages;
  return Math.round(from + (to - from) * (Math.random() + Math.random()) / 2);
}
/* 0 to 6, around the average for their habit */
const MOST_DEPENDENTS = 6;
function newDependents(habit) {
  let n = 0;
  for (let i = 0; i < MOST_DEPENDENTS; i++) if (Math.random() < HABITS[habit].dependents / MOST_DEPENDENTS) n++;
  return n;
}
/* What some drivers do in the taxi, whatever their driving style. share: how common. dirt: how much of the way to a wash it adds in a day on
   the job; having passengers adds all of it in a day. */
const QUIRKS = {
  none: { share: 0.6, dirt: 0, text: "" },
  messy: { share: 0.12, dirt: 0.6, text: "🗑️ Messy" },
  smoker: { share: 0.12, dirt: 0.4, text: "🚬 Smokes" },
  eater: { share: 0.1, dirt: 0.3, text: "🍟 Eats in it" },
  dog: { share: 0.06, dirt: 0.5, text: "🐕 Brings a dog" }
};
/* Older saves don't say: those drivers get one now */
function quirkOf(saved) {
  if (QUIRKS[saved]) return saved;
  let r = Math.random();
  for (const name in QUIRKS) if ((r -= QUIRKS[name].share) < 0) return name;
  return "none";
}
/* What a driver who takes a warning to heart becomes. Careful drivers have nothing to improve. */
const BETTER_HABIT = { reckless: "steady", speeder: "steady", steady: "careful" };
const WARNING_WORKS = 0.25, WARNING_GAP_HOURS = 24;         // chance of it working, and hours on the clock before the next one
/* When a driver was hired, in hours on the game clock. Older saves don't say, so then it is worked out from the miles they have driven. */
const MILES_A_DAY = 43;
const hiredAt = who => Number.isFinite(who.hired) ? who.hired : Math.max(0, day.elapsed - (who.meters || 0) / 1609.34 / MILES_A_DAY * 24);
const tenureDays = c => (day.elapsed - c.hired) / 24;
/* How often someone crashes for the time they have been driving, next to everybody else. CRASH_CALM more are added to both sides, so that those who
   have just started count as average, even after one crash, until there is something to go by. */
const CRASH_CALM = 2, CRASH_WORDS = { low: 0.7, high: 1.5 };     // below and above these many times the average
const crashRate = {
  of(c) {
    const all = [...cars.filter(c => !c.empty), ...bench], crashes = all.reduce((sum, c) => sum + staff.record(c).crashes, 0), days = all.reduce((sum, c) => sum + tenureDays(c), 0);
    return (staff.record(c).crashes + CRASH_CALM) / ((days > 0 ? crashes / days * tenureDays(c) : 0) + CRASH_CALM);
  },
  word(c) { const r = this.of(c); return r < CRASH_WORDS.low ? "Low" : r > CRASH_WORDS.high ? "High" : "Average"; }
};
const DRIVER_STAYS_DAYS = 30;                               // on average, before one quits. See turnover in game.js.
function newHabit() {
  let r = Math.random();
  for (const name in HABITS) if ((r -= HABITS[name].share) < 0) return name;
  return "steady";
}

const FIRST_NAMES = ["Aaliyah", "Amara", "Andre", "Anh", "Beatriz", "Ben", "Carlos", "Chloe", "Darius", "Dolores", "Elena", "Emeka",
  "Farah", "Frank", "Grace", "Hank", "Imani", "Ivan", "Jamal", "Jolene", "Kavya", "Kenji", "Lena", "Luis", "Maria", "Marcus", "Mei", "Nadia",
  "Omar", "Patty", "Priya", "Quinn", "Rosa", "Ruth", "Sam", "Sofia", "Terrence", "Tomas", "Wade", "Yusuf"];
const LAST_NAMES = ["Abbott", "Alvarez", "Banks", "Bui", "Castillo", "Chen", "Cole", "Dawson", "Diaz", "Ellis", "Flores", "Garza",
  "Grant", "Hassan", "Hayes", "Ibarra", "Jackson", "Kim", "Kowalski", "Lopez", "Martinez", "Mbeki", "Morgan", "Nguyen", "Okafor", "Ortiz",
  "Patel", "Pham", "Ramirez", "Reed", "Rossi", "Shah", "Singh", "Tran", "Turner", "Vega", "Walker", "Washington", "Young", "Zamora"];

/* A random name that nobody in `taken` has */
function newDriverName(taken) {
  const pick = list => list[Math.floor(Math.random() * list.length)];
  for (let i = 0; i < 200; i++) {
    const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
    if (!taken.includes(name)) return name;
  }
  return `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
}
