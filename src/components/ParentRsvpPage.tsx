import { useEffect, useState } from 'react';
import { THEME } from '../constants';
import type { AvailabilityWindow, PlayerStatus, RsvpPoll, RsvpResponse } from '../types';
import {
  fetchRsvpPollPublic,
  isValidRsvpPollToken,
  readParentRsvpReceipt,
  submitParentRsvpResponse
} from '../utils/rsvpSync';
import { Calendar, Check, ChevronRight, Clock, Lock, TennisBall, X } from './Icons';

interface ParentRsvpPageProps {
  pollId: string;
  preselectedPlayerId?: string;
  previewPoll?: RsvpPoll;
  onClosePreview?: () => void;
}

const STATUS_LABELS: Record<PlayerStatus, string> = {
  in: 'Playing (IN)',
  out: "Can't Make It (OUT)",
  pending: 'Not Sure Yet'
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
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [status, setStatus] = useState<PlayerStatus | null>(null);
  const [availabilityWindow, setAvailabilityWindow] = useState<AvailabilityWindow>('full');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedReceipt, setSubmittedReceipt] = useState<RsvpResponse | null>(null);
  const [receiptVersion, setReceiptVersion] = useState(0);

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
          setLoadError('This RSVP link is no longer active. Please ask your coach for a new link.');
        } else {
          setPoll(loaded);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Unable to load match RSVP right now. Please check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pollId, previewPoll]);

  useEffect(() => {
    if (!poll || !preselectedPlayerId) return;
    if (poll.players.some((p) => p.id === preselectedPlayerId)) {
      selectPlayer(preselectedPlayerId, poll.id);
    }
  }, [poll, preselectedPlayerId]);

  const selectPlayer = (playerId: string, activePollId = poll?.id || pollId) => {
    setSelectedPlayerId(playerId);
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
  };

  const selectedPlayer = poll?.players.find((p) => p.id === selectedPlayerId) || null;

  const handleSubmit = async () => {
    if (!poll || !selectedPlayer || !status || isSubmitting) return;
    setSubmitError('');
    setIsSubmitting(true);

    try {
      const cleanWindow: AvailabilityWindow = status === 'in' ? availabilityWindow : 'full';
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
    } catch {
      setSubmitError('Could not save your response. The coach may have closed this RSVP link.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const timeItems = poll
    ? [
        { label: 'Check-In', value: poll.checkInTime },
        { label: '1st Hr', value: poll.doublesTime },
        { label: '2nd Hr', value: poll.singlesTime }
      ].filter((item) => item.value.trim())
    : [];

  return (
    <div
      className={
        isPreview
          ? 'fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-xs overflow-y-auto px-3 py-4 sm:py-8 flex items-start justify-center'
          : 'min-h-dvh bg-[#F3F5F8] text-slate-900 px-3.5 py-5 sm:py-10 flex items-start justify-center'
      }
      role={isPreview ? 'dialog' : undefined}
      aria-modal={isPreview ? true : undefined}
      aria-label={isPreview ? 'Parent RSVP Preview' : undefined}
    >
      <div className="w-full max-w-md space-y-3.5 my-auto">
        {isPreview && (
          <div className="rounded-2xl bg-[#0B192C] text-white border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wider" style={{ color: THEME.accent400 }}>
                Coach Preview
              </div>
              <div className="text-[11px] font-medium text-slate-300 truncate">
                Exact view parents open — no login required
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
                <span className="text-xs font-extrabold uppercase tracking-[0.14em] text-slate-300 truncate">
                  JTT Match RSVP
                </span>
              </div>
              {poll && (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider shrink-0"
                  style={{ backgroundColor: 'rgba(196, 230, 45, 0.16)', color: THEME.accent400 }}
                >
                  {poll.homeAway}
                </span>
              )}
            </div>

            {poll && (
              <div className="mt-3.5 space-y-1.5">
                <h1 className="text-xl font-black tracking-tight leading-tight break-words">
                  {poll.teamName}
                </h1>
                <p className="text-sm font-bold text-slate-200 break-words">
                  {poll.opponent.trim() ? `vs ${poll.opponent.trim()}` : 'Weekly JTT Match'}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs font-semibold text-slate-300">
                  {poll.date.trim() && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{poll.date.trim()}</span>
                    </span>
                  )}
                  {poll.location.trim() && (
                    <span className="truncate">{poll.location.trim()}</span>
                  )}
                </div>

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
                      <div key={item.label} className="rounded-xl bg-white/8 px-2.5 py-2 text-center">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {item.label}
                        </div>
                        <div className="text-xs font-extrabold text-white tabular-nums mt-0.5">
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
                <p className="text-sm font-semibold text-slate-500">Loading match details…</p>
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
                  Your coach has locked availability for this match. Please text your coach directly if your plans changed.
                </p>
              </div>
            ) : submittedReceipt && selectedPlayer ? (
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
                  {submittedReceipt.status === 'in' && (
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
                      ? 'Preview complete — tap Close Preview below to return to your team.'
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
                    onClick={() => setSubmittedReceipt(null)}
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
            ) : !selectedPlayer ? (
              <div className="space-y-3.5" data-receipt-version={receiptVersion}>
                <div>
                  <h2 className="text-base font-black tracking-tight text-slate-900">
                    Select Your Player
                  </h2>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    Tap a name below to mark availability — no login needed.
                  </p>
                </div>

                {poll.players.length === 0 ? (
                  <p className="py-6 text-center text-sm font-medium text-slate-500">
                    No players listed on this team yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                    {poll.players.map((player) => {
                      const receipt = isPreview ? null : readParentRsvpReceipt(poll.id, player.id);
                      return (
                        <button
                          key={player.id}
                          type="button"
                          onClick={() => selectPlayer(player.id)}
                          className="w-full px-4 py-3.5 text-left bg-white hover:bg-slate-50 active:bg-slate-100 flex items-center justify-between gap-3 transition"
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
                                  ? receipt.availabilityWindow === 'full'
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
              </div>
            ) : (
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
                      <div className="text-xs font-medium text-slate-500">Available for this match</div>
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

                {/* HOUR AVAILABILITY WINDOW WHEN IN */}
                {status === 'in' && (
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
                    placeholder="e.g., Arriving 10 min late or leaving right after 1st hr"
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
                  onClick={() => void handleSubmit()}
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
