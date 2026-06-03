export interface ConnectionConfig {
  id: string;
  name: string;
  uri: string;
  readOnly: boolean;
  createdAt: number;
}

export interface ConnectionMeta {
  id: string;
  name: string;
  readOnly: boolean;
  createdAt: number;
}

export interface ApiError {
  error: string;
  code?: string;
}

export interface QueryRequest {
  filter?: unknown;
  sort?: Record<string, 1 | -1>;
  projection?: Record<string, 0 | 1>;
  skip?: number;
  limit?: number;
}

export interface QueryResponse {
  documents: unknown[];
  total: number;
  skip: number;
  limit: number;
}

// Mongo query operators that allow server-side code execution.
// We strip these from incoming filters defensively, even though this is a
// trusted single-tenant tool — protects against accidents and copy-pasted prod queries.
export const FORBIDDEN_OPERATORS = ['$where', '$function', '$accumulator'] as const;
