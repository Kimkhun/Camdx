import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api.ts';
import { useI18n } from '../i18n/index.tsx';

// The web server answers /demo.json. Only when DEMO_MODE=true does it include the demo password,
// so sign-in forms can be filled in during a pitch. With DEMO_MODE off, nothing is filled in.
type DemoConfig = { demo: boolean; password?: string };
let demoConfig: Promise<DemoConfig> | undefined;

export function useDemo() {
  const [config, setConfig] = useState<DemoConfig>({ demo: false });
  useEffect(() => {
    demoConfig ??= fetch('/demo.json', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { demo: false }))
      .catch(() => ({ demo: false }));
    void demoConfig.then(setConfig);
  }, []);
  return config;
}

/** Loads data now and then every `ms` milliseconds, so screens update during the demo. */
export function usePoll<T>(load: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const loader = useRef(load);
  loader.current = load;
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const result = await loader.current();
      if (mine === generation.current) {
        setData(result);
        setError('');
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('br:signed-out'));
      else if (mine === generation.current) setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    setData(undefined);
    void refresh();
    if (!ms) return;
    const timer = setInterval(refresh, ms);
    return () => clearInterval(timer);
  }, [ms, refresh, ...deps]);
  return { data, error, refresh };
}

/** Runs a button action with a busy flag and an error message. */
export function useAction() {
  const { t } = useI18n();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const run = useCallback(
    async (name: string, action: () => Promise<unknown>) => {
      setBusy(name);
      setError('');
      try {
        await action();
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('br:signed-out'));
        if (e instanceof ApiError && e.status === 0) setError(t('common.serverUnreachable'));
        else setError((e as Error).message);
        return false;
      } finally {
        setBusy('');
      }
    },
    [t],
  );
  return { busy, error, run, setError };
}
