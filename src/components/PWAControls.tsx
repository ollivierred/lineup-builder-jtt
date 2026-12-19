import { useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AppTheme } from '../types';
import { useDialogFocus } from '../utils/uiHelpers';
import { Check, ChevronRight, Download, Share, X } from './Icons';

interface PWAInstallButtonProps {
  theme: AppTheme;
  isDarkMode: boolean;
  onInstalled?: () => void;
  hideWhenInstalled?: boolean;
}

interface DesktopPlatformInfo {
  isAndroid: boolean;
  isDesktop: boolean;
  isMac: boolean;
  isWindows: boolean;
  isMacSafari: boolean;
}

function getDesktopPlatformInfo(isIOS: boolean): DesktopPlatformInfo {
  if (typeof navigator === 'undefined') {
    return {
      isAndroid: false,
      isDesktop: false,
      isMac: false,
      isWindows: false,
      isMacSafari: false
    };
  }
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const isAndroid = /android/i.test(ua);
  const isDesktop = !isIOS && !isAndroid;
  const isMac = isDesktop && (/mac/i.test(platform) || /macintosh|mac os x/i.test(ua));
  const isWindows = isDesktop && (/win/i.test(platform) || /windows/i.test(ua));
  const isMacSafari =
    isMac && /safari/i.test(ua) && !/chrome|crios|chromium|edg|opr|firefox|fxios/i.test(ua);
  return { isAndroid, isDesktop, isMac, isWindows, isMacSafari };
}

export function PWAInstalledFooter({ isDarkMode }: { isDarkMode: boolean }) {
  const { isInstalled, isIOS } = usePWAInstall();
  const isOnline = useOnlineStatus();

  if (!isInstalled) {
    return null;
  }

  const { isDesktop } = getDesktopPlatformInfo(isIOS);

  return (
    <div
      className={`pt-1 pb-0.5 px-2 flex items-center justify-center gap-1.5 text-xs ${
        isDarkMode ? 'text-slate-400' : 'text-slate-500'
      }`}
    >
      <Check className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
      <span className="truncate">
        {isOnline
          ? isDesktop
            ? 'Installed as desktop app · Offline ready'
            : 'Installed on home screen · Offline ready'
          : 'Installed · Offline until reconnected'}
      </span>
    </div>
  );
}

