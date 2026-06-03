import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { AlertCircle, BarChart3, ChevronLeft, ChevronRight, Download, FileQuestion, LayoutList, Network, Plus, Rows3, Search, Sigma, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { buildRelationsPath, hostFromUri } from '@/lib/shareUrl';
import { useSavedConnections } from '@/stores/savedConnections';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AggregateView } from './AggregateView';
import { BsonValue } from './BsonValue';
import { ColumnPicker } from './ColumnPicker';
import { DocumentDrawer, type DrawerMode } from './DocumentDrawer';
import { DocumentList } from './DocumentList';
import { EmptyState } from './EmptyState';
import { ExplainPanel } from './ExplainPanel';
import { GenerateDialog } from './GenerateDialog';
import { InsightsPanel } from './InsightsPanel';
import { QueryEditor } from './QueryEditor';
import { api, ApiError, type ExplainPlan } from '@/lib/api';
import { toast } from '@/stores/toast';
import { useExplorerStore, type TabState } from '@/stores/explorerStore';
import { layoutKey, useLayoutFor, useTableLayout } from '@/stores/tableLayout';
import { cn } from '@/lib/utils';
import { EJSON } from 'bson';

const ID_COL_WIDTH = 240;
const DEFAULT_COL_WIDTH = 200;

interface Props {
  localId: string;
  backendId: string;
  tab: TabState;
  readOnly: boolean;
  /** Fired when the user clicks an ObjectId chip in a cell. */
  onObjectIdSearch?: (hex: string) => void;
}

function rankFields(docs: Record<string, unknown>[]): string[] {
  if (docs.length === 0) return ['_id'];
  const freq = new Map<string, number>();
  for (const doc of docs) {
    for (const k of Object.keys(doc)) {
      freq.set(k, (freq.get(k) ?? 0) + 1);
    }
  }
  const sorted = [...freq.entries()]
    .filter(([k]) => k !== '_id')
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  return ['_id', ...sorted];
}

function docIdKey(id: unknown): string {
  return EJSON.stringify(id);
}

