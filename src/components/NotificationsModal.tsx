import { useState } from 'react';
import type { AppTheme, UiStyles } from '../types';
import {
  formatRelativeTime,
  type NotificationPrefs,
  type NotificationSupportInfo,
  type RsvpActivityItem
} from '../utils/notifications';
import { useDialogFocus } from '../utils/uiHelpers';
import { Bell, Check, MessageSquare, RefreshCw, X } from './Icons';

export interface AppNotification {
  id: string;
  group: 'priority' | 'reminder';
  title: string;
  message: string;
  tone: 'accent' | 'amber' | 'neutral';
  badge?: string;
  actionLabel?: string;
  onAction?: () => void;
  isActionBusy?: boolean;
}

interface NotificationsModalProps {
  notifications: AppNotification[];
  rsvpActivity: RsvpActivityItem[];
  onOpenActivityItem: (item: RsvpActivityItem) => void;
  onClearRsvpActivity: () => void;
  notificationPrefs: NotificationPrefs;
  notificationSupport: NotificationSupportInfo;
  isSignedIn?: boolean;
  isBackgroundPushReady?: boolean;
  onEnablePushNotifications: () => void;
  onDisablePushNotifications: () => void;
  onUpdateNotificationPrefs: (patch: Partial<NotificationPrefs>) => void;
  onSendTestNotification: () => void;
  updateAvailable: boolean;
  isCheckingUpdate: boolean;
  lastUpdateCheckAt: number | null;
  onCheckForUpdates: () => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

function formatCheckTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return 'just now';
  }
}

