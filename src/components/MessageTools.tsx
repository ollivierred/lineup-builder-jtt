import { useState } from 'react';
import type { AppTheme, Player, UiStyles } from '../types';
import { buildSmsHref } from '../utils/teamHelpers';
import { Check, ChevronDown, ChevronRight, Copy, MessageSquare, Phone, Users } from './Icons';

const PLAYER_TAG_SPLIT_RE =
  /(\[<\s*First\s*Name\s*\/?>\]|<\s*First\s*Name\s*\/?>|\[First\s*Name\]|\[First\]|\{FirstName\}|\{First\}|\[<\s*Last\s*Name\s*\/?>\]|<\s*Last\s*Name\s*\/?>|\[Last\s*Name\]|\[Last\]|\{LastName\}|\{Last\}|\[<\s*Full\s*Name\s*\/?>\]|<\s*Full\s*Name\s*\/?>|\[Full\s*Name\]|\[Player\s*Name\]|\[Player\]|\[Name\]|<\s*Player\s*\/?>|<\s*Name\s*\/?>|\{FullName\}|\{PlayerName\}|\{Player\}|\{Name\})/gi;

function getTokenLabel(rawTag: string): string | null {
  if (/first/i.test(rawTag)) return 'First Name';
  if (/last/i.test(rawTag)) return 'Last Name';
  if (/full|player|name/i.test(rawTag)) return 'Full Name';
  return null;
}

interface HighlightedMessagePreviewProps {
  message: string;
  isDarkMode: boolean;
  theme: AppTheme;
  mutedSurface: string;
  className?: string;
}