export function CollectionTable({ localId, backendId, tab, readOnly, onObjectIdSearch }: Props) {
  const tabId = tab.id;
  const { db: selectedDb, collection: selectedCollection, filterText, skip, limit, openDocId } = tab;
  const setFilterText = useExplorerStore((s) => s.setFilterText);
  const setPage = useExplorerStore((s) => s.setPage);
  const setOpenDocId = useExplorerStore((s) => s.setOpenDocId);
  const setMode = useExplorerStore((s) => s.setMode);
  const setViewMode = useExplorerStore((s) => s.setViewMode);

  const navigate = useNavigate();
  // The relations route is keyed on host, not localId. Look the host up via
  // the saved connection so the button can build the right URL.
  const host = useSavedConnections((s) => {
    const saved = s.connections.find((c) => c.localId === localId);
    return saved ? hostFromUri(saved.uri) : null;
  });

  const queryClient = useQueryClient();

  const [filterError, setFilterError] = useState<string | null>(null);

  const [drawer, setDrawer] = useState<{
    open: boolean;
    mode: DrawerMode;
    doc: Record<string, unknown> | null;
    confirmDelete?: boolean;
  }>({ open: false, mode: 'view', doc: null });
  const [opError, setOpError] = useState<string | null>(null);

  const [explain, setExplain] = useState<{
    open: boolean;
    loading: boolean;
    plan: ExplainPlan | null;
    error: string | null;
  }>({ open: false, loading: false, plan: null, error: null });

  const [insightsOpen, setInsightsOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  useEffect(() => {
    setDrawer({ open: false, mode: 'view', doc: null });
    setOpError(null);
    setFilterError(null);
    setExplain({ open: false, loading: false, plan: null, error: null });
  }, [tabId]);

  // Reset the scroll container to the top whenever the user switches into a
  // different (db, coll) within the same tab — otherwise the new collection's
  // documents render at the old scroll offset, which feels broken.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [selectedDb, selectedCollection]);

  const parsedFilter = useMemo(() => {
    try {
      const f = EJSON.parse(filterText || '{}', { relaxed: true });
      return f as Record<string, unknown>;
    } catch {
      return null;
    }
  }, [filterText]);

  const queryEnabled =
    !!selectedDb &&
    !!selectedCollection &&
    parsedFilter !== null &&
    tab.mode === 'find';
  const docsQuery = useQuery({
    queryKey: ['docs', backendId, selectedDb, selectedCollection, filterText, skip, limit],
    queryFn: () =>
      api.query(backendId, selectedDb!, selectedCollection!, {
        filter: parsedFilter ?? {},
        skip,
        limit,
      }),
    enabled: queryEnabled,
  });

  const docs = docsQuery.data?.documents ?? [];
  const total = docsQuery.data?.total ?? 0;

  const layoutK = selectedDb && selectedCollection
    ? layoutKey(localId, selectedDb, selectedCollection)
    : null;
  const layout = useLayoutFor(layoutK);
  const setVisibleColumns = useTableLayout((s) => s.setVisibleColumns);

  const allFields = useMemo(() => rankFields(docs), [docs]);
  const columns = useMemo(() => {
    if (layout.visibleColumns) {
      const chosen = layout.visibleColumns.filter((c) => c !== '_id');
      return ['_id', ...chosen];
    }
    return allFields.slice(0, 6);
  }, [allFields, layout.visibleColumns]);

  function applyQuickFilter(field: string, value: unknown) {
    let current: Record<string, unknown> = {};
    try {
      const parsed = EJSON.parse(filterText || '{}', { relaxed: true });
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        current = parsed as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
    current[field] = value;
    const next = EJSON.stringify(current, undefined, 2, { relaxed: true });
    setFilterText(localId, tabId, next);
  }

  useEffect(() => {
    if (!openDocId || drawer.open || docs.length === 0) return;
    const match = docs.find((d) => docIdKey(d._id) === openDocId);
    if (match) {
      setDrawer({ open: true, mode: 'view', doc: match });
    }
  }, [openDocId, docs, drawer.open]);

  const insertMutation = useMutation({
    mutationFn: (doc: Record<string, unknown>) =>
      api.insert(backendId, selectedDb!, selectedCollection!, doc),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['docs', backendId, selectedDb, selectedCollection],
      });
      closeDrawer();
      toast.success('Document inserted', `into ${selectedDb}/${selectedCollection}`);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : String(err);
      setOpError(msg);
      toast.error('Insert failed', msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      filter,
      replacement,
    }: {
      filter: Record<string, unknown>;
      replacement: Record<string, unknown>;
    }) => api.update(backendId, selectedDb!, selectedCollection!, filter, replacement),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['docs', backendId, selectedDb, selectedCollection],
      });
      closeDrawer();
      toast.info('Document updated', `in ${selectedDb}/${selectedCollection}`);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : String(err);
      setOpError(msg);
      toast.error('Update failed', msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (filter: Record<string, unknown>) =>
      api.deleteOne(backendId, selectedDb!, selectedCollection!, filter),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['docs', backendId, selectedDb, selectedCollection],
      });
      closeDrawer();
      toast.error('Document deleted', `from ${selectedDb}/${selectedCollection}`);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : String(err);
      setOpError(msg);
      toast.error('Delete failed', msg);
    },
  });

  function openDrawerForDoc(doc: Record<string, unknown>) {
    setOpError(null);
    setDrawer({ open: true, mode: 'view', doc });
    setOpenDocId(localId, tabId, docIdKey(doc._id));
  }

  function openDrawerForDelete(doc: Record<string, unknown>) {
    setOpError(null);
    setDrawer({ open: true, mode: 'view', doc, confirmDelete: true });
    setOpenDocId(localId, tabId, docIdKey(doc._id));
  }

  function openDrawerForInsert() {
    setOpError(null);
    setDrawer({ open: true, mode: 'insert', doc: null });
    setOpenDocId(localId, tabId, null);
  }

  function closeDrawer() {
    setDrawer({ open: false, mode: 'view', doc: null });
    setOpenDocId(localId, tabId, null);
    setOpError(null);
  }

  function applyFilter(text: string) {
    try {
      EJSON.parse(text || '{}', { relaxed: true });
      setFilterError(null);
      setFilterText(localId, tabId, text || '{}');
    } catch (err) {
      setFilterError(err instanceof Error ? err.message : String(err));
    }
  }

  async function runExplain(text: string) {
    if (!selectedDb || !selectedCollection) return;
    let parsed: unknown;
    try {
      parsed = EJSON.parse(text || '{}', { relaxed: true });
    } catch (err) {
      setExplain({
        open: true,
        loading: false,
        plan: null,
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    setExplain({ open: true, loading: true, plan: null, error: null });
    try {
      const plan = await api.explain(backendId, selectedDb, selectedCollection, {
        filter: parsed,
      });
      setExplain({ open: true, loading: false, plan, error: null });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err);
      setExplain({ open: true, loading: false, plan: null, error: msg });
    }
  }

  if (!selectedDb || !selectedCollection) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        Pick a collection from the sidebar to start.
      </div>
    );
  }

  const page = Math.floor(skip / limit) + 1;
  const totalPages = total === 0 ? 1 : Math.ceil(total / limit);

  const header = (
    <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
      <div className="flex items-center gap-3">
        <div className="text-sm font-medium">
          <span className="text-muted-foreground">{selectedDb}</span> /{' '}
          <span>{selectedCollection}</span>
        </div>
        <div className="flex rounded-md border bg-muted/40 p-0.5">
          <button
            type="button"
            onClick={() => setMode(localId, tabId, 'find')}
            className={cn(
              'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
              tab.mode === 'find'
                ? 'bg-card text-foreground shadow-soft'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Search className="h-3 w-3" /> Find
          </button>
          <button
            type="button"
            onClick={() => setMode(localId, tabId, 'aggregate')}
            className={cn(
              'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
              tab.mode === 'aggregate'
                ? 'bg-card text-foreground shadow-soft'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Sigma className="h-3 w-3" /> Aggregate
          </button>
        </div>
        {tab.mode === 'find' && (
          <div className="flex rounded-md border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode(localId, tabId, 'documents')}
              title="Document cards"
              className={cn(
                'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                tab.viewMode === 'documents'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <LayoutList className="h-3 w-3" /> Documents
            </button>
            <button
              type="button"
              onClick={() => setViewMode(localId, tabId, 'table')}
              title="Flat table"
              className={cn(
                'inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors',
                tab.viewMode === 'table'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Rows3 className="h-3 w-3" /> Table
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setInsightsOpen(true)}
          title="Collection insights"
        >
          <BarChart3 className="h-3.5 w-3.5" /> Insights
        </Button>
        {host && docs.length > 0 && selectedDb && selectedCollection && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const startDoc = docs[0]!;
              navigate(
                buildRelationsPath({
                  host,
                  db: selectedDb,
                  coll: selectedCollection,
                  docId: startDoc._id,
                }),
              );
            }}
            title="Investigate relationships from the first document on this page"
          >
            <Network className="h-3.5 w-3.5" /> Relations
          </Button>
        )}
        {tab.mode === 'find' && tab.viewMode === 'table' && (
          <ColumnPicker
            allFields={allFields}
            visible={columns}
            onChange={(cols) => layoutK && setVisibleColumns(layoutK, cols)}
            isCustom={layout.visibleColumns !== null}
          />
        )}
        {tab.mode === 'find' && docs.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            title="Download these results as JSON"
            onClick={() => downloadJson(selectedDb!, selectedCollection!, docs)}
          >
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        )}
        {!readOnly && tab.mode === 'find' && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setGenerateOpen(true)}
            title="Generate fake documents"
          >
            <Sparkles className="h-3.5 w-3.5" /> Generate
          </Button>
        )}
        {!readOnly && tab.mode === 'find' && (
          <Button size="sm" onClick={openDrawerForInsert}>
            <Plus className="h-3.5 w-3.5" /> Insert
          </Button>
        )}
      </div>
    </div>
  );

  const sharedPanels = (
    <>
      <InsightsPanel
        open={insightsOpen}
        onClose={() => setInsightsOpen(false)}
        backendId={backendId}
        db={selectedDb}
        collection={selectedCollection}
        onPickValue={(field, value) => {
          if (tab.mode !== 'find') setMode(localId, tabId, 'find');
          applyQuickFilter(field, value);
          setInsightsOpen(false);
        }}
      />
    </>
  );

  if (tab.mode === 'aggregate') {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {header}
        <AggregateView
          localId={localId}
          backendId={backendId}
          tab={tab}
          onObjectIdSearch={onObjectIdSearch}
        />
        {sharedPanels}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {header}

      <QueryEditor
        localId={localId}
        db={selectedDb}
        collection={selectedCollection}
        appliedText={filterText}
        onApply={applyFilter}
        onExplain={runExplain}
        busy={docsQuery.isFetching || explain.loading}
      />

      {filterError && (
        <div className="border-b bg-destructive/10 px-3 py-1 text-xs text-destructive">
          {filterError}
        </div>
      )}

      <div ref={scrollRef} className="scrollbar-thin min-h-0 flex-1 overflow-auto">
        {tab.viewMode === 'documents' ? (
          // Key on (db, coll) so the virtualizer's internal scroll container
          // remounts at scrollTop=0 when the user switches collections.
          <DocumentList
            key={`${selectedDb}:${selectedCollection}`}
            documents={docs}
            loading={docsQuery.isLoading}
            error={docsQuery.isError ? (docsQuery.error as Error).message : null}
            onOpen={openDrawerForDoc}
            onRequestDelete={readOnly ? undefined : openDrawerForDelete}
            onObjectIdClick={onObjectIdSearch}
          />
        ) : (
          <>
        {docsQuery.isLoading && (
          <div className="space-y-1.5 p-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-full" />
            ))}
          </div>
        )}
        {docsQuery.isError && (
          <EmptyState
            variant="error"
            icon={<AlertCircle className="h-5 w-5" />}
            title="Query failed"
            description={(docsQuery.error as Error).message}
          />
        )}
        {docsQuery.isSuccess && docs.length === 0 && (
          <EmptyState
            icon={<FileQuestion className="h-5 w-5" />}
            title="No documents match"
            description="Adjust the filter, or insert a new document."
          />
        )}
        {docs.length > 0 && (
          <table className="border-collapse text-sm" style={{ minWidth: '100%' }}>
            <thead className="sticky top-0 z-20 surface-raised">
              <tr className="text-muted-foreground">
                {columns.map((col, i) => (
                  <th
                    key={col}
                    style={{ minWidth: i === 0 ? ID_COL_WIDTH : DEFAULT_COL_WIDTH }}
                    className={cn(
                      'whitespace-nowrap border-b border-r border-border/80 px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.08em] last:border-r-0',
                      i === 0 && 'sticky left-0 z-30 surface-raised',
                    )}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {docs.map((doc, idx) => (
                <tr
                  key={idx}
                  className="group cursor-pointer border-b border-border/60 bg-card transition-colors odd:bg-card even:bg-surface-sunken/40 hover:!bg-accent/60"
                  onClick={() => openDrawerForDoc(doc)}
                >
                  {columns.map((col, i) => (
                    <td
                      key={col}
                      style={{
                        minWidth: i === 0 ? ID_COL_WIDTH : DEFAULT_COL_WIDTH,
                        maxWidth: 480,
                      }}
                      className={cn(
                        'truncate whitespace-nowrap border-r border-border/40 px-3 py-1.5 align-top font-mono text-xs last:border-r-0',
                        // Sticky-left _id cell inherits row bg so striping +
                        // hover read correctly when horizontally scrolled.
                        i === 0 && 'sticky left-0 z-10 bg-inherit',
                      )}
                    >
                      <BsonValue value={doc[col]} onObjectIdClick={onObjectIdSearch} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
          </>
        )}
      </div>

      <div className="flex items-center justify-between border-t p-2 text-xs text-muted-foreground">
        <span>
          {total > 0
            ? `Showing ${skip + 1}–${Math.min(skip + docs.length, total)} of ${total}`
            : '—'}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={skip === 0}
            onClick={() => setPage(localId, tabId, Math.max(0, skip - limit))}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span>
            Page {page} / {totalPages}
          </span>
          <Button
            size="sm"
            variant="ghost"
            disabled={skip + limit >= total}
            onClick={() => setPage(localId, tabId, skip + limit)}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <DocumentDrawer
        open={drawer.open}
        mode={drawer.mode}
        document={drawer.doc}
        readOnly={readOnly}
        busy={insertMutation.isPending || updateMutation.isPending || deleteMutation.isPending}
        error={opError}
        onObjectIdClick={onObjectIdSearch}
        initialConfirmDelete={drawer.confirmDelete}
        onShowRelations={
          host && drawer.doc && selectedDb && selectedCollection
            ? () =>
                navigate(
                  buildRelationsPath({
                    host,
                    db: selectedDb,
                    coll: selectedCollection,
                    docId: drawer.doc!._id,
                  }),
                )
            : undefined
        }
        onClose={closeDrawer}
        onSave={async (parsed) => {
          if (drawer.mode === 'insert') {
            await insertMutation.mutateAsync(parsed);
          } else if (drawer.doc && '_id' in drawer.doc) {
            await updateMutation.mutateAsync({
              filter: { _id: drawer.doc._id },
              replacement: parsed,
            });
          }
        }}
        onDelete={
          drawer.mode === 'view' && drawer.doc && '_id' in drawer.doc
            ? async () => {
                if (!drawer.doc) return;
                await deleteMutation.mutateAsync({ _id: drawer.doc._id });
              }
            : undefined
        }
      />

      <ExplainPanel
        open={explain.open}
        loading={explain.loading}
        error={explain.error}
        plan={explain.plan}
        onClose={() => setExplain((e) => ({ ...e, open: false }))}
      />

      <GenerateDialog
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        backendId={backendId}
        db={selectedDb}
        collection={selectedCollection}
        onInserted={() => {
          queryClient.invalidateQueries({
            queryKey: ['docs', backendId, selectedDb, selectedCollection],
          });
        }}
      />

      {sharedPanels}
    </div>
  );
}

function downloadJson(db: string, coll: string, docs: Record<string, unknown>[]) {
  const blob = new Blob([EJSON.stringify(docs, undefined, 2, { relaxed: true })], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${db}.${coll}-${new Date().toISOString().slice(0, 19)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
