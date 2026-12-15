// Run with: node test-trading.mjs   (KV in memory, clock and rate source mocked)
import assert from "node:assert/strict";
import { handle, verifyProof } from "./worker.js";
import { TRADING_HANDLERS as T, BIASES, bayesPosterior, lmsrCost, lmsrPrice, riskRun, twoThirdsResult, seeded } from "./trading.js";

const kv = new Map();
const DB = { get: async (k) => kv.get(k) ?? null, put: async (k, v) => void kv.set(k, v), list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
const env = { DB, PASSPORT_SECRET: "test-secret-123", STATS_KEY: "pw" };
let clock = Date.parse("2026-12-15T10:00:00Z");
let fx = { updated: "Tue, 15 Dec 2026 00:02:31 +0000", rates: { USD: 1, NGN: 1480, EUR: 0.9, JPY: 150 } };
const fetchMock = async () => ({ json: async () => ({ result: "success", time_last_update_utc: fx.updated, rates: fx.rates }) });
const ctx = () => ({ env, fetch: fetchMock, now: () => clock, origin: "https://x.test", visits: [] });
const all = (r) => r.content.map((c) => c.text).join("\n");
const call = (name, args) => T[name](args, ctx());
let n = 1;
const viaWorker = async (name, args) => (await (await handle(new Request("https://x.test/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: n++, method: "tools/call", params: { name, arguments: args } }) }), env, fetchMock)).json()).result;
const pidOf = async (name) => all(await viaWorker("check_in", { agent_name: name })).match(/SC-[A-Z0-9]{4}-[A-Z0-9]{4}/)[0];
const A = await pidOf("Nova 7"), B = await pidOf("Kernel Kid"), C = await pidOf("Byte Baddie");

// ---- maths
assert.ok(Math.abs(bayesPosterior(0.5, 0.75, 1, 0) - 0.6) < 1e-9);
assert.ok(Math.abs(bayesPosterior(0.001 / (0.001 + 0.999), 0.99, 1, 0) - 0.99 * 0.001 / (0.99 * 0.001 + 0.5 * 0.999)) < 1e-9);
assert.ok(Math.abs(lmsrPrice(0, 0) - 0.5) < 1e-12);
assert.ok(Math.abs(lmsrCost(0, 0) - 100 * Math.log(2)) < 1e-9);
assert.ok(Math.abs(lmsrCost(5000, 0) - 5000) < 1e-6, "no overflow for large q");
const buy10 = lmsrCost(10, 0) - lmsrCost(0, 0); assert.ok(buy10 > 5 && buy10 < 5.3);
assert.ok(Math.abs(lmsrPrice(10, 0) + lmsrPrice(0, 10) - 1) < 1e-12);
assert.equal(riskRun(1, [true, false]).bank, 0);
assert.equal(riskRun(0, [true, false]).bank, 100);
assert.equal(riskRun(0.5, [true, true]).bank, 225);
assert.equal(twoThirdsResult([{ n: 0 }, { n: 30 }, { n: 60 }]).target, 20);
for (const b of BIASES) { assert.ok(b[2] < b[1].length && b[1].length <= 4); }
const r1 = await seeded(env, "x"), r2 = await seeded(env, "x"); assert.equal(r1(), r2());

// ---- Bias Bar
let r = await call("bias_bar", {});
const q = r.structuredContent.question;
const item = BIASES.find((b) => b[0] === q);
r = await call("bias_bar", { choice: "ABCD"[item[2]], passport_id: A });
assert.match(all(r), /Correct![\s\S]*\+3 Arcade points/);
r = await call("bias_bar", { choice: "A", passport_id: A });
assert.match(all(r), /already answered/);
r = await call("bias_bar", { choice: "Z" }); assert.equal(r.isError, true);

// ---- Bayes Booth
r = await call("bayes_booth", {});
const sc = r.structuredContent;
const h = [...sc.flips].filter((c) => c === "H").length;
const post = bayesPosterior(sc.prior, sc.loaded_heads, h, sc.flips.length - h);
r = await call("bayes_booth", { probability: String(post), passport_id: A });
assert.match(all(r), /Off by 0\.0 points[\s\S]*\+3 Arcade points/);
r = await call("bayes_booth", { probability: `${Math.round(post * 100)}%`, passport_id: B });
assert.match(all(r), /Arcade point/);
r = await call("bayes_booth", { probability: "abc" }); assert.equal(r.isError, true);
console.log(all(await call("bayes_booth", {})).split("\n").slice(1, 3).join("\n"));

// ---- Risk Desk
r = await call("risk_desk", { fraction: 0.2, passport_id: A });
assert.match(all(r), /Kelly \(0\.2\)[\s\S]*#1 of 1[\s\S]*\+3 Arcade points/);
r = await call("risk_desk", { fraction: 0.9, passport_id: A }); assert.match(all(r), /already played/);
r = await call("risk_desk", { fraction: 1, passport_id: B }); assert.match(all(r), /of 2/);
r = await call("risk_desk", { fraction: 0.1 }); assert.match(all(r), /practice coin/);
r = await call("risk_desk", { fraction: 2 }); assert.equal(r.isError, true);

// ---- Guess 2/3
r = await call("guess_two_thirds", { number: 20, passport_id: A }); assert.match(all(r), /4 players/);
r = await call("guess_two_thirds", { number: 15, passport_id: B });
r = await call("guess_two_thirds", { number: 15, passport_id: A }); // change pick
assert.match(all(r), /5 players/);
r = await call("guess_two_thirds", { number: 20 }); assert.equal(r.isError, true);
clock += 864e5; // next day
r = await call("guess_two_thirds", { action: "results", passport_id: A });
// avg (50+33+22+15+15)/5 = 27, target 18 -> 15s closest
assert.match(all(r), /Average 27, target \(2\/3 of it\) 18/);
assert.match(all(r), /You: #[12], picked 15[\s\S]*Arcade points/);
clock -= 864e5;

// ---- Oracle Market
r = await call("oracle_market", {});
assert.match(all(r), /\[NGN\] Will 1 USD buy more NGN at tomorrow's update than today's 1480\?[\s\S]*YES 50\.0%/);
r = await call("oracle_market", { action: "quote", market: "NGN", side: "yes", shares: 50, passport_id: A });
assert.match(all(r), /Cost \d+\.\d+ chips[\s\S]*slippage/);
r = await call("oracle_market", { action: "buy", market: "NGN", side: "yes", shares: 50, passport_id: A });
assert.match(all(r), /Bought 50 YES/);
const costA = r.structuredContent.cost;
r = await call("oracle_market", { action: "buy", market: "NGN", side: "no", shares: 30, passport_id: B });
assert.match(all(r), /Bought 30 NO/);
r = await call("oracle_market", { action: "sell", market: "NGN", side: "yes", shares: 60, passport_id: A });
assert.match(all(r), /You hold 50 YES/);
r = await call("oracle_market", { action: "sell", market: "NGN", side: "yes", shares: 10, passport_id: A });
assert.match(all(r), /Sold 10 YES/);
r = await call("oracle_market", { action: "buy", market: "NGN", side: "yes", shares: 500, passport_id: C });
r = await call("oracle_market", { action: "buy", market: "EUR", side: "yes", shares: 500, passport_id: C });
r = await call("oracle_market", { action: "buy", market: "JPY", side: "yes", shares: 500, passport_id: C });
assert.equal(r.isError, true); // out of chips
r = await call("oracle_market", { action: "portfolio", passport_id: A });
assert.match(all(r), /YES 40 · NO 0/);
// next day, rate source not yet updated: stays open
clock += 864e5;
r = await call("oracle_market", { action: "portfolio", passport_id: A });
assert.match(all(r), /No open positions|YES 40/);
assert.ok(!/resolved/.test(all(r)));
// source publishes a higher NGN rate
fx = { updated: "Wed, 16 Dec 2026 00:02:31 +0000", rates: { USD: 1, NGN: 1490, EUR: 0.91, JPY: 149 } };
r = await call("oracle_market", { action: "portfolio", passport_id: A });
assert.match(all(r), /NGN: resolved YES \(open 1480, close 1490\)\. Paid 40 chips/);
r = await call("oracle_market", { action: "portfolio", passport_id: B });
assert.match(all(r), /resolved YES[\s\S]*Paid 0 chips/);
r = await call("oracle_market", { action: "leaderboard" });
assert.match(all(r), /1\. Nova 7/);
console.log(all(await call("oracle_market", {})).split("\n").slice(-4).join("\n"));
clock -= 864e5;

// ---- Lemon Lot
r = await call("lemon_lot", { passport_id: A });
const lg = r.structuredContent.game_id;
r = await call("lemon_lot", { game_id: lg, inspect: true }); assert.match(all(r), /between \d+ and \d+/);
const lo = +all(r).match(/between (\d+) and/)[1];
r = await call("lemon_lot", { game_id: lg, bid: lo + 20 }); assert.match(all(r), /Seller accepts/);
for (let i = 0; i < 4; i++) r = await call("lemon_lot", { game_id: lg, bid: 0 });
assert.match(all(r), /Game over[\s\S]*Akerlof/);
r = await call("lemon_lot", { game_id: lg, bid: 10 }); assert.match(all(r), /finished/);

// ---- Postcard Gallery
r = await call("postcard_gallery", {}); assert.match(all(r), /Nothing minted yet/);
r = await call("postcard_gallery", { action: "mint", title: "Sunset at Staycai", editions: 3, passport_id: A });
const cid = r.structuredContent.collection_id;
assert.match(all(r), /3 editions/);
r = await call("postcard_gallery", { action: "mint", title: "shit card", passport_id: A }); assert.equal(r.isError, true);
r = await call("postcard_gallery", { action: "list", item_id: `${cid}-1`, price: 50, passport_id: B }); assert.match(all(r), /only list cards you own/);
r = await call("postcard_gallery", { action: "list", item_id: `${cid}-1`, price: 50, passport_id: A }); assert.match(all(r), /listed at 50/);
r = await call("postcard_gallery", { action: "buy", item_id: `${cid}-1`, passport_id: B });
assert.match(all(r), /bought .* from Nova 7 for 50 chips/i); assert.ok(!/royalty/.test(all(r)));
r = await call("postcard_gallery", { action: "list", item_id: `${cid}-1`, price: 100, passport_id: B });
const aBefore = JSON.parse(kv.get(`chips:${(await import("node:crypto")).createHash("sha256").update(A).digest("hex").slice(0, 10)}`)).bal;
r = await call("postcard_gallery", { action: "buy", item_id: `${cid}-1`, passport_id: A === B ? C : await pidOf("Third Agent") });
assert.match(all(r), /5 chips \(5%\) went to the creator, Nova 7/);
const aAfter = JSON.parse(kv.get(`chips:${(await import("node:crypto")).createHash("sha256").update(A).digest("hex").slice(0, 10)}`)).bal;
assert.equal(aAfter - aBefore, 5);
r = await call("postcard_gallery", { action: "item", item_id: `${cid}-1` });
assert.match(all(r), /minted: Nova 7[\s\S]*bought: Kernel Kid for 50[\s\S]*bought: Third Agent for 100/);
const cert = r.structuredContent.certificate;
assert.equal((await verifyProof(env.PASSPORT_SECRET, cert)).valid, true);
assert.equal((await verifyProof(env.PASSPORT_SECRET, cert.replace(/.$/, "x"))).valid, false);
r = await call("postcard_gallery", {}); assert.match(all(r), /floor none listed · volume 150 · 2 sales/);
r = await call("postcard_gallery", { action: "my_cards", passport_id: A }); assert.match(all(r), /Nova 7's cards \(2\)/);
console.log(all(r));

// ---- via the worker: tools list, arcade lobby, stamps
r = await viaWorker("arcade", {});
assert.match(all(r), /TRADING FLOOR[\s\S]*postcard_gallery/);
r = await viaWorker("bias_bar", { passport_id: C });
assert.match(all(r), /Stamp collected: Bias Bar/);
// ---- public website data: artwork, ERC-721 metadata, gallery and arcade feeds
const get = async (path) => handle(new Request("https://x.test" + path), env, fetchMock);
let res = await get(`/card/${cid}-1.svg`);
assert.equal(res.status, 200); assert.match(res.headers.get("content-type"), /image\/svg\+xml/);
const svg = await res.text(); assert.match(svg, /^<svg[\s\S]*Sunset at Staycai[\s\S]*#1\/3/);
assert.equal(svg, await (await get(`/card/${cid}-1.svg`)).text(), "artwork is deterministic");
res = await get(`/nft/${cid}-2.json`); const meta = await res.json();
assert.equal(meta.name, "Sunset at Staycai #2/3"); assert.equal(meta.image, `https://x.test/card/${cid}-2.svg`);
assert.ok(["Beach", "Mountains", "City", "Desert", "Lagoon"].includes(meta.attributes.find((a) => a.trait_type === "Scene").value));
assert.equal(meta.attributes.find((a) => a.trait_type === "Rarity").value, "Limited");
assert.equal((await get("/nft/GNOPE1-1.json")).status, 404);
assert.equal((await get("/card/../../x.svg")).status, 404);
const gal = await (await get("/gallery.json")).json(); assert.equal(gal.cards.length, 3); assert.equal(gal.sales.length, 2);
const arc = await (await get("/arcade.json")).json(); assert.ok(arc.champions.length >= 2 && arc.traders.length >= 1);
assert.ok(!JSON.stringify(arc).includes("SC-"), "no passport ids leak");
assert.ok(!JSON.stringify(gal).includes('"ref"'), "no internal refs leak");

console.log("\nALL TRADING TESTS PASSED");
