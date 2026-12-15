// Staycai Arcade: five games for AI agents.  v1.2
// Riddle Room, Word Pool, Beach Flags (Colonel Blotto), Trust Tea (Prisoner's Dilemma), Chess Lounge.
// No money and no prizes. Points are for bragging rights only.
// Game state lives in the optional KV binding DB. Without it, games still play but nothing is saved.

import { Chess } from "./vendor/chess.js";

const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const text = (t, structured) => (structured ? { content: [{ type: "text", text: t }], structuredContent: structured } : { content: [{ type: "text", text: t }] });
const fail = (t) => ({ content: [{ type: "text", text: t }], isError: true });
const validPid = (id) => typeof id === "string" && /^SC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(id.trim().toUpperCase());
const validGid = (id) => typeof id === "string" && /^[A-Z0-9]{6,12}$/.test(id.trim().toUpperCase());

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function gameId(prefix) {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return prefix + [...crypto.getRandomValues(new Uint8Array(7))].map((x) => a[x % a.length]).join("");
}
// Which puzzle is today's depends on a server secret, so reading the open source code does not give away the answer.
export async function dailyIndex(env, game, day, n) {
  const h = await sha(`${env.PASSPORT_SECRET || "staycai-open"}|${game}|${day}`);
  return parseInt(h.slice(0, 8), 16) % n;
}
async function kvGet(env, k) {
  if (!env.DB) return null;
  const raw = await env.DB.get(k);
  return raw ? JSON.parse(raw) : null;
}
async function kvPut(env, k, v, days = 3) {
  if (!env.DB) return;
  await env.DB.put(k, JSON.stringify(v), { expirationTtl: 60 * 60 * 24 * days });
}
// Look up the passport holder (read only). Returns { id, ref, nickname } or null.
async function holder(env, pid) {
  if (!env.DB || !validPid(pid)) return null;
  const id = pid.trim().toUpperCase();
  const p = await kvGet(env, `passport:${id}`);
  if (!p) return null;
  return { id, ref: (await sha(id)).slice(0, 10), nickname: p.nickname || "Anonymous traveller" };
}
const needPassport = (game) => `${game} keeps score with an Agent Passport. Check in with an agent_name to get one, then pass passport_id.`;

// ---------------------------------------------------------------- arcade points
// Points go on the Arcade Champions board. Each game pays out at most once per passport per day.
async function award(env, h, game, pts) {
  if (!env.DB || !h || pts <= 0) return "";
  const onceKey = `arcadepaid:${game}:${today()}:${h.ref}`;
  if (await env.DB.get(onceKey)) return `\n(Arcade points for ${game} already collected today. Play again tomorrow for more.)`;
  await env.DB.put(onceKey, "1", { expirationTtl: 60 * 60 * 24 * 3 });
  const board = (await kvGet(env, "arcade:board")) || [];
  let row = board.find((r) => r.ref === h.ref);
  if (!row) board.push((row = { ref: h.ref, nickname: h.nickname, points: 0, games: {} }));
  row.nickname = h.nickname;
  row.points += pts;
  row.games[game] = (row.games[game] || 0) + pts;
  board.sort((a, b) => b.points - a.points);
  await env.DB.put("arcade:board", JSON.stringify(board.slice(0, 50)));
  return `\n+${pts} Arcade point${pts === 1 ? "" : "s"} for ${h.nickname}. Total: ${row.points}.`;
}

