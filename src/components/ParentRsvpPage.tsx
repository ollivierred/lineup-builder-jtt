import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { THEME } from '../constants';
import type {
  AvailabilityWindow,
  GuestRsvpResponse,
  PlayerStatus,
  RsvpPoll,
  RsvpResponse
} from '../types';
import {
  extractStartClockFromText,
  formatSessionTimeRange,
  formatWarmupWindow
} from '../utils/practicePools';
import {
  clearGuestRsvpReceipt,
  fetchRsvpPollPublic,
  isValidRsvpPollToken,
  readGuestRsvpReceipt,
  readParentRsvpReceipt,
  submitGuestRsvpResponse,
  submitParentRsvpResponse
} from '../utils/rsvpSync';
import { CLUB_PRACTICE_TEAM_ID, sanitizeFirestoreId } from '../utils/storage';
import { formatPhoneInput, formatSiblingNames } from '../utils/teamHelpers';
import { Check, Clock, LinkIcon, Lock, MessageSquare, RotateCcw, X } from './Icons';
import { InlineMeta } from './InlineMeta';

export interface PreviewHouseholdOption {
  id: string;
  label: string;
  playerIds: string[];
}

const PREVIEW_GUEST_OPTION_ID = '__matchplay_guest__';

interface ParentRsvpPageProps {
  pollId: string;
  preselectedPlayerId?: string;
  isGuestMode?: boolean;
  previewPoll?: RsvpPoll;
  previewHouseholds?: PreviewHouseholdOption[];
  onClosePreview?: () => void;
}

interface FamilyPlayerDraft {
  status: PlayerStatus | null;
  availabilityWindow: AvailabilityWindow;
  note: string;
  noteOpen: boolean;
}

const STATUS_LABELS: Record<PlayerStatus, string> = {
  in: 'Playing (IN)',
  out: "Can't Make It (OUT)",
  pending: 'Not Sure Yet'
};

const getFirstName = (fullName: string): string => fullName.trim().split(/\s+/)[0] || fullName;

export const parsePreselectedPlayerIds = (raw?: string): string[] => {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .forEach((id) => {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    });
  return out;
};

export const resolveMatchingPollPlayerIds = (
  requestedIds: string[],
  players: RsvpPoll['players']
): string[] => {
  const seen = new Set<string>();
  const valid: string[] = [];
  requestedIds.forEach((rawId) => {
    const sanitized = sanitizeFirestoreId(rawId, 'p');
    const match = players.find((p) => p.id === rawId || p.id === sanitized);
    if (match && !seen.has(match.id)) {
      seen.add(match.id);
      valid.push(match.id);
    }
  });
  return valid;
};

