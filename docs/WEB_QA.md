# Teach Me — Responsive QA & Android Parity Report (`web/desktop`)

- **Branch:** `web/desktop`
- **Base Commit:** `cad80de4f1530c23d7fe99d196ccf97e2f88ceee` (`v1.1`)
- **Verified HEAD (pre-QA commit):** `bdeb7c5`
- **Date:** 2026-12-04
- **Target URL:** `http://127.0.0.1:5180/` (live Vite dev server)
- **Verification Tool:** Chrome DevTools MCP (`emulate` exact CSS viewports + `evaluate_script`)
- **Regressions Found:** **0**

---

## 1. Before vs. After Baseline Comparison (`docs/WEB_BASELINE.md` vs. `web/desktop`)

| Viewport (W×H) | Baseline `.tm-auth-shell` | After `.tm-auth-shell` | Baseline `.tm-app-shell` (`max-width`) | After `.tm-app-shell` (`max-width`) | Baseline Active Nav | After Active Nav | Mobile/Tablet Delta (`< 1024px`) |
| --- | --- | --- | --- | --- | --- | --- | :---: |
| **360 × 800** (Mobile SM) | `360px` (`100%`) | `360px` (`100%`) | `360px` (`100%`) | `360px` (`100%`) | Mobile bottom pill | Mobile bottom pill | **`0px`** |
| **390 × 844** (Mobile) | `390px` (`100%`) | `390px` (`100%`) | `390px` (`100%`) | `390px` (`100%`) | Mobile bottom pill | Mobile bottom pill | **`0px`** |
| **768 × 1024** (Tablet) | `480px` (`480px`) | `480px` (`480px`) | `768px` (`768px`) | `764px`* (`768px`) | Mobile bottom pill | Mobile bottom pill | **`0px`** |
| **1023 × 900** (Boundary −1) | `480px` (`480px`) | `480px` (`480px`) | `768px` (`768px`) | `768px` (`768px`) | Mobile bottom pill | Mobile bottom pill | **`0px`** |
| **1024 × 900** (Desktop SM) | `480px` (`480px`) | **`1024px` (`100%`)** | `960px` (`960px`) | **`1020px`* (`100%`)** | Mobile bottom pill | **Desktop top navbar** | Desktop transition |
| **1280 × 800** (Desktop) | `480px` (`480px`) | **`1280px` (`100%`)** | `960px` (`960px`) | **`1276px`* (`100%`)** | Mobile bottom pill | **Desktop top navbar** | Desktop full-bleed |
| **1440 × 900** (Desktop MD) | `480px` (`480px`) | **`1440px` (`100%`)** | `960px` (`960px`) | **`1436px`* (`100%`)** | Mobile bottom pill | **Desktop top navbar** | Desktop full-bleed |
| **1920 × 1080** (Desktop LG) | `480px` (`480px`) | **`1920px` (`100%`)** | `960px` (`960px`) | **`1916px`* (`100%`)** | Mobile bottom pill | **Desktop top navbar** | Desktop full-bleed |

*\*Note: Ephemeral `.tm-app-shell` probes appended below the live auth shell trigger a 4px thin overlay/custom scrollbar (`clientWidth = innerWidth - 4px`); computed `max-width` is exact (`768px` at `768–1023px`, `100%` at `>= 1024px`).*

---

## 2. Full Live Viewport Matrix (`8 Widths × RTL/LTR × Light/Dark = 32 Cells`)

All 32 combinations passed with:
- `document.documentElement.scrollWidth === window.innerWidth` (zero horizontal overflow)
- `clippedCount === 0` (no visible interactive elements extending outside `[0, innerWidth]`)
- `visibleNavCount === 1` and `navOverlapsMain === false`
- Outer-corner language switcher placement on desktop (`>= 1024px`):
  - **Arabic (`dir="rtl"`):** `left = 24px` (`<= 32px` outer-left corner)
  - **French (`dir="ltr"`):** `right = innerWidth - 24px` (`>= innerWidth - 32px` outer-right corner)

