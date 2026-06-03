import { Columns3, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface Props {
  /** Every field name we've ever observed in the current document set. */
  allFields: string[];
  /** Fields actually rendered. */
  visible: string[];
  /** Called with `null` to revert to auto-pick mode. */
  onChange: (columns: string[] | null) => void;
  isCustom: boolean;
}

export function ColumnPicker({ allFields, visible, onChange, isCustom }: Props) {
  const visibleSet = new Set(visible);

  function toggle(field: string) {
    if (field === '_id') return; // _id is always visible
    const next = new Set(visible);
    if (next.has(field)) {
      next.delete(field);
    } else {
      next.add(field);
    }
    // Preserve original ordering of allFields rather than mutating order.
    onChange(allFields.filter((f) => next.has(f)));
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant={isCustom ? 'secondary' : 'ghost'}
          size="sm"
          title="Columns"
        >
          <Columns3 className="h-3.5 w-3.5" /> Columns
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Columns</span>
          {isCustom && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onChange(null);
              }}
              className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
              title="Revert to auto-pick"
            >
              <RotateCcw className="h-3 w-3" /> Auto
            </button>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="scrollbar-thin max-h-[320px] overflow-y-auto p-1">
          {allFields.map((f) => {
            const checked = visibleSet.has(f);
            const locked = f === '_id';
            return (
              <button
                key={f}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  toggle(f);
                }}
                disabled={locked}
                className={cn(
                  'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors',
                  locked
                    ? 'cursor-not-allowed opacity-60'
                    : 'hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border',
                    checked
                      ? 'border-brand bg-brand text-brand-foreground'
                      : 'border-input',
                  )}
                >
                  {checked && <span className="text-[10px] leading-none">✓</span>}
                </span>
                <span className="truncate font-mono text-xs">{f}</span>
                {locked && (
                  <span className="ml-auto text-[9px] uppercase tracking-wider text-muted-foreground">
                    locked
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
