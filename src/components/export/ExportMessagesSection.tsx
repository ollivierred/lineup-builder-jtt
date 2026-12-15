import { useEffect, useState } from 'react';
import type {
  AppTheme,
  CoachContact,
  ExportMessageMode,
  SettingsTab,
  Team,
  TemplateKey,
  UiStyles
} from '../../types';
import {
  buildPersonalizedCheckInMessage,
  buildSmsHref,
  formatPhoneInput,
  getPlayerPhones,
  groupPlayersByHousehold,
  hasPlayerNameTag,
  isTeamInPracticeMode
} from '../../utils/teamHelpers';
import {
  formatPracticeMatchplayMessage
} from '../../utils/practicePools';
import { Check, Copy, MessageSquare, Phone, Plus, Trash, X } from '../Icons';
import { HighlightedMessagePreview, MessageLockNotice, PlayerTextRows } from '../MessageTools';
import type { LockNoticeAction } from '../MessageTools';

interface ExportMessagesSectionProps {
  activeTeam: Team;
  exportMessageMode: ExportMessageMode;
  setExportMessageMode: (mode: ExportMessageMode) => void;
  lineupTextMessage: string;
  lineupTemplate: string;
  coachTextMessage: string;
  coachContacts: CoachContact[];
  onAddCoachContact: (contact: Omit<CoachContact, 'id'>) => void;
  onUpdateCoachContact: (contact: CoachContact) => void;
  onDeleteCoachContact: (id: string) => void;
  copyPlainText: (text: string, label?: string) => void;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  openSettingsModal: (tab?: SettingsTab) => void;
  isDetailsLocked: boolean;
  isLineupLocked: boolean;
  onOpenMatchDetails: () => void;
  onOpenLineup: () => void;
  onLockForMessaging: () => void;
  isWorkspaceOwner: boolean;
  showToast: (msg: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function ExportMessagesSection({
  activeTeam,
  exportMessageMode,
  setExportMessageMode,
  lineupTextMessage,
  lineupTemplate,
  coachTextMessage,
  coachContacts,
  onAddCoachContact,
  onUpdateCoachContact,
  onDeleteCoachContact,
  copyPlainText,
  setSettingsTemplateTab,
  openSettingsModal,
  isDetailsLocked,
  isLineupLocked,
  onOpenMatchDetails,
  onOpenLineup,
  onLockForMessaging,
  isWorkspaceOwner,
  showToast,
  isDarkMode,
  theme,
  ui
}: ExportMessagesSectionProps) {
  const m = activeTeam.matchInfo;
  const isPractice = isTeamInPracticeMode(activeTeam);
  const { cardSurface, mutedSurface, inputSurface, subtleText, dividerClass, borderLineClass, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const [sentLineupIds, setSentLineupIds] = useState<Set<string>>(() => new Set());
  const [sentCoachIds, setSentCoachIds] = useState<Set<string>>(() => new Set());
  const [isCoachFormOpen, setIsCoachFormOpen] = useState(false);
  const [editingCoachId, setEditingCoachId] = useState<string | null>(null);
  const [coachNameDraft, setCoachNameDraft] = useState('');
  const [coachTeamDraft, setCoachTeamDraft] = useState('');
  const [coachPhoneDraft, setCoachPhoneDraft] = useState('');

  useEffect(() => {
    setSentLineupIds(new Set());
    setSentCoachIds(new Set());
  }, [activeTeam.id]);

  useEffect(() => {
    if (isPractice && exportMessageMode !== 'lineup') {
      setExportMessageMode('lineup');
    }
  }, [isPractice, exportMessageMode, setExportMessageMode]);

  const effectiveMode: ExportMessageMode = isPractice ? 'lineup' : exportMessageMode;
  const activeLineupMessage = isPractice
    ? formatPracticeMatchplayMessage(activeTeam, 'pool')
    : lineupTextMessage;

  const messageModes: Array<[ExportMessageMode, string]> = [
    ['lineup', 'Lineup'],
    ['coach', 'Coach']
  ];

  const householdGroups = groupPlayersByHousehold(activeTeam.players);
  const playersWithPhones = householdGroups;
  const missingPhoneCount = activeTeam.players.filter(
    (p) => p.status !== 'out' && getPlayerPhones(p).length === 0
  ).length;
  const lineupUsesName = !isPractice && hasPlayerNameTag(lineupTemplate);

  const markSent = (entryKey: string) => {
    const ids = entryKey.split(',').filter(Boolean);
    setSentLineupIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      ids.forEach((id) => {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  };

  const lineupContactEntries = householdGroups.map((group) => {
    const activeMembers = group.players.filter((p) => p.status !== 'out');
    const allOut = activeMembers.length === 0;
    const outInGroup = group.players.length - activeMembers.length;
    const namePlayers = activeMembers.length > 0 ? activeMembers : group.players;
    const statusNote = allOut
      ? 'OUT'
      : outInGroup > 0
        ? `${outInGroup} OUT`
        : group.players.length > 1
          ? `${group.players.length} players`
          : undefined;

    return {
      entryKey: group.id,
      displayName: group.displayName,
      player: group.players[0],
      players: group.players,
      phones: group.phones,
      message: lineupUsesName
        ? buildPersonalizedCheckInMessage(
            lineupTemplate,
            activeTeam,
            namePlayers.map((p) => p.name)
          )
        : activeLineupMessage,
      wasSent: group.players.every((p) => sentLineupIds.has(p.id)),
      disabled: allOut,
      disabledReason: allOut
        ? group.players.length > 1
          ? 'All players in household are marked OUT'
          : 'Player is marked OUT'
        : undefined,
      statusNote
    };
  });

  const opponentQuery = (m.opponent || '').trim().toLowerCase();
  const isCoachMatchForOpponent = (c: CoachContact) => {
    const teamStr = (c.team || '').trim().toLowerCase();
    if (!opponentQuery || !teamStr) return false;
    return teamStr.includes(opponentQuery) || opponentQuery.includes(teamStr);
  };
  const sortedCoachContacts = [...coachContacts].sort((a, b) => {
    const aMatch = isCoachMatchForOpponent(a) ? 0 : 1;
    const bMatch = isCoachMatchForOpponent(b) ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    return a.name.localeCompare(b.name);
  });

  const markCoachSent = (id: string) => {
    setSentCoachIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const openAddCoachForm = () => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    setEditingCoachId(null);
    setCoachNameDraft('');
    setCoachTeamDraft((m.opponent || '').trim());
    setCoachPhoneDraft('');
    setIsCoachFormOpen(true);
  };

  const openEditCoachForm = (c: CoachContact) => {
    if (!isWorkspaceOwner) return showToast('Head Coach only');
    setEditingCoachId(c.id);
    setCoachNameDraft(c.name);
    setCoachTeamDraft(c.team || '');
    setCoachPhoneDraft(c.phone);
    setIsCoachFormOpen(true);
  };

  const closeCoachForm = () => {
    setIsCoachFormOpen(false);
    setEditingCoachId(null);
    setCoachNameDraft('');
    setCoachTeamDraft('');
    setCoachPhoneDraft('');
  };

  const handleSaveCoachContact = () => {
    const name = coachNameDraft.trim();
    const phone = formatPhoneInput(coachPhoneDraft);
    if (!name || !phone) {
      showToast('Enter a coach name and phone number');
      return;
    }
    const team = coachTeamDraft.trim();
    if (editingCoachId) {
      onUpdateCoachContact({
        id: editingCoachId,
        name,
        ...(team ? { team } : {}),
        phone
      });
    } else {
      onAddCoachContact({
        name,
        ...(team ? { team } : {}),
        phone
      });
    }
    closeCoachForm();
  };

  const sentCoachClasses = isDarkMode
    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 shadow-sm'
    : 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-sm';
  const secondaryBtnClasses = btnProps('secondary', 'sm').className;

  const canSendMessages = isDetailsLocked && isLineupLocked;
  const detailsLabel = isPractice ? 'Practice Details' : 'Match Details';
  const lockMessage =
    !isDetailsLocked && !isLineupLocked
      ? `Lock ${detailsLabel} and Lineup to send or copy messages.`
      : !isDetailsLocked
        ? `Lock ${detailsLabel} to send or copy messages.`
        : 'Lock Lineup to send or copy messages.';
  const lockActions: LockNoticeAction[] = [];
  if (isWorkspaceOwner) {
    lockActions.push({ label: 'Lock & Enable', onClick: onLockForMessaging, primary: true });
  }
  if (!isDetailsLocked) {
    lockActions.push({ label: 'Details', onClick: onOpenMatchDetails });
  }
  if (!isLineupLocked) {
    lockActions.push({ label: 'Lineup', onClick: onOpenLineup });
  }

  return (
    <div
      className={`lg:flex-1 min-w-0 grid grid-cols-1 phone-landscape:grid-cols-2 lg:grid-cols-12 gap-3.5 md:gap-4 phone-landscape:gap-3 lg:gap-0 lg:divide-x ${dividerClass} ${
        isDarkMode ? 'lg:bg-[#0B1424]' : 'lg:bg-white'
      }`}
    >
      <section
        className={`lg:col-span-6 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} lg:bg-transparent`}
      >
        <div className="flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base md:text-lg font-black tracking-tight">
              {isPractice ? 'Practice Matchplay Message' : 'Match Messages'}
            </h2>
            <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
              {effectiveMode === 'lineup'
                ? isPractice
                  ? '3-round pool & court schedule for parents and players'
                  : 'Formatted lineup & subs for parents and players'
                : 'Clean court matchups to text the opposing coach'}
            </p>
          </div>
          {effectiveMode === 'lineup' && !isPractice && (
            <button
              type="button"
              aria-disabled={!isWorkspaceOwner || undefined}
              title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
              onClick={() => {
                setSettingsTemplateTab('lineup');
                openSettingsModal('templates');
              }}
              {...btnProps(
                'secondary',
                'sm',
                `shrink-0${!isWorkspaceOwner ? ' opacity-45 cursor-not-allowed' : ''}`
              )}
            >
              Edit Template
            </button>
          )}
        </div>

        {!isPractice && (
          <div
            role="tablist"
            aria-label="Matchday message type"
            className={`shrink-0 grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}
          >
            {messageModes.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={effectiveMode === id}
                onClick={() => setExportMessageMode(id)}
                {...segmentedTabProps(effectiveMode === id, 'py-2 text-sm')}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}

        {!canSendMessages && (
          <MessageLockNotice
            message={lockMessage}
            actions={lockActions}
            isDarkMode={isDarkMode}
          />
        )}

        {effectiveMode === 'lineup' ? (
          <HighlightedMessagePreview
            message={activeLineupMessage}
            isDarkMode={isDarkMode}
            theme={theme}
            mutedSurface={mutedSurface}
            className="flex-1"
          />
        ) : (
          <pre className={`flex-1 p-4 rounded-xl border text-sm font-sans whitespace-pre-wrap leading-relaxed select-all ${mutedSurface}`}>
            {coachTextMessage}
          </pre>
        )}

        <div className={`mt-auto pt-3 border-t flex justify-end shrink-0 ${borderLineClass}`}>
          {canSendMessages ? (
            <button
              type="button"
              onClick={() =>
                copyPlainText(
                  effectiveMode === 'lineup' ? activeLineupMessage : coachTextMessage,
                  effectiveMode === 'lineup'
                    ? isPractice
                      ? 'Practice schedule'
                      : 'Lineup text'
                    : 'Coach text'
                )
              }
              aria-label="Copy message"
              {...btnProps('primary', 'sm', 'shrink-0')}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Message</span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              aria-label={`Copy message (lock ${detailsLabel} and Lineup first)`}
              title={lockMessage}
              className={`min-h-[34px] px-3 py-1.5 rounded-full text-xs font-extrabold border inline-flex items-center justify-center gap-1.5 shrink-0 cursor-not-allowed ${
                isDarkMode
                  ? 'bg-slate-800/50 border-slate-800 text-slate-500 opacity-70'
                  : 'bg-slate-100 border-slate-200 text-slate-400 opacity-80'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Message</span>
            </button>
          )}
        </div>
      </section>

      {effectiveMode === 'lineup' ? (
        <section
          className={`lg:col-span-6 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} ${
            isDarkMode ? 'lg:bg-[#0F1B2E]/65' : 'lg:bg-[#F4F6FA]'
          }`}
        >
          <div className="flex items-start justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h3 className="text-base md:text-lg font-black tracking-tight">Contacts</h3>
              <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                {!(isDetailsLocked && isLineupLocked)
                  ? !isDetailsLocked && !isLineupLocked
                    ? 'Lock Match Details & Lineup to enable texting'
                    : !isDetailsLocked
                      ? 'Lock Match Details to enable texting'
                      : 'Lock Lineup to enable texting'
                  : lineupUsesName
                    ? 'Name fills automatically · Tap Text to message individually'
                    : 'Tap Text to message each player individually'}
              </p>
            </div>
            {playersWithPhones.length > 0 && (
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
                <span>Edit</span>
              </button>
            )}
          </div>

          <div className="flex-1 flex flex-col">
            {playersWithPhones.length === 0 ? (
              <div className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 ${mutedSurface}`}>
                <p className={`text-xs leading-snug ${subtleText}`}>
                  Add contact numbers in Roster &amp; Contacts to text lineups directly from the app.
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
                    key={activeTeam.id}
                    entries={lineupContactEntries}
                    showPersonalizedCopy={lineupUsesName}
                    onMarkSent={markSent}
                    onCopyPersonalized={(label, msg) => copyPlainText(msg, `${label} lineup`)}
                    disabled={!(isDetailsLocked && isLineupLocked)}
                    disabledReason={
                      !isDetailsLocked && !isLineupLocked
                        ? 'Lock Match Details and Lineup to enable texting'
                        : !isDetailsLocked
                          ? 'Lock Match Details to enable texting'
                          : 'Lock Lineup to enable texting'
                    }
                    tabletTwoCol={true}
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
      ) : (
        <section
          className={`lg:col-span-6 min-w-0 rounded-2xl lg:rounded-none border lg:border-0 shadow-sm lg:shadow-none p-4 md:p-6 phone-landscape:p-3.5 lg:p-8 flex flex-col gap-3.5 phone-landscape:gap-2.5 ${cardSurface} ${
            isDarkMode ? 'lg:bg-[#0F1B2E]/65' : 'lg:bg-[#F4F6FA]'
          }`}
        >
          <div className="flex items-start justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h3 className="text-base md:text-lg font-black tracking-tight">Contacts</h3>
              <p className={`text-xs mt-0.5 leading-snug ${subtleText}`}>
                {!(isDetailsLocked && isLineupLocked)
                  ? !isDetailsLocked && !isLineupLocked
                    ? 'Lock Match Details & Lineup to enable texting'
                    : !isDetailsLocked
                      ? 'Lock Match Details to enable texting'
                      : 'Lock Lineup to enable texting'
                  : 'Opposing coaches · Tap Text to send the coach lineup'}
              </p>
            </div>
            {!isCoachFormOpen && (
              <button
                type="button"
                aria-disabled={!isWorkspaceOwner || undefined}
                title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                onClick={openAddCoachForm}
                {...btnProps(
                  'secondary',
                  'sm',
                  `shrink-0${!isWorkspaceOwner ? ' opacity-45 cursor-not-allowed' : ''}`
                )}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Coach</span>
              </button>
            )}
          </div>

          {isCoachFormOpen && (
            <div className={`rounded-xl border p-3.5 space-y-3 shrink-0 ${mutedSurface}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide">
                  {editingCoachId ? 'Edit Coach Contact' : 'New Coach Contact'}
                </span>
                <button
                  type="button"
                  onClick={closeCoachForm}
                  aria-label="Close coach contact form"
                  className={`p-1 rounded-lg transition ${subtleText} hover:opacity-80`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block min-w-0">
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Coach Name
                  </span>
                  <input
                    type="text"
                    value={coachNameDraft}
                    onChange={(e) => setCoachNameDraft(e.target.value)}
                    placeholder="e.g. Coach Rivera"
                    className={`mt-1 h-[38px] w-full rounded-xl border px-3 text-sm font-semibold ${inputSurface}`}
                  />
                </label>
                <label className="block min-w-0">
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                    Team / Club (Optional)
                  </span>
                  <input
                    type="text"
                    value={coachTeamDraft}
                    onChange={(e) => setCoachTeamDraft(e.target.value)}
                    placeholder="e.g. Westside Club"
                    className={`mt-1 h-[38px] w-full rounded-xl border px-3 text-sm font-semibold ${inputSurface}`}
                  />
                </label>
              </div>

              <label className="block min-w-0">
                <span className={`block text-[11px] font-bold uppercase tracking-wide ${subtleText}`}>
                  Phone Number
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={coachPhoneDraft}
                  onChange={(e) => setCoachPhoneDraft(e.target.value)}
                  onBlur={() => {
                    if (coachPhoneDraft.trim()) {
                      setCoachPhoneDraft(formatPhoneInput(coachPhoneDraft));
                    }
                  }}
                  placeholder="(555) 123-4567"
                  className={`mt-1 h-[38px] w-full rounded-xl border px-3 text-sm font-semibold tabular-nums ${inputSurface}`}
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-0.5">
                <button type="button" onClick={closeCoachForm} {...btnProps('secondary', 'sm')}>
                  Cancel
                </button>
                <button type="button" onClick={handleSaveCoachContact} {...btnProps('primary', 'sm')}>
                  {editingCoachId ? 'Save Changes' : 'Save Coach'}
                </button>
              </div>
            </div>
          )}

          <div className="flex-1">
            {sortedCoachContacts.length === 0 ? (
              !isCoachFormOpen && (
                <div className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 ${mutedSurface}`}>
                  <p className={`text-xs leading-snug ${subtleText}`}>
                    Save opposing coaches&apos; phone numbers to text match lineups in one tap.
                  </p>
                  <button
                    type="button"
                    aria-disabled={!isWorkspaceOwner || undefined}
                    title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                    onClick={openAddCoachForm}
                    {...btnProps(
                      'primary',
                      'sm',
                      `shrink-0${!isWorkspaceOwner ? ' opacity-45 cursor-not-allowed' : ''}`
                    )}
                  >
                    Add Coach
                  </button>
                </div>
              )
            ) : (
              <div className={`divide-y ${dividerClass}`}>
                {sortedCoachContacts.map((c) => {
                  const wasSent = sentCoachIds.has(c.id);
                  const isCurrentOpponent = isCoachMatchForOpponent(c);
                  const smsHref = buildSmsHref([c.phone], coachTextMessage);
                  return (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold truncate">{c.name}</div>
                        <div className={`text-xs font-medium tabular-nums truncate ${subtleText}`}>
                          <span>{c.phone}</span>
                          {c.team && <span> · {c.team}</span>}
                          {isCurrentOpponent && (
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {' '}· Current opponent
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-disabled={!isWorkspaceOwner || undefined}
                          title={!isWorkspaceOwner ? 'Head Coach only' : undefined}
                          onClick={() => openEditCoachForm(c)}
                          aria-label={`Edit ${c.name}`}
                          className={`min-h-[34px] px-2.5 rounded-full text-xs font-bold transition ${
                            !isWorkspaceOwner
                              ? 'text-slate-400 opacity-45 cursor-not-allowed'
                              : isDarkMode
                                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          aria-disabled={!isWorkspaceOwner || undefined}
                          onClick={() => onDeleteCoachContact(c.id)}
                          aria-label={`Remove ${c.name}`}
                          title={!isWorkspaceOwner ? 'Head Coach only' : `Remove ${c.name}`}
                          className={`w-[34px] h-[34px] rounded-full inline-flex items-center justify-center transition ${
                            !isWorkspaceOwner
                              ? 'text-slate-400 opacity-45 cursor-not-allowed'
                              : isDarkMode
                                ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                          }`}
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                        {isDetailsLocked && isLineupLocked ? (
                          <a
                            href={smsHref}
                            onClick={() => markCoachSent(c.id)}
                            aria-label={`Text coach ${c.name}`}
                            className={
                              wasSent
                                ? `min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full font-extrabold text-xs px-3 py-1.5 border shrink-0 transition ${sentCoachClasses}`
                                : `${secondaryBtnClasses} shrink-0`
                            }
                          >
                            {wasSent ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Sent</span>
                              </>
                            ) : (
                              <>
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Text</span>
                              </>
                            )}
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled
                            aria-label={`Text coach ${c.name} (locked)`}
                            title={
                              !isDetailsLocked && !isLineupLocked
                                ? 'Lock Match Details and Lineup to enable texting'
                                : !isDetailsLocked
                                  ? 'Lock Match Details to enable texting'
                                  : 'Lock Lineup to enable texting'
                            }
                            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 rounded-full font-extrabold text-xs px-3 py-1.5 border shrink-0 cursor-not-allowed ${
                              isDarkMode
                                ? 'bg-slate-800/50 border-slate-800 text-slate-500 opacity-70'
                                : 'bg-slate-100 border-slate-200 text-slate-400 opacity-80'
                            }`}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>{wasSent ? 'Sent' : 'Text'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
