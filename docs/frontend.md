# Frontend

Deep dive on the React/Vite app. Pairs with [`architecture.md`](architecture.md)
(system-level) and [`features.md`](features.md) (feature-by-feature).

## Folder layout

```
frontend/
├── index.html                    # title + favicon, single root div
├── vite.config.ts                # dev server: /api → http://localhost:4000
├── tailwind.config.js            # tokens (colors, radius, keyframes, animations)
├── postcss.config.js
├── package.json
└── src/
    ├── main.tsx                  # Root render: QueryClient, Theme, Density, Router, Toaster
    ├── App.tsx                   # Route table
    ├── index.css                 # Design tokens (CSS vars), global styles
    ├── routes/
    │   ├── ConnectionsPage.tsx   # /
    │   ├── ExplorerPage.tsx      # /explorer/:host/*
    │   ├── RelationsPage.tsx     # /explorer/:host/:db/:coll/graph
    │   └── HelpPage.tsx          # /help
    ├── components/               # ~30 components — see below
    │   └── ui/                   # ShadCN-style primitives (Button, Skeleton, …)
    ├── stores/                   # Zustand: 8 stores, 7 persisted
    └── lib/                      # api client, ejson, hotkeys, jsondiff, names,
                                  # shareUrl, useDocumentTitle, utils
```

## Routing

Routes are defined in [`App.tsx`](../frontend/src/App.tsx):

| Path                                    | Component         | Purpose                  |
|-----------------------------------------|-------------------|--------------------------|
| `/`                                     | `ConnectionsPage` | Saved connections grid    |
| `/explorer/:host/:db/:coll/graph`       | `RelationsPage`   | Relationship graph        |
| `/explorer/:host/*`                     | `ExplorerPage`    | Main explorer (splat)    |
| `/help`                                 | `HelpPage`        | In-app docs              |
| `*`                                     | `<Navigate to="/" />` | Unknown → home       |

**Route order matters** — the `/graph` route is declared **before** the
splat so React Router matches it first.

**URL shape** for the explorer:
```
/explorer/:host/:db?/:coll?
  ?mode=find|aggregate
  &view=documents|table
  &filter=<base64url(EJSON)>           omitted when {}
  &pipeline=<base64url(EJSON)>         aggregate only
  &skip=<int>
  &doc=<base64url(EJSON-id)>
```

`:host` is the URI's `host[:port]` only — credentials never appear in the
URL. Saved connections are looked up by host on page load. If none match,
the user is redirected to `/?connect=<uri>&returnTo=<this-path>`.

See [`lib/shareUrl.ts`](../frontend/src/lib/shareUrl.ts) for the URL ↔
state codec.

## Layout

```
┌────────────────────────────────────────────────────────────────────┐
│  Topbar  (brand · connection · share · theme · density)           │
├──────────────┬─────────────────────────────────────────────────────┤
│              │  TabBar  (tab pills · + new)                         │
│  Sidebar     ├─────────────────────────────────────────────────────┤
│              │                                                       │
│  · pinned    │  CollectionTable  (toolbar · filter · body · pager) │
│  · databases │                                                       │
│  · collections│        ┌─────────────────────────────────┐         │
│              │        │  DocumentDrawer  (slides in)    │         │
│              │        └─────────────────────────────────┘         │
└──────────────┴─────────────────────────────────────────────────────┘
```

- **Topbar** (`Topbar.tsx`) — brand, breadcrumb, share button, theme +
  density toggles, command-palette trigger.
- **Sidebar** (`Sidebar.tsx`) — resizable (200 – 480 px, drag the right
  border) and collapsible. Width persists in `uiLayout` store.
- **TabBar** (`TabBar.tsx`) — one pill per open tab plus a `+`. Middle-
  click and `×` close.
- **CollectionTable** (`CollectionTable.tsx`) — the entire tab body
  (toolbar, filter editor, results, pager). Misnamed — it owns both the
  documents view AND the table view.
- **DocumentDrawer** (`DocumentDrawer.tsx`) — slides in from the right
  with a backdrop fade.

## Components

Roughly grouped by responsibility (`components/ui/` are ShadCN-style
primitives — Button, Skeleton, Switch, etc.).

