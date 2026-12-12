import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { getAllowedCloudTeamUpdateKeys } from '../src/utils/coachPermissions';
import { sanitizeStateForCloud } from '../src/utils/cloudSync';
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
    expect(coCoachKeys).toContain('players');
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
  });
});
