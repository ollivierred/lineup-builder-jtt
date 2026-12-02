import type { AppTheme } from './types';

export const STORAGE_KEY = 'jtt_lineup_builder_v1';
export const SCORECARD_DRAFTS_KEY = 'jtt_scorecard_drafts_v1';
export const SNAPSHOTS_KEY = 'jtt_lineup_snapshots_v1';
export const DARK_MODE_KEY = 'jtt_lineup_dark_mode_v1';
export const COLOR_THEME_KEY = 'jtt_lineup_color_theme_v1';
export const VIEW_ONLY_KEY = 'jtt_lineup_view_only_v1';
export const DETAILS_LOCK_KEY = 'jtt_lineup_details_lock_v1';
export const ACTIVE_WORKSPACE_KEY = 'jtt_active_workspace_v1';
export const DEFAULT_SYNC_CODE = 'jtt-rushncrush-2026';

export const APP_THEMES: AppTheme[] = [
  {
    id: 'modern-club',
    name: 'Modern Club',
    subtitle: 'Clubhouse Navy & Optic Lime',
    dark950: '#071122',
    dark900: '#0B192C',
    accent400: '#C4E62D',
    accentText: '#0B192C',
    bg: '#F3F5F8'
  }
];

export const THEME: AppTheme = APP_THEMES[0];

export const DEFAULT_AVAILABILITY_TEMPLATE = [
  'JTT Availability — [<First Name/>]',
  '',
  'Match: [Team] vs [Opponent]',
  'Date: [Date]',
  'Location: [Location] ([Home/Away])',
  'Check-In: [Check-In]',
  'Doubles: [Doubles] • Singles: [Singles]',
  '',
  'Is [<First Name/>] available? Please reply IN or OUT by Thursday so I can finalize the lineup. Thanks!'
].join('\n');

export const DEFAULT_FOLLOWUP_TEMPLATE = [
  'Reminder: JTT Availability — [<First Name/>]',
  '',
  "Haven't heard back yet—is [<First Name/>] available? Please reply IN or OUT as soon as you can so I can finalize the lineup. Thanks!"
].join('\n');

export const DEFAULT_LINEUP_TEMPLATE = [
  '[Team] vs [Opponent]',
  'Date: [Date]',
  'Location: [Location] ([Home/Away])',
  'Check-In: [Check-In]',
  '',
  '[Lineup]',
  '',
  'Matchplay / Subs:',
  '[Subs]'
].join('\n');

export const DATE_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DATE_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
export const DATE_MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
] as const;
