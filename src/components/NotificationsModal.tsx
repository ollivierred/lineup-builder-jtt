import type { AppTheme, UiStyles } from '../types';
import { useDialogFocus } from '../utils/uiHelpers';
import { Bell, RefreshCw, X } from './Icons';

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
  const dialogRef = useDialogFocus();

  const priorityItems = notifications.filter((n) => n.group === 'priority');
  const reminderItems = notifications.filter((n) => n.group === 'reminder');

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

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-modal-title"
        className={`w-full sm:max-w-md max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden outline-none ${cardSurface}`}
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
            {notifications.length > 0 && (
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0"
                style={{
                  backgroundColor: isDarkMode ? `${theme.accent400}22` : `${theme.dark900}14`,
                  color: isDarkMode ? theme.accent400 : theme.dark900
                }}
              >
                {notifications.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition ${
              isDarkMode
                ? 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {notifications.length === 0 ? (
            <div className="py-8 text-center flex flex-col items-center">
              <div
                className={`w-12 h-12 rounded-full flex items-center justify-center mb-3 ${
                  isDarkMode ? 'bg-slate-800/80 text-slate-400' : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Bell className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold">You&apos;re all caught up</p>
              <p className={`text-xs mt-1 max-w-[250px] ${subtleText}`}>
                App updates, match-day readiness alerts, and team reminders will appear here.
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
