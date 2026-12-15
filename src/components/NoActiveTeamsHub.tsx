import { useEffect, useState } from 'react';
import type { AppTheme, ArchivedSeason, UiStyles } from '../types';
import {
  buildSeasonWrapUpText,
  formatArchivedSeasonDate,
  getDefaultSeasonLabel
} from '../utils/teamHelpers';
import { Archive, ChevronRight, Copy, Plus, Sparkles, Upload } from './Icons';
import { MatchHistoryArchivedSeasonView } from './history/MatchHistoryArchivedSeasonView';

export interface NoActiveTeamsHubProps {
  archivedSeasons: ArchivedSeason[];
  isWorkspaceOwner: boolean;
  onAddTeam: () => void;
  onOpenPracticeMode: () => void;
  onCopyRecap: (text: string, label?: string) => void;
  onCreateArchivedSeason?: (teamName: string, label: string) => ArchivedSeason | null;
  onUpdateArchivedSeason?: (updated: ArchivedSeason) => void;
  onDeleteArchivedSeason?: (seasonId: string) => void;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function NoActiveTeamsHub({
  archivedSeasons,
  isWorkspaceOwner,
  onAddTeam,
  onOpenPracticeMode,
  onCopyRecap,
  onCreateArchivedSeason,
  onUpdateArchivedSeason,
  onDeleteArchivedSeason,
  showToast,
  isDarkMode,
  theme,
  ui
}: NoActiveTeamsHubProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, btnProps } = ui;
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [selectedInitialScreen, setSelectedInitialScreen] = useState<'detail' | 'import'>('detail');

  // Add archived team form state
  const [isAddingArchivedTeam, setIsAddingArchivedTeam] = useState(false);
  const [newPastTeamName, setNewPastTeamName] = useState('');
  const [newPastSeasonLabel, setNewPastSeasonLabel] = useState(
    archivedSeasons[0]?.label || getDefaultSeasonLabel()
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [selectedSeasonId]);

  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const selectedSeason = selectedSeasonId
    ? archivedSeasons.find((s) => s.id === selectedSeasonId) || null
    : null;

  const openAddPastTeamForm = () => {
    setNewPastTeamName('');
    setNewPastSeasonLabel(archivedSeasons[0]?.label || getDefaultSeasonLabel());
    setIsAddingArchivedTeam(true);
  };

  const handleCreatePastTeam = (openImportImmediately: boolean) => {
    if (!onCreateArchivedSeason) return;
    const cleanTeam = newPastTeamName.trim();
    const cleanLabel = newPastSeasonLabel.trim() || getDefaultSeasonLabel();
    if (!cleanTeam) {
      showToast?.('Enter a team name');
      return;
    }
    const created = onCreateArchivedSeason(cleanTeam, cleanLabel);
    if (created) {
      setIsAddingArchivedTeam(false);
      setNewPastTeamName('');
      setSelectedInitialScreen(openImportImmediately ? 'import' : 'detail');
      setSelectedSeasonId(created.id);
    }
  };

