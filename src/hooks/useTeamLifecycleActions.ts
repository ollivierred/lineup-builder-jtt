import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { User } from 'firebase/auth';
import type { ArchiveSeasonOptions } from '../components/ArchiveSeasonModal';
import type { WrapUpWeekOptions } from '../components/Modals';
import { DEFAULT_MATCHPLAY_PRESET } from '../constants';
import type { ToastAction } from './useCloudSync';
import type {
  AppState,
  ArchivedSeason,
  CheckInSubTab,
  MatchplayPreset,
  SlotRef,
  StepId,
  Team
} from '../types';
import { setRsvpPollOpenState } from '../utils/rsvpSync';
import { applyScheduledMatchToInfo } from '../utils/scheduleHelpers';
import {
  CLUB_PRACTICE_TEAM_ID,
  MAX_WORKSPACE_ARCHIVED_SEASONS,
  clearTeamScoreDrafts,
  createDefaultCourts
} from '../utils/storage';
import {
  buildArchivedSeason,
  buildClubPracticeSession,
  buildMatchHistoryEntry,
  createEmptyArchivedSeason,
  getDefaultSeasonLabel,
  isTeamInPracticeMode,
  recomputeArchivedSeason,
  teamHasLoggableActivity,
  upsertPlayersIntoClubRoster,
  type MatchLoggerInfo
} from '../utils/teamHelpers';

export interface UseTeamLifecycleActionsParams {
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  activeTeam: Team;
  canManageAdmin: boolean;
  cloudUser: User | null;
  currentLogger?: MatchLoggerInfo;
  sessionLoggedTeamIds: Set<string>;
  effectiveLoggedTeamIds: Set<string>;
  setSessionLoggedTeamIds: Dispatch<SetStateAction<Set<string>>>;
  selectedResetTeamIds: Set<string>;
  setSelectedResetTeamIds: Dispatch<SetStateAction<Set<string>>>;
  setIsResetModalOpen: Dispatch<SetStateAction<boolean>>;
  selectedArchiveTeamIds: Set<string>;
  setSelectedArchiveTeamIds: Dispatch<SetStateAction<Set<string>>>;
  setIsArchiveSeasonModalOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedLogTeamIds: Dispatch<SetStateAction<Set<string>>>;
  setIsLogTeamPickerOpen: Dispatch<SetStateAction<boolean>>;
  setActiveSlotPicker: Dispatch<SetStateAction<SlotRef | null>>;
  setActiveScorecardCourtId: Dispatch<SetStateAction<string | null>>;
  setOpenCourtMenuId: Dispatch<SetStateAction<string | null>>;
  setSwapSource: Dispatch<SetStateAction<SlotRef | null>>;
  setPendingDeletePlayerId: Dispatch<SetStateAction<string | null>>;
  setCheckInSubTab: Dispatch<SetStateAction<CheckInSubTab>>;
  navigateStep: (step: StepId) => void;
  showToast: (msg: string, action?: ToastAction) => void;
}

