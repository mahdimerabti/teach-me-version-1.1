# Baseline — the leader's app as shipped (v1.1)

Measured on 2026-12-03 from a clean clone of
`mahdimerabti/teach-me-version-1.1`, branch `v1.1`, commit `330b25f`.

Purpose: this file is the factual floor. Every later claim about "what it was before" points here.

## Stack

| Layer | Reality |
|---|---|
| UI | React 19.2.3, TypeScript 5.9.3, Vite 7.3.8, Tailwind CSS 4.1.17 |
| Icons | Phosphor (`@phosphor-icons/react`) **and** `lucide-react` (both installed) |
| Native | Capacitor 8 (`android/` project, deep links, push, status bar) |
| Backend | Supabase (Postgres + Auth + Realtime + Storage + Edge Functions) |
| Fonts | Self-hosted Alexandria variable (Arabic + Latin + Latin-ext) |
| i18n | Hand-rolled `tr(lang, en, ar, fr?)` + `src/i18n/fr.ts` dictionary; no i18n library |
| Payments | Chargily edge function `create-chargily-checkout`; **`PAID_PLANS_ENABLED = false`** |
| Deploy | Netlify primary (`teachmelearn.netlify.app`), Vercel config also present |

## Scale

- 198 files in the repo, 45 source files.
- Largest components: `StudentApp` 3,278 lines · `ZoomViewerWidget` 1,516 ·
  `TutorDashboard` 1,504 · `LiveMeetingRoom` 1,379 · `TutorRegisterScreen` 997 ·
  `AdminDashboard` 834 · `AuthScreen` 745 · `App` 707.
- ~20 tables (`profiles`, `tutors`, `schedules`, `packages`, `sessions`, `bookings`,
  `credit_transactions`, `notifications`, `questions`, `meeting_history`, `conversations`,
  `messages`, `rooms`, `room_participants`, `room_messages`, `reviews`, `student_follows`,
  `push_subscriptions`, `whiteboard_strokes`, `whiteboard_objects`).
- 16 migrations with RLS, 2 edge functions, `complete_schema.sql` 32 KB.

## Measured build (this machine, `npm run build`)

| Output | Size | Gzip |
|---|---|---|
| `index.html` | 5.01 kB | 1.96 kB |
| CSS | 111.35 kB | 19.41 kB |
| **Main JS (single chunk)** | **1,276.49 kB** | **338.96 kB** |
| Build time | 4 min 24 s | — |
| Modules transformed | 6,356 | — |

Vite warns: chunk > 500 kB. Everything — all three dashboards, the video room, the
whiteboard, both icon libraries — ships in one file before the login screen paints.

## What works today

Auth (email + Google OAuth + password recovery + email confirmation + role selection),
role routing, catalogue discovery (category → subject → level → tutor), tutor profiles,
multi-slot booking, credits/packages, live rooms (Jitsi + in-app rooms + whiteboard),
realtime chat, reviews, tutor onboarding with documents/certificates/video, tutor
dashboard (availability, questions, messages, earnings), admin (overview, tutor
moderation, sessions, finance), push notifications, Arabic RTL + English + French.

## Structural gaps (why it does not read as a web SaaS)

1. **No public surface.** The first and only unauthenticated screen is the sign-in form.
   A visitor cannot see one tutor, one price, or one explanation before creating an account.
2. **No URLs.** Navigation is `AppState` + a `screen` union inside `StudentApp`
   (`home`, `categories`, `subjects`, `levels`, `tutors`, `tutor-profile`, `booking`,
   `payment`, `success`, `chat`, `dashboard`, `schedule`, `packages`,
   `credit-history`, `meeting`) driven by `setScreen`. Every screen shares one URL.
   Refresh loses state; nothing is shareable; search engines see one page.
3. **Back button is emulated.** `src/lib/backNavigation.ts` pushes dummy history entries
   and runs a LIFO handler stack; there is no real route history.
4. **Mobile shell on desktop.** No breakpoint strategy above ~430 px; the app is centred
   at phone width.
5. **No quality gate.** No tests, no CI, no lint script, no `tsc --noEmit` script, no
   error tracking, no analytics. `build` is bare `vite build` (no type check).
6. **Two icon libraries** shipped concurrently.
7. **Hardcoded backend fallback** in `src/lib/supabase.ts` (project URL + publishable anon
   key). The key is publishable by design, but an env-less build silently talks to
   production.
8. **i18n is incomplete.** `fr.ts` exists but many strings are inline English inside the
   Arabic UI (documented in `design/01-audit.md`).
9. **Accessibility debt** already catalogued by the leader: invisible active language pill
   (1:1 contrast), 131 uses of 9–11 px text, 145 `transition-all`, touch targets under
   44 px, nested `<button>` inside tutor cards, orphaned inputs without labels.
10. **`index.html` ships `lang="ar" dir="ltr"`** and relies on JS to fix direction.

## Constraints taken from the leader's own notes

`design/00-setup.md`: *"Never change business logic, Supabase schema, auth, or RLS.
One phase at a time with explicit user approval."*

This plan keeps that constraint: the platform work is additive around the existing
product, not a rewrite of its flows.

## Verified live reference

`https://teachmelearn.netlify.app/` loads the Arabic-titled auth screen, `lang="en"`,
0 console errors, Jitsi `external_api.js` preloaded, Google sign-in present.
