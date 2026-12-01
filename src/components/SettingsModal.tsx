import type { User } from 'firebase/auth';
import { useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { APP_THEMES } from '../constants';
import type {
  AppState,
  AppTheme,
  LocalSnapshot,
  SettingsTab,
  Team,
  TemplateKey,
  ThemeId,
  UiStyles
} from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { createDefaultCourts, uid } from '../utils/storage';
import { formatPhoneInput } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  GoogleG,
  LayoutGrid,
  Lock,
  MessageSquare,
  Moon,
  Palette,
  Phone,
  RotateCcw,
  Sun,
  Trash,
  Upload,
  Users,
  X
} from './Icons';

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
  newCoachEmail: string;
  setNewCoachEmail: (email: string) => void;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onPushLocalToCloud: () => void;
  onSwitchWorkspace: (ownerId: string) => void;
  onInviteCoCoach: () => void;
  onRemoveCoCoach: (invite: CoachInviteRecord) => void;
  onLeaveSharedWorkspace: (invite: CoachInviteRecord) => void;
  localSnapshots: LocalSnapshot[];
  setLocalSnapshots: React.Dispatch<React.SetStateAction<LocalSnapshot[]>>;
  pendingDeletePlayerId: string | null;
  setPendingDeletePlayerId: (id: string | null) => void;
  pendingDeleteTeamId: string | null;
  setPendingDeleteTeamId: (id: string | null) => void;
  pendingDeleteSnapshotId: string | null;
  setPendingDeleteSnapshotId: (id: string | null) => void;
  settingsFileError: string;
  setSettingsFileError: (err: string) => void;
  isViewOnlyMode: boolean;
  setIsViewOnlyMode: React.Dispatch<React.SetStateAction<boolean>>;
  handleCsvRosterUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  resetTemplateToDefault: (key: TemplateKey) => void;
  createSnapshot: () => void;
  restoreSnapshot: (snap: LocalSnapshot) => void;
  downloadBackupJson: () => void;
  handleJsonBackupUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  openResetConfirmModal: () => void;
  showToast: (msg: string) => void;
  onClose: () => void;
  isDarkMode: boolean;
  setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  themeId: ThemeId;
  theme: AppTheme;
  ui: UiStyles;
}

