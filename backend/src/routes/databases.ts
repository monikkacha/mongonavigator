import { Router } from 'express';
import { z } from 'zod';
import { connectionManager } from '../lib/connections.js';
import { enforceReadOnly } from '../middleware/readonly.js';
import {
  RESERVED_DATABASES,
  validateCollectionName,
  validateDatabaseName,
} from '../lib/names.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db?: string };

const createDbSchema = z.object({
  name: z.string(),
  initialCollection: z.string().min(1),
});

const createCollSchema = z.object({
  name: z.string(),
});

const deleteConfirmSchema = z.object({
  confirmed: z.literal(true),
  name: z.string(),
});

// GET /api/connections/:id/databases
router.get('/', async (req, res, next) => {
  try {
    const params = req.params as unknown as Params;
    const conn = connectionManager.require(params.id);
    const result = await conn.client.db().admin().listDatabases();
    res.json(
      result.databases.map((d) => ({
        name: d.name,
        sizeOnDisk: d.sizeOnDisk,
        empty: d.empty,
      })),
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/connections/:id/databases/:db/collections
router.get('/:db/collections', async (req, res, next) => {
  try {
    const params = req.params as unknown as Params;
    const conn = connectionManager.require(params.id);
    const cols = await conn.client.db(params.db!).listCollections().toArray();
    res.json(
      cols.map((c) => ({
        name: c.name,
        type: c.type,
      })),
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/connections/:id/databases/:db/collections/:coll/indexes
router.get('/:db/collections/:coll/indexes', async (req, res, next) => {
  try {
    const p = req.params as unknown as Params & { coll: string };
    const conn = connectionManager.require(p.id);
    const coll = conn.client.db(p.db!).collection(p.coll!);
    const indexes = await coll.indexes();
    // Pull per-index usage stats when available (Mongo $indexStats); failures
    // here are non-fatal — older versions or permission issues just mean we
    // skip the augmentation.
    let usage: Record<string, { ops: number; since?: Date }> = {};
    try {
      const stats = (await coll
        .aggregate([{ $indexStats: {} }])
        .toArray()) as Array<{ name: string; accesses: { ops: number; since: Date } }>;
      usage = Object.fromEntries(
        stats.map((s) => [s.name, { ops: Number(s.accesses?.ops ?? 0), since: s.accesses?.since }]),
      );
    } catch {
      // ignore
    }
    res.json(
      indexes.map((ix) => ({
        name: ix.name,
        key: ix.key,
        unique: !!ix.unique,
        sparse: !!ix.sparse,
        ops: usage[ix.name ?? '']?.ops ?? null,
        since: usage[ix.name ?? '']?.since ?? null,
      })),
    );
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases  body: { name, initialCollection }
// Mongo creates databases lazily — we materialize one by creating an initial
// collection inside it (the only way to make `listDatabases` see it).
router.post('/', enforceReadOnly, async (req, res, next) => {
  try {
    const params = req.params as unknown as Params;
    const conn = connectionManager.require(params.id);
    const { name, initialCollection } = createDbSchema.parse(req.body);

    const dbErr = validateDatabaseName(name);
    if (dbErr) {
      res.status(400).json({ error: dbErr, code: 'INVALID_NAME' });
      return;
    }
    const collErr = validateCollectionName(initialCollection);
    if (collErr) {
      res.status(400).json({ error: collErr, code: 'INVALID_NAME' });
      return;
    }

    // Refuse to step on an existing database — explicit "create or open" is
    // a confusing affordance to land in a destructive-actions phase.
    const existing = (await conn.client.db().admin().listDatabases()).databases.map((d) => d.name);
    if (existing.includes(name)) {
      res.status(409).json({ error: `Database "${name}" already exists`, code: 'EXISTS' });
      return;
    }

    await conn.client.db(name).createCollection(initialCollection);
    res.status(201).json({ name, initialCollection });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/connections/:id/databases/:db  body: { confirmed, name }
router.delete('/:db', enforceReadOnly, async (req, res, next) => {
  try {
    const params = req.params as unknown as Params;
    const conn = connectionManager.require(params.id);
    const { confirmed, name } = deleteConfirmSchema.parse(req.body);
    if (!confirmed || name !== params.db) {
      res.status(400).json({ error: 'Confirmation mismatch', code: 'CONFIRM_MISMATCH' });
      return;
    }
    if (RESERVED_DATABASES.has(params.db!)) {
      res.status(400).json({ error: `Refusing to drop system database "${params.db}"`, code: 'RESERVED' });
      return;
    }
    await conn.client.db(params.db!).dropDatabase();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases/:db/collections  body: { name }
router.post('/:db/collections', enforceReadOnly, async (req, res, next) => {
  try {
    const params = req.params as unknown as Params;
    const conn = connectionManager.require(params.id);
    const { name } = createCollSchema.parse(req.body);
    const err = validateCollectionName(name);
    if (err) {
      res.status(400).json({ error: err, code: 'INVALID_NAME' });
      return;
    }
    // listCollections + name filter rather than catching the driver's duplicate
    // error — gives us a clean 409 with the code the UI wants.
    const existing = await conn.client.db(params.db!).listCollections({ name }, { nameOnly: true }).toArray();
    if (existing.length > 0) {
      res.status(409).json({ error: `Collection "${name}" already exists`, code: 'EXISTS' });
      return;
    }
    await conn.client.db(params.db!).createCollection(name);
    res.status(201).json({ name });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/connections/:id/databases/:db/collections/:coll  body: { confirmed, name }
router.delete('/:db/collections/:coll', enforceReadOnly, async (req, res, next) => {
  try {
    const p = req.params as unknown as Params & { coll: string };
    const conn = connectionManager.require(p.id);
    const { confirmed, name } = deleteConfirmSchema.parse(req.body);
    if (!confirmed || name !== p.coll) {
      res.status(400).json({ error: 'Confirmation mismatch', code: 'CONFIRM_MISMATCH' });
      return;
    }
    await conn.client.db(p.db!).collection(p.coll).drop();
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
