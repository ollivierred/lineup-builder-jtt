import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { resolveAccessGate, resolveCloudSyncAuthorization } from '../src/utils/accessGate';
import { getAllowedCloudTeamUpdateKeys } from '../src/utils/coachPermissions';
import { sanitizeStateForCloud, type CoachInviteRecord } from '../src/utils/cloudSync';
import {
  buildAppRootUrl,
  buildCoachInviteUrl,
  buildGuestRsvpUrl,
  buildRsvpPollPlayers,
  buildRsvpUrl,
  extractCoachInviteIdFromUrl,
  generateGuestRsvpId,
  generateRsvpPollToken,
  getEffectiveRsvpResponseTs,
  isGuestRsvpSearchParam,
  isValidRsvpPollToken,
  parseGuestRsvpResponseDoc,
  parseRsvpResponseDoc,
  reconcileGuestRsvpResponsesIntoTeam,
  reconcileRsvpResponsesIntoTeam
} from '../src/utils/rsvpSync';
import { normalizeState } from '../src/utils/storage';
import {
  computeAllTeamSignatures,
  computeWorkspaceMetaSignature
} from '../src/utils/syncSignatures';
import {
  buildClubPracticeSession,
  buildMatchplayGuestInviteMessage,
  upsertPlayersIntoClubRoster
} from '../src/utils/teamHelpers';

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

    // Matchplay Guest Responses: strictly coach-only read (PII isolated), Matchplay-only write while open
    const guestSection = rules.slice(rules.indexOf('match /guestResponses/{guestId}'));
    expect(guestSection).toContain('isWorkspaceCoach(pollDoc().ownerId)');
    expect(guestSection).toContain("pollDoc().teamId == 'club_practice'");
    expect(guestSection).toContain('pollDoc().isOpen == true');
    expect(guestSection).toContain('isValidGuestRsvpResponse(incoming(), guestId)');
    expect(guestSection).toContain('isValidPollToken(guestId)');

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

