# Roadmap

What's done, what's next, and what's deliberately deferred.

## Phase 1 — Working explorer MVP (shipped)

**Goal:** browse a MongoDB instance safely; CRUD individual documents.

- Connection management
  - Add / test / save / remove connections (saved in `localStorage`)
  - Per-connection **read-only** toggle, enforced in backend middleware
  - URI password masking in saved-connection cards
- Backend
  - In-memory `Map<connectionId, MongoClient>` (long-lived process)
  - EJSON request bodies and responses (`bson` package)
  - Forbidden-operator filter guard (`$where`, `$function`, `$accumulator`)
  - Routes for connect / databases / collections / query / insert / update /
    delete (see [architecture.md](architecture.md))
- Frontend
  - Connections page with saved-connection cards
  - 3-panel explorer (topbar, sidebar tree, collection table)
  - Sortable, paginated table with column auto-pick + JSON fallback
  - Document drawer with Monaco editor for view / edit / insert / delete
  - JSON filter bar, page-size cap of 200
- Theming
  - Light + dark, palette refined to a neutral charcoal dark / warm off-white
    light, larger radius, Mongo-leaf brand accent
  - Monaco editor follows the app theme
- Tabling polish
  - Horizontal scroll for wide collections, sticky `_id` column, sticky thead
  - Thin custom scrollbars
- Reload-survives state
  - Route uses the stable saved-connection `localId`, not the ephemeral
    backend id
  - Auto-reconnect on hard reload / backend restart
  - Explorer state (selected db / collection / filter / page / open doc id)
    persisted per connection — reload lands on the same place
- Demo data
  - `npm run seed` populates three idempotent databases (`ecommerce`, `blog`,
    `analytics`) with realistic-shaped documents and varied BSON types

## Phase 2 — Multi-tab workbench (planned)

The 20-feature Phase 2 list groups into six increments. Each ships something
usable on its own.

**Increment 1 — Tabs foundation (shipped)**
- #1 Multi-tab workspace: open collections in tabs, per-tab state (filter,
  page, open document id), duplicate tab. Sort and hidden-column persistence
  will land with Increment 4 (#13). Split view deferred to Increment 6.
- #14 (partial) BSON badges in table cells — `OID`, `DATE`, `DEC`, `LONG`,
  `BIN`, plus `{n}` / `[n]` summaries for nested objects/arrays.
- #15 (partial) Keyboard shortcuts. Browsers reserve Cmd+T/W/1..9, so we use
  single-key `t` / `w` / `d` / `1`-`9` that fire only when the user isn't
  typing in an input or Monaco.

**Increment 2 — Query workbench inside tabs (shipped)**
- #2 Advanced query workspace:
  - Monaco JSON editor in the filter bar with built-in validation
  - Apply (Cmd/Ctrl+Enter) and Explain (Cmd/Ctrl+Shift+Enter) bindings
  - History (last 30 applied queries) + Favorites (pinned, with star toggle),
    persisted per `(connection, db, collection)` in `mongonavigator.queryHistory.v1`
  - Explain panel summarizes `nReturned`, `totalDocsExamined`,
    `executionTimeMillis`, the winning stage, and the index used; flags
    `COLLSCAN`s with a warning chip. Raw plan is one collapse away.
- #4 Document diff viewer: DocumentDrawer has an Edit/Diff toggle. Diff uses
  Monaco's `DiffEditor` against the original document. Save is gated on
  "dirty" — no accidental no-op writes.

**Increment 3 — Power surfaces (shipped)**
- #7 Command palette: Cmd/Ctrl+K opens a fuzzy-filtered list of all
  collections in the current connection, plus open tabs, theme toggle,
  disconnect, new-tab. Keyboard nav with ↑/↓/Enter/Esc. Selecting a
  collection opens it in a new tab.
- #6 Global search: when the palette input has a query, the first row offers
  to "Search across collections". Backend probes top-level string fields per
  collection (sampled from one doc) and runs case-insensitive `$regex`. If the
  query parses as a 24-hex ObjectId, it also matches `_id` and any `*Id`
  fields by equality. Results show `db.collection` + matching field + a
  one-line preview; selecting one opens the collection filtered by `_id`.
- #8 Relation exploration: ObjectId chips in table cells become clickable. A
  click opens the palette pre-filled with the hex and auto-runs the search —
  so clicking `userId` in an `orders` row surfaces the matching `users`
  document and any other collections that reference it.

**Increment 4 — Smart data layer (shipped, partial)**
- #5 Document tree view: the DocumentDrawer has a third Tree mode that
  expands nested objects and arrays with BSON-aware rendering. ObjectIds in
  the tree are also clickable (open palette pre-filled). Inline editing /
  array reorder still TODO — Monaco editor remains the path for mutations.
- #13 Smart data table:
  - Column picker (saved per `(connection, db, collection)` in
    `mongonavigator.tableLayout.v1`); _id is always pinned
  - First column is frozen during horizontal scroll (already in Phase 1)
  - Quick filter from insights: clicking a top-value chip merges
    `{field: value}` into the current filter
  - Inline cell editing / column reorder / extra frozen columns still TODO
- #9 Collection insights panel: backend samples up to 5,000 docs (default
  1,000) per call, computes per-field presence, type mix, null %, and top
  values for low-cardinality fields. Mixed-type fields get a warning chip.
  Top-value rows act as one-click quick filters.

