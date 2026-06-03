import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { faker } from '@faker-js/faker';
import { connectionManager } from '../lib/connections.js';
import { sendEjson } from '../lib/ejson.js';
import { enforceReadOnly } from '../middleware/readonly.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db: string; coll: string };
const params = (req: Request): Params => req.params as unknown as Params;

const MAX_COUNT = 5000;

const body = z.object({
  template: z.record(z.unknown()),
  count: z.number().int().min(1).max(MAX_COUNT),
  /** If true, return the generated docs without inserting (for preview). */
  preview: z.boolean().optional(),
});

// Replace `{{module.method}}` and `{{module.method:arg1,arg2}}` tokens in
// template strings with the result of calling that faker method. We resolve
// the dotted path against the faker root and call it as a function — args
// are passed positionally where possible, or as an options object if a single
// `key=value` pair is provided.
function expandToken(token: string): unknown {
  const m = /^\{\{\s*([\w.]+)\s*(?::\s*(.+?)\s*)?\}\}$/.exec(token);
  if (!m) return token;
  const [, path, argsStr] = m;
  const fn = resolvePath(faker as unknown as Record<string, unknown>, path!.split('.'));
  if (typeof fn !== 'function') {
    throw new Error(`No faker method at "${path}"`);
  }
  if (!argsStr) {
    return (fn as () => unknown)();
  }
  const parts = argsStr.split(',').map((s) => s.trim());
  // key=value pairs → single options object.
  if (parts.every((p) => p.includes('='))) {
    const opts: Record<string, unknown> = {};
    for (const p of parts) {
      const eq = p.indexOf('=');
      const key = p.slice(0, eq).trim();
      const value = parseScalar(p.slice(eq + 1).trim());
      opts[key] = value;
    }
    return (fn as (o: Record<string, unknown>) => unknown)(opts);
  }
  // Positional args.
  const args = parts.map(parseScalar);
  return (fn as (...a: unknown[]) => unknown)(...args);
}

function parseScalar(s: string): unknown {
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null') return null;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d+\.\d+$/.test(s)) return Number(s);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function resolvePath(root: Record<string, unknown>, path: string[]): unknown {
  let cur: unknown = root;
  for (const part of path) {
    if (cur && typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function expand(node: unknown): unknown {
  if (typeof node === 'string') {
    if (node.startsWith('{{') && node.endsWith('}}') && node.indexOf('{{', 2) === -1) {
      return expandToken(node);
    }
    // Interpolation of tokens inside a longer string:
    return node.replace(/\{\{[\s\S]+?\}\}/g, (m) => String(expandToken(m)));
  }
  if (Array.isArray(node)) return node.map(expand);
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) out[k] = expand(v);
    return out;
  }
  return node;
}

// POST /api/connections/:id/databases/:db/collections/:coll/generate
router.post('/:db/collections/:coll/generate', enforceReadOnly, async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const { template, count, preview } = body.parse(req.body);

    const docs: Record<string, unknown>[] = [];
    for (let i = 0; i < count; i++) {
      docs.push(expand(template) as Record<string, unknown>);
    }
    if (preview) {
      // Don't insert; just hand back the first few + the count.
      sendEjson(res, { preview: docs.slice(0, 5), count });
      return;
    }
    const result = await conn.client
      .db(p.db)
      .collection(p.coll)
      .insertMany(docs, { ordered: false });
    sendEjson(res, { insertedCount: result.insertedCount });
  } catch (err) {
    next(err);
  }
});

export default router;
