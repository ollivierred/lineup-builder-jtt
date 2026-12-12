import type { User } from 'firebase/auth';
import type { AppAccessMode, AppTheme, UiStyles } from '../../types';
import type { CoachInviteRecord } from '../../utils/cloudSync';
import { formatPhoneInput } from '../../utils/teamHelpers';
import { Check, Clock, GoogleG, Lock, MessageSquare, RefreshCw, Share, Unlock } from '../Icons';

export interface SettingsSyncSectionProps {
  cloudUser: User | null;
  isAuthReady: boolean;
  isCloudBusy: boolean;
  isWorkspaceOwner: boolean;
  isAppOwner: boolean;
  accessMode: AppAccessMode;
  isUpdatingAccessMode: boolean;
  canUseOwnWorkspace: boolean;
  effectiveWorkspaceOwnerId: string | null;
  activeSharedOwnerName: string;
  activeIncomingInvites: CoachInviteRecord[];
  sortedOutgoingInvites: CoachInviteRecord[];
  invitePhonesMap: Record<string, string>;
  newCoachName: string;
  setNewCoachName: (name: string) => void;
  newCoachPhone: string;
  setNewCoachPhone: (phone: string) => void;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onPushLocalToCloud: () => void;
  onSetAppAccessMode: (mode: AppAccessMode) => void;
  onCreateTextCoCoachInvite: () => void;
  onTextCoCoachInvite: (invite: CoachInviteRecord) => void;
  onShareCoCoachInvite: (invite: CoachInviteRecord) => void;
  onApproveCoCoachRequest: (invite: CoachInviteRecord) => void;
  onDeclineCoCoachRequest: (invite: CoachInviteRecord) => void;
  onResendCoCoachInvite: (invite: CoachInviteRecord) => void;
  onRemoveCoCoach: (invite: CoachInviteRecord) => void;
  onAcceptCoachInvite: (invite: CoachInviteRecord) => void;
  onDeclineCoachInvite: (invite: CoachInviteRecord) => void;
  onLeaveSharedWorkspace: (invite: CoachInviteRecord) => void;
  onSwitchWorkspace: (ownerId: string) => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
  groupCardBg: string;
  groupDivide: string;
  rowMetaTone: string;
}

