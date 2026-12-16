import type { AppTheme } from './types';

export const STORAGE_KEY = 'jtt_lineup_builder_v1';
export const SCORECARD_DRAFTS_KEY = 'jtt_scorecard_drafts_v1';
export const DARK_MODE_KEY = 'jtt_lineup_dark_mode_v1';
export const MATCH_DAY_MODE_KEY = 'jtt_match_day_mode_v1';
export const DETAILS_LOCK_KEY = 'jtt_lineup_details_lock_v1';
export const ACTIVE_WORKSPACE_KEY = 'jtt_active_workspace_v1';
export const APP_ACCESS_MODE_KEY = 'jtt_app_access_mode_v1';
export const APPROVED_COACH_UIDS_KEY = 'jtt_approved_coach_uids_v1';
export const APP_OWNER_EMAIL = 'ollivierre.dujoh@gmail.com';
export const DEFAULT_SYNC_CODE = 'jtt-rushncrush-2026';

export const THEME: AppTheme = {
  id: 'modern-club',
  name: 'Modern Club',
  subtitle: 'Clubhouse Navy & Optic Lime',
  dark950: '#071122',
  dark900: '#0B192C',
  accent400: '#C4E62D',
  accentText: '#0B192C',
  bg: '#F3F5F8'
};

export const LEGACY_DEFAULT_AVAILABILITY_TEMPLATES: readonly string[] = [
  [
    'JTT Availability — [<First Name/>]',
    '',
    'Match: [Team] vs [Opponent]',
    'Date: [Date]',
    'Location: [Location] ([Home/Away])',
    'Check-In: [Check-In]',
    'Doubles: [Doubles] • Singles: [Singles]',
    '',
    'Is [<First Name/>] available? Please reply IN or OUT by Thursday so I can finalize the lineup. Thanks!'
  ].join('\n'),
  [
    'JTT Availability for [<First Name/>] on [Date]',
    '',
    '[Team] vs [Opponent]',
    '[Location] ([Home/Away])',
    'Check-in at [Check-In]',
    'Doubles at [Doubles]',
    'Singles at [Singles]',
    '',
    'Please reply IN or OUT by Thursday so I can finalize the lineup. Thanks!'
  ].join('\n'),
  [
    'JTT Availability for [Date]',
    '',
    'Opponent: [Opponent]',
    'Location: [Location] ([Home/Away])',
    'Check-in: [Check-In]',
    'Doubles: [Doubles] / Singles: [Singles]',
    '',
    'Is [<First Name/>] available? Please reply IN or OUT by Thursday so I can finalize the lineup. Thanks!'
  ].join('\n'),
  [
    'JTT Availability for [Date]',
    '',
    'Opponent: [Opponent]',
    'Location: [Location] ([Home/Away])',
    'Check-in: [Check-In]',
    'Doubles: [Doubles] / Singles: [Singles]',
    '',
    'Is [<First Name/>] available? Please confirm by Thursday so I can finalize the lineup. Thanks!',
    '',
    'Quick Confirm: [RSVP Link]'
  ].join('\n')
];

export const LEGACY_DEFAULT_FOLLOWUP_TEMPLATES: readonly string[] = [
  [
    'Reminder: JTT Availability — [<First Name/>]',
    '',
    "Haven't heard back yet—is [<First Name/>] available? Please reply IN or OUT as soon as you can so I can finalize the lineup. Thanks!"
  ].join('\n'),
  [
    "Quick reminder on [<First Name/>]'s JTT availability for [Date]",
    '',
    'Still need to confirm if [<First Name/>] can play for [Team] vs [Opponent] at [Location]. Please reply IN or OUT as soon as you can so I can finalize the lineup. Thanks!'
  ].join('\n'),
  [
    'JTT Availability Reminder for [Date]',
    '',
    'Still need to confirm if [<First Name/>] can play vs [Opponent]. Please reply IN or OUT as soon as you can so I can finalize the lineup. Thanks!'
  ].join('\n'),
  [
    'JTT Availability Reminder for [Date]',
    '',
    'Still need to confirm if [<First Name/>] can play. Please reply IN or OUT as soon as you can so I can finalize the lineup. Thanks!'
  ].join('\n')
];

export const LEGACY_DEFAULT_LINEUP_TEMPLATES: readonly string[] = [
  [
    '[Team] vs [Opponent]',
    'Date: [Date]',
    'Location: [Location] ([Home/Away])',
    'Check-In: [Check-In]',
    '',
    '[Lineup]',
    '',
    'Matchplay / Subs:',
    '[Subs]'
  ].join('\n'),
  [
    'JTT Lineup for [Team] vs [Opponent] ([Date])',
    '',
    '[Location] ([Home/Away])',
    'Check-in at [Check-In]',
    '',
    '[Lineup]',
    '',
    'Matchplay / Subs',
    '[Subs]'
  ].join('\n')
];

