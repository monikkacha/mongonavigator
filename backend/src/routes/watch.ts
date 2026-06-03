import { Router } from 'express';
import type { Request } from 'express';
import { EJSON } from 'bson';
import type { ChangeStream } from 'mongodb';
import { connectionManager } from '../lib/connections.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db: string; coll: string };
const params = (req: Request): Params => req.params as unknown as Params;

// GET /api/connections/:id/databases/:db/collections/:coll/watch
// Server-Sent Events stream of change events. Requires the target Mongo
// deployment to be a replica set or sharded cluster — change streams are not
// supported on standalone mongod. See docs/development.md.
router.get('/:db/collections/:coll/watch', async (req, res, next) => {
  let stream: ChangeStream | null = null;
  let heartbeat: NodeJS.Timeout | null = null;
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const coll = conn.client.db(p.db).collection(p.coll);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    stream = coll.watch([], { fullDocument: 'updateLookup' });

    stream.on('change', (change) => {
      const line = EJSON.stringify(change, { relaxed: true });
      res.write(`data: ${line}\n\n`);
    });
    stream.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      res.write(`event: error\ndata: ${JSON.stringify({ message: msg })}\n\n`);
      cleanup();
      res.end();
    });

    // Heartbeat so proxies don't close idle connections.
    heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 25_000);

    req.on('close', cleanup);

    function cleanup() {
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = null;
      stream?.close().catch(() => {});
      stream = null;
    }
  } catch (err) {
    if (heartbeat) clearInterval(heartbeat);
    if (stream) await (stream as ChangeStream).close().catch(() => {});
    next(err);
  }
});

export default router;
