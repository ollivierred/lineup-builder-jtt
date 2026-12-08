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
  JSON.stringify(
    isOwner
      ? {
          activeTeamId: state.activeTeamId,
          syncCode: state.syncCode,
          templates: state.templates,
          coachContacts: state.coachContacts || []
        }
      : {
          templates: state.templates,
          coachContacts: state.coachContacts || []
        }
  );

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
    rsvpPollId: team.rsvpPollId || ''
  });

export const computeStateSignature = (state: AppState): string =>
  JSON.stringify({
    activeTeamId: state.activeTeamId,
    syncCode: state.syncCode,
    templates: state.templates,
    coachContacts: state.coachContacts || [],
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
      rsvpPollId: t.rsvpPollId || ''
    }))
  });

export const computeAllTeamSignatures = (teams: Team[]): Map<string, string> => {
  const map = new Map<string, string>();
  teams.forEach((t, idx) => {
    map.set(t.id, computeTeamSignature(t, idx));
  });
  return map;
};
