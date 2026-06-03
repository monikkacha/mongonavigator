# Architecture

This document captures the system design and the non-obvious decisions behind
it. If you change one of the load-bearing assumptions (single-tenant backend,
EJSON on the wire, local-id-anchored routes), update this file too.

## Threat model: single-tenant trusted process

MongoNavigator is designed to be **self-hosted**. The backend is a long-running Node
process that the user controls. There is no multi-tenant story.

That single assumption simplifies a lot:

- The backend holds long-lived `MongoClient` instances in memory
  (`Map<connectionId, MongoClient>`) — fine because the process is long-lived.
- We don't need SSRF protection against arbitrary URIs — the user only points
  the backend at their own Mongo deployments.
- No per-user auth, sessions, or data isolation in the backend.
- Saved connections live client-side (browser localStorage).

If you ever want to expose this as a multi-tenant service, this doc and most of
the backend has to change.

## Runtime topology

Two deployment shapes share one codebase:

- **Dev** — Vite dev server on `5173` proxies `/api/*` to a long-running tsx
  on `4000`. CORS allows the cross-origin XHR. This is what `npm run dev`
  gives you.
- **Single-image** — the multi-stage `Dockerfile` produces one container.
  The compiled backend reads `STATIC_DIR` at startup and serves the Vite
  build itself with an SPA fallback (`/^\/(?!api(?:\/|$)).*/` → `index.html`).
  CORS is skipped (same origin). Hashed assets get a year-long immutable
  cache; `index.html` is `no-cache`. One process, one port, no nginx.

The frontend's API client uses **relative `/api`** paths in both modes, so
no build-time switch is needed.

## Backend (`/backend`)

- **Express + TypeScript** with ESM modules.
- **`mongodb` native driver** (not Mongoose). This is an explorer, not an app —
  we never want to impose schemas.
- **EJSON on the wire.** Mongo has types JSON can't represent (`ObjectId`,
  `Date`, `Decimal128`, `Long`, `Binary`, …). Plain `JSON.stringify` silently
  corrupts them. We use `bson.EJSON` for both request bodies and responses so
  every type round-trips.
- **In-memory `Map<backendConnectionId, MongoClient>`.** The id is generated
  per-connect; it's *ephemeral* — it dies when the process restarts. See "How
  the client survives a backend restart" below.
- **Read-only mode** is a flag on the connection. Middleware blocks
  insert/update/delete on read-only connections with `403 READ_ONLY`. Cheap to
  build, prevents people pointing at prod and writing.
- **Forbidden filter operators.** `$where`, `$function`, `$accumulator` are
  rejected with `400`. They allow server-side JS execution; even in a trusted
  single-tenant tool, this guards against pasting prod queries by mistake.
- **Destructive endpoints require an explicit confirmation payload.** DELETE
  routes for databases and collections expect `{ confirmed: true, name }`
  where `name` matches the path param. Backends should never trust the
  frontend to "have asked" — the typed name is the only thing that proves
  intent.
- **Reserved databases.** `admin`, `config`, `local` cannot be created or
  dropped through the API (returns `RESERVED`).
- **Error envelope.** All non-2xx responses come back as
  `{ error: string, code?: string }`. The frontend maps common `code` values
  (`EXISTS`, `RESERVED`, `INVALID_NAME`, `CONFIRM_MISMATCH`, `READ_ONLY`,
  `VALIDATION`, `DuplicateKey`, `NamespaceExists`) to friendly strings via
  `friendlyError()` before surfacing in toasts.

### API surface

All routes are prefixed `/api`. Request and response bodies are EJSON for any
endpoint that crosses Mongo types.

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
| POST   | `/connections/:id/databases`                                               | Create a database (with initial coll.)   |
| DELETE | `/connections/:id/databases/:db`                                           | Drop a database (`{confirmed, name}`)    |
| POST   | `/connections/:id/databases/:db/collections`                               | Create a collection                      |
| DELETE | `/connections/:id/databases/:db/collections/:coll`                         | Drop a collection (`{confirmed, name}`)  |
| POST   | `/connections/:id/databases/:db/collections/:coll/insert`                  | Insert a document (write)                |
| PUT    | `/connections/:id/databases/:db/collections/:coll/update`                  | Replace by filter (write)                |
| POST   | `/connections/:id/databases/:db/collections/:coll/delete`                  | Delete by filter (write)                 |

Page size is capped at `MAX_PAGE_SIZE = 200` for `query`. Pagination is
skip/limit — fine for the MVP, will hurt on very large collections. Switch to
`_id`-cursor pagination when that becomes a real problem.

## Frontend (`/frontend`)

