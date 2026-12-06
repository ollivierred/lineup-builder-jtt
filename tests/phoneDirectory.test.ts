import { describe, expect, it } from 'bun:test';
import {
  applyPhonesToPlayer,
  extractPhonesFromText,
  findMatchingContact,
  mergePhonesIntoTeams,
  namesMatch,
  parseRosterCsv
} from '../src/utils/phoneDirectory';
import { normalizeState } from '../src/utils/storage';
import {
  computeStateSignature,
  normalizeEmail,
  sanitizeEditorEmails
} from '../src/utils/syncSignatures';

describe('phoneDirectory', () => {
  it('matches names with parenthetical notes and minor spelling differences', () => {
    expect(namesMatch('Alex Jordan (Mom)', 'Alex Jordan')).toBe(true);
    expect(namesMatch('Conner Smith', 'Connor Smith')).toBe(true);
    expect(namesMatch('Jordan Ellis', 'Maya Chen')).toBe(false);
  });

  it('parses structured CSV rosters and groups duplicate rows into multiple phones', () => {
    const csv = [
      'First,Last,Phone,Gender',
      'Jordan,Ellis,555-201-0001,M',
      'Jordan,"Ellis (Mom)",15552010002,M',
      'Maya,Chen,(555) 201-0003,F'
    ].join('\n');

    const entries = parseRosterCsv(csv);
    expect(entries).toHaveLength(2);
    expect(entries[0].name).toBe('Jordan Ellis');
    expect(entries[0].phones).toEqual(['(555) 201-0001', '(555) 201-0002']);
    expect(entries[1].gender).toBe('F');
  });

  it('parses multiple parent phone columns and multi-number cells in CSVs', () => {
    const csv = [
      'Name,Gender,Parent 1 Phone,Parent 2 Phone,Email',
      'Alex Rivera,M,555-100-1111,555-100-2222,family@example.com',
      'Sam Patel,F,"Mom: (555) 200-1111 / Dad: (555) 200-2222",,parent@example.com'
    ].join('\n');

    const entries = parseRosterCsv(csv);
    expect(entries).toHaveLength(2);
    expect(entries[0].phones).toEqual(['(555) 100-1111', '(555) 100-2222']);
    expect(entries[1].phones).toEqual(['(555) 200-1111', '(555) 200-2222']);
  });

  it('parses simple headerless CSV rows including extra phone columns', () => {
    const csv = [
      'Owen Brooks,M,5553334444,5556667777',
      'Harper Reid,5554445555,5558889999'
    ].join('\n');
    const entries = parseRosterCsv(csv);
    expect(entries).toHaveLength(2);
    expect(findMatchingContact('Owen Brooks', entries)?.phones).toEqual([
      '(555) 333-4444',
      '(555) 666-7777'
    ]);
    expect(findMatchingContact('Harper Reid', entries)?.phones).toEqual([
      '(555) 444-5555',
      '(555) 888-9999'
    ]);
  });

  it('extracts multiple numbers from delimited text and clears stale parentPhones when trimmed to one', () => {
    expect(extractPhonesFromText('(555) 111-2222; (555) 333-4444')).toEqual([
      '(555) 111-2222',
      '(555) 333-4444'
    ]);

    const player = {
      id: 'p1',
      name: 'Taylor Kim',
      gender: 'F',
      parentPhone: '(555) 111-2222',
      parentPhones: ['(555) 111-2222', '(555) 333-4444'],
      status: 'pending' as const,
      available: false
    };
    const trimmed = applyPhonesToPlayer(player, ['(555) 111-2222']);
    expect(trimmed.parentPhone).toBe('(555) 111-2222');
    expect(trimmed.parentPhones).toBeUndefined();
  });

  it('merges phone numbers into teams without overwriting or duplicating existing numbers', () => {
    const baseState = normalizeState(null);
    const targetPlayer = baseState.teams[0].players[0];
    targetPlayer.parentPhone = '(555) 111-2222';

    const result = mergePhonesIntoTeams(baseState.teams, [
      { name: targetPlayer.name, phones: ['1-555-111-2222', '555-999-8888'] }
    ]);

    expect(result.matchedPlayers).toBe(1);
    expect(result.addedNumbers).toBe(1);
    expect(result.teams[0].players[0].parentPhones).toEqual([
      '(555) 111-2222',
      '(555) 999-8888'
    ]);
  });
});

describe('storage & syncSignatures', () => {
  it('safely normalizes malformed input into valid seed state', () => {
    const state = normalizeState({ teams: 'invalid', coachContacts: [null, { name: 'Coach', phone: '5551239876' }] });
    expect(state.teams.length).toBeGreaterThan(0);
    expect(state.activeTeamId).toBe(state.teams[0].id);
    expect(state.coachContacts).toHaveLength(1);
    expect(state.coachContacts[0].phone).toBe('(555) 123-9876');
  });

  it('normalizes and deduplicates editor emails', () => {
    expect(normalizeEmail('  Coach@Example.COM ')).toBe('coach@example.com');
    expect(
      sanitizeEditorEmails(['Coach@Example.com', 'coach@example.com', 'not-an-email', 'a@b.co'])
    ).toEqual(['coach@example.com', 'a@b.co']);
  });

  it('changes state signature when team roster changes', () => {
    const s1 = normalizeState(null);
    const s2 = normalizeState(s1);
    expect(computeStateSignature(s1)).toBe(computeStateSignature(s2));

    s2.teams[0].name = 'Updated Squad Name';
    expect(computeStateSignature(s1)).not.toBe(computeStateSignature(s2));
  });
});
