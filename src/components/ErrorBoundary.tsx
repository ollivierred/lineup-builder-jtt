import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { attemptChunkReload, isDynamicImportError } from '../utils/lazyWithRetry';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: ''
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'An unexpected error occurred.';
    if (isDynamicImportError(error)) {
      return {
        hasError: true,
        message: 'A screen update failed to load. Check your connection and tap Reload App to continue.'
      };
    }
    if (raw.includes('Quota exceeded')) {
      return {
        hasError: true,
        message: 'Daily cloud sync quota has been reached. Your local data is still safe and cloud sync will reset tomorrow.'
      };
    }
    if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
      return {
        hasError: true,
        message: 'Cloud sync access was denied. Please sign out and sign back in with your verified Google account.'
      };
    }
    return {
      hasError: true,
      message: 'Something went wrong while loading the app. Reload to try again.'
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isDynamicImportError(error) && attemptChunkReload()) {
      return;
    }
    console.error('App ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-surface-dark border border-slate-200 dark:border-slate-800 shadow-lg p-6 space-y-4 text-center">
          <h1 className="text-lg font-black">Unable to Complete Action</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 py-2.5 rounded-full bg-brand-navy dark:bg-brand-lime text-brand-lime dark:text-brand-navy text-sm font-extrabold shadow-sm"
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }
}
