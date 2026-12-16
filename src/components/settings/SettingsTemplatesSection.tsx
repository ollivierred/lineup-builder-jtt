import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE,
  DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE,
  DEFAULT_MATCHPLAY_PRESET,
  DEFAULT_MATCHPLAY_TEMPLATE
} from '../../constants';
import type {
  AppState,
  MatchplayPoolStyle,
  MatchplayPreset,
  TemplateKey,
  UiStyles
} from '../../types';

export interface SettingsTemplatesSectionProps {
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  settingsTemplateTab: TemplateKey;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  resetTemplateToDefault: (key: TemplateKey) => void;
  isPracticeMode?: boolean;
  onUpdateMatchplayPreset?: (patch: Partial<MatchplayPreset>) => void;
  onApplyMatchplayPresetToSession?: (presetOverride?: MatchplayPreset) => void;
  showToast?: (msg: string) => void;
  isDarkMode: boolean;
  ui: UiStyles;
  groupCardBg: string;
  rowMetaTone: string;
}

const TEMPLATE_TABS: Array<[TemplateKey, string]> = [
  ['availability', '1. Availability'],
  ['followup', '2. Follow-Up'],
  ['lineup', '3. Lineup']
];

const TEMPLATE_TAGS = [
  '[First Name]',
  '[Full Name]',
  '[<First Name/>]',
  '[Team]',
  '[Opponent]',
  '[Date]',
  '[Location]',
  '[Home/Away]',
  '[Check-In]',
  '[RSVP Link]',
  '[Lineup]',
  '[Subs]'
];

const MATCHPLAY_CHECKIN_TAGS = [
  '[<First Name/>]',
  '[First Name]',
  '[Session]',
  '[Date]',
  '[Location]',
  '[Time]',
  '[Warmup]',
  '[Rounds]',
  '[R1]',
  '[R2]',
  '[R3]',
  '[RSVP Link]'
];

const MATCHPLAY_TEMPLATE_TAGS = [
  '[Title]',
  '[Date]',
  '[Location]',
  '[Time]',
  '[Warmup]',
  '[Schedule]',
  '[Groups]'
];

