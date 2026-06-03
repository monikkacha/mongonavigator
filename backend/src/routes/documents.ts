import { Router } from 'express';
import { z } from 'zod';
import type { Request } from 'express';
import { connectionManager } from '../lib/connections.js';
import { assertSafeFilter } from '../lib/filter.js';
import { sendEjson } from '../lib/ejson.js';
import { enforceReadOnly } from '../middleware/readonly.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db: string; coll: string };

const params = (req: Request): Params => req.params as unknown as Params;

const MAX_PAGE_SIZE = 200;

const queryBody = z.object({
  filter: z.unknown().optional(),
  sort: z.record(z.union([z.literal(1), z.literal(-1)])).optional(),
  projection: z.record(z.union([z.literal(0), z.literal(1)])).optional(),
  skip: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
});

// POST /api/connections/:id/databases/:db/collections/:coll/explain
// Returns the executionStats explain plan for a find against the given filter.
// Used by the Explain panel to surface scanned vs returned and index usage.
router.post('/:db/collections/:coll/explain', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const parsed = queryBody.parse(req.body);
    const filter = (parsed.filter ?? {}) as Record<string, unknown>;
    assertSafeFilter(filter);

    const coll = conn.client.db(p.db).collection(p.coll);
    const cursor = coll.find(filter, {
      sort: parsed.sort,
      projection: parsed.projection,
      skip: parsed.skip,
      limit: parsed.limit,
    });
    const plan = await cursor.explain('executionStats');
    sendEjson(res, plan);
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases/:db/collections/:coll/query
router.post('/:db/collections/:coll/query', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const parsed = queryBody.parse(req.body);
    const filter = (parsed.filter ?? {}) as Record<string, unknown>;
    assertSafeFilter(filter);

    const coll = conn.client.db(p.db).collection(p.coll);
    const skip = parsed.skip ?? 0;
    const limit = parsed.limit ?? 50;

    const cursor = coll.find(filter, {
      sort: parsed.sort,
      projection: parsed.projection,
      skip,
      limit,
    });
    const [documents, total] = await Promise.all([
      cursor.toArray(),
      coll.countDocuments(filter),
    ]);

    sendEjson(res, { documents, total, skip, limit });
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases/:db/collections/:coll/insertMany
// Bulk insert — used by data generator + import. Body is an array of docs.
router.post('/:db/collections/:coll/insertMany', enforceReadOnly, async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const body = req.body;
    if (!Array.isArray(body)) {
      res.status(400).json({ error: 'Body must be a JSON array of documents' });
      return;
    }
    if (body.length === 0) {
      res.status(400).json({ error: 'No documents to insert' });
      return;
    }
    if (body.length > 5000) {
      res.status(400).json({ error: 'Refuse to insert more than 5000 documents in one call' });
      return;
    }
    const result = await conn.client
      .db(p.db)
      .collection(p.coll)
      .insertMany(body as Record<string, unknown>[], { ordered: false });
    sendEjson(res, {
      insertedCount: result.insertedCount,
      insertedIds: result.insertedIds,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases/:db/collections/:coll/insert
router.post('/:db/collections/:coll/insert', enforceReadOnly, async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const doc = req.body;
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      res.status(400).json({ error: 'Body must be a JSON object representing the document' });
      return;
    }
    const result = await conn.client
      .db(p.db)
      .collection(p.coll)
      .insertOne(doc as Record<string, unknown>);
    sendEjson(res, { insertedId: result.insertedId });
  } catch (err) {
    next(err);
  }
});

// PUT /api/connections/:id/databases/:db/collections/:coll/update
// Body: { filter: {...}, replacement: {...} }  — full-document replacement by filter
router.put('/:db/collections/:coll/update', enforceReadOnly, async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const body = req.body as { filter?: unknown; replacement?: unknown };
    if (!body.filter || !body.replacement || typeof body.replacement !== 'object') {
      res.status(400).json({ error: 'Body must include { filter, replacement }' });
      return;
    }
    assertSafeFilter(body.filter);
    const result = await conn.client
      .db(p.db)
      .collection(p.coll)
      .replaceOne(body.filter as Record<string, unknown>, body.replacement as Record<string, unknown>);
    sendEjson(res, {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases/:db/collections/:coll/delete
// Body: { filter: {...}, many?: boolean }
router.post('/:db/collections/:coll/delete', enforceReadOnly, async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const body = req.body as { filter?: unknown; many?: boolean };
    if (!body.filter) {
      res.status(400).json({ error: 'Body must include filter' });
      return;
    }
    assertSafeFilter(body.filter);
    const coll = conn.client.db(p.db).collection(p.coll);
    const filter = body.filter as Record<string, unknown>;
    const result = body.many
      ? await coll.deleteMany(filter)
      : await coll.deleteOne(filter);
    sendEjson(res, { deletedCount: result.deletedCount });
  } catch (err) {
    next(err);
  }
});

export default router;
