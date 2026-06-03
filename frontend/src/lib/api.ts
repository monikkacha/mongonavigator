import { parseEjsonResponse, stringifyEjson } from './ejson';

export interface ConnectionMeta {
  id: string;
  name: string;
  readOnly: boolean;
  createdAt: number;
}

export interface DatabaseInfo {
  name: string;
  sizeOnDisk?: number;
  empty?: boolean;
}

export interface CollectionInfo {
  name: string;
  type: string;
}

export interface QueryResult {
  documents: Record<string, unknown>[];
  total: number;
  skip: number;
  limit: number;
}

// Shape returned by Mongo's collection.explain('executionStats'). The
// interesting fields live under executionStats and queryPlanner.winningPlan,
// but the structure is deeply nested and varies — we keep the full raw value
// and let the UI pluck what it needs.
export interface ExplainPlan {
  executionStats?: {
    nReturned?: number;
    totalDocsExamined?: number;
    totalKeysExamined?: number;
    executionTimeMillis?: number;
    [k: string]: unknown;
  };
  queryPlanner?: {
    winningPlan?: Record<string, unknown>;
    rejectedPlans?: unknown[];
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface GraphNode {
  id: string;
  collection: string;
  doc: Record<string, unknown>;
  isRoot?: boolean;
}
export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  field: string;
}

export interface IndexInfo {
  name: string;
  key: Record<string, 1 | -1 | 'text' | 'hashed'>;
  unique: boolean;
  sparse: boolean;
  ops: number | null;
  since: Date | null;
}

export interface FieldStats {
  field: string;
  presence: number;
  nullCount: number;
  types: Record<string, number>;
  topValues: { value: unknown; count: number }[];
  distinctCount: number;
}

export interface CollectionInsights {
  collection: string;
  database: string;
  sampleSize: number;
  totalEstimated: number;
  fields: FieldStats[];
}

export interface SearchHit {
  db: string;
  collection: string;
  field: string;
  doc: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Map known backend `code` values to human-readable messages. Anything not
// matched falls back to the original message.
const ERROR_TRANSLATIONS: Record<string, (msg: string) => string> = {
  EXISTS: (msg) => msg,
  RESERVED: (msg) => msg,
  CONFIRM_MISMATCH: () => 'Confirmation didn’t match. Type the exact name to proceed.',
  INVALID_NAME: (msg) => msg,
  READ_ONLY: () => 'This connection is read-only. Toggle it off to make changes.',
  VALIDATION: (msg) => msg,
  DuplicateKey: (msg) => `Duplicate key: ${msg}`,
  MONGO_11000: (msg) => `Duplicate key violation: ${msg}`,
  NamespaceExists: () => 'A collection with that name already exists.',
};

export function friendlyError(err: unknown): string {
  if (err instanceof ApiError) {
    const translator = err.code ? ERROR_TRANSLATIONS[err.code] : undefined;
    return translator ? translator(err.message) : err.message;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  parseAsEjson = false,
): Promise<T> {
  const init: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) {
    init.body = stringifyEjson(body);
  }
  const res = await fetch(`/api${path}`, init);
  const text = await res.text();
  if (!res.ok) {
    let message = res.statusText;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(text);
      if (parsed.error) message = parsed.error;
      if (typeof parsed.code === 'string') code = parsed.code;
    } catch {
      if (text) message = text;
    }
    throw new ApiError(res.status, message, code);
  }
  if (!text) return undefined as T;
  if (parseAsEjson) return parseEjsonResponse(text) as T;
  return JSON.parse(text) as T;
}

export const api = {
  connect: (input: { name: string; uri: string; readOnly: boolean }) =>
    request<ConnectionMeta>('POST', '/connections', input),
  testConnection: (uri: string) =>
    request<{ ok: true } | { ok: false; error: string }>('POST', '/connections/test', { uri }),
  listConnections: () => request<ConnectionMeta[]>('GET', '/connections'),
  disconnect: (id: string) => request<void>('DELETE', `/connections/${id}`),

  listDatabases: (connId: string) =>
    request<DatabaseInfo[]>('GET', `/connections/${connId}/databases`),
  listCollections: (connId: string, db: string) =>
    request<CollectionInfo[]>('GET', `/connections/${connId}/databases/${encodeURIComponent(db)}/collections`),

  createDatabase: (connId: string, body: { name: string; initialCollection: string }) =>
    request<{ name: string; initialCollection: string }>(
      'POST',
      `/connections/${connId}/databases`,
      body,
    ),
  deleteDatabase: (connId: string, db: string) =>
    request<void>(
      'DELETE',
      `/connections/${connId}/databases/${encodeURIComponent(db)}`,
      { confirmed: true, name: db },
    ),
  createCollection: (connId: string, db: string, name: string) =>
    request<{ name: string }>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections`,
      { name },
    ),
  deleteCollection: (connId: string, db: string, coll: string) =>
    request<void>(
      'DELETE',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}`,
      { confirmed: true, name: coll },
    ),