export function useTeamLifecycleActions({
  appState,
  setAppState,
  activeTeam,
  canManageAdmin,
  cloudUser,
  currentLogger,
  sessionLoggedTeamIds,
  effectiveLoggedTeamIds,
  setSessionLoggedTeamIds,
  selectedResetTeamIds,
  setSelectedResetTeamIds,
  setIsResetModalOpen,
  selectedArchiveTeamIds,
  setSelectedArchiveTeamIds,
  setIsArchiveSeasonModalOpen,
  setSelectedLogTeamIds,
  setIsLogTeamPickerOpen,
  setActiveSlotPicker,
  setActiveScorecardCourtId,
  setOpenCourtMenuId,
  setSwapSource,
  setPendingDeletePlayerId,
  setCheckInSubTab,
  navigateStep,
  showToast
}: UseTeamLifecycleActionsParams) {
  const deleteTeam = (teamId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const target = appState.teams.find((tm) => tm.id === teamId);
    if (!target) return;

    const previousTeams = appState.teams.map((t) => ({ ...t }));
    const previousActiveTeamId = appState.activeTeamId;
    const previousWorkspaceArchives = (appState.archivedSeasons || []).map((a) => ({ ...a }));
    const previousLoggedIds = new Set(sessionLoggedTeamIds);

    const willAutoArchive =
      target.history.length > 0 ||
      (!effectiveLoggedTeamIds.has(target.id) && teamHasLoggableActivity(target));
    const archivedAt = new Date().toISOString();

    setAppState((prev) => {
      const removedTeam = prev.teams.find((tm) => tm.id === teamId);
      const remaining = prev.teams.filter((tm) => tm.id !== teamId);

      // Auto-archive active season matches/activity if the team had played matches
      const autoArchived =
        removedTeam &&
        (removedTeam.history.length > 0 ||
          (!effectiveLoggedTeamIds.has(removedTeam.id) && teamHasLoggableActivity(removedTeam)))
          ? [
              buildArchivedSeason(
                removedTeam,
                getDefaultSeasonLabel(new Date(archivedAt)),
                !effectiveLoggedTeamIds.has(removedTeam.id) && teamHasLoggableActivity(removedTeam)
                  ? buildMatchHistoryEntry(removedTeam, currentLogger)
                  : null,
                archivedAt
              )
            ]
          : [];

      // Carry forward any legacy team-level archived seasons before removing the team
      const legacyArchives = (removedTeam?.archivedSeasons || []).map((legacy) => ({
        ...legacy,
        teamId: legacy.teamId || removedTeam?.id,
        teamName: legacy.teamName || removedTeam?.name
      }));
      const seenIds = new Set<string>();
      const mergedArchives = [...autoArchived, ...(prev.archivedSeasons || []), ...legacyArchives]
        .filter((s) => {
          if (!s?.id || seenIds.has(s.id)) return false;
          seenIds.add(s.id);
          return true;
        })
        .slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);

      return {
        ...prev,
        teams: remaining,
        activeTeamId: prev.activeTeamId === teamId ? remaining[0]?.id || '' : prev.activeTeamId,
        ...(mergedArchives.length > 0 ? { archivedSeasons: mergedArchives } : {})
      };
    });

    if (cloudUser && cloudUser.emailVerified && target.rsvpPollId) {
      void setRsvpPollOpenState(target.rsvpPollId, false, cloudUser.uid).catch(() => {});
    }
    clearTeamScoreDrafts([teamId]);
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setSelectedResetTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setSelectedArchiveTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setSelectedLogTeamIds((prev) => {
      const next = new Set(prev);
      next.delete(teamId);
      return next;
    });
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setOpenCourtMenuId(null);
    setSwapSource(null);

    showToast(
      willAutoArchive ? `Archived & removed "${target.name}"` : `Deleted "${target.name}"`,
      {
        label: 'Undo',
        onClick: () => {
          setAppState((prev) => ({
            ...prev,
            teams: previousTeams,
            activeTeamId: previousActiveTeamId,
            ...(previousWorkspaceArchives.length > 0
              ? { archivedSeasons: previousWorkspaceArchives }
              : { archivedSeasons: [] })
          }));
          setSessionLoggedTeamIds(previousLoggedIds);
          showToast(`Restored "${target.name}"`);
        }
      }
    );
  };

  const openResetConfirmModal = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setSelectedResetTeamIds(new Set([activeTeam.id]));
    setIsResetModalOpen(true);
  };

  const toggleResetTeamSelection = (teamId: string) => {
    setSelectedResetTeamIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        if (next.size > 1) next.delete(teamId);
      } else {
        next.add(teamId);
      }
      return next;
    });
  };

  const confirmFullReset = (options: WrapUpWeekOptions) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    if (appState.practiceMode) {
      const currentPractice =
        appState.practiceSession ||
        buildClubPracticeSession(appState.teams, null, appState.clubRoster, appState.matchplayPreset);
      const previousPracticeSnapshot = {
        courts: currentPractice.courts.map((c) => ({
          ...c,
          slots: [...c.slots],
          oppNames: [...(c.oppNames || [])]
        })),
        players: currentPractice.players.map((p) => ({ ...p })),
        matchInfo: { ...currentPractice.matchInfo },
        rsvpPollId: currentPractice.rsvpPollId
      };
      const pollToClose = currentPractice.rsvpPollId || null;

      setAppState((prev) => {
        const basePractice =
          prev.practiceSession ||
          buildClubPracticeSession(prev.teams, null, prev.clubRoster, prev.matchplayPreset);
        const preset = prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
        const { rsvpPollId: _clearedPoll, ...restPractice } = basePractice;
        void _clearedPoll;
        return {
          ...prev,
          practiceSession: {
            ...restPractice,
            courts: createDefaultCourts(true),
            players: basePractice.players.map((p) => {
              const {
                availabilityWindow: _w,
                rsvpNote: _n,
                rsvpUpdatedAtMs: _ts,
                rsvpResponseTs: _rts,
                practicePool: _pp,
                ...basePlayer
              } = p;
              void _w;
              void _n;
              void _ts;
              void _rts;
              void _pp;
              return { ...basePlayer, status: 'pending', available: false };
            }),
            matchInfo: {
              ...basePractice.matchInfo,
              opponent: preset.sessionLabel || '',
              location: preset.location || '',
              homeAway: 'Home' as const,
              date: '',
              checkInTime: preset.warmupTime ?? '3:00 PM',
              doublesTime: preset.r1Time || '3:30 PM',
              singlesTime: preset.r2Time || '4:00 PM',
              locked: false,
              lineupLocked: false
            }
          }
        };
      });

      if (cloudUser && cloudUser.emailVerified && pollToClose) {
        void setRsvpPollOpenState(pollToClose, false, cloudUser.uid).catch(() => {});
      }
      clearTeamScoreDrafts(new Set([CLUB_PRACTICE_TEAM_ID]));
      setIsResetModalOpen(false);

      showToast('Reset Matchplay for next session (saved defaults applied)', {
        label: 'Undo',
        onClick: () => {
          setAppState((prev) => {
            const basePractice =
              prev.practiceSession ||
              buildClubPracticeSession(prev.teams, null, prev.clubRoster, prev.matchplayPreset);
            return {
              ...prev,
              practiceSession: {
                ...basePractice,
                courts: previousPracticeSnapshot.courts,
                players: previousPracticeSnapshot.players,
                matchInfo: previousPracticeSnapshot.matchInfo,
                ...(previousPracticeSnapshot.rsvpPollId
                  ? { rsvpPollId: previousPracticeSnapshot.rsvpPollId }
                  : {})
              }
            };
          });
          showToast('Matchplay reset undone');
        }
      });
      return;
    }

    const ids = new Set(selectedResetTeamIds.size > 0 ? selectedResetTeamIds : [activeTeam.id]);
    const targetTeams = appState.teams.filter((t) => ids.has(t.id));
    const pollsToClose = targetTeams
      .filter((t) => Boolean(t.rsvpPollId))
      .map((t) => t.rsvpPollId as string);

    const teamCanLog = (team: Team): boolean => {
      if (effectiveLoggedTeamIds.has(team.id)) return false;
      return teamHasLoggableActivity(team);
    };

    const loggedCount = options.logBeforeReset
      ? targetTeams.filter((t) => teamCanLog(t)).length
      : 0;
    const loadedNextCount = options.loadNextScheduled
      ? targetTeams.filter((t) => (t.schedule?.length || 0) > 0).length
      : 0;

    const previousTeams = new Map(
      targetTeams.map((t) => [
        t.id,
        {
          courts: t.courts.map((c) => ({ ...c, slots: [...c.slots], oppNames: [...(c.oppNames || [])] })),
          players: t.players.map((p) => ({ ...p })),
          matchInfo: { ...t.matchInfo },
          history: t.history.map((h) => ({ ...h })),
          schedule: (t.schedule || []).map((s) => ({ ...s })),
          rsvpPollId: t.rsvpPollId
        }
      ])
    );
    const previousLoggedIds = new Set(sessionLoggedTeamIds);

    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (!ids.has(t.id)) return t;
        const { rsvpPollId: _clearedPoll, ...restTeam } = t;
        const nextHistory =
          options.logBeforeReset && teamCanLog(t)
            ? [buildMatchHistoryEntry(t, currentLogger), ...t.history]
            : t.history;
        const currentSchedule = t.schedule || [];
        const shouldLoadNext = options.loadNextScheduled && currentSchedule.length > 0;
        const nextMatchInfo = shouldLoadNext
          ? applyScheduledMatchToInfo(t.matchInfo, currentSchedule[0])
          : {
              ...t.matchInfo,
              opponent: '',
              location: '',
              homeAway: 'Home' as const,
              date: '',
              checkInTime: '',
              doublesTime: '',
              singlesTime: '',
              locked: false,
              lineupLocked: false
            };
        const nextSchedule = shouldLoadNext ? currentSchedule.slice(1) : currentSchedule;
        return {
          ...restTeam,
          history: nextHistory,
          schedule: nextSchedule,
          courts: createDefaultCourts(),
          players: t.players.map((p) => {
            const { availabilityWindow: _w, rsvpNote: _n, rsvpUpdatedAtMs: _ts, rsvpResponseTs: _rts, ...basePlayer } = p;
            void _w;
            void _n;
            void _ts;
            void _rts;
            return { ...basePlayer, status: 'pending', available: false };
          }),
          matchInfo: nextMatchInfo
        };
      })
    }));
    if (cloudUser && cloudUser.emailVerified && pollsToClose.length > 0) {
      pollsToClose.forEach((pollId) => {
        void setRsvpPollOpenState(pollId, false, cloudUser.uid).catch(() => {});
      });
    }
    clearTeamScoreDrafts(ids);
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    setIsResetModalOpen(false);

    const teamLabel = `${ids.size} team${ids.size > 1 ? 's' : ''}`;
    const summaryParts: string[] = [];
    if (loggedCount > 0) summaryParts.push(`Logged ${loggedCount}`);
    summaryParts.push(`reset ${teamLabel}`);
    if (loadedNextCount > 0) {
      summaryParts.push(
        loadedNextCount === 1 ? 'loaded next match' : `loaded ${loadedNextCount} next matches`
      );
    }
    const allPractice = targetTeams.length > 0 && targetTeams.every((t) => isTeamInPracticeMode(t));
    const toastMessage =
      summaryParts.length > 1
        ? `${summaryParts[0].charAt(0).toUpperCase()}${summaryParts[0].slice(1)} & ${summaryParts.slice(1).join(', ')}`
        : allPractice
          ? `Reset ${teamLabel} for next practice`
          : `Reset ${teamLabel} for next week`;

    showToast(toastMessage, {
      label: 'Undo',
      onClick: () => {
        setAppState((prev) => ({
          ...prev,
          teams: prev.teams.map((t) => {
            const snap = previousTeams.get(t.id);
            if (!snap) return t;
            return {
              ...t,
              courts: snap.courts,
              players: snap.players,
              matchInfo: snap.matchInfo,
              history: snap.history,
              schedule: snap.schedule,
              ...(snap.rsvpPollId ? { rsvpPollId: snap.rsvpPollId } : {})
            };
          })
        }));
        setSessionLoggedTeamIds(previousLoggedIds);
        showToast('Reset undone');
      }
    });
  };

  const openArchiveSeasonModal = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    if (appState.teams.length === 0) return;
    setSelectedArchiveTeamIds(new Set(appState.teams.map((t) => t.id)));
    setIsArchiveSeasonModalOpen(true);
  };

  const toggleArchiveTeamSelection = (teamId: string) => {
    setSelectedArchiveTeamIds((prev) => {
      const next = new Set(prev);
      if (next.has(teamId)) {
        if (next.size > 1) next.delete(teamId);
      } else {
        next.add(teamId);
      }
      return next;
    });
  };

  const confirmArchiveSeason = (options: ArchiveSeasonOptions) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const ids = new Set(selectedArchiveTeamIds.size > 0 ? selectedArchiveTeamIds : [activeTeam.id]);
    const targetTeams = appState.teams.filter((t) => ids.has(t.id));
    if (targetTeams.length === 0) return;

    const pollsToClose = targetTeams
      .filter((t) => Boolean(t.rsvpPollId))
      .map((t) => t.rsvpPollId as string);

    const previousTeams = appState.teams.map((t) => ({
      ...t,
      courts: t.courts.map((c) => ({ ...c, slots: [...c.slots], oppNames: [...(c.oppNames || [])] })),
      players: t.players.map((p) => ({ ...p })),
      matchInfo: { ...t.matchInfo },
      history: t.history.map((h) => ({ ...h })),
      deletedHistory: (t.deletedHistory || []).map((d) => ({ ...d })),
      schedule: (t.schedule || []).map((s) => ({ ...s })),
      ...(t.archivedSeasons ? { archivedSeasons: t.archivedSeasons.map((a) => ({ ...a })) } : {})
    }));
    const previousActiveTeamId = appState.activeTeamId;
    const previousWorkspaceArchives = (appState.archivedSeasons || []).map((a) => ({ ...a }));
    const previousLoggedIds = new Set(sessionLoggedTeamIds);
    const archivedAt = new Date().toISOString();

    setAppState((prev) => {
      const newlyArchived: typeof previousWorkspaceArchives = [];
      const carriedLegacyArchives: typeof previousWorkspaceArchives = [];

      prev.teams.forEach((t) => {
        if (!ids.has(t.id)) return;
        const shouldLogExtra =
          options.logUnloggedBeforeArchive &&
          !effectiveLoggedTeamIds.has(t.id) &&
          teamHasLoggableActivity(t);
        const extraEntry = shouldLogExtra ? buildMatchHistoryEntry(t, currentLogger) : null;
        const archived = buildArchivedSeason(t, options.seasonLabel, extraEntry, archivedAt);
        newlyArchived.push(archived);

        (t.archivedSeasons || []).forEach((legacy) => {
          carriedLegacyArchives.push({
            ...legacy,
            teamId: legacy.teamId || t.id,
            teamName: legacy.teamName || t.name
          });
        });
      });

      const seenIds = new Set<string>();
      const mergedWorkspaceArchives = [
        ...newlyArchived,
        ...(prev.archivedSeasons || []),
        ...carriedLegacyArchives
      ]
        .filter((s) => {
          if (!s?.id || seenIds.has(s.id)) return false;
          seenIds.add(s.id);
          return true;
        })
        .slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);

      let preservedClubRoster = prev.clubRoster;
      prev.teams.forEach((t) => {
        if (ids.has(t.id)) {
          preservedClubRoster = upsertPlayersIntoClubRoster(preservedClubRoster, t.players, t.name);
        }
      });

      const remainingTeams = prev.teams.filter((t) => !ids.has(t.id));
      const nextActiveTeamId = remainingTeams.some((t) => t.id === prev.activeTeamId)
        ? prev.activeTeamId
        : remainingTeams[0]?.id || '';

      return {
        ...prev,
        teams: remainingTeams,
        activeTeamId: nextActiveTeamId,
        archivedSeasons: mergedWorkspaceArchives,
        ...(preservedClubRoster ? { clubRoster: preservedClubRoster } : {})
      };
    });

    if (cloudUser && cloudUser.emailVerified && pollsToClose.length > 0) {
      pollsToClose.forEach((pollId) => {
        void setRsvpPollOpenState(pollId, false, cloudUser.uid).catch(() => {});
      });
    }
    clearTeamScoreDrafts(ids);
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    setIsArchiveSeasonModalOpen(false);
    setActiveSlotPicker(null);
    setActiveScorecardCourtId(null);
    setOpenCourtMenuId(null);
    setSwapSource(null);

    const msg =
      ids.size === 1
        ? `Archived "${options.seasonLabel}" & removed team`
        : `Archived "${options.seasonLabel}" & removed ${ids.size} teams`;

    showToast(msg, {
      label: 'Undo',
      onClick: () => {
        setAppState((prev) => ({
          ...prev,
          teams: previousTeams,
          activeTeamId: previousActiveTeamId,
          ...(previousWorkspaceArchives.length > 0
            ? { archivedSeasons: previousWorkspaceArchives }
            : { archivedSeasons: [] })
        }));
        setSessionLoggedTeamIds(previousLoggedIds);
        showToast('Season archive undone — teams restored');
      }
    });
  };

  const startNewSeason = (teamId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => ({
      ...prev,
      activeTeamId: teamId,
      teams: prev.teams.map((t) => {
        if (t.id !== teamId) return t;
        const { seasonStatus: _cleared, ...rest } = t;
        void _cleared;
        return rest;
      })
    }));
    setCheckInSubTab('details');
    navigateStep(1);
    showToast('New season started — add your first match');
  };

  const togglePracticeMode = useCallback(
    (enable: boolean) => {
      if (!canManageAdmin) return showToast('Head Coach only');
      setOpenCourtMenuId(null);
      setSwapSource(null);
      setIsLogTeamPickerOpen(false);
      setActiveSlotPicker(null);
      setActiveScorecardCourtId(null);
      setPendingDeletePlayerId(null);

      setAppState((prev) => {
        if (enable) {
          return {
            ...prev,
            practiceMode: true,
            practiceSession: buildClubPracticeSession(
              prev.teams,
              prev.practiceSession,
              prev.clubRoster,
              prev.matchplayPreset
            )
          };
        }
        return {
          ...prev,
          practiceMode: false
        };
      });

      if (enable) {
        showToast('Switched to Matchplay — shared club roster active');
      } else {
        showToast('Switched to JTT');
      }
    },
    [
      canManageAdmin,
      setActiveScorecardCourtId,
      setActiveSlotPicker,
      setAppState,
      setIsLogTeamPickerOpen,
      setOpenCourtMenuId,
      setPendingDeletePlayerId,
      setSwapSource,
      showToast
    ]
  );

  const syncPracticePoolFromRosters = () => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => ({
      ...prev,
      practiceSession: buildClubPracticeSession(
        prev.teams,
        prev.practiceSession,
        prev.clubRoster,
        prev.matchplayPreset
      )
    }));
    showToast('Synced Matchplay roster from Club Roster & JTT teams');
  };

  const updateMatchplayPreset = (patch: Partial<MatchplayPreset>) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => ({
      ...prev,
      matchplayPreset: {
        ...(prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET),
        ...patch
      }
    }));
  };

  const applyMatchplayPresetToSession = (presetOverride?: MatchplayPreset) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    setAppState((prev) => {
      const preset = presetOverride || prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
      const basePractice =
        prev.practiceSession ||
        buildClubPracticeSession(prev.teams, null, prev.clubRoster, preset);
      return {
        ...prev,
        matchplayPreset: preset,
        practiceSession: {
          ...basePractice,
          matchInfo: {
            ...basePractice.matchInfo,
            opponent: preset.sessionLabel,
            location: preset.location,
            startTime: preset.startTime || '3:00 PM',
            endTime: preset.endTime || '5:00 PM',
            roundCount:
              preset.roundCount === 1 || preset.roundCount === 2 || preset.roundCount === 3
                ? preset.roundCount
                : 3,
            checkInTime: preset.warmupTime,
            doublesTime: preset.r1Time,
            singlesTime: preset.r2Time
          },
          courts: basePractice.courts.map((c) => {
            if (c.timeSlot === '1st Hr') return { ...c, roundTime: preset.r1Time };
            if (c.timeSlot === '2nd Hr') return { ...c, roundTime: preset.r2Time };
            if (c.timeSlot === '3rd Hr') return { ...c, roundTime: preset.r3Time };
            return c;
          })
        }
      };
    });
    showToast('Applied Matchplay preset to current session');
  };

  const createArchivedSeason = (teamName: string, label: string): ArchivedSeason | null => {
    if (!canManageAdmin) {
      showToast('Head Coach only');
      return null;
    }
    const created = createEmptyArchivedSeason(teamName, label);
    setAppState((prev) => ({
      ...prev,
      archivedSeasons: [created, ...(prev.archivedSeasons || [])].slice(
        0,
        MAX_WORKSPACE_ARCHIVED_SEASONS
      )
    }));
    showToast(`Added "${created.teamName}" to Past Seasons`);
    return created;
  };

  const updateArchivedSeason = (updated: ArchivedSeason) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const normalized = recomputeArchivedSeason(updated);
    setAppState((prev) => {
      const existingWs = prev.archivedSeasons || [];
      const foundInWs = existingWs.some((s) => s.id === normalized.id);
      const nextWorkspaceArchives = foundInWs
        ? existingWs.map((s) => (s.id === normalized.id ? normalized : s))
        : [normalized, ...existingWs].slice(0, MAX_WORKSPACE_ARCHIVED_SEASONS);
      const nextTeams = prev.teams.map((t) => {
        if (!t.archivedSeasons?.some((s) => s.id === normalized.id)) return t;
        return {
          ...t,
          archivedSeasons: t.archivedSeasons.map((s) => (s.id === normalized.id ? normalized : s))
        };
      });
      return {
        ...prev,
        teams: nextTeams,
        archivedSeasons: nextWorkspaceArchives
      };
    });
  };

  const deleteArchivedSeason = (seasonId: string) => {
    if (!canManageAdmin) return showToast('Head Coach only');
    const removed =
      (appState.archivedSeasons || []).find((s) => s.id === seasonId) ||
      (activeTeam.archivedSeasons || []).find((s) => s.id === seasonId);
    setAppState((prev) => {
      const nextWorkspaceArchives = (prev.archivedSeasons || []).filter((s) => s.id !== seasonId);
      const nextTeams = prev.teams.map((t) => {
        if (!t.archivedSeasons?.some((s) => s.id === seasonId)) return t;
        const nextTeamArchives = t.archivedSeasons.filter((s) => s.id !== seasonId);
        const { archivedSeasons: _old, ...rest } = t;
        void _old;
        return nextTeamArchives.length > 0 ? { ...rest, archivedSeasons: nextTeamArchives } : rest;
      });
      const { archivedSeasons: _oldWs, ...restState } = prev;
      void _oldWs;
      return {
        ...restState,
        teams: nextTeams,
        ...(nextWorkspaceArchives.length > 0 ? { archivedSeasons: nextWorkspaceArchives } : {})
      };
    });
    showToast(removed ? `Deleted "${removed.label}" archive` : 'Archived season deleted');
  };

  return {
    deleteTeam,
    openResetConfirmModal,
    toggleResetTeamSelection,
    confirmFullReset,
    openArchiveSeasonModal,
    toggleArchiveTeamSelection,
    confirmArchiveSeason,
    startNewSeason,
    togglePracticeMode,
    syncPracticePoolFromRosters,
    updateMatchplayPreset,
    applyMatchplayPresetToSession,
    createArchivedSeason,
    updateArchivedSeason,
    deleteArchivedSeason
  };
}
