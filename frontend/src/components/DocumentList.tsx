import { useRef } from 'react';
import { AlertCircle, FileQuestion } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { DocumentCard } from './DocumentCard';
import { EmptyState } from './EmptyState';
import { Skeleton } from '@/components/ui/skeleton';

interface Props {
  documents: Record<string, unknown>[];
  loading: boolean;
  error: string | null;
  onOpen: (doc: Record<string, unknown>) => void;
  /** Opens the drawer with the delete-confirm bar already showing. */
  onRequestDelete?: (doc: Record<string, unknown>) => void;
  onObjectIdClick?: (hex: string) => void;
}

// Rough average; variable size measurement below smooths over real heights.
const ESTIMATED_CARD_HEIGHT = 240;
const VIRTUAL_OVERSCAN = 4;

export function DocumentList({ documents, loading, error, onOpen, onRequestDelete, onObjectIdClick }: Props) {
  // Virtualization keeps the DOM lean even with 200 expanded cards. Each card
  // can be different height (expand/collapse, raw/tree); useVirtualizer
  // measures each one with a ResizeObserver via the ref it hands back.
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: documents.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ESTIMATED_CARD_HEIGHT,
    overscan: VIRTUAL_OVERSCAN,
    measureElement(el) {
      // 8px of vertical breathing room between cards (space-y-2).
      return el.getBoundingClientRect().height + 8;
    },
  });

  if (loading && documents.length === 0) {
    return (
      <div className="space-y-2 p-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-md border bg-card p-3">
            <div className="mb-3 flex items-center gap-2">
              <Skeleton className="h-3.5 w-3.5 rounded-sm" />
              <Skeleton className="h-3 w-44" />
              <Skeleton className="ml-auto h-2.5 w-14" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-2.5 w-3/4" />
              <Skeleton className="h-2.5 w-1/2" />
              <Skeleton className="h-2.5 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <EmptyState
        variant="error"
        icon={<AlertCircle className="h-5 w-5" />}
        title="Query failed"
        description={error}
      />
    );
  }
  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<FileQuestion className="h-5 w-5" />}
        title="No documents match"
        description="Adjust the filter, or insert a new document."
      />
    );
  }

  const items = virtualizer.getVirtualItems();
  return (
    <div ref={parentRef} className="scrollbar-thin h-full overflow-y-auto">
      <div
        className="relative px-3 pb-3 pt-3"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {items.map((vi) => {
          const doc = documents[vi.index]!;
          return (
            <div
              key={vi.key}
              data-index={vi.index}
              ref={virtualizer.measureElement}
              className="absolute left-3 right-3"
              style={{ transform: `translateY(${vi.start}px)` }}
            >
              <DocumentCard
                document={doc}
                onOpen={() => onOpen(doc)}
                onRequestDelete={onRequestDelete ? () => onRequestDelete(doc) : undefined}
                onObjectIdClick={onObjectIdClick}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
