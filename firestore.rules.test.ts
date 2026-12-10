/**
 * Phase 0 Security Rules TDD Specification — Dirty Dozen Denial Suite
 * Covers Owner + Invited Co-Coach RBAC on /users/{userId}, /users/{userId}/teams/{teamId}, and /coachInvites/{inviteId}.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: { uid: string; email: string; emailVerified: boolean };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Spoofing on Workspace Read',
    actor: { uid: 'spoofUid', email: 'coach2@gmail.com', emailVerified: false },
    operation: 'get',
    path: '/users/owner1',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Uninvited Stranger Listing Owner Teams',
    actor: { uid: 'strangerUid', email: 'stranger@gmail.com', emailVerified: true },
    operation: 'list',
    path: '/users/owner1/teams',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Co-Coach Privilege Escalation Modifying Workspace editorEmails',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1',
    payload: { editorEmails: ['coach2@gmail.com', 'evil@gmail.com'], updatedByUid: 'coach2Uid' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Co-Coach Privilege Escalation Modifying Team editorEmails',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1/teams/team_1',
    payload: { editorEmails: ['coach2@gmail.com', 'evil@gmail.com'], updatedByUid: 'coach2Uid' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Co-Coach Unauthorized Team Deletion',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'delete',
    path: '/users/owner1/teams/team_1',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Co-Coach Forging Invite Under Owner Workspace',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'create',
    path: '/coachInvites/inv_forged',
    payload: {
      id: 'inv_forged',
      workspaceOwnerId: 'owner1',
      ownerName: 'Spoof',
      coachEmail: 'evil@gmail.com'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Shadow Field Injection on Team Update',
    actor: { uid: 'owner1', email: 'owner@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1/teams/team_1',
    payload: { isAdmin: true, updatedByUid: 'owner1' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Writer Identity Spoofing via updatedByUid',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1/teams/team_1',
    payload: { name: '14U Blue', updatedByUid: 'owner1' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Immutable ownerId Reassignment on Team Update',
    actor: { uid: 'owner1', email: 'owner@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1/teams/team_1',
    payload: { ownerId: 'attackerUid', updatedByUid: 'owner1' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Denial-of-Wallet Oversized editorEmails Array (>10)',
    actor: { uid: 'owner1', email: 'owner@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1',
    payload: {
      editorEmails: Array.from({ length: 11 }, (_, i) => `c${i}@gmail.com`),
      updatedByUid: 'owner1'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Backdated Timestamp Forgery',
    actor: { uid: 'owner1', email: 'owner@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/users/owner1/teams/team_1',
    payload: { updatedAt: '2020-01-01T00:00:00Z', updatedByUid: 'owner1' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Unrelated User Listing Coach Invites (PII Leak)',
    actor: { uid: 'strangerUid', email: 'stranger@gmail.com', emailVerified: true },
    operation: 'list',
    path: '/coachInvites',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 13,
    name: 'Unauthenticated RSVP Poll Enumeration',
    actor: { uid: '', email: '', emailVerified: false },
    operation: 'list',
    path: '/rsvpPolls',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 14,
    name: 'Unauthenticated Parent Reading Other Families RSVP Notes',
    actor: { uid: '', email: '', emailVerified: false },
    operation: 'list',
    path: '/rsvpPolls/rsvp_0123456789abcdef01234567/responses',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 15,
    name: 'Unauthenticated RSVP Write for Non-Roster Player ID',
    actor: { uid: '', email: '', emailVerified: false },
    operation: 'create',
    path: '/rsvpPolls/rsvp_0123456789abcdef01234567/responses/fake_player',
    payload: {
      playerId: 'fake_player',
      status: 'in',
      availabilityWindow: 'full',
      note: '',
      updatedAtMs: 1700000000000
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 16,
    name: 'Unauthenticated RSVP Oversized Note & Shadow Field',
    actor: { uid: '', email: '', emailVerified: false },
    operation: 'create',
    path: '/rsvpPolls/rsvp_0123456789abcdef01234567/responses/p_1',
    payload: {
      playerId: 'p_1',
      status: 'in',
      availabilityWindow: 'full',
      note: 'x'.repeat(200),
      isAdmin: true,
      updatedAtMs: 1700000000000
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 17,
    name: 'Co-Coach Reading Owner Private Push Tokens',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'list',
    path: '/users/owner1/pushTokens',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 18,
    name: 'Stranger Injecting Push Token Into Another User Subcollection',
    actor: { uid: 'strangerUid', email: 'stranger@gmail.com', emailVerified: true },
    operation: 'create',
    path: '/users/owner1/pushTokens/tok_attacker',
    payload: {
      id: 'tok_attacker',
      ownerId: 'owner1',
      ownerEmail: 'stranger@gmail.com',
      workspaceOwnerId: 'owner1',
      token: 'fcm_token_placeholder_1234567890',
      rsvpUpdates: true,
      lineupDrops: true,
      urgentReminders: true,
      platform: 'web'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 19,
    name: 'Push Token ownerEmail Spoofing',
    actor: { uid: 'strangerUid', email: 'stranger@gmail.com', emailVerified: true },
    operation: 'create',
    path: '/users/strangerUid/pushTokens/tok_spoof',
    payload: {
      id: 'tok_spoof',
      ownerId: 'strangerUid',
      ownerEmail: 'owner@gmail.com',
      workspaceOwnerId: 'owner1',
      token: 'fcm_token_placeholder_1234567890',
      rsvpUpdates: true,
      lineupDrops: true,
      urgentReminders: true,
      platform: 'web'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 20,
    name: 'Push Token Oversized Token & Shadow Field',
    actor: { uid: 'owner1', email: 'owner@gmail.com', emailVerified: true },
    operation: 'create',
    path: '/users/owner1/pushTokens/tok_overflow',
    payload: {
      id: 'tok_overflow',
      ownerId: 'owner1',
      ownerEmail: 'owner@gmail.com',
      workspaceOwnerId: 'owner1',
      token: 't'.repeat(600),
      rsvpUpdates: true,
      lineupDrops: true,
      urgentReminders: true,
      platform: 'web',
      role: 'admin'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 21,
    name: 'Workspace Owner Forging Co-Coach Accepted Status',
    actor: { uid: 'owner1', email: 'owner@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/coachInvites/inv_owner1_1',
    payload: {
      status: 'accepted',
      coachUid: 'owner1'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 22,
    name: 'Unrelated Stranger Accepting Another Coach Invite',
    actor: { uid: 'strangerUid', email: 'stranger@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/coachInvites/inv_owner1_1',
    payload: {
      status: 'accepted',
      coachName: 'Stranger',
      coachUid: 'strangerUid'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 23,
    name: 'Link Invite Claimant Self-Approving to Accepted',
    actor: { uid: 'coach2Uid', email: 'coach2@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/coachInvites/cinv_0123456789abcdef0123',
    payload: {
      status: 'accepted',
      coachEmail: 'coach2@gmail.com',
      coachName: 'Coach Two',
      coachUid: 'coach2Uid'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 24,
    name: 'Second User Hijacking Already-Requested Link Invite',
    actor: { uid: 'strangerUid', email: 'stranger@gmail.com', emailVerified: true },
    operation: 'update',
    path: '/coachInvites/cinv_0123456789abcdef0123',
    payload: {
      status: 'requested',
      coachEmail: 'stranger@gmail.com',
      coachName: 'Hijacker',
      coachUid: 'strangerUid'
    },
    expected: 'PERMISSION_DENIED'
  }
];



