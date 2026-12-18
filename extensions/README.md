# Staycai extension architecture

Staycai uses a registry-based extension architecture. Each perk is a versioned module that contributes MCP tool descriptors and local handler functions.

## Current architecture

- **Core perks:** built into `worker.js` and registered as the core pack.
- **Arcade and Trading Floor:** separately maintained built-in packs, registered with the same contract.
- **Community extensions:** imported through `extensions/index.js` and registered at startup.
- **Perk SDK:** validates perk metadata and tool contracts, builds the MCP tool list and dispatches calls to local handlers.

The same registry serves both `tools/list` and `tools/call`, preventing the public tool catalogue and handler lookup from drifting apart.

## Add a community extension

1. Create a JavaScript module that exports a perk definition created with `definePerk()`.
2. Give the perk a unique lowercase snake_case ID and version.
3. Give every tool a unique lowercase snake_case name, a JSON Schema object input schema, a clear description and a handler.
4. Add the module to `extensions/index.js`.
5. Add tests for successful calls, invalid inputs, errors and any external side effects.
6. Open a pull request and explain permissions, network access, data storage and privacy implications.

See `examples/hello-perk.js` for a minimal module.

## Trust and execution model

**Only code reviewed and included in the deployed source is loaded.** Extension modules execute in the same Worker process and have the permissions available to that Worker. They are not sandboxed.

The registry does not fetch packages, load arbitrary URLs, evaluate strings or install code dynamically. Do not add an untrusted extension to the production import list. A future marketplace would require a separate isolation design, capability permissions, resource limits, provenance checks and a security review before remote execution is considered.

## Handler contract

A handler receives `(args, context)` and returns an MCP tool result:

```js
return { content: [{ type: "text", text: "Hello from a community perk." }] };
```

The host remains responsible for input validation, output limits, error handling, authentication, rate limits and execution policy. JSON Schema describes inputs but is not a security boundary.

## Compatibility

The SDK is experimental. The current Worker uses the SDK internally to register built-in packs. Public stability guarantees will be introduced only after feedback and compatibility tests.
