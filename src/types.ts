import type { CSSProperties } from 'react';

export type PlayerStatus = 'in' | 'out' | 'pending';
export type AvailabilityWindow = 'full' | '1st Hr' | '2nd Hr';
export type CourtType = 'Doubles' | 'Singles' | 'Mixed';
export type TimeSlot = '1st Hr' | '2nd Hr';
export type HomeAway = 'Home' | 'Away';
export type StepId = 0 | 1 | 2 | 3;
export type CheckInSubTab = 'details' | 'messages' | 'players';
export type ExportSubTab = 'scorecard' | 'history' | 'messages';
export type ExportMessageMode = 'lineup' | 'coach';
export type CheckInTextMode = 'initial' | 'followup';
export type SettingsTab = 'hub' | 'roster' | 'templates' | 'teams' | 'history' | 'sync' | 'backup';
export type TemplateKey = 'availability' | 'followup' | 'lineup';
export type AppAccessMode = 'private' | 'open';

export interface Player {
  id: string;
  name: string;
  gender: string;
  parentPhone?: string;
  parentPhones?: string[];
  status: PlayerStatus;
  available: boolean;
  availabilityWindow?: AvailabilityWindow;
  rsvpNote?: string;
  rsvpUpdatedAtMs?: number;
}

export interface RsvpPollPlayer {
  id: string;
  name: string;
}

export interface RsvpPoll {
  id: string;
  ownerId: string;
  teamId: string;
  teamName: string;
  date: string;
  opponent: string;
  location: string;
  homeAway: HomeAway;
  checkInTime: string;
  doublesTime: string;
  singlesTime: string;
  players: RsvpPollPlayer[];
  playerIds: string[];
  isOpen: boolean;
}

export interface RsvpResponse {
  playerId: string;
  status: PlayerStatus;
  availabilityWindow: AvailabilityWindow;
  note: string;
  updatedAtMs: number;
}

export interface Court {
  id: string;
  type: CourtType;
  label: string;
  timeSlot: TimeSlot;
  slots: string[];
  oppNames: string[];
  ourScore: string;
  oppScore: string;
  ourTb: string;
  oppTb: string;
  showTb: boolean;
  isDefaulted?: boolean;
}

export interface MatchInfo {
  date: string;
  opponent: string;
  location: string;
  homeAway: HomeAway;
  checkInTime: string;
  doublesTime: string;
  singlesTime: string;
  locked?: boolean;
  lineupLocked?: boolean;
}

export interface MatchHistoryPlayerEntry {
  playerId: string;
  format: string;
  court?: string;
  ourScore?: string;
  oppScore?: string;
}

export interface MatchHistoryEntry {
  id: string;
  date: string;
  opponent: string;
  homeAway: HomeAway;
  result: '' | 'W' | 'L' | 'T';
  scoreSummary: string;
  entries: MatchHistoryPlayerEntry[];
  availablePlayerIds?: string[];
}

export interface DeletedMatchEntry extends MatchHistoryEntry {
  deletedAt: string;
}

export interface ScheduledMatch {
  id: string;
  date: string;
  opponent: string;
  location: string;
  homeAway: HomeAway;
  checkInTime?: string;
  doublesTime?: string;
  singlesTime?: string;
}

export interface Team {
  id: string;
  name: string;
  matchInfo: MatchInfo;
  players: Player[];
  courts: Court[];
  history: MatchHistoryEntry[];
  deletedHistory?: DeletedMatchEntry[];
  schedule?: ScheduledMatch[];
  rsvpPollId?: string;
}

export interface CoachContact {
  id: string;
  name: string;
  team?: string;
  phone: string;
}

export interface Templates {
  availability: string;
  followup: string;
  lineup: string;
}

export interface AppState {
  teams: Team[];
  activeTeamId: string;
  templates: Templates;
  syncCode: string;
  coachContacts?: CoachContact[];
}

export interface PlayerStats {
  totalPlayed: number;
  singles: number;
  doubles: number;
  mixed: number;
  timesOut: number;
  gamesWon: number;
}

export interface SeasonRecord {
  wins: number;
  losses: number;
  ties: number;
  total: number;
}

export interface SlotRef {
  courtId: string;
  slotIdx: number;
}

export interface HomeNudge {
  text: string;
  action: string;
  step: StepId;
  checkInTab?: CheckInSubTab;
  logNow?: boolean;
}

export type ThemeId = 'modern-club';

export interface AppTheme {
  id: ThemeId;
  name: string;
  subtitle: string;
  dark950: string;
  dark900: string;
  accent400: string;
  accentText: string;
  bg: string;
}

export type BtnVariant = 'primary' | 'secondary' | 'destructive';
export type BtnSize = 'sm' | 'md' | 'lg' | 'icon';

export interface BtnStyleProps {
  className: string;
  style: CSSProperties | undefined;
}

export type BtnPropsFn = (variant?: BtnVariant, size?: BtnSize, extraClass?: string) => BtnStyleProps;

export type SegmentedTabPropsFn = (active: boolean, extraClass?: string) => BtnStyleProps;

export interface UiStyles {
  cardSurface: string;
  mutedSurface: string;
  inputSurface: string;
  subtleText: string;
  dividerClass: string;
  borderLineClass: string;
  segmentedTrack: string;
  segmentedTabProps: SegmentedTabPropsFn;
  btnProps: BtnPropsFn;
}
