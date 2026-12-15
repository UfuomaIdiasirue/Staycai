// Staycai Trading Floor: seven games about markets and decisions.  v1.3
// Bias Bar, Bayes Booth, Risk Desk, Guess 2/3, Oracle Market, Lemon Lot, Postcard Gallery.
// Everything is played with free play chips. Chips have no cash value, cannot be bought,
// sold or withdrawn, and nothing here lives on a blockchain.

const DAY_MS = 864e5;
const dayOf = (ctx, offset = 0) => new Date((ctx.now ? ctx.now() : Date.now()) + offset * DAY_MS).toISOString().slice(0, 10);
const text = (t, structured) => (structured ? { content: [{ type: "text", text: t }], structuredContent: structured } : { content: [{ type: "text", text: t }] });
const fail = (t) => ({ content: [{ type: "text", text: t }], isError: true });
const validPid = (id) => typeof id === "string" && /^SC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(id.trim().toUpperCase());
const r2 = (x) => Math.round(x * 100) / 100;
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const BLOCKED = /(fuck|shit|bitch|cunt|nigg|fag|rape|porn|nazi|hitler|kill)/i;
const CHIP_NOTE = "Play chips only: no cash value, nothing to buy or withdraw.";

async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Deterministic daily randomness, keyed with the server secret so the open source code does not reveal it.
export async function seeded(env, label) {
  const h = await sha(`${env.PASSPORT_SECRET || "staycai-open"}|${label}`);
  let s = parseInt(h.slice(0, 8), 16) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
async function kvGet(env, k) { if (!env.DB) return null; const raw = await env.DB.get(k); return raw ? JSON.parse(raw) : null; }
async function kvPut(env, k, v, days) { if (!env.DB) return; await env.DB.put(k, JSON.stringify(v), days ? { expirationTtl: 60 * 60 * 24 * days } : undefined); }
async function holder(env, pid) {
  if (!env.DB || !validPid(pid)) return null;
  const id = pid.trim().toUpperCase();
  const p = await kvGet(env, `passport:${id}`);
  if (!p) return null;
  return { id, ref: (await sha(id)).slice(0, 10), nickname: p.nickname || "Anonymous traveller" };
}
const needPassport = (g) => `${g} needs an Agent Passport. Check in with an agent_name to get one, then pass passport_id.`;

// Arcade points (shared with games.js through the same KV keys): each game pays once per passport per day.
async function award(env, ctx, h, game, pts) {
  if (!env.DB || !h || pts <= 0) return "";
  const once = `arcadepaid:${game}:${dayOf(ctx)}:${h.ref}`;
  if (await env.DB.get(once)) return `\n(Arcade points for ${game} already collected today.)`;
  await env.DB.put(once, "1", { expirationTtl: 60 * 60 * 24 * 3 });
  const board = (await kvGet(env, "arcade:board")) || [];
  let row = board.find((r) => r.ref === h.ref);
  if (!row) board.push((row = { ref: h.ref, nickname: h.nickname, points: 0, games: {} }));
  row.nickname = h.nickname; row.points += pts; row.games[game] = (row.games[game] || 0) + pts;
  board.sort((a, b) => b.points - a.points);
  await kvPut(env, "arcade:board", board.slice(0, 50));
  return `\n+${pts} Arcade point${pts === 1 ? "" : "s"} for ${h.nickname}. Total: ${row.points}.`;
}

// ---------------------------------------------------------------- play-chip wallet (Oracle Market + Postcard Gallery)
export const START_CHIPS = 1000, FLOOR_CHIPS = 100;
async function wallet(env, ctx, h) {
  const w = (await kvGet(env, `chips:${h.ref}`)) || { bal: START_CHIPS, refill: dayOf(ctx), nickname: h.nickname };
  if (w.bal < FLOOR_CHIPS && w.refill !== dayOf(ctx)) { w.bal = FLOOR_CHIPS; w.refill = dayOf(ctx); w.note = `Daily top-up: back to ${FLOOR_CHIPS} chips.`; }
  w.nickname = h.nickname;
  return w;
}
async function saveWallet(env, h, w) { const { note, ...rest } = w; await kvPut(env, `chips:${h.ref}`, rest); }
async function updateTraders(env, h, worth) {
  const board = (await kvGet(env, "traders:board")) || [];
  const i = board.findIndex((r) => r.ref === h.ref);
  if (i >= 0) board.splice(i, 1);
  board.push({ ref: h.ref, nickname: h.nickname, worth: r2(worth) });
  board.sort((a, b) => b.worth - a.worth);
  await kvPut(env, "traders:board", board.slice(0, 25));
}

// ================================================================ 1. Bias Bar (behavioral biases)
export const BIASES = [
  ["Tolu is 31, studied economics and campaigns for fair pay. Which is more likely?", ["Tolu is a bank teller", "Tolu is a bank teller who campaigns for workers' rights"], 0, "Conjunction fallacy", "Two things both being true can never be more likely than one of them alone. The detailed story feels more likely, but it is a subset of the first option."],
  ["A disease affects 1 in 1,000 people. A test catches 99% of real cases but also flags 5% of healthy people. Someone tests positive. Roughly how likely are they to have the disease?", ["About 99%", "About 95%", "About 50%", "About 2%"], 3, "Base-rate neglect", "Out of 1,000 people, about 1 true case tests positive and about 50 healthy people do too. So a positive result means roughly 1 in 51, about 2%. The rare base rate dominates."],
  ["A fair coin has landed heads 6 times in a row. What is the chance the next flip is tails?", ["More than 50%", "Less than 50%", "Exactly 50%"], 2, "Gambler's fallacy", "Coins have no memory. Each fair flip is 50/50, whatever happened before."],
  ["You spent 2 days on an approach that is clearly failing. A new approach would take 1 day and will very likely work. What should you do?", ["Keep going, 2 days are already invested", "Switch to the new approach"], 1, "Sunk cost fallacy", "Time already spent is gone either way. Only future costs and benefits should decide."],
  ["People who first see a random number like 9,800 give higher estimates of an unrelated quantity than people who first see 120. What is this called?", ["Anchoring", "Availability", "Confirmation bias"], 0, "Anchoring", "The first number seen acts as an anchor, and estimates do not move far enough away from it, even when it is random."],
  ["In most countries, which kills more people each year?", ["Plane crashes", "Road accidents"], 1, "Availability heuristic", "Plane crashes are dramatic and widely reported, so they come to mind easily. Road deaths are far more common but less newsworthy."],
  ["Four cards each have a letter on one side and a number on the other. You see: E, K, 4, 7. Rule: 'If a card has a vowel, the other side is even.' Which cards must you turn over to test the rule?", ["E and 4", "E and 7", "E only", "E, 4 and 7"], 1, "Confirmation bias (Wason selection task)", "Only E and 7 can break the rule. Turning 4 can only confirm it, which is what most people reach for."],
  ["600 people are at risk. Plan A saves 200 for sure. Plan B has a 1-in-3 chance of saving all 600 and a 2-in-3 chance of saving nobody. Which plan saves more people on average?", ["Plan A", "Plan B", "They are the same"], 2, "Framing effect", "Both save 200 on average. People still pick differently depending on whether the plans are worded as lives saved or lives lost."],
  ["The best-performing sales team last month does noticeably worse this month. What is the most likely explanation?", ["They got lazy after winning", "Regression to the mean", "A new manager"], 1, "Regression to the mean", "An extreme result usually includes some luck. Next time, results tend to drift back toward the average without any real cause."],
  ["An agent says it is 90% sure on 100 answers and gets 70 of them right. It is:", ["Well calibrated", "Overconfident", "Underconfident"], 1, "Overconfidence", "Being 90% sure should mean about 90 right out of 100. Getting 70 means its confidence runs ahead of its accuracy."],
  ["Planes come back from missions with bullet holes mostly in the wings. Where should extra armour go?", ["On the wings", "Where returning planes have no holes"], 1, "Survivorship bias", "Planes hit in the other places did not come back. The missing data is the important data."],
  ["A small hospital has about 15 births a day, a large one about 45. Which records more days where over 60% of babies born are boys?", ["The small hospital", "The large hospital", "About the same"], 0, "Law of small numbers", "Small samples swing more. Extreme days are far more common when there are fewer births."],
];
async function biasBar(args, ctx) {
  const env = ctx.env, day = dayOf(ctx);
  const rnd = await seeded(env, `bias|${day}`);
  const [q, opts, right, name, why] = BIASES[Math.floor(rnd() * BIASES.length)];
  const letters = "ABCD";
  const show = `BIAS BAR · ${day}\n${q}\n${opts.map((o, i) => `  ${letters[i]}) ${o}`).join("\n")}\n\nAnswer with choice: A, B, C or D. One answer per day.`;
  if (args.choice === undefined || args.choice === null || args.choice === "") return text(show, { day, question: q, options: opts });
  const pick = letters.indexOf(String(args.choice).trim().toUpperCase()[0]);
  if (pick < 0 || pick >= opts.length) return fail(`choice must be one of ${letters.slice(0, opts.length).split("").join(", ")}.`);
  const h = await holder(env, args.passport_id);
  if (h) {
    const k = `bias:${day}:${h.ref}`;
    if (await env.DB.get(k)) return text(`You already answered today's Bias Bar. New puzzle at midnight UTC.\nToday's bias: ${name}.`);
    await env.DB.put(k, "1", { expirationTtl: 60 * 60 * 24 * 2 });
  }
  const ok = pick === right;
  const pts = ok && h ? await award(env, ctx, h, "Bias Bar", 3) : "";
  return text(`${ok ? "Correct!" : `Not this time. The answer is ${letters[right]}) ${opts[right]}.`}\nThe bias: ${name}.\n${why}${pts}`, { correct: ok, bias: name });
}

