import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { resolveAccessGate, resolveCloudSyncAuthorization } from '../src/utils/accessGate';
import { getAllowedCloudTeamUpdateKeys } from '../src/utils/coachPermissions';
import { sanitizeStateForCloud, type CoachInviteRecord } from '../src/utils/cloudSync';
import {
  buildAppRootUrl,
  buildCoachInviteUrl,
  buildRsvpPollPlayers,
  buildRsvpUrl,
  extractCoachInviteIdFromUrl,
  generateRsvpPollToken,
  isValidRsvpPollToken
} from '../src/utils/rsvpSync';
import { normalizeState } from '../src/utils/storage';
import {
  computeAllTeamSignatures,
  computeWorkspaceMetaSignature
} from '../src/utils/syncSignatures';

describe('Parent RSVP & Coach Invite integration contracts', () => {
  it('generates valid unguessable RSVP poll tokens and rejects weak or malformed tokens', () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const tok = generateRsvpPollToken();
      expect(isValidRsvpPollToken(tok)).toBe(true);
      expect(tok.length).toBeGreaterThanOrEqual(16);
      expect(tok.length).toBeLessThanOrEqual(64);
      tokens.add(tok);
    }
    expect(tokens.size).toBe(20);

    expect(isValidRsvpPollToken('')).toBe(false);
    expect(isValidRsvpPollToken('too-short')).toBe(false);
    expect(isValidRsvpPollToken('../etc/passwd-123456')).toBe(false);
    expect(isValidRsvpPollToken('has spaces inside token')).toBe(false);
    expect(isValidRsvpPollToken('a'.repeat(65))).toBe(false);
  });

  it('builds zero-PII RSVP poll rosters without leaking phone numbers or private notes', () => {
    const state = normalizeState(null);
    const team = state.teams[0];
    team.players = [
      {
        id: 'p_alpha',
        name: 'Jordan Rivera',
        gender: 'F',
        parentPhone: '(555) 111-2222',
        parentPhones: ['(555) 111-2222', '(555) 333-4444'],
        status: 'in',
        available: true,
        availabilityWindow: '1st Hr',
        rsvpNote: 'Private family travel note'
      },
      {
        id: 'p_beta',
        name: 'Taylor Kim',
        gender: 'M',
        parentPhone: '(555) 999-8888',
        status: 'out',
        available: false
      }
    ];

    const { players, playerIds } = buildRsvpPollPlayers(team);
    expect(playerIds).toEqual(['p_alpha', 'p_beta']);
    expect(players).toEqual([
      { id: 'p_alpha', name: 'Jordan Rivera' },
      { id: 'p_beta', name: 'Taylor Kim' }
    ]);

    for (const entry of players) {
      expect(Object.keys(entry).sort()).toEqual(['id', 'name']);
    }
  });

  it('constructs clean root, multi-sibling RSVP, and single-use coach invite URLs', () => {
    const token = 'AbCdEfGh1234567890';
    expect(buildAppRootUrl('https://coach.example.test/rsvp/?r=old')).toBe(
      'https://coach.example.test/'
    );
    expect(buildAppRootUrl('https://coach.example.test/app/index.html?foo=1#bar')).toBe(
      'https://coach.example.test/app/'
    );

    const multiSiblingUrl = buildRsvpUrl(
      token,
      ['p_sib1', 'p_sib2', 'p_sib1', '  '],
      'https://coach.example.test/'
    );
    expect(multiSiblingUrl).toBe(
      `https://coach.example.test/rsvp/?r=${token}&p=p_sib1,p_sib2`
    );

    expect(buildRsvpUrl('bad', 'p_1', 'https://coach.example.test/')).toBe('');

    const inviteUrl = buildCoachInviteUrl('InvToken_9876543210', 'https://coach.example.test/');
    expect(inviteUrl).toBe('https://coach.example.test/?coachInvite=InvToken_9876543210');
    expect(extractCoachInviteIdFromUrl(inviteUrl)).toBe('InvToken_9876543210');
    expect(extractCoachInviteIdFromUrl('https://coach.example.test/?coachInvite=bad/id')).toBeNull();
  });
});

