import { useEffect, useMemo, useState } from 'react';
import { MagnifyingGlass, SlidersHorizontal, X, ArrowRight, SealCheck } from '@phosphor-icons/react';
import { categories } from '../../lib/db';
import { href, type Lang } from '../router';
import { applySeo } from '../seo';
import { fetchApprovedTutors, type PublicTutor } from '../publicData';
import { localizeSubject, normalizeSearch, subjectSearchTerms } from '../subjects';
import { Container, PageHeading, StateBox, TutorCard, TutorCardSkeleton } from '../ui';

const COPY = {
  title: { en: 'Find your teacher', ar: 'ابحث عن أستاذك', fr: 'Trouvez votre professeur' },
  lead: {
    en: 'Verified teachers across the Algerian curriculum. Filter by subject, compare prices, then book a live session.',
    ar: 'أساتذة معتمدون عبر المنهاج الجزائري. صفِّ حسب المادة، قارن الأسعار، ثم احجز حصة مباشرة.',
    fr: 'Des enseignants vérifiés sur tout le programme algérien. Filtrez par matière, comparez les prix, puis réservez.',
  },
  search: { en: 'Search by name or subject', ar: 'ابحث بالاسم أو المادة', fr: 'Rechercher par nom ou matière' },
  all: { en: 'All subjects', ar: 'كل المواد', fr: 'Toutes les matières' },
  sort: { en: 'Sort', ar: 'ترتيب', fr: 'Trier' },
  sortRecommended: { en: 'Recommended', ar: 'الأكثر ملاءمة', fr: 'Recommandés' },
  sortRating: { en: 'Best rated', ar: 'الأعلى تقييماً', fr: 'Mieux notés' },
  sortPriceLow: { en: 'Price: low to high', ar: 'السعر: من الأقل', fr: 'Prix croissant' },
  sortPriceHigh: { en: 'Price: high to low', ar: 'السعر: من الأعلى', fr: 'Prix décroissant' },
  sortExperience: { en: 'Most experienced', ar: 'الأكثر خبرة', fr: 'Plus expérimentés' },
  results: { en: 'teachers', ar: 'أستاذ', fr: 'enseignants' },
  resultOne: { en: 'teacher', ar: 'أستاذ', fr: 'enseignant' },
  filteredBy: { en: 'Filtered by', ar: 'مصفّى حسب', fr: 'Filtré par' },
  clear: { en: 'Clear filters', ar: 'مسح الفلاتر', fr: 'Effacer les filtres' },
  emptyTitle: { en: 'No teacher matches yet', ar: 'لا يوجد أستاذ مطابق بعد', fr: 'Aucun enseignant pour le moment' },
  emptyBody: {
    en: 'Try a different subject or clear the filters. New teachers are added every week.',
    ar: 'جرّب مادة أخرى أو امسح الفلاتر. يُضاف أساتذة جدد كل أسبوع.',
    fr: 'Essayez une autre matière ou effacez les filtres. De nouveaux enseignants arrivent chaque semaine.',
  },
  errorTitle: { en: 'The catalogue could not load', ar: 'تعذّر تحميل الدليل', fr: 'Le catalogue n’a pas pu charger' },
  errorBody: {
    en: 'This is usually a connection problem. Try again in a moment.',
    ar: 'غالباً مشكلة اتصال. حاول مرة أخرى بعد قليل.',
    fr: 'Il s’agit généralement d’un problème de connexion. Réessayez dans un instant.',
  },
  retry: { en: 'Try again', ar: 'إعادة المحاولة', fr: 'Réessayer' },
  showAll: { en: 'Show all teachers', ar: 'عرض كل الأساتذة', fr: 'Voir tous les enseignants' },
  verifiedOnly: { en: 'Verified only', ar: 'المعتمدون فقط', fr: 'Vérifiés uniquement' },
};

type Sort = 'recommended' | 'rating' | 'price-low' | 'price-high' | 'experience';

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

function normalize(value: string) {
  return normalizeSearch(value);
}

function searchableSubjects(tutor: PublicTutor): string[] {
  return [...tutor.subjects, tutor.category].flatMap((value) => (value ? subjectSearchTerms(value) : []));
}

function categoryNames(categoryId: string): string[] {
  const category = categories.find((item) => item.id === categoryId);
  if (!category) return [categoryId];
  return [category.name, category.nameAr].map(normalize);
}

function matchesCategory(tutor: PublicTutor, categoryId: string) {
  const needles = categoryNames(categoryId);
  const haystack = [tutor.category, ...tutor.subjects].map(normalize);
  return needles.some((needle) => haystack.some((value) => value.includes(needle) || needle.includes(value)));
}