export const DEFAULT_AVAILABILITY_TEMPLATE = [
  'JTT Availability for [Date]',
  '',
  'Opponent: [Opponent]',
  'Location: [Location] ([Home/Away])',
  'Check-in: [Check-In]',
  'Doubles: [Doubles] / Singles: [Singles]',
  '',
  'Is [<First Name/>] available? Please confirm using the link below by Thursday so I can finalize the lineup. Thanks!',
  '',
  'Tap to confirm (no login):',
  '[RSVP Link]'
].join('\n');

export const DEFAULT_FOLLOWUP_TEMPLATE = [
  'JTT Availability Reminder for [Date]',
  '',
  'Still need to confirm if [<First Name/>] can play—please use the link below as soon as you can so I can finalize the lineup. Thanks!',
  '',
  'Tap to confirm (no login):',
  '[RSVP Link]'
].join('\n');

export const DEFAULT_LINEUP_TEMPLATE = [
  'JTT Lineup for [Date]',
  '',
  'Opponent: [Opponent]',
  'Location: [Location] ([Home/Away])',
  'Check-in: [Check-In]',
  '',
  '[Lineup]',
  '',
  'Matchplay / Subs',
  '[Subs]',
  '',
  'Please reply to confirm you received the lineup. Thanks!'
].join('\n');

export const LEGACY_DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATES: readonly string[] = [
  [
    '[Session] — [Date]',
    'Location: [Location]',
    'Warmup: [Warmup]',
    'Rounds: [Rounds]',
    '',
    'Is [<First Name/>] available? Please confirm using the link below by Thursday so I can set the pools. Thanks!',
    '',
    'Tap to confirm (no login):',
    '[RSVP Link]'
  ].join('\n'),
  [
    '[Session] — [Date]',
    'Location: [Location]',
    'Warmup: [Warmup]',
    'Rounds: [Rounds]',
    '',
    'Is [<First Name/>] available? Please confirm using the link below by Thursday so I can set the groups. Thanks!',
    '',
    'Tap to confirm (no login):',
    '[RSVP Link]'
  ].join('\n')
];

export const LEGACY_DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATES: readonly string[] = [
  [
    '[Session] Reminder — [Date]',
    '',
    'Still need to confirm if [<First Name/>] can play—please use the link below as soon as you can so I can set the pools. Thanks!',
    '',
    'Tap to confirm (no login):',
    '[RSVP Link]'
  ].join('\n')
];

export const DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE = [
  '[Session] — [Date]',
  'Location: [Location]',
  'Time: [Time]',
  '',
  'Is [<First Name/>] available? Please confirm using the link below by Thursday so I can set the groups. Thanks!',
  '',
  'Tap to confirm (no login):',
  '[RSVP Link]'
].join('\n');

export const DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE = [
  '[Session] Reminder — [Date]',
  '',
  'Still need to confirm if [<First Name/>] can play—please use the link below as soon as you can so I can set the groups. Thanks!',
  '',
  'Tap to confirm (no login):',
  '[RSVP Link]'
].join('\n');

export const LEGACY_DEFAULT_MATCHPLAY_TEMPLATES: readonly string[] = [
  [
    '[Title]',
    'Location: [Location]',
    'Schedule: [Schedule]',
    '',
    '[Pools]'
  ].join('\n'),
  [
    '[Title]',
    'Location: [Location]',
    'Schedule: [Schedule]',
    '',
    '[Groups]'
  ].join('\n'),
  [
    '[Title]',
    'Location: [Location]',
    'Warmup: [Warmup]',
    '',
    '[Groups]'
  ].join('\n')
];

export const DEFAULT_MATCHPLAY_TEMPLATE = [
  '[Title]',
  'Location: [Location]',
  'Time: [Time]',
  'Warmup: [Warmup]',
  '',
  '[Groups]'
].join('\n');

export const DEFAULT_MATCHPLAY_PRESET = {
  sessionLabel: 'Club Matchplay',
  location: '',
  startTime: '3:00 PM',
  endTime: '5:00 PM',
  roundCount: 3,
  warmupTime: '3:00 PM',
  r1Time: '3:30 PM',
  r2Time: '4:00 PM',
  r3Time: '4:30 PM',
  poolStyle: 'by-squad' as const,
  defaultFormat: 'Doubles' as const,
  preferredGroupSize: 4,
  maxCourts: 0,
  messageGroupBy: 'pool' as const,
  messageTemplate: DEFAULT_MATCHPLAY_TEMPLATE,
  availabilityTemplate: DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  followupTemplate: DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE
};

export const DATE_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DATE_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
export const DATE_MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
] as const;
