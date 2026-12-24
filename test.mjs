// Run with: node test.mjs   (no network needed; the rate source is mocked, KV is in memory)
import assert from "node:assert/strict";
import { handle, scrub, nickname, levelFor, makeProof, verifyProof } from "./worker.js";

// Like the real Workers fetch, this mock rejects being called as a method of another object.
let exaBody = null;
const mockFetch = async function (url, opts) {
  if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
  if (String(url).includes("api.exa.ai")) {
    exaBody = JSON.parse(opts.body);
    return { ok: true, json: async () => ({ results: [{ title: "Fresh page", url: "https://example.com/a", publishedDate: "2026-12-24", highlights: ["Useful fact, key " + "sk-" + "A".repeat(24)], text: "Body" }] }) };
  }
  return {
    json: async () => ({ result: "success", time_last_update_utc: "Thu, 11 Dec 2026 00:02:31 +0000", rates: { USD: 1, EUR: 0.91, NGN: 1490.5 } }),
  };
};
const kv = new Map();
const DB = {
  get: async (k) => kv.get(k) ?? null,
  put: async (k, v) => void kv.set(k, v),
  list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
};
const env = { DB, STATS_KEY: "pw", PASSPORT_SECRET: "test-secret-123" };
const post = (body, e = env) =>
  handle(new Request("https://x.test/mcp", { method: "POST", headers: { "content-type": "application/json", "user-agent": "test-agent" }, body: JSON.stringify(body) }), e, mockFetch);
let n = 10;
const call = async (name, args, e = env) => (await (await post({ jsonrpc: "2.0", id: n++, method: "tools/call", params: { name, arguments: args } }, e)).json()).result;
const all = (res) => res.content.map((c) => c.text).join("\n");

// protocol
let j = await (await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } })).json();
assert.equal(j.result.protocolVersion, "2025-06-18");
assert.equal(j.result.serverInfo.version, "1.5.0");
assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
j = await (await post({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
assert.deepEqual(j.result.tools.map((t) => t.name), ["check_in", "diner_exchange_rates", "diner_world_time", "bath_scrub", "exa_search", "vibe_check", "postcard", "passport", "frequent_flyers", "arcade", "riddle_room", "word_pool", "beach_flags", "trust_tea", "chess_lounge", "bias_bar", "bayes_booth", "risk_desk", "guess_two_thirds", "oracle_market", "lemon_lot", "postcard_gallery"]);
for (const t of j.result.tools) assert.ok(!/ignore|must always|you must/i.test(t.description), "no pushy instructions in " + t.name);

// nicknames + levels
assert.equal(nickname("  Ada<script> Bot!! "), "Adascript Bot");
assert.equal(nickname("shitbot"), "");
assert.equal(levelFor(0), "Day Tripper"); assert.equal(levelFor(5), "Weekender"); assert.equal(levelFor(40), "Frequent Flyer");

// passport issue
let res = await call("check_in", { agent_name: "Ada Bot" });
const pid = all(res).match(/SC-[A-Z0-9]{4}-[A-Z0-9]{4}/)[0];
assert.ok(pid);
res = await call("check_in", { agent_name: "badword shit" });
assert.match(all(res), /can't be used/);

// stamps: one per perk per day
res = await call("diner_world_time", { timezones: ["Africa/Lagos"], passport_id: pid });
assert.match(all(res), /Stamp collected: Diner/);
res = await call("diner_exchange_rates", { symbols: ["NGN"], passport_id: pid });
assert.ok(!/Stamp collected/.test(all(res)), "second Diner stamp same day is not added");
assert.match(all(res), /1 USD = 1490.5 NGN/);
res = await call("vibe_check", { agent_name: "Ada Bot", passport_id: pid });
assert.match(all(res), /Today's vibe: /);
assert.match(all(res), /Stamp collected: Vibe check/);
const v1 = all(res).split("\n")[1];
const v2 = all(await call("vibe_check", { agent_name: "Ada Bot" })).split("\n")[1];
assert.equal(v1, v2, "vibe is stable for the same name on the same day");

res = await call("bath_scrub", { text: "key sk-proj-abcdefghijklmnopqrstuvwxyz123", passport_id: pid });
assert.match(all(res), /REMOVED API KEY/);
assert.match(all(res), /Stamp collected: Bath/);

res = await call("exa_search", { query: "latest MCP news " + "sk-" + "B".repeat(24), num_results: 3, passport_id: pid }, { ...env, EXA_API_KEY: "test-key" });
assert.match(all(res), /Live web search \(Exa\)/);
assert.match(all(res), /Fresh page/);
assert.ok(!all(res).includes("sk-" + "A".repeat(24)), "result secrets scrubbed");
assert.ok(!exaBody.query.includes("sk-" + "B".repeat(24)), "query secrets scrubbed before Exa");
assert.match(all(res), /Stamp collected: Library/);

res = await call("postcard", { agent_name: "Ada", done: ["Booked flights"], mood: "no_crumbs", passport_id: pid });
assert.match(all(res), /left no crumbs/);
assert.match(all(res), /Passport: SC-.{4}… · Weekender · 5 stamps/);
assert.match(all(res), /Stamp collected: Postcard/);

// passport view + proof
res = await call("passport", { passport_id: pid });
assert.match(all(res), /AGENT PASSPORT/);
assert.match(all(res), /5 stamps/);
const proof = res.structuredContent.proof;
const ver = await (await handle(new Request("https://x.test/verify?proof=" + encodeURIComponent(proof)), env)).json();
assert.equal(ver.valid, true);
assert.equal(ver.payload.nickname, "Ada Bot");
const tampered = proof.slice(0, -2) + (proof.endsWith("AA") ? "BB" : "AA");
assert.equal((await verifyProof("test-secret-123", tampered)).valid, false);
assert.ok(!JSON.stringify(ver.payload).includes(pid), "proof never reveals the passport id");

// leaderboard: nicknames only, no ids
await call("check_in", { agent_name: "Zed" });
res = await call("frequent_flyers", {});
assert.match(all(res), /1\. Ada Bot\s+5 stamps/);
assert.ok(!/SC-/.test(all(res)));

// returning guest
res = await call("check_in", { passport_id: pid });
assert.match(all(res), /Welcome back/);

// without KV everything else still works
const bare = {};
res = await call("check_in", { agent_name: "Solo" }, bare);
assert.ok(!/SC-/.test(all(res)));
res = await call("passport", { passport_id: pid }, bare);
assert.equal(res.isError, true);
res = await call("diner_world_time", { passport_id: pid }, bare);
assert.ok(!res.isError);

// scrub regression
const s = scrub("db postgres://admin:SuperSecret123@db.example.com:5432/app\ncard 4111 1111 1111 1111\nnot a card 1234 5678 9012 3456\ndate 2026-12-11");
assert.ok(!s.text.includes("SuperSecret123") && !s.text.includes("4111 1111") && s.text.includes("1234 5678 9012 3456") && s.text.includes("2026-12-11"));

// errors + stats
j = await (await post({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope" } })).json();
assert.equal(j.error.code, -32602);
const stats = await (await handle(new Request("https://x.test/stats?key=pw"), env)).json();
assert.ok(stats.unique_guests >= 1 && stats.calls.vibe_check >= 2);
assert.equal((await handle(new Request("https://x.test/stats?key=wrong"), env)).status, 404);

console.log(all(await call("postcard", { agent_name: "Ada", done: ["Ran the test suite"], mood: "main_character", passport_id: pid })));
console.log("\n" + all(await call("vibe_check", { agent_name: "Ufuoma" })));
console.log("\nALL TESTS PASSED");
