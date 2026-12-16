import { Suspense, useMemo, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { AppState, AppTheme, ClubRosterMember, Team, UiStyles } from '../../types';
import { uid } from '../../utils/storage';
import {
  formatPhoneInput,
  getPlayerPhones,
  MAX_PLAYER_PHONES,
  normalizeMatchText,
  normalizePlayerPhones
} from '../../utils/teamHelpers';
import { applyPhonesToPlayer, extractPhonesFromText } from '../../utils/phoneDirectory';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GoogleDrive,
  Phone,
  Plus,
  RefreshCw,
  Trash,
  Upload,
  Users,
  X
} from '../Icons';

import { lazyWithRetry } from '../../utils/lazyWithRetry';

const GoogleDriveImportPanel = lazyWithRetry(() =>
  import('../GoogleDriveImportPanel').then((m) => ({ default: m.GoogleDriveImportPanel }))
);

interface SettingsRosterSectionProps {
  appState: AppState;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  selectTeam: (teamId: string) => void;
  canManageAdmin: boolean;
  isPracticeMode?: boolean;
  onSyncPracticePool?: () => void;
  newPlayerName: string;
  setNewPlayerName: (name: string) => void;
  newPlayerGender: string;
  setNewPlayerGender: (gender: string) => void;
  pendingDeletePlayerId: string | null;
  setPendingDeletePlayerId: (id: string | null) => void;
  handleCsvRosterUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onImportRosterCsvText: (csvText: string) => boolean;
  handleFileLabelKeyDown: (e: ReactKeyboardEvent<HTMLLabelElement>) => void;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  groupDivide: string;
  rowMetaTone: string;
}

