import type { AppState, Team } from '../types';

export const MAX_EDITOR_EMAILS = 10;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (email: unknown): string => {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase().slice(0, 254);
};

export const isValidCoachEmail = (email: string): boolean =>
  email.length >= 3 && email.length <= 254 && EMAIL_REGEX.test(email);

export const sanitizeEditorEmails = (emails: unknown): string[] => {
  if (!Array.isArray(emails)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of emails) {
    const clean = normalizeEmail(item);
    if (isValidCoachEmail(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_EDITOR_EMAILS) break;
    }
  }
  return out;
};

export const computeWorkspaceMetaSignature = (state: AppState, isOwner: boolean): string =>
  isOwner
    ? JSON.stringify({
        activeTeamId: state.activeTeamId,
        syncCode: state.syncCode,
        templates: state.templates,
        coachContacts: state.coachContacts || [],
        clubRoster: state.clubRoster || [],
        matchplayPreset: state.matchplayPreset || null,
        practiceMode: Boolean(state.practiceMode),
        archivedSeasons: state.archivedSeasons || []
      })
    : 'editor';

export const computeTeamSignature = (team: Team, order: number): string =>
  JSON.stringify({
    id: team.id,
    name: team.name,
    order,
    matchInfo: team.matchInfo,
    players: team.players,
    courts: team.courts,
    history: team.history,
    deletedHistory: team.deletedHistory || [],
    schedule: team.schedule || [],
    rsvpPollId: team.rsvpPollId || '',
    seasonStatus: team.seasonStatus || 'active',
    archivedSeasons: team.archivedSeasons || []
  });

export const computeStateSignature = (state: AppState): string =>
  JSON.stringify({
    activeTeamId: state.activeTeamId,
    syncCode: state.syncCode,
    templates: state.templates,
    coachContacts: state.coachContacts || [],
    clubRoster: state.clubRoster || [],
    matchplayPreset: state.matchplayPreset || null,
    practiceMode: Boolean(state.practiceMode),
    archivedSeasons: state.archivedSeasons || [],
    practiceSession: state.practiceSession ? computeTeamSignature(state.practiceSession, 99) : null,
    teams: state.teams.map((t, idx) => ({
      id: t.id,
      order: idx,
      name: t.name,
      matchInfo: t.matchInfo,
      players: t.players,
      courts: t.courts,
      history: t.history,
      deletedHistory: t.deletedHistory || [],
      schedule: t.schedule || [],
      rsvpPollId: t.rsvpPollId || '',
      seasonStatus: t.seasonStatus || 'active',
      archivedSeasons: t.archivedSeasons || []
    }))
  });

export const computeAllTeamSignatures = (
  teams: Team[],
  practiceSession?: Team
): Map<string, string> => {
  const map = new Map<string, string>();
  teams.forEach((t, idx) => {
    map.set(t.id, computeTeamSignature(t, idx));
  });
  if (practiceSession) {
    map.set(practiceSession.id, computeTeamSignature(practiceSession, 99));
  }
  return map;
};
