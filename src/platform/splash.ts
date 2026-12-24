/**
 * The boot splash lives in index.html so it paints before any JS.
 * App.tsx removes it once auth resolves; public pages have no auth, so they
 * remove it themselves instead of leaving the blue screen up for 3 seconds.
 */
export function hideBootSplash() {
  if (typeof document === 'undefined') return;
  const splash = document.getElementById('tm-initial-splash');
  if (!splash) return;
  requestAnimationFrame(() => {
    splash.classList.add('tm-splash-hidden');
    window.setTimeout(() => splash.remove(), 260);
  });
}
