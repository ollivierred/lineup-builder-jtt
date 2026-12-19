import { useMemo, useRef, useState } from 'react';
import type { ReactNode, TouchEvent as ReactTouchEvent } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  CheckInTextMode,
  Player,
  PlayerStatus,
  Team,
  UiStyles
} from '../../types';
import { isTeamInPracticeMode } from '../../utils/teamHelpers';
import { ArrowRight, Check, MessageSquare, X } from '../Icons';
import { AvailabilitySlideToggle } from './CheckInControls';

interface SwipeablePlayerRowProps {
  onSwipeRight: () => void;
  onSwipeLeft: () => void;
  isDarkMode: boolean;
  borderLineClass: string;
  children: ReactNode;
}

function SwipeablePlayerRow({
  onSwipeRight,
  onSwipeLeft,
  isDarkMode,
  borderLineClass,
  children
}: SwipeablePlayerRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const startRef = useRef<{ x: number; y: number; locked: 'horizontal' | 'vertical' | null } | null>(null);
  const offsetRef = useRef(0);

  const handleTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, a')) return;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, locked: null };
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.3) {
        start.locked = 'horizontal';
        setIsSwiping(true);
      } else {
        start.locked = 'vertical';
        return;
      }
    }

    if (start.locked === 'horizontal') {
      const clamped = Math.max(-88, Math.min(88, dx));
      offsetRef.current = clamped;
      setOffsetX(clamped);
    }
  };

  const finishSwipe = () => {
    const start = startRef.current;
    startRef.current = null;
    const finalOffset = offsetRef.current;
    offsetRef.current = 0;
    setIsSwiping(false);
    setOffsetX(0);

    if (!start || start.locked !== 'horizontal') return;
    if (finalOffset >= 54) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore vibration restrictions
        }
      }
      onSwipeRight();
    } else if (finalOffset <= -54) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore vibration restrictions
        }
      }
      onSwipeLeft();
    }
  };

  const isInArmed = offsetX >= 54;
  const isOutArmed = offsetX <= -54;

  return (
    <div
      data-swipe-ignore="true"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={finishSwipe}
      onTouchCancel={() => {
        startRef.current = null;
        offsetRef.current = 0;
        setIsSwiping(false);
        setOffsetX(0);
      }}
      className={`relative overflow-hidden md:border-b phone-landscape:border-b lg:border-b-0 xl:border-b ${borderLineClass}`}
    >
      {offsetX !== 0 && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-xl flex items-center px-3.5 text-xs font-black uppercase tracking-wider transition-colors ${
            offsetX > 0
              ? isInArmed
                ? 'bg-emerald-500 text-white justify-start'
                : 'bg-emerald-500/75 text-white justify-start'
              : isOutArmed
                ? 'bg-rose-500 text-white justify-end'
                : 'bg-rose-500/75 text-white justify-end'
          }`}
        >
          {offsetX > 0 ? (
            <span className="inline-flex items-center gap-1">
              <Check className="w-4 h-4 shrink-0" />
              <span>IN</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <span>OUT</span>
              <X className="w-4 h-4 shrink-0" />
            </span>
          )}
        </div>
      )}
      <div
        style={offsetX !== 0 ? { transform: `translateX(${offsetX}px)` } : undefined}
        className={`relative py-3 md:py-3.5 phone-landscape:py-2 space-y-2 ${
          isSwiping ? '' : 'transition-transform duration-200 ease-out'
        } ${isDarkMode ? 'bg-surface-dark lg:bg-surface-dark-deep' : 'bg-white'}`}
      >
        {children}
      </div>
    </div>
  );
}

export interface CheckInPlayersSectionProps {
  activeTeam: Team;
  inCount: number;
  pendingCount: number;
  outCount: number;
  inPlayers: Player[];
  pendingPlayers: Player[];
  outPlayers: Player[];
  setPlayerStatus: (playerId: string, status: PlayerStatus) => void;
  onClearPlayerWindow: (playerId: string) => void;
  onClearPlayerNote: (playerId: string) => void;
  markAllStatus: (status: PlayerStatus) => void;
  setCheckInTextMode: (mode: CheckInTextMode) => void;
  setCheckInSubTab: (tab: CheckInSubTab) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function CheckInPlayersSection({
  activeTeam,
  inCount,
  pendingCount,
  outCount,
  inPlayers,
  pendingPlayers,
  outPlayers,
  setPlayerStatus,
  onClearPlayerWindow,
  onClearPlayerNote,
  markAllStatus,
  setCheckInTextMode,
  setCheckInSubTab,
  isDarkMode,
  theme,
  ui
}: CheckInPlayersSectionProps) {
  const { cardSurface, subtleText, dividerClass, borderLineClass, segmentedTrack, btnProps } = ui;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const [selectedSquadTag, setSelectedSquadTag] = useState<string>('all');

  const squadTagCounts = useMemo(() => {
    if (!isPractice) return [] as Array<{ tag: string; count: number }>;
    const counts = new Map<string, number>();
    activeTeam.players.forEach((p) => {
      if (!p.squadTag) return;
      p.squadTag
        .split(' · ')
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((tag) => {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        });
    });
    return [...counts.entries()].map(([tag, count]) => ({ tag, count }));
  }, [isPractice, activeTeam.players]);

  const activeFilterTag =
    selectedSquadTag !== 'all' && squadTagCounts.some((item) => item.tag === selectedSquadTag)
      ? selectedSquadTag
      : 'all';

  const displayedPlayers = useMemo(() => {
    if (!isPractice || activeFilterTag === 'all') return activeTeam.players;
    return activeTeam.players.filter((p) =>
      (p.squadTag || '')
        .split(' · ')
        .map((t) => t.trim())
        .includes(activeFilterTag)
    );
  }, [isPractice, activeFilterTag, activeTeam.players]);

  const noteCount = activeTeam.players.filter((p) => Boolean(p.rsvpNote)).length;

  return (
    <div
      className={`lg:flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-12 lg:divide-x ${dividerClass} ${
        isDarkMode ? 'lg:bg-surface-dark-deep' : 'lg:bg-white'
      }`}
    >
      {/* LEFT COLS: ROSTER AVAILABILITY MATRIX */}
      <section
        className={`lg:col-span-7 xl:col-span-8 w-full rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 xl:p-10 space-y-4 phone-landscape:space-y-2.5 ${cardSurface} lg:bg-transparent`}
      >
        <div className={`flex items-center justify-between gap-2 sm:gap-3 lg:pb-4 lg:border-b ${borderLineClass}`}>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] sm:text-base md:text-lg lg:text-xl font-black tracking-tight leading-tight">
              Player Availability
            </h2>
            <p className={`text-xs mt-0.5 tabular-nums truncate ${subtleText}`}>
              {inCount} IN · {pendingCount}{' '}
              <span className="sm:hidden">?</span>
              <span className="hidden sm:inline">Pending</span>
              {' '}· {outCount} OUT
              {noteCount > 0 && (
                <span className={isDarkMode ? ' text-amber-300 font-bold' : ' text-amber-700 font-bold'}>
                  {' '}· {noteCount} {noteCount === 1 ? 'note' : 'notes'}
                </span>
              )}
            </p>
            <p className={`lg:hidden text-[11px] mt-0.5 opacity-75 ${subtleText}`}>
              Swipe a player right for IN · left for OUT
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
            <span className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider ${subtleText}`}>
              All
            </span>
            <AvailabilitySlideToggle
              value={
                activeTeam.players.length > 0 && inCount === activeTeam.players.length
                  ? 'in'
                  : activeTeam.players.length > 0 && pendingCount === activeTeam.players.length
                    ? 'pending'
                    : activeTeam.players.length > 0 && outCount === activeTeam.players.length
                      ? 'out'
                      : null
              }
              onChange={markAllStatus}
              ariaLabel="Set availability for all players"
              targetName="all players"
              segmentedTrack={segmentedTrack}
              subtleText={subtleText}
            />
          </div>
        </div>

        {isPractice && squadTagCounts.length >= 2 && (
          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            role="tablist"
            aria-label="Filter players by former squad"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeFilterTag === 'all'}
              onClick={() => setSelectedSquadTag('all')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition shrink-0 ${
                activeFilterTag === 'all'
                  ? isDarkMode
                    ? 'bg-slate-200 text-slate-950'
                    : 'bg-slate-900 text-white'
                  : isDarkMode
                    ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
              }`}
            >
              All ({activeTeam.players.length})
            </button>
            {squadTagCounts.map(({ tag, count }) => {
              const selected = activeFilterTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSelectedSquadTag(tag)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition shrink-0 ${
                    selected
                      ? isDarkMode
                        ? 'bg-slate-200 text-slate-950'
                        : 'bg-slate-900 text-white'
                      : isDarkMode
                        ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {tag} ({count})
                </button>
              );
            })}
          </div>
        )}

        <div className={`divide-y md:divide-y-0 md:grid md:grid-cols-2 md:gap-x-6 phone-landscape:divide-y-0 phone-landscape:grid phone-landscape:grid-cols-2 phone-landscape:gap-x-4 lg:block lg:divide-y xl:grid xl:grid-cols-2 xl:divide-y-0 xl:gap-x-8 ${dividerClass}`}>
          {displayedPlayers.length === 0 ? (
            <p className={`py-6 text-center text-sm md:col-span-2 phone-landscape:col-span-2 ${subtleText}`}>
              No players on roster yet. Add players in Settings.
            </p>
          ) : (
            displayedPlayers.map((p) => {
              const statusAccentClass =
                p.status === 'in'
                  ? isDarkMode
                    ? 'bg-emerald-400'
                    : 'bg-emerald-500'
                  : p.status === 'out'
                    ? isDarkMode
                      ? 'bg-rose-400/55'
                      : 'bg-rose-400/65'
                    : 'bg-amber-400';

              return (
                <SwipeablePlayerRow
                  key={p.id}
                  onSwipeRight={() => setPlayerStatus(p.id, 'in')}
                  onSwipeLeft={() => setPlayerStatus(p.id, 'out')}
                  isDarkMode={isDarkMode}
                  borderLineClass={borderLineClass}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`w-1 self-stretch min-h-[24px] rounded-full shrink-0 transition-colors ${statusAccentClass}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className={`flex items-center gap-1.5 min-w-0 transition-opacity ${p.status === 'out' ? 'opacity-55' : ''}`}>
                          <span className="text-[15px] font-bold leading-snug break-words">{p.name}</span>
                          {p.gender && (
                            <span className={`text-xs font-bold shrink-0 ${subtleText}`}>
                              {p.gender}
                            </span>
                          )}
                        </div>
                        {p.status === 'in' && p.availabilityWindow && p.availabilityWindow !== 'full' && (
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onClearPlayerWindow(p.id)}
                              title="Tap to clear hour restriction (mark available both hours)"
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 transition ${
                                isDarkMode
                                  ? 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                                  : 'bg-sky-100 text-sky-800 hover:bg-sky-200/80'
                              }`}
                            >
                              {p.availabilityWindow} only ×
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <AvailabilitySlideToggle
                      value={p.status}
                      onChange={(nextStatus) => setPlayerStatus(p.id, nextStatus)}
                      ariaLabel={`Availability for ${p.name}`}
                      targetName={p.name}
                      segmentedTrack={segmentedTrack}
                      subtleText={subtleText}
                    />
                  </div>
                  {p.rsvpNote && (
                    <div
                      className={`ml-3.5 flex items-start justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs leading-snug ${
                        isDarkMode
                          ? 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                          : 'bg-amber-50 border-amber-200 text-amber-950'
                      }`}
                    >
                      <div className="flex items-start gap-1.5 min-w-0 flex-1">
                        <MessageSquare
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            isDarkMode ? 'text-amber-300' : 'text-amber-600'
                          }`}
                        />
                        <span className="font-semibold break-words">&ldquo;{p.rsvpNote}&rdquo;</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onClearPlayerNote(p.id)}
                        aria-label={`Dismiss note for ${p.name}`}
                        title="Dismiss note"
                        className={`w-6 h-6 -mr-1 -my-0.5 rounded-md inline-flex items-center justify-center shrink-0 transition ${
                          isDarkMode
                            ? 'text-amber-300/80 hover:text-amber-100 hover:bg-amber-400/20'
                            : 'text-amber-700/70 hover:text-amber-950 hover:bg-amber-200/70'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </SwipeablePlayerRow>
              );
            })
          )}
        </div>
      </section>

      {/* RIGHT COLS: DESKTOP ROLL-CALL DESK TOWER */}
      <aside
        className={`hidden lg:flex lg:col-span-5 xl:col-span-4 flex-col min-w-0 ${
          isDarkMode ? 'bg-surface-dark text-white' : 'bg-surface-muted-light text-slate-900'
        }`}
      >
        <div
          className={`px-6 py-4 border-b flex items-center justify-between gap-2 shrink-0 ${
            isDarkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <span
            className={`text-xs font-extrabold uppercase tracking-[0.14em] ${
              isDarkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            Check-In Summary
          </span>
          <span
            className={`text-xs font-bold tabular-nums ${
              isDarkMode ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {activeTeam.players.length} Roster
          </span>
        </div>

        <div className="flex-1 px-6 py-7 flex flex-col gap-6">
          <div className="space-y-2.5">
            <div className="flex items-baseline gap-2.5 tabular-nums">
              <span
                className="text-5xl font-black tracking-tight leading-none"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                {inCount}
              </span>
              <span
                className={`text-sm font-bold ${
                  isDarkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                of {activeTeam.players.length} available
              </span>
            </div>
            {activeTeam.players.length > 0 && (
              <div
                className={`h-2.5 rounded-full overflow-hidden flex ${
                  isDarkMode ? 'bg-white/10' : 'bg-slate-200'
                }`}
              >
                <div
                  className={isDarkMode ? 'bg-emerald-400 transition-all duration-200' : 'bg-emerald-600 transition-all duration-200'}
                  style={{ width: `${(inCount / activeTeam.players.length) * 100}%` }}
                />
                <div
                  className="bg-amber-400 transition-all duration-200"
                  style={{ width: `${(pendingCount / activeTeam.players.length) * 100}%` }}
                />
                <div
                  className={isDarkMode ? 'bg-rose-400 transition-all duration-200' : 'bg-rose-500 transition-all duration-200'}
                  style={{ width: `${(outCount / activeTeam.players.length) * 100}%` }}
                />
              </div>
            )}
          </div>

          <div
            className={`space-y-5 flex-1 border-t pt-5 ${
              isDarkMode ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            {[
              {
                label: 'Playing · IN',
                list: inPlayers,
                tone: isDarkMode ? 'text-emerald-400' : 'text-emerald-700'
              },
              {
                label: 'Waiting · ?',
                list: pendingPlayers,
                tone: isDarkMode ? 'text-amber-300' : 'text-amber-700'
              },
              {
                label: 'Unavailable · OUT',
                list: outPlayers,
                tone: isDarkMode ? 'text-rose-400' : 'text-rose-600'
              }
            ].map((group) => (
              <div key={group.label} className="space-y-1">
                <div className={`text-[11px] font-extrabold uppercase tracking-wider tabular-nums ${group.tone}`}>
                  {group.label} ({group.list.length})
                </div>
                {group.list.length === 0 ? (
                  <div className={`text-xs ${isDarkMode ? 'text-slate-500' : 'text-slate-400'}`}>None</div>
                ) : (
                  <div
                    className={`text-sm font-semibold leading-relaxed ${
                      isDarkMode ? 'text-slate-100' : 'text-slate-800'
                    }`}
                  >
                    {group.list.map((pl) => pl.name).join(' · ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          className={`px-6 py-4 border-t flex items-center justify-between gap-2 shrink-0 ${
            isDarkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <span
            className={`text-xs font-semibold truncate ${
              isDarkMode ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {pendingCount > 0 ? `${pendingCount} still waiting` : 'All responses in'}
          </span>
          <button
            type="button"
            onClick={() => {
              if (pendingCount > 0) setCheckInTextMode('followup');
              setCheckInSubTab('messages');
            }}
            {...btnProps('primary', 'sm', 'shrink-0')}
          >
            <span>{pendingCount > 0 ? `Follow Up (${pendingCount})` : 'Messages'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    </div>
  );
}
