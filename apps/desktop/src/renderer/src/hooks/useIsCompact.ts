import { useSyncExternalStore } from 'react';

/** Schermo da telefono: stessa soglia delle regole `@media` (la finestra desktop è più larga). */
const QUERY = '(max-width: 760px)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function useIsCompact(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);
}
