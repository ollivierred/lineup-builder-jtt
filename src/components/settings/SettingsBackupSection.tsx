import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { UiStyles } from '../../types';
import { Download, Upload, X } from '../Icons';

export interface SettingsBackupSectionProps {
  downloadBackupJson: () => void;
  handleJsonBackupUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  handleFileLabelKeyDown: (e: ReactKeyboardEvent<HTMLLabelElement>) => void;
  settingsFileError: string;
  setSettingsFileError: (err: string) => void;
  ui: UiStyles;
  groupCardBg: string;
  rowMetaTone: string;
}

export function SettingsBackupSection({
  downloadBackupJson,
  handleJsonBackupUpload,
  handleFileLabelKeyDown,
  settingsFileError,
  setSettingsFileError,
  ui,
  groupCardBg,
  rowMetaTone
}: SettingsBackupSectionProps) {
  const { btnProps } = ui;

  return (
    <div className="p-4 pb-[calc(1.5rem+max(1.25rem,env(safe-area-inset-bottom)))] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3.5">
      <div className="space-y-2">
        <div className={`px-1 text-xs font-bold uppercase tracking-wider ${rowMetaTone}`}>
          Backup File (.json)
        </div>
        <div className={`rounded-2xl p-4 space-y-3 ${groupCardBg}`}>
          <p className={`text-xs leading-relaxed ${rowMetaTone}`}>
            Save a backup of your teams, rosters, templates, and history—or restore one here.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={downloadBackupJson} {...btnProps('secondary', 'md', 'w-full')}>
              <Download className="w-4 h-4 shrink-0" />
              <span>Save Backup</span>
            </button>
            <label
              tabIndex={0}
              role="button"
              onKeyDown={handleFileLabelKeyDown}
              {...btnProps('primary', 'md', 'w-full cursor-pointer text-center')}
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Load Backup</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleJsonBackupUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {settingsFileError && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-500/15 border border-rose-500/30 px-3.5 py-2.5 text-sm text-rose-500 flex items-center justify-between gap-2"
          >
            <span>{settingsFileError}</span>
            <button
              type="button"
              onClick={() => setSettingsFileError('')}
              aria-label="Dismiss error"
              {...btnProps('destructive', 'icon')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