export function SettingsTemplatesSection({
  appState,
  setAppState,
  settingsTemplateTab,
  setSettingsTemplateTab,
  resetTemplateToDefault,
  isPracticeMode = false,
  onUpdateMatchplayPreset,
  onApplyMatchplayPresetToSession,
  showToast,
  isDarkMode,
  ui,
  groupCardBg,
  rowMetaTone
}: SettingsTemplatesSectionProps) {
  const { mutedSurface, inputSurface, segmentedTrack, segmentedTabProps, btnProps } = ui;
  const [presetMode, setPresetMode] = useState<'jtt' | 'matchplay'>(() =>
    isPracticeMode ? 'matchplay' : 'jtt'
  );

  const preset = appState.matchplayPreset || DEFAULT_MATCHPLAY_PRESET;
  const updatePreset = (patch: Partial<MatchplayPreset>) => {
    if (onUpdateMatchplayPreset) {
      onUpdateMatchplayPreset(patch);
      return;
    }
    setAppState((prev) => ({
      ...prev,
      matchplayPreset: {
        ...(prev.matchplayPreset || DEFAULT_MATCHPLAY_PRESET),
        ...patch
      }
    }));
  };

  return (
    <div className="p-4 pb-[calc(1rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 flex flex-col space-y-3">
      {/* Top Format Switch: JTT Templates vs Matchplay Preset */}
      <div
        role="tablist"
        aria-label="Format presets"
        className={`grid grid-cols-2 p-1 rounded-xl gap-1 shrink-0 ${segmentedTrack}`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={presetMode === 'jtt'}
          onClick={() => setPresetMode('jtt')}
          {...segmentedTabProps(presetMode === 'jtt', 'py-2 px-2 text-xs whitespace-nowrap')}
        >
          JTT Templates
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={presetMode === 'matchplay'}
          onClick={() => setPresetMode('matchplay')}
          {...segmentedTabProps(presetMode === 'matchplay', 'py-2 px-2 text-xs whitespace-nowrap')}
        >
          Matchplay Preset
        </button>
      </div>

      {presetMode === 'jtt' ? (
        <>
          <div
            role="tablist"
            aria-label="Template types"
            className={`grid grid-cols-3 p-1 rounded-xl gap-1 shrink-0 ${segmentedTrack}`}
          >
            {TEMPLATE_TABS.map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={settingsTemplateTab === id}
                onClick={() => setSettingsTemplateTab(id)}
                {...segmentedTabProps(settingsTemplateTab === id, 'py-2 px-1 text-xs truncate')}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className={`flex-1 min-h-0 flex flex-col rounded-2xl overflow-hidden ${groupCardBg}`}>
            <div
              className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
              }`}
            >
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold truncate">
                  {settingsTemplateTab === 'availability'
                    ? 'Availability Text'
                    : settingsTemplateTab === 'followup'
                      ? 'Follow-Up Text'
                      : 'Lineup Text'}
                </h3>
                <p className={`text-xs leading-snug ${rowMetaTone}`}>
                  {settingsTemplateTab === 'availability'
                    ? 'Initial availability check-in message'
                    : settingsTemplateTab === 'followup'
                      ? 'Reminder message for unanswered players'
                      : 'Outgoing match lineup & subs message'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => resetTemplateToDefault(settingsTemplateTab)}
                {...btnProps('secondary', 'sm', 'shrink-0')}
              >
                Reset
              </button>
            </div>

            <div className="p-3 flex-1 min-h-0 flex flex-col">
              <textarea
                aria-label="Message template editor"
                value={appState.templates[settingsTemplateTab] || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setAppState((prev) => ({
                    ...prev,
                    templates: { ...prev.templates, [settingsTemplateTab]: val }
                  }));
                }}
                className={`flex-1 min-h-0 w-full p-3 rounded-xl border text-base sm:text-sm font-mono leading-relaxed resize-none ${inputSurface}`}
              />
            </div>

            <div
              className={`px-4 py-3 border-t shrink-0 space-y-1.5 ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
              }`}
            >
              <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Available Tags (tap to insert)
              </div>
              <div className="flex flex-wrap gap-1">
                {TEMPLATE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setAppState((prev) => {
                        const cur = prev.templates[settingsTemplateTab] || '';
                        const sep = cur && !/\s$/.test(cur) ? ' ' : '';
                        return {
                          ...prev,
                          templates: { ...prev.templates, [settingsTemplateTab]: `${cur}${sep}${tag}` }
                        };
                      });
                    }}
                    className={`px-2 py-0.5 rounded-md border text-xs font-mono font-semibold hover:opacity-80 active:scale-95 transition ${mutedSurface}`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pr-0.5">
          {/* Matchplay Message Templates Card (Availability / Follow-Up / Lineup) */}
          <div className={`rounded-2xl overflow-hidden ${groupCardBg}`}>
            <div className="p-3 pb-0">
              <div
                role="tablist"
                aria-label="Matchplay template types"
                className={`grid grid-cols-3 p-1 rounded-xl gap-1 ${segmentedTrack}`}
              >
                {TEMPLATE_TABS.map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={settingsTemplateTab === id}
                    onClick={() => setSettingsTemplateTab(id)}
                    {...segmentedTabProps(settingsTemplateTab === id, 'py-2 px-1 text-xs truncate')}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
              }`}
            >
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold truncate">
                  {settingsTemplateTab === 'availability'
                    ? 'Matchplay Availability Text'
                    : settingsTemplateTab === 'followup'
                      ? 'Matchplay Follow-Up Text'
                      : 'Matchplay Group Lineup Text'}
                </h3>
                <p className={`text-xs leading-snug ${rowMetaTone}`}>
                  {settingsTemplateTab === 'availability'
                    ? 'Follows Matchplay Details (Session, Location & Time)'
                    : settingsTemplateTab === 'followup'
                      ? 'Reminder message for pending Matchplay players'
                      : 'Outgoing group & court text for parents and players'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (settingsTemplateTab === 'availability') {
                    updatePreset({ availabilityTemplate: DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE });
                  } else if (settingsTemplateTab === 'followup') {
                    updatePreset({ followupTemplate: DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE });
                  } else {
                    updatePreset({ messageTemplate: DEFAULT_MATCHPLAY_TEMPLATE });
                  }
                  showToast?.('Matchplay template reset');
                }}
                {...btnProps('secondary', 'sm', 'shrink-0')}
              >
                Reset
              </button>
            </div>

            <div className="p-3">
              <textarea
                aria-label="Matchplay message template editor"
                rows={7}
                value={
                  settingsTemplateTab === 'availability'
                    ? preset.availabilityTemplate ?? DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE
                    : settingsTemplateTab === 'followup'
                      ? preset.followupTemplate ?? DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE
                      : preset.messageTemplate
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (settingsTemplateTab === 'availability') {
                    updatePreset({ availabilityTemplate: val });
                  } else if (settingsTemplateTab === 'followup') {
                    updatePreset({ followupTemplate: val });
                  } else {
                    updatePreset({ messageTemplate: val });
                  }
                }}
                className={`w-full p-3 rounded-xl border text-base sm:text-sm font-mono leading-relaxed resize-y ${inputSurface}`}
              />
            </div>

            <div
              className={`px-4 py-3 border-t space-y-1.5 ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200/70'
              }`}
            >
              <div className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Available Tags (tap to insert)
              </div>
              <div className="flex flex-wrap gap-1">
                {(settingsTemplateTab === 'lineup'
                  ? MATCHPLAY_TEMPLATE_TAGS
                  : MATCHPLAY_CHECKIN_TAGS
                ).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      const cur =
                        settingsTemplateTab === 'availability'
                          ? preset.availabilityTemplate ?? DEFAULT_MATCHPLAY_AVAILABILITY_TEMPLATE
                          : settingsTemplateTab === 'followup'
                            ? preset.followupTemplate ?? DEFAULT_MATCHPLAY_FOLLOWUP_TEMPLATE
                            : preset.messageTemplate || '';
                      const sep = cur && !/\s$/.test(cur) ? ' ' : '';
                      const next = `${cur}${sep}${tag}`;
                      if (settingsTemplateTab === 'availability') {
                        updatePreset({ availabilityTemplate: next });
                      } else if (settingsTemplateTab === 'followup') {
                        updatePreset({ followupTemplate: next });
                      } else {
                        updatePreset({ messageTemplate: next });
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md border text-xs font-mono font-semibold hover:opacity-80 active:scale-95 transition ${mutedSurface}`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Session Defaults Card */}
          <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold truncate">Matchplay Defaults</h3>
                <p className={`text-xs leading-snug ${rowMetaTone}`}>
                  Auto-saved &amp; applied whenever you reset or start Matchplay
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  updatePreset({ ...DEFAULT_MATCHPLAY_PRESET });
                  showToast?.('Matchplay preset reset to defaults');
                }}
                {...btnProps('secondary', 'sm', 'shrink-0')}
              >
                Reset
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Session Label
                </span>
                <input
                  type="text"
                  value={preset.sessionLabel}
                  onChange={(e) => updatePreset({ sessionLabel: e.target.value })}
                  placeholder="Club Matchplay"
                  className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                />
              </label>
              <label className="block space-y-1">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Default Location
                </span>
                <input
                  type="text"
                  value={preset.location}
                  onChange={(e) => updatePreset({ location: e.target.value })}
                  placeholder="Home courts"
                  className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Start Time
                </span>
                <input
                  type="text"
                  value={preset.startTime ?? '3:00 PM'}
                  onChange={(e) => updatePreset({ startTime: e.target.value })}
                  placeholder="3:00 PM"
                  className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                />
              </label>
              <label className="block space-y-1">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  End Time
                </span>
                <input
                  type="text"
                  value={preset.endTime ?? '5:00 PM'}
                  onChange={(e) => updatePreset({ endTime: e.target.value })}
                  placeholder="5:00 PM"
                  className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                />
              </label>
              <label className="block space-y-1">
                <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Warmup
                </span>
                <input
                  type="text"
                  value={preset.warmupTime}
                  onChange={(e) => updatePreset({ warmupTime: e.target.value })}
                  placeholder="3:00 - 3:15 PM"
                  className={`w-full px-3 py-2 rounded-xl border text-base sm:text-sm font-medium ${inputSurface}`}
                />
              </label>
              <div className="space-y-1">
                <span className={`block text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Rounds
                </span>
                {(() => {
                  const activeCount =
                    preset.roundCount === 1 || preset.roundCount === 2 || preset.roundCount === 3
                      ? preset.roundCount
                      : 3;
                  return (
                    <div
                      role="group"
                      aria-label="Default number of rounds"
                      className={`h-[38px] w-full rounded-xl border flex items-center justify-between overflow-hidden ${inputSurface}`}
                    >
                      <button
                        type="button"
                        aria-label="Decrease default rounds"
                        disabled={activeCount <= 1}
                        onClick={() => updatePreset({ roundCount: Math.max(1, activeCount - 1) })}
                        className={`w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                          isDarkMode ? 'hover:bg-slate-800/80 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        −
                      </button>
                      <span className="flex-1 text-center text-sm font-black tabular-nums select-none">
                        {activeCount}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase default rounds"
                        disabled={activeCount >= 3}
                        onClick={() => updatePreset({ roundCount: Math.min(3, activeCount + 1) })}
                        className={`w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                          isDarkMode ? 'hover:bg-slate-800/80 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        +
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="space-y-1 pt-1">
              <span className={`text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                Default Group Style
              </span>
              <div className={`grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}>
                {(
                  [
                    ['by-squad', 'By Squad'],
                    ['mix-all', 'Mix All']
                  ] as Array<[MatchplayPoolStyle, string]>
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updatePreset({ poolStyle: id })}
                    {...segmentedTabProps(preset.poolStyle === id, 'py-1.5 text-xs whitespace-nowrap')}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="space-y-1">
                <span className={`block text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Default Format
                </span>
                <div className={`grid grid-cols-2 p-1 rounded-xl gap-1 ${segmentedTrack}`}>
                  {(['Doubles', 'Singles'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => updatePreset({ defaultFormat: fmt })}
                      {...segmentedTabProps(
                        (preset.defaultFormat || 'Doubles') === fmt,
                        'py-1.5 text-xs whitespace-nowrap'
                      )}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className={`block text-[11px] font-bold uppercase tracking-wider ${rowMetaTone}`}>
                  Max Courts
                </span>
                {(() => {
                  const maxCourtsVal =
                    typeof preset.maxCourts === 'number' && preset.maxCourts > 0
                      ? Math.min(12, Math.round(preset.maxCourts))
                      : 0;
                  return (
                    <div
                      role="group"
                      aria-label="Default max courts"
                      className={`h-[38px] w-full rounded-xl border flex items-center justify-between overflow-hidden ${inputSurface}`}
                    >
                      <button
                        type="button"
                        aria-label="Decrease default max courts"
                        disabled={maxCourtsVal <= 0}
                        onClick={() => updatePreset({ maxCourts: Math.max(0, maxCourtsVal - 1) })}
                        className={`w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                          isDarkMode ? 'hover:bg-slate-800/80 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        −
                      </button>
                      <span className="flex-1 text-center text-sm font-black tabular-nums select-none">
                        {maxCourtsVal === 0 ? 'Any' : maxCourtsVal}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase default max courts"
                        disabled={maxCourtsVal >= 12}
                        onClick={() => updatePreset({ maxCourts: Math.min(12, maxCourtsVal + 1) })}
                        className={`w-10 h-full flex items-center justify-center text-base font-black transition active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                          isDarkMode ? 'hover:bg-slate-800/80 text-slate-200' : 'hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        +
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>

            {onApplyMatchplayPresetToSession && (
              <button
                type="button"
                onClick={() => onApplyMatchplayPresetToSession(preset)}
                {...btnProps('primary', 'md', 'w-full')}
              >
                Apply to Current Matchplay
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
