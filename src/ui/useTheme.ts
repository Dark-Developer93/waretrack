import { useSyncExternalStore } from 'react';

// The host sets data-theme="light|dark" on <html> for an explicit choice and nothing for "system".
export type Theme = 'light' | 'dark';

const read = (): Theme => {
  const forced = document.documentElement.getAttribute('data-theme');
  if (forced === 'dark' || forced === 'light') return forced;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

const subscribe = (cb: () => void): (() => void) => {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener?.('change', cb);
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => { mq?.removeEventListener?.('change', cb); mo.disconnect(); };
};

export const useTheme = (): Theme => useSyncExternalStore<Theme>(subscribe, read, () => 'light');
