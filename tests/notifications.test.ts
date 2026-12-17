import { describe, expect, it } from 'bun:test';
import {
  buildRsvpActivityItem,
  formatRelativeTime,
  getDaysUntilMatch,
  getMatchEndDateTime,
  hasMatchTimePassed,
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

  it('determines whether matchday and scheduled match times have passed', () => {
    const standardMatch = {
      date: 'Sun, Dec 13',
      checkInTime: '3:45 PM',
      doublesTime: '4:00 PM',
      singlesTime: '5:00 PM'
    };

    // Days before matchday
    expect(hasMatchTimePassed(standardMatch, new Date(2026, 11, 10, 10, 0))).toBe(false);
    // Matchday before start
    expect(hasMatchTimePassed(standardMatch, new Date(2026, 11, 13, 15, 30))).toBe(false);
    // Matchday during Doubles & Singles
    expect(hasMatchTimePassed(standardMatch, new Date(2026, 11, 13, 16, 30))).toBe(false);
    expect(hasMatchTimePassed(standardMatch, new Date(2026, 11, 13, 17, 59))).toBe(false);
    // Right after Singles hour ends (6:00 PM)
    const end = getMatchEndDateTime(standardMatch, new Date(2026, 11, 13, 12, 0));
    expect(end?.getHours()).toBe(18);
    expect(end?.getMinutes()).toBe(0);
    expect(hasMatchTimePassed(standardMatch, new Date(2026, 11, 13, 18, 0))).toBe(true);

    // Explicit time range uses the end of the range
    const rangeMatch = {
      date: 'Sun, Dec 13',
      checkInTime: '12:45 PM',
      doublesTime: '1:00 - 2:00 PM',
      singlesTime: '2:00 - 3:00 PM'
    };
    expect(hasMatchTimePassed(rangeMatch, new Date(2026, 11, 13, 14, 59))).toBe(false);
    expect(hasMatchTimePassed(rangeMatch, new Date(2026, 11, 13, 15, 0))).toBe(true);

    // Date-only (no times set) waits until after the match day passes
    const dateOnlyMatch = {
      date: 'Sun, Dec 13',
      checkInTime: '',
      doublesTime: '',
      singlesTime: ''
    };
    expect(hasMatchTimePassed(dateOnlyMatch, new Date(2026, 11, 13, 21, 0))).toBe(false);
    expect(hasMatchTimePassed(dateOnlyMatch, new Date(2026, 11, 14, 0, 1))).toBe(true);

    // Unparseable or blank date never triggers
    expect(
      hasMatchTimePassed(
        { date: '', checkInTime: '3:45 PM', doublesTime: '4:00 PM', singlesTime: '5:00 PM' },
        new Date(2026, 11, 14, 10, 0)
      )
    ).toBe(false);

    // Matchplay session uses explicit endTime (e.g. 3:00 - 5:00 PM) over legacy singlesTime
    const matchplaySession = {
      date: 'Sun, Dec 20',
      checkInTime: '3:00 - 3:25 PM',
      doublesTime: '3:25 PM',
      singlesTime: '3:55 PM',
      startTime: '3:00 PM',
      endTime: '5:00 PM'
    };
    const mpEnd = getMatchEndDateTime(matchplaySession, new Date(2026, 11, 20, 12, 0));
    expect(mpEnd?.getHours()).toBe(17);
    expect(mpEnd?.getMinutes()).toBe(0);
    expect(hasMatchTimePassed(matchplaySession, new Date(2026, 11, 20, 16, 59))).toBe(false);
    expect(hasMatchTimePassed(matchplaySession, new Date(2026, 11, 20, 17, 0))).toBe(true);
  });
});
