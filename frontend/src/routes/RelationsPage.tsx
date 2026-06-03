import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Network, Loader2, RefreshCw, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/EmptyState';
import { RelationGraph } from '@/components/RelationGraph';
import { DensityToggle } from '@/components/DensityToggle';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useSavedConnections } from '@/stores/savedConnections';
import { useActiveConnections } from '@/stores/activeConnections';
import { useExplorerStore } from '@/stores/explorerStore';
import { toast } from '@/stores/toast';
import { api, friendlyError, type GraphEdge, type GraphNode } from '@/lib/api';
import { hostFromUri, buildExplorerPath, encodeDocId } from '@/lib/shareUrl';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { EJSON } from 'bson';
import { cn } from '@/lib/utils';

const DEPTH_OPTIONS = [1, 2, 3] as const;
type Depth = (typeof DEPTH_OPTIONS)[number];

// ─── Helpers to read `from` / `depth` from the URL ────────────────────────
function decodeFrom(enc: string | null): unknown | null {
  if (!enc) return null;
  try {
    // base64url → EJSON string → BSON value
    const pad = enc.length % 4 ? 4 - (enc.length % 4) : 0;
    const padded = (enc + '='.repeat(pad)).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const text = new TextDecoder().decode(bytes);
    return EJSON.parse(text, { relaxed: true });
  } catch {
    return null;
  }
}

