import type { User } from 'firebase/auth';
import type { ChangeEvent, Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  DEFAULT_AVAILABILITY_TEMPLATE,
  DEFAULT_FOLLOWUP_TEMPLATE,
  DEFAULT_LINEUP_TEMPLATE
} from '../constants';
import type { AppState, CoachContact, SlotRef, Team, TemplateKey } from '../types';
import { applyPhonesToPlayer, findMatchingContact, parseRosterCsv } from '../utils/phoneDirectory';
import { clearAllScoreDrafts, normalizeState, uid } from '../utils/storage';
import { formatPhoneInput, getPlayerPhones } from '../utils/teamHelpers';
import type { ToastAction } from './useCloudSync';

export interface UseWorkspaceAdminActionsParams {
  appState: AppState;
  appStateRef: MutableRefObject<AppState>;
  setAppState: Dispatch<SetStateAction<AppState>>;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  cloudUser: User | null;
  isWorkspaceOwner: boolean;
  isViewOnlyMode: boolean;
  requestImmediateCloudPush: () => void;
  setSessionLoggedTeamIds: Dispatch<SetStateAction<Set<string>>>;
  setSwapSource: Dispatch<SetStateAction<SlotRef | null>>;
  setActiveSlotPicker: Dispatch<SetStateAction<SlotRef | null>>;
  setActiveScorecardCourtId: Dispatch<SetStateAction<string | null>>;
  setOpenCourtMenuId: Dispatch<SetStateAction<string | null>>;
  setSettingsFileError: Dispatch<SetStateAction<string>>;
  showToast: (msg: string, action?: ToastAction) => void;
}

