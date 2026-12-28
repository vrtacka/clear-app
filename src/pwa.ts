import { toast } from './ui/ui';

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let registration: ServiceWorkerRegistration | null = null;
const offer = (worker: ServiceWorker) =>
  toast('Je pripravená nová verzia. Tvoje údaje ostanú zachované.', { kind: 'info', ms: 0, action: { label: 'Aktualizovať', run: () => worker.postMessage('SKIP_WAITING') } });

export async function registerServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const updating = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updating || reloaded) return;
    reloaded = true;
    location.reload();
  });
  try {
    registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL, updateViaCache: 'none' });
  } catch {
    return; // Aplikácia funguje aj bez service workera, len nie offline.
  }
  if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration!.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
    });
  });
}
/** Skontroluje novú verziu statických súborov. Neposiela žiadne údaje. */
export async function checkForUpdate(): Promise<'none' | 'offline' | 'found' | 'unsupported'> {
  if (!registration) return 'unsupported';
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  return registration.installing || registration.waiting ? 'found' : 'none';
}
