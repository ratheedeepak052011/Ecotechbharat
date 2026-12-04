import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showManualModal, setShowManualModal] = useState(false);

  if (isInstalled) return null;

  const handleInstallClick = async () => {
    const success = await install();
    if (!success) {
      setShowManualModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
      >
        <Download className="h-3.5 w-3.5" />
        Install App
      </button>

      {showManualModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {isIOS ? 'Install Ecotechbharat on iOS' : 'Install Ecotechbharat App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isIOS ? (
                <>
                  1. Tap the <strong>Share</strong> button in your Safari browser toolbar.
                  <br /><br />
                  2. Scroll down and tap <strong>Add to Home Screen</strong> to launch Ecotechbharat instantly as a standalone app.
                </>
              ) : (
                <>
                  1. Click your browser menu (three dots <strong>⋮</strong> in the top right).
                  <br /><br />
                  2. Select <strong>Install Ecotechbharat...</strong> or <strong>Add to Home screen</strong> to install the app on your device.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => setShowManualModal(false)}
              className="mt-5 w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-lg md:bottom-4">
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline Mode — Displaying cached city telemetry</span>
    </div>
  );
};