export function NotificationsModal({
  notifications,
  rsvpActivity,
  onOpenActivityItem,
  onClearRsvpActivity,
  notificationPrefs,
  notificationSupport,
  isSignedIn = false,
  isBackgroundPushReady = false,
  onEnablePushNotifications,
  onDisablePushNotifications,
  onUpdateNotificationPrefs,
  onSendTestNotification,
  updateAvailable,
  isCheckingUpdate,
  lastUpdateCheckAt,
  onCheckForUpdates,
  onClose,
  isDarkMode,
  theme,
  ui
}: NotificationsModalProps) {
  const { cardSurface, subtleText, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const [showAlertPrefs, setShowAlertPrefs] = useState(false);

  const priorityItems = notifications.filter((n) => n.group === 'priority');
  const reminderItems = notifications.filter((n) => n.group === 'reminder');
  const totalBadgeCount = notifications.length + rsvpActivity.length;

  const isPushActive =
    notificationPrefs.enabled &&
    notificationSupport.supported &&
    notificationSupport.permission === 'granted';
  const isPushBlocked =
    notificationSupport.supported && notificationSupport.permission === 'denied';

  const renderNotificationCard = (item: AppNotification) => {
    const cardToneClass =
      item.tone === 'accent'
        ? isDarkMode
          ? 'bg-slate-900/90 border-slate-700/90'
          : 'bg-slate-50 border-slate-200'
        : item.tone === 'amber'
          ? isDarkMode
            ? 'bg-amber-500/10 border-amber-500/30'
            : 'bg-amber-50 border-amber-200'
          : isDarkMode
            ? 'bg-slate-900/60 border-slate-800'
            : 'bg-slate-50/80 border-slate-200/80';

    const dotColor =
      item.tone === 'accent'
        ? isDarkMode
          ? theme.accent400
          : theme.dark900
        : item.tone === 'amber'
          ? '#f59e0b'
          : isDarkMode
            ? '#94a3b8'
            : '#64748b';

    return (
      <div
        key={item.id}
        className={`rounded-2xl border p-3.5 transition ${cardToneClass}`}
        style={
          item.tone === 'accent'
            ? {
                borderColor: isDarkMode ? `${theme.accent400}55` : `${theme.dark900}33`
              }
            : undefined
        }
      >
        <div className="flex items-start gap-2.5">
          <span
            className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
            style={{ backgroundColor: dotColor }}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold leading-snug">{item.title}</h3>
              {item.badge && (
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 ${
                    item.tone === 'amber'
                      ? isDarkMode
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-amber-200/70 text-amber-900'
                      : isDarkMode
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </div>
            <p className={`text-xs mt-1 leading-relaxed ${subtleText}`}>{item.message}</p>
            {item.actionLabel && item.onAction && (
              <div className="mt-2.5">
                <button
                  type="button"
                  disabled={item.isActionBusy}
                  onClick={item.onAction}
                  {...btnProps(item.tone === 'accent' ? 'primary' : 'secondary', 'sm')}
                >
                  {item.isActionBusy && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{item.actionLabel}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderActivityCard = (item: RsvpActivityItem) => {
    const isDrop = item.kind === 'drop';
    const isNote = item.kind === 'note';
    const isReady = item.kind === 'ready';

    const cardToneClass = isDrop
      ? isDarkMode
        ? 'bg-rose-500/12 border-rose-500/35'
        : 'bg-rose-50 border-rose-200'
      : isNote
        ? isDarkMode
          ? 'bg-amber-500/10 border-amber-500/30'
          : 'bg-amber-50 border-amber-200'
        : isReady
          ? isDarkMode
            ? 'bg-emerald-500/10 border-emerald-500/30'
            : 'bg-emerald-50 border-emerald-200'
          : isDarkMode
            ? 'bg-slate-900/70 border-slate-800'
            : 'bg-slate-50/90 border-slate-200/80';

    const dotColor = isDrop
      ? '#f43f5e'
      : isNote
        ? '#f59e0b'
        : isReady
          ? '#10b981'
          : isDarkMode
            ? theme.accent400
            : theme.dark900;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onOpenActivityItem(item)}
        className={`w-full text-left rounded-2xl border p-3.5 transition active:scale-[0.99] hover:opacity-95 ${cardToneClass}`}
      >
        <div className="flex items-start gap-2.5">
          {isNote ? (
            <MessageSquare
              className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                isDarkMode ? 'text-amber-300' : 'text-amber-600'
              }`}
            />
          ) : (
            <span
              className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
              style={{ backgroundColor: dotColor }}
            />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold leading-snug truncate">{item.title}</h3>
              <span className={`text-[11px] font-semibold shrink-0 tabular-nums ${subtleText}`}>
                {formatRelativeTime(item.timestamp)}
              </span>
            </div>
            <p className={`text-xs mt-1 leading-relaxed break-words ${subtleText}`}>{item.message}</p>
            <span
              className={`inline-block mt-1.5 text-[11px] font-extrabold ${
                isDrop
                  ? isDarkMode
                    ? 'text-rose-300'
                    : 'text-rose-700'
                  : isDarkMode
                    ? 'text-slate-300'
                    : 'text-slate-700'
              }`}
            >
              {item.targetStep === 2 ? 'Open Lineup →' : 'View Roll Call →'}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center phone-landscape:items-center justify-center sm:p-4 phone-landscape:p-2"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-modal-title"
        className={`w-full sm:max-w-md phone-landscape:max-w-lg max-h-[min(85dvh,calc(100dvh-1.5rem))] flex flex-col rounded-t-3xl sm:rounded-2xl phone-landscape:rounded-2xl border shadow-2xl overflow-hidden outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDarkMode ? 'border-slate-800/80' : 'border-slate-200/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                isDarkMode ? 'bg-slate-800 text-slate-100' : 'bg-slate-100 text-slate-900'
              }`}
            >
              <Bell className="w-4 h-4" />
            </span>
            <h2
              id="notifications-modal-title"
              className="text-base font-bold tracking-tight truncate"
            >
              Notifications
            </h2>
            {totalBadgeCount > 0 && (
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0"
                style={{
                  backgroundColor: isDarkMode ? `${theme.accent400}22` : `${theme.dark900}14`,
                  color: isDarkMode ? theme.accent400 : theme.dark900
                }}
              >
                {totalBadgeCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Device Notification Controls */}
          <div
            className={`rounded-2xl border p-3.5 space-y-2.5 ${
              isDarkMode ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200/90'
            }`}
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-extrabold">Device Alerts</span>
                  {isPushActive && (
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                        isDarkMode
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" />
                      On
                    </span>
                  )}
                </div>
                <p className={`text-[11px] leading-snug mt-0.5 ${subtleText}`}>
                  {isPushActive
                    ? isBackgroundPushReady
                      ? 'Locked-phone & live alerts active for RSVPs, lineup drops & urgent tasks.'
                      : !isSignedIn
                        ? 'Live alerts active while open. Sign in with Google for locked-phone alerts.'
                        : 'Active for RSVPs, lineup drops & urgent match alerts.'
                    : isPushBlocked
                      ? 'Blocked in browser settings for this site.'
                      : notificationSupport.isIOSBrowserTab
                        ? 'Add to your iPhone Home Screen first to enable alerts.'
                        : !notificationSupport.supported
                          ? 'Not supported on this browser.'
                          : 'Get alerts for RSVPs, lineup drops & urgent tasks.'}
                </p>
              </div>
              {isPushActive ? (
                <button
                  type="button"
                  onClick={() => setShowAlertPrefs((v) => !v)}
                  {...btnProps('secondary', 'sm', 'shrink-0')}
                >
                  {showAlertPrefs ? 'Hide' : 'Manage'}
                </button>
              ) : notificationSupport.supported && !isPushBlocked && !notificationSupport.isIOSBrowserTab ? (
                <button
                  type="button"
                  onClick={onEnablePushNotifications}
                  {...btnProps('primary', 'sm', 'shrink-0')}
                >
                  Enable
                </button>
              ) : null}
            </div>

            {isPushActive && showAlertPrefs && (
              <div
                className={`pt-2.5 border-t space-y-2 ${
                  isDarkMode ? 'border-slate-800' : 'border-slate-200/80'
                }`}
              >
                {(
                  [
                    {
                      key: 'rsvpUpdates' as const,
                      label: 'Parent RSVPs & Changes',
                      desc: 'Confirmations, status changes & notes'
                    },
                    {
                      key: 'lineupDrops' as const,
                      label: 'Lineup-Breaking Drops',
                      desc: 'Assigned player switches to OUT or 1-hr only'
                    },
                    {
                      key: 'urgentReminders' as const,
                      label: 'Urgent Match Reminders',
                      desc: 'Daily ping within 48 hrs when tasks stay open'
                    }
                  ] as const
                ).map((item) => {
                  const checked = notificationPrefs[item.key];
                  return (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 cursor-pointer py-0.5"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-tight">{item.label}</span>
                        <span className={`block text-[11px] leading-snug ${subtleText}`}>{item.desc}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => onUpdateNotificationPrefs({ [item.key]: e.target.checked })}
                        className="w-4 h-4 rounded accent-[#0B192C] dark:accent-[#C4E62D] shrink-0 cursor-pointer"
                      />
                    </label>
                  );
                })}
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onSendTestNotification}
                    {...btnProps('secondary', 'sm')}
                  >
                    Send Test
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAlertPrefs(false);
                      onDisablePushNotifications();
                    }}
                    className={`text-xs font-bold px-2 py-1 rounded-lg transition ${
                      isDarkMode
                        ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/10'
                        : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                    }`}
                  >
                    Turn Off
                  </button>
                </div>
              </div>
            )}
          </div>

          {rsvpActivity.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${subtleText}`}>
                  Recent RSVP Activity
                </span>
                <button
                  type="button"
                  onClick={onClearRsvpActivity}
                  className={`text-[11px] font-bold transition ${
                    isDarkMode
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Clear
                </button>
              </div>
              <div className="space-y-2">{rsvpActivity.map(renderActivityCard)}</div>
            </section>
          )}

          {notifications.length === 0 && rsvpActivity.length === 0 ? (
            <div className="py-6 text-center flex flex-col items-center">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center mb-3 ${
                  isDarkMode ? 'bg-slate-800/80 text-slate-400' : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Bell className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold">You&apos;re all caught up</p>
              <p className={`text-xs mt-1 max-w-[260px] ${subtleText}`}>
                RSVPs, lineup alerts, and updates appear here.
              </p>
            </div>
          ) : (
            <>
              {priorityItems.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${subtleText}`}>
                      Action Needed
                    </span>
                    <span className={`text-[11px] font-semibold ${subtleText}`}>
                      {priorityItems.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {priorityItems.map(renderNotificationCard)}
                  </div>
                </section>
              )}

              {reminderItems.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${subtleText}`}>
                      Reminders
                    </span>
                    <span className={`text-[11px] font-semibold ${subtleText}`}>
                      {reminderItems.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {reminderItems.map(renderNotificationCard)}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer: manual update check */}
        <div
          className={`px-5 pt-3.5 pb-[calc(0.875rem+max(1.25rem,env(safe-area-inset-bottom)))] sm:pb-4 border-t flex items-center justify-between gap-3 shrink-0 ${
            isDarkMode ? 'border-slate-800/80 bg-slate-950/40' : 'border-slate-200/80 bg-slate-50/70'
          }`}
        >
          <span className={`text-xs truncate ${subtleText}`}>
            {updateAvailable
              ? 'New version ready to install'
              : lastUpdateCheckAt
                ? `Checked at ${formatCheckTime(lastUpdateCheckAt)}`
                : 'Checks automatically when online'}
          </span>
          {!updateAvailable && (
            <button
              type="button"
              disabled={isCheckingUpdate}
              onClick={onCheckForUpdates}
              {...btnProps('secondary', 'sm', 'shrink-0')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
              <span>{isCheckingUpdate ? 'Checking...' : 'Check Updates'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
