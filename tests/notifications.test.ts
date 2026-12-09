import { describe, expect, it } from 'bun:test';
import {
  buildRsvpActivityItem,
  formatRelativeTime,
  getDaysUntilMatch,
  parseMatchDateLocal
} from '../src/utils/notifications';

describe('notifications helpers', () => {
  it('parses JTT match dates and computes calendar days until match across year rollovers', () => {
    const refDec = new Date(2026, 11, 11, 15, 0, 0); // Dec 11, 2026
    expect(getDaysUntilMatch('Sun, Dec 13', refDec)).toBe(2);
    expect(getDaysUntilMatch('Fri, Dec 11', refDec)).toBe(0);
    expect(getDaysUntilMatch('Thu, Dec 10', refDec)).toBe(-1);
    expect(getDaysUntilMatch('Dec 13, 2026', refDec)).toBe(2);
    expect(getDaysUntilMatch('12/12/2026', refDec)).toBe(1);
    expect(getDaysUntilMatch('2026-12-13', refDec)).toBe(2);

    // Year rollover: Dec 30 -> Jan 2 should be +3 days
    const refYearEnd = new Date(2026, 11, 30, 10, 0, 0);
    const janParsed = parseMatchDateLocal('Sat, Jan 2', refYearEnd);
    expect(janParsed?.getFullYear()).toBe(2027);
    expect(getDaysUntilMatch('Sat, Jan 2', refYearEnd)).toBe(3);

    expect(getDaysUntilMatch('', refDec)).toBeNull();
    expect(getDaysUntilMatch('TBD', refDec)).toBeNull();
  });

  it('classifies new RSVPs, status changes, notes, and lineup-breaking drops cleanly', () => {
    const firstRsvp = buildRsvpActivityItem({
      teamId: 't1',
      teamName: 'Dirt Ballers',
      playerId: 'p1',
      playerName: 'Jordan Ellis',
      prevStatus: 'pending',
      nextStatus: 'in',
      nextWindow: '1st Hr',
      nextNote: 'Leaving at 5pm',
      pulledFromCourts: [],
      timestamp: 1000
    });
    expect(firstRsvp.kind).toBe('rsvp');
    expect(firstRsvp.title).toContain('confirmed IN (1st Hr only)');
    expect(firstRsvp.message).toContain('Leaving at 5pm');
    expect(firstRsvp.targetStep).toBe(1);

    const statusFlip = buildRsvpActivityItem({
      teamId: 't1',
      teamName: 'Dirt Ballers',
      playerId: 'p1',
      playerName: 'Jordan Ellis',
      prevStatus: 'in',
      nextStatus: 'out',
      pulledFromCourts: [],
      timestamp: 2000
    });
    expect(statusFlip.kind).toBe('change');
    expect(statusFlip.title).toContain('changed RSVP to OUT');

    const lineupDrop = buildRsvpActivityItem({
      teamId: 't1',
      teamName: 'Dirt Ballers',
      playerId: 'p1',
      playerName: 'Jordan Ellis',
      prevStatus: 'in',
      nextStatus: 'out',
      pulledFromCourts: ['Doubles #1'],
      timestamp: 3000
    });
    expect(lineupDrop.kind).toBe('drop');
    expect(lineupDrop.title).toContain('Lineup spot opened');
    expect(lineupDrop.message).toContain('Doubles #1');
    expect(lineupDrop.targetStep).toBe(2);

    const noteOnly = buildRsvpActivityItem({
      teamId: 't1',
      teamName: 'Dirt Ballers',
      playerId: 'p1',
      playerName: 'Jordan Ellis',
      prevStatus: 'in',
      nextStatus: 'in',
      nextNote: 'Running 10 min late',
      pulledFromCourts: [],
      timestamp: 4000
    });
    expect(noteOnly.kind).toBe('note');
    expect(noteOnly.title).toContain('New note from Jordan Ellis');
  });

  it('formats relative timestamps concisely', () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeTime(now - 20_000, now)).toBe('Just now');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5m ago');
    expect(formatRelativeTime(now - 3 * 3600_000, now)).toBe('3h ago');
    expect(formatRelativeTime(now - 25 * 3600_000, now)).toBe('Yesterday');
  });
});
