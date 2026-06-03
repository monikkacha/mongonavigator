import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { JsonEditor } from './JsonEditor';
import { prettyEjson } from '@/lib/ejson';
import type { ExplainPlan } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  loading: boolean;
  error: string | null;
  plan: ExplainPlan | null;
  onClose: () => void;
}

// Pull the human-relevant fields out of the deep explain output. Mongo's
// winningPlan is recursive; we walk to the first IXSCAN to find the index, or
// flag COLLSCAN if the query scanned the whole collection.
function summarize(plan: ExplainPlan | null) {
  if (!plan) return null;
  const stats = plan.executionStats ?? {};
  const nReturned = (stats.nReturned as number) ?? 0;
  const docsExamined = (stats.totalDocsExamined as number) ?? 0;
  const keysExamined = (stats.totalKeysExamined as number) ?? 0;
  const millis = (stats.executionTimeMillis as number) ?? 0;
  const winning = plan.queryPlanner?.winningPlan;
  const { topStage, indexName, indexes } = walkPlan(winning);

  // "Selectivity" — how much of the examined work made it to the result.
  // 1.0 = perfect (every examined doc was returned). 0.05 = scanned 20×.
  const selectivity = docsExamined > 0 ? nReturned / docsExamined : 1;
  const collScan = topStage === 'COLLSCAN' || (!indexName && docsExamined > 50);

  return {
    nReturned,
    docsExamined,
    keysExamined,
    millis,
    topStage,
    indexName,
    indexes,
    selectivity,
    collScan,
  };
}

function walkPlan(
  node: unknown,
): { topStage: string | null; indexName: string | null; indexes: string[] } {
  let topStage: string | null = null;
  const indexes = new Set<string>();
  function visit(n: unknown) {
    if (!n || typeof n !== 'object') return;
    const obj = n as Record<string, unknown>;
    if (typeof obj.stage === 'string') {
      if (topStage === null) topStage = obj.stage;
      if (obj.stage === 'IXSCAN' && typeof obj.indexName === 'string') {
        indexes.add(obj.indexName);
      }
    }
    if (obj.inputStage) visit(obj.inputStage);
    if (Array.isArray(obj.inputStages)) obj.inputStages.forEach(visit);
  }
  visit(node);
  const list = Array.from(indexes);
  return { topStage, indexName: list[0] ?? null, indexes: list };
}

export function ExplainPanel({ open, loading, error, plan, onClose }: Props) {
  const summary = useMemo(() => summarize(plan), [plan]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex animate-fade-in">
      <div className="flex-1 bg-black/40" onClick={onClose} />
      <aside className="surface-raised flex h-full w-full max-w-2xl flex-col border-l shadow-pop animate-slide-in-right">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-brand" />
            <h2 className="text-sm font-semibold">Explain plan</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {loading && <p className="text-sm text-muted-foreground">Running explain…</p>}
          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}
          {summary && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Returned" value={summary.nReturned.toLocaleString()} />
                <Stat label="Docs examined" value={summary.docsExamined.toLocaleString()} />
                <Stat label="Keys examined" value={summary.keysExamined.toLocaleString()} />
                <Stat label="Time" value={`${summary.millis} ms`} />
              </div>

              <div
                className={cn(
                  'flex items-start gap-2 rounded-md border p-3 text-sm',
                  summary.collScan
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
                )}
              >
                {summary.collScan ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div className="space-y-0.5">
                  <p className="font-medium">
                    {summary.collScan
                      ? 'Collection scan — no index used'
                      : summary.indexName
                        ? `Using index: ${summary.indexName}`
                        : `Top stage: ${summary.topStage ?? 'unknown'}`}
                  </p>
                  {summary.indexes.length > 1 && (
                    <p className="text-xs opacity-80">
                      All indexes touched: {summary.indexes.join(', ')}
                    </p>
                  )}
                  <p className="text-xs opacity-80">
                    Selectivity{' '}
                    {summary.docsExamined === 0
                      ? '—'
                      : `${(summary.selectivity * 100).toFixed(1)}% (${summary.nReturned} of ${summary.docsExamined} examined)`}
                  </p>
                </div>
              </div>

              <details className="rounded-md border">
                <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Raw plan
                </summary>
                <div className="h-[360px] border-t">
                  <JsonEditor value={prettyEjson(plan)} readOnly />
                </div>
              </details>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-card p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
