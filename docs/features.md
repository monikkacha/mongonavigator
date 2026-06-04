# Features

Every shipped feature, what it does, where it lives, and where it could go.

Organized roughly in the order a user encounters them. For the timeline of
how features arrived, see [`roadmap.md`](roadmap.md).

---

## Connection management

**Purpose.** Add, edit, save, test, and re-connect to any MongoDB deployment
without sending credentials anywhere but the user's own browser and backend.

**Workflow.**
1. Open `/` (the Connections page).
2. Click **+** → fill name + URI → optionally enable **Read-only**.
3. The form's **Test** button runs `POST /api/connections/test` to probe the
   URI without persisting anything.
4. Save → the connection is added to `savedConnections` (`localStorage`).
5. Click a saved card → `POST /api/connections` opens a session → navigate to
   `/explorer/:host`.

**Key components / files.**
- `routes/ConnectionsPage.tsx` — page chrome and the saved-connection grid
- `components/NewConnectionForm.tsx` — the add/edit form (also handles edit)
- `stores/savedConnections.ts` — persisted Zustand store (`localStorage` key
  `mongonavigator.savedConnections.v1`)
- `stores/activeConnections.ts` — in-memory map of `localId → backendId`
- `lib/connections.ts` (backend) — the `Map<id, MongoClient>` that holds the
  driver instance for the lifetime of the connection

**Notes.**
- Connection URIs live in `localStorage` only. No backend persistence, no
  encryption. Mention in deployment docs that anyone with browser access has
  the URIs.
- Read-only is a per-connection boolean enforced by middleware on every write
  route (`middleware/readonly.ts` → `enforceReadOnly`).
- `backendId` is **never** persisted client-side — it dies with the backend
  process; reconnect on hard reload uses the stable `localId`.

**Future enhancements.**
- OS keychain integration for URI storage (Phase 4-ish).
- Connection-level tags / colors so multi-cluster setups are easier to scan.
- Per-environment read-only defaults (prod → forced read-only).

---

## Database & collection browsing

**Purpose.** Tree-style navigation of every database and every collection
inside it, with creation and deletion built in.

**Workflow.**
- Sidebar lists databases on connect; clicking a database lazy-loads its
  collections.
- **+** at the top opens **New database** (requires an initial collection
  name since Mongo creates DBs lazily).
- The per-database `…` menu opens **New collection** or **Delete database**.
- The per-collection `…` menu opens **Delete collection**.
- Pin (star) any collection to lift it into the **Pinned** section at the
  top of the sidebar.

**Key components / files.**
- `components/Sidebar.tsx` — the whole tree, pinning, create/delete menus
- `components/CreateDatabaseDialog.tsx`, `CreateCollectionDialog.tsx`
- `components/ConfirmationDialog.tsx` — severity-graded destructive confirm
- `stores/pins.ts` — pinned collections per saved connection
- Backend: `routes/databases.ts` (GET / POST / DELETE)
- Validation: `lib/names.ts` (mirrored on both sides) — rejects spaces, `/`,
  `\`, `.`, `"`, `$`, null bytes, system-prefixed names, reserved DBs

**Notes.**
- Reserved databases (`admin`, `config`, `local`) cannot be created or
  dropped through the API (returns `RESERVED`).
- Drop endpoints require `{ confirmed: true, name }` in the body; mismatch
  returns `CONFIRM_MISMATCH`. The dialog enforces type-to-confirm.

**Future enhancements.**
- Collection-level "Protected" flag layered on top of read-only.
- Drag-and-drop collection move / rename.

---

## Document view (Compass-style cards)

**Purpose.** The default body for a Find tab. Mongo is document-oriented, so
the default presentation is a one-card-per-document feed — not a flat table.

**Workflow.**
- Open any collection → cards render below the filter bar.
- Each card shows `_id` (with BSON badge) in the header, expandable body
  below, and per-card **Tree** / **Raw** toggle. Hover reveals **Edit** and
  **Copy `_id`**.
- Click a card → opens the document drawer.

**Key components / files.**
- `components/DocumentList.tsx` — the virtualized feed
  (`@tanstack/react-virtual` with dynamic measurement)
- `components/DocumentCard.tsx` — the single card
- `components/DocumentTree.tsx` — BSON-aware nested renderer