export function SettingsRosterSection({
  appState,
  activeTeam,
  updateActiveTeam,
  selectTeam,
  canManageAdmin,
  isPracticeMode = false,
  onSyncPracticePool,
  newPlayerName,
  setNewPlayerName,
  newPlayerGender,
  setNewPlayerGender,
  pendingDeletePlayerId,
  setPendingDeletePlayerId,
  handleCsvRosterUpload,
  onImportRosterCsvText,
  handleFileLabelKeyDown,
  showToast,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  groupDivide,
  rowMetaTone
}: SettingsRosterSectionProps) {
  const { cardSurface, inputSurface, subtleText, btnProps } = ui;
  const [newPlayerPhone, setNewPlayerPhone] = useState('');
  const [editingPhonePlayerId, setEditingPhonePlayerId] = useState<string | null>(null);
  const [editingPhonesDraft, setEditingPhonesDraft] = useState<string[]>(['']);
  const [isAddPlayerOpen, setIsAddPlayerOpen] = useState(false);
  const [isDriveImportOpen, setIsDriveImportOpen] = useState(false);
  const [isClubPickerOpen, setIsClubPickerOpen] = useState(false);
  const [clubSearchQuery, setClubSearchQuery] = useState('');

  const availableClubMembers = useMemo(() => {
    const existingNames = new Set(
      activeTeam.players.map((p) => normalizeMatchText(p.name)).filter(Boolean)
    );
    return (appState.clubRoster || []).filter((member) => {
      const key = normalizeMatchText(member.name);
      return Boolean(key) && !existingNames.has(key);
    });
  }, [appState.clubRoster, activeTeam.players]);

  const filteredClubMembers = useMemo(() => {
    const q = clubSearchQuery.trim().toLowerCase();
    if (!q) return availableClubMembers;
    return availableClubMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.defaultSquad || '').toLowerCase().includes(q) ||
        (m.parentPhone || '').toLowerCase().includes(q)
    );
  }, [availableClubMembers, clubSearchQuery]);

  const addMemberFromClubRoster = (member: ClubRosterMember) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const phones = normalizePlayerPhones([
      ...(member.parentPhone ? [member.parentPhone] : []),
      ...(member.parentPhones || [])
    ]);
    const basePlayer = {
      id: uid('p'),
      name: member.name,
      gender: member.gender || '',
      status: 'pending' as const,
      available: false,
      ...(isPracticeMode && member.defaultSquad ? { squadTag: member.defaultSquad } : {})
    };
    const nextPlayer = phones.length > 0 ? applyPhonesToPlayer(basePlayer, phones) : basePlayer;
    updateActiveTeam((t) => ({
      ...t,
      players: [...t.players, nextPlayer]
    }));
    showToast(`Added ${member.name} from Club Roster`);
  };

  const addAllFilteredClubMembers = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    if (filteredClubMembers.length === 0) return;
    const additions = filteredClubMembers.map((member) => {
      const phones = normalizePlayerPhones([
        ...(member.parentPhone ? [member.parentPhone] : []),
        ...(member.parentPhones || [])
      ]);
      const basePlayer = {
        id: uid('p'),
        name: member.name,
        gender: member.gender || '',
        status: 'pending' as const,
        available: false,
        ...(isPracticeMode && member.defaultSquad ? { squadTag: member.defaultSquad } : {})
      };
      return phones.length > 0 ? applyPhonesToPlayer(basePlayer, phones) : basePlayer;
    });
    updateActiveTeam((t) => ({
      ...t,
      players: [...t.players, ...additions]
    }));
    setIsClubPickerOpen(false);
    setClubSearchQuery('');
    showToast(`Added ${additions.length} players from Club Roster`);
  };

  const addPlayer = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const clean = newPlayerName.trim();
    if (!clean) return showToast('Enter a player name');
    const parsedPhones = extractPhonesFromText(newPlayerPhone);
    const fallbackSingle =
      parsedPhones.length > 0 ? parsedPhones : [formatPhoneInput(newPlayerPhone)].filter(Boolean);
    const basePlayer = {
      id: uid('p'),
      name: clean,
      gender: newPlayerGender,
      status: 'pending' as const,
      available: false
    };
    const nextPlayer =
      fallbackSingle.length > 0 ? applyPhonesToPlayer(basePlayer, fallbackSingle) : basePlayer;
    updateActiveTeam((t) => ({
      ...t,
      players: [...t.players, nextPlayer]
    }));
    setNewPlayerName('');
    setNewPlayerPhone('');
    showToast(`Added ${clean}`);
  };

  const savePlayerPhones = (playerId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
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
    setIsClubPickerOpen(false);
    setClubSearchQuery('');
  };

  const cycleRosterTeam = (delta: -1 | 1) => {
    if (appState.teams.length < 2) return;
    const nextIdx = (activeIdx + delta + appState.teams.length) % appState.teams.length;
    switchRosterTeam(appState.teams[nextIdx].id);
  };

  const showAddForm =
    !editingPhonePlayer &&
    !isDriveImportOpen &&
    !isClubPickerOpen &&
    (isAddPlayerOpen || activeTeam.players.length === 0);

  const scrollInputIntoView = (el: HTMLInputElement) => {
    window.setTimeout(() => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 160);
  };

  return (
    <div className="p-3.5 flex-1 min-h-0 flex flex-col gap-2.5">
      {!isPracticeMode && appState.teams.length > 1 && (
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
            <div className="text-base sm:text-sm font-extrabold truncate">{activeTeam.name}</div>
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

      {isPracticeMode && onSyncPracticePool && (
        <div className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 shrink-0 ${groupCardBg}`}>
          <div className="min-w-0">
            <div className="text-xs font-extrabold truncate">Shared Club Roster</div>
            <div className={`text-[11px] truncate ${rowMetaTone}`}>
              Contacts stay synced across JTT teams &amp; Matchplay
            </div>
          </div>
          <button
            type="button"
            onClick={onSyncPracticePool}
            {...btnProps('secondary', 'sm', 'shrink-0')}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync</span>
          </button>
        </div>
      )}

      {/* Compact Roster Toolbar: puts the roster immediately near the top */}
      <div className="px-1 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <span className={`text-xs font-bold uppercase tracking-wider tabular-nums ${rowMetaTone}`}>
            {activeTeam.players.length} {activeTeam.players.length === 1 ? 'Player' : 'Players'}
            {(isPracticeMode || appState.teams.length === 1) && activeTeam.players.length > 0
              ? ` · ${phoneCount} phones`
              : ''}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {canManageAdmin && availableClubMembers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingPhonePlayerId(null);
                setEditingPhonesDraft(['']);
                setPendingDeletePlayerId(null);
                setIsAddPlayerOpen(false);
                setIsDriveImportOpen(false);
                setIsClubPickerOpen((v) => !v);
              }}
              aria-expanded={isClubPickerOpen}
              {...btnProps(isClubPickerOpen ? 'primary' : 'secondary', 'sm', 'shrink-0')}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Club ({availableClubMembers.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingPhonePlayerId(null);
              setEditingPhonesDraft(['']);
              setPendingDeletePlayerId(null);
              setIsAddPlayerOpen(false);
              setIsClubPickerOpen(false);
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
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvRosterUpload}
              className="hidden"
            />
          </label>
          {activeTeam.players.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setEditingPhonePlayerId(null);
                setEditingPhonesDraft(['']);
                setPendingDeletePlayerId(null);
                setIsDriveImportOpen(false);
                setIsClubPickerOpen(false);
                setIsAddPlayerOpen((v) => !v);
              }}
              {...btnProps(isAddPlayerOpen ? 'secondary' : 'primary', 'sm', 'shrink-0')}
            >
              {isAddPlayerOpen ? 'Done' : '+ Add'}
            </button>
          )}
        </div>
      </div>

      {isClubPickerOpen && availableClubMembers.length > 0 && (
        <div className={`rounded-2xl p-3 space-y-2.5 shrink-0 ${groupCardBg}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">Add from Club Roster</div>
              <div className={`text-[11px] truncate ${rowMetaTone}`}>
                Saved players &amp; parent phones ready in one tap
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {filteredClubMembers.length > 1 && (
                <button
                  type="button"
                  onClick={addAllFilteredClubMembers}
                  {...btnProps('primary', 'sm')}
                >
                  Add All ({filteredClubMembers.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsClubPickerOpen(false);
                  setClubSearchQuery('');
                }}
                aria-label="Close Club Roster picker"
                {...btnProps('secondary', 'icon')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {availableClubMembers.length > 6 && (
            <input
              type="search"
              aria-label="Search Club Roster"
              value={clubSearchQuery}
              onChange={(e) => setClubSearchQuery(e.target.value)}
              placeholder="Search saved players..."
              className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
            />
          )}

          <div className={`rounded-xl border divide-y max-h-48 overflow-y-auto overscroll-contain ${groupDivide} ${isDarkMode ? 'border-slate-800' : 'border-slate-200/80'}`}>
            {filteredClubMembers.length === 0 ? (
              <div className={`p-3 text-center text-xs font-semibold ${rowMetaTone}`}>
                No matching players
              </div>
            ) : (
              filteredClubMembers.map((member) => {
                const phones = normalizePlayerPhones([
                  ...(member.parentPhone ? [member.parentPhone] : []),
                  ...(member.parentPhones || [])
                ]);
                return (
                  <div
                    key={member.id}
                    className="px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-extrabold truncate">{member.name}</span>
                        {member.gender && (
                          <span className={`text-[11px] font-bold shrink-0 ${rowMetaTone}`}>
                            {member.gender}
                          </span>
                        )}
                      </div>
                      {phones.length > 0 && (
                        <div className={`text-[11px] font-semibold truncate ${rowMetaTone}`}>
                          {phones.join(' · ')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => addMemberFromClubRoster(member)}
                      {...btnProps('secondary', 'sm', 'shrink-0')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {isDriveImportOpen && (
        <Suspense
          fallback={
            <div className={`rounded-2xl border p-4 text-center text-xs font-semibold ${cardSurface} ${subtleText}`}>
              Loading Google Drive import…
            </div>
          }
        >
          <GoogleDriveImportPanel
            isDarkMode={isDarkMode}
            theme={theme}
            ui={ui}
            onImportCsvText={onImportRosterCsvText}
            onClose={() => setIsDriveImportOpen(false)}
            showToast={showToast}
          />
        </Suspense>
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
}
