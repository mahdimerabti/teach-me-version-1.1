# Teach Me — Web Desktop Baseline Measurements

- **Base Commit:** `cad80de4f1530c23d7fe99d196ccf97e2f88ceee` (`v1.1`)
- **Branch:** `web/desktop`
- **Date:** 2026-12-04
- **Target URL:** `http://127.0.0.1:5180/` (live Vite dev server)
- **Measurement Tool:** Chrome DevTools MCP (`emulate` exact CSS viewports + `evaluate_script`)

## Methodology

1. Navigated to the live unauthenticated landing/auth screen at `http://127.0.0.1:5180/`.
2. Emulated each target viewport (`390x844`, `768x1024`, `1024x900`, `1440x900`, `1920x1080`) at `deviceScaleFactor: 1`.
3. Measured `window.innerWidth`, `document.documentElement.scrollWidth`, and the live rendered `.tm-auth-shell` bounding width and computed `max-width`.
4. Measured `.tm-app-shell` and the floating glass bottom navigation bar at each viewport by inserting an ephemeral, non-persistent DOM probe (`div.tm-app-shell` containing the exact Tailwind bottom navigation wrapper and pill markup), reading `getBoundingClientRect()` and `getComputedStyle()`, and immediately removing the probe from `document.body`.
5. Inspected `StudentApp.tsx`, `TutorDashboard.tsx`, and `AdminDashboard.tsx` directly to record exact bottom navigation tab counts, item labels, and classes.

## Viewport Layout Measurements

| Viewport (W×H) | `window.innerWidth` | `documentElement.scrollWidth` | `scrollWidth === innerWidth` | `.tm-auth-shell` Width (computed `max-width`) | `.tm-app-shell` Width (computed `max-width`) | Bottom Nav Wrapper Height | Bottom Nav Pill Height | Bottom Nav Pill Width |
| --- | ---: | ---: | :---: | --- | --- | ---: | ---: | ---: |
| **390 × 844** (Mobile) | `390px` | `390px` | Yes | `390px` (`100%`) | `390px` (`100%`) | `79.14px` | `64.75px` | `366px` |
| **768 × 1024** (Tablet) | `768px` | `768px` | Yes | `480px` (`480px`) | `768px` (`768px`) | `79.14px` | `64.75px` | `520px` |
| **1024 × 900** (Desktop SM) | `1024px` | `1024px` | Yes | `480px` (`480px`) | `960px` (`960px`) | `79.14px` | `64.75px` | `520px` |
| **1440 × 900** (Desktop MD) | `1440px` | `1440px` | Yes | `480px` (`480px`) | `960px` (`960px`) | `79.14px` | `64.75px` | `520px` |
| **1920 × 1080** (Desktop LG) | `1920px` | `1920px` | Yes | `480px` (`480px`) | `960px` (`960px`) | `79.14px` | `64.75px` | `520px` |

## Bottom Navigation Bar Audit (Source + Computed)

All three authenticated role shells render a sticky floating glass pill (`tm-glass-bar`, `rounded-[24px]`, `max-w-[520px]`, `p-1.5`) inside a sticky wrapper (`sticky bottom-0 z-30 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1`):

| Role / Component | Source Location | Item Count | Grid Layout | Pill Max Width | Computed Wrapper / Pill Height | Items |
| --- | --- | :---: | --- | ---: | --- | --- |
| **Student** (`StudentApp.tsx`) | `src/components/StudentApp.tsx:3742-3793` | **4** | `grid-cols-4` | `520px` | `79.14px` / `64.75px` | Home, Progress, Schedule, Profile |
| **Tutor** (`TutorDashboard.tsx`) | `src/components/TutorDashboard.tsx:1726-1778` | **5** | `grid-cols-5` | `520px` | `79.14px` / `64.75px` | Home, Messages, Questions, Schedule, Profile |
| **Admin** (`AdminDashboard.tsx`) | `src/components/AdminDashboard.tsx:398-403, 915-957` | **4** | `grid-cols-4` | `520px` | `79.14px` / `64.75px` | Overview, Tutors, Sessions, Sales |

## Key Baseline Observations

- **Zero horizontal overflow** across all 5 viewports (`scrollWidth === innerWidth`).
- **`.tm-auth-shell`** caps at `480px` starting at `@media (min-width: 640px)` and remains `480px` even on `1440px` and `1920px` desktop screens.
- **`.tm-app-shell`** caps at `768px` at `@media (min-width: 768px)` and `960px` at `@media (min-width: 1024px)`, leaving `480px` of unused horizontal margin at `1440px` and `960px` at `1920px`.
- **Bottom navigation** remains visible as a `520px`-wide mobile-style floating bottom bar on desktop (`>= 1024px`) rather than transitioning to a desktop sidebar/rail.
- **Mobile (`< 1024px`)** behavior at `390px` and `768px` is the immutable baseline that all `web/desktop` work must preserve unchanged.