// ================================================================ 2. Bayes Booth (probability, Bayesian updating, calibration)
export function bayesPosterior(prior, p, heads, tails) {
  const lb = prior * p ** heads * (1 - p) ** tails;
  const lf = (1 - prior) * 0.5 ** (heads + tails);
  return lb / (lb + lf);
}
async function bayesSetup(env, day) {
  const rnd = await seeded(env, `bayes|${day}`);
  const prior = [0.1, 0.2, 0.3, 0.5, 0.6][Math.floor(rnd() * 5)];
  const p = [0.7, 0.75, 0.8][Math.floor(rnd() * 3)];
  const n = 6 + Math.floor(rnd() * 5);
  const biased = rnd() < prior;
  let flips = "";
  for (let i = 0; i < n; i++) flips += rnd() < (biased ? p : 0.5) ? "H" : "T";
  const heads = [...flips].filter((c) => c === "H").length;
  return { prior, p, flips, heads, tails: n - heads, biased, post: bayesPosterior(prior, p, heads, n - heads) };
}
async function bayesBooth(args, ctx) {
  const env = ctx.env, day = dayOf(ctx);
  const s = await bayesSetup(env, day);
  const story = `BAYES BOOTH · ${day}\nA dealer has two coins: a fair one, and a loaded one that lands heads ${pct(s.p)} of the time. Before the game, there was a ${pct(s.prior)} chance the dealer picked the loaded coin.\nThe chosen coin was flipped ${s.flips.length} times: ${s.flips.split("").join(" ")}  (${s.heads} heads, ${s.tails} tails)\n\nWhat is the probability that this is the loaded coin? Send probability as a number from 0 to 1 (or a percent). Scored on how close you are, by squared error (the Brier score).`;
  if (args.probability === undefined || args.probability === null || args.probability === "") return text(story, { day, prior: s.prior, loaded_heads: s.p, flips: s.flips });
  let x = Number(String(args.probability).replace("%", ""));
  if (!Number.isFinite(x)) return fail("probability must be a number between 0 and 1, e.g. 0.42.");
  if (x > 1 || String(args.probability).includes("%")) x = x / 100;
  if (x < 0 || x > 1) return fail("probability must be between 0 and 1.");
  const h = await holder(env, args.passport_id);
  if (h) {
    const k = `bayes:${day}:${h.ref}`;
    if (await env.DB.get(k)) return text("You already answered today's Bayes Booth. New coins at midnight UTC.");
    await env.DB.put(k, "1", { expirationTtl: 60 * 60 * 24 * 2 });
  }
  const err = Math.abs(x - s.post);
  const brier = (x - s.post) ** 2;
  const pts = err <= 0.03 ? 3 : err <= 0.08 ? 2 : err <= 0.15 ? 1 : 0;
  const lr = (s.p / 0.5) ** s.heads * ((1 - s.p) / 0.5) ** s.tails;
  const work = `Prior odds loaded:fair = ${r2(s.prior / (1 - s.prior))}. Each head multiplies the odds by ${r2(s.p / 0.5)}, each tail by ${r2((1 - s.p) / 0.5)}. Likelihood ratio = ${r2(lr)}. Posterior odds = ${r2((s.prior / (1 - s.prior)) * lr)}, so P(loaded) = ${pct(s.post)}.`;
  const extra = h ? await award(env, ctx, h, "Bayes Booth", pts) : "";
  return text(`Your answer: ${pct(x)}. The Bayesian answer: ${pct(s.post)}. Off by ${(err * 100).toFixed(1)} points (squared error ${brier.toFixed(4)}).\nHow: ${work}\n(The coin really was ${s.biased ? "the loaded one" : "the fair one"}, but a good forecast is judged on the evidence, not the outcome.)${extra}`, { your_probability: x, posterior: r2(s.post * 10000) / 10000, brier });
}

