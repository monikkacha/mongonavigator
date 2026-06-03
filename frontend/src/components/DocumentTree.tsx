import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { BsonValue } from './BsonValue';
import { cn } from '@/lib/utils';

interface Props {
  document: Record<string, unknown> | null;
  onObjectIdClick?: (hex: string) => void;
  /**
   * Depth threshold for auto-expansion. Nodes at depth < threshold render
   * expanded; deeper nodes start collapsed. Defaults to 2 (drawer-style),
   * card view passes 1 to keep each card scannable. Ignored when
   * `fullyExpanded` is set.
   */
  defaultExpandedDepth?: number;
  /**
   * Override: expand every node regardless of depth or size. The drawer uses
   * this so opening a document shows the whole structure with no extra clicks.
   * Card view stays gated so big top-level arrays don't blow up the feed.
   */
  fullyExpanded?: boolean;
}

const PRIMITIVE = new Set(['string', 'number', 'boolean']);

function isPrimitive(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (PRIMITIVE.has(typeof v)) return true;
  // BSON wrapped types (ObjectId, Date, Decimal128, Long, Binary) render as
  // primitive-style chips via BsonValue.
  return v instanceof Date
    || (typeof v === 'object' && '_bsontype' in (v as object));
}

export function DocumentTree({
  document,
  onObjectIdClick,
  defaultExpandedDepth = 2,
  fullyExpanded,
}: Props) {
  if (!document) {
    return (
      <div className="flex items-center justify-center text-sm text-muted-foreground">
        No document.
      </div>
    );
  }
  // No bounded height here — callers wrap with the height/scroll they need
  // (the drawer wants a full-height scroll area; cards want natural flow).
  // `fullyExpanded` collapses to "threshold = ∞" so every node opens.
  const threshold = fullyExpanded ? Number.POSITIVE_INFINITY : defaultExpandedDepth;
  return (
    <div className="font-mono text-xs">
      <Node
        value={document}
        path=""
        onObjectIdClick={onObjectIdClick}
        depth={0}
        threshold={threshold}
        unbounded={!!fullyExpanded}
      />
    </div>
  );
}

function Node({
  value,
  path,
  onObjectIdClick,
  depth,
  threshold,
  unbounded,
}: {
  value: unknown;
  path: string;
  onObjectIdClick?: (hex: string) => void;
  depth: number;
  threshold: number;
  unbounded: boolean;
}) {
  if (isPrimitive(value)) {
    return <BsonValue value={value} onObjectIdClick={onObjectIdClick} />;
  }
  if (Array.isArray(value)) {
    return (
      <ArrayNode
        value={value}
        path={path}
        depth={depth}
        onObjectIdClick={onObjectIdClick}
        threshold={threshold}
        unbounded={unbounded}
      />
    );
  }
  if (typeof value === 'object' && value !== null) {
    return (
      <ObjectNode
        value={value as Record<string, unknown>}
        path={path}
        depth={depth}
        onObjectIdClick={onObjectIdClick}
        threshold={threshold}
        unbounded={unbounded}
      />
    );
  }
  return <span>{String(value)}</span>;
}

function ObjectNode({
  value,
  path,
  depth,
  onObjectIdClick,
  threshold,
  unbounded,
}: {
  value: Record<string, unknown>;
  path: string;
  depth: number;
  onObjectIdClick?: (hex: string) => void;
  threshold: number;
  unbounded: boolean;
}) {
  const [expanded, setExpanded] = useState(depth < threshold);
  const keys = Object.keys(value);

  return (
    <div className="space-y-0.5">
      <button
        type="button"
        onClick={(e) => {
          // Don't let a tree-node expand click bubble up to a parent that
          // would interpret it as "open the document drawer".
          e.stopPropagation();
          setExpanded((v) => !v);
        }}
        className="inline-flex items-center gap-1 rounded px-0.5 hover:bg-accent/50"
      >
        <ChevronRight
          className={cn(
            'h-3 w-3 text-muted-foreground transition-transform',
            expanded && 'rotate-90',
          )}
        />
        <span className="text-muted-foreground">
          {'{'}
          {!expanded && `${keys.length} keys`}
          {!expanded && '}'}
        </span>
      </button>
      {expanded && (
        <div className="ml-3 border-l border-border/60 pl-3">
          {keys.map((k, i) => (
            <div key={k} className="flex items-start gap-1.5 py-0.5">
              <span className="text-muted-foreground">"{k}":</span>
              <div className="min-w-0 flex-1">
                <Node
                  value={value[k]}
                  path={path ? `${path}.${k}` : k}
                  depth={depth + 1}
                  onObjectIdClick={onObjectIdClick}
                  threshold={threshold}
                  unbounded={unbounded}
                />
                {i < keys.length - 1 && <span className="text-muted-foreground">,</span>}
              </div>
            </div>
          ))}
          <span className="text-muted-foreground">{'}'}</span>
        </div>
      )}
    </div>
  );
}

function ArrayNode({
  value,
  path,
  depth,
  onObjectIdClick,
  threshold,
  unbounded,
}: {
  value: unknown[];
  path: string;
  depth: number;
  onObjectIdClick?: (hex: string) => void;
  threshold: number;
  unbounded: boolean;
}) {
  // Card view caps auto-expand on big arrays so a single doc card can't blow
  // up the feed; the drawer (unbounded) opens everything.
  const [expanded, setExpanded] = useState(
    depth < threshold && (unbounded || value.length <= 20),
  );
  return (
    <div className="space-y-0.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setExpanded((v) => !v);
        }}
        className="inline-flex items-center gap-1 rounded px-0.5 hover:bg-accent/50"
      >
        <ChevronRight
          className={cn(
            'h-3 w-3 text-muted-foreground transition-transform',
            expanded && 'rotate-90',
          )}
        />
        <span className="text-muted-foreground">
          [<span className="tabular-nums">{value.length}</span>]
        </span>
      </button>
      {expanded && (
        <div className="ml-3 border-l border-border/60 pl-3">
          {value.map((item, i) => (
            <div key={i} className="flex items-start gap-1.5 py-0.5">
              <span className="text-muted-foreground tabular-nums">{i}:</span>
              <div className="min-w-0 flex-1">
                <Node
                  value={item}
                  path={`${path}[${i}]`}
                  depth={depth + 1}
                  onObjectIdClick={onObjectIdClick}
                  threshold={threshold}
                  unbounded={unbounded}
                />
                {i < value.length - 1 && <span className="text-muted-foreground">,</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