describe('Repeated RSVP response updates & server-timestamp reconciliation', () => {
  it('prefers Firestore server Timestamp over skewed client updatedAtMs in parseRsvpResponseDoc', () => {
    const withToMillis = parseRsvpResponseDoc('p_1', {
      playerId: 'p_1',
      status: 'in',
      availabilityWindow: '1st Hr',
      note: ' Arriving on time ',
      updatedAtMs: 9_999_999_999_999,
      updatedAt: { toMillis: () => 1_750_000_001_000 }
    });
    expect(withToMillis.serverUpdatedAtMs).toBe(1_750_000_001_000);
    expect(getEffectiveRsvpResponseTs(withToMillis)).toBe(1_750_000_001_000);
    expect(withToMillis.note).toBe('Arriving on time');

    const withSecondsNanos = parseRsvpResponseDoc('p_2', {
      playerId: 'p_2',
      status: 'out',
      availabilityWindow: '1st Hr',
      note: '',
      updatedAtMs: 1_750_000_500_000,
      updatedAt: { seconds: 1_750_000_002, nanoseconds: 250_000_000 }
    });
    expect(withSecondsNanos.serverUpdatedAtMs).toBe(1_750_000_002_250);
    expect(getEffectiveRsvpResponseTs(withSecondsNanos)).toBe(1_750_000_002_250);
    // Availability window resets to 'full' when status is not 'in'
    expect(withSecondsNanos.availabilityWindow).toBe('full');

    const pendingWrite = parseRsvpResponseDoc('p_3', {
      playerId: 'p_3',
      status: 'in',
      availabilityWindow: 'full',
      note: '',
      updatedAtMs: 1_750_000_003_000,
      updatedAt: null
    });
    expect(pendingWrite.serverUpdatedAtMs).toBeUndefined();
    expect(getEffectiveRsvpResponseTs(pendingWrite)).toBe(1_750_000_003_000);
  });

  it('syncs 1st, 2nd, 3rd, and 4th RSVP changes cleanly, updating courts and activity events', () => {
    const state = normalizeState(null);
    let team = state.teams[0];
    const target = team.players[0];
    target.status = 'pending';
    target.available = false;
    delete target.rsvpUpdatedAtMs;
    delete target.rsvpResponseTs;
    delete target.availabilityWindow;
    delete target.rsvpNote;

    // 1st RSVP: IN (full)
    const r1 = reconcileRsvpResponsesIntoTeam(team, [
      {
        playerId: target.id,
        status: 'in',
        availabilityWindow: 'full',
        note: '',
        updatedAtMs: 1000,
        serverUpdatedAtMs: 1000
      }
    ]);
    expect(r1.changed).toBe(true);
    expect(r1.events.length).toBeGreaterThanOrEqual(1);
    expect(r1.team.players[0].status).toBe('in');
    expect(r1.team.players[0].rsvpResponseTs).toBe(1000);

    // Put player onto a 1st Hr and 2nd Hr court to verify court removal on 2nd RSVP
    team = {
      ...r1.team,
      courts: r1.team.courts.map((c, idx) =>
        idx === 0 || idx === 1 ? { ...c, slots: [target.id, ...c.slots.slice(1)] } : c
      )
    };

    // 2nd RSVP: change to OUT -> pulls from courts & emits drop event
    const r2 = reconcileRsvpResponsesIntoTeam(team, [
      {
        playerId: target.id,
        status: 'out',
        availabilityWindow: 'full',
        note: 'Sick today',
        updatedAtMs: 2000,
        serverUpdatedAtMs: 2000
      }
    ]);
    expect(r2.changed).toBe(true);
    expect(r2.team.players[0].status).toBe('out');
    expect(r2.team.players[0].available).toBe(false);
    expect(r2.team.players[0].rsvpNote).toBe('Sick today');
    expect(r2.team.players[0].rsvpResponseTs).toBe(2000);
    expect(r2.team.courts[0].slots).not.toContain(target.id);
    expect(r2.events.some((e) => e.kind === 'drop')).toBe(true);

    // 3rd RSVP: change back to IN (1st Hr only) with updated note
    const r3 = reconcileRsvpResponsesIntoTeam(r2.team, [
      {
        playerId: target.id,
        status: 'in',
        availabilityWindow: '1st Hr',
        note: 'Feeling better, 1st hr only',
        updatedAtMs: 3000,
        serverUpdatedAtMs: 3000
      }
    ]);
    expect(r3.changed).toBe(true);
    expect(r3.team.players[0].status).toBe('in');
    expect(r3.team.players[0].availabilityWindow).toBe('1st Hr');
    expect(r3.team.players[0].rsvpNote).toBe('Feeling better, 1st hr only');
    expect(r3.team.players[0].rsvpResponseTs).toBe(3000);

    // 4th RSVP: change to full match & clear note
    const r4 = reconcileRsvpResponsesIntoTeam(r3.team, [
      {
        playerId: target.id,
        status: 'in',
        availabilityWindow: 'full',
        note: '',
        updatedAtMs: 4000,
        serverUpdatedAtMs: 4000
      }
    ]);
    expect(r4.changed).toBe(true);
    expect(r4.team.players[0].status).toBe('in');
    expect(r4.team.players[0].availabilityWindow).toBeUndefined();
    expect(r4.team.players[0].rsvpNote).toBeUndefined();
    expect(r4.team.players[0].rsvpResponseTs).toBe(4000);
  });

  it('survives coach clock skew on manual overrides and pre-response edits', () => {
    const state = normalizeState(null);
    const team = state.teams[0];
    const target = team.players[0];

    // Coach manually marks player OUT before any RSVP (rsvpResponseTs = 0, coach clock 5 min in future)
    target.status = 'out';
    target.available = false;
    target.rsvpUpdatedAtMs = 1_750_000_300_000;
    target.rsvpResponseTs = 0;

    // Parent's 1st RSVP has server timestamp earlier than coach's skewed clock -> must still sync!
    const afterFirst = reconcileRsvpResponsesIntoTeam(team, [
      {
        playerId: target.id,
        status: 'in',
        availabilityWindow: 'full',
        note: '',
        updatedAtMs: 1_750_000_001_000,
        serverUpdatedAtMs: 1_750_000_001_000
      }
    ]);
    expect(afterFirst.changed).toBe(true);
    expect(afterFirst.team.players[0].status).toBe('in');
    expect(afterFirst.team.players[0].rsvpResponseTs).toBe(1_750_000_001_000);

    // Coach manually overrides player to OUT, anchoring rsvpResponseTs to 1_750_000_001_000 while coach clock is skewed forward
    const overriddenTeam = {
      ...afterFirst.team,
      players: afterFirst.team.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              status: 'out' as const,
              available: false,
              rsvpUpdatedAtMs: 1_750_000_999_000,
              rsvpResponseTs: 1_750_000_001_000
            }
          : p
      )
    };

    // Reload with unchanged Firestore response (same serverUpdatedAtMs) -> coach override is preserved
    const reloadCheck = reconcileRsvpResponsesIntoTeam(overriddenTeam, [
      {
        playerId: target.id,
        status: 'in',
        availabilityWindow: 'full',
        note: '',
        updatedAtMs: 1_750_000_001_000,
        serverUpdatedAtMs: 1_750_000_001_000
      }
    ]);
    expect(reloadCheck.changed).toBe(false);
    expect(reloadCheck.team.players[0].status).toBe('out');

    // Parent submits 2nd RSVP (server timestamp 1_750_000_005_000, still far behind coach's skewed clock!) -> MUST sync!
    const afterSecond = reconcileRsvpResponsesIntoTeam(overriddenTeam, [
      {
        playerId: target.id,
        status: 'in',
        availabilityWindow: '2nd Hr',
        note: 'Can make singles',
        updatedAtMs: 1_750_000_005_000,
        serverUpdatedAtMs: 1_750_000_005_000
      }
    ]);
    expect(afterSecond.changed).toBe(true);
    expect(afterSecond.team.players[0].status).toBe('in');
    expect(afterSecond.team.players[0].availabilityWindow).toBe('2nd Hr');
    expect(afterSecond.team.players[0].rsvpNote).toBe('Can make singles');
    expect(afterSecond.team.players[0].rsvpResponseTs).toBe(1_750_000_005_000);
  });

  it('handles same-browser pending writes and server echoes without duplicate events or stuck timestamps', () => {
    const state = normalizeState(null);
    const team = state.teams[0];
    const target = team.players[0];
    target.status = 'pending';
    target.available = false;
    delete target.rsvpUpdatedAtMs;
    delete target.rsvpResponseTs;

    // Pending write arrives from another tab in same browser whose clock is 10s AHEAD of Google server
    const pendingRes = reconcileRsvpResponsesIntoTeam(
      team,
      [
        {
          playerId: target.id,
          status: 'in',
          availabilityWindow: 'full',
          note: '',
          updatedAtMs: 1_750_000_010_000
        }
      ],
      new Set([target.id])
    );
    expect(pendingRes.changed).toBe(true);
    expect(pendingRes.team.players[0].status).toBe('in');
    expect(pendingRes.events.length).toBe(1);
    // rsvpResponseTs stays at 0 until server timestamp resolves
    expect(pendingRes.team.players[0].rsvpResponseTs).toBe(0);

    // Server confirmation echo arrives with true server timestamp (10s behind client clock)
    const serverEcho = reconcileRsvpResponsesIntoTeam(
      pendingRes.team,
      [
        {
          playerId: target.id,
          status: 'in',
          availabilityWindow: 'full',
          note: '',
          updatedAtMs: 1_750_000_010_000,
          serverUpdatedAtMs: 1_750_000_000_500
        }
      ],
      new Set([target.id])
    );
    expect(serverEcho.changed).toBe(true);
    expect(serverEcho.events.length).toBe(0);
    expect(serverEcho.team.players[0].rsvpResponseTs).toBe(1_750_000_000_500);

    // 2nd RSVP submitted 2 seconds later (server clock 1_750_000_002_500, still behind client clock!) syncs even on cold reload
    const secondOnReload = reconcileRsvpResponsesIntoTeam(serverEcho.team, [
      {
        playerId: target.id,
        status: 'out',
        availabilityWindow: 'full',
        note: '',
        updatedAtMs: 1_750_000_012_000,
        serverUpdatedAtMs: 1_750_000_002_500
      }
    ]);
    expect(secondOnReload.changed).toBe(true);
    expect(secondOnReload.team.players[0].status).toBe('out');
    expect(secondOnReload.events.length).toBe(1);
    expect(secondOnReload.team.players[0].rsvpResponseTs).toBe(1_750_000_002_500);
  });

  it('heals legacy skewed players on live updates and preserves rsvpResponseTs through normalize & cloud sanitize', () => {
    const state = normalizeState(null);
    state.teams[0].players[0].rsvpUpdatedAtMs = 1_900_000_000_000;
    delete state.teams[0].players[0].rsvpResponseTs;
    state.teams[0].players[0].status = 'in';

    // Live docChange from parent updating to OUT heals rsvpResponseTs to authoritative server timestamp
    const healed = reconcileRsvpResponsesIntoTeam(
      state.teams[0],
      [
        {
          playerId: state.teams[0].players[0].id,
          status: 'out',
          availabilityWindow: 'full',
          note: '',
          updatedAtMs: 1_750_000_005_000,
          serverUpdatedAtMs: 1_750_000_005_000
        }
      ],
      new Set([state.teams[0].players[0].id])
    );
    expect(healed.changed).toBe(true);
    expect(healed.team.players[0].status).toBe('out');
    expect(healed.team.players[0].rsvpResponseTs).toBe(1_750_000_005_000);

    // Persistence round-trip keeps both positive rsvpResponseTs and explicit 0
    state.teams[0].players[0].rsvpResponseTs = 1_750_000_005_000;
    state.teams[0].players[1].rsvpResponseTs = 0;

    const normalized = normalizeState(state);
    expect(normalized.teams[0].players[0].rsvpResponseTs).toBe(1_750_000_005_000);
    expect(normalized.teams[0].players[1].rsvpResponseTs).toBe(0);

    const sanitized = sanitizeStateForCloud(normalized);
    expect(sanitized.teams[0].players[0].rsvpResponseTs).toBe(1_750_000_005_000);
    expect(sanitized.teams[0].players[1].rsvpResponseTs).toBe(0);
  });
});

