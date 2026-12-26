import { useEffect, useState } from 'react';

/** True once `active` has lasted `ms`; starts over with every new wait. */
export function useIsSlow(active: boolean, ms: number): boolean {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setTimeout(() => setIsSlow(true), ms);
    return () => {
      clearTimeout(timer);
      setIsSlow(false);
    };
  }, [active, ms]);
  return isSlow;
}
