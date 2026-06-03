import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';

// User-pinned collections, scoped per saved connection. Pinning surfaces a
// collection at the top of the sidebar regardless of database.

interface State {
  pinned: Record<string, string[]>; // localId -> list of "db::coll"
  togglePin: (localId: string, db: string, coll: string) => void;
  isPinned: (localId: string, db: string, coll: string) => boolean;
}

function key(db: string, coll: string): string {
  return `${db}::${coll}`;
}

export const usePins = create<State>()(
  persist(
    (set, get) => ({
      pinned: {},
      togglePin: (localId, db, coll) => {
        const k = key(db, coll);
        set((s) => {
          const current = s.pinned[localId] ?? [];
          const next = current.includes(k)
            ? current.filter((x) => x !== k)
            : [...current, k];
          return { pinned: { ...s.pinned, [localId]: next } };
        });
      },
      isPinned: (localId, db, coll) =>
        (get().pinned[localId] ?? []).includes(key(db, coll)),
    }),
    { name: 'mongonavigator.pins.v1' },
  ),
);

// Returns the raw list of "db::coll" keys for the connection. Stable reference
// across renders because it comes straight out of the store. The consumer is
// expected to derive richer shapes (e.g. parsed { db, coll } objects) via
// useMemo — otherwise the selector would return a fresh array each call and
// trigger Zustand's "infinite loop" guard.
export function usePinKeysFor(localId: string): string[] {
  return usePins(useShallow((s) => s.pinned[localId] ?? []));
}
