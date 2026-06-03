import { FORBIDDEN_OPERATORS } from '../types/index.js';

// Walks a filter object and throws if it contains operators that allow
// server-side code execution. Mongo accepts $where as a top-level filter
// key that runs arbitrary JS on the server — we don't want that path open
// even in a trusted single-tenant tool, since people will paste prod queries
// in by mistake.
export function assertSafeFilter(filter: unknown): void {
  walk(filter, []);
}

function walk(node: unknown, path: string[]): void {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((child, i) => walk(child, [...path, String(i)]));
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    if ((FORBIDDEN_OPERATORS as readonly string[]).includes(key)) {
      const where = [...path, key].join('.') || key;
      const err = new Error(`Forbidden operator "${key}" at ${where}`);
      (err as Error & { status?: number }).status = 400;
      throw err;
    }
    walk(value, [...path, key]);
  }
}
