import { useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AppTheme } from '../types';
import { useDialogFocus } from '../utils/uiHelpers';
import { ChevronRight, Download, Share, X } from './Icons';

interface PWAInstallButtonProps {
  theme: AppTheme;
  isDarkMode: boolean;
  variant?: 'header' | 'settings-row';
  onInstalled?: () => void;
}

export function PWAInstallButton({
  theme,
  isDarkMode,
  variant = 'header',
  onInstalled
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    const accepted = await install();
    if (accepted) {
      onInstalled?.();
    }
  };

  if (isInstallable) {
    if (variant === 'settings-row') {
      return (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
            isDarkMode
              ? 'hover:bg-slate-800/60 active:bg-slate-800'
              : 'hover:bg-slate-50 active:bg-slate-100/80'
          }`}
        >
          <Download
            className="w-5 h-5 shrink-0"
            style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
          />
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-semibold truncate">Install App</div>
            <div className={`text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Add to home screen for offline use
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}
          />
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleInstallClick}
        aria-label="Install JTT Lineup Builder app"
        className="min-h-[36px] px-3 py-1 rounded-full text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm transition active:scale-95"
        style={{ backgroundColor: theme.accent400, color: theme.accentText }}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        {variant === 'settings-row' ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
              isDarkMode
                ? 'hover:bg-slate-800/60 active:bg-slate-800'
                : 'hover:bg-slate-50 active:bg-slate-100/80'
            }`}
          >
            <Download
              className="w-5 h-5 shrink-0"
              style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
            />
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold truncate">Install on iPhone / iPad</div>
              <div className={`text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Add to home screen for offline courtside access
              </div>
            </div>
            <ChevronRight
              className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            aria-label="Install on iPhone or iPad"
            className="min-h-[36px] px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition active:scale-95"
            style={{ color: theme.accent400 }}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Install</span>
          </button>
        )}

        {showIOSGuide && (
          <IOSInstallGuideModal
            theme={theme}
            isDarkMode={isDarkMode}
            onClose={() => setShowIOSGuide(false)}
          />
        )}
      </>
    );
  }

  return null;
}

interface IOSInstallGuideModalProps {
  theme: AppTheme;
  isDarkMode: boolean;
  onClose: () => void;
}

function IOSInstallGuideModal({ theme, isDarkMode, onClose }: IOSInstallGuideModalProps) {
  const dialogRef = useDialogFocus();

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-install-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
        className={`w-full max-w-sm rounded-2xl border p-5 shadow-2xl space-y-4 ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="ios-install-title" className="text-base font-extrabold tracking-tight">
              Install on iPhone / iPad
            </h3>
            <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Run full-screen and keep lineups working offline at the courts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition ${
              isDarkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-2.5 text-sm">
          <li className="flex items-start gap-2.5">
            <span
              className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: theme.accent400, color: theme.accentText }}
            >
              1
            </span>
            <span>
              Tap the{' '}
              <span className="inline-flex items-center gap-1 font-bold">
                <Share className="w-3.5 h-3.5 inline" />
                Share
              </span>{' '}
              button in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: theme.accent400, color: theme.accentText }}
            >
              2
            </span>
            <span>
              Scroll down and tap <strong>Add to Home Screen</strong>.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <span
              className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: theme.accent400, color: theme.accentText }}
            >
              3
            </span>
            <span>
              Tap <strong>Add</strong> — launch anytime from your home screen, even without signal.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl text-sm font-extrabold transition active:scale-[0.99]"
          style={{
            backgroundColor: isDarkMode ? theme.accent400 : theme.dark900,
            color: isDarkMode ? theme.accentText : '#FFFFFF'
          }}
        >
          Got it
        </button>
      </div>
    </div>
  );
}

interface OfflineIndicatorProps {
  isDarkMode: boolean;
}

export function OfflineIndicator({ isDarkMode }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-3 rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold shadow-xs ${
        isDarkMode
          ? 'bg-amber-500/15 border-amber-400/40 text-amber-100'
          : 'bg-amber-50 border-amber-300 text-amber-950'
      }`}
    >
      <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" aria-hidden="true" />
      <span className="leading-snug">
        Offline Mode — Changes are saved on this device and will sync automatically when reconnected.
      </span>
    </div>
  );
}
