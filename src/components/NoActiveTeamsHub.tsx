import { useEffect, useState } from 'react';
import type { AppTheme, ArchivedSeason, UiStyles } from '../types';
import { groupArchivedSeasonsByLabel } from '../utils/teamHelpers';
import { Archive, Plus, Sparkles } from './Icons';
import { ArchivedSeasonsList } from './history/ArchivedSeasonsList';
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
  const { cardSurface, mutedSurface, subtleText, dividerClass, btnProps } = ui;
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(null);
  const [selectedInitialScreen, setSelectedInitialScreen] = useState<'detail' | 'import'>('detail');
  const [selectedEditUnlocked, setSelectedEditUnlocked] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [selectedSeasonId]);

  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const seasonGroups = groupArchivedSeasonsByLabel(archivedSeasons);
  const selectedSeason = selectedSeasonId
    ? archivedSeasons.find((s) => s.id === selectedSeasonId) || null
    : null;

  if (selectedSeason) {
    return (
      <div className="w-full max-w-2xl mx-auto py-1 lg:py-6 lg:px-6">
        <div className={`rounded-2xl ${groupCardBg}`}>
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
              {seasonGroups.length > 0
                ? 'Your completed seasons are archived below. Tap a team to view stats, or start a new season.'
                : 'Add your first JTT team to manage check-in, lineups, and match-day scoring.'}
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
              <span>Start Season</span>
            </button>
            <button
              type="button"
              onClick={onOpenPracticeMode}
              {...btnProps('secondary', 'lg', 'sm:w-auto')}
            >
              <Sparkles className="w-4 h-4" />
              <span>Matchplay</span>
            </button>
          </div>
        ) : (
          <p className={`text-xs font-semibold ${subtleText}`}>
            Waiting for the Head Coach to add teams for the upcoming season.
          </p>
        )}
      </div>

      {/* Past Seasons Archive List */}
      {seasonGroups.length > 0 && (
        <div className={`rounded-3xl p-5 space-y-3.5 ${groupCardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Archive className={`w-4 h-4 shrink-0 ${subtleText}`} />
              <h3 className="text-sm font-extrabold tracking-tight">
                Past Seasons ({seasonGroups.length})
              </h3>
            </div>
            <span className={`text-xs ${subtleText}`}>Tap a team for stats</span>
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
            cardClassName={`border ${mutedSurface}`}
            divideClassName={dividerClass}
            rowMetaTone={subtleText}
          />
        </div>
      )}
    </div>
  );
}
