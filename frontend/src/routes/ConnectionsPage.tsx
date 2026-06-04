import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Cloud,
  Database,
  Globe,
  HardDrive,
  HelpCircle,
  Compass,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConfirmationDialog } from '@/components/ConfirmationDialog';
import { NewConnectionForm } from '@/components/NewConnectionForm';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useSavedConnections, type SavedConnection } from '@/stores/savedConnections';
import { useActiveConnections } from '@/stores/activeConnections';
import { api, ApiError } from '@/lib/api';
import { hostFromUri } from '@/lib/shareUrl';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useEasterEgg } from '@/stores/easterEgg';
import { cn } from '@/lib/utils';

export function ConnectionsPage() {
  useDocumentTitle('Connections');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const clickLogo = useEasterEgg((s) => s.clickLogo);
  const goldenCompass = useEasterEgg((s) => s.goldenCompassActive);
  const connections = useSavedConnections((s) => s.connections);
  const removeSaved = useSavedConnections((s) => s.remove);
  const setActive = useActiveConnections((s) => s.set);

  const [formState, setFormState] = useState<
    | { kind: 'closed' }
    | { kind: 'new'; prefillUri?: string }
    | { kind: 'edit'; conn: SavedConnection }
  >({ kind: 'closed' });

  const [pendingDelete, setPendingDelete] = useState<SavedConnection | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pending "return to this share-URL after the user has connected".
  const returnTo = searchParams.get('returnTo');

  // Share-link landing: ?connect=<uri>&returnTo=<path>
  //  • If the user already has a saved connection for that host, jump
  //    straight to returnTo — no dialog needed.
  //  • Otherwise open the New Connection dialog with the URI prefilled.
  useEffect(() => {
    const incomingUri = searchParams.get('connect');
    if (!incomingUri) return;

    const host = hostFromUri(incomingUri);
    const match = host ? connections.find((c) => hostFromUri(c.uri) === host) : null;
    if (match && returnTo) {
      // Strip query params and route there; the explorer will reconnect.
      setSearchParams({}, { replace: true });
      void open(match, returnTo);
      return;
    }
    if (formState.kind === 'closed') {
      setFormState({ kind: 'new', prefillUri: incomingUri });
    }
    // intentionally narrow deps — connections is mutable but we only want to
    // react once per share-link arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Most-recent first feels right for a connections-list page.
  const ordered = useMemo(
    () => [...connections].sort((a, b) => b.createdAt - a.createdAt),
    [connections],
  );

  /**
   * Open a saved connection. If `gotoPath` is provided (e.g. the `returnTo`
   * from a share link), navigate there instead of the bare host-landing.
   */
  async function open(saved: SavedConnection, gotoPath?: string) {
    setError(null);
    setConnecting(saved.localId);
    try {
      const meta = await api.connect({
        name: saved.name,
        uri: saved.uri,
        readOnly: saved.readOnly,
      });
      setActive(saved.localId, {
        backendId: meta.id,
        name: saved.name,
        readOnly: saved.readOnly,
      });
      const host = hostFromUri(saved.uri);
      const fallback = host ? `/explorer/${encodeURIComponent(host)}` : '/';
      navigate(gotoPath ?? fallback);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : err instanceof Error ? err.message : String(err);
      setError(`Failed to connect to "${saved.name}": ${msg}`);
    } finally {
      setConnecting(null);
    }
  }

  return (
    <div className="surface-sunken min-h-screen">
      <header className="surface sticky top-0 z-30 border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <button
            type="button"
            onClick={clickLogo}
            aria-label="MongoNavigator"
            className="flex items-center gap-2 rounded transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Compass
              className={cn(
                'h-5 w-5 transition-colors',
                goldenCompass
                  ? 'text-amber-400 drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]'
                  : 'text-brand',
              )}
            />
            <h1 className="text-lg font-semibold tracking-tight">MongoNavigator</h1>
          </button>
          <div className="flex items-center gap-1">
            <Link
              to="/help"
              className="inline-flex h-9 items-center gap-1.5 rounded px-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="Help"
            >
              <HelpCircle className="h-4 w-4" />
              <span className="hidden sm:inline">Help</span>
            </Link>
            <ThemeToggle />
            <div className="mx-1 h-5 w-px bg-border" />
            <Button onClick={() => setFormState({ kind: 'new' })}>
              <Plus className="h-4 w-4" /> New connection
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-12">
        {/* Hero — title + a tiny stat strip so the page doesn't read empty when
            the user only has a single saved entry. */}
        <div className="mb-10 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Connections</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Saved locally in your browser. Click a card to connect.
            </p>
          </div>
          {ordered.length > 0 && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="rounded border bg-card px-2 py-1 font-mono">
                {ordered.length} saved
              </span>
              <span className="rounded border bg-card px-2 py-1 font-mono">
                {ordered.filter((c) => c.readOnly).length} read-only
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="mb-6 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {ordered.length === 0 ? (
          <EmptyConnections onAdd={() => setFormState({ kind: 'new' })} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ordered.map((c) => (
              <ConnectionCard
                key={c.localId}
                conn={c}
                connecting={connecting === c.localId}
                onOpen={() => open(c)}
                onEdit={() => setFormState({ kind: 'edit', conn: c })}
                onRemove={() => setPendingDelete(c)}
              />
            ))}
          </div>
        )}
      </main>

      <Dialog
        open={formState.kind !== 'closed'}
        onOpenChange={(o) => !o && setFormState({ kind: 'closed' })}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {formState.kind === 'edit' ? 'Edit connection' : 'New connection'}
            </DialogTitle>
            <DialogDescription>
              {formState.kind === 'edit'
                ? 'Update saved details. The currently-live backend session keeps the original URI until you disconnect.'
                : 'Saved locally in your browser.'}
            </DialogDescription>
          </DialogHeader>
          <NewConnectionForm
            editing={formState.kind === 'edit' ? formState.conn : undefined}
            prefillUri={formState.kind === 'new' ? formState.prefillUri : undefined}
            onSaved={(saved) => {
              if (formState.kind === 'new') {
                setFormState({ kind: 'closed' });
                // Share-link landing: jump back to the requested page.
                const goto = returnTo ?? undefined;
                if (returnTo) setSearchParams({}, { replace: true });
                void open(saved, goto);
              } else {
                // Edit path — just close, no auto-connect.
                setFormState({ kind: 'closed' });
              }
            }}
            onCancel={() => {
              setFormState({ kind: 'closed' });
              // If the user cancels a share-link landing, drop the query
              // params so refreshing doesn't keep nagging them.
              if (searchParams.get('connect')) setSearchParams({}, { replace: true });
            }}
          />
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={!!pendingDelete}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) removeSaved(pendingDelete.localId);
          setPendingDelete(null);
        }}
        severity="warning"
        title="Remove saved connection?"
        description={
          pendingDelete && (
            <>
              <strong className="text-foreground">{pendingDelete.name}</strong> will be removed
              from your saved list. The Mongo deployment itself isn't affected.
            </>
          )
        }
        confirmLabel="Remove"
      />
    </div>
  );
}

