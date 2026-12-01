import type { User } from 'firebase/auth';
import { useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type {
  AppState,
  AppTheme,
  LocalSnapshot,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { createDefaultCourts, uid } from '../utils/storage';
import { formatPhoneInput } from '../utils/teamHelpers';
import { useDialogFocus } from '../utils/uiHelpers';
import { ChevronDown, Download, Phone, RotateCcw, Trash, Upload, X } from './Icons';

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
  theme: AppTheme;
  ui: UiStyles;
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
  theme,
  ui
}: SettingsModalProps) {
  const { cardSurface, mutedSurface, inputSurface, subtleText, btnProps } = ui;
  const dialogRef = useDialogFocus();
  const [newPlayerPhone, setNewPlayerPhone] = useState('');
  const [editingPhonePlayerId, setEditingPhonePlayerId] = useState<string | null>(null);
  const [editingPhoneDraft, setEditingPhoneDraft] = useState('');

  const tabs: Array<[SettingsTab, string]> = [
    ['roster', 'Roster'],
    ['templates', 'Templates'],
    ['teams', 'Teams'],
    ['sync', 'Sync']
  ];

  const templateTabs: Array<[TemplateKey, string]> = [
    ['availability', '1. Availability'],
    ['followup', '2. Follow-Up'],
    ['lineup', '3. Lineup']
  ];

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="fixed inset-0 hidden sm:block" onClick={onClose} />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`relative z-10 w-full h-[100dvh] sm:h-[620px] sm:max-w-lg sm:rounded-3xl shadow-2xl border flex flex-col overflow-hidden outline-none ${cardSurface}`}
      >
        <div className="px-4 py-3.5 border-b border-slate-200/30 flex items-center justify-between gap-2 shrink-0">
          <h2 id="settings-modal-title" className="text-base font-extrabold">
            Settings
          </h2>
          <button type="button" onClick={onClose} aria-label="Close Settings" {...btnProps('secondary', 'icon')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className={`grid grid-cols-4 border-b border-slate-200/30 shrink-0 ${
            isDarkMode ? 'bg-slate-950/60' : 'bg-slate-50/70'
          }`}
        >
          {tabs.map(([id, lbl]) => {
            const active = settingsTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSettingsTab(id);
                  setPendingDeletePlayerId(null);
                  setPendingDeleteTeamId(null);
                  setPendingDeleteSnapshotId(null);
                  setEditingPhonePlayerId(null);
                }}
                className={`py-3 px-1 text-sm border-b-2 transition truncate ${
                  active
                    ? 'font-bold border-current'
                    : isDarkMode
                      ? 'border-transparent font-semibold text-slate-400 hover:text-slate-200'
                      : 'border-transparent font-semibold text-slate-500 hover:text-slate-700'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: isDarkMode ? '#0F172A' : '#FFFFFF',
                        color: isDarkMode ? theme.accent400 : theme.dark900
                      }
                    : undefined
                }
              >
                {lbl}
              </button>
            );
          })}
        </div>

        <div className="p-4 flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* 1. ROSTER TAB */}
          {settingsTab === 'roster' && (() => {
            const editingPhonePlayer = editingPhonePlayerId
              ? activeTeam.players.find((pl) => pl.id === editingPhonePlayerId) || null
              : null;

            const scrollInputIntoView = (el: HTMLInputElement) => {
              window.setTimeout(() => {
                el.scrollIntoView({ block: 'center', behavior: 'smooth' });
              }, 160);
            };

            return (
              <div className="flex-1 min-h-0 flex flex-col gap-3">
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

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pb-4">
                  <div className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 ${mutedSurface}`}>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold leading-tight">Import Roster (.csv)</div>
                      <div className={`text-xs leading-snug mt-0.5 truncate ${subtleText}`}>
                        Name, M/F, Phone (optional)
                      </div>
                    </div>
                    <label
                      tabIndex={0}
                      role="button"
                      onKeyDown={handleFileLabelKeyDown}
                      {...btnProps('primary', 'sm', 'cursor-pointer shrink-0')}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload</span>
                      <input type="file" accept=".csv,text/csv" onChange={handleCsvRosterUpload} className="hidden" />
                    </label>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label="New player name"
                        value={newPlayerName}
                        onChange={(e) => setNewPlayerName(e.target.value)}
                        onFocus={(e) => scrollInputIntoView(e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') addPlayer();
                        }}
                        placeholder="Player name"
                        className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                      />
                      <div className="relative shrink-0">
                        <select
                          aria-label="Player gender"
                          value={newPlayerGender}
                          onChange={(e) => setNewPlayerGender(e.target.value)}
                          className={`appearance-none pl-3 pr-7 py-2.5 rounded-xl border text-base sm:text-sm font-bold ${inputSurface}`}
                        >
                          <option value="M">M</option>
                          <option value="F">F</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 stroke-[2.25] text-slate-500 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                      </div>
                      <button type="button" onClick={addPlayer} {...btnProps('primary', 'md', 'shrink-0')}>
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

                  <div className="rounded-2xl border border-slate-200/30 divide-y divide-slate-200/30">
                    {activeTeam.players.length === 0 ? (
                      <div className={`p-6 text-center text-sm ${subtleText}`}>No players added yet.</div>
                    ) : (
                      activeTeam.players.map((p) => {
                        const isPending = pendingDeletePlayerId === p.id;
                        const isEditingPhone = editingPhonePlayerId === p.id;
                        const startPhoneEdit = () => {
                          if (isViewOnlyMode) return showToast('View-Only Mode is active');
                          setPendingDeletePlayerId(null);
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
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold shrink-0 ${mutedSurface}`}>
                                    {p.gender}
                                  </span>
                                )}
                              </div>
                              {p.parentPhone && (
                                <button
                                  type="button"
                                  onClick={startPhoneEdit}
                                  className={`text-xs font-semibold mt-0.5 inline-flex items-center gap-1 ${subtleText}`}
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
                </div>
              </div>
            );
          })()}

          {/* 2. TEMPLATES TAB */}
          {settingsTab === 'templates' && (
            <div className="flex-1 min-h-0 flex flex-col space-y-3">
              <div
                role="tablist"
                aria-label="Template types"
                className={`grid grid-cols-3 p-1 rounded-xl shrink-0 ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}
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

              <div className={`flex-1 min-h-0 flex flex-col rounded-2xl border overflow-hidden ${mutedSurface}`}>
                <div className={`px-3.5 py-2.5 border-b border-slate-200/30 flex items-center justify-between gap-2 shrink-0 ${cardSurface}`}>
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold truncate">
                      {settingsTemplateTab === 'availability'
                        ? 'Availability Text'
                        : settingsTemplateTab === 'followup'
                          ? 'Follow-Up Text'
                          : 'Lineup Text'}
                    </h3>
                    <p className={`text-xs leading-snug ${subtleText}`}>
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

                <div className={`px-3.5 py-2.5 border-t border-slate-200/30 shrink-0 space-y-1.5 ${cardSurface}`}>
                  <div className={`text-xs font-semibold uppercase tracking-wide ${subtleText}`}>Available Tags</div>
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

          {/* 3. TEAMS TAB */}
          {settingsTab === 'teams' && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-0.5">
              <div className="space-y-1.5">
                <label htmlFor="active-team-name-input" className="block text-base font-extrabold">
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
                <h3 className="text-base font-extrabold">Teams ({appState.teams.length})</h3>
                <div className="rounded-2xl border border-slate-200/30 divide-y divide-slate-200/30 overflow-hidden">
                  {appState.teams.map((t) => {
                    const isPending = pendingDeleteTeamId === t.id;
                    return (
                      <div key={t.id} className="px-3.5 py-3 flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold break-words">{t.name}</span>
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
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-xs font-bold">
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

                <div className="flex items-center gap-2 pt-1">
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

              <div className="space-y-2 pt-2 border-t border-slate-200/30">
                <h3 className="text-base font-extrabold">App Color Theme</h3>
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${mutedSurface}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                      <span
                        className="w-5 h-5 rounded-full border border-white shadow-sm"
                        style={{ backgroundColor: theme.dark900 }}
                      />
                      <span
                        className="w-5 h-5 rounded-full border border-white shadow-sm"
                        style={{ backgroundColor: theme.accent400 }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold truncate">{theme.name}</div>
                      <div className={`text-xs leading-snug ${subtleText}`}>{theme.subtitle}</div>
                    </div>
                  </div>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0"
                    style={{ backgroundColor: theme.dark900, color: theme.accent400 }}
                  >
                    Active
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 4. SYNC TAB */}
          {settingsTab === 'sync' && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-0.5">
              <div className="space-y-2.5">
                <div>
                  <h3 className="text-base font-extrabold">Cloud Sync</h3>
                  <p className={`text-xs leading-snug mt-0.5 ${subtleText}`}>
                    Sign in with Google to automatically sync teams, lineups, scores, history, and uploaded backups across all your devices.
                  </p>
                </div>
                {cloudUser ? (
                  <div className="space-y-3">
                    <div className={`rounded-2xl border p-3.5 space-y-3 ${mutedSurface}`}>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold truncate">
                          {cloudUser.displayName || 'Google Account'}
                        </div>
                        {cloudUser.email && (
                          <div className={`text-xs truncate ${subtleText}`}>{cloudUser.email}</div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isCloudBusy}
                          onClick={onPushLocalToCloud}
                          {...btnProps('secondary', 'sm', 'disabled:opacity-50')}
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
                        <h4 className="text-sm font-extrabold">Workspaces</h4>
                        <div className="rounded-2xl border border-slate-200/30 divide-y divide-slate-200/30 overflow-hidden">
                          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate">My Teams</div>
                              <div className={`text-xs truncate ${subtleText}`}>Your own workspace</div>
                            </div>
                            {isWorkspaceOwner ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-xs font-bold shrink-0">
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
                              <div key={inv.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-bold truncate">{inv.ownerName}</div>
                                  <div className={`text-xs truncate ${subtleText}`}>Shared co-coach teams</div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isCurrent ? (
                                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-xs font-bold">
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
                      <div className="space-y-2 pt-1">
                        <div>
                          <h4 className="text-sm font-extrabold">Share With Co-Coaches</h4>
                          <p className={`text-xs leading-snug mt-0.5 ${subtleText}`}>
                            Add a co-coach&apos;s Google email so they can view and edit your teams across devices.
                          </p>
                        </div>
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
                          <div className="rounded-2xl border border-slate-200/30 divide-y divide-slate-200/30 overflow-hidden">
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
                    ) : (
                      <div className={`rounded-2xl border p-3 text-xs leading-snug ${mutedSurface} ${subtleText}`}>
                        Viewing shared teams from <strong className="font-bold">{activeSharedOwnerName || 'your co-coach'}</strong>. Any players, lineups, scores, or matches you add sync live across all devices.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={`rounded-2xl border p-3.5 space-y-2.5 ${mutedSurface}`}>
                    <button
                      type="button"
                      disabled={!isAuthReady || isCloudBusy}
                      onClick={onCloudSignIn}
                      {...btnProps('primary', 'md', 'w-full disabled:opacity-50')}
                    >
                      {isCloudBusy ? 'Signing in...' : 'Sign in with Google'}
                    </button>
                    <p className={`text-xs leading-snug ${subtleText}`}>
                      Sign in on your first device to upload your current teams, then sign in with the same Google account on any other phone or computer.
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200/30">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold">Snapshots</h3>
                  <button type="button" onClick={createSnapshot} {...btnProps('primary', 'sm')}>
                    Save Snapshot
                  </button>
                </div>
                {localSnapshots.length === 0 ? (
                  <p className={`text-sm ${subtleText}`}>No saved snapshots yet.</p>
                ) : (
                  <div className="rounded-2xl border border-slate-200/30 divide-y divide-slate-200/30 overflow-hidden">
                    {localSnapshots.map((s) => {
                      const isPending = pendingDeleteSnapshotId === s.id;
                      return (
                        <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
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
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200/30">
                <h3 className="text-base font-extrabold">Backup File (.json)</h3>
                <div className="grid grid-cols-2 gap-2">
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
                {settingsFileError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-sm text-rose-500 flex items-center justify-between gap-2"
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

              <div className={`rounded-2xl border p-3.5 flex items-center justify-between gap-2 ${mutedSurface}`}>
                <div>
                  <div className="text-sm font-extrabold">Weekly Reset</div>
                  <div className={`text-xs leading-snug ${subtleText}`}>Clear check-ins, lineups &amp; scores for next match</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isViewOnlyMode) return showToast('View-Only Mode is active');
                    onClose();
                    openResetConfirmModal();
                  }}
                  {...btnProps('destructive', 'sm', 'shrink-0')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              <div className={`rounded-2xl border p-3.5 flex items-center justify-between gap-2 ${mutedSurface}`}>
                <div>
                  <div className="text-sm font-extrabold">View-Only Mode</div>
                  <div className={`text-xs leading-snug ${subtleText}`}>Lock lineup &amp; scores against accidental taps</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isViewOnlyMode}
                  aria-label="Toggle View-Only Mode"
                  onClick={() => setIsViewOnlyMode((v) => !v)}
                  {...btnProps(isViewOnlyMode ? 'primary' : 'secondary', 'sm', 'shrink-0')}
                >
                  {isViewOnlyMode ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
