import { useEffect, useRef } from 'react';
import type { AppTheme, BtnPropsFn, BtnSize, BtnVariant, UiStyles } from '../types';

const escapeHandlers: Array<() => void> = [];
let escapeListenerAttached = false;

const handleGlobalDialogEscape = (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || e.defaultPrevented || escapeHandlers.length === 0) return;
  const topHandler = escapeHandlers[escapeHandlers.length - 1];
  e.preventDefault();
  topHandler();
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

const getFocusableElements = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('inert') && el.getAttribute('aria-hidden') !== 'true' && el.offsetParent !== null
  );

export const useDialogFocus = (onClose?: () => void) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const container = dialogRef.current;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    container?.focus({ preventScroll: true });

    const handleTrapTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !container) return;
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (e.shiftKey) {
        if (!active || active === first || !container.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !container.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    container?.addEventListener('keydown', handleTrapTab);

    let handler: (() => void) | null = null;
    if (onCloseRef.current) {
      handler = () => onCloseRef.current?.();
      escapeHandlers.push(handler);
      if (!escapeListenerAttached) {
        document.addEventListener('keydown', handleGlobalDialogEscape);
        escapeListenerAttached = true;
      }
    }

    return () => {
      container?.removeEventListener('keydown', handleTrapTab);
      if (handler) {
        const idx = escapeHandlers.lastIndexOf(handler);
        if (idx !== -1) escapeHandlers.splice(idx, 1);
        if (escapeHandlers.length === 0 && escapeListenerAttached) {
          document.removeEventListener('keydown', handleGlobalDialogEscape);
          escapeListenerAttached = false;
        }
      }
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  return dialogRef;
};

export const getUiStyles = (isDarkMode: boolean, theme: AppTheme): UiStyles => {
  const cardSurface = isDarkMode
    ? 'bg-surface-dark border-slate-800 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';
  const mutedSurface = isDarkMode
    ? 'bg-surface-dark-elevated/85 border-slate-700/80 text-slate-200'
    : 'bg-surface-muted-light border-slate-200/80 text-slate-700';
  const inputSurface = isDarkMode
    ? 'bg-canvas-dark border-slate-700/90 text-slate-100'
    : 'bg-white border-slate-200/90 text-slate-900';
  const subtleText = isDarkMode ? 'text-slate-400' : 'text-slate-600';
  const dividerClass = isDarkMode ? 'divide-slate-800' : 'divide-slate-200/80';
  const borderLineClass = isDarkMode ? 'border-slate-800' : 'border-slate-200/90';
  const segmentedTrack = isDarkMode
    ? 'bg-surface-dark-deep border border-slate-700/75'
    : 'bg-surface-muted-light border border-slate-200/80';

  const segmentedTabProps = (active: boolean, extraClass = '') => {
    if (active) {
      return {
        className: `min-h-[44px] sm:min-h-[38px] rounded-lg transition shadow-sm font-extrabold ${
          isDarkMode ? 'bg-surface-dark-elevated' : 'bg-white text-slate-900'
        } ${extraClass}`.trim(),
        style: isDarkMode ? { color: theme.accent400 } : undefined
      };
    }
    return {
      className: `min-h-[44px] sm:min-h-[38px] rounded-lg transition font-semibold ${
        isDarkMode ? 'text-slate-400 hover:text-slate-100' : 'text-slate-600 hover:text-slate-900'
      } ${extraClass}`.trim(),
      style: undefined
    };
  };

  const btnProps: BtnPropsFn = (variant: BtnVariant = 'secondary', size: BtnSize = 'md', extraClass = '') => {
    const base =
      'rounded-full border inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-50';
    const sizes: Record<BtnSize, string> = {
      sm: 'min-h-[44px] sm:min-h-[36px] px-3 py-1.5 text-xs font-extrabold',
      md: 'min-h-[44px] sm:min-h-[40px] px-4 py-2 text-sm font-extrabold',
      lg: 'min-h-[46px] px-5 py-3 text-sm font-extrabold',
      icon: 'w-11 h-11 sm:w-9 sm:h-9 p-0 text-sm font-extrabold shrink-0'
    };
    const sizeClass = sizes[size] || sizes.md;
    if (variant === 'primary') {
      return {
        className: `${base} border-transparent shadow-sm hover:brightness-95 ${sizeClass} ${extraClass}`.trim(),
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

  return {
    cardSurface,
    mutedSurface,
    inputSurface,
    subtleText,
    dividerClass,
    borderLineClass,
    segmentedTrack,
    segmentedTabProps,
    btnProps
  };
};
