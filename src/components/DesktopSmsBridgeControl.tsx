import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { UiStyles } from '../types';
import {
  BRIDGE_MSG_PONG,
  DESKTOP_SMS_BRIDGE_VERSION,
  type DesktopSmsPayload,
  downloadDesktopSmsExtensionZip,
  isDesktopBrowser,
  pingDesktopSmsBridge,
  readDetectedBridgeVersion,
  sendViaDesktopSmsBridge
} from '../utils/desktopSmsBridge';
import { useDialogFocus } from '../utils/uiHelpers';
import { Check, Copy, Download, MessageSquare, X } from './Icons';

export function useDesktopSmsBridge(showToast?: (msg: string) => void) {
  const [isDesktop] = useState<boolean>(() => isDesktopBrowser());
  const [bridgeVersion, setBridgeVersion] = useState<string | null>(() =>
    isDesktopBrowser() ? readDetectedBridgeVersion() : null
  );

  useEffect(() => {
    if (!isDesktop || typeof window === 'undefined') return;

    const syncFromDom = () => {
      const detected = readDetectedBridgeVersion();
      if (detected) setBridgeVersion(detected);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.type !== BRIDGE_MSG_PONG) return;
      const ver = typeof data.version === 'string' && data.version.trim()
        ? data.version.trim()
        : DESKTOP_SMS_BRIDGE_VERSION;
      setBridgeVersion(ver);
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('focus', pingDesktopSmsBridge);
    syncFromDom();
    pingDesktopSmsBridge();

    const retryTimer = window.setTimeout(() => {
      syncFromDom();
      pingDesktopSmsBridge();
    }, 600);

    return () => {
      window.clearTimeout(retryTimer);
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('focus', pingDesktopSmsBridge);
    };
  }, [isDesktop]);

  const sendViaGoogleMessages = async (payload: DesktopSmsPayload): Promise<boolean> => {
    const label = payload.recipientLabel || payload.phones[0] || 'contact';
    const result = await sendViaDesktopSmsBridge(payload);
    if (result.ok) {
      showToast?.(`Opening Google Messages for ${label}`);
      return true;
    }
    showToast?.(result.error || 'Message copied — paste into Google Messages');
    return false;
  };

  return {
    isDesktop,
    bridgeVersion,
    isConnected: Boolean(isDesktop && bridgeVersion),
    sendViaGoogleMessages
  };
}

interface DesktopSmsBridgeControlProps {
  isDarkMode: boolean;
  ui: UiStyles;
  showToast?: (msg: string) => void;
}