**Increment 5 — Aggregations & dev workflow (shipped, partial)**
- #3 Aggregation pipeline builder: each tab has Find/Aggregate mode toggle.
  Aggregate mode opens a Monaco JSON editor for the pipeline array, a Run
  button (Cmd/Ctrl+Enter) and a Stage counts button (Cmd/Ctrl+Shift+Enter)
  that runs every prefix of the pipeline with `$count` so the side panel
  shows "Stage 1 → 10,000, Stage 2 → 200, …". Results are capped at 200 docs.
- #18 Data generator: a dialog with a Monaco JSON template using
  `{{module.method}}` and `{{module.method:min=1,max=100}}` tokens. Server
  resolves the dotted path against faker and inserts up to 5,000 docs at a
  time. Preview button runs without inserting.
- #10 Export (partial): Export button downloads the current Find result page
  as EJSON-formatted JSON. NDJSON / CSV export and any import flow still
  TODO — the backend `insertMany` endpoint is already there for when the
  import UI lands.

**Increment 6 — Realtime, organization, advanced (shipped, partial)**
- #11 Real-time watch mode: a Watch panel on each collection opens a
  Server-Sent Events stream to `/watch`, which calls `collection.watch()` on
  the server. Events show with operation badge + document `_id` + raw payload.
  Requires the Mongo deployment to be a replica set or sharded cluster (see
  `docs/development.md` for how to enable a single-node replica set in the
  bundled compose stack).
- #12 Pinning (collections): a star/pin button on every collection in the
  sidebar promotes it to a "Pinned" section at the top. Per-saved-connection,
  persisted in `mongonavigator.pins.v1`. Pinning for queries / pipelines /
  documents still TODO.
- #20 Visual index usage: an Indexes panel lists every index on the active
  collection with unique/sparse flags, ops count from `$indexStats`, and an
  "Unused" warning chip on indexes that have served zero ops since startup.
- #16 Workspaces and #1 split view still TODO. Workspaces requires a "named
  group of tabs" abstraction layered on the existing tabs store; split view
  is a layout rewrite (panes hosting independent tabs).

**Deferred:** #17 SQL-like query mode, #19 embedded terminal. Both are
high-effort, low-immediate-leverage; revisit after the rest of Phase 2.

## Phase 2.5 — Destructive-action UX + DB/collection CRUD (shipped)

This phase brought the explorer up to "doesn't feel scary to use on real data"
quality. The premise: destructive actions should feel **intentional** without
being annoying.

- **Toast system.** Lightweight Zustand-backed toaster (no `sonner` dep); 4
  variants (success / error / info / loading) and a `toast.promise()` helper
  that ties a toast's lifecycle to a Promise. Loading toasts are sticky;
  success/error auto-dismiss.
