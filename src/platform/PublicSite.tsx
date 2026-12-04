import { useEffect, useMemo, useState } from 'react';
import { List, X, Globe } from '@phosphor-icons/react';
import { supabase } from '../lib/supabase';
import { href, Link, navigate, rememberLang, switchLang, useRoute, type Lang, type Route } from './router';
import { hideBootSplash } from './splash';
import { SITE_NAME } from './seo';
import { Btn, Container } from './ui';
import LandingPage from './pages/LandingPage';
import TutorsPage from './pages/TutorsPage';
import TutorProfilePage from './pages/TutorProfilePage';
import PricingPage from './pages/PricingPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import LegalPage from './pages/LegalPage';
import NotFoundPage from './pages/NotFoundPage';

const NAV = [
  { path: '/tutors', en: 'Find a tutor', ar: 'ابحث عن أستاذ', fr: 'Trouver un prof' },
  { path: '/pricing', en: 'Pricing', ar: 'الأسعار', fr: 'Tarifs' },
  { path: '/about', en: 'About', ar: 'من نحن', fr: 'À propos' },
  { path: '/contact', en: 'Contact', ar: 'اتصل بنا', fr: 'Contact' },
];

const COPY = {
  signIn: { en: 'Sign in', ar: 'تسجيل الدخول', fr: 'Connexion' },
  start: { en: 'Get started', ar: 'ابدأ الآن', fr: 'Commencer' },
  continue: { en: 'Open dashboard', ar: 'لوحتي', fr: 'Mon espace' },
  menu: { en: 'Open menu', ar: 'فتح القائمة', fr: 'Ouvrir le menu' },
  close: { en: 'Close menu', ar: 'إغلاق القائمة', fr: 'Fermer le menu' },
  skip: { en: 'Skip to content', ar: 'تجاوز إلى المحتوى', fr: 'Aller au contenu' },
  language: { en: 'Language', ar: 'اللغة', fr: 'Langue' },
  tagline: {
    en: 'Live one-to-one tutoring with verified teachers, built for Algeria.',
    ar: 'دروس خصوصية مباشرة مع أساتذة معتمدين، مصممة للجزائر.',
    fr: 'Des cours particuliers en direct avec des enseignants vérifiés, pensés pour l’Algérie.',
  },
  platform: { en: 'Platform', ar: 'المنصة', fr: 'Plateforme' },
  company: { en: 'Company', ar: 'الشركة', fr: 'Entreprise' },
  legal: { en: 'Legal', ar: 'قانوني', fr: 'Mentions légales' },
  privacy: { en: 'Privacy', ar: 'الخصوصية', fr: 'Confidentialité' },
  terms: { en: 'Terms', ar: 'شروط الاستخدام', fr: "Conditions d'utilisation" },
  become: { en: 'Become a tutor', ar: 'انضم كأستاذ', fr: 'Devenir enseignant' },
  rights: { en: 'All rights reserved.', ar: 'جميع الحقوق محفوظة.', fr: 'Tous droits réservés.' },
  made: { en: 'Made in Algeria', ar: 'صُنع في الجزائر', fr: 'Fait en Algérie' },
};

function t(lang: Lang, key: keyof typeof COPY): string {
  return COPY[key][lang];
}

function useHasSession() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (alive) setEmail(data.session?.user?.email ?? null);
      })
      .catch(() => {
        /* offline / blocked storage: treat as signed out */
      });
    return () => {
      alive = false;
    };
  }, []);
  return email;
}

