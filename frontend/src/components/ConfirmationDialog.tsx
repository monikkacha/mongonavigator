import { useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, ShieldAlert } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type Severity = 'warning' | 'danger' | 'critical';

interface Props {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
  /** Severity drives icon, button color, and how loud the dialog reads. */
  severity: Severity;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** If set, the user must type this string to enable the confirm button. */
  typeToConfirm?: string;
  busy?: boolean;
  /** Optional metadata block (e.g. "Documents: 1,245" rows) shown above input. */
  details?: React.ReactNode;
}

const SEVERITY_STYLES: Record<
  Severity,
  { icon: React.ReactNode; iconBg: string; button: string }
> = {
  warning: {
    icon: <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" />,
    iconBg: 'bg-amber-500/15',
    button: 'bg-amber-600 hover:bg-amber-600/90 text-white',
  },
  danger: {
    icon: <AlertOctagon className="h-5 w-5 text-destructive" />,
    iconBg: 'bg-destructive/15',
    button: 'bg-destructive hover:bg-destructive/90 text-destructive-foreground',
  },
  critical: {
    icon: <ShieldAlert className="h-5 w-5 text-destructive" />,
    iconBg: 'bg-destructive/20 ring-2 ring-destructive/40',
    button:
      'bg-destructive hover:bg-destructive/90 text-destructive-foreground ring-1 ring-destructive/60',
  },
};

export function ConfirmationDialog({
  open,
  onCancel,
  onConfirm,
  severity,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  typeToConfirm,
  busy,
  details,
}: Props) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const styles = SEVERITY_STYLES[severity];
  const matches = !typeToConfirm || typed === typeToConfirm;
  const finalConfirmLabel =
    confirmLabel ?? (severity === 'critical' ? 'Delete permanently' : 'Confirm');

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div className={cn('rounded-full p-2', styles.iconBg)}>{styles.icon}</div>
            <div className="space-y-1">
              <DialogTitle>{title}</DialogTitle>
              {description && (
                <DialogDescription className="leading-relaxed">{description}</DialogDescription>
              )}
            </div>
          </div>
        </DialogHeader>

        {details && (
          <div className="rounded-md border bg-muted/40 p-3 text-sm">{details}</div>
        )}

        {typeToConfirm && (
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">
              Type{' '}
              <span className="rounded bg-muted px-1 py-px font-mono text-foreground">
                {typeToConfirm}
              </span>{' '}
              to confirm
            </label>
            <Input
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              spellCheck={false}
              autoComplete="off"
              className="font-mono"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches && !busy) void onConfirm();
              }}
            />
          </div>
        )}

        <DialogFooter className="flex-row sm:justify-end">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            disabled={!matches || busy}
            onClick={() => void onConfirm()}
            className={cn(styles.button)}
          >
            {busy ? 'Working…' : finalConfirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