- **`ConfirmationDialog`.** Reusable, severity-graded (`warning` / `danger` /
  `critical`), with optional **type-to-confirm** input. Critical severity
  adds a ring-2 destructive halo so it visually escalates above plain danger.
- **Database / collection lifecycle.**
  - `+` button in the sidebar opens the New Database dialog. Mongo creates
    databases lazily, so the dialog requires an initial collection name and
    materializes the database by creating it.
  - Per-database `…` menu opens New Collection or Delete Database.
    Database delete is **critical severity** and demands typing the full DB
    name. The dialog also shows the collection count.
  - Per-collection `…` menu opens Delete Collection. **Danger severity**;
    typing the collection name confirms. Best-effort `countDocuments()` runs
    in the background so the dialog can show what's about to be lost.
  - Tabs targeting a dropped database / collection are auto-closed.
- **Document delete.** No `window.confirm()`. Clicking Delete in the drawer
  swaps the footer for a compact inline confirm bar with a 1-line preview
  using the first matching identifying field (`name` / `email` / `title` /
  `slug` / `username` / `label` / `sku`, falling back to the first string
  field). Cancel restores the normal footer.
- **Update confirmation with structured diff.** Clicking Save on an edited
  document opens `SaveConfirmDialog` instead of writing immediately. The
  dialog uses `jsondiffpatch` to compute a structured delta, walks it into
  `{added | removed | changed}` field rows, and shows a summary chip strip
  ("3 changed · 1 added"). The raw Monaco JSON diff is one details-toggle
  away. Insert mode skips the dialog — no diff to confirm.
- **Server-trust independent of the UI.** DELETE routes require
  `{ confirmed: true, name }` matching the path; mismatch returns
  `CONFIRM_MISMATCH`. Name validation lives in `backend/src/lib/names.ts`
  (mirrored client-side for live red-underline UX) — spaces, `/`, `\`, `.`,
  `"`, `$`, null bytes, system-prefixed names, and reserved DBs (`admin`,
  `config`, `local`) all get a 400.
- **Mongo error translation.** The backend returns `{ error, code }`;
  `friendlyError()` on the client maps known codes (`EXISTS`, `RESERVED`,
  `INVALID_NAME`, `CONFIRM_MISMATCH`, `READ_ONLY`, `DuplicateKey`,
  `NamespaceExists`) to human strings before toasting.

**Deferred from Phase 2.5:**
- Soft "Protected" markers on DBs / collections requiring extra confirmation
  (architecturally it slots into the same dialog).
- Operation history activity feed.
- `MutationGuard` wrapper to prevent closing the drawer mid-save (current
  buttons just disable while busy — that handles the common case but not the
  Esc key).

## Phase 3 — UI redesign + production polish (shipped)

The goal stated by the user: evolve MongoNavigator from a "working internal tool"
into a "serious developer-grade MongoDB workstation". Functionality untouched
— this whole phase is theme, density, motion, and a11y polish.

**3.0 — Design system foundation**
- Self-hosted **Inter** (UI) and **JetBrains Mono** (code) via `@fontsource`.
  Inter has its cv-feature flags enabled for the modern numeric alternates;
  the mono variant uses slashed-zero + ligatures.
- 9-step palette derived from the user's three brand anchors (jet-black /
  teal / pale-sky) for both light and dark themes; explicit surface layering
  (`surface-sunken` / `background` / `surface` / `surface-raised`).
- Semantic feedback tones (`success`, `warning`, `destructive`).
- Tighter radius scale (`sm` 4px, default 6.4px, `lg` 10px) so dense UIs
  read flatter.
- Semantic spacing aliases (`xs/sm/md/lg/xl/2xl`).
- Dark stays the default theme.

**3.1 — Chrome polish**
- **Sidebar**: indentation guides, denser rows, active state is now a left
  brand strip + tinted bg (no more loud "primary" pill), hover-reveal
  actions consistent across pinned/db/collection rows.
- **Topbar**: connection status dot (success / warning), command-palette
  trigger chip with `⌘K` kbd hint, refined separators.
