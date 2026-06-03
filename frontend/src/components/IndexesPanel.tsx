import { useEffect, useState } from 'react';
import { Key, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api, type IndexInfo } from '@/lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  backendId: string;
  db: string;
  collection: string;
}

export function IndexesPanel({ open, onClose, backendId, db, collection }: Props) {
  const [indexes, setIndexes] = useState<IndexInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .listIndexes(backendId, db, collection)
      .then((r) => {
        if (!cancelled) setIndexes(r);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, backendId, db, collection]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex animate-fade-in">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="surface-raised flex h-full w-full max-w-xl flex-col border-l shadow-pop animate-slide-in-right">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <Key className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold">Indexes</h2>
            <span className="text-xs text-muted-foreground">{db}/{collection}</span>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4">
          {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {indexes && indexes.length === 0 && (
            <p className="text-sm text-muted-foreground">No indexes.</p>
          )}
          {indexes && indexes.map((ix) => {
            const unused = ix.ops === 0 && ix.name !== '_id_';
            return (
              <div key={ix.name} className="mb-2 rounded-md border bg-card p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm">{ix.name}</span>
                  <div className="flex items-center gap-1">
                    {ix.unique && (
                      <span className="inline-flex items-center gap-1 rounded bg-secondary px-1.5 py-px text-[10px] font-medium uppercase tracking-wider">
                        <ShieldCheck className="h-3 w-3" /> unique
                      </span>
                    )}
                    {unused && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Unused
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-1 font-mono text-xs text-muted-foreground">
                  {Object.entries(ix.key).map(([k, dir]) => `${k}: ${dir}`).join(', ')}
                </div>
                {ix.ops !== null && (
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {ix.ops.toLocaleString()} ops since {fmtDate(ix.since)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}

function fmtDate(d: Date | null): string {
  if (!d) return 'unknown';
  return new Date(d).toISOString().slice(0, 10);
}
