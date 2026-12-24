# Platform plan — from his app to a real web SaaS

Status: **proposal for the leader's review**. No business logic, schema, auth or RLS is
rewritten. Everything below is additive around the shipped `v1.1` product.

Companion documents: `docs/BASELINE.md` (measured facts) and `docs/DECISIONS.md` (why).

## 1. Principles

1. **His app is the product.** Every screen, flow, colour, radius, font and Arabic string
   stays. We extend; we do not reinterpret.
2. **Do not break the phone.** The Capacitor Android build and the mobile web experience
   must keep working at every step.
3. **No schema, auth or RLS rewrites.** New tables/views only if a feature cannot exist
   without them, and only after his explicit approval.
4. **No money movement.** `PAID_PLANS_ENABLED` stays `false` until he approves Chargily,
   pricing and legal. We build the plumbing, not the switch.
5. **Measurable steps.** Every phase ships with a before/after number (bundle, LCP,
   contrast, tap-target size), not adjectives.
6. **One reviewable PR per phase**, branched from `v1.1`, merged only by him.

## 2. The gap, in one sentence

His app is a complete tutoring product trapped in a login-gated, single-URL, mobile-width
shell — so it cannot be found, linked, shared, indexed, or comfortably used on a laptop,
and it has no quality gate to keep it healthy.

## 3. Phases

### P0 — Baseline (this commit)
- Clone `v1.1`, measure the build, run it, capture the guest screens.
- Write `docs/BASELINE.md`, this plan and the decision log.
- No product code changed.

**Done when:** numbers in `BASELINE.md` are reproducible and the guest screenshots exist.

### P1 — Web foundation (invisible to users)
The highest-leverage change, and the safest: split the entry point by URL before anything
else loads.

- `main.tsx` becomes a tiny **router root**: public paths render a new public shell,
  everything else renders his existing `App`.
- Lazily import `App`, `StudentApp`, `TutorDashboard`, `AdminDashboard`, `LiveMeetingRoom`
  so the landing page never downloads the dashboards, whiteboard or video room.
- Real paths: `/`, `/tutors`, `/tutors/:id`, `/pricing`, `/about`, `/legal/:doc`,
  `/login`, `/signup`, `/forgot-password`, `/app`, `/tutor`, `/admin`.
- Restore the last authenticated screen from the URL (`/app?screen=tutors`) so refresh
  and the browser Back button behave.
- Env validation at boot (fail loudly in production if the Supabase URL/key are missing,
  instead of silently using the hardcoded fallback).
- CI: `tsc --noEmit`, a real test run, production build, and a bundle budget.
- Error boundary, 404 page, `robots.txt`, `sitemap.xml`, per-route `<title>`/`<meta>`.
- PWA manifest + service worker (installable web app), harmless to Capacitor.

**Target:** public entry ≤ 200 kB gzip (from 339 kB), and the login screen reachable at
`/login` with a working back button.

### P2 — Public surface (what makes it a web product)
Reuse his cards, tokens and typography; no new visual language.

- Landing: value proposition, how it works, subjects, featured approved tutors, trust
  signals (verified tutors, reviews, credits), CTA to browse or sign up.
- `/tutors`: public directory of approved tutors with the filters his app already has
  (subject, level, price, rating), reading the existing `tutors` table through the anon
  key (RLS already allows "Public can view approved tutors").
- `/tutors/:id`: public profile — bio, subjects, price, rating, availability summary,
  reviews; CTA "Sign in to book". Shareable and indexable.
