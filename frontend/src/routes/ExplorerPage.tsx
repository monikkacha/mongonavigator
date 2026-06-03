import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Topbar } from '@/components/Topbar';
import { Sidebar } from '@/components/Sidebar';
import { TabBar } from '@/components/TabBar';
import { CollectionTable } from '@/components/CollectionTable';
import { CommandPalette } from '@/components/CommandPalette';
import { useSavedConnections, type SavedConnection } from '@/stores/savedConnections';
import { useActiveConnections, type ActiveConnection } from '@/stores/activeConnections';
import {
  useActiveTab,
  useExplorerStore,
  useWorkspace,
  type TabState,
} from '@/stores/explorerStore';
import { useHotkeys } from '@/lib/hotkeys';
import {
  buildExplorerPath,
  hostFromUri,
  parseExplorerLocation,
  uriFromHost,
  type ParsedShare,
} from '@/lib/shareUrl';
import { api, ApiError } from '@/lib/api';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

type Status =
  | { kind: 'ready'; localId: string }
  | { kind: 'reconnecting'; localId: string; savedName: string }
  | { kind: 'error'; localId: string; savedName: string; message: string }
  | { kind: 'not-found' };

export function ExplorerPage() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const parsed = useMemo<ParsedShare | null>(
    () => parseExplorerLocation(params.host, params['*'], location.search),
    [params.host, params['*'], location.search],
  );

  const savedConnections = useSavedConnections((s) => s.connections);
  const activeByLocalId = useActiveConnections((s) => s.byLocalId);
  const setActive = useActiveConnections((s) => s.set);
  const clearActive = useActiveConnections((s) => s.clear);
  const dropExplorer = useExplorerStore((s) => s.drop);

  // ─── Resolve a saved connection for the URL host ──────────────────────────
  // Multiple saved entries can point at the same host (different creds /
  // different read-only flags). Prefer one that already has an active backend
  // session; otherwise pick the most-recent saved.
  const matched = useMemo<SavedConnection | null>(() => {
    if (!parsed) return null;
    const candidates = savedConnections
      .filter((c) => hostFromUri(c.uri) === parsed.host)
      .sort((a, b) => b.createdAt - a.createdAt);
    const liveMatch = candidates.find((c) => activeByLocalId[c.localId]);
    return liveMatch ?? candidates[0] ?? null;
  }, [parsed, savedConnections, activeByLocalId]);

  // ─── Connect-redirect: no matching saved connection ───────────────────────
  // Send the recipient to the connections page with the URI prefilled and a
  // `returnTo` pointer so they land back on this exact view after saving.
  useEffect(() => {
    if (parsed && matched === null) {
      const uri = uriFromHost(parsed.host);
      const returnTo = location.pathname + location.search;
      navigate(
        `/?connect=${encodeURIComponent(uri)}&returnTo=${encodeURIComponent(returnTo)}`,
        { replace: true },
      );
    }
  }, [parsed, matched, location.pathname, location.search, navigate]);

  if (!parsed) return <Bounce navigate={navigate} />;
  if (!matched) {
    // Render nothing while the redirect effect above takes us home.
    return null;
  }

  return (
    <ExplorerForConnection
      key={matched.localId}
      saved={matched}
      parsed={parsed}
      activeBackend={activeByLocalId[matched.localId] ?? null}
      onSetActive={setActive}
      onClearActive={clearActive}
      onDropExplorer={dropExplorer}
    />
  );

  // (Unused helper local to keep the early returns above readable.)
}

interface PerConnectionProps {
  saved: SavedConnection;
  parsed: ParsedShare;
  activeBackend: ActiveConnection | null;
  onSetActive: (localId: string, conn: ActiveConnection) => void;
  onClearActive: (localId: string) => void;
  onDropExplorer: (localId: string) => void;
}

