# Relationship graph

The relationship graph is MongoNavigator's headline-differentiator feature.
This document explains what it does, how it works, where it could go.

## Why it exists

Mongo is a document store with no native foreign keys, but real
applications still cross-reference documents via ObjectId fields —
`orders.userId → users._id`, `posts.authorId → authors._id`. Compass
shows the ID and stops there; navigating across a reference means copy,
paste, search, repeat.

The relationship graph **walks those references automatically** and shows
the surrounding context — both who this document points to and who points
to it — in one view. It turns a flat document inspector into a
navigable graph.

## User workflow

1. Open any document in the **document drawer** (click a card in the
   document feed, or a row in the table view).
2. Click **Relations** in the drawer header (the Network icon).
3. Land on the graph page at `/explorer/:host/:db/:coll/graph?from=<...>`.
4. Adjust depth in the toolbar — **1**, **2**, or **3**. The URL captures
   the depth.
5. Click **Open** on any node → jump back to the explorer focused on that
   document (opens it in a new tab in the same workspace).
6. **Copy share link** in the toolbar → paste anywhere to send the exact
   investigation to a teammate.

You can also get to the graph from the **collection toolbar's** Relations
button (opens the first doc on the current page).

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│ Frontend                                                          │
│                                                                   │
│   RelationsPage.tsx                                              │
│     · pulls (db, coll, docId, depth) from URL                    │
│     · POSTs to /api/.../:coll/relations                          │
│     · renders <RelationGraph nodes={...} edges={...} />          │
│                                                                   │
│   RelationGraph.tsx        (uses @xyflow/react)                  │
│     · laid out radially: root → outbound right, inbound left,    │
│       farther → grid below                                       │
│                                                                   │
│   RelationNode.tsx         (custom React Flow node)              │
│     · collection badge + _id + identifying field + edge count    │
│     · Open button → onOpenDoc(node)                              │
└──────────────────────────────┬───────────────────────────────────┘
                                │ POST .../relations
                                │   { docId, depth, maxFanout? }
                                ▼
┌──────────────────────────────────────────────────────────────────┐
│ Backend                                                           │
│                                                                   │
│   routes/relations.ts                                            │
│     · BFS through ObjectId references                            │
│     · field-name heuristics resolve target collections           │
│     · scans other collections for inbound references             │
│     · returns { nodes, edges, truncated }                        │
└──────────────────────────────────────────────────────────────────┘
```

The frontend doesn't try to walk the graph itself — the BFS is entirely
server-side. One round trip, complete subgraph back.

## Backend BFS

**Endpoint.** `POST /api/connections/:id/databases/:db/collections/:coll/relations`

**Body** (Zod-validated):
```ts
{
  docId: unknown,           // EJSON-deserialized _id of the start doc
  depth?: 1 | 2 | 3,        // default 1
  maxFanout?: 1..25,        // default 25
}
```

**Caps.**
- `MAX_FANOUT = 25` per node — both outbound and inbound directions
- `MAX_DEPTH = 3`
- `MAX_NODES = 200` total — runaway BFS on a heavily cross-referenced
  collection (e.g. shared "users" pointed at by thousands of "orders")
  would otherwise produce thousands of nodes and a slow render

**Response.**
```ts
{
  nodes: { id, collection, doc, isRoot? }[],
  edges: { id, source, target, field }[],
  truncated: boolean,  // true when MAX_NODES was hit
}
```

Both bodies are EJSON-stringified — `_id`s round-trip as `ObjectId`
instances on the client.

### Algorithm

```
load root doc by _id
node[root] = { id, collection: source, doc, isRoot: true }
queue = [{ node: root, depth: 0 }]

while queue is not empty AND total nodes < MAX_NODES:
  item = queue.shift()
  if item.depth >= maxDepth: continue

  # Outbound: ObjectId fields in this doc
  refs = collectObjectIds(item.doc)
  for each ref (up to maxFanout):
    candidates = targetCandidates(ref.field)             # heuristic
    for each candidate that exists as a collection:
      target = collection.findOne({ _id: ref.oid })
      if found:
        add node + edge (source: item, target: target, field: ref.fieldPath)
        enqueue { node: target, depth: item.depth + 1 }
        break    # first matching candidate wins

  # Inbound: other collections referencing this doc's _id
  fields = inboundFieldsFor(item.collection)
  for each otherColl in collectionsInDb except item.collection:
    for each field in fields:
      others = otherColl.find({ [field]: item.doc._id }).limit(...)
      for each other:
        add node + edge (source: other, target: item, field)
        enqueue { node: other, depth: item.depth + 1 }