### Page chrome
- `Topbar.tsx` — top brand + actions
- `Sidebar.tsx` — DB / collection tree with pinning, create / delete
- `TabBar.tsx` — tab pills

### Find / Aggregate body
- `CollectionTable.tsx` — orchestrates everything inside a tab
- `QueryEditor.tsx` — Monaco filter editor with history / favorites
- `AggregateView.tsx` — aggregate mode (pipeline editor + run / stages)
- `ExplainPanel.tsx` — Explain output side panel
- `ColumnPicker.tsx` — column visibility chooser (table view)

### Document presentation
- `DocumentList.tsx` — virtualized doc-card feed (`@tanstack/react-virtual`)
- `DocumentCard.tsx` — single card (Tree / Raw toggle, hover Edit, copy `_id`)
- `DocumentTree.tsx` — BSON-aware nested renderer (reused in drawer)
- `BsonValue.tsx` — type-tagged cell value (OID / DATE / DEC / LONG / BIN)
- `JsonEditor.tsx` — Monaco wrapper with theme + EJSON formatting

### Document drawer
- `DocumentDrawer.tsx` — slide-in viewer / editor
- `DiffViewer.tsx` — raw Monaco DiffEditor (used by edit mode)
- `SaveConfirmDialog.tsx` — structured diff before commit

### Side panels (slide-in from the right)
- `InsightsPanel.tsx` — field stats + top values
- `IndexesPanel.tsx` — indexes list with `$indexStats`
- `WatchPanel.tsx` — SSE change stream events

### Relationship graph
- `RelationGraph.tsx` — React Flow renderer
- `RelationNode.tsx` — custom node

### Connection management
- `NewConnectionForm.tsx` — add / edit / test a connection
- `CreateDatabaseDialog.tsx`, `CreateCollectionDialog.tsx`
- `ConfirmationDialog.tsx` — severity-graded destructive confirm

### Global / utility
- `CommandPalette.tsx` — Cmd+K palette
- `EmptyState.tsx`, `Toaster.tsx` — shared primitives
- `GenerateDialog.tsx` — Faker data generator

## Hooks (`lib/`)

Shared, single-purpose hooks. Component-specific hooks stay co-located.

- **`useHotkeys`** (`lib/hotkeys.ts`) — single-key shortcuts that fire only
  outside text inputs / Monaco. Browsers reserve `Cmd+T/W/1..9`, so most of
  ours are bare keys.
- **`useDocumentTitle`** (`lib/useDocumentTitle.ts`) — sets `document.title`
  reactively. Wired into each page.

## Stores (Zustand)

| Store              | File                  | Persisted | LocalStorage key                  | Holds                                             |
|--------------------|-----------------------|-----------|-----------------------------------|---------------------------------------------------|
| `useSavedConnections` | `savedConnections.ts` | yes | `mongonavigator.savedConnections.v1` | The user's connection book                       |
| `useActiveConnections` | `activeConnections.ts` | **no** (in-memory) | — | `localId → { backendId, name, readOnly }` |
| `useExplorerStore` | `explorerStore.ts`    | yes (v4)  | `mongonavigator.explorer.v1`     | Per-connection workspace of tabs                  |
| `useTableLayout`   | `tableLayout.ts`      | yes       | `mongonavigator.tableLayout.v1`  | Per-`(conn, db, coll)` column choices             |
| `usePins`          | `pins.ts`             | yes       | `mongonavigator.pins.v1`         | Pinned collections per saved connection           |
| `useQueryHistory`  | `queryHistory.ts`     | yes       | `mongonavigator.queryHistory.v1` | Query history + favorites per `(conn, db, coll)`  |
| `useTheme`         | `themeStore.ts`       | yes       | `mongonavigator.theme.v1`        | `'light'` \| `'dark'`                              |
| `useUiLayout`      | `uiLayout.ts`         | yes       | `mongonavigator.uiLayout.v1`     | Sidebar width / collapsed, density                |
| `useToastStore`    | `toast.ts`            | no        | —                                 | Toast queue                                       |

### Why two connection stores?

