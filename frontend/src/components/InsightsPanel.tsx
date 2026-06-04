import { useEffect, useState } from 'react';
import { BarChart3, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BsonValue } from './BsonValue';
import { api, type CollectionInsights } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  backendId: string;
  db: string;
  collection: string;
  /** Tap a (field, value) row to add `{field: value}` to the active filter. */
  onPickValue?: (field: string, value: unknown) => void;
}

const SAMPLE_SIZE = 1000;

export function InsightsPanel({ open, onClose, backendId, db, collection, onPickValue }: Props) {
  const [data, setData] = useState<CollectionInsights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const r = await api.insights(backendId, db, collection, { sampleSize: SAMPLE_SIZE });
        if (!cancelled) setData(r);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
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
            <BarChart3 className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold">Collection insights</h2>
            <span className="text-xs text-muted-foreground">
              {db}/{collection}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                setData(null);
                setLoading(true);
                api
                  .insights(backendId, db, collection, { sampleSize: SAMPLE_SIZE })
                  .then(setData)
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
                  .finally(() => setLoading(false));
              }}
              title="Re-sample"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-4">
          {loading && !data && (
            <p className="text-sm text-muted-foreground">Sampling {SAMPLE_SIZE} documents…</p>
          )}
          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {data && (
            <>
              <p className="mb-4 text-xs text-muted-foreground">
                Sampled {data.sampleSize.toLocaleString()} of {data.totalEstimated.toLocaleString()}{' '}
                documents. Field frequencies reflect this sample.
              </p>
              <div className="space-y-3">
                {data.fields.map((f) => (
                  <FieldRow
                    key={f.field}
                    sampleSize={data.sampleSize}
                    field={f}
                    onPickValue={onPickValue}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function FieldRow({
  field,
  sampleSize,
  onPickValue,
}: {
  field: import('@/lib/api').FieldStats;
  sampleSize: number;
  onPickValue?: (field: string, value: unknown) => void;
}) {
  const presencePct = sampleSize > 0 ? (field.presence / sampleSize) * 100 : 0;
  const nullPct = field.presence > 0 ? (field.nullCount / field.presence) * 100 : 0;
  const typeEntries = Object.entries(field.types).sort((a, b) => b[1] - a[1]);
  const mixed = typeEntries.filter(([t]) => t !== 'null').length > 1;

  return (
    <div className="rounded-md border bg-card p-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm">{field.field}</span>
          {mixed && (
            <span className="rounded bg-amber-500/15 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Mixed types
            </span>
          )}
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">
          {presencePct.toFixed(1)}% present
        </span>
      </div>
      <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="bg-brand"
          style={{ width: `${presencePct}%` }}
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
        {typeEntries.map(([t, count]) => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-muted-foreground"
          >
            {t} <span className="tabular-nums">{count}</span>
          </span>
        ))}
        {nullPct > 0 && (
          <span className="ml-auto text-muted-foreground">
            {nullPct.toFixed(0)}% null
          </span>
        )}
      </div>
      {field.topValues.length > 0 && (
        <div className="mt-3 space-y-1 border-t pt-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Top values · {field.distinctCount} distinct
          </p>
          {field.topValues.map((tv, i) => {
            const sharePct = field.presence > 0 ? (tv.count / field.presence) * 100 : 0;
            return (
              <button
                key={i}
                type="button"
                onClick={() => onPickValue?.(field.field, tv.value)}
                className="group flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs transition-colors hover:bg-accent"
              >
                <span className="flex-1 truncate font-mono">
                  <BsonValue value={tv.value} />
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {tv.count} · {sharePct.toFixed(0)}%
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
