import { Router } from 'express';
import type { Request } from 'express';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { connectionManager } from '../lib/connections.js';
import { sendEjson } from '../lib/ejson.js';

const router = Router({ mergeParams: true });

type Params = { id: string };
const params = (req: Request): Params => req.params as unknown as Params;

const SYSTEM_DBS = new Set(['admin', 'config', 'local']);
const MAX_PER_COLLECTION = 25;
const DEFAULT_PER_COLLECTION = 5;
const MAX_TOTAL_RESULTS = 200;
// Cap how many top-level string keys per collection we'll search. We sample
// one doc to discover keys — searching every key on every collection in the
// cluster is too slow to feel interactive.
const MAX_STRING_FIELDS_PER_COLLECTION = 12;

const schema = z.object({
  needle: z.string().min(1).max(500),
  dbs: z.array(z.string()).optional(),
  perCollection: z.number().int().min(1).max(MAX_PER_COLLECTION).optional(),
});

interface SearchHit {
  db: string;
  collection: string;
  field: string;
  doc: unknown;
}

// POST /api/connections/:id/search
// Body: { needle, dbs?, perCollection? }
// Searches every (non-system) collection across the chosen databases for the
// needle. Two passes per collection: regex against the top-level string fields,
// and — if the needle parses as a valid ObjectId — equality match against any
// _id or *Id field.
router.post('/', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const { needle, dbs, perCollection } = schema.parse(req.body);

    const escaped = escapeRegex(needle);
    const regex = new RegExp(escaped, 'i');
    const perColl = perCollection ?? DEFAULT_PER_COLLECTION;
    const oid = looksLikeObjectId(needle) ? new ObjectId(needle) : null;

    const admin = conn.client.db().admin();
    const allDbs = (await admin.listDatabases()).databases
      .map((d) => d.name)
      .filter((name) => !SYSTEM_DBS.has(name));
    const targetDbs = dbs && dbs.length > 0 ? dbs.filter((d) => allDbs.includes(d)) : allDbs;

    const results: SearchHit[] = [];

    outer: for (const dbName of targetDbs) {
      const db = conn.client.db(dbName);
      const collections = await db.listCollections({}, { nameOnly: true }).toArray();
      for (const c of collections) {
        if (results.length >= MAX_TOTAL_RESULTS) break outer;
        const coll = db.collection(c.name);
        const sample = (await coll.findOne({})) as Record<string, unknown> | null;
        if (!sample) continue;
        const stringFields = Object.entries(sample)
          .filter(([, v]) => typeof v === 'string')
          .map(([k]) => k)
          .slice(0, MAX_STRING_FIELDS_PER_COLLECTION);
        const idFields = oid
          ? Object.keys(sample).filter((k) => k === '_id' || k.endsWith('Id') || k.endsWith('_id'))
          : [];

        const ors: Record<string, unknown>[] = [];
        for (const f of stringFields) ors.push({ [f]: { $regex: regex } });
        if (oid) {
          for (const f of idFields) ors.push({ [f]: oid });
        }
        if (ors.length === 0) continue;

        const cursor = coll.find({ $or: ors }, { limit: perColl });
        const docs = await cursor.toArray();
        for (const doc of docs) {
          if (results.length >= MAX_TOTAL_RESULTS) break;
          const matched = matchedField(doc, regex, oid, idFields);
          results.push({
            db: dbName,
            collection: c.name,
            field: matched ?? stringFields[0] ?? '_id',
            doc,
          });
        }
      }
    }

    sendEjson(res, { results, truncated: results.length >= MAX_TOTAL_RESULTS });
  } catch (err) {
    next(err);
  }
});

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function looksLikeObjectId(s: string): boolean {
  return /^[a-fA-F0-9]{24}$/.test(s);
}

function matchedField(
  doc: Record<string, unknown>,
  regex: RegExp,
  oid: ObjectId | null,
  idFields: string[],
): string | null {
  for (const [k, v] of Object.entries(doc)) {
    if (typeof v === 'string' && regex.test(v)) return k;
  }
  if (oid) {
    for (const f of idFields) {
      const val = doc[f];
      if (val instanceof ObjectId && val.equals(oid)) return f;
    }
  }
  return null;
}

export default router;
