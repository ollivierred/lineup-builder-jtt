import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';

const FIRESTORE_DATABASE_ID = 'ai-studio-lineupbuilderjtt-cf6d0020-ef3c-4bee-af63-c951d4b746dd';
const REMINDER_TIME_ZONE = 'America/Chicago';

const app = initializeApp();
const db = getFirestore(app, FIRESTORE_DATABASE_ID);
const messaging = getMessaging(app);

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token'
]);

function formatRsvpStatusLabel(status, windowVal) {
  if (status === 'in') {
    if (windowVal === '1st Hr') return 'IN (1st Hr only)';
    if (windowVal === '2nd Hr') return 'IN (2nd Hr only)';
    return 'IN';
  }
  if (status === 'out') return 'OUT';
  return 'Pending';
}

function findImpactedCourts(courts, playerId, nextStatus, nextWindow) {
  if (!Array.isArray(courts) || !playerId) return [];
  const impacted = [];
  for (const court of courts) {
    if (!court || !Array.isArray(court.slots)) continue;
    if (!court.slots.includes(playerId)) continue;
    const isDrop =
      nextStatus !== 'in' ||
      (nextWindow === '1st Hr' && court.timeSlot === '2nd Hr') ||
      (nextWindow === '2nd Hr' && court.timeSlot === '1st Hr');
    if (isDrop) {
      impacted.push(court.label || court.name || 'a court');
    }
  }
  return impacted;
}

async function collectAuthorizedPushTokens(workspaceOwnerId, workspaceData) {
  const entriesByToken = new Map();
  const editorEmails = Array.isArray(workspaceData?.editorEmails)
    ? new Set(workspaceData.editorEmails.map((e) => String(e).trim().toLowerCase()))
    : new Set();

  // 1. Always load the workspace owner's own registered devices (no collectionGroup index required)
  const ownerSnap = await db
    .collection('users')
    .doc(workspaceOwnerId)
    .collection('pushTokens')
    .get();

  ownerSnap.forEach((docSnap) => {
    const data = docSnap.data();
    if (!data?.token) return;
    if (data.workspaceOwnerId && data.workspaceOwnerId !== workspaceOwnerId) return;
    entriesByToken.set(data.token, { ref: docSnap.ref, data });
  });

  // 2. Also include authorized co-coaches if any are invited and collectionGroup query is indexed
  if (editorEmails.size > 0) {
    try {
      const groupSnap = await db
        .collectionGroup('pushTokens')
        .where('workspaceOwnerId', '==', workspaceOwnerId)
        .get();
      groupSnap.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data?.token || entriesByToken.has(data.token)) return;
        const email = String(data.ownerEmail || '').trim().toLowerCase();
        if (data.ownerId === workspaceOwnerId || editorEmails.has(email)) {
          entriesByToken.set(data.token, { ref: docSnap.ref, data });
        }
      });
    } catch {
      // Collection group index optional; owner pushes above already succeeded
    }
  }

  return Array.from(entriesByToken.values());
}

async function sendPushToEntries(entries, payloadData) {
  if (!entries.length) return;
  const stringData = {};
  for (const [k, v] of Object.entries(payloadData)) {
    stringData[k] = v === undefined || v === null ? '' : String(v);
  }

  const tokens = entries.map((e) => e.data.token);
  const response = await messaging.sendEachForMulticast({
    tokens,
    data: stringData,
    webpush: {
      headers: {
        Urgency: 'high',
        TTL: '86400'
      }
    }
  });

  const cleanupPromises = [];
  response.responses.forEach((res, idx) => {
    if (!res.success && res.error && INVALID_TOKEN_CODES.has(res.error.code)) {
      cleanupPromises.push(entries[idx].ref.delete().catch(() => undefined));
    }
  });
  if (cleanupPromises.length > 0) {
    await Promise.all(cleanupPromises);
  }
}

/**
 * Fires immediately when a parent submits or updates an RSVP response.
 * Sends a locked-phone Web Push alert to the team's coach (and authorized co-coaches).
 */
