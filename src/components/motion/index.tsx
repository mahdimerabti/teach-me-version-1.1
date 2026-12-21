import React, { useEffect, useRef, useState } from 'react';
import { AppMotion, prefersReducedMotion } from '../../lib/motion/appMotion';

/* --------------------------------------------------------------------------
 * 1. StaggeredEntrance
 *    Fade + rise 24px + scale 0.94 -> 1, 55ms step (max 8 items), once per mount
 * -------------------------------------------------------------------------- */
interface StaggeredEntranceProps {
  index?: number;
  className?: string;
  children: React.ReactNode;
  /** Set true on tab revisits to skip entrance completely (or keep instant) */
  skip?: boolean;
}

export function StaggeredEntrance({
  index = 0,
  className = '',
  children,
  skip = false,
}: StaggeredEntranceProps) {
  if (skip || index >= 8) {
    return <div className={className}>{children}</div>;
  }
  const delay = AppMotion.stagger(index);
  return (
    <div
      className={`tm-motion-enter ${className}`}
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

/* --------------------------------------------------------------------------
 * 2. PressableScale
 *    Tap-down 0.96 (140ms) -> spring back (240ms easeOutBack), GPU-only
 * -------------------------------------------------------------------------- */
interface PressableScaleProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export function PressableScale({
  className = '',
  disabled,
  children,
  ...rest
}: PressableScaleProps) {
  return (
    <button
      disabled={disabled}
      className={`tm-pressable ${disabled ? 'opacity-40 pointer-events-none' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/* --------------------------------------------------------------------------
 * 3. CountUpText
 *    Integer count old -> new, 500-650ms easeOutQuint, tabular-nums, LTR digits
 * -------------------------------------------------------------------------- */
interface CountUpTextProps {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  format?: (n: number) => string;
}

export function CountUpText({
  value,
  duration = 560,
  prefix = '',
  suffix = '',
  className = '',
  format,
}: CountUpTextProps) {
  const target = Math.round(Number.isFinite(value) ? value : 0);
  const [display, setDisplay] = useState<number>(target);
  const prevRef = useRef<number>(target);

  useEffect(() => {
    const from = prevRef.current;
    if (from === target) return;

    if (prefersReducedMotion()) {
      prevRef.current = target;
      setDisplay(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const p = Math.min(1, elapsed / duration);
      // easeOutQuint: 1 - (1 - p)^5
      const eased = 1 - Math.pow(1 - p, 5);
      const current = Math.round(from + (target - from) * eased);
      setDisplay(current);
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = target;
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      prevRef.current = target;
    };
  }, [target, duration]);

  const formatted = format ? format(display) : display.toLocaleString('en-US');

  return (
    <span dir="ltr" className={`inline-block tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/* --------------------------------------------------------------------------
 * 4. PetalLoader
 *    6 rounded petals in a ring, #2563EB -> #60A5FA, 90ms stagger pulse,
 *    ring rotates 2400ms/rev linear (Clip 01 signature loader)
 * -------------------------------------------------------------------------- */
interface PetalLoaderProps {
  size?: number;
  className?: string;
  label?: string;
}

const PETAL_ANGLES = [0, 60, 120, 180, 240, 300];

export function PetalLoader({ size = 48, className = '', label }: PetalLoaderProps) {
  const petalW = Math.max(5, Math.round(size * 0.22));
  const petalH = Math.max(10, Math.round(size * 0.36));
  const radius = Math.round(size * 0.3);

  return (
    <div
      role="status"
      aria-label={label || 'Loading'}
      className={`inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <div className="relative tm-petal-ring" style={{ width: size, height: size }}>
        {PETAL_ANGLES.map((deg, i) => (
          <span
            key={deg}
            className="absolute left-1/2 top-1/2 block rounded-full"
            style={{
              width: petalW,
              height: petalH,
              marginLeft: -petalW / 2,
              marginTop: -petalH / 2,
              transform: `rotate(${deg}deg) translate3d(0, -${radius}px, 0)`,
            }}
          >
            <span
              className="block w-full h-full rounded-full tm-petal-dot"
              style={{
                background: 'linear-gradient(180deg, #2563EB 0%, #60A5FA 100%)',
                animationDelay: `${i * 90}ms`,
              }}
            />
          </span>
        ))}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
 * 5. SuccessCheck
 *    Blue circle scale 0.6->1 (420ms spring), white check stroke draw (450ms quint),
 *    optional one-shot blue/sky/gold/white confetti (28 pieces, 900ms, pointer-events-none)
 * -------------------------------------------------------------------------- */
interface SuccessCheckProps {
  size?: number;
  confetti?: boolean;
  className?: string;
}

const CONFETTI_COLORS = ['#2563EB', '#60A5FA', '#F59E0B', '#FFFFFF'];
const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.14;
  const dist = 42 + (i % 5) * 14;
  const tx = Math.round(Math.cos(angle) * dist);
  const ty = Math.round(Math.sin(angle) * dist - 14);
  const rot = (i * 53) % 360;
  const delay = (i % 6) * 25;
  const isCircle = i % 3 === 0;
  return {
    tx,
    ty,
    rot,
    delay,
    isCircle,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  };
});

export function SuccessCheck({
  size = 64,
  confetti = false,
  className = '',
}: SuccessCheckProps) {
  return (
    <div
      className={`relative inline-flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      {confetti && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          {CONFETTI_PIECES.map((p, idx) => (
            <span
              key={idx}
              className="tm-confetti-piece absolute left-1/2 top-1/2 block"
              style={
                {
                  width: p.isCircle ? 6 : 7,
                  height: p.isCircle ? 6 : 4,
                  borderRadius: p.isCircle ? 999 : 2,
                  backgroundColor: p.color,
                  border: p.color === '#FFFFFF' ? '1px solid #DBEAFE' : undefined,
                  '--tx': `${p.tx}px`,
                  '--ty': `${p.ty}px`,
                  '--rot': `${p.rot}deg`,
                  animationDelay: `${p.delay}ms`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      <div
        className="tm-success-circle rounded-full bg-[#2563EB] flex items-center justify-center shadow-[0_8px_24px_rgba(37,99,235,0.28)]"
        style={{ width: size, height: size }}
      >
        <svg
          width={Math.round(size * 0.52)}
          height={Math.round(size * 0.52)}
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M6.5 16.5L13 23L25.5 9.5"
            stroke="#FFFFFF"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="tm-success-check-path"
          />
        </svg>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
 * 6. MorphButton
 *    idle -> loading (width shrinks smoothly to circle, white spinner, reserved height)
 *    -> success (SuccessCheck) / error (red shake 400ms, restores)
 * -------------------------------------------------------------------------- */
export type MorphButtonState = 'idle' | 'loading' | 'success' | 'error';

interface MorphButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  state?: MorphButtonState;
  children: React.ReactNode;
  loadingLabel?: string;
  successLabel?: string;
  heightClass?: string;
}

export function MorphButton({
  state = 'idle',
  children,
  loadingLabel,
  successLabel,
  heightClass = 'h-[54px]',
  className = '',
  disabled,
  ...rest
}: MorphButtonProps) {
  const isBusy = state === 'loading' || state === 'success';

  return (
    <div className={`w-full flex justify-center ${heightClass}`}>
      <button
        disabled={disabled || isBusy}
        className={`tm-morph-btn relative inline-flex items-center justify-center rounded-full font-bold text-white select-none overflow-hidden ${heightClass} ${
          state === 'loading'
            ? 'w-[54px] bg-[#2563EB] shadow-[0_8px_24px_rgba(37,99,235,0.28)]'
            : state === 'success'
              ? 'w-[54px] bg-[#2563EB] shadow-[0_8px_24px_rgba(37,99,235,0.32)]'
              : state === 'error'
                ? 'w-full bg-[#EF4444] tm-shake-once shadow-[0_8px_24px_rgba(239,68,68,0.24)]'
                : 'w-full bg-[#2563EB] hover:bg-[#1D4ED8] tm-pressable shadow-[0_8px_24px_rgba(37,99,235,0.22)]'
        } disabled:opacity-60 ${className}`}
        aria-busy={state === 'loading'}
        {...rest}
      >
        {state === 'loading' ? (
          <span className="inline-flex items-center justify-center" aria-label={loadingLabel || 'Loading'}>
            <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
          </span>
        ) : state === 'success' ? (
          <span className="inline-flex items-center justify-center" aria-label={successLabel || 'Success'}>
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path
                d="M6.5 16.5L13 23L25.5 9.5"
                stroke="#FFFFFF"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="tm-success-check-path"
              />
            </svg>
          </span>
        ) : (
          <span className="inline-flex items-center justify-center gap-2 px-4 whitespace-nowrap">
            {children}
          </span>
        )}
      </button>
    </div>
  );
}

/* --------------------------------------------------------------------------
 * 7. SelectChip
 *    Fill morph white -> #2563EB + pop 1.08 -> 1 (280ms); disabled 40%, no press
 * -------------------------------------------------------------------------- */
interface SelectChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  children: React.ReactNode;
}

export function SelectChip({
  selected = false,
  disabled = false,
  className = '',
  children,
  ...rest
}: SelectChipProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      className={`tm-select-chip ${selected ? 'tm-select-chip-active' : ''} ${
        disabled ? 'opacity-40 pointer-events-none' : 'tm-pressable'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/* --------------------------------------------------------------------------
 * 8. Shake
 *    translate3d 0 -> -8 -> 8 -> -5 -> 5 -> 0 (400ms, once on triggerKey > 0)
 * -------------------------------------------------------------------------- */
interface ShakeProps {
  triggerKey: number;
  className?: string;
  children: React.ReactNode;
}

export function Shake({ triggerKey, className = '', children }: ShakeProps) {
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (triggerKey <= 0 || prefersReducedMotion()) return;
    setShaking(true);
    const id = window.setTimeout(() => setShaking(false), 420);
    return () => window.clearTimeout(id);
  }, [triggerKey]);

  return (
    <div className={`${shaking ? 'tm-shake-once' : ''} ${className}`}>
      {children}
    </div>
  );
}
