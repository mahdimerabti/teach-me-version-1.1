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

const TUTOR_CARD_PITCH = 82; // 72px card height + 10px gap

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
  const languageRef = useRef(language);
  languageRef.current = language;

  // Phase 1 = 'tutors' (vertical live tutor cards stack), Phase 2 = 'categories' (radial mask -> 3D curved arc)
  const [stage, setStage] = useState<'tutors' | 'categories'>('tutors');
  const [isEntered, setIsEntered] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  // Track responsive stage width & height across mobile, tablet, and widescreen desktop
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [stageDims, setStageDims] = useState({ width: 420, height: 288 });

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
    lastEmittedPos: 0,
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

  // Observe stage container size across phone rotation / desktop window resize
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

  // Responsive carousel spacing (mobile ~115px -> desktop ~185px)
  const carouselSpacing = Math.max(94, Math.min(192, Math.round(stageDims.width * 0.31)));

  // Sync incoming tutors prop whenever StudentApp updates it
  useEffect(() => {
    if (incomingTutors.length > 0) {
      setLiveTutors(incomingTutors);
    }
  }, [incomingTutors]);

  // Fetch approved tutors from Supabase + subscribe to Realtime INSERT/UPDATE (does not re-subscribe on language change)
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
            setNewlyJoinedName(languageRef.current === 'ar' ? mapped.nameAr || mapped.name : mapped.name);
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
  }, [incomingTutors.length]);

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

  // Virtualized continuous display track: repeats items smoothly when DB has fewer tutors than desktop stage height
  const minTrackSlots = Math.max(6, Math.ceil((stageDims.height + TUTOR_CARD_PITCH * 2.5) / TUTOR_CARD_PITCH));
  const displayTutorTrack = useMemo(() => {
    if (orderedTutors.length === 0) return [];
    if (orderedTutors.length === 1) {
      return [{ tutor: orderedTutors[0], trackKey: `${orderedTutors[0].id}-0` }];
    }
    const items: Array<{ tutor: Tutor; trackKey: string }> = [];
    const targetLen = Math.max(orderedTutors.length, minTrackSlots);
    for (let i = 0; i < targetLen; i++) {
      const tutor = orderedTutors[i % orderedTutors.length];
      items.push({ tutor, trackKey: `${tutor.id}-${i}` });
    }
    return items;
  }, [orderedTutors, minTrackSlots]);

  const displayTrackLen = displayTutorTrack.length;
  const totalTrackHeight = Math.max(1, displayTrackLen) * TUTOR_CARD_PITCH;

  useEffect(() => {
    const raf = requestAnimationFrame(() => setIsEntered(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // Unified 60fps physics loop (runs smoothly on desktop & mobile; never freezes on OS animation toggles)
  useEffect(() => {
    if (isExiting) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      // 1. 3D Curved Carousel spring simulation
      const c = carouselRef.current;
      if (!c.dragging) {
        const diff = c.target - c.pos;
        if (Math.abs(diff) > 0.0005 || Math.abs(c.vel) > 0.0005) {
          const force = diff * 185;
          const damping = -c.vel * 22;
          c.vel += (force + damping) * dt;
          c.pos += c.vel * dt;
          if (Math.abs(c.target - c.pos) < 0.0008 && Math.abs(c.vel) < 0.0008) {
            c.pos = c.target;
            c.vel = 0;
          }
          if (Math.abs(c.pos - c.lastEmittedPos) > 0.0004) {
            c.lastEmittedPos = c.pos;
            setCarouselPos(c.pos);
          }
        }
      }

      // 2. Vertical tutor stack continuous 60fps upward glide + flick momentum
      const ts = tutorScrollRef.current;
      if (!ts.dragging && stage === 'tutors' && displayTrackLen > 1) {
        let moved = false;
        if (Math.abs(ts.vel) > 4) {
          ts.y += ts.vel * dt;
          ts.vel *= Math.pow(0.08, dt);
          moved = true;
        } else if (now > userInteractingUntilRef.current && !activeTutorDetail) {
          ts.y += 28 * dt;
          moved = true;
        }
        if (moved) {
          ts.y = ((ts.y % totalTrackHeight) + totalTrackHeight) % totalTrackHeight;
          setTutorScrollY(ts.y);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isExiting, stage, displayTrackLen, totalTrackHeight, activeTutorDetail]);

  // Auto-choreography timer (alternates between vertical tutor stack and radial-mask 3D categories carousel)
  useEffect(() => {
    if (isExiting || activeTutorDetail) return;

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
  }, [stage, orderedTutors.length, isExiting, activeTutorDetail]);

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
    c.lastEmittedPos = c.pos;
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
    if (!ts.dragging || displayTrackLen <= 1) return;
    const now = performance.now();
    const dyTotal = e.clientY - ts.startY;
    if (Math.abs(dyTotal) > 6) ts.moved = true;
    const dt = Math.max(1, now - ts.lastTime);
    const instantVel = -((e.clientY - ts.lastY) / dt) * 1000;
    ts.vel = ts.vel * 0.5 + instantVel * 0.5;
    ts.lastY = e.clientY;
    ts.lastTime = now;

    ts.y = (((ts.startScrollY - dyTotal) % totalTrackHeight) + totalTrackHeight) % totalTrackHeight;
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
    }, 360);
  };

  const handleTutorAction = (tutor: Tutor, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tutorScrollRef.current.moved) return;
    pauseAutoFor(8000);
    if (onSelectTutor) {
      setIsExiting(true);
      window.setTimeout(() => {
        onSelectTutor(tutor);
      }, 300);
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

  const renderedTutorCards = useMemo(() => {
    if (displayTutorTrack.length === 0) return [];
    if (displayTutorTrack.length === 1) {
      return [
        {
          tutor: displayTutorTrack[0].tutor,
          trackKey: displayTutorTrack[0].trackKey,
          y: Math.max(16, (stageHeight - 72) / 2),
          normDistFromCenter: 0,
        },
      ];
    }

    const centerY = stageHeight / 2 - 36;
    return displayTutorTrack.map(({ tutor, trackKey }, idx) => {
      let y = idx * TUTOR_CARD_PITCH - tutorScrollY;
      y = ((y % totalTrackHeight) + totalTrackHeight) % totalTrackHeight;
      if (y > totalTrackHeight - TUTOR_CARD_PITCH * 1.25) {
        y -= totalTrackHeight;
      }
      const normDist = Math.min(1.4, Math.abs(y - centerY) / Math.max(110, stageHeight * 0.46));
      return { tutor, trackKey, y, normDistFromCenter: normDist };
    });
  }, [displayTutorTrack, tutorScrollY, totalTrackHeight, stageHeight]);

  // Responsive luminous rings (mobile ~204/310px -> desktop ~290/440px)
  const outerRingSize = Math.min(440, Math.round(stageDims.width * 0.78));
  const innerRingSize = Math.min(290, Math.round(stageDims.width * 0.50));

  // Static elevated card surface (zero hover-transform clash with 60fps rAF inline transforms!)
  const staticCardSurfaceClass = isDark
    ? 'bg-[#16223B] border-white/12 shadow-[0_12px_26px_-6px_rgba(0,0,0,0.45)]'
    : 'bg-white border-white/90 shadow-[0_10px_24px_-6px_rgba(15,23,42,0.08),0_2px_6px_-1px_rgba(37,99,235,0.05)]';

  const staticPillSurfaceClass = isDark
    ? 'bg-[#16223B]/90 border-white/12 shadow-[0_8px_18px_-5px_rgba(0,0,0,0.4)]'
    : 'bg-white/95 border-slate-200/80 shadow-[0_8px_18px_-5px_rgba(15,23,42,0.08)]';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 tm-canvas tm-ink font-sans overflow-y-auto overflow-x-hidden select-none transition-all duration-[360ms]"
      style={{
        opacity: isExiting ? 0 : isEntered ? 1 : 0,
        transform: isExiting
          ? 'translateY(-20px) scale(0.97)'
          : isEntered
            ? 'translateY(0) scale(1)'
            : 'translateY(10px) scale(0.985)',
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Subtle architectural ambient glow (centered on mobile, behind stage column on desktop) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute left-1/2 top-[34%] lg:top-1/2 lg:left-[72%] rtl:lg:left-[28%] -translate-x-1/2 -translate-y-1/2 w-[min(540px,130vw)] h-[min(540px,130vw)] lg:w-[760px] lg:h-[760px] rounded-full blur-3xl transition-colors duration-700"
          style={{
            background: isDark
              ? `radial-gradient(circle, ${activeCategory.accent}24 0%, transparent 68%)`
              : `radial-gradient(circle, ${activeCategory.accent}18 0%, transparent 68%)`,
          }}
        />
      </div>

      {/* Full-viewport shell: compact column on mobile (<lg), full-screen edge-to-edge web platform on desktop (lg+) */}
      <div className="relative z-10 min-h-[100dvh] w-full max-w-[440px] sm:max-w-[480px] lg:max-w-none mx-auto lg:mx-0 px-4 min-[380px]:px-6 lg:px-0 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1.15rem,env(safe-area-inset-bottom,0px))] lg:pt-0 lg:pb-0 flex flex-col justify-between gap-4 lg:gap-0">
        {/* Top Header — Clean Official Teach Me Logo ONLY + Language Switcher (full-width glass bar on desktop) */}
        <header className="flex items-center justify-between pt-1.5 lg:pt-0 lg:w-full lg:px-8 xl:px-14 lg:py-4 lg:tm-glass-bar lg:backdrop-blur-xl lg:border-b lg:tm-border lg:shrink-0">
          <img
            src={isDark ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
            alt="Teach Me"
            className="h-6 min-[380px]:h-7 lg:h-8 w-auto block"
          />

          {onChangeLanguage && (
            <div
              className={`flex items-center rounded-full p-0.5 border text-[11px] lg:text-xs font-bold ${staticPillSurfaceClass}`}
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
                    className={`px-2.5 lg:px-3.5 py-1 lg:py-1.5 rounded-full uppercase transition-colors duration-150 cursor-pointer active:scale-95 ${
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

        {/* Main Content: Stacked on Mobile (<lg), Full-Screen 12-Col Split Hero on Desktop (lg+) */}
        <main className="flex-1 w-full flex flex-col justify-between gap-4 lg:grid lg:grid-cols-12 lg:gap-10 xl:gap-16 lg:items-center lg:px-8 xl:px-14 2xl:px-20 lg:py-8 xl:py-10">
          {/* Interactive Feature Stage Column (Top on Mobile, Right/End half on Desktop) */}
          <div className="order-1 lg:order-2 lg:col-span-6 my-auto lg:my-0 flex flex-col items-center gap-3 lg:gap-4 w-full">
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
              className={`relative w-full h-[248px] min-[390px]:h-[272px] sm:h-[292px] lg:h-[460px] xl:h-[520px] rounded-[26px] sm:rounded-[28px] lg:rounded-[34px] overflow-hidden border transition-colors duration-500 ${
                isDark
                  ? 'bg-gradient-to-b from-[#111C38] to-[#0D162C] border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
                  : 'bg-gradient-to-b from-[#EAF1FF] via-[#F3F7FF] to-[#E6EEFF] border-white/90 shadow-[0_18px_48px_rgba(15,23,42,0.08)]'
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
                  className="pointer-events-none absolute inset-x-0 top-0 h-10 lg:h-16 z-20"
                  style={{
                    background: isDark
                      ? 'linear-gradient(to bottom, #111C38 18%, transparent 100%)'
                      : 'linear-gradient(to bottom, #EAF1FF 18%, transparent 100%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-10 lg:h-16 z-20"
                  style={{
                    background: isDark
                      ? 'linear-gradient(to top, #0D162C 18%, transparent 100%)'
                      : 'linear-gradient(to top, #E6EEFF 18%, transparent 100%)',
                  }}
                />

                {renderedTutorCards.length === 0 ? (
                  <div className="h-full px-4 lg:px-6 flex items-center justify-center">
                    <div className="w-full space-y-2.5">
                      {[0, 1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className={`h-[70px] rounded-[20px] animate-pulse ${
                            isDark ? 'bg-white/[0.06]' : 'bg-white/80'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  renderedTutorCards.map(({ tutor, trackKey, y, normDistFromCenter }) => {
                    if (y < -95 || y > stageHeight + 28) return null;
                    const displayName = language === 'ar' ? tutor.nameAr || tutor.name : tutor.name;
                    const bioText =
                      (language === 'ar' ? tutor.bioAr || tutor.bio : tutor.bio || tutor.bioAr) ||
                      (tutor.subjects.length > 0
                        ? tutor.subjects.slice(0, 2).join(' • ')
                        : t('Verified Teach Me Tutor', 'أستاذ معتمد على علمني', 'Professeur vérifié'));

                    const scale = Math.max(0.93, 1.01 - normDistFromCenter * 0.075);
                    const opacity = Math.max(0.32, 1 - normDistFromCenter * 0.45);
                    const isSelected = activeTutorDetail?.id === tutor.id;

                    return (
                      <div
                        key={trackKey}
                        onClick={(e) => handleTutorAction(tutor, e)}
                        className={`absolute inset-x-3 min-[380px]:inset-x-4 lg:inset-x-6 h-[72px] flex items-center gap-2.5 min-[380px]:gap-3 lg:gap-4 rounded-[20px] px-3 min-[380px]:px-3.5 lg:px-4 border cursor-pointer transition-none ${staticCardSurfaceClass} ${
                          isSelected ? 'ring-2 ring-[#2563EB] border-[#2563EB]/40' : 'hover:border-[#2563EB]/30'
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
                              isDark ? 'ring-[#16223B]' : 'ring-white'
                            } ${tutor.isOnline ? 'bg-emerald-500' : 'bg-[#2563EB]'}`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span className="tm-ink text-[12.5px] min-[380px]:text-[13px] lg:text-[14px] font-extrabold truncate">
                              {displayName}
                            </span>
                            {tutor.isVerified && (
                              <PhSealCheck size={14} weight="fill" className="text-[#2563EB] shrink-0" />
                            )}
                          </div>
                          <p className="tm-ink-muted text-[10.5px] min-[380px]:text-[11px] lg:text-[12px] leading-snug line-clamp-2 mt-0.5">
                            {bioText}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleTutorAction(tutor, e)}
                          className="shrink-0 px-3 lg:px-4 py-1.5 rounded-full text-[11px] lg:text-xs font-bold tm-surface-subtle tm-brand-text border tm-border transition-colors duration-150 hover:bg-[#2563EB] hover:text-white active:scale-95 cursor-pointer"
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
                  transition: 'clip-path 680ms cubic-bezier(0.22, 1, 0.36, 1)',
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
                {/* Concentric Luminous Rings (isolated z-0 layer so 3D tiles never Z-fight on hover) */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                  <div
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
                    className="absolute w-[124px] h-[124px] lg:w-[180px] lg:h-[180px] rounded-full blur-2xl opacity-35 transition-colors duration-500"
                    style={{ backgroundColor: activeCategory.accent }}
                  />
                </div>

                {/* Curved 3D Axis Carousel Items (isolated z-10 stacking context with positive Z-depth) */}
                <div
                  className="relative z-10 isolate w-full h-full flex items-center justify-center"
                  style={{ perspective: '960px' }}
                >
                  {INTRO_CATEGORIES.map((item, idx) => {
                    const diff = wrapDiff(idx - carouselPos, catLen);
                    if (Math.abs(diff) > 2.2) return null;

                    const dirSign = isRtl ? -1 : 1;
                    const x = diff * carouselSpacing * dirSign;
                    const arcY = diff * diff * 20;
                    const rotY = -diff * 20 * dirSign;
                    const scale = Math.max(0.62, 1.06 - Math.abs(diff) * 0.32);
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
                        className="absolute flex flex-col items-center justify-center focus:outline-none cursor-pointer transition-none"
                        style={{
                          transform: `translate3d(${x}px, ${arcY}px, 0) rotateY(${rotY}deg) scale(${scale})`,
                          opacity,
                          zIndex: Math.round(20 - Math.abs(diff) * 6),
                          willChange: 'transform, opacity',
                        }}
                      >
                        <div
                          className={`w-[74px] h-[74px] min-[390px]:w-[82px] min-[390px]:h-[82px] lg:w-[106px] lg:h-[106px] rounded-[22px] lg:rounded-[28px] flex items-center justify-center border transition-colors duration-200 ${
                            isCenter
                              ? staticCardSurfaceClass
                              : 'bg-transparent border-transparent shadow-none'
                          }`}
                        >
                          {iconFailed ? (
                            <div className="w-13 h-13 lg:w-16 lg:h-16 rounded-2xl tm-icon-well flex items-center justify-center">
                              <IconFallback className="w-7 h-7 lg:w-9 lg:h-9" weight="duotone" style={{ color: item.accent }} />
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
                              className="w-12 h-12 min-[390px]:w-14 min-[390px]:h-14 lg:w-[72px] lg:h-[72px] object-contain drop-shadow-[0_8px_14px_rgba(15,23,42,0.18)]"
                            />
                          )}
                        </div>
                        <span
                          className={`mt-2 lg:mt-3 text-[12px] min-[390px]:text-[13px] lg:text-[15px] font-extrabold tracking-tight whitespace-nowrap transition-colors duration-200 ${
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

            {/* Interactive Mode Switcher Pill (Static container — zero hover-jump glitch!) */}
            <div className={`inline-flex items-center gap-1 p-1 rounded-full border ${staticPillSurfaceClass}`}>
              <button
                type="button"
                onClick={() => {
                  pauseAutoFor(7000);
                  setStage('tutors');
                }}
                className={`px-3.5 lg:px-5 py-1 lg:py-1.5 rounded-full text-[11.5px] lg:text-xs font-bold transition-colors duration-200 cursor-pointer active:scale-95 ${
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
                className={`px-3.5 lg:px-5 py-1 lg:py-1.5 rounded-full text-[11.5px] lg:text-xs font-bold transition-colors duration-200 cursor-pointer active:scale-95 ${
                  stage === 'categories'
                    ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.28)]'
                    : 'tm-ink-muted hover:tm-ink'
                }`}
              >
                {t('Subjects', 'التخصصات', 'Matières')}
              </button>
            </div>
          </div>

          {/* Editorial Copy & Primary CTA Column (Bottom on Mobile, Start/Primary half on Desktop) */}
          <div className="order-2 lg:order-1 lg:col-span-6 space-y-4 lg:space-y-7 pb-0.5 lg:pb-0 lg:text-start lg:max-w-[600px] xl:max-w-[660px]">
            {/* Desktop-only subtle context pill */}
            <div className="hidden lg:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full tm-surface-subtle border tm-border text-xs font-bold tm-brand-text">
              <PhSparkle size={14} weight="fill" />
              <span>
                {t(
                  'Interactive 1-on-1 & Group Learning',
                  'منصة التعلّم التفاعلي المباشر',
                  'Apprentissage interactif en direct'
                )}
              </span>
            </div>

            <div className="space-y-1.5 lg:space-y-3">
              <p className="tm-ink-muted text-[14.5px] min-[380px]:text-[16px] lg:text-[18px] xl:text-[20px] font-semibold tracking-tight">
                {t(
                  'Learn directly with tutors in',
                  'تعلّم مباشرةً مع أساتذتنا في',
                  'Apprenez avec nos professeurs en'
                )}
              </p>
              <h1 className="tm-ink text-[clamp(1.18rem,4.6vw,1.45rem)] lg:text-[clamp(2rem,2.6vw,2.75rem)] xl:text-[clamp(2.3rem,2.8vw,3.05rem)] font-extrabold leading-[1.5] lg:leading-[1.35] rtl:lg:leading-[1.48] tracking-tight">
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
                        className={`inline-flex items-center gap-1 lg:gap-1.5 align-baseline transition-colors duration-200 cursor-pointer active:scale-95 rounded-md ${
                          isHighlighted ? 'tm-brand-text' : 'hover:tm-brand-text'
                        }`}
                      >
                        <IconComp
                          weight="fill"
                          className={`inline-block shrink-0 w-[17px] h-[17px] lg:w-7 lg:h-7 transition-colors duration-200 ${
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

            {/* Primary Pill CTA Button — Internal Teach Me Style */}
            <div className="pt-0.5 lg:pt-2">
              <button
                type="button"
                onClick={handleContinueClick}
                className="w-full lg:w-auto lg:min-w-[270px] h-13 min-[380px]:h-14 px-2.5 lg:pe-7 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.97] text-white text-[15px] min-[380px]:text-[16px] font-extrabold shadow-[0_12px_28px_rgba(37,99,235,0.28)] transition-all duration-150 cursor-pointer flex items-center justify-between lg:justify-start lg:gap-4"
              >
                <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  {isRtl ? (
                    <PhArrowLeft size={18} weight="bold" className="text-white" />
                  ) : (
                    <PhArrowRight size={18} weight="bold" className="text-white" />
                  )}
                </span>
                <span className="flex-1 text-center lg:text-start">{t('Continue', 'متابعة', 'Continuer')}</span>
                <span className="w-9 h-9 shrink-0 lg:hidden" aria-hidden="true" />
              </button>
            </div>

            {/* Subtle Social Proof Footer */}
            <div className="flex items-center justify-center lg:justify-start gap-2 text-[11.5px] min-[380px]:text-[12px] lg:text-[13.5px] font-semibold tm-ink-muted">
              <PhUsers size={16} weight="duotone" className="tm-brand-text shrink-0" />
              <span className="text-center lg:text-start">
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
        </main>
      </div>
    </div>
  );
}
