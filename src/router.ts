import { useSyncExternalStore } from 'react';

/** Navigácia cez #hash funguje na GitHub Pages bez pravidiel na serveri. */
const read = () => location.hash.replace(/^#/, '') || '/';
const subscribe = (l: () => void) => {
  addEventListener('hashchange', l);
  return () => removeEventListener('hashchange', l);
};
export const useRoute = (): string[] => useSyncExternalStore(subscribe, read).split('/').filter(Boolean).map(decodeURIComponent);
export const go = (path: string, replace = false) => {
  if (replace) location.replace(`#${path}`);
  else location.hash = path;
};
