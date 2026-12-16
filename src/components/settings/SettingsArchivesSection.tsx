import { useState } from 'react';
import type { AppTheme, ArchivedSeason, UiStyles } from '../../types';
import { groupArchivedSeasonsByLabel } from '../../utils/teamHelpers';
import { Archive } from '../Icons';
import { ArchivedSeasonsList } from '../history/ArchivedSeasonsList';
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
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [selectedInitialScreen, setSelectedInitialScreen] = useState<'detail' | 'import'>('detail');
  const [selectedEditUnlocked, setSelectedEditUnlocked] = useState(false);

  const seasonGroups = groupArchivedSeasonsByLabel(archivedSeasons);
  const selectedSeason = selectedSeasonId
    ? archivedSeasons.find((s) => s.id === selectedSeasonId) || null
    : null;

  if (selectedSeason) {
    return (
      <MatchHistoryArchivedSeasonView
        key={`${selectedSeason.id}-${selectedInitialScreen}-${selectedEditUnlocked ? 'edit' : 'view'}`}
        teamName={selectedSeason.teamName || 'JTT Team'}
        season={selectedSeason}
        isWorkspaceOwner={isWorkspaceOwner}
        onBack={() => {
          setSelectedSeasonId(null);
          setSelectedInitialScreen('detail');
          setSelectedEditUnlocked(false);
        }}
        onCopyRecap={onCopyRecap}
        onUpdateArchivedSeason={onUpdateArchivedSeason}
        onDeleteArchivedSeason={onDeleteArchivedSeason}
        showToast={showToast}
        initialScreen={selectedInitialScreen}
        initialEditUnlocked={selectedEditUnlocked}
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
      {seasonGroups.length === 0 ? (
        <div className={`rounded-2xl p-6 text-center space-y-2 ${groupCardBg}`}>
          <Archive className={`w-6 h-6 mx-auto ${rowMetaTone}`} />
          <div className="text-sm font-extrabold">No Past Seasons Yet</div>
          <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
            When you end and archive a season, each team&apos;s final record, matches, and player
            stats are saved here.
          </p>
        </div>
      ) : (
        <>
          <div className={`px-1 text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
            Past Seasons ({seasonGroups.length})
          </div>
          <ArchivedSeasonsList
            archivedSeasons={archivedSeasons}
            isWorkspaceOwner={isWorkspaceOwner}
            onSelectTeam={(season, opts) => {
              setSelectedInitialScreen(opts.initialScreen || 'detail');
              setSelectedEditUnlocked(opts.editUnlocked);
              setSelectedSeasonId(season.id);
            }}
            onCopyRecap={onCopyRecap}
            onCreateArchivedSeason={onCreateArchivedSeason}
            onUpdateArchivedSeason={onUpdateArchivedSeason}
            showToast={showToast}
            isDarkMode={isDarkMode}
            ui={ui}
            cardClassName={groupCardBg}
            divideClassName={groupDivide}
            rowMetaTone={rowMetaTone}
          />
        </>
      )}
    </div>
  );
}
