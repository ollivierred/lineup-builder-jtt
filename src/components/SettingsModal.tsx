import type { User } from 'firebase/auth';
import { useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type {
  AppState,
  AppTheme,
  MatchHistoryEntry,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { createDefaultCourts, uid } from '../utils/storage';
import {
  computeSeasonRecord,
  formatPhoneInput,
  getPlayerPhones,
  MAX_PLAYER_PHONES,
  normalizePlayerPhones
} from '../utils/teamHelpers';
import { applyPhonesToPlayer, extractPhonesFromText } from '../utils/phoneDirectory';
import { useDialogFocus } from '../utils/uiHelpers';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  GoogleDrive,
  GoogleG,
  HelpCircle,
  History,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Share,
  Sun,
  Trash,
  Upload,
  Users,
  X
} from './Icons';
import { GoogleDriveImportPanel } from './GoogleDriveImportPanel';
import { MatchHistorySettingsPanel } from './MatchHistorySettingsPanel';
import { PWAInstallButton } from './PWAControls';

interface SettingsModalProps {
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  selectTeam: (teamId: string) => void;
  deleteTeam: (teamId: string) => void;
  settingsTab: SettingsTab;
  setSettingsTab: (tab: SettingsTab) => void;
  settingsTemplateTab: TemplateKey;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  newPlayerName: string;
  setNewPlayerName: (name: string) => void;
  newPlayerGender: string;
  setNewPlayerGender: (gender: string) => void;
  newTeamName: string;
  setNewTeamName: (name: string) => void;
  cloudUser: User | null;
  isAuthReady: boolean;
  isCloudBusy: boolean;
  isWorkspaceOwner: boolean;
  effectiveWorkspaceOwnerId: string | null;
  activeSharedOwnerName: string;
  outgoingInvites: CoachInviteRecord[];
  incomingInvites: CoachInviteRecord[];
  newCoachName: string;
  setNewCoachName: (name: string) => void;
  newCoachPhone: string;
  setNewCoachPhone: (phone: string) => void;
  invitePhonesMap: Record<string, string>;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onPushLocalToCloud: () => void;
  onSwitchWorkspace: (ownerId: string) => void;
  onCreateTextCoCoachInvite: () => void;
  onTextCoCoachInvite: (invite: CoachInviteRecord) => void;
  onApproveCoCoachRequest: (invite: CoachInviteRecord) => void;
  onDeclineCoCoachRequest: (invite: CoachInviteRecord) => void;
  onResendCoCoachInvite: (invite: CoachInviteRecord) => void;
  onShareCoCoachInvite: (invite: CoachInviteRecord) => void;
  onAcceptCoachInvite: (invite: CoachInviteRecord) => void;
  onDeclineCoachInvite: (invite: CoachInviteRecord) => void;
  onRemoveCoCoach: (invite: CoachInviteRecord) => void;
  onLeaveSharedWorkspace: (invite: CoachInviteRecord) => void;
  pendingDeletePlayerId: string | null;
  setPendingDeletePlayerId: (id: string | null) => void;
  pendingDeleteTeamId: string | null;
  setPendingDeleteTeamId: (id: string | null) => void;
  settingsFileError: string;
  setSettingsFileError: (err: string) => void;
  isViewOnlyMode: boolean;
  setIsViewOnlyMode: React.Dispatch<React.SetStateAction<boolean>>;
  handleCsvRosterUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onImportRosterCsvText: (csvText: string) => boolean;
  resetTemplateToDefault: (key: TemplateKey) => void;
  downloadBackupJson: () => void;
  handleJsonBackupUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  openResetConfirmModal: () => void;
  updateAvailable: boolean;
  isCheckingUpdate: boolean;
  isUpdatingApp: boolean;
  lastUpdateCheckAt: number | null;
  onCheckForUpdates: () => void;
  onApplyUpdate: () => void;
  onOpenJttGuide: () => void;
  onUpdateLoggedMatch: (updated: MatchHistoryEntry) => void;
  onAddPastMatch: (entry: MatchHistoryEntry, position: 'top' | 'bottom') => void;
  onDeleteLoggedMatch: (matchId: string) => void;
  onRestoreDeletedMatch: (matchId: string) => void;
  onPermanentlyDeleteMatch: (matchId: string) => void;
  onEmptyDeletedMatches: () => void;
  showToast: (msg: string) => void;
  onClose: () => void;
  isDarkMode: boolean;
  setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  theme: AppTheme;
  ui: UiStyles;
}

const SECTION_TITLES: Record<SettingsTab, string> = {
  hub: 'Settings',
  roster: 'Roster & Contacts',
  templates: 'Message Templates',
  teams: 'Teams',
  history: 'Match History',
  sync: 'Co-Coaches & Workspaces',
  backup: 'Backups & Restore'
};

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'C').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function SettingsModal({
  appState,
  setAppState,
  activeTeam,
  updateActiveTeam,
  selectTeam,
  deleteTeam,
  settingsTab,
  setSettingsTab,
  settingsTemplateTab,
  setSettingsTemplateTab,
  newPlayerName,
  setNewPlayerName,
  newPlayerGender,
  setNewPlayerGender,
  newTeamName,
  setNewTeamName,
  cloudUser,
  isAuthReady,
  isCloudBusy,
  isWorkspaceOwner,
  effectiveWorkspaceOwnerId,
  activeSharedOwnerName,
  outgoingInvites,
  incomingInvites,
  newCoachName,
  setNewCoachName,
  newCoachPhone,
  setNewCoachPhone,
  invitePhonesMap,
  onCloudSignIn,
  onCloudSignOut,
  onPushLocalToCloud,
  onSwitchWorkspace,
  onCreateTextCoCoachInvite,
  onTextCoCoachInvite,
  onApproveCoCoachRequest,
  onDeclineCoCoachRequest,
  onResendCoCoachInvite,
  onShareCoCoachInvite,
  onAcceptCoachInvite,
  onDeclineCoachInvite,
  onRemoveCoCoach,
  onLeaveSharedWorkspace,
  pendingDeletePlayerId,
  setPendingDeletePlayerId,
  pendingDeleteTeamId,
  setPendingDeleteTeamId,
  settingsFileError,
  setSettingsFileError,
  isViewOnlyMode,
  setIsViewOnlyMode,
  handleCsvRosterUpload,
  onImportRosterCsvText,
  resetTemplateToDefault,
  downloadBackupJson,
  handleJsonBackupUpload,
  openResetConfirmModal,
  updateAvailable,
  isCheckingUpdate,
  isUpdatingApp,
  lastUpdateCheckAt,
  onCheckForUpdates,
  onApplyUpdate,
  onOpenJttGuide,
  onUpdateLoggedMatch,
  onAddPastMatch,
  onDeleteLoggedMatch,
  onRestoreDeletedMatch,
  onPermanentlyDeleteMatch,
  onEmptyDeletedMatches,
  showToast,
  onClose,
  isDarkMode,
  setIsDarkMode,
  theme,
  ui
}: SettingsModalProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const [newPlayerPhone, setNewPlayerPhone] = useState('');
  const [editingPhonePlayerId, setEditingPhonePlayerId] = useState<string | null>(null);
  const [editingPhonesDraft, setEditingPhonesDraft] = useState<string[]>(['']);
  const [isAddPlayerOpen, setIsAddPlayerOpen] = useState(false);
  const [isDriveImportOpen, setIsDriveImportOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const templateTabs: Array<[TemplateKey, string]> = [
    ['availability', '1. Availability'],
    ['followup', '2. Follow-Up'],
    ['lineup', '3. Lineup']
  ];

  // Harmonized with the rest of the app's exact canvas, cardSurface, and border tokens
  const sheetBg = isDarkMode
    ? 'bg-slate-950 text-slate-100 border-slate-800'
    : 'text-slate-900 border-slate-200/80';
  const groupCardBg = `border shadow-sm ${cardSurface}`;
  const groupDivide = dividerClass;
  const rowInteractive = isDarkMode
    ? 'hover:bg-slate-800/60 active:bg-slate-800'
    : 'hover:bg-slate-50 active:bg-slate-100/80';
  const rowIconTone = isDarkMode ? 'text-slate-300' : 'text-slate-600';
  const rowMetaTone = subtleText;

  const navigateSection = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setPendingDeletePlayerId(null);
    setPendingDeleteTeamId(null);
    setEditingPhonePlayerId(null);
    setEditingPhonesDraft(['']);
    setIsAddPlayerOpen(false);
    setIsDriveImportOpen(false);
  };

  const handleFileLabelKeyDown = (e: ReactKeyboardEvent<HTMLLabelElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.currentTarget.querySelector<HTMLInputElement>('input[type="file"]')?.click();
    }
  };

  const addPlayer = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const clean = newPlayerName.trim();
    if (!clean) return showToast('Enter a player name');
    const parsedPhones = extractPhonesFromText(newPlayerPhone);
    const fallbackSingle = parsedPhones.length > 0 ? parsedPhones : [formatPhoneInput(newPlayerPhone)].filter(Boolean);
    const basePlayer = {
      id: uid('p'),
      name: clean,
      gender: newPlayerGender,
      status: 'pending' as const,
      available: false
    };
    const nextPlayer = fallbackSingle.length > 0 ? applyPhonesToPlayer(basePlayer, fallbackSingle) : basePlayer;
    updateActiveTeam((t) => ({
      ...t,
      players: [...t.players, nextPlayer]
    }));
    setNewPlayerName('');
    setNewPlayerPhone('');
    showToast(`Added ${clean}`);
  };

  const savePlayerPhones = (playerId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const expanded = editingPhonesDraft.flatMap((val) => {
      const extracted = extractPhonesFromText(val);
      return extracted.length > 0 ? extracted : [val];
    });
    const normalized = normalizePlayerPhones(expanded);
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((pl) => (pl.id === playerId ? applyPhonesToPlayer(pl, normalized) : pl))
    }));
    setEditingPhonePlayerId(null);
    setEditingPhonesDraft(['']);
    showToast(
      normalized.length === 0
        ? 'Contact numbers cleared'
        : normalized.length === 1
          ? 'Contact number saved'
          : `Saved ${normalized.length} contact numbers`
    );
  };

  const createTeam = () => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const clean = newTeamName.trim();
    if (!clean) return showToast('Enter a team name');
    const created: Team = {
      id: uid('team'),
      name: clean,
      matchInfo: {
        date: '',
        opponent: '',
        location: '',
        homeAway: 'Home',
        checkInTime: '',
        doublesTime: '',
        singlesTime: '',
        locked: false
      },
      players: [],
      courts: createDefaultCourts(),
      history: []
    };
    setAppState((prev) => ({
      ...prev,
      teams: [...prev.teams, created],
      activeTeamId: created.id
    }));
    setNewTeamName('');
    showToast(`Created ${clean}`);
  };

  // Hub summary metadata
  const activeIncomingInvites = incomingInvites.filter((inv) => inv.status !== 'declined');
  const pendingIncomingCount = activeIncomingInvites.filter((inv) => inv.status === 'pending').length;
  const requestedIncomingCount = activeIncomingInvites.filter((inv) => inv.status === 'requested').length;
  const requestedOutgoingCount = outgoingInvites.filter((inv) => inv.status === 'requested').length;
  const confirmedOutgoingCount = outgoingInvites.filter((inv) => inv.status === 'accepted').length;
  const pendingOutgoingCount = outgoingInvites.filter((inv) => inv.status === 'pending').length;

  const accountSubtitle = !cloudUser
    ? 'Sync teams & co-coaches across devices'
    : requestedOutgoingCount > 0
      ? `${requestedOutgoingCount} co-coach approval${requestedOutgoingCount === 1 ? '' : 's'} needed`
      : pendingIncomingCount > 0
        ? `${pendingIncomingCount} pending co-coach invite${pendingIncomingCount === 1 ? '' : 's'}`
        : requestedIncomingCount > 0
          ? 'Waiting for head coach approval'
          : !isWorkspaceOwner
            ? `Shared · ${activeSharedOwnerName || 'Co-Coach'}`
            : confirmedOutgoingCount > 0 || pendingOutgoingCount > 0
              ? `My Teams · ${[
                  confirmedOutgoingCount > 0 ? `${confirmedOutgoingCount} confirmed` : '',
                  pendingOutgoingCount > 0 ? `${pendingOutgoingCount} pending` : ''
                ]
                  .filter(Boolean)
                  .join(', ')}`
              : 'My Teams · Co-Coaches & Sync';

  const activeSeasonRecord = computeSeasonRecord(activeTeam);
  const matchHistorySubtitle =
    activeSeasonRecord.total === 0
      ? 'View & edit match logs'
      : `${activeSeasonRecord.wins}-${activeSeasonRecord.losses}${activeSeasonRecord.ties > 0 ? `-${activeSeasonRecord.ties}` : ''} · ${activeSeasonRecord.total} logged`;

  const isHub = settingsTab === 'hub';

  const sortedOutgoingInvites = [...outgoingInvites].sort((a, b) => {
    const rank: Record<CoachInviteRecord['status'], number> = {
      requested: 0,
      accepted: 1,
      pending: 2,
      declined: 3
    };
    return rank[a.status] - rank[b.status];
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 sm:p-4 phone-landscape:p-2"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="fixed inset-0 hidden sm:block" onClick={onClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-[min(660px,calc(100dvh-1.5rem))] phone-landscape:h-[calc(100dvh-1rem)] sm:max-w-lg phone-landscape:max-w-xl sm:rounded-3xl phone-landscape:rounded-2xl shadow-2xl border flex flex-col overflow-hidden outline-none ${sheetBg}`}
        style={isDarkMode ? undefined : { backgroundColor: theme.bg }}
      >
        {/* TOP HEADER */}
        <div
          className={`px-4 py-3 flex items-center justify-between gap-2 shrink-0 border-b ${
            isDarkMode ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200/80 bg-white/85'
          }`}
        >
          {isHub ? (
            <h2 id="settings-modal-title" className="text-base font-extrabold tracking-tight">
              Settings
            </h2>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigateSection('hub')}
                aria-label="Back to Settings"
                {...btnProps('secondary', 'icon')}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 id="settings-modal-title" className="text-base font-extrabold tracking-tight truncate">
                {SECTION_TITLES[settingsTab]}
              </h2>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CONTENT BODY */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* 0. SETTINGS HUB */}
          {isHub && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3.5 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] space-y-3.5">
              {/* Block 1: Account / Cloud Sync Profile Card -> Opens Co-Coaches & Workspaces */}
              <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                <button
                  type="button"
                  onClick={() => navigateSection('sync')}
                  className={`w-full px-4 py-4 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  {/* Circular Avatar */}
                  {cloudUser?.photoURL && !avatarFailed ? (
                    <img
                      src={cloudUser.photoURL}
                      alt={cloudUser.displayName || 'Coach profile'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-12 h-12 rounded-full object-cover shrink-0 ring-2"
                      style={{ ['--tw-ring-color' as string]: isDarkMode ? theme.accent400 : theme.dark900 }}
                    />
                  ) : (
                    <div
                      className="w-12 h-12 rounded-full shrink-0 flex items-center justify-center font-extrabold text-base ring-2"
                      style={{
                        backgroundColor: theme.dark900,
                        color: theme.accent400,
                        ['--tw-ring-color' as string]: isDarkMode ? theme.accent400 : theme.dark900
                      }}
                    >
                      {cloudUser ? getInitials(cloudUser.displayName, cloudUser.email) : <Cloud className="w-5 h-5" />}
                    </div>
                  )}

                  {/* Name, Email & Workspace Summary */}
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-extrabold leading-tight truncate">
                      {cloudUser ? cloudUser.displayName || 'Google Account' : 'Cloud Sync'}
                    </div>
                    {cloudUser && cloudUser.email && (
                      <div className={`text-xs mt-0.5 truncate ${rowMetaTone}`}>{cloudUser.email}</div>
                    )}
                    <div
                      className="mt-0.5 text-xs font-semibold truncate"
                      style={cloudUser ? { color: isDarkMode ? theme.accent400 : '#047857' } : undefined}
                    >
                      {cloudUser ? accountSubtitle : <span className={rowMetaTone}>{accountSubtitle}</span>}
                    </div>
                  </div>

                  {/* Direct Navigation Chevron */}
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>
              </div>

              {/* Block 2: Full-width Google Sign-In Pill (only when signed out) */}
              {!cloudUser && (
                <button
                  type="button"
                  disabled={!isAuthReady || isCloudBusy}
                  onClick={onCloudSignIn}
                  className={`w-full min-h-[52px] px-5 py-3.5 rounded-full flex items-center justify-center gap-3 transition disabled:opacity-50 ${groupCardBg} ${rowInteractive}`}
                >
                  <GoogleG className="w-5 h-5 shrink-0" />
                  <span className="text-[15px] font-semibold truncate">
                    {isCloudBusy ? 'Signing in...' : 'Sign in with Google'}
                  </span>
                </button>
              )}

              {/* Block 3: Unified Grouped Settings Menu List */}
              <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                <button
                  type="button"
                  onClick={() => navigateSection('roster')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Users className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Roster &amp; Contacts</span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('templates')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <MessageSquare className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Message Templates</span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('teams')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <LayoutGrid className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Teams</span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('history')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <History className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold truncate">Match History</div>
                    <div className={`text-xs truncate tabular-nums ${rowMetaTone}`}>
                      {matchHistorySubtitle}
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('backup')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Download className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Backups &amp; Restore</span>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isDarkMode}
                  aria-label="Toggle Dark Mode"
                  onClick={() => setIsDarkMode((d) => !d)}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  {isDarkMode ? (
                    <Moon className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  ) : (
                    <Sun className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold truncate">Dark Mode</div>
                    <div className={`text-xs truncate ${rowMetaTone}`}>
                      {isDarkMode ? 'Dark appearance' : 'Light appearance'}
                    </div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      isDarkMode ? '' : 'bg-slate-300'
                    }`}
                    style={isDarkMode ? { backgroundColor: theme.accent400 } : undefined}
                  >
                    <span
                      className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                        isDarkMode ? 'translate-x-5 bg-slate-950' : 'translate-x-0 bg-white'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isViewOnlyMode}
                  aria-label="Toggle View-Only Mode"
                  onClick={() => setIsViewOnlyMode((v) => !v)}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Lock className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold truncate">View-Only Mode</div>
                    <div className={`text-xs truncate ${rowMetaTone}`}>Lock lineup &amp; scores</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      isViewOnlyMode
                        ? ''
                        : isDarkMode
                          ? 'bg-slate-700'
                          : 'bg-slate-300'
                    }`}
                    style={
                      isViewOnlyMode
                        ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                        : undefined
                    }
                  >
                    <span
                      className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                        isViewOnlyMode
                          ? isDarkMode
                            ? 'translate-x-5 bg-slate-950'
                            : 'translate-x-5 bg-white'
                          : 'translate-x-0 bg-white'
                      }`}
                    />
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isCheckingUpdate || isUpdatingApp}
                  onClick={updateAvailable ? onApplyUpdate : onCheckForUpdates}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition disabled:opacity-70 ${rowInteractive}`}
                >
                  <RefreshCw
                    className={`w-5 h-5 shrink-0 ${
                      isCheckingUpdate || isUpdatingApp ? 'animate-spin' : ''
                    } ${updateAvailable ? '' : rowIconTone}`}
                    style={
                      updateAvailable
                        ? { color: isDarkMode ? theme.accent400 : theme.dark900 }
                        : undefined
                    }
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-semibold truncate">
                        {updateAvailable ? 'Update Ready' : 'App Updates'}
                      </span>
                      {updateAvailable && (
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                        />
                      )}
                    </div>
                    <div className={`text-xs truncate ${rowMetaTone}`}>
                      {isUpdatingApp
                        ? 'Installing latest version...'
                        : updateAvailable
                          ? 'Tap to load the newest version'
                          : isCheckingUpdate
                            ? 'Checking for updates...'
                            : lastUpdateCheckAt
                              ? `Up to date · Checked ${new Date(lastUpdateCheckAt).toLocaleTimeString([], {
                                  hour: 'numeric',
                                  minute: '2-digit'
                                })}`
                              : 'Check for the latest version'}
                    </div>
                  </div>
                  {updateAvailable ? (
                    <span
                      className="px-3 py-1 rounded-full text-xs font-extrabold shrink-0"
                      style={{
                        backgroundColor: theme.accent400,
                        color: theme.accentText
                      }}
                    >
                      {isUpdatingApp ? 'Updating...' : 'Update'}
                    </span>
                  ) : (
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                        isDarkMode
                          ? 'bg-slate-800 text-slate-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isCheckingUpdate ? 'Checking' : 'Check'}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenJttGuide();
                  }}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <HelpCircle className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold truncate">JTT Quick Guide</div>
                    <div className={`text-xs truncate ${rowMetaTone}`}>
                      Weekly checklist, split hours, defaults &amp; terms
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>
                <PWAInstallButton
                  theme={theme}
                  isDarkMode={isDarkMode}
                  onInstalled={() => showToast('App installed!')}
                />
              </div>

              {/* Block 4: Separated Destructive Action Card */}
              <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                <button
                  type="button"
                  onClick={() => {
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    onClose();
                    openResetConfirmModal();
                  }}
                  className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <RotateCcw className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold truncate">Reset</div>
                    <div className={`text-xs truncate ${rowMetaTone}`}>
                      Log results, reset courts &amp; load next match
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                </button>
              </div>
            </div>
          )}

          {/* 1. ROSTER DETAIL VIEW */}
          {settingsTab === 'roster' && (() => {
            const editingPhonePlayer = editingPhonePlayerId
              ? activeTeam.players.find((pl) => pl.id === editingPhonePlayerId) || null
              : null;

            const activeIdx = Math.max(
              0,
              appState.teams.findIndex((t) => t.id === activeTeam.id)
            );
            const phoneCount = activeTeam.players.filter((p) => getPlayerPhones(p).length > 0).length;

            const switchRosterTeam = (teamId: string) => {
              selectTeam(teamId);
              setEditingPhonePlayerId(null);
              setEditingPhonesDraft(['']);
              setPendingDeletePlayerId(null);
              setIsAddPlayerOpen(false);
              setIsDriveImportOpen(false);
            };

            const cycleRosterTeam = (delta: -1 | 1) => {
              if (appState.teams.length < 2) return;
              const nextIdx = (activeIdx + delta + appState.teams.length) % appState.teams.length;
              switchRosterTeam(appState.teams[nextIdx].id);
            };

            const showAddForm = !editingPhonePlayer && !isDriveImportOpen && (isAddPlayerOpen || activeTeam.players.length === 0);

            const scrollInputIntoView = (el: HTMLInputElement) => {
              window.setTimeout(() => {
                el.scrollIntoView({ block: 'center', behavior: 'smooth' });
              }, 160);
            };

            return (
              <div className="p-3.5 flex-1 min-h-0 flex flex-col gap-2.5">
                {appState.teams.length > 1 && (
                  <div className={`rounded-2xl px-2 py-1.5 flex items-center gap-2 shrink-0 ${groupCardBg}`}>
                    <button
                      type="button"
                      onClick={() => cycleRosterTeam(-1)}
                      aria-label="Previous team"
                      {...btnProps('secondary', 'icon')}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="flex-1 min-w-0 text-center px-1">
                      <div className="text-base sm:text-sm font-extrabold truncate">
                        {activeTeam.name}
                      </div>
                      <div className={`text-[11px] font-medium tabular-nums truncate ${rowMetaTone}`}>
                        {phoneCount}/{activeTeam.players.length} phones · Team {activeIdx + 1} of{' '}
                        {appState.teams.length}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => cycleRosterTeam(1)}
                      aria-label="Next team"
                      {...btnProps('secondary', 'icon')}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Compact Roster Toolbar: puts the roster immediately near the top */}
                <div className="px-1 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <span className={`text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
                      {activeTeam.players.length} {activeTeam.players.length === 1 ? 'Player' : 'Players'}
                      {appState.teams.length === 1 && activeTeam.players.length > 0
                        ? ` · ${phoneCount} phones`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (isViewOnlyMode) return showToast('View-Only Mode is active');
                        setEditingPhonePlayerId(null);
                        setEditingPhonesDraft(['']);
                        setPendingDeletePlayerId(null);
                        setIsAddPlayerOpen(false);
                        setIsDriveImportOpen((v) => !v);
                      }}
                      title="Import Google Sheet or CSV from Google Drive"
                      aria-label="Import roster from Google Drive"
                      aria-expanded={isDriveImportOpen}
                      {...btnProps(isDriveImportOpen ? 'primary' : 'secondary', 'sm', 'shrink-0')}
                    >
                      <GoogleDrive className="w-3.5 h-3.5" />
                      <span>Drive</span>
                    </button>
                    <label
                      tabIndex={0}
                      role="button"
                      title="Import CSV (supports multiple parent phones per player)"
                      aria-label="Import roster CSV (supports multiple parent phones per player)"
                      onKeyDown={handleFileLabelKeyDown}
                      {...btnProps('secondary', 'sm', 'cursor-pointer shrink-0')}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>CSV</span>
                      <input type="file" accept=".csv,text/csv" onChange={handleCsvRosterUpload} className="hidden" />
                    </label>
                    {activeTeam.players.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isViewOnlyMode) return showToast('View-Only Mode is active');
                          setEditingPhonePlayerId(null);
                          setEditingPhonesDraft(['']);
                          setPendingDeletePlayerId(null);
                          setIsDriveImportOpen(false);
                          setIsAddPlayerOpen((v) => !v);
                        }}
                        {...btnProps(isAddPlayerOpen ? 'secondary' : 'primary', 'sm', 'shrink-0')}
                      >
                        {isAddPlayerOpen ? 'Done' : '+ Add'}
                      </button>
                    )}
                  </div>
                </div>

                {isDriveImportOpen && (
                  <GoogleDriveImportPanel
                    isDarkMode={isDarkMode}
                    theme={theme}
                    ui={ui}
                    onImportCsvText={onImportRosterCsvText}
                    onClose={() => setIsDriveImportOpen(false)}
                    showToast={showToast}
                  />
                )}

                {editingPhonePlayer && (
                  <div
                    className={`rounded-2xl border-2 p-3 space-y-2.5 shrink-0 shadow-sm ${cardSurface}`}
                    style={{ borderColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-xs font-extrabold truncate">
                          Contacts — {editingPhonePlayer.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPhonePlayerId(null);
                          setEditingPhonesDraft(['']);
                        }}
                        className={`text-xs font-bold shrink-0 ${subtleText}`}
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="space-y-2">
                      {editingPhonesDraft.map((draftVal, idx) => (
                        <div key={`${editingPhonePlayer.id}-${idx}`} className="flex items-center gap-1.5">
                          <input
                            type="tel"
                            inputMode="tel"
                            autoFocus={idx === 0}
                            enterKeyHint={idx === editingPhonesDraft.length - 1 ? 'done' : 'next'}
                            aria-label={`Contact phone ${idx + 1} for ${editingPhonePlayer.name}`}
                            value={draftVal}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditingPhonesDraft((prev) => prev.map((item, i) => (i === idx ? val : item)));
                            }}
                            onBlur={() => {
                              setEditingPhonesDraft((prev) =>
                                prev.map((item, i) => (i === idx ? formatPhoneInput(item) : item))
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') savePlayerPhones(editingPhonePlayer.id);
                              if (e.key === 'Escape') {
                                setEditingPhonePlayerId(null);
                                setEditingPhonesDraft(['']);
                              }
                            }}
                            placeholder={idx === 0 ? '(555) 123-4567' : `Contact #${idx + 1} phone`}
                            className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                          />
                          {editingPhonesDraft.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPhonesDraft((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label={`Remove phone ${idx + 1}`}
                              {...btnProps('secondary', 'icon')}
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      {editingPhonesDraft.length < MAX_PLAYER_PHONES ? (
                        <button
                          type="button"
                          onClick={() => setEditingPhonesDraft((prev) => [...prev, ''])}
                          {...btnProps('secondary', 'sm')}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Number</span>
                        </button>
                      ) : (
                        <span className={`text-[11px] font-semibold ${subtleText}`}>
                          Max {MAX_PLAYER_PHONES} numbers
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => savePlayerPhones(editingPhonePlayer.id)}
                        {...btnProps('primary', 'sm', 'shrink-0')}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {showAddForm && (
                  <div className={`rounded-2xl p-3 space-y-2 shrink-0 ${groupCardBg}`}>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        autoFocus={isAddPlayerOpen}
                        aria-label="New player name"
                        value={newPlayerName}
                        onChange={(e) => setNewPlayerName(e.target.value)}
                        onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') addPlayer();
                        }}
                        placeholder="Player name"
                        className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                      />
                      <div className="relative shrink-0">
                        <select
                          aria-label="Player gender"
                          value={newPlayerGender}
                          onChange={(e) => setNewPlayerGender(e.target.value)}
                          className={`appearance-none pl-3 pr-7 py-2 rounded-xl border text-base sm:text-sm font-bold ${inputSurface}`}
                        >
                          <option value="M">M</option>
                          <option value="F">F</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 stroke-[2.25] text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                      <button type="button" onClick={addPlayer} {...btnProps('primary', 'sm', 'shrink-0')}>
                        Add
                      </button>
                    </div>
                    <input
                      type="tel"
                      inputMode="tel"
                      aria-label="Contact phone number (optional)"
                      value={newPlayerPhone}
                      onChange={(e) => setNewPlayerPhone(e.target.value)}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onBlur={() => setNewPlayerPhone((prev) => formatPhoneInput(prev))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addPlayer();
                      }}
                      placeholder="Contact phone (optional)"
                      className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                    />
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 pb-[calc(1rem+max(1.25rem,env(safe-area-inset-bottom)))]">
                  <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                    {activeTeam.players.length === 0 ? (
                      <div className={`p-6 text-center text-sm ${rowMetaTone}`}>
                        No players added yet. Add players above or upload a CSV file.
                      </div>
                    ) : (
                      activeTeam.players.map((p) => {
                        const isPending = pendingDeletePlayerId === p.id;
                        const isEditingPhone = editingPhonePlayerId === p.id;
                        const playerPhones = getPlayerPhones(p);
                        const startPhoneEdit = () => {
                          if (isViewOnlyMode) return showToast('View-Only Mode is active');
                          setPendingDeletePlayerId(null);
                          setIsAddPlayerOpen(false);
                          setIsDriveImportOpen(false);
                          if (isEditingPhone) {
                            setEditingPhonePlayerId(null);
                            setEditingPhonesDraft(['']);
                          } else {
                            setEditingPhonePlayerId(p.id);
                            setEditingPhonesDraft(playerPhones.length > 0 ? playerPhones : ['']);
                          }
                        };
                        return (
                          <div
                            key={p.id}
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 transition ${
                              isEditingPhone
                                ? isDarkMode
                                  ? 'bg-slate-800/80'
                                  : 'bg-lime-50/80'
                                : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-extrabold truncate">{p.name}</span>
                                {p.gender && (
                                  <span className={`text-xs font-bold shrink-0 ${rowMetaTone}`}>{p.gender}</span>
                                )}
                              </div>
                              {playerPhones.length > 0 && (
                                <button
                                  type="button"
                                  onClick={startPhoneEdit}
                                  className={`text-xs font-semibold mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left ${rowMetaTone}`}
                                >
                                  <span className="inline-flex items-center gap-1">
                                    <Phone className="w-3 h-3 shrink-0" />
                                    <span>{playerPhones.join(' · ')}</span>
                                  </span>
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {isPending ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeletePlayerId(null)}
                                    {...btnProps('secondary', 'sm')}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateActiveTeam((t) => ({
                                        ...t,
                                        players: t.players.filter((pl) => pl.id !== p.id),
                                        courts: t.courts.map((c) => ({
                                          ...c,
                                          slots: c.slots.map((sid) => (sid === p.id ? '' : sid))
                                        }))
                                      }));
                                      setPendingDeletePlayerId(null);
                                      if (editingPhonePlayerId === p.id) setEditingPhonePlayerId(null);
                                      showToast('Player removed');
                                    }}
                                    {...btnProps('destructive', 'sm')}
                                  >
                                    Confirm
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={startPhoneEdit}
                                    aria-label={
                                      playerPhones.length > 0
                                        ? `Edit phones for ${p.name}`
                                        : `Add phone for ${p.name}`
                                    }
                                    title={
                                      playerPhones.length > 0
                                        ? `Edit phones (${playerPhones.join(', ')})`
                                        : 'Add contact phone'
                                    }
                                    {...btnProps(isEditingPhone ? 'primary' : 'secondary', 'icon')}
                                  >
                                    <Phone className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                                      setEditingPhonePlayerId(null);
                                      setPendingDeletePlayerId(p.id);
                                    }}
                                    aria-label={`Remove ${p.name}`}
                                    title={`Remove ${p.name}`}
                                    {...btnProps('destructive', 'icon')}
                                  >
                                    <Trash className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <p className={`text-center text-[11px] ${rowMetaTone}`}>
                    CSV: first,last,phone or Name, M/F, Phone (matches existing players)
                  </p>
                </div>
              </div>
            );
          })()}

          {/* 2. TEMPLATES DETAIL VIEW */}
          {settingsTab === 'templates' && (
            <div className="p-4 pb-[calc(1rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 flex flex-col space-y-3.5">
              <div
                role="tablist"
                aria-label="Template types"
                className={`grid grid-cols-3 p-1 rounded-xl gap-1 shrink-0 ${segmentedTrack}`}
              >
                {templateTabs.map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={settingsTemplateTab === id}
                    onClick={() => setSettingsTemplateTab(id)}
                    {...segmentedTabProps(settingsTemplateTab === id, 'py-2 px-1 text-xs truncate')}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className={`flex-1 min-h-0 flex flex-col rounded-2xl overflow-hidden ${groupCardBg}`}>
                <div
                  className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
                  }`}
                >
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold truncate">
                      {settingsTemplateTab === 'availability'
                        ? 'Availability Text'
                        : settingsTemplateTab === 'followup'
                          ? 'Follow-Up Text'
                          : 'Lineup Text'}
                    </h3>
                    <p className={`text-xs leading-snug ${rowMetaTone}`}>
                      {settingsTemplateTab === 'availability'
                        ? 'Initial availability check-in message'
                        : settingsTemplateTab === 'followup'
                          ? 'Reminder message for unanswered players'
                          : 'Outgoing match lineup & subs message'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => resetTemplateToDefault(settingsTemplateTab)}
                    {...btnProps('secondary', 'sm', 'shrink-0')}
                  >
                    Reset
                  </button>
                </div>

                <div className="p-3 flex-1 min-h-0 flex flex-col">
                  <textarea
                    aria-label="Message template editor"
                    readOnly={isViewOnlyMode}
                    value={appState.templates[settingsTemplateTab] || ''}
                    onChange={(e) => {
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                      const val = e.target.value;
                      setAppState((prev) => ({
                        ...prev,
                        templates: { ...prev.templates, [settingsTemplateTab]: val }
                      }));
                    }}
                    className={`flex-1 min-h-0 w-full p-3 rounded-xl border text-base sm:text-sm font-mono leading-relaxed resize-none ${inputSurface}`}
                  />
                </div>

                <div
                  className={`px-4 py-3 border-t shrink-0 space-y-1.5 ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
                  }`}
                >
                  <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                    Available Tags (tap to insert)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      '[First Name]',
                      '[Full Name]',
                      '[<First Name/>]',
                      '[Team]',
                      '[Opponent]',
                      '[Date]',
                      '[Location]',
                      '[Home/Away]',
                      '[Check-In]',
                      '[RSVP Link]',
                      '[Lineup]',
                      '[Subs]'
                    ].map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          if (isViewOnlyMode) return showToast('View-Only Mode is active');
                          setAppState((prev) => {
                            const cur = prev.templates[settingsTemplateTab] || '';
                            const sep = cur && !/\s$/.test(cur) ? ' ' : '';
                            return {
                              ...prev,
                              templates: { ...prev.templates, [settingsTemplateTab]: `${cur}${sep}${tag}` }
                            };
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md border text-xs font-mono font-semibold hover:opacity-80 active:scale-95 transition ${mutedSurface}`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. TEAMS DETAIL VIEW */}
          {settingsTab === 'teams' && (
            <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
              <div className={`rounded-2xl p-4 space-y-2 ${groupCardBg}`}>
                <label htmlFor="active-team-name-input" className="block text-sm font-extrabold">
                  Active Team Name
                </label>
                <input
                  id="active-team-name-input"
                  type="text"
                  readOnly={isViewOnlyMode}
                  value={activeTeam.name}
                  onChange={(e) => {
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    updateActiveTeam((t) => ({ ...t, name: e.target.value }));
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl border text-base sm:text-sm font-bold ${inputSurface}`}
                />
              </div>

              <div className="space-y-2">
                <div className={`px-1 text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
                  Teams ({appState.teams.length})
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  {appState.teams.map((t) => {
                    const isPending = pendingDeleteTeamId === t.id;
                    return (
                      <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold truncate">{t.name}</div>
                          <div className={`text-xs tabular-nums ${rowMetaTone}`}>
                            {t.players.length} {t.players.length === 1 ? 'player' : 'players'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {t.id !== activeTeam.id ? (
                            <button
                              type="button"
                              onClick={() => selectTeam(t.id)}
                              {...btnProps('secondary', 'sm')}
                            >
                              Switch
                            </button>
                          ) : (
                            <span
                              className="text-xs font-bold px-2"
                              style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                            >
                              Active
                            </span>
                          )}

                          {isWorkspaceOwner &&
                            appState.teams.length > 1 &&
                            (isPending ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteTeamId(null)}
                                  {...btnProps('secondary', 'sm')}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteTeam(t.id);
                                    setPendingDeleteTeamId(null);
                                  }}
                                  {...btnProps('destructive', 'sm')}
                                >
                                  Delete
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isViewOnlyMode) return showToast('View-Only Mode is active');
                                  setPendingDeleteTeamId(t.id);
                                }}
                                {...btnProps('destructive', 'sm')}
                              >
                                Remove
                              </button>
                            ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className={`rounded-2xl p-3 flex items-center gap-2 ${groupCardBg}`}>
                  <input
                    type="text"
                    aria-label="New team name"
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') createTeam();
                    }}
                    placeholder="New Team Name"
                    className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                  />
                  <button
                    type="button"
                    onClick={createTeam}
                    {...btnProps('primary', 'md', 'shrink-0')}
                  >
                    + Create
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4. CO-COACHES & SYNC DETAIL VIEW */}
          {settingsTab === 'sync' && (
            <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
              {cloudUser ? (
                <>
                  <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold truncate">
                        {cloudUser.displayName || 'Google Account'}
                      </div>
                      {cloudUser.email && (
                        <div className={`text-xs truncate mt-0.5 ${rowMetaTone}`}>{cloudUser.email}</div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isCloudBusy}
                        onClick={onPushLocalToCloud}
                        {...btnProps('primary', 'sm', 'disabled:opacity-50')}
                      >
                        {isCloudBusy ? 'Syncing...' : 'Sync Now'}
                      </button>
                      <button
                        type="button"
                        disabled={isCloudBusy}
                        onClick={onCloudSignOut}
                        {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>

                  {(activeIncomingInvites.length > 0 || !isWorkspaceOwner) && (
                    <div className="space-y-2">
                      <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                        Workspaces
                      </div>
                      <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                        <div className="px-4 py-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">My Teams</div>
                            <div className={`text-xs truncate ${rowMetaTone}`}>Your own workspace</div>
                          </div>
                          {isWorkspaceOwner ? (
                            <span
                              className="text-xs font-bold shrink-0"
                              style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                            >
                              Active
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isCloudBusy}
                              onClick={() => onSwitchWorkspace(cloudUser.uid)}
                              {...btnProps('secondary', 'sm', 'shrink-0 disabled:opacity-50')}
                            >
                              Switch
                            </button>
                          )}
                        </div>

                        {activeIncomingInvites.map((inv) => {
                          const isCurrent = effectiveWorkspaceOwnerId === inv.workspaceOwnerId;
                          const isPending = inv.status === 'pending';
                          const isRequested = inv.status === 'requested';
                          return (
                            <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm font-bold truncate">{inv.ownerName}</span>
                                  {(isPending || isRequested) && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                                        isDarkMode
                                          ? 'bg-amber-500/20 text-amber-300'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      <Clock className="w-2.5 h-2.5" />
                                      {isRequested ? 'Waiting' : 'Pending'}
                                    </span>
                                  )}
                                </div>
                                <div className={`text-xs truncate ${rowMetaTone}`}>
                                  {isRequested
                                    ? `Waiting for ${inv.ownerName} to approve`
                                    : isPending
                                      ? 'Tap Accept to confirm co-coach access'
                                      : 'Shared co-coach teams'}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isRequested ? (
                                  <button
                                    type="button"
                                    disabled={isCloudBusy}
                                    onClick={() => onDeclineCoachInvite(inv)}
                                    {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                                  >
                                    Cancel
                                  </button>
                                ) : isPending ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isCloudBusy}
                                      onClick={() => onAcceptCoachInvite(inv)}
                                      {...btnProps('primary', 'sm', 'disabled:opacity-50')}
                                    >
                                      Accept
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isCloudBusy}
                                      onClick={() => onDeclineCoachInvite(inv)}
                                      {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                                    >
                                      Decline
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    {isCurrent ? (
                                      <span
                                        className="text-xs font-bold px-1.5"
                                        style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                                      >
                                        Active
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isCloudBusy}
                                        onClick={() => onSwitchWorkspace(inv.workspaceOwnerId)}
                                        {...btnProps('primary', 'sm', 'disabled:opacity-50')}
                                      >
                                        Open
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={isCloudBusy}
                                      onClick={() => onLeaveSharedWorkspace(inv)}
                                      {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                                    >
                                      Leave
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isWorkspaceOwner ? (
                    <div className="space-y-2">
                      <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                        Share With Co-Coaches
                      </div>
                      <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                        <p className={`text-xs leading-snug ${rowMetaTone}`}>
                          Text a single-use invite link to your co-coach&apos;s phone. Once they sign in with Google and request access, tap Approve below.
                        </p>
                        <div className="space-y-2">
                          <input
                            type="text"
                            aria-label="Co-coach name"
                            value={newCoachName}
                            onChange={(e) => setNewCoachName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && newCoachName.trim()) onCreateTextCoCoachInvite();
                            }}
                            placeholder="Co-coach name (e.g. Coach Alex)"
                            className={`w-full px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="tel"
                              inputMode="tel"
                              aria-label="Co-coach phone number"
                              value={newCoachPhone}
                              onChange={(e) => setNewCoachPhone(e.target.value)}
                              onBlur={() => setNewCoachPhone(formatPhoneInput(newCoachPhone))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && newCoachName.trim()) onCreateTextCoCoachInvite();
                              }}
                              placeholder="(555) 123-4567"
                              className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                            />
                            <button
                              type="button"
                              disabled={isCloudBusy || !newCoachName.trim()}
                              onClick={onCreateTextCoCoachInvite}
                              {...btnProps('primary', 'md', 'shrink-0 disabled:opacity-50')}
                            >
                              <MessageSquare className="w-4 h-4 shrink-0" />
                              <span>Text Invite</span>
                            </button>
                          </div>
                        </div>
                        {sortedOutgoingInvites.length > 0 && (
                          <div
                            className={`rounded-2xl overflow-hidden divide-y border ${
                              isDarkMode ? 'border-slate-800 divide-slate-800' : 'border-slate-200/80 divide-slate-200/70'
                            }`}
                          >
                            {sortedOutgoingInvites.map((inv) => {
                              const isRequested = inv.status === 'requested';
                              const isAccepted = inv.status === 'accepted';
                              const isDeclined = inv.status === 'declined';
                              const isPending = inv.status === 'pending';
                              const savedPhone = invitePhonesMap[inv.id] || '';
                              const displayName =
                                inv.coachName || inv.inviteeName || inv.coachEmail || 'Co-Coach';
                              const subtitle = isRequested
                                ? inv.inviteeName && inv.coachName && inv.inviteeName !== inv.coachName
                                  ? `${inv.coachEmail} · Invited as ${inv.inviteeName}`
                                  : inv.coachEmail
                                : isAccepted
                                  ? inv.coachEmail
                                  : isPending
                                    ? savedPhone ||
                                      (inv.inviteMode === 'link'
                                        ? 'Waiting for co-coach to tap link'
                                        : inv.coachEmail)
                                    : inv.coachEmail || savedPhone;

                              return (
                                <div
                                  key={inv.id}
                                  className={`px-3.5 py-3 space-y-2 ${
                                    isRequested
                                      ? isDarkMode
                                        ? 'bg-amber-500/10'
                                        : 'bg-amber-50/80'
                                      : ''
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                        <span className="text-sm font-bold truncate">{displayName}</span>
                                        <span
                                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                                            isRequested
                                              ? isDarkMode
                                                ? 'bg-amber-400/20 text-amber-200'
                                                : 'bg-amber-200/90 text-amber-950'
                                              : isAccepted
                                                ? isDarkMode
                                                  ? 'bg-emerald-500/15 text-emerald-300'
                                                  : 'bg-emerald-100 text-emerald-800'
                                                : isDeclined
                                                  ? isDarkMode
                                                    ? 'bg-rose-500/15 text-rose-300'
                                                    : 'bg-rose-100 text-rose-700'
                                                  : isDarkMode
                                                    ? 'bg-slate-800 text-slate-300'
                                                    : 'bg-slate-200/80 text-slate-700'
                                          }`}
                                        >
                                          {isAccepted && <Check className="w-2.5 h-2.5" />}
                                          {(isPending || isRequested) && <Clock className="w-2.5 h-2.5" />}
                                          {isRequested
                                            ? 'Needs Approval'
                                            : isAccepted
                                              ? 'Confirmed'
                                              : isDeclined
                                                ? 'Declined'
                                                : 'Pending'}
                                        </span>
                                      </div>
                                      {subtitle && subtitle !== displayName && (
                                        <div className={`text-xs truncate mt-0.5 ${rowMetaTone}`}>{subtitle}</div>
                                      )}
                                    </div>
                                    {!isRequested && (
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {isPending && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => onTextCoCoachInvite(inv)}
                                              aria-label={`Text invite link to ${displayName}`}
                                              {...btnProps('secondary', 'sm', 'shrink-0')}
                                            >
                                              <MessageSquare className="w-3.5 h-3.5" />
                                              <span>Text</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => onShareCoCoachInvite(inv)}
                                              aria-label={`Share invite link with ${displayName}`}
                                              {...btnProps('secondary', 'icon', 'shrink-0')}
                                            >
                                              <Share className="w-3.5 h-3.5" />
                                            </button>
                                          </>
                                        )}
                                        {isDeclined && inv.inviteMode !== 'link' && inv.coachEmail && (
                                          <button
                                            type="button"
                                            disabled={isCloudBusy}
                                            onClick={() => onResendCoCoachInvite(inv)}
                                            aria-label={`Resend invite to ${displayName}`}
                                            {...btnProps('secondary', 'sm', 'shrink-0 disabled:opacity-50')}
                                          >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            <span>Resend</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          disabled={isCloudBusy}
                                          onClick={() => onRemoveCoCoach(inv)}
                                          {...btnProps('destructive', 'sm', 'shrink-0 disabled:opacity-50')}
                                        >
                                          Remove
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  {isRequested && (
                                    <div className="flex items-center gap-2 pt-0.5">
                                      <button
                                        type="button"
                                        disabled={isCloudBusy}
                                        onClick={() => onApproveCoCoachRequest(inv)}
                                        {...btnProps('primary', 'sm', 'flex-1 disabled:opacity-50')}
                                      >
                                        <Check className="w-3.5 h-3.5 shrink-0" />
                                        <span>Approve</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isCloudBusy}
                                        onClick={() => onDeclineCoCoachRequest(inv)}
                                        {...btnProps('destructive', 'sm', 'shrink-0 disabled:opacity-50')}
                                      >
                                        Decline
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className={`rounded-2xl p-4 text-xs leading-relaxed ${groupCardBg} ${rowMetaTone}`}>
                      Shared teams from{' '}
                      <strong className="font-bold">{activeSharedOwnerName || 'your co-coach'}</strong>. Changes sync live across devices.
                    </div>
                  )}
                </>
              ) : (
                <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                  <div>
                    <div className="text-sm font-extrabold">Cloud Sync</div>
                    <p className={`text-xs leading-relaxed mt-1 ${rowMetaTone}`}>
                      Sign in with Google to sync teams, lineups, scores, and co-coaches across devices.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isAuthReady || isCloudBusy}
                    onClick={onCloudSignIn}
                    {...btnProps('primary', 'md', 'w-full disabled:opacity-50')}
                  >
                    <GoogleG className="w-4 h-4 shrink-0" />
                    <span>{isCloudBusy ? 'Signing in...' : 'Sign in with Google'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 5. BACKUPS & RESTORE DETAIL VIEW (Backup File) */}
          {settingsTab === 'backup' && (
            <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
              <div className="space-y-2">
                <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Backup File (.json)
                </div>
                <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                  <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                    Save a backup of your teams, rosters, templates, and history—or restore one here.
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button type="button" onClick={downloadBackupJson} {...btnProps('secondary', 'md', 'w-full')}>
                      <Download className="w-4 h-4 shrink-0" />
                      <span>Save Backup</span>
                    </button>
                    <label
                      tabIndex={0}
                      role="button"
                      onKeyDown={handleFileLabelKeyDown}
                      {...btnProps('primary', 'md', 'w-full cursor-pointer text-center')}
                    >
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>Load Backup</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleJsonBackupUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {settingsFileError && (
                  <div
                    role="alert"
                    className="rounded-2xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-sm text-rose-500 flex items-center justify-between gap-2"
                  >
                    <span>{settingsFileError}</span>
                    <button
                      type="button"
                      onClick={() => setSettingsFileError('')}
                      aria-label="Dismiss error"
                      {...btnProps('destructive', 'icon')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. MATCH HISTORY DETAIL VIEW */}
          {settingsTab === 'history' && (
            <MatchHistorySettingsPanel
              appState={appState}
              activeTeam={activeTeam}
              updateActiveTeam={updateActiveTeam}
              selectTeam={selectTeam}
              isViewOnlyMode={isViewOnlyMode}
              onUpdateMatch={onUpdateLoggedMatch}
              onAddPastMatch={onAddPastMatch}
              onDeleteMatch={onDeleteLoggedMatch}
              onRestoreDeletedMatch={onRestoreDeletedMatch}
              onPermanentlyDeleteMatch={onPermanentlyDeleteMatch}
              onEmptyDeletedMatches={onEmptyDeletedMatches}
              showToast={showToast}
              isDarkMode={isDarkMode}
              theme={theme}
              ui={ui}
            />
          )}
        </div>
      </div>
    </div>
  );
}
