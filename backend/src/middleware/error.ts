import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { MongoServerError } from 'mongodb';

interface ErrorPayload {
  error: string;
  code?: string;
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Zod validation failures → 400 with a one-line summary instead of dumping
  // the raw issue tree, which is unfriendly for end users.
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const path = first?.path.join('.');
    const detail = first ? `${path ? `${path}: ` : ''}${first.message}` : 'Invalid request';
    res.status(400).json({ error: detail, code: 'VALIDATION' } satisfies ErrorPayload);
    return;
  }

  // Mongo server errors (duplicate key, namespace exists, etc.). We surface
  // the canonical codeName so the UI can present a translation.
  if (err instanceof MongoServerError) {
    const status = err.code === 11000 ? 409 : 400;
    res.status(status).json({
      error: err.message,
      code: err.codeName ?? `MONGO_${err.code}`,
    } satisfies ErrorPayload);
    return;
  }

  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof err.status === 'number'
      ? err.status
      : 500;
  const message = err instanceof Error ? err.message : 'Internal error';
  if (status >= 500) {
    console.error('[error]', err);
  }
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
      ? err.code
      : undefined;
  res.status(status).json({ error: message, ...(code ? { code } : {}) } satisfies ErrorPayload);
}
