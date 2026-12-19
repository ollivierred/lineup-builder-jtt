import { useEffect, useRef, useState } from 'react';
import type {
  AppTheme,
  CheckInSubTab,
  CheckInTextMode,
  RsvpPoll,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../../types';
import {
  buildMatchplayGuestInviteMessage,
  buildPersonalizedCheckInMessage,
  getPlayerPhones,
  groupPlayersByHousehold,
  hasPlayerNameTag,
  isTeamInPracticeMode
} from '../../utils/teamHelpers';
import { DesktopSmsBridgeControl } from '../DesktopSmsBridgeControl';
import { Copy, Eye, LinkIcon, Lock, MoreHorizontal, Phone, RefreshCw, Unlock } from '../Icons';
import { HighlightedMessagePreview, MessageLockNotice, PlayerTextRows } from '../MessageTools';

interface CheckInMessagesSectionProps {
  activeTeam: Team;
  checkInTextMode: CheckInTextMode;
  setCheckInTextMode: (mode: CheckInTextMode) => void;
  setCheckInSubTab: (tab: CheckInSubTab) => void;
  pendingCount: number;
  activeCheckInMessage: string;
  activeCheckInTemplate: string;
  isDetailsLocked: boolean;
  onLockDetails: () => void;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isCloudSignedIn: boolean;
  activeRsvpPoll: RsvpPoll | null;
  rsvpResponseCount: number;
  isRsvpBusy: boolean;
  onCreateRsvpLink: () => void;
  onToggleRsvpOpen: () => void;
  onPrepareRsvpSend: () => void;
  onPreviewRsvp: () => void;
  getPlayerRsvpUrl: (playerIdOrIds: string | string[]) => string;
  guestRsvpUrl?: string;
  isWorkspaceOwner: boolean;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function CheckInMessagesSection({
  activeTeam,
  checkInTextMode,
  setCheckInTextMode,
  setCheckInSubTab,
  pendingCount,
  activeCheckInMessage,
  activeCheckInTemplate,
  isDetailsLocked,
  onLockDetails,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  isCloudSignedIn,
  activeRsvpPoll,
  rsvpResponseCount,
  isRsvpBusy,
  onCreateRsvpLink,
  onToggleRsvpOpen,
  onPrepareRsvpSend,
  onPreviewRsvp,
  getPlayerRsvpUrl,
  guestRsvpUrl = '',
  isWorkspaceOwner,
  showToast,
  isDarkMode,
  theme,
  ui
}: CheckInMessagesSectionProps) {
  const { cardSurface, mutedSurface, subtleText, dividerClass, borderLineClass, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const rsvpMenuRef = useRef<HTMLDivElement | null>(null);
  const [textedKeys, setTextedKeys] = useState<Set<string>>(() => new Set());
  const [isRsvpMenuOpen, setIsRsvpMenuOpen] = useState(false);

  useEffect(() => {
    setTextedKeys(new Set());
    setIsRsvpMenuOpen(false);
  }, [activeTeam.id]);

  useEffect(() => {
    if (!isRsvpMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rsvpMenuRef.current && !rsvpMenuRef.current.contains(e.target as Node)) {
        setIsRsvpMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsRsvpMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isRsvpMenuOpen]);

  const markHouseholdTexted = (entryKey: string) => {
    onPrepareRsvpSend();
    const ids = entryKey.split(',').filter(Boolean);
    setTextedKeys((prev) => {
      let changed = false;
      const next = new Set(prev);
      ids.forEach((pid) => {
        const key = `${checkInTextMode}:${pid}`;
        if (!next.has(key)) {
          next.add(key);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  };

  const targetPlayers =
    checkInTextMode === 'followup'
      ? activeTeam.players.filter((p) => p.status === 'pending')
      : activeTeam.players;
  const householdGroups = groupPlayersByHousehold(targetPlayers);
  const targetPlayersWithPhones = householdGroups;
  const missingPhoneCount = targetPlayers.filter(
    (p) => p.status === 'pending' && getPlayerPhones(p).length === 0
  ).length;
  const hasActiveRsvp = Boolean(activeTeam.rsvpPollId);
  const isRsvpOpen = hasActiveRsvp && activeRsvpPoll?.isOpen !== false;
  const templateUsesPlayerName = hasPlayerNameTag(activeCheckInTemplate) || isRsvpOpen;
  const guestInviteMessage =
    isPractice && guestRsvpUrl
      ? buildMatchplayGuestInviteMessage(activeTeam, guestRsvpUrl)
      : '';
  const canSendGuestInvite = Boolean(isPractice && isDetailsLocked && isRsvpOpen && guestRsvpUrl);

  const contactEntries = householdGroups.map((group) => {
    const pendingMembers = group.players.filter((p) => p.status === 'pending');
    const inInGroup = group.players.filter((p) => p.status === 'in').length;
    const outInGroup = group.players.filter((p) => p.status === 'out').length;
    const allResponded = pendingMembers.length === 0;
    const allOut = outInGroup === group.players.length;
    const allIn = inInGroup === group.players.length;
    const namePlayers = pendingMembers.length > 0 ? pendingMembers : group.players;
    const rsvpIds =
      group.players.length > 1
        ? group.players.map((p) => p.id)
        : group.players[0].id;

    let statusNote: string | undefined;
    let statusTone: 'default' | 'in' | 'out' = 'default';
    if (allIn) {
      statusNote = 'IN';
      statusTone = 'in';
    } else if (allOut) {
      statusNote = 'OUT';
      statusTone = 'out';
    } else if (inInGroup > 0 && outInGroup > 0) {
      statusNote = `${inInGroup} IN · ${outInGroup} OUT`;
      statusTone = 'in';
    } else if (inInGroup > 0) {
      statusNote = `${inInGroup} IN`;
      statusTone = 'in';
    } else if (outInGroup > 0) {
      statusNote = `${outInGroup} OUT`;
      statusTone = 'out';
    } else if (group.players.length > 1) {
      statusNote = `${group.players.length} players`;
    }

    const disabledReason = allIn
      ? group.players.length > 1
        ? 'All players in household are already marked IN'
        : 'Player is already marked IN'
      : allOut
        ? group.players.length > 1
          ? 'All players in household are marked OUT'
          : 'Player is marked OUT'
        : allResponded
          ? 'All players in household have responded'
          : undefined;

    return {
      entryKey: group.id,
      displayName: group.displayName,
      player: group.players[0],
      players: group.players,
      phones: group.phones,
      message: buildPersonalizedCheckInMessage(
        activeCheckInTemplate,
        activeTeam,
        namePlayers.map((p) => p.name),
        isRsvpOpen ? getPlayerRsvpUrl(rsvpIds) : undefined
      ),
      wasSent: group.players.every((p) => textedKeys.has(`${checkInTextMode}:${p.id}`)),
      disabled: allResponded,
      disabledReason,
      statusNote,
      statusTone
    };
  });

  return (
    <div
      className={`lg:flex-1 min-w-0 grid grid-cols-1 phone-landscape:grid-cols-2 lg:grid-cols-12 gap-3.5 md:gap-4 phone-landscape:gap-3 lg:gap-0 lg:divide-x ${dividerClass} ${
        isDarkMode ? 'lg:bg-surface-dark-deep' : 'lg:bg-white'
      }`}
    >
      <section
        className={`lg:col-span-5 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-6 xl:p-8 ${cardSurface} lg:bg-transparent`}
      >
        <div className="flex flex-col gap-3.5 phone-landscape:gap-2.5 lg:sticky lg:top-6">
        <div className="flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-black tracking-tight">Check-In Messages</h2>
            <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
              {checkInTextMode === 'initial'
                ? 'Availability check-in text for parents'
                : `Follow-up reminder for ${pendingCount} pending player${pendingCount === 1 ? '' : 's'}`}
            </p>
          </div>
          <button
            type="button"
            aria-disabled={!isWorkspaceOwner || undefined}
            title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
            onClick={() => {
              setSettingsTemplateTab(checkInTextMode === 'followup' ? 'followup' : 'availability');
              openSettingsModal('templates');
            }}
            {...btnProps(
              'secondary',
              'sm',
              `shrink-0${!isWorkspaceOwner ? ' opacity-45 cursor-not-allowed' : ''}`
            )}
          >
            {isPractice ? 'Edit Preset' : 'Edit Template'}
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Check-in message type"
          className={`shrink-0 grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={checkInTextMode === 'initial'}
            onClick={() => setCheckInTextMode('initial')}
            {...segmentedTabProps(checkInTextMode === 'initial', 'py-2 text-sm')}
          >
            Availability
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={checkInTextMode === 'followup'}
            onClick={() => setCheckInTextMode('followup')}
            {...segmentedTabProps(checkInTextMode === 'followup', 'py-2 text-sm tabular-nums')}
          >
            Follow-Up ({pendingCount})
          </button>
        </div>

        {!isDetailsLocked && (
          <MessageLockNotice
            message={
              isPractice
                ? 'Mark Matchplay Details ready to enable sending and copying.'
                : 'Mark Match Details ready to enable sending and copying.'
            }
            actions={[
              ...(isWorkspaceOwner
                ? [
                    {
                      label: 'Mark Ready',
                      onClick: onLockDetails,
                      primary: true
                    }
                  ]
                : []),
              {
                label: 'Review',
                onClick: () => setCheckInSubTab('details')
              }
            ]}
            isDarkMode={isDarkMode}
          />
        )}

        {/* ONE-TO-ONE PERSONAL RSVP LINKS BAR */}
        <div className={`rounded-xl border p-3.5 space-y-3 shrink-0 ${mutedSurface}`}>
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <LinkIcon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span className="text-sm font-extrabold tracking-tight truncate">
                  Personal RSVP Links
                </span>
              </div>
              <p className={`text-xs font-medium mt-0.5 leading-snug tabular-nums ${subtleText}`}>
                {!isCloudSignedIn
                  ? 'Sign in with Google to attach private 1-to-1 RSVP links.'
                  : hasActiveRsvp
                    ? isRsvpOpen
                      ? `${rsvpResponseCount}/${activeTeam.players.length} responded · Private link auto-attached per parent`
                      : `${rsvpResponseCount}/${activeTeam.players.length} responded · Links paused`
                    : isPractice
                      ? 'Each parent gets a private IN/OUT link — no login needed.'
                      : 'Each parent gets a private IN/OUT/hours link — no login needed.'}
              </p>
            </div>

            {!isCloudSignedIn ? (
              <button
                type="button"
                onClick={() => openSettingsModal('sync')}
                className={`h-9 px-3 rounded-xl border text-xs font-extrabold shrink-0 transition active:scale-[0.98] ${
                  isDarkMode
                    ? 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
                    : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                }`}
              >
                Sign In
              </button>
            ) : !hasActiveRsvp ? (
              <button
                type="button"
                disabled={isRsvpBusy}
                aria-disabled={!isWorkspaceOwner || undefined}
                title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                onClick={onCreateRsvpLink}
                className={`h-9 px-3.5 rounded-xl text-xs font-extrabold shrink-0 shadow-sm transition disabled:opacity-50 ${
                  !isWorkspaceOwner
                    ? isDarkMode
                      ? 'bg-slate-800 border border-slate-700 text-slate-300 opacity-45 cursor-not-allowed shadow-none'
                      : 'bg-slate-100 border border-slate-200 text-slate-600 opacity-45 cursor-not-allowed shadow-none'
                    : 'active:scale-[0.98]'
                }`}
                style={
                  isWorkspaceOwner
                    ? isDarkMode
                      ? { backgroundColor: theme.accent400, color: theme.accentText }
                      : { backgroundColor: theme.dark900, color: theme.accent400 }
                    : undefined
                }
              >
                {isRsvpBusy ? 'Enabling…' : 'Enable Links'}
              </button>
            ) : (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isRsvpBusy}
                  aria-disabled={!isWorkspaceOwner || undefined}
                  onClick={onToggleRsvpOpen}
                  aria-pressed={isRsvpOpen}
                  aria-label={isRsvpOpen ? 'Disable RSVP link' : 'Enable RSVP link'}
                  title={
                    !isWorkspaceOwner
                      ? 'Head Coach only'
                      : isRsvpOpen
                        ? 'Tap to disable RSVP link'
                        : 'Tap to enable RSVP link'
                  }
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition disabled:opacity-50 ${
                    !isWorkspaceOwner ? 'opacity-45 cursor-not-allowed' : 'active:scale-[0.97]'
                  } ${
                    isRsvpOpen
                      ? isDarkMode
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100/80'
                      : isDarkMode
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                        : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isRsvpOpen ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span>{isRsvpOpen ? 'Live' : 'Disabled'}</span>
                </button>

                <div ref={rsvpMenuRef} className="relative">
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner || undefined}
                    title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                    onClick={() => {
                      if (!isWorkspaceOwner) {
                        showToast?.('Head Coach only');
                        return;
                      }
                      setIsRsvpMenuOpen((v) => !v);
                    }}
                    aria-expanded={isRsvpMenuOpen}
                    aria-label="More RSVP link options"
                    className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center transition ${
                      !isWorkspaceOwner ? 'opacity-45 cursor-not-allowed' : ''
                    } ${
                      isRsvpMenuOpen
                        ? isDarkMode
                          ? 'bg-slate-800 border-slate-600 text-white'
                          : 'bg-slate-200 border-slate-300 text-slate-900'
                        : isDarkMode
                          ? 'bg-slate-900/70 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {isRsvpMenuOpen && (
                    <div
                      role="menu"
                      className={`absolute right-0 top-full mt-1.5 z-30 w-52 rounded-xl border p-1 shadow-xl ${
                        isDarkMode
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={isRsvpBusy}
                        onClick={() => {
                          setIsRsvpMenuOpen(false);
                          onToggleRsvpOpen();
                        }}
                        className={`w-full px-3 py-2 rounded-lg text-left text-xs font-bold flex items-center gap-2 transition disabled:opacity-50 ${
                          isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                        }`}
                      >
                        {isRsvpOpen ? <Lock className="w-3.5 h-3.5 shrink-0" /> : <Unlock className="w-3.5 h-3.5 shrink-0" />}
                        <span>{isRsvpOpen ? 'Disable Links' : 'Enable Links'}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={isRsvpBusy}
                        onClick={() => {
                          setIsRsvpMenuOpen(false);
                          onCreateRsvpLink();
                        }}
                        className={`w-full px-3 py-2 rounded-lg text-left flex items-start gap-2 transition disabled:opacity-50 ${
                          isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-tight">Reset RSVP Links</div>
                          <div className={`text-[11px] font-medium mt-0.5 ${subtleText}`}>
                            Starts fresh for a new week
                          </div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {isCloudSignedIn && hasActiveRsvp && (
            <button
              type="button"
              onClick={onPreviewRsvp}
              className={`w-full h-10 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] ${
                isDarkMode
                  ? 'bg-slate-900/80 border-slate-700 text-slate-100 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Preview Parent View</span>
            </button>
          )}

          {isPractice && isCloudSignedIn && hasActiveRsvp && guestRsvpUrl && (
            <div className={`pt-2.5 border-t flex items-center justify-between gap-2.5 ${borderLineClass}`}>
              <div className="min-w-0">
                <div className={`text-xs font-bold leading-tight ${subtleText}`}>
                  Guest invite link
                </div>
                <div className={`text-[11px] font-medium truncate opacity-80 ${subtleText}`}>
                  {!isRsvpOpen ? 'Enable links above to use' : 'For new players not on roster'}
                </div>
              </div>
              <button
                type="button"
                disabled={!canSendGuestInvite}
                title={
                  !isDetailsLocked
                    ? 'Lock Matchplay Details to copy invite'
                    : !isRsvpOpen
                      ? 'Enable RSVP links to copy invite'
                      : 'Copy Matchplay details & reusable guest link'
                }
                onClick={() => {
                  onPrepareRsvpSend();
                  copyPlainText(guestInviteMessage, 'Guest invite message');
                }}
                className={`shrink-0 h-8 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed ${
                  isDarkMode
                    ? 'bg-slate-900/60 border-slate-700/80 text-slate-200 hover:bg-slate-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Copy className="w-3.5 h-3.5 shrink-0 opacity-80" />
                <span>Copy Invite</span>
              </button>
            </div>
          )}
        </div>

        <HighlightedMessagePreview
          message={activeCheckInMessage}
          isDarkMode={isDarkMode}
          theme={theme}
          mutedSurface={mutedSurface}
          borderLineClass={borderLineClass}
          footer={
            <p className={`w-full text-[11px] font-semibold leading-snug ${subtleText}`}>
              {isRsvpOpen
                ? 'Name and private 1-to-1 RSVP link fill automatically for each contact.'
                : 'Message fills automatically for each contact — tap Text or Copy in Contacts.'}
            </p>
          }
        />
        </div>
      </section>

      <section
        className={`lg:col-span-7 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-6 xl:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} ${
          isDarkMode ? 'lg:bg-surface-dark/65' : 'lg:bg-surface-muted-light'
        }`}
      >
        <div className="flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base md:text-lg font-black tracking-tight">Contacts</h3>
            <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
              {!isDetailsLocked
                ? isPractice
                  ? 'Mark Matchplay Details ready to enable texting'
                  : 'Mark Match Details ready to enable texting'
                : isRsvpOpen
                  ? 'Personal link & name fill automatically · Tap Text or Copy'
                  : templateUsesPlayerName
                    ? 'Name fills automatically · Tap Text or Copy'
                    : 'Tap Text or Copy to message each parent 1-to-1'}
            </p>
          </div>
          {targetPlayersWithPhones.length > 0 && (
            <button
              type="button"
              aria-disabled={!isWorkspaceOwner || undefined}
              title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
              onClick={() => openSettingsModal('roster')}
              {...btnProps(
                'secondary',
                'sm',
                `shrink-0${!isWorkspaceOwner ? ' opacity-45 cursor-not-allowed' : ''}`
              )}
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Edit Phones</span>
            </button>
          )}
        </div>

        <DesktopSmsBridgeControl isDarkMode={isDarkMode} ui={ui} showToast={showToast} />

        <div className="flex-1 flex flex-col">
          {targetPlayers.length === 0 ? (
            <p className={`text-xs py-2 ${subtleText}`}>
              {checkInTextMode === 'followup'
                ? 'Everyone has responded — no pending players to text.'
                : 'No players on roster yet.'}
            </p>
          ) : targetPlayersWithPhones.length === 0 ? (
            <div className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 ${mutedSurface}`}>
              <p className={`text-xs leading-snug ${subtleText}`}>
                Add contact numbers in Roster &amp; Contacts to send texts in one tap.
              </p>
              <button
                type="button"
                aria-disabled={!isWorkspaceOwner || undefined}
                title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                onClick={() => openSettingsModal('roster')}
                {...btnProps(
                  'primary',
                  'sm',
                  `shrink-0${!isWorkspaceOwner ? ' opacity-45 cursor-not-allowed' : ''}`
                )}
              >
                Add Phones
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1">
                <PlayerTextRows
                  key={`${activeTeam.id}-${checkInTextMode}`}
                  entries={contactEntries}
                  showPersonalizedCopy={true}
                  foldCompleted={true}
                  onMarkSent={markHouseholdTexted}
                  onCopyPersonalized={(label, msg, entryKey) => {
                    if (entryKey) {
                      markHouseholdTexted(entryKey);
                    } else {
                      onPrepareRsvpSend();
                    }
                    copyPlainText(msg, `${label} message`);
                  }}
                  disabled={!isDetailsLocked}
                  disabledReason={
                    isPractice
                      ? 'Mark Matchplay Details ready to enable texting'
                      : 'Mark Match Details ready to enable texting'
                  }
                  tabletTwoCol={true}
                  showToast={showToast}
                  isDarkMode={isDarkMode}
                  ui={ui}
                />
              </div>
              {missingPhoneCount > 0 && (
                <div className={`mt-auto pt-3 border-t flex items-center justify-between gap-2 text-xs tabular-nums ${borderLineClass} ${subtleText}`}>
                  <span>
                    {missingPhoneCount} {missingPhoneCount === 1 ? 'player has' : 'players have'} no phone saved
                  </span>
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner || undefined}
                    title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                    onClick={() => openSettingsModal('roster')}
                    className={`font-bold underline underline-offset-2 ${
                      !isWorkspaceOwner ? 'opacity-45 cursor-not-allowed' : ''
                    }`}
                  >
                    Add Phones
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
