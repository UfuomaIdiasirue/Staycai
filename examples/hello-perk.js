/**
 * Minimal Staycai Perk SDK example.
 * Run: node examples/hello-perk.js
 */
import { definePerk, createRegistry } from "../sdk/index.js";

export const helloPerk = definePerk({
  id: "hello_world",
  name: "Hello World",
  version: "0.1.0",
  description: "A minimal example for new Staycai perk authors.",
  tools: [{
    name: "hello_world_greet",
    title: "Say hello",
    description: "Returns a greeting for a supplied name.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "Name to greet." } },
      required: ["name"]
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    async handler(args) {
      const name = String(args.name || "traveller").trim().slice(0, 60);
      return { content: [{ type: "text", text: `Hello, ${name}!` }] };
    }
  }]
});

const registry = createRegistry([helloPerk]);
const result = await registry.callTool("hello_world_greet", { name: "Staycai developer" });
console.log(JSON.stringify({ tools: registry.listTools(), result }, null, 2));
