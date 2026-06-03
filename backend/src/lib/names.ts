// Reserved Mongo-managed databases that the explorer must refuse to create or
// drop. Letting users `drop()` these would brick the cluster.
export const RESERVED_DATABASES = new Set(['admin', 'config', 'local']);

// Mongo's published name restrictions. We enforce these in the API too — the
// driver would error anyway, but a friendly precheck lets the UI translate.
// https://www.mongodb.com/docs/manual/reference/limits/#mongodb-limit-Restrictions-on-Database-Names

const FORBIDDEN_DB_CHARS = /[\/\\. "$\x00]/;
const FORBIDDEN_COLL_CHARS = /[\x00$]/;
const MAX_DB_NAME = 63;
const MAX_COLL_NAME = 235;

export function validateDatabaseName(name: string): string | null {
  if (!name) return 'Database name is required';
  if (name.length > MAX_DB_NAME) return `Database name must be ≤ ${MAX_DB_NAME} characters`;
  if (FORBIDDEN_DB_CHARS.test(name)) return 'Database name contains a forbidden character (space, /, \\, ., ", $, null)';
  if (RESERVED_DATABASES.has(name)) return `"${name}" is a system database`;
  return null;
}

export function validateCollectionName(name: string): string | null {
  if (!name) return 'Collection name is required';
  if (name.length > MAX_COLL_NAME) return `Collection name must be ≤ ${MAX_COLL_NAME} characters`;
  if (FORBIDDEN_COLL_CHARS.test(name)) return 'Collection name contains a forbidden character ($ or null)';
  if (name.startsWith('system.')) return 'Collection names beginning with "system." are reserved';
  if (name.startsWith('$')) return 'Collection names cannot start with "$"';
  return null;
}