export default function TutorsPage({ lang, query }: { lang: Lang; query: URLSearchParams }) {
  const initialCategory = query.get('category') ?? '';
  const initialQuery = query.get('q') ?? '';
  const initialSort = (query.get('sort') as Sort) || 'recommended';

  const [tutors, setTutors] = useState<PublicTutor[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sort, setSort] = useState<Sort>(initialSort);
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  useEffect(() => {
    applySeo({
      lang,
      path: '/tutors',
      title: T(lang, 'title'),
      description: T(lang, 'lead'),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: T(lang, 'title'),
        description: T(lang, 'lead'),
      },
    });
  }, [lang]);

  useEffect(() => {
    let alive = true;
    setError(false);
    fetchApprovedTutors()
      .then((rows) => {
        if (alive) setTutors(rows);
      })
      .catch(() => {
        if (alive) {
          setError(true);
          setTutors([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  // Keep the URL shareable without triggering a re-render loop.
  useEffect(() => {
    const url = new URL(window.location.href);
    const setOrDelete = (key: string, value: string) => {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    };
    setOrDelete('q', search.trim());
    setOrDelete('category', category);
    setOrDelete('sort', sort === 'recommended' ? '' : sort);
    window.history.replaceState(window.history.state, '', url);
  }, [search, category, sort]);

  const specialties = useMemo(() => {
    if (!tutors) return [];
    const seen = new Map<string, { key: string; label: string; count: number }>();
    tutors.forEach((tutor) => {
      const values = tutor.subjects.length > 0 ? tutor.subjects : tutor.category ? [tutor.category] : [];
      values.forEach((value) => {
        const key = normalize(value);
        if (!key) return;
        const existing = seen.get(key);
        if (existing) existing.count += 1;
        else
          seen.set(key, {
            key,
            label: localizeSubject(lang, value),
            count: 1,
          });
      });
    });
    return [...seen.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 12);
  }, [tutors, lang]);

  const filtered = useMemo(() => {
    if (!tutors) return [];
    const needle = normalize(search);
    let rows = tutors.filter((tutor) => {
      if (verifiedOnly && !tutor.isVerified) return false;
      if (category && category !== 'all') {
        if (category.startsWith('specialty:')) {
          const wanted = category.slice('specialty:'.length);
          const values = [tutor.category, ...tutor.subjects].map(normalize);
          if (!values.includes(wanted)) return false;
        } else if (!matchesCategory(tutor, category)) {
          return false;
        }
      }
      if (!needle) return true;
      const haystack = normalize(
        [tutor.name, tutor.nameAr, tutor.category, ...tutor.subjects, ...searchableSubjects(tutor)].join(' '),
      );
      return haystack.includes(needle);
    });

    rows = [...rows].sort((a, b) => {
      switch (sort) {
        case 'rating':
          return (b.rating ?? 0) - (a.rating ?? 0) || b.reviewCount - a.reviewCount;
        case 'price-low':
          return (a.hourlyRate || Number.MAX_SAFE_INTEGER) - (b.hourlyRate || Number.MAX_SAFE_INTEGER);
        case 'price-high':
          return b.hourlyRate - a.hourlyRate;
        case 'experience':
          return b.experienceYears - a.experienceYears;
        default:
          return (
            Number(b.isVerified) - Number(a.isVerified) ||
            (b.rating ?? 0) - (a.rating ?? 0) ||
            a.name.localeCompare(b.name)
          );
      }
    });
    return rows;
  }, [tutors, search, category, sort, verifiedOnly]);

  const activeCategoryLabel = useMemo(() => {
    if (!category || category === 'all') return '';
    if (category.startsWith('specialty:')) {
      const key = category.slice('specialty:'.length);
      return specialties.find((item) => item.key === key)?.label ?? key;
    }
    const found = categories.find((item) => item.id === category);
    return found ? (lang === 'ar' ? found.nameAr : found.name) : category;
  }, [category, lang, specialties]);

  const hasFilters = Boolean(search.trim()) || Boolean(category && category !== 'all') || verifiedOnly;
  const clearFilters = () => {
    setSearch('');
    setCategory('');
    setVerifiedOnly(false);
  };

  return (
    <Container className="pt-12 sm:pt-16">
      <div className="max-w-2xl">
        <PageHeading>{T(lang, 'title')}</PageHeading>
        <p className="mt-4 text-pretty text-[15px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'lead')}</p>
      </div>

      <div className="mt-8 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">{T(lang, 'search')}</span>
            <MagnifyingGlass
              size={18}
              className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--tm-ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={T(lang, 'search')}
              className="h-12 w-full rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-canvas)] ps-11 pe-4 text-sm font-medium text-[var(--tm-ink)] outline-none transition-colors placeholder:text-[var(--tm-ink-muted)] focus:border-[var(--tm-brand)] focus:ring-2 focus:ring-[var(--tm-brand)]/20"
            />
          </label>

          <div className="flex items-center gap-2">
            <label className="relative">
              <span className="sr-only">{T(lang, 'sort')}</span>
              <SlidersHorizontal
                size={16}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--tm-ink-muted)]"
                aria-hidden="true"
              />
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                className="h-12 appearance-none rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-canvas)] ps-9 pe-8 text-[13px] font-semibold text-[var(--tm-ink)] outline-none focus:border-[var(--tm-brand)] focus:ring-2 focus:ring-[var(--tm-brand)]/20"
              >
                <option value="recommended">{T(lang, 'sortRecommended')}</option>
                <option value="rating">{T(lang, 'sortRating')}</option>
                <option value="price-low">{T(lang, 'sortPriceLow')}</option>
                <option value="price-high">{T(lang, 'sortPriceHigh')}</option>
                <option value="experience">{T(lang, 'sortExperience')}</option>
              </select>
            </label>
          </div>
        </div>

        {specialties.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--tm-border)] pt-4">
            <button
              type="button"
              onClick={() => setCategory('')}
              aria-pressed={!category}
              className={`h-9 rounded-[var(--tm-radius-full)] px-3.5 text-[12px] font-semibold transition-colors ${
                !category
                  ? 'bg-[var(--tm-brand)] text-white'
                  : 'border border-[var(--tm-border)] bg-[var(--tm-surface)] text-[var(--tm-ink-muted)] hover:text-[var(--tm-ink)]'
              }`}
            >
              {T(lang, 'all')}
            </button>
            {specialties.map((item) => {
              const value = `specialty:${item.key}`;
              const active = category === value;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setCategory(active ? '' : value)}
                  aria-pressed={active}
                  className={`h-9 rounded-[var(--tm-radius-full)] px-3.5 text-[12px] font-semibold capitalize transition-colors ${
                    active
                      ? 'bg-[var(--tm-brand)] text-white'
                      : 'border border-[var(--tm-border)] bg-[var(--tm-surface)] text-[var(--tm-ink-muted)] hover:text-[var(--tm-ink)]'
                  }`}
                >
                  {item.label}
                  <span className="ms-1.5 opacity-60 tabular-nums">{item.count}</span>
                </button>
              );
            })}
            <label className="ms-auto inline-flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[var(--tm-ink-muted)]">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(event) => setVerifiedOnly(event.target.checked)}
                className="h-4 w-4 rounded border-[var(--tm-border)] accent-[var(--tm-brand)]"
              />
              <SealCheck size={15} weight="fill" className="text-[var(--tm-brand)]" aria-hidden="true" />
              {T(lang, 'verifiedOnly')}
            </label>
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-[var(--tm-ink-muted)]" aria-live="polite">
          {tutors === null ? '…' : `${filtered.length} ${filtered.length === 1 ? T(lang, 'resultOne') : T(lang, 'results')}`}
          {activeCategoryLabel && (
            <span className="text-[var(--tm-ink)]"> · {T(lang, 'filteredBy')}: {activeCategoryLabel}</span>
          )}
        </p>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--tm-radius-full)] px-3 text-[12px] font-semibold text-[var(--tm-ink-muted)] transition-colors hover:bg-[var(--tm-surface-subtle)] hover:text-[var(--tm-ink)]"
          >
            <X size={14} weight="bold" aria-hidden="true" />
            {T(lang, 'clear')}
          </button>
        )}
      </div>

      <div className="mt-4 pb-4">
        {tutors === null ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <TutorCardSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <StateBox
            kind="error"
            lang={lang}
            title={T(lang, 'errorTitle')}
            body={T(lang, 'errorBody')}
            action={{ label: T(lang, 'retry'), onClick: () => setAttempt((value) => value + 1) }}
          />
        ) : filtered.length === 0 ? (
          <StateBox
            kind="empty"
            lang={lang}
            title={T(lang, 'emptyTitle')}
            body={T(lang, 'emptyBody')}
            action={{ label: T(lang, 'showAll'), to: '/tutors' }}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((tutor) => (
              <TutorCard key={tutor.id} tutor={tutor} lang={lang} />
            ))}
          </div>
        )}
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-6">
        <div>
          <p className="text-[15px] font-bold text-[var(--tm-ink)]">
            {lang === 'ar' ? 'هل أنت أستاذ؟' : lang === 'fr' ? 'Vous êtes enseignant ?' : 'Are you a teacher?'}
          </p>
          <p className="mt-1 text-[13px] text-[var(--tm-ink-muted)]">
            {lang === 'ar'
              ? 'أنشئ ملفك، وثّق شهاداتك، وابدأ استقبال الحجوزات.'
              : lang === 'fr'
                ? 'Créez votre profil, faites vérifier vos diplômes et recevez des réservations.'
                : 'Create your profile, get your certificates verified, and start receiving bookings.'}
          </p>
        </div>
        <a
          href={href(lang, '/signup')}
          className="inline-flex h-11 items-center gap-2 rounded-[var(--tm-radius-full)] bg-[var(--tm-brand)] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--tm-brand-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
        >
          {lang === 'ar' ? 'انضم كأستاذ' : lang === 'fr' ? 'Devenir enseignant' : 'Become a tutor'}
          <ArrowRight size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        </a>
      </div>
    </Container>
  );
}
