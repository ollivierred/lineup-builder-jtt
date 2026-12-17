import React from 'react';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'teal';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  isDarkMode?: boolean;
}

export const Badge = React.memo(function Badge({
  tone = 'neutral',
  isDarkMode = false,
  className = '',
  children,
  ...rest
}: BadgeProps) {
  const toneClass: Record<BadgeTone, string> = {
    neutral: isDarkMode
      ? 'bg-slate-800/90 text-slate-300 border-slate-700/80'
      : 'bg-slate-100 text-slate-700 border-slate-200/90',
    success: isDarkMode
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200',
    warning: isDarkMode
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-amber-50 text-amber-800 border-amber-200',
    danger: isDarkMode
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-rose-50 text-rose-700 border-rose-200',
    info: isDarkMode
      ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
      : 'bg-sky-50 text-sky-700 border-sky-200',
    accent: isDarkMode
      ? 'bg-brand-lime/15 text-brand-lime border-brand-lime/35'
      : 'bg-lime-100 text-brand-navy border-lime-300',
    teal: isDarkMode
      ? 'bg-teal-500/15 text-teal-300 border-teal-500/30'
      : 'bg-teal-50 text-teal-700 border-teal-200'
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-extrabold tracking-tight tabular-nums ${toneClass[tone]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </span>
  );
});