| Width | Dir / Theme | `scrollWidth === innerWidth` | `.tm-auth-shell` | `.tm-app-shell` (`max-width`) | Active Nav (Count) | Lang Switcher (`left` / `right`) | Clipped / Overlap | Result |
| ---: | --- | :---: | --- | --- | --- | --- | :---: | :---: |
| **360** | RTL / Light & Dark | `360 === 360` | `360px` (`100%`) | `360px` (`100%`) | Mobile bottom (`1`) | `246.03px` / `340px` | `0` / `false` | **PASS** |
| **360** | LTR / Light & Dark | `360 === 360` | `360px` (`100%`) | `360px` (`100%`) | Mobile bottom (`1`) | `247.42px` / `340px` | `0` / `false` | **PASS** |
| **390** | RTL / Light & Dark | `390 === 390` | `390px` (`100%`) | `390px` (`100%`) | Mobile bottom (`1`) | `276.03px` / `370px` | `0` / `false` | **PASS** |
| **390** | LTR / Light & Dark | `390 === 390` | `390px` (`100%`) | `390px` (`100%`) | Mobile bottom (`1`) | `277.42px` / `370px` | `0` / `false` | **PASS** |
| **768** | RTL / Light & Dark | `768 === 768` | `480px` (`480px`) | `764px` (`768px`) | Mobile bottom (`1`) | `509.03px` / `603px` | `0` / `false` | **PASS** |
| **768** | LTR / Light & Dark | `768 === 768` | `480px` (`480px`) | `764px` (`768px`) | Mobile bottom (`1`) | `510.42px` / `603px` | `0` / `false` | **PASS** |
| **1023** | RTL / Light & Dark | `1023 === 1023` | `480px` (`480px`) | `768px` (`768px`) | Mobile bottom (`1`) | `636.53px` / `730.5px` | `0` / `false` | **PASS** |
| **1023** | LTR / Light & Dark | `1023 === 1023` | `480px` (`480px`) | `768px` (`768px`) | Mobile bottom (`1`) | `637.92px` / `730.5px` | `0` / `false` | **PASS** |
| **1024** | RTL / Light & Dark | `1024 === 1024` | `1024px` (`100%`) | `1020px` (`100%`) | Desktop topnav (`1`) | **`24px`** / `145.2px` | `0` / `false` | **PASS** |
| **1024** | LTR / Light & Dark | `1024 === 1024` | `1024px` (`100%`) | `1020px` (`100%`) | Desktop topnav (`1`) | `877.14px` / **`1000px`** | `0` / `false` | **PASS** |
| **1280** | RTL / Light & Dark | `1280 === 1280` | `1280px` (`100%`) | `1276px` (`100%`) | Desktop topnav (`1`) | **`24px`** / `145.2px` | `0` / `false` | **PASS** |
| **1280** | LTR / Light & Dark | `1280 === 1280` | `1280px` (`100%`) | `1276px` (`100%`) | Desktop topnav (`1`) | `1133.14px` / **`1256px`** | `0` / `false` | **PASS** |
| **1440** | RTL / Light & Dark | `1440 === 1440` | `1440px` (`100%`) | `1436px` (`100%`) | Desktop topnav (`1`) | **`24px`** / `145.2px` | `0` / `false` | **PASS** |
| **1440** | LTR / Light & Dark | `1440 === 1440` | `1440px` (`100%`) | `1436px` (`100%`) | Desktop topnav (`1`) | `1293.14px` / **`1416px`** | `0` / `false` | **PASS** |
| **1920** | RTL / Light & Dark | `1920 === 1920` | `1920px` (`100%`) | `1916px` (`100%`) | Desktop topnav (`1`) | **`24px`** / `145.2px` | `0` / `false` | **PASS** |
| **1920** | LTR / Light & Dark | `1920 === 1920` | `1920px` (`100%`) | `1916px` (`100%`) | Desktop topnav (`1`) | `1773.14px` / **`1896px`** | `0` / `false` | **PASS** |