`savedConnections` is the user-managed book (URIs, names, read-only flags) —
persisted. `activeConnections` maps each saved `localId` to its **current**
`backendId` — **not** persisted because `backendId` is ephemeral (dies with
the backend process). The split lets a hard reload survive: look up the
saved connection by `localId`, see no active session, transparently
reconnect, update the active map.

### `explorerStore` shape

```ts
interface TabState {
  id: string;
  db: string | null;
  collection: string | null;
  mode: 'find' | 'aggregate';
  viewMode: 'documents' | 'table';
  filterText: string;
  pipelineText: string;
  skip: number;
  limit: number;
  openDocId: string | null;   // EJSON-stringified _id
}

interface ConnectionWorkspace {
  tabs: TabState[];
  activeTabId: string | null;
}

interface State {
  byConnection: Record<string /* localId */, ConnectionWorkspace>;
  // ... actions
}
```

Persisted with `version: 4`. Migrations:
- v0/v1 → v2: flat per-connection state → workspace with one tab
- v2 → v3: each tab gains `mode` + `pipelineText`
- v3 → v4: each tab gains `viewMode`

### Critical action: `replaceWorkspace`

`replaceWorkspace(localId, init)` wipes every tab in the workspace and
seeds it with a single fresh tab. Used by the **external URL paste** flow —
"discard older state, accept new" — to avoid the flicker that older
"find matching tab and patch" strategies produced when state diverged.

## Server state (TanStack Query)

We use it for everything that comes from the backend. No `useEffect(() => fetch())`.

**Query keys** are namespaced and include every input that should
invalidate independently:

| Key shape                                                                | Used in                       |
|--------------------------------------------------------------------------|-------------------------------|
| `['databases', backendId]`                                              | Sidebar DB list               |
| `['collections', backendId, db]`                                        | Sidebar collections           |
| `['docs', backendId, db, coll, filterText, skip, limit]`                | CollectionTable               |
| `['indexes', backendId, db, coll]`                                       | Indexes panel                 |
| `['insights', backendId, db, coll]`                                      | Insights panel                |
| `['explain', backendId, db, coll, filterText]`                          | Explain panel                 |

**Defaults** (set in `main.tsx`):
- `retry: 1` — one auto-retry is enough; persistent failures are real
- `refetchOnWindowFocus: false` — too noisy in an explorer
- `staleTime: 30_000` — 30 s freshness window

**Mutations** invalidate the relevant `['docs', …]` key on success. They
also fire toasts; see [`features.md` › Toasts](features.md#toasts-notifications).

## API client (`lib/api.ts`)

Thin wrapper around `fetch` that:
- Always hits **relative `/api/...`** paths (dev: proxied; prod: same-origin)
- Serializes request bodies via `EJSON.stringify`
- Parses responses via `EJSON.parse` so BSON types round-trip
- Throws an `ApiError` carrying `{ status, code, message }` so callers can
  branch on `err.code === 'READ_ONLY'`, etc.
- Provides `friendlyError(err)` to translate known codes into human strings
  for toasts.

```ts
// Example: query a collection
const { documents, total } = await api.query(backendId, db, coll, {
  filter: { isActive: true },
  skip: 0,
  limit: 50,
});
```

`ApiError.code` values used in practice: `EXISTS`, `RESERVED`,
`INVALID_NAME`, `CONFIRM_MISMATCH`, `READ_ONLY`, `VALIDATION`,
`DuplicateKey`, `NamespaceExists`.

## EJSON pipeline (`lib/ejson.ts`)

Mongo has BSON types that JSON can't represent (`ObjectId`, `Date`,
`Decimal128`, `Long`, `Binary`, …). We use **EJSON** (Extended JSON) on the
wire so every type round-trips.

- `EJSON.stringify(value, { relaxed: true })` for canonical-ish output
- `EJSON.parse(text, { relaxed: true })` for parsing
- The frontend imports BSON types from `bson` directly (`new ObjectId(hex)`,
  `new Date()`, etc.) — never from `mongodb` (Node-only package).

## URL ↔ state codec (`lib/shareUrl.ts`)

