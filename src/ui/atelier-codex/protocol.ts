export const limits = {
  source: 10_000,
  text: 500,
  label: 80,
  input: 120,
  items: 40,
  actions: 100,
  startupMs: 8_000,
  actionMs: 1_000,
} as const;

export type Item =
  | { id: number; kind: 'text'; text: string }
  | { id: number; kind: 'button' | 'input'; text: string };

export type Request =
  | { kind: 'run'; source: string }
  | { kind: 'action'; id: number; value?: string };

export type Response =
  | { kind: 'view'; items: Item[] }
  | { kind: 'error'; text: string; line?: number };

export function isResponse(value: unknown): value is Response {
  if (!value || typeof value !== 'object' || !('kind' in value)) return false;
  if (value.kind === 'error') {
    return 'text' in value && typeof value.text === 'string' && value.text.length <= limits.text &&
      (!('line' in value) || value.line === undefined ||
        typeof value.line === 'number' && Number.isSafeInteger(value.line) && value.line >= 1 && value.line <= limits.source + 1);
  }
  if (value.kind !== 'view' || !('items' in value) || !Array.isArray(value.items) || value.items.length > limits.items) return false;
  const ids = new Set<number>();
  return value.items.every(item => {
    if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || ids.has(item.id)) return false;
    ids.add(item.id);
    if (typeof item.text !== 'string') return false;
    if (item.kind === 'text') return item.text.length <= limits.text;
    return (item.kind === 'button' || item.kind === 'input') && item.text.length > 0 && item.text.length <= limits.label;
  });
}
