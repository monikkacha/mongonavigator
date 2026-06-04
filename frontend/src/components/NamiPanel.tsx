import { useEffect } from 'react';
import { Anchor, Map as MapIcon, X } from 'lucide-react';
import { useEasterEgg } from '@/stores/easterEgg';
import { cn } from '@/lib/utils';

// Compact navigator-themed slide-in. Lives at the app root so it can fire
// from any route. Auto-dismisses after 15s; the user can dismiss earlier.
// Bottom-right so it stacks with toasts but doesn't compete for the same
// vertical real estate (panel is wider, sits above any active toast).
export function NamiPanel() {
  const panel = useEasterEgg((s) => s.currentPanel);
  const dismiss = useEasterEgg((s) => s.dismissPanel);
  const sightings = useEasterEgg((s) => s.namiSightings);
  const charts = useEasterEgg((s) => s.secretCharts);

  useEffect(() => {
    if (!panel) return;
    const t = setTimeout(dismiss, 15_000);
    return () => clearTimeout(t);
  }, [panel, dismiss]);

  if (!panel) return null;
  const isSecret = panel.type === 'secret';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'pointer-events-auto fixed bottom-20 right-4 z-[110] w-80 overflow-hidden rounded-lg border shadow-pop animate-slide-in-right backdrop-blur',
        isSecret
          ? 'border-amber-500/60 bg-gradient-to-br from-amber-100/95 via-orange-100/95 to-amber-50/95 dark:from-amber-950/95 dark:via-orange-950/95 dark:to-amber-900/80'
          : 'border-orange-500/60 bg-orange-100/95 dark:bg-orange-950/90',
      )}
    >
      <div className="flex items-start gap-3 p-4">
        <div
          className={cn(
            'grid h-10 w-10 shrink-0 place-items-center rounded-full ring-1',
            isSecret
              ? 'bg-amber-500/25 text-amber-700 ring-amber-500/50 dark:text-amber-300'
              : 'bg-orange-500/20 text-orange-700 ring-orange-500/40 dark:text-orange-300',
          )}
        >
          {isSecret ? <MapIcon className="h-5 w-5" /> : <Anchor className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              'text-[11px] font-semibold uppercase tracking-wider',
              isSecret
                ? 'text-amber-800 dark:text-amber-300'
                : 'text-orange-800 dark:text-orange-300',
            )}
          >
            {isSecret ? "🏴‍☠ Secret Chart" : '⚓ Navigator Report'}
          </p>
          <p
            className={cn(
              'mt-1.5 text-sm font-medium leading-snug',
              isSecret
                ? 'text-amber-950 dark:text-amber-100'
                : 'text-orange-950 dark:text-orange-100',
            )}
          >
            {isSecret
              ? 'You discovered a hidden route.'
              : 'Nami has checked your route.'}
          </p>
          <p
            className={cn(
              'mt-2 text-xs italic leading-relaxed',
              isSecret
                ? 'text-amber-900/80 dark:text-amber-200/80'
                : 'text-orange-900/80 dark:text-orange-200/80',
            )}
          >
            “{panel.message}”
          </p>
          <div
            className={cn(
              'mt-3 flex items-center justify-between gap-2 border-t pt-2 font-mono text-[10px]',
              isSecret
                ? 'border-amber-500/30 text-amber-800/80 dark:text-amber-300/80'
                : 'border-orange-500/30 text-orange-800/80 dark:text-orange-300/80',
            )}
          >
            <span>
              {isSecret ? `Chart #${charts}` : `Sighting #${sightings}`}
            </span>
            <button
              type="button"
              onClick={dismiss}
              className="font-sans hover:underline"
            >
              Continue exploring →
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className={cn(
            'shrink-0 rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10',
            isSecret
              ? 'text-amber-800/70 dark:text-amber-300/70'
              : 'text-orange-800/70 dark:text-orange-300/70',
          )}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