- **React + Vite + TypeScript**, ShadCN-style UI on top of Tailwind v3.
- **TanStack Query** for server state (cache, refetch, pagination).
- **Zustand** for client state — themed in four stores:
  - `savedConnections` (persisted) — the user's connection book. Holds
    `{ localId, name, uri, readOnly }`.
  - `activeConnections` (**in-memory**) — `localId → { backendId, name,
    readOnly }`. Maps a saved connection to its current backend session. Not
    persisted because the backend's id is ephemeral.
  - `explorerStore` (persisted, schema v2) — per-connection **workspace** of
    tabs (selected db/collection, filter, page, open document id), keyed by
    `localId`. Each tab is its own state. v1 → v2 migration converts the old
    single-state-per-connection shape into a workspace with one tab.
  - `themeStore` (persisted) — `'light' | 'dark'`.

### How the client survives a backend restart

The URL is `/explorer/:localId`, where `localId` is the saved connection's
stable client-side id — **not** the backend's ephemeral id.

On `ExplorerPage` mount:

1. Look up the saved connection by `localId`. If missing → redirect to `/`.
2. Look up the active connection in `activeConnections`. If present → render.
3. If absent (page reload, backend restart): re-establish the session by
   calling `POST /api/connections` with the saved URI, then update
   `activeConnections` with the new `backendId`.

This means hard reloads — and even backend restarts — just trigger a transparent
reconnect. The user lands back on the same database, collection, page, filter,
and (if found on the current page) open document drawer.

### Why explorer state is persisted

Users get lost the moment "where I was" disappears. The `explorerStore`
remembers per connection a **workspace** of tabs. Each `TabState` carries:

- `db`, `collection`
- `filterText`, `skip`, `limit`
- `openDocId` — EJSON-stringified `_id` of the document drawer. On collection
  load, if a doc on the current page matches, the drawer reopens. If the doc
  isn't on this page, `openDocId` is left set so paginating to it reopens it.

The workspace also carries `activeTabId`. Switching connections never erases
the other's tabs. Persisted in `localStorage` under `mongonavigator.explorer.v1`
(schema `version: 2`).

### Tabs

