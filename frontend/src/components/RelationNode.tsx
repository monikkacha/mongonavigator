import { Handle, Position, type NodeProps } from '@xyflow/react';
import { BsonValue } from './BsonValue';
import { cn } from '@/lib/utils';

// Fields we treat as "human-readable identifying labels" on a node. First
// string-typed match wins; falls back to the first string field if nothing
// canonical is present.
const IDENTIFYING = ['name', 'email', 'title', 'slug', 'username', 'label', 'sku'];

function pickIdentifier(doc: Record<string, unknown>): { key: string; value: string } | null {
  for (const k of IDENTIFYING) {
    if (k in doc && typeof doc[k] === 'string') return { key: k, value: doc[k] as string };
  }
  for (const [k, v] of Object.entries(doc)) {
    if (k !== '_id' && typeof v === 'string') return { key: k, value: v };
  }
  return null;
}

/**
 * React Flow's `Node['data']` is typed as `Record<string, unknown>`, so our
 * custom node payload has to be index-signature compatible. We extend that
 * record with the fields we actually care about.
 */
export interface RelationNodeData extends Record<string, unknown> {
  collection: string;
  doc: Record<string, unknown>;
  isRoot?: boolean;
  /** Total in+out edges touching this node — informs the count chip. */
  edgeCount: number;
  onOpenDoc: () => void;
}

// Custom React Flow node: collection badge, _id, an identifying field if we
// can guess one, and an edge-count chip. The root is brand-ringed so it stays
// visually pinned as the user drags around.
export function RelationNode({ data }: NodeProps) {
  const d = data as unknown as RelationNodeData;
  const ident = pickIdentifier(d.doc);
  return (
    <div
      className={cn(
        'group min-w-[200px] max-w-[260px] rounded-md border bg-card p-3 shadow-soft transition-colors hover:border-brand/60',
        d.isRoot && 'border-brand ring-2 ring-brand/40 shadow-elev',
      )}
    >
      {/* Two handles per side so edges can enter or leave on either axis;
          React Flow routes through the closest one automatically. */}
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !bg-brand/70 !border-0" />
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !bg-brand/70 !border-0" />

      <div className="flex items-center justify-between gap-2">
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
          {d.collection}
        </span>
        {d.edgeCount > 0 && (
          <span
            className="rounded-full bg-brand/15 px-1.5 py-px text-[10px] font-medium text-brand"
            title={`${d.edgeCount} relation${d.edgeCount === 1 ? '' : 's'}`}
          >
            {d.edgeCount}
          </span>
        )}
      </div>
      <div className="mt-1.5 truncate font-mono text-xs">
        <BsonValue value={d.doc._id} />
      </div>
      {ident && (
        <div className="mt-1 truncate text-xs">
          <span className="text-muted-foreground">{ident.key}:</span>{' '}
          <span className="text-foreground">{ident.value}</span>
        </div>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          d.onOpenDoc();
        }}
        className="mt-2 w-full rounded border border-transparent px-2 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:border-border hover:bg-accent hover:text-foreground"
        title="Open this document in the explorer"
      >
        Open
      </button>
    </div>
  );
}
