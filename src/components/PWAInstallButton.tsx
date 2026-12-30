import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { isNativeAndroid } from '../nativeBridge';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (isNativeAndroid()) {
      setIsInstalled(true);
      return;
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="pixel-press inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold text-[var(--cd-accent-ink)] bg-[var(--cd-accent-soft)] hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        Install App
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="pixel-card rounded-[28px] max-w-sm w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[var(--cd-ink)]">Install CODE DEV</h3>
            {isIOS ? (
              <p className="text-sm leading-relaxed text-[var(--cd-ink-muted)]">
                1. Tap the <strong className="text-[var(--cd-ink)]">Share</strong> button in Safari.
                <br />
                2. Tap <strong className="text-[var(--cd-ink)]">Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--cd-ink-muted)]">
                1. Open this app URL directly in <strong className="text-[var(--cd-ink)]">Chrome</strong> on your phone.
                <br />
                2. Tap <strong className="text-[var(--cd-ink)]">Menu (⋮) → Install app</strong> (or <strong className="text-[var(--cd-ink)]">Add to Home screen</strong>) to launch CODE DEV full-screen with its cobalt icon.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="pixel-press w-full py-2.5 rounded-full text-sm font-semibold text-white bg-[var(--cd-accent)] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
