import { useEffect } from 'react';
import { DENSITY_ZOOM, useUiLayout } from '@/stores/uiLayout';

/**
 * Applies the persisted density preference as a root `font-size` percentage.
 * Since Tailwind's utility scale is `rem`-based by default (text-sm, p-2,
 * h-9, icon sizes, gaps), every layout dimension that's in `rem` scales
 * uniformly when we change the root font-size — typography, padding, icon
 * heights, button heights, etc.
 *
 * Why not CSS `zoom`: it scales everything including the page's bounding
 * box, so an `h-screen` container (100vh) renders at 1.2 × 100vh and
 * overflows. Root font-size scales `rem` only; viewport units stay tied to
 * the actual viewport, so the page never overflows. The visual effect is
 * nearly identical because almost everything in the chrome is already rem.
 *
 * Fixed-px borders (1px) and the sidebar's stored px width don't scale —
 * by design. Borders shouldn't visually bloat with density; the sidebar is
 * user-resizable.
 */
export function DensityProvider({ children }: { children: React.ReactNode }) {
  const density = useUiLayout((s) => s.density);

  useEffect(() => {
    const root = document.documentElement;
    const factor = DENSITY_ZOOM[density];
    if (factor === 1) {
      root.style.removeProperty('font-size');
    } else {
      root.style.fontSize = `${factor * 100}%`;
    }
    return () => {
      root.style.removeProperty('font-size');
    };
  }, [density]);

  return <>{children}</>;
}
