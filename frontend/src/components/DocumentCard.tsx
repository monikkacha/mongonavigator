import { useState } from 'react';
import { Braces, Check, ChevronRight, Copy, ListTree, Pencil, Trash2 } from 'lucide-react';
import { ObjectId } from 'bson';
import { BsonValue } from './BsonValue';
import { DocumentTree } from './DocumentTree';
import { JsonEditor } from './JsonEditor';
import { prettyEjson, stringifyEjson } from '@/lib/ejson';
import { cn } from '@/lib/utils';

interface Props {
  document: Record<string, unknown>;
  /** Open the drawer in regular view/edit mode. */
  onOpen: () => void;
  /** Open the drawer pre-armed with the delete-confirm bar. */
  onRequestDelete?: () => void;
  onObjectIdClick?: (hex: string) => void;
}

type CardMode = 'tree' | 'raw';

export function DocumentCard({ document, onOpen, onRequestDelete, onObjectIdClick }: Props) {
  // Cards start expanded so the user can see content without clicking — that's
  // the whole point of the Compass-style document feed.
  const [expanded, setExpanded] = useState(true);
  const [mode, setMode] = useState<CardMode>('tree');
  const [copied, setCopied] = useState(false);

  const keys = Object.keys(document).filter((k) => k !== '_id');

  async function copyId(e: React.MouseEvent) {
    e.stopPropagation();
    const id = document._id;
    const text = id instanceof ObjectId ? id.toHexString() : stringifyEjson(id);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard API can fail in non-secure contexts — silently ignore.
    }
  }

  // Click on the card opens the drawer. The chevron and any in-card controls
  // stopPropagation so they keep their own behavior.
  function handleCardClick() {
    onOpen();
  }

  return (
    <div
      className="group cursor-pointer rounded-md border bg-card shadow-soft transition-colors hover:border-brand/40 hover:shadow-elev"
      onClick={handleCardClick}
    >
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-1.5">
        <button
          type="button"
          title={expanded ? 'Collapse' : 'Expand'}
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ChevronRight
            className={cn(
              'h-3.5 w-3.5 transition-transform',
              expanded && 'rotate-90',
            )}
          />
        </button>
        <div className="min-w-0 flex-1 font-mono text-xs">
          <BsonValue value={document._id} onObjectIdClick={onObjectIdClick} />
        </div>
        <button
          type="button"
          onClick={copyId}
          title="Copy _id"
          className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100"
        >
          {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          title="Edit document"
          className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus:opacity-100"
        >
          <Pencil className="h-3 w-3" />
        </button>
        {onRequestDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestDelete();
            }}
            title="Delete document"
            className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus:opacity-100"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        )}
        <span className="hidden shrink-0 text-[10px] uppercase tracking-[0.08em] text-muted-foreground/80 sm:inline">
          {keys.length} field{keys.length === 1 ? '' : 's'}
        </span>
        {expanded && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex shrink-0 rounded border bg-surface-sunken p-0.5"
          >
            <button
              type="button"
              title="Tree view"
              onClick={() => setMode('tree')}
              className={cn(
                'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                mode === 'tree'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <ListTree className="h-3 w-3" />
            </button>
            <button
              type="button"
              title="Raw JSON"
              onClick={() => setMode('raw')}
              className={cn(
                'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-medium transition-colors',
                mode === 'raw'
                  ? 'bg-card text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Braces className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Body — only mounted when expanded so cards are cheap when collapsed. */}
      {expanded && (
        <div className="px-2 py-1.5">
          {mode === 'tree' ? (
            // Whitespace clicks in the body must bubble up so clicking
            // anywhere inside the card opens the drawer. Interactive children
            // (ObjectId chips, tree-node expand buttons) stop propagation
            // themselves where it matters.
            <div className="px-1">
              <DocumentTree
                document={document}
                onObjectIdClick={onObjectIdClick}
                defaultExpandedDepth={1}
              />
            </div>
          ) : (
            <div
              onClick={(e) => e.stopPropagation()}
              className="h-[240px] overflow-hidden rounded border"
            >
              <JsonEditor value={prettyEjson(document)} readOnly />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