export function useWorkspaceAdminActions({
  appState,
  appStateRef,
  setAppState,
  updateActiveTeam,
  cloudUser,
  isWorkspaceOwner,
  isViewOnlyMode,
  requestImmediateCloudPush,
  setSessionLoggedTeamIds,
  setSwapSource,
  setActiveSlotPicker,
  setActiveScorecardCourtId,
  setOpenCourtMenuId,
  setSettingsFileError,
  showToast
}: UseWorkspaceAdminActionsParams) {
  const importRosterCsvText = (csvText: string): boolean => {
    if (!isWorkspaceOwner) {
      showToast('Head Coach only');
      return false;
    }
    if (isViewOnlyMode) {
      showToast('View-Only Mode is active');
      return false;
    }
    const entries = parseRosterCsv(csvText);
    if (entries.length === 0) {
      showToast('No valid rows found in file');
      return false;
    }

    let matchedCount = 0;
    let addedPhonesCount = 0;
    let addedPlayersCount = 0;

    updateActiveTeam((t) => {
      const matchedEntrySet = new Set<number>();
      const updatedPlayers = t.players.map((pl) => {
        const incomingPhones: string[] = [];
        entries.forEach((entry, idx) => {
          if (findMatchingContact(pl.name, [entry])) {
            matchedEntrySet.add(idx);
            if (entry.phones.length > 0) {
              incomingPhones.push(...entry.phones);
            }
          }
        });
        if (incomingPhones.length === 0) return pl;

        const existing = getPlayerPhones(pl);
        const updated = applyPhonesToPlayer(pl, [...existing, ...incomingPhones]);
        const nextPhones = getPlayerPhones(updated);
        const diff = Math.max(0, nextPhones.length - existing.length);
        if (diff > 0) {
          matchedCount++;
          addedPhonesCount += diff;
        }
        return updated;
      });

      const newPlayers: Team['players'] = [];
      entries.forEach((entry, idx) => {
        if (matchedEntrySet.has(idx)) return;
        const basePlayer: Team['players'][number] = {
          id: uid('p'),
          name: entry.name,
          gender: entry.gender || '',
          status: 'pending',
          available: false
        };
        newPlayers.push(entry.phones.length > 0 ? applyPhonesToPlayer(basePlayer, entry.phones) : basePlayer);
        addedPlayersCount++;
        addedPhonesCount += entry.phones.length;
      });

      return { ...t, players: [...updatedPlayers, ...newPlayers] };
    });

    if (addedPlayersCount > 0 && matchedCount > 0) {
      showToast(`Added ${addedPlayersCount} new · updated phones for ${matchedCount}`);
    } else if (matchedCount > 0) {
      showToast(
        `Updated ${addedPhonesCount} phone${addedPhonesCount === 1 ? '' : 's'} across ${matchedCount} player${matchedCount === 1 ? '' : 's'}`
      );
    } else if (addedPlayersCount > 0) {
      showToast(`Imported ${addedPlayersCount} player${addedPlayersCount === 1 ? '' : 's'}`);
    } else {
      showToast('All matching players already have these phone numbers');
    }
    return true;
  };

  const handleCsvRosterUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isWorkspaceOwner) {
      e.target.value = '';
      return showToast('Head Coach only');
    }
    if (isViewOnlyMode) {
      e.target.value = '';
      return showToast('View-Only Mode is active');
    }
    const reader = new FileReader();
    reader.onload = () => {
      importRosterCsvText(String(reader.result || ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const resetTemplateToDefault = (key: TemplateKey) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const defaults: Record<TemplateKey, string> = {
      availability: DEFAULT_AVAILABILITY_TEMPLATE,
      followup: DEFAULT_FOLLOWUP_TEMPLATE,
      lineup: DEFAULT_LINEUP_TEMPLATE
    };
    setAppState((prev) => ({
      ...prev,
      templates: { ...prev.templates, [key]: defaults[key] || '' }
    }));
    showToast('Template reset to default');
  };

  const addCoachContact = (contact: Omit<CoachContact, 'id'>) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const name = contact.name.trim();
    const team = (contact.team || '').trim();
    const phone = formatPhoneInput(contact.phone);
    if (!name || !phone) {
      showToast('Enter a coach name and phone number');
      return;
    }
    setAppState((prev) => {
      const existing = prev.coachContacts || [];
      if (existing.length >= 100) return prev;
      const entry: CoachContact = {
        id: uid('coach'),
        name,
        ...(team ? { team } : {}),
        phone
      };
      return { ...prev, coachContacts: [...existing, entry] };
    });
    showToast('Coach contact added');
  };

  const updateCoachContact = (updated: CoachContact) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    const name = updated.name.trim();
    const team = (updated.team || '').trim();
    const phone = formatPhoneInput(updated.phone);
    if (!name || !phone) {
      showToast('Enter a coach name and phone number');
      return;
    }
    setAppState((prev) => ({
      ...prev,
      coachContacts: (prev.coachContacts || []).map((c) =>
        c.id === updated.id ? { id: c.id, name, ...(team ? { team } : {}), phone } : c
      )
    }));
    showToast('Coach contact updated');
  };

  const deleteCoachContact = (id: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (isViewOnlyMode) return showToast('View-Only Mode is active');
    setAppState((prev) => ({
      ...prev,
      coachContacts: (prev.coachContacts || []).filter((c) => c.id !== id)
    }));
    showToast('Coach contact removed');
  };

  const downloadBackupJson = () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jtt-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded');
  };

  const handleJsonBackupUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isWorkspaceOwner) {
      e.target.value = '';
      return showToast('Head Coach only');
    }
    if (isViewOnlyMode) {
      e.target.value = '';
      return showToast('View-Only Mode is active');
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.teams) || parsed.teams.length === 0) {
          setSettingsFileError('Invalid .json backup file. Missing teams data.');
          return;
        }
        const uploaded = normalizeState(parsed);
        let next = uploaded;
        if (cloudUser && !isWorkspaceOwner) {
          const uploadedById = new Map(uploaded.teams.map((t) => [t.id, t]));
          const mergedTeams = appStateRef.current.teams.map((t) => uploadedById.get(t.id) || t);
          uploaded.teams.forEach((t) => {
            if (!mergedTeams.some((existing) => existing.id === t.id)) {
              mergedTeams.push(t);
            }
          });
          next = {
            ...uploaded,
            teams: mergedTeams,
            activeTeamId: mergedTeams.some((t) => t.id === uploaded.activeTeamId)
              ? uploaded.activeTeamId
              : mergedTeams[0].id
          };
        }
        clearAllScoreDrafts();
        requestImmediateCloudPush();
        setAppState(next);
        setSessionLoggedTeamIds(new Set());
        setSwapSource(null);
        setActiveSlotPicker(null);
        setActiveScorecardCourtId(null);
        setOpenCourtMenuId(null);
        setSettingsFileError('');
        showToast(
          cloudUser
            ? `Backup loaded & synced (${next.teams.length} team${next.teams.length === 1 ? '' : 's'})`
            : `Backup loaded (${next.teams.length} team${next.teams.length === 1 ? '' : 's'})`
        );
      } catch {
        setSettingsFileError('Invalid .json backup file. Please choose a valid JTT backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return {
    importRosterCsvText,
    handleCsvRosterUpload,
    resetTemplateToDefault,
    addCoachContact,
    updateCoachContact,
    deleteCoachContact,
    downloadBackupJson,
    handleJsonBackupUpload
  };
}