export function DesktopSmsBridgeControl({
  isDarkMode,
  ui,
  showToast
}: DesktopSmsBridgeControlProps) {
  const { isDesktop, bridgeVersion, isConnected } = useDesktopSmsBridge(showToast);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedExtensionsUrl, setCopiedExtensionsUrl] = useState(false);

  if (!isDesktop) return null;

  const { subtleText, borderLineClass, cardSurface, mutedSurface, btnProps } = ui;

  const handleDownload = () => {
    downloadDesktopSmsExtensionZip();
    showToast?.('Chrome extension downloaded — unzip & load in chrome://extensions');
  };

  const handleCopyExtensionsUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText('chrome://extensions')
        .then(() => {
          setCopiedExtensionsUrl(true);
          showToast?.('Copied chrome://extensions');
          window.setTimeout(() => setCopiedExtensionsUrl(false), 2000);
        })
        .catch(() => {});
    }
  };

  const hasUpdate = Boolean(
    isConnected && bridgeVersion && bridgeVersion !== DESKTOP_SMS_BRIDGE_VERSION
  );

  return (
    <>
      <div
        className={`hidden lg:flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs shrink-0 ${
          hasUpdate
            ? isDarkMode
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-amber-50/90 border-amber-200 text-amber-900'
            : isConnected
              ? isDarkMode
                ? 'bg-emerald-500/8 border-emerald-500/25 text-emerald-200'
                : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
              : `${mutedSurface} ${borderLineClass}`
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 ${
              hasUpdate
                ? 'bg-amber-400'
                : isConnected
                  ? 'bg-emerald-500'
                  : isDarkMode
                    ? 'bg-slate-500'
                    : 'bg-slate-400'
            }`}
          />
          <span className="font-bold truncate">
            {hasUpdate
              ? `Google Messages update available (v${DESKTOP_SMS_BRIDGE_VERSION})`
              : isConnected
                ? 'Google Messages connected — click Text to compose on desktop'
                : 'Text from desktop with Google Messages'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className={`text-xs font-extrabold underline underline-offset-2 shrink-0 transition hover:opacity-80 ${
            hasUpdate
              ? isDarkMode
                ? 'text-amber-300'
                : 'text-amber-800'
              : isConnected
                ? isDarkMode
                  ? 'text-emerald-300'
                  : 'text-emerald-800'
                : isDarkMode
                  ? 'text-slate-200'
                  : 'text-slate-800'
          }`}
        >
          {hasUpdate ? 'Update' : isConnected ? 'Manage' : 'Setup'}
        </button>
      </div>

      {isModalOpen && (
        <DesktopSmsBridgeModal
          isConnected={isConnected}
          hasUpdate={hasUpdate}
          bridgeVersion={bridgeVersion}
          isDarkMode={isDarkMode}
          cardSurface={cardSurface}
          mutedSurface={mutedSurface}
          subtleText={subtleText}
          borderLineClass={borderLineClass}
          btnProps={btnProps}
          copiedExtensionsUrl={copiedExtensionsUrl}
          onCopyExtensionsUrl={handleCopyExtensionsUrl}
          onDownload={handleDownload}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </>
  );
}

interface DesktopSmsBridgeModalProps {
  isConnected: boolean;
  hasUpdate: boolean;
  bridgeVersion: string | null;
  isDarkMode: boolean;
  cardSurface: string;
  mutedSurface: string;
  subtleText: string;
  borderLineClass: string;
  btnProps: UiStyles['btnProps'];
  copiedExtensionsUrl: boolean;
  onCopyExtensionsUrl: () => void;
  onDownload: () => void;
  onClose: () => void;
}

function DesktopSmsBridgeModal({
  isConnected,
  hasUpdate,
  bridgeVersion,
  isDarkMode,
  cardSurface,
  mutedSurface,
  subtleText,
  borderLineClass,
  btnProps,
  copiedExtensionsUrl,
  onCopyExtensionsUrl,
  onDownload,
  onClose
}: DesktopSmsBridgeModalProps) {
  const dialogRef = useDialogFocus(onClose);

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Google Messages Desktop Bridge Setup"
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] ${cardSurface}`}
      >
        <div className={`px-5 py-4 border-b flex items-start justify-between gap-3 ${borderLineClass}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 shrink-0 text-emerald-500" />
              <h2 className="text-base font-black tracking-tight">Google Messages Desktop Bridge</h2>
            </div>
            <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
              Send texts from your own phone number on desktop via Google Messages for Web.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup dialog"
            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 transition ${
              isDarkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
              hasUpdate
                ? isDarkMode
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
                : isConnected
                  ? isDarkMode
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : `${mutedSurface} ${borderLineClass}`
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  hasUpdate ? 'bg-amber-400' : isConnected ? 'bg-emerald-500' : 'bg-amber-400'
                }`}
              />
              <span>
                {hasUpdate
                  ? `Update available: v${bridgeVersion} → v${DESKTOP_SMS_BRIDGE_VERSION} (reuses existing group chats)`
                  : isConnected
                    ? `Connected (v${bridgeVersion || DESKTOP_SMS_BRIDGE_VERSION})`
                    : 'Extension not detected in this tab yet'}
              </span>
            </div>
            {isConnected && !hasUpdate && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onDownload}
              {...btnProps('primary', 'md', 'w-full justify-center')}
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>
                {hasUpdate
                  ? `Download Updated Extension (v${DESKTOP_SMS_BRIDGE_VERSION})`
                  : `Download Chrome Extension (.zip)`}
              </span>
            </button>
            <p className={`text-[11px] leading-relaxed ${subtleText}`}>
              {hasUpdate
                ? 'Unzip and replace your old extension folder, click the Reload icon on chrome://extensions, then refresh this tab.'
                : 'Runs 100% locally in Chrome — no third-party servers, and it always pauses so you can review the recipient and press Enter to send.'}
            </p>
          </div>

          <div className={`rounded-xl border p-4 space-y-3 ${mutedSurface} ${borderLineClass}`}>
            <div className="text-[11px] font-extrabold uppercase tracking-wider opacity-70">
              One-Time Chrome Install (~30 seconds)
            </div>
            <ol className="space-y-2.5 text-xs leading-relaxed">
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white dark:bg-slate-700 font-black text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  <strong className="font-extrabold">Unzip</strong> the downloaded file and keep the{' '}
                  <code className="font-mono text-[11px]">court-captain-messages-bridge</code> folder somewhere safe (like Documents).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white dark:bg-slate-700 font-black text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span className="flex-1 min-w-0">
                  Open{' '}
                  <button
                    type="button"
                    onClick={onCopyExtensionsUrl}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[11px] font-bold hover:opacity-80"
                  >
                    <span>chrome://extensions</span>
                    <Copy className="w-3 h-3" />
                  </button>{' '}
                  {copiedExtensionsUrl && (
                    <span className="text-emerald-500 font-bold">(copied) </span>
                  )}
                  in a new tab and switch on <strong className="font-extrabold">Developer mode</strong> (top right).
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white dark:bg-slate-700 font-black text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Click <strong className="font-extrabold">Load unpacked</strong> and select the unzipped folder.
                </span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-slate-900 text-white dark:bg-slate-700 font-black text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  4
                </span>
                <span>
                  Keep{' '}
                  <a
                    href="https://messages.google.com/web"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold underline underline-offset-2"
                  >
                    messages.google.com/web
                  </a>{' '}
                  signed in, then <strong className="font-extrabold">refresh this tab</strong>. Every{' '}
                  <strong className="font-extrabold">Text</strong> button will now open Google Messages pre-filled.
                </span>
              </li>
            </ol>
          </div>
        </div>

        <div className={`px-5 py-3 border-t flex items-center justify-end gap-2 ${borderLineClass}`}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            {...btnProps('secondary', 'sm')}
          >
            Refresh Tab
          </button>
          <button type="button" onClick={onClose} {...btnProps('primary', 'sm')}>
            Done
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
