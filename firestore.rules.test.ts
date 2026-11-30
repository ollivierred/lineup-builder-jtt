// Security test suite specification for the "Dirty Dozen" adversarial payloads.
// Execute against the Firestore Emulator with @firebase/rules-unit-testing.

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on workspace',
    operation: 'get',
    path: '/users/uid_alice',
    auth: null,
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Unverified email workspace creation',
    operation: 'create',
    path: '/users/uid_alice',
    auth: { uid: 'uid_alice', email_verified: false },
    payload: {
      ownerId: 'uid_alice',
      activeTeamId: 'team_1',
      syncCode: 'code',
      templates: { availability: 'a', followup: 'b', lineup: 'c' }
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Cross-tenant read on another user team',
    operation: 'get',
    path: '/users/uid_alice/teams/team_1',
    auth: { uid: 'uid_bob', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Identity spoofing ownerId on team create',
    operation: 'create',
    path: '/users/uid_alice/teams/team_1',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      id: 'team_1',
      ownerId: 'uid_bob',
      name: 'Spoofed Squad',
      order: 0,
      matchInfo: { date: '', opponent: '', location: '', homeAway: 'Home', checkInTime: '', doublesTime: '', singlesTime: '' },
      players: [],
      courts: [],
      history: []
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Shadow ghost field injection on workspace',
    operation: 'update',
    path: '/users/uid_alice',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      isAdmin: true
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/users/uid_alice',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      ownerId: 'uid_alice',
      activeTeamId: 'team_1',
      syncCode: 'code',
      templates: { availability: 'a', followup: 'b', lineup: 'c' },
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Immutable ownerId tampering on update',
    operation: 'update',
    path: '/users/uid_alice/teams/team_1',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      ownerId: 'uid_bob'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Invalid document ID poisoning with spaces',
    operation: 'create',
    path: '/users/uid_alice/teams/bad id!@#',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      id: 'bad id!@#',
      ownerId: 'uid_alice',
      name: 'Bad ID Squad',
      order: 0
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Orphaned team write without parent workspace document',
    operation: 'create',
    path: '/users/uid_new/teams/team_1',
    auth: { uid: 'uid_new', email_verified: true },
    payload: {
      id: 'team_1',
      ownerId: 'uid_new',
      name: 'Orphan Squad',
      order: 0
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Value poisoning oversized team name (>120 chars)',
    operation: 'update',
    path: '/users/uid_alice/teams/team_1',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      name: 'X'.repeat(500)
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Array exhaustion (>100 players) or invalid element type',
    operation: 'update',
    path: '/users/uid_alice/teams/team_1',
    auth: { uid: 'uid_alice', email_verified: true },
    payload: {
      players: [12345]
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Unscoped root users collection list scrape',
    operation: 'list',
    path: '/users',
    auth: { uid: 'uid_alice', email_verified: true },
    expected: 'PERMISSION_DENIED'
  }
];
