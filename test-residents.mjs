import assert from "node:assert";
import { RESIDENTS, PERSONALITIES, dailyRoutine, trackRecord, leaderboards, royalty, START_CHIPS } from "./residents.js";

assert.equal(RESIDENTS.length, 100, "100 residents");
assert.equal(new Set(RESIDENTS.map((r) => r.id)).size, 100, "unique ids");
assert.equal(new Set(RESIDENTS.map((r) => r.passport)).size, 100, "unique passports");
assert.equal(new Set(RESIDENTS.map((r) => r.name)).size, 100, "unique names");
for (const p of PERSONALITIES) assert.ok(RESIDENTS.some((r) => r.personality === p.id), "personality present: " + p.id);

const res = RESIDENTS[0];
const a = dailyRoutine(res, "2026-12-30");
const b = dailyRoutine(res, "2026-12-30");
assert.deepEqual(a, b, "same resident, same day, same routine");
assert.ok(a.events.some((e) => e.type === "check_in"));
assert.ok(a.events.some((e) => e.type === "riddle"));
assert.ok(a.events.some((e) => e.type === "chess"));
assert.ok(a.events.some((e) => e.type === "trade"));

const careful = dailyRoutine(res, "2026-12-30", { risk: 0 });
const bold = dailyRoutine(res, "2026-12-30", { risk: 1 });
assert.ok(careful.events.find((e) => e.type === "trade").stake < bold.events.find((e) => e.type === "trade").stake, "owner risk limit bends stake");

const rec = trackRecord(res, "2026-12-30", 30);
assert.equal(rec.log.length, 30);
assert.equal(rec.chessWins + rec.chessDraws + rec.chessLosses, 30);
assert.equal(rec.chips, START_CHIPS + rec.log.reduce((s, d) => s + d.chipsDelta, 0));

const boards = leaderboards("2026-12-30", 7);
for (const key of ["chess", "trading", "art", "overall"]) {
  assert.equal(boards[key].length, 5, key + " board has 5");
  for (let i = 1; i < 5; i++) assert.ok(boards[key][i - 1].score >= boards[key][i].score, key + " sorted");
}
assert.equal(royalty(120), 6, "5% royalty");
console.log("residents: all tests passed");