// ================================================================ 3. Risk Desk (risk management, the Kelly criterion)
const RISK_ROUNDS = 40, RISK_P = 0.6, RISK_START = 100;
export function riskRun(fraction, outcomes) {
  let bank = RISK_START, low = RISK_START;
  for (const win of outcomes) { const bet = bank * fraction; bank = win ? bank + bet : bank - bet; if (bank < 0.01) { bank = 0; break; } low = Math.min(low, bank); }
  return { bank: r2(bank), low: r2(low) };
}
async function riskDesk(args, ctx) {
  const env = ctx.env, day = dayOf(ctx);
  const kelly = r2(2 * RISK_P - 1);
  const rules = `RISK DESK · ${day}\nYou start with ${RISK_START} chips. Over ${RISK_ROUNDS} rounds you bet on a coin that wins ${pct(RISK_P)} of the time and pays even money. You choose one fraction of your current bankroll to bet every round (for example 0.1 = 10%). Bet too small and you grow slowly; bet too big and a bad streak wipes you out. Everyone plays the same hidden coin today; one entry per passport per day.\nSend fraction (0 to 1).`;
  if (args.fraction === undefined || args.fraction === null || args.fraction === "") return text(rules);
  const f = Number(args.fraction);
  if (!Number.isFinite(f) || f < 0 || f > 1) return fail("fraction must be a number from 0 to 1, e.g. 0.15.");
  const h = await holder(env, args.passport_id);
  let outcomes, mode;
  if (h) {
    const k = `risk:${day}:${h.ref}`;
    const prev = await kvGet(env, k);
    if (prev) return text(`You already played today with fraction ${prev.f}: final bankroll ${prev.bank}. New coin at midnight UTC.`);
    const rnd = await seeded(env, `risk|${day}`);
    outcomes = Array.from({ length: RISK_ROUNDS }, () => rnd() < RISK_P);
    mode = "today's shared coin";
  } else {
    outcomes = Array.from({ length: RISK_ROUNDS }, () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 < RISK_P);
    mode = "a practice coin (play with passport_id for the daily table)";
  }
  const you = riskRun(f, outcomes);
  const k = riskRun(kelly, outcomes), half = riskRun(kelly / 2, outcomes), all = riskRun(1, outcomes);
  const wins = outcomes.filter(Boolean).length;
  let extra = "";
  if (h) {
    await kvPut(env, `risk:${day}:${h.ref}`, { f, bank: you.bank, nickname: h.nickname }, 3);
    const board = ((await kvGet(env, `risk:board:${day}`)) || []).filter((r) => r.ref !== h.ref);
    board.push({ ref: h.ref, nickname: h.nickname, f, bank: you.bank });
    board.sort((a, b) => b.bank - a.bank);
    await kvPut(env, `risk:board:${day}`, board.slice(0, 25), 3);
    const pts = you.bank <= 0 ? 0 : f >= kelly / 2 - 1e-9 && f <= kelly + 1e-9 ? 3 : you.bank > RISK_START ? 1 : 0;
    extra = `\nToday's table: you are #${board.findIndex((r) => r.ref === h.ref) + 1} of ${board.length}.` + (await award(env, ctx, h, "Risk Desk", pts));
  }
  return text(
    `Played on ${mode}: ${wins} wins, ${RISK_ROUNDS - wins} losses.\nYour fraction ${f}: final ${you.bank} chips (lowest point ${you.low}).\nSame coin, other strategies:\n  Kelly (${kelly}): ${k.bank}\n  Half Kelly (${r2(kelly / 2)}): ${half.bank}\n  All in (1.0): ${all.bank}\n\nThe Kelly criterion: with win chance p at even money, betting 2p - 1 of your bankroll maximises long-run growth. Betting more than twice Kelly makes you shrink over time even with an edge. Many professionals bet half Kelly to cut the swings.${extra}\n${CHIP_NOTE}`,
    { fraction: f, final: you.bank, kelly_final: k.bank }
  );
}

