import { Router } from 'express';
import type { Request } from 'express';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { connectionManager } from '../lib/connections.js';
import { sendEjson } from '../lib/ejson.js';

const router = Router({ mergeParams: true });

type Params = { id: string; db: string; coll: string };
const params = (req: Request): Params => req.params as unknown as Params;

const MAX_FANOUT = 25;
const MAX_DEPTH = 3;
// Total node cap — a runaway BFS on a heavily-cross-referenced collection
// could produce thousands of nodes; keep the graph readable and the response
// small.
const MAX_NODES = 200;

const body = z.object({
  // EJSON-deserialized _id of the starting document.
  docId: z.unknown(),
  depth: z.number().int().min(1).max(MAX_DEPTH).optional(),
  maxFanout: z.number().int().min(1).max(MAX_FANOUT).optional(),
});

interface GraphNode {
  id: string;
  collection: string;
  doc: Record<string, unknown>;
  isRoot?: boolean;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  /** Field path on the source doc that holds the reference (e.g. "userId" or "items[0].productId"). */
  field: string;
}

/** Stable node key combining collection + the EJSON form of _id. */
function nodeKey(collection: string, id: unknown): string {
  if (id instanceof ObjectId) return `${collection}::${id.toHexString()}`;
  return `${collection}::${JSON.stringify(id)}`;
}

/**
 * Field-name → target-collection guess. The strategy is intentionally simple:
 *   userId / userIds / user_id / user_ids   → users / user (plus capitalized)
 *   createdBy / updatedBy / ownedBy         → users / user
 *   productId                               → products / product
 *
 * Returns candidates in order of preference; the resolver tries them and stops
 * at the first one that both exists as a collection AND contains the _id.
 */
function targetCandidates(fieldName: string): string[] {
  if (/By$/.test(fieldName)) {
    return ['users', 'user', 'Users', 'User'];
  }
  const m = /^(.*?)(?:_?Ids?|_?ids?)$/.exec(fieldName);
  if (!m || !m[1]) return [];
  const baseRaw = m[1];
  const lower = baseRaw.toLowerCase();
  const out = new Set<string>();
  out.add(`${lower}s`);
  out.add(lower);
  out.add(`${baseRaw.charAt(0).toUpperCase()}${baseRaw.slice(1)}s`);
  out.add(`${baseRaw.charAt(0).toUpperCase()}${baseRaw.slice(1)}`);
  return Array.from(out);
}

interface FoundRef {
  field: string;
  fieldPath: string;
  oid: ObjectId;
}

/** Recursively collect every ObjectId in a document with its field path. */
function collectObjectIds(
  doc: unknown,
  prefix = '',
  out: FoundRef[] = [],
): FoundRef[] {
  if (!doc || typeof doc !== 'object') return out;
  if (Array.isArray(doc)) {
    for (let i = 0; i < doc.length; i++) {
      collectObjectIds(doc[i], `${prefix}[${i}]`, out);
    }
    return out;
  }
  for (const [k, v] of Object.entries(doc)) {
    if (k === '_id') continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (v instanceof ObjectId) {
      out.push({ field: k, fieldPath: path, oid: v });
    } else if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        const item = v[i];
        if (item instanceof ObjectId) {
          out.push({ field: k, fieldPath: `${path}[${i}]`, oid: item });
        } else if (item && typeof item === 'object') {
          collectObjectIds(item, `${path}[${i}]`, out);
        }
      }
    } else if (typeof v === 'object') {
      collectObjectIds(v, path, out);
    }
  }
  return out;
}

/**
 * Heuristic field names that *another* collection might use to reference docs
 * in `sourceColl`. e.g. for sourceColl=users, other collections likely use
 * `userId`, `user_id`, or `createdBy`.
 */
function inboundFieldsFor(sourceColl: string): string[] {
  const singular = sourceColl.replace(/s$/, '');
  const cap = singular.charAt(0).toUpperCase() + singular.slice(1);
  const fields = new Set<string>([
    `${singular}Id`,
    `${singular}_id`,
    `${cap}Id`,
    `${cap}_id`,
    // Sometimes documents reference by collection-name alias.
    singular,
  ]);
  if (singular === 'user') {
    fields.add('createdBy');
    fields.add('updatedBy');
    fields.add('ownedBy');
    fields.add('authorId');
  }
  return Array.from(fields);
}

