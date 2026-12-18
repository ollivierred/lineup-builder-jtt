import { DEFAULT_MATCHPLAY_PRESET } from "../constants";
import type { ClubRosterMember, MatchplayPreset, Player, Team } from "../types";
import { ensureCourtSlotShape } from "./courtEngine";
import { getPlayerPhones, normalizePlayerPhones } from "./householdContacts";
import { normalizeMatchText } from "./matchHistory";
import {
  CLUB_PRACTICE_TEAM_ID,
  MAX_CLUB_ROSTER,
  createDefaultCourts,
  sanitizeFirestoreId,
  uid
} from "./storage";

/**
 * Merges a list of players (from any JTT team or Matchplay session) into the shared
 * workspace-level Club Roster, preserving and deduplicating parent phone numbers
 * so player contacts survive season archiving and JTT/Matchplay switches.
 */
export const upsertPlayersIntoClubRoster = (
  existing: ClubRosterMember[] | undefined,
  players: Player[],
  defaultSquad?: string
): ClubRosterMember[] => {
  const byName = new Map<string, ClubRosterMember>();
  const order: string[] = [];

  (existing || []).forEach((member) => {
    const cleanName = String(member.name || '').trim().slice(0, 100);
    if (!cleanName) return;
    const key = normalizeMatchText(cleanName);
    if (!key) return;
    const phones = normalizePlayerPhones([
      ...(member.parentPhone ? [member.parentPhone] : []),
      ...(member.parentPhones || [])
    ]);
    const parentPhone = phones[0] || '';
    byName.set(key, {
      id: sanitizeFirestoreId(member.id, 'club'),
      name: cleanName,
      gender: member.gender === 'M' || member.gender === 'F' ? member.gender : '',
      ...(parentPhone ? { parentPhone } : {}),
      ...(phones.length > 1 ? { parentPhones: phones } : {}),
      ...(member.defaultSquad?.trim() ? { defaultSquad: member.defaultSquad.trim().slice(0, 60) } : {})
    });
    order.push(key);
  });

  const cleanDefaultSquad = String(defaultSquad || '').trim().slice(0, 60);

  players.forEach((p) => {
    const cleanName = String(p.name || '').trim().slice(0, 100);
    if (!cleanName) return;
    const key = normalizeMatchText(cleanName);
    if (!key) return;
    const srcPhones = getPlayerPhones(p);
    const prev = byName.get(key);
    const squadCandidate =
      cleanDefaultSquad ||
      (p.squadTag && p.squadTag !== 'Guest' ? p.squadTag.trim().slice(0, 60) : '');

    if (prev) {
      const mergedPhones = normalizePlayerPhones([
        ...(prev.parentPhone ? [prev.parentPhone] : []),
        ...(prev.parentPhones || []),
        ...srcPhones
      ]);
      const parentPhone = mergedPhones[0] || '';
      byName.set(key, {
        ...prev,
        name: cleanName,
        gender: p.gender === 'M' || p.gender === 'F' ? p.gender : prev.gender,
        ...(parentPhone ? { parentPhone } : {}),
        ...(mergedPhones.length > 1 ? { parentPhones: mergedPhones } : {}),
        ...(squadCandidate || prev.defaultSquad
          ? { defaultSquad: squadCandidate || prev.defaultSquad }
          : {})
      });
    } else {
      const parentPhone = srcPhones[0] || '';
      byName.set(key, {
        id: sanitizeFirestoreId(p.id, 'club'),
        name: cleanName,
        gender: p.gender === 'M' || p.gender === 'F' ? p.gender : '',
        ...(parentPhone ? { parentPhone } : {}),
        ...(srcPhones.length > 1 ? { parentPhones: srcPhones } : {}),
        ...(squadCandidate ? { defaultSquad: squadCandidate } : {})
      });
      order.push(key);
    }
  });

  return order
    .map((k) => byName.get(k)!)
    .slice(0, MAX_CLUB_ROSTER);
};

/**
 * Builds or refreshes the unified club-wide Matchplay (Practice) session by combining all
 * active JTT team rosters AND the shared Club Roster into a single deduplicated player pool.
 * Preserves existing matchplay details, courts, RSVP poll, per-player statuses,
 * and applies saved MatchplayPreset defaults for brand-new sessions.
 */
