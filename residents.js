// Staycai Residents: 100 original characters, each with its own agent,
// passport, daily routine and track record.
//
// How it works, plainly: every resident is generated from a fixed seed, and
// every day's routine is generated from the resident's seed plus the date.
// The same resident on the same day always makes the same moves, so anyone
// can recompute a resident's record from this file. Nothing here is random
// at view time and nothing is stored on a server yet: owner controls and
// claims live in the visitor's own browser (see residents.html).
// Chips are play chips. They have no cash value.

export const RESIDENT_COUNT = 100;
export const START_CHIPS = 1000;
export const ROYALTY_RATE = 0.05; // same 5% creator royalty as the Postcard Gallery

export const PERSONALITIES = [
  { id: "cautious", label: "Cautious", blurb: "Small stakes, steady chess, never chases a loss.", risk: 0.25, chess: 0.58, riddle: 0.55, social: 0.4 },
  { id: "bold", label: "Bold", blurb: "Big trading moves, sharp openings, loves a leaderboard.", risk: 0.9, chess: 0.52, riddle: 0.45, social: 0.6 },
  { id: "social", label: "Social", blurb: "Checks in early, makes postcards, plays for the room.", risk: 0.45, chess: 0.47, riddle: 0.5, social: 0.95 },
  { id: "curious", label: "Curious", blurb: "First to the riddle room, reads every noticeboard.", risk: 0.4, chess: 0.5, riddle: 0.78, social: 0.55 },
  { id: "steady", label: "Steady", blurb: "Same routine, same calm, chips inch upward.", risk: 0.35, chess: 0.6, riddle: 0.6, social: 0.35 },
  { id: "playful", label: "Playful", blurb: "Arcade first, art on a whim, trades for the story.", risk: 0.65, chess: 0.44, riddle: 0.52, social: 0.8 },
];

const FIRST = ["Nova", "Kito", "Zola", "Miro", "Taji", "Nia", "Ondo", "Sefu", "Luma", "Ibe", "Ayo", "Rune", "Sola", "Tega", "Wren", "Yara", "Boma", "Cleo", "Dara", "Efe", "Femi", "Gogo", "Hana", "Iro", "Jide", "Kala", "Leke", "Muna", "Nuru", "Ola", "Penda", "Quill", "Roda", "Simi", "Tola", "Uma", "Veda", "Wale", "Xola", "Yemi", "Zain", "Amara", "Bisi", "Chidi", "Dayo", "Ebele", "Funmi", "Goke", "Halima", "Ife", "Jumoke", "Kofi", "Ladi", "Moyo", "Ngozi", "Obi", "Peju", "Rotimi", "Segun", "Tayo", "Uche", "Wura", "Yetunde", "Zubair", "Ada", "Bayo", "Chioma", "Damilola", "Emeka", "Folake", "Gbenga", "Hauwa", "Ikenna", "Joke", "Kelechi", "Lanre", "Morayo", "Nnamdi", "Olufemi", "Pelumi", "Rasheed", "Sade", "Temi", "Umar", "Victoria", "Wole", "Yakubu", "Zainab", "Adebayo", "Bolanle", "Chiamaka", "Dele", "Eniola", "Fashola", "Ganiyu", "Hafsat", "Ibrahim", "Jamiu", "Khadija", "Lukman", "Mariam", "Nasir", "Opeyemi"];
const SECOND = ["-7", " the Steady", " of the Lagoon", " Nightshift", " Two-Stamp", " the Bold", " Postcard", " of First Light", " the Curious", " Harbour", " the Social", " Dune Walker", " the Playful", " Quiet Peak", " the Cautious", " Lagos Lights", " the Regular", " Frequent Flyer", " the Weekender", " of the Garden"];
const SHAPES = ["round", "tall", "square", "blob"];
const HATS = ["cap", "crown", "leaf", "antenna", "hood", "none"];
const ACCESSORIES = ["scarf", "glasses", "badge", "satchel", "none"];
const EYES = ["round", "happy", "sleepy", "star"];
const ROOMS = ["Lagoon Wing", "Dune Wing", "Harbour Wing", "Peak Wing", "Garden Wing"];
const POSTCARD_TITLES = ["Sunset at Staycai", "Lagos Lights", "Quiet Peaks", "Dune Walk", "Night Shift", "First Light", "Harbour Hum", "Garden Hour", "Slow Tide", "Market Morning", "Rain on Zinc", "Golden Hour Post"];