### Breakpoint Boundary Verification (`1023px` vs `1024px`)
- **`1023px`:** Exact mobile/tablet layout (`0px` delta from `v1.1` baseline; `.tm-auth-shell` = `480px`, `.tm-app-shell` = `768px`, mobile floating bottom pill active).
- **`1024px`:** Clean single-step transition to full-bleed desktop (`100%` shell width, split-screen auth showcase, unified `.tm-desktop-topnav` sticky top navbar via `lg:order-first lg:top-0 lg:bottom-auto`).

---

## 3. Content Stress Resilience Audit

| Component | `truncate` | `min-w-0` | `overflow-x-auto` | `9+` Badge Cap | Empty-State & Grid Span Resilience | Status |
| --- | ---: | ---: | ---: | ---: | --- | :---: |
| `StudentApp.tsx` | 41 | 39 | 0 | 1 (`unreadNotifCount > 9 ? '9+'`) | `tutorsList` empty state uses `lg:col-span-full` inside `lg:grid-cols-3 xl:grid-cols-4`; `filteredTutors` empty state uses centered `lg:max-w-lg lg:mx-auto` outside grid; unified `.tm-desktop-topnav` guarantees 1 visible nav bar. | **PASS** |
| `TutorDashboard.tsx` | 19 | 25 | 0 | 2 (`unanswered` & `navTabs` `badge > 9 ? '9+'`) | `questions` and `conversations` empty states render full-width outside multi-column grids; `conversations` list caps height on desktop with `lg:max-h-[calc(100dvh-260px)] lg:overflow-y-auto`. | **PASS** |
| `AdminDashboard.tsx` | 24 | 19 | 5 | 1 (`navTabs` pending tutors `badge > 9 ? '9+'`) | Desktop moderation/audit/sales tables wrapped in `lg:overflow-x-auto` with explicit `min-w-[860px]` / `min-w-[680px]` tables and column `min-w-*` bounds; empty states render cleanly across both mobile card and desktop table views. | **PASS** |
| `AuthScreen.tsx` | 1 | 1 | 0 | — | Full-bleed split-screen layout at `>= 1024px` with centered form column and zero overflow at `1024px` (`scrollWidth === 1024`). | **PASS** |
| `LiveMeetingRoom.tsx` | 10 | 6 | 5 | — | 16:9 desktop stage + docked `340–360px` side panel; whiteboard/controls toolbars use `overflow-x-auto`; participant & chat headers use `min-w-0` + `truncate`. | **PASS** |
| `TutorRegisterScreen.tsx` | 1 | 2 | 1 | — | 2-column desktop wizard (`lg:grid-cols-*`) with `min-w-0` containers and scrollable step/tag strips. | **PASS** |

---

## 4. Android Parity, CSS Isolation & Build Verification

| Check | Command / Scope | Result |
| --- | --- | --- |
| **Protected Paths Diff** | `git diff --stat v1.1..HEAD -- android/ capacitor.config.json supabase/ src/lib/ package.json package-lock.json index.html` | **100% EMPTY** (0 files changed) |
| **CSS Media-Query Isolation** | `src/styles/web.css` (lines 1–72) | **PASS** — 100% of rules are strictly wrapped inside `@media (min-width: 1024px)` (with nested `@media (hover: hover) and (pointer: fine)`). |
| **`src/index.css` Diff** | `git diff v1.1..HEAD -- src/index.css` | **PASS** — Only `@import "./styles/web.css";` appended at EOF. |
| **TypeScript Check** | `npx tsc --noEmit` | **PASS (0 new errors)** — Only pre-existing `src/lib/chargily.ts` lines 19–20 (`TS6133` unused constants). |
| **Production Build** | `npm run build` (`vite build`) | **PASS (exit 0)** — `dist/assets/index-_92NT5KQ.css` (131.48 kB) & `dist/assets/index-Bbfqqe_E.js` built cleanly. |
