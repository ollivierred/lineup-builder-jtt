import type { AppTheme, Team, UiStyles } from '../types';
import { useDialogFocus } from '../utils/uiHelpers';
import { Calendar, Clock, Users, X } from './Icons';

interface MatchDayInfoSheetProps {
  team: Team;
  onClose: () => void;
  onOpenLineup?: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function MatchDayInfoSheet({
  team,
  onClose,
  onOpenLineup,
  isDarkMode,
  theme,
  ui
}: MatchDayInfoSheetProps) {
  const dialogRef = useDialogFocus(onClose);
  const { cardSurface, subtleText, borderLineClass, dividerClass, btnProps } = ui;
  const m = team.matchInfo;

  const inPlayers = team.players.filter((p) => p.status === 'in');
  const pendingPlayers = team.players.filter((p) => p.status === 'pending');
  const outPlayers = team.players.filter((p) => p.status === 'out');

  const assignedPlayerIds = new Set(
    team.courts
      .filter((c) => !c.isDefaulted)
      .flatMap((c) => c.slots)
      .filter(Boolean)
  );

  const sectionCard = isDarkMode
    ? 'bg-surface-dark border border-slate-800/90'
    : 'bg-slate-50/90 border border-slate-200/80';

  const renderPlayerRow = (
    player: Team['players'][number],
    tone: 'in' | 'pending' | 'out'
  ) => {
    const isAssigned = tone === 'in' && assignedPlayerIds.has(player.id);
    const windowLabel =
      player.availabilityWindow && player.availabilityWindow !== 'full'
        ? player.availabilityWindow
        : null;

    return (
      <div key={player.id} className="px-3.5 py-2.5 flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${
                tone === 'in'
                  ? 'bg-emerald-500'
                  : tone === 'pending'
                    ? 'bg-amber-400'
                    : 'bg-rose-400'
              }`}
            />
            <span className="text-sm font-bold truncate">{player.name}</span>
          </div>
          {player.rsvpNote?.trim() && (
            <p className={`text-xs mt-1 pl-4 leading-snug break-words ${subtleText}`}>
              &ldquo;{player.rsvpNote.trim()}&rdquo;
            </p>
          )}
        </div>
        <div className="shrink-0 flex items-center gap-1.5 text-xs font-bold tabular-nums">
          {windowLabel && (
            <span className={isDarkMode ? 'text-amber-300' : 'text-amber-700'}>
              {windowLabel}
            </span>
          )}
          {tone === 'in' && (
            <span
              className={
                isAssigned
                  ? isDarkMode
                    ? 'text-brand-lime'
                    : 'text-emerald-700'
                  : subtleText
              }
            >
              {isAssigned ? 'Lineup' : 'Sub'}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Match Info for ${team.name}`}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[86vh] flex flex-col rounded-t-3xl sm:rounded-3xl border shadow-2xl overflow-hidden ${cardSurface}`}
      >
        {/* Header */}
        <div className={`px-4 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${borderLineClass}`}>
          <div className="min-w-0">
            <h2
              id="matchday-info-sheet-title"
              className="text-base font-extrabold tracking-tight truncate"
            >
              {team.name}
            </h2>
            <p className={`text-xs font-medium truncate ${subtleText}`}>
              Match Info &amp; Squad Availability
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close match info"
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+max(0.75rem,env(safe-area-inset-bottom)))] space-y-4">
          {/* Match Details Summary */}
          <div className={`rounded-2xl p-3.5 space-y-2.5 ${sectionCard}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Calendar
                  className="w-4 h-4 shrink-0"
                  style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
                />
                <span className="text-sm font-extrabold truncate">
                  vs {m.opponent || 'Opponent TBD'}
                </span>
              </div>
              <span
                className="text-xs font-extrabold shrink-0"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                {m.homeAway || 'Home'}
              </span>
            </div>

            <div className={`text-xs space-y-1 tabular-nums ${subtleText}`}>
              <div>
                <span className="font-bold">Date:</span> {m.date || 'Date TBD'}
              </div>
              <div>
                <span className="font-bold">Location:</span> {m.location || 'Location TBD'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Check-in {m.checkInTime || 'TBD'}</span>
                </span>
                <span>Doubles {m.doublesTime || 'TBD'}</span>
                <span>Singles {m.singlesTime || 'TBD'}</span>
              </div>
            </div>
          </div>

          {/* Squad Availability (Read-Only, Zero Phone PII) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-1.5 text-xs font-bold">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Squad Availability</span>
              </div>
              <span className={`text-xs font-bold tabular-nums ${subtleText}`}>
                {inPlayers.length} IN · {pendingPlayers.length} ? · {outPlayers.length} OUT
              </span>
            </div>

            {inPlayers.length > 0 && (
              <div className="space-y-1">
                <div className={`px-1 text-xs font-bold ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                  Available ({inPlayers.length})
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${sectionCard} ${dividerClass}`}>
                  {inPlayers.map((p) => renderPlayerRow(p, 'in'))}
                </div>
              </div>
            )}

            {pendingPlayers.length > 0 && (
              <div className="space-y-1">
                <div className={`px-1 text-xs font-bold ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`}>
                  Pending ({pendingPlayers.length})
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${sectionCard} ${dividerClass}`}>
                  {pendingPlayers.map((p) => renderPlayerRow(p, 'pending'))}
                </div>
              </div>
            )}

            {outPlayers.length > 0 && (
              <div className="space-y-1">
                <div className={`px-1 text-xs font-bold ${subtleText}`}>
                  Out ({outPlayers.length})
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${sectionCard} ${dividerClass}`}>
                  {outPlayers.map((p) => renderPlayerRow(p, 'out'))}
                </div>
              </div>
            )}
          </div>
        </div>

        {onOpenLineup && (
          <div
            className={`px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t flex items-center justify-end gap-2 shrink-0 ${borderLineClass}`}
          >
            <button type="button" onClick={onClose} {...btnProps('secondary', 'sm')}>
              Close
            </button>
            <button type="button" onClick={onOpenLineup} {...btnProps('primary', 'sm')}>
              Open Lineup
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
