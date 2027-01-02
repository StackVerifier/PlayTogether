import { useEffect, useState } from 'react';

export interface VisualViewportState {
  viewportHeight: number;
  offsetTop: number;
  keyboardOpen: boolean;
}

/**
 * Tracks the real visible viewport across iOS Safari and Android Chrome so
 * single-screen mobile game layouts shrink cleanly above the virtual keyboard.
 */
export function useVisualViewport(): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>(() => ({
    viewportHeight: typeof window === 'undefined' ? 800 : window.visualViewport?.height ?? window.innerHeight,
    offsetTop: typeof window === 'undefined' ? 0 : window.visualViewport?.offsetTop ?? 0,
    keyboardOpen: false,
  }));

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId = 0;

    const update = () => {
      const vv = window.visualViewport;
      const height = Math.round(vv?.height ?? window.innerHeight);
      const offsetTop = Math.round(vv?.offsetTop ?? 0);
      const layoutHeight = Math.max(window.innerHeight, document.documentElement.clientHeight);
      const keyboardOpen = layoutHeight - height > 120;

      setState((prev) => {
        if (
          prev.viewportHeight === height &&
          prev.offsetTop === offsetTop &&
          prev.keyboardOpen === keyboardOpen
        ) {
          return prev;
        }
        return { viewportHeight: height, offsetTop, keyboardOpen };
      });
    };

    const scheduleUpdate = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(update);
    };

    scheduleUpdate();
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.visualViewport?.addEventListener('resize', scheduleUpdate);
    window.visualViewport?.addEventListener('scroll', scheduleUpdate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      window.visualViewport?.removeEventListener('scroll', scheduleUpdate);
    };
  }, []);

  return state;
}
