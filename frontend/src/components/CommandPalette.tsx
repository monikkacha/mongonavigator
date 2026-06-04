import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Copy,
  Database,
  LogOut,
  Moon,
  Search,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
} from '@/components/ui/dialog';
import { ObjectId } from 'bson';
import { api, type SearchHit } from '@/lib/api';
import { useExplorerStore, useWorkspace } from '@/stores/explorerStore';
import { useTheme } from '@/stores/themeStore';
import { cn } from '@/lib/utils';
import { BsonValue } from './BsonValue';

interface Props {
  open: boolean;
  onClose: () => void;
  localId: string;
  backendId: string;
  onDisconnect: () => void;
  /** Pre-fill the input (e.g. when opened via an ObjectId chip click). */
  initialQuery?: string;
  /** Auto-run a search on open instead of waiting for the user to confirm. */
  autoSearch?: boolean;
}

type Action = {
  id: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
};

export function CommandPalette({
  open,
  onClose,
  localId,
  backendId,
  onDisconnect,
  initialQuery,
  autoSearch,
}: Props) {
  const [query, setQuery] = useState(initialQuery ?? '');
  const [activeIdx, setActiveIdx] = useState(0);
  const [searchResults, setSearchResults] = useState<SearchHit[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const newTab = useExplorerStore((s) => s.newTab);
  const setActiveTab = useExplorerStore((s) => s.setActiveTab);
  const { tabs } = useWorkspace(localId);
  const toggleTheme = useTheme((s) => s.toggle);
  const theme = useTheme((s) => s.theme);

  // Reset state on open.
  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery ?? '');
    setSearchResults(null);
    setSearchError(null);
    setActiveIdx(0);
    requestAnimationFrame(() => inputRef.current?.focus());
    if (autoSearch && initialQuery) {
      void runSearch(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuery, autoSearch]);

  // Load every collection across every db so the palette can navigate to one.
  const dbsQuery = useQuery({
    queryKey: ['databases', backendId],
    queryFn: () => api.listDatabases(backendId),
    enabled: open,
  });
  const dbNames = useMemo(
    () =>
      dbsQuery.data
        ?.map((d) => d.name)
        .filter((n) => !['admin', 'config', 'local'].includes(n)) ?? [],
    [dbsQuery.data],
  );

  const collectionQueries = useQuery({
    queryKey: ['palette.collections', backendId, dbNames.join(',')],
    enabled: open && dbNames.length > 0,
    queryFn: async () => {
      const pairs: { db: string; collection: string }[] = [];
      await Promise.all(
        dbNames.map(async (db) => {
          try {
            const cols = await api.listCollections(backendId, db);
            for (const c of cols) pairs.push({ db, collection: c.name });
          } catch {
            // ignore — some collections might not list (e.g. permissions)
          }
        }),
      );
      return pairs;
    },
  });

  async function runSearch(needle: string) {
    setSearchLoading(true);
    setSearchError(null);
    try {
      const { results } = await api.search(backendId, { needle });
      setSearchResults(results);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearchLoading(false);
    }
  }

  function openCollection(db: string, coll: string) {
    newTab(localId, { db, collection: coll });
    onClose();
  }

  function activateTab(tabId: string) {
    setActiveTab(localId, tabId);
    onClose();
  }

  function openHit(hit: SearchHit) {
    // Open the hit's collection pre-filtered by _id so the table lands on the
    // exact document. The user can then click into it.
    const id = hit.doc._id;
    let filter = '{}';
    if (id instanceof ObjectId) {
      filter = `{ "_id": { "$oid": "${id.toHexString()}" } }`;
    } else if (typeof id === 'string') {
      filter = `{ "_id": ${JSON.stringify(id)} }`;
    }
    newTab(localId, {
      db: hit.db,
      collection: hit.collection,
      filterText: filter,
    });
    onClose();
  }

  // Build the filterable lists. In search-results mode we suppress the
  // action/collection lists to give results full room.
  const norm = query.trim().toLowerCase();
  const matchingCollections = useMemo(() => {
    const all = collectionQueries.data ?? [];
    if (!norm) return all.slice(0, 30);
    return all
      .filter(({ db, collection }) =>
        `${db}.${collection}`.toLowerCase().includes(norm),
      )
      .slice(0, 30);
  }, [collectionQueries.data, norm]);

  const matchingTabs = useMemo(() => {
    if (!norm) return tabs.slice(0, 10);
    return tabs
      .filter((t) => {
        const s = `${t.db ?? ''} ${t.collection ?? ''}`.toLowerCase();
        return s.includes(norm);
      })
      .slice(0, 10);
  }, [tabs, norm]);

  const actions: Action[] = useMemo(
    () => [
      {
        id: 'new-tab',
        label: 'New tab',
        hint: 'Open an empty tab',
        icon: <Copy className="h-3.5 w-3.5" />,
        run: () => {
          newTab(localId);
          onClose();
        },
      },
      {
        id: 'theme',
        label: `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`,
        icon: theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        run: () => {
          toggleTheme();
        },
      },
      {
        id: 'disconnect',
        label: 'Disconnect',
        hint: 'Close this connection and return to the list',
        icon: <LogOut className="h-3.5 w-3.5" />,
        run: () => {
          onDisconnect();
        },
      },
    ],
    [theme, localId, newTab, toggleTheme, onClose, onDisconnect],
  );

  const matchingActions = useMemo(() => {
    if (!norm) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(norm));
  }, [actions, norm]);

  // Flat list of selectable rows for keyboard navigation.
  const rows = useMemo(() => {
    if (searchResults) {
      return searchResults.map((hit, i) => ({
        kind: 'hit' as const,
        key: `${i}-${hit.db}.${hit.collection}`,
        run: () => openHit(hit),
        render: () => <HitRow hit={hit} />,
      }));
    }
    const list: Array<{ kind: string; key: string; run: () => void; render: () => React.ReactNode }> = [];
    if (norm.length >= 2) {
      list.push({
        kind: 'search',
        key: 'search',
        run: () => void runSearch(query),
        render: () => (
          <div className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-brand" />
            <span>
              Search <span className="font-mono">{query}</span> across collections
            </span>
            <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
              enter
            </span>
          </div>
        ),
      });
    }
    for (const t of matchingTabs) {
      const label = t.collection
        ? `${t.db}/${t.collection}`
        : t.db
          ? `${t.db}`
          : 'New tab';
      list.push({
        kind: 'tab',
        key: `tab-${t.id}`,
        run: () => activateTab(t.id),
        render: () => (
          <div className="flex items-center gap-2">
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Switch to tab</span>
            <span className="font-mono text-muted-foreground">{label}</span>
          </div>
        ),
      });
    }
    for (const c of matchingCollections) {
      list.push({
        kind: 'collection',
        key: `coll-${c.db}.${c.collection}`,
        run: () => openCollection(c.db, c.collection),
        render: () => (
          <div className="flex items-center gap-2">
            <Table2 className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-mono text-xs text-muted-foreground">{c.db}</span>
            <span>/</span>
            <span>{c.collection}</span>
            <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
              open
            </span>
          </div>
        ),
      });
    }
    for (const a of matchingActions) {
      list.push({
        kind: 'action',
        key: `action-${a.id}`,
        run: a.run,
        render: () => (
          <div className="flex items-center gap-2">
            {a.icon}
            <span>{a.label}</span>
            {a.hint && (
              <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground">
                {a.hint}
              </span>
            )}
          </div>
        ),
      });
    }
    return list;
  }, [searchResults, norm, query, matchingTabs, matchingCollections, matchingActions]);

  useEffect(() => {
    setActiveIdx(0);
  }, [rows.length, searchResults]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      rows[activeIdx]?.run();
    } else if (e.key === 'Escape') {
      if (searchResults) {
        setSearchResults(null);
      } else {
        onClose();
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl p-0 sm:max-w-2xl">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={
              searchResults
                ? 'Press Esc to leave search results'
                : 'Type a collection, action, or search term…'
            }
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60"
            spellCheck={false}
          />
          {searchResults && (
            <button
              type="button"
              onClick={() => setSearchResults(null)}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Clear search results"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="scrollbar-thin max-h-[420px] overflow-y-auto p-1">
          {searchLoading && (
            <p className="px-3 py-2 text-sm text-muted-foreground">Searching…</p>
          )}
          {searchError && (
            <p className="px-3 py-2 text-sm text-destructive">{searchError}</p>
          )}
          {!searchLoading && rows.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {searchResults ? 'No matches.' : 'Type to filter.'}
            </p>
          )}
          {rows.map((row, i) => (
            <button
              key={row.key}
              type="button"
              onMouseEnter={() => setActiveIdx(i)}
              onClick={() => row.run()}
              className={cn(
                'w-full rounded-md px-3 py-2 text-left text-sm transition-colors',
                i === activeIdx
                  ? 'bg-accent text-accent-foreground'
                  : 'hover:bg-accent/60',
              )}
            >
              {row.render()}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t bg-muted/30 px-3 py-2 text-[10px] uppercase tracking-wider text-muted-foreground">
          <span>↑↓ navigate</span>
          <span>enter to select</span>
          <span>esc to close</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function HitRow({ hit }: { hit: SearchHit }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-xs">
        <Database className="h-3 w-3 text-muted-foreground" />
        <span className="font-mono text-muted-foreground">{hit.db}</span>
        <span>/</span>
        <span className="font-mono">{hit.collection}</span>
        <span className="ml-2 rounded bg-muted px-1 py-px text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          {hit.field}
        </span>
      </div>
      <div className="truncate font-mono text-xs text-muted-foreground">
        <BsonValue value={hit.doc._id} /> · <BsonValue value={hit.doc[hit.field]} />
      </div>
    </div>
  );
}
