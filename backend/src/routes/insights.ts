import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { ObjectId, Decimal128, Long, Binary } from 'mongodb';
import { connectionManager } from '../lib/connections.js';
import { sendEjson } from '../lib/ejson.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db: string; coll: string };
const params = (req: Request): Params => req.params as unknown as Params;

const MAX_SAMPLE = 5_000;
const DEFAULT_SAMPLE = 1_000;
const TOP_VALUES = 8;
const TOP_VALUE_CARDINALITY_LIMIT = 50;

const body = z.object({
  sampleSize: z.number().int().min(50).max(MAX_SAMPLE).optional(),
});

// POST /api/connections/:id/databases/:db/collections/:coll/insights
// Computes per-field frequency / type mix / null pct / top values over a
// random sample. Sampling is the only sane default — running this against a
// full large collection would be ruinously slow.
router.post('/:db/collections/:coll/insights', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const { sampleSize } = body.parse(req.body);
    const n = sampleSize ?? DEFAULT_SAMPLE;

    const coll = conn.client.db(p.db).collection(p.coll);
    const total = await coll.estimatedDocumentCount();
    const docs = total > n
      ? ((await coll.aggregate([{ $sample: { size: n } }]).toArray()) as Record<string, unknown>[])
      : ((await coll.find({}).limit(n).toArray()) as Record<string, unknown>[]);

    const fields = analyze(docs);

    sendEjson(res, {
      collection: p.coll,
      database: p.db,
      sampleSize: docs.length,
      totalEstimated: total,
      fields,
    });
  } catch (err) {
    next(err);
  }
});

interface FieldStats {
  field: string;
  presence: number;     // count of docs with this top-level field
  nullCount: number;
  types: Record<string, number>;  // type tag → count
  topValues: { value: unknown; count: number }[];
  distinctCount: number; // observed distinct primitive values
}

function analyze(docs: Record<string, unknown>[]): FieldStats[] {
  const fieldMap = new Map<string, {
    presence: number;
    nullCount: number;
    types: Map<string, number>;
    counts: Map<string, number>;
    samples: Map<string, unknown>;
  }>();

  function bump(field: string, value: unknown) {
    let entry = fieldMap.get(field);
    if (!entry) {
      entry = {
        presence: 0,
        nullCount: 0,
        types: new Map(),
        counts: new Map(),
        samples: new Map(),
      };
      fieldMap.set(field, entry);
    }
    entry.presence += 1;
    if (value === null) {
      entry.nullCount += 1;
      const k = 'null';
      entry.types.set(k, (entry.types.get(k) ?? 0) + 1);
      return;
    }
    const t = typeOf(value);
    entry.types.set(t, (entry.types.get(t) ?? 0) + 1);
    // Only count value frequencies for primitives, capped to avoid OOM on
    // free-form text fields like descriptions.
    if (isCountable(value) && entry.counts.size < TOP_VALUE_CARDINALITY_LIMIT * 4) {
      const key = primitiveKey(value);
      entry.counts.set(key, (entry.counts.get(key) ?? 0) + 1);
      if (!entry.samples.has(key)) entry.samples.set(key, value);
    }
  }

  for (const doc of docs) {
    for (const [k, v] of Object.entries(doc)) {
      bump(k, v);
    }
  }

  const out: FieldStats[] = [];
  for (const [field, entry] of fieldMap.entries()) {
    const top: { value: unknown; count: number }[] = [];
    if (entry.counts.size <= TOP_VALUE_CARDINALITY_LIMIT) {
      const sorted = Array.from(entry.counts.entries()).sort((a, b) => b[1] - a[1]);
      for (const [k, count] of sorted.slice(0, TOP_VALUES)) {
        top.push({ value: entry.samples.get(k), count });
      }
    }
    out.push({
      field,
      presence: entry.presence,
      nullCount: entry.nullCount,
      types: Object.fromEntries(entry.types),
      topValues: top,
      distinctCount: entry.counts.size,
    });
  }
  // Sort by presence desc — most ubiquitous fields first.
  out.sort((a, b) => b.presence - a.presence);
  return out;
}

function typeOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (v instanceof Date) return 'date';
  if (v instanceof ObjectId) return 'objectid';
  if (v instanceof Decimal128) return 'decimal128';
  if (v instanceof Long) return 'long';
  if (v instanceof Binary) return 'binary';
  const t = typeof v;
  if (t === 'object') return 'object';
  return t;
}

function isCountable(v: unknown): boolean {
  if (v === null) return false;
  if (typeof v === 'string') return v.length <= 256;
  if (typeof v === 'number' || typeof v === 'boolean') return true;
  if (v instanceof ObjectId) return true;
  if (v instanceof Date) return true;
  return false;
}

function primitiveKey(v: unknown): string {
  if (v instanceof ObjectId) return `oid:${v.toHexString()}`;
  if (v instanceof Date) return `date:${v.toISOString()}`;
  return `${typeof v}:${String(v)}`;
}

export default router;