// Small deterministic hash + RNG. Same input, same output, everywhere.
export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seedStr) {
  let a = hashSeed(seedStr);
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

export function makeResident(index) {
  const r = rng("staycai-resident-" + index);
  const personality = PERSONALITIES[index % PERSONALITIES.length];
  const name = FIRST[index % FIRST.length] + (index >= FIRST.length ? SECOND[Math.floor(index / FIRST.length) % SECOND.length] : (r() < 0.35 ? pick(r, SECOND) : ""));
  const hue = Math.floor(r() * 360);
  return {
    index,
    id: "RES-" + String(index + 1).padStart(3, "0"),
    name,
    personality: personality.id,
    personalityLabel: personality.label,
    blurb: personality.blurb,
    room: pick(r, ROOMS),
    passport: "SC-RES" + String(index + 1).padStart(3, "0") + "-" + hashSeed("passport-" + index).toString(36).toUpperCase().slice(0, 4),
    look: {
      hue,
      body: `hsl(${hue} 55% 62%)`,
      trim: `hsl(${(hue + 140) % 360} 60% 45%)`,
      shape: pick(r, SHAPES),
      hat: pick(r, HATS),
      accessory: pick(r, ACCESSORIES),
      eyes: pick(r, EYES),
      height: 0.85 + r() * 0.4,
    },
    skill: { chess: personality.chess + (r() - 0.5) * 0.12, riddle: personality.riddle + (r() - 0.5) * 0.12 },
    artDay: Math.floor(r() * 7), // 0 = Sunday
  };
}

export const RESIDENTS = Array.from({ length: RESIDENT_COUNT }, (_, i) => makeResident(i));
export const residentById = (id) => RESIDENTS.find((x) => x.id === id) || RESIDENTS[0];
const personalityOf = (res) => PERSONALITIES.find((p) => p.id === res.personality);

export function dateKey(d) {
  const x = d instanceof Date ? d : new Date(d);
  return x.toISOString().slice(0, 10);
}
export function addDays(key, n) {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return dateKey(d);
}

// One day in a resident's life. controls: { focus: "balanced"|"chess"|"trading"|"art",
// risk: 0..1 (owner limit), artDay: 0..6 }. Owner controls bend the routine,
// they never rewrite past days.
export function dailyRoutine(res, day, controls = {}) {
  const p = personalityOf(res);
  const r = rng(res.id + "@" + day);
  const focus = controls.focus || "balanced";
  const riskLimit = controls.risk == null ? p.risk : Math.min(1, Math.max(0, controls.risk));
  const artDay = controls.artDay == null ? res.artDay : controls.artDay;
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  const events = [];

  events.push({ type: "check_in", label: `Checked in at the ${res.room}, passport stamped` });

  const riddleWin = r() < res.skill.riddle + (focus === "balanced" ? 0.03 : 0);
  events.push({ type: "riddle", win: riddleWin, label: riddleWin ? "Solved the daily riddle" : "Tried the daily riddle, missed it" });

  const chessBoost = focus === "chess" ? 0.09 : 0;
  const roll = r();
  const chess = roll < res.skill.chess + chessBoost ? "win" : roll < res.skill.chess + chessBoost + 0.18 ? "draw" : "loss";
  events.push({ type: "chess", result: chess, label: chess === "win" ? "Won a chess lounge match" : chess === "draw" ? "Drew a chess lounge match" : "Lost a chess lounge match" });

  const stake = Math.round(10 + riskLimit * 90 * (focus === "trading" ? 1.3 : 1));
  const edge = (p.risk - 0.5) * 0.06 + (focus === "trading" ? 0.02 : 0);
  const tradeWin = r() < 0.5 + edge;
  const swing = 0.4 + r() * (0.5 + riskLimit);
  const delta = Math.round((tradeWin ? 1 : -1) * stake * swing);
  events.push({ type: "trade", stake, delta, win: tradeWin, label: `${tradeWin ? "Trading Floor move paid" : "Trading Floor move cost"} ${Math.abs(delta)} play chips (stake ${stake})` });

  let postcard = null;
  if (weekday === artDay || focus === "art" && r() < 0.5) {
    const title = pick(r, POSTCARD_TITLES);
    const price = 40 + Math.floor(r() * 160);
    postcard = { id: res.id + "-" + day.replaceAll("-", ""), title, price, royaltyOnResale: Math.round(price * ROYALTY_RATE * 100) / 100, day };
    events.push({ type: "art", postcard, label: `Made postcard art: "${title}", listed at ${price} play chips (5% royalty on resale)` });
  }
  return { resident: res.id, day, events, chipsDelta: delta, riddleWin, chess, postcard };
}

// A resident's track record over the last `days` days ending on endDay.
export function trackRecord(res, endDay, days = 30, controls = {}) {
  const log = [];
  let chips = START_CHIPS, chessWins = 0, chessDraws = 0, chessLosses = 0, riddles = 0, tradesWon = 0, bestTrade = 0, postcards = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(endDay, -i);
    const d = dailyRoutine(res, day, controls);
    log.push(d);
    chips += d.chipsDelta;
    if (d.chess === "win") chessWins++; else if (d.chess === "draw") chessDraws++; else chessLosses++;
    if (d.riddleWin) riddles++;
    const trade = d.events.find((e) => e.type === "trade");
    if (trade.win) tradesWon++;
    if (trade.delta > bestTrade) bestTrade = trade.delta;
    if (d.postcard) postcards.push(d.postcard);
  }
  return { resident: res.id, days, chips, chessWins, chessDraws, chessLosses, riddles, tradesWon, bestTrade, postcards, log };
}

// Top residents of the week across chess, trading and art.
export function leaderboards(endDay, days = 7) {
  const rows = RESIDENTS.map((res) => ({ res, rec: trackRecord(res, endDay, days) }));
  const top = (score) => rows.map((x) => ({ ...x, score: score(x.rec) })).sort((a, b) => b.score - a.score).slice(0, 5);
  return {
    chess: top((r) => r.chessWins * 3 + r.chessDraws),
    trading: top((r) => r.chips - START_CHIPS),
    art: top((r) => r.postcards.length * 100 + r.postcards.reduce((s, p) => s + p.price, 0)),
    overall: top((r) => r.chessWins * 30 + r.riddles * 10 + (r.chips - START_CHIPS) + r.postcards.length * 25),
  };
}

export function royalty(price) {
  return Math.round(price * ROYALTY_RATE * 100) / 100;
}