const SECTION_TITLES: Record<SettingsTab, string> = {
  hub: 'Settings',
  roster: 'Roster & Phones',
  templates: 'Message Templates',
  teams: 'Teams',
  theme: 'Theme',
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
  newCoachEmail,
  setNewCoachEmail,
  onCloudSignIn,
  onCloudSignOut,
  onPushLocalToCloud,
  onSwitchWorkspace,
  onInviteCoCoach,
  onRemoveCoCoach,
  onLeaveSharedWorkspace,
  localSnapshots,
  setLocalSnapshots,
  pendingDeletePlayerId,
  setPendingDeletePlayerId,
  pendingDeleteTeamId,
  setPendingDeleteTeamId,
  pendingDeleteSnapshotId,
  setPendingDeleteSnapshotId,
  settingsFileError,
  setSettingsFileError,
  isViewOnlyMode,
  setIsViewOnlyMode,
  handleCsvRosterUpload,
  resetTemplateToDefault,
  createSnapshot,
  restoreSnapshot,
  downloadBackupJson,
  handleJsonBackupUpload,
  openResetConfirmModal,
  showToast,
  onClose,
  isDarkMode,
  setIsDarkMode,
  themeId,
  theme,
  ui
}: SettingsModalProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, btnProps } = ui;
  const dialogRef = useDialogFocus();
  const [newPlayerPhone, setNewPlayerPhone] = useState('');
  const [editingPhonePlayerId, setEditingPhonePlayerId] = useState<string | null>(null);
  const [editingPhoneDraft, setEditingPhoneDraft] = useState('');
  const [isAddPlayerOpen, setIsAddPlayerOpen] = useState(false);
  const [isAccountExpanded, setIsAccountExpanded] = useState(false);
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
  const groupDivide = isDarkMode ? 'divide-slate-800' : 'divide-slate-200/70';
  const rowInteractive = isDarkMode
    ? 'hover:bg-slate-800/60 active:bg-slate-800'
    : 'hover:bg-slate-50 active:bg-slate-100/80';
  const rowIconTone = isDarkMode ? 'text-slate-300' : 'text-slate-600';
  const rowMetaTone = subtleText;

  const navigateSection = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setPendingDeletePlayerId(null);
    setPendingDeleteTeamId(null);
    setPendingDeleteSnapshotId(null);
    setEditingPhonePlayerId(null);
    setEditingPhoneDraft('');
    setIsAddPlayerOpen(false);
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
    const cleanPhone = formatPhoneInput(newPlayerPhone);
    updateActiveTeam((t) => ({
      ...t,
      players: [
        ...t.players,
        {
          id: uid('p'),
          name: clean,
          gender: newPlayerGender,
          ...(cleanPhone ? { parentPhone: cleanPhone } : {}),
          status: 'pending',
          available: false
        }
      ]
    }));
    setNewPlayerName('');
    setNewPlayerPhone('');
    showToast(`Added ${clean}`);
  };

  const savePlayerPhone = (playerId: string) => {
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const formatted = formatPhoneInput(editingPhoneDraft);
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((pl) => {
        if (pl.id !== playerId) return pl;
        if (formatted) return { ...pl, parentPhone: formatted };
        const rest = { ...pl };
        delete rest.parentPhone;
        return rest;
      })
    }));
    setEditingPhonePlayerId(null);
    setEditingPhoneDraft('');
    showToast(formatted ? 'Parent phone saved' : 'Parent phone cleared');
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
        singlesTime: ''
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

  // Hub summary metrics
  const totalPlayers = activeTeam.players.length;

  const coCoachRowMeta = !cloudUser
    ? 'Sign in'
    : !isWorkspaceOwner
      ? 'Shared'
      : outgoingInvites.length > 0
        ? `${outgoingInvites.length} invited`
        : 'Only you';

  const isHub = settingsTab === 'hub';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="fixed inset-0 hidden sm:block" onClick={onClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-[660px] sm:max-w-lg sm:rounded-3xl shadow-2xl border flex flex-col overflow-hidden outline-none ${sheetBg}`}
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
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 pt-3.5 pb-6 space-y-3">
              {/* Block 1: Account / Cloud Sync Profile Card */}
              <div className={`rounded-3xl overflow-hidden ${groupCardBg}`}>
                <button
                  type="button"
                  onClick={() => setIsAccountExpanded((v) => !v)}
                  aria-expanded={isAccountExpanded}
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

                  {/* Name & Email */}
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-extrabold leading-tight truncate">
                      {cloudUser ? cloudUser.displayName || 'Google Account' : 'Cloud Sync'}
                    </div>
                    <div className={`text-xs mt-0.5 truncate ${rowMetaTone}`}>
                      {cloudUser ? cloudUser.email || 'Signed in with Google' : 'Sync teams & lineups across devices'}
                    </div>
                    {cloudUser && (
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] font-bold">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: isDarkMode ? theme.accent400 : '#059669' }}
                        />
                        <span
                          className="truncate"
                          style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                        >
                          {isWorkspaceOwner
                            ? 'My Teams'
                            : `Shared · ${activeSharedOwnerName || 'Co-Coach'}`}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Circular Expand Chevron */}
                  <span
                    className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center transition ${
                      isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${isAccountExpanded ? 'rotate-180' : ''}`}
                    />
                  </span>
                </button>

                {isAccountExpanded && (
                  <div
                    className={`px-4 py-3.5 border-t space-y-3 ${
                      isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
                    }`}
                  >
                    {cloudUser ? (
                      <>
                        {(incomingInvites.length > 0 || !isWorkspaceOwner) && (
                          <div className="space-y-1.5">
                            <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                              Workspaces
                            </div>
                            <div
                              className={`rounded-2xl overflow-hidden divide-y border ${
                                isDarkMode ? 'border-slate-800 divide-slate-800' : 'border-slate-200/80 divide-slate-200/70'
                              }`}
                            >
                              <div className="px-3 py-2 flex items-center justify-between gap-2">
                                <span className="text-sm font-bold truncate">My Teams</span>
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
                              {incomingInvites.map((inv) => {
                                const isCurrent = effectiveWorkspaceOwnerId === inv.workspaceOwnerId;
                                return (
                                  <div key={inv.id} className="px-3 py-2 flex items-center justify-between gap-2">
                                    <span className="text-sm font-bold truncate">{inv.ownerName}</span>
                                    {isCurrent ? (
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
                                        onClick={() => onSwitchWorkspace(inv.workspaceOwnerId)}
                                        {...btnProps('primary', 'sm', 'shrink-0 disabled:opacity-50')}
                                      >
                                        Open
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigateSection('sync')}
                            {...btnProps('secondary', 'sm', 'flex-1')}
                          >
                            Co-Coaches
                          </button>
                          <button
                            type="button"
                            disabled={isCloudBusy}
                            onClick={onCloudSignOut}
                            {...btnProps('destructive', 'sm', 'shrink-0 disabled:opacity-50')}
                          >
                            Sign Out
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                        Sign in on your first device to upload your teams, then sign in with the same Google account on any other phone or computer.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Block 2: Full-width Google Action Pill */}
              <button
                type="button"
                disabled={cloudUser ? isCloudBusy : !isAuthReady || isCloudBusy}
                onClick={cloudUser ? onPushLocalToCloud : onCloudSignIn}
                className={`w-full min-h-[52px] px-5 py-3.5 rounded-full flex items-center justify-between gap-3 transition disabled:opacity-50 ${groupCardBg} ${rowInteractive}`}
              >
                <span className="flex items-center gap-3.5 min-w-0">
                  <GoogleG className="w-5 h-5 shrink-0" />
                  <span className="text-[15px] font-semibold truncate">
                    {cloudUser
                      ? isCloudBusy
                        ? 'Syncing to Cloud...'
                        : 'Sync with Google'
                      : isCloudBusy
                        ? 'Signing in...'
                        : 'Sign in with Google'}
                  </span>
                </span>
                {cloudUser && !isCloudBusy && (
                  <span className={`text-xs font-semibold shrink-0 ${rowMetaTone}`}>Sync now</span>
                )}
              </button>

              {/* Block 3: Unified Grouped Settings Menu List */}
              <div className={`rounded-3xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                <button
                  type="button"
                  onClick={() => navigateSection('roster')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Users className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Roster &amp; Parent Phones</span>
                  <span className={`text-sm font-medium tabular-nums shrink-0 ${rowMetaTone}`}>
                    {totalPlayers}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('templates')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <MessageSquare className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Message Templates</span>
                  <span className={`text-sm font-medium tabular-nums shrink-0 ${rowMetaTone}`}>3</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('teams')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <LayoutGrid className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Teams</span>
                  <span className={`text-sm font-medium truncate max-w-[140px] shrink-0 ${rowMetaTone}`}>
                    {activeTeam.name}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('theme')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Palette className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Theme</span>
                  <span className={`text-sm font-medium shrink-0 ${rowMetaTone}`}>
                    {isDarkMode ? 'Dark' : 'Light'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('sync')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Cloud className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Co-Coaches &amp; Workspaces</span>
                  <span className={`text-sm font-medium shrink-0 ${rowMetaTone}`}>{coCoachRowMeta}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSection('backup')}
                  className={`w-full min-h-[54px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <Download className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                  <span className="flex-1 min-w-0 text-[15px] font-semibold truncate">Backups &amp; Restore</span>
                  <span className={`text-sm font-medium tabular-nums shrink-0 ${rowMetaTone}`}>
                    {localSnapshots.length > 0 ? `${localSnapshots.length} saved` : '.json'}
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
              </div>

              {/* Block 4: Separated Destructive Action Card */}
              <div className={`rounded-3xl overflow-hidden ${groupCardBg}`}>
                <button
                  type="button"
                  onClick={() => {
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    onClose();
                    openResetConfirmModal();
                  }}
                  className={`w-full min-h-[56px] px-4 py-3.5 flex items-center gap-3.5 text-left transition ${rowInteractive}`}
                >
                  <RotateCcw className="w-5 h-5 shrink-0 text-rose-500" />
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold truncate text-rose-500">Weekly Reset</div>
                    <div className={`text-xs truncate ${rowMetaTone}`}>Clear check-ins, lineups &amp; scores</div>
                  </div>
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
            const phoneCount = activeTeam.players.filter((p) => Boolean(p.parentPhone)).length;

            const switchRosterTeam = (teamId: string) => {
              selectTeam(teamId);
              setEditingPhonePlayerId(null);
              setEditingPhoneDraft('');
              setPendingDeletePlayerId(null);
              setIsAddPlayerOpen(false);
            };

            const cycleRosterTeam = (delta: -1 | 1) => {
              if (appState.teams.length < 2) return;
              const nextIdx = (activeIdx + delta + appState.teams.length) % appState.teams.length;
              switchRosterTeam(appState.teams[nextIdx].id);
            };

            const showAddForm = !editingPhonePlayer && (isAddPlayerOpen || activeTeam.players.length === 0);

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
                    <div className="flex-1 min-w-0 text-center">
                      <div className="relative inline-flex items-center justify-center max-w-full">
                        <select
                          aria-label="Select team roster"
                          value={activeTeam.id}
                          onChange={(e) => switchRosterTeam(e.target.value)}
                          className="appearance-none bg-transparent pl-2 pr-6 py-0.5 text-base sm:text-sm font-extrabold text-center max-w-full truncate focus:outline-none cursor-pointer"
                        >
                          {appState.teams.map((t) => (
                            <option
                              key={t.id}
                              value={t.id}
                              className={isDarkMode ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}
                            >
                              {t.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          className={`w-3.5 h-3.5 pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 ${rowMetaTone}`}
                        />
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
                    <label
                      tabIndex={0}
                      role="button"
                      title="Import CSV (Name, M/F, Phone)"
                      aria-label="Import roster CSV (Name, M/F, Phone optional)"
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
                          setEditingPhoneDraft('');
                          setPendingDeletePlayerId(null);
                          setIsAddPlayerOpen((v) => !v);
                        }}
                        {...btnProps(isAddPlayerOpen ? 'secondary' : 'primary', 'sm', 'shrink-0')}
                      >
                        {isAddPlayerOpen ? 'Done' : '+ Add'}
                      </button>
                    )}
                  </div>
                </div>

                {editingPhonePlayer && (
                  <div
                    className={`rounded-2xl border-2 p-3 space-y-2 shrink-0 shadow-sm ${cardSurface}`}
                    style={{ borderColor: isDarkMode ? theme.accent400 : theme.dark900 }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 shrink-0" />
                        <span className="text-xs font-extrabold truncate">
                          Parent Phone — {editingPhonePlayer.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPhonePlayerId(null);
                          setEditingPhoneDraft('');
                        }}
                        className={`text-xs font-bold shrink-0 ${subtleText}`}
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        key={editingPhonePlayer.id}
                        type="tel"
                        inputMode="tel"
                        autoFocus
                        enterKeyHint="done"
                        aria-label={`Parent phone for ${editingPhonePlayer.name}`}
                        value={editingPhoneDraft}
                        onChange={(e) => setEditingPhoneDraft(e.target.value)}
                        onBlur={() => setEditingPhoneDraft((prev) => formatPhoneInput(prev))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') savePlayerPhone(editingPhonePlayer.id);
                          if (e.key === 'Escape') {
                            setEditingPhonePlayerId(null);
                            setEditingPhoneDraft('');
                          }
                        }}
                        placeholder="(555) 123-4567"
                        className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                      />
                      <button
                        type="button"
                        onClick={() => savePlayerPhone(editingPhonePlayer.id)}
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
                      aria-label="Parent phone number (optional)"
                      value={newPlayerPhone}
                      onChange={(e) => setNewPlayerPhone(e.target.value)}
                      onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                      onBlur={() => setNewPlayerPhone((prev) => formatPhoneInput(prev))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addPlayer();
                      }}
                      placeholder="Parent phone (optional)"
                      className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                    />
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2.5 pb-4">
                  <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                    {activeTeam.players.length === 0 ? (
                      <div className={`p-6 text-center text-sm ${rowMetaTone}`}>
                        No players added yet. Add players above or upload a CSV file.
                      </div>
                    ) : (
                      activeTeam.players.map((p) => {
                        const isPending = pendingDeletePlayerId === p.id;
                        const isEditingPhone = editingPhonePlayerId === p.id;
                        const startPhoneEdit = () => {
                          if (isViewOnlyMode) return showToast('View-Only Mode is active');
                          setPendingDeletePlayerId(null);
                          setIsAddPlayerOpen(false);
                          if (isEditingPhone) {
                            setEditingPhonePlayerId(null);
                            setEditingPhoneDraft('');
                          } else {
                            setEditingPhonePlayerId(p.id);
                            setEditingPhoneDraft(p.parentPhone || '');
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
                              {p.parentPhone && (
                                <button
                                  type="button"
                                  onClick={startPhoneEdit}
                                  className={`text-xs font-semibold mt-0.5 inline-flex items-center gap-1 ${rowMetaTone}`}
                                >
                                  <Phone className="w-3 h-3 shrink-0" />
                                  <span>{p.parentPhone}</span>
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
                                    aria-label={p.parentPhone ? `Edit phone for ${p.name}` : `Add phone for ${p.name}`}
                                    title={p.parentPhone ? `Edit phone (${p.parentPhone})` : 'Add parent phone'}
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
                    CSV format: Name, M/F, Phone (optional)
                  </p>
                </div>
              </div>
            );
          })()}

          {/* 2. TEMPLATES DETAIL VIEW */}
          {settingsTab === 'templates' && (
            <div className="p-4 flex-1 min-h-0 flex flex-col space-y-3">
              <div
                role="tablist"
                aria-label="Template types"
                className={`grid grid-cols-3 p-1 rounded-xl shrink-0 ${
                  isDarkMode ? 'bg-slate-900 border border-slate-800' : 'bg-slate-200/75'
                }`}
              >
                {templateTabs.map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={settingsTemplateTab === id}
                    onClick={() => setSettingsTemplateTab(id)}
                    className={`py-2 px-1 rounded-lg text-xs transition truncate ${
                      settingsTemplateTab === id
                        ? 'bg-white text-slate-900 font-bold shadow-sm'
                        : isDarkMode
                          ? 'font-semibold text-slate-300 hover:text-white'
                          : 'font-semibold text-slate-600 hover:text-slate-900'
                    }`}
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
                  <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>Available Tags</div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      '[<First Name/>]',
                      '[Team]',
                      '[Opponent]',
                      '[Date]',
                      '[Location]',
                      '[Home/Away]',
                      '[Check-In]',
                      '[Lineup]',
                      '[Subs]'
                    ].map((tag) => (
                      <span
                        key={tag}
                        className={`px-2 py-0.5 rounded-md border text-xs font-mono font-semibold ${mutedSurface}`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. TEAMS DETAIL VIEW */}
          {settingsTab === 'teams' && (
            <div className="p-4 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4">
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
                <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Teams ({appState.teams.length})
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  {appState.teams.map((t) => {
                    const isPending = pendingDeleteTeamId === t.id;
                    return (
                      <div key={t.id} className="px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold truncate">{t.name}</div>
                          <div className={`text-xs ${rowMetaTone}`}>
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

          {/* 4. THEME DETAIL VIEW */}
          {settingsTab === 'theme' && (
            <div className="p-4 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4">
              <div className="space-y-2">
                <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Appearance
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  <button
                    type="button"
                    aria-pressed={!isDarkMode}
                    onClick={() => setIsDarkMode(false)}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Sun className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <span className="text-sm font-bold truncate">Light Mode</span>
                    </span>
                    {!isDarkMode && (
                      <Check className="w-4 h-4 shrink-0" style={{ color: theme.dark900 }} />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-pressed={isDarkMode}
                    onClick={() => setIsDarkMode(true)}
                    className={`w-full min-h-[54px] px-4 py-3.5 flex items-center justify-between gap-3 text-left transition ${rowInteractive}`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Moon className={`w-5 h-5 shrink-0 ${rowIconTone}`} />
                      <span className="text-sm font-bold truncate">Dark Mode</span>
                    </span>
                    {isDarkMode && (
                      <Check className="w-4 h-4 shrink-0" style={{ color: theme.accent400 }} />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  App Color Theme
                </div>
                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  {APP_THEMES.map((option) => {
                    const isSelected = option.id === themeId;
                    return (
                      <div
                        key={option.id}
                        className="w-full min-h-[60px] px-4 py-3.5 flex items-center justify-between gap-3 text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex items-center -space-x-1.5 shrink-0" aria-hidden="true">
                            <span
                              className="w-6 h-6 rounded-full border-2 border-white/90 shadow-sm"
                              style={{ backgroundColor: option.dark900 }}
                            />
                            <span
                              className="w-6 h-6 rounded-full border-2 border-white/90 shadow-sm"
                              style={{ backgroundColor: option.accent400 }}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold truncate">{option.name}</div>
                            <div className={`text-xs leading-snug truncate ${rowMetaTone}`}>{option.subtitle}</div>
                          </div>
                        </div>
                        {isSelected && (
                          <Check
                            className="w-4 h-4 shrink-0"
                            style={{ color: isDarkMode ? option.accent400 : option.dark900 }}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 4. CO-COACHES & SYNC DETAIL VIEW */}
          {settingsTab === 'sync' && (
            <div className="p-4 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4">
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

                  {(incomingInvites.length > 0 || !isWorkspaceOwner) && (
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

                        {incomingInvites.map((inv) => {
                          const isCurrent = effectiveWorkspaceOwnerId === inv.workspaceOwnerId;
                          return (
                            <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-bold truncate">{inv.ownerName}</div>
                                <div className={`text-xs truncate ${rowMetaTone}`}>Shared co-coach teams</div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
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
                          Add a co-coach&apos;s Google email so they can view and edit your teams across devices.
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            type="email"
                            aria-label="Co-coach Google email"
                            value={newCoachEmail}
                            onChange={(e) => setNewCoachEmail(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') onInviteCoCoach();
                            }}
                            placeholder="co-coach@gmail.com"
                            className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                          />
                          <button
                            type="button"
                            disabled={isCloudBusy || !newCoachEmail.trim()}
                            onClick={onInviteCoCoach}
                            {...btnProps('primary', 'md', 'shrink-0 disabled:opacity-50')}
                          >
                            Invite
                          </button>
                        </div>
                        {outgoingInvites.length > 0 && (
                          <div
                            className={`rounded-2xl overflow-hidden divide-y border ${
                              isDarkMode ? 'border-slate-800 divide-slate-800' : 'border-slate-200/80 divide-slate-200/70'
                            }`}
                          >
                            {outgoingInvites.map((inv) => (
                              <div key={inv.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold truncate">{inv.coachEmail}</span>
                                <button
                                  type="button"
                                  disabled={isCloudBusy}
                                  onClick={() => onRemoveCoCoach(inv)}
                                  {...btnProps('destructive', 'sm', 'shrink-0 disabled:opacity-50')}
                                >
                                  Remove
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className={`rounded-2xl p-4 text-xs leading-relaxed ${groupCardBg} ${rowMetaTone}`}>
                      Viewing shared teams from{' '}
                      <strong className="font-bold">{activeSharedOwnerName || 'your co-coach'}</strong>. Any players,
                      lineups, scores, or matches you add sync live across all devices.
                    </div>
                  )}
                </>
              ) : (
                <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                  <div>
                    <div className="text-sm font-extrabold">Cloud Sync</div>
                    <p className={`text-xs leading-relaxed mt-1 ${rowMetaTone}`}>
                      Sign in with Google to automatically sync teams, lineups, scores, history, and co-coach workspaces across all your devices.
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

          {/* 5. BACKUPS & RESTORE DETAIL VIEW (Snapshots + Backup File) */}
          {settingsTab === 'backup' && (
            <div className="p-4 flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4">
              <div className="space-y-2">
                <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Snapshots ({localSnapshots.length})
                </div>
                <div className={`rounded-2xl p-4 flex items-center justify-between gap-3 ${groupCardBg}`}>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold">Save a Restore Point</div>
                    <p className={`text-xs leading-snug mt-0.5 ${rowMetaTone}`}>
                      Keep up to 10 local checkpoints on this device to undo big changes anytime.
                    </p>
                  </div>
                  <button type="button" onClick={createSnapshot} {...btnProps('primary', 'sm', 'shrink-0')}>
                    Save
                  </button>
                </div>

                <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                  {localSnapshots.length === 0 ? (
                    <div className={`p-5 text-center text-sm ${rowMetaTone}`}>No saved snapshots yet.</div>
                  ) : (
                    localSnapshots.map((s) => {
                      const isPending = pendingDeleteSnapshotId === s.id;
                      return (
                        <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold break-words">{s.label}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button type="button" onClick={() => restoreSnapshot(s)} {...btnProps('secondary', 'sm')}>
                              Restore
                            </button>
                            {isPending ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteSnapshotId(null)}
                                  {...btnProps('secondary', 'sm')}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                                    setLocalSnapshots((prev) => prev.filter((item) => item.id !== s.id));
                                    setPendingDeleteSnapshotId(null);
                                    showToast('Snapshot deleted');
                                  }}
                                  {...btnProps('destructive', 'sm')}
                                >
                                  Delete
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                aria-label={`Delete snapshot ${s.label}`}
                                onClick={() => {
                                  if (isViewOnlyMode) return showToast('View-Only Mode is active');
                                  setPendingDeleteSnapshotId(s.id);
                                }}
                                {...btnProps('destructive', 'icon')}
                              >
                                <Trash className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Backup File (.json)
                </div>
                <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                  <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                    Download a full backup of all teams, rosters, templates, and match history, or load a saved backup file onto this device.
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
        </div>
      </div>
    </div>
  );
}
