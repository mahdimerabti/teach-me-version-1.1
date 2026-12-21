export const AppMotion = {
  // Durations (ms) — from teach-me-motion/references/motion-tokens.md
  micro: 140,   // tap press down
  fast: 240,    // chip select, focus, scrim
  medium: 420,  // entrances, search expand
  slow: 650,    // hero, sheet, button morph
  success: 800, // check draw + confetti

  // Curves (CSS cubic-bezier equivalents of Flutter Curves)
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',      // easeOutBack — pops/entrances
  springSoft: 'cubic-bezier(0.34, 1.30, 0.64, 1)',  // sheet, bars
  quint: 'cubic-bezier(0.22, 1, 0.36, 1)',          // easeOutQuint — slides/fills/counters
  morph: 'cubic-bezier(0.65, 0, 0.35, 1)',          // easeInOutCubic — shape morphs, nav pill

  // Stagger
  staggerStep: 55,
  stagger(index: number): number {
    return Math.min(400, Math.max(0, index) * 55);
  },

  // Scales
  pressScale: 0.96,
  popFrom: 0.85,

  // Minimum readable loading hold (ms)
  minLoaderMs: 700,
  minOtpCheckMs: 900,
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
