import { useEffect, useState } from 'react';

const readMainPaneWidth = () => {
  if (typeof window === 'undefined') return 1280;
  const mainEl = typeof document !== 'undefined' ? document.getElementById('main-content') : null;
  const mainWidth = mainEl?.clientWidth || 0;
  return mainWidth > 0 ? mainWidth : window.innerWidth;
};

/**
 * Return true when the main workspace pane (#main-content) is at or below
 * `maxWidth`, whether from a small viewport or from the AI Assistant split view.
 */
export function useMainPaneCompact(maxWidth = 900) {
  const [isCompact, setIsCompact] = useState(() => readMainPaneWidth() <= maxWidth);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const update = () => {
      setIsCompact(readMainPaneWidth() <= maxWidth);
    };

    update();
    window.addEventListener('resize', update);

    const mainEl = document.getElementById('main-content');
    let observer;
    if (mainEl && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect?.width || 0;
        if (width > 0) {
          setIsCompact(width <= maxWidth);
        }
      });
      observer.observe(mainEl);
    }

    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [maxWidth]);

  return isCompact;
}

export default useMainPaneCompact;
