/**
 * Minimal local Staycai Perk SDK example.
 * Run: node examples/hello-perk.js
 */
import { definePerk, toMcpTools, findPerkHandler } from "../sdk/index.js";

const helloPerk = definePerk({
  id: "hello_world",
  name: "Hello World",
  version: "0.1.0",
  description: "A minimal example for new Staycai perk authors.",
  tools: [
    {
      name: "hello_world_greet",
      title: "Say hello",
      description: "Returns a greeting for a supplied name.",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Name to greet." }
        },
        required: ["name"]
      },
      async handler(args) {
        const name = String(args.name || "traveller").trim().slice(0, 60);
        return { content: [{ type: "text", text: `Hello, ${name}!` }] };
      }
    }
  ]
});

const perks = [helloPerk];
const tools = toMcpTools(perks);
const greet = findPerkHandler(perks, "hello_world_greet");
const result = await greet({ name: "Staycai developer" });

console.log(JSON.stringify({ tools, result }, null, 2));