export function SettingsSyncSection({
  cloudUser,
  isAuthReady,
  isCloudBusy,
  isWorkspaceOwner,
  isAppOwner,
  accessMode,
  isUpdatingAccessMode,
  canUseOwnWorkspace,
  effectiveWorkspaceOwnerId,
  activeSharedOwnerName,
  activeIncomingInvites,
  sortedOutgoingInvites,
  invitePhonesMap,
  newCoachName,
  setNewCoachName,
  newCoachPhone,
  setNewCoachPhone,
  onCloudSignIn,
  onCloudSignOut,
  onPushLocalToCloud,
  onSetAppAccessMode,
  onCreateTextCoCoachInvite,
  onTextCoCoachInvite,
  onShareCoCoachInvite,
  onApproveCoCoachRequest,
  onDeclineCoCoachRequest,
  onResendCoCoachInvite,
  onRemoveCoCoach,
  onAcceptCoachInvite,
  onDeclineCoachInvite,
  onLeaveSharedWorkspace,
  onSwitchWorkspace,
  isDarkMode,
  theme,
  ui,
  groupCardBg,
  groupDivide,
  rowMetaTone
}: SettingsSyncSectionProps) {
  const { inputSurface, btnProps, segmentedTrack, segmentedTabProps } = ui;

  return (
    <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
      {cloudUser ? (
        <>
          <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">
                {cloudUser.displayName || 'Google Account'}
              </div>
              {cloudUser.email && (
                <div className={`text-xs truncate mt-0.5 ${rowMetaTone}`}>{cloudUser.email}</div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isCloudBusy}
                onClick={onPushLocalToCloud}
                {...btnProps('primary', 'sm', 'disabled:opacity-50')}
              >
                {isCloudBusy ? 'Syncing...' : 'Sync Now'}
              </button>
              <button
                type="button"
                disabled={isCloudBusy}
                onClick={onCloudSignOut}
                {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
              >
                Sign Out
              </button>
            </div>
          </div>

          {isAppOwner && isWorkspaceOwner && (
            <div className="space-y-2">
              <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Club Access Mode
              </div>
              <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                <div
                  role="radiogroup"
                  aria-label="Club access mode"
                  className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${segmentedTrack}`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={accessMode === 'private'}
                    disabled={isUpdatingAccessMode}
                    onClick={() => onSetAppAccessMode('private')}
                    {...segmentedTabProps(
                      accessMode === 'private',
                      'min-h-[40px] inline-flex items-center justify-center gap-1.5 disabled:opacity-50'
                    )}
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Private Club</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={accessMode === 'open'}
                    disabled={isUpdatingAccessMode}
                    onClick={() => onSetAppAccessMode('open')}
                    {...segmentedTabProps(
                      accessMode === 'open',
                      'min-h-[40px] inline-flex items-center justify-center gap-1.5 disabled:opacity-50'
                    )}
                  >
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>Open Coach</span>
                  </button>
                </div>
                <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
                  {accessMode === 'private'
                    ? 'Private Club Mode is active: only you and approved Co-Coaches can sign in and enter the app. Parent RSVP links still work without login.'
                    : 'Open Coach Mode is active: other coaches visiting your link can use the app for their own separate teams. Your club data stays private, and Co-Coach invites remain cleanly gated.'}
                </p>
              </div>
            </div>
          )}

          {(activeIncomingInvites.length > 0 || !isWorkspaceOwner) && (
            <div className="space-y-2">
              <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Workspaces
              </div>
              <div className={`rounded-2xl overflow-hidden divide-y ${groupCardBg} ${groupDivide}`}>
                {canUseOwnWorkspace && (
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">My Teams</div>
                      <div className={`text-xs truncate ${rowMetaTone}`}>Your own workspace</div>
                    </div>
                    {isWorkspaceOwner ? (
                      <span
                        className="text-xs font-bold shrink-0"
                        style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                      >
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isCloudBusy}
                        onClick={() => onSwitchWorkspace(cloudUser.uid)}
                        {...btnProps('secondary', 'sm', 'shrink-0 disabled:opacity-50')}
                      >
                        Switch
                      </button>
                    )}
                  </div>
                )}

                {activeIncomingInvites.map((inv) => {
                  const isCurrent = effectiveWorkspaceOwnerId === inv.workspaceOwnerId;
                  const isPending = inv.status === 'pending';
                  const isRequested = inv.status === 'requested';
                  return (
                    <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-bold truncate">{inv.ownerName}</span>
                          {(isPending || isRequested) && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                                isDarkMode
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {isRequested ? 'Waiting' : 'Pending'}
                            </span>
                          )}
                        </div>
                        <div className={`text-xs truncate ${rowMetaTone}`}>
                          {isRequested
                            ? `Waiting for ${inv.ownerName} to approve`
                            : isPending
                              ? 'Tap Accept to confirm co-coach access'
                              : 'Shared co-coach teams'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isRequested ? (
                          <button
                            type="button"
                            disabled={isCloudBusy}
                            onClick={() => onDeclineCoachInvite(inv)}
                            {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                          >
                            Cancel
                          </button>
                        ) : isPending ? (
                          <>
                            <button
                              type="button"
                              disabled={isCloudBusy}
                              onClick={() => onAcceptCoachInvite(inv)}
                              {...btnProps('primary', 'sm', 'disabled:opacity-50')}
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              disabled={isCloudBusy}
                              onClick={() => onDeclineCoachInvite(inv)}
                              {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                            >
                              Decline
                            </button>
                          </>
                        ) : (
                          <>
                            {isCurrent ? (
                              <span
                                className="text-xs font-bold px-1.5"
                                style={{ color: isDarkMode ? theme.accent400 : '#047857' }}
                              >
                                Active
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={isCloudBusy}
                                onClick={() => onSwitchWorkspace(inv.workspaceOwnerId)}
                                {...btnProps('primary', 'sm', 'disabled:opacity-50')}
                              >
                                Open
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isCloudBusy}
                              onClick={() => onLeaveSharedWorkspace(inv)}
                              {...btnProps('destructive', 'sm', 'disabled:opacity-50')}
                            >
                              Leave
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isWorkspaceOwner ? (
            <div className="space-y-2">
              <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Share With Co-Coaches
              </div>
              <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
                <p className={`text-xs leading-snug ${rowMetaTone}`}>
                  Text a single-use invite link to your co-coach&apos;s phone. Once they sign in with Google and request access, tap Approve below.
                </p>
                <div className="space-y-2">
                  <input
                    type="text"
                    aria-label="Co-coach name"
                    value={newCoachName}
                    onChange={(e) => setNewCoachName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newCoachName.trim()) onCreateTextCoCoachInvite();
                    }}
                    placeholder="Co-coach name (e.g. Coach Alex)"
                    className={`w-full px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="tel"
                      inputMode="tel"
                      aria-label="Co-coach phone number"
                      value={newCoachPhone}
                      onChange={(e) => setNewCoachPhone(e.target.value)}
                      onBlur={() => setNewCoachPhone(formatPhoneInput(newCoachPhone))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newCoachName.trim()) onCreateTextCoCoachInvite();
                      }}
                      placeholder="(555) 123-4567"
                      className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                    />
                    <button
                      type="button"
                      disabled={isCloudBusy || !newCoachName.trim()}
                      onClick={onCreateTextCoCoachInvite}
                      {...btnProps('primary', 'md', 'shrink-0 disabled:opacity-50')}
                    >
                      <MessageSquare className="w-4 h-4 shrink-0" />
                      <span>Text Invite</span>
                    </button>
                  </div>
                </div>
                {sortedOutgoingInvites.length > 0 && (
                  <div
                    className={`rounded-2xl overflow-hidden divide-y border ${
                      isDarkMode ? 'border-slate-800 divide-slate-800' : 'border-slate-200/80 divide-slate-200/70'
                    }`}
                  >
                    {sortedOutgoingInvites.map((inv) => {
                      const isRequested = inv.status === 'requested';
                      const isAccepted = inv.status === 'accepted';
                      const isDeclined = inv.status === 'declined';
                      const isPending = inv.status === 'pending';
                      const savedPhone = invitePhonesMap[inv.id] || '';
                      const displayName =
                        inv.coachName || inv.inviteeName || inv.coachEmail || 'Co-Coach';
                      const subtitle = isRequested
                        ? inv.inviteeName && inv.coachName && inv.inviteeName !== inv.coachName
                          ? `${inv.coachEmail} · Invited as ${inv.inviteeName}`
                          : inv.coachEmail
                        : isAccepted
                          ? inv.coachEmail
                          : isPending
                            ? savedPhone ||
                              (inv.inviteMode === 'link'
                                ? 'Waiting for co-coach to tap link'
                                : inv.coachEmail)
                            : inv.coachEmail || savedPhone;

                      return (
                        <div
                          key={inv.id}
                          className={`px-3.5 py-3 space-y-2 ${
                            isRequested
                              ? isDarkMode
                                ? 'bg-amber-500/10'
                                : 'bg-amber-50/80'
                              : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <span className="text-sm font-bold truncate">{displayName}</span>
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                                    isRequested
                                      ? isDarkMode
                                        ? 'bg-amber-400/20 text-amber-200'
                                        : 'bg-amber-200/90 text-amber-950'
                                      : isAccepted
                                        ? isDarkMode
                                          ? 'bg-emerald-500/15 text-emerald-300'
                                          : 'bg-emerald-100 text-emerald-800'
                                        : isDeclined
                                          ? isDarkMode
                                            ? 'bg-rose-500/15 text-rose-300'
                                            : 'bg-rose-100 text-rose-700'
                                          : isDarkMode
                                            ? 'bg-slate-800 text-slate-300'
                                            : 'bg-slate-200/80 text-slate-700'
                                  }`}
                                >
                                  {isAccepted && <Check className="w-2.5 h-2.5" />}
                                  {(isPending || isRequested) && <Clock className="w-2.5 h-2.5" />}
                                  {isRequested
                                    ? 'Needs Approval'
                                    : isAccepted
                                      ? 'Confirmed'
                                      : isDeclined
                                        ? 'Declined'
                                        : 'Pending'}
                                </span>
                              </div>
                              {subtitle && subtitle !== displayName && (
                                <div className={`text-xs truncate mt-0.5 ${rowMetaTone}`}>{subtitle}</div>
                              )}
                            </div>
                            {!isRequested && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isPending && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => onTextCoCoachInvite(inv)}
                                      aria-label={`Text invite link to ${displayName}`}
                                      {...btnProps('secondary', 'sm', 'shrink-0')}
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                      <span>Text</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onShareCoCoachInvite(inv)}
                                      aria-label={`Share invite link with ${displayName}`}
                                      {...btnProps('secondary', 'icon', 'shrink-0')}
                                    >
                                      <Share className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {isDeclined && inv.inviteMode !== 'link' && inv.coachEmail && (
                                  <button
                                    type="button"
                                    disabled={isCloudBusy}
                                    onClick={() => onResendCoCoachInvite(inv)}
                                    aria-label={`Resend invite to ${displayName}`}
                                    {...btnProps('secondary', 'sm', 'shrink-0 disabled:opacity-50')}
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                    <span>Resend</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isCloudBusy}
                                  onClick={() => onRemoveCoCoach(inv)}
                                  {...btnProps('destructive', 'sm', 'shrink-0 disabled:opacity-50')}
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </div>
                          {isRequested && (
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                disabled={isCloudBusy}
                                onClick={() => onApproveCoCoachRequest(inv)}
                                {...btnProps('primary', 'sm', 'flex-1 disabled:opacity-50')}
                              >
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={isCloudBusy}
                                onClick={() => onDeclineCoCoachRequest(inv)}
                                {...btnProps('destructive', 'sm', 'shrink-0 disabled:opacity-50')}
                              >
                                Decline
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className={`rounded-2xl p-4 text-xs leading-relaxed ${groupCardBg} ${rowMetaTone}`}>
              Shared teams from{' '}
              <strong className="font-bold">{activeSharedOwnerName || 'your co-coach'}</strong>. Changes sync live across devices.
            </div>
          )}
        </>
      ) : (
        <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
          <div>
            <div className="text-sm font-extrabold">Cloud Sync</div>
            <p className={`text-xs leading-relaxed mt-1 ${rowMetaTone}`}>
              Sign in with Google to sync teams, lineups, scores, and co-coaches across devices.
            </p>
          </div>
          <button
            type="button"
            disabled={!isAuthReady || isCloudBusy}
            onClick={onCloudSignIn}
            {...btnProps('primary', 'md', 'w-full disabled:opacity-50')}
          >
            <GoogleG className="w-4 h-4 shrink-0" />
            <span>{isCloudBusy ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
