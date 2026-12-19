import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
  AppState,
  CheckInSubTab,
  GuestRsvpResponse,
  RsvpPoll,
  RsvpResponse,
  SettingsTab,
  StepId,
  Team
} from '../types';
import {
  readRsvpActivity,
  sendLocalPushNotification,
  writeRsvpActivity,
  type NotificationPrefs,
  type RsvpActivityItem
} from '../utils/notifications';
import { upsertPlayersIntoClubRoster } from '../utils/practiceWorkspace';
import {
  buildRsvpPollPlayers,
  computeRsvpPollMetaSignatureFromPoll,
  computeRsvpPollMetaSignatureFromTeam,
  computeRsvpPollPlayersSignature,
  createRsvpPoll,
  reconcileGuestRsvpResponsesIntoTeam,
  reconcileRsvpResponsesIntoTeam,
  setRsvpPollOpenState,
  subscribeToRsvpPollAndResponses,
  syncRsvpPollMetadata
} from '../utils/rsvpSync';
import { CLUB_PRACTICE_TEAM_ID } from '../utils/storage';
import type { ToastAction } from './useCloudSync';

interface UseRsvpPollsParams {
  cloudUser: User | null;
  effectiveWorkspaceOwnerId: string | null;
  isWorkspaceOwner: boolean;
  activeTeam: Team;
  appStateRef: MutableRefObject<AppState>;
  setAppState: Dispatch<SetStateAction<AppState>>;
  updateActiveTeam: (updater: (t: Team) => Team) => void;
  notificationPrefsRef: MutableRefObject<NotificationPrefs>;
  ensureWorkspaceExistsInCloud: () => Promise<void>;
  requestImmediateCloudPush: () => void;
  reportCloudError: (error: unknown) => void;
  showToast: (msg: string, action?: ToastAction) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  setCheckInSubTab: Dispatch<SetStateAction<CheckInSubTab>>;
  setCurrentStep: Dispatch<SetStateAction<StepId>>;
}

