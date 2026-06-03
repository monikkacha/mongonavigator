import { create } from 'zustand';

// In-memory only. The backend's connectionId is ephemeral — it dies when the
// backend process restarts — so persisting it would lie to us on reload.
// Instead we re-establish the backend session on demand and update this map.
export interface ActiveConnection {
  backendId: string;
  name: string;
  readOnly: boolean;
}

interface State {
  byLocalId: Record<string, ActiveConnection>;
  set: (localId: string, conn: ActiveConnection) => void;
  clear: (localId: string) => void;
  clearAll: () => void;
}

export const useActiveConnections = create<State>((set) => ({
  byLocalId: {},
  set: (localId, conn) =>
    set((s) => ({ byLocalId: { ...s.byLocalId, [localId]: conn } })),
  clear: (localId) =>
    set((s) => {
      const next = { ...s.byLocalId };
      delete next[localId];
      return { byLocalId: next };
    }),
  clearAll: () => set({ byLocalId: {} }),
}));
