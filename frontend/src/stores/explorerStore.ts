import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type TabMode = 'find' | 'aggregate';
export type ViewMode = 'documents' | 'table';

// Per-tab state. Each tab pins to one (db, collection) plus the user's place
// inside it (filter, page, open document, optional aggregation pipeline).
export interface TabState {
  id: string;
  db: string | null;
  collection: string | null;
  mode: TabMode;
  /**
   * How the Find result set is laid out — Compass-style document cards (the
   * default for a NoSQL store) or a flat table. Aggregate mode ignores this.
   */
  viewMode: ViewMode;
  filterText: string;
  /** Aggregation pipeline as an EJSON array string, used when mode === 'aggregate'. */
  pipelineText: string;
  skip: number;
  limit: number;
  // EJSON-stringified _id of the document drawer, if open. On reload, the
  // table looks for a doc with this _id on the current page and reopens.
  openDocId: string | null;
}

// One workspace per connection. Tabs live here so switching connections never
// erases another connection's open tabs.
export interface ConnectionWorkspace {
  tabs: TabState[];
  activeTabId: string | null;
}

interface State {
  byConnection: Record<string, ConnectionWorkspace>;
  // Tab lifecycle.
  newTab: (localId: string, init?: Partial<TabState>) => string;
  closeTab: (localId: string, tabId: string) => void;
  duplicateTab: (localId: string, tabId: string) => string;
  setActiveTab: (localId: string, tabId: string) => void;
  // Per-tab mutators.
  selectCollection: (localId: string, tabId: string, db: string, coll: string) => void;
  setFilterText: (localId: string, tabId: string, text: string) => void;
  setPage: (localId: string, tabId: string, skip: number, limit?: number) => void;
  setOpenDocId: (localId: string, tabId: string, openDocId: string | null) => void;
  setMode: (localId: string, tabId: string, mode: TabMode) => void;
  setViewMode: (localId: string, tabId: string, viewMode: ViewMode) => void;
  setPipelineText: (localId: string, tabId: string, text: string) => void;
  /**
   * Atomic multi-field patch with no side effects. The named setters above
   * intentionally cascade (changing filterText zeroes skip; changing mode
   * clears openDocId), which is the right UX when the user touches one knob
   * — but wrong when an external source (the URL → tab sync, in particular)
   * needs to install a precise state in a single shot.
   */
  patchTab: (localId: string, tabId: string, patch: Partial<Omit<TabState, 'id'>>) => void;
  // Whole-workspace.
  ensureTab: (localId: string) => string;
  drop: (localId: string) => void;
  /**
   * Wipe every tab in a workspace and seed it with a single fresh tab built
   * from `init`. Used when an externally-pasted URL conflicts with the
   * persisted state — discarding the older data and accepting the new one
   * outright is simpler (and avoids flicker) than trying to merge.
   */
  replaceWorkspace: (localId: string, init?: Partial<TabState>) => string;
}

function newTabState(init?: Partial<TabState>): TabState {
  return {
    id: crypto.randomUUID(),
    db: null,
    collection: null,
    mode: 'find',
    viewMode: 'documents',
    filterText: '{}',
    pipelineText: '[\n  { "$match": {} }\n]',
    skip: 0,
    limit: 50,
    openDocId: null,
    ...init,
  };
}

function withWorkspace(
  prev: Record<string, ConnectionWorkspace>,
  localId: string,
  fn: (ws: ConnectionWorkspace) => ConnectionWorkspace,
): Record<string, ConnectionWorkspace> {
  const current = prev[localId] ?? { tabs: [], activeTabId: null };
  return { ...prev, [localId]: fn(current) };
}

function patchTab(
  ws: ConnectionWorkspace,
  tabId: string,
  changes: Partial<TabState>,
): ConnectionWorkspace {
  return {
    ...ws,
    tabs: ws.tabs.map((t) => (t.id === tabId ? { ...t, ...changes } : t)),
  };
}

