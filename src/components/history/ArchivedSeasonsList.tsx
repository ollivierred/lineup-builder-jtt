import { useState } from 'react';
import type { ArchivedSeason, UiStyles } from '../../types';
import {
  buildSeasonWrapUpText,
  formatArchivedSeasonDate,
  groupArchivedSeasonsByLabel,
  recomputeArchivedSeason
} from '../../utils/teamHelpers';
import { ChevronRight, Copy, Upload } from '../Icons';

export interface ArchivedSeasonsListProps {
  archivedSeasons: ArchivedSeason[];
  isWorkspaceOwner: boolean;
  fallbackTeamName?: string;
  onSelectTeam: (
    season: ArchivedSeason,
    options: { initialScreen?: 'detail' | 'import'; editUnlocked: boolean }
  ) => void;
  onCopyRecap: (text: string, label?: string) => void;
  onCreateArchivedSeason?: (teamName: string, label: string) => ArchivedSeason | null;
  onUpdateArchivedSeason?: (updated: ArchivedSeason) => void;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  ui: UiStyles;
  cardClassName: string;
  divideClassName: string;
  rowMetaTone: string;
  compact?: boolean;
}

export function ArchivedSeasonsList({
  archivedSeasons,
  isWorkspaceOwner,
  fallbackTeamName = 'JTT Team',
  onSelectTeam,
  onCopyRecap,
  onCreateArchivedSeason,
  onUpdateArchivedSeason,
  showToast,
  isDarkMode,
  ui,
  cardClassName,
  divideClassName,
  rowMetaTone,
  compact = false
}: ArchivedSeasonsListProps) {
  const { inputSurface, mutedSurface, dividerClass, btnProps } = ui;
  const seasonGroups = groupArchivedSeasonsByLabel(archivedSeasons);
  const canEdit = Boolean(isWorkspaceOwner && (onUpdateArchivedSeason || onCreateArchivedSeason));

  const [confirmingSeasonKey, setConfirmingSeasonKey] = useState<string | null>(null);
  const [editingSeasonKey, setEditingSeasonKey] = useState<string | null>(null);
  const [renameLabelDraft, setRenameLabelDraft] = useState('');
  const [newTeamName, setNewTeamName] = useState('');

  const handleRequestEditSeason = (groupKey: string) => {
    setConfirmingSeasonKey(groupKey);
  };

  const handleConfirmEditSeason = (groupKey: string, currentLabel: string) => {
    setConfirmingSeasonKey(null);
    setEditingSeasonKey(groupKey);
    setRenameLabelDraft(currentLabel);
    setNewTeamName('');
  };

  const handleStopEditing = () => {
    setEditingSeasonKey(null);
    setConfirmingSeasonKey(null);
    setNewTeamName('');
  };

  const handleRenameSeasonGroup = (groupTeams: ArchivedSeason[], currentLabel: string) => {
    if (!onUpdateArchivedSeason) return;
    const cleanLabel = renameLabelDraft.trim().slice(0, 60);
    if (!cleanLabel) {
      showToast?.('Enter a season name');
      return;
    }
    if (cleanLabel === currentLabel) return;
    groupTeams.forEach((teamArchive) => {
      onUpdateArchivedSeason(
        recomputeArchivedSeason({
          ...teamArchive,
          label: cleanLabel
        })
      );
    });
    const nextKey = cleanLabel.toLowerCase().replace(/\s+/g, ' ');
    setEditingSeasonKey(nextKey);
    showToast?.(`Season renamed to ${cleanLabel}`);
  };

  const handleCreateTeamInSeason = (seasonLabel: string, openImportImmediately: boolean) => {
    if (!onCreateArchivedSeason) return;
    const cleanTeam = newTeamName.trim();
    if (!cleanTeam) {
      showToast?.('Enter a team name');
      return;
    }
    const created = onCreateArchivedSeason(cleanTeam, seasonLabel);
    if (created) {
      setNewTeamName('');
      onSelectTeam(created, {
        initialScreen: openImportImmediately ? 'import' : 'detail',
        editUnlocked: true
      });
    }
  };

  const padX = compact ? 'px-3' : 'px-3.5';

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      {seasonGroups.map((group) => {
        const groupArchivedDate = formatArchivedSeasonDate(group.archivedAt);
        const isConfirming = confirmingSeasonKey === group.key;
        const isEditing = editingSeasonKey === group.key;

        return (
          <div
            key={group.key}
            className={`${compact ? 'rounded-xl' : 'rounded-2xl'} overflow-hidden divide-y ${cardClassName} ${divideClassName}`}
          >
            {/* Season Header Row */}
            <div className={`${padX} py-2.5 flex items-center justify-between gap-2`}>
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase tracking-wide truncate">
                  {group.label}
                </div>
                <div className={`text-[11px] font-medium tabular-nums ${rowMetaTone}`}>
                  {group.teams.length} {group.teams.length === 1 ? 'team' : 'teams'} ·{' '}
                  {group.totalMatches} {group.totalMatches === 1 ? 'match' : 'matches'}
                  {groupArchivedDate ? ` · Archived ${groupArchivedDate}` : ''}
                </div>
              </div>

              {canEdit && (
                isEditing ? (
                  <button
                    type="button"
                    onClick={handleStopEditing}
                    {...btnProps('secondary', 'sm', 'min-h-[32px] px-3 shrink-0')}
                  >
                    Done
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRequestEditSeason(group.key)}
                    {...btnProps('secondary', 'sm', 'min-h-[32px] px-3 shrink-0')}
                  >
                    Edit
                  </button>
                )
              )}
            </div>

            {/* Confirmation Guard Before Editing Archived File */}
            {canEdit && isConfirming && (
              <div
                className={`${padX} py-3 space-y-2.5 ${
                  isDarkMode ? 'bg-amber-950/35' : 'bg-amber-50/90'
                }`}
              >
                <div className="space-y-0.5">
                  <div
                    className={`text-xs font-extrabold ${
                      isDarkMode ? 'text-amber-300' : 'text-amber-900'
                    }`}
                  >
                    Edit archived file?
                  </div>
                  <p
                    className={`text-xs leading-relaxed ${
                      isDarkMode ? 'text-amber-200/90' : 'text-amber-800'
                    }`}
                  >
                    You are about to edit an archived season ({group.label}). Changes will update
                    saved match scores and player stats.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingSeasonKey(null)}
                    {...btnProps('secondary', 'sm', 'flex-1 min-h-[36px]')}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmEditSeason(group.key, group.label)}
                    {...btnProps('primary', 'sm', 'flex-1 min-h-[36px]')}
                  >
                    Continue Editing
                  </button>
                </div>
              </div>
            )}

            {/* Unlocked Season Edit Panel */}
            {canEdit && isEditing && (
              <div className={`${padX} py-3 space-y-3 ${mutedSurface}`}>
                {onUpdateArchivedSeason && (
                  <div className="space-y-1">
                    <label
                      htmlFor={`rename-season-${group.label}`}
                      className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                    >
                      Season Name
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`rename-season-${group.label}`}
                        type="text"
                        maxLength={60}
                        value={renameLabelDraft}
                        onChange={(e) => setRenameLabelDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleRenameSeasonGroup(group.teams, group.label);
                          }
                        }}
                        className={`flex-1 min-w-0 h-10 px-3 rounded-lg border text-sm font-semibold ${inputSurface}`}
                      />
                      <button
                        type="button"
                        disabled={
                          !renameLabelDraft.trim() || renameLabelDraft.trim() === group.label
                        }
                        onClick={() => handleRenameSeasonGroup(group.teams, group.label)}
                        {...btnProps('secondary', 'sm', 'h-10 px-3 shrink-0 disabled:opacity-40')}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {onCreateArchivedSeason && (
                  <div className={`pt-2.5 border-t space-y-2 ${dividerClass}`}>
                    <label
                      htmlFor={`add-team-${group.label}`}
                      className={`text-xs font-bold uppercase tracking-wide ${rowMetaTone}`}
                    >
                      Add Missing Team to {group.label}
                    </label>
                    <input
                      id={`add-team-${group.label}`}
                      type="text"
                      maxLength={60}
                      value={newTeamName}
                      onChange={(e) => setNewTeamName(e.target.value)}
                      placeholder="Team name (e.g., (14's) Aces)"
                      className={`w-full h-10 px-3 rounded-lg border text-sm font-semibold ${inputSurface}`}
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={!newTeamName.trim()}
                        onClick={() => handleCreateTeamInSeason(group.label, true)}
                        {...btnProps('primary', 'sm', 'flex-1 min-h-[36px] disabled:opacity-50')}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Save &amp; Import Screenshots</span>
                      </button>
                      <button
                        type="button"
                        disabled={!newTeamName.trim()}
                        onClick={() => handleCreateTeamInSeason(group.label, false)}
                        {...btnProps('secondary', 'sm', 'min-h-[36px] px-3.5 disabled:opacity-50')}
                      >
                        Save Team
                      </button>
                    </div>
                  </div>
                )}

                <p className={`text-[11px] font-medium ${rowMetaTone}`}>
                  Tap any team below to edit its matches, scores, or import screenshots.
                </p>
              </div>
            )}

            {/* Archived Teams Inside This Season */}
            {group.teams.map((season) => {
              const { wins, losses, ties, total } = season.record;
              const recStr =
                wins + losses + ties > 0
                  ? `${wins}-${losses}${ties > 0 ? `-${ties}` : ''}`
                  : `${total} logged`;
              return (
                <div
                  key={season.id}
                  className={`flex items-center justify-between gap-2 ${padX} py-2.5`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onSelectTeam(season, {
                        initialScreen: 'detail',
                        editUnlocked: isEditing
                      })
                    }
                    className="min-w-0 min-h-[44px] flex-1 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold truncate">
                          {season.teamName || fallbackTeamName}
                        </span>
                        <span className={`text-xs font-extrabold tabular-nums ${rowMetaTone}`}>
                          {recStr}
                        </span>
                      </div>
                      <div className={`text-xs mt-0.5 tabular-nums ${rowMetaTone}`}>
                        {total} {total === 1 ? 'match' : 'matches'}
                        {season.playerSummaries.length > 0
                          ? ` · ${season.playerSummaries.length} players`
                          : ''}
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onCopyRecap(
                        buildSeasonWrapUpText(season.teamName || fallbackTeamName, season),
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
        );
      })}
    </div>
  );
}