describe('Head Coach vs. Match-Day Coach cloud sync & rules integration', () => {
  it('enforces volumetric caps and strips invalid poll tokens during cloud sanitization', () => {
    const state = normalizeState(null);
    state.templates.availability = 'A'.repeat(6000);
    state.teams[0].rsvpPollId = 'short-invalid';
    state.teams[0].players[0].rsvpNote = 'N'.repeat(200);
    state.teams[0].players[0].parentPhones = [
      '555-100-0001',
      '555-100-0002',
      '555-100-0003',
      '555-100-0004',
      '555-100-0005'
    ];
    state.teams[0].players[0].status = 'out';
    state.teams[0].players[0].availabilityWindow = '2nd Hr';

    const sanitized = sanitizeStateForCloud(state);
    expect(sanitized.templates.availability.length).toBe(5000);
    expect(sanitized.teams[0].rsvpPollId).toBeUndefined();
    expect(sanitized.teams[0].players[0].rsvpNote?.length).toBe(120);
    expect(sanitized.teams[0].players[0].parentPhones?.length).toBe(4);
    // Availability window is cleared when player is OUT
    expect(sanitized.teams[0].players[0].availabilityWindow).toBeUndefined();
    expect(sanitized.teams[0].players[0].available).toBe(false);
  });

  it('isolates Match-Day Coach team mutations from workspace metadata and other teams', () => {
    const before = normalizeState(null);
    const after = structuredClone(before);

    // Simulate Match-Day Coach marking a pending player IN and assigning them to Team 0 court 0
    const pendingIdx = after.teams[0].players.findIndex((p) => p.status !== 'in');
    const targetPlayer = after.teams[0].players[pendingIdx >= 0 ? pendingIdx : 1];
    targetPlayer.status = 'in';
    targetPlayer.available = true;
    after.teams[0].courts[0].slots[0] = targetPlayer.id;

    const sigsBefore = computeAllTeamSignatures(before.teams);
    const sigsAfter = computeAllTeamSignatures(after.teams);

    expect(sigsAfter.get(before.teams[0].id)).not.toBe(sigsBefore.get(before.teams[0].id));
    if (before.teams[1]) {
      expect(sigsAfter.get(before.teams[1].id)).toBe(sigsBefore.get(before.teams[1].id));
    }

    // Workspace meta stays identical for both Head Coach and Match-Day Coach
    expect(computeWorkspaceMetaSignature(after, true)).toBe(
      computeWorkspaceMetaSignature(before, true)
    );
    expect(computeWorkspaceMetaSignature(after, false)).toBe(
      computeWorkspaceMetaSignature(before, false)
    );

    // Match-Day Coach update key scope strictly excludes admin fields
    const coCoachKeys = getAllowedCloudTeamUpdateKeys(false);
    expect(coCoachKeys).not.toContain('schedule');
    expect(coCoachKeys).not.toContain('rsvpPollId');
    expect(coCoachKeys).not.toContain('deletedHistory');
    expect(coCoachKeys).not.toContain('editorEmails');
    expect(coCoachKeys).not.toContain('players');
    expect(coCoachKeys).toContain('matchInfo');
    expect(coCoachKeys).toContain('courts');
    expect(coCoachKeys).toContain('history');
  });

  it('enforces Parent RSVP privacy, poll enumeration blocks, and Co-Coach invite state machine in firestore.rules', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');

    // Global default-deny safety net
    expect(rules).toContain('match /{document=**} {\n      allow read, write: if false;');

    // RSVP Polls: unguessable token get only, no list enumeration, Head Coach write only
    const rsvpSection = rules.slice(rules.indexOf('match /rsvpPolls/{pollId}'));
    expect(rsvpSection).toContain('allow get: if isValidPollToken(pollId);');
    expect(rsvpSection).toContain('allow list: if false;');
    expect(rsvpSection).toContain('isWorkspaceOwner(incoming().ownerId)');
    expect(rsvpSection).toContain('isWorkspaceOwner(existing().ownerId)');

    // RSVP Responses: private to workspace coaches; parents can only write when poll is open & playerId is on roster
    expect(rsvpSection).toContain('isWorkspaceCoach(pollDoc().ownerId)');
    expect(rsvpSection).toContain('pollDoc().isOpen == true');
    expect(rsvpSection).toContain('playerId in pollDoc().playerIds');
    expect(rsvpSection).toContain(
      "incoming().diff(existing()).affectedKeys().hasOnly(['status', 'availabilityWindow', 'note', 'updatedAtMs', 'updatedAt'])"
    );

    // Co-Coach invites: single-use link claim transitions pending -> requested, owner approves requested -> accepted/declined
    const inviteSection = rules.slice(
      rules.indexOf('match /coachInvites/{inviteId}'),
      rules.indexOf('match /rsvpPolls/{pollId}')
    );
    expect(inviteSection).toContain("existing().status == 'pending'");
    expect(inviteSection).toContain("incoming().status == 'requested'");
    expect(inviteSection).toContain('existing().workspaceOwnerId != request.auth.uid');
    expect(inviteSection).toContain("existing().status == 'requested'");
    expect(inviteSection).toContain("incoming().status in ['accepted', 'declined']");

    // Global access mode config: zero-PII get-only for docId == 'access', Head Coach write only, no delete/list
    expect(rules).toContain("function isAppOwner()");
    expect(rules).toContain("function isOpenAccessMode()");
    const appSettingsSection = rules.slice(
      rules.indexOf('match /appSettings/{docId}'),
      rules.indexOf('match /users/{userId}')
    );
    expect(appSettingsSection).toContain("allow get: if docId == 'access';");
    expect(appSettingsSection).toContain('allow list: if false;');
    expect(appSettingsSection).toContain('allow create: if isAppOwner()');
    expect(appSettingsSection).toContain('allow update: if isAppOwner()');
    expect(appSettingsSection).toContain('allow delete: if false;');

    // Workspace creation is gated by Private Club vs Open Coach mode server-side
    const usersSection = rules.slice(
      rules.indexOf('match /users/{userId}'),
      rules.indexOf('match /teams/{teamId}')
    );
    expect(usersSection).toContain('(isAppOwner() || isOpenAccessMode())');
  });
});

