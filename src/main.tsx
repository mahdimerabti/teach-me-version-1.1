import { StrictMode, Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { ErrorBoundary } from './ErrorBoundary';
import { useRoute } from './platform/router';
import PublicSite from './platform/PublicSite';

/**
 * Route root.
 *
 * Public marketing pages mount here. The shipped app (App.tsx and its five
 * role screens) is loaded lazily, so a visitor never downloads the dashboards,
 * the video room or the whiteboard before signing in.
 */
const App = lazy(() => import('./App'));

type AppAuthMode = 'login' | 'register' | 'forgot';

/** Deep links like `/ar/signup` must open that form, not the generic welcome screen. */
function authModeForPath(path: string): AppAuthMode | undefined {
  if (path === '/signup') return 'register';
  if (path === '/forgot-password') return 'forgot';
  if (path === '/login') return 'login';
  return undefined;
}

function AppFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--tm-canvas)]" role="status" aria-live="polite">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--tm-border)] border-t-[var(--tm-brand)]" />
      <span className="sr-only">Loading Teach Me</span>
    </div>
  );
}

function Root() {
  const route = useRoute();

  // Auth/app screens are private and must never compete with the marketing pages
  // in search results. Public pages set their own robots meta via applySeo().
  useEffect(() => {
    if (route.mode !== 'app') return;
    let robots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = 'noindex,follow';
    document.querySelector('link[rel="canonical"]')?.remove();
    document.title = 'Teach Me';
  }, [route.mode]);

  if (route.mode === 'app') {
    return (
      <Suspense fallback={<AppFallback />}>
        <App
          initialAuthMode={authModeForPath(route.path)}
          initialLang={route.hasLangPrefix ? route.lang : undefined}
        />
      </Suspense>
    );
  }

  return <PublicSite route={route} />;
}

/**
 * A stale hash after a deploy can make a lazy chunk 404. Reload once so the
 * browser fetches the new manifest instead of showing a blank screen.
 */
const PRELOAD_RELOAD_KEY = 'tm_vite_preload_reloaded';

window.addEventListener('vite:preloadError', (event) => {
  try {
    if (!sessionStorage.getItem(PRELOAD_RELOAD_KEY)) {
      event.preventDefault();
      sessionStorage.setItem(PRELOAD_RELOAD_KEY, '1');
      window.location.reload();
    }
  } catch {
    // sessionStorage unavailable; skip auto-reload to avoid reload loops
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>
);