export const onRsvpResponseWrite = onDocumentWritten(
  {
    document: 'rsvpPolls/{pollId}/responses/{playerId}',
    database: FIRESTORE_DATABASE_ID,
    region: 'us-central1'
  },
  async (event) => {
    const afterSnap = event.data?.after;
    if (!afterSnap || !afterSnap.exists) return;

    const after = afterSnap.data() || {};
    const before = event.data?.before?.exists ? event.data.before.data() || {} : null;

    const prevStatus = before?.status || 'pending';
    const prevWindow = before?.availabilityWindow || 'full';
    const prevNote = String(before?.note || '').trim();

    const nextStatus = after.status || 'pending';
    const nextWindow = after.availabilityWindow || 'full';
    const nextNote = String(after.note || '').trim();

    const statusChanged = !before || prevStatus !== nextStatus || prevWindow !== nextWindow;
    const noteChanged = nextNote !== prevNote && Boolean(nextNote);
    if (!statusChanged && !noteChanged) return;

    const { pollId, playerId } = event.params;
    const pollSnap = await db.collection('rsvpPolls').doc(pollId).get();
    if (!pollSnap.exists) return;
    const poll = pollSnap.data() || {};
    const ownerId = poll.ownerId;
    const teamId = poll.teamId || '';
    const teamName = poll.teamName || 'JTT Team';
    if (!ownerId) return;

    const rosterEntry = Array.isArray(poll.players)
      ? poll.players.find((p) => p && p.id === playerId)
      : null;
    const playerName = rosterEntry?.name || 'A player';

    const [workspaceSnap, teamSnap] = await Promise.all([
      db.collection('users').doc(ownerId).get(),
      teamId ? db.collection('users').doc(ownerId).collection('teams').doc(teamId).get() : Promise.resolve(null)
    ]);

    const workspaceData = workspaceSnap.exists ? workspaceSnap.data() : {};
    const teamData = teamSnap && teamSnap.exists ? teamSnap.data() : null;

    const impactedCourts = findImpactedCourts(teamData?.courts, playerId, nextStatus, nextWindow);
    const isLineupDrop = impactedCourts.length > 0;

    const nextLabel = formatRsvpStatusLabel(nextStatus, nextWindow);
    const prevLabel = formatRsvpStatusLabel(prevStatus, prevWindow);
    const noteSuffix = nextNote ? ` · Note: "${nextNote}"` : '';

    let title;
    let body;
    let step = '1';
    let checkInSubTab = 'players';

    if (isLineupDrop) {
      title = `Lineup spot opened — ${playerName}`;
      body = `${playerName} updated RSVP to ${nextLabel} (${impactedCourts.join(', ')} on ${teamName}).${noteSuffix}`;
      step = '2';
      checkInSubTab = '';
    } else if (!statusChanged && noteChanged) {
      title = `New note from ${playerName}`;
      body = `"${nextNote}" (${teamName})`;
    } else if (before && prevStatus !== 'pending' && statusChanged) {
      title = `${playerName} changed RSVP to ${nextLabel}`;
      body = `Changed from ${prevLabel} to ${nextLabel} for ${teamName}.${noteSuffix}`;
    } else {
      title = `${playerName} confirmed ${nextLabel}`;
      body = `Submitted availability for ${teamName}.${noteSuffix}`;
    }

    const allTokens = await collectAuthorizedPushTokens(ownerId, workspaceData);
    const targetTokens = allTokens.filter(({ data }) =>
      isLineupDrop ? data.lineupDrops !== false : data.rsvpUpdates !== false
    );

    await sendPushToEntries(targetTokens, {
      title,
      body,
      tag: `rsvp-${teamId || pollId}-${playerId}`,
      teamId,
      step,
      checkInSubTab,
      url: './'
    });
  }
);

const MONTH_INDEX = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11
};

function getTodayDateParts(timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  });
  const parts = formatter.formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value) - 1;
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  return { year, month, day };
}

function getDaysUntilMatchDate(dateStr, todayParts) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const cleaned = dateStr.trim();
  if (!cleaned) return null;

  let year = todayParts.year;
  let month = -1;
  let day = -1;

  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]) - 1;
    day = Number(isoMatch[3]);
  } else {
    const slashMatch = cleaned.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
    if (slashMatch) {
      month = Number(slashMatch[1]) - 1;
      day = Number(slashMatch[2]);
      if (slashMatch[3]) {
        const rawYr = Number(slashMatch[3]);
        year = rawYr < 100 ? 2000 + rawYr : rawYr;
      }
    } else {
      const monthMatch = cleaned.match(
        /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/i
      );
      if (monthMatch) {
        month = MONTH_INDEX[monthMatch[1].slice(0, 3).toLowerCase()];
        day = Number(monthMatch[2]);
        if (monthMatch[3]) year = Number(monthMatch[3]);
      }
    }
  }

  if (month < 0 || month > 11 || day < 1 || day > 31) return null;

  const todayUtc = Date.UTC(todayParts.year, todayParts.month, todayParts.day);
  let targetUtc = Date.UTC(year, month, day);
  let diffDays = Math.round((targetUtc - todayUtc) / 86400000);

  // Handle year rollover for month/day strings without an explicit year
  if (!/\d{4}/.test(cleaned)) {
    if (diffDays < -180) {
      targetUtc = Date.UTC(year + 1, month, day);
      diffDays = Math.round((targetUtc - todayUtc) / 86400000);
    } else if (diffDays > 180) {
      targetUtc = Date.UTC(year - 1, month, day);
      diffDays = Math.round((targetUtc - todayUtc) / 86400000);
    }
  }

  return diffDays;
}

