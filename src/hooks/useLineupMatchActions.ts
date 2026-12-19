import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
  AppState,
  Court,
  CourtType,
  MatchHistoryEntry,
  MatchInfo,
  Player,
  PlayerStatus,
  RsvpResponse,
  ScheduledMatch,
  SlotRef,
  Team,
  TimeSlot
} from '../types';
import { isMatchDetailsLocked } from '../utils/coachPermissions';
import { getEffectiveRsvpResponseTs } from '../utils/rsvpSync';
import { applyScheduledMatchToInfo } from '../utils/scheduleHelpers';
import { CLUB_PRACTICE_TEAM_ID, MAX_SCHEDULE, createCourt, pruneDeletedHistory, sanitizeFirestoreId } from '../utils/storage';
import {
  MAX_TEAM_COURTS,
  buildAutoFilledCourts,
  buildConfiguredCourts,
  buildMatchHistoryEntry,
  formatLoggedAttribution,
  isTeamInPracticeMode,
  type CourtSetupConfig,
  type MatchLoggerInfo
} from '../utils/teamHelpers';
import {
  DEFAULT_PRACTICE_TIMES,
  buildPracticePoolCourts,
  getPracticeRoundTimes,
  hasLegacyJttPracticeTimes,
  hasPracticePoolStructure
} from '../utils/practicePools';
import type { ToastAction } from './useCloudSync';

export interface DeletedMatchSnapshot {
  teamId: string;
  index: number;
  match: MatchHistoryEntry;
}

export interface UseLineupMatchActionsParams {
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  activeTeam: Team;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  updateCourtById: (courtId: string, updater: (c: Court) => Court) => void;
  isWorkspaceOwner: boolean;
  swapSource: SlotRef | null;
  setSwapSource: Dispatch<SetStateAction<SlotRef | null>>;
  setOpenCourtMenuId: Dispatch<SetStateAction<string | null>>;
  activeSlotPicker: SlotRef | null;
  setActiveSlotPicker: Dispatch<SetStateAction<SlotRef | null>>;
  sessionLoggedTeamIds: Set<string>;
  setSessionLoggedTeamIds: Dispatch<SetStateAction<Set<string>>>;
  loggedMatchByTeamId: Record<string, MatchHistoryEntry>;
  currentLogger?: MatchLoggerInfo;
  selectedLogTeamIds: Set<string>;
  setIsLogTeamPickerOpen: Dispatch<SetStateAction<boolean>>;
  setLastDeletedMatch: Dispatch<SetStateAction<DeletedMatchSnapshot | null>>;
  quickScoreRefs: MutableRefObject<Array<HTMLInputElement | null>>;
  activeRsvpResponses?: RsvpResponse[];
  showToast: (msg: string, action?: ToastAction) => void;
}