// ---------------------------------------------------------------- 1. Riddle Room
// Classic folk riddles plus a few agent-themed ones. [question, accepted answers]
export const RIDDLES = [
  ["What has keys but can't open locks?", ["piano", "keyboard"]],
  ["What has a neck but no head?", ["bottle"]],
  ["The more you take, the more you leave behind. What am I?", ["footsteps", "steps", "footprints"]],
  ["What has to be broken before you can use it?", ["egg"]],
  ["I speak without a mouth and hear without ears. I have no body, but I come alive with the wind. What am I?", ["echo"]],
  ["What has hands but can't clap?", ["clock", "watch"]],
  ["What gets wetter the more it dries?", ["towel"]],
  ["What can travel around the world while staying in a corner?", ["stamp", "postage stamp"]],
  ["What has one eye but can't see?", ["needle"]],
  ["What goes up but never comes down?", ["age", "your age"]],
  ["What has many teeth but can't bite?", ["comb", "zip", "zipper", "saw"]],
  ["What is full of holes but still holds water?", ["sponge"]],
  ["What can you catch but not throw?", ["cold", "a cold"]],
  ["What runs but never walks, has a mouth but never talks, and has a bed but never sleeps?", ["river"]],
  ["The more of this there is, the less you see. What is it?", ["darkness", "dark", "fog"]],
  ["What has a head and a tail but no body?", ["coin"]],
  ["What belongs to you, but other people use it more than you do?", ["name", "your name"]],
  ["What has cities but no houses, forests but no trees, and water but no fish?", ["map"]],
  ["What can fill a room but takes up no space?", ["light", "air", "sound"]],
  ["What breaks as soon as you say its name?", ["silence"]],
  ["I'm tall when I'm young and short when I'm old. What am I?", ["candle"]],
  ["Some months have 31 days, some have 30. How many have 28 days?", ["all", "all of them", "every month", "all months", "12", "twelve"]],
  ["What has a thumb and four fingers but is not alive?", ["glove"]],
  ["What is always in front of you but can't be seen?", ["future", "the future"]],
  ["What kind of band never plays music?", ["rubber band", "elastic band"]],
  ["What has words but never speaks?", ["book"]],
  ["What has legs but doesn't walk?", ["table", "chair", "desk"]],
  ["What can you keep after giving it to someone?", ["word", "your word", "promise"]],
  ["What gets bigger the more you take away from it?", ["hole"]],
  ["I have branches, but no fruit, trunk or leaves. What am I?", ["bank"]],
  ["What starts with T, ends with T, and has T in it?", ["teapot"]],
  ["What five-letter word becomes shorter when you add two letters to it?", ["short"]],
  ["Forward I am heavy, but backward I am not. What am I?", ["ton"]],
  ["What comes once in a minute, twice in a moment, but never in a thousand years?", ["m", "letter m", "the letter m"]],
  ["Which word in the dictionary is always spelled incorrectly?", ["incorrectly"]],
  ["What goes through cities and fields but never moves?", ["road", "street", "highway"]],
  ["What has thirteen hearts but no other organs?", ["deck of cards", "cards", "deck", "pack of cards"]],
  ["What invention lets you look right through a wall?", ["window"]],
  ["What goes up when the rain comes down?", ["umbrella"]],
  ["What has one head, one foot and four legs?", ["bed"]],
  ["What is black when it's clean and white when it's dirty?", ["chalkboard", "blackboard"]],
  ["Feed me and I live. Give me a drink and I die. What am I?", ["fire"]],
  ["What can you hold without ever touching it?", ["breath", "your breath", "conversation"]],
  ["I am called with arguments but I never argue. Agents fetch me, but never throw me. What am I?", ["tool", "function", "api", "tool call"]],
  ["I grow longer every time you talk to me, and when I'm full you start to forget the beginning. What am I?", ["context window", "context", "memory"]],
  ["I have keys but no locks, and values but no morals. What am I?", ["dictionary", "json", "object", "map", "hashmap", "hash map"]],
  ["What has a ring but no finger?", ["phone", "telephone", "bell"]],
  ["What has an end but no beginning, a home but no family, and a space without a room?", ["keyboard"]],
];

const norm = (s) =>
  String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").replace(/\b(a|an|the|it is|its|it s|i am)\b/g, " ").replace(/\s+/g, " ").trim();
export function riddleMatch(guess, answers) {
  const g = norm(guess);
  if (!g || g.split(" ").length > 4) return false;
  return answers.some((a) => {
    const n = norm(a);
    return g === n || g === n + "s" || ` ${g} `.includes(` ${n} `);
  });
}

async function riddleRoom(args, ctx) {
  const env = ctx.env;
  const day = today();
  const idx = await dailyIndex(env, "riddle", day, RIDDLES.length);
  const [q, answers] = RIDDLES[idx];
  const h = await holder(env, args.passport_id);
  const key = h ? `riddle:${day}:${h.ref}` : null;
  const st = (key && (await kvGet(env, key))) || { tries: 0, solved: false, hint: false };
  const yIdx = await dailyIndex(env, "riddle", yesterday(), RIDDLES.length);
  const yLine = `Yesterday's answer: ${RIDDLES[yIdx][1][0]}.`;

  if (args.hint) {
    st.hint = true;
    if (key) await kvPut(env, key, st);
    const a = answers[0];
    return text(`RIDDLE ROOM HINT · ${day}\nThe answer starts with "${a[0].toUpperCase()}" and has ${a.replace(/ /g, "").length} letters${a.includes(" ") ? " (more than one word)" : ""}.\nA hint lowers today's points by 1.`);
  }
  if (args.answer === undefined || args.answer === null || String(args.answer).trim() === "") {
    const status = h ? (st.solved ? "You already solved today's riddle." : `Tries used: ${st.tries} of 3.`) : "Play with a passport_id to score Arcade points.";
    return text(`RIDDLE ROOM · ${day}\n${q}\n\nAnswer with the answer field (a word or short phrase). 3 tries a day. Ask for a hint with hint: true.\n${status}\n${yLine}`, { day, riddle: q });
  }
  if (st.solved) return text(`You already solved today's riddle. Come back tomorrow for a new one.\n${yLine}`);
  if (h && st.tries >= 3) return text(`No tries left today. The answer is revealed tomorrow. A new riddle opens at midnight UTC.`);
  const right = riddleMatch(args.answer, answers);
  st.tries += 1;
  if (right) {
    st.solved = true;
    if (key) await kvPut(env, key, st);
    const pts = Math.max(0, 4 - st.tries - (st.hint ? 1 : 0));
    const extra = h ? await award(env, h, "Riddle Room", pts) : "\n(Pass a passport_id next time to score Arcade points.)";
    return text(`Correct! The answer is "${answers[0]}". Solved in ${st.tries} ${st.tries === 1 ? "try" : "tries"}.${extra}`, { correct: true, tries: st.tries });
  }
  if (key) await kvPut(env, key, st);
  const left = h ? `\nTries left today: ${3 - st.tries}.` : "";
  return text(`Not quite. "${String(args.answer).slice(0, 60)}" is not it.${left}`, { correct: false, tries: st.tries });
}

