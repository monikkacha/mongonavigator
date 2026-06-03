import { EJSON } from 'bson';
import type { Request, Response, NextFunction } from 'express';

// Serialize a value to EJSON (relaxed mode keeps numbers/strings readable
// while preserving Mongo types like ObjectId, Date, Decimal128).
export function toEjson(value: unknown): unknown {
  return EJSON.serialize(value as object, { relaxed: true });
}

// Parse EJSON from the wire back into BSON types (ObjectId etc.) so the
// driver gets real types, not stringified placeholders.
export function fromEjson<T = unknown>(value: unknown): T {
  return EJSON.deserialize(value as object, { relaxed: true }) as T;
}

// Custom JSON response helper — always runs values through EJSON.
export function sendEjson(res: Response, body: unknown): void {
  res.setHeader('Content-Type', 'application/json');
  res.send(EJSON.stringify(body, { relaxed: true }));
}

// Middleware: parses request bodies as EJSON (relaxed) into BSON-typed objects.
// Replaces express.json() for routes that need to round-trip Mongo types.
export function ejsonBody(limit = '5mb') {
  // We do our own parsing because express.json() ignores EJSON $-prefixed types.
  return (req: Request, _res: Response, next: NextFunction) => {
    // GET legitimately can't have a body; everything else can. DELETE with a
    // body is non-standard REST but well within the spec, and we use it for
    // confirmation payloads on destructive endpoints.
    if (req.method === 'GET') return next();
    const chunks: Buffer[] = [];
    let size = 0;
    const limitBytes = parseLimit(limit);
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limitBytes) {
        req.destroy(new Error(`Request body exceeds ${limit}`));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        req.body = {};
        return next();
      }
      try {
        req.body = EJSON.parse(raw, { relaxed: true });
        next();
      } catch (err) {
        const e = new Error(`Invalid EJSON body: ${err instanceof Error ? err.message : err}`);
        (e as Error & { status?: number }).status = 400;
        next(e);
      }
    });
    req.on('error', next);
  };
}

function parseLimit(s: string): number {
  const m = /^(\d+)(kb|mb|gb)?$/i.exec(s.trim());
  if (!m) return 5 * 1024 * 1024;
  const n = Number(m[1]);
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'gb') return n * 1024 * 1024 * 1024;
  if (unit === 'mb') return n * 1024 * 1024;
  if (unit === 'kb') return n * 1024;
  return n;
}
