import type { Request, Response, NextFunction } from 'express';
import { connectionManager } from '../lib/connections.js';

// Blocks writes on connections that were created with readOnly: true.
// Mount this on the routes that mutate (insert/update/delete).
export function enforceReadOnly(req: Request, res: Response, next: NextFunction): void {
  const id = req.params.id;
  if (!id) {
    res.status(400).json({ error: 'Missing connection id' });
    return;
  }
  const conn = connectionManager.get(id);
  if (!conn) {
    res.status(404).json({ error: `Connection not found: ${id}` });
    return;
  }
  if (conn.config.readOnly) {
    res.status(403).json({ error: 'Connection is read-only', code: 'READ_ONLY' });
    return;
  }
  next();
}
