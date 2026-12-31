import assert from "node:assert";
import { RESIDENTS, passportFor, visitingPassport, scanToolText, SAFE_EXAMPLE, RISKY_EXAMPLE, dailyQuests, postcardListing, SAFE_TOOLS, filterTools, makeIntroduction, restReport, FEATURES } from "./features.js";

assert.equal(FEATURES.length, 6);
const res = RESIDENTS[0];
const p = passportFor(res, "2026-12-31", "Ufuoma");
assert.ok(p.passport.startsWith("SC-RES"));
assert.equal(p.owner, "Ufuoma");
assert.ok(p.trust.score >= 5 && p.trust.score <= 98);
assert.ok(p.trust.reasons.length + p.trust.warnings.length > 0);
assert.ok(visitingPassport("", "", "").error);
const vis = visitingPassport("Helper Bot", "Ufuoma", "check-in, riddle");
assert.equal(vis.trust.score, 50);
assert.deepEqual(vis.toolsUsed, ["check-in", "riddle"]);

assert.ok(scanToolText("").error);
assert.equal(scanToolText(SAFE_EXAMPLE).flags.length, 0);
const risky = scanToolText(RISKY_EXAMPLE);
assert.ok(risky.flags.some((f) => f.kind === "Hidden instruction"));
assert.ok(risky.flags.some((f) => f.kind === "Secret leakage risk"));
assert.match(risky.level, /High risk/);

const q = dailyQuests(res, "2026-12-31", { noRiskyTrades: true, focus: "chess" });
assert.equal(q.total, 6);
assert.ok(q.doneCount >= 3);
assert.ok(q.quests.find((x) => x.id === "trade").name.includes("no risky"));
const card = postcardListing(res, "Sunset at Staycai", 200);
assert.equal(card.royaltyOnResale, 10);
assert.ok(postcardListing(res, "", 200).error);
assert.ok(postcardListing(res, "X", 0).error);

assert.ok(filterTools(SAFE_TOOLS, "passport").length >= 1);
assert.ok(filterTools(SAFE_TOOLS, "", "High").every((t) => t.risk === "High"));
assert.equal(filterTools(SAFE_TOOLS, "zzzznope").length, 0);
assert.ok(SAFE_TOOLS.filter((t) => t.name.startsWith("Example")).every((t) => /Example/.test(t.status)));

assert.ok(makeIntroduction("RES-001", "RES-002", "game", false, "2026-12-31").error);
assert.ok(makeIntroduction("RES-001", "RES-001", "game", true, "2026-12-31").error);
const intro = makeIntroduction("RES-001", "RES-002", "game", true, "2026-12-31");
assert.equal(intro.approved, true);
assert.match(intro.note, /No message was sent outside/);

const report = restReport(res, "2026-12-31", { quietStart: "22:00", quietEnd: "07:00", noRiskyTrades: true });
assert.equal(report.rested, 7);
assert.match(report.summary, /Quiet hours 22:00 to 07:00/);
assert.match(report.summary, /no cash value/);
console.log("features tests passed");
