import React from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  ariaLabel: string;
  isDarkMode?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  isDarkMode = false,
  size = 'md',
  className = ''
}: SegmentedControlProps<T>) {
  const trackClass = isDarkMode
    ? 'bg-surface-dark-deep border border-slate-800'
    : 'bg-slate-100 border border-slate-200/80';

  const buttonHeight =
    size === 'sm' ? 'min-h-[38px] sm:min-h-[32px] px-2.5 text-xs' : 'min-h-[44px] sm:min-h-[38px] px-3 text-xs sm:text-sm';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center p-1 rounded-xl gap-1 ${trackClass} ${className}`.trim()}
    >
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={option.disabled}
            aria-pressed={isSelected}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg font-extrabold tracking-tight transition active:scale-[0.98] disabled:opacity-50 ${buttonHeight} ${
              isSelected
                ? isDarkMode
                  ? 'bg-brand-lime text-brand-navy shadow-2xs'
                  : 'bg-brand-navy text-white shadow-2xs'
                : isDarkMode
                  ? 'text-slate-300 hover:text-white hover:bg-white/5'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
