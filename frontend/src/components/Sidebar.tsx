import { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  Database,
  FolderPlus,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
} from 'lucide-react';
import { api, friendlyError } from '@/lib/api';
import { useActiveTab, useExplorerStore, useWorkspace } from '@/stores/explorerStore';
import { usePins, usePinKeysFor } from '@/stores/pins';
import { RESERVED_DATABASES } from '@/lib/names';
import { toast } from '@/stores/toast';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SkeletonList } from '@/components/ui/skeleton';
import { ConfirmationDialog } from './ConfirmationDialog';
import { CreateCollectionDialog } from './CreateCollectionDialog';
import { CreateDatabaseDialog } from './CreateDatabaseDialog';
import { EmptyState } from './EmptyState';
import { SIDEBAR_COLLAPSED, SIDEBAR_MAX, SIDEBAR_MIN, useUiLayout } from '@/stores/uiLayout';

interface Props {
  localId: string;
  backendId: string;
}

export function Sidebar({ localId, backendId }: Props) {
  const databasesQuery = useQuery({
    queryKey: ['databases', backendId],
    queryFn: () => api.listDatabases(backendId),
  });
  const pinKeys = usePinKeysFor(localId);
  const pins = useMemo(
    () =>
      pinKeys.map((k) => {
        const [db, coll] = k.split('::');
        return { db: db ?? '', coll: coll ?? '' };
      }),
    [pinKeys],
  );
  const [newDbOpen, setNewDbOpen] = useState(false);
  const sidebarWidth = useUiLayout((s) => s.sidebarWidth);
  const collapsed = useUiLayout((s) => s.sidebarCollapsed);
  const setSidebarWidth = useUiLayout((s) => s.setSidebarWidth);
  const toggleSidebar = useUiLayout((s) => s.toggleSidebar);

  // Drag-to-resize: pointermove updates the persisted width while the user
  // is holding the handle. We don't use a body class — pointer events on the
  // overlay are enough.
  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    function move(ev: PointerEvent) {
      const next = startW + (ev.clientX - startX);
      setSidebarWidth(next);
    }
    function up() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // Collapsed: a slim strip with a single expand button. Database / tab state
  // stays in the store so re-expanding restores everything immediately.
  if (collapsed) {
    return (
      <aside
        className="surface flex h-full shrink-0 flex-col items-center border-r py-2"
        style={{ width: SIDEBAR_COLLAPSED }}
      >
        <button
          type="button"
          onClick={toggleSidebar}
          title="Expand sidebar"
          aria-label="Expand sidebar"
          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
        <div className="mt-2 h-px w-5 bg-border/60" />
        <div
          className="mt-2 rounded border bg-card p-1.5 text-muted-foreground"
          title="Databases"
          aria-hidden
        >
          <Database className="h-3.5 w-3.5" />
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="surface relative flex h-full shrink-0 flex-col border-r"
      style={{
        width: sidebarWidth,
        minWidth: SIDEBAR_MIN,
        maxWidth: SIDEBAR_MAX,
      }}
    >
      <div className="flex h-9 items-center justify-between border-b px-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Databases
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setNewDbOpen(true)}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            title="New database"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => databasesQuery.refetch()}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            title="Refresh"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', databasesQuery.isFetching && 'animate-spin')} />
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            <PanelLeftClose className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-1">
        {pins.length > 0 && (
          <div className="mb-1 pb-1">
            <p className="mb-0.5 px-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Pinned
            </p>
            {pins.map((p) => (
              <PinnedRow
                key={`${p.db}::${p.coll}`}
                localId={localId}
                db={p.db}
                coll={p.coll}
              />
            ))}
            <div className="mx-2 mt-1 h-px bg-border/60" />
          </div>
        )}
        {databasesQuery.isLoading && (
          <SkeletonList rows={5} rowClassName="h-7" className="px-2 py-1" />
        )}
        {databasesQuery.isError && (
          <p className="px-3 py-2 text-sm text-destructive">
            {(databasesQuery.error as Error).message}
          </p>
        )}
        {databasesQuery.isSuccess && databasesQuery.data.length === 0 && (
          <EmptyState
            dense
            icon={<Database className="h-4 w-4" />}
            title="No databases"
            description="Create one to begin."
          />
        )}
        {databasesQuery.data?.map((db) => (
          <DatabaseNode
            key={db.name}
            localId={localId}
            backendId={backendId}
            db={db.name}
          />
        ))}
      </div>

      <CreateDatabaseDialog
        open={newDbOpen}
        onClose={() => setNewDbOpen(false)}
        localId={localId}
        backendId={backendId}
      />

      {/* Drag handle — overlays the right border so users get an obvious
          col-resize cursor without inflating the panel's reserved width. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        onPointerDown={startResize}
        className="absolute inset-y-0 -right-0.5 z-10 w-1 cursor-col-resize bg-transparent transition-colors hover:bg-brand/30"
      />
    </aside>
  );
}

function PinnedRow({ localId, db, coll }: { localId: string; db: string; coll: string }) {
  const activeTab = useActiveTab(localId);
  const selectCollection = useExplorerStore((s) => s.selectCollection);
  const newTab = useExplorerStore((s) => s.newTab);
  const togglePin = usePins((s) => s.togglePin);
  const active = activeTab?.db === db && activeTab.collection === coll;
  return (
    <div className="group relative flex items-center gap-0.5">
      {active && (
        <span className="absolute inset-y-1 left-0 w-0.5 rounded-r bg-brand" aria-hidden />
      )}
      <button
        type="button"
        onClick={(e) => {
          if (!activeTab) return;
          if ((e.metaKey || e.ctrlKey) && activeTab.collection) {
            newTab(localId, { db, collection: coll });
          } else {
            selectCollection(localId, activeTab.id, db, coll);
          }
        }}
        className={cn(
          'flex flex-1 items-center gap-1.5 rounded px-2 py-1 text-left text-sm transition-colors',
          active
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-foreground/80 hover:bg-accent/60 hover:text-foreground',
        )}
      >
        <Pin className={cn('h-3 w-3', active ? 'text-brand' : 'text-brand/70')} />
        <span className="truncate font-mono text-xs">{db}/{coll}</span>
      </button>
      <button
        type="button"
        onClick={() => togglePin(localId, db, coll)}
        title="Unpin"
        className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100"
      >
        <Pin className="h-3 w-3 fill-current" />
      </button>
    </div>
  );
}

function DatabaseNode({
  localId,
  backendId,
  db,
}: {
  localId: string;
  backendId: string;
  db: string;
}) {
  const activeTab = useActiveTab(localId);
  const selectCollection = useExplorerStore((s) => s.selectCollection);
  const newTab = useExplorerStore((s) => s.newTab);
  const togglePin = usePins((s) => s.togglePin);
  const pinKeys = usePinKeysFor(localId);
  const pinnedSet = useMemo(() => new Set(pinKeys), [pinKeys]);

  const queryClient = useQueryClient();
  const workspace = useWorkspace(localId);
  const closeTab = useExplorerStore((s) => s.closeTab);

  const [expanded, setExpanded] = useState(activeTab?.db === db);
  useEffect(() => {
    if (activeTab?.db === db) setExpanded(true);
  }, [activeTab?.db, db]);

  const [newCollOpen, setNewCollOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const collectionsQuery = useQuery({
    queryKey: ['collections', backendId, db],
    queryFn: () => api.listCollections(backendId, db),
    enabled: expanded,
  });

  const isReserved = RESERVED_DATABASES.has(db);
  const collectionCount = collectionsQuery.data?.length;

  function handleCollectionClick(coll: string, event: React.MouseEvent) {
    if (!activeTab) return;
    const wantNewTab = event.metaKey || event.ctrlKey || event.button === 1;
    const isEmpty = !activeTab.collection;
    if (wantNewTab && !isEmpty) {
      newTab(localId, { db, collection: coll });
      return;
    }
    selectCollection(localId, activeTab.id, db, coll);
  }

  async function deleteDatabase() {
    setBusy(true);
    try {
      await toast.promise(api.deleteDatabase(backendId, db), {
        loading: `Deleting database ${db}…`,
        success: `Database "${db}" deleted`,
        error: (e) => friendlyError(e),
      });
      // Close any tabs that referenced this database — they'd 404 on next query.
      for (const t of workspace.tabs) {
        if (t.db === db) closeTab(localId, t.id);
      }
      queryClient.invalidateQueries({ queryKey: ['databases', backendId] });
      queryClient.invalidateQueries({ queryKey: ['palette.collections', backendId] });
      setDeleteOpen(false);
    } catch {
      // surfaced by toast.promise
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-px">
      <div className="group flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex flex-1 items-center gap-1.5 rounded px-2 py-1 text-sm text-foreground/85 transition-colors hover:bg-accent/60 hover:text-foreground"
        >
          <ChevronRight
            className={cn(
              'h-3 w-3 text-muted-foreground transition-transform',
              expanded && 'rotate-90',
            )}
          />
          <Database className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="truncate font-medium">{db}</span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"
              title="Database actions"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setNewCollOpen(true)}>
              <FolderPlus className="h-3.5 w-3.5" /> New collection
            </DropdownMenuItem>
            {!isReserved && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => setDeleteOpen(true)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete database
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {expanded && (
        <div className="ml-2.5 mt-0 space-y-px border-l border-border/60 pl-1.5">
          {collectionsQuery.isLoading && (
            <SkeletonList rows={3} rowClassName="h-6" className="px-1 py-0.5" />
          )}
          {collectionsQuery.data?.length === 0 && (
            <p className="px-2 py-1 text-xs italic text-muted-foreground">No collections</p>
          )}
          {collectionsQuery.data?.map((c) => {
            const active = activeTab?.db === db && activeTab.collection === c.name;
            const pinned = pinnedSet.has(`${db}::${c.name}`);
            return (
              <CollectionRow
                key={c.name}
                localId={localId}
                backendId={backendId}
                db={db}
                coll={c.name}
                active={active}
                pinned={pinned}
                onClick={(e) => handleCollectionClick(c.name, e)}
                onTogglePin={() => togglePin(localId, db, c.name)}
              />
            );
          })}
        </div>
      )}

      <CreateCollectionDialog
        open={newCollOpen}
        onClose={() => setNewCollOpen(false)}
        localId={localId}
        backendId={backendId}
        db={db}
      />

      <ConfirmationDialog
        open={deleteOpen}
        onCancel={() => !busy && setDeleteOpen(false)}
        onConfirm={deleteDatabase}
        severity="critical"
        title="Delete database?"
        description={
          <>
            <strong className="text-foreground">{db}</strong> and every collection inside it will
            be removed permanently. This cannot be undone.
          </>
        }
        details={
          <div className="space-y-0.5">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Database</span>
              <span className="font-mono">{db}</span>
            </div>
            {collectionCount !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Collections</span>
                <span className="font-mono">{collectionCount}</span>
              </div>
            )}
          </div>
        }
        typeToConfirm={db}
        confirmLabel="Delete database"
        busy={busy}
      />
    </div>
  );
}

interface CollectionRowProps {
  localId: string;
  backendId: string;
  db: string;
  coll: string;
  active: boolean;
  pinned: boolean;
  onClick: (e: React.MouseEvent) => void;
  onTogglePin: () => void;
}

function CollectionRow({
  localId,
  backendId,
  db,
  coll,
  active,
  pinned,
  onClick,
  onTogglePin,
}: CollectionRowProps) {
  const queryClient = useQueryClient();
  const workspace = useWorkspace(localId);
  const closeTab = useExplorerStore((s) => s.closeTab);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [docCount, setDocCount] = useState<number | null>(null);

  async function openDeleteDialog() {
    setDeleteOpen(true);
    setDocCount(null);
    // Best-effort count for the confirmation details. estimatedDocumentCount
    // isn't exposed yet — re-use the query endpoint with limit:1 which returns
    // the full total from countDocuments.
    try {
      const r = await api.query(backendId, db, coll, { filter: {}, limit: 1 });
      setDocCount(r.total);
    } catch {
      // ignore — keep count null
    }
  }

  async function deleteCollection() {
    setBusy(true);
    try {
      await toast.promise(api.deleteCollection(backendId, db, coll), {
        loading: `Deleting ${db}.${coll}…`,
        success: `Collection "${coll}" deleted`,
        error: (e) => friendlyError(e),
      });
      for (const t of workspace.tabs) {
        if (t.db === db && t.collection === coll) closeTab(localId, t.id);
      }
      queryClient.invalidateQueries({ queryKey: ['collections', backendId, db] });
      queryClient.invalidateQueries({ queryKey: ['palette.collections', backendId] });
      setDeleteOpen(false);
    } catch {
      // surfaced by toast.promise
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="group relative flex items-center gap-0.5">
      {active && (
        <span className="absolute inset-y-1 -left-1.5 w-0.5 rounded-r bg-brand" aria-hidden />
      )}
      <button
        type="button"
        onClick={onClick}
        onAuxClick={(e) => {
          if (e.button === 1) onClick(e);
        }}
        title="Click to open in active tab. Cmd/Ctrl-click or middle-click to open in a new tab."
        className={cn(
          'flex flex-1 items-center gap-1.5 rounded px-2 py-1 text-left text-sm transition-colors',
          active
            ? 'bg-accent font-medium text-accent-foreground'
            : 'text-foreground/80 hover:bg-accent/60 hover:text-foreground',
        )}
      >
        <Table2
          className={cn('h-3.5 w-3.5', active ? 'text-brand' : 'text-muted-foreground')}
        />
        <span className="truncate">{coll}</span>
      </button>
      <button
        type="button"
        onClick={onTogglePin}
        title={pinned ? 'Unpin' : 'Pin'}
        className={cn(
          'rounded p-1 transition-opacity',
          pinned
            ? 'text-brand opacity-100'
            : 'text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground group-hover:opacity-100',
        )}
      >
        <Pin className={cn('h-3 w-3', pinned && 'fill-current')} />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"
            title="Collection actions"
            onClick={(e) => e.stopPropagation()}
          >
            <MoreHorizontal className="h-3 w-3" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() => void openDeleteDialog()}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete collection
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmationDialog
        open={deleteOpen}
        onCancel={() => !busy && setDeleteOpen(false)}
        onConfirm={deleteCollection}
        severity="danger"
        title="Delete collection?"
        description={
          <>
            All documents in <strong className="text-foreground">{db}/{coll}</strong> will be removed
            permanently. This cannot be undone.
          </>
        }
        details={
          <div className="space-y-0.5">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Collection</span>
              <span className="font-mono">{db}/{coll}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Documents</span>
              <span className="font-mono">
                {docCount === null ? '…' : docCount.toLocaleString()}
              </span>
            </div>
          </div>
        }
        typeToConfirm={coll}
        confirmLabel="Delete collection"
        busy={busy}
      />
    </div>
  );
}
