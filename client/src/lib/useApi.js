import { useCallback, useEffect, useState } from 'react';
import { api, apiCache as cache } from './api';

// Loads a GET endpoint. Pass null to wait (for example until a term is chosen).
export function useApi(path) {
  const [state, setState] = useState(() => ({ path, data: path ? cache.get(path) ?? null : null, error: null }));
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    api.get(path, controller.signal).then(
      (data) => { cache.set(path, data); setState({ path, data, error: null }); },
      (error) => { if (error.name !== 'AbortError') setState({ path, data: null, error }); }
    );
    return () => controller.abort();
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = state.path === path;
  const data = current ? state.data : (path && cache.get(path)) ?? null;
  return { data, error: current ? state.error : null, loading: !!path && !current, reload };
}
