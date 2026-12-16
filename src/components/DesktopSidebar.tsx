import type { AppTheme, MatchHistoryEntry, SettingsTab, StepId, Team } from '../types';
import {
  formatLoggedAttribution,
  getTeamCoverageMetrics,
  isTeamInOffseason,
  isTeamInPracticeMode
} from '../utils/teamHelpers';
import {
  Bell,
  LayoutGrid,
  Send,
  Settings,
  Sparkles,
  TennisBall,
  Users,
  X
} from './Icons';

interface DesktopSidebarProps {
  teams: Team[];
  activeTeam: Team;
  currentStep: StepId;
  navigateStep: (step: StepId) => void;
  selectTeam: (teamId: string) => void;
  sessionLoggedTeamIds: Set<string>;
  loggedMatchByTeamId?: Record<string, MatchHistoryEntry>;
  currentUserUid?: string | null;
  isWorkspaceOwner?: boolean;
  isPracticeMode?: boolean;
  onTogglePracticeMode?: (enable: boolean) => void;
  isMatchDayPreview?: boolean;
  onExitMatchDayMode?: () => void;
  hasUnreadNotificationDot: boolean;
  notificationsCount: number;
  openNotificationsModal: () => void;
  openSettingsModal: (section: SettingsTab) => void;
  isDarkMode: boolean;
  theme: AppTheme;
}