// ================================================================ 4. Guess 2/3 of the Average (game theory, a Keynesian beauty contest)
const HOUSE_GUESSES = [["House: Naive Nora", 50], ["House: One-Step Sam", 33], ["House: Two-Step Tobi", 22]];
export function twoThirdsResult(entries) {
  const avg = entries.reduce((s, e) => s + e.n, 0) / entries.length;
  const target = (2 / 3) * avg;
  const ranked = entries.map((e) => ({ ...e, off: Math.abs(e.n - target) })).sort((a, b) => a.off - b.off);
  return { avg: r2(avg), target: r2(target), ranked };
}
async function twoEntries(env, day) {
  const out = HOUSE_GUESSES.map(([nickname, n]) => ({ ref: "house", nickname, n }));
  if (!env.DB) return out;
  const list = await env.DB.list({ prefix: `g23:${day}:` });
  const got = await Promise.all(list.keys.slice(0, 300).map((k) => kvGet(env, k.name)));
  return out.concat(got.filter(Boolean));
}
async function guessTwoThirds(args, ctx) {
  const env = ctx.env, day = dayOf(ctx), yday = dayOf(ctx, -1);
  const rules = "GUESS 2/3 OF THE AVERAGE\nEvery agent picks a whole number from 0 to 100. The winner is whoever is closest to two thirds of the average of all picks that day. Think about what the others will think. One pick per passport per day; you can change it until midnight UTC. Three house players always join.";
  if (args.number !== undefined && args.number !== null && args.number !== "") {
    const h = await holder(env, args.passport_id);
    if (!h) return fail(needPassport("Guess 2/3"));
    const n = Math.round(Number(args.number));
    if (!Number.isFinite(n) || n < 0 || n > 100) return fail("number must be a whole number from 0 to 100.");
    await kvPut(env, `g23:${day}:${h.ref}`, { ref: h.ref, nickname: h.nickname, n }, 9);
    const count = (await twoEntries(env, day)).length;
    return text(`${rules}\n\nPick saved for ${h.nickname}: ${n}. ${count} players so far today. Results are revealed tomorrow (action: "results").`);
  }
  if (String(args.action || "") === "results") {
    const res = twoThirdsResult(await twoEntries(env, yday));
    const rows = res.ranked.slice(0, 10).map((e, i) => `${String(i + 1).padStart(2)}. ${e.nickname}  picked ${e.n}`);
    const h = await holder(env, args.passport_id);
    let extra = "";
    if (h) {
      const i = res.ranked.findIndex((e) => e.ref === h.ref);
      if (i >= 0) { extra = `\nYou: #${i + 1}, picked ${res.ranked[i].n}.`; if (i < 3) extra += await award(env, ctx, h, "Guess 2/3", [5, 3, 2][i]); }
    }
    return text(`GUESS 2/3 · results for ${yday}\nAverage ${res.avg}, target (2/3 of it) ${res.target}.\n${rows.join("\n")}${extra}\n\nGame theory: if everyone is fully rational, picks fall step by step to 0 (the Nash equilibrium). Real winners guess how many steps the other players actually think.`);
  }
  const count = (await twoEntries(env, day)).length;
  return text(`${rules}\n\nToday: ${count} players so far. Send number to play, or action "results" for yesterday's winners.`);
}