export function PWAInstallButton({
  theme,
  isDarkMode,
  onInstalled,
  hideWhenInstalled = false
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [showGuide, setShowGuide] = useState(false);
  const platformInfo = getDesktopPlatformInfo(isIOS);

  if (isInstalled) {
    if (hideWhenInstalled) {
      return null;
    }

    if (platformInfo.isDesktop) {
      return (
        <>
          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
              isDarkMode
                ? 'hover:bg-slate-800/60 active:bg-slate-800'
                : 'hover:bg-slate-50 active:bg-slate-100/80'
            }`}
          >
            <Check className="w-5 h-5 shrink-0 text-emerald-500" />
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold truncate">App Installed</div>
              <div className={`text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {isOnline
                  ? 'Tap to pin shortcut to desktop, Dock, or taskbar'
                  : 'Installed · Offline until reconnected'}
              </div>
            </div>
            <ChevronRight
              className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}
            />
          </button>

          {showGuide && (
            <InstallGuideModal
              isIOS={isIOS}
              isInstalled={true}
              platformInfo={platformInfo}
              theme={theme}
              isDarkMode={isDarkMode}
              onClose={() => setShowGuide(false)}
            />
          )}
        </>
      );
    }

    return (
      <div className="w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left">
        <Check className="w-5 h-5 shrink-0 text-emerald-500" />
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-semibold truncate">App Installed</div>
          <div className={`text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {isOnline
              ? 'Installed on home screen · Offline ready'
              : 'Installed · Offline until reconnected'}
          </div>
        </div>
        <span
          className={`text-xs font-bold shrink-0 ${
            isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
          }`}
        >
          Active
        </span>
      </div>
    );
  }

  const handleActionClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onInstalled?.();
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleActionClick}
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
          <div className="text-[15px] font-semibold truncate">
            {isIOS
              ? 'Install on iPhone / iPad'
              : platformInfo.isMac
                ? 'Install on Mac'
                : platformInfo.isWindows
                  ? 'Install on Windows'
                  : 'Install App'}
          </div>
          <div className={`text-xs truncate ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {platformInfo.isDesktop
              ? 'Install & keep on your desktop, Dock, or taskbar'
              : 'Add to home screen for offline courtside access'}
          </div>
        </div>
        <ChevronRight
          className={`w-4 h-4 shrink-0 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}
        />
      </button>

      {showGuide && (
        <InstallGuideModal
          isIOS={isIOS}
          isInstalled={false}
          platformInfo={platformInfo}
          theme={theme}
          isDarkMode={isDarkMode}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

interface InstallGuideModalProps {
  isIOS: boolean;
  isInstalled: boolean;
  platformInfo: DesktopPlatformInfo;
  theme: AppTheme;
  isDarkMode: boolean;
  onClose: () => void;
}

function InstallGuideModal({
  isIOS,
  isInstalled,
  platformInfo,
  theme,
  isDarkMode,
  onClose
}: InstallGuideModalProps) {
  const dialogRef = useDialogFocus(onClose);
  const { isAndroid, isDesktop, isMac, isWindows, isMacSafari } = platformInfo;
  const isEmbedded =
    typeof window !== 'undefined' && window.self !== window.top;

  const title = isIOS
    ? 'Install on iPhone / iPad'
    : isAndroid
      ? 'Install on Android'
      : isMac
        ? isInstalled
          ? 'Keep on Your Mac'
          : 'Install & Keep on Mac'
        : isWindows
          ? isInstalled
            ? 'Keep on Your Desktop'
            : 'Install & Keep on Windows'
          : isInstalled
            ? 'Keep on Your Desktop'
            : 'Install on Desktop';

  const subtitle = isDesktop
    ? 'Desktop browsers install web apps to your app launcher instead of your Desktop automatically—pin it so it stays after you close the window.'
    : 'Run full-screen and keep lineups working offline at the courts.';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 phone-landscape:p-2"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-install-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm phone-landscape:max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border p-5 phone-landscape:p-4 shadow-2xl space-y-4 phone-landscape:space-y-3 outline-none ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="pwa-install-title" className="text-base font-extrabold tracking-tight">
              {title}
            </h3>
            <p className={`text-xs mt-0.5 leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className={`w-9 h-9 rounded-full border shadow-sm inline-flex items-center justify-center shrink-0 transition active:scale-[0.98] ${
              isDarkMode
                ? 'bg-slate-800 hover:bg-slate-700/80 border-slate-700 text-slate-100'
                : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-800'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isEmbedded && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-medium leading-snug ${
              isDarkMode
                ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            Open the live app link directly in Chrome, Edge, or Safari (outside the preview) to install permanently.
          </div>
        )}

        {isIOS ? (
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
        ) : isAndroid ? (
          <ol className="space-y-2.5 text-sm">
            <li className="flex items-start gap-2.5">
              <span
                className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                1
              </span>
              <span>
                Tap the <strong>⋮</strong> menu in the top-right corner of Chrome.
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
                Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.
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
                Tap <strong>Install</strong> — launch from your home screen with offline support.
              </span>
            </li>
          </ol>
        ) : isMac ? (
          <ol className="space-y-2.5 text-sm">
            {!isInstalled && (
              <li className="flex items-start gap-2.5">
                <span
                  className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                >
                  1
                </span>
                <span>
                  {isMacSafari ? (
                    <>
                      In Safari&apos;s top menu bar, click <strong>File → Add to Dock…</strong> (macOS Sonoma or later), then click <strong>Add</strong>.
                    </>
                  ) : (
                    <>
                      Click the <strong>Install</strong> icon on the right side of the address bar (or browser menu → <strong>Cast, save, and share → Install Court Captain</strong>).
                    </>
                  )}
                </span>
              </li>
            )}
            <li className="flex items-start gap-2.5">
              <span
                className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {isInstalled ? 1 : 2}
              </span>
              <span>
                <strong>Keep in your Dock:</strong> While Court Captain is open, right-click its Dock icon and choose <strong>Options → Keep in Dock</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span
                className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {isInstalled ? 2 : 3}
              </span>
              <span>
                <strong>Add to your Desktop:</strong> Open Finder → <strong>Applications → {isMacSafari ? 'Court Captain' : 'Chrome Apps'}</strong> (or <strong>Edge Apps</strong>) and drag <strong>Court Captain</strong> onto your Desktop.
              </span>
            </li>
          </ol>
        ) : isWindows ? (
          <ol className="space-y-2.5 text-sm">
            {!isInstalled && (
              <li className="flex items-start gap-2.5">
                <span
                  className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                >
                  1
                </span>
                <span>
                  Click the <strong>Install</strong> icon on the right side of your address bar (or open the browser menu → <strong>Install Court Captain</strong>).
                </span>
              </li>
            )}
            <li className="flex items-start gap-2.5">
              <span
                className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {isInstalled ? 1 : 2}
              </span>
              <span>
                <strong>Pin to Taskbar:</strong> While Court Captain is open, right-click its icon in the Taskbar and select <strong>Pin to taskbar</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span
                className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {isInstalled ? 2 : 3}
              </span>
              <span>
                <strong>Create a Desktop icon:</strong> Open{' '}
                <span className="font-mono text-xs font-bold">chrome://apps</span> (or{' '}
                <span className="font-mono text-xs font-bold">edge://apps</span>), right-click{' '}
                <strong>Court Captain</strong>, and choose <strong>Create shortcuts… → Desktop</strong>.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-sm">
            {!isInstalled && (
              <li className="flex items-start gap-2.5">
                <span
                  className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                  style={{ backgroundColor: theme.accent400, color: theme.accentText }}
                >
                  1
                </span>
                <span>
                  Click the <strong>Install</strong> icon in your browser&apos;s address bar or choose <strong>Install Court Captain</strong> from the browser menu.
                </span>
              </li>
            )}
            <li className="flex items-start gap-2.5">
              <span
                className="w-5 h-5 rounded-full text-xs font-black flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {isInstalled ? 1 : 2}
              </span>
              <span>
                Right-click the open app icon in your taskbar/dock to <strong>Pin</strong> it, or open{' '}
                <span className="font-mono text-xs font-bold">chrome://apps</span> to create a Desktop shortcut.
              </span>
            </li>
          </ol>
        )}

        {isDesktop && (
          <p
            className={`rounded-xl border px-3 py-2 text-[11px] font-medium leading-snug ${
              isDarkMode
                ? 'bg-slate-800/70 border-slate-700/80 text-slate-300'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            Install in your normal browser profile—Guest or Incognito windows remove installed web apps when closed.
          </p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[42px] px-4 py-2 rounded-full border border-transparent shadow-sm text-sm font-extrabold transition hover:brightness-95 active:scale-[0.98]"
          style={
            isDarkMode
              ? { backgroundColor: theme.accent400, color: theme.accentText }
              : { backgroundColor: theme.dark900, color: theme.accent400 }
          }
        >
          Got it
        </button>
      </div>
    </div>
  );
}

interface OfflineIndicatorProps {
  isDarkMode: boolean;
  edgeToEdgeDesktop?: boolean;
}

export function OfflineIndicator({ isDarkMode, edgeToEdgeDesktop = false }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-3 rounded-xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold shadow-xs ${
        edgeToEdgeDesktop ? 'lg:mb-0 lg:rounded-none lg:border-x-0 lg:border-t-0 lg:px-6' : ''
      } ${
        isDarkMode
          ? 'bg-amber-500/15 border-amber-400/40 text-amber-100'
          : 'bg-amber-50 border-amber-300 text-amber-950'
      }`}
    >
      <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" aria-hidden="true" />
      <span className="leading-snug">
        Offline — changes save locally and sync when you reconnect.
      </span>
    </div>
  );
}
