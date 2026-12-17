import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DARK_MODE_KEY, THEME } from '../constants';
import type { AppTheme, UiStyles } from '../types';
import { readStorage, writeStorage } from '../utils/storage';
import { getUiStyles } from '../utils/uiHelpers';

export interface ThemeContextValue {
  isDarkMode: boolean;
  setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  toggleDarkMode: () => void;
  theme: AppTheme;
  ui: UiStyles;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(
    () => readStorage<string>(DARK_MODE_KEY, '0') === '1'
  );

  useEffect(() => {
    writeStorage(DARK_MODE_KEY, isDarkMode ? '1' : '0');
    document.documentElement.classList.toggle('dark', isDarkMode);
  }, [isDarkMode]);

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => !prev);
  }, []);

  const ui = useMemo(() => getUiStyles(isDarkMode, THEME), [isDarkMode]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      isDarkMode,
      setIsDarkMode,
      toggleDarkMode,
      theme: THEME,
      ui
    }),
    [isDarkMode, toggleDarkMode, ui]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
