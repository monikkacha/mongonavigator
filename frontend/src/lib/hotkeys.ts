import { useEffect } from 'react';

// Browser-safe shortcuts. Cmd+T / Cmd+W / Cmd+1..9 are all reserved by browsers
// for their own tab management — we can't bind them. Instead we use single-key
// shortcuts that only fire when the user is *not* typing into an input or the
// Monaco editor. This is the same model used by Linear, GitHub, etc.

export interface Hotkey {
  /** Lowercase key from KeyboardEvent.key, e.g. 't', '1', 'd'. */
  key: string;
  /** Require Cmd on macOS or Ctrl elsewhere (for non-reserved combos like Shift+D). */
  mod?: boolean;
  /** Require Shift. */
  shift?: boolean;
  handler: (e: KeyboardEvent) => void;
  /** Human-readable label for UIs (tooltips, palette). */
  description?: string;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  // Monaco renders inside a contenteditable .monaco-editor; the closest
  // ancestor check catches that even when the actual event target is a span.
  return target.closest('.monaco-editor') !== null;
}

export function useHotkeys(hotkeys: Hotkey[], enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(e: KeyboardEvent) {
      // Single-key shortcuts: only fire when the user isn't typing.
      const wantsMod = hotkeys.some((h) => h.mod);
      if (isEditableTarget(e.target) && !wantsMod) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      for (const h of hotkeys) {
        if (h.key !== key) continue;
        if ((h.mod ?? false) !== mod) continue;
        if ((h.shift ?? false) !== e.shiftKey) continue;
        // For non-mod shortcuts, also bail if the user is in an editable.
        if (!h.mod && isEditableTarget(e.target)) continue;
        e.preventDefault();
        h.handler(e);
        return;
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hotkeys, enabled]);
}