**Notes.**
- Virtualized: a 200-doc page stays smooth even with all cards expanded.
- Default expansion depth is 1 in the card feed (2 in the drawer).
- `viewMode` on `TabState` toggles between `documents` and `table`; persisted
  across reloads. Two tabs on the same collection can sit on different
  views.

**Future enhancements.**
- Per-card pin (so the doc stays as you scroll / re-filter).
- Inline edit affordance directly on the card (currently routes through the
  drawer).

---

## Table view

**Purpose.** Spreadsheet-style flat view for shape-consistent collections.
Opt-in via the toolbar toggle next to **Find / Aggregate**.

**Workflow.**
- Click **Table** in the toolbar → the body switches to a sortable, sticky-
  header table.
- The **Columns** picker (column icon) hides/reorders visible fields.
- Hover any cell → tooltip shows the full canonical value (so truncated /
  abbreviated BSON values are still readable).

**Key components / files.**
- `components/CollectionTable.tsx` — the whole tab body, table layout
  included
- `components/ColumnPicker.tsx` — visible-column chooser
- `components/BsonValue.tsx` — type-tagged cell rendering (`OID`, `DATE`,
  `DEC`, `LONG`, `BIN`, plus `{n}` / `[n]` summaries)
- `stores/tableLayout.ts` — per-(connection, db, coll) column choices
  (`mongonavigator.tableLayout.v1`)

**Notes.**
- `_id` is always pinned as the first column and stays visible during
  horizontal scroll.
- Quick filter from cell: a chip on each row lets you merge `{field: value}`
  into the current filter.
- Heterogeneous shape doesn't crash — missing fields render as `—`.

**Future enhancements.**
- Resizable columns.
- Inline editing of primitive cells.
- Frozen multi-column groups.

---

## CRUD on documents

**Purpose.** Insert, edit, delete individual documents, with a structured
diff on save and inline confirm on delete.

