import type { ReactNode } from 'react';
import {
  ArrowRight,
  ChalkboardTeacher,
  SealCheck,
  Star,
  WarningCircle,
  MagnifyingGlass,
} from '@phosphor-icons/react';
import { formatPrice } from '../lib/config';
import { Link, type Lang } from './router';
import { tutorDisplayName, type PublicTutor } from './publicData';
import { localizeSubjects } from './subjects';

export function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1200px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

type BtnProps = {
  children: ReactNode;
  to?: string;
  href?: string;
  lang: Lang;
  variant?: 'primary' | 'secondary' | 'ghost' | 'onBrand';
  size?: 'md' | 'lg';
  className?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  ariaLabel?: string;
};

const BTN_BASE =
  'inline-flex items-center justify-center gap-2 rounded-[var(--tm-radius-full)] font-semibold whitespace-nowrap transition-[background-color,border-color,color,transform,box-shadow] duration-200 ease-[var(--tm-ease-out)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none';

const BTN_VARIANT: Record<NonNullable<BtnProps['variant']>, string> = {
  primary: 'bg-[var(--tm-brand)] text-white hover:bg-[var(--tm-brand-hover)] shadow-[var(--tm-shadow-sm)]',
  secondary:
    'bg-[var(--tm-surface)] text-[var(--tm-ink)] border border-[var(--tm-border)] hover:border-[var(--tm-brand)] hover:text-[var(--tm-brand-hover)]',
  ghost: 'text-[var(--tm-ink-muted)] hover:text-[var(--tm-ink)] hover:bg-[var(--tm-surface-subtle)]',
  onBrand: 'bg-white text-[var(--tm-brand)] hover:bg-[#EAF1FF]',
};

const BTN_SIZE: Record<NonNullable<BtnProps['size']>, string> = {
  md: 'h-11 px-5 text-sm',
  lg: 'h-[52px] px-7 text-[15px]',
};

export function Btn({
  children,
  to,
  href,
  lang,
  variant = 'primary',
  size = 'md',
  className = '',
  onClick,
  type = 'button',
  disabled,
  ariaLabel,
}: BtnProps) {
  const classes = `${BTN_BASE} ${BTN_VARIANT[variant]} ${BTN_SIZE[size]} ${className}`;
  if (to) {
    return (
      <Link to={to} lang={lang} className={classes} aria-label={ariaLabel} onClick={onClick}>
        {children}
      </Link>
    );
  }
  if (href) {
    return (
      <a href={href} className={classes} aria-label={ariaLabel} onClick={onClick}>
        {children}
      </a>
    );
  }
  return (
    <button type={type} className={classes} onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
      {children}
    </button>
  );
}

export function Arrow({ className = '' }: { className?: string }) {
  return <ArrowRight size={18} weight="bold" className={`rtl:rotate-180 ${className}`} aria-hidden="true" />;
}

export function Badge({ children, tone = 'brand' }: { children: ReactNode; tone?: 'brand' | 'muted' | 'accent' }) {
  const tones = {
    brand: 'bg-[var(--tm-surface-subtle)] text-[var(--tm-brand-hover)] border-transparent',
    muted: 'bg-transparent text-[var(--tm-ink-muted)] border-[var(--tm-border)]',
    accent: 'bg-[#FEF3C7] text-[#92400E] border-transparent dark:bg-[#3B2A08] dark:text-[#FCD34D]',
  } as const;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--tm-radius-full)] border px-2.5 py-1 text-[12px] font-semibold leading-none ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Stars({
  rating,
  count,
  lang,
  size = 14,
}: {
  rating: number | null;
  count: number;
  lang: Lang;
  size?: number;
}) {
  if (rating == null) {
    return (
      <span className="text-xs font-medium text-[var(--tm-ink-muted)]">
        {lang === 'ar' ? 'جديد على المنصة' : lang === 'fr' ? 'Nouveau' : 'New'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--tm-ink)]">
      <Star size={size} weight="fill" className="text-[var(--tm-accent)]" aria-hidden="true" />
      <span className="tabular-nums">{rating.toFixed(1)}</span>
      <span className="font-medium text-[var(--tm-ink-muted)] tabular-nums">({count})</span>
      <span className="sr-only">
        {lang === 'ar' ? 'تقييم' : lang === 'fr' ? 'note' : 'rating'}
      </span>
    </span>
  );
}

