# Backend

Deep dive on the Express/TypeScript API. Pairs with
[`architecture.md`](architecture.md) (system-level) and
[`features.md`](features.md) (per feature).

## Folder layout

```
backend/
├── package.json
├── tsconfig.json
├── scripts/
│   └── seed.ts                   # idempotent demo data (ecommerce + blog + analytics)
└── src/
    ├── index.ts                  # Express app, route mounting, STATIC_DIR mode toggle
    ├── types/
    │   └── index.ts              # Shared types + FORBIDDEN_OPERATORS constant
    ├── lib/
    │   ├── connections.ts        # ConnectionManager — Map<id, MongoClient>
    │   ├── ejson.ts              # EJSON request body parser + sendEjson()
    │   ├── filter.ts             # assertSafeFilter — rejects $where/$function/$accumulator
    │   └── names.ts              # Mongo name validation (mirrored on the client)
    ├── middleware/
    │   ├── error.ts              # errorHandler — Zod / Mongo / generic → {error, code}
    │   └── readonly.ts           # enforceReadOnly — 403 on writes for read-only conns
    └── routes/
        ├── connections.ts        # /api/connections (open, test, list, close)
        ├── databases.ts          # /api/connections/:id/databases (list/create/drop)
        ├── documents.ts          # query / explain / insert / update / delete / insertMany
        ├── search.ts             # global search across collections
        ├── insights.ts           # field stats per collection
        ├── aggregate.ts          # aggregation pipeline + per-stage counts
        ├── generator.ts          # faker-templated bulk insert
        ├── watch.ts              # SSE change stream
        └── relations.ts          # relationship graph BFS
```

## Boot

[`src/index.ts`](../backend/src/index.ts) is the whole boot logic — ~85
lines.

```ts
const STATIC_DIR = process.env.STATIC_DIR ? path.resolve(...) : null;
const app = express();
if (!STATIC_DIR) app.use(cors({ origin: ORIGIN }));   // dev only
app.use(ejsonBody('5mb'));
app.get('/api/health', ...);
app.use('/api/connections', connectionsRouter);
// ... routers mounted under /api/connections/:id/databases ...
if (STATIC_DIR) {
  app.use(express.static(STATIC_DIR, { ... }));
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => res.sendFile(...));
}
app.use(errorHandler);
app.listen(PORT);
```

**Two modes** in one binary, gated by `STATIC_DIR`:

| Mode          | Trigger                | What it does                                                   |
|---------------|------------------------|----------------------------------------------------------------|
| API-only      | `STATIC_DIR` unset     | CORS allowed for `CORS_ORIGIN`, no static serving              |
| Single-image  | `STATIC_DIR=/some/dir` | Serves the React bundle + SPA fallback, CORS skipped (same-origin) |

The single-image variant is what the `Dockerfile`'s runtime stage produces.

## Connection manager (`lib/connections.ts`)

In-memory `Map<connectionId, { config, client }>`. Created on `POST
/api/connections`; the `id` is a freshly-generated UUID returned to the
client; the `MongoClient` stays alive for the process's lifetime (or until
`DELETE /api/connections/:id`).

Key methods:

| Method                 | Purpose                                                         |
|------------------------|-----------------------------------------------------------------|
| `connect({name,uri,readOnly})` | Open + ping; returns `ConnectionMeta` (no client exposed) |
| `test(uri)`            | Probe without persisting; returns `{ok}` or `{ok:false,error}`   |
| `require(id)`          | Fetch or throw a 404                                            |
| `disconnect(id)`       | Close the client, remove from the map                           |
| `shutdown()`           | Close every client on SIGINT/SIGTERM                            |

**The `connectionId` is ephemeral.** When the process restarts, the map is
empty; the frontend's `localId`-anchored URL triggers a transparent
reconnect on the next page load. Anyone making the backend stateful must
hand out resume tokens or accept this property.

## EJSON pipeline (`lib/ejson.ts`)

Every request body and every response body that carries Mongo types is
parsed/stringified via `bson.EJSON`. Plain `JSON.stringify` silently
corrupts `ObjectId` / `Date` / `Decimal128` / `Long` / `Binary`.

- **`ejsonBody(limit)`** — Express middleware. Replaces `express.json()` so
  request bodies parse via `EJSON.parse(text, { relaxed: true })`. Applied
  globally in `index.ts`.
- **`sendEjson(res, value)`** — response helper. Stringifies the payload
  with `EJSON.stringify` and sets the `Content-Type` to
  `application/json; charset=utf-8`.