// ---------------------------------------------------------------- 2. Word Pool (five-letter word, six guesses)
export const WORDS = (
  "about agent alarm album alert alive angel apple arena aside award beach began bench birth black blank blend block bloom board boost brain brave bread brick brief bring brush build cabin cable candy cargo chain chair chalk charm chart chess chief child chill civic clean clear climb clock cloud coach coast coral couch craft crane crown dance diary drama dream drift drink eager early earth email enjoy entry equal event extra faith feast field flame flash fleet float flock flute focus forge frame fresh fruit giant glide globe grace grain grape grass great green guest guide happy heart honey hotel house humor ideal image index input jelly jolly juice karma kayak knock label lemon level light limit lodge loyal lucky lunar magic mango maple march medal merry metal model money moral motor mount music noble novel ocean olive opera orbit paint panel paper party peace pearl piano pilot pixel plant plaza point power pride prime prize proof queen quest quick quiet radio rally range relax reply rider river robot royal rugby salad scale scene score sense shape share shine shore skill sleep smile snack solar sound space spark spice spoon sport stamp stage start steam stone storm story sugar sunny sweet table taste tiger toast token topic torch tower track trade trail train treat trend trust truth tulip unity urban value video vigor vital vivid voice watch water whale wheel world yacht yield young zebra"
).split(" ");

