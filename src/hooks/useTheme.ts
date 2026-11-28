import { useEffect } from 'react';

export function applyTheme(theme: 'light' | 'dark' | 'system') {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldBeDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', shouldBeDark);
  try {
    localStorage.setItem('ledgercal-theme', theme);
  } catch {
    // ignore storage errors
  }
}

export function useThemeSync(theme?: 'light' | 'dark' | 'system') {
  useEffect(() => {
    const resolved =
      theme ??
      ((localStorage.getItem('ledgercal-theme') as 'light' | 'dark' | 'system' | null) ??
        'light');
    applyTheme(resolved);
  }, [theme]);
}
