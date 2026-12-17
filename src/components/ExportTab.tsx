import { useEffect } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
  AppTheme,
  ArchivedSeason,
  CoachContact,
  Court,
  ExportMessageMode,
  ExportSubTab,
  MatchHistoryEntry,
  MatchplayPreset,
  Player,
  PlayerStats,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import { isTeamInPracticeMode } from '../utils/teamHelpers';
import { ExportHistorySection } from './export/ExportHistorySection';
import { ExportMessagesSection } from './export/ExportMessagesSection';
import { ExportScorecardSection } from './export/ExportScorecardSection';

interface ExportTabProps {
  activeTeam: Team;
  teams: Team[];
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  doublesCourts: Court[];
  singlesCourts: Court[];
  subs: Player[];
  playerStats: Record<string, PlayerStats>;
  ourGames: number;
  oppGames: number;
  exportSubTab: ExportSubTab;
  setExportSubTab: (tab: ExportSubTab) => void;
  exportMessageMode: ExportMessageMode;
  setExportMessageMode: (mode: ExportMessageMode) => void;
  quickScoreRefs: MutableRefObject<Array<HTMLInputElement | null>>;
  handleQuickScoreInput: (courtId: string, side: 'our' | 'opp', value: string, flatIdx: number) => void;
  setActiveScorecardCourtId: (courtId: string | null) => void;
  isLogTeamPickerOpen: boolean;
  setIsLogTeamPickerOpen: (open: boolean) => void;
  selectedLogTeamIds: Set<string>;
  setSelectedLogTeamIds: Dispatch<SetStateAction<Set<string>>>;
  confirmLogSelectedTeams: () => void;
  deleteLoggedMatch: (matchId: string) => void;
  restoreDeletedMatch: (matchId: string) => void;
  permanentlyDeleteMatch: (matchId: string) => void;
  emptyDeletedMatches: () => void;
  lastDeletedMatch: { teamId: string; match: MatchHistoryEntry } | null;
  onUndoDeleteMatch: () => void;
  onDismissDeletedMatch: () => void;
  updateLoggedMatch: (updated: MatchHistoryEntry) => void;
  addPastMatch: (entry: MatchHistoryEntry, position?: 'top' | 'bottom') => void;
  lineupTextMessage: string;
  lineupTemplate: string;
  matchplayPreset?: MatchplayPreset;
  onUpdateMatchplayPreset?: (patch: Partial<MatchplayPreset>) => void;
  coachTextMessage: string;
  coachContacts: CoachContact[];
  onAddCoachContact: (contact: Omit<CoachContact, 'id'>) => void;
  onUpdateCoachContact: (contact: CoachContact) => void;
  onDeleteCoachContact: (id: string) => void;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isTeamLogged: boolean;
  activeLoggedMatch?: MatchHistoryEntry | null;
  loggedMatchByTeamId?: Record<string, MatchHistoryEntry>;
  currentUserUid?: string | null;
  logActiveTeamFromScorecard: () => void;
  clearPracticeScores: () => void;
  isDetailsLocked: boolean;
  isLineupLocked: boolean;
  onOpenMatchDetails: () => void;
  onOpenLineup: () => void;
  onLockForMessaging: () => void;
  onOpenArchiveSeason?: () => void;
  onCreateArchivedSeason?: (teamName: string, label: string) => ArchivedSeason | null;
  onUpdateArchivedSeason?: (updated: ArchivedSeason) => void;
  onDeleteArchivedSeason?: (seasonId: string) => void;
  workspaceArchivedSeasons?: ArchivedSeason[];
  isWorkspaceOwner?: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ExportTab({
  activeTeam,
  teams,
  updateActiveTeam,
  doublesCourts,
  singlesCourts,
  subs,
  playerStats,
  ourGames,
  oppGames,
  exportSubTab,
  setExportSubTab,
  exportMessageMode,
  setExportMessageMode,
  quickScoreRefs,
  handleQuickScoreInput,
  setActiveScorecardCourtId,
  isLogTeamPickerOpen,
  setIsLogTeamPickerOpen,
  selectedLogTeamIds,
  setSelectedLogTeamIds,
  confirmLogSelectedTeams,
  deleteLoggedMatch,
  restoreDeletedMatch,
  permanentlyDeleteMatch,
  emptyDeletedMatches,
  lastDeletedMatch,
  onUndoDeleteMatch,
  onDismissDeletedMatch,
  updateLoggedMatch,
  addPastMatch,
  lineupTextMessage,
  lineupTemplate,
  matchplayPreset,
  onUpdateMatchplayPreset,
  coachTextMessage,
  coachContacts,
  onAddCoachContact,
  onUpdateCoachContact,
  onDeleteCoachContact,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  isTeamLogged,
  activeLoggedMatch,
  loggedMatchByTeamId,
  currentUserUid,
  logActiveTeamFromScorecard,
  clearPracticeScores,
  isDetailsLocked,
  isLineupLocked,
  onOpenMatchDetails,
  onOpenLineup,
  onLockForMessaging,
  onOpenArchiveSeason,
  onCreateArchivedSeason,
  onUpdateArchivedSeason,
  onDeleteArchivedSeason,
  workspaceArchivedSeasons,
  isWorkspaceOwner = true,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportTabProps) {
  const m = activeTeam.matchInfo;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const { cardSurface } = ui;

  const subTabs: Array<[ExportSubTab, string]> = isWorkspaceOwner
    ? isPractice
      ? [
          ['messages', 'Messages'],
          ['scorecard', 'Scorecard']
        ]
      : [
          ['messages', 'Messages'],
          ['scorecard', 'Scorecard'],
          ['history', 'History']
        ]
    : isPractice
      ? [['scorecard', 'Scorecard']]
      : [
          ['scorecard', 'Scorecard'],
          ['history', 'History']
        ];

  useEffect(() => {
    if (isPractice && exportSubTab === 'history') {
      setExportSubTab(isWorkspaceOwner ? 'messages' : 'scorecard');
    }
  }, [isPractice, exportSubTab, isWorkspaceOwner, setExportSubTab]);

  return (
    <div className="lg:flex-1 flex flex-col gap-3.5 md:gap-4 phone-landscape:gap-2.5 lg:gap-0 min-h-0">
      {/* MOBILE & TABLET PORTRAIT SUB-TAB BAR (< lg) */}
      {subTabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Matchday sections"
          className={`lg:hidden shrink-0 w-full grid ${
            subTabs.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
          } p-1 phone-landscape:p-0.5 rounded-2xl phone-landscape:rounded-xl border shadow-sm gap-1 ${cardSurface}`}
        >
          {subTabs.map(([id, lbl]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={exportSubTab === id}
              onClick={() => setExportSubTab(id)}
              className="min-h-[38px] phone-landscape:min-h-[32px] py-2 phone-landscape:py-1 px-1.5 rounded-xl phone-landscape:rounded-lg text-sm phone-landscape:text-xs transition truncate font-bold"
              style={
                exportSubTab === id
                  ? isDarkMode
                    ? { backgroundColor: theme.accent400, color: theme.accentText }
                    : { backgroundColor: theme.dark900, color: theme.accent400 }
                  : { color: isDarkMode ? '#94A3B8' : '#475569' }
              }
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {/* DESKTOP TOP UNDERLINE SUB-NAV BAR (lg+) */}
      <div
        className={`hidden lg:flex shrink-0 items-center justify-between gap-4 px-6 xl:px-8 border-b ${
          isDarkMode
            ? 'bg-surface-dark border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div role="tablist" aria-label="Matchday sections" className="flex items-center gap-6">
          {subTabs.map(([id, lbl]) => {
            const active = exportSubTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setExportSubTab(id)}
                className={`relative py-4 text-sm whitespace-nowrap transition ${
                  active
                    ? isDarkMode
                      ? 'font-black text-white'
                      : 'font-black text-brand-navy'
                    : isDarkMode
                      ? 'font-semibold text-slate-400 hover:text-white'
                      : 'font-semibold text-slate-500 hover:text-slate-900'
                }`}
              >
                {lbl}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full"
                    style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5 text-xs font-bold tabular-nums min-w-0">
          <span className="truncate font-extrabold">{activeTeam.name}</span>
          <span className={`shrink-0 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`} aria-hidden="true">·</span>
          {isTeamInPracticeMode(activeTeam) ? (
            <span className={`whitespace-nowrap shrink-0 font-extrabold ${isDarkMode ? 'text-teal-300' : 'text-teal-700'}`}>
              Matchplay
            </span>
          ) : (
            <span className={`whitespace-nowrap shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              {m.homeAway || 'Home'}
            </span>
          )}
          {m.date && (
            <>
              <span className={`shrink-0 ${isDarkMode ? 'text-white/25' : 'text-slate-300'}`} aria-hidden="true">·</span>
              <span className={`whitespace-nowrap shrink-0 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                {m.date}
              </span>
            </>
          )}
        </div>
      </div>

      {/* SUB-TAB: SCORECARD */}
      {exportSubTab === 'scorecard' && (
        <ExportScorecardSection
          activeTeam={activeTeam}
          teams={teams}
          doublesCourts={doublesCourts}
          singlesCourts={singlesCourts}
          subs={subs}
          ourGames={ourGames}
          oppGames={oppGames}
          setExportSubTab={setExportSubTab}
          setExportMessageMode={setExportMessageMode}
          quickScoreRefs={quickScoreRefs}
          handleQuickScoreInput={handleQuickScoreInput}
          setActiveScorecardCourtId={setActiveScorecardCourtId}
          isTeamLogged={isTeamLogged}
          activeLoggedMatch={activeLoggedMatch}
          currentUserUid={currentUserUid}
          logActiveTeamFromScorecard={logActiveTeamFromScorecard}
          clearPracticeScores={clearPracticeScores}
          isWorkspaceOwner={isWorkspaceOwner}
          showToast={showToast}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* SUB-TAB: HISTORY */}
      {!isPractice && exportSubTab === 'history' && (
        <ExportHistorySection
          activeTeam={activeTeam}
          teams={teams}
          updateActiveTeam={updateActiveTeam}
          playerStats={playerStats}
          isLogTeamPickerOpen={isLogTeamPickerOpen}
          setIsLogTeamPickerOpen={setIsLogTeamPickerOpen}
          selectedLogTeamIds={selectedLogTeamIds}
          setSelectedLogTeamIds={setSelectedLogTeamIds}
          confirmLogSelectedTeams={confirmLogSelectedTeams}
          deleteLoggedMatch={deleteLoggedMatch}
          restoreDeletedMatch={restoreDeletedMatch}
          permanentlyDeleteMatch={permanentlyDeleteMatch}
          emptyDeletedMatches={emptyDeletedMatches}
          lastDeletedMatch={lastDeletedMatch}
          onUndoDeleteMatch={onUndoDeleteMatch}
          onDismissDeletedMatch={onDismissDeletedMatch}
          updateLoggedMatch={updateLoggedMatch}
          addPastMatch={addPastMatch}
          onOpenArchiveSeason={onOpenArchiveSeason}
          onCreateArchivedSeason={onCreateArchivedSeason}
          onUpdateArchivedSeason={onUpdateArchivedSeason}
          onDeleteArchivedSeason={onDeleteArchivedSeason}
          workspaceArchivedSeasons={workspaceArchivedSeasons}
          copyPlainText={copyPlainText}
          loggedMatchByTeamId={loggedMatchByTeamId}
          currentUserUid={currentUserUid}
          isWorkspaceOwner={isWorkspaceOwner}
          showToast={showToast}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}

      {/* SUB-TAB: MESSAGES */}
      {isWorkspaceOwner && exportSubTab === 'messages' && (
        <ExportMessagesSection
          activeTeam={activeTeam}
          exportMessageMode={exportMessageMode}
          setExportMessageMode={setExportMessageMode}
          lineupTextMessage={lineupTextMessage}
          lineupTemplate={lineupTemplate}
          matchplayPreset={matchplayPreset}
          onUpdateMatchplayPreset={onUpdateMatchplayPreset}
          coachTextMessage={coachTextMessage}
          coachContacts={coachContacts}
          onAddCoachContact={onAddCoachContact}
          onUpdateCoachContact={onUpdateCoachContact}
          onDeleteCoachContact={onDeleteCoachContact}
          copyPlainText={copyPlainText}
          setSettingsTemplateTab={setSettingsTemplateTab}
          openSettingsModal={openSettingsModal}
          isDetailsLocked={isDetailsLocked}
          isLineupLocked={isLineupLocked}
          onOpenMatchDetails={onOpenMatchDetails}
          onOpenLineup={onOpenLineup}
          onLockForMessaging={onLockForMessaging}
          isWorkspaceOwner={isWorkspaceOwner}
          showToast={showToast}
          isDarkMode={isDarkMode}
          theme={theme}
          ui={ui}
        />
      )}
    </div>
  );
}