  if (selectedSeason) {
    return (
      <div className="w-full max-w-2xl mx-auto py-1 lg:py-6 lg:px-6">
        <div className={`rounded-2xl ${groupCardBg}`}>
          <MatchHistoryArchivedSeasonView
            key={`${selectedSeason.id}-${selectedInitialScreen}`}
            teamName={selectedSeason.teamName || 'JTT Team'}
            season={selectedSeason}
            isWorkspaceOwner={isWorkspaceOwner}
            onBack={() => {
              setSelectedSeasonId(null);
              setSelectedInitialScreen('detail');
            }}
            onCopyRecap={onCopyRecap}
            onUpdateArchivedSeason={onUpdateArchivedSeason}
            onDeleteArchivedSeason={onDeleteArchivedSeason}
            showToast={showToast}
            initialScreen={selectedInitialScreen}
            scrollMode="page"
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
            groupCardBg={groupCardBg}
            rowMetaTone={subtleText}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto py-2 lg:py-8 lg:px-6 space-y-5">
      {/* Off-Season / Ready for New Season Hero Card */}
      <div className={`rounded-3xl p-6 space-y-4 ${groupCardBg}`}>
        <div className="flex items-start gap-3.5">
          <span
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isDarkMode ? 'bg-slate-800 text-slate-100' : 'bg-slate-100 text-slate-800'
            }`}
          >
            <Archive className="w-5 h-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 className="text-xl font-black tracking-tight">No Active Teams</h2>
            <p className={`text-sm leading-relaxed ${subtleText}`}>
              {archivedSeasons.length > 0
                ? 'Your completed seasons are archived below. Tap any season to edit scores or import TennisLink screenshots, or add a team for your next season.'
                : 'Add your first JTT team to manage check-in, lineups, and match-day scoring, or archive a past team below.'}
            </p>
          </div>
        </div>

        {isWorkspaceOwner ? (
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onAddTeam}
              {...btnProps('primary', 'lg', 'flex-1')}
            >
              <Plus className="w-4 h-4" />
              <span>Add Team for New Season</span>
            </button>
            <button
              type="button"
              onClick={onOpenPracticeMode}
              {...btnProps('secondary', 'lg', 'sm:w-auto')}
            >
              <Sparkles className="w-4 h-4" />
              <span>Practice Mode</span>
            </button>
          </div>
        ) : (
          <p className={`text-xs font-semibold ${subtleText}`}>
            Waiting for the Head Coach to add teams for the upcoming season.
          </p>
        )}
      </div>

      {/* Past Seasons Archive List */}
      {(archivedSeasons.length > 0 || (isWorkspaceOwner && onCreateArchivedSeason)) && (
        <div className={`rounded-3xl p-5 space-y-3 ${groupCardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Archive className={`w-4 h-4 shrink-0 ${subtleText}`} />
              <h3 className="text-sm font-extrabold tracking-tight">
                Past Seasons ({archivedSeasons.length})
              </h3>
            </div>
            {isWorkspaceOwner && onCreateArchivedSeason ? (
              <button
                type="button"
                onClick={openAddPastTeamForm}
                {...btnProps('secondary', 'sm', 'min-h-[34px] px-2.5')}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Past Team</span>
              </button>
            ) : (
              <span className={`text-xs ${subtleText}`}>Tap to view stats</span>
            )}
          </div>

          {isWorkspaceOwner && onCreateArchivedSeason && isAddingArchivedTeam && (
            <div className={`rounded-2xl p-3.5 border space-y-3 ${mutedSurface} ${dividerClass}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide">
                  Add Team to Past Seasons
                </span>
                <button
                  type="button"
                  onClick={() => setIsAddingArchivedTeam(false)}
                  className={`text-xs font-bold ${subtleText}`}
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className={`text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Team Name
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={newPastTeamName}
                    onChange={(e) => setNewPastTeamName(e.target.value)}
                    placeholder="e.g., (12's) Aces"
                    autoFocus
                    className={`w-full h-10 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Season
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={newPastSeasonLabel}
                    onChange={(e) => setNewPastSeasonLabel(e.target.value)}
                    placeholder="e.g., Winter 2026"
                    className={`w-full h-10 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={!newPastTeamName.trim()}
                  onClick={() => handleCreatePastTeam(true)}
                  {...btnProps('primary', 'sm', 'flex-1 min-h-[38px] disabled:opacity-50')}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Create &amp; Import Screenshots</span>
                </button>
                <button
                  type="button"
                  disabled={!newPastTeamName.trim()}
                  onClick={() => handleCreatePastTeam(false)}
                  {...btnProps('secondary', 'sm', 'min-h-[38px] px-4 disabled:opacity-50')}
                >
                  Create Only
                </button>
              </div>
            </div>
          )}

          {archivedSeasons.length === 0 ? (
            <p className={`text-xs leading-relaxed ${subtleText}`}>
              No archived seasons yet. Add a past team above to import its TennisLink scorecards.
            </p>
          ) : (
            <div className={`rounded-2xl border overflow-hidden divide-y ${mutedSurface} ${dividerClass}`}>
              {archivedSeasons.map((season) => {
                const { wins, losses, ties, total } = season.record;
                const recStr =
                  wins + losses + ties > 0
                    ? `${wins}-${losses}${ties > 0 ? `-${ties}` : ''}`
                    : `${total} logged`;
                const archivedDate = formatArchivedSeasonDate(season.archivedAt);
                return (
                  <div
                    key={season.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInitialScreen('detail');
                        setSelectedSeasonId(season.id);
                      }}
                      className="min-w-0 min-h-[48px] flex-1 flex items-center justify-between gap-2 text-left"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold truncate">
                            {season.teamName ? `${season.teamName} — ${season.label}` : season.label}
                          </span>
                          <span className={`text-xs font-extrabold tabular-nums ${subtleText}`}>
                            {recStr}
                          </span>
                        </div>
                        <div className={`text-xs mt-0.5 tabular-nums ${subtleText}`}>
                          {total} {total === 1 ? 'match' : 'matches'}
                          {archivedDate ? ` · Archived ${archivedDate}` : ''}
                        </div>
                      </div>
                      <ChevronRight className={`w-4 h-4 shrink-0 ${subtleText}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCopyRecap(
                          buildSeasonWrapUpText(season.teamName || 'JTT Team', season),
                          'Season recap'
                        )
                      }
                      {...btnProps('secondary', 'sm', 'min-h-[36px] px-2.5 shrink-0')}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Recap</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
