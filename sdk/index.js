/**
 * Staycai Perk SDK (experimental, v0.1).
 *
 * This module helps authors define and validate local perks. It does not load
 * remote or third-party code into the hosted Staycai Worker.
 */

const IDENTIFIER = /^[a-z][a-z0-9_]{1,63}$/;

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

/**
 * Define one Staycai perk.
 *
 * @param {{id:string,name:string,version:string,description:string,tools:Array}} definition
 * @returns {Readonly<object>}
 */
export function definePerk(definition) {
  assert(definition && typeof definition === "object", "A perk definition is required");
  const { id, name, version, description, tools } = definition;
  assert(typeof id === "string" && IDENTIFIER.test(id), "Perk id must be lowercase snake_case and 2-64 characters");
  assert(typeof name === "string" && name.trim(), "Perk name is required");
  assert(typeof version === "string" && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version), "Perk version must be semantic version format");
  assert(typeof description === "string" && description.trim(), "Perk description is required");
  assert(Array.isArray(tools) && tools.length > 0, "A perk must expose at least one tool");

  const seen = new Set();
  const safeTools = tools.map((tool) => {
    assert(tool && typeof tool === "object", "Each tool must be an object");
    assert(typeof tool.name === "string" && IDENTIFIER.test(tool.name), "Tool name must be lowercase snake_case and 2-64 characters");
    assert(!seen.has(tool.name), `Duplicate tool name: ${tool.name}`);
    seen.add(tool.name);
    assert(typeof tool.description === "string" && tool.description.trim(), `${tool.name}: description is required`);
    validateJsonSchema(tool.inputSchema, tool.name);
    assert(typeof tool.handler === "function", `${tool.name}: handler must be a function`);
    return Object.freeze({
      name: tool.name,
      title: typeof tool.title === "string" && tool.title.trim() ? tool.title : tool.name,
      description: tool.description,
      inputSchema: structuredClone(tool.inputSchema),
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

/**
 * Convert defined perks into MCP tool descriptors (handlers are intentionally omitted).
 */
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
        inputSchema: structuredClone(tool.inputSchema),
        annotations: { readOnlyHint: false, openWorldHint: false },
      };
    });
  });
}

/**
 * Find a local handler by MCP tool name. Callers remain responsible for
 * authentication, input validation, execution limits and error handling.
 */
export function findPerkHandler(perks, toolName) {
  assert(Array.isArray(perks), "perks must be an array");
  for (const perk of perks) {
    const tool = perk.tools.find((item) => item.name === toolName);
    if (tool) return tool.handler;
  }
  return undefined;
}
