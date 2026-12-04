# Decisions

Short ADR log for the platform work. One entry per irreversible or expensive choice.

---

## D1 — His app is the base; we do not build a parallel app
**Date:** 2026-12-03
**Status:** accepted

The previous parallel remaster (`apps/web-v2` in the old repo) was rejected by the leader
because it did not match his product. It is archived locally and will not be merged or
deployed.

**Consequence:** all work happens in a clone of his repository, branch
`feat/saas-platform`, cut from `v1.1` (`330b25f`).

---

## D2 — Public routes sit above the app; his state machine stays intact
**Date:** 2026-12-03
**Status:** accepted

`App.tsx` currently selects one of five role screens, and `StudentApp` selects one of
15 internal screens from local state. Rewriting that into a router is the single most
dangerous change we could make to a 3,278-line component.

**Decision:** decide the route in `main.tsx` before anything heavy loads.
Public paths (`/`, `/tutors`, `/pricing`, …) render a new public shell. Everything else
renders his `App` exactly as it is. Inside the authenticated app we only mirror the
current `screen` into `?screen=` so refresh and Back work.

**Rejected:** React Router for the whole app (touches every screen), hash routing
(ugly, bad for SEO), separate subdomain (splits the product in two).

---

## D3 — No routing dependency in P1
**Date:** 2026-12-03
**Status:** accepted, revisit at P3

A ~60-line history helper is enough for the public surface and avoids a second source of
truth next to his `backNavigation.ts`. React Router can be adopted later if nested
layouts need it.

---

## D4 — Development is read-only against his production Supabase
**Date:** 2026-12-03
**Status:** accepted

The anon key in `src/lib/supabase.ts` is a Supabase *publishable* key, not a secret, and
RLS already exposes approved tutors publicly.

**Rules:** no inserts, updates, deletes, storage uploads, or auth sign-ups against his
project during development. Read-only queries and the existing auth screen only. Any
write-flow test needs a staging project first.

---

## D5 — Payments stay off
**Date:** 2026-12-03
**Status:** accepted

`PAID_PLANS_ENABLED = false` and the free-trial credit programme stay exactly as they are.
We build invoices/receipts and the dormant Chargily path, but do not flip the flag.

---

## D6 — His design tokens are law
**Date:** 2026-12-03
**Status:** accepted

New UI uses only the existing custom properties in `src/index.css` (`--tm-brand`,
`--tm-ink`, `--tm-surface-subtle`, `--tm-radius-*`, `--tm-shadow-*`, `--tm-ease-*`),
Alexandria, and Phosphor icons. No new palette, no second font, no icon library.

---

## D7 — One branch, one PR per phase
**Date:** 2026-12-03
**Status:** accepted

Branch `feat/saas-platform` in `mahdimerabti/teach-me-version-1.1`, pushed to his repo
(we have write access). Each phase is a separate PR against `v1.1` with before/after
screenshots and measured numbers. He merges; we never merge our own work.

---

## D8 — SEO now, prerender only if needed
**Date:** 2026-12-03
**Status:** accepted

P1/P2 ship per-route `<title>`, meta description, canonical, `hreflang`, Open Graph and
JSON-LD, plus a generated sitemap. If a crawler check shows the landing and tutor pages
are not indexed, we add build-time prerendering for those two route families.

---

## D9 — Old work is archived, not deleted
**Date:** 2026-12-03
**Status:** accepted

`apps/web-v2` from the previous attempt remains on disk for archaeology, and the branch
`upgrade/teach-blue-a01` stays in his repo as a historical branch. Neither is part of the
product going forward.

---

## D10 — Auth pages obey the URL, and get a desktop layout
**Date:** 2026-12-04
**Status:** accepted

`/signup`, `/login` and `/forgot-password` previously mounted the app and showed its generic
welcome screen, whatever the URL said. The router already stripped the language segment, so
`/ar/signup` also ignored the URL language and used `localStorage.tm_lang` instead.

**Decision:** the route decides the initial auth form (`register`, `login`, `forgot`), the
language segment wins over stored preference on first mount, and switching form or language
rewrites the auth URL with `replaceState`. Desktop (≥1024 px) uses a two-column card: navy
brand panel (logo, promise, three proof points, language switcher) and a white form column.
Below 1024 px the leader's original full-bleed glass card is untouched. No auth, Supabase or
business logic changed.
