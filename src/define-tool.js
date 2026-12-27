/**
 * Small stand-in for @deepseek-ai/dsh-tools' defineTool, so the plugin keeps
 * working when the host package is not resolvable from the profile's node_modules.
 * It compiles the author-side schema shape (per-property `required: true`) into
 * the JSON Schema the tool registry reads. Runtime argument validation is done
 * by execute() itself (we keep the surface small).
 */

function compilePropertyMap(map, path) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new Error(`${path} 必须是对象`);
  }
  const properties = {};
  const required = [];
  for (const [key, spec] of Object.entries(map)) {
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      throw new Error(`${path}.${key} 必须是 schema 对象`);
    }
    const { required: mark, ...rest } = spec;
    if (mark !== undefined && mark !== true) throw new Error(`${path}.${key}.required 只能是 true`);
    if (mark === true) required.push(key);
    properties[key] = compileValue(rest, `${path}.${key}`);
  }
  return required.length > 0 ? { properties, required } : { properties };
}

function compileValue(spec, path) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new Error(`${path} 必须是 schema 对象`);
  }
  const out = {};
  for (const [key, value] of Object.entries(spec)) {
    if (key === 'required') continue;
    if (key === 'properties') {
      const compiled = compilePropertyMap(value, `${path}.properties`);
      out.properties = compiled.properties;
      if (compiled.required) out.required = compiled.required;
      continue;
    }
    if (key === 'items') {
      out.items = compileValue(value, `${path}.items`);
      continue;
    }
    if (key === 'type' && value === 'json') continue; // annotation-only node
    out[key] = value;
  }
  return out;
}

export function defineToolCompat(options) {
  if (!options || typeof options !== 'object') throw new Error('defineTool: options 必须是对象');
  const { name, description, parameters, output, execute } = options;
  if (typeof name !== 'string' || !name) throw new Error('defineTool: name 必须是非空字符串');
  if (!output || typeof output !== 'object') throw new Error(`defineTool(${name}): 缺 output`);
  if (typeof output.render !== 'function') throw new Error(`defineTool(${name}): output.render 必须是函数`);
  if (typeof execute !== 'function') throw new Error(`defineTool(${name}): execute 必须是函数`);
  if (options.timeoutMs !== undefined && (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0)) {
    throw new Error(`defineTool(${name}): timeoutMs 必须是正数`);
  }
  const { properties, required } = compilePropertyMap(parameters || {}, 'parameters');
  const tool = {
    name,
    description,
    parameters: { type: 'object', properties, ...(required ? { required } : {}) },
    output: {
      schema: compileValue(output.schema || {}, 'schema'),
      render: output.render,
      ...(typeof output.presentationMeta === 'function' ? { presentationMeta: output.presentationMeta } : {}),
    },
    ...(options.deferLoading === true ? { deferLoading: true } : {}),
    ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    async execute(args, exec) {
      return execute(args, exec);
    },
  };
  if (typeof options.presentCall === 'function') tool.presentCall = options.presentCall;
  if (typeof options.presentResult === 'function') tool.presentResult = options.presentResult;
  if (typeof options.isConcurrencySafe === 'function') tool.isConcurrencySafe = options.isConcurrencySafe;
  return tool;
}