export function useLineupMatchActions({
  appState,
  setAppState,
  activeTeam,
  updateActiveTeam,
  updateCourtById,
  isWorkspaceOwner,
  swapSource,
  setSwapSource,
  setOpenCourtMenuId,
  activeSlotPicker,
  setActiveSlotPicker,
  sessionLoggedTeamIds,
  setSessionLoggedTeamIds,
  loggedMatchByTeamId,
  currentLogger,
  selectedLogTeamIds,
  setIsLogTeamPickerOpen,
  setLastDeletedMatch,
  quickScoreRefs,
  activeRsvpResponses = [],
  showToast
}: UseLineupMatchActionsParams) {
  const reactivateIfOffseason = (t: Team): Team => {
    if (t.seasonStatus !== 'offseason') return t;
    const { seasonStatus: _cleared, ...rest } = t;
    void _cleared;
    return rest;
  };

  const addScheduledMatches = (matches: ScheduledMatch[]) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (matches.length === 0) return;
    const existingCount = activeTeam.schedule?.length || 0;
    const room = Math.max(0, MAX_SCHEDULE - existingCount);
    if (room === 0) {
      showToast(`Season Schedule is full (${MAX_SCHEDULE} matches max)`);
      return;
    }
    const toAdd = matches.slice(0, room);
    updateActiveTeam((t) => ({
      ...reactivateIfOffseason(t),
      schedule: [...(t.schedule || []), ...toAdd]
    }));
    showToast(
      `Added ${toAdd.length} match${toAdd.length === 1 ? '' : 'es'} to Season Schedule`
    );
  };

  const updateScheduledMatch = (matchId: string, patch: Partial<ScheduledMatch>) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    updateActiveTeam((t) => ({
      ...t,
      schedule: (t.schedule || []).map((item) =>
        item.id === matchId ? { ...item, ...patch } : item
      )
    }));
  };

  const removeScheduledMatch = (matchId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    updateActiveTeam((t) => ({
      ...t,
      schedule: (t.schedule || []).filter((m) => m.id !== matchId)
    }));
    showToast('Removed match from Season Schedule');
  };

  const loadScheduledMatch = (matchId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const target = (activeTeam.schedule || []).find((m) => m.id === matchId);
    if (!target) return;
    const prevMatchInfo = { ...activeTeam.matchInfo };
    const prevSchedule = [...(activeTeam.schedule || [])];
    const prevSeasonStatus = activeTeam.seasonStatus;
    const teamId = activeTeam.id;
    updateActiveTeam((t) => ({
      ...reactivateIfOffseason(t),
      matchInfo: applyScheduledMatchToInfo(t.matchInfo, target),
      schedule: (t.schedule || []).filter((m) => m.id !== matchId)
    }));
    const label = target.opponent ? `vs ${target.opponent}` : target.date || 'scheduled match';
    showToast(`Loaded ${label}`, {
      label: 'Undo',
      onClick: () => {
        setAppState((prev) => ({
          ...prev,
          teams: prev.teams.map((t) =>
            t.id === teamId
              ? {
                  ...t,
                  matchInfo: prevMatchInfo,
                  schedule: prevSchedule,
                  ...(prevSeasonStatus ? { seasonStatus: prevSeasonStatus } : {})
                }
              : t
          )
        }));
        showToast('Restored previous match details');
      }
    });
  };

  const isActiveDetailsLocked = isMatchDetailsLocked({
    isWorkspaceOwner,
    detailsLocked: activeTeam.matchInfo.locked
  });
  const isActiveLineupLocked = Boolean(activeTeam.matchInfo.lineupLocked);

  const toggleDetailsLock = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const nextLocked = !activeTeam.matchInfo.locked;
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, locked: nextLocked }
    }));
    showToast(nextLocked ? 'Match details saved & locked' : 'Editing match details');
  };

  const lockDetailsNow = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (activeTeam.matchInfo.locked) return;
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, locked: true }
    }));
    showToast('Match details locked — ready to send');
  };

  const lockForMessaging = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const needDetails = !activeTeam.matchInfo.locked;
    const needLineup = !activeTeam.matchInfo.lineupLocked;
    if (!needDetails && !needLineup) return;
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, locked: true, lineupLocked: true }
    }));
    if (needLineup) {
      setSwapSource(null);
      setOpenCourtMenuId(null);
      setActiveSlotPicker(null);
    }
    showToast(
      needDetails && needLineup
        ? 'Details & lineup locked — ready to send'
        : needDetails
          ? 'Match details locked — ready to send'
          : 'Lineup locked — ready to send'
    );
  };

  const toggleLineupLock = () => {
    const nextLocked = !activeTeam.matchInfo.lineupLocked;
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: { ...t.matchInfo, lineupLocked: nextLocked }
    }));
    if (nextLocked) {
      setSwapSource(null);
      setOpenCourtMenuId(null);
      setActiveSlotPicker(null);
    }
    showToast(nextLocked ? 'Lineup saved & locked' : 'Editing lineup');
  };

  const updateMatchInfo = <K extends keyof MatchInfo>(field: K, value: MatchInfo[K]) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (activeTeam.matchInfo.locked) return showToast('Match details are locked');
    const shouldReactivate =
      (field === 'opponent' || field === 'date' || field === 'location') &&
      typeof value === 'string' &&
      value.trim().length > 0;
    updateActiveTeam((t) => {
      const nextBase = shouldReactivate ? reactivateIfOffseason(t) : t;
      const nextMatchInfo = { ...nextBase.matchInfo, [field]: value };
      if (isTeamInPracticeMode(nextBase) && (field === 'doublesTime' || field === 'singlesTime')) {
        const nextTimes = getPracticeRoundTimes({
          ...nextBase,
          matchInfo: nextMatchInfo,
          courts: nextBase.courts.map(({ roundTime: _rt, ...rest }) => rest)
        });
        return {
          ...nextBase,
          matchInfo: nextMatchInfo,
          courts: nextBase.courts.map((c) =>
            c.roundTime
              ? {
                  ...c,
                  roundTime:
                    c.timeSlot === '3rd Hr'
                      ? nextTimes.r3
                      : c.timeSlot === '2nd Hr'
                        ? nextTimes.r2
                        : nextTimes.r1
                }
              : c
          )
        };
      }
      return {
        ...nextBase,
        matchInfo: nextMatchInfo
      };
    });
  };

  const updateMatchDate = (nextDate: string, applyAll = false) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (activeTeam.matchInfo.locked) return showToast('Match details are locked');
    if (applyAll && !appState.practiceMode && appState.teams.length > 1) {
      const unlockedCount = appState.teams.filter((t) => !t.matchInfo.locked).length;
      const lockedCount = appState.teams.length - unlockedCount;
      const hasDate = nextDate.trim().length > 0;
      setAppState((prev) => ({
        ...prev,
        teams: prev.teams.map((t) =>
          t.matchInfo.locked
            ? t
            : {
                ...(hasDate ? reactivateIfOffseason(t) : t),
                matchInfo: { ...t.matchInfo, date: nextDate }
              }
        )
      }));
      const skippedNote = lockedCount > 0 ? ` (${lockedCount} locked skipped)` : '';
      showToast(
        nextDate
          ? `Match date set to ${nextDate} for ${unlockedCount} team${unlockedCount === 1 ? '' : 's'}${skippedNote}`
          : `Cleared match date for ${unlockedCount} team${unlockedCount === 1 ? '' : 's'}${skippedNote}`
      );
    } else {
      updateMatchInfo('date', nextDate);
    }
  };

  const resolveOverrideRsvpResponseTs = (player: Player): number => {
    const cleanId = sanitizeFirestoreId(player.id, 'p');
    const resp = activeRsvpResponses.find((r) => r.playerId === player.id || r.playerId === cleanId);
    const respTs = resp ? getEffectiveRsvpResponseTs(resp) : 0;
    const prevRespTs =
      typeof player.rsvpResponseTs === 'number' && Number.isFinite(player.rsvpResponseTs) && player.rsvpResponseTs >= 0
        ? player.rsvpResponseTs
        : 0;
    return Math.max(prevRespTs, respTs);
  };

  const setPlayerStatus = (playerId: string, status: PlayerStatus) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (p.id !== playerId) return p;
        const { availabilityWindow: _w, rsvpNote: _n, ...base } = p;
        return {
          ...base,
          status,
          available: status === 'in',
          ...(status === 'in' && p.availabilityWindow ? { availabilityWindow: p.availabilityWindow } : {}),
          ...(status !== 'pending' && p.rsvpNote ? { rsvpNote: p.rsvpNote } : {}),
          rsvpUpdatedAtMs: nowMs,
          rsvpResponseTs: resolveOverrideRsvpResponseTs(p)
        };
      }),
      courts: status !== 'in'
        ? t.courts.map((c) => ({ ...c, slots: c.slots.map((sid) => (sid === playerId ? '' : sid)) }))
        : t.courts
    }));
  };

  const clearPlayerAvailabilityWindow = (playerId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (p.id !== playerId) return p;
        const { availabilityWindow: _w, ...base } = p;
        return { ...base, rsvpUpdatedAtMs: nowMs, rsvpResponseTs: resolveOverrideRsvpResponseTs(p) };
      })
    }));
    showToast('Cleared hour restriction — available both hours');
  };

  const clearPlayerRsvpNote = (playerId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (p.id !== playerId) return p;
        const { rsvpNote: _n, ...base } = p;
        return { ...base, rsvpUpdatedAtMs: nowMs, rsvpResponseTs: resolveOverrideRsvpResponseTs(p) };
      })
    }));
    showToast('Cleared parent note');
  };

  const markAllStatus = (status: PlayerStatus) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const nowMs = Date.now();
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        const { availabilityWindow: _w, rsvpNote: _n, ...base } = p;
        return {
          ...base,
          status,
          available: status === 'in',
          ...(status === 'in' && p.availabilityWindow ? { availabilityWindow: p.availabilityWindow } : {}),
          ...(status !== 'pending' && p.rsvpNote ? { rsvpNote: p.rsvpNote } : {}),
          rsvpUpdatedAtMs: nowMs,
          rsvpResponseTs: resolveOverrideRsvpResponseTs(p)
        };
      }),
      courts: status !== 'in' ? t.courts.map((c) => ({ ...c, slots: c.slots.map(() => '') })) : t.courts
    }));
  };

  const assignPlayerToSlot = (courtId: string, slotIdx: number, playerId: string) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    updateActiveTeam((t) => {
      const targetCourt = t.courts.find((c) => c.id === courtId);
      if (!targetCourt) return t;
      return {
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (playerId && c.timeSlot === targetCourt.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === playerId ? '' : sid));
          }
          if (c.id === courtId) {
            nextSlots[slotIdx] = playerId || '';
            if (playerId && c.isDefaulted) {
              const { isDefaulted: _cleared, ...rest } = c;
              return { ...rest, slots: nextSlots };
            }
          }
          return { ...c, slots: nextSlots };
        })
      };
    });
    setActiveSlotPicker(null);
  };

  const handleSwapTap = (courtId: string, slotIdx: number) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    if (!swapSource) {
      setSwapSource({ courtId, slotIdx });
      return;
    }
    if (swapSource.courtId === courtId && swapSource.slotIdx === slotIdx) {
      setSwapSource(null);
      return;
    }
    updateActiveTeam((t) => {
      const cA = t.courts.find((c) => c.id === swapSource.courtId);
      const cB = t.courts.find((c) => c.id === courtId);
      if (!cA || !cB) return t;
      const valA = cA.slots[swapSource.slotIdx];
      const valB = cB.slots[slotIdx];
      const crossWave = cA.timeSlot !== cB.timeSlot;
      return {
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (crossWave && valA && c.timeSlot === cB.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valA ? '' : sid));
          }
          if (crossWave && valB && c.timeSlot === cA.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valB ? '' : sid));
          }
          if (c.id === cA.id) nextSlots[swapSource.slotIdx] = valB;
          if (c.id === cB.id) nextSlots[slotIdx] = valA;
          return { ...c, slots: nextSlots };
        })
      };
    });
    setSwapSource(null);
    showToast('Players swapped');
  };

  const handleLineupDrop = (
    source: { kind: 'slot'; courtId: string; slotIdx: number } | { kind: 'sub'; playerId: string },
    target: { kind: 'slot'; courtId: string; slotIdx: number } | { kind: 'subs' }
  ) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');

    if (source.kind === 'sub' && target.kind === 'subs') return;

    if (source.kind === 'slot' && target.kind === 'subs') {
      const srcCourt = activeTeam.courts.find((c) => c.id === source.courtId);
      const pid = srcCourt?.slots[source.slotIdx] || '';
      if (!srcCourt || !pid) return;
      const pName = activeTeam.players.find((p) => p.id === pid)?.name || 'Player';
      updateActiveTeam((t) => ({
        ...t,
        courts: t.courts.map((c) => {
          if (c.id !== source.courtId) return c;
          const nextSlots = [...c.slots];
          nextSlots[source.slotIdx] = '';
          return { ...c, slots: nextSlots };
        })
      }));
      setSwapSource(null);
      showToast(`Moved ${pName} to Subs`);
      return;
    }

    if (source.kind === 'sub' && target.kind === 'slot') {
      const targetCourt = activeTeam.courts.find((c) => c.id === target.courtId);
      if (!targetCourt) return;
      const subPlayer = activeTeam.players.find((p) => p.id === source.playerId);
      if (!subPlayer) return;
      const prevPid = targetCourt.slots[target.slotIdx];
      if (prevPid === source.playerId) return;
      const prevName = prevPid ? activeTeam.players.find((p) => p.id === prevPid)?.name : '';
      updateActiveTeam((t) => ({
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (c.timeSlot === targetCourt.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === source.playerId ? '' : sid));
          }
          if (c.id === target.courtId) {
            nextSlots[target.slotIdx] = source.playerId;
          }
          return { ...c, slots: nextSlots };
        })
      }));
      setSwapSource(null);
      showToast(
        prevName
          ? `Swapped ${subPlayer.name} in for ${prevName}`
          : `Assigned ${subPlayer.name} to ${targetCourt.label}`
      );
      return;
    }

    if (source.kind === 'slot' && target.kind === 'slot') {
      if (source.courtId === target.courtId && source.slotIdx === target.slotIdx) return;
      const cA = activeTeam.courts.find((c) => c.id === source.courtId);
      const cB = activeTeam.courts.find((c) => c.id === target.courtId);
      if (!cA || !cB) return;
      const valA = cA.slots[source.slotIdx];
      const valB = cB.slots[target.slotIdx];
      if (!valA && !valB) return;
      const crossWave = cA.timeSlot !== cB.timeSlot;
      const nameA = valA ? activeTeam.players.find((p) => p.id === valA)?.name || 'Player' : '';
      const nameB = valB ? activeTeam.players.find((p) => p.id === valB)?.name || 'Player' : '';

      updateActiveTeam((t) => ({
        ...t,
        courts: t.courts.map((c) => {
          let nextSlots = [...c.slots];
          if (crossWave && valA && c.timeSlot === cB.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valA ? '' : sid));
          }
          if (crossWave && valB && c.timeSlot === cA.timeSlot) {
            nextSlots = nextSlots.map((sid) => (sid === valB ? '' : sid));
          }
          if (c.id === cA.id) nextSlots[source.slotIdx] = valB;
          if (c.id === cB.id) nextSlots[target.slotIdx] = valA;
          return { ...c, slots: nextSlots };
        })
      }));
      setSwapSource(null);
      if (nameA && nameB) {
        showToast(`Swapped ${nameA} & ${nameB}`);
      } else if (nameA) {
        showToast(`Moved ${nameA} to ${cB.label}`);
      } else if (nameB) {
        showToast(`Moved ${nameB} to ${cA.label}`);
      }
    }
  };

  const smartAutoFillLineup = (practiceOptions?: {
    poolStyle?: 'by-squad' | 'mix-all';
    defaultFormat?: 'Doubles' | 'Singles';
    targetGroupCount?: number | null;
    preferredGroupSize?: number;
    maxCourts?: number;
    rebuildFromScratch?: boolean;
  }) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    const inCountNow = activeTeam.players.filter((p) => p.status === 'in').length;
    if (inCountNow === 0) {
      showToast('Mark players IN on Check-In first');
      return;
    }

    const isPractice = isTeamInPracticeMode(activeTeam);
    if (isPractice) {
      if (inCountNow < 2) {
        showToast('Mark at least 2 players IN on Check-In to build groups');
        return;
      }
      const shuffleWithinPools =
        !practiceOptions?.rebuildFromScratch && hasPracticePoolStructure(activeTeam);
      const playersOverride = practiceOptions?.rebuildFromScratch
        ? activeTeam.players.map((p) => {
            if (!p.practicePool) return p;
            const { practicePool: _old, ...rest } = p;
            void _old;
            return rest;
          })
        : undefined;
      const built = buildPracticePoolCourts(activeTeam, {
        playersOverride,
        poolStyle: practiceOptions?.poolStyle,
        defaultFormat: practiceOptions?.defaultFormat,
        targetGroupCount: practiceOptions?.targetGroupCount,
        preferredGroupSize: practiceOptions?.preferredGroupSize,
        maxCourts: practiceOptions?.maxCourts,
        shuffleWithinPools,
        ignoreExistingCourtFormats: Boolean(practiceOptions?.rebuildFromScratch)
      });
      updateActiveTeam((t) => ({
        ...t,
        matchInfo: hasLegacyJttPracticeTimes(t.matchInfo)
          ? { ...t.matchInfo, ...DEFAULT_PRACTICE_TIMES }
          : t.matchInfo,
        players: built.players,
        courts: built.courts
      }));
      const builtRounds = Math.max(1, new Set(built.courts.map((c) => c.timeSlot)).size);
      const roundWord = builtRounds === 1 ? 'round' : 'rounds';
      const groupWord = built.poolNames.length === 1 ? 'group' : 'groups';
      showToast(
        shuffleWithinPools
          ? `Shuffled ${builtRounds} ${roundWord} across ${built.poolNames.length} ${groupWord} (${built.courts.length} matches)`
          : `Built ${builtRounds} ${roundWord} across ${built.poolNames.length} ${groupWord} (${built.courts.length} matches)`
      );
      return;
    }

    const result = buildAutoFilledCourts(activeTeam, { shufflePairings: false });
    updateActiveTeam((t) => ({
      ...t,
      courts: result.courts
    }));

    const subsLeft = Math.max(0, result.inCount - result.distinctPlayersScheduled);

    if (result.autoSplitHours) {
      showToast('Auto-split 1D + 1S per hour for 3 players — different Doubles & Singles each hour');
    } else if (result.filledSlots < result.totalSlots && result.inCount === 3) {
      showToast('All 3 IN players scheduled — move 1 Doubles to 2nd Hr for Split Hr');
    } else if (subsLeft === 0) {
      showToast(
        `Scheduled all ${result.distinctPlayersScheduled} IN players — balanced by Singles & Doubles history`
      );
    } else {
      showToast(
        `Auto-filled ${result.distinctPlayersScheduled} players (${subsLeft} ${
          subsLeft === 1 ? 'sub' : 'subs'
        }) — balanced by play & format history`
      );
    }
  };

  const addCourt = (type: CourtType = 'Doubles') => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    if (activeTeam.courts.length >= MAX_TEAM_COURTS) {
      return showToast(`Maximum ${MAX_TEAM_COURTS} matches reached`);
    }
    const isPractice = isTeamInPracticeMode(activeTeam);
    updateActiveTeam((t) => ({
      ...t,
      courts: [
        ...t.courts,
        createCourt(type, t.courts.filter((c) => c.type === type).length + 1, isPractice)
      ]
    }));
  };

  const configureCourts = (
    config: CourtSetupConfig,
    options?: { autoFillAfter?: boolean }
  ) => {
    if (activeTeam.matchInfo.lineupLocked) {
      return showToast('Lineup is locked — tap Edit to change matches');
    }
    const isPractice = isTeamInPracticeMode(activeTeam);
    const nextCourts = buildConfiguredCourts(activeTeam.courts, config, isPractice);
    setSwapSource(null);
    setOpenCourtMenuId(null);
    setActiveSlotPicker(null);

    if (options?.autoFillAfter) {
      const inCountNow = activeTeam.players.filter((p) => p.status === 'in').length;
      if (inCountNow === 0) {
        updateActiveTeam((t) => ({ ...t, courts: nextCourts }));
        showToast(
          `Set ${nextCourts.length} ${nextCourts.length === 1 ? 'match' : 'matches'} — mark players IN to auto-fill`
        );
        return;
      }
      const result = buildAutoFilledCourts(
        { ...activeTeam, courts: nextCourts },
        { shufflePairings: isPractice }
      );
      updateActiveTeam((t) => ({ ...t, courts: result.courts }));
      const countLabel = `${result.courts.length} ${result.courts.length === 1 ? 'match' : 'matches'}`;
      if (isPractice) {
        showToast(`Set ${countLabel} & mixed ${result.distinctPlayersScheduled} players`);
      } else {
        showToast(`Set ${countLabel} & filled ${result.distinctPlayersScheduled} players`);
      }
      return;
    }

    updateActiveTeam((t) => ({ ...t, courts: nextCourts }));
    showToast(
      `Updated to ${nextCourts.length} ${nextCourts.length === 1 ? 'match' : 'matches'}`
    );
  };

  const applyPracticePools = (
    updatedPlayers: Team['players'],
    poolFormats: Record<string, 'Doubles' | 'Singles'>,
    maxCourts?: number
  ) => {
    if (activeTeam.matchInfo.lineupLocked) {
      return showToast('Lineup is locked — tap Edit to update groups');
    }
    const built = buildPracticePoolCourts(activeTeam, {
      playersOverride: updatedPlayers,
      poolFormats,
      maxCourts,
      shuffleWithinPools: false
    });
    setSwapSource(null);
    setOpenCourtMenuId(null);
    setActiveSlotPicker(null);
    updateActiveTeam((t) => ({
      ...t,
      matchInfo: hasLegacyJttPracticeTimes(t.matchInfo)
        ? { ...t.matchInfo, ...DEFAULT_PRACTICE_TIMES }
        : t.matchInfo,
      players: built.players,
      courts: built.courts
    }));
    const builtRounds = new Set(built.courts.map((c) => c.timeSlot)).size;
    showToast(
      `Built ${builtRounds} ${builtRounds === 1 ? 'round' : 'rounds'} across ${built.poolNames.length} ${built.poolNames.length === 1 ? 'group' : 'groups'}`
    );
  };

  const clearPracticeLineup = () => {
    if (!isTeamInPracticeMode(activeTeam)) return;
    if (activeTeam.matchInfo.lineupLocked) {
      return showToast('Lineup is locked — tap Edit to reset');
    }
    setSwapSource(null);
    setOpenCourtMenuId(null);
    setActiveSlotPicker(null);
    updateActiveTeam((t) => ({
      ...t,
      players: t.players.map((p) => {
        if (!p.practicePool) return p;
        const { practicePool: _old, ...rest } = p;
        void _old;
        return rest;
      }),
      courts: []
    }));
    showToast('Cleared order of play — ready to configure groups');
  };

  const moveCourtTimeSlot = (courtId: string, targetSlot: TimeSlot) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    const targetCourt = activeTeam.courts.find((c) => c.id === courtId);
    if (!targetCourt) return;
    if (targetCourt.timeSlot === targetSlot) {
      setOpenCourtMenuId(null);
      return;
    }

    const busyInTarget = new Set<string>();
    activeTeam.courts.forEach((c) => {
      if (c.id !== courtId && c.timeSlot === targetSlot) {
        c.slots.forEach((pid) => {
          if (pid) busyInTarget.add(pid);
        });
      }
    });

    const clearedNames: string[] = [];
    const nextSlots = targetCourt.slots.map((pid) => {
      if (pid && busyInTarget.has(pid)) {
        const player = activeTeam.players.find((p) => p.id === pid);
        clearedNames.push(player?.name || 'a player');
        return '';
      }
      return pid;
    });

    updateActiveTeam((t) => ({
      ...t,
      courts: t.courts.map((c) =>
        c.id === courtId ? { ...c, timeSlot: targetSlot, slots: nextSlots } : c
      )
    }));
    setOpenCourtMenuId(null);
    setSwapSource(null);
    const targetTime = (
      targetSlot === '1st Hr' ? activeTeam.matchInfo.doublesTime : activeTeam.matchInfo.singlesTime
    ).trim();
    const hourLabel = targetTime || (targetSlot === '1st Hr' ? '1st Hour' : '2nd Hour');
    if (clearedNames.length > 0) {
      showToast(`Moved ${targetCourt.label} to ${hourLabel} (cleared ${clearedNames.join(', ')} — already playing)`);
    } else {
      showToast(`Moved ${targetCourt.label} to ${hourLabel}`);
    }
  };

  const toggleCourtDefault = (courtId: string) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    const targetCourt = activeTeam.courts.find((c) => c.id === courtId);
    if (!targetCourt) return;
    const nextDefaulted = !targetCourt.isDefaulted;

    updateActiveTeam((t) => ({
      ...t,
      courts: t.courts.map((c) => {
        if (c.id !== courtId) return c;
        if (nextDefaulted) {
          return { ...c, isDefaulted: true, slots: c.slots.map(() => '') };
        }
        const { isDefaulted: _removed, ...rest } = c;
        return rest;
      })
    }));

    setOpenCourtMenuId(null);
    if (nextDefaulted) {
      if (swapSource?.courtId === courtId) setSwapSource(null);
      if (activeSlotPicker?.courtId === courtId) setActiveSlotPicker(null);
      showToast(`Marked ${targetCourt.label} as Defaulted`);
    } else {
      showToast(`Restored ${targetCourt.label}`);
    }
  };

  const removeCourt = (courtId: string) => {
    if (activeTeam.matchInfo.lineupLocked) return showToast('Lineup is locked — tap Unlock to edit');
    if (activeTeam.courts.length <= 1) return showToast('Keep at least one court');
    const teamId = activeTeam.id;
    const removedIdx = activeTeam.courts.findIndex((c) => c.id === courtId);
    const removedCourt = removedIdx >= 0 ? activeTeam.courts[removedIdx] : null;
    updateActiveTeam((t) => ({ ...t, courts: t.courts.filter((c) => c.id !== courtId) }));
    setOpenCourtMenuId(null);
    if (removedCourt) {
      showToast(`Removed ${removedCourt.label}`, {
        label: 'Undo',
        onClick: () => {
          setAppState((prev) => {
            const restoreCourtOnTeam = (t: Team): Team => {
              if (t.id !== teamId || t.courts.some((c) => c.id === removedCourt.id)) return t;
              const nextCourts = [...t.courts];
              nextCourts.splice(Math.min(removedIdx, nextCourts.length), 0, removedCourt);
              return { ...t, courts: nextCourts };
            };
            if (teamId === CLUB_PRACTICE_TEAM_ID && prev.practiceSession) {
              return { ...prev, practiceSession: restoreCourtOnTeam(prev.practiceSession) };
            }
            return { ...prev, teams: prev.teams.map(restoreCourtOnTeam) };
          });
          showToast(`Restored ${removedCourt.label}`);
        }
      });
    }
  };

  const handleQuickScoreInput = (courtId: string, side: 'our' | 'opp', value: string, flatIdx: number) => {
    const clean = String(value || '').replace(/[^0-9]/g, '').slice(0, 2);
    updateCourtById(courtId, (c) => ({ ...c, [side === 'our' ? 'ourScore' : 'oppScore']: clean }));
    if (clean.length >= 1 && quickScoreRefs.current[flatIdx + 1]) {
      quickScoreRefs.current[flatIdx + 1]?.focus();
      quickScoreRefs.current[flatIdx + 1]?.select?.();
    }
  };

  const clearPracticeScores = () => {
    updateActiveTeam((t) => ({
      ...t,
      courts: t.courts.map((c) => ({
        ...c,
        ourScore: '',
        oppScore: '',
        ourTb: '',
        oppTb: '',
        showTb: false
      }))
    }));
    showToast('Cleared matchplay scores');
  };

  const logActiveTeamFromScorecard = () => {
    if (isTeamInPracticeMode(activeTeam)) {
      showToast("Matchplay — session scores aren't logged to JTT history");
      return;
    }
    const existingLog = loggedMatchByTeamId[activeTeam.id];
    if (existingLog || sessionLoggedTeamIds.has(activeTeam.id)) {
      showToast(
        existingLog
          ? `Already ${formatLoggedAttribution(existingLog, currentLogger?.uid).replace(/^L/, 'l')}`
          : 'Already logged to History'
      );
      return;
    }
    const record = buildMatchHistoryEntry(activeTeam, currentLogger);
    updateActiveTeam((t) => ({ ...t, history: [record, ...t.history] }));
    setSessionLoggedTeamIds((prev) => new Set(prev).add(activeTeam.id));
    showToast(`Logged ${activeTeam.name} to History`);
  };

  const confirmLogSelectedTeams = () => {
    const targetIds = appState.teams
      .filter((t) => selectedLogTeamIds.has(t.id) && !isTeamInPracticeMode(t))
      .map((t) => t.id);
    if (targetIds.length === 0) return;
    const idSet = new Set(targetIds);
    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (!idSet.has(t.id)) return t;
        return { ...t, history: [buildMatchHistoryEntry(t, currentLogger), ...t.history] };
      })
    }));
    setSessionLoggedTeamIds((prev) => {
      const next = new Set(prev);
      targetIds.forEach((id) => next.add(id));
      return next;
    });
    setIsLogTeamPickerOpen(false);
    showToast(`Logged ${targetIds.length} match${targetIds.length === 1 ? '' : 'es'}`);
  };

  const restoreLoggedMatchSnapshot = (snapshot: DeletedMatchSnapshot) => {
    setAppState((prev) => ({
      ...prev,
      teams: prev.teams.map((t) => {
        if (t.id !== snapshot.teamId) return t;
        const nextDeleted = (t.deletedHistory || []).filter((d) => d.id !== snapshot.match.id);
        if (t.history.some((m) => m.id === snapshot.match.id)) {
          return { ...t, deletedHistory: nextDeleted };
        }
        const nextHistory = [...t.history];
        nextHistory.splice(Math.min(snapshot.index, nextHistory.length), 0, snapshot.match);
        return { ...t, history: nextHistory, deletedHistory: nextDeleted };
      })
    }));
    setLastDeletedMatch((curr) => (curr?.match.id === snapshot.match.id ? null : curr));
    showToast('Match restored');
  };

  const deleteLoggedMatch = (matchId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const teamId = activeTeam.id;
    const removedIdx = activeTeam.history.findIndex((m) => m.id === matchId);
    const removedMatch = removedIdx >= 0 ? activeTeam.history[removedIdx] : null;
    updateActiveTeam((t) => {
      const nextHistory = t.history.filter((m) => m.id !== matchId);
      const nextDeleted = removedMatch
        ? pruneDeletedHistory([
            { ...removedMatch, deletedAt: new Date().toISOString() },
            ...(t.deletedHistory || []).filter((d) => d.id !== removedMatch.id)
          ])
        : t.deletedHistory || [];
      return { ...t, history: nextHistory, deletedHistory: nextDeleted };
    });
    if (removedMatch && loggedMatchByTeamId[teamId]?.id === removedMatch.id) {
      setSessionLoggedTeamIds((prev) => {
        if (!prev.has(teamId)) return prev;
        const next = new Set(prev);
        next.delete(teamId);
        return next;
      });
    }
    if (removedMatch) {
      const snapshot = { teamId, index: removedIdx, match: removedMatch };
      setLastDeletedMatch(snapshot);
      showToast('Moved to Recently Deleted', {
        label: 'Undo',
        onClick: () => restoreLoggedMatchSnapshot(snapshot)
      });
    } else {
      showToast('Match removed');
    }
  };

  const restoreDeletedMatch = (matchId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const trashed = (activeTeam.deletedHistory || []).find((m) => m.id === matchId);
    if (!trashed) return;
    const { deletedAt: _unusedDeletedAt, ...restoredEntry } = trashed;
    void _unusedDeletedAt;
    updateActiveTeam((t) => ({
      ...t,
      history: t.history.some((m) => m.id === restoredEntry.id)
        ? t.history
        : [restoredEntry, ...t.history],
      deletedHistory: (t.deletedHistory || []).filter((d) => d.id !== matchId)
    }));
    setLastDeletedMatch((curr) => (curr?.match.id === matchId ? null : curr));
    showToast(`Restored vs ${restoredEntry.opponent || 'Opponent'}`);
  };

  const permanentlyDeleteMatch = (matchId: string) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    updateActiveTeam((t) => ({
      ...t,
      deletedHistory: (t.deletedHistory || []).filter((d) => d.id !== matchId)
    }));
    setLastDeletedMatch((curr) => (curr?.match.id === matchId ? null : curr));
    showToast('Permanently deleted match');
  };

  const emptyDeletedMatches = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const teamId = activeTeam.id;
    updateActiveTeam((t) => ({ ...t, deletedHistory: [] }));
    setLastDeletedMatch((curr) => (curr?.teamId === teamId ? null : curr));
    showToast('Cleared Recently Deleted');
  };

  const updateLoggedMatch = (updated: MatchHistoryEntry) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    updateActiveTeam((t) => ({
      ...t,
      history: t.history.map((m) => (m.id === updated.id ? updated : m))
    }));
    showToast('Match updated');
  };

  const addPastMatch = (entry: MatchHistoryEntry, position: 'top' | 'bottom' = 'bottom') => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    const loggerUid = (currentLogger?.uid || '').trim();
    const loggerName = (currentLogger?.name || '').trim();
    const stampedEntry: MatchHistoryEntry = {
      ...entry,
      loggedAtMs:
        typeof entry.loggedAtMs === 'number' && Number.isFinite(entry.loggedAtMs) && entry.loggedAtMs > 0
          ? Math.round(entry.loggedAtMs)
          : Date.now(),
      ...(!entry.loggedByUid && loggerUid ? { loggedByUid: loggerUid } : {}),
      ...(!entry.loggedByName && loggerName ? { loggedByName: loggerName } : {})
    };
    updateActiveTeam((t) => ({
      ...t,
      history: position === 'top' ? [stampedEntry, ...t.history] : [...t.history, stampedEntry]
    }));
    showToast(`Added match vs ${stampedEntry.opponent || 'Opponent'}`);
  };

  return {
    addScheduledMatches,
    updateScheduledMatch,
    removeScheduledMatch,
    loadScheduledMatch,
    isActiveDetailsLocked,
    isActiveLineupLocked,
    toggleDetailsLock,
    toggleLineupLock,
    lockDetailsNow,
    lockForMessaging,
    updateMatchInfo,
    updateMatchDate,
    setPlayerStatus,
    clearPlayerAvailabilityWindow,
    clearPlayerRsvpNote,
    markAllStatus,
    assignPlayerToSlot,
    handleSwapTap,
    handleLineupDrop,
    smartAutoFillLineup,
    addCourt,
    configureCourts,
    applyPracticePools,
    clearPracticeLineup,
    moveCourtTimeSlot,
    toggleCourtDefault,
    removeCourt,
    handleQuickScoreInput,
    clearPracticeScores,
    logActiveTeamFromScorecard,
    confirmLogSelectedTeams,
    restoreLoggedMatchSnapshot,
    deleteLoggedMatch,
    restoreDeletedMatch,
    permanentlyDeleteMatch,
    emptyDeletedMatches,
    updateLoggedMatch,
    addPastMatch
  };
}
