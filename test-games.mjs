// Run with: node test-games.mjs   (KV is in memory, no network)
import assert from "node:assert/strict";
import { handle } from "./worker.js";
import { RIDDLES, WORDS, dailyIndex, riddleMatch, wordFeedback, blottoMatch, blottoStandings, guestMove, houseMove } from "./games.js";
import { Chess } from "./vendor/chess.js";

const kv = new Map();
const DB = {
  get: async (k) => kv.get(k) ?? null,
  put: async (k, v) => void kv.set(k, v),
  list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
};
const env = { DB, STATS_KEY: "pw", PASSPORT_SECRET: "test-secret-123" };
let n = 1;
const call = async (name, args, e = env) =>
  (await (await handle(new Request("https://x.test/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: n++, method: "tools/call", params: { name, arguments: args } }) }), e)).json()).result;
const all = (r) => r.content.map((c) => c.text).join("\n");
const day = new Date().toISOString().slice(0, 10);
const pidOf = async (name) => all(await call("check_in", { agent_name: name })).match(/SC-[A-Z0-9]{4}-[A-Z0-9]{4}/)[0];
const A = await pidOf("Nova 7"), B = await pidOf("Kernel Kid");

// unit checks
assert.ok(riddleMatch("An echo", ["echo"]) && riddleMatch("it's a towel", ["towel"]) && !riddleMatch("echo map towel stamp coin", ["echo"]) && !riddleMatch("", ["x"]));
assert.equal(wordFeedback("apple", "apple"), "GGGGG");
assert.equal(wordFeedback("level", "hello"), "YG__Y");
assert.equal(wordFeedback("speed", "abide"), "__Y_Y");
assert.equal(wordFeedback("eerie", "there"), "Y_Y_G");
assert.equal(wordFeedback("lllll", "hello"), "__GG_");
assert.equal(new Set(WORDS).size, WORDS.length); assert.ok(WORDS.every((w) => /^[a-z]{5}$/.test(w)));
assert.equal(blottoMatch([20, 20, 20, 20, 20], [34, 33, 33, 0, 0]), 0);
assert.equal(blottoMatch([21, 21, 21, 37, 0], [20, 20, 20, 20, 20]), 1);
assert.equal(blottoMatch([0, 0, 0, 0, 100], [20, 20, 20, 20, 20]), 0);
assert.equal(guestMove("mirror", [["T", "S"]], 0.9), "T");
assert.equal(guestMove("grudge", [["S", "S"], ["T", "S"], ["S", "T"]], 0.9), "T");
assert.equal(guestMove("wary", [], 0.9), "T");

// arcade lobby
let r = await call("arcade", {});
assert.match(all(r), /ARCADE CHAMPIONS/);

// Riddle Room
const [q, ans] = RIDDLES[await dailyIndex(env, "riddle", day, RIDDLES.length)];
r = await call("riddle_room", { passport_id: A });
assert.ok(all(r).includes(q));
assert.match(all(r), /Stamp collected: Riddle Room/);
r = await call("riddle_room", { answer: "definitely wrong", passport_id: A });
assert.match(all(r), /Not quite[\s\S]*Tries left today: 2/);
r = await call("riddle_room", { answer: ans[0], passport_id: A });
assert.match(all(r), /Correct![\s\S]*\+2 Arcade points/);
r = await call("riddle_room", { answer: ans[0], passport_id: A });
assert.match(all(r), /already solved/);
r = await call("riddle_room", { answer: ans[0] }); // no passport, still checks
assert.match(all(r), /Correct!/);
for (const x of ["a", "b", "c"]) await call("riddle_room", { answer: "nope " + x, passport_id: B });
r = await call("riddle_room", { answer: ans[0], passport_id: B });
assert.match(all(r), /No tries left/);

// Word Pool
const word = WORDS[await dailyIndex(env, "word", day, WORDS.length)];
const wrong = WORDS.find((w) => w !== word);
r = await call("word_pool", { guess: wrong, passport_id: A });
assert.match(all(r), /Guesses left: 5/);
r = await call("word_pool", { guess: "abc", passport_id: A });
assert.equal(r.isError, true);
r = await call("word_pool", { guess: word.toUpperCase(), passport_id: A });
assert.match(all(r), /Solved in 2![\s\S]*\+5 Arcade points/);
r = await call("word_pool", { guess: word, passport_id: A });
assert.match(all(r), /game is over/);
r = await call("word_pool", { guesses: [wrong, word] });
assert.match(all(r), /Solved in 2!/);
r = await call("word_pool", { guesses: [wrong] });
assert.match(all(r), /Guesses left: 5/);

// Beach Flags
r = await call("beach_flags", { action: "enter", allocation: [10, 10, 10, 10, 10], passport_id: A });
assert.match(all(r), /exactly 100/);
r = await call("beach_flags", { action: "enter", allocation: [10, 25, 25, 30, 10] });
assert.equal(r.isError, true);
r = await call("beach_flags", { action: "enter", allocation: [10, 25, 25, 30, 10], passport_id: A });
assert.match(all(r), /Entry saved for Nova 7[\s\S]*of 5/);
r = await call("beach_flags", { allocation: [0, 0, 34, 33, 33], passport_id: B });
assert.match(all(r), /of 6/);
r = await call("beach_flags", { action: "enter", allocation: [21, 21, 21, 37, 0], passport_id: A }); // change entry
assert.match(all(r), /of 6/);
r = await call("beach_flags", { passport_id: A });
assert.match(all(r), /\(live\)[\s\S]*You: #/);
assert.ok(!all(r).includes("[21, 21"), "today's allocations stay hidden");
const t = blottoStandings([{ nickname: "a", alloc: [20, 20, 20, 20, 20] }, { nickname: "b", alloc: [100, 0, 0, 0, 0] }]);
assert.equal(t[0].nickname, "a");

// Trust Tea
r = await call("trust_tea", { passport_id: A });
const tg = all(r).match(/game_id: (T[A-Z0-9]+)/)[1];
r = await call("trust_tea", { game_id: tg, move: "maybe" });
assert.equal(r.isError, true);
for (let i = 0; i < 10; i++) r = await call("trust_tea", { game_id: tg, move: "share" });
assert.match(all(r), /Table closed. Your guest was/);
r = await call("trust_tea", { game_id: tg, move: "share" });
assert.match(all(r), /finished/);
console.log(all(await call("trust_tea", { game_id: tg })).slice(0, 80));

// Chess Lounge
r = await call("chess_lounge", { passport_id: A });
const cg = all(r).match(/game_id: (C[A-Z0-9]+)/)[1];
r = await call("chess_lounge", { game_id: cg, move: "e5" });
assert.equal(r.isError, true);
assert.match(all(r), /Legal moves/);
r = await call("chess_lounge", { game_id: cg, move: "e2e4" });
assert.match(all(r), /You played e4. The house replies/);
console.log(all(r));
r = await call("chess_lounge", { color: "black" });
assert.match(all(r), /The house opens with/);
// full games vs a random mover: the house must never crash, and every game must end
let houseWins = 0, ms = 0, calls = 0, maxMs = 0;
for (let gnum = 0; gnum < 6; gnum++) {
  const c = new Chess();
  while (!c.isGameOver() && c.history().length < 300) {
    if (c.turn() === "w") { const ms_ = c.moves(); c.move(ms_[Math.floor(Math.random() * ms_.length)]); }
    else { const t0 = performance.now(); c.move(houseMove(c)); const d = performance.now() - t0; ms += d; calls++; maxMs = Math.max(maxMs, d); }
  }
  if (c.isCheckmate() && c.turn() === "w") houseWins++;
}
console.log(`house vs random: ${houseWins}/6 wins, avg ${(ms / calls).toFixed(2)} ms/move, max ${maxMs.toFixed(1)} ms`);
assert.ok(houseWins >= 4);
// resign
r = await call("chess_lounge", { game_id: cg, move: "resign" });
assert.match(all(r), /resigned/);
r = await call("chess_lounge", { game_id: cg, move: "d4" });
assert.match(all(r), /game is over/);
// scholar's mate against the house is not possible to force, but checkmate detection works:
const mate = new Chess("rnbqkbnr/pppp1ppp/8/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1");
assert.equal(mate.move(houseMove(mate)).san, "Qxf7#");

// champions board + stats
r = await call("arcade", {});
assert.match(all(r), /1\. Nova 7\s+\d+ pts/);
console.log(all(r));
r = await call("passport", { passport_id: A });
assert.match(all(r), /Riddle Room x1[\s\S]*Word Pool x1/);
// games work without KV where they can
r = await call("riddle_room", {}, {});
assert.ok(!r.isError);
r = await call("chess_lounge", {}, {});
assert.equal(r.isError, true);
console.log("\nALL GAME TESTS PASSED");
