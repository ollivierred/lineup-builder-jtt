import type { User } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AppState, CheckInSubTab, RsvpPoll, RsvpResponse, SettingsTab, StepId, Team } from '../types';
import {
  buildRsvpActivityItem,
  readRsvpActivity,
  sendLocalPushNotification,
  writeRsvpActivity,
  type NotificationPrefs,
  type RsvpActivityItem
} from '../utils/notifications';
import {
  buildRsvpPollPlayers,
  buildRsvpUrl,
  createRsvpPoll,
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
  copyPlainText: (text: string, label?: string) => Promise<void>;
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
  copyPlainText,
  openSettingsModal,
  setCheckInSubTab,
  setCurrentStep
}: UseRsvpPollsParams) {
  const [activeRsvpPoll, setActiveRsvpPoll] = useState<RsvpPoll | null>(null);
  const [activeRsvpResponses, setActiveRsvpResponses] = useState<RsvpResponse[]>([]);
  const [isRsvpBusy, setIsRsvpBusy] = useState(false);
  const [isRsvpPreviewOpen, setIsRsvpPreviewOpen] = useState(false);
  const [rsvpActivity, setRsvpActivity] = useState<RsvpActivityItem[]>(() => readRsvpActivity());

  const rsvpActivityRef = useRef<RsvpActivityItem[]>(rsvpActivity);
  rsvpActivityRef.current = rsvpActivity;
  const processedRsvpEventIdsRef = useRef<Set<string>>(
    new Set(rsvpActivity.map((item) => item.id))
  );
  const lastRsvpMetaSigRef = useRef<string>('');
  const rsvpMetaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const reportCloudErrorRef = useRef(reportCloudError);
  reportCloudErrorRef.current = reportCloudError;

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
      lastRsvpMetaSigRef.current = '';
      return;
    }

    const unsub = subscribeToRsvpPollAndResponses(activeTeamRsvpPollId, {
      onPoll: (poll) => {
        setActiveRsvpPoll(poll);
        if (poll) {
          lastRsvpMetaSigRef.current = JSON.stringify({
            pollId: poll.id,
            teamName: poll.teamName,
            date: poll.date,
            opponent: poll.opponent,
            location: poll.location,
            homeAway: poll.homeAway,
            checkInTime: poll.checkInTime,
            doublesTime: poll.doublesTime,
            singlesTime: poll.singlesTime,
            startTime: poll.startTime || '',
            endTime: poll.endTime || '',
            roundCount: poll.roundCount ?? null,
            players: poll.players
          });
        }
      },
      onResponses: (responses) => {
        setActiveRsvpResponses(responses);
        if (responses.length === 0) return;
        const respByPlayer = new Map(responses.map((r) => [r.playerId, r]));

        // Compute activity events cleanly outside the React state updater (avoids StrictMode duplicates)
        const currentTeam =
          activeTeamIdForRsvp === CLUB_PRACTICE_TEAM_ID
            ? appStateRef.current.practiceSession &&
              appStateRef.current.practiceSession.rsvpPollId === activeTeamRsvpPollId
              ? appStateRef.current.practiceSession
              : undefined
            : appStateRef.current.teams.find(
                (t) => t.id === activeTeamIdForRsvp && t.rsvpPollId === activeTeamRsvpPollId
              );
        const newEvents: RsvpActivityItem[] = [];
        if (currentTeam) {
          const prevPendingCount = currentTeam.players.filter((p) => p.status === 'pending').length;
          let nextPendingCount = prevPendingCount;

          for (const p of currentTeam.players) {
            const resp = respByPlayer.get(p.id);
            if (!resp) continue;
            const prevTs = p.rsvpUpdatedAtMs || 0;
            if (resp.updatedAtMs <= prevTs) continue;

            const nextWindow =
              resp.status === 'in' &&
              (resp.availabilityWindow === '1st Hr' || resp.availabilityWindow === '2nd Hr')
                ? resp.availabilityWindow
                : undefined;
            const nextNote = resp.note ? resp.note : undefined;

            if (p.status === 'pending' && resp.status !== 'pending') nextPendingCount -= 1;
            if (p.status !== 'pending' && resp.status === 'pending') nextPendingCount += 1;

            const pulledFromCourts: string[] = [];
            for (const c of currentTeam.courts) {
              if (c.isDefaulted) continue;
              if (!c.slots.includes(p.id)) continue;
              if (resp.status !== 'in' || (nextWindow && c.timeSlot !== nextWindow)) {
                pulledFromCourts.push(c.label);
              }
            }

            newEvents.push(
              buildRsvpActivityItem({
                teamId: currentTeam.id,
                teamName: currentTeam.name,
                playerId: p.id,
                playerName: p.name,
                prevStatus: p.status,
                prevWindow: p.availabilityWindow,
                prevNote: p.rsvpNote,
                nextStatus: resp.status,
                nextWindow,
                nextNote,
                pulledFromCourts,
                timestamp: resp.updatedAtMs || Date.now()
              })
            );
          }

          if (newEvents.length > 0 && prevPendingCount > 0 && nextPendingCount === 0) {
            const latestTs = Math.max(...newEvents.map((e) => e.timestamp));
            newEvents.push({
              id: `rsvp_ready_${currentTeam.id}_${latestTs}`,
              teamId: currentTeam.id,
              teamName: currentTeam.name,
              title: `All RSVPs in — ${currentTeam.name}`,
              message: `Everyone on ${currentTeam.name} has responded. Ready to finalize your lineup.`,
              kind: 'ready',
              timestamp: latestTs + 1,
              unread: true,
              targetStep: 2
            });
          }
        }

        setAppState((prev) => {
          let changed = false;
          const applyResponsesToTeam = (t: Team): Team => {
            if (t.id !== activeTeamIdForRsvp || t.rsvpPollId !== activeTeamRsvpPollId) return t;
            const removedFromAll = new Set<string>();
            const restrictedWave = new Map<string, '1st Hr' | '2nd Hr'>();

            const nextPlayers = t.players.map((p) => {
              const resp = respByPlayer.get(p.id);
              if (!resp) return p;
              const prevTs = p.rsvpUpdatedAtMs || 0;
              if (resp.updatedAtMs <= prevTs) return p;

              const nextWindow =
                resp.status === 'in' &&
                (resp.availabilityWindow === '1st Hr' || resp.availabilityWindow === '2nd Hr')
                  ? resp.availabilityWindow
                  : undefined;
              const nextNote = resp.note ? resp.note : undefined;

              changed = true;
              if (resp.status !== 'in') {
                removedFromAll.add(p.id);
              } else if (nextWindow) {
                restrictedWave.set(p.id, nextWindow);
              }

              const { availabilityWindow: _oldW, rsvpNote: _oldN, ...basePlayer } = p;
              return {
                ...basePlayer,
                status: resp.status,
                available: resp.status === 'in',
                ...(nextWindow ? { availabilityWindow: nextWindow } : {}),
                ...(nextNote ? { rsvpNote: nextNote } : {}),
                rsvpUpdatedAtMs: resp.updatedAtMs
              };
            });

            if (!changed) return t;

            const nextCourts =
              removedFromAll.size > 0 || restrictedWave.size > 0
                ? t.courts.map((c) => ({
                    ...c,
                    slots: c.slots.map((sid) => {
                      if (!sid) return '';
                      if (removedFromAll.has(sid)) return '';
                      const onlyWave = restrictedWave.get(sid);
                      if (onlyWave && c.timeSlot !== onlyWave) return '';
                      return sid;
                    })
                  }))
                : t.courts;

            return { ...t, players: nextPlayers, courts: nextCourts };
          };

          if (activeTeamIdForRsvp === CLUB_PRACTICE_TEAM_ID) {
            if (!prev.practiceSession) return prev;
            const nextPractice = applyResponsesToTeam(prev.practiceSession);
            return changed ? { ...prev, practiceSession: nextPractice } : prev;
          }

          const nextTeams = prev.teams.map(applyResponsesToTeam);
          return changed ? { ...prev, teams: nextTeams } : prev;
        });

        if (newEvents.length > 0) {
          const existingIds = new Set([
            ...rsvpActivityRef.current.map((item) => item.id),
            ...Array.from(processedRsvpEventIdsRef.current)
          ]);
          const freshEvents = newEvents.filter((item) => !existingIds.has(item.id));
          if (freshEvents.length > 0) {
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
          }
        }
      },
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

  // Keep live RSVP poll match details & roster in sync when Head Coach edits them
  const activeRsvpMetaSig = activeTeamRsvpPollId
    ? JSON.stringify({
        pollId: activeTeamRsvpPollId,
        teamName: activeTeam.name.trim() || 'My JTT Team',
        date: activeTeam.matchInfo.date,
        opponent: activeTeam.matchInfo.opponent,
        location: activeTeam.matchInfo.location,
        homeAway: activeTeam.matchInfo.homeAway === 'Away' ? 'Away' : 'Home',
        checkInTime: activeTeam.matchInfo.checkInTime,
        doublesTime: activeTeam.matchInfo.doublesTime,
        singlesTime: activeTeam.matchInfo.singlesTime,
        startTime: activeTeam.matchInfo.startTime || '',
        endTime: activeTeam.matchInfo.endTime || '',
        roundCount: activeTeam.matchInfo.roundCount ?? null,
        players: buildRsvpPollPlayers(activeTeam).players
      })
    : '';

  useEffect(() => {
    if (
      !cloudUser ||
      !cloudUser.emailVerified ||
      !activeTeamRsvpPollId ||
      !activeRsvpPoll ||
      activeRsvpPoll.id !== activeTeamRsvpPollId ||
      !isWorkspaceOwner
    ) {
      return;
    }
    if (!activeRsvpMetaSig || activeRsvpMetaSig === lastRsvpMetaSigRef.current) return;

    if (rsvpMetaTimerRef.current) {
      clearTimeout(rsvpMetaTimerRef.current);
    }

    const pollId = activeTeamRsvpPollId;
    const teamSnapshot = activeTeam;
    const actorUid = cloudUser.uid;
    const nextSig = activeRsvpMetaSig;

    rsvpMetaTimerRef.current = setTimeout(() => {
      rsvpMetaTimerRef.current = null;
      void syncRsvpPollMetadata(pollId, teamSnapshot, actorUid)
        .then(() => {
          lastRsvpMetaSigRef.current = nextSig;
        })
        .catch(() => {
          // Silent retry on next edit
        });
    }, 1200);

    return () => {
      if (rsvpMetaTimerRef.current) {
        clearTimeout(rsvpMetaTimerRef.current);
        rsvpMetaTimerRef.current = null;
      }
    };
  }, [
    activeRsvpMetaSig,
    activeRsvpPoll,
    activeTeam,
    activeTeamRsvpPollId,
    cloudUser,
    isWorkspaceOwner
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
      const rotatedNowMs = Date.now();
      updateActiveTeam((t) => ({
        ...t,
        rsvpPollId: poll.id,
        ...(previousPollId
          ? {
              players: t.players.map((p) => {
                if (!p.rsvpNote) return p;
                const { rsvpNote: _n, ...base } = p;
                return { ...base, rsvpUpdatedAtMs: rotatedNowMs };
              })
            }
          : {})
      }));
      setActiveRsvpPoll(poll);
      setActiveRsvpResponses([]);
      const url = buildRsvpUrl(poll.id);
      if (url) {
        void copyPlainText(url, 'Parent RSVP link');
      } else {
        showToast('Parent RSVP link created');
      }
    } catch {
      showToast('Could not create RSVP link — check connection and retry');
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
      showToast(nextOpen ? 'Parent RSVP link enabled' : 'Parent RSVP link disabled');
    } catch {
      showToast('Could not update RSVP status');
    } finally {
      setIsRsvpBusy(false);
    }
  };

  const handleCopyRsvpLink = () => {
    if (!activeTeam.rsvpPollId) return;
    const url = buildRsvpUrl(activeTeam.rsvpPollId);
    if (url) void copyPlainText(url, 'Parent RSVP link');
  };

  return {
    activeRsvpPoll,
    activeRsvpResponses,
    isRsvpBusy,
    isRsvpPreviewOpen,
    setIsRsvpPreviewOpen,
    rsvpActivity,
    setRsvpActivity,
    handleCreateRsvpLink,
    handleToggleRsvpOpen,
    handleCopyRsvpLink
  };
}