function ExplorerForConnection({
  saved,
  parsed,
  activeBackend,
  onSetActive,
  onClearActive,
  onDropExplorer,
}: PerConnectionProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [connectError, setConnectError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Auto-reconnect on hard reload — same shape as before.
  useEffect(() => {
    if (activeBackend) return;
    let cancelled = false;
    (async () => {
      try {
        const meta = await api.connect({
          name: saved.name,
          uri: saved.uri,
          readOnly: saved.readOnly,
        });
        if (cancelled) return;
        onSetActive(saved.localId, {
          backendId: meta.id,
          name: saved.name,
          readOnly: saved.readOnly,
        });
        setConnectError(null);
      } catch (err) {
        if (cancelled) return;
        setConnectError(
          err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [saved, activeBackend, onSetActive, retryToken]);

  const status: Status = connectError
    ? { kind: 'error', localId: saved.localId, savedName: saved.name, message: connectError }
    : activeBackend
      ? { kind: 'ready', localId: saved.localId }
      : { kind: 'reconnecting', localId: saved.localId, savedName: saved.name };

  if (status.kind === 'reconnecting') {
    return (
      <FullScreenMessage>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Reconnecting to <span className="font-medium text-foreground">{status.savedName}</span>…
        </p>
      </FullScreenMessage>
    );
  }
  if (status.kind === 'error') {
    return (
      <FullScreenMessage>
        <p className="text-sm font-medium">Connection failed</p>
        <p className="max-w-md text-center text-sm text-destructive">{status.message}</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate('/')}>Back</Button>
          <Button
            onClick={() => {
              setConnectError(null);
              setRetryToken((t) => t + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </FullScreenMessage>
    );
  }

  if (!activeBackend) return null;
  return (
    <ExplorerReady
      localId={saved.localId}
      backendId={activeBackend.backendId}
      name={activeBackend.name}
      readOnly={activeBackend.readOnly}
      parsed={parsed}
      currentPath={location.pathname + location.search}
      onDisconnect={async () => {
        try {
          await api.disconnect(activeBackend.backendId);
        } catch {
          // ignore
        }
        onClearActive(saved.localId);
        onDropExplorer(saved.localId);
        navigate('/');
      }}
    />
  );
}

interface ReadyProps {
  localId: string;
  backendId: string;
  name: string;
  readOnly: boolean;
  parsed: ParsedShare;
  currentPath: string;
  onDisconnect: () => void;
}

function ExplorerReady({
  localId,
  backendId,
  name,
  readOnly,
  parsed,
  currentPath,
  onDisconnect,
}: ReadyProps) {
  const navigate = useNavigate();
  const ensureTab = useExplorerStore((s) => s.ensureTab);
  const newTab = useExplorerStore((s) => s.newTab);
  const closeTab = useExplorerStore((s) => s.closeTab);
  const duplicateTab = useExplorerStore((s) => s.duplicateTab);
  const setActiveTab = useExplorerStore((s) => s.setActiveTab);
  const selectCollection = useExplorerStore((s) => s.selectCollection);
  const replaceWorkspace = useExplorerStore((s) => s.replaceWorkspace);

  useEffect(() => {
    ensureTab(localId);
  }, [ensureTab, localId]);

  const { tabs, activeTabId } = useWorkspace(localId);
  const activeTab = useActiveTab(localId);

  // Browser tab title reflects the data context only — no connection name
  // or app-name suffix; the favicon and contextual title carry the brand.
  useDocumentTitle(
    activeTab?.collection
      ? `${activeTab.db}/${activeTab.collection}`
      : activeTab?.db ?? null,
  );

  // ─── URL → tab sync ───────────────────────────────────────────────────────
  // External URL paste = clean-slate. We wipe every tab in the workspace and
  // seed it with a single fresh tab built from the URL. The prior approaches
  // (find-matching-tab, in-place patch of active) both kept stale state alive
  // and could fight the tab→URL effect into a flicker.
  //
  // Detecting "external paste" vs "our own tab→URL navigate echo":
  //   If the active tab's state already equals the URL's state, this fire is
  //   just the echo of a navigate WE caused — no-op. Otherwise it's external,
  //   and we replace.
  useEffect(() => {
    if (!parsed.db || !parsed.coll) {
      // Bare /explorer/:host — leave the user wherever they were.
      return;
    }
    const ws = useExplorerStore.getState().byConnection[localId];
    const liveActive = ws?.activeTabId
      ? ws.tabs.find((t) => t.id === ws.activeTabId) ?? null
      : null;

    const wantPipeline = parsed.pipeline ?? '[\n  { "$match": {} }\n]';
    const wantFilter = parsed.filter ?? '{}';

    const echoOfOurNav =
      !!liveActive &&
      liveActive.db === parsed.db &&
      liveActive.collection === parsed.coll &&
      liveActive.mode === parsed.mode &&
      liveActive.viewMode === parsed.view &&
      liveActive.filterText === wantFilter &&
      liveActive.skip === parsed.skip &&
      (liveActive.openDocId ?? null) === (parsed.doc ?? null) &&
      (parsed.mode !== 'aggregate' || liveActive.pipelineText === wantPipeline);
    if (echoOfOurNav) return;

    replaceWorkspace(localId, {
      db: parsed.db,
      collection: parsed.coll,
      mode: parsed.mode,
      viewMode: parsed.view,
      filterText: wantFilter,
      pipelineText: wantPipeline,
      skip: parsed.skip,
      openDocId: parsed.doc,
    });
  }, [
    localId,
    parsed.db,
    parsed.coll,
    parsed.mode,
    parsed.view,
    parsed.filter,
    parsed.pipeline,
    parsed.skip,
    parsed.doc,
    replaceWorkspace,
  ]);

  // ─── Tab → URL sync ───────────────────────────────────────────────────────
  // Reflect the active tab into the URL — but ONLY fire when the *tab* is the
  // source of change. External URL changes are handled by the URL→tab effect
  // above; this one must not fight back on them.
  //
  // Why the dep list is just [activeTab, navigate]: when the URL changes
  // externally, both effects run in the same render. The URL→tab effect calls
  // patchTab synchronously, but this effect's closure still holds the
  // pre-patch `activeTab`. If `parsed` were a dep, this effect would fire on
  // the URL change, compare stale tab against fresh parsed, and navigate
  // back — kicking off an infinite flicker. Restricting deps to `activeTab`
  // means we only fire AFTER the patch lands (when the tab ref changes), at
  // which point activeTab matches parsed and the sameAsUrl check no-ops.
  //
  // The `parsed` read inside is still correct — the closure captures the
  // latest render's value, so the diff is accurate; we just don't *trigger* on
  // it.
  useEffect(() => {
    if (!activeTab) return;
    const sameAsUrl =
      parsed.db === (activeTab.db ?? null) &&
      parsed.coll === (activeTab.collection ?? null) &&
      parsed.mode === activeTab.mode &&
      parsed.view === activeTab.viewMode &&
      (parsed.filter ?? '{}') === activeTab.filterText &&
      parsed.skip === activeTab.skip &&
      (parsed.doc ?? null) === (activeTab.openDocId ?? null) &&
      // Pipeline only matters in aggregate mode; in find mode the URL
      // intentionally drops it regardless of what the tab carries.
      (activeTab.mode !== 'aggregate' ||
        (parsed.pipeline ?? activeTab.pipelineText) === activeTab.pipelineText);
    if (sameAsUrl) return;
    const desired = buildExplorerPath({
      host: parsed.host,
      db: activeTab.db ?? undefined,
      coll: activeTab.collection ?? undefined,
      mode: activeTab.mode,
      view: activeTab.viewMode,
      filter: activeTab.filterText,
      pipeline: activeTab.mode === 'aggregate' ? activeTab.pipelineText : undefined,
      skip: activeTab.skip,
      doc: activeTab.openDocId ?? undefined,
    });
    navigate(desired, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, navigate]);

  // Command palette + relation-chip search state.
  const [palette, setPalette] = useState<{
    open: boolean;
    initial?: string;
    autoSearch?: boolean;
  }>({ open: false });
  const openPalette = () => setPalette({ open: true });
  const openPaletteWithSearch = (needle: string) =>
    setPalette({ open: true, initial: needle, autoSearch: true });
  const closePalette = () => setPalette({ open: false });

  useHotkeys([
    { key: 'k', mod: true, handler: () => openPalette(), description: 'Command palette' },
    { key: 't', handler: () => newTab(localId), description: 'New tab' },
    {
      key: 'w',
      handler: () => {
        if (activeTabId) closeTab(localId, activeTabId);
      },
      description: 'Close tab',
    },
    {
      key: 'd',
      handler: () => {
        if (activeTabId) duplicateTab(localId, activeTabId);
      },
      description: 'Duplicate tab',
    },
    ...Array.from({ length: 9 }, (_, i) => ({
      key: String(i + 1),
      handler: () => {
        const target = tabs[i];
        if (target) setActiveTab(localId, target.id);
      },
      description: `Switch to tab ${i + 1}`,
    })),
  ]);

  // Used by Sidebar's collection-click — same as before, just routes through
  // the explorer store; the URL effect picks up the resulting tab change.
  // (Sidebar already calls selectCollection itself; declaration retained for
  // symmetry with future Cmd+K actions that need it.)
  void selectCollection;

  return (
    <div className="flex h-screen flex-col">
      <Topbar
        connectionName={name}
        readOnly={readOnly}
        onDisconnect={onDisconnect}
        onOpenPalette={openPalette}
        sharePath={currentPath}
      />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar localId={localId} backendId={backendId} />
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <TabBar localId={localId} />
          {activeTab ? (
            <CollectionTable
              key={activeTab.id}
              localId={localId}
              backendId={backendId}
              tab={activeTab as TabState}
              readOnly={readOnly}
              onObjectIdSearch={openPaletteWithSearch}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
              No tab open.
            </div>
          )}
        </main>
      </div>

      <CommandPalette
        open={palette.open}
        onClose={closePalette}
        localId={localId}
        backendId={backendId}
        onDisconnect={onDisconnect}
        initialQuery={palette.initial}
        autoSearch={palette.autoSearch}
      />
    </div>
  );
}

function FullScreenMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-3 bg-background">
      {children}
    </div>
  );
}

function Bounce({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  useEffect(() => {
    navigate('/', { replace: true });
  }, [navigate]);
  return null;
}
