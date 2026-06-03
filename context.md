# context.md — agent quick-onboard

You're about to work on **MongoNavigator**. This file is your two-minute primer.
Read it once; for any specific corner refer to the links at the bottom.

## What this is

A self-hosted MongoDB GUI explorer in the Compass family — connect to any
Mongo deployment, browse databases and collections, run filtered finds and
aggregations, view live change streams, and CRUD documents. **Self-hosted
only.** There is no managed-service ambition; assume the backend is a
long-running process the user controls.

## Tech stack

| Layer    | Stack                                                                 |
|----------|-----------------------------------------------------------------------|
| Frontend | React + Vite + TypeScript, Tailwind v3, ShadCN-style UI on Radix      |
|          | Zustand (client state) + TanStack Query (server state), Monaco editor |
| Backend  | Express + TypeScript (ESM), `mongodb` native driver, `bson` for EJSON |
| Build    | Multi-stage `Dockerfile` → single ~150 MB `node:20-alpine` image      |
| Demo DB  | Docker Compose with persistent Mongo 7 volume + faker-based seed      |

## Repo layout

```
mongolens-claude/
├── README.md               # quickstart + single-image distribution
├── context.md              # ← you are here
├── Dockerfile              # multi-stage: frontend-build → backend-build → runtime
├── .dockerignore
├── docker-compose.yml      # mongo + optional `app` profile for the bundled image
├── backend/
│   ├── package.json        # dependencies = runtime; devDependencies = build/test
│   ├── tsconfig.json
│   ├── scripts/seed.ts     # idempotent demo data (ecommerce + blog + analytics)
│   └── src/
│       ├── index.ts        # Express app; STATIC_DIR toggles single-image mode
│       ├── lib/            # connections (in-memory Map<id, MongoClient>),
│       │                   #   ejson body parser, filter safety, name validation
│       ├── middleware/     # readonly enforcement, error → friendly envelope
│       └── routes/         # connections, databases, documents, search, insights,
│                           #   aggregate, generator, watch (SSE)
├── frontend/
│   ├── package.json
│   ├── vite.config.ts      # dev server: /api → http://localhost:4000
│   └── src/
│       ├── App.tsx + main.tsx
│       ├── routes/         # ConnectionsPage, ExplorerPage
│       ├── components/     # ~30 React components — see "Where to find X" below
│       ├── stores/         # Zustand: savedConnections (persisted),
│       │                   #   activeConnections (in-memory), explorerStore
│       │                   #   (tabs workspace, persisted), tableLayout, pins,
│       │                   #   queryHistory, themeStore, toast
│       └── lib/            # api client, ejson helpers, hotkeys, jsondiff, names
└── docs/
    ├── architecture.md     # system design, API surface, key invariants
    ├── development.md      # daily workflow, Docker workflow, troubleshooting
    └── roadmap.md          # what shipped (Phase 1 → 2.6), what's deferred
```

## Design system (Phase 3)

- **Tokens live in `src/index.css`.** Color, radius, spacing aliases, shadows.
  Tailwind utilities map to them via the config.
- **Anchor colors**: jet-black / teal / pale-sky → derived 9-step neutral
  scale for each theme. Never hard-code hex in components; use `bg-card`,
  `surface-raised`, `text-foreground`, `text-brand`, etc.
- **Surface layering** (use whichever fits the role, never raw `bg-` colors):
  `surface-sunken` (canvas) → `background` → `surface` (sidebar / topbar) →
  `surface-raised` (cards, dialogs, drawers).
- **Fonts**: Inter (UI), JetBrains Mono (code/data). Self-hosted via
  `@fontsource/*` — no CDN dependency.
- **Dark is default**, set in `themeStore`. Monaco reads the same store.
- **Skeleton + EmptyState** are shared primitives. Don't write ad-hoc
  "Loading…" text or "No data" paragraphs — reach for these.
- **Drawer slide-in** uses the `animate-slide-in-right` + `animate-fade-in`
  utilities from Tailwind config. Side panels share this pattern.
- **DocumentList is virtualized** via `@tanstack/react-virtual` with
  dynamic measurement. Don't bypass it when adding new doc-list surfaces.

## Load-bearing invariants

These are decisions everything else relies on. If you break one, half the
codebase breaks; if you're tempted to break one, raise it explicitly with
the user first.

1. **Single-tenant trust model.** The backend trusts its caller — it's run
   by the same person it serves. No multi-tenant auth, no SSRF mitigation,
   no per-user isolation. Self-hosting is the entire safety story.
2. **EJSON on the wire.** Every request body and every response body that
   crosses Mongo types is parsed/stringified via `bson.EJSON` so `ObjectId`,
   `Date`, `Decimal128`, `Long`, `Binary` round-trip intact. Plain
   `JSON.stringify` silently corrupts these. Don't bypass `lib/ejson.ts` on
   either side.
