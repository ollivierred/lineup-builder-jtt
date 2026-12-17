import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { THEME } from '../constants';
import type { ToastAction } from '../hooks/useCloudSync';

export interface ToastActionsContextValue {
  showToast: (msg: string, action?: ToastAction) => void;
  dismissToast: () => void;
}

interface ToastStateValue {
  message: string;
  action: ToastAction | null;
}

const ToastActionsContext = createContext<ToastActionsContextValue | null>(null);
const ToastStateContext = createContext<ToastStateValue>({ message: '', action: null });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toastState, setToastState] = useState<ToastStateValue>({ message: '', action: null });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToastState({ message: '', action: null });
  }, []);

  const showToast = useCallback((msg: string, action?: ToastAction) => {
    setToastState({ message: msg, action: action || null });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(
      () => {
        timerRef.current = null;
        setToastState({ message: '', action: null });
      },
      action ? 8000 : 2600
    );
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const actions = useMemo<ToastActionsContextValue>(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastActionsContext.Provider value={actions}>
      <ToastStateContext.Provider value={toastState}>{children}</ToastStateContext.Provider>
    </ToastActionsContext.Provider>
  );
}

export function useToast(): ToastActionsContextValue {
  const ctx = useContext(ToastActionsContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}

export const ToastViewport = React.memo(function ToastViewport({
  compact = false
}: {
  compact?: boolean;
}) {
  const { message, action } = useContext(ToastStateContext);
  const { dismissToast } = useToast();

  if (!message) return null;

  return (
    <div
      className={`fixed inset-x-0 ${
        compact
          ? 'bottom-[max(1.5rem,env(safe-area-inset-bottom))]'
          : 'bottom-[calc(6.25rem+max(1.25rem,env(safe-area-inset-bottom)))] lg:bottom-6 phone-landscape:bottom-3'
      } z-[60] px-4 flex justify-center pointer-events-none`}
    >
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={`pointer-events-auto ${
          action && !compact
            ? 'pl-4 pr-2 py-1.5 border-2'
            : 'px-4 py-2.5 border border-white/20'
        } rounded-full text-sm font-extrabold shadow-2xl max-w-full flex items-center gap-3`}
        style={{
          backgroundColor: THEME.dark900,
          color: THEME.accent400,
          ...(action && !compact ? { borderColor: THEME.accent400 } : {})
        }}
      >
        <span className="truncate">{message}</span>
        {action && !compact && (
          <button
            type="button"
            onClick={() => {
              const pendingAction = action;
              dismissToast();
              pendingAction.onClick();
            }}
            className="min-h-[34px] px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wide shrink-0 transition active:scale-95"
            style={{ backgroundColor: THEME.accent400, color: THEME.accentText }}
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
});