// POST /api/connections/:id/databases/:db/collections/:coll/relations
router.post('/:db/collections/:coll/relations', async (req, res, next) => {
  try {
    const p = params(req);
    const conn = connectionManager.require(p.id);
    const parsed = body.parse(req.body);
    const depth = parsed.depth ?? 1;
    const maxFanout = parsed.maxFanout ?? MAX_FANOUT;

    const db = conn.client.db(p.db);
    const sourceColl = db.collection(p.coll);

    const rootId = parsed.docId as Record<string, unknown> | string | ObjectId | number;
    const rootDoc = (await sourceColl.findOne({ _id: rootId as never })) as
      | Record<string, unknown>
      | null;
    if (!rootDoc) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    const collectionsInDb = (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (c) => c.name,
    );
    const collSet = new Set(collectionsInDb);

    const nodes = new Map<string, GraphNode>();
    const edges = new Map<string, GraphEdge>();

    const rootKey = nodeKey(p.coll, rootDoc._id);
    nodes.set(rootKey, { id: rootKey, collection: p.coll, doc: rootDoc, isRoot: true });

    interface QueueItem {
      key: string;
      coll: string;
      doc: Record<string, unknown>;
      depth: number;
    }
    const queue: QueueItem[] = [
      { key: rootKey, coll: p.coll, doc: rootDoc, depth: 0 },
    ];

    while (queue.length > 0 && nodes.size < MAX_NODES) {
      const item = queue.shift()!;
      if (item.depth >= depth) continue;

      // ── Outbound: ObjectId fields in this doc → target docs ─────────────
      const refs = collectObjectIds(item.doc);
      let outboundCount = 0;
      for (const ref of refs) {
        if (outboundCount >= maxFanout) break;
        const candidates = targetCandidates(ref.field).filter((c) => collSet.has(c));
        for (const targetColl of candidates) {
          const found = (await db
            .collection(targetColl)
            .findOne({ _id: ref.oid as never })) as Record<string, unknown> | null;
          if (!found) continue;
          const targetKey = nodeKey(targetColl, found._id);
          if (!nodes.has(targetKey)) {
            nodes.set(targetKey, {
              id: targetKey,
              collection: targetColl,
              doc: found,
            });
            queue.push({
              key: targetKey,
              coll: targetColl,
              doc: found,
              depth: item.depth + 1,
            });
          }
          const edgeKey = `${item.key}->${targetKey}:${ref.fieldPath}`;
          if (!edges.has(edgeKey)) {
            edges.set(edgeKey, {
              id: edgeKey,
              source: item.key,
              target: targetKey,
              field: ref.fieldPath,
            });
          }
          outboundCount++;
          // First matching candidate wins — don't double-count.
          break;
        }
      }

      // ── Inbound: other collections referencing this doc's _id ───────────
      const inboundFields = inboundFieldsFor(item.coll);
      let inboundCount = 0;
      for (const otherColl of collectionsInDb) {
        if (otherColl === item.coll) continue;
        if (inboundCount >= maxFanout) break;
        for (const field of inboundFields) {
          if (inboundCount >= maxFanout) break;
          const cursor = db
            .collection(otherColl)
            .find({ [field]: item.doc._id as never })
            .limit(maxFanout - inboundCount);
          const others = (await cursor.toArray()) as Record<string, unknown>[];
          for (const o of others) {
            const otherKey = nodeKey(otherColl, o._id);
            if (!nodes.has(otherKey)) {
              nodes.set(otherKey, { id: otherKey, collection: otherColl, doc: o });
              queue.push({
                key: otherKey,
                coll: otherColl,
                doc: o,
                depth: item.depth + 1,
              });
            }
            const edgeKey = `${otherKey}->${item.key}:${field}`;
            if (!edges.has(edgeKey)) {
              edges.set(edgeKey, {
                id: edgeKey,
                source: otherKey,
                target: item.key,
                field,
              });
            }
            inboundCount++;
          }
        }
      }
    }

    sendEjson(res, {
      nodes: Array.from(nodes.values()),
      edges: Array.from(edges.values()),
      truncated: nodes.size >= MAX_NODES,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
