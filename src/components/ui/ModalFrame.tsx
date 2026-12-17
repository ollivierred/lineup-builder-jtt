import React from 'react';
import { useDialogFocus } from '../../utils/uiHelpers';
import { X } from '../Icons';

export interface ModalFrameProps {
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  ariaLabel?: string;
  titleId?: string;
  maxWidthClass?: string;
  zIndexClass?: string;
  isDarkMode?: boolean;
  hideCloseButton?: boolean;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  bodyClassName?: string;
  children: React.ReactNode;
}

export const ModalFrame = React.memo(function ModalFrame({
  onClose,
  title,
  subtitle,
  ariaLabel,
  titleId,
  maxWidthClass = 'max-w-lg',
  zIndexClass = 'z-50',
  isDarkMode = false,
  hideCloseButton = false,
  headerRight,
  footer,
  bodyClassName = 'p-4 sm:p-5 overflow-y-auto flex-1',
  children
}: ModalFrameProps) {
  const dialogRef = useDialogFocus(onClose);

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center sm:p-4`}
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] transition-opacity"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-label={!titleId ? ariaLabel : undefined}
        tabIndex={-1}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl border shadow-[var(--shadow-modal)] outline-none overflow-hidden transition-colors ${
          isDarkMode
            ? 'bg-surface-dark border-slate-800 text-slate-100'
            : 'bg-white border-slate-200/90 text-slate-900'
        }`}
      >
        {(title || headerRight || !hideCloseButton) && (
          <div
            className={`px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDarkMode ? 'border-slate-800' : 'border-slate-200/80'
            }`}
          >
            <div className="min-w-0 flex-1">
              {title && (
                <h2
                  id={titleId}
                  className="text-base sm:text-lg font-extrabold tracking-tight truncate"
                >
                  {title}
                </h2>
              )}
              {subtitle && (
                <p
                  className={`text-xs font-medium mt-0.5 truncate ${
                    isDarkMode ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {subtitle}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {headerRight}
              {!hideCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className={`w-10 h-10 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition active:scale-95 ${
                    isDarkMode
                      ? 'bg-surface-dark-elevated text-slate-300 hover:bg-slate-800 hover:text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className={bodyClassName}>{children}</div>

        {footer && (
          <div
            className={`px-4 sm:px-5 py-3.5 border-t shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 ${
              isDarkMode
                ? 'border-slate-800 bg-surface-dark-deep/80'
                : 'border-slate-200/80 bg-surface-muted-light/80'
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
});
