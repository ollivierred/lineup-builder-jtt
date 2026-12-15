import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import type { AppState, SettingsTab } from '../src/types';
import {
  MATCH_DAY_CLOUD_TEAM_KEYS,
  OWNER_CLOUD_TEAM_KEYS,
  OWNER_ONLY_SETTINGS_TABS,
  canAccessSettingsTab,
  canEditMatchDetails,
  canManageSeasonAdmin,
  getAllowedCloudTeamUpdateKeys,
  isMatchDetailsLocked,
  isOwnerOnlySettingsTab
} from '../src/utils/coachPermissions';
import { computeWorkspaceMetaSignature } from '../src/utils/syncSignatures';

function makeSampleState(): AppState {
  return {
    activeTeamId: 'team-1',
    syncCode: 'TEAM2026',
    templates: {
      availability: 'Check in for match',
      followup: 'Reminder to reply',
      lineup: 'Here is our lineup'
    },
    coachContacts: [{ id: 'c1', name: 'Coach Rivera', phone: '(555) 100-2000', role: 'Assistant' }],
    teams: [
      {
        id: 'team-1',
        name: 'Baseline Blazers',
        matchInfo: {
          date: 'Sun, Nov 15',
          opponent: 'Valley Aces',
          location: 'Home Courts',
          homeAway: 'Home',
          checkInTime: '3:45 PM',
          doublesTime: '4:00 PM',
          singlesTime: '5:00 PM'
        },
        players: [],
        courts: [],
        history: []
      }
    ]
  };
}

