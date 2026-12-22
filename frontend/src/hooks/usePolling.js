import { useEffect, useRef } from 'react';

/** Calls `fn` every `ms` while the tab is visible. Used to keep queue screens live. */
export function usePolling(fn, ms = 10000) {
  const saved = useRef(fn);
  useEffect(() => { saved.current = fn; }, [fn]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') saved.current();
    };
    const id = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ms]);
}

export default usePolling;