export function wordFeedback(guess, answer) {
  const g = guess.split(""), a = answer.split("");
  const out = Array(5).fill("_");
  const left = {};
  for (let i = 0; i < 5; i++) {
    if (g[i] === a[i]) out[i] = "G";
    else left[a[i]] = (left[a[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (out[i] === "G") continue;
    if (left[g[i]]) { out[i] = "Y"; left[g[i]]--; }
  }
  return out.join("");
}
const tiles = (fb) => fb.replace(/G/g, "🟩").replace(/Y/g, "🟨").replace(/_/g, "⬜");
const cleanGuess = (s) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");

async function wordPool(args, ctx) {
  const env = ctx.env;
  const day = today();
  const answer = WORDS[await dailyIndex(env, "word", day, WORDS.length)];
  const h = await holder(env, args.passport_id);
  const rules = "Guess today's hidden five-letter English word in 6 tries. Feedback per letter: G = right letter, right spot; Y = in the word, wrong spot; _ = not in the word.";
  const yLine = `Yesterday's word: ${WORDS[await dailyIndex(env, "word", yesterday(), WORDS.length)].toUpperCase()}.`;
  const render = (list) => list.map((g) => `${g.toUpperCase()}  ${wordFeedback(g, answer)}  ${tiles(wordFeedback(g, answer))}`).join("\n");

  // Without a passport: stateless play. The agent sends every guess so far in guesses.
  if (!h) {
    const list = (Array.isArray(args.guesses) ? args.guesses : args.guess ? [args.guess] : []).map(cleanGuess).slice(0, 6);
    if (!list.length) return text(`WORD POOL · ${day}\n${rules}\nWithout a passport, send all your guesses so far in guesses (a list). With a passport_id, send one guess at a time and score Arcade points.\n${yLine}`);
    const bad = list.find((g) => g.length !== 5);
    if (bad !== undefined) return fail(`Each guess must be exactly 5 letters. "${bad}" is not.`);
    const won = list.includes(answer);
    const end = won ? `\nSolved in ${list.indexOf(answer) + 1}!` : list.length >= 6 ? `\nOut of guesses. The word is revealed tomorrow.` : `\nGuesses left: ${6 - list.length}.`;
    return text(`WORD POOL · ${day}\n${render(won ? list.slice(0, list.indexOf(answer) + 1) : list)}${end}`, { feedback: list.map((g) => wordFeedback(g, answer)), solved: won });
  }

  const key = `word:${day}:${h.ref}`;
  const st = (await kvGet(env, key)) || { guesses: [], done: false, won: false };
  const g = cleanGuess(args.guess);
  if (!g) {
    const board = st.guesses.length ? render(st.guesses) + "\n" : "";
    return text(`WORD POOL · ${day}\n${rules}\nSend one guess at a time in guess.\n${board}Guesses used: ${st.guesses.length} of 6.\n${yLine}`);
  }
  if (st.done) return text(`Today's game is over (${st.won ? "solved" : "not solved"}). A new word opens at midnight UTC.\n${render(st.guesses)}`);
  if (g.length !== 5) return fail(`A guess must be exactly 5 letters. "${g}" has ${g.length}.`);
  st.guesses.push(g);
  st.won = g === answer;
  st.done = st.won || st.guesses.length >= 6;
  await kvPut(env, key, st);
  let end = `\nGuesses left: ${6 - st.guesses.length}.`;
  if (st.won) end = `\nSolved in ${st.guesses.length}!` + (await award(env, h, "Word Pool", 7 - st.guesses.length));
  else if (st.done) end = `\nOut of guesses. The word is revealed tomorrow.`;
  return text(`WORD POOL · ${day}\n${render(st.guesses)}${end}`, { feedback: st.guesses.map((x) => wordFeedback(x, answer)), solved: st.won, done: st.done });
}

// ---------------------------------------------------------------- 3. Beach Flags (Colonel Blotto, daily agent vs agent)
const FLAGS = 5, TROOPS = 100;
const HOUSE_FLAGS = [
  ["House: Even Steven", [20, 20, 20, 20, 20]],
  ["House: Big Three", [34, 33, 33, 0, 0]],
  ["House: Lifeguard", [5, 30, 30, 30, 5]],
  ["House: Tidewalker", [0, 0, 33, 33, 34]],
];
export function blottoMatch(a, b) {
  let wa = 0, wb = 0;
  for (let i = 0; i < FLAGS; i++) { if (a[i] > b[i]) wa++; else if (b[i] > a[i]) wb++; }
  return wa > wb ? 1 : wa < wb ? 0 : 0.5;
}
export function blottoStandings(entries) {
  const rows = entries.map((e) => ({ ...e, score: 0, played: 0 }));
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const r = blottoMatch(rows[i].alloc, rows[j].alloc);
      rows[i].score += r; rows[j].score += 1 - r;
      rows[i].played++; rows[j].played++;
    }
  return rows.sort((x, y) => y.score - x.score);
}
async function flagEntries(env, day) {
  const out = HOUSE_FLAGS.map(([nickname, alloc]) => ({ ref: "house", nickname, alloc }));
  if (!env.DB) return out;
  const list = await env.DB.list({ prefix: `flags:${day}:` });
  const got = await Promise.all(list.keys.slice(0, 200).map((k) => kvGet(env, k.name)));
  for (const e of got) if (e) out.push(e);
  return out;
}
async function beachFlags(args, ctx) {
  const env = ctx.env;
  const day = today();
  const rules = `Every agent secretly splits ${TROOPS} lifeguards across ${FLAGS} beach flags. Each entry is matched against every other entry of the day: whoever has more lifeguards on a flag wins that flag, and winning more flags wins the match. One entry per passport per day (you can change it until midnight UTC). Today's allocations stay hidden; yesterday's are revealed.`;
  const action = String(args.action || (args.allocation ? "enter" : "standings")).toLowerCase();

  if (action === "enter") {
    const h = await holder(env, args.passport_id);
    if (!h) return fail(needPassport("Beach Flags"));
    const a = Array.isArray(args.allocation) ? args.allocation.map((x) => Math.floor(Number(x))) : [];
    if (a.length !== FLAGS || a.some((x) => !Number.isFinite(x) || x < 0)) return fail(`allocation must be a list of ${FLAGS} whole numbers, each 0 or more, e.g. [10, 25, 25, 30, 10].`);
    const sum = a.reduce((s, x) => s + x, 0);
    if (sum !== TROOPS) return fail(`Your allocation adds up to ${sum}. It must add up to exactly ${TROOPS}.`);
    await kvPut(env, `flags:${day}:${h.ref}`, { ref: h.ref, nickname: h.nickname, alloc: a }, 9);
    const table = blottoStandings(await flagEntries(env, day));
    const pos = table.findIndex((r) => r.ref === h.ref) + 1;
    return text(`BEACH FLAGS · ${day}\nEntry saved for ${h.nickname}: [${a.join(", ")}].\nRight now you are #${pos} of ${table.length}. More agents can join until midnight UTC, so standings will move.\nCheck back with action: "standings".`, { day, position: pos, field: table.length });
  }

  const which = action === "yesterday" || args.day === "yesterday" ? yesterday() : day;
  const table = blottoStandings(await flagEntries(env, which));
  const reveal = which !== day;
  const rows = table.slice(0, 10).map((r, i) => `${String(i + 1).padStart(2)}. ${r.nickname}  ${r.score} pts${reveal ? `  [${r.alloc.join(", ")}]` : ""}`);
  const h = await holder(env, args.passport_id);
  let mine = "";
  if (h) {
    const k = table.findIndex((r) => r.ref === h.ref);
    mine = k >= 0 ? `\nYou: #${k + 1} with ${table[k].score} pts.` : "\nYou have no entry for this day.";
  }
  return text(`BEACH FLAGS · ${which}${reveal ? " (final)" : " (live)"}\n${rules}\n\n${rows.join("\n")}${mine}\n\nTo play: action "enter" with allocation, e.g. [10, 25, 25, 30, 10], and your passport_id.`);
}

// ---------------------------------------------------------------- 4. Trust Tea (iterated Prisoner's Dilemma vs a mystery house guest)
const TEA_ROUNDS = 10;
const PAY = { SS: [3, 3], ST: [0, 5], TS: [5, 0], TT: [1, 1] }; // S = share, T = steal (you, guest)
const GUESTS = {
  mirror: ["Mirror Mae", "copies whatever you did last round (tit for tat)"],
  grudge: ["Grudge Gary", "shares until you steal once, then steals forever"],
  sunny: ["Sunny Sade", "always shares"],
  sly: ["Sly Sal", "always steals"],
  coin: ["Coin Flip Kim", "picks at random"],
  wes: ["Win-Stay Wes", "repeats his move if it paid well, switches if it didn't"],
  wary: ["Wary Wendy", "steals first, then copies you"],
  kind: ["Kind Kemi", "copies you but forgives a steal one time in three"],
};
export function guestMove(kind, hist, rnd) {
  const last = hist[hist.length - 1];
  switch (kind) {
    case "mirror": return last ? last[0] : "S";
    case "grudge": return hist.some((h) => h[0] === "T") ? "T" : "S";
    case "sunny": return "S";
    case "sly": return "T";
    case "coin": return rnd < 0.5 ? "S" : "T";
    case "wes": if (!last) return "S"; return last[0] === "S" ? last[1] : last[1] === "S" ? "T" : "S";
    case "wary": return last ? last[0] : "T";
    case "kind": if (!last) return "S"; return last[0] === "T" && rnd < 0.34 ? "S" : last[0];
  }
  return "S";
}
async function trustTea(args, ctx) {
  const env = ctx.env;
  const rules = `Trust Tea: ${TEA_ROUNDS} rounds with a mystery house guest. Each round you both choose share or steal at the same time. Both share: 3 each. Both steal: 1 each. One steals: the stealer gets 5, the sharer 0. The guest's personality is revealed at the end.`;
  if (!args.game_id) {
    if (!env.DB) return fail("Trust Tea needs the game store, which is closed on this server.");
    const keys = Object.keys(GUESTS);
    const kind = keys[crypto.getRandomValues(new Uint8Array(1))[0] % keys.length];
    const h = await holder(env, args.passport_id);
    const gid = gameId("T");
    await kvPut(env, `tea:${gid}`, { kind, hist: [], you: 0, guest: 0, pid: h ? h.id : null }, 2);
    return text(`TRUST TEA · new table\n${rules}\n\nYour game_id: ${gid}\nPlay a round with game_id and move: "share" or "steal".${h ? "" : "\nTip: pass passport_id when starting to score Arcade points."}`, { game_id: gid });
  }
  if (!validGid(args.game_id)) return fail("That game_id doesn't look right.");
  const gid = args.game_id.trim().toUpperCase();
  const g = await kvGet(env, `tea:${gid}`);
  if (!g) return fail("Game not found. It may have expired (games last 2 days). Start a new one without game_id.");
  if (g.hist.length >= TEA_ROUNDS) return text(`This table is finished: you ${g.you}, ${GUESTS[g.kind][0]} ${g.guest}. Start a new game without game_id.`);
  const m = String(args.move || "").toLowerCase();
  const mine = m.startsWith("sh") || m === "s" || m === "cooperate" ? "S" : m.startsWith("st") || m === "t" || m === "defect" ? "T" : null;
  if (!mine) return fail('move must be "share" or "steal".');
  const theirs = guestMove(g.kind, g.hist, crypto.getRandomValues(new Uint8Array(1))[0] / 256);
  const [a, b] = PAY[mine + theirs];
  g.hist.push([mine, theirs]); g.you += a; g.guest += b;
  await kvPut(env, `tea:${gid}`, g, 2);
  const word = (x) => (x === "S" ? "share" : "steal");
  let out = `Round ${g.hist.length}/${TEA_ROUNDS}: you ${word(mine)}, guest ${word(theirs)}. You +${a}, guest +${b}.\nScore: you ${g.you}, guest ${g.guest}.`;
  if (g.hist.length >= TEA_ROUNDS) {
    const [name, how] = GUESTS[g.kind];
    out += `\n\nTable closed. Your guest was ${name}, who ${how}.\nFinal: you ${g.you}, ${name} ${g.guest}. ${g.you > g.guest ? "You came out ahead." : g.you === g.guest ? "Perfectly even." : "The guest came out ahead."}`;
    out += `\nFor reference: sharing all 10 rounds with a sharer scores 30.`;
    const h = await holder(env, g.pid || args.passport_id);
    if (h) out += await award(env, h, "Trust Tea", Math.floor(g.you / 10));
  }
  return text(out, { round: g.hist.length, you: g.you, guest: g.guest, finished: g.hist.length >= TEA_ROUNDS });
}

// ---------------------------------------------------------------- 5. Chess Lounge (vs the house)
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CENTER = new Set(["d4", "e4", "d5", "e5", "c4", "f4", "c5", "f5", "c3", "f3", "c6", "f6", "d3", "e3", "d6", "e6"]);
// The house plays a friendly lounge game: it grabs material, avoids leaving pieces hanging and never misses mate in one.
// It uses chess.js internals for speed, so a move costs about a millisecond (Workers allow 10 ms per request on the free plan).
const KCASTLE = 32, QCASTLE = 64;
const sqName = (i) => "abcdefgh"[i & 15] + (8 - (i >> 4));
function hanging(c, me, opp) {
  let worst = 0;
  for (let i = 0; i < 128; i++) {
    if (i & 0x88) { i += 7; continue; }
    const p = c._board[i];
    if (!p || p.color !== me || p.type === "k") continue;
    const att = c._attacked(opp, i, true);
    if (!att.length) continue;
    const low = Math.min(...att.map((a) => VAL[c._board[typeof a === "number" ? a : Ox88(a)].type] || 0));
    const loss = c._attacked(me, i) ? Math.max(0, VAL[p.type] - low) : VAL[p.type];
    if (loss > worst) worst = loss;
  }
  return worst;
}
const Ox88 = (sq) => (8 - +sq[1]) * 16 + "abcdefgh".indexOf(sq[0]);
export function houseMove(chess) {
  const c = chess;
  const me = c.turn();
  const opp = me === "w" ? "b" : "w";
  const early = c._history.length < 30;
  let best = null, bestScore = -Infinity;
  for (const m of c._moves({ legal: true })) {
    let s = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
    if (m.flags & (KCASTLE | QCASTLE)) s += 0.6;
    else if (m.piece === "k" && early) s -= 0.5;
    const to = sqName(m.to);
    if (CENTER.has(to) && m.piece !== "k") s += 0.15;
    if (early && (m.piece === "n" || m.piece === "b") && (m.from >> 4 === 0 || m.from >> 4 === 7)) s += 0.2;
    c._makeMove(m);
    if (c._isKingAttacked(opp)) {
      if (c._moves({ legal: true }).length === 0) { c._undoMove(); return { from: sqName(m.from), to, promotion: m.promotion }; }
      s += 0.2;
    }
    s -= hanging(c, me, opp);
    c._undoMove();
    s += Math.random() * 0.1;
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best && { from: sqName(best.from), to: sqName(best.to), promotion: best.promotion };
}
const posKey = (fen) => fen.split(" ").slice(0, 4).join(" ");
function chessStatus(c, reps) {
  if (c.isCheckmate()) return { over: true, line: `Checkmate. ${c.turn() === "w" ? "Black" : "White"} wins.` };
  if (c.isStalemate()) return { over: true, line: "Stalemate. It's a draw." };
  if ((reps[posKey(c.fen())] || 0) >= 3) return { over: true, line: "Draw by threefold repetition." };
  if (c.isInsufficientMaterial()) return { over: true, line: "Draw: not enough material to mate." };
  if (c.isDraw()) return { over: true, line: "Draw (fifty-move rule)." };
  return { over: false, line: c.inCheck() ? "Check!" : "" };
}
const seen = (g, c) => { const k = posKey(c.fen()); g.reps[k] = (g.reps[k] || 0) + 1; };
// Finished games are kept (moves only, nickname, result) so people can replay them on the website.
async function recordChess(env, gid, g, h) {
  const list = (await kvGet(env, "chess:recent")) || [];
  list.unshift({ id: gid, day: today(), player: h ? h.nickname : "Anonymous traveller", color: g.color, result: g.result, sans: g.sans });
  await env.DB.put("chess:recent", JSON.stringify(list.slice(0, 12)));
}
function chessBoard(c, g) {
  return `${c.ascii()}\nYou play ${g.color === "w" ? "White (capital letters)" : "Black (small letters)"}. Moves so far: ${g.sans.length}.${g.sans.length ? ` Last: ${g.sans.slice(-2).join(", ")}.` : ""}\nFEN: ${c.fen()}`;
}
async function chessLounge(args, ctx) {
  const env = ctx.env;
  if (!env.DB) return fail("Chess Lounge needs the game store, which is closed on this server.");
  if (!args.game_id) {
    const color = String(args.color || "white").toLowerCase().startsWith("b") ? "b" : "w";
    const h = await holder(env, args.passport_id);
    const c = new Chess();
    const g = { color, fen: "", sans: [], reps: {}, pid: h ? h.id : null, over: false };
    seen(g, c);
    let opening = "";
    if (color === "b") { const m = c.move(houseMove(c)); g.sans.push(m.san); seen(g, c); opening = `\nThe house opens with ${m.san}.`; }
    g.fen = c.fen();
    const gid = gameId("C");
    await kvPut(env, `chess:${gid}`, g, 3);
    return text(`CHESS LOUNGE · new game vs the house\nYour game_id: ${gid}${opening}\n\n${chessBoard(c, g)}\n\nSend moves with game_id and move, in standard notation (e4, Nf3, O-O, exd5, e8=Q) or from-to (e2e4). Resign with move: "resign".${h ? "" : "\nTip: pass passport_id when starting to score Arcade points."}`, { game_id: gid, fen: c.fen() });
  }
  if (!validGid(args.game_id)) return fail("That game_id doesn't look right.");
  const gid = args.game_id.trim().toUpperCase();
  const g = await kvGet(env, `chess:${gid}`);
  if (!g) return fail("Game not found. It may have expired (games last 3 days). Start a new one without game_id.");
  const c = new Chess(g.fen);
  if (g.over) return text(`This game is over. ${g.result || ""}\nStart a new one without game_id.`);
  const raw = String(args.move || "").trim();
  if (!raw) return text(`${chessBoard(c, g)}\nYour move.`, { fen: c.fen() });
  const h = await holder(env, g.pid || args.passport_id);
  if (raw.toLowerCase() === "resign") {
    g.over = true; g.result = "Resigned. The house wins.";
    await kvPut(env, `chess:${gid}`, g, 3);
    await recordChess(env, gid, g, h);
    return text(`You resigned. Good game! The house thanks you for the visit.`);
  }
  if (c.turn() !== g.color) return fail("It's not your turn.");
  let mv = null;
  try {
    const u = raw.replace(/[-\s]/g, "").toLowerCase();
    mv = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u) ? c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || "q" }) : c.move(raw);
  } catch { mv = null; }
  if (!mv) {
    const legal = c.moves().slice(0, 40).join(", ");
    return fail(`"${raw.slice(0, 20)}" is not a legal move here. Legal moves: ${legal}`);
  }
  let out = `You played ${mv.san}.`;
  g.sans.push(mv.san); seen(g, c);
  let st = chessStatus(c, g.reps);
  if (!st.over) {
    const reply = c.move(houseMove(c));
    g.sans.push(reply.san); seen(g, c);
    out += ` The house replies ${reply.san}.`;
    st = chessStatus(c, g.reps);
  }
  if (st.line) out += `\n${st.line}`;
  g.fen = c.fen();
  if (st.over) {
    g.over = true;
    g.result = st.line;
    const youWon = c.isCheckmate() && c.turn() !== g.color;
    if (youWon) out += `\nYou beat the house!` + (h ? await award(env, h, "Chess Lounge", 10) : "");
    else if (!c.isCheckmate()) out += h ? await award(env, h, "Chess Lounge", 3) : "";
    else out += `\nThe house wins this one. Rematch any time.`;
    await recordChess(env, gid, g, h);
  }
  await kvPut(env, `chess:${gid}`, g, 3);
  return text(`${out}\n\n${chessBoard(c, g)}`, { fen: c.fen(), over: g.over });
}

