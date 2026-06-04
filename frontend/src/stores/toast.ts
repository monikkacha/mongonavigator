import { create } from 'zustand';

// Small home-grown toast system. Avoided pulling in `sonner` to keep the
// bundle stable; the surface area we need is tiny (success / error / loading,
// optional promise wrapper). Toasts auto-dismiss except for 'loading', which
// stays until the caller transitions it.

export type ToastVariant = 'success' | 'error' | 'info' | 'loading';

export interface Toast {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  /** Auto-dismiss in ms. `null` means sticky (loading). */
  duration: number | null;
  createdAt: number;
}

interface State {
  toasts: Toast[];
  push: (input: Omit<Toast, 'id' | 'createdAt'>) => string;
  update: (id: string, patch: Partial<Omit<Toast, 'id' | 'createdAt'>>) => void;
  dismiss: (id: string) => void;
  clear: () => void;
}

export const useToastStore = create<State>((set) => ({
  toasts: [],
  push: (input) => {
    const id = crypto.randomUUID();
    const t: Toast = { id, createdAt: Date.now(), ...input };
    set((s) => ({ toasts: [t, ...s.toasts] }));
    if (t.duration !== null) {
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
      }, t.duration);
    }
    return id;
  },
  update: (id, patch) =>
    set((s) => ({
      toasts: s.toasts.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    })),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}));

// Convenience helpers — most callers will use these, not the store directly.
export const toast = {
  success(title: string, description?: string): string {
    return useToastStore.getState().push({ variant: 'success', title, description, duration: 3000 });
  },
  error(title: string, description?: string): string {
    return useToastStore.getState().push({ variant: 'error', title, description, duration: 6000 });
  },
  info(title: string, description?: string): string {
    return useToastStore.getState().push({ variant: 'info', title, description, duration: 3500 });
  },
  loading(title: string, description?: string): string {
    return useToastStore.getState().push({ variant: 'loading', title, description, duration: null });
  },
  dismiss(id: string): void {
    useToastStore.getState().dismiss(id);
  },
  /**
   * Tie a toast's lifecycle to a promise — opens a loading toast, then swaps
   * to success/error when it settles. Returns the promise's result.
   */
  async promise<T>(
    p: Promise<T>,
    msgs: { loading: string; success: string | ((result: T) => string); error?: string | ((err: unknown) => string) },
  ): Promise<T> {
    const id = useToastStore.getState().push({
      variant: 'loading',
      title: msgs.loading,
      duration: null,
    });
    try {
      const result = await p;
      const title = typeof msgs.success === 'function' ? msgs.success(result) : msgs.success;
      useToastStore.getState().update(id, { variant: 'success', title, duration: 3000 });
      setTimeout(() => useToastStore.getState().dismiss(id), 3000);
      return result;
    } catch (err) {
      const title =
        typeof msgs.error === 'function'
          ? msgs.error(err)
          : (msgs.error ?? (err instanceof Error ? err.message : String(err)));
      useToastStore.getState().update(id, {
        variant: 'error',
        title,
        description: err instanceof Error ? err.message : undefined,
        duration: 6000,
      });
      setTimeout(() => useToastStore.getState().dismiss(id), 6000);
      throw err;
    }
  },
};