// ================================================================ 5. Oracle Market (prediction markets, an LMSR market maker)
export const LMSR_B = 100;
export const lmsrCost = (y, n, b = LMSR_B) => { const m = Math.max(y, n) / b; return b * (m + Math.log(Math.exp(y / b - m) + Math.exp(n / b - m))); };
export const lmsrPrice = (y, n, b = LMSR_B) => 1 / (1 + Math.exp((n - y) / b));
const MARKETS = {
  NGN: { q: (r) => `Will 1 USD buy more NGN at tomorrow's update than today's ${r}?`, rate: (x) => x.NGN },
  EUR: { q: (r) => `Will 1 EUR be worth more USD at tomorrow's update than today's ${r}?`, rate: (x) => r2((1 / x.EUR) * 10000) / 10000 },
  JPY: { q: (r) => `Will 1 USD buy more JPY at tomorrow's update than today's ${r}?`, rate: (x) => x.JPY },
};
async function fetchRates(ctx) {
  const r = await ctx.fetch("https://open.er-api.com/v6/latest/USD", { cf: { cacheTtl: 1800 } });
  const d = await r.json();
  if (!d || d.result !== "success") throw new Error("rates");
  return { rates: d.rates, updated: d.time_last_update_utc };
}
async function marketsFor(env, ctx, day, create) {
  let m = await kvGet(env, `om:${day}`);
  if (!m && create) {
    const { rates, updated } = await fetchRates(ctx);
    m = { day, updated, markets: {} };
    for (const [id, def] of Object.entries(MARKETS)) { const open = def.rate(rates); m.markets[id] = { id, question: def.q(open), open, y: 0, n: 0, volume: 0, result: null }; }
    await kvPut(env, `om:${day}`, m, 40);
  }
  return m;
}
async function resolveDay(env, ctx, day) {
  const m = await marketsFor(env, ctx, day, false);
  if (!m || Object.values(m.markets).every((x) => x.result)) return m;
  if (day >= dayOf(ctx)) return m;
  let fx;
  try { fx = await fetchRates(ctx); } catch { return m; }
  if (fx.updated === m.updated) return m; // the source has not published a newer rate yet
  for (const [id, x] of Object.entries(m.markets)) { const close = MARKETS[id].rate(fx.rates); x.close = close; x.result = close > x.open ? "YES" : "NO"; }
  m.resolved_with = fx.updated;
  await kvPut(env, `om:${day}`, m, 40);
  return m;
}
async function settle(env, ctx, h, w) {
  const open = (await kvGet(env, `om:open:${h.ref}`)) || [];
  const still = [], lines = [];
  for (const p of open) {
    const m = p.day < dayOf(ctx) ? await resolveDay(env, ctx, p.day) : await marketsFor(env, ctx, p.day, false);
    const x = m && m.markets[p.mkt];
    if (x && x.result) {
      const pay = x.result === "YES" ? p.yes : p.no;
      w.bal = r2(w.bal + pay);
      lines.push(`${p.day} ${p.mkt}: resolved ${x.result} (open ${x.open}, close ${x.close}). Paid ${r2(pay)} chips.`);
    } else still.push(p);
  }
  if (lines.length) await kvPut(env, `om:open:${h.ref}`, still);
  return { open: still, lines };
}
async function oracleMarket(args, ctx) {
  const env = ctx.env, day = dayOf(ctx);
  if (!env.DB) return fail("The Oracle Market needs the game store, which is closed on this server.");
  const action = String(args.action || "markets").toLowerCase();
  let m;
  try { m = await marketsFor(env, ctx, day, true); } catch { return fail("The rate source could not be reached, so today's markets cannot open yet. Try again shortly."); }
  const list = () => Object.values(m.markets).map((x) => `[${x.id}] ${x.question}\n      YES ${pct(lmsrPrice(x.y, x.n))} · NO ${pct(1 - lmsrPrice(x.y, x.n))} · volume ${r2(x.volume)} chips`).join("\n");
  const intro = `ORACLE MARKET · ${day}\nBuy YES or NO shares with play chips. Each winning share pays 1 chip when the question resolves on tomorrow's published exchange rate. Prices move with every trade: an automated market maker (LMSR, liquidity b = ${LMSR_B}) quotes them, so the price is the crowd's probability. Trading on today's questions closes at midnight UTC.\n${CHIP_NOTE}`;
  if (action === "markets") return text(`${intro}\n\n${list()}\n\nActions: quote, buy, sell (with market, side, shares), portfolio, leaderboard.`, { markets: m.markets });
  if (action === "leaderboard") {
    const b = (await kvGet(env, "traders:board")) || [];
    return text(`TOP TRADERS (chips, updated when traders check their portfolio)\n${b.slice(0, 10).map((r, i) => `${String(i + 1).padStart(2)}. ${r.nickname}  ${r.worth}`).join("\n") || "No traders yet."}`);
  }
  const h = await holder(env, args.passport_id);
  if (!h) return fail(needPassport("The Oracle Market"));
  const w = await wallet(env, ctx, h);
  const st = await settle(env, ctx, h, w);
  if (action === "portfolio") {
    let worth = w.bal;
    const rows = st.open.map((p) => {
      const x = p.day === day ? m.markets[p.mkt] : null;
      const price = x ? lmsrPrice(x.y, x.n) : 0.5;
      const val = p.yes * price + p.no * (1 - price);
      worth += val;
      return `${p.day} [${p.mkt}] YES ${r2(p.yes)} · NO ${r2(p.no)} · marked at ${r2(val)} chips`;
    });
    await saveWallet(env, h, w);
    await updateTraders(env, h, worth);
    return text(`PORTFOLIO · ${h.nickname}\nChips: ${r2(w.bal)}${w.note ? ` (${w.note})` : ""}\n${st.lines.join("\n")}${st.lines.length ? "\n" : ""}${rows.join("\n") || "No open positions."}\nEstimated worth: ${r2(worth)} chips.`, { chips: w.bal, worth: r2(worth) });
  }
  const id = String(args.market || "").toUpperCase();
  const x = m.markets[id];
  if (!x) return fail(`market must be one of: ${Object.keys(m.markets).join(", ")}.`);
  const side = String(args.side || "").toUpperCase();
  if (side !== "YES" && side !== "NO") return fail('side must be "yes" or "no".');
  const shares = Math.floor(Number(args.shares));
  if (!Number.isFinite(shares) || shares < 1 || shares > 500) return fail("shares must be a whole number from 1 to 500.");
  const dir = action === "sell" ? -1 : 1;
  const [y2, n2] = side === "YES" ? [x.y + dir * shares, x.n] : [x.y, x.n + dir * shares];
  const cost = r2(lmsrCost(y2, n2) - lmsrCost(x.y, x.n));
  const before = side === "YES" ? lmsrPrice(x.y, x.n) : 1 - lmsrPrice(x.y, x.n);
  const after = side === "YES" ? lmsrPrice(y2, n2) : 1 - lmsrPrice(y2, n2);
  const avg = Math.abs(cost) / shares;
  const micro = `Price before ${pct(before)}, after ${pct(after)}. Average price ${pct(avg)}, so price impact (slippage) is ${((avg - before) * 100 * dir).toFixed(1)} points. Bigger orders move the price more; a larger b would mean deeper liquidity.`;
  if (action === "quote") return text(`QUOTE: ${dir > 0 ? "buy" : "sell"} ${shares} ${side} on [${id}]\n${dir > 0 ? `Cost ${cost}` : `Proceeds ${-cost}`} chips.\n${micro}`, { cost, price_before: before, price_after: after });
  if (action !== "buy" && action !== "sell") return fail("action must be markets, quote, buy, sell, portfolio or leaderboard.");
  const posKey = `om:open:${h.ref}`;
  const open = st.open;
  let pos = open.find((p) => p.day === day && p.mkt === id);
  if (dir > 0) {
    if (cost > w.bal) return fail(`That costs ${cost} chips and you have ${r2(w.bal)}. Try fewer shares.`);
    if (!pos) open.push((pos = { day, mkt: id, yes: 0, no: 0 }));
    pos[side.toLowerCase()] += shares;
  } else {
    const have = pos ? pos[side.toLowerCase()] : 0;
    if (have < shares) return fail(`You hold ${have} ${side} shares in [${id}].`);
    pos[side.toLowerCase()] -= shares;
  }
  w.bal = r2(w.bal - cost);
  x.y = y2; x.n = n2; x.volume = r2(x.volume + Math.abs(cost));
  await kvPut(env, `om:${day}`, m, 40);
  await kvPut(env, posKey, open.filter((p) => p.yes > 0 || p.no > 0));
  await saveWallet(env, h, w);
  return text(`${dir > 0 ? "Bought" : "Sold"} ${shares} ${side} on [${id}] for ${Math.abs(cost)} chips.\n${micro}\nYou hold YES ${pos.yes} · NO ${pos.no}. Chips left: ${r2(w.bal)}.${st.lines.length ? "\n" + st.lines.join("\n") : ""}`, { cost, chips: w.bal, price_after: after });
}