3. **Backend `connectionId` is ephemeral.** It's a key into a
   `Map<id, MongoClient>` that dies with the process. The URL uses the
   client-side `localId` (the saved connection's stable id) and
   `ExplorerPage` transparently reconnects on hard reload / backend bounce.
   **Never persist `backendId` client-side.**
4. **Explorer state is persisted per `localId`, not per `backendId`.** Tabs,
   filters, page positions, open-document ids — all keyed on the stable id
   so they survive reload. The store is versioned (`mongonavigator.explorer.v1`
   storage key, schema version up to 4) with `migrate` functions for each
   bump.
5. **Tabs are the workspace.** Each find / aggregate workspace is a tab
   inside a per-connection `ConnectionWorkspace`. Per-tab state lives on
   `TabState` (db, collection, mode, viewMode, filterText, pipelineText,
   skip, limit, openDocId). Two tabs on the same collection are independent
   and intentional.
6. **Document view, not table view, is the default.** Mongo is
   document-oriented; `viewMode: 'documents'` renders Compass-style cards.
   `viewMode: 'table'` is opt-in via the toolbar.
7. **Destructive endpoints require an explicit confirmation payload.** Every
   DELETE that drops a database or collection requires
   `{ confirmed: true, name }` matching the path. Mismatch → `CONFIRM_MISMATCH`
   400. Reserved DBs (`admin`, `config`, `local`) are refused at the API.
8. **Forbidden filter operators.** `$where`, `$function`, `$accumulator` get
   400 — they enable server-side JS execution. Never relax this without
   explicit user intent.
9. **Zustand selectors must be reference-stable.** Returning fresh arrays /
   sets / objects from a selector triggers Zustand's infinite-loop guard
   and crashes the page. Use `useShallow` or pin a module-level fallback.
   This bit us once on `pins`/`useWorkspace`/`useCollectionBucket` — see
   the linked commits.

## Where to find X

| You're looking at…                            | Live here                                                       |
|-----------------------------------------------|-----------------------------------------------------------------|
| Routes table / API surface                    | `docs/architecture.md` (table at the top of the backend section)|
| Connection lifecycle (frontend ↔ backend)     | `frontend/src/stores/activeConnections.ts` + `ExplorerPage.tsx` |
| Tabs data model + migrations                  | `frontend/src/stores/explorerStore.ts`                           |
| BSON-aware cell / chip rendering              | `frontend/src/components/BsonValue.tsx`                          |
| Compass-style card view                       | `DocumentCard.tsx` + `DocumentList.tsx`                          |
| Table view (sticky `_id`, column picker)      | `CollectionTable.tsx` + `ColumnPicker.tsx`                       |
| Document drawer (Edit / Tree / Diff)          | `DocumentDrawer.tsx`, `DocumentTree.tsx`, `DiffViewer.tsx`       |
| Save flow with structured diff                | `SaveConfirmDialog.tsx` + `lib/jsondiff.ts`                      |
| Filter editor with history / favorites        | `QueryEditor.tsx` + `stores/queryHistory.ts`                     |
| Explain panel                                 | `ExplainPanel.tsx` + `backend/src/routes/documents.ts`           |
| Command palette + global search               | `CommandPalette.tsx` + `backend/src/routes/search.ts`            |
| Aggregation pipeline workbench                | `AggregateView.tsx` + `backend/src/routes/aggregate.ts`          |
| Insights / indexes / watch panels             | `InsightsPanel.tsx`, `IndexesPanel.tsx`, `WatchPanel.tsx`        |
| Toast system + severity-graded confirm dialog | `stores/toast.ts`, `Toaster.tsx`, `ConfirmationDialog.tsx`       |
| Sidebar (create DB / coll, delete, pinning)   | `Sidebar.tsx`                                                    |
| Static serve / SPA fallback                   | `backend/src/index.ts` (gated on `STATIC_DIR`)                   |
| Mongo name validation (server + mirror)       | `backend/src/lib/names.ts`, `frontend/src/lib/names.ts`          |

## How to run

```bash
# Dev (HMR for both, separate ports):
docker compose up -d                    # Mongo on 27017
cd backend  && npm install && npm run dev   # Express on 4000
cd frontend && npm install && npm run dev   # Vite   on 5173 (proxies /api → 4000)

# Demo data (3 dbs, BSON types in play):
cd backend && npm run seed

# Single-image build (production-style):
docker build -t mongonavigator .
docker run --rm -p 4000:4000 mongonavigator  # http://localhost:4000

# Or full stack via compose:
docker compose --profile app up -d --build
# Inside that, the app talks to Mongo at mongodb://mongo:27017
```

## Conventions that bite if ignored

- **DELETE endpoints with bodies.** `ejsonBody` now parses DELETE too — this
  is deliberate so destructive endpoints can carry `{ confirmed, name }`.
- **`useShallow` for Zustand list/set selectors.** See invariant 9.
- **Frontend imports BSON types from `bson` directly** (`new ObjectId(hex)`,
  etc.). Don't reach for the Node-only `mongodb` package on the client — the
  driver doesn't bundle there.
- **Hotkeys are single-key + not-in-input.** Browsers reserve Cmd+T/W/1..9;
  see `lib/hotkeys.ts`. Cmd+K is the only mod-key shortcut (palette).
- **Backend errors use `{ error, code }`.** Frontend translates codes via
  `friendlyError()` before toasting. Keep the envelope consistent.
- **Pagination is skip/limit, capped at 200.** Fine for a browser, lethal on
  large collections — flagged in roadmap for cursor pagination later.
- **Tab state migrations bump a `version` field on persist, not the storage
  key.** v1 → v2 added tabs; v2 → v3 added aggregate mode; v3 → v4 added
  `viewMode`. Adding a field? Add a migration step.

## When in doubt

- **API surface** → `docs/architecture.md`
- **How to deploy** → `docs/development.md` (Docker workflow section)
- **What shipped vs what's deferred** → `docs/roadmap.md`
- **The user's preferences** → `~/.claude/projects/.../memory/MEMORY.md`
  (terseness, no preamble, don't recap)
