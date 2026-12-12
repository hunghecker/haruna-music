import { useLayoutEffect, useState } from 'react';

// Keep only the visual panel for the short exit. Reopening cancels the pending removal.
export function usePanelPresence<T>(active: T | null) {
  const [retained, setRetained] = useState(active);
  useLayoutEffect(() => {
    if (active === retained) return;
    if (active !== null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRetained(active);
      return;
    }
    const timer = window.setTimeout(() => setRetained(null), 160);
    return () => window.clearTimeout(timer);
  }, [active, retained]);
  return active ?? retained;
}
