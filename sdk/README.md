# Staycai Perk SDK (experimental)

The Perk SDK is an early developer helper for defining local Staycai-compatible perks. It provides a consistent shape for perk metadata, MCP tool descriptors and local handlers.

**Status:** experimental v0.1. The SDK is not yet a stable public API, and the hosted Staycai service does not dynamically install third-party perks. Review the code and test it locally before relying on it.

## Requirements
- Node.js 20 or later.
- An ES module project.

## Define a perk

```js
import { definePerk, toMcpTools, findPerkHandler } from "../sdk/index.js";

const helloPerk = definePerk({
  id: "hello_world",
  name: "Hello World",
  version: "0.1.0",
  description: "A minimal example perk.",
  tools: [
    {
      name: "hello_world_greet",
      title: "Say hello",
      description: "Returns a greeting for the supplied name.",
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
const toolDefinitions = toMcpTools(perks);
const handler = findPerkHandler(perks, "hello_world_greet");
```

## API

### `definePerk(definition)`
Validates the perk metadata and tool definitions, then returns a frozen perk object.

Required fields:
- `id`: lowercase snake_case identifier, 2 to 64 characters.
- `name`: human-readable perk name.
- `version`: semantic version.
- `description`: short explanation.
- `tools`: one or more tool definitions.

Each tool needs a unique `name`, `description`, JSON Schema `inputSchema`, and async or sync `handler(args, context)` function.

### `toMcpTools(perks)`
Returns MCP-compatible tool descriptors. Handler functions are not included in the descriptors sent to clients.

### `findPerkHandler(perks, toolName)`
Returns the local handler for a tool name, or `undefined` if no tool matches.

## Handler contract

A handler receives `args` and may optionally receive a host-provided `context`. It should return an MCP tool result, for example:

```js
return { content: [{ type: "text", text: "Done." }] };
```

The host application must validate arguments, apply execution time and resource limits, handle errors, and decide which perks are trusted and enabled. Do not treat a schema as a security boundary.

## Security model and current limits

- Perks are ordinary local JavaScript code. They execute with the permissions of the process that imports them.
- Do not load untrusted third-party code into a production Worker.
- Do not put secrets in perk source, logs, examples or tool output.
- Validate and bound all user- and agent-provided input.
- Network access, storage, permissions, sandboxing, installation and remote distribution are deliberately outside this v0.1 helper.
- The current hosted Staycai Worker does not automatically discover or execute community packages.

## Roadmap to a stable SDK

1. Gather feedback from developers using the local definition helper.
2. Agree a versioned manifest and compatibility policy.
3. Add contract tests and a reference perk.
4. Design a sandbox and permission model before considering third-party runtime loading.
5. Publish a stable package only after API and security review.

Please open an issue before building against this experimental API.
