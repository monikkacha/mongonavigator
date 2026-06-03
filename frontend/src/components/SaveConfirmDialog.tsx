import { useMemo } from 'react';
import { GitCompare, Minus, PencilLine, Plus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { DiffViewer } from './DiffViewer';
import { diffDocuments, previewValue, type ChangeKind, type FieldChange } from '@/lib/jsondiff';
import { prettyEjson } from '@/lib/ejson';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
  original: Record<string, unknown>;
  modified: Record<string, unknown>;
  busy?: boolean;
}

const KIND_META: Record<ChangeKind, { color: string; bg: string; icon: React.ReactNode; label: string }> = {
  added: {
    color: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-500/10',
    icon: <Plus className="h-3 w-3" />,
    label: 'added',
  },
  removed: {
    color: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-500/10',
    icon: <Minus className="h-3 w-3" />,
    label: 'removed',
  },
  changed: {
    color: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-500/10',
    icon: <PencilLine className="h-3 w-3" />,
    label: 'changed',
  },
};

export function SaveConfirmDialog({
  open,
  onCancel,
  onConfirm,
  original,
  modified,
  busy,
}: Props) {
  const { changes, summary } = useMemo(
    () => diffDocuments(original, modified),
    [original, modified],
  );

  const noChanges = summary.total === 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="max-w-3xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-brand" />
            Confirm update
          </DialogTitle>
          <DialogDescription>
            {noChanges ? (
              'No fields changed — saving would be a no-op.'
            ) : (
              <>
                <SummaryChip count={summary.added} kind="added" />
                <SummaryChip count={summary.removed} kind="removed" />
                <SummaryChip count={summary.changed} kind="changed" />
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {!noChanges && (
          <div className="space-y-2">
            <div className="max-h-[320px] space-y-1.5 overflow-y-auto rounded-md border bg-card p-3">
              {changes.map((c, i) => (
                <ChangeRow key={i} change={c} />
              ))}
            </div>
            <details className="rounded-md border">
              <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Raw JSON diff
              </summary>
              <div className="h-[260px] border-t">
                <DiffViewer original={prettyEjson(original)} modified={prettyEjson(modified)} />
              </div>
            </details>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Back to editing
          </Button>
          <Button onClick={() => void onConfirm()} disabled={busy || noChanges}>
            {busy ? 'Saving…' : 'Confirm update'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SummaryChip({ count, kind }: { count: number; kind: ChangeKind }) {
  if (count === 0) return null;
  const meta = KIND_META[kind];
  return (
    <span
      className={cn(
        'mr-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider',
        meta.bg,
        meta.color,
      )}
    >
      {meta.icon}
      {count} {meta.label}
    </span>
  );
}

function ChangeRow({ change }: { change: FieldChange }) {
  const meta = KIND_META[change.kind];
  return (
    <div className={cn('rounded p-2 text-xs', meta.bg)}>
      <div className="flex items-center gap-1.5">
        <span className={cn('flex items-center gap-1 font-medium', meta.color)}>
          {meta.icon}
          {meta.label}
        </span>
        <span className="font-mono text-foreground">{change.path}</span>
      </div>
      {change.kind === 'changed' && (
        <div className="mt-1 grid grid-cols-1 gap-1 pl-4 font-mono sm:grid-cols-2">
          <ValueBlock prefix="−" tone="removed" value={change.oldValue} />
          <ValueBlock prefix="+" tone="added" value={change.newValue} />
        </div>
      )}
      {change.kind === 'added' && (
        <div className="mt-1 pl-4 font-mono">
          <ValueBlock prefix="+" tone="added" value={change.newValue} />
        </div>
      )}
      {change.kind === 'removed' && (
        <div className="mt-1 pl-4 font-mono">
          <ValueBlock prefix="−" tone="removed" value={change.oldValue} />
        </div>
      )}
    </div>
  );
}

function ValueBlock({
  prefix,
  tone,
  value,
}: {
  prefix: string;
  tone: 'added' | 'removed';
  value: unknown;
}) {
  const meta = KIND_META[tone];
  return (
    <code
      className={cn(
        'block truncate rounded bg-background px-1.5 py-0.5 text-[11px]',
        meta.color,
      )}
      title={previewValue(value)}
    >
      <span className="mr-1 opacity-70">{prefix}</span>
      {previewValue(value)}
    </code>
  );
}
