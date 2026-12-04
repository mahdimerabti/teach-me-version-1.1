# ADR 001 — Public site shell above the existing app

- Date: 2026-12-04
- Status: accepted (implemented in eat/saas-platform)
- Related: D2, D3, D6, D7, D8

## Context

The leader's 1.1 product is a complete tutoring app rendered as a single-URL
state machine (src/App.tsx, StudentApp 3278 lines). It cannot be indexed,
shared, or used comfortably on desktop. Rewriting it into a router would be a
high-risk change to working product code and violates the "his app is the
product" rule.

## Decision

Add a small public shell **above** the app, not inside it:

- src/platform/router.tsx — minimal history router. Language-prefixed public
  URLs (/ar, /fr/..., /en/..., default r) for real canonicals/hreflang.
  Strips the lang segment before classifying APP_PREFIXES (/app, /login,
  /signup, /forgot-password, /tutor, /admin) and auth callbacks
  (ccess_token, ?room=) so the app keeps owning them.
- src/main.tsx — route root. parseRoute() chooses: lazy App for mode=app,
  PublicSite for mode=public. App is code-split so public pages do not
  download dashboards/whiteboard/video.
- src/platform/PublicSite.tsx — header/footer/lang switch, route switch,
  scroll restore, splash dismissal. Uses only --tm-* tokens, Alexandria,
  Phosphor (D6).
- src/platform/publicData.ts — read-only Supabase selects from
  pproved_tutors_public (fallback 	utors where status=approved) and
  packages. No writes, no auth, no schema/RLS changes.
- src/platform/subjects.ts — localises stored subject/category values through
  the shipped educationCatalog + aliases (Arabic-first) and expands search.
- Public pages: landing, tutors catalogue (search/sort/filter + URL sync),
  tutor profile, pricing (Chargily dormant, PAID_PLANS_ENABLED=false),
  about, contact, legal (privacy/terms), 404.
- SEO: per-route title/description/canonical/hreflang/OG/Twitter/JSON-LD,
  obots.txt, generated sitemap.xml (static routes + approved tutor profiles
  x 3 langs). Build-time prerender deferred (D8) until crawl evidence.
- Quality gate: scripts/check-bundle.mjs budget, scripts/generate-sitemap.mjs,
  scripts/visual-check.mjs (CDP headless Chrome, screenshots + layout/a11y/
  contrast report), .github/workflows/ci.yml.

## Consequences

- His App.tsx state machine is untouched; app routes still work.
- Public catalogue is read-only by construction (anon select only).
- Language switch on public routes preserves path/query; inside the app it
  reloads so App.tsx re-reads 	m_lang.
- The overflow-x: hidden root rule was replaced with overflow-x: clip to
  keep horizontal guard without breaking document scroll/sticky.

## Verification (2026-12-04, local)

- 
px tsc --noEmit pass.
- 
pm run build pass. Entry index 186.2 kB gzip; lazy App 189.6 kB gzip;
  CSS 21.73 kB gzip. 
pm run check:bundle pass (total JS 376.5 kB / 420 kB).
- Live smoke (Vite dev, real browser): /ar, /en, /fr/pricing,
  /ar/tutors (+ search/sort/filter/URL sync), /ar/tutors/:id,
  /ar/about, /ar/contact, /ar/legal/privacy, /ar/legal/terms,
  /ar/nope (404 noindex), /login (app shell). Correct meta/canonical/
  hreflang/JSON-LD/lang-dir/h1; 0 console errors; 0 horizontal overflow.
- scripts/visual-check.mjs (390/768/1280/1440, 7 routes): 0 overflow, 0
  unnamed controls, 0 missing alt, 0 text <12px, 0 WCAG-AA contrast failures.
  Screenshots/report in .artifacts/visual/ (gitignored). Model visual-critique
  was unavailable (vision rate limit); metrics are objective.

## Not done / follow-ups

- No commit was made before approval; this ADR ships with the first PR.
- Pricing/payment writes remain disabled (PAID_PLANS_ENABLED=false).
- Dense footer/legal inline targets are >=24px but not all 44px; tighten in P5.
- Prerender only if crawl/indexing proves necessary (D8).
