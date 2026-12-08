import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  ChalkboardTeacher,
  Check,
  CreditCard,
  Globe,
  SealCheck,
  ShareNetwork,
  Star,
  VideoCamera,
  WhatsappLogo,
} from '@phosphor-icons/react';
import { formatPrice } from '../../lib/config';
import { href, Link, type Lang } from '../router';
import { absoluteUrl, applySeo, SITE_URL } from '../seo';
import { fetchTutor, tutorDisplayBio, tutorDisplayName, type PublicTutor } from '../publicData';
import { localizeSubject, localizeSubjects } from '../subjects';
import { Badge, Container, Skeleton, StateBox, Stars } from '../ui';

const COPY = {
  back: { en: 'All teachers', ar: 'كل الأساتذة', fr: 'Tous les enseignants' },
  about: { en: 'About', ar: 'نبذة', fr: 'À propos' },
  subjects: { en: 'Subjects', ar: 'المواد', fr: 'Matières' },
  languages: { en: 'Languages', ar: 'اللغات', fr: 'Langues' },
  experience: { en: 'Experience', ar: 'الخبرة', fr: 'Expérience' },
  students: { en: 'Students', ar: 'الطلبة', fr: 'Élèves' },
  years: { en: 'years', ar: 'سنوات', fr: 'ans' },
  rate: { en: 'Rate', ar: 'السعر', fr: 'Tarif' },
  perHour: { en: 'per hour', ar: 'في الساعة', fr: 'par heure' },
  onRequest: { en: 'On request', ar: 'حسب الحصة', fr: 'Sur devis' },
  book: { en: 'Sign in to book', ar: 'سجّل الدخول للحجز', fr: 'Connectez-vous pour réserver' },
  message: { en: 'Sign in to message', ar: 'سجّل الدخول للمراسلة', fr: 'Connectez-vous pour écrire' },
  bookNote: {
    en: 'Choose a time from the teacher’s live availability. Sessions are paid with credits.',
    ar: 'اختر موعداً من مواعيد الأستاذ المباشرة. تُدفع الحصص بالأرصدة.',
    fr: 'Choisissez un créneau parmi les disponibilités réelles. Les cours se paient en crédits.',
  },
  howTitle: { en: 'How a session works', ar: 'كيف تسير الحصة', fr: 'Comment se déroule un cours' },
  how1: { en: 'Pick one or more available slots.', ar: 'اختر موعداً أو أكثر من المواعيد المتاحة.', fr: 'Choisissez un ou plusieurs créneaux disponibles.' },
  how2: { en: 'Confirm with your credits — no card needed at booking.', ar: 'أكّد برصيدك — دون بطاقة عند الحجز.', fr: 'Confirmez avec vos crédits — sans carte à la réservation.' },
  how3: { en: 'Join the live room from your browser.', ar: 'انضم إلى القاعة المباشرة من متصفحك.', fr: 'Rejoignez la salle en direct depuis votre navigateur.' },
  verified: { en: 'Verified teacher', ar: 'أستاذ معتمد', fr: 'Enseignant vérifié' },
  noBio: {
    en: 'This teacher has not written a biography yet. Their subjects, rate and reviews are shown below.',
    ar: 'لم يكتب هذا الأستاذ نبذة بعد. موادّه وسعره وتقييماته معروضة أدناه.',
    fr: 'Cet enseignant n’a pas encore rédigé de biographie. Ses matières, son tarif et ses avis sont ci-dessous.',
  },
  reviews: { en: 'reviews', ar: 'تقييم', fr: 'avis' },
  noRating: { en: 'No reviews yet', ar: 'لا توجد تقييمات بعد', fr: 'Pas encore d’avis' },
  share: { en: 'Share', ar: 'مشاركة', fr: 'Partager' },
  copied: { en: 'Link copied', ar: 'تم نسخ الرابط', fr: 'Lien copié' },
  notFoundTitle: { en: 'Teacher not found', ar: 'الأستاذ غير موجود', fr: 'Enseignant introuvable' },
  notFoundBody: {
    en: 'This profile may have been removed, or the link is incomplete. Browse the catalogue to find another teacher.',
    ar: 'قد يكون هذا الملف محذوفاً أو الرابط غير مكتمل. تصفّح الدليل للعثور على أستاذ آخر.',
    fr: 'Ce profil a peut-être été supprimé ou le lien est incomplet. Parcourez le catalogue.',
  },
  browse: { en: 'Browse teachers', ar: 'تصفّح الأساتذة', fr: 'Voir les enseignants' },
  errorTitle: { en: 'Profile could not load', ar: 'تعذّر تحميل الملف', fr: 'Impossible de charger le profil' },
  errorBody: {
    en: 'Check your connection and try again.',
    ar: 'تحقّق من اتصالك وحاول مجدداً.',
    fr: 'Vérifiez votre connexion et réessayez.',
  },
  retry: { en: 'Try again', ar: 'إعادة المحاولة', fr: 'Réessayer' },
  liveNow: { en: 'Live now', ar: 'مباشر الآن', fr: 'En direct' },
};

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export default function TutorProfilePage({ lang, id }: { lang: Lang; id: string }) {
  const [tutor, setTutor] = useState<PublicTutor | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(false);
    setTutor(undefined);
    fetchTutor(id)
      .then((row) => {
        if (alive) setTutor(row);
      })
      .catch(() => {
        if (alive) {
          setError(true);
          setTutor(null);
        }
      });
    return () => {
      alive = false;
    };
  }, [id, attempt]);

  const name = tutor ? tutorDisplayName(tutor, lang) : '';

  useEffect(() => {
    if (tutor === undefined) return;
    if (!tutor) {
      applySeo({
        lang,
        path: `/tutors/${id}`,
        title: T(lang, 'notFoundTitle'),
        description: T(lang, 'notFoundBody'),
        noindex: true,
      });
      return;
    }
    const bio = tutorDisplayBio(tutor, lang) || T(lang, 'noBio');
    applySeo({
      lang,
      path: `/tutors/${id}`,
      title: `${name} — ${lang === 'ar' ? 'أستاذ' : lang === 'fr' ? 'Enseignant' : 'Teacher'}`,
      description: bio.slice(0, 160),
      image: tutor.avatarUrl.startsWith('http') ? tutor.avatarUrl : undefined,
      type: 'profile',
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name,
          description: bio,
          image: tutor.avatarUrl,
          knowsLanguage: tutor.languages,
          knowsAbout: tutor.subjects,
          worksFor: { '@type': 'EducationalOrganization', name: 'Teach Me', url: SITE_URL },
          url: absoluteUrl(lang, `/tutors/${id}`),
          ...(tutor.rating != null
            ? {
                aggregateRating: {
                  '@type': 'AggregateRating',
                  ratingValue: tutor.rating,
                  reviewCount: tutor.reviewCount,
                  bestRating: 5,
                },
              }
            : {}),
          ...(tutor.hourlyRate > 0
            ? {
                makesOffer: {
                  '@type': 'Offer',
                  priceCurrency: 'DZD',
                  price: tutor.hourlyRate,
                  availability: 'https://schema.org/InStock',
                  itemOffered: { '@type': 'Service', name: lang === 'ar' ? 'حصة خصوصية مباشرة' : 'Live tutoring session' },
                },
              }
            : {}),
        },
      ],
    });
  }, [tutor, lang, id, name]);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* user cancelled the native share sheet */
    }
  };

  if (tutor === undefined) {
    return (
      <Container className="pt-12">
        <Skeleton className="h-4 w-28" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
          <div>
            <div className="flex items-center gap-5">
              <Skeleton className="h-24 w-24 rounded-[24px]" />
              <div className="flex-1 space-y-3">
                <Skeleton className="h-7 w-1/2" />
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-2/5" />
              </div>
            </div>
            <div className="mt-8 space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
          <Skeleton className="h-72 w-full rounded-[var(--tm-radius-lg)]" />
        </div>
      </Container>
    );
  }

  if (error) {
    return (
      <Container className="pt-12">
        <StateBox
          kind="error"
          lang={lang}
          title={T(lang, 'errorTitle')}
          body={T(lang, 'errorBody')}
          action={{ label: T(lang, 'retry'), onClick: () => setAttempt((value) => value + 1) }}
        />
      </Container>
    );
  }

  if (!tutor) {
    return (
      <Container className="pt-12">
        <StateBox
          kind="empty"
          lang={lang}
          title={T(lang, 'notFoundTitle')}
          body={T(lang, 'notFoundBody')}
          action={{ label: T(lang, 'browse'), to: '/tutors' }}
        />
      </Container>
    );
  }

  const bio = tutorDisplayBio(tutor, lang);
  const subjects = localizeSubjects(lang, tutor.subjects);

  return (
    <Container className="pt-8 sm:pt-12">
      <Link
        to="/tutors"
        lang={lang}
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-[var(--tm-ink-muted)] transition-colors hover:text-[var(--tm-ink)]"
      >
        <ArrowLeft size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        {T(lang, 'back')}
      </Link>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[1fr_360px] lg:gap-10">
        <div className="min-w-0">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            {tutor.avatarUrl ? (
              <img
                src={tutor.avatarUrl}
                alt={name}
                width={96}
                height={96}
                className="h-24 w-24 shrink-0 rounded-[24px] object-cover ring-1 ring-[var(--tm-border)]"
              />
            ) : (
              <span className="flex h-24 w-24 shrink-0 items-center justify-center rounded-[24px] bg-[var(--tm-brand)] text-2xl font-extrabold text-white">
                {initials(name)}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {tutor.isVerified && (
                  <Badge>
                    <SealCheck size={13} weight="fill" aria-hidden="true" />
                    {T(lang, 'verified')}
                  </Badge>
                )}
                {tutor.isLive && (
                  <Badge tone="accent">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
                    {T(lang, 'liveNow')}
                  </Badge>
                )}
              </div>
              <h1 className="mt-2 text-balance text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-[var(--tm-ink)] sm:text-[38px]">
                {name}
              </h1>
              <p className="mt-1 text-[14px] font-semibold text-[var(--tm-ink-muted)]">
                {subjects.slice(0, 3).join(' · ') || localizeSubject(lang, tutor.category) || (lang === 'ar' ? 'دروس خصوصية' : 'Private tutoring')}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {tutor.rating != null ? (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--tm-ink)]">
                    <Star size={16} weight="fill" className="text-[var(--tm-accent)]" aria-hidden="true" />
                    <span className="tabular-nums">{tutor.rating.toFixed(1)}</span>
                    <span className="font-medium text-[var(--tm-ink-muted)]">
                      ({tutor.reviewCount} {T(lang, 'reviews')})
                    </span>
                  </span>
                ) : (
                  <span className="text-[13px] font-medium text-[var(--tm-ink-muted)]">{T(lang, 'noRating')}</span>
                )}
                {tutor.experienceYears > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--tm-ink-muted)]">
                    <ChalkboardTeacher size={16} weight="duotone" aria-hidden="true" />
                    {tutor.experienceYears} {T(lang, 'years')}
                  </span>
                )}
                {tutor.languages.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--tm-ink-muted)]">
                    <Globe size={16} weight="duotone" aria-hidden="true" />
                    {localizeSubjects(lang, tutor.languages).join(' · ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-10 border-t border-[var(--tm-border)] pt-8">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
              {T(lang, 'about')}
            </h2>
            <p className={`mt-3 whitespace-pre-line text-pretty text-[15px] leading-relaxed ${bio ? 'text-[var(--tm-ink)]' : 'text-[var(--tm-ink-muted)]'}`}>
              {bio || T(lang, 'noBio')}
            </p>
          </div>

          {(subjects.length > 0 || tutor.category) && (
            <div className="mt-8 border-t border-[var(--tm-border)] pt-8">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
                {T(lang, 'subjects')}
              </h2>
              <ul className="mt-4 flex flex-wrap gap-2">
                {(subjects.length > 0 ? subjects : [localizeSubject(lang, tutor.category)]).filter(Boolean).map((subject) => (
                  <li
                    key={subject}
                    className="rounded-[var(--tm-radius-full)] border border-[var(--tm-border)] bg-[var(--tm-surface)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--tm-ink)]"
                  >
                    {subject}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-8 border-t border-[var(--tm-border)] pt-8">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
              {T(lang, 'howTitle')}
            </h2>
            <ol className="mt-4 space-y-3">
              {[T(lang, 'how1'), T(lang, 'how2'), T(lang, 'how3')].map((step, index) => (
                <li key={step} className="flex items-start gap-3 text-[14px] leading-relaxed text-[var(--tm-ink)]">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--tm-surface-subtle)] text-[12px] font-bold text-[var(--tm-brand-hover)] tabular-nums">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        </div>

        <aside className="lg:sticky lg:top-24">
          <div className="rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-6 shadow-[var(--tm-shadow-md)]">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">{T(lang, 'rate')}</p>
            <p className="mt-1.5 text-[30px] font-extrabold leading-none tracking-[-0.03em] text-[var(--tm-ink)] tabular-nums">
              {tutor.hourlyRate > 0 ? formatPrice(tutor.hourlyRate, lang) : T(lang, 'onRequest')}
            </p>
            {tutor.hourlyRate > 0 && (
              <p className="mt-1 text-[12px] font-medium text-[var(--tm-ink-muted)]">{T(lang, 'perHour')}</p>
            )}

            <div className="mt-6 flex flex-col gap-2">
              <a
                href={href(lang, '/login')}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-[var(--tm-radius-full)] bg-[var(--tm-brand)] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[var(--tm-brand-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
              >
                <CalendarCheck size={18} weight="duotone" aria-hidden="true" />
                {T(lang, 'book')}
              </a>
              <a
                href={href(lang, '/login')}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-[var(--tm-radius-full)] border border-[var(--tm-border)] bg-[var(--tm-surface)] px-5 text-[14px] font-semibold text-[var(--tm-ink)] transition-colors hover:border-[var(--tm-brand)] hover:text-[var(--tm-brand-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
              >
                <VideoCamera size={18} weight="duotone" aria-hidden="true" />
                {T(lang, 'message')}
              </a>
            </div>

            <p className="mt-3 text-[12px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'bookNote')}</p>

            <div className="mt-5 flex items-center gap-2 border-t border-[var(--tm-border)] pt-5">
              <button
                type="button"
                onClick={share}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[var(--tm-radius-full)] border border-[var(--tm-border)] px-3 text-[12px] font-semibold text-[var(--tm-ink)] transition-colors hover:bg-[var(--tm-surface-subtle)]"
              >
                {copied ? <Check size={15} weight="bold" className="text-[#10B981]" aria-hidden="true" /> : <ShareNetwork size={15} weight="duotone" aria-hidden="true" />}
                {copied ? T(lang, 'copied') : T(lang, 'share')}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${name} — ${window.location.href}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="WhatsApp"
                className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--tm-radius-full)] border border-[var(--tm-border)] text-[var(--tm-ink)] transition-colors hover:bg-[var(--tm-surface-subtle)]"
              >
                <WhatsappLogo size={17} weight="duotone" aria-hidden="true" />
              </a>
            </div>

            <div className="mt-5 flex items-start gap-2 rounded-[var(--tm-radius-md)] bg-[var(--tm-surface-subtle)] p-3">
              <CreditCard size={16} weight="duotone" className="mt-0.5 shrink-0 text-[var(--tm-brand-hover)]" aria-hidden="true" />
              <p className="text-[12px] leading-relaxed text-[var(--tm-ink-muted)]">
                {lang === 'ar'
                  ? 'الدفع بالأرصدة. لم تُفعَّل المدفوعات بعد — الأرصدة التجريبية متاحة.'
                  : lang === 'fr'
                    ? 'Paiement en crédits. Les paiements en ligne ne sont pas encore activés — des crédits d’essai sont disponibles.'
                    : 'Paid in credits. Online payments are not switched on yet — trial credits are available.'}
              </p>
            </div>
          </div>
        </aside>
      </div>

      <div className="mt-14 flex flex-wrap items-center justify-between gap-4 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] p-6">
        <div className="flex items-center gap-3">
          <Stars rating={tutor.rating} count={tutor.reviewCount} lang={lang} />
          <span className="text-[13px] font-medium text-[var(--tm-ink-muted)]">{T(lang, 'browse')}</span>
        </div>
        <Link
          to="/tutors"
          lang={lang}
          className="inline-flex h-11 items-center gap-2 rounded-[var(--tm-radius-full)] bg-[var(--tm-surface)] px-5 text-[13px] font-semibold text-[var(--tm-ink)] ring-1 ring-[var(--tm-border)] transition-colors hover:text-[var(--tm-brand-hover)]"
        >
          {T(lang, 'browse')}
          <ArrowRight size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        </Link>
      </div>
    </Container>
  );
}
