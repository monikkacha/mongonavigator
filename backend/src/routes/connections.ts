import { Router } from 'express';
import { z } from 'zod';
import { connectionManager } from '../lib/connections.js';

const router = Router();

const connectSchema = z.object({
  name: z.string().min(1).max(100),
  uri: z.string().min(1),
  readOnly: z.boolean().optional().default(false),
});

router.post('/', async (req, res, next) => {
  try {
    const parsed = connectSchema.parse(req.body);
    const meta = await connectionManager.connect(parsed);
    res.status(201).json(meta);
  } catch (err) {
    next(err);
  }
});

router.post('/test', async (req, res, next) => {
  try {
    const { uri } = z.object({ uri: z.string().min(1) }).parse(req.body);
    const result = await connectionManager.test(uri);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get('/', (_req, res) => {
  res.json(connectionManager.list());
});

router.delete('/:id', async (req, res, next) => {
  try {
    const ok = await connectionManager.disconnect(req.params.id!);
    if (!ok) {
      res.status(404).json({ error: 'Connection not found' });
      return;
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
