/** Shared inert JSON encoding. Browser-safe; no authority, IO or provider permission. */
export class AuthorizedPreparationError extends Error {
  constructor() { super('La préparation autorisée locale est invalide ou ne correspond plus à sa source.'); this.name = 'AuthorizedPreparationError'; }
}
const refuse = (): never => { throw new AuthorizedPreparationError(); };

/** Inert, bounded, private copies BEFORE validation/await; no getters/toJSON run. */
export function captureAuthorizedJson<T>(raw: T): T {
  const ancestors = new Set<object>(); let nodes = 0, units = 0;
  function visit(value: unknown, depth: number): unknown {
    if (++nodes > 30_000 || depth > 28) return refuse();
    if (typeof value === 'string') { units += value.length; if (units > 262_144) return refuse(); return value; }
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
    if (!value || typeof value !== 'object' || ancestors.has(value) || Object.getOwnPropertySymbols(value).length) return refuse();
    const array = Array.isArray(value), proto = Object.getPrototypeOf(value);
    if (proto !== (array ? Array.prototype : Object.prototype) && !(proto === null && !array)) return refuse();
    const descriptors = Object.getOwnPropertyDescriptors(value), keys = Object.keys(descriptors);
    if (array && (keys.length !== value.length + 1 || value.length > 12_000)) return refuse();
    ancestors.add(value);
    try {
      const result: Record<string, unknown> | unknown[] = array ? [] : {};
      for (const key of keys) {
        if (array && key === 'length') continue;
        units += key.length; if (units > 262_144) return refuse();
        const field = descriptors[key];
        if (['__proto__', 'constructor', 'prototype', 'toJSON'].includes(key) || !field.enumerable || !('value' in field)
          || (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length))) return refuse();
        Object.defineProperty(result, key, { value: visit(field.value, depth + 1), enumerable: true });
      }
      return Object.freeze(result);
    } finally { ancestors.delete(value); }
  }
  return visit(raw, 0) as T;
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const fields = value as Record<string, unknown>;
    return `{${Object.keys(fields).sort().map(key => `${JSON.stringify(key)}:${canonical(fields[key])}`).join(',')}}`;
  }
  if (Object.is(value, -0)) return '-0';
  const text = JSON.stringify(value); if (typeof text !== 'string') return refuse(); return text;
}
/** Versioned code-unit ordering, exact strings, -0 preserved; never locale sorting. */
export function authorizedCanonicalJson(value: unknown): string { return canonical(captureAuthorizedJson(value)); }
