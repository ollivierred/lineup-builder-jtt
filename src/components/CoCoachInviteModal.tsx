import type { AppTheme, UiStyles } from '../types';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { useDialogFocus } from '../utils/uiHelpers';
import { Check, Clock, GoogleG, Users, X } from './Icons';

export type CoCoachInviteModalMode =
  | 'signin'
  | 'claim'
  | 'waiting_approval'
  | 'confirm'
  | 'wrong_account'
  | 'invalid_link';

interface CoCoachInviteModalProps {
  mode: CoCoachInviteModalMode;
  invite: CoachInviteRecord | null;
  userName?: string | null;
  userEmail?: string | null;
  isBusy: boolean;
  onSignIn: () => void;
  onSwitchAccount: () => void;
  onClaim: (invite: CoachInviteRecord) => void;
  onAccept: (invite: CoachInviteRecord) => void;
  onDecline: (invite: CoachInviteRecord) => void;
  onClose: () => void;
  isDarkMode: boolean;
  theme: AppTheme;
  ui: UiStyles;
}

export function CoCoachInviteModal({
  mode,
  invite,
  userName,
  userEmail,
  isBusy,
  onSignIn,
  onSwitchAccount,
  onClaim,
  onAccept,
  onDecline,
  onClose,
  isDarkMode,
  theme,
  ui
}: CoCoachInviteModalProps) {
  const { cardSurface, subtleText, btnProps } = ui;
  const dialogRef = useDialogFocus(onClose);

  const infoBoxClass = isDarkMode
    ? 'bg-slate-900/70 border-slate-800'
    : 'bg-slate-50 border-slate-200/90';

  const heading = (() => {
    if (mode === 'signin') return 'Join shared JTT teams';
    if ((mode === 'claim' || mode === 'confirm') && invite) return `${invite.ownerName} invited you`;
    if (mode === 'waiting_approval' && invite) return `Request sent to ${invite.ownerName}`;
    if (mode === 'invalid_link') return 'Invite link unavailable';
    return 'Check your Google account';
  })();

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cocoach-invite-modal-title"
        className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border shadow-2xl overflow-hidden outline-none ${cardSurface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isDarkMode ? 'border-slate-800/80' : 'border-slate-200/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              style={{
                backgroundColor: isDarkMode ? `${theme.accent400}1F` : `${theme.dark900}12`,
                color: isDarkMode ? theme.accent400 : theme.dark900
              }}
            >
              {mode === 'waiting_approval' ? (
                <Clock className="w-4 h-4" />
              ) : (
                <Users className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <div
                className="text-[10px] font-extrabold uppercase tracking-wider"
                style={{ color: isDarkMode ? theme.accent400 : theme.dark900 }}
              >
                Co-Coach Invite
              </div>
              <h2
                id="cocoach-invite-modal-title"
                className="text-base font-extrabold tracking-tight truncate"
              >
                {heading}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite dialog"
            {...btnProps('secondary', 'icon')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 pb-[calc(1.25rem+max(1rem,env(safe-area-inset-bottom)))] sm:pb-5">
          {mode === 'signin' && (
            <>
              <p className={`text-sm leading-relaxed ${subtleText}`}>
                You&apos;ve been invited to co-manage lineups, parent RSVPs, and matchday scores in Court Captain.
                Sign in with your Google account to continue.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onSignIn}
                  {...btnProps('primary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  <GoogleG className="w-4 h-4 shrink-0" />
                  <span>{isBusy ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onClose}
                  {...btnProps('secondary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  Not Now
                </button>
              </div>
            </>
          )}

          {mode === 'claim' && invite && (
            <>
              <p className={`text-sm leading-relaxed ${subtleText}`}>
                <strong className={isDarkMode ? 'text-slate-100' : 'text-slate-900'}>
                  {invite.ownerName}
                </strong>{' '}
                invited you to co-manage their JTT teams. Tap Request Access below so they can
                confirm your Google account.
              </p>

              <div className={`rounded-2xl border p-3.5 space-y-1.5 ${infoBoxClass}`}>
                {(userName || userEmail) && (
                  <div className="text-xs font-bold truncate">
                    Signed in as{' '}
                    <span className={subtleText}>
                      {userName && userEmail && userName !== userEmail
                        ? `${userName} (${userEmail})`
                        : userEmail || userName}
                    </span>
                  </div>
                )}
                <p className={`text-xs leading-relaxed ${subtleText}`}>
                  Once{' '}
                  <strong className={isDarkMode ? 'text-slate-200' : 'text-slate-800'}>
                    {invite.ownerName}
                  </strong>{' '}
                  taps Approve, their teams will unlock automatically on your phone.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onClaim(invite)}
                  {...btnProps('primary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{isBusy ? 'Sending Request...' : 'Request Access'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onClose}
                  {...btnProps('secondary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  Not Now
                </button>
              </div>
            </>
          )}

          {mode === 'waiting_approval' && invite && (
            <>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider ${
                    isDarkMode
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  Request Sent
                </span>
              </div>
              <p className={`text-sm leading-relaxed ${subtleText}`}>
                Waiting for{' '}
                <strong className={isDarkMode ? 'text-slate-100' : 'text-slate-900'}>
                  {invite.ownerName}
                </strong>{' '}
                to tap <strong className={isDarkMode ? 'text-slate-100' : 'text-slate-900'}>Approve</strong>.
                As soon as they confirm, their JTT teams will unlock automatically right here.
              </p>

              {userEmail && (
                <div className={`rounded-2xl border p-3.5 ${infoBoxClass}`}>
                  <div className="text-xs font-bold truncate">
                    Requested with <span className={subtleText}>{userEmail}</span>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onClose}
                  {...btnProps('primary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  Done
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onDecline(invite)}
                  {...btnProps('destructive', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  Cancel Request
                </button>
              </div>
            </>
          )}

          {mode === 'confirm' && invite && (
            <>
              <p className={`text-sm leading-relaxed ${subtleText}`}>
                <strong className={isDarkMode ? 'text-slate-100' : 'text-slate-900'}>
                  {invite.ownerName}
                </strong>{' '}
                shared their JTT coaching workspace with you. Confirm below to sync teams, RSVPs,
                lineups, and scores live across devices.
              </p>

              <div className={`rounded-2xl border p-3.5 space-y-1.5 ${infoBoxClass}`}>
                {userEmail && (
                  <div className="text-xs font-bold truncate">
                    Signed in as <span className={subtleText}>{userEmail}</span>
                  </div>
                )}
                <p className={`text-xs leading-relaxed ${subtleText}`}>
                  Your own local teams stay safe—you can switch between{' '}
                  <strong className={isDarkMode ? 'text-slate-200' : 'text-slate-800'}>
                    My Teams
                  </strong>{' '}
                  and shared teams anytime in Settings.
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAccept(invite)}
                  {...btnProps('primary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{isBusy ? 'Confirming...' : 'Accept & Open Teams'}</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDecline(invite)}
                    {...btnProps('destructive', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onClose}
                    {...btnProps('secondary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                  >
                    Later
                  </button>
                </div>
              </div>
            </>
          )}

          {mode === 'wrong_account' && (
            <>
              <p className={`text-sm leading-relaxed ${subtleText}`}>
                This invite wasn&apos;t found for{' '}
                <strong className={isDarkMode ? 'text-slate-100' : 'text-slate-900'}>
                  {userEmail || 'your current account'}
                </strong>
                . Make sure you&apos;re signed in with the exact Google email your head coach
                invited, or ask them to text you a fresh invite link.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onSwitchAccount}
                  {...btnProps('primary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  <GoogleG className="w-4 h-4 shrink-0" />
                  <span>{isBusy ? 'Switching...' : 'Switch Google Account'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onClose}
                  {...btnProps('secondary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
                >
                  Close
                </button>
              </div>
            </>
          )}

          {mode === 'invalid_link' && (
            <>
              <p className={`text-sm leading-relaxed ${subtleText}`}>
                This invite link has already been used or expired. Ask your head coach to text you
                a fresh invite link from Settings.
              </p>
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                {...btnProps('primary', 'md', 'w-full min-h-[44px] disabled:opacity-50')}
              >
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
