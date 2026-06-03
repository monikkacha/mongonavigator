import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { connectionManager } from '../lib/connections.js';
import { assertSafeFilter } from '../lib/filter.js';
import { sendEjson } from '../lib/ejson.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db: string; coll: string };
const params = (req: Request): Params => req.params as unknown as Params;

const MAX_RESULTS = 500;
const MAX_STAGES = 50;

const body = z.object({
  pipeline: z.array(z.record(z.unknown())).max(MAX_STAGES),
  limit: z.number().int().min(1).max(MAX_RESULTS).optional(),
});

// POST /api/connections/:id/databases/:db/collections/:coll/aggregate
// Runs the full pipeline and returns up to `limit` results. We append a final
// $limit stage defensively so a missing $limit in the user's pipeline can't
// stream gigabytes back.
router.post('/:db/collections/:coll/aggregate', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const parsed = body.parse(req.body);

    for (const stage of parsed.pipeline) {
      assertSafeFilter(stage);
    }
    const cap = parsed.limit ?? 100;
    const pipeline = [...parsed.pipeline, { $limit: cap }];

    const coll = conn.client.db(p.db).collection(p.coll);
    const documents = await coll.aggregate(pipeline).toArray();
    sendEjson(res, { documents, returned: documents.length, limit: cap });
  } catch (err) {
    next(err);
  }
});

// POST /api/connections/:id/databases/:db/collections/:coll/aggregate/stages
// Runs every prefix of the pipeline with $count tacked on so the UI can show
// "Stage 1 → 10,000 docs, Stage 2 → 200 docs". One round-trip per stage; for
// large pipelines this is slow on purpose — a single combined query would
// not expose intermediate cardinalities.
router.post('/:db/collections/:coll/aggregate/stages', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const parsed = body.parse(req.body);

    for (const stage of parsed.pipeline) {
      assertSafeFilter(stage);
    }

    const coll = conn.client.db(p.db).collection(p.coll);
    const counts: { stage: number; count: number }[] = [];
    for (let i = 1; i <= parsed.pipeline.length; i++) {
      const prefix = parsed.pipeline.slice(0, i);
      const result = await coll.aggregate([...prefix, { $count: 'n' }]).toArray();
      const n = (result[0]?.n as number | undefined) ?? 0;
      counts.push({ stage: i, count: n });
    }
    sendEjson(res, { counts });
  } catch (err) {
    next(err);
  }
});

export default router;