```

`collectObjectIds` recursively walks the doc tree, capturing every
`ObjectId` value with its **field path** (e.g. `userId`, `items[0].productId`).

### Field-name heuristics

Reference resolution is purely by field name — no schema, no joining
tables, no explicit declarations.

**Outbound (`targetCandidates(fieldName)`):**

| Field-name pattern        | Candidate collections                       |
|---------------------------|---------------------------------------------|
| ends in `By` (e.g. `createdBy`) | `users`, `user`, `Users`, `User`        |
| `*Id` / `*_id` / `*Ids` / `*_ids` | `<base>s`, `<base>`, `<Base>s`, `<Base>` |

So for `userId`: tries `users` → `user` → `Users` → `User`. For
`productId`: tries `products` → `product` → … For `authorIds`: same shape.

**First candidate wins.** The resolver stops at the first candidate that
*both* exists as a collection AND contains a document with the given
`_id`. Subsequent candidates for the same field are not tried.

**Inbound (`inboundFieldsFor(sourceCollection)`):**

For source collection `users` (singular `user`), other collections likely
reference it by:
- `userId`, `user_id`
- `UserId`, `User_id`
- `user` (bare collection-name alias)
- Plus user-specific extras: `createdBy`, `updatedBy`, `ownedBy`,
  `authorId`

For other collections, just the `(singular | cap)(Id | _id)` set plus the
singular alias. The list is small and tractable; we query each
`(otherColl, fieldName)` pair.

### Heuristics limitations

The reference detection is **opinionated and breaks silently** on schemas
that don't match. Specifically:

- **Naming convention drift.** A collection called `customers` referenced
  via `clientId` won't resolve.
- **Polymorphic references.** A `targetId` field that might point at one
  of three collections has no signal in the name.
- **Embedded `_id`s without naming.** A field called `parent` that
  contains an ObjectId of the same collection won't be picked up.
- **Cross-database references.** The BFS scans only the source DB.

For these cases, the **declared-relations** roadmap item (see "Future
roadmap" below) is the answer — let users hand the resolver a schema
override.

## Frontend rendering

**Library.** [`@xyflow/react`](https://reactflow.dev/) (React Flow v12+).
Drop-in graph renderer with built-in pan/zoom, node dragging, custom node
types, and edge animations.

### Layout

[`RelationGraph.tsx`](../frontend/src/components/RelationGraph.tsx) does
a simple radial:

```
                            ┌────────────────┐
                            │ farther (grid) │
                            └────────────────┘
                                 ↑      ↑
                                 │      │
   ┌──────────┐                ┌──────────┐                ┌──────────┐
   │ inbound  │ ───── edge ───►│   root   │── edge ─────►  │ outbound │
   └──────────┘                └──────────┘                └──────────┘
                                 (x=0, y=0)
   x = -COL                                                  x = +COL
```

- Root at `(0, 0)`.
- Direct outbound (root → node) stacked vertically to the right at `x =
  COL`.
- Direct inbound (node → root) stacked vertically to the left at `x =
  -COL`.
- Everything farther sits in a grid below.
- `COL = 360`, `ROW = 150`.
- React Flow's `fitView` zooms to fit on first render.

Drag and rearrange freely from there — the initial layout is just a sane
starting position.

### Custom node

[`RelationNode.tsx`](../frontend/src/components/RelationNode.tsx) renders:

- Left + right Handles (so React Flow can attach edges)
- Collection badge
- `_id` (via `<BsonValue />` — so it renders as `OID 6a0b…3a82`)
- One identifying field (`name` / `email` / `title` / `slug` / `username`
  / `label` / `sku`, first hit wins)
- Edge count chip
- **Open** button → `onOpenDoc(node)` → navigates to the explorer doc URL

The root node is brand-ringed for visual emphasis.

### Edges

- `animated: true` — subtle flow indication
- Stroke: `hsl(var(--brand) / 0.7)`
- `markerEnd: ArrowClosed` with the brand color
- Field-path label on each edge, JetBrains-Mono'd, slight bg pill

### Depth control

Toolbar has a 3-pill toggle (1 / 2 / 3). Selection writes to the URL via
the `depth` query param so the share link captures it. The fetch effect
keys on `[active, db, coll, docId, depth]` so changing depth re-runs the
BFS.

### Refresh & share

- **Refresh** in the toolbar re-runs the BFS with the same inputs (useful
  if data changed underneath).
- **Copy share link** writes the current full URL to clipboard. Recipient
  pastes → if they don't have a saved connection for the host, they're
  redirected through the connect prompt with a `returnTo` back to the
  graph page.

## URL shape

```
/explorer/:host/:db/:coll/graph
  ?from=<base64url-EJSON-of-_id>      required
  &depth=<1|2|3>                       default 1 (omitted)
