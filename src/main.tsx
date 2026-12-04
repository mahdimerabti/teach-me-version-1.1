import { StrictMode, Suspense, lazy } from 'react';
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

  if (route.mode === 'app') {
    return (
      <Suspense fallback={<AppFallback />}>
        <App />
      </Suspense>
    );
  }

  return <PublicSite route={route} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  </StrictMode>
);
