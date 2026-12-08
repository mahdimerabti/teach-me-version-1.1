import type { Lang } from './router';

/**
 * Per-page document metadata for the public site.
 *
 * A SPA cannot rely on the static index.html for titles, canonicals or structured
 * data, so every public page calls applySeo() on mount. Language-prefixed URLs make
 * the hreflang alternates real, crawlable URLs.
 */

export const SITE_URL = 'https://teachmelearn.netlify.app';
export const SITE_NAME = 'Teach Me';

const OG_LOCALE: Record<Lang, string> = { en: 'en_US', ar: 'ar_DZ', fr: 'fr_FR' };
const HTML_LANG: Record<Lang, string> = { en: 'en', ar: 'ar', fr: 'fr' };

export type SeoInput = {
  lang: Lang;
  /** Path without language prefix, e.g. "/tutors". */
  path: string;
  title: string;
  description: string;
  /** Absolute or root-relative image URL. */
  image?: string;
  type?: 'website' | 'article' | 'profile';
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
};

function upsertMeta(selector: string, attrs: Record<string, string>) {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  Object.entries(attrs).forEach(([key, value]) => el!.setAttribute(key, value));
}

function upsertLink(rel: string, hreflang: string, url: string) {
  const selector = `link[rel="${rel}"][hreflang="${hreflang}"]`;
  let el = document.head.querySelector<HTMLLinkElement>(selector);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    el.hreflang = hreflang;
    document.head.appendChild(el);
  }
  el.href = url;
}

function upsertCanonical(url: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.href = url;
}

const JSON_LD_ID = 'tm-jsonld';

function setJsonLd(data: SeoInput['jsonLd']) {
  document.getElementById(JSON_LD_ID)?.remove();
  if (!data) return;
  const script = document.createElement('script');
  script.id = JSON_LD_ID;
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(data);
  document.head.appendChild(script);
}

export function absoluteUrl(lang: Lang, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const suffix = clean === '/' ? '' : clean;
  return `${SITE_URL}/${lang}${suffix}`;
}

export function applySeo({ lang, path, title, description, image, type = 'website', noindex, jsonLd }: SeoInput) {
  const url = absoluteUrl(lang, path);
  const fullTitle = title.includes(SITE_NAME) ? title : `${title} · ${SITE_NAME}`;
  const ogImage = image ? (image.startsWith('http') ? image : `${SITE_URL}${image}`) : `${SITE_URL}/brand/og-cover.png`;

  document.title = fullTitle;
  document.documentElement.lang = HTML_LANG[lang];
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

  upsertMeta('meta[name="description"]', { name: 'description', content: description });
  if (noindex) {
    upsertMeta('meta[name="robots"]', { name: 'robots', content: 'noindex,follow' });
  } else {
    upsertMeta('meta[name="robots"]', { name: 'robots', content: 'index,follow,max-image-preview:large' });
  }

  upsertCanonical(url);
  upsertLink('alternate', 'en', absoluteUrl('en', path));
  upsertLink('alternate', 'ar', absoluteUrl('ar', path));
  upsertLink('alternate', 'fr', absoluteUrl('fr', path));
  upsertLink('alternate', 'x-default', absoluteUrl('ar', path));

  upsertMeta('meta[property="og:type"]', { property: 'og:type', content: type });
  upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name', content: SITE_NAME });
  upsertMeta('meta[property="og:locale"]', { property: 'og:locale', content: OG_LOCALE[lang] });
  upsertMeta('meta[property="og:title"]', { property: 'og:title', content: fullTitle });
  upsertMeta('meta[property="og:description"]', { property: 'og:description', content: description });
  upsertMeta('meta[property="og:url"]', { property: 'og:url', content: url });
  upsertMeta('meta[property="og:image"]', { property: 'og:image', content: ogImage });

  upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' });
  upsertMeta('meta[name="twitter:title"]', { name: 'twitter:title', content: fullTitle });
  upsertMeta('meta[name="twitter:description"]', { name: 'twitter:description', content: description });
  upsertMeta('meta[name="twitter:image"]', { name: 'twitter:image', content: ogImage });

  setJsonLd(jsonLd);
}

/** Organization node reused by pages that need a site-level entity. */
export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: SITE_NAME,
    alternateName: 'علمني',
    url: SITE_URL,
    logo: `${SITE_URL}/brand/teach-me-horizontal.svg`,
    areaServed: { '@type': 'Country', name: 'Algeria' },
    availableLanguage: ['ar', 'fr', 'en'],
  };
}