function summarizeUrgentMatchAlert(teams, todayParts) {
  let urgentOpen = null;
  let urgentPending = null;
  let pastDue = null;

  for (const team of teams) {
    if (!team || !team.matchInfo) continue;
    const daysUntil = getDaysUntilMatchDate(team.matchInfo.date, todayParts);
    if (daysUntil === null) continue;

    const players = Array.isArray(team.players) ? team.players.filter((p) => p && !p.inactive) : [];
    const courts = Array.isArray(team.courts) ? team.courts : [];
    const openSlots = courts.reduce((sum, c) => {
      if (!c || c.isDefaulted) return sum;
      const slots = Array.isArray(c.slots) ? c.slots : [];
      return sum + slots.filter((id) => !id).length;
    }, 0);
    const pendingCount = players.filter((p) => (p.status || 'pending') === 'pending').length;

    if (daysUntil >= 0 && daysUntil <= 1) {
      if (openSlots > 0 && !urgentOpen) {
        const when = daysUntil === 0 ? 'today' : 'tomorrow';
        urgentOpen = {
          title: `Lineup needed — ${team.name}`,
          body: `Match ${when} still has ${openSlots} open court ${openSlots === 1 ? 'spot' : 'spots'}.`,
          tag: `urgent-open-${team.id}-${team.matchInfo.date}`,
          teamId: team.id,
          step: '2',
          checkInSubTab: ''
        };
      }
      if (pendingCount > 0 && !urgentPending) {
        const when = daysUntil === 0 ? 'today' : 'tomorrow';
        urgentPending = {
          title: `Pending RSVPs — ${team.name}`,
          body: `Match ${when} still has ${pendingCount} unconfirmed ${pendingCount === 1 ? 'player' : 'players'}.`,
          tag: `urgent-rsvp-${team.id}-${team.matchInfo.date}`,
          teamId: team.id,
          step: '1',
          checkInSubTab: 'messages'
        };
      }
    } else if (daysUntil < 0 && !pastDue) {
      const hasScoresOrLineup = courts.some(
        (c) => c && ((Array.isArray(c.slots) && c.slots.some(Boolean)) || c.ourScore || c.oppScore)
      );
      if (hasScoresOrLineup) {
        pastDue = {
          title: `Log & reset ${team.name}`,
          body: `${team.matchInfo.date} match has passed — log results to History and reset for next week.`,
          tag: `past-due-${team.id}-${team.matchInfo.date}`,
          teamId: team.id,
          step: '0',
          checkInSubTab: ''
        };
      }
    }
  }

  return urgentOpen || urgentPending || pastDue;
}

/**
 * Runs once each morning (9:00 AM Central) and sends at most ONE urgent match reminder
 * per device when an upcoming match within 48 hours still has open lineup spots or pending RSVPs.
 */
export const dailyUrgentMatchReminders = onSchedule(
  {
    schedule: 'every day 09:00',
    timeZone: REMINDER_TIME_ZONE,
    region: 'us-central1'
  },
  async () => {
    const todayParts = getTodayDateParts(REMINDER_TIME_ZONE);
    const usersSnap = await db.collection('users').get();

    for (const userDoc of usersSnap.docs) {
      const workspaceOwnerId = userDoc.id;
      const workspaceData = userDoc.data() || {};

      const allTokens = await collectAuthorizedPushTokens(workspaceOwnerId, workspaceData);
      const urgentTokens = allTokens.filter(({ data }) => data.urgentReminders !== false);
      if (urgentTokens.length === 0) continue;

      const teamsSnap = await db
        .collection('users')
        .doc(workspaceOwnerId)
        .collection('teams')
        .get();
      const teams = teamsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

      const alert = summarizeUrgentMatchAlert(teams, todayParts);
      if (!alert) continue;

      await sendPushToEntries(urgentTokens, {
        ...alert,
        url: './'
      });
    }
  }
);