- `/pricing`: credits/packages as currently configured (paid plans shown as "coming
  soon" while the flag is off).
- `/about`, `/contact`, `/legal/privacy`, `/legal/terms` (Algeria: Loi 18-07 mentions).
- SEO: canonical, `hreflang` ar/fr/en, Open Graph per page, JSON-LD `Person`/`Service`
  for tutor pages, sitemap generated at build.

**Done when:** a logged-out visitor can find a tutor, read the profile, and understand
pricing without an account; every page has a unique URL and meta tags.

### P3 — Desktop and tablet
- Breakpoint pass: 768 (tablet) and 1280+ (desktop) layouts for the public site and for
  the student, tutor and admin areas.
- Keep the mobile layout untouched below 640 px.
- Replace the centred phone column with a real grid: sidebar navigation, wider tables,
  multi-column cards, max-width content.
- Keyboard navigation and focus states for every new desktop control.

### P4 — Product depth (dormant billing)
- Finish the dormant Chargily plumbing: receipts/invoices, payment status page, refunds
  policy hook, webhook verification notes. Flag stays off.
- Transactional email templates (confirmation, reset, booking confirmed, session
  reminder) using the existing `email-assets/`.
- Notifications centre parity between web push and in-app.
- Support/help entry point and a contact form that does not require auth.

### P5 — Hardening
- Fix the leader's own defect list: viewport zoom lock, invisible active language pill,
  <12 px text, `transition-all`, <44 px targets, nested buttons, unlabeled inputs,
  hardcoded `right/left`, untranslated English in Arabic UI.
- Complete FR/EN dictionaries; move inline strings into the dictionary.
- Tests for pure logic (i18n formatting, security validators, credit maths) plus smoke
  tests for public routes.
- Performance: image sizing, font preload budget, route-level splitting, Lighthouse
  target ≥ 90 on the public pages.
- Security review of RLS policies and edge functions (read-only, report first).

## 4. What we will not do

- Rewrite `StudentApp`, `TutorDashboard` or `AdminDashboard` into a new architecture.
- Replace his design system, fonts, icons, copy or Arabic tone.
- Change `profiles`/`tutors`/`sessions` semantics, triggers, or RLS.
- Enable payments, or delete the Android project.
- Force-push, merge to `v1.1`/`main`, or deploy anything.

## 5. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Router work breaks his custom back stack | Public routes live above `App`; his internal state machine untouched in P1. URL sync is read/write of one query param only. |
| Public pages accidentally write to production data | Public surface is read-only by construction (anon key, `select` only). No forms that write in P1/P2 except auth. |
| Bundle grows instead of shrinking | CI budget gate; pages lazy-loaded; icons imported individually. |
| Desktop work drifts from his design | Tokens `--tm-*` only; new components reviewed against `design/after/`. |
| Leader rejects scope again | One PR per phase, each with screenshots and a short video of the flow; nothing merged without him. |
| Android build breaks | `npm run build` + `npx cap sync` smoke check each phase; Capacitor APIs untouched. |
| SEO weak because it is a SPA | Per-route meta + JSON-LD + sitemap first; prerender landing/tutor pages at build if measurement shows Google needs it. |

## 6. First slice (P1a) — concrete

1. `src/platform/paths.ts` — path constants and matchers.
2. `src/platform/PublicSite.tsx` — placeholder shell (real pages land in P2).
3. `src/main.tsx` — route root with `React.lazy` for `App` and `PublicSite`.
4. `src/components/App.tsx` unchanged except lazy boundaries where needed.
5. `index.html` — manifest link, correct `lang`/`dir` defaults, no `user-scalable` lock.
6. `.github/workflows/ci.yml` — typecheck, tests, build, bundle budget.
7. Tests for path matching and URL sync.

That slice is small enough to review in one sitting and proves the direction before we
invest in the public pages.

## Verification log (2026-12-04)

- 
pm run build passed (index ~186.2 kB gzip, lazy App ~189.6 kB gzip, CSS ~21.73 kB gzip).
- 
pm run check:bundle passed (total JS ~376.5 kB / 420 kB budget).
- 
px tsc --noEmit passed.
- Live smoke (dev server + browser): public routes render with correct title/meta/canonical/hreflang/JSON-LD/lang-dir/h1; /ar/nope returns branded 404 with 
oindex; /login mounts the app shell; language switch preserves path+query; tutor search/sort/filter syncs URL and back-navigation restores state.
- scripts/visual-check.mjs at 390/768/1280/1440 (7 public routes): 0 horizontal overflow, 0 unnamed controls, 0 missing alt, 0 text <12px, 0 WCAG-AA contrast failures, 0 console errors. Screenshots/report under .artifacts/visual/ (gitignored).
- Limitation: model image-critique unavailable this session (vision rate limit); layout/contrast/semantics verified by DOM metrics + screenshots captured for human review.