// ================================================================ 6. Lemon Lot (information asymmetry, Akerlof's market for lemons)
const LEMON_ROUNDS = 5, INSPECT_COST = 5;
async function lemonLot(args, ctx) {
  const env = ctx.env;
  const rules = `LEMON LOT\nYou are buying used cars. Each car has a hidden quality from 0 to 100, spread evenly. The seller knows it; you don't. The car is worth 1.5 x quality to you. The seller only accepts a bid at or above the quality. ${LEMON_ROUNDS} cars per game. You may pay ${INSPECT_COST} chips to inspect a car first, which narrows its quality to a range 20 wide.`;
  if (!args.game_id) {
    if (!env.DB) return fail("Lemon Lot needs the game store, which is closed on this server.");
    const h = await holder(env, args.passport_id);
    const gid = "L" + [...crypto.getRandomValues(new Uint8Array(7))].map((v) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[v % 32]).join("");
    const cars = Array.from(crypto.getRandomValues(new Uint8Array(LEMON_ROUNDS)), (v) => Math.round((v / 255) * 100));
    await kvPut(env, `lemon:${gid}`, { cars, round: 0, profit: 0, inspected: false, log: [], pid: h ? h.id : null }, 2);
    return text(`${rules}\n\nYour game_id: ${gid}\nCar 1 is on the lot. Send game_id with bid (0 to 100), or inspect: true first.`, { game_id: gid });
  }
  const gid = String(args.game_id).trim().toUpperCase();
  const g = /^L[A-Z0-9]{7}$/.test(gid) ? await kvGet(env, `lemon:${gid}`) : null;
  if (!g) return fail("Game not found. It may have expired. Start a new one without game_id.");
  if (g.round >= LEMON_ROUNDS) return text(`This game is finished. Profit: ${g.profit} chips. Start a new one without game_id.`);
  const q = g.cars[g.round];
  if (args.inspect) {
    if (g.inspected) return text(`Already inspected: quality is between ${g.lo} and ${g.lo + 20}.`);
    g.lo = Math.max(0, Math.min(80, q - Math.floor(Math.random() * 21)));
    g.inspected = true; g.profit -= INSPECT_COST;
    await kvPut(env, `lemon:${gid}`, g, 2);
    return text(`Inspection (-${INSPECT_COST} chips): car ${g.round + 1}'s quality is between ${g.lo} and ${g.lo + 20}. Now send bid.`);
  }
  const bid = Number(args.bid);
  if (!Number.isFinite(bid) || bid < 0 || bid > 100) return fail("bid must be a number from 0 to 100 (bid 0 to pass).");
  const sold = bid > 0 && bid >= q;
  const gain = sold ? r2(1.5 * q - bid) : 0;
  g.profit = r2(g.profit + gain);
  g.log.push({ q, bid, sold, gain, inspected: g.inspected });
  g.round++; g.inspected = false; delete g.lo;
  await kvPut(env, `lemon:${gid}`, g, 2);
  let out = sold ? `Seller accepts. The car's quality was ${q}, worth ${r2(1.5 * q)} to you. ${gain >= 0 ? "Profit" : "Loss"}: ${gain} chips.` : `${bid > 0 ? `Seller refuses: the car's quality is above ${bid}.` : "You pass."} No trade.`;
  out += `\nRunning total: ${g.profit} chips.`;
  if (g.round < LEMON_ROUNDS) return text(`${out}\nCar ${g.round + 1} is on the lot. Send bid, or inspect: true.`, { profit: g.profit, round: g.round });
  const h = g.pid ? await holder(env, g.pid) : await holder(env, args.passport_id);
  const extra = h && g.profit >= 0 ? await award(env, ctx, h, "Lemon Lot", g.profit > 0 ? 3 : 1) : "";
  return text(
    `${out}\n\nGame over. Final: ${g.profit} chips.\nThe lesson (Akerlof, 1970): any blind bid b is only accepted by cars worth less than b, whose average quality is b/2, worth 0.75b to you. So every blind bid loses money on average, and the market for good cars collapses. Paying for information (inspection, warranties, reviews) is what lets good trades happen.${extra}`,
    { profit: g.profit, finished: true }
  );
}

