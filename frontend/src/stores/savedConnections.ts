import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SavedConnection {
  // Stable local id, separate from the backend's per-session connection id.
  localId: string;
  name: string;
  uri: string;
  readOnly: boolean;
  createdAt: number;
}

interface State {
  connections: SavedConnection[];
  add: (input: Omit<SavedConnection, 'localId' | 'createdAt'>) => SavedConnection;
  /**
   * Patch an existing saved connection. Note: this does not retroactively
   * update any *live* backend session for that connection — backend state
   * is keyed on the URI it was opened with. The new URI takes effect on
   * the next reconnect.
   */
  update: (localId: string, patch: Partial<Omit<SavedConnection, 'localId' | 'createdAt'>>) => void;
  remove: (localId: string) => void;
}

export const useSavedConnections = create<State>()(
  persist(
    (set) => ({
      connections: [],
      add: (input) => {
        const conn: SavedConnection = {
          localId: crypto.randomUUID(),
          createdAt: Date.now(),
          ...input,
        };
        set((s) => ({ connections: [...s.connections, conn] }));
        return conn;
      },
      update: (localId, patch) =>
        set((s) => ({
          connections: s.connections.map((c) => (c.localId === localId ? { ...c, ...patch } : c)),
        })),
      remove: (localId) =>
        set((s) => ({ connections: s.connections.filter((c) => c.localId !== localId) })),
    }),
    { name: 'mongonavigator.savedConnections.v1' },
  ),
);
