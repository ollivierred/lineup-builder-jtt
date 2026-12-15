import { useState } from 'react';
import type { AppTheme, ArchivedSeason, UiStyles } from '../../types';
import {
  buildSeasonWrapUpText,
  formatArchivedSeasonDate,
  getDefaultSeasonLabel
} from '../../utils/teamHelpers';
import { Archive, ChevronRight, Copy, Plus, Upload } from '../Icons';
import { MatchHistoryArchivedSeasonView } from '../history/MatchHistoryArchivedSeasonView';

export interface SettingsArchivesSectionProps {
  archivedSeasons: ArchivedSeason[];
  isWorkspaceOwner: boolean;
  onCopyRecap: (text: string, label?: string) => void;
  onCreateArchivedSeason?: (teamName: string, label: string) => ArchivedSeason | null;
  onUpdateArchivedSeason?: (updated: ArchivedSeason) => void;
  onDeleteArchivedSeason?: (seasonId: string) => void;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  groupDivide: string;
  rowMetaTone: string;
}

export function SettingsArchivesSection({
  archivedSeasons,
  isWorkspaceOwner,
  onCopyRecap,
  onCreateArchivedSeason,
  onUpdateArchivedSeason,
  onDeleteArchivedSeason,
  showToast,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  groupDivide,
  rowMetaTone
}: SettingsArchivesSectionProps) {
  const { inputSurface, mutedSurface, btnProps } = ui;
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [selectedInitialScreen, setSelectedInitialScreen] = useState<'detail' | 'import'>('detail');
  const [isAddingPastTeam, setIsAddingPastTeam] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newSeasonLabel, setNewSeasonLabel] = useState(
    archivedSeasons[0]?.label || getDefaultSeasonLabel()
  );

  const selectedSeason = selectedSeasonId
    ? archivedSeasons.find((s) => s.id === selectedSeasonId) || null
    : null;

  const handleCreatePastTeam = (openImportImmediately: boolean) => {
    if (!onCreateArchivedSeason) return;
    const cleanTeam = newTeamName.trim();
    const cleanLabel = newSeasonLabel.trim() || getDefaultSeasonLabel();
    if (!cleanTeam) {
      showToast?.('Enter a team name');
      return;
    }
    const created = onCreateArchivedSeason(cleanTeam, cleanLabel);
    if (created) {
      setIsAddingPastTeam(false);
      setNewTeamName('');
      setSelectedInitialScreen(openImportImmediately ? 'import' : 'detail');
      setSelectedSeasonId(created.id);
    }
  };

  if (selectedSeason) {
    return (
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
        scrollMode="container"
        isDarkMode={isDarkMode}
        theme={theme}
        ui={ui}
        groupCardBg={groupCardBg}
        rowMetaTone={rowMetaTone}
      />
    );
  }

  return (
    <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3">
      {isWorkspaceOwner && onCreateArchivedSeason && (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className={`text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
            Archived Teams &amp; Seasons ({archivedSeasons.length})
          </div>
          {!isAddingPastTeam && (
            <button
              type="button"
              onClick={() => {
                setNewTeamName('');
                setNewSeasonLabel(archivedSeasons[0]?.label || getDefaultSeasonLabel());
                setIsAddingPastTeam(true);
              }}
              {...btnProps('secondary', 'sm', 'min-h-[34px] px-2.5')}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Past Team</span>
            </button>
          )}
        </div>
      )}

      {isWorkspaceOwner && onCreateArchivedSeason && isAddingPastTeam && (
        <div className={`rounded-2xl p-3.5 space-y-3 ${groupCardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wide">
              Add Team to Past Seasons
            </span>
            <button
              type="button"
              onClick={() => setIsAddingPastTeam(false)}
              className={`text-xs font-bold ${rowMetaTone}`}
            >
              Cancel
            </button>
          </div>
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label className={`text-[11px] font-bold uppercase tracking-wide ${rowMetaTone}`}>
                Team Name
              </label>
              <input
                type="text"
                maxLength={60}
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="e.g., (12's) Aces"
                autoFocus
                className={`w-full h-10 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
              />
            </div>
            <div className="space-y-1">
              <label className={`text-[11px] font-bold uppercase tracking-wide ${rowMetaTone}`}>
                Season
              </label>
              <input
                type="text"
                maxLength={60}
                value={newSeasonLabel}
                onChange={(e) => setNewSeasonLabel(e.target.value)}
                placeholder="e.g., Winter 2026"
                className={`w-full h-10 px-3 rounded-xl border text-sm font-semibold ${inputSurface}`}
              />
            </div>
          </div>
          <div className={`flex flex-col sm:flex-row gap-2 pt-0.5 ${mutedSurface} rounded-xl`}>
            <button
              type="button"
              disabled={!newTeamName.trim()}
              onClick={() => handleCreatePastTeam(true)}
              {...btnProps('primary', 'sm', 'flex-1 min-h-[38px] disabled:opacity-50')}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Create &amp; Import Screenshots</span>
            </button>
            <button
              type="button"
              disabled={!newTeamName.trim()}
              onClick={() => handleCreatePastTeam(false)}
              {...btnProps('secondary', 'sm', 'min-h-[38px] px-4 disabled:opacity-50')}
            >
              Create Only
            </button>
          </div>
        </div>
      )}

      {archivedSeasons.length === 0 ? (
        <div className={`rounded-2xl p-6 text-center space-y-2 ${groupCardBg}`}>
          <Archive className={`w-6 h-6 mx-auto ${rowMetaTone}`} />
          <div className="text-sm font-extrabold">No Past Seasons Yet</div>
          <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
            When you end and archive a season, each team&apos;s final record, matches, and player
            stats are saved here—or add a past team above to import its TennisLink screenshots.
          </p>
        </div>
      ) : (
        <>
          {(!isWorkspaceOwner || !onCreateArchivedSeason) && (
            <div className={`px-1 text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
              Archived Teams &amp; Seasons ({archivedSeasons.length})
            </div>
          )}
          <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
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
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2"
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
                        <span className={`text-xs font-extrabold tabular-nums ${rowMetaTone}`}>
                          {recStr}
                        </span>
                      </div>
                      <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                        {total} {total === 1 ? 'match' : 'matches'}
                        {archivedDate ? ` · Archived ${archivedDate}` : ''}
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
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
        </>
      )}
    </div>
  );
}
