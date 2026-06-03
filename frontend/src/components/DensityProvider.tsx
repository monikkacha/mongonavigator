import { useEffect } from 'react';
import { DENSITY_ZOOM, useUiLayout } from '@/stores/uiLayout';

/**
 * Applies the persisted density preference as a global `zoom` factor on
 * `<html>`. `zoom` scales every visual property uniformly (typography,
 * padding, icons, line widths) — which is exactly what the user expects
 * from a "comfort/zoom" knob and what plain font-size bumps can't deliver
 * because much of the chrome uses fixed-px values.
 *
 * Caveat: `zoom` is non-standard but supported in Chrome, Edge, Safari, and
 * Firefox (since v126). We render anyway — older Firefox falls back to 1.0
 * silently and the user can use browser zoom instead.
 */
export function DensityProvider({ children }: { children: React.ReactNode }) {
  const density = useUiLayout((s) => s.density);

  useEffect(() => {
    const root = document.documentElement;
    const factor = DENSITY_ZOOM[density];
    if (factor === 1) {
      root.style.removeProperty('zoom');
    } else {
      root.style.zoom = String(factor);
    }
    return () => {
      root.style.removeProperty('zoom');
    };
  }, [density]);

  return <>{children}</>;
}
