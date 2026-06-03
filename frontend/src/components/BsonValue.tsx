import { ObjectId, Decimal128, Long, Binary } from 'bson';
import { cn } from '@/lib/utils';

interface Props {
  value: unknown;
  className?: string;
  /** When provided, ObjectIds render as a clickable chip that calls this back. */
  onObjectIdClick?: (hex: string) => void;
}

// Compact, inline-friendly renderer for BSON values in dense surfaces (table
// cells). Shows a short type tag where helpful and formats values to fit a row.
export function BsonValue({ value, className, onObjectIdClick }: Props) {
  if (value === null) {
    return <span className={cn('text-muted-foreground italic', className)}>null</span>;
  }
  if (value === undefined) {
    return <span className={cn('text-muted-foreground/70', className)} />;
  }

  if (typeof value === 'string') {
    return <span className={className}>{value}</span>;
  }
  if (typeof value === 'number') {
    return <span className={cn('tabular-nums', className)}>{String(value)}</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider',
          value
            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
          className,
        )}
      >
        {value ? 'true' : 'false'}
      </span>
    );
  }

  if (value instanceof Date) {
    const iso = value.toISOString();
    return (
      <span
        className={cn('inline-flex items-baseline gap-1.5 tabular-nums', className)}
        title={iso}
      >
        <TypeTag>DATE</TypeTag>
        <span>{formatRelative(value)}</span>
      </span>
    );
  }

  if (value instanceof ObjectId) {
    const hex = value.toHexString();
    if (onObjectIdClick) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onObjectIdClick(hex);
          }}
          className={cn(
            'inline-flex items-baseline gap-1.5 rounded px-1 -mx-1 transition-colors hover:bg-brand/10 hover:text-brand',
            className,
          )}
          title={`${hex} — click to find references`}
        >
          <TypeTag>OID</TypeTag>
          <span className="tabular-nums">{shortHex(hex)}</span>
        </button>
      );
    }
    return (
      <span
        className={cn('inline-flex items-baseline gap-1.5', className)}
        title={hex}
      >
        <TypeTag>OID</TypeTag>
        <span className="tabular-nums">{shortHex(hex)}</span>
      </span>
    );
  }

  if (value instanceof Decimal128) {
    const str = value.toString();
    return (
      <span className={cn('inline-flex items-baseline gap-1.5', className)} title={`Decimal128: ${str}`}>
        <TypeTag>DEC</TypeTag>
        <span className="tabular-nums">{str}</span>
      </span>
    );
  }

  if (value instanceof Long) {
    const str = value.toString();
    return (
      <span className={cn('inline-flex items-baseline gap-1.5', className)} title={`Long: ${str}`}>
        <TypeTag>LONG</TypeTag>
        <span className="tabular-nums">{str}</span>
      </span>
    );
  }

  if (value instanceof Binary) {
    return (
      <span className={cn('inline-flex items-baseline gap-1.5', className)} title="Binary">
        <TypeTag>BIN</TypeTag>
        <span className="text-muted-foreground">{value.length()} bytes</span>
      </span>
    );
  }

  if (Array.isArray(value)) {
    return (
      <span className={cn('inline-flex items-baseline gap-1.5', className)}>
        <TypeTag>ARR</TypeTag>
        <span className="text-muted-foreground">[{value.length}]</span>
      </span>
    );
  }

  if (typeof value === 'object') {
    const keys = Object.keys(value as object);
    return (
      <span className={cn('inline-flex items-baseline gap-1.5', className)}>
        <TypeTag>OBJ</TypeTag>
        <span className="text-muted-foreground">{`{${keys.length}}`}</span>
      </span>
    );
  }

  return <span className={className}>{String(value)}</span>;
}

function TypeTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded bg-muted px-1 py-px text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </span>
  );
}

function shortHex(hex: string): string {
  if (hex.length <= 10) return hex;
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`;
}

const RELATIVE_THRESHOLDS: [number, string][] = [
  [60_000, 'just now'],
  [3_600_000, 'm ago'],
  [86_400_000, 'h ago'],
  [2_592_000_000, 'd ago'],
];

function formatRelative(date: Date): string {
  const diff = Date.now() - date.getTime();
  const abs = Math.abs(diff);
  if (abs < RELATIVE_THRESHOLDS[0][0]) return RELATIVE_THRESHOLDS[0][1];
  if (abs < RELATIVE_THRESHOLDS[1][0]) {
    return `${Math.round(abs / 60_000)}${RELATIVE_THRESHOLDS[1][1]}`;
  }
  if (abs < RELATIVE_THRESHOLDS[2][0]) {
    return `${Math.round(abs / 3_600_000)}${RELATIVE_THRESHOLDS[2][1]}`;
  }
  if (abs < RELATIVE_THRESHOLDS[3][0]) {
    return `${Math.round(abs / 86_400_000)}${RELATIVE_THRESHOLDS[3][1]}`;
  }
  // Older than a month → render the date itself.
  return date.toISOString().slice(0, 10);
}
