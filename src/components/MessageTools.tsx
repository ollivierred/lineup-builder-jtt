import { useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import type { AppTheme, Player, UiStyles } from '../types';
import { buildSmsHref } from '../utils/teamHelpers';
import { useDesktopSmsBridge } from './DesktopSmsBridgeControl';
import { Check, ChevronDown, ChevronRight, Copy, Lock, MessageSquare, Phone, Users } from './Icons';

const PLAYER_TAG_SPLIT_RE =
  /(\[Personal\s*RSVP\s*Link\]|\[<\s*First\s*Name\s*\/?>\]|<\s*First\s*Name\s*\/?>|\[First\s*Name\]|\[First\]|\{FirstName\}|\{First\}|\[<\s*Last\s*Name\s*\/?>\]|<\s*Last\s*Name\s*\/?>|\[Last\s*Name\]|\[Last\]|\{LastName\}|\{Last\}|\[<\s*Full\s*Name\s*\/?>\]|<\s*Full\s*Name\s*\/?>|\[Full\s*Name\]|\[Player\s*Name\]|\[Player\]|\[Name\]|<\s*Player\s*\/?>|<\s*Name\s*\/?>|\{FullName\}|\{PlayerName\}|\{Player\}|\{Name\})/gi;

function getTokenLabel(rawTag: string): string | null {
  if (/rsvp\s*link/i.test(rawTag)) return 'Personal RSVP Link';
  if (/first/i.test(rawTag)) return 'First Name';
  if (/last/i.test(rawTag)) return 'Last Name';
  if (/full|player|name/i.test(rawTag)) return 'Full Name';
  return null;
}

export interface LockNoticeAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

interface MessageLockNoticeProps {
  message: string;
  actions: LockNoticeAction[];
  isDarkMode: boolean;
}

export function MessageLockNotice({ message, actions, isDarkMode }: MessageLockNoticeProps) {
  return (
    <div
      role="status"
      className={`rounded-xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0 ${
        isDarkMode
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          : 'bg-amber-50 border-amber-200/90 text-amber-950'
      }`}
    >
      <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
        <Lock
          className={`w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0 ${
            isDarkMode ? 'text-amber-300' : 'text-amber-700'
          }`}
        />
        <p className="text-xs font-bold leading-snug">{message}</p>
      </div>
      {actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-extrabold border transition active:scale-[0.98] whitespace-nowrap ${
                action.primary
                  ? isDarkMode
                    ? 'bg-amber-400 hover:bg-amber-300 border-amber-400 text-slate-950 shadow-xs'
                    : 'bg-amber-900 hover:bg-amber-950 border-amber-900 text-white shadow-xs'
                  : isDarkMode
                    ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/35 text-amber-200'
                    : 'bg-white hover:bg-amber-100/70 border-amber-300 text-amber-900 shadow-2xs'
              }`}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface HighlightedMessagePreviewProps {
  message: string;
  isDarkMode: boolean;
  theme: AppTheme;
  mutedSurface: string;
  borderLineClass?: string;
  footer?: ReactNode;
  className?: string;
}

export function HighlightedMessagePreview({
  message,
  isDarkMode,
  theme,
  mutedSurface,
  borderLineClass,
  footer,
  className = ''
}: HighlightedMessagePreviewProps) {
  const parts = String(message || '').split(PLAYER_TAG_SPLIT_RE);

  return (
    <div className={`rounded-xl border overflow-hidden ${mutedSurface} ${className}`}>
      <div className="p-3.5 text-sm font-sans whitespace-pre-wrap break-words leading-relaxed">
        {parts.map((part, idx) => {
          if (!part) return null;
          const isTag = idx % 2 === 1;
          if (!isTag) return <span key={idx}>{part}</span>;
          const label = getTokenLabel(part) || 'Player Name';
          return (
            <span
              key={idx}
              title={
                label === 'Personal RSVP Link'
                  ? "Auto-fills each parent's private 1-to-1 RSVP link"
                  : "Auto-fills each player's name when texting"
              }
              className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md text-xs font-extrabold leading-tight align-baseline"
              style={{
                backgroundColor: isDarkMode ? 'rgba(163, 230, 53, 0.16)' : 'rgba(163, 230, 53, 0.34)',
                color: isDarkMode ? theme.accent400 : theme.dark900
              }}
            >
              {label}
            </span>
          );
        })}
      </div>
      {footer && (
        <div
          className={`px-3.5 py-2.5 border-t flex items-center justify-end gap-2 ${
            borderLineClass || (isDarkMode ? 'border-slate-800' : 'border-slate-200/80')
          }`}
        >
          {footer}
        </div>
      )}
    </div>
  );
}

export interface PlayerContactEntry {
  entryKey?: string;
  displayName?: string;
  player: Player;
  players?: Player[];
  phones: string[];
  message: string;
  wasSent: boolean;
  disabled?: boolean;
  disabledReason?: string;
  statusNote?: string;
  statusTone?: 'default' | 'in' | 'out';
}

interface PlayerTextRowsProps {
  entries: PlayerContactEntry[];
  showPersonalizedCopy: boolean;
  onMarkSent: (entryKey: string) => void;
  onCopyPersonalized: (label: string, message: string, entryKey?: string) => void;
  disabled?: boolean;
  disabledReason?: string;
  tabletTwoCol?: boolean;
  foldCompleted?: boolean;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  ui: UiStyles;
}

export function PlayerTextRows({
  entries,
  showPersonalizedCopy,
  onMarkSent,
  onCopyPersonalized,
  disabled = false,
  disabledReason,
  tabletTwoCol = false,
  foldCompleted = false,
  showToast,
  isDarkMode,
  ui
}: PlayerTextRowsProps) {
  const { mutedSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const { isConnected: isDesktopBridgeConnected, sendViaGoogleMessages } =
    useDesktopSmsBridge(showToast);

  const handleSmsClick = (
    e: MouseEvent<HTMLAnchorElement>,
    rowKey: string,
    phones: string[],
    message: string,
    recipientLabel: string,
    closeDrawer = false
  ) => {
    onMarkSent(rowKey);
    if (closeDrawer) setExpandedRowKey(null);
    if (isDesktopBridgeConnected) {
      e.preventDefault();
      void sendViaGoogleMessages({ phones, message, recipientLabel });
    }
  };

  const secondaryBtnClasses = btnProps('secondary', 'sm').className;
  const sentPillClasses = isDarkMode
    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 shadow-sm'
    : 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-sm';
  const disabledPillClasses = isDarkMode
    ? 'bg-slate-800/50 border-slate-800 text-slate-500 cursor-not-allowed opacity-70'
    : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-80';
  const splitBaseClasses = isDarkMode
    ? 'bg-slate-800 border-slate-700 text-slate-100 shadow-sm'
    : 'bg-white border-slate-200/90 text-slate-800 shadow-sm';
  const splitHoverClasses = isDarkMode ? 'hover:bg-slate-700/80' : 'hover:bg-slate-50';
  const splitDividerClasses = isDarkMode ? 'bg-slate-700' : 'bg-slate-200/90';
  const sentDividerClasses = isDarkMode ? 'bg-emerald-500/30' : 'bg-emerald-200';
  const drawerRowHover = isDarkMode ? 'hover:bg-slate-800/80 active:bg-slate-800' : 'hover:bg-slate-100/90 active:bg-slate-100';

  const listContainerClass = tabletTwoCol
    ? `divide-y md:divide-y-0 md:grid md:grid-cols-2 md:gap-x-6 md:items-start phone-landscape:block phone-landscape:divide-y lg:block lg:divide-y ${dividerClass}`
    : `divide-y ${dividerClass}`;

  const renderContactRow = (entry: PlayerContactEntry) => {
    const {
      player: p,
      phones,
      message,
      wasSent,
      disabled: entryDisabled,
      disabledReason: entryDisabledReason,
      statusNote,
      statusTone
    } = entry;
    const rowKey = entry.entryKey || p.id;
    const rowName = entry.displayName || p.name;
    const isMulti = phones.length > 1;
    const isExpanded = isMulti && expandedRowKey === rowKey;
    const isRowDisabled = disabled || Boolean(entryDisabled);
    const rowDisabledReason = entryDisabled
      ? entryDisabledReason || 'Player has already responded'
      : disabledReason;
    const statusNoteToneClass =
      statusTone === 'in'
        ? isDarkMode
          ? 'text-emerald-400'
          : 'text-emerald-700'
        : subtleText;
    const groupSmsHref = buildSmsHref(phones, message);
    const extraCount = phones.length - 1;
    const groupLabel = phones.length === 2 ? 'Text Both' : `Text All (${phones.length})`;

    const toggleExpand = () => {
      setExpandedRowKey((prev) => (prev === rowKey ? null : rowKey));
    };

    return (
      <div
        key={rowKey}
        className={`py-2.5 ${tabletTwoCol ? `md:border-b phone-landscape:border-b-0 lg:border-b-0 ${borderLineClass}` : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          {isMulti ? (
            <button
              type="button"
              onClick={toggleExpand}
              aria-expanded={isExpanded}
              className={`min-w-0 flex-1 text-left group ${entryDisabled ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-extrabold truncate group-hover:underline">{rowName}</span>
                {statusNote && (
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${statusNoteToneClass}`}>
                    {statusNote}
                  </span>
                )}
              </div>
              <div className={`text-xs font-medium tabular-nums truncate ${subtleText}`}>
                {phones[0]} · +{extraCount} more
              </div>
            </button>
          ) : (
            <div className={`min-w-0 flex-1 ${entryDisabled ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm font-extrabold truncate">{rowName}</span>
                {statusNote && (
                  <span className={`text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${statusNoteToneClass}`}>
                    {statusNote}
                  </span>
                )}
              </div>
              <div className={`text-xs font-medium tabular-nums truncate ${subtleText}`}>
                {phones[0]}
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            {showPersonalizedCopy && (
              <button
                type="button"
                disabled={isRowDisabled}
                onClick={() => onCopyPersonalized(rowName, message, rowKey)}
                aria-label={`Copy personalized message for ${rowName}`}
                title={isRowDisabled ? rowDisabledReason || 'Mark details ready to enable copying' : `Copy message for ${rowName}`}
                className={`w-10 h-10 sm:w-[34px] sm:h-[34px] rounded-full border inline-flex items-center justify-center transition shrink-0 ${
                  isRowDisabled
                    ? disabledPillClasses
                    : isDarkMode
                      ? 'bg-slate-800 border-slate-700 text-slate-300 shadow-sm hover:bg-slate-700/80 hover:text-white active:scale-[0.98]'
                      : 'bg-white border-slate-200/90 text-slate-500 shadow-sm hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98]'
                }`}
              >
                <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            )}

            {isRowDisabled && isMulti ? (
              <div
                className={`min-h-[40px] sm:min-h-[34px] inline-flex items-stretch rounded-full border overflow-hidden transition shrink-0 ${
                  isDarkMode
                    ? 'bg-slate-800/50 border-slate-800 text-slate-500'
                    : 'bg-slate-100 border-slate-200 text-slate-400'
                }`}
              >
                <button
                  type="button"
                  disabled
                  aria-label={`Text ${rowName} (${entryDisabled ? statusNote || 'unavailable' : 'locked'})`}
                  title={rowDisabledReason || 'Mark details ready to enable texting'}
                  className="inline-flex items-center justify-center gap-1.5 pl-3 pr-2.5 py-1.5 text-xs font-extrabold cursor-not-allowed opacity-75"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>{wasSent ? 'Sent' : 'Text'}</span>
                </button>
                <span
                  aria-hidden="true"
                  className={`w-px self-stretch ${splitDividerClasses}`}
                />
                <button
                  type="button"
                  onClick={toggleExpand}
                  aria-expanded={isExpanded}
                  aria-label={
                    isExpanded
                      ? `Hide saved phone numbers for ${rowName}`
                      : `View all ${phones.length} saved phone numbers for ${rowName}`
                  }
                  title={isExpanded ? 'Hide numbers' : `View all ${phones.length} numbers`}
                  className={`inline-flex items-center justify-center px-2.5 sm:px-2 py-1.5 transition ${
                    isDarkMode
                      ? 'text-slate-300 hover:bg-slate-700/70'
                      : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            ) : isRowDisabled ? (
              <button
                type="button"
                disabled
                aria-label={`Text ${rowName} (${entryDisabled ? statusNote || 'unavailable' : 'locked'})`}
                title={rowDisabledReason || 'Mark details ready to enable texting'}
                className={`min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full font-extrabold text-xs px-3 py-1.5 border shrink-0 ${disabledPillClasses}`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{wasSent ? 'Sent' : 'Text'}</span>
              </button>
            ) : isMulti ? (
              <div
                className={`min-h-[40px] sm:min-h-[34px] inline-flex items-stretch rounded-full border overflow-hidden transition shrink-0 ${
                  wasSent ? sentPillClasses : splitBaseClasses
                }`}
              >
                <a
                  href={groupSmsHref}
                  onClick={(e) => handleSmsClick(e, rowKey, phones, message, rowName)}
                  aria-label={`Group text all ${phones.length} contacts for ${rowName}`}
                  className={`inline-flex items-center justify-center gap-1.5 pl-3 pr-2.5 py-1.5 text-xs font-extrabold transition ${
                    wasSent ? 'hover:opacity-85' : splitHoverClasses
                  }`}
                >
                  {wasSent ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Sent</span>
                    </>
                  ) : (
                    <>
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Text</span>
                    </>
                  )}
                </a>
                <span
                  aria-hidden="true"
                  className={`w-px self-stretch ${wasSent ? sentDividerClasses : splitDividerClasses}`}
                />
                <button
                  type="button"
                  onClick={toggleExpand}
                  aria-expanded={isExpanded}
                  aria-label={
                    isExpanded
                      ? `Hide individual phone numbers for ${rowName}`
                      : `Choose individual phone number for ${rowName}`
                  }
                  className={`inline-flex items-center justify-center px-2.5 sm:px-2 py-1.5 transition ${
                    wasSent ? 'hover:opacity-85' : splitHoverClasses
                  }`}
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            ) : (
              <a
                href={groupSmsHref}
                onClick={(e) => handleSmsClick(e, rowKey, phones, message, rowName)}
                aria-label={`Text ${rowName}'s parent`}
                className={
                  wasSent
                    ? `min-h-[40px] sm:min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full font-extrabold text-xs px-3 py-1.5 border shrink-0 transition ${sentPillClasses}`
                    : `${secondaryBtnClasses} shrink-0`
                }
              >
                {wasSent ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Sent</span>
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Text</span>
                  </>
                )}
              </a>
            )}
          </div>
        </div>

        {isExpanded && (
          <div className={`mt-2 rounded-xl border overflow-hidden divide-y ${borderLineClass} ${dividerClass} ${mutedSurface}`}>
            {isRowDisabled ? (
              <>
                <div
                  title={rowDisabledReason || 'Mark details ready to enable texting'}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs opacity-60 cursor-not-allowed"
                >
                  <span className="inline-flex items-center gap-2 font-extrabold min-w-0">
                    <Users className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{groupLabel}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${subtleText}`}>
                    {!entryDisabled && <Lock className="w-3 h-3" />}
                    <span>{entryDisabled ? statusNote || 'OUT' : 'Locked'}</span>
                  </span>
                </div>
                {phones.map((num, nIdx) => (
                  <div
                    key={`${rowKey}-contact-${nIdx}`}
                    title={rowDisabledReason || 'Mark details ready to enable texting'}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs opacity-70 cursor-not-allowed"
                  >
                    <span className="inline-flex items-center gap-2 font-semibold tabular-nums min-w-0">
                      <Phone className="w-3.5 h-3.5 shrink-0 opacity-65" />
                      <span className="truncate">{num}</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${subtleText}`}>
                      {!entryDisabled && <Lock className="w-3 h-3" />}
                      <span>{entryDisabled ? statusNote || 'OUT' : 'Locked'}</span>
                    </span>
                  </div>
                ))}
              </>
            ) : (
              <>
                <a
                  href={groupSmsHref}
                  onClick={(e) => handleSmsClick(e, rowKey, phones, message, rowName, true)}
                  aria-label={`${groupLabel} for ${rowName}`}
                  className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition ${drawerRowHover}`}
                >
                  <span className="inline-flex items-center gap-2 font-extrabold min-w-0">
                    <Users className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{groupLabel}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${subtleText}`}>
                    <span>Group</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </a>
                {phones.map((num, nIdx) => (
                  <a
                    key={`${rowKey}-contact-${nIdx}`}
                    href={buildSmsHref([num], message)}
                    onClick={(e) => handleSmsClick(e, rowKey, [num], message, rowName, true)}
                    aria-label={`Text ${rowName} at ${num}`}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition ${drawerRowHover}`}
                  >
                    <span className="inline-flex items-center gap-2 font-semibold tabular-nums min-w-0">
                      <Phone className="w-3.5 h-3.5 shrink-0 opacity-65" />
                      <span className="truncate">{num}</span>
                    </span>
                    <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${subtleText}`}>
                      <span>Text</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </a>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  if (!foldCompleted) {
    return <div className={listContainerClass}>{entries.map(renderContactRow)}</div>;
  }

  const activeEntries = entries.filter((entry) => !entry.wasSent && !entry.disabled);
  const completedEntries = entries.filter((entry) => entry.wasSent || Boolean(entry.disabled));
  const sentOnlyCount = completedEntries.filter((entry) => entry.wasSent && !entry.disabled).length;
  const respondedCount = completedEntries.filter((entry) => Boolean(entry.disabled)).length;

  const completedLabel =
    sentOnlyCount > 0 && respondedCount > 0
      ? `Sent & Responded (${completedEntries.length})`
      : sentOnlyCount > 0
        ? `Sent (${completedEntries.length})`
        : `Already Responded (${completedEntries.length})`;

  return (
    <div className="space-y-1">
      {activeEntries.length > 0 ? (
        <div className={listContainerClass}>{activeEntries.map(renderContactRow)}</div>
      ) : completedEntries.length > 0 ? (
        <div
          className={`py-3 flex items-center gap-2 text-xs font-bold ${
            isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
          }`}
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>
            {sentOnlyCount > 0 && respondedCount === 0
              ? 'All contacts texted'
              : respondedCount > 0 && sentOnlyCount === 0
                ? 'Everyone has already responded'
                : 'All contacts texted or responded'}
          </span>
        </div>
      ) : null}

      {completedEntries.length > 0 && (
        <div className={activeEntries.length > 0 ? `pt-2 border-t ${borderLineClass}` : ''}>
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            aria-expanded={showCompleted}
            className={`w-full min-h-[42px] -mx-2 px-2 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left transition ${
              isDarkMode ? 'hover:bg-slate-800/60' : 'hover:bg-slate-100/80'
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Check
                className={`w-3.5 h-3.5 shrink-0 ${
                  isDarkMode ? 'text-emerald-400' : 'text-emerald-600'
                }`}
              />
              <span className={`text-xs font-extrabold uppercase tracking-[0.06em] tabular-nums truncate ${subtleText}`}>
                {completedLabel}
              </span>
            </span>
            <span className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${subtleText}`}>
              <span>{showCompleted ? 'Hide' : 'Show'}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-150 ${
                  showCompleted ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {showCompleted && (
            <div className={`mt-1 ${listContainerClass}`}>
              {completedEntries.map(renderContactRow)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
