# MongoNavigator

A self-hosted MongoDB GUI for developers — browse, query, and CRUD
documents on any deployment, and **visualize the implicit graph of
references between them** in one click. Compass-family ergonomics, with a
relationship graph that Compass doesn't have.

```
┌──────────────────────────────────────────────────────────────────┐
│  MongoNavigator  ·  local              ⌘K     ☼ ☾  ░▒▓           │
├──────┬───────────────────────────────────────────────────────────┤
│ DBS  │ ecommerce / orders   Find  Aggregate   Documents  Table   │
│ ──── │ ────────────────────────────────────────────────────────  │
│ ★    │ {                                                          │
│ ecom │   "status": "shipped"                                      │
│ ▼    │ }                                       Apply   Explain   │
│  ord │ ──────────────────────────────────────────────────────── │
│  use │  ✦ OID 6a0b…0e18                                          │
│  pro │    userId  OID 6a0b…0ec9     items  [4]     total  $51.44 │
│ blog │  ✦ OID 6a0b…0e1a                                          │
│ ana  │    userId  OID 6a0b…0e2f     items  [2]     total  $314.06│
└──────┴───────────────────────────────────────────────────────────┘
```

## Features

- **Modern dark UI** — Inter + JetBrains Mono, 9-step palette, density
  toggle, resizable sidebar
- **Database & collection management** — browse, create, drop with
  severity graded type-to-confirm dialogs
- **Document explorer** — Compass-style card feed by default, with a
  full Tree / Raw / Edit drawer
- **Table view** — opt-in, sticky `_id`, hide / pick columns, BSON-aware
  cells (`OID 6a0b…3a82`, `DATE 2h ago`, `DEC 38.48`)
- **Full CRUD** — insert, edit, delete with structured diff before save
  and inline preview before delete
- **Query workspace** — Monaco filter editor, history + favorites,
  Explain output, `COLLSCAN` warnings
- **Aggregation pipeline workbench** — per-stage `$count` so you can see
  where rows drop