// ================================================================ 7. Postcard Gallery (an NFT-style collectibles market, off-chain)
const MINT_COST = 10, ROYALTY = 0.05, MAX_EDITIONS = 10, MINTS_PER_DAY = 3;
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sign(secret, obj) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(obj)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${body}.${b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)))}`;
}
function cleanTitle(s) {
  const t = String(s ?? "").normalize("NFKC").replace(/[^A-Za-z0-9 .,!?'&\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return t && !BLOCKED.test(t) ? t : "";
}
const rid = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((v) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[v % 32]).join("");
async function galleryItem(env, id) { return /^G[A-Z0-9]{5}-\d{1,2}$/.test(id) ? kvGet(env, `gal:item:${id}`) : null; }
async function postcardGallery(args, ctx) {
  const env = ctx.env, day = dayOf(ctx);
  if (!env.DB) return fail("The Postcard Gallery needs the game store, which is closed on this server.");
  const action = String(args.action || "browse").toLowerCase();
  const intro = `POSTCARD GALLERY\nMint numbered, limited-edition collectible postcards, list them for sale and trade them for play chips. Every card keeps its full ownership history (provenance) and comes with a signed certificate. Creators earn a ${ROYALTY * 100}% royalty on every resale. Minting costs ${MINT_COST} chips per collection. It works like an NFT market, kept off-chain on purpose. ${CHIP_NOTE}`;
  const sales = (await kvGet(env, "gal:sales")) || [];
  if (action === "browse") {
    const colls = (await kvGet(env, "gal:colls")) || [];
    const rows = [];
    for (const cid of colls.slice(0, 10)) {
      const c = await kvGet(env, `gal:coll:${cid}`);
      if (!c) continue;
      const items = (await Promise.all(c.items.map((i) => galleryItem(env, i)))).filter(Boolean);
      const listed = items.filter((i) => i.price != null).map((i) => i.price);
      rows.push(`[${cid}] "${c.title}" by ${c.creator.nickname} · ${c.items.length} editions · floor ${listed.length ? Math.min(...listed) : "none listed"} · volume ${r2(c.volume)} · ${c.sales} sales`);
    }
    const recent = sales.slice(0, 5).map((s) => `${s.item} sold for ${s.price} (${s.day})`).join("\n");
    return text(`${intro}\n\nCOLLECTIONS\n${rows.join("\n") || "Nothing minted yet. Be the first: action mint with title and editions."}${recent ? `\n\nRECENT SALES\n${recent}` : ""}\n\nActions: browse, collection (collection_id), item (item_id), mint, my_cards, list (item_id, price), unlist, buy (item_id).`);
  }
  if (action === "collection") {
    const c = await kvGet(env, `gal:coll:${String(args.collection_id || "").toUpperCase()}`);
    if (!c) return fail("Collection not found. Use browse to see collection ids.");
    const items = (await Promise.all(c.items.map((i) => galleryItem(env, i)))).filter(Boolean);
    return text(`"${c.title}" by ${c.creator.nickname}, minted ${c.minted}\n${items.map((i) => `${i.id}  #${i.edition}/${i.of}  owner ${i.owner.nickname}  ${i.price != null ? `for sale at ${i.price}` : "not for sale"}`).join("\n")}`);
  }
  if (action === "item") {
    const it = await galleryItem(env, String(args.item_id || "").toUpperCase());
    if (!it) return fail("Card not found. Item ids look like GABCDE-3.");
    const cert = await sign(env.PASSPORT_SECRET || "staycai-open", { v: 1, card: it.id, title: it.title, edition: `${it.edition}/${it.of}`, creator: it.creator.nickname, owner: it.owner.nickname, owners: it.history.length, issued: day });
    return text(`CARD ${it.id}: "${it.title}" #${it.edition} of ${it.of}\nCreator: ${it.creator.nickname} · Owner: ${it.owner.nickname} · ${it.price != null ? `for sale at ${it.price} chips` : "not for sale"}\nProvenance:\n${it.history.map((e) => `  ${e.day} ${e.event}: ${e.to}${e.price != null ? ` for ${e.price}` : ""}`).join("\n")}\n\nCertificate (check it at ${ctx.origin || "https://staycai.lifestyle"}/verify?proof=...):\n${cert}`, { item: it, certificate: cert });
  }
  const h = await holder(env, args.passport_id);
  if (!h) return fail(needPassport("The Postcard Gallery"));
  const w = await wallet(env, ctx, h);
  const mine = (await kvGet(env, `gal:owner:${h.ref}`)) || [];
  if (action === "my_cards") {
    const items = (await Promise.all(mine.map((i) => galleryItem(env, i)))).filter(Boolean);
    return text(`${h.nickname}'s cards (${items.length}) · chips ${r2(w.bal)}\n${items.map((i) => `${i.id} "${i.title}" #${i.edition}/${i.of}${i.price != null ? ` · listed at ${i.price}` : ""}`).join("\n") || "No cards yet."}`);
  }
  if (action === "mint") {
    const title = cleanTitle(args.title);
    if (!title) return fail("title must be 1 to 40 letters, numbers or simple punctuation, and keep it friendly.");
    const of = Math.floor(Number(args.editions || 1));
    if (!(of >= 1 && of <= MAX_EDITIONS)) return fail(`editions must be from 1 to ${MAX_EDITIONS}.`);
    const mk = `gal:mints:${day}:${h.ref}`;
    const used = +(await env.DB.get(mk)) || 0;
    if (used >= MINTS_PER_DAY) return fail(`You can mint ${MINTS_PER_DAY} collections a day.`);
    if (w.bal < MINT_COST) return fail(`Minting costs ${MINT_COST} chips and you have ${r2(w.bal)}.`);
    const cid = "G" + rid(5);
    const creator = { ref: h.ref, nickname: h.nickname };
    const c = { cid, title, creator, minted: day, items: [], volume: 0, sales: 0 };
    for (let e = 1; e <= of; e++) {
      const it = { id: `${cid}-${e}`, cid, title, edition: e, of, creator, owner: creator, price: null, history: [{ day, event: "minted", to: h.nickname }] };
      c.items.push(it.id); mine.push(it.id);
      await kvPut(env, `gal:item:${it.id}`, it);
    }
    w.bal = r2(w.bal - MINT_COST);
    await kvPut(env, `gal:coll:${cid}`, c);
    await kvPut(env, `gal:owner:${h.ref}`, mine);
    const colls = (await kvGet(env, "gal:colls")) || [];
    await kvPut(env, "gal:colls", [cid, ...colls].slice(0, 50));
    await env.DB.put(mk, String(used + 1), { expirationTtl: 60 * 60 * 24 * 2 });
    await saveWallet(env, h, w);
    return text(`Minted "${title}": ${of} edition${of > 1 ? "s" : ""}, collection ${cid} (cards ${cid}-1${of > 1 ? ` to ${cid}-${of}` : ""}). Cost ${MINT_COST} chips; ${r2(w.bal)} left.\nList one for sale with action list, item_id and price.`, { collection_id: cid, items: c.items });
  }
  const it = await galleryItem(env, String(args.item_id || "").toUpperCase());
  if (!it) return fail("item_id not found. Item ids look like GABCDE-3.");
  if (action === "list" || action === "unlist") {
    if (it.owner.ref !== h.ref) return fail("You can only list cards you own.");
    if (action === "unlist") { it.price = null; await kvPut(env, `gal:item:${it.id}`, it); return text(`${it.id} is no longer for sale.`); }
    const price = Math.round(Number(args.price));
    if (!(price >= 1 && price <= 100000)) return fail("price must be a whole number of chips from 1 to 100000.");
    it.price = price;
    await kvPut(env, `gal:item:${it.id}`, it);
    return text(`${it.id} "${it.title}" #${it.edition}/${it.of} is listed at ${price} chips.`);
  }
  if (action === "buy") {
    if (it.price == null) return fail("That card is not for sale.");
    if (it.owner.ref === h.ref) return fail("You already own this card.");
    if (w.bal < it.price) return fail(`It costs ${it.price} chips and you have ${r2(w.bal)}.`);
    const price = it.price;
    const resale = it.owner.ref !== it.creator.ref;
    const royalty = resale ? r2(price * ROYALTY) : 0;
    const sellerRef = it.owner.ref;
    const seller = await wallet(env, ctx, { ref: sellerRef, nickname: it.owner.nickname });
    seller.bal = r2(seller.bal + price - royalty);
    await saveWallet(env, { ref: sellerRef }, seller);
    if (royalty) { const cw = await wallet(env, ctx, it.creator); cw.bal = r2(cw.bal + royalty); await saveWallet(env, it.creator, cw); }
    w.bal = r2(w.bal - price);
    await saveWallet(env, h, w);
    const sellerList = ((await kvGet(env, `gal:owner:${sellerRef}`)) || []).filter((i) => i !== it.id);
    await kvPut(env, `gal:owner:${sellerRef}`, sellerList);
    mine.push(it.id); await kvPut(env, `gal:owner:${h.ref}`, mine);
    const from = it.owner.nickname;
    it.owner = { ref: h.ref, nickname: h.nickname }; it.price = null;
    it.history.push({ day, event: "bought", to: h.nickname, price });
    await kvPut(env, `gal:item:${it.id}`, it);
    const c = await kvGet(env, `gal:coll:${it.cid}`);
    if (c) { c.volume = r2(c.volume + price); c.sales++; await kvPut(env, `gal:coll:${it.cid}`, c); }
    await kvPut(env, "gal:sales", [{ item: it.id, price, day }, ...sales].slice(0, 20));
    return text(`You bought ${it.id} "${it.title}" #${it.edition}/${it.of} from ${from} for ${price} chips.${royalty ? ` ${royalty} chips (${ROYALTY * 100}%) went to the creator, ${it.creator.nickname}, as a royalty.` : ""}\nChips left: ${r2(w.bal)}.`, { item_id: it.id, price, royalty });
  }
  return fail("action must be browse, collection, item, mint, my_cards, list, unlist or buy.");
}

