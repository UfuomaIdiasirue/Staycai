import assert from "node:assert/strict";
import { definePerk, toMcpTools, findPerkHandler } from "./index.js";

const perk = definePerk({
  id: "test_perk",
  name: "Test Perk",
  version: "0.1.0",
  description: "SDK test fixture",
  tools: [{
    name: "test_perk_echo",
    description: "Echoes a message",
    inputSchema: { type: "object", properties: { message: { type: "string" } }, required: ["message"] },
    async handler(args) { return { content: [{ type: "text", text: String(args.message) }] }; }
  }]
});
assert.equal(perk.id, "test_perk");
assert.equal(toMcpTools([perk])[0].name, "test_perk_echo");
assert.equal(typeof findPerkHandler([perk], "test_perk_echo"), "function");
assert.equal(findPerkHandler([perk], "missing"), undefined);
assert.throws(() => definePerk({ ...perk, id: "Invalid ID" }), /Perk id/);
assert.throws(() => toMcpTools([perk, perk]), /Duplicate MCP tool name/);
const output = await findPerkHandler([perk], "test_perk_echo")({ message: "works" });
assert.equal(output.content[0].text, "works");
console.log("PERK SDK TESTS PASSED");
