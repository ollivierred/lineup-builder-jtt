import React from 'react';

export type CardVariant = 'default' | 'elevated' | 'muted' | 'interactive';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  isDarkMode?: boolean;
}

const PADDING_MAP: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5'
};

export const Card = React.memo(function Card({
  variant = 'default',
  padding = 'md',
  isDarkMode = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const variantClass =
    variant === 'muted'
      ? isDarkMode
        ? 'bg-surface-dark-elevated/75 border-slate-800 text-slate-100'
        : 'bg-surface-muted-light border-slate-200/80 text-slate-900'
      : variant === 'elevated'
        ? isDarkMode
          ? 'bg-surface-dark border-slate-700/80 text-slate-100 shadow-[var(--shadow-elevated)]'
          : 'bg-white border-slate-200/90 text-slate-900 shadow-[var(--shadow-elevated)]'
        : variant === 'interactive'
          ? isDarkMode
            ? 'bg-surface-dark border-slate-800 text-slate-100 hover:border-slate-700 hover:bg-surface-dark-elevated/60 transition'
            : 'bg-white border-slate-200/90 text-slate-900 shadow-[var(--shadow-card)] hover:border-slate-300 transition'
          : isDarkMode
            ? 'bg-surface-dark border-slate-800 text-slate-100 shadow-[var(--shadow-card)]'
            : 'bg-white border-slate-200/90 text-slate-900 shadow-[var(--shadow-card)]';

  return (
    <div
      className={`rounded-2xl border ${variantClass} ${PADDING_MAP[padding]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
});
