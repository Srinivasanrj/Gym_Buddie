import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

// Loads data when a screen opens and each time it is shown again. `load` must be stable (useCallback).
export function useLoad<V>(load: () => Promise<V>) {
  const [data, setData] = useState<V | null>(null);
  const [error, setError] = useState<string | null>(null);
  const newest = useRef(0); // an older, slower load must not replace a newer one
  const run = useCallback(() => {
    const mine = ++newest.current;
    load().then((v) => { if (mine === newest.current) { setData(v); setError(null); } })
      .catch((e: unknown) => { console.error(e); if (mine === newest.current) setError(e instanceof Error ? e.message : String(e)); });
  }, [load]);
  // Focus alone is not enough: the router may not report it for the first screen after onboarding.
  useEffect(run, [run]);
  useFocusEffect(run);
  return { data, error };
}