export function useRsvpPolls({
  cloudUser,
  effectiveWorkspaceOwnerId,
  isWorkspaceOwner,
  activeTeam,
  appStateRef,
  setAppState,
  updateActiveTeam,
  notificationPrefsRef,
  ensureWorkspaceExistsInCloud,
  requestImmediateCloudPush,
  reportCloudError,
  showToast,
  openSettingsModal,
  setCheckInSubTab,
  setCurrentStep
}: UseRsvpPollsParams) {
  const [activeRsvpPoll, setActiveRsvpPoll] = useState<RsvpPoll | null>(null);
  const [activeRsvpResponses, setActiveRsvpResponses] = useState<RsvpResponse[]>([]);
  const [activeGuestRsvpResponses, setActiveGuestRsvpResponses] = useState<GuestRsvpResponse[]>([]);
  const [isRsvpBusy, setIsRsvpBusy] = useState(false);
  const [isRsvpPreviewOpen, setIsRsvpPreviewOpen] = useState(false);
  const [rsvpActivity, setRsvpActivity] = useState<RsvpActivityItem[]>(() => readRsvpActivity());

  const rsvpActivityRef = useRef<RsvpActivityItem[]>(rsvpActivity);
  rsvpActivityRef.current = rsvpActivity;
  const processedRsvpEventIdsRef = useRef<Set<string>>(
    new Set(rsvpActivity.map((item) => item.id))
  );
  const lastRsvpMetaSigRef = useRef<string>('');
  const lastRsvpPlayersSigRef = useRef<string>('');
  const rsvpMetaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rsvpRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rsvpMetaSyncInFlightRef = useRef<boolean>(false);
  const pendingMetaSyncRef = useRef<{
    pollId: string;
    team: Team;
    actorUid: string;
    nextMetaSig: string;
    nextPlayersSig: string;
  } | null>(null);
  const activeTeamRef = useRef<Team>(activeTeam);
  activeTeamRef.current = activeTeam;
  const [rsvpSyncRetryTick, setRsvpSyncRetryTick] = useState(0);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const reportCloudErrorRef = useRef(reportCloudError);
  reportCloudErrorRef.current = reportCloudError;
  const requestImmediateCloudPushRef = useRef(requestImmediateCloudPush);
  requestImmediateCloudPushRef.current = requestImmediateCloudPush;
  const isWorkspaceOwnerRef = useRef(isWorkspaceOwner);
  isWorkspaceOwnerRef.current = isWorkspaceOwner;

  useEffect(() => {
    writeRsvpActivity(rsvpActivity);
  }, [rsvpActivity]);

  const activeTeamRsvpPollId = activeTeam.rsvpPollId || '';
  const activeTeamIdForRsvp = activeTeam.id;

  // Live listener for active team's Parent RSVP poll & incoming responses
  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified || !activeTeamRsvpPollId) {
      setActiveRsvpPoll(null);
      setActiveRsvpResponses([]);
      setActiveGuestRsvpResponses([]);
      lastRsvpMetaSigRef.current = '';
      lastRsvpPlayersSigRef.current = '';
      return;
    }

    const emitRsvpEvents = (newEvents: RsvpActivityItem[]) => {
      if (newEvents.length === 0) return;
      const existingIds = new Set([
        ...rsvpActivityRef.current.map((item) => item.id),
        ...Array.from(processedRsvpEventIdsRef.current)
      ]);
      const freshEvents = newEvents.filter((item) => !existingIds.has(item.id));
      if (freshEvents.length === 0) return;

      freshEvents.forEach((item) => processedRsvpEventIdsRef.current.add(item.id));
      setRsvpActivity((prev) => {
        const prevIds = new Set(prev.map((item) => item.id));
        const uniqueFresh = freshEvents.filter((item) => !prevIds.has(item.id));
        if (uniqueFresh.length === 0) return prev;
        return [...uniqueFresh.slice().reverse(), ...prev].slice(0, 25);
      });

      const dropEvent = freshEvents.find((e) => e.kind === 'drop');
      const primaryEvent = dropEvent || freshEvents[freshEvents.length - 1];

      showToastRef.current(
        freshEvents.length > 1 && !dropEvent
          ? `${freshEvents.length} new RSVP updates for ${primaryEvent.teamName}`
          : primaryEvent.title,
        {
          label: primaryEvent.targetStep === 2 ? 'Lineup' : 'View',
          onClick: () => {
            setAppState((prev) => {
              if (primaryEvent.teamId === CLUB_PRACTICE_TEAM_ID) {
                return prev.practiceMode ? prev : { ...prev, practiceMode: true };
              }
              if (prev.teams.some((t) => t.id === primaryEvent.teamId)) {
                return {
                  ...prev,
                  practiceMode: false,
                  activeTeamId: primaryEvent.teamId
                };
              }
              return prev;
            });
            if (primaryEvent.checkInSubTab) setCheckInSubTab(primaryEvent.checkInSubTab);
            setCurrentStep(primaryEvent.targetStep);
          }
        }
      );

      // Send native OS/browser notification if enabled
      const prefs = notificationPrefsRef.current;
      if (prefs.enabled) {
        const eligible = freshEvents.filter((e) =>
          e.kind === 'drop' ? prefs.lineupDrops : prefs.rsvpUpdates
        );
        if (eligible.length === 1) {
          const ev = eligible[0];
          void sendLocalPushNotification({
            title: ev.title,
            body: ev.message,
            tag: `rsvp-${ev.teamId}-${ev.playerId || 'team'}`,
            teamId: ev.teamId,
            step: ev.targetStep,
            checkInSubTab: ev.checkInSubTab
          });
        } else if (eligible.length > 1) {
          const lead = eligible.find((e) => e.kind === 'drop') || eligible[0];
          void sendLocalPushNotification({
            title: lead.kind === 'drop' ? lead.title : `${eligible.length} new RSVP updates`,
            body:
              lead.kind === 'drop'
                ? lead.message
                : `Availability updated for ${eligible.length} players on ${lead.teamName}.`,
            tag: `rsvp-batch-${lead.teamId}`,
            teamId: lead.teamId,
            step: lead.targetStep,
            checkInSubTab: lead.checkInSubTab
          });
        }
      }
    };

    const isPracticePoll = activeTeamIdForRsvp === CLUB_PRACTICE_TEAM_ID;
    const unsub = subscribeToRsvpPollAndResponses(activeTeamRsvpPollId, {
      includeGuests: isPracticePoll,
      onPoll: (poll) => {
        setActiveRsvpPoll(poll);
        if (poll) {
          lastRsvpMetaSigRef.current = computeRsvpPollMetaSignatureFromPoll(poll);
          lastRsvpPlayersSigRef.current = computeRsvpPollPlayersSignature(poll.players);
        }
      },
      onResponses: (responses, meta) => {
        setActiveRsvpResponses(responses);
        if (responses.length === 0) return;

        // Compute activity events cleanly outside the React state updater (avoids StrictMode duplicates)
        const currentTeam = isPracticePoll
          ? appStateRef.current.practiceSession &&
            appStateRef.current.practiceSession.rsvpPollId === activeTeamRsvpPollId
            ? appStateRef.current.practiceSession
            : undefined
          : appStateRef.current.teams.find(
              (t) => t.id === activeTeamIdForRsvp && t.rsvpPollId === activeTeamRsvpPollId
            );
        const previewReconcile = currentTeam
          ? reconcileRsvpResponsesIntoTeam(currentTeam, responses, meta.liveChangedPlayerIds)
          : null;

        if (previewReconcile?.changed && isWorkspaceOwnerRef.current) {
          requestImmediateCloudPushRef.current();
        }

        setAppState((prev) => {
          if (isPracticePoll) {
            if (!prev.practiceSession || prev.practiceSession.rsvpPollId !== activeTeamRsvpPollId) {
              return prev;
            }
            const res = reconcileRsvpResponsesIntoTeam(
              prev.practiceSession,
              responses,
              meta.liveChangedPlayerIds
            );
            return res.changed ? { ...prev, practiceSession: res.team } : prev;
          }

          let anyChanged = false;
          const nextTeams = prev.teams.map((t) => {
            if (t.id !== activeTeamIdForRsvp || t.rsvpPollId !== activeTeamRsvpPollId) return t;
            const res = reconcileRsvpResponsesIntoTeam(t, responses, meta.liveChangedPlayerIds);
            if (!res.changed) return t;
            anyChanged = true;
            return res.team;
          });
          return anyChanged ? { ...prev, teams: nextTeams } : prev;
        });

        emitRsvpEvents(previewReconcile?.events || []);
      },
      onGuestResponses: isPracticePoll
        ? (guestResponses, meta) => {
            setActiveGuestRsvpResponses(guestResponses);
            if (guestResponses.length === 0) return;

            const currentPractice =
              appStateRef.current.practiceSession &&
              appStateRef.current.practiceSession.rsvpPollId === activeTeamRsvpPollId
                ? appStateRef.current.practiceSession
                : undefined;
            const previewReconcile = currentPractice
              ? reconcileGuestRsvpResponsesIntoTeam(
                  currentPractice,
                  guestResponses,
                  meta.liveChangedPlayerIds
                )
              : null;

            if (previewReconcile?.changed && isWorkspaceOwnerRef.current) {
              requestImmediateCloudPushRef.current();
            }

            setAppState((prev) => {
              if (
                !prev.practiceSession ||
                prev.practiceSession.rsvpPollId !== activeTeamRsvpPollId
              ) {
                return prev;
              }
              const res = reconcileGuestRsvpResponsesIntoTeam(
                prev.practiceSession,
                guestResponses,
                meta.liveChangedPlayerIds
              );
              if (!res.changed) return prev;
              const nextClubRoster =
                res.mergedPlayers.length > 0
                  ? upsertPlayersIntoClubRoster(prev.clubRoster, res.mergedPlayers)
                  : prev.clubRoster;
              return {
                ...prev,
                practiceSession: res.team,
                clubRoster: nextClubRoster
              };
            });

            emitRsvpEvents(previewReconcile?.events || []);
          }
        : undefined,
      onError: (err) => {
        reportCloudErrorRef.current(err);
      }
    });

    return () => {
      unsub();
    };
  }, [
    cloudUser,
    activeTeamRsvpPollId,
    activeTeamIdForRsvp,
    appStateRef,
    notificationPrefsRef,
    setAppState,
    setCheckInSubTab,
    setCurrentStep
  ]);

  // Reconcile if a stale cloud team snapshot ever arrives behind the latest live RSVP responses
  useEffect(() => {
    if (
      !cloudUser ||
      !cloudUser.emailVerified ||
      !activeTeamRsvpPollId ||
      (activeRsvpResponses.length === 0 && activeGuestRsvpResponses.length === 0)
    ) {
      return;
    }
    const isPracticePoll = activeTeamIdForRsvp === CLUB_PRACTICE_TEAM_ID;
    const rosterCheck =
      activeRsvpResponses.length > 0
        ? reconcileRsvpResponsesIntoTeam(activeTeam, activeRsvpResponses)
        : { team: activeTeam, changed: false, events: [] };
    const guestCheck =
      isPracticePoll && activeGuestRsvpResponses.length > 0
        ? reconcileGuestRsvpResponsesIntoTeam(rosterCheck.team, activeGuestRsvpResponses)
        : { team: rosterCheck.team, changed: false, mergedPlayers: [], events: [] };

    if (!rosterCheck.changed && !guestCheck.changed) return;

    if (isWorkspaceOwnerRef.current) {
      requestImmediateCloudPushRef.current();
    }
    setAppState((prev) => {
      if (isPracticePoll) {
        if (!prev.practiceSession || prev.practiceSession.rsvpPollId !== activeTeamRsvpPollId) {
          return prev;
        }
        const rRes =
          activeRsvpResponses.length > 0
            ? reconcileRsvpResponsesIntoTeam(prev.practiceSession, activeRsvpResponses)
            : { team: prev.practiceSession, changed: false, events: [] };
        const gRes =
          activeGuestRsvpResponses.length > 0
            ? reconcileGuestRsvpResponsesIntoTeam(rRes.team, activeGuestRsvpResponses)
            : { team: rRes.team, changed: false, mergedPlayers: [], events: [] };
        if (!rRes.changed && !gRes.changed) return prev;
        const nextClubRoster =
          gRes.mergedPlayers.length > 0
            ? upsertPlayersIntoClubRoster(prev.clubRoster, gRes.mergedPlayers)
            : prev.clubRoster;
        return {
          ...prev,
          practiceSession: gRes.team,
          clubRoster: nextClubRoster
        };
      }
      let anyChanged = false;
      const nextTeams = prev.teams.map((t) => {
        if (t.id !== activeTeamIdForRsvp || t.rsvpPollId !== activeTeamRsvpPollId) return t;
        const res = reconcileRsvpResponsesIntoTeam(t, activeRsvpResponses);
        if (!res.changed) return t;
        anyChanged = true;
        return res.team;
      });
      return anyChanged ? { ...prev, teams: nextTeams } : prev;
    });
  }, [
    cloudUser,
    activeTeam,
    activeTeamIdForRsvp,
    activeTeamRsvpPollId,
    activeRsvpResponses,
    activeGuestRsvpResponses,
    setAppState
  ]);

  // Keep live RSVP poll match details & roster in sync when Head Coach edits them.
  // Roster changes (adding/removing/renaming players) sync immediately so newly added
  // players' RSVP links work right away; text detail edits debounce briefly to avoid
  // writing on every keystroke and flush on team switch or pagehide.
  const activeRsvpMetaSig = activeTeamRsvpPollId
    ? computeRsvpPollMetaSignatureFromTeam(activeTeamRsvpPollId, activeTeam)
    : '';
  const activeRsvpPlayersSig = activeTeamRsvpPollId
    ? computeRsvpPollPlayersSignature(buildRsvpPollPlayers(activeTeam).players)
    : '';
  const activeRsvpPollId = activeRsvpPoll?.id || '';
  const cloudUserUid = cloudUser?.uid || '';
  const isCloudVerified = Boolean(cloudUser?.emailVerified);

  const flushPendingRsvpMetaSync = () => {
    if (rsvpMetaSyncInFlightRef.current) return;
    const pending = pendingMetaSyncRef.current;
    if (!pending) return;
    pendingMetaSyncRef.current = null;
    if (rsvpMetaTimerRef.current) {
      clearTimeout(rsvpMetaTimerRef.current);
      rsvpMetaTimerRef.current = null;
    }
    if (rsvpRetryTimerRef.current) {
      clearTimeout(rsvpRetryTimerRef.current);
      rsvpRetryTimerRef.current = null;
    }
    rsvpMetaSyncInFlightRef.current = true;
    void syncRsvpPollMetadata(pending.pollId, pending.team, pending.actorUid)
      .then(() => {
        if (activeTeamRef.current.rsvpPollId === pending.pollId) {
          lastRsvpMetaSigRef.current = pending.nextMetaSig;
          lastRsvpPlayersSigRef.current = pending.nextPlayersSig;
        }
      })
      .catch(() => {
        // Schedule automatic retry so transient network drops never leave newly added players unsynced
        if (activeTeamRef.current.rsvpPollId === pending.pollId && !rsvpRetryTimerRef.current) {
          rsvpRetryTimerRef.current = setTimeout(() => {
            rsvpRetryTimerRef.current = null;
            setRsvpSyncRetryTick((n) => n + 1);
          }, 4000);
        }
      })
      .finally(() => {
        rsvpMetaSyncInFlightRef.current = false;
        if (pendingMetaSyncRef.current && !rsvpMetaTimerRef.current) {
          flushPendingRsvpMetaSyncRef.current();
        }
      });
  };

  const flushPendingRsvpMetaSyncRef = useRef(flushPendingRsvpMetaSync);
  flushPendingRsvpMetaSyncRef.current = flushPendingRsvpMetaSync;

  useEffect(() => {
    const handleOnline = () => {
      setRsvpSyncRetryTick((n) => n + 1);
    };
    const handlePageHide = () => {
      flushPendingRsvpMetaSyncRef.current();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      if (rsvpRetryTimerRef.current) {
        clearTimeout(rsvpRetryTimerRef.current);
        rsvpRetryTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (
      !cloudUserUid ||
      !isCloudVerified ||
      !activeTeamRsvpPollId ||
      activeRsvpPollId !== activeTeamRsvpPollId ||
      !isWorkspaceOwner
    ) {
      // If we switched away from a team that had a pending poll sync, flush it before clearing
      if (pendingMetaSyncRef.current && pendingMetaSyncRef.current.pollId !== activeTeamRsvpPollId) {
        flushPendingRsvpMetaSyncRef.current();
      }
      return;
    }
    if (!activeRsvpMetaSig || activeRsvpMetaSig === lastRsvpMetaSigRef.current) {
      pendingMetaSyncRef.current = null;
      return;
    }

    const rosterChanged = activeRsvpPlayersSig !== lastRsvpPlayersSigRef.current;
    pendingMetaSyncRef.current = {
      pollId: activeTeamRsvpPollId,
      team: activeTeamRef.current,
      actorUid: cloudUserUid,
      nextMetaSig: activeRsvpMetaSig,
      nextPlayersSig: activeRsvpPlayersSig
    };

    if (rsvpMetaTimerRef.current) {
      clearTimeout(rsvpMetaTimerRef.current);
      rsvpMetaTimerRef.current = null;
    }

    if (rosterChanged) {
      flushPendingRsvpMetaSyncRef.current();
      return;
    }

    rsvpMetaTimerRef.current = setTimeout(() => {
      rsvpMetaTimerRef.current = null;
      flushPendingRsvpMetaSyncRef.current();
    }, 1200);

    return () => {
      if (rsvpMetaTimerRef.current) {
        clearTimeout(rsvpMetaTimerRef.current);
        rsvpMetaTimerRef.current = null;
      }
    };
  }, [
    activeRsvpMetaSig,
    activeRsvpPlayersSig,
    activeRsvpPollId,
    activeTeamRsvpPollId,
    cloudUserUid,
    isCloudVerified,
    isWorkspaceOwner,
    rsvpSyncRetryTick
  ]);

  const handleCreateRsvpLink = async () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (!cloudUser || !cloudUser.emailVerified || !effectiveWorkspaceOwnerId) {
      openSettingsModal('sync');
      return showToast('Sign in with Google to create a live RSVP link');
    }
    if (isRsvpBusy) return;
    setIsRsvpBusy(true);
    try {
      await ensureWorkspaceExistsInCloud();

      const previousPollId = activeTeam.rsvpPollId;
      const poll = await createRsvpPoll(activeTeam, effectiveWorkspaceOwnerId, cloudUser.uid);
      if (previousPollId && previousPollId !== poll.id) {
        void setRsvpPollOpenState(previousPollId, false, cloudUser.uid).catch(() => {});
      }

      requestImmediateCloudPush();
      updateActiveTeam((t) => ({
        ...t,
        rsvpPollId: poll.id,
        players: t.players.map((p) => {
          const { rsvpResponseTs: _oldRespTs, rsvpUpdatedAtMs: _oldTs, rsvpNote: _oldNote, ...base } = p;
          void _oldRespTs;
          void _oldTs;
          void _oldNote;
          return {
            ...base,
            ...(!previousPollId && p.rsvpNote ? { rsvpNote: p.rsvpNote } : {}),
            rsvpResponseTs: 0
          };
        })
      }));
      lastRsvpMetaSigRef.current = computeRsvpPollMetaSignatureFromPoll(poll);
      lastRsvpPlayersSigRef.current = computeRsvpPollPlayersSignature(poll.players);
      setActiveRsvpPoll(poll);
      setActiveRsvpResponses([]);
      setActiveGuestRsvpResponses([]);
      showToast('Personal RSVP links enabled — attached to each parent text');
    } catch {
      showToast('Could not enable RSVP links — check connection and retry');
    } finally {
      setIsRsvpBusy(false);
    }
  };

  const handleToggleRsvpOpen = async () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    if (!cloudUser || !cloudUser.emailVerified || !activeTeam.rsvpPollId || isRsvpBusy) return;
    const nextOpen = activeRsvpPoll ? !activeRsvpPoll.isOpen : false;
    setIsRsvpBusy(true);
    try {
      await setRsvpPollOpenState(activeTeam.rsvpPollId, nextOpen, cloudUser.uid);
      setActiveRsvpPoll((prev) => (prev ? { ...prev, isOpen: nextOpen } : prev));
      showToast(nextOpen ? 'Personal RSVP links enabled' : 'Personal RSVP links paused');
    } catch {
      showToast('Could not update RSVP status');
    } finally {
      setIsRsvpBusy(false);
    }
  };

  return {
    activeRsvpPoll,
    activeRsvpResponses,
    activeGuestRsvpResponses,
    isRsvpBusy,
    isRsvpPreviewOpen,
    setIsRsvpPreviewOpen,
    rsvpActivity,
    setRsvpActivity,
    handleCreateRsvpLink,
    handleToggleRsvpOpen,
    flushPendingRsvpMetaSync
  };
}
