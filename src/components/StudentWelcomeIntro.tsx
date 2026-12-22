import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  Books as PhBooks,
  Compass as PhCompass,
  Cpu as PhCpu,
  GraduationCap as PhGraduationCap,
  PaintBrushBroad as PhPaintBrush,
  SealCheck as PhSealCheck,
  Sparkle as PhSparkle,
  Translate as PhTranslate,
  Users as PhUsers,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { categories as catalogCategories, type Tutor } from '../lib/db';
import { supabase } from '../lib/supabase';

export interface StudentWelcomeIntroProps {
  tutors: Tutor[];
  language: 'en' | 'ar' | 'fr';
  onChangeLanguage?: (lang: 'en' | 'ar' | 'fr') => void;
  isDark?: boolean;
  onContinue: () => void;
  onSelectTutor?: (tutor: Tutor) => void;
}

interface IntroCategoryItem {
  id: string;
  labelEn: string;
  labelAr: string;
  labelFr: string;
  iconSrc: string;
  Icon: React.ComponentType<any>;
  accent: string;
}

const INTRO_CATEGORIES: IntroCategoryItem[] = [
  {
    id: 'school',
    labelEn: 'School',
    labelAr: 'التعليم المدرسي',
    labelFr: 'Scolaire',
    iconSrc: '/images/icons/school.webp',
    Icon: PhGraduationCap,
    accent: '#2563EB',
  },
  {
    id: 'languages',
    labelEn: 'Languages',
    labelAr: 'اللغات',
    labelFr: 'Langues',
    iconSrc: '/images/icons/languages.webp',
    Icon: PhTranslate,
    accent: '#0EA5E9',
  },
  {
    id: 'technology',
    labelEn: 'Tech & Finance',
    labelAr: 'التكنولوجيا',
    labelFr: 'Tech & Finance',
    iconSrc: '/images/icons/technology.webp',
    Icon: PhCpu,
    accent: '#4F46E5',
  },
  {
    id: 'university',
    labelEn: 'University',
    labelAr: 'الجامعة',
    labelFr: 'Université',
    iconSrc: '/images/icons/university.webp',
    Icon: PhBooks,
    accent: '#1D4ED8',
  },
  {
    id: 'digital',
    labelEn: 'Digital Skills',
    labelAr: 'المهارات الرقمية',
    labelFr: 'Digital',
    iconSrc: '/images/icons/digital.webp',
    Icon: PhPaintBrush,
    accent: '#7C3AED',
  },
  {
    id: 'personal',
    labelEn: 'Personal Growth',
    labelAr: 'التطوير الشخصي',
    labelFr: 'Développement',
    iconSrc: '/images/icons/personal.webp',
    Icon: PhCompass,
    accent: '#059669',
  },
];