export const useExplorerStore = create<State>()(
  persist(
    (set, get) => ({
      byConnection: {},

      newTab: (localId, init) => {
        const tab = newTabState(init);
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) => ({
            tabs: [...ws.tabs, tab],
            activeTabId: tab.id,
          })),
        }));
        return tab.id;
      },

      closeTab: (localId, tabId) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) => {
            const remaining = ws.tabs.filter((t) => t.id !== tabId);
            // If we closed the last tab, leave one fresh tab behind so the UI
            // never has to handle a tabless workspace.
            if (remaining.length === 0) {
              const replacement = newTabState();
              return { tabs: [replacement], activeTabId: replacement.id };
            }
            let nextActive = ws.activeTabId;
            if (ws.activeTabId === tabId) {
              // Pick the tab to the left of the one we just closed, else the first.
              const closedIdx = ws.tabs.findIndex((t) => t.id === tabId);
              const target = remaining[Math.max(0, closedIdx - 1)] ?? remaining[0]!;
              nextActive = target.id;
            }
            return { tabs: remaining, activeTabId: nextActive };
          }),
        }));
      },

      duplicateTab: (localId, tabId) => {
        const ws = get().byConnection[localId];
        const source = ws?.tabs.find((t) => t.id === tabId);
        if (!source) return tabId;
        const copy: TabState = {
          ...source,
          id: crypto.randomUUID(),
          // Reset the drawer; otherwise both tabs fight over reopening the same doc.
          openDocId: null,
        };
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (oldWs) => {
            const idx = oldWs.tabs.findIndex((t) => t.id === tabId);
            const inserted = [...oldWs.tabs];
            inserted.splice(idx + 1, 0, copy);
            return { tabs: inserted, activeTabId: copy.id };
          }),
        }));
        return copy.id;
      },

      setActiveTab: (localId, tabId) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) => ({
            ...ws,
            activeTabId: tabId,
          })),
        }));
      },

      selectCollection: (localId, tabId, db, coll) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, {
              db,
              collection: coll,
              skip: 0,
              filterText: '{}',
              openDocId: null,
            }),
          ),
        }));
      },

      setFilterText: (localId, tabId, text) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, { filterText: text, skip: 0 }),
          ),
        }));
      },

      setPage: (localId, tabId, skip, limit) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, { skip, ...(limit !== undefined ? { limit } : {}) }),
          ),
        }));
      },

      setOpenDocId: (localId, tabId, openDocId) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, { openDocId }),
          ),
        }));
      },

      setMode: (localId, tabId, mode) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, { mode, openDocId: null, skip: 0 }),
          ),
        }));
      },

      setViewMode: (localId, tabId, viewMode) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, { viewMode }),
          ),
        }));
      },

      setPipelineText: (localId, tabId, text) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, { pipelineText: text }),
          ),
        }));
      },

      patchTab: (localId, tabId, patch) => {
        set((s) => ({
          byConnection: withWorkspace(s.byConnection, localId, (ws) =>
            patchTab(ws, tabId, patch),
          ),
        }));
      },

      ensureTab: (localId) => {
        const ws = get().byConnection[localId];
        if (ws && ws.tabs.length > 0) {
          return ws.activeTabId ?? ws.tabs[0]!.id;
        }
        const tab = newTabState();
        set((s) => ({
          byConnection: { ...s.byConnection, [localId]: { tabs: [tab], activeTabId: tab.id } },
        }));
        return tab.id;
      },

      drop: (localId) => {
        set((s) => {
          const next = { ...s.byConnection };
          delete next[localId];
          return { byConnection: next };
        });
      },

      replaceWorkspace: (localId, init) => {
        const tab = newTabState(init);
        set((s) => ({
          byConnection: {
            ...s.byConnection,
            [localId]: { tabs: [tab], activeTabId: tab.id },
          },
        }));
        return tab.id;
      },
    }),
    {
      name: 'mongonavigator.explorer.v1',
      version: 4,
      // v1 stored a flat per-connection state (single tab implicit). v2 wraps
      // it in a workspace with an explicit tabs array.
      migrate: (persisted, fromVersion) => {
        if (!persisted || typeof persisted !== 'object') return persisted as State;
        // v0/v1 → v2: flat per-connection state → workspace with one tab.
        if (fromVersion < 2) {
          const old = (persisted as { byConnection?: Record<string, unknown> }).byConnection ?? {};
          const next: Record<string, ConnectionWorkspace> = {};
          for (const [localId, raw] of Object.entries(old)) {
            const slice = raw as Partial<TabState> & {
              selectedDb?: string | null;
              selectedCollection?: string | null;
            };
            const tab = newTabState({
              db: slice.selectedDb ?? null,
              collection: slice.selectedCollection ?? null,
              filterText: slice.filterText ?? '{}',
              skip: slice.skip ?? 0,
              limit: slice.limit ?? 50,
              openDocId: slice.openDocId ?? null,
            });
            next[localId] = { tabs: [tab], activeTabId: tab.id };
          }
          persisted = { byConnection: next };
        }
        // v2 → v3: each tab gains mode + pipelineText.
        if (fromVersion < 3) {
          const wsMap =
            (persisted as { byConnection?: Record<string, ConnectionWorkspace> }).byConnection ?? {};
          for (const ws of Object.values(wsMap)) {
            ws.tabs = ws.tabs.map((t) => ({
              ...t,
              mode: t.mode ?? 'find',
              pipelineText: t.pipelineText ?? '[\n  { "$match": {} }\n]',
            }));
          }
          persisted = { byConnection: wsMap };
        }
        // v3 → v4: each tab gains viewMode (default 'documents' — Compass-style
        // card view is the right NoSQL default; table is opt-in).
        if (fromVersion < 4) {
          const wsMap =
            (persisted as { byConnection?: Record<string, ConnectionWorkspace> }).byConnection ?? {};
          for (const ws of Object.values(wsMap)) {
            ws.tabs = ws.tabs.map((t) => ({
              ...t,
              viewMode: t.viewMode ?? 'documents',
            }));
          }
          persisted = { byConnection: wsMap };
        }
        return persisted as State;
      },
      partialize: (s) => ({ byConnection: s.byConnection }),
    },
  ),
);

// Slice helpers — hand back exactly what a component needs so each one
// re-renders only when its relevant fields change.

// Stable fallback so the selector returns the same reference each render when
// no workspace exists yet — otherwise Zustand's snapshot check flags an
// infinite loop.
const EMPTY_WORKSPACE: ConnectionWorkspace = { tabs: [], activeTabId: null };
export function useWorkspace(localId: string): ConnectionWorkspace {
  return useExplorerStore((s) => s.byConnection[localId] ?? EMPTY_WORKSPACE);
}

export function useTab(localId: string, tabId: string | null): TabState | null {
  return useExplorerStore((s) => {
    if (!tabId) return null;
    const ws = s.byConnection[localId];
    return ws?.tabs.find((t) => t.id === tabId) ?? null;
  });
}

export function useActiveTab(localId: string): TabState | null {
  return useExplorerStore((s) => {
    const ws = s.byConnection[localId];
    if (!ws || !ws.activeTabId) return null;
    return ws.tabs.find((t) => t.id === ws.activeTabId) ?? null;
  });
}
