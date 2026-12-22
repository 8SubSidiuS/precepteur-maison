import { z } from 'zod';
type Schema = z.core.JSONSchema.JSONSchema;

/** Declare selectors directly for clients that build forms from properties.
 * Branches still reject fields belonging to another recipe. */
function exposeSelector(node: Schema) {
  const branches = node.oneOf ?? node.anyOf;
  if (
    !branches?.length ||
    !branches.every((s) => s.type === 'object' && s.properties && s.additionalProperties === false)
  )
    return;
  const selector = ['kind', 'type', 'mode', 'model', 'operation'].find((key) =>
    branches.every((s) => {
      const v = s.properties?.[key];
      return typeof v === 'object' && typeof v.const === 'string';
    })
  );
  if (!selector) return;
  const properties: Record<string, Schema> = {};
  const keys = new Set(branches.flatMap((s) => Object.keys(s.properties!)));
  const shared = new Set<string>();
  for (const key of keys) {
    const fields = branches.flatMap((s) => {
      const f = s.properties![key];
      return typeof f === 'object' ? [f] : [];
    });
    if (!fields.length) return;
    const unique = [...new Map(fields.map((f) => [JSON.stringify(f), f])).values()];
    if (key === selector) {
      properties[key] = { type: 'string', enum: fields.map((f) => f.const as string) };
      continue;
    }
    if (unique.length === 1) {
      properties[key] = unique[0];
      shared.add(key);
    } else if (unique.every((f) => f.enum?.every((v) => typeof v === 'string'))) {
      properties[key] = { type: 'string', enum: [...new Set(unique.flatMap((f) => f.enum!))] };
    } else {
      const type = unique[0].type;
      properties[key] = type && unique.every((f) => f.type === type) ? { type } : {};
    }
  }
  const required =
    branches[0].required?.filter((key) => branches.every((s) => s.required?.includes(key))) ?? [];
  for (const s of branches) {
    s.propertyNames = { enum: Object.keys(s.properties!) };
    delete s.additionalProperties;
    s.properties = Object.fromEntries(Object.entries(s.properties!).filter(([key]) => !shared.has(key)));
  }
  node.type = 'object';
  node.properties = properties;
  node.required = required;
  node.additionalProperties = false;
}
export function visualToolSchema(schema: z.ZodType) {
  const json = z.toJSONSchema(schema, { target: 'draft-7', io: 'input', reused: 'inline' });
  function visit(n: Schema | boolean) {
    if (typeof n === 'boolean') return;
    for (const field of Object.values(n.properties ?? {})) visit(field);
    if (n.items && !Array.isArray(n.items)) visit(n.items);
    for (const v of n.oneOf ?? n.anyOf ?? []) visit(v);
    exposeSelector(n);
  }
  visit(json);
  // Claude accepts a flat object at the tool boundary. Keep each mode's exact
  // required and forbidden fields using draft-7 conditionals below that object.
  const branches=json.oneOf ?? json.anyOf;
  if (branches?.length && json.properties?.mode) {
    let remaining: Schema = {not:{}};
    for (const branch of [...branches].reverse()) {
      const mode=branch.properties?.mode;
      if (!mode || typeof mode!=='object' || typeof mode.const!=='string')
        throw new Error('Sélecteur de mode invalide.');
      remaining={if:{properties:{mode:{const:mode.const}},required:['mode']},then:branch,else:remaining};
    }
    delete json.oneOf;
    delete json.anyOf;
    Object.assign(json,remaining);
  }
  return json;
}
