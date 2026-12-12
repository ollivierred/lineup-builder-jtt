import type { Dispatch, SetStateAction } from 'react';
import type { AppState, TemplateKey, UiStyles } from '../../types';

export interface SettingsTemplatesSectionProps {
  appState: AppState;
  setAppState: Dispatch<SetStateAction<AppState>>;
  settingsTemplateTab: TemplateKey;
  setSettingsTemplateTab: (tab: TemplateKey) => void;
  resetTemplateToDefault: (key: TemplateKey) => void;
  isViewOnlyMode: boolean;
  showToast: (msg: string) => void;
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

export function SettingsTemplatesSection({
  appState,
  setAppState,
  settingsTemplateTab,
  setSettingsTemplateTab,
  resetTemplateToDefault,
  isViewOnlyMode,
  showToast,
  isDarkMode,
  ui,
  groupCardBg,
  rowMetaTone
}: SettingsTemplatesSectionProps) {
  const { mutedSurface, inputSurface, segmentedTrack, segmentedTabProps, btnProps } = ui;

  return (
    <div className="p-4 pb-[calc(1rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 flex flex-col space-y-3.5">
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
            readOnly={isViewOnlyMode}
            value={appState.templates[settingsTemplateTab] || ''}
            onChange={(e) => {
              if (isViewOnlyMode) return showToast('View-Only Mode is active');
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
                  if (isViewOnlyMode) return showToast('View-Only Mode is active');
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
    </div>
  );
}
