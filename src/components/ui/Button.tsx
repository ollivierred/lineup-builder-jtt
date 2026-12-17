import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isDarkMode?: boolean;
  fullWidth?: boolean;
}

const SIZE_MAP: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-xs rounded-xl',
  md: 'min-h-[44px] sm:min-h-[40px] px-4 py-2 text-sm rounded-xl',
  lg: 'min-h-[48px] px-5 py-2.5 text-sm rounded-2xl'
};

export const Button = React.memo(function Button({
  variant = 'secondary',
  size = 'md',
  isDarkMode = false,
  fullWidth = false,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const variantClass =
    variant === 'accent'
      ? 'bg-brand-lime text-brand-navy hover:brightness-95 shadow-2xs'
      : variant === 'primary'
        ? isDarkMode
          ? 'bg-brand-lime text-brand-navy hover:brightness-95 shadow-2xs'
          : 'bg-brand-navy text-white hover:bg-brand-navy-hover shadow-2xs'
        : variant === 'danger'
          ? isDarkMode
            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25'
            : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
          : variant === 'ghost'
            ? isDarkMode
              ? 'text-slate-300 hover:bg-white/8 hover:text-white'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            : isDarkMode
              ? 'bg-surface-dark-elevated text-slate-100 border border-slate-700/80 hover:bg-surface-dark-active'
              : 'bg-white text-slate-800 border border-slate-200/90 hover:bg-slate-50 shadow-2xs';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-extrabold tracking-tight transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${SIZE_MAP[size]} ${variantClass} ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
});