function LanguageSwitch({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  return (
    <div
      role="group"
      aria-label={t(lang, 'language')}
      className={`inline-flex items-center gap-0.5 rounded-[var(--tm-radius-full)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-1 ${
        compact ? '' : ''
      }`}
    >
      <Globe size={15} weight="duotone" className="ms-1.5 me-0.5 text-[var(--tm-ink-muted)]" aria-hidden="true" />
      {(['ar', 'fr', 'en'] as Lang[]).map((code) => {
        const active = code === lang;
        return (
          <button
            key={code}
            type="button"
            onClick={() => switchLang(code)}
            aria-pressed={active}
      className={`inline-flex h-9 min-w-10 items-center justify-center rounded-[var(--tm-radius-full)] px-2 text-[12px] font-bold uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] ${
              active
                ? 'bg-[var(--tm-brand)] text-white shadow-[var(--tm-shadow-sm)]'
                : 'text-[var(--tm-ink-muted)] hover:bg-[var(--tm-surface-subtle)] hover:text-[var(--tm-ink)]'
            }`}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}

function Header({ route, signedInEmail }: { route: Route; signedInEmail: string | null }) {
  const { lang, path } = route;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [path, lang]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (target: string) => path === target || path.startsWith(`${target}/`);

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--tm-border)] bg-[var(--tm-glass)] backdrop-blur-xl">
      <Container className="flex h-[68px] items-center gap-3">
        <Link
          to="/"
          lang={lang}
          className="flex shrink-0 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
          aria-label={SITE_NAME}
        >
          <img src="/brand/teach-me-horizontal.svg" alt={SITE_NAME} width={132} height={33} className="h-[30px] w-auto dark:hidden" />
          <img
            src="/brand/teach-me-horizontal-white.svg"
            alt={SITE_NAME}
            width={132}
            height={33}
            className="hidden h-[30px] w-auto dark:block"
          />
        </Link>

        <nav aria-label="Main" className="ms-6 hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              lang={lang}
              aria-current={isActive(item.path) ? 'page' : undefined}
              className={`rounded-[var(--tm-radius-full)] px-3.5 py-2 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] ${
                isActive(item.path)
                  ? 'bg-[var(--tm-surface-subtle)] text-[var(--tm-brand-hover)]'
                  : 'text-[var(--tm-ink-muted)] hover:text-[var(--tm-ink)]'
              }`}
            >
              {item[lang]}
            </Link>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-2">
          <div className="hidden sm:block">
            <LanguageSwitch lang={lang} />
          </div>

          {signedInEmail ? (
            <Btn to="/app" lang={lang} size="md" className="hidden sm:inline-flex" ariaLabel={`${t(lang, 'continue')} — ${signedInEmail}`}>
              {t(lang, 'continue')}
            </Btn>
          ) : (
            <>
              <a
                href={href(lang, '/login')}
                className="hidden h-11 items-center rounded-[var(--tm-radius-full)] px-4 text-[13px] font-semibold text-[var(--tm-ink)] transition-colors hover:bg-[var(--tm-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] sm:inline-flex"
              >
                {t(lang, 'signIn')}
              </a>
              <Btn to="/signup" lang={lang} size="md" className="hidden sm:inline-flex">
                {t(lang, 'start')}
              </Btn>
            </>
          )}

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="tm-mobile-nav"
            aria-label={open ? t(lang, 'close') : t(lang, 'menu')}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[14px] border border-[var(--tm-border)] bg-[var(--tm-surface)] text-[var(--tm-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] lg:hidden"
          >
            {open ? <X size={20} weight="bold" aria-hidden="true" /> : <List size={20} weight="bold" aria-hidden="true" />}
          </button>
        </div>
      </Container>

      {open && (
        <div id="tm-mobile-nav" className="border-t border-[var(--tm-border)] bg-[var(--tm-surface)] lg:hidden">
          <Container className="flex flex-col gap-1 py-4">
            {NAV.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                lang={lang}
                aria-current={isActive(item.path) ? 'page' : undefined}
                className={`flex h-12 items-center rounded-[var(--tm-radius-md)] px-3 text-[15px] font-semibold ${
                  isActive(item.path)
                    ? 'bg-[var(--tm-surface-subtle)] text-[var(--tm-brand-hover)]'
                    : 'text-[var(--tm-ink)] hover:bg-[var(--tm-surface-subtle)]'
                }`}
              >
                {item[lang]}
              </Link>
            ))}
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--tm-border)] pt-4">
              <LanguageSwitch lang={lang} />
              <div className="flex items-center gap-2">
                {signedInEmail ? (
                  <Btn to="/app" lang={lang} size="md">
                    {t(lang, 'continue')}
                  </Btn>
                ) : (
                  <>
                    <a
                      href={href(lang, '/login')}
                      className="inline-flex h-11 items-center rounded-[var(--tm-radius-full)] px-3 text-sm font-semibold text-[var(--tm-ink)]"
                    >
                      {t(lang, 'signIn')}
                    </a>
                    <Btn to="/signup" lang={lang} size="md">
                      {t(lang, 'start')}
                    </Btn>
                  </>
                )}
              </div>
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}

function Footer({ lang }: { lang: Lang }) {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-24 border-t border-[var(--tm-border)] bg-[var(--tm-surface)]">
      <Container className="py-14">
        <div className="grid gap-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="max-w-xs">
            <img src="/brand/teach-me-horizontal.svg" alt={SITE_NAME} width={140} height={35} className="h-8 w-auto dark:hidden" />
            <img
              src="/brand/teach-me-horizontal-white.svg"
              alt={SITE_NAME}
              width={140}
              height={35}
              className="hidden h-8 w-auto dark:block"
            />
            <p className="mt-4 text-[13px] leading-relaxed text-[var(--tm-ink-muted)]">{t(lang, 'tagline')}</p>
            <div className="mt-5">
              <LanguageSwitch lang={lang} />
            </div>
          </div>

          <nav aria-label={t(lang, 'platform')}>
            <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
              {t(lang, 'platform')}
            </h2>
            <ul className="mt-4 space-y-2.5">
              {NAV.map((item) => (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    lang={lang}
                    className="inline-flex min-h-7 items-center text-[13px] font-medium text-[var(--tm-ink)] transition-colors hover:text-[var(--tm-brand-hover)]"
                  >
                    {item[lang]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={t(lang, 'company')}>
            <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
              {t(lang, 'company')}
            </h2>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link to="/about" lang={lang} className="inline-flex min-h-7 items-center text-[13px] font-medium text-[var(--tm-ink)] hover:text-[var(--tm-brand-hover)]">
                  {NAV[2][lang]}
                </Link>
              </li>
              <li>
                <Link to="/contact" lang={lang} className="inline-flex min-h-7 items-center text-[13px] font-medium text-[var(--tm-ink)] hover:text-[var(--tm-brand-hover)]">
                  {NAV[3][lang]}
                </Link>
              </li>
              <li>
                <a href={href(lang, '/signup')} className="inline-flex min-h-7 items-center text-[13px] font-medium text-[var(--tm-ink)] hover:text-[var(--tm-brand-hover)]">
                  {t(lang, 'become')}
                </a>
              </li>
            </ul>
          </nav>

          <nav aria-label={t(lang, 'legal')}>
            <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
              {t(lang, 'legal')}
            </h2>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link
                  to="/legal/privacy"
                  lang={lang}
                  className="inline-flex min-h-7 items-center text-[13px] font-medium text-[var(--tm-ink)] hover:text-[var(--tm-brand-hover)]"
                >
                  {t(lang, 'privacy')}
                </Link>
              </li>
              <li>
                <Link
                  to="/legal/terms"
                  lang={lang}
                  className="inline-flex min-h-7 items-center text-[13px] font-medium text-[var(--tm-ink)] hover:text-[var(--tm-brand-hover)]"
                >
                  {t(lang, 'terms')}
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-[var(--tm-border)] pt-6 text-xs text-[var(--tm-ink-muted)] sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {SITE_NAME}. {t(lang, 'rights')}
          </p>
          <p className="inline-flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--tm-accent)]" aria-hidden="true" />
            {t(lang, 'made')}
          </p>
        </div>
      </Container>
    </footer>
  );
}

function PageSwitch({ route }: { route: Route }) {
  const { lang, path, segments, query } = route;

  if (path === '/') return <LandingPage lang={lang} />;
  if (path === '/tutors') return <TutorsPage lang={lang} query={query} />;
  if (segments[0] === 'tutors' && segments.length === 2) return <TutorProfilePage lang={lang} id={segments[1]} />;
  if (path === '/pricing') return <PricingPage lang={lang} />;
  if (path === '/about') return <AboutPage lang={lang} />;
  if (path === '/contact') return <ContactPage lang={lang} />;
  if (segments[0] === 'legal' && segments.length === 2) return <LegalPage lang={lang} doc={segments[1]} />;
  return <NotFoundPage lang={lang} path={path} />;
}

export default function PublicSite({ route }: { route: Route }) {
  const live = useRoute();
  const signedInEmail = useHasSession();
  const active = useMemo(() => (live.mode === 'public' ? live : route), [live, route]);

  useEffect(() => {
    hideBootSplash();
    rememberLang(active.lang);
  }, [active.lang]);

  // Bare "/" or an unknown path under the wrong prefix: keep the language in the URL.
  useEffect(() => {
    if (active.mode !== 'public') return;
    const url = new URL(window.location.href);
    if (url.pathname === '/') {
      navigate(href(active.lang, '/'), { replace: true });
    }
  }, [active.lang, active.mode]);

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--tm-canvas)] text-[var(--tm-ink)]">
      <a
        href="#tm-main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:rounded-[var(--tm-radius-md)] focus:bg-[var(--tm-brand)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        {t(active.lang, 'skip')}
      </a>
      <Header route={active} signedInEmail={signedInEmail} />
      <main id="tm-main" tabIndex={-1} className="flex-1 outline-none">
        <PageSwitch route={active} />
      </main>
      <Footer lang={active.lang} />
    </div>
  );
}