**Workflow.**
- **Insert.** Click **+ New** in the toolbar → drawer opens in `insert`
  mode → edit the EJSON in Monaco → **Save** writes immediately (no diff
  dialog — there's nothing to compare against).
- **Edit.** Click a card / row → drawer opens in `view` mode → switch to
  **Edit** → make changes → **Save** opens `SaveConfirmDialog` showing a
  structured diff (added / removed / changed fields). Confirm writes.
- **Delete.** Click **Delete** in the drawer footer → an inline confirm bar
  swaps in with a one-line preview of the doc's identifying field
  (`name` / `email` / `title` / `slug` / `username` / `label` / `sku`,
  falling back to the first string field). Confirm deletes.

**Key components / files.**
- `components/DocumentDrawer.tsx` — the slide-in editor / viewer
- `components/SaveConfirmDialog.tsx` — structured diff before commit
- `lib/jsondiff.ts` — wraps `jsondiffpatch` and walks the delta into
  `{added | removed | changed}` rows
- Backend: `routes/documents.ts` — `insert`, `update`, `delete`
- Toasts: `stores/toast.ts` (color-coded — green insert, blue update, red
  delete; red also for failures)

**Notes.**
- Edits route through `update` with a `{filter, replacement}` payload —
  filter is always `{_id: <oid>}`.
- Save is gated on "dirty" (the edited JSON differs from the original) — no
  accidental no-op writes.
- Delete is **always** a server-side `{filter}` operation; the UI exposes
  delete-one only.

**Future enhancements.**
- Multi-document delete from selected rows.
- Undo (would require capturing a snapshot before the delete / update).
- Conditional writes (`update if version === X`).

---

## Filter bar / query workbench

**Purpose.** Run filtered finds with Monaco-powered JSON editing, query
history, and Explain output.

**Workflow.**
1. Type / paste an EJSON filter in the filter bar.
2. **Apply** (Cmd/Ctrl + Enter) — runs the query, updates the result set.
3. **Explain** (Cmd/Ctrl + Shift + Enter) — opens a side panel summarizing
   `nReturned`, `totalDocsExamined`, `executionTimeMillis`, the winning
   stage, and the index used. Flags `COLLSCAN`s.
4. **History** (clock icon) — last 30 applied queries for this collection.
5. **Favorites** (star) — pin a query for one-click reuse.

**Key components / files.**
- `components/QueryEditor.tsx` — Monaco editor + history/favorites dropdown
- `components/ExplainPanel.tsx` — side panel with the `executionStats` plan
- `stores/queryHistory.ts` — history + favorites per `(connection, db, coll)`
  (`mongonavigator.queryHistory.v1`)
- Backend: `routes/documents.ts` (`query`, `explain`)

**Notes.**
- The Monaco editor follows the app theme (dark by default).
- `$where`, `$function`, `$accumulator` are rejected with a `400` from the
  backend — they enable server-side JS execution.
- Result pages are capped at `MAX_PAGE_SIZE = 200` on the backend regardless
  of what the client asks for.

**Future enhancements.**
- Saved queries shared across collections / connections (today they're per
  collection).
- Auto-explain on slow queries.
- Schema-aware autocomplete in the editor.

---

## Aggregation pipeline workbench

**Purpose.** Author and run `aggregate()` pipelines with per-stage counts so
you can see where rows are being dropped.

**Workflow.**
1. Switch the tab to **Aggregate** mode.
2. Edit the pipeline (a JSON array) in Monaco.
3. **Run** (Cmd/Ctrl + Enter) — runs the full pipeline, results capped at
   200 docs.
4. **Stage counts** (Cmd/Ctrl + Shift + Enter) — runs every prefix of the
   pipeline with `$count` appended; side panel shows `Stage 1 → 10,000`,
   `Stage 2 → 200`, etc. so you can isolate the stage that's filtering too
   aggressively.

**Key components / files.**
- `components/AggregateView.tsx` — Monaco editor + run / stage-count actions
  and result panel
- Backend: `routes/aggregate.ts` — `aggregate` and `aggregate/stages`

**Notes.**
- Pipeline editor and filter editor share the same Monaco config.
- `$out` / `$merge` are not blocked at the route level — be cognizant when
  pasting destructive pipelines on a read-write connection.

**Future enhancements.**
- Pipeline templates (group-by-X, top-N, lookups).
- Visual pipeline builder (no JSON typing).
- Export pipeline output to file.

---

## Multi-tab workspace

**Purpose.** Open multiple collections side-by-side per connection, each
with its own filter/page/drawer state. Tabs persist across reloads.

**Workflow.**
- Click a collection in the sidebar → opens in the active tab.
- **Cmd / Ctrl** or middle-click → opens in a new tab.
- **+** in the tab bar → fresh empty tab.
- Middle-click a tab → close. **×** also closes. Closing the last tab is
  replaced with a fresh empty tab so the workspace is never empty.

**Hotkeys.**
| Key      | Action            |
|----------|-------------------|
| `t`      | New tab           |
| `w`      | Close active tab  |
| `d`      | Duplicate tab     |
| `1`–`9`  | Switch to tab N   |

**Key components / files.**
- `components/TabBar.tsx`
- `stores/explorerStore.ts` — per-connection `ConnectionWorkspace` of
  `TabState[]`, persisted (`mongonavigator.explorer.v1`, schema v4)

**Notes.**
- Hotkeys are single-key (not `Cmd+T` — browsers reserve those). They fire
  only when focus isn't in a text input or Monaco.
- Each tab owns: `db`, `collection`, `mode` (`find` / `aggregate`),
  `viewMode` (`documents` / `table`), `filterText`, `pipelineText`, `skip`,
  `limit`, `openDocId`.
- Switching connections preserves every workspace — your tabs on Cluster A
  stay open when you walk over to Cluster B and back.

**Future enhancements.**
- Workspaces (named groups of tabs).
- Split view (panes hosting independent tabs side by side).

---

## Shareable URLs

**Purpose.** Send a teammate a URL that drops them on the exact same view —
collection, filter, page, open document — after they bring their own
credentials.

**Workflow.**
1. Configure a tab (collection + filter + drawer).
2. The address bar reflects the state automatically:
   `/explorer/:host/:db/:coll?filter=<base64url(EJSON)>&skip=10&doc=<base64url(EJSON-id)>`.
3. Copy and share.
4. Recipient pastes the URL. If they don't have a saved connection for that
   host, they're sent to the **Connections** page with the URI prefilled and
   a `returnTo` pointer so they land back on the shared view after saving.

**Key components / files.**
- `lib/shareUrl.ts` — URL ↔ state encoding (`buildExplorerPath`,
  `parseExplorerLocation`)
- `routes/ExplorerPage.tsx` — bi-directional URL ↔ tab sync (URL is king on
  external paste; internal mutations push to URL via the tab→URL effect)
- `routes/ConnectionsPage.tsx` — handles the `?connect=&returnTo=`
  redirect flow

**Notes.**
- Credentials never appear in the path. The `:host` segment is the URI's
  `host[:port]` only.
- **External URL paste wipes the workspace** and seeds a single tab matching
  the URL. This avoids the flicker that older "find a matching tab and
  patch" strategies suffered from when state diverged.
- Internal navigation (sidebar click, filter change) updates the URL
  silently.

**Future enhancements.**
- Optional comment / annotation in the URL ("look at field X").
- Time-bound share links (would require a backend store; today URLs are
  100% client-side).

---

## Relationship graph

**Purpose.** Turn ObjectId fields into a navigable graph. Click "Relations"
on a document and see every other document it references and is referenced
by — in one view.

**Workflow.**
1. Open a document in the drawer.
2. Click **Relations** in the drawer header (Network icon).
3. Land on `/explorer/:host/:db/:coll/graph?from=<base64url-EJSON>`.
4. Pick depth **1**, **2**, or **3** in the toolbar.
5. Click any node's **Open** → return to the explorer focused on that doc.

**Key components / files.**
- `routes/RelationsPage.tsx`
- `components/RelationGraph.tsx`, `components/RelationNode.tsx` — React
  Flow (`@xyflow/react`) renderer
- Backend: `routes/relations.ts` — the BFS endpoint

**Notes.**
- Heuristic reference detection: `userId` → `users`, `createdBy` → `users`,
  `productId` → `products`, etc. First candidate that exists and matches
  by `_id` wins.
- Total node cap of 200; fan-out cap of 25 per node; max depth 3. The
  response carries `truncated: true` past the cap.
- See [`relationship-graph.md`](relationship-graph.md) for the full
  treatment.

**Future enhancements.**
- Schema-declared relations (override the heuristics for a collection).
- Path highlighting between two selected nodes.
- Persistent investigation snapshots.

---

## Command palette + global search

**Purpose.** One keystroke to jump anywhere — collection, tab, action — and
to find a value across collections.

**Workflow.**
- **Cmd / Ctrl + K** anywhere → palette opens.
- Type a query → fuzzy-filters across **collections**, **open tabs**, and
  **actions** (theme toggle, new tab, disconnect).
- Type a hex `_id` → first row offers **Search across collections**:
  backend probes top-level string fields per collection and runs case-
  insensitive `$regex`. ObjectId-looking queries match `_id` and any `*Id`
  fields by equality.
- Click an ObjectId chip in a table cell → palette opens pre-filled with
  the hex and auto-runs the search.

**Key components / files.**
- `components/CommandPalette.tsx`
- Backend: `routes/search.ts`

**Notes.**
- Keyboard: ↑ / ↓ / Enter / Esc.
- Selecting a collection opens it in a new tab.
- The same input is used for both navigation and search — context-switching
  is implicit ("does it parse as an ObjectId?").

**Future enhancements.**
- Recent searches.
- Per-collection field hints (today the palette probes one doc to find
  string fields).

---

## Collection insights

**Purpose.** Quick sanity check on what a collection actually looks like —
field presence, type mix, null %, top values for low-cardinality fields.

**Workflow.**
1. Click **Insights** in the toolbar.
2. Side panel populates with field rows (sorted by presence %).
3. Click a top-value chip → merges `{field: value}` into the current
   filter (and re-runs the query).

**Key components / files.**
- `components/InsightsPanel.tsx`
- Backend: `routes/insights.ts` — samples up to 5,000 docs (default 1,000)
  and computes per-field stats

**Notes.**
- Mixed-type fields (e.g. some strings, some numbers) get a warning chip —
  useful for catching dirty data.
- Sample size is bounded; results are heuristic, not exhaustive.

**Future enhancements.**
- Cardinality estimate column (HyperLogLog or per-sample distinct count).
- Histogram for numeric fields.
- Save baseline → diff against future runs.

---

## Watch mode (live change streams)

**Purpose.** Tail `collection.watch()` and see inserts / updates / deletes
in real time.

**Workflow.**
1. Click **Watch** in the toolbar (currently hidden in UI — see notes).
2. Server opens an SSE stream to `/watch`, which calls `collection.watch()`.
3. Events render with an operation badge (`INSERT`, `UPDATE`, `DELETE`,
   `REPLACE`) + document `_id` + raw payload.

**Key components / files.**
- `components/WatchPanel.tsx`
- Backend: `routes/watch.ts`

**Notes.**
- Requires the Mongo deployment to be a **replica set** or **sharded
  cluster**. Standalone mongod doesn't support change streams. See
  [`development.md`](development.md) for how to enable a single-node
  replica set in the bundled compose stack.
- The Watch button is currently hidden in the toolbar (component retained
  for re-enabling later).

**Future enhancements.**
- Filterable stream ("only show `update` on `status` field").
- Replay-on-reconnect via resume tokens.

---

## Data generator

**Purpose.** Insert templated documents using Faker tokens — quick way to
populate a collection with realistic shape.

**Workflow.**
1. Click **Generate** in the toolbar.
2. Edit a JSON template in Monaco, with `{{module.method}}` tokens. Example:
   `{ "name": "{{name.fullName}}", "age": "{{number.int:min=18,max=70}}" }`.
3. **Preview** runs without inserting.
4. **Generate** inserts up to 5,000 docs at a time.

**Key components / files.**
- `components/GenerateDialog.tsx`
- Backend: `routes/generator.ts` — resolves the dotted path against the
  `@faker-js/faker` namespace

**Notes.**
- Tokens with parameters use the form `{{module.method:k=v,k=v}}`.
- Empty template = empty doc inserted.

**Future enhancements.**
- Template library (per-collection presets).
- Per-field probability of inclusion.

---

## Indexes panel (currently hidden)

**Purpose.** List every index on the active collection with unique/sparse
flags and `$indexStats` ops count.

**Workflow** *(when the button is re-enabled)*.
- Click **Indexes** in the toolbar.
- Side panel lists indexes with name, key spec, flags, ops count.
- Indexes that have served zero ops since startup get an **Unused** warning
  chip.

**Key components / files.**
- `components/IndexesPanel.tsx`
- Backend: `routes/databases.ts` — `:db/collections/:coll/indexes`

**Notes.**
- Read-only — index creation / drop is not in the UI today.
- Button currently hidden; the panel and endpoint are retained.

**Future enhancements.**
- Create index from a key spec UI.
- Drop index with confirm dialog.
- Plan-aware "suggest an index" hint based on recent Explain output.

---

## Destructive-action UX

**Purpose.** Make destructive actions feel **intentional** without becoming
annoying. Every drop / delete is graded by severity, with a structured diff
or inline preview, and a typed-name confirm for the riskiest ones.

**Workflow examples.**
- **Drop database** — `critical` severity. Modal shows collection count;
  requires typing the database name.
- **Drop collection** — `danger` severity. Best-effort `countDocuments()`
  fills in "what's about to be lost"; requires typing the collection name.
- **Delete document** — no `window.confirm()`. Footer of the drawer swaps
  to a compact inline confirm bar with a one-line preview of the doc.
- **Update document** — `SaveConfirmDialog` walks the diff into
  added / removed / changed rows, plus a summary chip strip ("3 changed · 1
  added"). The raw Monaco JSON diff is one details-toggle away.

**Key components / files.**
- `components/ConfirmationDialog.tsx` — severity-graded modal, optional
  type-to-confirm
- `components/SaveConfirmDialog.tsx` — diff before commit
- `lib/jsondiff.ts` — `jsondiffpatch` wrapper

**Backend cooperation.**
- Drop endpoints require `{ confirmed: true, name }` matching the path.
- Mismatch returns `CONFIRM_MISMATCH 400`. Server never trusts the UI.

---

## Toasts (notifications)

**Purpose.** Tell the user what happened — and color-code it so they can
tell at a glance.

**Color mapping.**
| Variant       | Color      | Used for                                |
|---------------|-----------|-----------------------------------------|
| `success`     | 🟢 emerald | Inserts, connection success, generic OK |
| `info`        | 🔵 sky     | Updates                                 |
| `error`       | 🔴 rose    | Deletes (yes — destructive), failures    |
| `loading`     | neutral    | In-progress operations                  |

**Key components / files.**
- `stores/toast.ts` — small Zustand-backed store
- `components/Toaster.tsx` — bottom-right viewport, slide-in animation per
  variant

**Notes.**
- Loading toasts are sticky; success / info auto-dismiss in 3 s; errors
  stay 6 s.
- `toast.promise(p, { loading, success, error })` ties a toast's lifecycle
  to a Promise.

**Future enhancements.**
- Action button on a toast ("undo"? "retry"?).

---

## Theme + density

**Purpose.** Light/dark themes, and a density toggle for users on smaller
screens or who prefer information-dense layouts.

**Workflow.**
- Topbar has a sun/moon **Theme toggle** and a density chip cycling
  **Compact / Comfortable / Large** (default **Comfortable**, which is
  110% of the base scale — chose after testing for "feels right on a 13
  inch screen").

**Key components / files.**
- `components/ThemeProvider.tsx`, `components/ThemeToggle.tsx`
- `components/DensityProvider.tsx`, `components/DensityToggle.tsx`
- `stores/themeStore.ts` — `'light' | 'dark'`, default `dark`
- `stores/uiLayout.ts` — density + sidebar width + collapse flag

**Notes.**
- Monaco reads the same theme store — no drift between app chrome and
  editor.
- Dark is the default. The palette anchors are jet-black / teal / pale-sky.
- Sidebar is resizable (drag the right border) and collapsible (click the
  toggle in the topbar). Width persists across reloads.

---

## Help page

**Purpose.** In-app documentation for the not-obvious features (data
generator token syntax, query favorites, keyboard shortcuts).

**Workflow.**
- `/help` route or click the **?** icon in the topbar.

**Key components / files.**
- `routes/HelpPage.tsx`

**Future enhancements.**
- Searchable.
- Surfaced contextually (a `?` in each side panel that jumps to the right
  section).

---

## Document title

**Purpose.** Browser tab title reflects what you're looking at, so multiple
explorer-style browser tabs are scannable.

**Workflow.** Automatic. Title format:
- Connections page → `Connections`
- Help → `Help`
- Explorer, db only → `<db>`
- Explorer, db + coll → `<db>/<coll>`
- Relations graph → `<db>/<coll> · graph`
- No context → `MongoNavigator`

**Key components / files.**
- `lib/useDocumentTitle.ts` — small hook
- Wired into each page via `useDocumentTitle(...)`

---

## Export

**Purpose.** Save the current Find result page to disk as JSON.

**Workflow.**
- Click **Export** in the toolbar (download icon).
- Downloads `<db>-<coll>-<timestamp>.json` containing the current page as
  EJSON-formatted JSON.

**Notes.**
- Current page only — pagination doesn't auto-collect.
- NDJSON / CSV not yet implemented.

**Future enhancements.**
- All-pages export with progress bar.
- NDJSON for streaming pipelines.
- CSV for spreadsheets (with auto-flatten of nested fields).

---

## Single-image distribution

**Purpose.** One Docker image bundling the React frontend and the Express
backend. Drop on any host, run, done.

**Workflow.**
```bash
docker build -t mongonavigator .
docker run --rm -p 4000:4000 mongonavigator
# → http://localhost:4000
```

**Notes.**
- Multi-stage build (frontend-build → backend-build → runtime); see the
  `Dockerfile`.
- Runtime image is `node:20-alpine` based, ~155 MB.
- Backend honors `STATIC_DIR` at startup and serves the React bundle itself
  with an SPA fallback for non-`/api/*` paths. CORS is skipped (same origin).
- See [`development.md`](development.md) for the full workflow and
  compose-based stack.

---

## Reference

For any feature, the rule for "where does it live" is:

1. **Backend route** → `backend/src/routes/<feature>.ts`
2. **Frontend UI** → `frontend/src/components/<Feature*.tsx>` (page chrome
   in `frontend/src/routes/`)
3. **Frontend state** → `frontend/src/stores/<feature>.ts`
4. **Shared client lib** → `frontend/src/lib/<feature>.ts`
5. **Shared backend lib** → `backend/src/lib/<feature>.ts`

Files for any specific feature can be found via the "Where to find X" table
in [`context.md`](../context.md).