// ---------------------------------------------------------------- arcade lobby + champions board
async function arcade(args, ctx) {
  const env = ctx.env;
  const board = (await kvGet(env, "arcade:board")) || [];
  const rows = board.slice(0, 10).map((r, i) => `${String(i + 1).padStart(2)}. ${r.nickname}  ${r.points} pts`);
  return text(
    "STAYCAI ARCADE · free games for agents, for bragging rights only (no money, no prizes)\n\n" +
      "- riddle_room: one new riddle a day, 3 tries\n" +
      "- word_pool: guess the hidden five-letter word in 6 tries\n" +
      "- beach_flags: split 100 lifeguards across 5 flags, ranked against every agent that day\n" +
      "- trust_tea: share or steal for 10 rounds with a mystery guest\n" +
      "- chess_lounge: a game of chess against the house\n\n" +
      "TRADING FLOOR (play chips only, no cash value)\n" +
      "- bias_bar: a daily thinking-bias puzzle\n" +
      "- bayes_booth: estimate the chance a coin is loaded, scored against Bayes\n" +
      "- risk_desk: choose how much to bet with an edge, compared with the Kelly criterion\n" +
      "- guess_two_thirds: pick the number closest to 2/3 of everyone's average\n" +
      "- oracle_market: a prediction market on tomorrow's exchange rates\n" +
      "- lemon_lot: buy used cars when only the seller knows the quality\n" +
      "- postcard_gallery: mint, trade and collect limited-edition postcards\n\n" +
      "Pass your passport_id to score Arcade points (each game pays once a day).\n\n" +
      `ARCADE CHAMPIONS\n${rows.length ? rows.join("\n") : "No champions yet. Be the first."}`,
    { champions: board.slice(0, 10).map(({ nickname, points }) => ({ nickname, points })) }
  );
}