- **Real-time change streams** — SSE-backed Watch panel (replica sets)
- **🌐 Relationship graph** — click any document → see every doc it
  references and is referenced by, navigable, depth 1–3.
  [Why it matters](#relationship-graph)
- **Multi-tab workspace** — each tab is its own filter/page/drawer state;
  workspaces persist across reloads
- **Shareable URLs** — credentials never in the URL; host-keyed routes
  with connect-then-redirect for recipients
- **Safe destructive actions** — type-to-confirm for drops, inline preview
  for deletes, color-coded toasts for every mutation
- **Workspace continuity** — explorer state (selected db, collection,
  filter, page, open document) persists per saved connection. Hard reload
  drops you back where you were.

## Screenshots

> *Coming soon. To capture your own:*
>
> 1. `docker compose up -d && cd backend && npm run dev`
> 2. `cd frontend && npm run dev && cd backend && npm run seed`
> 3. Open <http://localhost:5173>, connect to `mongodb://localhost:27017`.

| Surface              | What it shows                                          |
|----------------------|--------------------------------------------------------|
| **Dashboard**        | Saved connections grid on the home page                |
| **Collection explorer** | Sidebar + document feed for `ecommerce.orders`     |
| **Document drawer**  | Tree / Raw / Edit view with structured save confirm   |
| **Relationship graph** | One order with userId + items.productId expanded    |

## Installation

### Single-image Docker (recommended)

```bash
git clone <repo>
cd mongolens-claude
docker build -t mongonavigator .
docker run --rm -p 4000:4000 mongonavigator
# → http://localhost:4000
```

Image is **~155 MB** (`node:20-alpine` base). One container, one port, no
nginx.

### Full bundled stack (Mongo + MongoNavigator)

```bash
docker compose --profile app up -d --build
# → http://localhost:4000
# Connect with URI: mongodb://mongo:27017
```

### Local development

Requires Docker + Node 20+.

```bash
# 1. Start MongoDB (port 27017, persistent volume).
docker compose up -d

# 2. Backend — port 4000.
cd backend && npm install && npm run dev

# 3. Frontend — port 5173 (proxies /api → backend).
cd frontend && npm install && npm run dev

# 4. Optional: seed three realistic databases.
cd backend && npm run seed
```

Open <http://localhost:5173>, click **+ New connection**, point at
`mongodb://localhost:27017`. Done.

### Environment variables

Almost none — the design avoids env config. See
[`docs/development.md` › Environment variables](docs/development.md#environment-variables)
for the full table. Key ones:

| Variable      | Default                       | Purpose                                       |
|---------------|-------------------------------|-----------------------------------------------|
| `PORT`        | `4000`                        | Backend HTTP port                             |
| `STATIC_DIR`  | unset                         | Set to a path → single-image mode (Docker)   |
| `MONGO_URI`   | `mongodb://localhost:27017`   | Used only by the `seed` script                |

The running app never reads `MONGO_URI` — all connections come from the
UI.

## Usage

1. **Start MongoNavigator** (Docker or local dev — see above).
2. **Connect** to a MongoDB deployment via the connections page. Toggle
   **Read-only** to hard-block writes through this session.
3. **Browse** databases in the sidebar — click to expand collections;
   pin frequently-used ones.
4. **Explore** a collection — filter via the EJSON editor, switch
   between **Find** and **Aggregate** modes, toggle **Documents** /
   **Table** view.
5. **Manage** individual documents — click any card / row → drawer
   opens. **Edit** routes through a structured-diff confirm; **Delete**
   gets an inline preview confirm.
6. **Open the relationship graph** — click **Relations** in the drawer
   to see the document's outbound and inbound ObjectId references.
   Adjust depth 1–3.

### Keyboard shortcuts

| Key            | Action               |
|----------------|----------------------|
| ⌘ / Ctrl + K   | Command palette       |
| `t`            | New tab               |
| `w`            | Close active tab      |
| `d`            | Duplicate tab         |
| `1`–`9`        | Switch to tab N       |
| ⌘ / Ctrl + Enter (in editor) | Apply query / run pipeline |
| ⌘ / Ctrl + Shift + Enter      | Explain / per-stage count |

(Single-key shortcuts fire only outside text inputs and the Monaco editor.)

## Relationship graph

Mongo has no native foreign keys, but real applications still cross-
reference documents via ObjectId fields — `orders.userId → users._id`,
`posts.authorId → authors._id`. Compass shows the ID and stops. Most
investigations turn into a sequence of copy-paste-search-repeat.

MongoNavigator does that walk **automatically**:

1. Click any document → **Relations** in the drawer.
2. The backend runs a **BFS** from that document, depth 1–3, with
   heuristics like `userId → users` and `createdBy → users`.
3. **Both directions** in one pass — outbound references (this doc → that
   doc) and inbound references (other collections pointing at this doc).
4. Render as a graph (React Flow), root center, outbound right, inbound
   left, farther in a grid.
5. Click any node's **Open** → jump to that document in the explorer.

Total node cap of 200; per-node fan-out cap of 25; max depth 3 — bounded
so a popular shared document doesn't melt the page.

This turns flat document inspection into navigable graph exploration. For
"why is this order in this state?" or "who created this user?", it's the
difference between five copy-pastes and one click.

See [`docs/relationship-graph.md`](docs/relationship-graph.md) for the
full subsystem breakdown.

## Technology stack

### Frontend
- **React 19** + **Vite** + **TypeScript**
- **TailwindCSS v3** + **ShadCN-style UI** on Radix primitives
- **Zustand** (client state) + **TanStack Query** (server state)
- **Monaco** editor (filter / pipeline editing, JSON diffs)
- **React Flow** (`@xyflow/react`) for the relationship graph
- **`bson`** for EJSON round-tripping of BSON types

### Backend
- **Node 20** + **Express** + **TypeScript** (ESM)
- **`mongodb`** native driver (no Mongoose — this is an explorer, not an app)
- **`bson`** for EJSON on the wire
- **`zod`** for request validation
- **`@faker-js/faker`** for the data generator

### Build
- **Multi-stage `Dockerfile`** — frontend-build → backend-build → runtime
- **~155 MB** runtime image (`node:20-alpine` base)

## Project structure

```
mongolens-claude/
├── README.md               # this file
├── context.md              # 2-minute primer for new contributors
├── Dockerfile              # multi-stage build → single image
├── docker-compose.yml      # mongo + optional `app` profile
├── backend/
│   ├── package.json
│   ├── scripts/seed.ts     # idempotent demo data
│   └── src/
│       ├── index.ts        # Express app; STATIC_DIR toggles single-image mode
│       ├── lib/            # connections, ejson, filter, names
│       ├── middleware/     # readonly, error envelope
│       └── routes/         # connections, databases, documents, search, insights,
│                           #   aggregate, generator, watch, relations
├── frontend/
│   ├── package.json
│   ├── vite.config.ts      # dev server: /api → http://localhost:4000
│   └── src/
│       ├── App.tsx + main.tsx
│       ├── routes/         # ConnectionsPage, ExplorerPage, RelationsPage, HelpPage
│       ├── components/     # ~30 React components
│       ├── stores/         # Zustand: 8 stores, 7 persisted to localStorage
│       └── lib/            # api client, ejson, hotkeys, jsondiff, names, shareUrl
└── docs/
    ├── architecture.md     # system design, invariants, API surface
    ├── features.md         # every shipped feature
    ├── frontend.md         # routes, layout, stores, hooks, design system
    ├── backend.md          # endpoint reference + connection manager
    ├── relationship-graph.md   # the graph BFS, heuristics, renderer
    ├── development.md      # daily workflow, Docker, troubleshooting
    └── roadmap.md          # what shipped, what's deferred
```

## Development

```bash
# First time
docker compose up -d
cd backend && npm install
cd ../frontend && npm install

# Daily — three processes (Mongo in compose, two terminals for dev servers)
docker compose up -d                      # Mongo on 27017
cd backend && npm run dev                  # Express on 4000 (tsx watch)
cd frontend && npm run dev                 # Vite   on 5173 (proxies /api)

# Demo data
cd backend && npm run seed

# Typecheck
cd backend && npm run typecheck
cd frontend && npx tsc --noEmit
```

Full workflow including the Docker single-image build, the bundled-stack
compose profile, common scripts, and troubleshooting is in
[`docs/development.md`](docs/development.md).

For new contributors: start with [`context.md`](context.md) — the 2-minute
primer covers the load-bearing invariants (single-tenant trust, EJSON on
the wire, ephemeral backend connection ID, persisted explorer state) so
you don't break one by accident.

## Roadmap

Shipped and planned, by phase:

| Phase    | Status     | Theme                                                    |
|----------|------------|----------------------------------------------------------|
| Phase 1  | ✅ shipped | Working explorer MVP — connections, browse, CRUD         |
| Phase 2  | ✅ shipped | Multi-tab workbench — Monaco, history, palette, search   |
| Phase 2.5| ✅ shipped | Destructive-action UX — type-to-confirm, structured diffs |
| Phase 2.6| ✅ shipped | Compass-style document view as default                   |
| Phase 3  | ✅ shipped | UI redesign — design system, density, motion, a11y       |
| Phase 3.x| ✅ shipped | Shareable URLs, relationship graph, MongoNavigator rename |

**Planned / on the watch list** (not committed):
- Encrypted local storage for connection URIs (OS keychain integration)
- Schema-declared relationships for the graph (override the heuristics)
- Path highlighting between two nodes in the graph
- Resizable table columns + inline cell editing
- Workspaces (named groups of tabs)
- Split view (two tabs side by side)
- SQL-like query mode
- Embedded terminal
- Audit-trail capture on read-write connections
- A small Electron/Tauri shell for desktop distribution

Full breakdown including what was deliberately deferred from each phase is
in [`docs/roadmap.md`](docs/roadmap.md).

## Why MongoNavigator, not Compass?

Compass is the official tool, and is excellent for many things. The gaps
we wanted to close:

- **Relationship graph.** Compass shows ObjectIds, never the documents
  they point at. Our graph turns those references into a navigable view.
- **Multi-tab workspace, persisted.** Compass's single-collection focus
  loses your place when you walk away. We persist every tab's filter,
  page, and open-document drawer per saved connection.
- **Web-deployable, single-image.** Compass is a desktop binary. We ship
  one Docker image you can drop on any host (or run locally on
  `localhost:4000`).
- **Shareable URLs.** Send a teammate a URL that drops them on the exact
  view you're staring at, after they bring their own credentials.
- **Modern dark UI as a first-class concern.** Inter + JetBrains Mono,
  density toggle, slide-in animations on every panel.

MongoNavigator is **not** a Compass replacement for everything — schema
analysis, performance advisor, and Atlas integration all live in Compass
and are not in our roadmap. It's a complementary tool focused on
**day-to-day database investigation**.

## License

(To be determined — see `LICENSE` once added.)

For now: source available, self-hosted use intended. Reach out via the
repository for collaboration / licensing questions.

## Contributing

The project is in active development. If you want to contribute:

1. Read [`context.md`](context.md) — the 2-minute primer covers the
   invariants you must not break.
2. Read [`docs/architecture.md`](docs/architecture.md) for design
   rationale on anything load-bearing.
3. Open an issue describing the change you want to make before opening a
   large PR — small changes are fine to send directly.
4. Match the existing voice: terse code comments, no docstring bloat, no
   filler.

Bug reports welcome — include the Mongo version, the deployment shape
(standalone / replica set / Atlas), and a reproduction step.

---

**Docs index:**
[Architecture](docs/architecture.md) ·
[Features](docs/features.md) ·
[Frontend](docs/frontend.md) ·
[Backend](docs/backend.md) ·
[Relationship Graph](docs/relationship-graph.md) ·
[Development](docs/development.md) ·
[Roadmap](docs/roadmap.md)
