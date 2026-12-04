# Teach Me — Web Desktop Expansion Plan (`web/desktop`)

- **Base Commit:** `cad80de4f1530c23d7fe99d196ccf97e2f88ceee` (`v1.1`)
- **Branch:** `web/desktop`
- **Isolation Guarantee:** Zero changes to `android/`, `capacitor.config.json`, `supabase/`, `package.json`, `index.html`, or mobile/tablet layouts below `1024px`. All desktop styling overrides are scoped to `@media (min-width: 1024px)` inside `src/styles/web.css`.

## Dependency Graph

```text
1 → 2 → (3, 5, 6, 7, 8 parallel; 4 after 3) → 9 → 10
```

## Agent Roster & Status

| Agent | Role & Scope | Primary Target Files | Depends On | Status |
| :---: | --- | --- | :---: | :---: |
| **Agent 1** | **Foundation & Isolation** — Branch `web/desktop` from `v1.1`, capture live viewport baseline (`docs/WEB_BASELINE.md`), create `src/styles/web.css`, wire `@import` in `src/index.css`, author `docs/WEB_PLAN.md`. | `docs/WEB_BASELINE.md`, `docs/WEB_PLAN.md`, `src/styles/web.css`, `src/index.css` | — | **Done** |
| **Agent 2** | **Desktop Shell & Navigation Architecture** — Define desktop grid/container tokens (`>= 1024px`), shared `DesktopShell` / sidebar rail primitives, RTL/LTR logical properties, and responsive breakpoint utilities. | `src/styles/web.css`, `src/components/web/*` | Agent 1 | **Done** |
| **Agent 3** | **Desktop Top Navigation** — Full-bleed sticky top navbar (`>= 1024px`) for Student, Tutor, and Admin shells with brand logo & compact inline tabs; floating bottom nav untouched `< 1024px`. | `src/components/StudentApp.tsx`, `src/components/TutorDashboard.tsx`, `src/components/AdminDashboard.tsx`, `src/styles/web.css` | Agent 2 | **Done** |
| **Agent 4** | **Student Desktop Screens** — Multi-column desktop grids, centered desktop modals (`lg:max-w-2xl`), and line-length polish across `StudentApp`, `PackagesScreen`, `CreditHistoryScreen`. | `src/components/StudentApp.tsx`, `src/components/PackagesScreen.tsx`, `src/components/CreditHistoryScreen.tsx` | Agent 3 | **Done** |
| **Agent 5** | **Tutor Dashboard Desktop** — Desktop KPI grids, 2-column lists/tables, horizontal desktop tabs, and centered desktop modals (`lg:max-w-2xl`). | `src/components/TutorDashboard.tsx` | Agent 3 | **Done** |
| **Agent 6** | **Admin Dashboard & OTP Desktop** — Expanded desktop KPI grids (`xl:grid-cols-4`), horizontally scrollable desktop tables with min-width columns, and centered OTP gate. | `src/components/AdminDashboard.tsx`, `src/components/AdminOtpGate.tsx` | Agent 3 | **Done** |
| **Agent 7** | **Auth & Tutor Registration Desktop** — Full-bleed split-screen desktop Auth (Teach Me luminous blue mesh showcase + crisp centered form) and 2-column desktop Tutor Registration wizard. | `src/components/AuthScreen.tsx`, `src/components/TutorRegisterScreen.tsx` | Agent 2 | **Done** |
| **Agent 8** | **Live Meeting Room Desktop** — Full-viewport desktop classroom with 16:9 video/whiteboard stage, docked 340–360px chat/participants side panel, and fixed-width bottom controls. | `src/components/LiveMeetingRoom.tsx` | Agent 2 | **Done** |
| **Agent 9** | **Responsive QA & Android Parity** — Full viewport matrix (`360–1920` × RTL/LTR × Light/Dark), stress testing, Android parity check, and `docs/WEB_QA.md`. | `docs/WEB_QA.md` | Agents 3–8 | **Done** |
| **Agent 10** | **Preview Deployment (Requires Approval)** — Dedicated preview site from `web/desktop`, Supabase/OAuth redirect URLs, and `docs/WEB_DEPLOY.md`. | `docs/WEB_DEPLOY.md` | Agent 9 | **Done** |