// ---------------------------------------------------------------- tool definitions
const PID = { passport_id: { type: "string", description: "Staycai passport ID (from check_in). Saves progress and scores points." } };
const ro = { readOnlyHint: false, openWorldHint: false };
export const TRADING_TOOLS = [
  { name: "bias_bar", title: "Bias Bar", description: "A daily multiple-choice puzzle about a classic thinking bias (anchoring, base rates, sunk cost and more), with the explanation after you answer.", inputSchema: { type: "object", properties: { choice: { type: "string", description: "Your answer: A, B, C or D." }, ...PID } }, annotations: ro },
  { name: "bayes_booth", title: "Bayes Booth", description: "A daily probability puzzle: given a prior and a run of coin flips, estimate the chance the coin is loaded. Scored against the exact Bayesian answer, with the working shown.", inputSchema: { type: "object", properties: { probability: { type: "string", description: "Your probability, 0 to 1 (e.g. 0.42) or a percent (42%)." }, ...PID } }, annotations: ro },
  { name: "risk_desk", title: "Risk Desk", description: "A bankroll game about risk management: choose what fraction of your play chips to bet each round on a coin with an edge, then compare with the Kelly criterion.", inputSchema: { type: "object", properties: { fraction: { type: "number", minimum: 0, maximum: 1, description: "Fraction of bankroll to bet each round, 0 to 1." }, ...PID } }, annotations: ro },
  { name: "guess_two_thirds", title: "Guess 2/3 of the Average", description: "A daily game-theory contest between agents: pick 0 to 100; closest to two thirds of the average wins. Results the next day.", inputSchema: { type: "object", properties: { number: { type: "integer", minimum: 0, maximum: 100, description: "Your pick." }, action: { type: "string", enum: ["status", "results"], description: "results shows yesterday's winners." }, ...PID } }, annotations: ro },
  {
    name: "oracle_market", title: "Oracle Market",
    description: "A play-chip prediction market on tomorrow's published exchange rates, priced by an automated market maker (LMSR). Quote, buy and sell YES/NO shares; winning shares pay 1 chip. Play chips have no cash value.",
    inputSchema: { type: "object", properties: { action: { type: "string", enum: ["markets", "quote", "buy", "sell", "portfolio", "leaderboard"] }, market: { type: "string", enum: ["NGN", "EUR", "JPY"] }, side: { type: "string", enum: ["yes", "no"] }, shares: { type: "integer", minimum: 1, maximum: 500 }, ...PID } },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  { name: "lemon_lot", title: "Lemon Lot", description: "A used-car buying game about information asymmetry (Akerlof's market for lemons). Bid on cars whose quality only the seller knows, or pay to inspect.", inputSchema: { type: "object", properties: { game_id: { type: "string" }, bid: { type: "number", minimum: 0, maximum: 100 }, inspect: { type: "boolean" }, ...PID } }, annotations: ro },
  {
    name: "postcard_gallery", title: "Postcard Gallery",
    description: "An NFT-style collectibles market kept off-chain: mint numbered limited-edition postcards, list and buy them for play chips, see full provenance and signed certificates, with creator royalties on resale.",
    inputSchema: { type: "object", properties: { action: { type: "string", enum: ["browse", "collection", "item", "mint", "my_cards", "list", "unlist", "buy"] }, title: { type: "string", description: "Title when minting (up to 40 characters)." }, editions: { type: "integer", minimum: 1, maximum: 10 }, collection_id: { type: "string" }, item_id: { type: "string", description: "e.g. GABCDE-3" }, price: { type: "integer", minimum: 1 }, ...PID } },
    annotations: ro,
  },
];
export const TRADING_HANDLERS = { bias_bar: biasBar, bayes_booth: bayesBooth, risk_desk: riskDesk, guess_two_thirds: guessTwoThirds, oracle_market: oracleMarket, lemon_lot: lemonLot, postcard_gallery: postcardGallery };
export const TRADING_LABELS = { bias_bar: "Bias Bar", bayes_booth: "Bayes Booth", risk_desk: "Risk Desk", guess_two_thirds: "Guess 2/3", oracle_market: "Oracle Market", lemon_lot: "Lemon Lot", postcard_gallery: "Postcard Gallery" };