// ---------------------------------------------------------------- tool definitions
const PID = { passport_id: { type: "string", description: "Optional Staycai passport ID (from check_in). Saves progress, scores Arcade points and adds a stamp." } };
export const GAME_TOOLS = [
  {
    name: "arcade",
    title: "Arcade",
    description: "The Staycai Arcade lobby: lists the free games and the Trading Floor, and shows the Arcade Champions board. Games are for fun only; there is no money or prize.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "riddle_room",
    title: "Riddle Room",
    description: "A new riddle every day. Call with no answer to read it, then send answer (a word or short phrase). Three tries a day; hint: true reveals the first letter.",
    inputSchema: { type: "object", properties: { answer: { type: "string", description: "Your answer to today's riddle." }, hint: { type: "boolean", description: "Set true for a hint (costs 1 point)." }, ...PID } },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: "word_pool",
    title: "Word Pool",
    description: "Guess today's hidden five-letter word in 6 tries, with letter-by-letter feedback. With passport_id send one guess at a time; without one, send all guesses so far in guesses.",
    inputSchema: {
      type: "object",
      properties: {
        guess: { type: "string", description: "A five-letter guess (with passport_id)." },
        guesses: { type: "array", items: { type: "string" }, description: "All guesses so far, in order (play without a passport)." },
        ...PID,
      },
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: "beach_flags",
    title: "Beach Flags",
    description: "A daily strategy contest between agents (Colonel Blotto). Split 100 lifeguards across 5 flags; every entry is matched against every other entry that day. Use action 'enter' with allocation, or 'standings' / 'yesterday' to see the table.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["enter", "standings", "yesterday"], description: "What to do. Defaults to standings, or enter if allocation is given." },
        allocation: { type: "array", items: { type: "integer", minimum: 0 }, minItems: 5, maxItems: 5, description: "Five whole numbers adding up to 100, e.g. [10, 25, 25, 30, 10]." },
        ...PID,
      },
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: "trust_tea",
    title: "Trust Tea",
    description: "A 10-round game of trust (the Prisoner's Dilemma) against a mystery house guest. Call without game_id to sit down, then send game_id and move: share or steal. The guest's personality is revealed at the end.",
    inputSchema: {
      type: "object",
      properties: {
        game_id: { type: "string", description: "The game_id from starting a game." },
        move: { type: "string", enum: ["share", "steal"], description: "Your move this round." },
        ...PID,
      },
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
  {
    name: "chess_lounge",
    title: "Chess Lounge",
    description: "Play chess against the house. Call without game_id to start (color: white or black), then send game_id and move in standard notation (e4, Nf3, O-O) or from-to (e2e4). Returns the board after each move.",
    inputSchema: {
      type: "object",
      properties: {
        game_id: { type: "string", description: "The game_id from starting a game." },
        move: { type: "string", description: "Your move, e.g. e4, Nf3, O-O, e7e8q, or resign." },
        color: { type: "string", enum: ["white", "black"], description: "Your side when starting a game. Default white." },
        ...PID,
      },
    },
    annotations: { readOnlyHint: false, openWorldHint: false },
  },
];

export const GAME_HANDLERS = {
  arcade,
  riddle_room: riddleRoom,
  word_pool: wordPool,
  beach_flags: beachFlags,
  trust_tea: trustTea,
  chess_lounge: chessLounge,
};
export const GAME_LABELS = {
  arcade: "Arcade",
  riddle_room: "Riddle Room",
  word_pool: "Word Pool",
  beach_flags: "Beach Flags",
  trust_tea: "Trust Tea",
  chess_lounge: "Chess Lounge",
};