- `hostFromUri(uri)` — pull `host[:port]` from a `mongodb://` URI.
- `b64urlEncode / b64urlDecode` — UTF-8-safe base64url via TextEncoder.
- `buildExplorerPath({ host, db, coll, mode, view, filter, pipeline, skip, doc })`
  produces a canonical `/explorer/...?...` URL. Empty / default values are
  omitted (e.g. `view=documents`, `filter='{}'`, `skip=0`).
- `parseExplorerLocation(host, splat, search)` does the inverse, returning
  a normalized `ParsedShare`. Returns `null` if host is missing.
- `buildRelationsPath({ host, db, coll, docId, depth })` for the graph
  route.

## URL ↔ tab sync (in `ExplorerPage.tsx`)

Two effects, careful with feedback loops:

1. **URL → tab.** When `parsed` changes (any URL param), compare the URL's
   full state against the active tab. If they match (the URL is an echo of
   our own navigate), no-op. Otherwise — **external paste** — call
   `replaceWorkspace(localId, ...)` to wipe and re-seed.
2. **Tab → URL.** When `activeTab` ref changes (user clicked a tab, typed
   in the filter, etc.), push the tab's state into the URL via
   `navigate(buildExplorerPath(...), { replace: true })`. Dep list is
   `[activeTab, navigate]` — **not** `parsed`, so external URL changes
   don't trigger this effect (preventing the closure race that caused the
   original flicker bug).

The two effects co-operate by reading `useExplorerStore.getState()` (not
the closure-captured selector value) when they need the live store state.

## Design system

Tokens in [`src/index.css`](../frontend/src/index.css). Anchored on three
brand colors (jet-black / teal / pale-sky); 9-step neutral surface scales
for both themes; semantic feedback tones (`success` / `warning` /
`destructive`). See [`architecture.md` › Design system](architecture.md#design-system-phase-3)
for the full breakdown.

### Surface layering

Always reach for the layered token, never raw `bg-...`:

| Token            | Light                | Dark                  | Use                                   |
|------------------|----------------------|-----------------------|---------------------------------------|
| `surface-sunken` | off-white            | deepest charcoal      | body canvas behind cards              |
| `background`     | base canvas          | one step lighter      | default surface                       |
| `surface`        | tinted               | sidebar / topbar bg   | persistent chrome                     |
| `surface-raised` | white                | card / popover        | cards, dialogs, drawers               |
| `muted`          | subtle               | subtle                | input bg, subtle blocks               |

### Typography

- **Inter** (UI) — `cv02/03/04/11`, `ss01` feature flags for cleaner
  numeric / letter alternates
- **JetBrains Mono** (code / BSON values) — `ss01`, `zero`, `calt` for
  slashed-zero + ligatures
- Self-hosted via `@fontsource/*`. No CDN.

### Radius scale

Tighter than ShadCN defaults — flatter, more IDE-like:
- `--radius-sm` 4 px
- `--radius` 6.4 px (default)
- `--radius-lg` 10 px

### Spacing

Tailwind numeric scale **plus** intent aliases: `xs / sm / md / lg / xl /
2xl`. Use the alias when the meaning matters more than the magnitude.

### Animations

Defined in `tailwind.config.js`:
- `animate-fade-in` — 150 ms ease-out fade
- `animate-slide-in-right` — 200 ms cubic-bezier slide from the right
  (drawer, side panels, toasts)
- `animate-shimmer` — skeleton placeholder shimmer

## State management approach (TL;DR)

| What                          | Lives in                            | Why                                  |
|-------------------------------|-------------------------------------|---------------------------------------|
| Server data (queries)         | TanStack Query cache                | Refetch, dedupe, invalidate           |
| User connection book          | Zustand `savedConnections` (persisted) | Survives reload                    |
| Backend session (`backendId`) | Zustand `activeConnections` (in-memory) | Ephemeral — never persist          |
| Tabs / workspace              | Zustand `explorerStore` (persisted v4) | Survives reload                    |
| Theme / density / sidebar     | Zustand small persisted stores      | Cheap personalization                 |
| URL                           | React Router                        | Sharing + back/forward                |
| Local UI state                | `useState`                          | Drawer open, dialog mode, etc.        |

If you're tempted to put server data in Zustand, don't — TanStack Query
already does it better. If you're tempted to persist `backendId`, don't —
it dies with the process.
