import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useToastStore, type Toast } from '@/stores/toast';
import { cn } from '@/lib/utils';

export function Toaster() {
  const toasts = useToastStore(useShallow((s) => s.toasts));
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col-reverse gap-2">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  // Per-variant chrome: each gets its own tinted bg (subtle), border, and
  // icon color so they're visually distinct at a glance. Title/desc colors
  // stay on the variant scale rather than reverting to muted-foreground so
  // the toast reads as one cohesive coloured surface.
  const styles: Record<Toast['variant'], { ring: string; icon: React.ReactNode; title: string; desc: string }> = {
    success: {
      ring: 'border-emerald-500/60 bg-emerald-500/10 dark:bg-emerald-500/15',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
      title: 'text-emerald-900 dark:text-emerald-100',
      desc: 'text-emerald-800/80 dark:text-emerald-200/80',
    },
    error: {
      ring: 'border-rose-500/60 bg-rose-500/10 dark:bg-rose-500/15',
      icon: <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
      title: 'text-rose-900 dark:text-rose-100',
      desc: 'text-rose-800/80 dark:text-rose-200/80',
    },
    info: {
      ring: 'border-sky-500/60 bg-sky-500/10 dark:bg-sky-500/15',
      icon: <Info className="h-4 w-4 text-sky-600 dark:text-sky-400" />,
      title: 'text-sky-900 dark:text-sky-100',
      desc: 'text-sky-800/80 dark:text-sky-200/80',
    },
    loading: {
      ring: 'border-border bg-card',
      icon: <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />,
      title: 'text-foreground',
      desc: 'text-muted-foreground',
    },
  };
  const s = styles[toast.variant];
  return (
    <div
      role={toast.variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-md border p-3 shadow-pop animate-slide-in-right backdrop-blur-sm',
        s.ring,
      )}
    >
      <div className="mt-0.5 shrink-0">{s.icon}</div>
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm font-medium', s.title)}>{toast.title}</p>
        {toast.description && (
          <p className={cn('mt-0.5 break-words text-xs', s.desc)}>{toast.description}</p>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        aria-label="Dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
