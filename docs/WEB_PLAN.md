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
| **Agent 3** | **Student Desktop Experience (Core)** — Adapt `StudentApp` shell, sidebar navigation (replacing bottom nav at `>= 1024px`), wide home/discovery grids, and split-pane layout on desktop. | `src/components/StudentApp.tsx`, `src/styles/web.css` | Agent 2 | Pending |
| **Agent 4** | **Student Desktop Experience (Secondary Flows)** — Desktop refinements for tutor detail, booking/checkout, schedule, progress dashboard, and profile/settings inside `StudentApp`. | `src/components/StudentApp.tsx`, `src/styles/web.css` | Agent 3 | Pending |
| **Agent 5** | **Tutor Dashboard Desktop** — Desktop sidebar navigation (5 tabs), multi-column overview metrics, split-pane messaging & Q&A workbench, and wide schedule management. | `src/components/TutorDashboard.tsx`, `src/styles/web.css` | Agent 2 | Pending |
| **Agent 6** | **Admin Dashboard Desktop** — Desktop sidebar navigation (4 tabs), wide KPI grids, desktop data tables for tutor moderation, sessions, and finance/sales, and side-drawer detail views. | `src/components/AdminDashboard.tsx`, `src/styles/web.css` | Agent 2 | Pending |
| **Agent 7** | **Auth & Onboarding Desktop** — Split-screen desktop welcome/login/signup/OTP experience (`>= 1024px`) while preserving the mobile `tm-auth-shell` below `1024px`. | `src/components/Auth*` / `src/App.tsx`, `src/styles/web.css` | Agent 2 | Pending |
| **Agent 8** | **Live Classroom, Chat & Modals Desktop** — Wide desktop layout for live session room, chat/whiteboard panes, and centered desktop dialogs/drawers. | `src/components/LiveRoom*` / shared modals, `src/styles/web.css` | Agent 2 | Pending |
| **Agent 9** | **RTL/LTR, Dark Mode & Accessibility Polish** — Cross-role desktop polish across Arabic (RTL), English, and French, light/dark themes, keyboard navigation, and hover/focus states. | `src/styles/web.css`, touched desktop components | Agents 3–8 | Pending |
| **Agent 10** | **Final Verification & QA Sign-off** — Full viewport matrix regression check (`390`, `768`, `1024`, `1440`, `1920`), zero mobile diff verification, `tsc`, `build`, and release readiness report. | `docs/WEB_QA.md` (or final report) | Agent 9 | Pending |