function parseSubjectsSafe(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
    } catch {
      return raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function mapDbRowToTutor(row: any): Tutor {
  const name = row.name || 'Tutor';
  return {
    id: row.id,
    user_id: row.user_id,
    name,
    nameAr: row.name_ar || name,
    bio: row.bio || '',
    bioAr: row.bio_ar || '',
    subjects: parseSubjectsSafe(row.subjects),
    hourlyRate: Number(row.hourly_rate || 0),
    rating: row.rating != null ? Number(row.rating) : null,
    reviewCount: Number(row.review_count || 0),
    studentsCount: Number(row.students_count || 0),
    experienceYears: Number(row.experience_years || 0),
    languages: parseSubjectsSafe(row.languages),
    avatarUrl:
      row.avatar_url ||
      `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=2563EB&color=fff&size=150`,
    isOnline: Boolean(row.is_live && row.active_session_url),
    isLive: Boolean(row.is_live && row.active_session_url),
    activeSessionUrl: row.active_session_url || null,
    activeSessionSubject: row.active_session_subject || null,
    isVerified: Boolean(row.is_verified),
    category: row.category || '',
    levelId: '',
    schedule: [],
  };
}

/** Apple WWDC Fluid Interfaces exponential momentum projection */
function projectVelocity(initialVelocityPxPerSec: number, decelerationRate = 0.992): number {
  return ((initialVelocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Wrap signed index difference into [-len/2, len/2] */
function wrapDiff(value: number, length: number): number {
  let d = ((value % length) + length) % length;
  if (d > length / 2) d -= length;
  return d;
}

const TUTOR_CARD_PITCH = 80; // 70px card height + 10px gap

export default function StudentWelcomeIntro({
  tutors: incomingTutors,
  language,
  onChangeLanguage,
  isDark = false,
  onContinue,
  onSelectTutor,
}: StudentWelcomeIntroProps) {
  const t = makeT(language);
  const isRtl = language === 'ar';

  // Phase 1 = 'tutors' (vertical live tutor cards stack), Phase 2 = 'categories' (radial mask -> 3D curved arc)
  const [stage, setStage] = useState<'tutors' | 'categories'>('tutors');
  const [isEntered, setIsEntered] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  // Track responsive stage width & height so 320px phones, tablets, and desktop all look crisp
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [stageDims, setStageDims] = useState({ width: 380, height: 272 });

  // Track any category icon that fails to load so it falls back to a crisp Phosphor icon cleanly
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});

  // Live tutors state (merged from StudentApp prop + live Supabase fetch + Realtime postgres_changes)
  const [liveTutors, setLiveTutors] = useState<Tutor[]>(incomingTutors);
  const [newlyJoinedName, setNewlyJoinedName] = useState<string | null>(null);
  const [activeTutorDetail, setActiveTutorDetail] = useState<Tutor | null>(null);

  // 60fps spring-driven continuous carousel index (for 3D curved arc)
  const [carouselPos, setCarouselPos] = useState(0);
  const carouselRef = useRef({
    pos: 0,
    vel: 0,
    target: 0,
    dragging: false,
    startX: 0,
    startPos: 0,
    lastX: 0,
    lastTime: 0,
    velPx: 0,
    moved: false,
  });

  // 60fps continuous vertical scroll offset for real tutor cards stack
  const [tutorScrollY, setTutorScrollY] = useState(0);
  const tutorScrollRef = useRef({
    y: 0,
    vel: 0,
    dragging: false,
    startY: 0,
    startScrollY: 0,
    lastY: 0,
    lastTime: 0,
    moved: false,
  });

  const userInteractingUntilRef = useRef<number>(0);
  const pauseAutoFor = useCallback((ms: number) => {
    userInteractingUntilRef.current = performance.now() + ms;
  }, []);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // Preload all 6 category 3D icons on mount so the radial reveal has zero image pop-in
  useEffect(() => {
    INTRO_CATEGORIES.forEach((cat) => {
      const img = new Image();
      img.onerror = () => {
        setFailedIcons((prev) => (prev[cat.id] ? prev : { ...prev, [cat.id]: true }));
      };
      img.src = cat.iconSrc;
    });
  }, []);

  // Observe stage container size across phone rotation / viewport resizes
  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageDims({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Responsive carousel spacing so 320px small phones never clip side items
  const carouselSpacing = Math.max(92, Math.min(136, Math.round(stageDims.width * 0.33)));

  // Sync incoming tutors prop whenever StudentApp updates it
  useEffect(() => {
    if (incomingTutors.length > 0) {
      setLiveTutors(incomingTutors);
    }
  }, [incomingTutors]);

  // Fetch approved tutors from Supabase + subscribe to Realtime INSERT/UPDATE so new tutors appear live
  useEffect(() => {
    let active = true;
    const fields =
      'id, user_id, name, name_ar, bio, bio_ar, subjects, hourly_rate, rating, review_count, students_count, experience_years, languages, avatar_url, is_live, active_session_url, active_session_subject, is_verified, status, category';

    const fetchLatestTutors = async () => {
      let rows: any[] | null = null;
      const { data: pubData, error: pubErr } = await supabase
        .from('approved_tutors_public')
        .select(fields)
        .limit(20);
      if (!pubErr && pubData && pubData.length > 0) {
        rows = pubData;
      } else {
        const { data: rawData } = await supabase
          .from('tutors')
          .select(fields)
          .eq('status', 'approved')
          .limit(20);
        if (rawData) rows = rawData;
      }
      if (!active || !rows) return;
      const mapped = rows.map(mapDbRowToTutor);
      setLiveTutors((prev) => (mapped.length === 0 ? prev : mapped));
    };

    if (incomingTutors.length === 0) {
      void fetchLatestTutors();
    }

    const channel = supabase
      .channel(`student-intro-tutors-live-${Math.random().toString(36).slice(2, 7)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tutors' },
        (payload: any) => {
          if (!active) return;
          const row = payload?.new;
          if (!row?.id) return;
          const isApproved = row.status === 'approved' || row.status === undefined;
          if (!isApproved) {
            setLiveTutors((prev) => prev.filter((item) => item.id !== row.id));
            return;
          }
          const mapped = mapDbRowToTutor(row);
          setLiveTutors((prev) => {
            const exists = prev.some((item) => item.id === mapped.id);
            if (exists) {
              return prev.map((item) => (item.id === mapped.id ? mapped : item));
            }
            setNewlyJoinedName(language === 'ar' ? mapped.nameAr || mapped.name : mapped.name);
            window.setTimeout(() => {
              if (active) setNewlyJoinedName(null);
            }, 3400);
            return [mapped, ...prev];
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [incomingTutors.length, language]);

  const orderedTutors = useMemo(() => {
    return [...liveTutors].sort((a, b) => {
      const aScore =
        (a.isOnline ? 8 : 0) +
        (a.isVerified ? 4 : 0) +
        (a.avatarUrl && !a.avatarUrl.includes('ui-avatars') ? 2 : 0) +
        (a.rating || 0) * 0.1;
      const bScore =
        (b.isOnline ? 8 : 0) +
        (b.isVerified ? 4 : 0) +
        (b.avatarUrl && !b.avatarUrl.includes('ui-avatars') ? 2 : 0) +
        (b.rating || 0) * 0.1;
      return bScore - aScore;
    });
  }, [liveTutors]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setIsEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Unified 60fps physics loop (3D curved carousel spring + continuous tutor stack scroll)
  useEffect(() => {
    if (prefersReducedMotion || isExiting) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const c = carouselRef.current;
      if (!c.dragging) {
        const force = (c.target - c.pos) * 190;
        const damping = -c.vel * 22;
        c.vel += (force + damping) * dt;
        c.pos += c.vel * dt;
        if (Math.abs(c.target - c.pos) < 0.0008 && Math.abs(c.vel) < 0.0008) {
          c.pos = c.target;
          c.vel = 0;
        }
        setCarouselPos(c.pos);
      }

      const ts = tutorScrollRef.current;
      const totalHeight = Math.max(1, orderedTutors.length) * TUTOR_CARD_PITCH;
      if (!ts.dragging && stage === 'tutors' && orderedTutors.length > 1) {
        if (Math.abs(ts.vel) > 4) {
          ts.y += ts.vel * dt;
          ts.vel *= Math.pow(0.08, dt);
        } else if (now > userInteractingUntilRef.current && !activeTutorDetail) {
          ts.y += 26 * dt;
        }
        ts.y = ((ts.y % totalHeight) + totalHeight) % totalHeight;
        setTutorScrollY(ts.y);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [prefersReducedMotion, isExiting, stage, orderedTutors.length, activeTutorDetail]);

  // Auto-choreography timer (yields immediately when user interacts)
  useEffect(() => {
    if (prefersReducedMotion || isExiting || activeTutorDetail) return;

    let subStep = 0;
    const intervalMs = stage === 'tutors' ? 4200 : 1550;
    const timer = window.setInterval(() => {
      if (performance.now() < userInteractingUntilRef.current) return;
      if (stage === 'tutors') {
        setStage('categories');
        carouselRef.current.target = Math.round(carouselRef.current.target) + 1;
      } else {
        subStep += 1;
        if (subStep >= 4 && orderedTutors.length > 0) {
          setStage('tutors');
        } else {
          carouselRef.current.target = Math.round(carouselRef.current.target) + 1;
        }
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [stage, orderedTutors.length, prefersReducedMotion, isExiting, activeTutorDetail]);

  const focusCategoryIndex = useCallback(
    (targetIdx: number) => {
      pauseAutoFor(6500);
      setActiveTutorDetail(null);
      setStage('categories');
      const len = INTRO_CATEGORIES.length;
      const current = carouselRef.current.pos;
      const diff = wrapDiff(targetIdx - current, len);
      carouselRef.current.target = current + diff;
    },
    [pauseAutoFor]
  );

  // Pointer gesture handlers for 3D curved category carousel
  const onCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stage !== 'categories') return;
    pauseAutoFor(6500);
    e.currentTarget.setPointerCapture(e.pointerId);
    const c = carouselRef.current;
    c.dragging = true;
    c.moved = false;
    c.startX = e.clientX;
    c.startPos = c.pos;
    c.lastX = e.clientX;
    c.lastTime = performance.now();
    c.velPx = 0;
    c.vel = 0;
  };

  const onCarouselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const c = carouselRef.current;
    if (!c.dragging) return;
    const now = performance.now();
    const dxTotal = e.clientX - c.startX;
    if (Math.abs(dxTotal) > 6) c.moved = true;
    const dt = Math.max(1, now - c.lastTime);
    const instantVelPx = ((e.clientX - c.lastX) / dt) * 1000;
    c.velPx = c.velPx * 0.5 + instantVelPx * 0.5;
    c.lastX = e.clientX;
    c.lastTime = now;

    const dirSign = isRtl ? 1 : -1;
    c.pos = c.startPos + (dxTotal / carouselSpacing) * dirSign;
    c.target = c.pos;
    setCarouselPos(c.pos);
  };

  const onCarouselPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const c = carouselRef.current;
    if (!c.dragging) return;
    c.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    const dirSign = isRtl ? 1 : -1;
    const projectedPx = projectVelocity(c.velPx, 0.99);
    const projectedIdx = c.pos + (projectedPx / carouselSpacing) * dirSign;
    c.target = Math.round(projectedIdx);
    c.vel = (c.velPx / carouselSpacing) * dirSign;
  };

  // Pointer gesture handlers for vertical live tutor cards stack
  const onTutorStackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stage !== 'tutors') return;
    pauseAutoFor(6000);
    const ts = tutorScrollRef.current;
    ts.dragging = true;
    ts.moved = false;
    ts.startY = e.clientY;
    ts.startScrollY = ts.y;
    ts.lastY = e.clientY;
    ts.lastTime = performance.now();
    ts.vel = 0;
  };

  const onTutorStackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ts = tutorScrollRef.current;
    if (!ts.dragging || orderedTutors.length <= 1) return;
    const now = performance.now();
    const dyTotal = e.clientY - ts.startY;
    if (Math.abs(dyTotal) > 6) ts.moved = true;
    const dt = Math.max(1, now - ts.lastTime);
    const instantVel = -((e.clientY - ts.lastY) / dt) * 1000;
    ts.vel = ts.vel * 0.5 + instantVel * 0.5;
    ts.lastY = e.clientY;
    ts.lastTime = now;

    const totalHeight = orderedTutors.length * TUTOR_CARD_PITCH;
    ts.y = (((ts.startScrollY - dyTotal) % totalHeight) + totalHeight) % totalHeight;
    setTutorScrollY(ts.y);
  };

  const onTutorStackPointerUp = () => {
    const ts = tutorScrollRef.current;
    if (!ts.dragging) return;
    ts.dragging = false;
  };

  const handleContinueClick = () => {
    if (isExiting) return;
    setIsExiting(true);
    window.setTimeout(() => {
      onContinue();
    }, prefersReducedMotion ? 80 : 380);
  };

  const handleTutorAction = (tutor: Tutor, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tutorScrollRef.current.moved) return;
    pauseAutoFor(8000);
    if (onSelectTutor) {
      setIsExiting(true);
      window.setTimeout(() => {
        onSelectTutor(tutor);
      }, prefersReducedMotion ? 80 : 320);
    } else {
      setActiveTutorDetail((prev) => (prev?.id === tutor.id ? null : tutor));
    }
  };

  const catLen = INTRO_CATEGORIES.length;
  const activeCatIndex = ((Math.round(carouselPos) % catLen) + catLen) % catLen;
  const activeCategory = INTRO_CATEGORIES[activeCatIndex];
  const totalCategoriesCount = catalogCategories.length || INTRO_CATEGORIES.length;

  const getCategoryLabel = (item: IntroCategoryItem) =>
    language === 'ar' ? item.labelAr : language === 'fr' ? item.labelFr : item.labelEn;

  const stageHeight = stageDims.height;
  const totalTrackHeight = Math.max(1, orderedTutors.length) * TUTOR_CARD_PITCH;

  const renderedTutorCards = useMemo(() => {
    if (orderedTutors.length === 0) return [];
    if (orderedTutors.length <= 3) {
      const startTop = Math.max(12, (stageHeight - orderedTutors.length * TUTOR_CARD_PITCH + 10) / 2);
      return orderedTutors.map((tutor, idx) => ({
        tutor,
        y: startTop + idx * TUTOR_CARD_PITCH,
        normDistFromCenter: Math.abs(idx - (orderedTutors.length - 1) / 2) * 0.45,
      }));
    }

    const centerY = stageHeight / 2 - 35;
    return orderedTutors.map((tutor, idx) => {
      let y = idx * TUTOR_CARD_PITCH - tutorScrollY;
      y = ((y % totalTrackHeight) + totalTrackHeight) % totalTrackHeight;
      if (y > totalTrackHeight - TUTOR_CARD_PITCH * 1.2) {
        y -= totalTrackHeight;
      }
      const normDist = Math.min(1.4, Math.abs(y - centerY) / Math.max(96, stageHeight * 0.45));
      return { tutor, y, normDistFromCenter: normDist };
    });
  }, [orderedTutors, tutorScrollY, totalTrackHeight, stageHeight]);

  const outerRingSize = Math.min(310, Math.round(stageDims.width * 0.82));
  const innerRingSize = Math.min(204, Math.round(stageDims.width * 0.54));

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 tm-canvas tm-ink font-sans overflow-y-auto overflow-x-hidden select-none transition-all duration-[380ms]"
      style={{
        opacity: isExiting ? 0 : isEntered ? 1 : 0,
        transform: isExiting
          ? 'translateY(-22px) scale(0.965)'
          : isEntered
            ? 'translateY(0) scale(1)'
            : 'translateY(12px) scale(0.985)',
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Subtle architectural ambient glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 w-[min(540px,130vw)] h-[min(540px,130vw)] rounded-full blur-3xl transition-colors duration-700"
          style={{
            background: isDark
              ? `radial-gradient(circle, ${activeCategory.accent}24 0%, transparent 68%)`
              : `radial-gradient(circle, ${activeCategory.accent}18 0%, transparent 68%)`,
          }}
        />
      </div>

      {/* Main responsive column (320px phones -> tablets -> desktop web) */}
      <div className="relative z-10 min-h-[100dvh] w-full max-w-[440px] sm:max-w-[480px] mx-auto px-4 min-[380px]:px-6 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1.15rem,env(safe-area-inset-bottom,0px))] flex flex-col justify-between gap-4">
        {/* Top Header — Clean Official Teach Me Logo ONLY + App-Styled Language Switcher */}
        <header className="flex items-center justify-between pt-1.5">
          <img
            src={isDark ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
            alt="Teach Me"
            className="h-6 min-[380px]:h-7 w-auto block"
          />

          {onChangeLanguage && (
            <div
              className="flex items-center rounded-full p-0.5 tm-soft-pill border text-[11px] font-bold"
              role="group"
              aria-label={t('Language', 'اللغة', 'Langue')}
            >
              {(['ar', 'en', 'fr'] as const).map((lang) => {
                const active = language === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => onChangeLanguage(lang)}
                    className={`px-2.5 py-1 rounded-full uppercase transition-all duration-150 cursor-pointer active:scale-95 ${
                      active
                        ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)]'
                        : 'tm-ink-muted hover:tm-ink'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Center Interactive Feature Stage Card */}
        <div className="my-auto flex flex-col items-center gap-3">
          {newlyJoinedName && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[11.5px] font-bold border border-emerald-500/25 animate-fade-in">
              <PhSparkle size={13} weight="fill" />
              <span>
                {t(
                  `${newlyJoinedName} just joined Teach Me`,
                  `انضم الأستاذ ${newlyJoinedName} الآن`,
                  `${newlyJoinedName} vient de rejoindre`
                )}
              </span>
            </div>
          )}

          <div
            ref={stageBoxRef}
            className={`relative w-full h-[244px] min-[390px]:h-[268px] sm:h-[288px] rounded-[26px] sm:rounded-[28px] overflow-hidden border transition-colors duration-500 ${
              isDark
                ? 'bg-gradient-to-b from-[#111C38] to-[#0D162C] border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
                : 'bg-gradient-to-b from-[#EAF1FF] via-[#F3F7FF] to-[#E6EEFF] border-white/90 shadow-[0_16px_42px_rgba(15,23,42,0.08)]'
            }`}
          >
            {/* LAYER 1: Interactive Vertical Live Registered Tutors Stack */}
            <div
              onPointerDown={onTutorStackPointerDown}
              onPointerMove={onTutorStackPointerMove}
              onPointerUp={onTutorStackPointerUp}
              onPointerCancel={onTutorStackPointerUp}
              style={{ touchAction: 'none' }}
              className={`absolute inset-0 select-none ${
                stage === 'tutors' ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
              }`}
            >
              {/* Soft top & bottom gradient masks */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-9 z-20"
                style={{
                  background: isDark
                    ? 'linear-gradient(to bottom, #111C38 15%, transparent 100%)'
                    : 'linear-gradient(to bottom, #EAF1FF 15%, transparent 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-9 z-20"
                style={{
                  background: isDark
                    ? 'linear-gradient(to top, #0D162C 15%, transparent 100%)'
                    : 'linear-gradient(to top, #E6EEFF 15%, transparent 100%)',
                }}
              />

              {renderedTutorCards.length === 0 ? (
                <div className="h-full px-3.5 flex items-center justify-center">
                  <div className="w-full space-y-2.5">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className={`h-[68px] rounded-[20px] animate-pulse ${
                          isDark ? 'bg-white/[0.06]' : 'bg-white/80'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                renderedTutorCards.map(({ tutor, y, normDistFromCenter }) => {
                  if (y < -90 || y > stageHeight + 24) return null;
                  const displayName = language === 'ar' ? tutor.nameAr || tutor.name : tutor.name;
                  const bioText =
                    (language === 'ar' ? tutor.bioAr || tutor.bio : tutor.bio || tutor.bioAr) ||
                    (tutor.subjects.length > 0
                      ? tutor.subjects.slice(0, 2).join(' • ')
                      : t('Verified Teach Me Tutor', 'أستاذ معتمد على علمني', 'Professeur vérifié'));

                  const scale = Math.max(0.92, 1.015 - normDistFromCenter * 0.08);
                  const opacity = Math.max(0.35, 1 - normDistFromCenter * 0.45);
                  const isSelected = activeTutorDetail?.id === tutor.id;

                  return (
                    <div
                      key={tutor.id}
                      onClick={(e) => handleTutorAction(tutor, e)}
                      className={`absolute inset-x-3 min-[380px]:inset-x-4 h-[70px] flex items-center gap-2.5 min-[380px]:gap-3 rounded-[20px] px-3 min-[380px]:px-3.5 border cursor-pointer tm-soft-card ${
                        isSelected ? 'ring-2 ring-[#2563EB] border-[#2563EB]/40' : ''
                      }`}
                      style={{
                        transform: `translate3d(0, ${y}px, 0) scale(${scale})`,
                        opacity,
                        willChange: 'transform, opacity',
                      }}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={tutor.avatarUrl}
                          alt={displayName}
                          draggable={false}
                          className="w-11 h-11 min-[380px]:w-12 min-[380px]:h-12 rounded-full object-cover ring-2 ring-[#2563EB]/20 bg-slate-200"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                              displayName || 'T'
                            )}&background=2563EB&color=fff&size=120`;
                          }}
                        />
                        <span
                          className={`absolute bottom-0 end-0 w-3 h-3 rounded-full ring-2 ${
                            isDark ? 'ring-[#0F172A]' : 'ring-white'
                          } ${tutor.isOnline ? 'bg-emerald-500' : 'bg-[#2563EB]'}`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="tm-ink text-[12.5px] min-[380px]:text-[13px] font-extrabold truncate">
                            {displayName}
                          </span>
                          {tutor.isVerified && (
                            <PhSealCheck size={14} weight="fill" className="text-[#2563EB] shrink-0" />
                          )}
                        </div>
                        <p className="tm-ink-muted text-[10.5px] min-[380px]:text-[11px] leading-snug line-clamp-2 mt-0.5">
                          {bioText}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleTutorAction(tutor, e)}
                        className="shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold tm-surface-subtle tm-brand-text border tm-border transition-transform duration-150 active:scale-95 cursor-pointer"
                      >
                        {t('Book', 'حجز', 'Réserver')}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* LAYER 2: Radial Expansion Mask -> Horizontal Dynamic 3D Curved-Axis Carousel */}
            <div
              onPointerDown={onCarouselPointerDown}
              onPointerMove={onCarouselPointerMove}
              onPointerUp={onCarouselPointerUp}
              onPointerCancel={onCarouselPointerUp}
              style={{
                touchAction: 'none',
                clipPath: stage === 'categories' ? 'circle(145% at 50% 50%)' : 'circle(0% at 50% 50%)',
                transition: prefersReducedMotion
                  ? 'opacity 220ms ease'
                  : 'clip-path 680ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className={`absolute inset-0 z-30 flex items-center justify-center ${
                stage === 'categories'
                  ? 'cursor-grab active:cursor-grabbing pointer-events-auto'
                  : 'pointer-events-none'
              } ${
                isDark
                  ? 'bg-gradient-to-b from-[#111C38] to-[#0D162C]'
                  : 'bg-gradient-to-b from-[#EFF5FF] via-[#F7FAFF] to-[#E8F0FF]'
              }`}
            >
              {/* Concentric Luminous Rings (responsive to container width) */}
              <div
                aria-hidden="true"
                className={`absolute rounded-full border transition-transform duration-700 ${
                  isDark ? 'border-white/[0.07] bg-white/[0.015]' : 'border-[#2563EB]/[0.09] bg-white/35'
                }`}
                style={{
                  width: outerRingSize,
                  height: outerRingSize,
                  transform: `scale(${stage === 'categories' ? 1 : 0.6})`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
              <div
                aria-hidden="true"
                className={`absolute rounded-full border transition-transform duration-700 ${
                  isDark
                    ? 'border-[#60A5FA]/25 bg-[#1B2A52]/65 shadow-[0_0_44px_rgba(37,99,235,0.22)]'
                    : 'border-white bg-white/85 shadow-[0_14px_38px_rgba(37,99,235,0.12)]'
                }`}
                style={{
                  width: innerRingSize,
                  height: innerRingSize,
                  transform: `scale(${stage === 'categories' ? 1 : 0.45})`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              />
              <div
                aria-hidden="true"
                className="absolute w-[116px] h-[116px] rounded-full blur-2xl opacity-35 transition-colors duration-500"
                style={{ backgroundColor: activeCategory.accent }}
              />

              {/* Curved 3D Axis Carousel Items */}
              <div
                className="relative w-full h-full flex items-center justify-center"
                style={{ perspective: '900px', transformStyle: 'preserve-3d' }}
              >
                {INTRO_CATEGORIES.map((item, idx) => {
                  const diff = wrapDiff(idx - carouselPos, catLen);
                  if (Math.abs(diff) > 2.2) return null;

                  const dirSign = isRtl ? -1 : 1;
                  const x = diff * carouselSpacing * dirSign;
                  const arcY = diff * diff * 18;
                  const z = -Math.abs(diff) * 90;
                  const rotY = -diff * 22 * dirSign;
                  const scale = Math.max(0.62, 1.05 - Math.abs(diff) * 0.32);
                  const opacity = Math.max(0, 1 - Math.abs(diff) * 0.48);
                  const isCenter = Math.abs(diff) < 0.35;
                  const IconFallback = item.Icon;
                  const iconFailed = Boolean(failedIcons[item.id]);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (!carouselRef.current.moved) {
                          focusCategoryIndex(idx);
                        }
                      }}
                      className="absolute flex flex-col items-center justify-center focus:outline-none cursor-pointer"
                      style={{
                        transform: `translate3d(${x}px, ${arcY}px, ${z}px) rotateY(${rotY}deg) scale(${scale})`,
                        opacity,
                        zIndex: Math.round(20 - Math.abs(diff) * 6),
                        willChange: 'transform, opacity',
                      }}
                    >
                      <div
                        className={`w-[72px] h-[72px] min-[390px]:w-[80px] min-[390px]:h-[80px] rounded-[22px] flex items-center justify-center transition-shadow duration-300 ${
                          isCenter
                            ? 'tm-soft-card border'
                            : 'bg-transparent'
                        }`}
                      >
                        {iconFailed ? (
                          <div className="w-13 h-13 rounded-2xl tm-icon-well flex items-center justify-center">
                            <IconFallback size={30} weight="duotone" style={{ color: item.accent }} />
                          </div>
                        ) : (
                          <img
                            src={item.iconSrc}
                            alt={getCategoryLabel(item)}
                            draggable={false}
                            onError={() =>
                              setFailedIcons((prev) =>
                                prev[item.id] ? prev : { ...prev, [item.id]: true }
                              )
                            }
                            className="w-12 h-12 min-[390px]:w-14 min-[390px]:h-14 object-contain drop-shadow-[0_8px_14px_rgba(15,23,42,0.18)]"
                          />
                        )}
                      </div>
                      <span
                        className={`mt-2 text-[12px] min-[390px]:text-[13px] font-extrabold tracking-tight whitespace-nowrap transition-colors duration-200 ${
                          isCenter ? 'tm-ink' : 'tm-ink-muted'
                        }`}
                      >
                        {getCategoryLabel(item)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Interactive Mode Switcher Pill (Matches internal tm-soft-pill style) */}
          <div className="inline-flex items-center gap-1 p-1 rounded-full tm-soft-pill border">
            <button
              type="button"
              onClick={() => {
                pauseAutoFor(7000);
                setStage('tutors');
              }}
              className={`px-3.5 py-1 rounded-full text-[11.5px] font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
                stage === 'tutors'
                  ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)]'
                  : 'tm-ink-muted hover:tm-ink'
              }`}
            >
              {t('Tutors', 'الأساتذة', 'Professeurs')}
            </button>
            <button
              type="button"
              onClick={() => {
                pauseAutoFor(7000);
                setActiveTutorDetail(null);
                setStage('categories');
              }}
              className={`px-3.5 py-1 rounded-full text-[11.5px] font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
                stage === 'categories'
                  ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)]'
                  : 'tm-ink-muted hover:tm-ink'
              }`}
            >
              {t('Subjects', 'التخصصات', 'Matières')}
            </button>
          </div>
        </div>

        {/* Bottom Copy (App Alexandria Typography + Interactive Inline Topics) + Internal-Style Primary CTA */}
        <div className="space-y-4 pb-0.5">
          <div className="space-y-1">
            <p className="tm-ink-muted text-[14.5px] min-[380px]:text-[16px] font-semibold tracking-tight">
              {t(
                'Learn directly with tutors in',
                'تعلّم مباشرةً مع أساتذتنا في',
                'Apprenez avec nos professeurs en'
              )}
            </p>
            <h1 className="tm-ink text-[clamp(1.18rem,4.6vw,1.45rem)] font-extrabold leading-[1.5] tracking-tight">
              {INTRO_CATEGORIES.slice(0, 5).map((cat, idx, arr) => {
                const IconComp = cat.Icon;
                const isHighlighted = stage === 'categories' && activeCategory.id === cat.id;
                const isLast = idx === arr.length - 1;
                const isBeforeLast = idx === arr.length - 2;
                return (
                  <React.Fragment key={cat.id}>
                    {isLast && <span className="tm-ink-muted font-semibold">{t('and ', 'و ', 'et ')}</span>}
                    <button
                      type="button"
                      onClick={() => focusCategoryIndex(idx)}
                      className={`inline-flex items-center gap-1 align-baseline transition-colors duration-200 cursor-pointer active:scale-95 rounded-md ${
                        isHighlighted ? 'tm-brand-text' : 'hover:tm-brand-text'
                      }`}
                    >
                      <IconComp
                        size={17}
                        weight="fill"
                        className={`inline-block shrink-0 transition-colors duration-200 ${
                          isHighlighted ? 'tm-brand-text' : 'tm-ink-muted'
                        }`}
                      />
                      <span>{getCategoryLabel(cat)}</span>
                    </button>
                    {!isLast && (isBeforeLast ? ' ' : t(', ', '، ', ', '))}
                  </React.Fragment>
                );
              })}
            </h1>
          </div>

          {/* Primary Pill CTA Button — Matches internal Teach Me button style (rounded-full + circular arrow icon badge) */}
          <button
            type="button"
            onClick={handleContinueClick}
            className="w-full h-13 min-[380px]:h-14 px-2.5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.97] text-white text-[15px] min-[380px]:text-[16px] font-extrabold shadow-[0_12px_28px_rgba(37,99,235,0.28)] transition-all duration-150 cursor-pointer flex items-center justify-between"
          >
            <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              {isRtl ? (
                <PhArrowLeft size={18} weight="bold" className="text-white" />
              ) : (
                <PhArrowRight size={18} weight="bold" className="text-white" />
              )}
            </span>
            <span className="flex-1 text-center">{t('Continue', 'متابعة', 'Continuer')}</span>
            <span className="w-9 h-9 shrink-0" aria-hidden="true" />
          </button>

          {/* Subtle Social Proof Footer */}
          <div className="flex items-center justify-center gap-2 text-[11.5px] min-[380px]:text-[12px] font-semibold tm-ink-muted">
            <PhUsers size={15} weight="duotone" className="tm-brand-text shrink-0" />
            <span className="text-center">
              {orderedTutors.length > 0
                ? t(
                    `${orderedTutors.length} verified tutors across ${totalCategoriesCount} specialties`,
                    `${orderedTutors.length} أستاذ معتمد عبر ${totalCategoriesCount} تخصصات جاهزون اليوم`,
                    `${orderedTutors.length} professeurs vérifiés dans ${totalCategoriesCount} domaines`
                  )
                : t(
                    `Interactive live lessons across ${totalCategoriesCount} specialties`,
                    `حصص تفاعلية مباشرة عبر ${totalCategoriesCount} تخصصات تعليمية`,
                    `Cours interactifs en direct dans ${totalCategoriesCount} domaines`
                  )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