export function HighlightedMessagePreview({
  message,
  isDarkMode,
  theme,
  mutedSurface,
  className = ''
}: HighlightedMessagePreviewProps) {
  const parts = String(message || '').split(PLAYER_TAG_SPLIT_RE);

  return (
    <div
      className={`p-3.5 rounded-xl border text-sm font-sans whitespace-pre-wrap break-words leading-relaxed ${mutedSurface} ${className}`}
    >
      {parts.map((part, idx) => {
        if (!part) return null;
        const isTag = idx % 2 === 1;
        if (!isTag) return <span key={idx}>{part}</span>;
        const label = getTokenLabel(part) || 'Player Name';
        return (
          <span
            key={idx}
            title="Auto-fills each player's name when texting"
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
  );
}

export interface PlayerContactEntry {
  player: Player;
  phones: string[];
  message: string;
  wasSent: boolean;
}

interface PlayerTextRowsProps {
  entries: PlayerContactEntry[];
  showPersonalizedCopy: boolean;
  onMarkSent: (playerId: string) => void;
  onCopyPersonalized: (player: Player, message: string) => void;
  tabletTwoCol?: boolean;
  isDarkMode: boolean;
  ui: UiStyles;
}

export function PlayerTextRows({
  entries,
  showPersonalizedCopy,
  onMarkSent,
  onCopyPersonalized,
  tabletTwoCol = false,
  isDarkMode,
  ui
}: PlayerTextRowsProps) {
  const { mutedSurface, subtleText, dividerClass, borderLineClass, btnProps } = ui;
  const [expandedPlayerId, setExpandedPlayerId] = useState<string | null>(null);

  const secondaryBtnClasses = btnProps('secondary', 'sm').className;
  const sentPillClasses = isDarkMode
    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 shadow-sm'
    : 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-sm';
  const splitBaseClasses = isDarkMode
    ? 'bg-slate-800 border-slate-700 text-slate-100 shadow-sm'
    : 'bg-white border-slate-200/90 text-slate-800 shadow-sm';
  const splitHoverClasses = isDarkMode ? 'hover:bg-slate-700/80' : 'hover:bg-slate-50';
  const splitDividerClasses = isDarkMode ? 'bg-slate-700' : 'bg-slate-200/90';
  const sentDividerClasses = isDarkMode ? 'bg-emerald-500/30' : 'bg-emerald-200';
  const drawerRowHover = isDarkMode ? 'hover:bg-slate-800/80 active:bg-slate-800' : 'hover:bg-slate-100/90 active:bg-slate-100';

  return (
    <div
      className={
        tabletTwoCol
          ? `divide-y md:divide-y-0 md:grid md:grid-cols-2 md:gap-x-6 md:items-start phone-landscape:block phone-landscape:divide-y lg:block lg:divide-y ${dividerClass}`
          : `divide-y ${dividerClass}`
      }
    >
      {entries.map(({ player: p, phones, message, wasSent }) => {
        const isMulti = phones.length > 1;
        const isExpanded = isMulti && expandedPlayerId === p.id;
        const groupSmsHref = buildSmsHref(phones, message);
        const extraCount = phones.length - 1;
        const groupLabel = phones.length === 2 ? 'Text Both' : `Text All (${phones.length})`;

        const toggleExpand = () => {
          setExpandedPlayerId((prev) => (prev === p.id ? null : p.id));
        };

        return (
          <div key={p.id} className={`py-2.5 ${tabletTwoCol ? `md:border-b phone-landscape:border-b-0 lg:border-b-0 ${borderLineClass}` : ''}`}>
            <div className="flex items-center justify-between gap-2">
              {isMulti ? (
                <button
                  type="button"
                  onClick={toggleExpand}
                  aria-expanded={isExpanded}
                  className="min-w-0 flex-1 text-left group"
                >
                  <div className="text-sm font-extrabold truncate group-hover:underline">{p.name}</div>
                  <div className={`text-xs font-medium tabular-nums truncate ${subtleText}`}>
                    {phones[0]} · +{extraCount} more
                  </div>
                </button>
              ) : (
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-extrabold truncate">{p.name}</div>
                  <div className={`text-xs font-medium tabular-nums truncate ${subtleText}`}>
                    {phones[0]}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                {showPersonalizedCopy && (
                  <button
                    type="button"
                    onClick={() => onCopyPersonalized(p, message)}
                    aria-label={`Copy personalized message for ${p.name}`}
                    title={`Copy message for ${p.name}`}
                    className={`w-[34px] h-[34px] rounded-full border shadow-sm inline-flex items-center justify-center transition active:scale-[0.98] shrink-0 ${
                      isDarkMode
                        ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700/80 hover:text-white'
                        : 'bg-white border-slate-200/90 text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}

                {isMulti ? (
                  <div
                    className={`min-h-[34px] inline-flex items-stretch rounded-full border overflow-hidden transition shrink-0 ${
                      wasSent ? sentPillClasses : splitBaseClasses
                    }`}
                  >
                    <a
                      href={groupSmsHref}
                      onClick={() => onMarkSent(p.id)}
                      aria-label={`Group text all ${phones.length} contacts for ${p.name}`}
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
                          ? `Hide individual phone numbers for ${p.name}`
                          : `Choose individual phone number for ${p.name}`
                      }
                      className={`inline-flex items-center justify-center px-2 py-1.5 transition ${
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
                    onClick={() => onMarkSent(p.id)}
                    aria-label={`Text ${p.name}'s parent`}
                    className={
                      wasSent
                        ? `min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full font-extrabold text-xs px-3 py-1.5 border shrink-0 transition ${sentPillClasses}`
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
                <a
                  href={groupSmsHref}
                  onClick={() => {
                    onMarkSent(p.id);
                    setExpandedPlayerId(null);
                  }}
                  aria-label={`${groupLabel} for ${p.name}`}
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
                    key={`${p.id}-contact-${nIdx}`}
                    href={buildSmsHref([num], message)}
                    onClick={() => {
                      onMarkSent(p.id);
                      setExpandedPlayerId(null);
                    }}
                    aria-label={`Text ${p.name} at ${num}`}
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
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
