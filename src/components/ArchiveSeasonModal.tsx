import { useMemo, useState } from 'react';
import type { AppTheme, MatchHistoryEntry, Team, UiStyles } from '../types';
import {
  computeScorecardTotals,
  computeSeasonRecord,
  formatLoggedAttribution,
  getDefaultSeasonLabel,
  teamHasLoggableActivity
} from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import { Archive, Check, X } from './Icons';

export interface ArchiveSeasonOptions {
  seasonLabel: string;
  logUnloggedBeforeArchive: boolean;
}

interface ArchiveSeasonModalProps {
  teams: Team[];
  selectedTeamIds: Set<string>;
  setSelectedTeamIds: (ids: Set<string>) => void;
  toggleTeamSelection: (teamId: string) => void;
  sessionLoggedTeamIds: Set<string>;
  loggedMatchByTeamId?: Record<string, MatchHistoryEntry>;
  currentUserUid?: string | null;
  onConfirmArchive: (options: ArchiveSeasonOptions) => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ArchiveSeasonModal({
  teams,
  selectedTeamIds,
  setSelectedTeamIds,
  toggleTeamSelection,
  sessionLoggedTeamIds,
  loggedMatchByTeamId,
  currentUserUid,
  onConfirmArchive,
  onClose,
  isDarkMode,
  theme,
  ui
}: ArchiveSeasonModalProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, borderLineClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);

  const defaultLabel = useMemo(() => getDefaultSeasonLabel(), []);
  const [seasonLabel, setSeasonLabel] = useState(defaultLabel);
  const [logUnloggedBeforeArchive, setLogUnloggedBeforeArchive] = useState(true);

  const selectedTeams = teams.filter((t) => selectedTeamIds.has(t.id));
  const unloggedTeams = selectedTeams.filter(
    (t) =>
      !sessionLoggedTeamIds.has(t.id) &&
      !loggedMatchByTeamId?.[t.id] &&
      teamHasLoggableActivity(t)
  );
  const willLog = logUnloggedBeforeArchive && unloggedTeams.length > 0;
  const cleanLabel = seasonLabel.trim() || defaultLabel;

