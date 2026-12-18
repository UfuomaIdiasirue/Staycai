/**
 * Staycai Perk SDK (experimental, v0.2).
 *
 * Perks are trusted, locally imported JavaScript modules. This SDK does not
 * download, install, sandbox or execute remote third-party code.
 */
const IDENTIFIER = /^[a-z][a-z0-9_]{1,63}$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function assert(condition, message) {
  if (!condition) throw new TypeError(message);
}

function validateJsonSchema(schema, label) {
  assert(schema && typeof schema === "object" && !Array.isArray(schema), `${label}: inputSchema must be an object`);
  assert(schema.type === "object", `${label}: inputSchema.type must be "object"`);
  if (schema.properties !== undefined) {
    assert(schema.properties && typeof schema.properties === "object" && !Array.isArray(schema.properties), `${label}: inputSchema.properties must be an object`);
  }
  if (schema.required !== undefined) {
    assert(Array.isArray(schema.required) && schema.required.every((key) => typeof key === "string"), `${label}: inputSchema.required must be an array of strings`);
  }
}

function clone(value) {
  return structuredClone(value);
}

/** Validate and freeze a single perk definition. */
export function definePerk(definition) {
  assert(definition && typeof definition === "object" && !Array.isArray(definition), "A perk definition is required");
  const { id, name, version, description, tools } = definition;
  assert(typeof id === "string" && IDENTIFIER.test(id), "Perk id must be lowercase snake_case and 2-64 characters");
  assert(typeof name === "string" && name.trim(), "Perk name is required");
  assert(typeof version === "string" && SEMVER.test(version), "Perk version must be semantic version format");
  assert(typeof description === "string" && description.trim(), "Perk description is required");
  assert(Array.isArray(tools) && tools.length > 0, "A perk must expose at least one tool");

  const seen = new Set();
  const safeTools = tools.map((tool) => {
    assert(tool && typeof tool === "object" && !Array.isArray(tool), "Each tool must be an object");
    assert(typeof tool.name === "string" && IDENTIFIER.test(tool.name), "Tool name must be lowercase snake_case and 2-64 characters");
    assert(!seen.has(tool.name), `Duplicate tool name: ${tool.name}`);
    seen.add(tool.name);
    assert(typeof tool.description === "string" && tool.description.trim(), `${tool.name}: description is required`);
    validateJsonSchema(tool.inputSchema, tool.name);
    assert(typeof tool.handler === "function", `${tool.name}: handler must be a function`);
    if (tool.annotations !== undefined) {
      assert(tool.annotations && typeof tool.annotations === "object" && !Array.isArray(tool.annotations), `${tool.name}: annotations must be an object`);
    }
    return Object.freeze({
      name: tool.name,
      title: typeof tool.title === "string" && tool.title.trim() ? tool.title : tool.name,
      description: tool.description,
      inputSchema: clone(tool.inputSchema),
      ...(tool.annotations ? { annotations: Object.freeze({ ...tool.annotations }) } : {}),
      handler: tool.handler,
    });
  });

  return Object.freeze({
    id,
    name: name.trim(),
    version,
    description: description.trim(),
    tools: Object.freeze(safeTools),
  });
}

/** Convert perks into MCP tool descriptors. Executable handlers are never exposed. */
export function toMcpTools(perks) {
  assert(Array.isArray(perks), "perks must be an array");
  const names = new Set();
  return perks.flatMap((perk) => {
    assert(perk && Array.isArray(perk.tools), "Every item must be created with definePerk()");
    return perk.tools.map((tool) => {
      assert(!names.has(tool.name), `Duplicate MCP tool name: ${tool.name}`);
      names.add(tool.name);
      return {
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: clone(tool.inputSchema),
        annotations: tool.annotations ? { ...tool.annotations } : { readOnlyHint: false, openWorldHint: false },
      };
    });
  });
}

/** Create an immutable registry from trusted, locally imported perk definitions. */
export function createRegistry(definitions = []) {
  assert(Array.isArray(definitions), "Perk definitions must be an array");
  const perks = definitions.map(definePerk);
  const ids = new Set();
  const toolMap = new Map();

  for (const perk of perks) {
    assert(!ids.has(perk.id), `Duplicate perk id: ${perk.id}`);
    ids.add(perk.id);
    for (const tool of perk.tools) {
      assert(!toolMap.has(tool.name), `Duplicate MCP tool name: ${tool.name}`);
      toolMap.set(tool.name, Object.freeze({ perkId: perk.id, tool }));
    }
  }

  const publicPerks = Object.freeze(perks);
  return Object.freeze({
    getPerks() {
      return publicPerks.map(({ id, name, version, description, tools }) => ({
        id, name, version, description, tools: tools.map(({ name: toolName }) => toolName),
      }));
    },
    listTools() {
      return toMcpTools(publicPerks);
    },
    hasTool(name) {
      return toolMap.has(name);
    },
    getTool(name) {
      const entry = toolMap.get(name);
      if (!entry) return undefined;
      const { tool, perkId } = entry;
      return { perkId, name: tool.name, title: tool.title, description: tool.description, inputSchema: clone(tool.inputSchema) };
    },
    async callTool(name, args = {}, context = {}) {
      const entry = toolMap.get(name);
      if (!entry) return undefined;
      return entry.tool.handler(args, context);
    },
  });
}

/** Find a local handler by MCP tool name. */
export function findPerkHandler(perks, toolName) {
  assert(Array.isArray(perks), "perks must be an array");
  for (const perk of perks) {
    const tool = perk.tools.find((item) => item.name === toolName);
    if (tool) return tool.handler;
  }
  return undefined;
}
