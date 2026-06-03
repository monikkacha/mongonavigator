import { cn } from '@/lib/utils';

interface Props {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  variant?: 'default' | 'error';
  className?: string;
  /** Compact variant for small panels (sidebar, side drawers). */
  dense?: boolean;
}

// Single shared empty / error state. Replaces ad-hoc "No data" paragraphs so
// every blank surface reads as deliberate.
export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = 'default',
  className,
  dense,
}: Props) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        dense ? 'gap-2 p-6' : 'gap-3 p-10',
        className,
      )}
    >
      {icon && (
        <div
          className={cn(
            'rounded-full border p-3 shadow-soft',
            variant === 'error'
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : 'bg-card text-muted-foreground',
          )}
        >
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <p
          className={cn(
            'font-medium',
            dense ? 'text-sm' : 'text-base',
            variant === 'error' ? 'text-destructive' : 'text-foreground',
          )}
        >
          {title}
        </p>
        {description && (
          <p
            className={cn(
              'max-w-sm text-muted-foreground',
              dense ? 'text-xs' : 'text-sm',
            )}
          >
            {description}
          </p>
        )}
      </div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
