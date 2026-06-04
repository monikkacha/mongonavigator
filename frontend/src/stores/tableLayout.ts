import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Per-collection table customization. Lives separately from explorerStore
// because layout is a property of the collection, not of any one tab — two
// tabs on the same collection should share their column choices.

export interface CollectionLayout {
  /** Explicit column list. null = auto-pick (default behavior). */
  visibleColumns: string[] | null;
}

const DEFAULT_LAYOUT: CollectionLayout = { visibleColumns: null };

interface State {
  byCollection: Record<string, CollectionLayout>;
  setVisibleColumns: (key: string, columns: string[] | null) => void;
}

export function layoutKey(localId: string, db: string, coll: string): string {
  return `${localId}::${db}::${coll}`;
}

export const useTableLayout = create<State>()(
  persist(
    (set) => ({
      byCollection: {},
      setVisibleColumns: (key, columns) =>
        set((s) => ({
          byCollection: {
            ...s.byCollection,
            [key]: { ...(s.byCollection[key] ?? DEFAULT_LAYOUT), visibleColumns: columns },
          },
        })),
    }),
    { name: 'mongonavigator.tableLayout.v1' },
  ),
);

export function useLayoutFor(key: string | null): CollectionLayout {
  return useTableLayout((s) => (key ? (s.byCollection[key] ?? DEFAULT_LAYOUT) : DEFAULT_LAYOUT));
}
