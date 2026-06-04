import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { connectionManager } from './lib/connections.js';
import { ejsonBody } from './lib/ejson.js';
import { errorHandler } from './middleware/error.js';
import connectionsRouter from './routes/connections.js';
import databasesRouter from './routes/databases.js';
import documentsRouter from './routes/documents.js';
import searchRouter from './routes/search.js';
import insightsRouter from './routes/insights.js';
import aggregateRouter from './routes/aggregate.js';
import generatorRouter from './routes/generator.js';
import watchRouter from './routes/watch.js';
import relationsRouter from './routes/relations.js';

const PORT = Number(process.env.PORT ?? 4000);
// In dev, the Vite server lives on a different origin (5173) and proxies
// /api to us; CORS allows the cross-origin XHRs. In single-image mode we
// serve the built frontend ourselves, same origin, and CORS is a no-op
// (and slightly noisy) — skip it.
const ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const STATIC_DIR = process.env.STATIC_DIR
  ? path.resolve(process.env.STATIC_DIR)
  : null;

const app = express();
if (!STATIC_DIR) {
  app.use(cors({ origin: ORIGIN }));
}
app.use(ejsonBody('5mb'));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, connections: connectionManager.list().length });
});

app.use('/api/connections', connectionsRouter);
app.use('/api/connections/:id/databases', databasesRouter);
app.use('/api/connections/:id/databases', documentsRouter);
app.use('/api/connections/:id/search', searchRouter);
app.use('/api/connections/:id/databases', insightsRouter);
app.use('/api/connections/:id/databases', aggregateRouter);
app.use('/api/connections/:id/databases', generatorRouter);
app.use('/api/connections/:id/databases', watchRouter);
app.use('/api/connections/:id/databases', relationsRouter);

// Single-image mode: serve the Vite-built frontend ourselves. Hashed assets
// get an immutable year-long cache; index.html stays no-cache so new deploys
// are picked up immediately.
if (STATIC_DIR) {
  app.use(
    express.static(STATIC_DIR, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  // SPA fallback for client-side routes. Anything that isn't /api/* and didn't
  // match a real file lands on index.html so react-router can take over.
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(STATIC_DIR, 'index.html'));
  });
}

app.use(errorHandler);

const server = app.listen(PORT, () => {
  const mode = STATIC_DIR ? 'single-image' : 'api-only';
  console.log(`[mongonavigator] backend listening on http://localhost:${PORT} (${mode})`);
  if (STATIC_DIR) console.log(`[mongonavigator] serving frontend from ${STATIC_DIR}`);
});

const shutdown = async (signal: string) => {
  console.log(`[mongonavigator] ${signal} received, closing connections`);
  server.close();
  await connectionManager.shutdown();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
