import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import type { PlayerStatus } from '../../types';
import { formatTimeInput } from '../../utils/teamHelpers';

export interface TimeInputProps {
  inputRef?: RefObject<HTMLInputElement | null>;
  label: string;
  value: string;
  placeholder: string;
  enterKeyHint: 'next' | 'done';
  nextInputRef?: RefObject<HTMLInputElement | null>;
  onCommit: (formatted: string) => void;
  inputSurface: string;
  subtleText: string;
}

export function TimeInput({
  inputRef,
  label,
  value,
  placeholder,
  enterKeyHint,
  nextInputRef,
  onCommit,
  inputSurface,
  subtleText
}: TimeInputProps) {
  const [draft, setDraft] = useState(value);
  const isFocusedRef = useRef(false);
  const draftRef = useRef(draft);
  const valueRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  draftRef.current = draft;
  valueRef.current = value;
  onCommitRef.current = onCommit;

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(value);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (isFocusedRef.current) {
        const formatted = formatTimeInput(draftRef.current);
        if (formatted !== valueRef.current) {
          onCommitRef.current(formatted);
        }
      }
    };
  }, []);

  const commitDraft = () => {
    const formatted = formatTimeInput(draftRef.current);
    draftRef.current = formatted;
    setDraft(formatted);
    if (formatted !== valueRef.current) {
      valueRef.current = formatted;
      onCommitRef.current(formatted);
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    isFocusedRef.current = false;
    commitDraft();
    if (nextInputRef?.current) {
      nextInputRef.current.focus();
    } else {
      e.currentTarget.blur();
    }
  };

  return (
    <label className="block min-w-0">
      <span className={`block text-xs font-bold uppercase tracking-wide leading-4 ${subtleText}`}>{label}</span>
      <input
        ref={inputRef}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={enterKeyHint}
        value={draft}
        placeholder={placeholder}
        onFocus={() => {
          isFocusedRef.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          isFocusedRef.current = false;
          commitDraft();
        }}
        onKeyDown={handleKeyDown}
        className={`mt-1.5 h-[42px] w-full rounded-xl border px-2 sm:px-2.5 text-base sm:text-sm font-semibold ${inputSurface}`}
      />
    </label>
  );
}

export interface AvailabilitySlideToggleProps {
  value: PlayerStatus | null;
  onChange: (status: PlayerStatus) => void;
  ariaLabel: string;
  targetName?: string;
  segmentedTrack: string;
  subtleText: string;
}

export function AvailabilitySlideToggle({
  value,
  onChange,
  ariaLabel,
  targetName = 'all players',
  segmentedTrack,
  subtleText
}: AvailabilitySlideToggleProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`relative grid grid-cols-3 w-[132px] p-0.5 rounded-full shrink-0 ${segmentedTrack}`}
    >
      <div className="pointer-events-none absolute inset-0.5" aria-hidden="true">
        <div
          className={`h-full w-1/3 rounded-full shadow-sm transition-all duration-200 ease-out ${
            value === 'in'
              ? 'translate-x-0 bg-emerald-500 opacity-100'
              : value === 'pending'
                ? 'translate-x-full bg-amber-400 opacity-100'
                : value === 'out'
                  ? 'translate-x-[200%] bg-rose-500 opacity-100'
                  : 'translate-x-0 opacity-0'
          }`}
        />
      </div>
      <button
        type="button"
        aria-label={`Mark ${targetName} IN`}
        aria-pressed={value === 'in'}
        onClick={() => onChange('in')}
        className={`relative z-10 min-h-[40px] sm:min-h-[34px] py-1 rounded-full text-xs font-extrabold transition-colors duration-150 ${
          value === 'in' ? 'text-white' : subtleText
        }`}
      >
        IN
      </button>
      <button
        type="button"
        aria-label={`Mark ${targetName} pending`}
        aria-pressed={value === 'pending'}
        onClick={() => onChange('pending')}
        className={`relative z-10 min-h-[40px] sm:min-h-[34px] py-1 rounded-full text-xs font-extrabold transition-colors duration-150 ${
          value === 'pending' ? 'text-slate-900' : subtleText
        }`}
      >
        ?
      </button>
      <button
        type="button"
        aria-label={`Mark ${targetName} OUT`}
        aria-pressed={value === 'out'}
        onClick={() => onChange('out')}
        className={`relative z-10 min-h-[40px] sm:min-h-[34px] py-1 rounded-full text-xs font-extrabold transition-colors duration-150 ${
          value === 'out' ? 'text-white' : subtleText
        }`}
      >
        OUT
      </button>
    </div>
  );
}
