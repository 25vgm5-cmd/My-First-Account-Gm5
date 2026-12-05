import {Capacitor} from '@capacitor/core';
import {useEffect, useState} from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'; platform: string}>;
}

declare global {
  interface Window {
    __mfaDeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

// Capture install events globally & also hydrate from index.html early capture
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
let globalIsInstalled = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  if (window.__mfaDeferredInstallPrompt) {
    globalDeferredPrompt = window.__mfaDeferredInstallPrompt;
  }

  globalIsInstalled =
    Capacitor.isNativePlatform() ||
    window.location.protocol === 'file:' ||
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    const promptEvt = e as BeforeInstallPromptEvent;
    window.__mfaDeferredInstallPrompt = promptEvt;
    globalDeferredPrompt = promptEvt;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    globalIsInstalled = true;
    globalDeferredPrompt = null;
    window.__mfaDeferredInstallPrompt = null;
    notifyListeners();
  });
}

export type InstallPromptResult = 'accepted' | 'dismissed' | 'unavailable';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    globalDeferredPrompt || (typeof window !== 'undefined' ? window.__mfaDeferredInstallPrompt || null : null)
  );
  const [isInstalled, setIsInstalled] = useState(globalIsInstalled);
  const [isIOS, setIsIOS] = useState(false);
  const [isIPad, setIsIPad] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const sync = () => {
      if (!globalDeferredPrompt && window.__mfaDeferredInstallPrompt) {
        globalDeferredPrompt = window.__mfaDeferredInstallPrompt;
      }
      setDeferredPrompt(globalDeferredPrompt);
      setIsInstalled(globalIsInstalled);
    };
    listeners.add(sync);
    sync();

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isTouchMac =
      window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
    const detectedIPad = /ipad/.test(userAgent) || isTouchMac;
    const detectedIOS = /iphone|ipad|ipod/.test(userAgent) || isTouchMac;

    setIsIPad(detectedIPad);
    setIsIOS(detectedIOS);

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const media = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        globalIsInstalled = true;
        globalDeferredPrompt = null;
        window.__mfaDeferredInstallPrompt = null;
        notifyListeners();
      }
    };
    media.addEventListener?.('change', handleDisplayChange);

    return () => {
      listeners.delete(sync);
      media.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = async (): Promise<InstallPromptResult> => {
    const promptEvent = globalDeferredPrompt || window.__mfaDeferredInstallPrompt || null;
    if (!promptEvent) return 'unavailable';

    // BeforeInstallPromptEvent is strictly single-use; clear immediately so re-clicks never throw
    globalDeferredPrompt = null;
    window.__mfaDeferredInstallPrompt = null;
    notifyListeners();

    try {
      await promptEvent.prompt();
      const {outcome} = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        globalIsInstalled = true;
        notifyListeners();
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isIPad,
    isInIframe,
    install,
  };
}
