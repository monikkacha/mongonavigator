import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// UI chrome dimensions the user can drag — kept separate from the explorer
// store so a single resize doesn't broadcast tab-store updates.

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 256;
/** Width of the slim collapsed strip. */
export const SIDEBAR_COLLAPSED = 36;

/** Filter / query editor height (drag handle below the Monaco area). */
export const QUERY_EDITOR_MIN = 80;
export const QUERY_EDITOR_MAX = 600;
export const QUERY_EDITOR_DEFAULT = 100;

/** Aggregation pipeline editor height — independent of the filter editor
 *  because pipelines are usually much longer than filters. */
export const AGGREGATE_EDITOR_MIN = 120;
export const AGGREGATE_EDITOR_MAX = 800;
export const AGGREGATE_EDITOR_DEFAULT = 180;

/**
 * Global density preference — a multiplier applied to the root font-size
 * (`DensityProvider`), so every `rem`-based dimension (Tailwind's whole
 * utility scale) scales together: typography, padding, icon heights, gaps.
 * `comfortable` (1.1) matches what users typically reach for when they hit
 * Cmd-+ once on the default 100% browser zoom.
 *
 * Named `_ZOOM` historically; the mechanism is font-size now, but callers
 * just want a scale factor and the public surface didn't need to change.
 */
export type Density = 'compact' | 'comfortable' | 'large';

export const DENSITY_ZOOM: Record<Density, number> = {
  compact: 1,
  comfortable: 1.1,
  large: 1.2,
};

interface State {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
  density: Density;
  queryEditorHeight: number;
  aggregateEditorHeight: number;
  setSidebarWidth: (px: number) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setDensity: (density: Density) => void;
  setQueryEditorHeight: (px: number) => void;
  setAggregateEditorHeight: (px: number) => void;
}

export const useUiLayout = create<State>()(
  persist(
    (set) => ({
      sidebarWidth: SIDEBAR_DEFAULT,
      sidebarCollapsed: false,
      // Compact is the default — IDE-style information density. The density
      // knob was removed from the UI; the field is kept on State so existing
      // persisted records still hydrate cleanly.
      density: 'compact',
      queryEditorHeight: QUERY_EDITOR_DEFAULT,
      aggregateEditorHeight: AGGREGATE_EDITOR_DEFAULT,
      setSidebarWidth: (px) =>
        set({ sidebarWidth: Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, px)) }),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setDensity: (density) => set({ density }),
      setQueryEditorHeight: (px) =>
        set({ queryEditorHeight: Math.max(QUERY_EDITOR_MIN, Math.min(QUERY_EDITOR_MAX, px)) }),
      setAggregateEditorHeight: (px) =>
        set({ aggregateEditorHeight: Math.max(AGGREGATE_EDITOR_MIN, Math.min(AGGREGATE_EDITOR_MAX, px)) }),
    }),
    {
      name: 'mongonavigator.uiLayout.v1',
      version: 2,
      // v1 → v2: density default flipped from 'comfortable' to 'compact', and
      // the toggle was removed. Force every persisted record onto 'compact'
      // so existing users see the new default rather than getting stuck on
      // their previously-saved preference with no way to change it.
      migrate: (persisted) => {
        if (persisted && typeof persisted === 'object') {
          (persisted as { density?: Density }).density = 'compact';
        }
        return persisted as State;
      },
    },
  ),
);