export const buildClubPracticeSession = (
  teams: Team[],
  existing?: Team | null,
  clubRoster?: ClubRosterMember[],
  preset?: MatchplayPreset
): Team => {
  const existingById = new Map<string, Player>();
  const existingByName = new Map<string, Player>();
  (existing?.players || []).forEach((p) => {
    existingById.set(p.id, p);
    const key = normalizeMatchText(p.name);
    if (key && !existingByName.has(key)) {
      existingByName.set(key, p);
    }
  });

  const mergedByName = new Map<string, { player: Player; tags: string[]; phones: string[] }>();
  const mergedOrder: string[] = [];
  const usedIds = new Set<string>();
  const matchedExistingIds = new Set<string>();

  const addSourcePlayer = (
    src: { id?: string; name: string; gender: string; phones: string[] },
    squadLabel: string
  ) => {
    const cleanName = String(src.name || '').trim() || 'Player';
    const nameKey = normalizeMatchText(cleanName) || src.id || uid('pp');
    const existingEntry = mergedByName.get(nameKey);

    if (existingEntry) {
      if (squadLabel && !existingEntry.tags.includes(squadLabel)) {
        existingEntry.tags.push(squadLabel);
      }
      if (!existingEntry.player.gender && src.gender) {
        existingEntry.player.gender = src.gender;
      }
      existingEntry.phones = normalizePlayerPhones([
        ...existingEntry.phones,
        ...src.phones
      ]);
      return;
    }

    const prevPracticePlayer = (src.id ? existingById.get(src.id) : undefined) || existingByName.get(nameKey);
    if (prevPracticePlayer) {
      matchedExistingIds.add(prevPracticePlayer.id);
    }

    let resolvedId = prevPracticePlayer?.id || src.id || uid('pp');
    if (usedIds.has(resolvedId)) {
      resolvedId = uid('pp');
    }
    usedIds.add(resolvedId);

    const status = prevPracticePlayer ? prevPracticePlayer.status : 'pending';
    const phones = normalizePlayerPhones([
      ...src.phones,
      ...(prevPracticePlayer ? getPlayerPhones(prevPracticePlayer) : [])
    ]);

    const nextPlayer: Player = {
      id: resolvedId,
      name: cleanName,
      gender: src.gender || prevPracticePlayer?.gender || '',
      status,
      available: status === 'in',
      ...(prevPracticePlayer?.availabilityWindow && status === 'in'
        ? { availabilityWindow: prevPracticePlayer.availabilityWindow }
        : {}),
      ...(prevPracticePlayer?.rsvpNote ? { rsvpNote: prevPracticePlayer.rsvpNote } : {}),
      ...(prevPracticePlayer?.rsvpUpdatedAtMs
        ? { rsvpUpdatedAtMs: prevPracticePlayer.rsvpUpdatedAtMs }
        : {}),
      ...(typeof prevPracticePlayer?.rsvpResponseTs === 'number'
        ? { rsvpResponseTs: prevPracticePlayer.rsvpResponseTs }
        : {}),
      ...(prevPracticePlayer?.practicePool
        ? { practicePool: prevPracticePlayer.practicePool }
        : {})
    };

    mergedByName.set(nameKey, {
      player: nextPlayer,
      tags: squadLabel ? [squadLabel] : [],
      phones
    });
    mergedOrder.push(nameKey);
  };

  teams.forEach((team) => {
    const cleanTeamName = String(team.name || '').trim().slice(0, 32);
    team.players.forEach((srcPlayer) => {
      addSourcePlayer(
        {
          id: srcPlayer.id,
          name: srcPlayer.name,
          gender: srcPlayer.gender,
          phones: getPlayerPhones(srcPlayer)
        },
        cleanTeamName
      );
    });
  });

  // Also include shared Club Roster members so Matchplay works even when 0 JTT teams are active
  (clubRoster || []).forEach((member) => {
    const phones = normalizePlayerPhones([
      ...(member.parentPhone ? [member.parentPhone] : []),
      ...(member.parentPhones || [])
    ]);
    addSourcePlayer(
      {
        id: member.id,
        name: member.name,
        gender: member.gender,
        phones
      },
      (member.defaultSquad || '').trim().slice(0, 32)
    );
  });

  const combinedPlayers: Player[] = mergedOrder.map((key) => {
    const entry = mergedByName.get(key)!;
    const squadTag = entry.tags.join(' · ').slice(0, 60);
    const parentPhone = entry.phones[0] || '';
    return {
      ...entry.player,
      ...(parentPhone ? { parentPhone } : {}),
      ...(entry.phones.length > 1 ? { parentPhones: entry.phones } : {}),
      ...(squadTag ? { squadTag } : {})
    };
  });

  // Preserve guest/extra players added directly in Matchplay Mode
  (existing?.players || []).forEach((p) => {
    if (matchedExistingIds.has(p.id)) return;
    const nameKey = normalizeMatchText(p.name);
    if (nameKey && mergedByName.has(nameKey)) return;
    let resolvedId = p.id;
    if (!resolvedId || usedIds.has(resolvedId)) {
      resolvedId = uid('pp');
    }
    usedIds.add(resolvedId);
    const phones = getPlayerPhones(p);
    const parentPhone = phones[0] || '';
    combinedPlayers.push({
      ...p,
      id: resolvedId,
      ...(parentPhone ? { parentPhone } : {}),
      ...(phones.length > 1 ? { parentPhones: phones } : {}),
      squadTag: p.squadTag?.trim() || 'Guest'
    });
  });

  const cappedPlayers = combinedPlayers.slice(0, 100);
  const validPlayerIds = new Set(cappedPlayers.map((p) => p.id));

  const fallbackTeam = teams[0];
  const existingInfo = existing?.matchInfo;
  const existingCi = (existingInfo?.checkInTime || '').trim().toUpperCase();
  const existingDt = (existingInfo?.doublesTime || '').trim().toUpperCase();
  const existingSt = (existingInfo?.singlesTime || '').trim().toUpperCase();
  const isLegacyJttTimes =
    Boolean(existingInfo) &&
    ((existingCi === '3:45 PM' && existingDt === '4:00 PM' && existingSt === '5:00 PM') ||
      existingCi === '2:45 PM');

  const effectivePreset = preset || DEFAULT_MATCHPLAY_PRESET;
  const matchInfo = existingInfo
    ? {
        ...existingInfo,
        ...(isLegacyJttTimes
          ? {
              checkInTime: effectivePreset.warmupTime || '3:00 PM',
              doublesTime: effectivePreset.r1Time || '3:30 PM',
              singlesTime: effectivePreset.r2Time || '4:00 PM'
            }
          : {})
      }
    : {
        date: '',
        opponent: effectivePreset.sessionLabel || '',
        location: effectivePreset.location || fallbackTeam?.matchInfo?.location || '',
        homeAway: 'Home' as const,
        checkInTime: effectivePreset.warmupTime ?? '3:00 PM',
        doublesTime: effectivePreset.r1Time || '3:30 PM',
        singlesTime: effectivePreset.r2Time || '4:00 PM',
        startTime: effectivePreset.startTime || '3:00 PM',
        endTime: effectivePreset.endTime || '5:00 PM',
        roundCount:
          effectivePreset.roundCount === 1 || effectivePreset.roundCount === 2 || effectivePreset.roundCount === 3
            ? effectivePreset.roundCount
            : 3,
        locked: false,
        lineupLocked: false
      };

  const courts =
    existing?.courts && existing.courts.length > 0
      ? existing.courts.map((c) => {
          const shaped = ensureCourtSlotShape(c, true);
          const upgradedRoundTime =
            isLegacyJttTimes && shaped.roundTime
              ? shaped.timeSlot === '3rd Hr'
                ? effectivePreset.r3Time || '4:30 PM'
                : shaped.timeSlot === '2nd Hr'
                  ? effectivePreset.r2Time || '4:00 PM'
                  : effectivePreset.r1Time || '3:30 PM'
              : shaped.roundTime;
          return {
            ...shaped,
            ...(upgradedRoundTime ? { roundTime: upgradedRoundTime } : {}),
            slots: shaped.slots.map((sid) => (sid && validPlayerIds.has(sid) ? sid : ''))
          };
        })
      : createDefaultCourts(true);

  return {
    id: CLUB_PRACTICE_TEAM_ID,
    name: existing?.name?.trim() || 'Club Practice',
    matchInfo,
    players: cappedPlayers,
    courts,
    history: [],
    deletedHistory: [],
    schedule: [],
    seasonStatus: 'practice',
    ...(existing?.rsvpPollId ? { rsvpPollId: existing.rsvpPollId } : {})
  };
};