interface ConnectionCardProps {
  conn: SavedConnection;
  connecting: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

function ConnectionCard({ conn, connecting, onOpen, onEdit, onRemove }: ConnectionCardProps) {
  const kind = classifyUri(conn.uri);
  return (
    <div className="group relative flex flex-col overflow-hidden rounded-lg border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-elev">
      {/* Brand-accent edge on hover for a subtle premium feel. */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/60 to-transparent opacity-0 transition-opacity group-hover:opacity-100"
        aria-hidden
      />
      <div className="flex items-start gap-3 p-5">
        <div
          className={cn(
            'shrink-0 rounded-lg border p-2.5',
            'bg-brand-subtle text-brand',
          )}
          title={kind.label}
        >
          <kind.Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-base font-medium">{conn.name}</h3>
            {conn.readOnly && (
              <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-warning">
                <Lock className="h-2.5 w-2.5" /> RO
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
            {maskUri(conn.uri)}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.08em] text-muted-foreground/80">
            {kind.label}
          </p>
        </div>
        {/* Hover actions — kept icon-only so the card stays calm at rest. */}
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={onEdit}
            title="Edit connection"
            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            title="Remove saved connection"
            className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div className="border-t bg-surface-sunken/40 px-5 py-3">
        <Button className="w-full" onClick={onOpen} disabled={connecting}>
          {connecting ? 'Connecting…' : 'Connect'}
        </Button>
      </div>
    </div>
  );
}

function EmptyConnections({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="surface-grad relative flex flex-col items-center justify-center overflow-hidden rounded-xl border p-16 text-center shadow-soft">
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-50"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 0%, hsl(var(--brand) / 0.18), transparent 60%)',
        }}
        aria-hidden
      />
      <div className="mb-4 rounded-full border bg-card p-3 shadow-soft">
        <Database className="h-6 w-6 text-brand" />
      </div>
      <h3 className="text-lg font-medium">Add your first connection</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Point MongoNavigator at any MongoDB URI — local, Atlas, or a self-hosted cluster.
        Connections live only in this browser.
      </p>
      <Button onClick={onAdd} className="mt-6">
        <Plus className="h-4 w-4" /> New connection
      </Button>
    </div>
  );
}

interface UriKind {
  label: string;
  Icon: typeof Database;
}

function classifyUri(uri: string): UriKind {
  if (uri.startsWith('mongodb+srv://')) return { label: 'Atlas / SRV', Icon: Cloud };
  if (/(localhost|127\.0\.0\.1|::1)/.test(uri)) return { label: 'Local', Icon: HardDrive };
  return { label: 'Remote', Icon: Globe };
}

function maskUri(uri: string): string {
  return uri.replace(/(\/\/[^:]+:)([^@]+)(@)/, '$1•••$3');
}