```

`:host`, `:db`, `:coll` are the same segments as the regular explorer URL.
`from` is the EJSON-stringified `_id` of the starting document, base64url-
encoded so it's URL-safe.

Helpers: `buildRelationsPath({host, db, coll, docId, depth})` and the
`decodeFrom(enc)` inside `RelationsPage.tsx`.

## Performance characteristics

| Scenario                                  | Wall-clock                          |
|-------------------------------------------|--------------------------------------|
| Depth 1, narrow doc (3 outbound refs)     | ~50 ms (1 round trip, ~4 findOne)   |
| Depth 1, typical doc (10 outbound refs)   | ~100 ms                              |
| Depth 2, well-indexed inbound (`userId_1`) | ~200–400 ms                          |
| Depth 3, unindexed inbound                 | seconds. Hits MAX_NODES often.       |
| Truncated (200 nodes)                      | Inbound caps kick in; capped chip shown |

**Heavily inbound-pointed-to documents** (a popular user with 10k orders)
are the worst case for inbound expansion. The `MAX_FANOUT` cap limits each
direction to 25 per node, so depth 1 stays bounded. Depth 2 with a popular
intermediate node is what hits `MAX_NODES`.

**Recommendation.** Index any field on which you expect inbound
expansion. The BFS issues `db.collection.find({ field: oid }).limit(25)`
for each potential inbound field × each candidate collection — without an
index, that's a collection scan per query.

## Failure modes & messaging

| Condition                                       | UI                                              |
|-------------------------------------------------|--------------------------------------------------|
| Doc not found (`docId` doesn't exist)           | EmptyState: "Document not found"                |
| Doc has no detected ObjectId refs               | EmptyState: "No references found"               |
| BFS truncated (>200 nodes)                       | "capped" chip in the toolbar count badge        |
| Backend error                                    | EmptyState with `friendlyError()`-mapped message |

## Future roadmap

Deferred from the MVP — would extend the graph from "investigate one doc"
to "investigate a system".

### Schema-declared relations

Today's heuristics are noise-tolerant but limited. A configuration layer
where users declare relations explicitly:

```yaml
# (sketch)
ecommerce:
  orders:
    userId: { references: users }
    items[].productId: { references: products }
  posts:
    authorId: { references: authors }
```

Would let us:
- Resolve fields the heuristics miss (`clientId` → `customers`)
- Disambiguate polymorphic references
- Skip the candidate-collection probing entirely (faster)

Persisted client-side (`mongonavigator.relations.v1`) per connection.

### Path highlighting between two nodes

Select two nodes → backend computes the shortest path between them (using
the same BFS, but bidirectionally) → highlight the edges + dim the rest.
Useful for "how does A connect to B?" investigations.

### Investigation snapshots

Save a graph state (root + depth + manual node positions) under a name,
recall later. The URL captures most of it already; this would let users
**annotate** ("this is the suspicious order chain") and re-open without
the BFS re-running.

### Animated edge labels

Today edges show a static field name. An animated streaming dot along the
edge would visually disambiguate direction and emphasize that this is a
foreign-key-like reference. Cheap, but pure polish.

### Collection-level overview

Instead of starting from a document, start from a *collection*:
- Sample N docs
- Compute reference frequency per field
- Render the collection-level graph: nodes are collections, edges are
  "field X of A points at B" with edge thickness = ref count

The doc-centric graph is great for one investigation. The collection-
centric view would be great for understanding a schema at a glance —
basically a discovered ER diagram.

### Search-and-focus within a graph

When a graph has many nodes, the user wants to find one by `_id` or by an
identifying field. A small search box in the toolbar that fuzzy-filters
nodes and pans/zooms to the hit would scale the feature to denser graphs.

### Backend caching / reference map

For repeated investigations on the same connection, cache a (cheap)
per-collection summary of which fields contain ObjectIds → which target
collection. Hit the cache before the per-query candidate probing.
Invalidate on `watch` events or on a TTL.

## Why this matters

Compass and Studio 3T treat documents as standalone. They're not — they're
nodes in an implicit graph that the application code understands but the
GUI doesn't surface. The relationship graph **makes that implicit graph
visible**, in one click, with the BFS doing the field-name guessing the
user would otherwise do by hand.

For database investigation workflows ("why is this order in this state?"
"who created this user?") this is the difference between five copy-pastes
and one click.
