import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

export type Load<T> = { state: 'loading' } | { state: 'error'; error: string; status: number } | { state: 'ready'; data: T };

/** Runs `fetcher` when `key` changes; `retry()` runs it again. A refresh keeps showing the old data until the new data arrives. */
export function useLoad<T>(key: string, fetcher: () => Promise<T>): Load<T> & { retry: () => void } {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' });
  const [n, setN] = useState(0);
  const lastKey = useRef(key);
  useEffect(() => {
    let alive = true;
    const sameKey = lastKey.current === key;
    lastKey.current = key;
    setLoad((prev) => (sameKey && prev.state === 'ready' ? prev : { state: 'loading' }));
    fetcher().then(
      (data) => alive && setLoad({ state: 'ready', data }),
      (err) =>
        alive &&
        setLoad({ state: 'error', error: (err as Error)?.message || 'Something went wrong.', status: err instanceof ApiError ? err.status : 0 }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, n]);
  const retry = useCallback(() => setN((x) => x + 1), []);
  return { ...load, retry };
}
