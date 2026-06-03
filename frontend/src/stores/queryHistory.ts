import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Per-collection history of filter text the user has actually applied, plus
// pinned favorites. Persisted so it survives reload and backend bounces.

export interface QueryEntry {
  id: string;
  text: string;
  /** UNIX ms — when last applied or favorited. */
  at: number;
  /** Optional label for favorites. */
  label?: string;
}

const MAX_HISTORY = 30;

interface CollectionBucket {
  history: QueryEntry[];
  favorites: QueryEntry[];
}

interface State {
  byKey: Record<string, CollectionBucket>;
  /** Push a query into history. Dedupes against the most recent entry. */
  push: (key: string, text: string) => void;
  /** Toggle the current text as a favorite. Returns the new favorited state. */
  toggleFavorite: (key: string, text: string, label?: string) => boolean;
  /** Remove a single history entry. */
  removeHistory: (key: string, id: string) => void;
  /** Remove a favorite. */
  removeFavorite: (key: string, id: string) => void;
  /** Clear all history for a collection (keeps favorites). */
  clearHistory: (key: string) => void;
}

export function historyKey(localId: string, db: string, coll: string): string {
  return `${localId}::${db}::${coll}`;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function ensureBucket(prev: Record<string, CollectionBucket>, key: string): CollectionBucket {
  return prev[key] ?? { history: [], favorites: [] };
}

export const useQueryHistory = create<State>()(
  persist(
    (set, get) => ({
      byKey: {},

      push: (key, text) => {
        const trimmed = text.trim();
        if (!trimmed || trimmed === '{}') return;
        set((s) => {
          const bucket = ensureBucket(s.byKey, key);
          const normalized = normalize(trimmed);
          // Drop any prior entry with the same normalized text, then prepend.
          const filtered = bucket.history.filter((e) => normalize(e.text) !== normalized);
          const next: QueryEntry = {
            id: crypto.randomUUID(),
            text: trimmed,
            at: Date.now(),
          };
          return {
            byKey: {
              ...s.byKey,
              [key]: {
                ...bucket,
                history: [next, ...filtered].slice(0, MAX_HISTORY),
              },
            },
          };
        });
      },

      toggleFavorite: (key, text, label) => {
        const trimmed = text.trim();
        if (!trimmed) return false;
        const normalized = normalize(trimmed);
        const existing = get().byKey[key]?.favorites.find(
          (e) => normalize(e.text) === normalized,
        );
        set((s) => {
          const bucket = ensureBucket(s.byKey, key);
          let favorites: QueryEntry[];
          if (existing) {
            favorites = bucket.favorites.filter((e) => e.id !== existing.id);
          } else {
            favorites = [
              {
                id: crypto.randomUUID(),
                text: trimmed,
                at: Date.now(),
                label,
              },
              ...bucket.favorites,
            ];
          }
          return { byKey: { ...s.byKey, [key]: { ...bucket, favorites } } };
        });
        return !existing;
      },

      removeHistory: (key, id) => {
        set((s) => {
          const bucket = ensureBucket(s.byKey, key);
          return {
            byKey: {
              ...s.byKey,
              [key]: { ...bucket, history: bucket.history.filter((e) => e.id !== id) },
            },
          };
        });
      },

      removeFavorite: (key, id) => {
        set((s) => {
          const bucket = ensureBucket(s.byKey, key);
          return {
            byKey: {
              ...s.byKey,
              [key]: { ...bucket, favorites: bucket.favorites.filter((e) => e.id !== id) },
            },
          };
        });
      },

      clearHistory: (key) => {
        set((s) => {
          const bucket = ensureBucket(s.byKey, key);
          return {
            byKey: { ...s.byKey, [key]: { ...bucket, history: [] } },
          };
        });
      },
    }),
    {
      name: 'mongonavigator.queryHistory.v1',
      partialize: (s) => ({ byKey: s.byKey }),
    },
  ),
);

// Stable fallback bucket so the selector returns the same reference each
// render when no bucket exists yet (otherwise Zustand sees a fresh object
// every time and triggers the "infinite loop" guard).
const EMPTY_BUCKET: CollectionBucket = { history: [], favorites: [] };
export function useCollectionBucket(key: string | null): CollectionBucket {
  return useQueryHistory((s) => (key ? (s.byKey[key] ?? EMPTY_BUCKET) : EMPTY_BUCKET));
}

export function isFavorite(bucket: CollectionBucket, text: string): boolean {
  const normalized = normalize(text);
  return bucket.favorites.some((e) => normalize(e.text) === normalized);
}