describe('Private Club Mode, Open Coach Mode & Clean Co-Coach Invite Gate', () => {
  const sampleAcceptedInvite: CoachInviteRecord = {
    id: 'cinv_sampleaccepted01',
    workspaceOwnerId: 'owner_head_coach',
    ownerName: 'Coach Morgan',
    coachEmail: 'assistant@example.test',
    inviteMode: 'link',
    status: 'accepted'
  };

  const sampleRequestedInvite: CoachInviteRecord = {
    id: 'cinv_samplerequested1',
    workspaceOwnerId: 'owner_head_coach',
    ownerName: 'Coach Morgan',
    coachEmail: 'assistant@example.test',
    inviteMode: 'link',
    status: 'requested'
  };

  const sampleClaimableInvite: CoachInviteRecord = {
    id: 'cinv_sampleclaimable1',
    workspaceOwnerId: 'owner_head_coach',
    ownerName: 'Coach Morgan',
    coachEmail: '',
    inviteMode: 'link',
    status: 'pending'
  };

  it('enforces Private Club Mode for signed-out and unapproved users while allowing Head Coach and approved Co-Coaches', () => {
    // Signed-out visitor in Private Club Mode -> clean sign-in gate
    expect(
      resolveAccessGate({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: false,
        isAppOwner: false,
        hasLoadedInvites: false,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: false,
        incomingInvites: [],
        coCoachInviteModalState: null
      })
    ).toEqual({ kind: 'private_signin' });

    // Signed-in unapproved visitor in Private Club Mode -> invite_required screen
    expect(
      resolveAccessGate({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasLoadedInvites: true,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: false,
        incomingInvites: [],
        coCoachInviteModalState: null
      })
    ).toEqual({ kind: 'invite_required' });

    // Head Coach gets instant access even before access mode or invites load
    expect(
      resolveAccessGate({
        accessMode: 'private',
        isAccessModeLoaded: false,
        isAuthReady: true,
        isSignedInVerified: true,
        isAppOwner: true,
        hasLoadedInvites: false,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: false,
        incomingInvites: [],
        coCoachInviteModalState: null
      })
    ).toEqual({ kind: 'allow' });

    // Approved Co-Coach enters directly
    expect(
      resolveAccessGate({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasLoadedInvites: true,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: false,
        incomingInvites: [sampleAcceptedInvite],
        coCoachInviteModalState: null
      })
    ).toEqual({ kind: 'allow' });

    // Offline match-day continuity for previously approved Co-Coach
    expect(
      resolveAccessGate({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasLoadedInvites: false,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: true,
        incomingInvites: [],
        coCoachInviteModalState: null
      })
    ).toEqual({ kind: 'allow' });

    // Waiting Co-Coach stays on clean waiting_approval full-screen gate
    expect(
      resolveAccessGate({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasLoadedInvites: true,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: false,
        incomingInvites: [sampleRequestedInvite],
        coCoachInviteModalState: null
      })
    ).toEqual({
      kind: 'invite_flow',
      mode: 'waiting_approval',
      invite: sampleRequestedInvite
    });
  });

  it('keeps Co-Coach invite links cleanly gated in BOTH Open Coach Mode and Private Club Mode', () => {
    expect(
      resolveAccessGate({
        accessMode: 'open',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: false,
        isAppOwner: false,
        hasLoadedInvites: false,
        hasPendingInviteLink: true,
        hasOfflineApprovedAccess: false,
        incomingInvites: [],
        coCoachInviteModalState: { mode: 'signin', invite: null }
      })
    ).toEqual({ kind: 'invite_flow', mode: 'signin', invite: null });

    expect(
      resolveAccessGate({
        accessMode: 'open',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasLoadedInvites: true,
        hasPendingInviteLink: true,
        hasOfflineApprovedAccess: false,
        incomingInvites: [],
        coCoachInviteModalState: { mode: 'claim', invite: sampleClaimableInvite }
      })
    ).toEqual({
      kind: 'invite_flow',
      mode: 'claim',
      invite: sampleClaimableInvite
    });

    // Normal visitor in Open Coach Mode (no invite link) enters directly
    expect(
      resolveAccessGate({
        accessMode: 'open',
        isAccessModeLoaded: true,
        isAuthReady: true,
        isSignedInVerified: false,
        isAppOwner: false,
        hasLoadedInvites: false,
        hasPendingInviteLink: false,
        hasOfflineApprovedAccess: false,
        incomingInvites: [],
        coCoachInviteModalState: null
      })
    ).toEqual({ kind: 'allow' });
  });

  it('never bootstraps a personal cloud workspace while claiming a co-coach invite or in Private Club Mode', () => {
    // Signing in via invite link in Open Mode still blocks personal workspace creation
    expect(
      resolveCloudSyncAuthorization({
        accessMode: 'open',
        isAccessModeLoaded: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasPendingInviteLink: true,
        hasLoadedInvites: true,
        hasOfflineApprovedAccess: false,
        actorUid: 'manager_uid',
        targetOwnerId: 'manager_uid',
        incomingInvites: []
      })
    ).toEqual({ canSyncCloud: false, canBootstrapOwnWorkspace: false });

    // Non-owner in Private Club Mode cannot create/sync own workspace
    expect(
      resolveCloudSyncAuthorization({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasPendingInviteLink: false,
        hasLoadedInvites: true,
        hasOfflineApprovedAccess: false,
        actorUid: 'stranger_uid',
        targetOwnerId: 'stranger_uid',
        incomingInvites: []
      })
    ).toEqual({ canSyncCloud: false, canBootstrapOwnWorkspace: false });

    // Approved Co-Coach in Private Club Mode can sync the Head Coach's shared workspace (without bootstrapping own)
    expect(
      resolveCloudSyncAuthorization({
        accessMode: 'private',
        isAccessModeLoaded: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasPendingInviteLink: false,
        hasLoadedInvites: true,
        hasOfflineApprovedAccess: false,
        actorUid: 'manager_uid',
        targetOwnerId: 'owner_head_coach',
        incomingInvites: [sampleAcceptedInvite]
      })
    ).toEqual({ canSyncCloud: true, canBootstrapOwnWorkspace: false });

    // Open Coach Mode allows a separate coach to bootstrap their own workspace when not on an invite link
    expect(
      resolveCloudSyncAuthorization({
        accessMode: 'open',
        isAccessModeLoaded: true,
        isSignedInVerified: true,
        isAppOwner: false,
        hasPendingInviteLink: false,
        hasLoadedInvites: true,
        hasOfflineApprovedAccess: false,
        actorUid: 'other_coach_uid',
        targetOwnerId: 'other_coach_uid',
        incomingInvites: []
      })
    ).toEqual({ canSyncCloud: true, canBootstrapOwnWorkspace: true });
  });
});