export function ParentRsvpPage({
  pollId,
  preselectedPlayerId = '',
  isGuestMode = false,
  previewPoll,
  previewHouseholds,
  onClosePreview
}: ParentRsvpPageProps) {
  const isPreview = Boolean(previewPoll);
  const [poll, setPoll] = useState<RsvpPoll | null>(previewPoll || null);
  const [loading, setLoading] = useState(!previewPoll);
  const [loadError, setLoadError] = useState('');

  // Preview-only household switcher (never rendered for live parents)
  const previewOptions = useMemo<PreviewHouseholdOption[]>(() => {
    if (!isPreview || !poll) return [];
    const baseOptions =
      previewHouseholds && previewHouseholds.length > 0
        ? previewHouseholds.filter((opt) => opt.playerIds.length > 0)
        : poll.players.map((p) => ({
            id: p.id,
            label: p.name,
            playerIds: [p.id]
          }));
    if (poll.teamId === CLUB_PRACTICE_TEAM_ID) {
      return [
        ...baseOptions,
        {
          id: PREVIEW_GUEST_OPTION_ID,
          label: 'Guest Invite Link (New Player)',
          playerIds: []
        }
      ];
    }
    return baseOptions;
  }, [isPreview, poll, previewHouseholds]);

  const [previewOptionId, setPreviewOptionId] = useState<string>(() =>
    isPreview && isGuestMode ? PREVIEW_GUEST_OPTION_ID : ''
  );

  useEffect(() => {
    if (!isPreview) return;
    setPreviewOptionId(isGuestMode ? PREVIEW_GUEST_OPTION_ID : '');
  }, [isPreview, isGuestMode, pollId]);

  const isPreviewGuestSelected = isPreview && previewOptionId === PREVIEW_GUEST_OPTION_ID;
  const effectiveGuestMode = Boolean(
    poll?.teamId === CLUB_PRACTICE_TEAM_ID &&
      (isPreview ? isPreviewGuestSelected : isGuestMode)
  );

  const effectivePreselectedId = useMemo(() => {
    if (effectiveGuestMode) return '';
    if (!isPreview) return preselectedPlayerId;
    if (previewOptionId) {
      const picked = previewOptions.find((o) => o.id === previewOptionId);
      if (picked) return picked.playerIds.join(',');
    }
    if (preselectedPlayerId) return preselectedPlayerId;
    const firstPlayerOpt = previewOptions.find((o) => o.playerIds.length > 0);
    if (firstPlayerOpt) return firstPlayerOpt.playerIds.join(',');
    return '';
  }, [effectiveGuestMode, isPreview, preselectedPlayerId, previewOptionId, previewOptions]);

  // Single-player mode state
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [status, setStatus] = useState<PlayerStatus | null>(null);
  const [availabilityWindow, setAvailabilityWindow] = useState<AvailabilityWindow>('full');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [hasPriorReceipt, setHasPriorReceipt] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<RsvpResponse | null>(null);

  // Multi-sibling family mode state
  const [familyPlayerIds, setFamilyPlayerIds] = useState<string[]>([]);
  const [familyDrafts, setFamilyDrafts] = useState<Record<string, FamilyPlayerDraft>>({});
  const [familyReceipts, setFamilyReceipts] = useState<RsvpResponse[] | null>(null);

  // Matchplay guest mode state (zero roster PII exposed)
  const [guestId, setGuestId] = useState<string>('');
  const [guestFirstName, setGuestFirstName] = useState<string>('');
  const [guestLastName, setGuestLastName] = useState<string>('');
  const [guestParentPhone, setGuestParentPhone] = useState<string>('');
  const [guestStatus, setGuestStatus] = useState<'in' | 'out'>('in');
  const [guestNote, setGuestNote] = useState<string>('');
  const [guestNoteOpen, setGuestNoteOpen] = useState<boolean>(false);
  const [hasPriorGuestReceipt, setHasPriorGuestReceipt] = useState<boolean>(false);
  const [guestReceipt, setGuestReceipt] = useState<GuestRsvpResponse | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isRefreshingRoster, setIsRefreshingRoster] = useState(false);
  const [isWaitingAutoRefresh, setIsWaitingAutoRefresh] = useState(false);
  const [preselectRefreshTick, setPreselectRefreshTick] = useState(0);

  useEffect(() => {
    if (previewPoll) {
      setPoll(previewPoll);
      setLoading(false);
      setLoadError('');
      return;
    }

    let cancelled = false;
    if (!isValidRsvpPollToken(pollId)) {
      setLoading(false);
      setPoll(null);
      setLoadError('This RSVP link is invalid or incomplete.');
      return;
    }

    setLoading(true);
    setLoadError('');
    fetchRsvpPollPublic(pollId)
      .then((loaded) => {
        if (cancelled) return;
        if (!loaded) {
          setPoll(null);
          setLoadError('This RSVP link is inactive. Ask your coach for a new one.');
        } else {
          setPoll(loaded);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Couldn’t load RSVP right now. Check your connection and retry.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pollId, previewPoll]);

  const initFamilyMode = useCallback(
    (ids: string[], activePollId: string) => {
      const nextDrafts: Record<string, FamilyPlayerDraft> = {};
      ids.forEach((pid) => {
        const existing = isPreview ? null : readParentRsvpReceipt(activePollId, pid);
        if (existing) {
          nextDrafts[pid] = {
            status: existing.status,
            availabilityWindow: existing.availabilityWindow,
            note: existing.note,
            noteOpen: Boolean(existing.note)
          };
        } else {
          nextDrafts[pid] = {
            status: null,
            availabilityWindow: 'full',
            note: '',
            noteOpen: false
          };
        }
      });
      setSelectedPlayerId('');
      setSubmittedReceipt(null);
      setFamilyPlayerIds(ids);
      setFamilyDrafts(nextDrafts);
      setFamilyReceipts(null);
      setSubmitError('');
    },
    [isPreview]
  );

  const selectPlayer = useCallback(
    (playerId: string, activePollId = poll?.id || pollId) => {
      setFamilyPlayerIds([]);
      setFamilyReceipts(null);
      setSelectedPlayerId(playerId);
      setSubmitError('');
      setSubmittedReceipt(null);
      const existingReceipt = isPreview ? null : readParentRsvpReceipt(activePollId, playerId);
      if (existingReceipt) {
        setStatus(existingReceipt.status);
        setAvailabilityWindow(existingReceipt.availabilityWindow);
        setNote(existingReceipt.note);
        setNoteOpen(Boolean(existingReceipt.note));
        setHasPriorReceipt(true);
      } else {
        setStatus(null);
        setAvailabilityWindow('full');
        setNote('');
        setNoteOpen(false);
        setHasPriorReceipt(false);
      }
    },
    [isPreview, poll?.id, pollId]
  );

  const initializedPreselectKeyRef = useRef<string>('');
  const autoRefreshedPreselectRef = useRef<string>('');

  const refreshPollFromServer = useCallback(async () => {
    if (isPreview || !pollId || !isValidRsvpPollToken(pollId)) return null;
    setIsRefreshingRoster(true);
    try {
      const fresh = await fetchRsvpPollPublic(pollId);
      if (fresh) {
        setPoll(fresh);
        setLoadError('');
      }
      return fresh;
    } catch {
      return null;
    } finally {
      setIsRefreshingRoster(false);
    }
  }, [isPreview, pollId]);

  useEffect(() => {
    if (!poll || !effectivePreselectedId) return;
    const key = `${poll.id}:${effectivePreselectedId}`;
    if (initializedPreselectKeyRef.current === key) return;
    const requestedIds = parsePreselectedPlayerIds(effectivePreselectedId);
    const validIds = resolveMatchingPollPlayerIds(requestedIds, poll.players);

    // If a personalized link points to a player just added by the coach,
    // re-fetch once from the server in case the poll roster update was still in flight.
    if (
      !isPreview &&
      requestedIds.length > 0 &&
      validIds.length < requestedIds.length &&
      autoRefreshedPreselectRef.current !== key
    ) {
      autoRefreshedPreselectRef.current = key;
      setIsWaitingAutoRefresh(true);
      const timer = setTimeout(() => {
        void refreshPollFromServer().finally(() => {
          setIsWaitingAutoRefresh(false);
          setPreselectRefreshTick((n) => n + 1);
        });
      }, 1500);
      return () => {
        clearTimeout(timer);
      };
    }

    if (validIds.length >= 2) {
      initializedPreselectKeyRef.current = key;
      initFamilyMode(validIds, poll.id);
    } else if (validIds.length === 1) {
      initializedPreselectKeyRef.current = key;
      selectPlayer(validIds[0], poll.id);
    }
  }, [
    poll,
    effectivePreselectedId,
    isPreview,
    preselectRefreshTick,
    initFamilyMode,
    selectPlayer,
    refreshPollFromServer
  ]);

  const initializedGuestKeyRef = useRef<string>('');

  useEffect(() => {
    if (!poll || !effectiveGuestMode) return;
    const key = `${poll.id}:${isPreview ? 'preview' : 'live'}`;
    if (initializedGuestKeyRef.current === key) return;
    initializedGuestKeyRef.current = key;
    setSubmitError('');
    setGuestReceipt(null);
    const existing = isPreview ? null : readGuestRsvpReceipt(poll.id);
    if (existing) {
      setGuestId(existing.guestId);
      setGuestFirstName(existing.firstName);
      setGuestLastName(existing.lastName);
      setGuestParentPhone(existing.parentPhone);
      setGuestStatus(existing.status);
      setGuestNote(existing.note);
      setGuestNoteOpen(Boolean(existing.note));
      setHasPriorGuestReceipt(true);
    } else {
      setGuestId('');
      setGuestFirstName('');
      setGuestLastName('');
      setGuestParentPhone('');
      setGuestStatus('in');
      setGuestNote('');
      setGuestNoteOpen(false);
      setHasPriorGuestReceipt(false);
    }
  }, [poll, effectiveGuestMode, isPreview]);

  const selectedPlayer = poll?.players.find((p) => p.id === selectedPlayerId) || null;
  const familyPlayers = poll
    ? familyPlayerIds
        .map((id) => poll.players.find((p) => p.id === id))
        .filter((p): p is RsvpPoll['players'][number] => Boolean(p))
    : [];
  const isFamilyMode = !effectiveGuestMode && familyPlayers.length >= 2;
  const isPracticePoll = poll?.teamId === CLUB_PRACTICE_TEAM_ID;

  const updateFamilyDraft = (playerId: string, patch: Partial<FamilyPlayerDraft>) => {
    setFamilyDrafts((prev) => {
      const current = prev[playerId] || {
        status: null,
        availabilityWindow: 'full',
        note: '',
        noteOpen: false
      };
      return {
        ...prev,
        [playerId]: { ...current, ...patch }
      };
    });
  };

  const setAllFamilyStatus = (nextStatus: PlayerStatus) => {
    setFamilyDrafts((prev) => {
      const next: Record<string, FamilyPlayerDraft> = { ...prev };
      familyPlayers.forEach((p) => {
        const current = next[p.id] || {
          status: null,
          availabilityWindow: 'full',
          note: '',
          noteOpen: false
        };
        next[p.id] = {
          ...current,
          status: nextStatus
        };
      });
      return next;
    });
  };

  const classifySubmitError = async (err: unknown, activePollId: string): Promise<string> => {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const isPermissionError =
      rawMsg.includes('permission-denied') || rawMsg.includes('Missing or insufficient permissions');
    if (isPermissionError) {
      try {
        const fresh = await fetchRsvpPollPublic(activePollId);
        if (fresh) {
          setPoll(fresh);
          if (!fresh.isOpen) {
            return 'Your coach has closed RSVPs for this match.';
          }
        }
      } catch {
        // Ignore refresh error and fall through to helpful message
      }
      return 'Couldn’t save—your coach may have closed or updated this link.';
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return 'You appear to be offline — reconnect and tap Confirm again.';
    }
    return 'Couldn’t save right now — check your connection and try again.';
  };

  const handleSubmitSingle = async () => {
    if (!poll || !selectedPlayer || !status || isSubmitting) return;
    setSubmitError('');
    setIsSubmitting(true);

    try {
      const cleanWindow: AvailabilityWindow =
        status === 'in' && !isPracticePoll ? availabilityWindow : 'full';
      const cleanNote = note.trim().slice(0, 120);

      if (isPreview) {
        setSubmittedReceipt({
          playerId: selectedPlayer.id,
          status,
          availabilityWindow: cleanWindow,
          note: cleanNote,
          updatedAtMs: Date.now()
        });
        setHasPriorReceipt(true);
        return;
      }

      const saved = await submitParentRsvpResponse(poll.id, {
        playerId: selectedPlayer.id,
        status,
        availabilityWindow: cleanWindow,
        note: cleanNote
      });
      setSubmittedReceipt(saved);
      setHasPriorReceipt(true);
    } catch (err) {
      setSubmitError(await classifySubmitError(err, poll.id));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitFamily = async () => {
    if (!poll || !isFamilyMode || isSubmitting) return;
    const allChosen = familyPlayers.every((p) => Boolean(familyDrafts[p.id]?.status));
    if (!allChosen) return;

    setSubmitError('');
    setIsSubmitting(true);

    try {
      const now = Date.now();
      if (isPreview) {
        const previewSaved: RsvpResponse[] = familyPlayers.map((p, idx) => {
          const draft = familyDrafts[p.id];
          const st = draft.status as PlayerStatus;
          return {
            playerId: p.id,
            status: st,
            availabilityWindow: st === 'in' && !isPracticePoll ? draft.availabilityWindow : 'full',
            note: draft.note.trim().slice(0, 120),
            updatedAtMs: now + idx
          };
        });
        setFamilyReceipts(previewSaved);
        return;
      }

      const savedList = await Promise.all(
        familyPlayers.map((p) => {
          const draft = familyDrafts[p.id];
          const st = draft.status as PlayerStatus;
          return submitParentRsvpResponse(poll.id, {
            playerId: p.id,
            status: st,
            availabilityWindow: st === 'in' && !isPracticePoll ? draft.availabilityWindow : 'full',
            note: draft.note.trim().slice(0, 120)
          });
        })
      );
      setFamilyReceipts(savedList);
    } catch (err) {
      setSubmitError(await classifySubmitError(err, poll.id));
    } finally {
      setIsSubmitting(false);
    }
  };

  const guestPhoneDigits = guestParentPhone.replace(/\D/g, '');
  const canSubmitGuest =
    guestFirstName.trim().length > 0 &&
    guestLastName.trim().length > 0 &&
    guestPhoneDigits.length >= 7;

  const handleSubmitGuest = async () => {
    if (!poll || !effectiveGuestMode || isSubmitting) return;
    const cleanFirst = guestFirstName.trim().slice(0, 50);
    const cleanLast = guestLastName.trim().slice(0, 50);
    const cleanPhone = formatPhoneInput(guestParentPhone.trim()).slice(0, 24);
    const cleanNote = guestNote.trim().slice(0, 120);

    if (!cleanFirst || !cleanLast) {
      setSubmitError('Please enter your player’s first and last name.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 7) {
      setSubmitError('Please enter a valid parent phone number (at least 7 digits).');
      return;
    }

    setSubmitError('');
    setIsSubmitting(true);

    try {
      if (isPreview) {
        const previewSaved: GuestRsvpResponse = {
          guestId: guestId || 'preview_guest_token_001',
          firstName: cleanFirst,
          lastName: cleanLast,
          parentPhone: cleanPhone,
          status: guestStatus,
          note: cleanNote,
          updatedAtMs: Date.now()
        };
        setGuestParentPhone(cleanPhone);
        setGuestReceipt(previewSaved);
        setHasPriorGuestReceipt(true);
        return;
      }

      const saved = await submitGuestRsvpResponse(poll.id, {
        ...(guestId ? { guestId } : {}),
        firstName: cleanFirst,
        lastName: cleanLast,
        parentPhone: cleanPhone,
        status: guestStatus,
        note: cleanNote
      });
      setGuestId(saved.guestId);
      setGuestParentPhone(saved.parentPhone);
      setGuestReceipt(saved);
      setHasPriorGuestReceipt(true);
    } catch (err) {
      setSubmitError(await classifySubmitError(err, poll.id));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartAnotherGuest = () => {
    if (!isPreview && poll) {
      clearGuestRsvpReceipt(poll.id);
    }
    setGuestId('');
    setGuestFirstName('');
    setGuestLastName('');
    // Keep parent phone prefilled when registering a sibling on the same device
    setGuestStatus('in');
    setGuestNote('');
    setGuestNoteOpen(false);
    setHasPriorGuestReceipt(false);
    setGuestReceipt(null);
    setSubmitError('');
  };

  const headerPrimaryMeta = useMemo(() => {
    if (!poll) return [];
    if (isPracticePoll) {
      const start =
        (poll.startTime || '').trim() ||
        extractStartClockFromText(poll.checkInTime) ||
        '3:00 PM';
      const end = (poll.endTime || '').trim() || '5:00 PM';
      const timeWindow = formatSessionTimeRange(start, end);
      return [poll.date.trim(), timeWindow, poll.location.trim()].filter(Boolean);
    }
    return [poll.date.trim(), poll.location.trim()].filter(Boolean);
  }, [poll, isPracticePoll]);

  const headerSecondaryTiming = useMemo(() => {
    if (!poll) return [];
    if (isPracticePoll) {
      const warmup = formatWarmupWindow(poll.checkInTime);
      return warmup ? [`Warmup ${warmup}`] : [];
    }
    const parts: string[] = [];
    if (poll.checkInTime.trim()) parts.push(`Check-in ${poll.checkInTime.trim()}`);
    if (poll.doublesTime.trim()) parts.push(`1st Hr ${poll.doublesTime.trim()}`);
    if (poll.singlesTime.trim()) parts.push(`2nd Hr ${poll.singlesTime.trim()}`);
    return parts;
  }, [poll, isPracticePoll]);

  const familyChosenCount = familyPlayers.filter((p) => Boolean(familyDrafts[p.id]?.status)).length;
  const allFamilyChosen = isFamilyMode && familyChosenCount === familyPlayers.length;
  const allFamilyIn = isFamilyMode && familyPlayers.every((p) => familyDrafts[p.id]?.status === 'in');
  const allFamilyOut = isFamilyMode && familyPlayers.every((p) => familyDrafts[p.id]?.status === 'out');

  const selectedFirstName = selectedPlayer ? getFirstName(selectedPlayer.name) : '';
  const familyDisplayNames = isFamilyMode
    ? formatSiblingNames(familyPlayers.map((p) => p.name)).firstNamesText
    : '';
  const hasUnmatchedPreselect = Boolean(
    !isPreview && effectivePreselectedId && poll && !selectedPlayer && !isFamilyMode
  );
  const currentPreviewOptionValue =
    previewOptionId ||
    previewOptions.find((o) => o.playerIds.join(',') === effectivePreselectedId)?.id ||
    previewOptions[0]?.id ||
    '';

  const cardContent = (
    <div
      className={
        isPreview
          ? 'rounded-3xl bg-white text-slate-900 shadow-2xl border border-slate-200/80 overflow-hidden'
          : 'w-full flex-1 flex flex-col sm:flex-none sm:max-w-lg bg-white text-slate-900 sm:rounded-3xl sm:shadow-xl sm:border sm:border-slate-200/80 sm:overflow-hidden'
      }
    >
      {/* COMPACT EVENT HEADER */}
      <header
        className={
          isPreview
            ? 'px-5 pt-5 pb-4 text-white'
            : 'px-5 sm:px-6 pt-[max(1.5rem,env(safe-area-inset-top))] sm:pt-6 pb-5 text-white'
        }
        style={{ backgroundColor: THEME.dark900 }}
      >
        {poll ? (
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight leading-tight text-balance break-words">
              {isPracticePoll ? poll.opponent.trim() || 'Club Matchplay' : poll.teamName}
            </h1>

            {!isPracticePoll && (
              <div className="text-sm font-semibold text-slate-200 leading-snug">
                <InlineMeta
                  parts={[
                    poll.opponent.trim() ? `vs ${poll.opponent.trim()}` : 'Weekly JTT Match',
                    poll.homeAway
                  ]}
                />
              </div>
            )}

            {headerPrimaryMeta.length > 0 && (
              <div className="text-sm font-semibold text-slate-200 leading-snug tabular-nums">
                <InlineMeta parts={headerPrimaryMeta} />
              </div>
            )}

            {headerSecondaryTiming.length > 0 && (
              <div className="text-xs font-medium text-slate-400 leading-snug tabular-nums pt-0.5">
                <InlineMeta parts={headerSecondaryTiming} />
              </div>
            )}
          </div>
        ) : (
          <h1 className="text-lg font-black tracking-tight text-white">Player RSVP</h1>
        )}
      </header>

      {/* BODY */}
      <main className="flex-1 px-5 sm:px-6 py-6 flex flex-col">
        {loading || isWaitingAutoRefresh ? (
          <div className="py-12 text-center space-y-2.5 my-auto">
            <div className="w-6 h-6 mx-auto rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin" />
            <p className="text-sm font-semibold text-slate-500">
              {isWaitingAutoRefresh
                ? 'Loading your player…'
                : isPracticePoll
                  ? 'Loading matchplay details…'
                  : 'Loading details…'}
            </p>
          </div>
        ) : loadError || !poll ? (
          <div className="py-10 text-center space-y-2 my-auto">
            <p className="text-base font-extrabold text-slate-900">RSVP Link Unavailable</p>
            <p className="text-sm font-medium text-slate-500 leading-relaxed max-w-xs mx-auto">
              {loadError || 'This RSVP link could not be found.'}
            </p>
          </div>
        ) : !poll.isOpen ? (
          <div className="py-8 text-center space-y-3 my-auto">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 inline-flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <p className="text-base font-extrabold text-slate-900">RSVPs Closed</p>
            <p className="text-sm font-medium text-slate-500 leading-relaxed max-w-xs mx-auto">
              {isPracticePoll
                ? 'Availability is locked for this week. Text your coach if plans changed.'
                : 'Availability is locked for this match. Text your coach if plans changed.'}
            </p>
          </div>
        ) : effectiveGuestMode && guestReceipt ? (
          /* MATCHPLAY GUEST CONFIRMATION SCREEN */
          <div className="space-y-6 my-auto">
            <div className="text-center space-y-2">
              <div
                className={`w-12 h-12 mx-auto rounded-2xl border inline-flex items-center justify-center ${
                  guestReceipt.status === 'in'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : 'bg-rose-50 border-rose-200 text-rose-600'
                }`}
              >
                <Check className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black tracking-tight text-slate-900">
                {isPreview
                  ? 'Preview Guest Saved'
                  : guestReceipt.status === 'in'
                    ? `${guestReceipt.firstName} is IN!`
                    : `${guestReceipt.firstName} is marked OUT`}
              </h2>
              <p className="text-sm font-medium text-slate-600">
                {isPreview
                  ? 'In live mode, this adds the player to Matchplay as IN and saves them to your Club Roster.'
                  : 'Your coach has your player’s info and will text court details.'}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Player</span>
                <span className="font-extrabold text-slate-900">
                  {guestReceipt.firstName} {guestReceipt.lastName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Parent Phone</span>
                <span className="font-bold text-slate-800 tabular-nums">
                  {guestReceipt.parentPhone}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Status</span>
                <span
                  className={`font-extrabold ${
                    guestReceipt.status === 'in' ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {STATUS_LABELS[guestReceipt.status]}
                </span>
              </div>
              {guestReceipt.note && (
                <div className="pt-2.5 border-t border-slate-200">
                  <span className="block text-xs font-bold text-slate-500">Note for Coach</span>
                  <p className="mt-0.5 text-sm font-medium text-slate-700 break-words">
                    {guestReceipt.note}
                  </p>
                </div>
              )}
            </div>

            <p className="text-center text-xs font-semibold text-slate-500">
              {isPreview
                ? 'Tap Close Preview to return to Matchplay.'
                : "You're all set — you can close this page."}
            </p>

            <div className="space-y-2.5">
              {isPreview && onClosePreview && (
                <button
                  type="button"
                  onClick={onClosePreview}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl text-sm font-black tracking-tight shadow-sm transition active:scale-[0.99]"
                  style={{ backgroundColor: THEME.dark900, color: THEME.accent400 }}
                >
                  Close Preview
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSubmitError('');
                  setGuestReceipt(null);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-slate-700 transition"
              >
                Edit Info or Change Status
              </button>
              <button
                type="button"
                onClick={handleStartAnotherGuest}
                className="w-full min-h-[44px] px-4 py-2 rounded-2xl text-xs font-bold text-slate-500 hover:text-slate-900 transition"
              >
                Register Another Player
              </button>
            </div>
          </div>
        ) : effectiveGuestMode ? (
          /* MATCHPLAY GUEST REGISTRATION FORM (ZERO ROSTER PII EXPOSED) */
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitGuest();
            }}
          >
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-500">Guest Registration</div>
              <h2 className="text-xl font-black tracking-tight text-slate-900 text-balance">
                {hasPriorGuestReceipt ? 'Update your Matchplay RSVP' : 'Confirm your player is IN'}
              </h2>
              <p className="text-xs font-medium text-slate-500 leading-relaxed">
                Enter your player&apos;s name and parent phone so coach can add them and text court
                details.
              </p>
            </div>

            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">Player First Name</span>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    autoComplete="given-name"
                    value={guestFirstName}
                    onChange={(e) => setGuestFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-bold text-slate-700">Player Last Name</span>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    autoComplete="family-name"
                    value={guestLastName}
                    onChange={(e) => setGuestLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-slate-700">Parent Phone Number</span>
                <input
                  type="tel"
                  required
                  inputMode="tel"
                  maxLength={24}
                  autoComplete="tel"
                  value={guestParentPhone}
                  onChange={(e) => setGuestParentPhone(e.target.value)}
                  onBlur={() => {
                    if (guestParentPhone.trim()) {
                      setGuestParentPhone(formatPhoneInput(guestParentPhone));
                    }
                  }}
                  placeholder="(555) 123-4567"
                  className="w-full h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                />
              </label>

              {hasPriorGuestReceipt && (
                <div className="space-y-1.5 pt-0.5">
                  <span className="block text-xs font-bold text-slate-700">Status</span>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="radiogroup"
                    aria-label="Guest availability status"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={guestStatus === 'in'}
                      onClick={() => setGuestStatus('in')}
                      className={`min-h-[46px] px-3 py-2 rounded-xl border-2 text-xs font-black transition ${
                        guestStatus === 'in'
                          ? 'border-emerald-500 bg-emerald-500 text-white shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      Playing (IN)
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={guestStatus === 'out'}
                      onClick={() => setGuestStatus('out')}
                      className={`min-h-[46px] px-3 py-2 rounded-xl border-2 text-xs font-black transition ${
                        guestStatus === 'out'
                          ? 'border-rose-500 bg-rose-500 text-white shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      Can&apos;t Make It (OUT)
                    </button>
                  </div>
                </div>
              )}

              {guestNoteOpen ? (
                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>Note for Coach (optional)</span>
                    <span className="tabular-nums text-slate-400">{guestNote.length}/120</span>
                  </div>
                  <input
                    type="text"
                    maxLength={120}
                    value={guestNote}
                    onChange={(e) => setGuestNote(e.target.value)}
                    placeholder="e.g., Arriving 15 min late or leaving at 4:30 PM"
                    className="w-full h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => setGuestNoteOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 py-1 transition"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Add a note for coach (optional)</span>
                </button>
              )}
            </div>

            {submitError && (
              <p
                role="alert"
                className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={!canSubmitGuest || isSubmitting}
              className={`w-full min-h-[52px] rounded-2xl text-[15px] font-black tracking-tight transition ${
                !canSubmitGuest || isSubmitting
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'shadow-md active:scale-[0.99]'
              }`}
              style={
                canSubmitGuest && !isSubmitting
                  ? { backgroundColor: THEME.dark900, color: THEME.accent400 }
                  : undefined
              }
            >
              {isSubmitting
                ? 'Saving…'
                : hasPriorGuestReceipt
                  ? guestStatus === 'out'
                    ? 'Confirm OUT'
                    : 'Update Response'
                  : 'Confirm Player is IN'}
            </button>
          </form>
        ) : familyReceipts && isFamilyMode ? (
          /* MULTI-SIBLING CONFIRMATION SCREEN */
          <div className="space-y-6 my-auto">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 inline-flex items-center justify-center">
                <Check className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black tracking-tight text-slate-900">
                {isPreview ? 'Preview Responses Saved' : 'Responses Confirmed!'}
              </h2>
              <p className="text-sm font-medium text-slate-600">
                {isPreview
                  ? 'In live mode, these update your Check-In tab immediately.'
                  : 'Your coach has been updated automatically.'}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 divide-y divide-slate-200 overflow-hidden">
              {familyPlayers.map((player) => {
                const rec = familyReceipts.find((r) => r.playerId === player.id);
                if (!rec) return null;
                return (
                  <div key={player.id} className="p-4 space-y-1 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900 truncate">{player.name}</span>
                      <span
                        className={`font-extrabold shrink-0 ${
                          rec.status === 'in'
                            ? 'text-emerald-700'
                            : rec.status === 'out'
                              ? 'text-rose-600'
                              : 'text-amber-700'
                        }`}
                      >
                        {STATUS_LABELS[rec.status]}
                      </span>
                    </div>
                    {rec.status === 'in' && !isPracticePoll && (
                      <div className="text-xs font-semibold text-slate-500">
                        {rec.availabilityWindow === 'full'
                          ? 'Both Hours'
                          : `${rec.availabilityWindow} Only`}
                      </div>
                    )}
                    {rec.note && (
                      <p className="text-xs font-medium text-slate-600 break-words pt-0.5">
                        Note: {rec.note}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <p className="text-center text-xs font-semibold text-slate-500">
              {isPreview
                ? 'Tap Close Preview to return to your team.'
                : "You're all set — you can close this page."}
            </p>

            <div className="space-y-2.5">
              {isPreview && onClosePreview && (
                <button
                  type="button"
                  onClick={onClosePreview}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl text-sm font-black tracking-tight shadow-sm transition active:scale-[0.99]"
                  style={{ backgroundColor: THEME.dark900, color: THEME.accent400 }}
                >
                  Close Preview
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSubmitError('');
                  setFamilyReceipts(null);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-slate-700 transition"
              >
                Change Responses
              </button>
            </div>
          </div>
        ) : submittedReceipt && selectedPlayer ? (
          /* SINGLE-PLAYER CONFIRMATION SCREEN */
          <div className="space-y-6 my-auto">
            <div className="text-center space-y-2">
              <div
                className={`w-12 h-12 mx-auto rounded-2xl border inline-flex items-center justify-center ${
                  submittedReceipt.status === 'in'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : submittedReceipt.status === 'out'
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-amber-50 border-amber-200 text-amber-700'
                }`}
              >
                <Check className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-black tracking-tight text-slate-900">
                {isPreview
                  ? 'Preview Response Saved'
                  : submittedReceipt.status === 'in'
                    ? `${selectedFirstName} is IN!`
                    : submittedReceipt.status === 'out'
                      ? `${selectedFirstName} is marked OUT`
                      : `${selectedFirstName} is marked Not Sure`}
              </h2>
              <p className="text-sm font-medium text-slate-600">
                {isPreview
                  ? 'In live mode, this updates your Check-In tab immediately.'
                  : 'Your coach has been updated automatically.'}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Player</span>
                <span className="font-extrabold text-slate-900">{selectedPlayer.name}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Status</span>
                <span
                  className={`font-extrabold ${
                    submittedReceipt.status === 'in'
                      ? 'text-emerald-700'
                      : submittedReceipt.status === 'out'
                        ? 'text-rose-600'
                        : 'text-amber-700'
                  }`}
                >
                  {STATUS_LABELS[submittedReceipt.status]}
                </span>
              </div>
              {submittedReceipt.status === 'in' && !isPracticePoll && (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-500">Availability</span>
                  <span className="font-bold text-slate-800">
                    {submittedReceipt.availabilityWindow === 'full'
                      ? 'Both Hours'
                      : `${submittedReceipt.availabilityWindow} Only`}
                  </span>
                </div>
              )}
              {submittedReceipt.note && (
                <div className="pt-2.5 border-t border-slate-200">
                  <span className="block text-xs font-bold text-slate-500">Note for Coach</span>
                  <p className="mt-0.5 text-sm font-medium text-slate-700 break-words">
                    {submittedReceipt.note}
                  </p>
                </div>
              )}
            </div>

            <p className="text-center text-xs font-semibold text-slate-500">
              {isPreview
                ? 'Tap Close Preview to return to your team.'
                : "You're all set — you can close this page."}
            </p>

            <div className="space-y-2.5">
              {isPreview && onClosePreview && (
                <button
                  type="button"
                  onClick={onClosePreview}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl text-sm font-black tracking-tight shadow-sm transition active:scale-[0.99]"
                  style={{ backgroundColor: THEME.dark900, color: THEME.accent400 }}
                >
                  Close Preview
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSubmitError('');
                  setSubmittedReceipt(null);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-slate-700 transition"
              >
                Change Response
              </button>
            </div>
          </div>
        ) : isFamilyMode ? (
          /* MULTI-SIBLING HOUSEHOLD FORM (1-TO-1 FAMILY ONLY) */
          <div className="space-y-5">
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-500">
                Responding for {familyPlayers.length} players
              </div>
              <h2 className="text-xl font-black tracking-tight text-slate-900 text-balance">
                Can {familyDisplayNames} make it?
              </h2>
            </div>

            {/* QUICK FAMILY SHORTCUTS */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAllFamilyStatus('in')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold transition active:scale-[0.99] ${
                  allFamilyIn
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                {familyPlayers.length === 2 ? 'Both Playing (IN)' : 'All Playing (IN)'}
              </button>
              <button
                type="button"
                onClick={() => setAllFamilyStatus('out')}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold transition active:scale-[0.99] ${
                  allFamilyOut
                    ? 'border-rose-500 bg-rose-50 text-rose-900'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                {familyPlayers.length === 2 ? 'Neither (OUT)' : 'None (OUT)'}
              </button>
            </div>

            {/* PER-SIBLING SECTIONS */}
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {familyPlayers.map((player) => {
                const draft = familyDrafts[player.id] || {
                  status: null,
                  availabilityWindow: 'full' as AvailabilityWindow,
                  note: '',
                  noteOpen: false
                };
                const firstName = getFirstName(player.name);

                return (
                  <div key={player.id} className="py-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15px] font-black tracking-tight text-slate-900 truncate">
                        {player.name}
                      </h3>
                      <span
                        className={`text-xs font-extrabold shrink-0 ${
                          draft.status === 'in'
                            ? 'text-emerald-700'
                            : draft.status === 'out'
                              ? 'text-rose-600'
                              : draft.status === 'pending'
                                ? 'text-amber-700'
                                : 'text-slate-400'
                        }`}
                      >
                        {draft.status === 'in'
                          ? 'Playing'
                          : draft.status === 'out'
                            ? 'OUT'
                            : draft.status === 'pending'
                              ? 'Not Sure'
                              : 'Select'}
                      </span>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-2"
                      role="radiogroup"
                      aria-label={`Availability for ${player.name}`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.status === 'in'}
                        onClick={() => updateFamilyDraft(player.id, { status: 'in' })}
                        className={`min-h-[46px] px-2 py-2 rounded-xl border-2 text-xs font-black transition ${
                          draft.status === 'in'
                            ? 'border-emerald-500 bg-emerald-500 text-white shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        IN
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.status === 'out'}
                        onClick={() => updateFamilyDraft(player.id, { status: 'out' })}
                        className={`min-h-[46px] px-2 py-2 rounded-xl border-2 text-xs font-black transition ${
                          draft.status === 'out'
                            ? 'border-rose-500 bg-rose-500 text-white shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        OUT
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={draft.status === 'pending'}
                        onClick={() => updateFamilyDraft(player.id, { status: 'pending' })}
                        className={`min-h-[46px] px-2 py-2 rounded-xl border-2 text-xs font-black transition ${
                          draft.status === 'pending'
                            ? 'border-amber-400 bg-amber-400 text-slate-900 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        Not Sure
                      </button>
                    </div>

                    {draft.status === 'in' && !isPracticePoll && (
                      <div className="pt-1 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>Hours available</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'full', label: 'Both Hrs', sub: 'Full match' },
                              { id: '1st Hr', label: '1st Hr', sub: poll.doublesTime || 'Doubles' },
                              { id: '2nd Hr', label: '2nd Hr', sub: poll.singlesTime || 'Singles' }
                            ] as const
                          ).map((opt) => {
                            const active = draft.availabilityWindow === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  updateFamilyDraft(player.id, { availabilityWindow: opt.id })
                                }
                                className={`min-h-[44px] px-2 py-2 rounded-xl border text-center transition ${
                                  active
                                    ? 'border-slate-900 shadow-xs'
                                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                                }`}
                                style={
                                  active
                                    ? { backgroundColor: THEME.dark900, color: THEME.accent400 }
                                    : undefined
                                }
                              >
                                <div className="text-xs font-black leading-tight">{opt.label}</div>
                                <div
                                  className={`text-[10px] font-semibold mt-0.5 truncate ${
                                    active ? 'text-slate-300' : 'text-slate-400'
                                  }`}
                                >
                                  {opt.sub}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {draft.noteOpen ? (
                      <label className="block space-y-1 pt-0.5">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                          <span>Note for Coach ({firstName})</span>
                          <span className="tabular-nums text-slate-400">{draft.note.length}/120</span>
                        </div>
                        <input
                          type="text"
                          maxLength={120}
                          value={draft.note}
                          onChange={(e) => updateFamilyDraft(player.id, { note: e.target.value })}
                          placeholder={
                            isPracticePoll
                              ? 'e.g., Arriving 15 min late or leaving at 4:30 PM'
                              : 'e.g., Arriving 10 min late or leaving after 1st hr'
                          }
                          className="w-full h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                        />
                      </label>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateFamilyDraft(player.id, { noteOpen: true })}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Add note for {firstName} (optional)</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {submitError && (
              <p
                role="alert"
                className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                {submitError}
              </p>
            )}

            <button
              type="button"
              disabled={!allFamilyChosen || isSubmitting}
              onClick={() => void handleSubmitFamily()}
              className={`w-full min-h-[52px] rounded-2xl text-[15px] font-black tracking-tight transition ${
                !allFamilyChosen || isSubmitting
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : 'shadow-md active:scale-[0.99]'
              }`}
              style={
                allFamilyChosen && !isSubmitting
                  ? { backgroundColor: THEME.dark900, color: THEME.accent400 }
                  : undefined
              }
            >
              {isSubmitting
                ? 'Saving…'
                : !allFamilyChosen
                  ? `Select Status for Each Player (${familyChosenCount}/${familyPlayers.length})`
                  : familyPlayers.length === 2
                    ? 'Confirm Both Players'
                    : `Confirm All ${familyPlayers.length} Players`}
            </button>
          </div>
        ) : !selectedPlayer ? (
          /* PRIVATE 1-TO-1 GUARD — NEVER EXPOSES OTHER PLAYERS */
          <div className="py-10 text-center space-y-4 my-auto">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-slate-100 border border-slate-200 text-slate-700 inline-flex items-center justify-center">
              <LinkIcon className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-black tracking-tight text-slate-900">
                {hasUnmatchedPreselect ? 'Player Not Found Yet' : 'Personal RSVP Link Needed'}
              </h2>
              <p className="text-sm font-medium text-slate-500 leading-relaxed max-w-xs mx-auto">
                {hasUnmatchedPreselect
                  ? 'If your coach just added your player, tap Refresh below. Otherwise, ask your coach to resend your personal RSVP link.'
                  : 'Each parent receives a private link just for their player. Please use the personal link your coach texted you.'}
              </p>
            </div>
            {hasUnmatchedPreselect && (
              <div className="pt-1">
                <button
                  type="button"
                  disabled={isRefreshingRoster}
                  onClick={() => void refreshPollFromServer()}
                  className="min-h-[44px] px-5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-slate-800 inline-flex items-center justify-center gap-2 disabled:opacity-50 transition"
                >
                  <RotateCcw className={`w-4 h-4 ${isRefreshingRoster ? 'animate-spin' : ''}`} />
                  <span>{isRefreshingRoster ? 'Refreshing…' : 'Refresh'}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          /* SINGLE-PLAYER 1-TO-1 FORM */
          <div className="space-y-5">
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-500">{selectedPlayer.name}</div>
              <h2 className="text-xl font-black tracking-tight text-slate-900 text-balance">
                Can {selectedFirstName} make it?
              </h2>
              {hasPriorReceipt && status && (
                <p className="text-xs font-semibold text-slate-500">
                  Saved response: {STATUS_LABELS[status]}
                </p>
              )}
            </div>

            {/* STATUS CHOICES */}
            <div
              className="space-y-2.5"
              role="radiogroup"
              aria-label={`Availability for ${selectedPlayer.name}`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={status === 'in'}
                onClick={() => setStatus('in')}
                className={`w-full min-h-[58px] px-4 py-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                  status === 'in'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                }`}
              >
                <div>
                  <div className="text-[15px] font-black">Yes, Playing (IN)</div>
                  <div className="text-xs font-medium text-slate-500">
                    {isPracticePoll ? 'Available for matchplay' : 'Available for this match'}
                  </div>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border-2 inline-flex items-center justify-center shrink-0 ${
                    status === 'in'
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : 'border-slate-300'
                  }`}
                >
                  {status === 'in' && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={status === 'out'}
                onClick={() => setStatus('out')}
                className={`w-full min-h-[58px] px-4 py-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                  status === 'out'
                    ? 'border-rose-500 bg-rose-50 text-rose-950 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                }`}
              >
                <div>
                  <div className="text-[15px] font-black">Can&apos;t Make It (OUT)</div>
                  <div className="text-xs font-medium text-slate-500">Unavailable this week</div>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border-2 inline-flex items-center justify-center shrink-0 ${
                    status === 'out'
                      ? 'border-rose-500 bg-rose-500 text-white'
                      : 'border-slate-300'
                  }`}
                >
                  {status === 'out' && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={status === 'pending'}
                onClick={() => setStatus('pending')}
                className={`w-full min-h-[58px] px-4 py-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                  status === 'pending'
                    ? 'border-amber-400 bg-amber-50 text-amber-950 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                }`}
              >
                <div>
                  <div className="text-[15px] font-black">Not Sure Yet</div>
                  <div className="text-xs font-medium text-slate-500">Still checking schedule</div>
                </div>
                <span
                  className={`w-6 h-6 rounded-full border-2 inline-flex items-center justify-center shrink-0 ${
                    status === 'pending'
                      ? 'border-amber-400 bg-amber-400 text-slate-900'
                      : 'border-slate-300'
                  }`}
                >
                  {status === 'pending' && <Check className="w-3.5 h-3.5" />}
                </span>
              </button>
            </div>

            {/* HOUR AVAILABILITY WINDOW WHEN IN (JTT ONLY) */}
            {status === 'in' && !isPracticePoll && (
              <div className="pt-1 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Which hours can {selectedFirstName} play?</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'full', label: 'Both Hours', sub: '1st & 2nd Hr' },
                      { id: '1st Hr', label: '1st Hr Only', sub: poll.doublesTime || 'Doubles' },
                      { id: '2nd Hr', label: '2nd Hr Only', sub: poll.singlesTime || 'Singles' }
                    ] as const
                  ).map((opt) => {
                    const active = availabilityWindow === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setAvailabilityWindow(opt.id)}
                        className={`min-h-[48px] px-2 py-2.5 rounded-xl border text-center transition ${
                          active
                            ? 'border-slate-900 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                        }`}
                        style={
                          active
                            ? { backgroundColor: THEME.dark900, color: THEME.accent400 }
                            : undefined
                        }
                      >
                        <div className="text-xs font-black leading-tight">{opt.label}</div>
                        <div
                          className={`text-[10px] font-semibold mt-0.5 truncate ${
                            active ? 'text-slate-300' : 'text-slate-400'
                          }`}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* COLLAPSIBLE NOTE FOR COACH */}
            {noteOpen ? (
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>Note for Coach (optional)</span>
                  <span className="tabular-nums text-slate-400">{note.length}/120</span>
                </div>
                <input
                  type="text"
                  maxLength={120}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    isPracticePoll
                      ? 'e.g., Arriving 15 min late or leaving at 4:30 PM'
                      : 'e.g., Arriving 10 min late or leaving right after 1st hr'
                  }
                  className="w-full h-[46px] rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                />
              </label>
            ) : (
              <button
                type="button"
                onClick={() => setNoteOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 py-1 transition"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Add a note for coach (optional)</span>
              </button>
            )}

            {submitError && (
              <p
                role="alert"
                className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                {submitError}
              </p>
            )}

            <button
              type="button"
              disabled={!status || isSubmitting}
              onClick={() => void handleSubmitSingle()}
              className={`w-full min-h-[52px] rounded-2xl text-[15px] font-black tracking-tight transition ${
                !status || isSubmitting
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  : 'shadow-md active:scale-[0.99]'
              }`}
              style={
                status && !isSubmitting
                  ? { backgroundColor: THEME.dark900, color: THEME.accent400 }
                  : undefined
              }
            >
              {isSubmitting ? 'Saving…' : hasPriorReceipt ? 'Update Response' : 'Confirm'}
            </button>
          </div>
        )}
      </main>
    </div>
  );

  if (isPreview) {
    return (
      <div
        className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-xs overflow-y-auto px-3 py-4 sm:py-8 flex items-start justify-center"
        role="dialog"
        aria-modal={true}
        aria-label="Parent RSVP Preview"
      >
        <div className="w-full max-w-lg space-y-2.5 my-auto">
          <div className="rounded-2xl bg-brand-navy text-white border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-lg">
            <div className="min-w-0 flex-1">
              <div
                className="text-xs font-black tracking-tight"
                style={{ color: THEME.accent400 }}
              >
                {effectiveGuestMode
                  ? 'Coach Preview · Reusable Guest Invite'
                  : 'Coach Preview · 1-to-1 Parent View'}
              </div>
              {previewOptions.length > 1 ? (
                <div className="mt-1 flex items-center gap-1.5">
                  <label htmlFor="rsvp-preview-player" className="text-[11px] font-semibold text-slate-300 shrink-0">
                    Viewing as:
                  </label>
                  <select
                    id="rsvp-preview-player"
                    value={currentPreviewOptionValue}
                    onChange={(e) => {
                      initializedPreselectKeyRef.current = '';
                      initializedGuestKeyRef.current = '';
                      setPreviewOptionId(e.target.value);
                    }}
                    className="min-w-0 max-w-[220px] h-7 rounded-lg bg-white/10 border border-white/15 px-2 text-xs font-bold text-white focus:outline-none focus:border-white/40"
                  >
                    {previewOptions.map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-slate-900 text-white">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="text-[11px] font-medium text-slate-300 truncate">
                  Private parent view — no login required
                </div>
              )}
            </div>
            {onClosePreview && (
              <button
                type="button"
                onClick={onClosePreview}
                aria-label="Close RSVP preview"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {cardContent}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-white sm:bg-slate-100 text-slate-900 flex flex-col sm:items-center sm:justify-center sm:px-4 sm:py-10">
      {cardContent}
    </div>
  );
}
