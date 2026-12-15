import type { AppAccessMode, AppTheme, UiStyles } from '../types';
import type { AccessGateDecision } from '../utils/accessGate';
import type { CoachInviteRecord } from '../utils/cloudSync';
import { Check, Clock, GoogleG, Lock, Moon, Sun, TennisBall, Users } from './Icons';

interface AccessGateScreenProps {
  decision: Exclude<AccessGateDecision, { kind: 'allow' }>;
  accessMode: AppAccessMode;
  userName?: string | null;
  userEmail?: string | null;
  isBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onSwitchAccount: () => void;
  onClaimInvite: (invite: CoachInviteRecord) => void;
  onAcceptInvite: (invite: CoachInviteRecord) => void;
  onDeclineInvite: (invite: CoachInviteRecord) => void;
  onExitInviteToOpenApp: () => void;
  isDarkMode: boolean;
  setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  theme: AppTheme;
  ui: UiStyles;
}

export function AccessGateScreen({
  decision,
  accessMode,
  userName,
  userEmail,
  isBusy,
  onSignIn,
  onSignOut,
  onSwitchAccount,
  onClaimInvite,
  onAcceptInvite,
  onDeclineInvite,
  onExitInviteToOpenApp,
  isDarkMode,
  setIsDarkMode,
  theme,
  ui
}: AccessGateScreenProps) {
  const { cardSurface, subtleText, btnProps } = ui;
  const isOpenMode = accessMode === 'open';
  const accountLabel =
    userName && userEmail ? `${userName} (${userEmail})` : userEmail || userName || '';

  const infoBoxClass = isDarkMode
    ? 'bg-slate-800/70 border-slate-700/80 text-slate-200'
    : 'bg-slate-50 border-slate-200/90 text-slate-700';

  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col font-sans overflow-x-hidden transition-colors relative"
      style={{
        backgroundColor: isDarkMode ? '#070D17' : theme.bg,
        color: isDarkMode ? '#F1F5F9' : '#0F172A'
      }}
    >
      {/* Subtle top-right theme toggle */}
      <div className="w-full max-w-md mx-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-end">
        <button
          type="button"
          onClick={() => setIsDarkMode((d) => !d)}
          aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className={`w-10 h-10 rounded-full border flex items-center justify-center transition active:scale-95 ${
            isDarkMode
              ? 'bg-slate-900/80 border-slate-800 text-slate-300 hover:bg-slate-800'
              : 'bg-white/90 border-slate-200/90 text-slate-600 hover:bg-white shadow-2xs'
          }`}
        >
          {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Centered Card Viewport */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div
          className={`w-full max-w-[420px] rounded-3xl border shadow-xl overflow-hidden ${cardSurface}`}
        >
          {/* Clubhouse Navy Header Banner */}
          <div
            className="px-6 pt-6 pb-5 relative overflow-hidden"
            style={{ backgroundColor: theme.dark900, color: '#FFFFFF' }}
          >
            {/* Architectural court baseline accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full opacity-15"
              style={{ border: `2px solid ${theme.accent400}` }}
            />
            <div className="relative flex items-center gap-3.5">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-sm"
                style={{ backgroundColor: theme.accent400, color: theme.accentText }}
              >
                {decision.kind === 'invite_flow' ? (
                  <Users className="w-6 h-6" />
                ) : decision.kind === 'invite_required' ? (
                  <Lock className="w-6 h-6" />
                ) : (
                  <TennisBall className="w-6 h-6" />
                )}
              </div>
              <div className="min-w-0">
                <div
                  className="text-[11px] font-extrabold uppercase tracking-[0.14em]"
                  style={{ color: theme.accent400 }}
                >
                  {decision.kind === 'invite_flow'
                    ? 'Co-Coach Invite'
                    : decision.kind === 'loading'
                      ? 'Court Captain'
                      : 'Private Club Access'}
                </div>
                <h1 className="text-xl font-extrabold tracking-tight text-white leading-snug mt-0.5">
                  {decision.kind === 'loading' && 'Preparing Clubhouse'}
                  {decision.kind === 'private_signin' && 'Court Captain'}
                  {decision.kind === 'invite_required' && 'Invite Required'}
                  {decision.kind === 'invite_flow' && decision.mode === 'signin' && 'Sign in to join'}
                  {decision.kind === 'invite_flow' &&
                    decision.mode === 'claim' &&
                    `${decision.invite?.ownerName || 'Head Coach'} invited you`}
                  {decision.kind === 'invite_flow' &&
                    decision.mode === 'waiting_approval' &&
                    'Waiting for approval'}
                  {decision.kind === 'invite_flow' &&
                    decision.mode === 'confirm' &&
                    `${decision.invite?.ownerName || 'Head Coach'} invited you`}
                  {decision.kind === 'invite_flow' &&
                    decision.mode === 'wrong_account' &&
                    'Different Google account'}
                  {decision.kind === 'invite_flow' &&
                    decision.mode === 'invalid_link' &&
                    'Invite link unavailable'}
                </h1>
              </div>
            </div>
          </div>

          {/* Card Body */}
          <div className="p-6 space-y-5">
            {decision.kind === 'loading' && (
              <div className="py-8 flex flex-col items-center justify-center gap-3.5 text-center" aria-busy="true">
                <span
                  className={`w-8 h-8 rounded-full border-[2.5px] animate-spin ${
                    isDarkMode
                      ? 'border-slate-700 border-t-[#C4E62D]'
                      : 'border-slate-200 border-t-[#0B192C]'
                  }`}
                />
                <p className={`text-sm font-semibold ${subtleText}`}>{decision.subtitle}</p>
              </div>
            )}

            {decision.kind === 'private_signin' && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  Sign in with your approved Google account to manage teams, check-ins, lineups, and match-day scores.
                </p>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onSignIn}
                  {...btnProps('primary', 'lg', 'w-full min-h-[50px] text-[15px] disabled:opacity-50')}
                >
                  <GoogleG className="w-5 h-5 shrink-0" />
                  <span>{isBusy ? 'Signing in...' : 'Sign in with Google'}</span>
                </button>

                <div className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed ${infoBoxClass}`}>
                  <span className="font-bold">Parents:</span> You don&apos;t need to sign in to confirm availability — just open the RSVP link texted by your coach.
                </div>
              </>
            )}

            {decision.kind === 'invite_required' && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  This club workspace is private. Ask your Head Coach to text you a Co-Coach invite link, or sign in with an already approved Google account.
                </p>

                {accountLabel && (
                  <div className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed ${infoBoxClass}`}>
                    <div className={`text-[11px] font-bold uppercase tracking-wider mb-0.5 ${subtleText}`}>
                      Signed in as
                    </div>
                    <div className="font-bold break-all">{accountLabel}</div>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSwitchAccount}
                    {...btnProps('primary', 'lg', 'w-full min-h-[48px] disabled:opacity-50')}
                  >
                    <GoogleG className="w-4 h-4 shrink-0" />
                    <span>{isBusy ? 'Switching...' : 'Switch Google Account'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSignOut}
                    {...btnProps('secondary', 'lg', 'w-full min-h-[46px] disabled:opacity-50')}
                  >
                    Sign Out
                  </button>
                </div>
              </>
            )}

            {decision.kind === 'invite_flow' && decision.mode === 'signin' && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  You were invited to co-manage teams in Court Captain. Sign in with Google to send your access request to the Head Coach.
                </p>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSignIn}
                    {...btnProps('primary', 'lg', 'w-full min-h-[50px] text-[15px] disabled:opacity-50')}
                  >
                    <GoogleG className="w-5 h-5 shrink-0" />
                    <span>{isBusy ? 'Signing in...' : 'Sign in with Google'}</span>
                  </button>

                  {isOpenMode && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onExitInviteToOpenApp}
                      {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                    >
                      Use My Own Workspace Instead
                    </button>
                  )}
                </div>
              </>
            )}

            {decision.kind === 'invite_flow' && decision.mode === 'claim' && decision.invite && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  <strong className={isDarkMode ? 'text-white' : 'text-slate-900'}>
                    {decision.invite.ownerName}
                  </strong>{' '}
                  invited you to co-manage their JTT teams. Tap{' '}
                  <strong className={isDarkMode ? 'text-white' : 'text-slate-900'}>
                    Request Access
                  </strong>{' '}
                  below so they can confirm your Google account.
                </p>

                {accountLabel && (
                  <div className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed space-y-1 ${infoBoxClass}`}>
                    <div className="font-bold break-all">Signed in as {accountLabel}</div>
                    <div className={subtleText}>
                      Once {decision.invite.ownerName} taps Approve, their teams will unlock automatically on your phone.
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onClaimInvite(decision.invite!)}
                    {...btnProps('primary', 'lg', 'w-full min-h-[50px] text-[15px] disabled:opacity-50')}
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{isBusy ? 'Sending Request...' : 'Request Access'}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onSwitchAccount}
                      {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                    >
                      Switch Account
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onSignOut}
                      {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              </>
            )}

            {decision.kind === 'invite_flow' &&
              decision.mode === 'waiting_approval' &&
              decision.invite && (
                <>
                  <div
                    className={`rounded-2xl border px-4 py-3.5 flex items-start gap-3 ${
                      isDarkMode
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <Clock className="w-5 h-5 shrink-0 mt-0.5" />
                    <div className="text-xs leading-relaxed">
                      <div className="font-extrabold text-sm">Request sent</div>
                      <p className="mt-1 opacity-90">
                        Waiting for <strong>{decision.invite.ownerName}</strong> to tap{' '}
                        <strong>Approve</strong> in their app. Their teams will unlock here automatically.
                      </p>
                    </div>
                  </div>

                  {accountLabel && (
                    <div className={`rounded-2xl border px-4 py-2.5 text-xs ${infoBoxClass}`}>
                      <span className={subtleText}>Signed in as </span>
                      <span className="font-bold break-all">{accountLabel}</span>
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDeclineInvite(decision.invite!)}
                      {...btnProps('destructive', 'md', 'w-full disabled:opacity-50')}
                    >
                      Cancel Request
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onSignOut}
                      {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                    >
                      Sign Out
                    </button>
                    {isOpenMode && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={onExitInviteToOpenApp}
                        className={`w-full py-2 text-xs font-semibold underline underline-offset-2 transition ${subtleText}`}
                      >
                        Use my own workspace while waiting
                      </button>
                    )}
                  </div>
                </>
              )}

            {decision.kind === 'invite_flow' && decision.mode === 'confirm' && decision.invite && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  <strong className={isDarkMode ? 'text-white' : 'text-slate-900'}>
                    {decision.invite.ownerName}
                  </strong>{' '}
                  invited you to co-manage their JTT teams. Confirm below to sync their rosters, lineups, and scores live.
                </p>

                {accountLabel && (
                  <div className={`rounded-2xl border px-4 py-3 text-xs ${infoBoxClass}`}>
                    <span className={subtleText}>Signed in as </span>
                    <span className="font-bold break-all">{accountLabel}</span>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onAcceptInvite(decision.invite!)}
                    {...btnProps('primary', 'lg', 'w-full min-h-[50px] text-[15px] disabled:opacity-50')}
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{isBusy ? 'Confirming...' : 'Confirm & Join Teams'}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDeclineInvite(decision.invite!)}
                      {...btnProps('destructive', 'md', 'w-full disabled:opacity-50')}
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onSignOut}
                      {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              </>
            )}

            {decision.kind === 'invite_flow' && decision.mode === 'invalid_link' && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  This invite link has already been used or removed. Ask your Head Coach to text you a fresh Co-Coach invite link.
                </p>

                {accountLabel && (
                  <div className={`rounded-2xl border px-4 py-3 text-xs ${infoBoxClass}`}>
                    <span className={subtleText}>Signed in as </span>
                    <span className="font-bold break-all">{accountLabel}</span>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSwitchAccount}
                    {...btnProps('primary', 'lg', 'w-full min-h-[48px] disabled:opacity-50')}
                  >
                    <GoogleG className="w-4 h-4 shrink-0" />
                    <span>{isBusy ? 'Switching...' : 'Switch Google Account'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSignOut}
                    {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                  >
                    Sign Out
                  </button>
                  {isOpenMode && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onExitInviteToOpenApp}
                      className={`w-full py-2 text-xs font-semibold underline underline-offset-2 transition ${subtleText}`}
                    >
                      Continue to my own workspace
                    </button>
                  )}
                </div>
              </>
            )}

            {decision.kind === 'invite_flow' && decision.mode === 'wrong_account' && (
              <>
                <p className={`text-sm leading-relaxed ${subtleText}`}>
                  No pending invite was found for{' '}
                  <strong className={isDarkMode ? 'text-white' : 'text-slate-900'}>
                    {userEmail || 'this Google account'}
                  </strong>
                  . Switch to the Google account your Head Coach invited, or ask them for a new link.
                </p>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSwitchAccount}
                    {...btnProps('primary', 'lg', 'w-full min-h-[48px] disabled:opacity-50')}
                  >
                    <GoogleG className="w-4 h-4 shrink-0" />
                    <span>{isBusy ? 'Switching...' : 'Switch Google Account'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onSignOut}
                    {...btnProps('secondary', 'md', 'w-full disabled:opacity-50')}
                  >
                    Sign Out
                  </button>
                  {isOpenMode && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={onExitInviteToOpenApp}
                      className={`w-full py-2 text-xs font-semibold underline underline-offset-2 transition ${subtleText}`}
                    >
                      Continue to my own workspace
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
