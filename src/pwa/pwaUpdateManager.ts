import {Capacitor} from '@capacitor/core';
import {useEffect, useState} from 'react';
import {registerSW} from 'virtual:pwa-register';

export interface AppUpdateState {
  updateAvailable: boolean;
  applyingUpdate: boolean;
  checkingUpdate: boolean;
  bannerDismissed: boolean;
  hasUnsavedWork: boolean;
  offlineReady: boolean;
  lastCheckedAt: number | null;
}

let state: AppUpdateState = {
  updateAvailable: false,
  applyingUpdate: false,
  checkingUpdate: false,
  bannerDismissed: false,
  hasUnsavedWork: false,
  offlineReady: false,
  lastCheckedAt: null,
};

let initialized = false;
let swRegistration: ServiceWorkerRegistration | null = null;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let userInitiatedReload = false;
const activeUnsavedKeys = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

function setState(patch: Partial<AppUpdateState>) {
  state = {...state, ...patch};
  emit();
}

export function setUnsavedWorkFlag(key: string, active: boolean): void {
  const had = activeUnsavedKeys.has(key);
  if (active && !had) {
    activeUnsavedKeys.add(key);
  } else if (!active && had) {
    activeUnsavedKeys.delete(key);
  } else {
    return;
  }
  setState({hasUnsavedWork: activeUnsavedKeys.size > 0});
}

export function useRegisterUnsavedWork(key: string, isDirty: boolean): void {
  useEffect(() => {
    setUnsavedWorkFlag(key, isDirty);
    return () => {
      setUnsavedWorkFlag(key, false);
    };
  }, [key, isDirty]);
}

function attachRegistrationWatchers(reg: ServiceWorkerRegistration): void {
  swRegistration = reg;
  if (reg.waiting) {
    setState({updateAvailable: true, bannerDismissed: false});
  }

  reg.addEventListener('updatefound', () => {
    const nextWorker = reg.installing;
    if (!nextWorker) return;
    nextWorker.addEventListener('statechange', () => {
      if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
        setState({updateAvailable: true, bannerDismissed: false});
      }
    });
  });
}

export function initPWAUpdateManager(): void {
  if (initialized) return;
  if (typeof window === 'undefined') return;
  if (Capacitor.isNativePlatform() || window.location.protocol === 'file:') return;
  if (!('serviceWorker' in navigator)) return;

  initialized = true;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (userInitiatedReload) {
      window.location.reload();
    }
  });

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      setState({updateAvailable: true, bannerDismissed: false});
    },
    onOfflineReady() {
      setState({offlineReady: true});
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      attachRegistrationWatchers(registration);

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine) {
            void registration.update().catch(() => {});
          }
        });
      }

      window.setInterval(() => {
        if (navigator.onLine) {
          void registration.update().catch(() => {});
        }
      }, 10 * 60 * 1000);
    },
  });
}

export type CheckUpdateResult = 'update-ready' | 'up-to-date' | 'offline' | 'native' | 'single-html' | 'unsupported';

export async function checkForAppUpdate(): Promise<CheckUpdateResult> {
  if (Capacitor.isNativePlatform()) return 'native';
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') return 'single-html';
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return 'unsupported';
  if (!navigator.onLine) return 'offline';

  setState({checkingUpdate: true});
  try {
    const reg = swRegistration || (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      setState({lastCheckedAt: Date.now()});
      return 'up-to-date';
    }
    attachRegistrationWatchers(reg);
    await reg.update();

    if (reg.waiting) {
      setState({updateAvailable: true, bannerDismissed: false, lastCheckedAt: Date.now()});
      return 'update-ready';
    }

    if (reg.installing) {
      const installing = reg.installing;
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 3500);
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' || installing.state === 'redundant') {
            window.clearTimeout(timeout);
            resolve();
          }
        });
      });
    }

    const ready = Boolean(reg.waiting || state.updateAvailable);
    setState({
      updateAvailable: ready,
      ...(ready ? {bannerDismissed: false} : {}),
      lastCheckedAt: Date.now(),
    });
    return ready ? 'update-ready' : 'up-to-date';
  } catch {
    return 'offline';
  } finally {
    setState({checkingUpdate: false});
  }
}

export async function applySafeAppUpdate(): Promise<void> {
  if (state.applyingUpdate) return;
  setState({applyingUpdate: true});
  userInitiatedReload = true;

  try {
    if (updateSWFn) {
      await updateSWFn(true);
    } else if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({type: 'SKIP_WAITING'});
    } else {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({type: 'SKIP_WAITING'});
      }
    }

    // Fallback reload if controllerchange does not fire quickly
    window.setTimeout(() => {
      window.location.reload();
    }, 1500);
  } catch {
    setState({applyingUpdate: false});
    userInitiatedReload = false;
  }
}

export function dismissUpdateBanner(): void {
  setState({bannerDismissed: true});
}

export function reopenUpdateBanner(): void {
  if (state.updateAvailable) {
    setState({bannerDismissed: false});
  }
}

export function useAppUpdate() {
  const [snapshot, setSnapshot] = useState<AppUpdateState>(state);

  useEffect(() => {
    const fn = () => setSnapshot({...state});
    listeners.add(fn);
    fn();
    return () => {
      listeners.delete(fn);
    };
  }, []);

  return {
    ...snapshot,
    checkForUpdates: checkForAppUpdate,
    applySafeUpdate: applySafeAppUpdate,
    dismissBanner: dismissUpdateBanner,
    reopenBanner: reopenUpdateBanner,
  };
}
