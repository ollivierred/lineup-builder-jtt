import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { THEME } from '../constants';
import type { AvailabilityWindow, PlayerStatus, RsvpPoll, RsvpResponse } from '../types';
import {
  extractStartClockFromText,
  formatSessionTimeRange,
  formatWarmupWindow
} from '../utils/practicePools';
import {
  fetchRsvpPollPublic,
  isValidRsvpPollToken,
  readParentRsvpReceipt,
  submitParentRsvpResponse
} from '../utils/rsvpSync';
import { CLUB_PRACTICE_TEAM_ID, sanitizeFirestoreId } from '../utils/storage';
import { Calendar, Check, ChevronRight, Clock, Lock, MessageSquare, RotateCcw, Search, TennisBall, X } from './Icons';
import { InlineMeta } from './InlineMeta';

interface ParentRsvpPageProps {
  pollId: string;
  preselectedPlayerId?: string;
  previewPoll?: RsvpPoll;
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
  previewPoll,
  onClosePreview
}: ParentRsvpPageProps) {
  const isPreview = Boolean(previewPoll);
  const [poll, setPoll] = useState<RsvpPoll | null>(previewPoll || null);
  const [loading, setLoading] = useState(!previewPoll);
  const [loadError, setLoadError] = useState('');

  // Single-player mode state
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [status, setStatus] = useState<PlayerStatus | null>(null);
  const [availabilityWindow, setAvailabilityWindow] = useState<AvailabilityWindow>('full');
  const [note, setNote] = useState('');
  const [submittedReceipt, setSubmittedReceipt] = useState<RsvpResponse | null>(null);

  // Multi-sibling family mode state
  const [familyPlayerIds, setFamilyPlayerIds] = useState<string[]>([]);
  const [familyDrafts, setFamilyDrafts] = useState<Record<string, FamilyPlayerDraft>>({});
  const [familyReceipts, setFamilyReceipts] = useState<RsvpResponse[] | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [receiptVersion, setReceiptVersion] = useState(0);
  const [playerSearch, setPlayerSearch] = useState('');
  const [isRefreshingRoster, setIsRefreshingRoster] = useState(false);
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

  const initFamilyMode = useCallback((ids: string[], activePollId: string) => {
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
  }, [isPreview]);

  const selectPlayer = useCallback(
    (playerId: string, activePollId = poll?.id || pollId) => {
      setFamilyPlayerIds([]);
      setFamilyReceipts(null);
      setSelectedPlayerId(playerId);
      setPlayerSearch('');
      setSubmitError('');
      setSubmittedReceipt(null);
      const existingReceipt = isPreview ? null : readParentRsvpReceipt(activePollId, playerId);
      if (existingReceipt) {
        setStatus(existingReceipt.status);
        setAvailabilityWindow(existingReceipt.availabilityWindow);
        setNote(existingReceipt.note);
      } else {
        setStatus(null);
        setAvailabilityWindow('full');
        setNote('');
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
    if (!poll || !preselectedPlayerId) return;
    const key = `${poll.id}:${preselectedPlayerId}`;
    if (initializedPreselectKeyRef.current === key) return;
    const requestedIds = parsePreselectedPlayerIds(preselectedPlayerId);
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
      const timer = setTimeout(() => {
        void refreshPollFromServer().finally(() => {
          setPreselectRefreshTick((n) => n + 1);
        });
      }, 1500);
      return () => clearTimeout(timer);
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
    preselectedPlayerId,
    isPreview,
    preselectRefreshTick,
    initFamilyMode,
    selectPlayer,
    refreshPollFromServer
  ]);

  const selectedPlayer = poll?.players.find((p) => p.id === selectedPlayerId) || null;
  const familyPlayers = poll
    ? familyPlayerIds
        .map((id) => poll.players.find((p) => p.id === id))
        .filter((p): p is RsvpPoll['players'][number] => Boolean(p))
    : [];
  const isFamilyMode = familyPlayers.length >= 2;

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
        return;
      }

      const saved = await submitParentRsvpResponse(poll.id, {
        playerId: selectedPlayer.id,
        status,
        availabilityWindow: cleanWindow,
        note: cleanNote
      });
      setSubmittedReceipt(saved);
      setReceiptVersion((v) => v + 1);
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
      setReceiptVersion((v) => v + 1);
    } catch (err) {
      setSubmitError(await classifySubmitError(err, poll.id));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPracticePoll = poll?.teamId === CLUB_PRACTICE_TEAM_ID;

  const sortedPlayers = useMemo(() => {
    if (!poll?.players) return [];
    return [...poll.players].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    );
  }, [poll?.players]);

  const filteredPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    if (!q) return sortedPlayers;
    return sortedPlayers.filter((p) => p.name.toLowerCase().includes(q));
  }, [sortedPlayers, playerSearch]);

  const timeItems = useMemo(() => {
    if (!poll) return [];
    if (isPracticePoll) {
      const start =
        (poll.startTime || '').trim() ||
        extractStartClockFromText(poll.checkInTime) ||
        '3:00 PM';
      const end = (poll.endTime || '').trim() || '5:00 PM';
      const timeWindow = formatSessionTimeRange(start, end);
      const warmup = formatWarmupWindow(poll.checkInTime);
      return [
        { label: 'Time', value: timeWindow },
        { label: 'Warmup', value: warmup }
      ].filter((item) => item.value.trim());
    }
    return [
      { label: 'Check-In', value: poll.checkInTime },
      { label: '1st Hr', value: poll.doublesTime },
      { label: '2nd Hr', value: poll.singlesTime }
    ].filter((item) => item.value.trim());
  }, [poll, isPracticePoll]);

  const familyChosenCount = familyPlayers.filter((p) => Boolean(familyDrafts[p.id]?.status)).length;
  const allFamilyChosen = isFamilyMode && familyChosenCount === familyPlayers.length;
  const allFamilyIn = isFamilyMode && familyPlayers.every((p) => familyDrafts[p.id]?.status === 'in');
  const allFamilyOut = isFamilyMode && familyPlayers.every((p) => familyDrafts[p.id]?.status === 'out');

  return (
    <div
      className={
        isPreview
          ? 'fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs overflow-y-auto px-3 py-4 sm:py-8 flex items-start justify-center'
          : 'min-h-dvh bg-canvas-light text-slate-900 px-3.5 py-5 sm:py-10 flex items-start justify-center'
      }
      role={isPreview ? 'dialog' : undefined}
      aria-modal={isPreview ? true : undefined}
      aria-label={isPreview ? 'Parent RSVP Preview' : undefined}
    >
      <div className="w-full max-w-md space-y-3 my-auto">
        {isPreview && (
          <div className="rounded-2xl bg-brand-navy text-white border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wider" style={{ color: THEME.accent400 }}>
                Coach Preview
              </div>
              <div className="text-[11px] font-medium text-slate-300 truncate">
                Live parent view — no login required
              </div>
            </div>
            {onClosePreview && (
              <button
                type="button"
                onClick={onClosePreview}
                aria-label="Close RSVP preview"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="rounded-3xl bg-white text-slate-900 shadow-xl border border-slate-200/80 overflow-hidden">
          {/* CLUBHOUSE HEADER */}
          <div
            className="px-5 pt-5 pb-5 text-white"
            style={{ backgroundColor: THEME.dark900 }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 min-w-0">
                <span
                  className="w-7 h-7 rounded-xl inline-flex items-center justify-center shrink-0"
                  style={{ backgroundColor: THEME.accent400, color: THEME.accentText }}
                >
                  <TennisBall className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-300 truncate">
                  Court Captain · RSVP
                </span>
              </div>
              {poll &&
                (isPracticePoll ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider shrink-0 bg-teal-400/15 text-teal-200 border border-teal-400/30">
                    Matchplay
                  </span>
                ) : (
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider shrink-0"
                    style={{ backgroundColor: 'rgba(196, 230, 45, 0.16)', color: THEME.accent400 }}
                  >
                    {poll.homeAway}
                  </span>
                ))}
            </div>

            {poll && (
              <div className="mt-3.5 space-y-1.5">
                <h1 className="text-xl font-black tracking-tight leading-tight break-words">
                  {isPracticePoll ? poll.opponent.trim() || 'Club Matchplay' : poll.teamName}
                </h1>
                {!isPracticePoll && (
                  <p className="text-sm font-bold text-slate-200 break-words">
                    {poll.opponent.trim() ? `vs ${poll.opponent.trim()}` : 'Weekly JTT Match'}
                  </p>
                )}
                {(poll.date.trim() || poll.location.trim()) && (
                  <div className="flex items-start gap-1.5 pt-0.5 text-xs font-semibold text-slate-300">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <InlineMeta
                      parts={[poll.date.trim(), poll.location.trim()]}
                      className="leading-snug tabular-nums"
                    />
                  </div>
                )}

                {timeItems.length > 0 && (
                  <div
                    className={`mt-3 pt-3 border-t border-white/10 grid gap-2 ${
                      timeItems.length === 3
                        ? 'grid-cols-3'
                        : timeItems.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-1'
                    }`}
                  >
                    {timeItems.map((item) => (
                      <div
                        key={item.label}
                        className="rounded-xl bg-white/8 border border-white/8 px-3 py-2 text-center"
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {item.label}
                        </div>
                        <div className="text-xs font-extrabold text-white tabular-nums mt-0.5 whitespace-nowrap">
                          {item.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* BODY */}
          <div className="p-5">
            {loading ? (
              <div className="py-10 text-center space-y-2">
                <div className="w-6 h-6 mx-auto rounded-full border-2 border-slate-300 border-t-slate-900 animate-spin" />
                <p className="text-sm font-semibold text-slate-500">
                  {isPracticePoll ? 'Loading matchplay details…' : 'Loading match details…'}
                </p>
              </div>
            ) : loadError || !poll ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-base font-extrabold text-slate-900">RSVP Link Unavailable</p>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  {loadError || 'This RSVP link could not be found.'}
                </p>
              </div>
            ) : !poll.isOpen ? (
              <div className="py-6 text-center space-y-2.5">
                <div className="w-11 h-11 mx-auto rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 inline-flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <p className="text-base font-extrabold text-slate-900">RSVPs Closed</p>
                <p className="text-sm font-medium text-slate-500 leading-relaxed">
                  {isPracticePoll
                    ? 'Availability is locked for this week. Text your coach if plans changed.'
                    : 'Availability is locked for this match. Text your coach if plans changed.'}
                </p>
              </div>
            ) : familyReceipts && isFamilyMode ? (
              /* MULTI-SIBLING CONFIRMATION SCREEN */
              <div className="py-3 space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 inline-flex items-center justify-center">
                    <Check className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-black tracking-tight text-slate-900">
                    {isPreview ? 'Preview Responses Recorded' : 'Players Confirmed!'}
                  </h2>
                  <p className="text-sm font-medium text-slate-600">
                    {isPreview
                      ? 'In live mode, this updates your Check-In tab immediately.'
                      : 'Your coach has been updated automatically.'}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200 divide-y divide-slate-200 overflow-hidden">
                  {familyPlayers.map((player) => {
                    const rec = familyReceipts.find((r) => r.playerId === player.id);
                    if (!rec) return null;
                    return (
                      <div key={player.id} className="p-3.5 space-y-1.5 text-sm">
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
                              ? 'Available Both Hours'
                              : `${rec.availabilityWindow} Only`}
                          </div>
                        )}
                        {rec.note && (
                          <p className="text-xs font-medium text-slate-700 bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5 break-words">
                            Note: {rec.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3.5 py-2.5 text-center">
                  <p className="text-xs font-bold text-emerald-900">
                    {isPreview
                      ? 'Preview done — tap Close Preview to return to your team.'
                      : "You're all set — you can close this tab or switch back to your messages."}
                  </p>
                </div>

                {isPreview && onClosePreview && (
                  <button
                    type="button"
                    onClick={onClosePreview}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-black tracking-tight shadow-sm transition active:scale-[0.99]"
                    style={{ backgroundColor: THEME.dark900, color: THEME.accent400 }}
                  >
                    Close Preview
                  </button>
                )}

                <div className="pt-1 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError('');
                      setFamilyReceipts(null);
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition"
                  >
                    Change Responses
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFamilyReceipts(null);
                      setFamilyPlayerIds([]);
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition"
                  >
                    Confirm Another Player
                  </button>
                </div>
              </div>
            ) : submittedReceipt && selectedPlayer ? (
              /* SINGLE-PLAYER CONFIRMATION SCREEN */
              <div className="py-3 space-y-5">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 inline-flex items-center justify-center">
                    <Check className="w-6 h-6" />
                  </div>
                  <h2 className="text-lg font-black tracking-tight text-slate-900">
                    {isPreview ? 'Preview Response Recorded' : 'Player Confirmed!'}
                  </h2>
                  <p className="text-sm font-medium text-slate-600">
                    {isPreview
                      ? 'In live mode, this updates your Check-In tab immediately.'
                      : 'Your coach has been updated automatically.'}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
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
                    <div className="pt-2 border-t border-slate-200">
                      <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                        Note for Coach
                      </span>
                      <p className="mt-0.5 text-sm font-medium text-slate-700 break-words">
                        {submittedReceipt.note}
                      </p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3.5 py-2.5 text-center">
                  <p className="text-xs font-bold text-emerald-900">
                    {isPreview
                      ? 'Preview done — tap Close Preview to return to your team.'
                      : "You're all set — you can close this tab or switch back to your messages."}
                  </p>
                </div>

                {isPreview && onClosePreview && (
                  <button
                    type="button"
                    onClick={onClosePreview}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-black tracking-tight shadow-sm transition active:scale-[0.99]"
                    style={{ backgroundColor: THEME.dark900, color: THEME.accent400 }}
                  >
                    Close Preview
                  </button>
                )}

                <div className="pt-1 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError('');
                      setSubmittedReceipt(null);
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition"
                  >
                    Change Response
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedReceipt(null);
                      setSelectedPlayerId('');
                      setStatus(null);
                      setNote('');
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition"
                  >
                    Confirm Another Player
                  </button>
                </div>
              </div>
            ) : isFamilyMode ? (
              /* MULTI-SIBLING FAMILY FORM */
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                      Family Availability
                    </div>
                    <h2 className="text-lg font-black tracking-tight text-slate-900">
                      Responding for {familyPlayers.length} Players
                    </h2>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      Pick availability for each player below — one, {familyPlayers.length === 2 ? 'both' : 'all'}, or none.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFamilyPlayerIds([]);
                      setSubmitError('');
                    }}
                    className="text-xs font-extrabold text-slate-500 hover:text-slate-900 underline underline-offset-2 shrink-0 pt-1"
                  >
                    Full roster
                  </button>
                </div>

                {/* QUICK FAMILY SHORTCUTS */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAllFamilyStatus('in')}
                    className={`min-h-[38px] px-3 py-2 rounded-xl border text-xs font-extrabold transition active:scale-[0.99] ${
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
                    className={`min-h-[38px] px-3 py-2 rounded-xl border text-xs font-extrabold transition active:scale-[0.99] ${
                      allFamilyOut
                        ? 'border-rose-500 bg-rose-50 text-rose-900'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    {familyPlayers.length === 2 ? 'Neither (OUT)' : 'None (OUT)'}
                  </button>
                </div>

                {/* PER-SIBLING CARDS */}
                <div className="space-y-3">
                  {familyPlayers.map((player) => {
                    const draft = familyDrafts[player.id] || {
                      status: null,
                      availabilityWindow: 'full' as AvailabilityWindow,
                      note: '',
                      noteOpen: false
                    };
                    const firstName = player.name.trim().split(/\s+/)[0] || player.name;

                    return (
                      <div
                        key={player.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[15px] font-black tracking-tight text-slate-900 truncate">
                            {player.name}
                          </h3>
                          <span
                            className={`text-[11px] font-extrabold shrink-0 ${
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
                          className="grid grid-cols-3 gap-1.5"
                          role="radiogroup"
                          aria-label={`Availability for ${player.name}`}
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={draft.status === 'in'}
                            onClick={() => updateFamilyDraft(player.id, { status: 'in' })}
                            className={`min-h-[44px] px-2 py-2 rounded-xl border-2 text-xs font-black transition ${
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
                            className={`min-h-[44px] px-2 py-2 rounded-xl border-2 text-xs font-black transition ${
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
                            className={`min-h-[44px] px-2 py-2 rounded-xl border-2 text-xs font-black transition ${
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
                            <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              <Clock className="w-3 h-3 text-slate-400" />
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
                                    className={`px-2 py-2 rounded-xl border text-center transition ${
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
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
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
                              className="w-full h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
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
                  <p role="alert" className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {submitError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!allFamilyChosen || isSubmitting}
                  onClick={() => void handleSubmitFamily()}
                  className={`w-full min-h-[48px] rounded-2xl text-sm font-black tracking-tight transition ${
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
              /* ROSTER PICKER */
              <div className="space-y-3" data-receipt-version={receiptVersion}>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black tracking-tight text-slate-900">
                      Select Your Player
                    </h2>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">
                      Tap your player to mark availability.
                    </p>
                  </div>
                  {sortedPlayers.length > 0 && (
                    <span className="text-[11px] font-bold text-slate-400 tabular-nums shrink-0">
                      {sortedPlayers.length} {sortedPlayers.length === 1 ? 'player' : 'players'}
                    </span>
                  )}
                </div>

                {sortedPlayers.length >= 8 && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.target.value)}
                      placeholder="Search player name…"
                      aria-label="Search player name"
                      className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50/80 pl-10 pr-9 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-900 transition"
                    />
                    {playerSearch && (
                      <button
                        type="button"
                        onClick={() => setPlayerSearch('')}
                        aria-label="Clear search"
                        className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 inline-flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {sortedPlayers.length === 0 ? (
                  <p className="py-6 text-center text-sm font-medium text-slate-500">
                    No players listed yet.
                  </p>
                ) : filteredPlayers.length === 0 ? (
                  <p className="py-6 text-center text-sm font-medium text-slate-500">
                    No players match &ldquo;{playerSearch.trim()}&rdquo;.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                    {filteredPlayers.map((player) => {
                      const receipt = isPreview ? null : readParentRsvpReceipt(poll.id, player.id);
                      return (
                        <button
                          key={player.id}
                          type="button"
                          onClick={() => selectPlayer(player.id)}
                          className="w-full min-h-[48px] px-4 py-3 text-left bg-white hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between gap-3 transition"
                        >
                          <span className="text-[15px] font-extrabold text-slate-900 truncate">
                            {player.name}
                          </span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            {receipt && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                  receipt.status === 'in'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : receipt.status === 'out'
                                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {receipt.status === 'in'
                                  ? isPracticePoll || receipt.availabilityWindow === 'full'
                                    ? 'IN'
                                    : `IN · ${receipt.availabilityWindow}`
                                  : receipt.status === 'out'
                                    ? 'OUT'
                                    : 'Not Sure'}
                              </span>
                            )}
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {!isPreview && (
                  <div className="pt-1 flex justify-center">
                    <button
                      type="button"
                      disabled={isRefreshingRoster}
                      onClick={() => void refreshPollFromServer()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-50 transition"
                    >
                      <RotateCcw className={`w-3.5 h-3.5 ${isRefreshingRoster ? 'animate-spin' : ''}`} />
                      <span>
                        {isRefreshingRoster
                          ? 'Checking for newly added players…'
                          : "Don't see your player? Refresh roster"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* SINGLE-PLAYER FORM */
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                      Responding For
                    </div>
                    <h2 className="text-lg font-black tracking-tight text-slate-900 break-words">
                      {selectedPlayer.name}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlayerId('');
                      setSubmitError('');
                    }}
                    className="text-xs font-extrabold text-slate-500 hover:text-slate-900 underline underline-offset-2 shrink-0 pt-1"
                  >
                    Switch player
                  </button>
                </div>

                {/* STATUS CHOICES */}
                <div className="space-y-2.5" role="radiogroup" aria-label={`Availability for ${selectedPlayer.name}`}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={status === 'in'}
                    onClick={() => setStatus('in')}
                    className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition ${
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
                    className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition ${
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
                    className={`w-full min-h-[54px] px-4 py-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition ${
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
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Which hours can they play?</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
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
                            className={`px-2 py-2.5 rounded-xl border text-center transition ${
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

                {/* OPTIONAL NOTE */}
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
                    className="w-full h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900"
                  />
                </label>

                {submitError && (
                  <p role="alert" className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {submitError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!status || isSubmitting}
                  onClick={() => void handleSubmitSingle()}
                  className={`w-full min-h-[48px] rounded-2xl text-sm font-black tracking-tight transition ${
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
                  {isSubmitting ? 'Saving…' : 'Confirm'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