A connection's workspace is a list of tabs. Each tab pins to one `(db,
collection)` and holds its own filter, page, and open-document state.

Behaviors:

- **Sidebar click** opens the collection in the active tab. **Cmd/Ctrl-click**
  or middle-click opens it in a new tab. If the active tab is empty (no
  collection selected), a plain click reuses it.
- **+** in the tab bar opens a fresh empty tab.
- **Middle-click on a tab** closes it (like a browser). Clicking the **×**
  works too.
- **Duplicate** copies the source tab's filter/page but resets the drawer so
  the two tabs don't fight over the same open document.
- Closing the last tab replaces it with a fresh empty tab — components never
  have to handle a tabless workspace.

Keyboard shortcuts (single-key, fire only when not typing in an input or the
Monaco editor — browsers reserve Cmd+T/W/1..9 so we can't bind those):

| Key   | Action          |
|-------|-----------------|
| `t`   | New tab         |
| `w`   | Close active tab|
| `d`   | Duplicate tab   |
| `1`–`9` | Switch to tab N |

### BSON value rendering

Table cells render with `<BsonValue />` which detects the actual BSON type and
shows a compact, type-tagged form: `OID 6a0b…3a82`, `DATE 2h ago`, `DEC 38.48`,
`LONG 12345678`, etc. The full canonical value is on the cell's `title`
attribute so hovering still reveals it. Plain primitives (strings, numbers)
render as-is; booleans get a colored chip.

### Document view (default) vs Table view

Mongo is document-oriented, so the default body for a Find tab is a
Compass-style **document feed** — one card per result, `_id` in the header,
expandable BSON-aware tree underneath, with a per-card Raw JSON toggle. Table
view is opt-in via the toolbar toggle and is only meaningful when the
documents are shape-consistent enough to flatten cleanly.

`viewMode` lives on `TabState` (`'documents'` | `'table'`, default `'documents'`).
Migration v3 → v4 backfills the field on existing persisted tabs. Two tabs on
the same collection can sit on different view modes — useful when one is the
"scan everything" tab and the other is for export.

## Design system (Phase 3)

Tokens live in `src/index.css`. They are anchored on three brand colors:

- `--jet-black` = `hsl(196 93% 12%)` — deep cyan-leaning dark
- `--teal`      = `hsl(190 64% 34%)` — primary brand accent (`--brand`)
- `--pale-sky`  = `hsl(210 78% 86%)` — light foreground / brand foreground

From those we derive 9-step neutral surface scales for both themes plus
semantic `success`, `warning`, and `destructive` tones. Surface layering is
explicit:

| Layer            | Light                | Dark                  | Use                                |
|------------------|----------------------|-----------------------|------------------------------------|
| `surface-sunken` | very subtle off-white| deepest charcoal      | body canvas behind cards           |
| `background`     | base canvas          | one step lighter      | default surface for components     |
| `surface`        | tinted               | sidebar / topbar      | persistent chrome                  |
| `surface-raised` | white                | card / popover        | cards, dialogs, drawers            |
| `muted`          | …                    | …                     | input bg, subtle blocks            |

Tailwind utilities pick these up via `bg-background`, `bg-card`, `surface`,
`surface-raised`, `surface-sunken`, `bg-brand`, `bg-success`, `bg-warning`,
etc. `cn()` is the canonical join. **Don't sprinkle raw hex** — every color
should round-trip through a token so theme switching stays one source of
truth.

Two themes (`light` / `dark`) with `dark` as default. `ThemeProvider`
toggles the `.dark` class on `<html>`; Monaco reads the same store.

Typography is **Inter** (UI) and **JetBrains Mono** (code), self-hosted via
`@fontsource/*`. Inter is configured with feature flags
(`cv02/03/04/11`, `ss01`) for the cleaner numeric/letter alternates. The
mono variant turns on slashed-zero + ligatures (`ss01`, `zero`, `calt`).

Spacing has alias tokens `xs/sm/md/lg/xl/2xl` (in addition to Tailwind's
numeric scale) for intent-over-magnitude.

Radius is tight: `--radius-sm` 4px, `--radius` 6.4px (default), `--radius-lg`
10px — flatter than ShadCN's defaults, more IDE-like.

## Security notes (recap)

- Backend trusts its caller — only run it where you'd run `mongosh`.
- Filter sanitization strips server-side-code operators.
- `read-only` per connection enforced by middleware on write routes.
- No password storage. URIs land in `localStorage`; users that need real secret
  hygiene should plug in an OS keychain (planned, not built).

## Relationship graph (deep-link feature)

A document-centric BFS that turns ObjectId fields into a navigable graph.
Lives at `/explorer/:host/:db/:coll/graph?from=<base64url-EJSON-of-_id>&depth=N`.

- **Source of truth** is a single backend route: `POST
  /api/connections/:id/databases/:db/collections/:coll/relations`. It runs a
  BFS from `docId` with `depth` ∈ {1, 2, 3} and a fan-out cap of 25 per node.
- **Reference discovery** is heuristic, by field name —
  `userId`/`user_id`/`createdBy`/etc. map to candidate collections (`users`,
  `user`, etc.). The first candidate that exists *and* whose document is found
  by `_id` wins; subsequent candidates for the same field are not tried.
- **Inbound + outbound** in one pass: from each node, the BFS also queries
  other collections in the DB for inbound references by the same naming
  heuristic.
- **Hard cap** of 200 total nodes. Beyond that, the response is `truncated:
  true` and the client shows a chip. This is a safety valve against
  pathological fan-out.
- Renders with **React Flow** (`@xyflow/react`). Custom node types render the
  document's `_id` + one identifying field. Layout is a simple radial: root
  centered, direct outbound to the right, direct inbound to the left, the
  rest in a grid.

See [`relationship-graph.md`](relationship-graph.md) for the full subsystem
breakdown, heuristics, and the deliberately-deferred items.

## Further reading

- [`features.md`](features.md) — every shipped feature, its workflow, and the
  components / endpoints it touches
- [`frontend.md`](frontend.md) — routing, layout, stores, hooks, design
  system in depth
- [`backend.md`](backend.md) — route-by-route endpoint reference with example
  requests / responses, plus the connection manager and EJSON pipeline
- [`relationship-graph.md`](relationship-graph.md) — the relations BFS
  endpoint, the field-name heuristics, the graph renderer, and the
  intentionally-deferred items
- [`development.md`](development.md) — local setup, daily workflow, Docker
  workflow, troubleshooting

## Data flow for "open a document"

```
ConnectionsPage
   click → api.connect()
   activeConnections.set(localId, {backendId, ...})
   navigate(/explorer/:localId)
ExplorerPage
   reads localId → active connection → mounts Topbar/Sidebar/CollectionTable
Sidebar
   useQuery(['databases', backendId]) → list dbs
   click db → toggle expanded → useQuery(['collections', backendId, db])
   click collection → explorerStore.selectCollection(localId, db, coll)
CollectionTable
   reads explorerStore slice for this localId
   useQuery(['docs', backendId, db, coll, filter, skip, limit])
   click row → setDrawer({open, mode:'view', doc}) + setOpenDocId(localId, docIdKey)
Save → api.update(...) → invalidate ['docs', ...] → drawer closes → openDocId cleared
```