- **`Skeleton` and `SkeletonList` primitives** replacing plain "Loading…"
  text everywhere they showed up (sidebar tree, document list, table body,
  JSON view).
- **`EmptyState` primitive** with default and error variants — used by the
  document list, table, sidebar empty states, query failures.

**3.2 — Data surface polish**
- **Table view**: alternating row stripes (subtle), denser header row
  (uppercase, tracked tag-style), denser cells (py-1.5), sticky `_id` cell
  now `bg-inherit` so it picks up the row's stripe/hover correctly.
- **`DocumentCard`**: copy-`_id` button on hover (clipboard, briefly swaps
  to ✓), refined header padding, view-mode toggle (Tree / Raw) styled to
  the new tokens.
- **JSON view** as a third toggle on the view-mode switcher. Renders the
  current 50-doc page as a single read-only Monaco block.

**3.3 — Performance + motion**
- `DocumentList` is **virtualized** via `@tanstack/react-virtual` with
  dynamic measurement — only the visible (+ overscan) cards are mounted,
  so a 200-row page stays smooth even with all cards expanded.
- **Resizable sidebar** — drag handle on the right border, width persisted
  in `mongonavigator.uiLayout.v1` (range 200–480px, default 256).
- **Drawer slide-in animation** + backdrop fade — applied to the document
  drawer and every side panel (explain, indexes, insights, watch).

**3.4 — A11y polish**
- Global `:focus-visible` rule with the ring token, so every focusable
  element gets a visible accent ring regardless of component library.
- Resize handle exposes `role="separator"` + `aria-orientation` + label.
- Title attributes on icon-only buttons (act as accessible names).
- Contrast verified: muted text on canvas ≥ 7:1 (WCAG AAA in both themes).

**Deliberately deferred from Phase 3:**
- Resizable table columns (separate effort — would need either TanStack
  Table or a custom mouse-resize impl).
- Field-type chips inside `DocumentCard` (BSON badges already in place on
  values; per-field type pills are additive noise for now).
- Workspaces (#16 from Phase 2 — still TODO).

## Phase 2.6 — Compass-style document view (shipped)

The table-first body fought MongoDB's grain — flat columns make sense for
shape-consistent collections and obscure everything else. Default body is now
a document feed; table is opt-in.

- New `viewMode` on `TabState` (`'documents'` | `'table'`, default
  `'documents'`); v3 → v4 migration backfills existing tabs.
- `DocumentCard` per result: `_id` in the header (with BSON badge + relation
  click), expandable body via `DocumentTree` at depth 1, per-card Tree/Raw
  toggle, hover-revealed Edit affordance opening the drawer.
- `DocumentList` is the find-mode container — same loading / empty / error
  states as the table.
- Toolbar gains a Documents/Table toggle next to the existing Find/Aggregate
  toggle. ColumnPicker is hidden in document view since it has no meaning
  there.
- `DocumentTree` now takes `defaultExpandedDepth` so the drawer keeps
  depth-2 expansion while cards stay shallow at depth 1.

## Cross-cutting principles for Phase 2

- **Keyboard-first.** Each increment lands its own hotkeys; we don't postpone
  to a single "keyboard" milestone.
- **Inline editing is one feature.** It appears in both #5 (drawer tree) and
  #13 (table cells) — same code path, two surfaces.
- **Tabs are anchored on `localId`, not the backend connection id.** Same
  reason the URL is — backend restart shouldn't dump the user's workspace.
  The explorer store shape already accommodates this (`byConnection[localId]`
  becomes `byConnection[localId].tabs`).
- **Persist deliberately.** Tab state survives reload (real productivity).
  Backend-session state does not — it's re-derived. Don't lie to localStorage
  about things that can change underneath you.

## Beyond Phase 2

Not committed, but on the watch list:

- Encrypted local storage for connection URIs (OS keychain integration)
- A small Electron/Tauri shell for one-click desktop distribution
- Server-side capture of changes (audit trail) for read-write connections in
  shared deployments
- An MCP server exposing the connection registry to AI tooling
