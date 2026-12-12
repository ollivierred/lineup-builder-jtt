import type { User } from 'firebase/auth';
import { useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type {
  AppAccessMode,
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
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
  Sun,
  Trash,
  Unlock,
  Upload,
  Users,
  X
} from './Icons';
import { GoogleDriveImportPanel } from './GoogleDriveImportPanel';
import { MatchHistorySettingsPanel } from './MatchHistorySettingsPanel';
import { PWAInstallButton, PWAInstalledFooter } from './PWAControls';
import { SettingsBackupSection } from './settings/SettingsBackupSection';
import { SettingsSyncSection } from './settings/SettingsSyncSection';
import { SettingsTeamsSection } from './settings/SettingsTeamsSection';
import { SettingsTemplatesSection } from './settings/SettingsTemplatesSection';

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
  isAppOwner: boolean;
  accessMode: AppAccessMode;
  isUpdatingAccessMode: boolean;
  canUseOwnWorkspace: boolean;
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
  onSetAppAccessMode: (mode: AppAccessMode) => void;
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
  isAppOwner,
  accessMode,
  isUpdatingAccessMode,
  canUseOwnWorkspace,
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
  onSetAppAccessMode,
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
  pendingDeleteTeamId: _pendingDeleteTeamId,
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
  const { cardSurface, inputSurface, subtleText, dividerClass, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);
  const [newPlayerPhone, setNewPlayerPhone] = useState('');
  const [editingPhonePlayerId, setEditingPhonePlayerId] = useState<string | null>(null);
  const [editingPhonesDraft, setEditingPhonesDraft] = useState<string[]>(['']);
  const [isAddPlayerOpen, setIsAddPlayerOpen] = useState(false);
  const [isDriveImportOpen, setIsDriveImportOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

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

  const isOwnerLockedTab = (tab: SettingsTab): boolean =>
    !isWorkspaceOwner && (tab === 'roster' || tab === 'templates' || tab === 'teams' || tab === 'backup');

  const navigateSection = (tab: SettingsTab) => {
    if (isOwnerLockedTab(tab)) {
      showToast('Head Coach only');
      return;
    }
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
    if (!isWorkspaceOwner) return showToast('Head Coach only');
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
    if (!isWorkspaceOwner) return showToast('Head Coach only');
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
    if (!isWorkspaceOwner) return showToast('Head Coach only');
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
      ? isWorkspaceOwner
        ? 'View & edit match logs'
        : 'View match logs & player stats'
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
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3.5 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] space-y-4">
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

              {/* Match-Day Coach quiet scope note */}
              {!isWorkspaceOwner && (
                <p className={`px-1 text-xs font-medium ${rowMetaTone}`}>
                  Match-Day Coach · Setup items below are managed by the Head Coach.
                </p>
              )}

              {/* Section 1: Team Management (ordered most-used to least-used) */}
              <div className="space-y-1.5">
                <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                  Team Management
                </h3>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner}
                    onClick={() => navigateSection('roster')}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
                      isWorkspaceOwner ? rowInteractive : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <Users className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">
                      Roster &amp; Contacts
                    </span>
                    {isWorkspaceOwner ? (
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    ) : (
                      <span className={`text-xs font-semibold shrink-0 ${rowMetaTone}`}>Head Coach</span>
                    )}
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
                    aria-disabled={!isWorkspaceOwner}
                    onClick={() => navigateSection('teams')}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
                      isWorkspaceOwner ? rowInteractive : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <LayoutGrid className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Teams</span>
                    {isWorkspaceOwner ? (
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    ) : (
                      <span className={`text-xs font-semibold shrink-0 ${rowMetaTone}`}>Head Coach</span>
                    )}
                  </button>

                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner}
                    onClick={() => navigateSection('templates')}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
                      isWorkspaceOwner ? rowInteractive : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <MessageSquare className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">
                      Message Templates
                    </span>
                    {isWorkspaceOwner ? (
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    ) : (
                      <span className={`text-xs font-semibold shrink-0 ${rowMetaTone}`}>Head Coach</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Section 2: Quick Controls */}
              <div className="space-y-1.5">
                <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                  Quick Controls
                </h3>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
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

                  {isAppOwner && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={accessMode === 'private'}
                      aria-label="Toggle Private Club Mode"
                      disabled={isUpdatingAccessMode}
                      onClick={() => onSetAppAccessMode(accessMode === 'private' ? 'open' : 'private')}
                      className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition disabled:opacity-60 ${rowInteractive}`}
                    >
                      {accessMode === 'private' ? (
                        <Lock className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      ) : (
                        <Unlock className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-semibold truncate">Private Club Mode</div>
                        <div className={`text-xs truncate ${rowMetaTone}`}>
                          {isUpdatingAccessMode
                            ? 'Updating access...'
                            : accessMode === 'private'
                              ? 'Invite only · Off allows open coach sign-ups'
                              : 'Off · Open Coach Mode active'}
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                          accessMode === 'private'
                            ? ''
                            : isDarkMode
                              ? 'bg-slate-700'
                              : 'bg-slate-300'
                        }`}
                        style={
                          accessMode === 'private'
                            ? { backgroundColor: isDarkMode ? theme.accent400 : theme.dark900 }
                            : undefined
                        }
                      >
                        <span
                          className={`w-5 h-5 rounded-full shadow-sm transition-transform ${
                            accessMode === 'private'
                              ? isDarkMode
                                ? 'translate-x-5 bg-slate-950'
                                : 'translate-x-5 bg-white'
                              : 'translate-x-0 bg-white'
                          }`}
                        />
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Section 3: App & Data */}
              <div className="space-y-1.5">
                <h3 className={`px-1.5 text-xs font-bold tracking-tight ${rowMetaTone}`}>
                  App &amp; Data
                </h3>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner}
                    onClick={() => navigateSection('backup')}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
                      isWorkspaceOwner ? rowInteractive : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <Download className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">
                      Backups &amp; Restore
                    </span>
                    {isWorkspaceOwner ? (
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    ) : (
                      <span className={`text-xs font-semibold shrink-0 ${rowMetaTone}`}>Head Coach</span>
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
                      <div className="text-[15px] font-semibold truncate">Help</div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>
                        Guidelines, weekly checklist &amp; terms
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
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

                  <PWAInstallButton
                    theme={theme}
                    isDarkMode={isDarkMode}
                    hideWhenInstalled
                    onInstalled={() => showToast('App installed!')}
                  />
                </div>
              </div>

              {/* Separated Destructive Action Card */}
              <div className="pt-1">
                <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner}
                    onClick={() => {
                      if (!isWorkspaceOwner) return showToast('Head Coach only');
                      if (isViewOnlyMode) return showToast('View-Only Mode is active');
                      onClose();
                      openResetConfirmModal();
                    }}
                    className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${
                      isWorkspaceOwner ? rowInteractive : 'opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <RotateCcw className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-[15px] font-semibold truncate">Reset</div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>
                        Log results, reset courts &amp; load next match
                      </div>
                    </div>
                    {isWorkspaceOwner ? (
                      <ChevronRight className={`w-4 h-4 shrink-0 ${rowMetaTone}`} />
                    ) : (
                      <span className={`text-xs font-semibold shrink-0 ${rowMetaTone}`}>Head Coach</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Quiet installed status footer (only when installed on home screen) */}
              <PWAInstalledFooter isDarkMode={isDarkMode} />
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
            <SettingsTemplatesSection
              appState={appState}
              setAppState={setAppState}
              settingsTemplateTab={settingsTemplateTab}
              setSettingsTemplateTab={setSettingsTemplateTab}
              resetTemplateToDefault={resetTemplateToDefault}
              isViewOnlyMode={isViewOnlyMode}
              showToast={showToast}
              isDarkMode={isDarkMode}
              ui={ui}
              groupCardBg={groupCardBg}
              rowMetaTone={rowMetaTone}
            />
          )}

          {/* 3. TEAMS DETAIL VIEW */}
          {settingsTab === 'teams' && (
            <SettingsTeamsSection
              appState={appState}
              activeTeam={activeTeam}
              updateActiveTeam={updateActiveTeam}
              selectTeam={selectTeam}
              newTeamName={newTeamName}
              setNewTeamName={setNewTeamName}
              createTeam={createTeam}
              deleteTeam={deleteTeam}
              isWorkspaceOwner={isWorkspaceOwner}
              isViewOnlyMode={isViewOnlyMode}
              showToast={showToast}
              isDarkMode={isDarkMode}
              theme={theme}
              ui={ui}
              groupCardBg={groupCardBg}
              groupDivide={groupDivide}
              rowMetaTone={rowMetaTone}
            />
          )}

          {/* 4. CO-COACHES & SYNC DETAIL VIEW */}
          {settingsTab === 'sync' && (
            <SettingsSyncSection
              cloudUser={cloudUser}
              isAuthReady={isAuthReady}
              isCloudBusy={isCloudBusy}
              isWorkspaceOwner={isWorkspaceOwner}
              isAppOwner={isAppOwner}
              accessMode={accessMode}
              isUpdatingAccessMode={isUpdatingAccessMode}
              canUseOwnWorkspace={canUseOwnWorkspace}
              effectiveWorkspaceOwnerId={effectiveWorkspaceOwnerId}
              activeSharedOwnerName={activeSharedOwnerName}
              activeIncomingInvites={activeIncomingInvites}
              sortedOutgoingInvites={sortedOutgoingInvites}
              invitePhonesMap={invitePhonesMap}
              newCoachName={newCoachName}
              setNewCoachName={setNewCoachName}
              newCoachPhone={newCoachPhone}
              setNewCoachPhone={setNewCoachPhone}
              onCloudSignIn={onCloudSignIn}
              onCloudSignOut={onCloudSignOut}
              onPushLocalToCloud={onPushLocalToCloud}
              onSetAppAccessMode={onSetAppAccessMode}
              onCreateTextCoCoachInvite={onCreateTextCoCoachInvite}
              onTextCoCoachInvite={onTextCoCoachInvite}
              onShareCoCoachInvite={onShareCoCoachInvite}
              onApproveCoCoachRequest={onApproveCoCoachRequest}
              onDeclineCoCoachRequest={onDeclineCoCoachRequest}
              onResendCoCoachInvite={onResendCoCoachInvite}
              onRemoveCoCoach={onRemoveCoCoach}
              onAcceptCoachInvite={onAcceptCoachInvite}
              onDeclineCoachInvite={onDeclineCoachInvite}
              onLeaveSharedWorkspace={onLeaveSharedWorkspace}
              onSwitchWorkspace={onSwitchWorkspace}
              isDarkMode={isDarkMode}
              theme={theme}
              ui={ui}
              groupCardBg={groupCardBg}
              groupDivide={groupDivide}
              rowMetaTone={rowMetaTone}
            />
          )}

          {/* 5. BACKUPS & RESTORE DETAIL VIEW (Backup File) */}
          {settingsTab === 'backup' && (
            <SettingsBackupSection
              downloadBackupJson={downloadBackupJson}
              handleJsonBackupUpload={handleJsonBackupUpload}
              handleFileLabelKeyDown={handleFileLabelKeyDown}
              settingsFileError={settingsFileError}
              setSettingsFileError={setSettingsFileError}
              ui={ui}
              groupCardBg={groupCardBg}
              rowMetaTone={rowMetaTone}
            />
          )}

          {/* 6. MATCH HISTORY DETAIL VIEW */}
          {settingsTab === 'history' && (
            <MatchHistorySettingsPanel
              appState={appState}
              activeTeam={activeTeam}
              updateActiveTeam={updateActiveTeam}
              selectTeam={selectTeam}
              isWorkspaceOwner={isWorkspaceOwner}
              isViewOnlyMode={isViewOnlyMode}
              onUpdateMatch={onUpdateLoggedMatch}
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
