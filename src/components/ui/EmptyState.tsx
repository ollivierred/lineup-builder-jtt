import React from 'react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  isDarkMode?: boolean;
  className?: string;
}

export const EmptyState = React.memo(function EmptyState({
  icon,
  title,
  description,
  action,
  isDarkMode = false,
  className = ''
}: EmptyStateProps) {
  return (
    <div
      className={`rounded-2xl border border-dashed px-5 py-8 text-center flex flex-col items-center justify-center gap-2.5 ${
        isDarkMode
          ? 'bg-surface-dark-elevated/40 border-slate-700/80 text-slate-100'
          : 'bg-surface-muted-light/70 border-slate-300/80 text-slate-900'
      } ${className}`.trim()}
    >
      {icon && (
        <div
          aria-hidden="true"
          className={`w-11 h-11 rounded-2xl flex items-center justify-center ${
            isDarkMode ? 'bg-surface-dark text-slate-300' : 'bg-white text-slate-600 shadow-2xs'
          }`}
        >
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-sm">
        <h3 className="text-sm font-extrabold tracking-tight">{title}</h3>
        {description && (
          <p className={`text-xs font-medium leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            {description}
          </p>
        )}
      </div>
      {action && <div className="pt-1.5">{action}</div>}
    </div>
  );
});