**DELETE bodies are parsed.** Most parsers skip GET / DELETE; ours
deliberately accepts DELETE bodies because destructive endpoints carry
`{ confirmed, name }` payloads.

## Forbidden filter operators (`lib/filter.ts`)

A recursive walk over an arbitrary filter tree that throws `400` if it
finds any of:

- `$where` — server-side JS predicate
- `$function` — server-side JS function in an `$expr`
- `$accumulator` — custom aggregation accumulator (JS)

`FORBIDDEN_OPERATORS` is the canonical set in `types/index.ts`. Even in a
trusted single-tenant context, blocking server-side JS execution is cheap
insurance against pasting prod-style queries by mistake.

The check is invoked from every route that takes a filter (query, explain,
update, delete, search, insights, aggregate).

## Read-only enforcement (`middleware/readonly.ts`)

Per-connection `readOnly: boolean` flag set at connect time. The
`enforceReadOnly` middleware (mounted before every write handler in
`documents.ts`, `databases.ts`, `generator.ts`) returns
`403 { code: 'READ_ONLY' }` when the connection is read-only.

Write routes:
- `POST /databases` (create db)
- `DELETE /databases/:db` (drop db)
- `POST /databases/:db/collections` (create collection)
- `DELETE /databases/:db/collections/:coll` (drop collection)
- `POST/PUT/DELETE` document operations
- `POST /generate` (faker insertion)
- `POST /insertMany`

## Error envelope (`middleware/error.ts`)

All non-2xx responses: `{ error: string, code?: string }`.

Translations:

| Source                         | Status | `code` value                            |
|--------------------------------|--------|------------------------------------------|
| `ZodError` (request body)      | 400    | `VALIDATION`                             |
| `MongoServerError` 11000       | 409    | `DuplicateKey` (Mongo's canonical codeName) |
| `MongoServerError` other       | 400    | `<codeName>` or `MONGO_<code>`           |
| `READ_ONLY` middleware         | 403    | `READ_ONLY`                              |
| Reserved DB                    | 400    | `RESERVED`                               |
| Name validation                | 400    | `INVALID_NAME`                           |
| Confirm payload mismatch       | 400    | `CONFIRM_MISMATCH`                       |
| Connection not found           | 404    | (no code)                                |
| Forbidden operator             | 400    | (no code; message is the explanation)    |

The frontend `friendlyError()` maps these to human strings before toasting.

## Name validation (`lib/names.ts`)

Same rules apply server- and client-side (`frontend/src/lib/names.ts`
mirrors). Rejects:
- Spaces, `/`, `\`, `.`, `"`, `$`, null bytes
- System-prefixed names (`system.*`)
- Reserved DBs (`admin`, `config`, `local`)
- Empty / over-length names

Server validation is authoritative — the client mirror is for live red-
underline UX, never for security.

## API surface

All routes are prefixed `/api`. Request and response bodies are EJSON
wherever a type-bearing field can appear.

| Method | Path                                                                       | Purpose                                  |
|--------|----------------------------------------------------------------------------|------------------------------------------|
| GET    | `/health`                                                                  | Liveness + active connection count       |
| POST   | `/connections`                                                             | Open a connection, returns `{ id, … }`   |
| POST   | `/connections/test`                                                        | Probe a URI without persisting           |
| GET    | `/connections`                                                             | List active connections                  |
| DELETE | `/connections/:id`                                                         | Close a backend connection               |
| GET    | `/connections/:id/databases`                                               | List databases                           |
| GET    | `/connections/:id/databases/:db/collections`                               | List collections                         |
| POST   | `/connections/:id/databases/:db/collections/:coll/query`                   | Filter + paginate documents              |
| POST   | `/connections/:id/databases/:db/collections/:coll/explain`                 | `executionStats` plan for a find         |
| POST   | `/connections/:id/search`                                                  | Global search across collections         |
| POST   | `/connections/:id/databases/:db/collections/:coll/insights`                | Field stats from a sampled subset        |
| POST   | `/connections/:id/databases/:db/collections/:coll/aggregate`               | Run an aggregation pipeline              |
| POST   | `/connections/:id/databases/:db/collections/:coll/aggregate/stages`        | Per-stage `$count` for a pipeline        |
| POST   | `/connections/:id/databases/:db/collections/:coll/insertMany`              | Bulk insert (write)                      |
| POST   | `/connections/:id/databases/:db/collections/:coll/generate`                | Insert faker-templated documents (write) |
| GET    | `/connections/:id/databases/:db/collections/:coll/indexes`                 | List indexes + `$indexStats` usage       |
| GET    | `/connections/:id/databases/:db/collections/:coll/watch`                   | SSE change stream (requires replica set) |
| POST   | `/connections/:id/databases/:db/collections/:coll/relations`               | Relationship graph BFS                   |
| POST   | `/connections/:id/databases`                                               | Create a database (with initial coll.)   |
| DELETE | `/connections/:id/databases/:db`                                           | Drop a database (`{confirmed, name}`)    |
| POST   | `/connections/:id/databases/:db/collections`                               | Create a collection                      |
| DELETE | `/connections/:id/databases/:db/collections/:coll`                         | Drop a collection (`{confirmed, name}`)  |
| POST   | `/connections/:id/databases/:db/collections/:coll/insert`                  | Insert a document (write)                |
| PUT    | `/connections/:id/databases/:db/collections/:coll/update`                  | Replace by filter (write)                |
| POST   | `/connections/:id/databases/:db/collections/:coll/delete`                  | Delete by filter (write)                 |

`MAX_PAGE_SIZE = 200` for `query`. Pagination is skip/limit — fine for the
MVP, will hurt on very large collections. Switch to `_id`-cursor pagination
when that becomes a real problem.

## Endpoint reference (with examples)

All examples assume `API=http://localhost:4000/api` and an open connection
`$ID`.

### Open a connection

```bash
curl -s -X POST $API/connections \
  -H 'Content-Type: application/json' \
  -d '{"name":"local","uri":"mongodb://localhost:27017","readOnly":false}'
```
```json
{ "id": "0e9b...", "name": "local", "readOnly": false, "createdAt": 1717449600000 }
```

### List databases / collections

```bash
curl -s $API/connections/$ID/databases
# → { "databases": [{ "name": "ecommerce", "sizeOnDisk": 12345, "empty": false }, ...] }

curl -s $API/connections/$ID/databases/ecommerce/collections
# → { "collections": [{ "name": "users", "type": "collection" }, ...] }
```

### Query

```bash
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/query \
  -H 'Content-Type: application/json' \
  -d '{"filter":{"isActive":true},"skip":0,"limit":50,"sort":{"createdAt":-1}}'
```
```json
{
  "documents": [
    { "_id": { "$oid": "..." }, "name": "Ada Lovelace", "isActive": true, ... }
  ],
  "total": 142
}
```

### Explain

```bash
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/explain \
  -H 'Content-Type: application/json' \
  -d '{"filter":{"isActive":true}}'
```

Returns `executionStats`-flavor output. The UI summarizes; the raw plan is
available too.

### Insert / Update / Delete

```bash
# Insert
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/insert \
  -H 'Content-Type: application/json' \
  -d '{"doc":{"name":"Grace Hopper","isActive":true}}'

# Update — replace by filter
curl -s -X PUT $API/connections/$ID/databases/ecommerce/collections/users/update \
  -H 'Content-Type: application/json' \
  -d '{"filter":{"_id":{"$oid":"..."}},"replacement":{"name":"...","isActive":false}}'

# Delete one
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/delete \
  -H 'Content-Type: application/json' \
  -d '{"filter":{"_id":{"$oid":"..."}}}'
```

All three return `{ ok: true, ... }` on success or `403 { code: 'READ_ONLY' }`
when the connection is read-only.

### Create / drop database

```bash
# Create db (with initial collection — Mongo creates DBs lazily)
curl -s -X POST $API/connections/$ID/databases \
  -H 'Content-Type: application/json' \
  -d '{"name":"my_app","initialCollection":"users"}'

# Drop db (requires confirmed + name match)
curl -s -X DELETE $API/connections/$ID/databases/my_app \
  -H 'Content-Type: application/json' \
  -d '{"confirmed":true,"name":"my_app"}'
```

Reserved DBs (`admin`, `config`, `local`) → `400 { code: 'RESERVED' }`.

### Create / drop collection

```bash
curl -s -X POST $API/connections/$ID/databases/my_app/collections \
  -H 'Content-Type: application/json' \
  -d '{"name":"users"}'

curl -s -X DELETE $API/connections/$ID/databases/my_app/collections/users \
  -H 'Content-Type: application/json' \
  -d '{"confirmed":true,"name":"users"}'
```

### Aggregate

```bash
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/orders/aggregate \
  -H 'Content-Type: application/json' \
  -d '{"pipeline":[{"$match":{"status":"shipped"}},{"$group":{"_id":"$userId","total":{"$sum":1}}}]}'
```

Per-stage counts (sidebar in the UI):

```bash
curl -s -X POST $API/connections/$ID/databases/.../aggregate/stages \
  -d '{"pipeline":[...]}'
# → { "counts": [ {"stage":0,"count":10000}, {"stage":1,"count":200}, ... ] }
```

### Search

```bash
curl -s -X POST $API/connections/$ID/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"ada","limit":20}'
```

Probes top-level string fields per collection (sampled from one doc) and
runs case-insensitive `$regex`. If the query parses as a 24-hex ObjectId,
also matches `_id` and any `*Id` fields by equality.

### Insights

```bash
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/users/insights \
  -d '{"sampleSize":1000}'
# → { "fields": [ {"name":"name","presence":1.0,"types":{"string":1.0},"topValues":[...]}, ... ] }
```

### Indexes

```bash
curl -s $API/connections/$ID/databases/ecommerce/collections/users/indexes
# → { "indexes": [ {"name":"_id_","keys":{"_id":1},"unique":true,"ops":12345}, ... ] }
```

### Watch (SSE)

```bash
curl -s $API/connections/$ID/databases/ecommerce/collections/orders/watch
# Streams events as Server-Sent Events:
#   data: {"operationType":"insert","documentKey":{"_id":"..."}, ...}
#   data: {"operationType":"update", ...}
```

Requires Mongo deployment to be a replica set or sharded cluster.

### Relations

```bash
curl -s -X POST $API/connections/$ID/databases/ecommerce/collections/orders/relations \
  -H 'Content-Type: application/json' \
  -d '{"docId":{"$oid":"..."},"depth":2}'
# → { "nodes": [...], "edges": [...], "truncated": false }
```

See [`relationship-graph.md`](relationship-graph.md) for the BFS algorithm
and heuristics.

### Generate (Faker template)

```bash
curl -s -X POST $API/connections/$ID/databases/.../generate \
  -H 'Content-Type: application/json' \
  -d '{"template":{"name":"{{name.fullName}}","age":"{{number.int:min=18,max=70}}"},"count":50,"preview":false}'
```

Tokens are `{{module.method}}` or `{{module.method:k=v,k=v}}`. The dotted
path resolves against the `@faker-js/faker` namespace. Up to 5,000 per call.

## Query execution flow (end-to-end)

For a `POST /query`:

```
Client                                  Backend
  │ POST .../query                        │
  │   body: { filter, skip, limit }       │
  │      (EJSON-stringified)              │
  ├──────────────────────────────────────►│
  │                                       │ 1. ejsonBody → req.body = EJSON.parse(text)
  │                                       │ 2. router /query handler:
  │                                       │    a. zod parse → schema-valid?
  │                                       │    b. connectionManager.require(:id)
  │                                       │    c. assertSafeFilter(filter)
  │                                       │    d. coll.find(filter).skip(skip).limit(limit)
  │                                       │    e. coll.countDocuments(filter) — for `total`
  │                                       │ 3. sendEjson(res, { documents, total })
  │                                       │
  │◄──────────────────────────────────────┤
  │  { documents: [...], total: 142 }     │
  │    (EJSON, BSON types intact)         │
  │                                       │
TanStack Query caches under
  ['docs', backendId, db, coll, filter, skip, limit]
```

Anything that fails along the way bubbles to `errorHandler` and lands on
the client as `{ error, code? }`.

## MongoDB interaction strategy

- **Native driver, not Mongoose.** This is an explorer, not an app — we
  never want to impose schemas. Driver primitives (`find`, `aggregate`,
  `watch`, `listCollections`) map 1-to-1 to routes.
- **One `MongoClient` per connection,** held in-process for the connection's
  lifetime. Connection pooling is Mongo's; we just don't churn clients.
- **`db('admin').command({ ping: 1 })`** after `connect()` — fail fast if
  the URI is wrong, rather than at first query time.
- **`serverSelectionTimeoutMS: 5000`** — five-second cap on initial
  connection. The UI surfaces a friendly error past that.
- **EJSON everywhere.** Driver returns native BSON types; we let `bson.EJSON`
  serialize on the way out.
- **Aggregations cap at 200 docs in the response.** A `$count` stage is
  appended for the per-stage-count endpoint.
- **Change streams** use `collection.watch()` over SSE. Closing the SSE
  ends the watch cursor server-side.

## Tests

There are no automated tests today. The seed script + manual curl examples
(see [`development.md`](development.md)) serve as the sanity-check pass.
Adding `vitest` + `supertest` is a reasonable next step.
