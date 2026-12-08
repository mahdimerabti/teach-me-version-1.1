import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

/**
 * Minimal history router for the public marketing surface.
 *
 * The shipped app is a single-URL state machine (App.tsx + StudentApp screens).
 * Rewriting it into a router would be the riskiest possible change to a 3,278-line
 * component, so public routes live *above* the app instead: main.tsx decides which
 * tree to mount, and the app keeps its own navigation untouched (see docs/DECISIONS.md D2).
 *
 * Public URLs are language-prefixed (`/ar/tutors`, `/fr/pricing`) so canonical links
 * and hreflang alternates are real URLs rather than query strings.
 */

export type Lang = 'en' | 'ar' | 'fr';
export const LANGS: Lang[] = ['en', 'ar', 'fr'];

export type RouteMode = 'public' | 'app';

export type Route = {
  mode: RouteMode;
  lang: Lang;
  /** True when the URL itself carried a language segment (`/ar/...`). */
  hasLangPrefix: boolean;
  /** Path without the language prefix, always starts with "/". */
  path: string;
  segments: string[];
  query: URLSearchParams;
  hash: string;
};

const APP_PREFIXES = ['/app', '/tutor', '/admin', '/login', '/signup', '/forgot-password'];

/** Auth callbacks must reach the app, never the marketing site. */
const AUTH_MARKERS = [
  'access_token=',
  'refresh_token=',
  'error_description=',
  'error_code=',
  'type=recovery',
  'type=signup',
  'code=',
];

export function isLang(value: string | null | undefined): value is Lang {
  return value === 'en' || value === 'ar' || value === 'fr';
}

export function defaultLang(): Lang {
  try {
    const stored = localStorage.getItem('tm_lang');
    if (isLang(stored)) return stored;
  } catch {
    /* storage can be blocked (private mode, embedded webviews) */
  }
  // Arabic-first: the product is Algerian and every public title/description is Arabic.
  return 'ar';
}

export function rememberLang(lang: Lang) {
  try {
    localStorage.setItem('tm_lang', lang);
  } catch {
    /* ignore */
  }
}

function looksLikeAuthCallback(url: URL): boolean {
  const raw = `${url.search}${url.hash}`.toLowerCase();
  if (AUTH_MARKERS.some((marker) => raw.includes(marker))) return true;
  return url.searchParams.has('room');
}

export function parseRoute(url: URL = new URL(window.location.href)): Route {
  const rawSegments = url.pathname.split('/').filter(Boolean);
  let lang: Lang = defaultLang();
  let hasLangPrefix = false;
  if (rawSegments.length > 0 && isLang(rawSegments[0])) {
    lang = rawSegments[0];
    hasLangPrefix = true;
    rawSegments.shift();
  }

  const path = rawSegments.length > 0 ? `/${rawSegments.join('/')}` : '/';
  const appUrl = APP_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  const mode: RouteMode = appUrl || looksLikeAuthCallback(url) ? 'app' : 'public';

  return {
    mode,
    lang,
    hasLangPrefix,
    path,
    segments: rawSegments,
    query: url.searchParams,
    hash: url.hash,
  };
}

/** Absolute href for a public page in a given language. */
export function href(lang: Lang, path = '/'): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return clean === '/' ? `/${lang}` : `/${lang}${clean}`;
}

export function currentLang(): Lang {
  return parseRoute().lang;
}

export function navigate(to: string, options: { replace?: boolean } = {}) {
  const target = to.startsWith('/') ? to : `/${to}`;
  if (options.replace) {
    window.history.replaceState({ tmPublic: true }, '', target);
  } else {
    window.history.pushState({ tmPublic: true }, '', target);
  }
  window.dispatchEvent(new Event('tm:navigate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/** Changes only the language segment, keeping the current page. */
export function switchLang(lang: Lang) {
  const route = parseRoute();
  rememberLang(lang);
  if (route.mode === 'public') {
    const search = route.query.toString();
    navigate(`${href(lang, route.path)}${search ? `?${search}` : ''}${route.hash}`, { replace: true });
    return;
  }
  // Inside the app the language is owned by App.tsx state; reload so it re-reads tm_lang.
  window.location.reload();
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute());

  useEffect(() => {
    const update = () => setRoute(parseRoute());
    window.addEventListener('popstate', update);
    window.addEventListener('tm:navigate', update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener('tm:navigate', update);
    };
  }, []);

  return route;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  /** Path without a language prefix, e.g. "/tutors" or "/tutors/abc". */
  to: string;
  lang: Lang;
  replace?: boolean;
};

/**
 * Real <a href> so middle-click, ctrl-click, copy-link and crawlers all work,
 * with an intercepted left click for instant client-side navigation.
 */
export function Link({ to, lang, replace, onClick, children, ...rest }: LinkProps) {
  const target = href(lang, to);
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(target, { replace });
  };
  return (
    <a href={target} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
