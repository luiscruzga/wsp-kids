import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { prefs } from '@/lib/storage';
import { darkTheme, lightTheme, type Theme, type ThemeName } from './tokens';
import { runThemeTransition, ThemeTransitionLayer, type Origin } from './theme-transition';

interface ThemeCtx {
  theme: Theme;
  name: ThemeName;
  /** Switch theme with the "paint splash" reveal starting at `origin` (screen coords). */
  toggleTheme: (origin?: Origin) => void;
  setThemeName: (name: ThemeName, origin?: Origin) => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Light is the default theme by product decision.
  const [name, setName] = useState<ThemeName>('light');

  useEffect(() => {
    prefs.get('theme').then((v) => {
      if (v === 'dark' || v === 'light') setName(v);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const t = name === 'dark' ? darkTheme : lightTheme;
      document.documentElement.dataset.theme = name;
      document.documentElement.style.colorScheme = name;
      document.body.style.backgroundColor = t.colors.bg;
    }
  }, [name]);

  const setThemeName = useCallback(
    (next: ThemeName, origin?: Origin) => {
      if (next === name) return;
      runThemeTransition({
        from: name === 'dark' ? darkTheme : lightTheme,
        to: next === 'dark' ? darkTheme : lightTheme,
        origin,
        apply: () => setName(next),
      });
      prefs.set('theme', next);
    },
    [name],
  );

  const value = useMemo<ThemeCtx>(
    () => ({
      theme: name === 'dark' ? darkTheme : lightTheme,
      name,
      setThemeName,
      toggleTheme: (origin) => setThemeName(name === 'dark' ? 'light' : 'dark', origin),
    }),
    [name, setThemeName],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <ThemeTransitionLayer />
    </Ctx.Provider>
  );
}

export function useTheme(): ThemeCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

export const useColors = () => useTheme().theme.colors;
