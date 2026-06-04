import { cn } from '@/lib/utils';

// Shimmering surface block — used wherever we'd otherwise show a plain
// "Loading…". The shimmer is built in CSS, no JS scheduling.
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'animate-shimmer rounded-sm bg-[length:200%_100%]',
        'bg-gradient-to-r from-muted via-muted/40 to-muted',
        className,
      )}
      {...props}
    />
  );
}

// Convenience: a vertical stack of skeleton "rows" of a given count + height.
// Useful for sidebar lists, list-view loading, etc.
export function SkeletonList({
  rows = 6,
  rowClassName,
  className,
}: {
  rows?: number;
  rowClassName?: string;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={cn('h-6 w-full', rowClassName)} />
      ))}
    </div>
  );
}
