import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '../api.ts';
import { useI18n } from '../i18n/index.tsx';
import { serviceError } from '../i18n/service-text.ts';
import type { Lang } from '../i18n/core.ts';

function errorText(error: string | Error, lang: Lang): string {
  return typeof error === 'string' ? error
    : serviceError(lang, error.message, error instanceof ApiError ? error.status : undefined);
}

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
  const { lang } = useI18n();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | Error>('');
  const loader = useRef(load);
  loader.current = load;
  const generation = useRef(0);
  const polling = useRef(false);
  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    polling.current = true;
    try {
      const result = await loader.current();
      if (mine === generation.current) {
        setData(result);
        setError('');
      }
    } catch (e) {
      if (mine === generation.current) {
        if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('br:signed-out'));
        else setError(e instanceof Error ? e : new Error());
      }
    } finally {
      if (mine === generation.current) polling.current = false;
    }
  }, []);
  useEffect(() => {
    setData(undefined);
    void refresh();
    const timer = ms ? setInterval(() => { if (!polling.current) void refresh(); }, ms) : undefined;
    return () => {
      clearInterval(timer);
      generation.current++;
      polling.current = false;
    };
  }, [ms, refresh, ...deps]);
  return { data, error: errorText(error, lang), refresh };
}

/** Runs a button action with a busy flag and an error message. */
export function useAction() {
  const { lang } = useI18n();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | Error>('');
  const run = useCallback(
    async (name: string, action: () => Promise<unknown>) => {
      setBusy(name);
      setError('');
      try {
        await action();
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) window.dispatchEvent(new Event('br:signed-out'));
        setError(e instanceof Error ? e : new Error());
        return false;
      } finally {
        setBusy('');
      }
    },
    [],
  );
  return { busy, error: errorText(error, lang), run, setError };
}

/** Jumps immediately to the top of the window. */
export function scrollToTopInstant() {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
}

/** Scrolls to the top when `value` changes (optionally gated by `shouldScroll(prev, next)`). */
export function useScrollToTopOnChange<T>(value: T, shouldScroll: (prev: T, next: T) => boolean = (prev, next) => prev !== next) {
  const prevRef = useRef(value);
  const checkRef = useRef(shouldScroll);
  checkRef.current = shouldScroll;
  useLayoutEffect(() => {
    if (checkRef.current(prevRef.current, value)) {
      scrollToTopInstant();
    }
    prevRef.current = value;
  }, [value]);
}
