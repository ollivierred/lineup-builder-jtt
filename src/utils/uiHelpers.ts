import { useEffect, useRef } from 'react';
import type { AppTheme, BtnPropsFn, BtnSize, BtnVariant, UiStyles } from '../types';

export const useDialogFocus = () => {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  return dialogRef;
};

export const getUiStyles = (isDarkMode: boolean, theme: AppTheme): UiStyles => {
  const cardSurface = isDarkMode
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200/80 text-slate-900';
  const mutedSurface = isDarkMode
    ? 'bg-slate-800/80 border-slate-700 text-slate-200'
    : 'bg-slate-50 border-slate-200/80 text-slate-700';
  const inputSurface = isDarkMode
    ? 'bg-slate-950 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subtleText = isDarkMode ? 'text-slate-400' : 'text-slate-500';

  const btnProps: BtnPropsFn = (variant: BtnVariant = 'secondary', size: BtnSize = 'md', extraClass = '') => {
    const base =
      'rounded-full border inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-50';
    const sizes: Record<BtnSize, string> = {
      sm: 'min-h-[34px] px-3 py-1.5 text-xs font-extrabold',
      md: 'min-h-[40px] px-4 py-2 text-sm font-extrabold',
      lg: 'min-h-[46px] px-5 py-3 text-sm font-extrabold',
      icon: 'w-9 h-9 p-0 text-sm font-extrabold shrink-0'
    };
    const sizeClass = sizes[size] || sizes.md;
    if (variant === 'primary') {
      return {
        className: `${base} border-transparent shadow-sm ${sizeClass} ${extraClass}`.trim(),
        style: isDarkMode
          ? { backgroundColor: theme.accent400, color: theme.accentText }
          : { backgroundColor: theme.dark900, color: theme.accent400 }
      };
    }
    if (variant === 'destructive') {
      return {
        className: `${base} ${
          isDarkMode
            ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-400'
            : 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-600'
        } ${sizeClass} ${extraClass}`.trim(),
        style: undefined
      };
    }
    return {
      className: `${base} shadow-sm ${
        isDarkMode
          ? 'bg-slate-800 hover:bg-slate-700/80 border-slate-700 text-slate-100'
          : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-800'
      } ${sizeClass} ${extraClass}`.trim(),
      style: undefined
    };
  };

  return { cardSurface, mutedSurface, inputSurface, subtleText, btnProps };
};