describe('Match-Day Coach Mode permissions', () => {
  it('allows Head Coach access to all settings tabs and restricts Match-Day Coaches to safe tabs', () => {
    const allTabs: SettingsTab[] = ['roster', 'templates', 'teams', 'coaches', 'backup', 'help'];
    for (const tab of allTabs) {
      expect(canAccessSettingsTab(tab, true)).toBe(true);
    }

    for (const restrictedTab of OWNER_ONLY_SETTINGS_TABS) {
      expect(isOwnerOnlySettingsTab(restrictedTab)).toBe(true);
      expect(canAccessSettingsTab(restrictedTab, false)).toBe(false);
    }

    expect(canAccessSettingsTab('coaches', false)).toBe(true);
    expect(canAccessSettingsTab('help', false)).toBe(true);
  });

  it('locks match details and season admin for Match-Day Coaches', () => {
    // Head Coach unlocked
    expect(
      isMatchDetailsLocked({ isWorkspaceOwner: true, detailsLocked: false })
    ).toBe(false);
    expect(
      canEditMatchDetails({ isWorkspaceOwner: true, detailsLocked: false })
    ).toBe(true);

    // Head Coach with manual lock enabled
    expect(
      isMatchDetailsLocked({ isWorkspaceOwner: true, detailsLocked: true })
    ).toBe(true);

    // Match-Day Coach always has match details locked
    expect(
      isMatchDetailsLocked({ isWorkspaceOwner: false, detailsLocked: false })
    ).toBe(true);
    expect(
      canEditMatchDetails({ isWorkspaceOwner: false, detailsLocked: false })
    ).toBe(false);

    // Season admin is Head Coach only
    expect(canManageSeasonAdmin(true)).toBe(true);
    expect(canManageSeasonAdmin(false)).toBe(false);
  });

  it('scopes cloud team update keys for Match-Day Coaches vs Head Coaches', () => {
    expect(getAllowedCloudTeamUpdateKeys(false)).toEqual(MATCH_DAY_CLOUD_TEAM_KEYS);
    expect(getAllowedCloudTeamUpdateKeys(true)).toEqual(OWNER_CLOUD_TEAM_KEYS);

    const coCoachKeys = getAllowedCloudTeamUpdateKeys(false);
    expect(coCoachKeys).not.toContain('name');
    expect(coCoachKeys).not.toContain('order');
    expect(coCoachKeys).not.toContain('players');
    expect(coCoachKeys).not.toContain('schedule');
    expect(coCoachKeys).not.toContain('rsvpPollId');
    expect(coCoachKeys).not.toContain('deletedHistory');
    expect(coCoachKeys).not.toContain('editorEmails');
    expect(coCoachKeys).not.toContain('seasonStatus');
    expect(coCoachKeys).not.toContain('archivedSeasons');
    expect(OWNER_CLOUD_TEAM_KEYS).toContain('seasonStatus');
    expect(OWNER_CLOUD_TEAM_KEYS).toContain('archivedSeasons');
  });

  it('keeps workspace meta signature stable for invited co-coaches regardless of template/contact mutations', () => {
    const base = makeSampleState();
    const mutated: AppState = {
      ...base,
      activeTeamId: 'team-2',
      templates: {
        ...base.templates,
        lineup: 'Changed template text'
      },
      coachContacts: []
    };

    expect(computeWorkspaceMetaSignature(base, false)).toBe('editor');
    expect(computeWorkspaceMetaSignature(mutated, false)).toBe('editor');
    expect(computeWorkspaceMetaSignature(base, true)).not.toBe(
      computeWorkspaceMetaSignature(mutated, true)
    );
  });

  it('enforces Match-Day Coach Mode boundaries in firestore.rules', () => {
    const rulesPath = path.resolve(import.meta.dirname, '..', 'firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');

    // 1. /users/{userId} allow update must be owner-only (no Tier 2 co-coach branch)
    const usersSectionMatch = rules.match(
      /match \/users\/\{userId\}\s*\{[\s\S]*?match \/teams\/\{teamId\}/
    );
    expect(usersSectionMatch).not.toBeNull();
    const usersSection = usersSectionMatch![0];
    const usersUpdateMatch = usersSection.match(/allow update:[\s\S]*?allow delete:/);
    expect(usersUpdateMatch).not.toBeNull();
    expect(usersUpdateMatch![0]).toContain('allow update: if isOwner(userId)');
    expect(usersUpdateMatch![0]).not.toContain('isListedEditor');

    // 2. /users/{userId}/teams/{teamId} allow create must be owner-only
    const teamsSectionMatch = rules.match(
      /match \/teams\/\{teamId\}\s*\{[\s\S]*?match \/pushTokens\/\{tokenId\}/
    );
    expect(teamsSectionMatch).not.toBeNull();
    const teamsSection = teamsSectionMatch![0];
    const teamsCreateMatch = teamsSection.match(/allow create:[\s\S]*?allow update:/);
    expect(teamsCreateMatch).not.toBeNull();
    expect(teamsCreateMatch![0]).toContain('allow create: if isOwner(userId)');
    expect(teamsCreateMatch![0]).not.toContain('isListedEditor');

    // 3. Tier 2 team allow update must restrict affectedKeys to MATCH_DAY_CLOUD_TEAM_KEYS
    // while allowing full lineup editing (including adding/removing courts) and keeping players/admin immutable
    const expectedKeysRule = `affectedKeys().hasOnly([${MATCH_DAY_CLOUD_TEAM_KEYS.map((k) => `'${k}'`).join(', ')}])`;
    expect(teamsSection).toContain(expectedKeysRule);
    expect(teamsSection).toContain('incoming().name == existing().name');
    expect(teamsSection).toContain('incoming().order == existing().order');
    expect(teamsSection).toContain('incoming().players == existing().players');
    expect(teamsSection).not.toContain('incoming().courts.size() == existing().courts.size()');

    // 4. /rsvpPolls/{pollId} create/update/delete must require isWorkspaceOwner
    const rsvpSectionMatch = rules.match(/match \/rsvpPolls\/\{pollId\}\s*\{[\s\S]*$/);
    expect(rsvpSectionMatch).not.toBeNull();
    const rsvpSection = rsvpSectionMatch![0];
    const rsvpPollHead = rsvpSection.split('match /responses/{playerId}')[0];
    expect(rsvpPollHead).toContain('isWorkspaceOwner(incoming().ownerId)');
    expect(rsvpPollHead).toContain('isWorkspaceOwner(existing().ownerId)');
    expect(rsvpPollHead).not.toContain('isWorkspaceCoach');

    // 5. /rsvpPolls/{pollId}/responses/{playerId} keeps live read for co-coaches, owner-only delete
    const rsvpResponsesSection = rsvpSection.split('match /responses/{playerId}')[1];
    expect(rsvpResponsesSection).toContain('isWorkspaceCoach(pollDoc().ownerId)');
    expect(rsvpResponsesSection).toContain('isWorkspaceOwner(pollDoc().ownerId)');
  });
});
