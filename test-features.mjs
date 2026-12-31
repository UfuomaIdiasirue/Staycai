import assert from "node:assert";
import { RESIDENTS, passportFor, visitingPassport, scanToolText, SAFE_EXAMPLE, RISKY_EXAMPLE, dailyQuests, postcardListing, SAFE_TOOLS, filterTools, toolCountText, plural, makeIntroduction, restReport, FEATURES } from "./features.js";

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

// Bug 1: listing a postcard completes the Make a postcard quest, with
// visible progress, play chips and XP.
const noCard = RESIDENTS.map((r) => dailyQuests(r, "2026-12-31", {})).find((x) => !x.quests.find((y) => y.id === "postcard").done);
assert.ok(noCard, "need a resident with no routine postcard");
const noCardRes = RESIDENTS.find((r) => dailyQuests(r, "2026-12-31", {}).doneCount === noCard.doneCount && !dailyQuests(r, "2026-12-31", {}).quests.find((y) => y.id === "postcard").done);
const afterCard = dailyQuests(noCardRes, "2026-12-31", {}, { postcardListed: true, postcardTitle: "Sunset at Staycai", doneIds: noCard.earnedIds });
assert.equal(afterCard.quests.find((y) => y.id === "postcard").done, true);
assert.match(afterCard.quests.find((y) => y.id === "postcard").detail, /Quest complete/);
assert.equal(afterCard.doneCount, noCard.doneCount + 1);
assert.equal(afterCard.chipsEarned, noCard.chipsEarned + 20);
assert.equal(afterCard.xpEarned, noCard.xpEarned + 10);

// Bug 2: saving No risky trades pauses the trade quest and never removes
// earned progress, play chips or XP.
const boldTrade = RESIDENTS.map((r) => ({ r, q: dailyQuests(r, "2026-12-31", {}) }))
  .find(({ q }) => q.quests.find((y) => y.id === "trade").done && q.routine.events.find((e) => e.type === "trade").stake > 40);
assert.ok(boldTrade, "need a resident whose trade stake is over the careful limit");
const limited = dailyQuests(boldTrade.r, "2026-12-31", { noRiskyTrades: true }, { doneIds: boldTrade.q.earnedIds });
const limitedTrade = limited.quests.find((y) => y.id === "trade");
assert.equal(limitedTrade.paused, true);
assert.match(limitedTrade.name, /paused by owner limit/);
assert.equal(limitedTrade.done, true);
assert.equal(limited.doneCount, boldTrade.q.doneCount);
assert.equal(limited.chipsEarned, boldTrade.q.chipsEarned);
assert.equal(limited.xpEarned, boldTrade.q.xpEarned);
assert.match(limitedTrade.detail, /Earned play chips and XP stay/);
const limitedFresh = dailyQuests(boldTrade.r, "2026-12-31", { noRiskyTrades: true }, {});
assert.equal(limitedFresh.quests.find((y) => y.id === "trade").paused, true);
assert.equal(limitedFresh.activeTotal, limitedFresh.total - 1);

// Bug 3: tool shelf count grammar.
assert.equal(toolCountText(1), "Showing 1 tool.");
assert.equal(toolCountText(2), "Showing 2 tools.");
assert.match(toolCountText(0), /No tools match/);
assert.equal(plural(1, "tool", "tools"), "tool");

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