describe('Matchplay reusable Guest RSVP Link & Club Roster persistence', () => {
  it('builds reusable guest RSVP URLs, validates guest IDs, and parses guest query params', () => {
    const pollId = 'AbCdEfGh1234567890';
    const guestUrl = buildGuestRsvpUrl(pollId, 'https://coach.example.test/');
    expect(guestUrl).toBe(`https://coach.example.test/rsvp/?r=${pollId}&guest=1`);
    expect(buildGuestRsvpUrl('bad', 'https://coach.example.test/')).toBe('');

    const parsed = new URL(guestUrl);
    expect(isGuestRsvpSearchParam(parsed.searchParams)).toBe(true);
    expect(isGuestRsvpSearchParam(new URLSearchParams('r=AbCdEfGh1234567890'))).toBe(false);
    expect(isGuestRsvpSearchParam(new URLSearchParams('guest=true'))).toBe(true);

    const gid = generateGuestRsvpId();
    expect(gid.startsWith('g_')).toBe(true);
    expect(isValidRsvpPollToken(gid)).toBe(true);
  });

  it('formats Matchplay guest invite messages with session details and guest link', () => {
    const state = normalizeState(null);
    const practice = buildClubPracticeSession(state.teams, state.practiceSession, state.clubRoster);
    practice.matchInfo = {
      ...practice.matchInfo,
      opponent: 'Sunday Matchplay',
      date: 'Sun, Dec 20',
      startTime: '3:00 PM',
      endTime: '5:00 PM',
      checkInTime: '3:00 - 3:15 PM',
      location: 'KCRC Merriam'
    };

    const guestUrl = 'https://coach.example.test/rsvp/?r=AbCdEfGh1234567890&guest=1';
    const msg = buildMatchplayGuestInviteMessage(practice, guestUrl);
    expect(msg).toContain('Sunday Matchplay');
    expect(msg).toContain('Date: Sun, Dec 20');
    expect(msg).toContain('Time: 3:00 - 5:00 PM');
    expect(msg).toContain('Warmup: 3:00 - 3:15 PM');
    expect(msg).toContain('Location: KCRC Merriam');
    expect(msg).toContain(guestUrl);
    expect(msg).not.toContain('[Player Name]');
  });

  it('parses valid guest RSVP docs and rejects incomplete submissions', () => {
    const valid = parseGuestRsvpResponseDoc('g_AbCdEfGh12345678', {
      guestId: 'g_AbCdEfGh12345678',
      firstName: ' Maya ',
      lastName: ' Patel ',
      parentPhone: '9135550142',
      status: 'in',
      note: ' Arriving 10 min early ',
      updatedAtMs: 1_750_000_000_000,
      updatedAt: { toMillis: () => 1_750_000_001_000 }
    });
    expect(valid).not.toBeNull();
    expect(valid?.firstName).toBe('Maya');
    expect(valid?.lastName).toBe('Patel');
    expect(valid?.parentPhone).toBe('(913) 555-0142');
    expect(valid?.status).toBe('in');
    expect(valid?.note).toBe('Arriving 10 min early');
    expect(valid?.serverUpdatedAtMs).toBe(1_750_000_001_000);

    expect(
      parseGuestRsvpResponseDoc('g_AbCdEfGh12345678', {
        guestId: 'g_AbCdEfGh12345678',
        firstName: 'Maya',
        lastName: '',
        parentPhone: '9135550142',
        status: 'in',
        note: '',
        updatedAtMs: 1_750_000_000_000
      })
    ).toBeNull();

    expect(
      parseGuestRsvpResponseDoc('g_AbCdEfGh12345678', {
        guestId: 'g_AbCdEfGh12345678',
        firstName: 'Maya',
        lastName: 'Patel',
        parentPhone: '123',
        status: 'in',
        note: '',
        updatedAtMs: 1_750_000_000_000
      })
    ).toBeNull();
  });

  it('adds submitted guests as IN, persists them in clubRoster, deduplicates, and handles IN -> OUT changes', () => {
    const state = normalizeState(null);
    let practice = buildClubPracticeSession(state.teams, state.practiceSession, state.clubRoster);
    const initialCount = practice.players.length;
    const guestId = 'g_AbCdEfGh12345678';

    // 1. Brand-new guest confirms IN
    const r1 = reconcileGuestRsvpResponsesIntoTeam(practice, [
      {
        guestId,
        firstName: 'Maya',
        lastName: 'Patel',
        parentPhone: '(913) 555-0142',
        status: 'in',
        note: 'First time at matchplay',
        updatedAtMs: 1000,
        serverUpdatedAtMs: 1000
      }
    ]);
    expect(r1.changed).toBe(true);
    expect(r1.team.players.length).toBe(initialCount + 1);
    const added = r1.team.players.find((p) => p.id === guestId);
    expect(added).toBeDefined();
    expect(added?.name).toBe('Maya Patel');
    expect(added?.status).toBe('in');
    expect(added?.available).toBe(true);
    expect(added?.parentPhone).toBe('(913) 555-0142');
    expect(added?.rsvpNote).toBe('First time at matchplay');
    expect(r1.mergedPlayers.length).toBe(1);
    expect(r1.events.length).toBe(1);

    // Guest stays saved in clubRoster for future Matchplay sessions
    const updatedRoster = upsertPlayersIntoClubRoster(state.clubRoster, r1.mergedPlayers);
    const savedMember = updatedRoster.find((m) => m.name === 'Maya Patel');
    expect(savedMember).toBeDefined();
    expect(savedMember?.parentPhone).toBe('(913) 555-0142');

    // Rebuilding a fresh Matchplay session includes Maya Patel automatically from clubRoster
    const nextWeekPractice = buildClubPracticeSession(state.teams, null, updatedRoster);
    const nextWeekMaya = nextWeekPractice.players.find((p) => p.name === 'Maya Patel');
    expect(nextWeekMaya).toBeDefined();
    expect(nextWeekMaya?.parentPhone).toBe('(913) 555-0142');

    // 2. Idempotent on unchanged snapshot
    const idempotent = reconcileGuestRsvpResponsesIntoTeam(r1.team, [
      {
        guestId,
        firstName: 'Maya',
        lastName: 'Patel',
        parentPhone: '(913) 555-0142',
        status: 'in',
        note: 'First time at matchplay',
        updatedAtMs: 1000,
        serverUpdatedAtMs: 1000
      }
    ]);
    expect(idempotent.changed).toBe(false);

    // 3. Assign Maya to court 0, then guest updates status IN -> OUT
    practice = {
      ...r1.team,
      courts: r1.team.courts.map((c, idx) =>
        idx === 0 ? { ...c, slots: [guestId, ...c.slots.slice(1)] } : c
      )
    };
    const r2 = reconcileGuestRsvpResponsesIntoTeam(practice, [
      {
        guestId,
        firstName: 'Maya',
        lastName: 'Patel',
        parentPhone: '(913) 555-0142',
        status: 'out',
        note: 'Plans changed',
        updatedAtMs: 2000,
        serverUpdatedAtMs: 2000
      }
    ]);
    expect(r2.changed).toBe(true);
    expect(r2.team.players.find((p) => p.id === guestId)?.status).toBe('out');
    expect(r2.team.players.find((p) => p.id === guestId)?.available).toBe(false);
    expect(r2.team.courts[0].slots).not.toContain(guestId);
    expect(r2.events.some((e) => e.kind === 'drop')).toBe(true);
  });
});