  query: (
    connId: string,
    db: string,
    coll: string,
    body: { filter?: unknown; sort?: Record<string, 1 | -1>; skip?: number; limit?: number },
  ) =>
    request<QueryResult>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/query`,
      body,
      true,
    ),
  explain: (
    connId: string,
    db: string,
    coll: string,
    body: { filter?: unknown; sort?: Record<string, 1 | -1>; skip?: number; limit?: number },
  ) =>
    request<ExplainPlan>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/explain`,
      body,
      true,
    ),
  insert: (connId: string, db: string, coll: string, doc: unknown) =>
    request<{ insertedId: unknown }>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/insert`,
      doc,
      true,
    ),
  update: (connId: string, db: string, coll: string, filter: unknown, replacement: unknown) =>
    request<{ matchedCount: number; modifiedCount: number }>(
      'PUT',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/update`,
      { filter, replacement },
      true,
    ),
  relations: (
    connId: string,
    db: string,
    coll: string,
    body: { docId: unknown; depth?: number; maxFanout?: number },
  ) =>
    request<{ nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean }>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/relations`,
      body,
      true,
    ),
  aggregate: (
    connId: string,
    db: string,
    coll: string,
    body: { pipeline: Record<string, unknown>[]; limit?: number },
  ) =>
    request<{ documents: Record<string, unknown>[]; returned: number; limit: number }>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/aggregate`,
      body,
      true,
    ),
  aggregateStages: (
    connId: string,
    db: string,
    coll: string,
    body: { pipeline: Record<string, unknown>[] },
  ) =>
    request<{ counts: { stage: number; count: number }[] }>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/aggregate/stages`,
      body,
      true,
    ),
  listIndexes: (connId: string, db: string, coll: string) =>
    request<IndexInfo[]>(
      'GET',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/indexes`,
    ),
  insights: (connId: string, db: string, coll: string, body: { sampleSize?: number }) =>
    request<CollectionInsights>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/insights`,
      body,
      true,
    ),
  generate: (
    connId: string,
    db: string,
    coll: string,
    body: { template: Record<string, unknown>; count: number; preview?: boolean },
  ) =>
    request<
      | { preview: Record<string, unknown>[]; count: number }
      | { insertedCount: number }
    >(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/generate`,
      body,
      true,
    ),
  search: (
    connId: string,
    body: { needle: string; dbs?: string[]; perCollection?: number },
  ) =>
    request<{ results: SearchHit[]; truncated: boolean }>(
      'POST',
      `/connections/${connId}/search`,
      body,
      true,
    ),
  deleteOne: (connId: string, db: string, coll: string, filter: unknown) =>
    request<{ deletedCount: number }>(
      'POST',
      `/connections/${connId}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(coll)}/delete`,
      { filter, many: false },
      true,
    ),
};