  const canConfirm = selectedTeams.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center phone-landscape:items-center justify-center p-3 pb-[calc(0.75rem+max(1.25rem,env(safe-area-inset-bottom)))] sm:pb-3 phone-landscape:pb-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-season-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`w-full max-w-md phone-landscape:max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-3xl phone-landscape:rounded-2xl border shadow-2xl p-5 phone-landscape:p-4 space-y-4 phone-landscape:space-y-3 outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${
                isDarkMode ? 'bg-slate-800 text-slate-100' : 'bg-slate-100 text-slate-800'
              }`}
            >
              <Archive className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="archive-season-title" className="text-lg font-black tracking-tight">
                End &amp; Archive Season
              </h2>
              <p className={`text-xs sm:text-sm mt-0.5 leading-snug ${subtleText}`}>
                Save this season&apos;s record &amp; player stats to Past Seasons and remove the finished{' '}
                {selectedTeams.length === 1 ? 'team' : 'teams'}.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" {...btnProps('secondary', 'icon')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        {teams.length > 1 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
                Teams to Archive
              </span>
              <button
                type="button"
                onClick={() => setSelectedTeamIds(new Set(teams.map((t) => t.id)))}
                {...btnProps('secondary', 'sm')}
              >
                Select All
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {teams.map((t) => {
                const sel = selectedTeamIds.has(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => toggleTeamSelection(t.id)}
                    {...btnProps(sel ? 'primary' : 'secondary', 'sm')}
                  >
                    <span>{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SEASON LABEL */}
        <label className="block space-y-1.5">
          <span className={`block text-xs font-extrabold uppercase tracking-wide ${subtleText}`}>
            Season Label
          </span>
          <input
            type="text"
            maxLength={60}
            value={seasonLabel}
            onChange={(e) => setSeasonLabel(e.target.value)}
            placeholder={defaultLabel}
            className={`w-full rounded-xl border px-3 py-2.5 text-sm font-bold ${inputSurface}`}
          />
        </label>

        {/* OPTIONAL LOG UNLOGGED FINAL MATCH */}
        {unloggedTeams.length > 0 ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={logUnloggedBeforeArchive}
            onClick={() => setLogUnloggedBeforeArchive((v) => !v)}
            className={`w-full text-left rounded-2xl border p-3.5 flex items-start gap-3 transition ${mutedSurface}`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                logUnloggedBeforeArchive
                  ? 'border-transparent'
                  : isDarkMode
                    ? 'border-slate-600 bg-slate-900'
                    : 'border-slate-300 bg-white'
              }`}
              style={
                logUnloggedBeforeArchive
                  ? {
                      backgroundColor: isDarkMode ? theme.accent400 : theme.dark900,
                      color: isDarkMode ? theme.accentText : '#FFFFFF'
                    }
                  : undefined
              }
            >
              {logUnloggedBeforeArchive && <Check className="w-3.5 h-3.5" />}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-extrabold leading-tight">
                Log final unlogged {unloggedTeams.length === 1 ? 'match' : 'matches'} before archiving
              </div>
              <div className={`text-xs space-y-0.5 ${subtleText}`}>
                {unloggedTeams.map((t) => {
                  const sc = computeScorecardTotals(t);
                  const resultTag =
                    sc.ourGames > sc.oppGames ? 'W' : sc.ourGames < sc.oppGames ? 'L' : 'T';
                  const scoreText = sc.hasAnyScore
                    ? `${sc.ourGames}–${sc.oppGames} (${resultTag})`
                    : 'Lineup & participation';
                  return (
                    <div key={t.id} className="truncate tabular-nums">
                      {teams.length > 1 ? `${t.name}` : t.matchInfo.date || 'Current match'}
                      {t.matchInfo.opponent ? ` vs ${t.matchInfo.opponent}` : ''} · {scoreText}
                    </div>
                  );
                })}
              </div>
            </div>
          </button>
        ) : (
          selectedTeams.length > 0 && (
            <div
              className={`rounded-2xl border px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold ${
                isDarkMode
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {selectedTeams.length === 1 && loggedMatchByTeamId?.[selectedTeams[0].id]
                  ? `${formatLoggedAttribution(loggedMatchByTeamId[selectedTeams[0].id], currentUserUid)} — ready to archive.`
                  : 'All completed matches are logged and ready to archive.'}
              </span>
            </div>
          )
        )}

        {/* ARCHIVE SUMMARY */}
        {selectedTeams.length > 0 && (
          <div className={`rounded-2xl border p-3.5 text-xs space-y-2 ${borderLineClass} ${mutedSurface}`}>
            <div className="font-extrabold text-[13px]">
              What gets archived into &ldquo;{cleanLabel}&rdquo;:
            </div>
            <div className={`space-y-1 ${subtleText}`}>
              {selectedTeams.map((t) => {
                const rec = computeSeasonRecord(t);
                const extraCount = willLog && unloggedTeams.some((u) => u.id === t.id) ? 1 : 0;
                const totalMatches = rec.total + extraCount;
                const recordLabel =
                  rec.wins + rec.losses + rec.ties > 0
                    ? ` · ${rec.wins}-${rec.losses}${rec.ties > 0 ? `-${rec.ties}` : ''}`
                    : '';
                return (
                  <div key={t.id} className="truncate tabular-nums font-semibold">
                    {teams.length > 1 ? `${t.name}: ` : ''}
                    {totalMatches} {totalMatches === 1 ? 'match' : 'matches'}
                    {recordLabel} · {t.players.length} players in archive
                  </div>
                );
              })}
            </div>
            <p className={`leading-relaxed ${subtleText}`}>
              Saves each team&apos;s final record, match log, and player stats to Past Seasons, then
              removes the {selectedTeams.length === 1 ? 'team' : `${selectedTeams.length} teams`} from
              your active teams. Message templates, coach contacts, and co-coaches stay intact.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} {...btnProps('secondary', 'lg', 'w-full')}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() =>
              onConfirmArchive({
                seasonLabel: cleanLabel,
                logUnloggedBeforeArchive: willLog
              })
            }
            {...btnProps('primary', 'lg', 'w-full')}
          >
            <Archive className="w-4 h-4" />
            <span>Archive &amp; Remove</span>
          </button>
        </div>
      </div>
    </div>
  );
}
