// Light or dark. The first visit follows the computer's setting; after a click the choice is remembered.
const KEY = 'cc-theme';

export const currentTheme = () => document.documentElement.dataset.theme || 'light';

export function applyStoredTheme() {
  const stored = localStorage.getItem(KEY);
  const theme = stored || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0e0e12' : '#eeeef2');
}

// Switches theme; the new one spreads out as a circle from the point that was clicked.
export function setTheme(theme, origin) {
  const swap = () => {
    localStorage.setItem(KEY, theme);
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0e0e12' : '#eeeef2');
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduced || !origin) { swap(); return; }
  const { x, y } = origin;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(swap).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 450, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => {});
}
