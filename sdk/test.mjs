import assert from "node:assert/strict";
import { definePerk, toMcpTools, findPerkHandler, createRegistry } from "./index.js";

const perk = definePerk({
  id: "test_perk",
  name: "Test Perk",
  version: "0.1.0",
  description: "SDK test fixture",
  tools: [{
    name: "test_perk_echo",
    title: "Echo",
    description: "Echoes a message",
    inputSchema: { type: "object", properties: { message: { type: "string" } }, required: ["message"] },
    annotations: { readOnlyHint: true, openWorldHint: false },
    async handler(args, context) { return { content: [{ type: "text", text: String(args.message) }], contextSeen: !!context.test }; }
  }]
});
assert.equal(perk.id, "test_perk");
assert.equal(toMcpTools([perk])[0].name, "test_perk_echo");
assert.equal(toMcpTools([perk])[0].annotations.readOnlyHint, true);
assert.equal(typeof findPerkHandler([perk], "test_perk_echo"), "function");
assert.equal(findPerkHandler([perk], "missing"), undefined);
assert.throws(() => definePerk({ ...perk, id: "Invalid ID" }), /Perk id/);
assert.throws(() => toMcpTools([perk, perk]), /Duplicate MCP tool name/);
assert.throws(() => createRegistry([perk, perk]), /Duplicate perk id/);
const registry = createRegistry([perk]);
assert.equal(registry.hasTool("test_perk_echo"), true);
assert.equal(registry.hasTool("missing"), false);
assert.equal(registry.getTool("test_perk_echo").perkId, "test_perk");
assert.deepEqual(registry.getPerks()[0].tools, ["test_perk_echo"]);
const output = await registry.callTool("test_perk_echo", { message: "works" }, { test: true });
assert.equal(output.content[0].text, "works");
assert.equal(output.contextSeen, true);
assert.equal(await registry.callTool("missing"), undefined);
assert.throws(() => createRegistry([{ ...perk, tools: [{ ...perk.tools[0], name: "bad name" }] }]), /Tool name/);
console.log("PERK SDK TESTS PASSED");