export function TutorCard({ tutor, lang }: { tutor: PublicTutor; lang: Lang }) {
  const name = tutorDisplayName(tutor, lang);
  const subjectLine = localizeSubjects(lang, tutor.subjects).slice(0, 3).join(' · ');
  return (
    <Link
      to={`/tutors/${tutor.id}`}
      lang={lang}
      className="tm-card-interactive group flex h-full flex-col gap-4 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
    >
      <div className="flex items-start gap-3.5">
        <img
          src={tutor.avatarUrl}
          alt=""
          width={56}
          height={56}
          loading="lazy"
          className="h-14 w-14 shrink-0 rounded-[16px] object-cover ring-1 ring-[var(--tm-border)]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-[15px] font-bold text-[var(--tm-ink)]">{name}</h3>
            {tutor.isVerified && (
              <>
                <SealCheck size={16} weight="fill" className="shrink-0 text-[var(--tm-brand)]" aria-hidden="true" />
                <span className="sr-only">
                  {lang === 'ar' ? 'أستاذ معتمد' : lang === 'fr' ? 'Enseignant vérifié' : 'Verified tutor'}
                </span>
              </>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs font-medium text-[var(--tm-ink-muted)]">
            {subjectLine || (lang === 'ar' ? 'دروس خصوصية' : lang === 'fr' ? 'Cours particuliers' : 'Private tutoring')}
          </p>
          <div className="mt-2">
            <Stars rating={tutor.rating} count={tutor.reviewCount} lang={lang} />
          </div>
        </div>
      </div>

      <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--tm-ink-muted)]">
        {tutor.bio || (lang === 'ar' ? 'أستاذ معتمد على منصة علمني.' : lang === 'fr' ? 'Enseignant vérifié sur Teach Me.' : 'Verified teacher on Teach Me.')}
      </p>

      <div className="mt-auto flex items-end justify-between gap-3 border-t border-[var(--tm-border)] pt-4">
        <div>
          <p className="text-[12px] font-medium text-[var(--tm-ink-muted)]">
            {lang === 'ar' ? 'السعر / ساعة' : lang === 'fr' ? 'Tarif / heure' : 'Rate / hour'}
          </p>
          <p className="text-[15px] font-bold text-[var(--tm-ink)] tabular-nums">
            {tutor.hourlyRate > 0
              ? formatPrice(tutor.hourlyRate, lang)
              : lang === 'ar'
                ? 'حسب الحصة'
                : lang === 'fr'
                  ? 'Sur devis'
                  : 'On request'}
          </p>
        </div>
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--tm-surface-subtle)] text-[var(--tm-brand-hover)] transition-transform duration-200 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5">
          <ArrowRight size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        </span>
      </div>
    </Link>
  );
}

export function SectionHead({
  eyebrow,
  title,
  lead,
  lang: _lang,
  align = 'start',
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  lang: Lang;
  align?: 'start' | 'center';
}) {
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      {eyebrow && (
        <p className="mb-3 text-[12px] font-bold uppercase tracking-[0.16em] text-[var(--tm-brand-hover)]">{eyebrow}</p>
      )}
      <h2 className="text-balance text-[26px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[var(--tm-ink)] sm:text-[34px]">
        {title}
      </h2>
      {lead && <p className="mt-4 text-pretty text-[15px] leading-relaxed text-[var(--tm-ink-muted)]">{lead}</p>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-[var(--tm-radius-md)] bg-[var(--tm-surface-subtle)] ${className}`} aria-hidden="true" />;
}

export function TutorCardSkeleton() {
  return (
    <div className="rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5">
      <div className="flex gap-3.5">
        <Skeleton className="h-14 w-14 rounded-[16px]" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
      <div className="mt-5 space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      <div className="mt-6 flex justify-between border-t border-[var(--tm-border)] pt-4">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-9 w-9 rounded-full" />
      </div>
    </div>
  );
}

export function StateBox({
  kind,
  title,
  body,
  lang,
  action,
}: {
  kind: 'empty' | 'error';
  title: string;
  body: string;
  lang: Lang;
  action?: { label: string; to?: string; onClick?: () => void };
}) {
  void lang;
  return (
    <div className="flex flex-col items-center justify-center rounded-[var(--tm-radius-lg)] border border-dashed border-[var(--tm-border)] bg-[var(--tm-surface)] px-6 py-14 text-center">
      <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--tm-surface-subtle)] text-[var(--tm-brand-hover)]">
        {kind === 'error' ? (
          <WarningCircle size={24} weight="duotone" aria-hidden="true" />
        ) : (
          <MagnifyingGlass size={24} weight="duotone" aria-hidden="true" />
        )}
      </span>
      <h3 className="text-base font-bold text-[var(--tm-ink)]">{title}</h3>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-[var(--tm-ink-muted)]">{body}</p>
      {action &&
        (action.to ? (
          <Btn to={action.to} lang={lang} variant="secondary" className="mt-6">
            {action.label}
            <Arrow />
          </Btn>
        ) : (
          <Btn onClick={action.onClick} lang={lang} variant="secondary" className="mt-6">
            {action.label}
            <Arrow />
          </Btn>
        ))}
    </div>
  );
}

export function IconWell({ children }: { children: ReactNode }) {
  return (
    <span className="tm-icon-well inline-flex h-11 w-11 items-center justify-center rounded-[14px]">{children}</span>
  );
}

export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-balance text-[32px] font-extrabold leading-[1.1] tracking-[-0.025em] text-[var(--tm-ink)] sm:text-[44px]">
      {children}
    </h1>
  );
}

export function TeacherMark({ size = 18 }: { size?: number }) {
  return <ChalkboardTeacher size={size} weight="duotone" aria-hidden="true" />;
}
