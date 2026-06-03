import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Radio, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BsonValue } from './BsonValue';
import { prettyEjson, parseEjsonResponse } from '@/lib/ejson';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  backendId: string;
  db: string;
  collection: string;
}

interface ChangeEvent {
  id: string;
  at: number;
  operation: string;
  documentKey?: unknown;
  fullDocument?: Record<string, unknown>;
  raw: unknown;
}

const MAX_EVENTS = 200;

export function WatchPanel({ open, onClose, backendId, db, collection }: Props) {
  const [paused, setPaused] = useState(false);
  const [events, setEvents] = useState<ChangeEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setEvents([]);
    // SSE via the Vite proxy. We rely on the active connection middleware on
    // the backend's URL — see ExplorerPage for how the backendId is resolved.
    // Because EventSource can't set custom headers, this needs to be a plain
    // GET we can route directly. The URL is built by the parent in the wired
    // version below; for now we accept the URL as a prop.
    const url = `/api/connections/${encodeURIComponent(backendId)}/databases/${encodeURIComponent(db)}/collections/${encodeURIComponent(collection)}/watch`;
    const src = new EventSource(url);
    sourceRef.current = src;

    src.onopen = () => setConnected(true);
    src.onmessage = (msg) => {
      if (pausedRef.current) return;
      try {
        const data = parseEjsonResponse(msg.data) as Record<string, unknown>;
        setEvents((prev) => {
          const evt: ChangeEvent = {
            id: crypto.randomUUID(),
            at: Date.now(),
            operation: String(data.operationType ?? 'change'),
            documentKey: (data as { documentKey?: unknown }).documentKey,
            fullDocument: (data as { fullDocument?: Record<string, unknown> }).fullDocument,
            raw: data,
          };
          const next = [evt, ...prev];
          if (next.length > MAX_EVENTS) next.length = MAX_EVENTS;
          return next;
        });
      } catch {
        // ignore malformed
      }
    };
    src.addEventListener('error', (e) => {
      const data = (e as MessageEvent).data;
      if (data) {
        try {
          const j = JSON.parse(data);
          setError(j.message ?? 'Watch error');
        } catch {
          setError('Watch error');
        }
      } else if (src.readyState === EventSource.CLOSED) {
        setConnected(false);
      }
    });
    src.onerror = () => {
      if (src.readyState === EventSource.CLOSED) setConnected(false);
    };

    return () => {
      src.close();
      sourceRef.current = null;
      setConnected(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, backendId, db, collection]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex animate-fade-in">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="surface-raised flex h-full w-full max-w-2xl flex-col border-l shadow-pop animate-slide-in-right">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <Radio className={cn('h-4 w-4', connected ? 'text-emerald-500' : 'text-muted-foreground')} />
            <h2 className="text-sm font-semibold">Watch · {db}/{collection}</h2>
            {connected && !error && (
              <span className="rounded-full bg-emerald-500/15 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                live
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => setPaused((p) => !p)} title={paused ? 'Resume' : 'Pause'}>
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setEvents([])} title="Clear">
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {error && (
          <div className="border-b bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
            <p className="mt-1 text-xs opacity-80">
              Change streams require a replica set. See docs/development.md for how to enable one.
            </p>
          </div>
        )}

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3">
          {events.length === 0 && !error && (
            <p className="p-4 text-sm text-muted-foreground">
              {connected ? 'Waiting for changes…' : 'Connecting…'}
            </p>
          )}
          {events.map((e) => (
            <details key={e.id} className="mb-1 rounded-md border bg-card text-xs">
              <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2">
                <OpBadge op={e.operation} />
                <span className="font-mono text-muted-foreground">
                  {new Date(e.at).toLocaleTimeString()}
                </span>
                {(() => {
                  const dk = e.documentKey;
                  if (!dk || typeof dk !== 'object' || !('_id' in dk)) return null;
                  return (
                    <span className="ml-auto font-mono">
                      <BsonValue value={(dk as { _id: unknown })._id} />
                    </span>
                  );
                })()}
              </summary>
              <pre className="border-t px-3 py-2 font-mono text-[11px] leading-snug">
                {prettyEjson(e.raw)}
              </pre>
            </details>
          ))}
        </div>
      </aside>
    </div>
  );
}

function OpBadge({ op }: { op: string }) {
  const color =
    op === 'insert'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : op === 'delete'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
        : op === 'update' || op === 'replace'
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'bg-muted text-muted-foreground';
  return (
    <span className={cn('inline-flex items-center rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider', color)}>
      {op}
    </span>
  );
}
