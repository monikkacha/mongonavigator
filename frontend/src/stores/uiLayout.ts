import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// UI chrome dimensions the user can drag — kept separate from the explorer
// store so a single resize doesn't broadcast tab-store updates.

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 480;
export const SIDEBAR_DEFAULT = 256;
/** Width of the slim collapsed strip. */
export const SIDEBAR_COLLAPSED = 36;

/**
 * Global density preference — a uniform zoom factor applied to the document
 * root so font sizes, paddings, icons, and any explicit px values all scale
 * together. `comfortable` (1.1) matches what users typically reach for when
 * they hit Cmd-+ once on the default 100% browser zoom.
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
  setSidebarWidth: (px: number) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setDensity: (density: Density) => void;
}

export const useUiLayout = create<State>()(
  persist(
    (set) => ({
      sidebarWidth: SIDEBAR_DEFAULT,
      sidebarCollapsed: false,
      // Comfortable is the default — IDE-style tools tend to ship at smaller
      // text and most users tune up.
      density: 'comfortable',
      setSidebarWidth: (px) =>
        set({ sidebarWidth: Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, px)) }),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setDensity: (density) => set({ density }),
    }),
    { name: 'mongonavigator.uiLayout.v1' },
  ),
);