export function DesktopSidebar({
  teams,
  activeTeam,
  currentStep,
  navigateStep,
  selectTeam,
  sessionLoggedTeamIds,
  loggedMatchByTeamId,
  currentUserUid,
  isWorkspaceOwner = true,
  isPracticeMode = false,
  onTogglePracticeMode,
  isMatchDayPreview = false,
  onExitMatchDayMode,
  hasUnreadNotificationDot,
  notificationsCount,
  openNotificationsModal,
  openSettingsModal,
  isDarkMode,
  theme
}: DesktopSidebarProps) {
  const allNavItems: Array<{ id: StepId; label: string; Icon: typeof TennisBall }> = [
    { id: 0, label: 'Home', Icon: TennisBall },
    { id: 1, label: 'Check-In', Icon: Users },
    { id: 2, label: 'Lineup', Icon: LayoutGrid },
    { id: 3, label: 'Matchday', Icon: Send }
  ];
  const navItems = isWorkspaceOwner ? allNavItems : allNavItems.filter((item) => item.id !== 1);

  const deskSurface = isDarkMode
    ? 'bg-[#09111E] border-slate-800/90 text-slate-100'
    : 'bg-[#F4F6FA] border-slate-200/90 text-slate-900';
  const subtle = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const lineClass = isDarkMode ? 'border-slate-800/90' : 'border-slate-200/90';

  return (
    <aside
      aria-label="Desktop navigation"
      className={`hidden lg:flex lg:flex-col fixed inset-y-0 left-0 z-40 w-56 xl:w-64 border-r select-none ${deskSurface}`}
    >
      {/* Editorial Tournament Masthead */}
      <div className={`px-4 xl:px-5 pt-5 pb-4 border-b ${lineClass}`}>
        <div className="flex items-center gap-1.5 xl:gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
          >
            <TennisBall className="w-3.5 h-3.5" />
          </span>
          <span className="text-sm xl:text-[15px] font-black tracking-tight truncate">
            Court Captain
          </span>
          {isPracticeMode && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wide shrink-0 ${
                isDarkMode
                  ? 'bg-teal-500/20 text-teal-300 border border-teal-400/30'
                  : 'bg-teal-50 text-teal-700 border border-teal-200'
              }`}
            >
              Matchplay
            </span>
          )}
        </div>
        <div className={`text-[11px] font-semibold mt-1 truncate ${subtle}`}>
          {isPracticeMode
            ? 'Club Matchplay · All Players'
            : `${activeTeam.name} · ${
                isTeamInOffseason(activeTeam)
                  ? 'Off-Season'
                  : isTeamInPracticeMode(activeTeam)
                    ? 'Matchplay'
                    : activeTeam.matchInfo.homeAway || 'Home'
              }`}
        </div>
        {isWorkspaceOwner && onTogglePracticeMode && (
          <div
            role="group"
            aria-label="Workspace mode"
            className={`mt-3 grid grid-cols-2 p-1 rounded-xl gap-1 ${
              isDarkMode ? 'bg-slate-900 border border-slate-800' : 'bg-slate-200/75'
            }`}
          >
            <button
              type="button"
              aria-pressed={!isPracticeMode}
              onClick={() => {
                if (isPracticeMode) onTogglePracticeMode(false);
              }}
              className={`min-h-[34px] px-2 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap transition ${
                !isPracticeMode
                  ? isDarkMode
                    ? 'bg-[#132238] text-white shadow-2xs ring-1 ring-slate-700/70'
                    : 'bg-[#0B192C] text-white shadow-2xs'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              JTT
            </button>
            <button
              type="button"
              aria-pressed={isPracticeMode}
              onClick={() => {
                if (!isPracticeMode) onTogglePracticeMode(true);
              }}
              className={`min-h-[34px] px-2 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap transition ${
                isPracticeMode
                  ? isDarkMode
                    ? 'bg-teal-400 text-slate-950 shadow-2xs'
                    : 'bg-[#0B192C] text-[#C4E62D] shadow-2xs'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Matchplay
            </button>
          </div>
        )}
      </div>

      {/* Primary Workspace Navigation */}
      <nav aria-label="Main navigation" className={`px-3 py-4 space-y-1 border-b ${lineClass}`}>
        {navItems.map(({ id, label, Icon }) => {
          const active = currentStep === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigateStep(id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full min-h-[42px] px-3.5 py-2 rounded-lg flex items-center gap-3 text-sm transition ${
                active
                  ? isDarkMode
                    ? 'bg-[#132238] text-white font-black ring-1 ring-slate-700/60'
                    : 'bg-[#0B192C] text-white font-black shadow-2xs'
                  : isDarkMode
                    ? 'text-slate-400 hover:text-white hover:bg-[#132238]/55 font-semibold'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/65 font-semibold'
              }`}
            >
              <Icon
                className="w-[17px] h-[17px] shrink-0"
                style={active ? { color: theme.accent400 } : undefined}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Squads Switcher Ledger (hidden in Club-Wide Practice Mode) */}
      <div className="flex-1 min-h-0 flex flex-col px-3 py-4 overflow-y-auto">
        {isPracticeMode ? (
          (() => {
            const pm = getTeamCoverageMetrics(activeTeam);
            return (
              <div
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  isDarkMode
                    ? 'bg-teal-500/10 border-teal-400/25 text-slate-100'
                    : 'bg-white border-teal-200/90 text-slate-900 shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider ${
                      isDarkMode ? 'text-teal-300' : 'text-teal-700'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Matchplay</span>
                  </span>
                  <span
                    className={`text-[11px] font-extrabold tabular-nums ${
                      pm.isShortPlayers
                        ? isDarkMode
                          ? 'text-rose-400'
                          : 'text-rose-600'
                        : isDarkMode
                          ? 'text-teal-300'
                          : 'text-teal-700'
                    }`}
                  >
                    {pm.inCount} IN
                  </span>
                </div>
                <div className="space-y-0.5">
                  <div className="text-sm font-black tracking-tight truncate">
                    {activeTeam.matchInfo.opponent?.trim() || 'Club Matchplay'}
                  </div>
                  <div className={`text-[11px] font-semibold tabular-nums ${subtle}`}>
                    {activeTeam.players.length} club players ·{' '}
                    {activeTeam.matchInfo.date || 'Open Session'}
                  </div>
                </div>
                <p className={`text-[11px] leading-relaxed ${subtle}`}>
                  Shared club roster active. JTT teams &amp; history stay untouched.
                </p>
                {isWorkspaceOwner && onTogglePracticeMode && (
                  <button
                    type="button"
                    onClick={() => onTogglePracticeMode(false)}
                    className={`w-full min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-extrabold transition ${
                      isDarkMode
                        ? 'bg-slate-900/70 hover:bg-slate-800 border-slate-700 text-slate-100'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                    }`}
                  >
                    Switch to JTT
                  </button>
                )}
              </div>
            );
          })()
        ) : (
          <>
            <div className={`px-2.5 pb-2 flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider ${subtle}`}>
              <span>Squads</span>
              <span className="tabular-nums">{teams.length}</span>
            </div>
            {teams.length === 0 ? (
              <div className="px-2.5 py-2 space-y-2">
                <p className={`text-xs leading-relaxed ${subtle}`}>
                  No active teams. Archived seasons are saved on the dashboard.
                </p>
                {isWorkspaceOwner && (
                  <button
                    type="button"
                    onClick={() => openSettingsModal('teams')}
                    className={`w-full min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-extrabold transition ${
                      isDarkMode
                        ? 'bg-slate-900/70 hover:bg-slate-800 border-slate-700 text-slate-100'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800'
                    }`}
                  >
                    + Add New Team
                  </button>
                )}
              </div>
            ) : (
            <div className="space-y-1">
              {teams.map((t) => {
            const isSelected = t.id === activeTeam.id;
            const isOffseason = isTeamInOffseason(t);
            const isPractice = isTeamInPracticeMode(t);
            const latestArchive = t.archivedSeasons?.[0] || null;
            const m = getTeamCoverageMetrics(t);
            const loggedMatch = loggedMatchByTeamId?.[t.id] || null;
            const isLogged =
              !isOffseason && !isPractice && (sessionLoggedTeamIds.has(t.id) || Boolean(loggedMatch));
            const statusLabel = isOffseason
              ? 'Off-Season'
              : isPractice
                ? m.isShortPlayers
                  ? `Short ${Math.max(1, m.playableMinPlayers - m.inCount)}`
                  : 'Practice'
                : isLogged
                  ? 'Logged'
                  : m.isShortPlayers
                    ? `Short ${Math.max(1, m.playableMinPlayers - m.inCount)}`
                    : m.pendingCount > 0
                      ? `${m.pendingCount} ?`
                      : m.isSplitHourPlayable
                        ? 'Split Hr'
                        : m.isPlayable && m.totalMatches > 0 && m.filledMatches === m.totalMatches
                          ? 'Ready'
                          : `${m.filledMatches}/${m.totalMatches}`;
            const statusColor = isOffseason
              ? isDarkMode
                ? 'text-sky-300'
                : 'text-sky-700'
              : isPractice
                ? m.isShortPlayers
                  ? isDarkMode
                    ? 'text-rose-400'
                    : 'text-rose-600'
                  : isDarkMode
                    ? 'text-teal-300'
                    : 'text-teal-700'
                : isLogged
                  ? isDarkMode
                    ? 'text-emerald-400'
                    : 'text-emerald-700'
                  : m.isShortPlayers
                    ? isDarkMode
                      ? 'text-rose-400'
                      : 'text-rose-600'
                    : m.pendingCount > 0 || m.isSplitHourPlayable
                      ? isDarkMode
                        ? 'text-amber-300'
                        : 'text-amber-700'
                      : m.isPlayable && m.totalMatches > 0 && m.filledMatches === m.totalMatches
                        ? isDarkMode
                          ? 'text-emerald-400'
                          : 'text-emerald-700'
                        : subtle;

            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTeam(t.id)}
                aria-current={isSelected ? 'true' : undefined}
                className={`relative overflow-hidden w-full pl-3 pr-2.5 py-2.5 rounded-lg text-left transition flex items-center justify-between gap-2 ${
                  isSelected
                    ? isDarkMode
                      ? 'bg-[#132238] text-white ring-1 ring-slate-700/70'
                      : 'bg-white text-slate-950 shadow-2xs ring-1 ring-slate-200/90'
                    : isDarkMode
                      ? 'text-slate-300 hover:bg-[#132238]/45'
                      : 'text-slate-700 hover:bg-white/75'
                }`}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 inset-y-1.5 w-1 rounded-r-full"
                    style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                  />
                )}
                <div className="min-w-0">
                  <div className={`text-xs truncate ${isSelected ? 'font-black' : 'font-bold'}`}>
                    {t.name}
                  </div>
                  <div className={`text-[11px] truncate tabular-nums mt-0.5 ${subtle}`}>
                    {isOffseason
                      ? latestArchive
                        ? `${latestArchive.label} · ${t.players.length} players`
                        : `Off-Season · ${t.players.length} players`
                      : isPractice
                        ? `${t.matchInfo.date || 'Practice'} · ${m.inCount} IN`
                        : loggedMatch
                          ? formatLoggedAttribution(loggedMatch, currentUserUid)
                          : `${t.matchInfo.date || 'Date TBD'} · ${m.inCount} IN`}
                  </div>
                </div>
                <span className={`text-[11px] font-extrabold tabular-nums shrink-0 ${statusColor}`}>
                  {statusLabel}
                </span>
              </button>
              );
            })}
            </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Utility Links */}
      <div className={`mt-auto px-3 py-3 border-t space-y-1 ${lineClass}`}>
        {isMatchDayPreview && onExitMatchDayMode && (
          <button
            type="button"
            onClick={onExitMatchDayMode}
            className={`w-full min-h-[38px] px-3 py-1.5 mb-1 rounded-lg border text-xs font-extrabold flex items-center justify-between gap-2 transition ${
              isDarkMode
                ? 'bg-[#C4E62D]/15 hover:bg-[#C4E62D]/25 border-[#C4E62D]/35 text-[#C4E62D]'
                : 'bg-lime-100 hover:bg-lime-200/80 border-lime-300 text-[#0B192C]'
            }`}
          >
            <span className="truncate">Match-Day Mode</span>
            <X className="w-3.5 h-3.5 shrink-0 opacity-75" />
          </button>
        )}
        <button
          type="button"
          onClick={openNotificationsModal}
          className={`w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-sm font-semibold transition ${
            isDarkMode
              ? 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              : 'text-slate-700 hover:text-slate-950 hover:bg-slate-200/60'
          }`}
        >
          <span className="flex items-center gap-3 min-w-0">
            <Bell className="w-[17px] h-[17px] shrink-0" />
            <span className="truncate">Notifications</span>
          </span>
          {notificationsCount > 0 && (
            <span
              className={`text-xs font-black tabular-nums ${
                hasUnreadNotificationDot ? 'text-emerald-600 dark:text-lime-400' : subtle
              }`}
            >
              {notificationsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => openSettingsModal('hub')}
          className={`w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center gap-3 text-sm font-semibold transition ${
            isDarkMode
              ? 'text-slate-300 hover:text-white hover:bg-slate-800/60'
              : 'text-slate-700 hover:text-slate-950 hover:bg-slate-200/60'
          }`}
        >
          <Settings className="w-[17px] h-[17px] shrink-0" />
          <span className="truncate">Settings</span>
        </button>
      </div>
    </aside>
  );
}