export function RelationsPage() {
  const { host: hostParam, db, coll } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const search = new URLSearchParams(location.search);
  const fromParam = search.get('from');
  const docId = useMemo(() => decodeFrom(fromParam), [fromParam]);

  useDocumentTitle(db && coll ? `${db}/${coll} · graph` : 'Graph');

  const host = hostParam ? decodeURIComponent(hostParam) : null;
  const savedConnections = useSavedConnections((s) => s.connections);
  const activeByLocalId = useActiveConnections((s) => s.byLocalId);
  const setActive = useActiveConnections((s) => s.set);
  const newTab = useExplorerStore((s) => s.newTab);

  const matched = useMemo(() => {
    if (!host) return null;
    const candidates = savedConnections
      .filter((c) => hostFromUri(c.uri) === host)
      .sort((a, b) => b.createdAt - a.createdAt);
    return (
      candidates.find((c) => activeByLocalId[c.localId]) ?? candidates[0] ?? null
    );
  }, [host, savedConnections, activeByLocalId]);

  const active = matched ? activeByLocalId[matched.localId] ?? null : null;

  // Reconnect on hard reload — same pattern as ExplorerPage.
  const [connectError, setConnectError] = useState<string | null>(null);
  useEffect(() => {
    if (!matched || active) return;
    let cancelled = false;
    (async () => {
      try {
        const meta = await api.connect({
          name: matched.name,
          uri: matched.uri,
          readOnly: matched.readOnly,
        });
        if (cancelled) return;
        setActive(matched.localId, {
          backendId: meta.id,
          name: matched.name,
          readOnly: matched.readOnly,
        });
        setConnectError(null);
      } catch (err) {
        if (cancelled) return;
        setConnectError(friendlyError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [matched, active, setActive]);

  // No saved connection for this host → bounce to the connect prompt.
  useEffect(() => {
    if (host && !matched) {
      const uri = `mongodb://${host}`;
      const returnTo = location.pathname + location.search;
      navigate(
        `/?connect=${encodeURIComponent(uri)}&returnTo=${encodeURIComponent(returnTo)}`,
        { replace: true },
      );
    }
  }, [host, matched, location.pathname, location.search, navigate]);

  const [depth, setDepth] = useState<Depth>(() => {
    const d = Number(search.get('depth'));
    return DEPTH_OPTIONS.includes(d as Depth) ? (d as Depth) : 1;
  });

  // Push depth changes into the URL so the share link captures them too.
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    if (depth === 1) sp.delete('depth');
    else sp.set('depth', String(depth));
    const q = sp.toString();
    const next = location.pathname + (q ? `?${q}` : '');
    if (next !== location.pathname + location.search) {
      navigate(next, { replace: true });
    }
  }, [depth, location.pathname, location.search, navigate]);

  // ─── Fetch graph ────────────────────────────────────────────────────────
  const [graph, setGraph] = useState<{ nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean } | null>(
    null,
  );
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);

  useEffect(() => {
    if (!active || !db || !coll || !docId) return;
    let cancelled = false;
    setGraphLoading(true);
    setGraphError(null);
    api
      .relations(active.backendId, db, coll, { docId, depth })
      .then((r) => {
        if (!cancelled) setGraph(r);
      })
      .catch((err) => {
        if (!cancelled) setGraphError(friendlyError(err));
      })
      .finally(() => {
        if (!cancelled) setGraphLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, db, coll, docId, depth]);

  // Render guards
  if (!host) return <Bounce navigate={navigate} />;
  if (!matched) return null;
  if (connectError) {
    return (
      <FullScreenMessage>
        <p className="text-sm font-medium">Connection failed</p>
        <p className="max-w-md text-center text-sm text-destructive">{connectError}</p>
        <Button variant="outline" onClick={() => navigate('/')}>Back</Button>
      </FullScreenMessage>
    );
  }
  if (!active) {
    return (
      <FullScreenMessage>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Reconnecting…</p>
      </FullScreenMessage>
    );
  }
  if (!db || !coll || !docId) {
    return (
      <FullScreenMessage>
        <EmptyState
          variant="error"
          icon={<AlertCircle className="h-5 w-5" />}
          title="Missing target"
          description="The graph needs a starting document. Open Relations from a document or collection toolbar."
        />
        <Button variant="outline" onClick={() => navigate(-1)}>Back</Button>
      </FullScreenMessage>
    );
  }

  function openDocInExplorer(node: GraphNode) {
    if (!matched) return;
    // Open the clicked doc in a new tab in the explorer, with the doc drawer
    // open for it.
    const targetDocId = encodeDocId(node.doc._id) ?? undefined;
    newTab(matched.localId, {
      db: node.collection.includes('::') ? node.collection.split('::')[0]! : undefined,
      collection: node.collection,
      openDocId: targetDocId ? EJSON.stringify(node.doc._id, { relaxed: true }) : null,
    });
    // Build the canonical explorer URL for the target doc.
    const url = buildExplorerPath({
      host: host!,
      db: db!, // same db — the inference is constrained to the source's db
      coll: node.collection,
      doc: EJSON.stringify(node.doc._id, { relaxed: true }),
    });
    navigate(url);
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin + location.pathname + location.search);
      toast.success('Share link copied', 'Same investigation, anyone with MongoNavigator.');
    } catch {
      toast.error('Could not copy link');
    }
  }

  return (
    <div className="surface-sunken flex h-screen flex-col">
      <header className="surface flex h-11 items-center justify-between border-b px-3">
        <div className="flex items-center gap-2.5">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
          <span className="text-muted-foreground/60">/</span>
          <span className="flex items-center gap-1.5 text-sm">
            <Network className="h-4 w-4 text-brand" />
            <span className="font-medium">Relations</span>
            <span className="text-muted-foreground/60">·</span>
            <span className="font-mono text-xs text-muted-foreground">{db}/{coll}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
            <span className="px-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              Depth
            </span>
            {DEPTH_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDepth(d)}
                className={cn(
                  'inline-flex items-center justify-center rounded px-2 py-0.5 text-xs font-medium transition-colors',
                  depth === d
                    ? 'bg-card text-foreground shadow-soft'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {d}
              </button>
            ))}
          </div>
          {graph && (
            <span className="rounded border bg-card px-2 py-1 font-mono text-[10px] text-muted-foreground">
              {graph.nodes.length} nodes · {graph.edges.length} edges
              {graph.truncated && ' · capped'}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={copyShareLink}
            title="Copy share link"
            aria-label="Copy share link"
          >
            <Share2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              // Force a refetch by tweaking depth then restoring — the depth
              // dep on the effect makes this clean.
              setGraphLoading(true);
              setGraphError(null);
              api
                .relations(active!.backendId, db!, coll!, { docId, depth })
                .then(setGraph)
                .catch((err) => setGraphError(friendlyError(err)))
                .finally(() => setGraphLoading(false));
            }}
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw className={cn('h-4 w-4', graphLoading && 'animate-spin')} />
          </Button>
          <DensityToggle />
          <ThemeToggle />
        </div>
      </header>

      <main className="relative min-h-0 flex-1">
        {graphLoading && !graph && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-3">
              <Skeleton className="h-32 w-64" />
              <Skeleton className="h-32 w-64" />
              <p className="text-xs text-muted-foreground">Computing references…</p>
            </div>
          </div>
        )}
        {graphError && !graph && (
          <EmptyState
            variant="error"
            icon={<AlertCircle className="h-5 w-5" />}
            title="Could not compute relations"
            description={graphError}
            className="absolute inset-0"
          />
        )}
        {graph && graph.nodes.length === 1 && (
          <EmptyState
            icon={<Network className="h-5 w-5" />}
            title="No references found"
            description="This document has no detected outbound ObjectId fields and no inbound references in other collections at this depth."
            className="absolute inset-0"
          />
        )}
        {graph && graph.nodes.length > 1 && (
          <RelationGraph nodes={graph.nodes} edges={graph.edges} onOpenDoc={openDocInExplorer} />
        )}
      </main>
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
