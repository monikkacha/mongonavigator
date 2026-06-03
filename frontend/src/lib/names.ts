// Client-side mirror of backend/src/lib/names.ts. Reused for live validation
// in the create-database / create-collection dialogs. The backend re-runs the
// same checks — this is purely for the immediate red-underline UX.

export const RESERVED_DATABASES = new Set(['admin', 'config', 'local']);

const FORBIDDEN_DB_CHARS = /[\/\\. "$\x00]/;
const FORBIDDEN_COLL_CHARS = /[\x00$]/;

export function validateDatabaseName(name: string): string | null {
  if (!name) return null; // empty is "not yet typed", not invalid
  if (name.length > 63) return 'Database names must be ≤ 63 characters';
  if (FORBIDDEN_DB_CHARS.test(name)) return 'Spaces, /, \\, ., ", $ and null bytes are not allowed';
  if (RESERVED_DATABASES.has(name)) return `"${name}" is a system database`;
  return null;
}

export function validateCollectionName(name: string): string | null {
  if (!name) return null;
  if (name.length > 235) return 'Collection names must be ≤ 235 characters';
  if (FORBIDDEN_COLL_CHARS.test(name)) return '$ and null bytes are not allowed';
  if (name.startsWith('system.')) return '"system." prefix is reserved';
  if (name.startsWith('$')) return 'Cannot start with $';
  return null;
}
