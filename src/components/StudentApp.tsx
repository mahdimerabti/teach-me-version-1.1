import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { makeT, tr as trL, formatUnit as fmtUnit, formatClock as fmtClock, formatDate as fmtDate, formatDateTime as fmtDateTime, formatTime as fmtTime, formatNumber as fmtNumber } from '../i18n';
import { BookOpen, Bell, ChevronRight, Video, X, BellRing, Camera, Loader2 } from 'lucide-react';
import {
  GraduationCap as PhGraduationCap,
  Books as PhBooks,
  PaintBrushBroad as PhPaintBrush,
  Cpu as PhCpu,
  Translate as PhTranslate,
  Compass as PhCompass,
  Atom as PhAtom,
  MusicNotes as PhMusicNotes,
  Briefcase as PhBriefcase,
  Heartbeat as PhHeartbeat,
  House as PhHouse,
  ChartBar as PhChartBar,
  CalendarBlank as PhCalendarBlank,
  UserCircle as PhUserCircle,
  Bell as PhBell,
  MoonStars as PhMoonStars,
  SunDim as PhSunDim,
  MagnifyingGlass as PhMagnifyingGlass,
  ChatCircleDots as PhChatCircleDots,
  VideoCamera as PhVideoCamera,
  Star as PhStar,
  SealCheck as PhSealCheck,
  CaretRight as PhCaretRight,
  X as PhX,
  BookOpenText as PhBookOpenText,
  Clock as PhClock,
  Fire as PhFire,
  Certificate as PhCertificate,
  Trophy as PhTrophy,
  Lightbulb as PhLightbulb,
  EnvelopeSimple as PhEnvelopeSimple,
  ShieldCheck as PhShieldCheck,
  Key as PhKey,
  Users as PhUsers,
  SignOut as PhSignOut,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  Heart as PhHeart,
  Globe as PhGlobe,
  UserPlus as PhUserPlus,
  UserCheck as PhUserCheck,
  CreditCard as PhCreditCard,
  Wallet as PhWallet,
  AppleLogo as PhAppleLogo,
  CheckCircle as PhCheckCircle,
  Check as PhCheck,
  Checks as PhChecks,
  PaperPlaneRight as PhPaperPlaneRight,
  Plus as PhPlus
} from '@phosphor-icons/react';
import { categories, subjects, tutors, getSubjectsByCategory, getLevelsBySubject, type Category, type Subject, type Level, type Tutor } from '../lib/db';
import { getSubjectIcon, getSubject3DIcon, getLevelIcon, getLevel3DIcon } from '../lib/subjectIcons';
import MultiSlotCalendar, { dayToNumber } from './booking/MultiSlotCalendar';
import TutorVideoIntro from './TutorVideoIntro';
import PackagesScreen from './PackagesScreen';
import CreditHistoryScreen from './CreditHistoryScreen';
import JoinSessionButton from './JoinSessionButton';
import LiveClassCard from './LiveClassCard';
import StudentWelcomeIntro from './StudentWelcomeIntro';
import {
  CountUpText,
  MorphButton,
  PetalLoader,
  SelectChip,
  SuccessCheck,
} from './motion';

const LiveMeetingRoom = lazy(() => import('./LiveMeetingRoom'));
import { addSessionsRemote, useBookedSessions, convertDbTimeToFrontend, parseTimeToMinutes, type BookedSession, type SelectedSlot } from '../lib/bookingsStore';
import { claimFreeTrialCredits, spendTrialCreditForLiveJoin, useCreditBalance } from '../lib/credits';
import { FREE_TRIAL_INITIAL_CREDITS, PAID_PLANS_ENABLED } from '../lib/config';
import { supabase } from '../lib/supabase';
import { sanitizeExternalUrl, isValidUuid, getSafeUploadExtension } from '../lib/security';
import { useBackHandler } from '../lib/backNavigation';
import {
  enableWebPushNotifications,
  getPushStatus,
  type PushSupportStatus
} from '../lib/pushNotifications';
import {
  getOrCreateConversation,
  fetchUserConversations,
  fetchMessages,
  sendChatMessage,
  markMessagesAsRead,
  subscribeToConversationMessages,
  subscribeToUserInbox,
  type ConversationSummary,
  type DBMessage
} from '../lib/messagingService';

interface StudentAppProps {
  user: { name: string; email: string; id: string; avatarUrl?: string | null };
  onLogout: () => void;
  language: 'en' | 'ar' | 'fr';
  onChangeLanguage: (lang: 'en' | 'ar' | 'fr') => void;
  onOpenSetPassword?: () => void;
  initialRoomId?: string | null;
  onConsumeInitialRoom?: () => void;
}

type Screen =
  | 'home'
  | 'categories'
  | 'subjects'
  | 'levels'
  | 'tutors'
  | 'tutor-profile'
  | 'booking'
  | 'payment'
  | 'success'
  | 'messages'
  | 'chat'
  | 'dashboard'
  | 'schedule'
  | 'packages'
  | 'credit-history'
  | 'meeting';

type FilterType = 'Top Rated' | 'Price' | 'Experience';

const AVATAR_COLORS = [
  'from-blue-600 to-blue-500',
  'from-sky-600 to-blue-500',
  'from-emerald-600 to-teal-500',
  'from-slate-700 to-slate-600',
  'from-amber-600 to-orange-500',
];

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<any>> = {
  school: PhGraduationCap,
  university: PhBooks,
  digital: PhPaintBrush,
  technology: PhCpu,
  languages: PhTranslate,
  personal: PhCompass,
  science: PhAtom,
  arts: PhMusicNotes,
  business: PhBriefcase,
  health: PhHeartbeat,
};

const CATEGORY_3D_ICON_MAP: Record<string, string> = {
  school: '/images/icons/school.webp',
  university: '/images/icons/university.webp',
  digital: '/images/icons/digital.webp',
  technology: '/images/icons/technology.webp',
  languages: '/images/icons/languages.webp',
  personal: '/images/icons/personal.webp',
};

export default function StudentApp({ user, onLogout, language, onChangeLanguage, onOpenSetPassword, initialRoomId, onConsumeInitialRoom }: StudentAppProps) {
  const creditBalance = useCreditBalance();
  const [screen, setScreen] = useState<Screen>('home');
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<Level | null>(null);
  const [selectedTutor, setSelectedTutor] = useState<Tutor | null>(null);
  const [filterType, setFilterType] = useState<FilterType>('Top Rated');
  const [specialtyFilter, setSpecialtyFilter] = useState<string>('all');
  const [joiningLiveTutorId, setJoiningLiveTutorId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [tutorsList, setTutorsList] = useState<Tutor[]>([]);
  const [tutorSchedule, setTutorSchedule] = useState<any[]>([]);
  const [tutorBookedSessions, setTutorBookedSessions] = useState<any[]>([]);
  const [liveRoomId, setLiveRoomId] = useState<string | null>(null);
  const [selectedScheduleDayIdx, setSelectedScheduleDayIdx] = useState<number>(() => new Date().getDay());
  const [showWelcomeIntro, setShowWelcomeIntro] = useState<boolean>(() => {
    if (initialRoomId) return false;
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('previewIntro') === '1') return true;
      }
      if (!user?.id) return false;
      return !localStorage.getItem(`tm_student_intro_seen_${user.id}`);
    } catch {
      return false;
    }
  });

  const handleDismissWelcomeIntro = useCallback(() => {
    try {
      if (user?.id) {
        localStorage.setItem(`tm_student_intro_seen_${user.id}`, '1');
      }
      if (typeof window !== 'undefined' && window.location.search.includes('previewIntro=')) {
        const url = new URL(window.location.href);
        url.searchParams.delete('previewIntro');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {}
    setShowWelcomeIntro(false);
  }, [user?.id]);

  const [studentName, setStudentName] = useState(user.name);
  const [studentAvatarUrl, setStudentAvatarUrl] = useState<string>(user.avatarUrl || '');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [studentBannerUrl, setStudentBannerUrl] = useState<string>(() => {
    try {
      return user?.id ? (localStorage.getItem(`tm_banner_${user.id}`) || '') : '';
    } catch {
      return '';
    }
  });
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedTutorBannerUrl, setSelectedTutorBannerUrl] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(user.name);
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    if (user.avatarUrl) {
      setStudentAvatarUrl(user.avatarUrl);
      return;
    }
    if (!user?.id) return;
    let active = true;
    supabase
      .from('profiles')
      .select('avatar_url')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data?.avatar_url) {
          setStudentAvatarUrl(data.avatar_url);
        }
      });
    return () => { active = false; };
  }, [user.id, user.avatarUrl]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    try {
      const cached = localStorage.getItem(`tm_banner_${user.id}`);
      if (cached) setStudentBannerUrl(cached);
    } catch (_) {}
    supabase.auth.getUser().then(({ data }) => {
      const metaUrl = data?.user?.user_metadata?.banner_url;
      if (active && typeof metaUrl === 'string' && metaUrl) {
        setStudentBannerUrl(metaUrl);
        try { localStorage.setItem(`tm_banner_${user.id}`, metaUrl); } catch (_) {}
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [user.id]);

  const handleStudentBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;
    if (file.size > 5 * 1024 * 1024) {
      alert(trL(language, 'File size exceeds 5MB', 'حجم الصورة يتجاوز 5 ميغابايت', 'La taille dépasse 5 Mo'));
      return;
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!file.type.startsWith('image/') || !allowedMimes.includes(file.type)) {
      alert(trL(language, 'Only JPG, PNG, WEBP, or GIF images are allowed', 'يسمح بصور JPG و PNG و WEBP و GIF فقط', 'Seules les images JPG, PNG, WEBP ou GIF sont autorisées'));
      return;
    }
    setUploadingBanner(true);
    try {
      const fileExt = getSafeUploadExtension(file.name, ['jpg', 'jpeg', 'png', 'webp', 'gif'], 'jpg');
      const filePath = `${user.id}/banner-${Date.now()}.${fileExt}`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { cacheControl: '3600', contentType: file.type, upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
      await supabase.auth.updateUser({ data: { banner_url: publicUrl } });
      setStudentBannerUrl(publicUrl);
      try {
        localStorage.setItem(`tm_banner_${user.id}`, publicUrl);
      } catch (_) {}
    } catch (err: any) {
      alert(trL(language, 'Cover upload failed: ', 'فشل رفع صورة الغلاف: ', 'Échec du téléversement : ') + (err?.message || err));
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleStudentAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;
    if (file.size > 5 * 1024 * 1024) {
      alert(trL(language, 'File size exceeds 5MB', 'حجم الصورة يتجاوز 5 ميغابايت', 'La taille dépasse 5 Mo'));
      return;
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedMimes.includes(file.type)) {
      alert(trL(language, 'Only JPG, PNG, WEBP, or GIF images are allowed', 'يسمح بصور JPG و PNG و WEBP و GIF فقط', 'Seules les images JPG, PNG, WEBP ou GIF sont autorisées'));
      return;
    }
    setAvatarUploading(true);
    try {
      const fileExt = getSafeUploadExtension(file.name, ['jpg', 'jpeg', 'png', 'webp', 'gif'], 'jpg');
      const filePath = `${user.id}/avatar-${Date.now()}.${fileExt}`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { cacheControl: '3600', contentType: file.type, upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
      const { error: profileErr } = await supabase
        .from('profiles')
        .update({ avatar_url: publicUrl })
        .eq('user_id', user.id);
      if (profileErr) throw profileErr;
      setStudentAvatarUrl(publicUrl);
      try {
        const raw = localStorage.getItem('tm_user_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          localStorage.setItem('tm_user_session', JSON.stringify({ ...parsed, avatarUrl: publicUrl }));
        }
      } catch (_) {}
    } catch (err: any) {
      alert(trL(language, 'Photo upload failed: ', 'فشل رفع الصورة: ', 'Échec du téléversement : ') + (err?.message || err));
    } finally {
      setAvatarUploading(false);
    }
  };

  const saveProfileName = async () => {
    if (!editedName.trim()) return;
    setSavingName(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: editedName.trim() })
        .eq('user_id', user.id);
      if (error) throw error;
      setStudentName(editedName.trim());
      setIsEditingName(false);
    } catch (err: any) {
      alert(err.message || 'Error updating profile');
    } finally {
      setSavingName(false);
    }
  };

  const parseSubjects = (raw: any): string[] => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
        } catch (_) {}
      }
      return trimmed.split(',').map(s => s.trim()).filter(Boolean);
    }
    return [];
  };

  const PUBLIC_TUTOR_FIELDS =
    'id, user_id, name, name_ar, bio, bio_ar, subjects, hourly_rate, rating, review_count, students_count, experience_years, languages, avatar_url, video_url, is_online, is_live, active_session_url, active_session_subject, live_started_at, is_verified, status, category, created_at';

  const FALLBACK_TUTOR_FIELDS =
    'id, user_id, name, name_ar, bio, bio_ar, subjects, hourly_rate, rating, review_count, experience_years, languages, avatar_url, video_url, is_online, is_live, active_session_url, active_session_subject, live_started_at, is_verified, status, category, created_at';

  const fetchApprovedTutors = async () => {
    let rows: any[] | null = null;
    const { data: viewData, error: viewErr } = await supabase
      .from('approved_tutors_public')
      .select(PUBLIC_TUTOR_FIELDS);

    if (!viewErr && viewData) {
      rows = viewData;
    } else {
      const { data, error } = await supabase
        .from('tutors')
        .select(FALLBACK_TUTOR_FIELDS)
        .eq('status', 'approved');
      if (!error && data) rows = data;
    }

    if (rows) {
      const mapped: Tutor[] = rows.map(t => {
        const revCount = Number(t.review_count || 0);
        const realRating = revCount > 0 && t.rating != null ? Number(t.rating) : null;
        return {
          id: t.id,
          user_id: t.user_id,
          name: t.name,
          nameAr: t.name_ar || t.name,
          bio: t.bio || '',
          bioAr: t.bio_ar || '',
          subjects: parseSubjects(t.subjects),
          hourlyRate: t.hourly_rate != null && Number(t.hourly_rate) > 0 ? Number(t.hourly_rate) : 0,
          rating: realRating,
          reviewCount: revCount,
          studentsCount: Number(t.students_count || 0),
          experienceYears: t.experience_years != null && Number(t.experience_years) > 0 ? Number(t.experience_years) : 0,
          languages: parseSubjects(t.languages),
          avatarUrl: t.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(t.name || 'Tutor')}&background=2563EB&color=fff&size=150`,
          videoUrl: t.video_url || undefined,
          isOnline: Boolean(t.is_live && t.active_session_url),
          isLive: Boolean(t.is_live && t.active_session_url),
          activeSessionUrl: t.active_session_url || null,
          activeSessionSubject: t.active_session_subject || null,
          responseTime: null,
          isVerified: Boolean(t.is_verified),
          category: t.category || '',
          levelId: 'elementary-grade-5',
          schedule: []
        };
      });

      const dbIds = new Set(mapped.map(m => m.id));
      const combined = [...mapped, ...tutors.filter(st => !dbIds.has(st.id))];
      setTutorsList(combined);
      setSelectedTutor(prev => (prev ? combined.find(item => item.id === prev.id) || prev : null));
    }
  };

  const handleJoinLiveTutorSession = async (tutor: Tutor) => {
    if (!tutor.activeSessionUrl) return;
    setJoiningLiveTutorId(tutor.id);
    try {
      let spendRes = await spendTrialCreditForLiveJoin(tutor.id, 1);

      // In Free Trial mode, auto-top-up starter/refill credits if student has 0 credits
      if (!spendRes.ok && spendRes.error === 'insufficient_credits' && !PAID_PLANS_ENABLED) {
        const claim = await claimFreeTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
        if (claim.ok && claim.balance > 0) {
          spendRes = await spendTrialCreditForLiveJoin(tutor.id, 1);
        }
      }

      if (!spendRes.ok && spendRes.error === 'insufficient_credits') {
        nav('packages');
        return;
      }

      const target = tutor.activeSessionUrl.trim();
      const safeExternal = sanitizeExternalUrl(target);
      if (safeExternal) {
        recordClassAttendance(`ext-${tutor.id}-${new Date().toISOString().slice(0, 10)}`, tutor.activeSessionSubject || tutor.subjects?.[0]);
        window.open(safeExternal, '_blank', 'noopener,noreferrer');
      } else if (/^[A-Za-z0-9_-]{3,100}$/.test(target)) {
        enterLiveClassroom(target, { subject: tutor.activeSessionSubject || tutor.subjects?.[0] });
      }
    } finally {
      setJoiningLiveTutorId(null);
    }
  };

  useEffect(() => {
    if (initialRoomId) {
      enterLiveClassroom(initialRoomId);
      onConsumeInitialRoom?.();
    }
  }, [initialRoomId]);

  const bookedSessionsRef = useRef<BookedSession[]>([]);
  const followedTutorIdsRef = useRef<string[]>([]);
  const languageRef = useRef(language);
  languageRef.current = language;
  const refreshStudentBookingsRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    fetchApprovedTutors();

    const channel = supabase
      .channel('realtime-tutors-approval')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tutors' },
        (payload: any) => {
          fetchApprovedTutors();
          const nextTutor = payload?.new as any;
          const prevTutor = payload?.old as any;
          if (!nextTutor?.id) return;

          if (
            nextTutor.is_live === true &&
            nextTutor.active_session_url &&
            (prevTutor?.is_live !== true || prevTutor?.active_session_url !== nextTutor.active_session_url)
          ) {
            void refreshStudentBookingsRef.current();
            const hasBookingWithTutor = bookedSessionsRef.current.some(
              s => s.tutorId === nextTutor.id && (s.status === 'confirmed' || s.status === 'live')
            );
            const isFollowingTutor = followedTutorIdsRef.current.includes(nextTutor.id);
            if (hasBookingWithTutor || isFollowingTutor) {
              const freshRoomId = String(nextTutor.active_session_url).trim();
              const lang = languageRef.current;
              const tutorDisplayName =
                lang === 'ar' && nextTutor.name_ar
                  ? nextTutor.name_ar
                  : nextTutor.name || trL(lang, 'Your Tutor', 'أستاذك', 'Votre professeur');
              const subj = nextTutor.active_session_subject || trL(lang, 'Live Class', 'حصة مباشرة', 'Cours en direct');
              setLiveToast(prev => {
                if (prev?.roomId === freshRoomId) return prev;
                return {
                  id: `tutor-live-${nextTutor.id}-${freshRoomId}`,
                  title: trL(
                    lang,
                    `${tutorDisplayName} is LIVE now!`,
                    `${tutorDisplayName} في بث مباشر الآن!`,
                    `${tutorDisplayName} est EN DIRECT !`
                  ),
                  body: trL(
                    lang,
                    `${subj} — Tap to join the live classroom.`,
                    `${subj} — اضغط للانضمام إلى الحصة المباشرة الآن.`,
                    `${subj} — Appuyez pour rejoindre le cours en direct.`
                  ),
                  roomId: freshRoomId,
                  tutorId: nextTutor.id,
                };
              });
            }
          } else if (nextTutor.is_live === false) {
            setLiveToast(prev =>
              prev &&
              (prev.tutorId === nextTutor.id ||
                (prevTutor?.active_session_url && prev.roomId === prevTutor.active_session_url))
                ? null
                : prev
            );
            void refreshStudentBookingsRef.current();
          }
        }
      )
      .subscribe();

    const onFocus = () => {
      fetchApprovedTutors();
      void refreshStudentBookingsRef.current();
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (screen === 'tutors' || screen === 'home') {
      fetchApprovedTutors();
    }
  }, [screen]);

  const [tutorReviews, setTutorReviews] = useState<Array<{
    id: string;
    tutor_id: string;
    student_id: string;
    rating: number;
    comment: string | null;
    created_at: string;
    reviewer_name: string;
  }>>([]);
  const [canReviewSelectedTutor, setCanReviewSelectedTutor] = useState(false);
  const [profileReviewRating, setProfileReviewRating] = useState(0);
  const [profileReviewComment, setProfileReviewComment] = useState('');
  const [submittingProfileReview, setSubmittingProfileReview] = useState(false);
  const [profileReviewError, setProfileReviewError] = useState<string | null>(null);

  const loadSelectedTutorReviews = async (tutorId: string) => {
    const [{ data: revData }, { data: eligible }] = await Promise.all([
      supabase.rpc('get_tutor_reviews', { p_tutor_id: tutorId }),
      supabase.rpc('can_i_review_tutor', { p_tutor_id: tutorId })
    ]);
    const list = Array.isArray(revData) ? revData : [];
    setTutorReviews(list);
    setCanReviewSelectedTutor(Boolean(eligible));
    const myExisting = list.find((r: any) => r.student_id === user.id);
    if (myExisting) {
      setProfileReviewRating(myExisting.rating);
      setProfileReviewComment(myExisting.comment || '');
    } else {
      setProfileReviewRating(0);
      setProfileReviewComment('');
    }
    setProfileReviewError(null);
  };

  const handleSubmitProfileReview = async () => {
    if (!selectedTutor || !user?.id || profileReviewRating < 1 || profileReviewRating > 5) return;
    setSubmittingProfileReview(true);
    setProfileReviewError(null);
    try {
      const { error } = await supabase
        .from('reviews')
        .upsert(
          {
            tutor_id: selectedTutor.id,
            student_id: user.id,
            rating: profileReviewRating,
            comment: profileReviewComment.trim() || null,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'tutor_id,student_id' }
        );
      if (error) throw error;
      await Promise.all([loadSelectedTutorReviews(selectedTutor.id), fetchApprovedTutors()]);
    } catch (err: any) {
      setProfileReviewError(err?.message || 'Unable to submit review.');
    } finally {
      setSubmittingProfileReview(false);
    }
  };

  useEffect(() => {
    if (!selectedTutor) return;
    let active = true;
    setTutorSchedule([]);
    setTutorBookedSessions([]);
    setTutorReviews([]);
    setCanReviewSelectedTutor(false);
    setSelectedTutorBannerUrl((selectedTutor as Tutor & { bannerUrl?: string }).bannerUrl || null);

    loadSelectedTutorReviews(selectedTutor.id);

    if (isValidUuid(selectedTutor.id)) {
      supabase
        .from('tutors')
        .select('meeting_settings')
        .eq('id', selectedTutor.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!active || error || !data) return;
          const ms = (data as { meeting_settings?: { bannerUrl?: string } }).meeting_settings;
          if (typeof ms?.bannerUrl === 'string' && ms.bannerUrl) {
            setSelectedTutorBannerUrl(ms.bannerUrl);
          }
        });
    }

    supabase
      .from('schedules')
      .select('*')
      .eq('tutor_id', selectedTutor.id)
      .then(({ data }) => {
        if (data) {
          const mapped = data.map(s => ({
            id: s.id,
            tutorId: s.tutor_id,
            dayOfWeek: s.day_of_week,
            startTime: s.start_time,
            endTime: s.end_time,
            isAvailable: s.is_available
          }));
          setTutorSchedule(mapped);
        }
      });

    supabase
      .from('sessions')
      .select('*')
      .eq('tutor_id', selectedTutor.id)
      .eq('status', 'confirmed')
      .then(({ data }) => {
        if (data) {
          const mapped = data.map(s => ({
            id: s.id,
            tutorId: s.tutor_id,
            date: s.date,
            startTime: convertDbTimeToFrontend(s.start_time),
            endTime: convertDbTimeToFrontend(s.end_time),
            status: s.status
          }));
          setTutorBookedSessions(mapped);
        }
      });
    return () => { active = false; };
  }, [selectedTutor?.id]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [studentConversations, setStudentConversations] = useState<ConversationSummary[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [chatBackScreen, setChatBackScreen] = useState<Screen>('tutor-profile');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [realMessages, setRealMessages] = useState<DBMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [chatViewportHeight, setChatViewportHeight] = useState<number | null>(null);

  const loadStudentConversations = useCallback(async (showLoader = false) => {
    if (!user?.id) return;
    if (showLoader) setLoadingConversations(true);
    try {
      const convs = await fetchUserConversations(user.id);
      setStudentConversations(convs);
    } finally {
      if (showLoader) setLoadingConversations(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    void loadStudentConversations(true);
    const unsubInbox = subscribeToUserInbox(user.id, () => {
      void loadStudentConversations(false);
    });
    return () => {
      unsubInbox();
    };
  }, [user?.id, loadStudentConversations]);

  const totalUnreadMessages = studentConversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  // Auto-scroll chat to newest message
  useEffect(() => {
    if (screen === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [screen, realMessages.length]);

  // Keep chat input visible above virtual keyboard using visualViewport
  useEffect(() => {
    if (screen !== 'chat' || typeof window === 'undefined' || !window.visualViewport) {
      setChatViewportHeight(null);
      return;
    }
    const vv = window.visualViewport;
    const handleResize = () => {
      setChatViewportHeight(Math.round(vv.height));
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      }, 60);
    };
    handleResize();
    vv.addEventListener('resize', handleResize);
    vv.addEventListener('scroll', handleResize);
    return () => {
      vv.removeEventListener('resize', handleResize);
      vv.removeEventListener('scroll', handleResize);
      setChatViewportHeight(null);
    };
  }, [screen]);

  useEffect(() => {
    if (screen !== 'chat' || !selectedTutor || !user?.id) return;

    let cancelled = false;
    let unsub: (() => void) | null = null;

    const setupChat = async () => {
      let tutorUserId = selectedTutor.user_id;
      if (!tutorUserId) {
        const { data: tData } = await supabase
          .from('tutors')
          .select('user_id')
          .eq('id', selectedTutor.id)
          .maybeSingle();
        if (cancelled) return;
        tutorUserId = tData?.user_id;
      }
      const targetUserId = tutorUserId || selectedTutor.id;
      if (!targetUserId) return;

      const convId = await getOrCreateConversation(user.id, targetUserId);
      if (cancelled) return;
      if (convId) {
        setActiveConversationId(convId);
        const msgs = await fetchMessages(convId);
        if (cancelled) return;
        setRealMessages(msgs);
        await markMessagesAsRead(convId, user.id);
        if (cancelled) return;
        void loadStudentConversations(false);

        const sub = subscribeToConversationMessages(convId, (newMsg) => {
          setRealMessages(prev => {
            if (prev.some(m => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
          markMessagesAsRead(convId, user.id).then(() => {
            void loadStudentConversations(false);
          });
        });
        if (cancelled) {
          sub();
        } else {
          unsub = sub;
        }
      }
    };

    setupChat();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [screen, selectedTutor?.id, user?.id]);
  const [selectedSlots, setSelectedSlots] = useState<SelectedSlot[]>([]);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [lastBooking, setLastBooking] = useState<BookedSession[]>([]);
  const [isBooking, setIsBooking] = useState(false);
  const bookingInFlightRef = useRef(false);
  const storeBookedSessions = useBookedSessions();
  const [realtimeBookedSessions, setRealtimeBookedSessions] = useState<BookedSession[] | null>(null);
  const bookedSessions = realtimeBookedSessions ?? storeBookedSessions;
  bookedSessionsRef.current = bookedSessions;
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshStudentBookings = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase
        .from('sessions')
        .select(`
          id,
          booking_group_id,
          tutor_id,
          date,
          start_time,
          end_time,
          status,
          credit_cost,
          live_room_id,
          created_at,
          subject,
          tutors!inner (name, name_ar, status)
        `)
        .eq('student_id', user.id)
        .eq('tutors.status', 'approved');

      if (error || !data) return;

      const mapped: BookedSession[] = data
        .map((row: any) => ({
          id: row.id,
          bookingGroupId: row.booking_group_id,
          tutorId: row.tutor_id,
          tutorName: row.tutors?.name || 'Tutor',
          subject: row.subject || 'Private lesson',
          date: row.date,
          startTime: convertDbTimeToFrontend(row.start_time),
          endTime: convertDbTimeToFrontend(row.end_time),
          creditCost: row.credit_cost,
          status: row.status,
          liveRoomId: row.live_room_id,
          createdAt: row.created_at
        }))
        .sort((a, b) =>
          a.date === b.date
            ? parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
            : a.date.localeCompare(b.date)
        );
      setRealtimeBookedSessions(mapped);
    } catch (err) {
      console.warn('Notice refreshing student bookings:', err);
    }
  }, [user?.id]);

  refreshStudentBookingsRef.current = refreshStudentBookings;

  useEffect(() => {
    if (!user?.id) return;
    void refreshStudentBookings();

    const sessionsChannel = supabase
      .channel(`student-sessions-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sessions',
          filter: `student_id=eq.${user.id}`,
        },
        (payload: any) => {
          const nextRow = payload?.new as any;
          if (payload?.eventType === 'UPDATE' && nextRow?.id) {
            setRealtimeBookedSessions(prev =>
              prev
                ? prev.map(s =>
                    s.id === nextRow.id
                      ? {
                          ...s,
                          status: nextRow.status || s.status,
                          liveRoomId: nextRow.live_room_id || s.liveRoomId,
                        }
                      : s
                  )
                : prev
            );

            if (nextRow.status === 'live' && nextRow.live_room_id) {
              const freshRoomId = String(nextRow.live_room_id).trim();
              const lang = languageRef.current;
              const matchedSession = bookedSessionsRef.current.find(s => s.id === nextRow.id);
              const tutorDisplayName =
                matchedSession?.tutorName || trL(lang, 'Your Tutor', 'أستاذك', 'Votre professeur');
              const subj = nextRow.subject || matchedSession?.subject || trL(lang, 'Live Class', 'حصة مباشرة', 'Cours en direct');
              setLiveToast(prev => {
                if (prev?.roomId === freshRoomId) return prev;
                return {
                  id: `session-live-${nextRow.id}-${freshRoomId}`,
                  title: trL(
                    lang,
                    `${tutorDisplayName} started your live class!`,
                    `${tutorDisplayName} بدأ بث حصتك الآن!`,
                    `${tutorDisplayName} a lancé votre cours en direct !`
                  ),
                  body: trL(
                    lang,
                    `${subj} — Tap to join now.`,
                    `${subj} — اضغط للانضمام الآن.`,
                    `${subj} — Appuyez pour rejoindre.`
                  ),
                  roomId: freshRoomId,
                  tutorId: nextRow.tutor_id || matchedSession?.tutorId || null,
                };
              });
            } else if (nextRow.status === 'completed' || nextRow.status === 'cancelled') {
              setLiveToast(prev =>
                prev &&
                ((nextRow.live_room_id && prev.roomId === nextRow.live_room_id) ||
                  (nextRow.tutor_id && prev.tutorId === nextRow.tutor_id))
                  ? null
                  : prev
              );
            }
          }
          void refreshStudentBookings();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(sessionsChannel);
    };
  }, [user?.id, refreshStudentBookings]);
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'paypal' | 'apple'>('card');
  const [activeNav, setActiveNav] = useState<'home' | 'dashboard' | 'schedule' | 'profile'>('home');
  const [dashboardAnimated, setDashboardAnimated] = useState(false);
  useEffect(() => {
    if (activeNav !== 'dashboard') {
      setDashboardAnimated(false);
      return;
    }
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setDashboardAnimated(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [activeNav]);
  const getRatingLabel = (n: number) => {
    if (n === 1) return t('Poor', 'ضعيف', 'Faible');
    if (n === 2) return t('Fair', 'مقبول', 'Passable');
    if (n === 3) return t('Good', 'جيد', 'Bien');
    if (n === 4) return t('Very Good', 'جيد جداً', 'Très bien');
    if (n === 5) return t('Excellent', 'ممتاز', 'Excellent');
    return '';
  };
  const visitedTabsRef = useRef<Set<string>>(new Set());
  const currentTabKey = activeNav === 'home' ? `home:${screen}` : activeNav;
  const isFirstTabVisit = !visitedTabsRef.current.has(currentTabKey);
  useEffect(() => {
    visitedTabsRef.current.add(currentTabKey);
  }, [currentTabKey]);
  const [activeCategoryCard, setActiveCategoryCard] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsList, setNotificationsList] = useState<Array<{
    id: string;
    title: string;
    title_ar?: string | null;
    body: string;
    body_ar?: string | null;
    kind: string;
    room_id?: string | null;
    tutor_id?: string | null;
    is_read: boolean;
    created_at: string;
  }>>([]);
  const [liveToast, setLiveToast] = useState<{
    id: string;
    title: string;
    body: string;
    roomId?: string | null;
    tutorId?: string | null;
  } | null>(null);
  const [followedTutorIds, setFollowedTutorIds] = useState<string[]>([]);
  followedTutorIdsRef.current = followedTutorIds;
  const [followLoadingId, setFollowLoadingId] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushSupportStatus>('supported');
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [profileBackScreen, setProfileBackScreen] = useState<Screen>('tutors');

  const openTutorProfile = (tutor: Tutor, from: Screen = 'tutors') => {
    setSelectedTutor(tutor);
    setProfileBackScreen(from);
    setScreen('tutor-profile');
  };

  // Load real notifications, follows, push status, and subscribe to Realtime notifications
  useEffect(() => {
    if (!user?.id) return;

    const loadNotifications = async () => {
      const { data } = await supabase
        .from('notifications')
        .select('id, title, title_ar, body, body_ar, kind, room_id, tutor_id, is_read, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(30);
      if (data) setNotificationsList(data);
    };

    const loadFollows = async () => {
      const { data } = await supabase
        .from('student_follows')
        .select('tutor_id')
        .eq('student_id', user.id);
      if (data) {
        setFollowedTutorIds(data.map((r: any) => r.tutor_id).filter(Boolean));
      }
    };

    loadNotifications();
    loadFollows();
    getPushStatus().then(setPushStatus).catch(() => setPushStatus('unsupported'));

    const notifChannel = supabase
      .channel(`student-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const n = payload.new as any;
          if (!n?.id) return;
          setNotificationsList(prev => (prev.some(x => x.id === n.id) ? prev : [n, ...prev]));
          const nextRoomId = n.room_id ? String(n.room_id).trim() : null;
          setLiveToast({
            id: n.id,
            title: language === 'ar' && n.title_ar ? n.title_ar : n.title,
            body: language === 'ar' && n.body_ar ? n.body_ar : n.body,
            roomId: nextRoomId,
            tutorId: n.tutor_id || null,
          });
          if (n.kind === 'live_class' || nextRoomId) {
            fetchApprovedTutors();
            void refreshStudentBookingsRef.current();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(notifChannel);
    };
  }, [user?.id, language]);

  const unreadNotifCount = notificationsList.filter(n => !n.is_read).length;

  const markNotificationRead = async (notifId: string) => {
    if (!isValidUuid(notifId)) return;
    setNotificationsList(prev => prev.map(n => (n.id === notifId ? { ...n, is_read: true } : n)));
    await supabase.from('notifications').update({ is_read: true }).eq('id', notifId).eq('user_id', user.id);
  };

  const markAllNotificationsRead = async () => {
    setNotificationsList(prev => prev.map(n => ({ ...n, is_read: true })));
    await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false);
  };

  const handleOpenNotification = async (n: { id: string; room_id?: string | null; tutor_id?: string | null; kind?: string }) => {
    await markNotificationRead(n.id);
    setShowNotifications(false);
    setLiveToast(null);
    if (n.room_id) {
      const target = n.room_id.trim();
      const safeExternal = sanitizeExternalUrl(target);
      if (safeExternal) {
        recordClassAttendance(`notif-${n.id}`, undefined);
        window.open(safeExternal, '_blank', 'noopener,noreferrer');
      } else if (/^[A-Za-z0-9_-]{3,100}$/.test(target)) {
        enterLiveClassroom(target);
      }
      return;
    }
    if (n.tutor_id) {
      const found = tutorsList.find(tut => tut.id === n.tutor_id);
      if (found) {
        if (found.isLive && found.activeSessionUrl) {
          handleJoinLiveTutorSession(found);
        } else {
          setActiveNav('home');
          openTutorProfile(found, 'home');
        }
      }
    }
  };

  const toggleFollowTutor = async (tutorId: string) => {
    if (!user?.id || followLoadingId) return;
    setFollowLoadingId(tutorId);
    const isFollowing = followedTutorIds.includes(tutorId);
    try {
      if (isFollowing) {
        await supabase
          .from('student_follows')
          .delete()
          .eq('student_id', user.id)
          .eq('tutor_id', tutorId);
        setFollowedTutorIds(prev => prev.filter(id => id !== tutorId));
      } else {
        const { error } = await supabase
          .from('student_follows')
          .insert({ student_id: user.id, tutor_id: tutorId });
        if (!error) {
          setFollowedTutorIds(prev => [...prev, tutorId]);
        }
      }
    } finally {
      setFollowLoadingId(null);
    }
  };

  const handleEnablePush = async () => {
    setPushFeedback(null);
    const res = await enableWebPushNotifications(user.id);
    setPushStatus(res.status);
    if (res.ok) {
      setPushFeedback(t('Push notifications enabled!', 'تم تفعيل إشعارات المتصفح بنجاح!', 'Notifications push activées !'));
    } else if (res.message) {
      setPushFeedback(res.message);
    }
  };
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() =>
    (localStorage.getItem('tm_theme') as 'light' | 'dark') || 'light'
  );
  const [reviewsBySession, setReviewsBySession] = useState<Record<string, { rating: number; message: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('tm_session_reviews') || '{}');
    } catch {
      return {};
    }
  });
  const [reviewTarget, setReviewTarget] = useState<null | {
    id: string;
    tutor: string;
    subject: string;
    date: string;
  }>(null);
  const [reviewStars, setReviewStars] = useState(0);
  const [reviewHover, setReviewHover] = useState(0);
  const [reviewMessage, setReviewMessage] = useState('');

  // Persisted attended live classes so Progress, Streak, Subjects & Achievements react immediately on class entry
  const attendedStorageKey = `tm_student_attended_${user.id}`;
  const [attendedClasses, setAttendedClasses] = useState<Array<{ key: string; date: string; subject: string }>>(() => {
    try {
      const raw = localStorage.getItem(`tm_student_attended_${user.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [selectedAchievementId, setSelectedAchievementId] = useState<string | null>(null);

  const recordClassAttendance = (key: string, subject?: string) => {
    if (!key) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const cleanSubject = (subject || '').trim() || t('Live Lesson', 'حصة مباشرة', 'Cours en direct');
    setAttendedClasses(prev => {
      if (prev.some(item => item.key === key)) return prev;
      const next = [{ key, date: todayStr, subject: cleanSubject }, ...prev].slice(0, 200);
      try {
        localStorage.setItem(attendedStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const enterLiveClassroom = (roomId: string, meta?: { sessionId?: string; subject?: string }) => {
    recordClassAttendance(meta?.sessionId || roomId, meta?.subject);
    setLiveRoomId(roomId);
    setActiveNav('home');
    setScreen('meeting');
  };

  const t = makeT(language);

  const formatCurrency = (val: number) => {
    const amountDzd = Math.round(val);
    return `${fmtNumber(language, amountDzd)} ${t('DZD', 'د.ج', 'DA')}`;
  };

  // Merge DB completed/live booked sessions with recorded live classroom attendances (deduplicated)
  const completedActivityRecords = (() => {
    const seen = new Set<string>();
    const list: Array<{ key: string; date: string; subject: string }> = [];
    for (const s of bookedSessions) {
      if (s.status === 'completed' || s.status === 'live') {
        const key = s.id || s.liveRoomId || `${s.date}-${s.startTime}`;
        if (!seen.has(key)) {
          seen.add(key);
          if (s.liveRoomId) seen.add(s.liveRoomId);
          list.push({ key, date: s.date, subject: s.subject || t('Private Session', 'حصة خصوصية', 'Cours particulier') });
        }
      }
    }
    for (const a of attendedClasses) {
      if (!seen.has(a.key)) {
        seen.add(a.key);
        list.push(a);
      }
    }
    return list;
  })();

  const completedSessionsCount = completedActivityRecords.length;
  const hoursLearned = completedSessionsCount;

  useBackHandler(() => {
    if (selectedAchievementId) {
      setSelectedAchievementId(null);
      return true;
    }
    if (reviewTarget) {
      setReviewTarget(null);
      return true;
    }
    if (showNotifications) {
      setShowNotifications(false);
      return true;
    }
    if (screen === 'meeting') {
      setLiveRoomId(null);
      setScreen('home');
      return true;
    }
    if (screen === 'credit-history') {
      setScreen('packages');
      return true;
    }
    if (screen === 'packages' || screen === 'success' || screen === 'dashboard' || screen === 'schedule' || screen === 'messages') {
      setScreen('home');
      return true;
    }
    if (screen === 'chat') {
      if (chatBackScreen === 'messages') void loadStudentConversations(false);
      setScreen(chatBackScreen);
      return true;
    }
    if (screen === 'payment') {
      setScreen('booking');
      return true;
    }
    if (screen === 'booking') {
      setScreen('tutor-profile');
      return true;
    }
    if (screen === 'tutor-profile') {
      setScreen(profileBackScreen);
      return true;
    }
    if (screen === 'tutors') {
      setScreen(selectedLevel ? 'levels' : 'home');
      return true;
    }
    if (screen === 'levels') {
      setScreen('subjects');
      return true;
    }
    if (screen === 'subjects') {
      setScreen('categories');
      return true;
    }
    if (screen === 'categories') {
      setScreen('home');
      return true;
    }
    if (activeNav !== 'home') {
      setActiveNav('home');
      setScreen('home');
      setShowNotifications(false);
      return true;
    }
    return false;
  }, true);

  useEffect(() => {
    if (!selectedAchievementId && !reviewTarget && !showNotifications) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedAchievementId) setSelectedAchievementId(null);
      else if (reviewTarget) setReviewTarget(null);
      else if (showNotifications) setShowNotifications(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedAchievementId, reviewTarget, showNotifications]);
  
  const calculateStreak = () => {
    const uniqueDates = Array.from(new Set(completedActivityRecords.map(r => r.date)))
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
    if (uniqueDates.length === 0) return 0;

    let streak = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const lastDate = new Date(uniqueDates[0]);
    lastDate.setHours(0, 0, 0, 0);

    const diffTime = Math.abs(today.getTime() - lastDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays <= 1) {
      streak = 1;
      let prevDate = lastDate;
      for (let i = 1; i < uniqueDates.length; i++) {
        const d = new Date(uniqueDates[i]);
        d.setHours(0, 0, 0, 0);
        const diff = Math.abs(prevDate.getTime() - d.getTime());
        const diffD = Math.ceil(diff / (1000 * 60 * 60 * 24));
        if (diffD === 1) {
          streak++;
          prevDate = d;
        } else if (diffD > 1) {
          break;
        }
      }
    }
    return streak;
  };
  const streakDays = calculateStreak();
  const certificatesCount = Math.floor(completedSessionsCount / 10);

  const getProgressBySubject = () => {
    if (completedActivityRecords.length === 0) return [];

    const subjectCounts = completedActivityRecords.reduce((acc: Record<string, number>, curr) => {
      acc[curr.subject] = (acc[curr.subject] || 0) + 1;
      return acc;
    }, {});

    return Object.entries(subjectCounts).map(([subject, count]) => {
      const progress = Math.min(Math.round((count / 10) * 100), 100);
      return { subject, count, progress };
    });
  };
  const subjectProgressList = getProgressBySubject();

  const scienceMatchesCount = completedActivityRecords.filter(r => {
    const s = r.subject.toLowerCase();
    return s.includes('math') || s.includes('phys') || s.includes('sci') || s.includes('رياضيات') || s.includes('فيزياء') || s.includes('علوم');
  }).length;

  const languageMatchesCount = completedActivityRecords.filter(r => {
    const s = r.subject.toLowerCase();
    return s.includes('lang') || s.includes('english') || s.includes('french') || s.includes('arab') || s.includes('إنجليز') || s.includes('فرنس') || s.includes('عربي') || s.includes('لغ');
  }).length;

  const achievements = [
    {
      id: 'first-class',
      icon: PhVideoCamera,
      label: t('First Class', 'أول حصة', '1er cours'),
      description: t(
        'Join your first live classroom or complete a tutoring session.',
        'ادخل حصتك المباشرة الأولى أو أكمل أول درس مع أستاذ.',
        'Rejoignez votre premier cours en direct.'
      ),
      current: Math.min(completedSessionsCount, 1),
      target: 1,
      earned: completedSessionsCount >= 1,
      accent: 'brand' as const,
      ctaLabel: t('Go to Schedule', 'عرض المواعيد', 'Voir le planning'),
      onAction: () => { setSelectedAchievementId(null); switchTab('schedule'); },
    },
    {
      id: 'daily-streak',
      icon: PhFire,
      label: t('Daily Streak', 'سلسلة يومية', 'Série active'),
      description: t(
        'Attend or complete at least one lesson today to ignite your learning streak.',
        'احضر أو أكمل حصة واحدة اليوم لتفعيل سلسلتك التعليمية اليومية.',
        'Suivez un cours aujourd\'hui pour lancer votre série.'
      ),
      current: Math.min(streakDays, 1),
      target: 1,
      earned: streakDays >= 1,
      accent: 'amber' as const,
      ctaLabel: t('Book a Session', 'احجز حصة الآن', 'Réserver un cours'),
      onAction: () => { setSelectedAchievementId(null); switchTab('home'); },
    },
    {
      id: 'quick-learner',
      icon: PhLightbulb,
      label: t('Quick Learner', 'متعلم نشيط', 'Apprenant actif'),
      description: t(
        'Attend or complete 3 live sessions across any subject.',
        'احضر أو أكمل 3 حصص تعليمية في أي مادة.',
        'Participez à 3 cours en direct.'
      ),
      current: Math.min(completedSessionsCount, 3),
      target: 3,
      earned: completedSessionsCount >= 3,
      accent: 'brand' as const,
      ctaLabel: t('Explore Tutors', 'تصفح الأساتذة', 'Explorer les profs'),
      onAction: () => { setSelectedAchievementId(null); switchTab('home'); },
    },
    {
      id: 'science-ace',
      icon: PhTrophy,
      label: t('STEM Ace', 'بطل العلوم', 'As des sciences'),
      description: t(
        'Attend or complete a Mathematics, Physics, or Science session.',
        'احضر أو أكمل حصة في الرياضيات أو الفيزياء أو العلوم.',
        'Suivez un cours de mathématiques, physique ou sciences.'
      ),
      current: Math.min(scienceMatchesCount, 1),
      target: 1,
      earned: scienceMatchesCount >= 1,
      accent: 'amber' as const,
      ctaLabel: t('Browse Subjects', 'تصفح التخصصات', 'Voir les matières'),
      onAction: () => { setSelectedAchievementId(null); switchTab('home'); },
    },
    {
      id: 'polyglot',
      icon: PhTranslate,
      label: t('Polyglot', 'متعدد اللغات', 'Polyglotte'),
      description: t(
        'Attend or complete a foreign or native language session.',
        'احضر أو أكمل حصة في إحدى اللغات (عربية، إنجليزية، فرنسية...).',
        'Suivez un cours de langue.'
      ),
      current: Math.min(languageMatchesCount, 1),
      target: 1,
      earned: languageMatchesCount >= 1,
      accent: 'brand' as const,
      ctaLabel: t('Browse Languages', 'تصفح اللغات', 'Voir les langues'),
      onAction: () => { setSelectedAchievementId(null); switchTab('home'); },
    },
    {
      id: 'ten-sessions',
      icon: PhStar,
      label: t('10 Sessions', '10 حصص', '10 Cours'),
      description: t(
        'Reach 10 attended or completed sessions to earn your first Teach Me certificate.',
        'أتم 10 حصص تعليمية لتحصل على أول شهادة إنجاز من علمني.',
        'Complétez 10 cours pour obtenir votre premier certificat.'
      ),
      current: Math.min(completedSessionsCount, 10),
      target: 10,
      earned: completedSessionsCount >= 10,
      accent: 'amber' as const,
      ctaLabel: t('View Schedule', 'عرض جدولي', 'Mon planning'),
      onAction: () => { setSelectedAchievementId(null); switchTab('schedule'); },
    },
  ];
  const selectedAchievement = achievements.find(a => a.id === selectedAchievementId) || null;

  // Normalize teacher registration categories to Student catalog category IDs
  const normalizeTutorCategoryToId = (rawCategory?: string): string[] => {
    const c = (rawCategory || '').trim().toLowerCase();
    if (!c) return [];
    const ids: string[] = [];
    if (c.includes('school') || c.includes('المدرسي') || c.includes('elementary') || c.includes('middle') || c.includes('high')) ids.push('school');
    if (c.includes('university') || c.includes('الجامعي') || c.includes('science') || c.includes('engineering') || c.includes('business') || c.includes('health') || c.includes('medicine') || c.includes('law')) ids.push('university');
    if (c.includes('digital') || c.includes('creative') || c.includes('arts') || c.includes('music') || c.includes('design') || c.includes('programming')) ids.push('digital');
    if (c.includes('technology') || c.includes('finance') || c.includes('fintech') || c.includes('accounting') || c.includes('business')) ids.push('technology');
    if (c.includes('language') || c.includes('لغات')) ids.push('languages');
    if (c.includes('personal') || c.includes('development') || c.includes('life') || c.includes('health')) ids.push('personal');
    if (ids.length === 0) ids.push(c);
    return ids;
  };

  const normalizeMatchText = (text: string): string =>
    text
      .trim()
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[ًٌٍَُِّْ]/g, '');

  const isDirectSubjectNameMatch = (tutorSubject: string, targetSubject: Subject): boolean => {
    if (!tutorSubject || !targetSubject) return false;
    const s = normalizeMatchText(tutorSubject);
    const subName = normalizeMatchText(targetSubject.name);
    const subNameAr = normalizeMatchText(targetSubject.nameAr || '');

    const cleanS = s.replace(/language|لغه|اللغه/gi, '').trim();
    const cleanSubName = subName.replace(/language/gi, '').trim();
    const cleanSubNameAr = subNameAr.replace(/لغه|اللغه/gi, '').trim();

    return (
      s === subName ||
      (subNameAr !== '' && s === subNameAr) ||
      s.includes(subName) ||
      subName.includes(s) ||
      (subNameAr !== '' && (s.includes(subNameAr) || subNameAr.includes(s))) ||
      (cleanS.length >= 3 && (cleanSubName.includes(cleanS) || cleanS.includes(cleanSubName))) ||
      (cleanS.length >= 3 && cleanSubNameAr.length >= 3 && (cleanSubNameAr.includes(cleanS) || cleanS.includes(cleanSubNameAr)))
    );
  };

  const isLevelMatch = (tutorSubject: string, targetLevel: Level): boolean => {
    if (!tutorSubject || !targetLevel) return false;
    const s = normalizeMatchText(tutorSubject);
    const lName = normalizeMatchText(targetLevel.name);
    const lNameAr = normalizeMatchText(targetLevel.nameAr || '');
    if (s.length < 2) return false;
    return (
      s === lName ||
      (lNameAr !== '' && s === lNameAr) ||
      lName.includes(s) ||
      s.includes(lName) ||
      (lNameAr !== '' && (lNameAr.includes(s) || s.includes(lNameAr)))
    );
  };

  const isGenericLevel = (levelId: string): boolean =>
    /^(elementary|middle)-grade-\d+$/.test(levelId) ||
    /-(beginner|intermediate|advanced|pro|expert|general|a1|a2|b1|b2|c1|c2)$/.test(levelId);

  const isSubjectMatch = (tutorSubject: string, targetSubject: Subject): boolean => {
    if (!tutorSubject || !targetSubject) return false;
    if (isDirectSubjectNameMatch(tutorSubject, targetSubject)) return true;

    // Match if tutorSubject matches any specific level/course under this targetSubject (e.g. "Python" -> Programming & Development)
    const subLevels = getLevelsBySubject(targetSubject.id);
    if (subLevels.some(lvl => isLevelMatch(tutorSubject, lvl))) {
      return true;
    }

    const s = normalizeMatchText(tutorSubject);
    // School-stage curriculum subjects (Mathematics, Physics, Chemistry, Biology, Arabic, French, English, History, Computer Science)
    if (targetSubject.categoryId === 'school') {
      const schoolCore = ['math', 'physics', 'chemistry', 'biology', 'arabic', 'french', 'english', 'history', 'geography', 'computer', 'islamic', 'philosophy', 'calculus', 'algebra', 'geometry', 'رياضيات', 'فيزياء', 'كيمياء', 'علوم', 'عربيه', 'فرنسيه', 'انجليزيه', 'تاريخ', 'جغرافيا', 'فلسفه'];
      if (schoolCore.some(k => s.includes(k))) return true;
    }

    // Technology & Finance subjects (Finance, Accounting, Economics, FinTech)
    if (targetSubject.categoryId === 'technology') {
      const techFinCore = ['finance', 'accounting', 'economics', 'fintech', 'blockchain', 'trading', 'banking', 'ماليه', 'محاسبه', 'اقتصاد', 'تداول'];
      if (techFinCore.some(k => s.includes(k))) return true;
    }

    return false;
  };

  const doesTutorMatchSubject = (tutor: Tutor, targetSubject: Subject): boolean => {
    const tutorSubjects = parseSubjects(tutor.subjects);
    if (tutorSubjects.length > 0) {
      return tutorSubjects.some(ts => isSubjectMatch(ts, targetSubject));
    }
    // Only fall back to parent category when the tutor has not listed any specific subjects
    const catIds = normalizeTutorCategoryToId(tutor.category);
    return catIds.includes(targetSubject.categoryId);
  };

  const doesTutorMatchLevel = (tutor: Tutor, targetLevel: Level, parentSubject?: Subject | null): boolean => {
    const tutorSubjects = parseSubjects(tutor.subjects);
    if (tutorSubjects.length === 0) {
      return parentSubject ? doesTutorMatchSubject(tutor, parentSubject) : true;
    }
    // 1. Direct match on this specific level/course (e.g. "Python" matches "Python Programming")
    if (tutorSubjects.some(ts => isLevelMatch(ts, targetLevel))) {
      return true;
    }
    // 2. For generic grades/proficiency levels (Grade 1-5, A1-C2, Beginner-Pro), parent subject match applies
    if (parentSubject && isGenericLevel(targetLevel.id)) {
      return doesTutorMatchSubject(tutor, parentSubject);
    }
    // 3. If the tutor registered the broad parent subject itself (e.g. "Programming & Development"), match its courses
    if (parentSubject && tutorSubjects.some(ts => isDirectSubjectNameMatch(ts, parentSubject))) {
      return true;
    }
    return false;
  };

  const getSubjectTutorCount = (sub: Subject): number => {
    return tutorsList.filter(tut => doesTutorMatchSubject(tut, sub)).length;
  };

  const getSubjectMinPrice = (sub: Subject): number => {
    const matched = tutorsList.filter(tut => doesTutorMatchSubject(tut, sub));
    if (matched.length === 0) return sub.minPrice || 15;
    return Math.min(...matched.map(tut => tut.hourlyRate));
  };

  const getLevelTutorCount = (level: Level): number => {
    return tutorsList.filter(tut => doesTutorMatchLevel(tut, level, selectedSubject)).length;
  };

  const getLevelPrice = (level: Level): number => {
    const matched = tutorsList.filter(tut => doesTutorMatchLevel(tut, level, selectedSubject));
    if (matched.length > 0) {
      return Math.min(...matched.map(tut => tut.hourlyRate));
    }
    return level.price;
  };

  useEffect(() => {
    localStorage.setItem('tm_theme', themeMode);
    document.body.classList.toggle('theme-dark', themeMode === 'dark');
  }, [themeMode]);

  // Dark mode belongs to the student shell only; do not leak it into other roles after logout
  useEffect(() => () => { document.body.classList.remove('theme-dark'); }, []);

  const nav = (s: Screen) => setScreen(s);

  const confirmBooking = async () => {
    if (bookingInFlightRef.current) return;
    if (!selectedTutor || selectedSlots.length === 0) return;
    bookingInFlightRef.current = true;
    setIsBooking(true);
    try {
      const subjectName = selectedLevel
        ? (trL(language, selectedLevel.name, selectedLevel.nameAr))
        : (selectedTutor.subjects[0] || t('Private lesson', 'حصة خصوصية'));
      
      const result = await addSessionsRemote(selectedTutor.id, subjectName, selectedSlots);
      if (!result.ok) {
        setBookingError(t(
          `Schedule conflict or insufficient credits. Please review your balance and booking slots.`,
          `تعارض في المواعيد أو رصيد غير كاف. يرجى مراجعة رصيدك والمواعيد المحددة.`
        ));
        nav('booking');
        return;
      }
      setLastBooking(result.sessions);
      setSelectedSlots([]);
      setBookingError(null);
      void refreshStudentBookings();
      nav('success');
    } finally {
      bookingInFlightRef.current = false;
      setIsBooking(false);
    }
  };

  const openReview = (session: { id: string; tutor: string; subject: string; date: string; time?: string }) => {
    const existing = reviewsBySession[session.id];
    setReviewTarget(session);
    setReviewStars(existing?.rating || 0);
    setReviewHover(0);
    setReviewMessage(existing?.message || '');
  };

  const submitReview = async () => {
    if (!reviewTarget || reviewStars === 0) return;
    const next = {
      ...reviewsBySession,
      [reviewTarget.id]: {
        rating: reviewStars,
        message: reviewMessage.trim(),
      },
    };
    setReviewsBySession(next);
    localStorage.setItem('tm_session_reviews', JSON.stringify(next));

    const sess = bookedSessions.find(s => s.id === reviewTarget.id);
    const resolvedTutorId = sess?.tutorId;

    if (resolvedTutorId && isValidUuid(resolvedTutorId) && isValidUuid(user.id)) {
      try {
        const { error } = await supabase
          .from('reviews')
          .upsert(
            {
              tutor_id: resolvedTutorId,
              student_id: user.id,
              session_id: isValidUuid(reviewTarget.id) ? reviewTarget.id : null,
              rating: Math.max(1, Math.min(5, Math.round(reviewStars))),
              comment: reviewMessage.trim().slice(0, 1000) || null,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'tutor_id,student_id' }
          );
        if (error) {
          console.error('Failed to save review:', error.message);
        } else {
          void fetchApprovedTutors();
        }
      } catch (err) {
        console.error('Exception saving review:', err);
      }
    }

    setReviewTarget(null);
    setReviewStars(0);
    setReviewHover(0);
    setReviewMessage('');
  };

  const switchTab = (n: 'home' | 'dashboard' | 'schedule' | 'profile') => {
    setActiveNav(n);
    setScreen('home');
    setShowNotifications(false);
    setSelectedSubject(null);
    setSelectedCategory(null);
    setSelectedLevel(null);
  };

  const openNotifications = () => {
    if (screen === 'home' && activeNav === 'home') {
      setShowNotifications(true);
    } else {
      switchTab('home');
      setTimeout(() => setShowNotifications(true), 50);
    }
  };

  const desktopNavEndSlot = (
    <>
      <button
        type="button"
        onClick={() => nav('packages')}
        aria-label={t(`Credits: ${creditBalance}`, `الرصيد: ${creditBalance}`, `Crédits : ${creditBalance}`)}
        className="h-9 px-3 rounded-full tm-soft-pill inline-flex items-center gap-1.5 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        <PhWallet size={16} weight="duotone" className="text-[#2563EB] shrink-0" />
        <span className="tm-ink text-xs font-extrabold tabular-nums leading-none">{creditBalance}</span>
        <span className="tm-ink-muted text-[11px] font-bold leading-none">
          {t('cr', 'رصيد', 'cr')}
        </span>
      </button>
      <button
        type="button"
        onClick={openNotifications}
        className="relative w-10 h-10 rounded-full tm-surface-subtle hover:brightness-95 dark:hover:brightness-110 active:scale-95 transition-transform duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
        aria-label={t('Notifications', 'الإشعارات', 'Notifications')}
      >
        <PhBell size={20} weight="regular" className="tm-ink" />
        {unreadNotifCount > 0 && (
          <span className="absolute top-1.5 end-1.5 min-w-[15px] h-[15px] px-1 bg-[#F59E0B] text-[#091747] text-[9.5px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-[var(--tm-surface)]">
            {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => switchTab('profile')}
        aria-label={t('Profile', 'الملف', 'Profil')}
        className="w-10 h-10 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 transition-transform duration-150 rounded-full flex items-center justify-center text-white text-sm font-bold select-none ring-2 ring-[var(--tm-border)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
      >
        {studentName.charAt(0).toUpperCase()}
      </button>
    </>
  );

  // Clear the tapped-tile highlight whenever the user comes back to a tile grid
  useEffect(() => {
    if (screen === 'home' || screen === 'categories') setActiveCategoryCard('');
  }, [screen]);

  const openCategory = (cat: Category) => {
    setActiveCategoryCard(cat.id);
    setSelectedCategory(cat);
    nav('subjects');
  };

  const getSubjectLevels = (subject: Subject): Level[] => {
    const found = getLevelsBySubject(subject.id);
    if (found.length > 0) return found;
    return [{
      id: `${subject.id}-general`,
      subjectId: subject.id,
      name: subject.name,
      nameAr: subject.nameAr,
      price: subject.minPrice,
      tutorCount: subject.tutorCount,
      isPopular: true,
    }];
  };

  const q = searchQuery.trim().toLowerCase();

  const liveApprovedTutors = tutorsList.filter(tut => tut.isLive && tut.activeSessionUrl);

  const filteredTutors = (() => {
    const activeList = tutorsList.length > 0 ? tutorsList : tutors;
    let list = activeList.filter(tut => {
      const tutorSubjects = parseSubjects(tut.subjects);
      const tutorCategory = (tut.category || '').trim().toLowerCase();
      const matchesSubject = selectedLevel
        ? doesTutorMatchLevel(tut, selectedLevel, selectedSubject)
        : !selectedSubject || doesTutorMatchSubject(tut, selectedSubject);
      const matchesCategoryOnly =
        selectedSubject || !selectedCategory
          ? true
          : normalizeTutorCategoryToId(tut.category).includes(selectedCategory.id) ||
            tutorCategory.includes(selectedCategory.name.toLowerCase());
      const matchesSpecialty =
        specialtyFilter === 'all' ||
        (specialtyFilter === 'live' && Boolean(tut.isLive && tut.activeSessionUrl)) ||
        tutorCategory === specialtyFilter.toLowerCase() ||
        tutorSubjects.some(s => s.trim().toLowerCase() === specialtyFilter.toLowerCase());
      const matchesQuery = !q ||
        tut.name.toLowerCase().includes(q) ||
        (tut.nameAr && tut.nameAr.toLowerCase().includes(q)) ||
        tutorCategory.includes(q) ||
        (tut.bio && tut.bio.toLowerCase().includes(q)) ||
        tutorSubjects.some(s => s.toLowerCase().includes(q));
      return matchesSubject && matchesCategoryOnly && matchesSpecialty && matchesQuery;
    });
    if (filterType === 'Price') list = [...list].sort((a, b) => a.hourlyRate - b.hourlyRate);
    if (filterType === 'Experience') list = [...list].sort((a, b) => b.experienceYears - a.experienceYears);
    if (filterType === 'Top Rated') list = [...list].sort((a, b) => Number(Boolean(b.isLive)) - Number(Boolean(a.isLive)) || (b.rating ?? 0) - (a.rating ?? 0));
    return list;
  })();

  const filteredCategories = categories.filter(cat =>
    q && (
      cat.name.toLowerCase().includes(q) ||
      cat.nameAr.toLowerCase().includes(q)
    )
  );

  const filteredSubjects = subjects.filter(subject =>
    q && (
      subject.name.toLowerCase().includes(q) ||
      subject.nameAr.toLowerCase().includes(q)
    )
  );

  const toggleFav = (id: string) =>
    setFavorites(f => f.includes(id) ? f.filter(x => x !== id) : [...f, id]);

  const openConversationChat = (conv: ConversationSummary) => {
    const matched = tutorsList.find(tut => tut.user_id === conv.tutor_id || tut.id === conv.tutor_id);
    const tutorForChat: Tutor = matched || {
      id: conv.tutor_id,
      user_id: conv.tutor_id,
      name: conv.participantName || t('Tutor', 'أستاذ', 'Professeur'),
      nameAr: conv.participantName || t('Tutor', 'أستاذ', 'Professeur'),
      bio: '',
      bioAr: '',
      subjects: [],
      hourlyRate: 0,
      rating: null,
      reviewCount: 0,
      studentsCount: 0,
      experienceYears: 0,
      languages: [],
      avatarUrl: conv.participantAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(conv.participantName || 'Tutor')}&background=2563EB&color=fff&size=150`,
      isOnline: false,
      responseTime: null,
      isVerified: false,
      category: '',
      levelId: '',
      schedule: []
    };
    setRealMessages([]);
    setActiveConversationId(conv.id);
    setSelectedTutor(tutorForChat);
    setChatBackScreen('messages');
    nav('chat');
  };

  const sendMessage = async () => {
    if (!chatInput.trim() || !selectedTutor || !user?.id) return;
    const text = chatInput.trim();
    setChatInput('');

    let tutorUserId = selectedTutor.user_id;
    if (!tutorUserId) {
      const { data: tData } = await supabase
        .from('tutors')
        .select('user_id')
        .eq('id', selectedTutor.id)
        .maybeSingle();
      tutorUserId = tData?.user_id;
    }
    const targetReceiverId = tutorUserId || selectedTutor.id;
    if (!targetReceiverId) {
      setChatInput(text);
      return;
    }

    const convId = activeConversationId || await getOrCreateConversation(user.id, targetReceiverId);
    if (!convId) {
      setChatInput(text);
      alert(t(
        'Failed to start conversation. Please try again.',
        'تعذر بدء المحادثة. يرجى المحاولة مرة أخرى.',
        'Impossible de démarrer la conversation. Veuillez réessayer.'
      ));
      return;
    }

    const tempId = `temp-${Date.now()}`;
    const tempMsg: DBMessage = {
      id: tempId,
      conversation_id: convId,
      sender_id: user.id,
      receiver_id: targetReceiverId,
      content: text,
      status: 'sent',
      is_read: false,
      created_at: new Date().toISOString()
    };

    setRealMessages(prev => [...prev, tempMsg]);

    const saved = await sendChatMessage({
      conversationId: convId,
      senderId: user.id,
      receiverId: targetReceiverId,
      content: text
    });

    if (!saved) {
      setRealMessages(prev => prev.filter(m => m.id !== tempId));
      setChatInput(text);
      alert(t(
        'Failed to send message. Please check your connection and try again.',
        'فشل إرسال الرسالة. يرجى التحقق من اتصالك والمحاولة مرة أخرى.',
        'Échec de l\'envoi du message. Veuillez vérifier votre connexion et réessayer.'
      ));
      return;
    }

    setRealMessages(prev => {
      if (prev.some(m => m.id === saved.id)) {
        return prev.filter(m => m.id !== tempId);
      }
      return prev.map(m => (m.id === tempId ? saved : m));
    });
    void loadStudentConversations(false);
  };

  const renderActiveScreen = () => {
  if (activeNav === 'dashboard') {
    const earnedCount = achievements.filter(a => a.earned).length;
    const overallProgressPct = achievements.length > 0
      ? Math.round((earnedCount / achievements.length) * 100)
      : 0;
    const ringRadius = 36;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringDashOffset = dashboardAnimated
      ? ringCircumference * (1 - overallProgressPct / 100)
      : ringCircumference;
    return (
      <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
        <header className="tm-glass-bar backdrop-blur-md border-b px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center justify-between gap-3 lg:px-8 xl:px-10 lg:py-4">
          <h1 className="text-[20px] font-extrabold tm-ink leading-tight text-start">
            {t('My Progress', 'تقدمي الدراسي', 'Mes progrès')}
          </h1>
          <span className="text-xs font-bold tm-brand-text tm-surface-subtle border tm-border px-3 py-1 rounded-full tabular-nums">
            {earnedCount}/{achievements.length} {t('Unlocked', 'إنجاز', 'Succès')}
          </span>
        </header>

        <div key="dashboard" className={`flex-1 overflow-y-auto pb-28 px-5 pt-6 space-y-7 lg:px-8 xl:px-10 lg:pt-6 lg:pb-8 lg:space-y-6 ${isFirstTabVisit ? 'tm-stagger' : ''}`}>
          {/* Top Progress Hero Card: Animated SVG Progress Ring + 2x2 / 1x4 Metrics */}
          <section className="tm-surface rounded-[22px] border tm-border overflow-hidden">
            <div className="p-5 flex items-center gap-4 border-b tm-border">
              <div className="relative w-[88px] h-[88px] shrink-0 flex items-center justify-center">
                <svg className="w-[88px] h-[88px] -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
                  <circle
                    cx="44"
                    cy="44"
                    r={ringRadius}
                    fill="none"
                    stroke="#DBEAFE"
                    strokeWidth="8"
                    className="dark:stroke-blue-950/80"
                  />
                  <circle
                    cx="44"
                    cy="44"
                    r={ringRadius}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    className="tm-ring-progress"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center">
                  <CountUpText
                    value={overallProgressPct}
                    suffix="%"
                    className="text-[19px] font-extrabold tm-ink tabular-nums"
                  />
                </span>
              </div>
              <div className="min-w-0 flex-1 text-start">
                <p className="text-xs font-bold tm-brand-text uppercase tracking-wide">
                  {t('Learning Goal', 'هدف التعلم', 'Objectif d\'apprentissage')}
                </p>
                <h2 className="text-[18px] font-extrabold tm-ink leading-snug mt-0.5">
                  {overallProgressPct >= 100
                    ? t('All Milestones Completed!', 'أكملت جميع الإنجازات!', 'Tous les objectifs atteints !')
                    : t('Keep Up Your Momentum', 'واصل تقدمك الدراسي', 'Gardez le rythme')}
                </h2>
                <p className="text-xs tm-ink-muted mt-1 leading-relaxed">
                  {earnedCount}/{achievements.length} {t('achievements unlocked', 'إنجازات مكتملة', 'succès débloqués')} · {fmtNumber(language, completedSessionsCount)} {t('sessions', 'حصص', 'cours')}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:gap-4 lg:p-4">
              {[
                {
                  label: t('Sessions Done', 'الحصص المنجزة', 'Cours suivis'),
                  value: <CountUpText value={completedSessionsCount} format={(n) => fmtNumber(language, n)} />,
                  Icon: PhBookOpenText,
                  active: completedSessionsCount > 0,
                  amber: false,
                  flicker: false,
                  onClick: () => switchTab('schedule'),
                },
                {
                  label: t('Hours Learned', 'ساعات التعلم', 'Heures apprises'),
                  value: <CountUpText value={hoursLearned} format={(n) => fmtUnit(language, n, 'hour')} />,
                  Icon: PhClock,
                  active: hoursLearned > 0,
                  amber: false,
                  flicker: false,
                  onClick: () => setSelectedAchievementId('quick-learner'),
                },
                {
                  label: t('Daily Streak', 'السلسلة اليومية', 'Série active'),
                  value: <CountUpText value={streakDays} format={(n) => fmtUnit(language, n, 'day')} />,
                  Icon: PhFire,
                  active: streakDays > 0,
                  amber: true,
                  flicker: streakDays > 0,
                  onClick: () => setSelectedAchievementId('daily-streak'),
                },
                {
                  label: t('Certificates', 'الشهادات', 'Certificats'),
                  value: <CountUpText value={certificatesCount} format={(n) => fmtNumber(language, n)} />,
                  Icon: PhCertificate,
                  active: certificatesCount > 0,
                  amber: true,
                  flicker: false,
                  onClick: () => setSelectedAchievementId('ten-sessions'),
                },
              ].map(({ label, value, Icon, active, amber, flicker, onClick }, idx) => (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  className={`p-4.5 text-start transition-colors hover:bg-[var(--tm-surface-subtle)]/50 active:scale-[0.98] lg:bg-[var(--tm-surface)] lg:rounded-[20px] lg:border lg:border-[var(--tm-border)] lg:p-5 ${
                    idx < 2 ? 'border-b md:border-b-0 tm-border' : ''
                  } ${idx % 2 === 0 ? 'border-e tm-border' : ''} ${idx === 1 ? 'md:border-e tm-border' : ''}`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <Icon
                      size={22}
                      weight={active ? 'fill' : 'regular'}
                      className={`${active ? (amber ? 'text-[#F59E0B]' : 'tm-brand-text') : 'tm-ink-muted'} ${flicker ? 'tm-flame-flicker' : ''}`}
                    />
                    {active && <span className={`w-2 h-2 rounded-full ${amber ? 'bg-[#F59E0B]' : 'bg-[#2563EB]'}`} />}
                  </div>
                  <p className="text-[22px] font-extrabold tm-ink leading-tight tabular-nums">{value}</p>
                  <p className="text-xs font-medium tm-ink-muted mt-1">{label}</p>
                </button>
              ))}
            </div>
          </section>

          <div className="space-y-7 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
            {/* Progress by Subject */}
            <section className="lg:col-span-5">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="font-extrabold tm-ink text-[17px] inline-flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                <span>{t('Progress by Subject', 'التقدم حسب المادة', 'Progrès par matière')}</span>
              </h2>
            </div>

            <div className="tm-surface rounded-[22px] border tm-border p-5">
              {subjectProgressList.length === 0 ? (
                <div className="py-4 text-center flex flex-col items-center">
                  <PhBookOpenText size={28} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">
                    {t('No attended sessions yet', 'لا يوجد تقدم مسجل بعد', 'Aucun progrès enregistré')}
                  </p>
                  <p className="text-xs tm-ink-muted mt-1 max-w-[260px] leading-relaxed">
                    {t(
                      'Join or complete your first session to unlock subject progress and achievements automatically.',
                      'ادخل أو أكمل حصتك الأولى لتتفعل إحصائيات المواد والإنجازات تلقائيا.',
                      'Rejoignez votre premier cours pour débloquer votre progression.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => switchTab('home')}
                    className="mt-4 h-10 px-5 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 transition-transform duration-150 text-white text-xs font-bold select-none"
                  >
                    {t('Explore Tutors', 'تصفح الأساتذة', 'Explorer les profs')}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {subjectProgressList.map(({ subject, count, progress }, idx) => (
                    <button
                      key={subject}
                      type="button"
                      onClick={() => {
                        setSearchQuery(subject);
                        switchTab('home');
                        nav('tutors');
                      }}
                      className="w-full text-start active:opacity-80 transition-opacity"
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                        <span className="font-bold tm-ink truncate">{subject}</span>
                        <span className="font-bold tm-brand-text tabular-nums shrink-0">
                          {count}/10 · <CountUpText value={progress} suffix="%" />
                        </span>
                      </div>
                      <div className="h-2.5 tm-surface-subtle rounded-full overflow-hidden">
                        <div
                          className="h-full w-full bg-[#2563EB] rounded-full origin-left rtl:origin-right transition-transform duration-[650ms] [transition-timing-function:var(--tm-ease-quint)]"
                          style={{
                            transform: `scaleX(${dashboardAnimated ? Math.max(0, Math.min(1, progress / 100)) : 0})`,
                            transitionDelay: `${idx * 70}ms`,
                          }}
                        />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

            {/* Interactive Connected Achievements Grid */}
            <section className="pb-2 lg:col-span-7">
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="font-extrabold tm-ink text-[17px] inline-flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                  <span>{t('Achievements', 'الإنجازات', 'Réussites')}</span>
                </h2>
                <span className="text-xs font-bold tm-ink-muted tabular-nums">
                  {earnedCount} / {achievements.length}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 lg:grid-cols-3 lg:gap-4">
                {achievements.map((ach, idx) => {
                const Icon = ach.icon;
                const pct = Math.min(100, Math.round((ach.current / ach.target) * 100));
                const isAmber = ach.accent === 'amber';
                return (
                  <button
                    key={ach.id}
                    type="button"
                    onClick={() => setSelectedAchievementId(ach.id)}
                    style={ach.earned ? { animationDelay: `${idx * 90}ms` } : undefined}
                    className={`tm-card-interactive relative rounded-[20px] p-4 text-center border flex flex-col items-center justify-center gap-2 transition-colors select-none ${
                      ach.earned
                        ? isAmber
                          ? 'tm-surface border-amber-500/45 bg-amber-500/[0.04] tm-badge-pop'
                          : 'tm-surface border-[#2563EB]/45 bg-[#2563EB]/[0.04] tm-badge-pop'
                        : 'tm-surface tm-border opacity-90'
                    }`}
                  >
                    {ach.earned && (
                      <PhCheckCircle
                        size={16}
                        weight="fill"
                        className="absolute top-3 end-3 text-emerald-500"
                      />
                    )}
                    <Icon
                      size={26}
                      weight={ach.earned ? 'fill' : 'regular'}
                      className={
                        ach.earned
                          ? isAmber
                            ? 'text-[#F59E0B]'
                            : 'tm-brand-text'
                          : 'tm-ink-muted'
                      }
                    />
                    <p className={`text-xs font-bold leading-snug ${ach.earned ? 'tm-ink' : 'tm-ink-muted'}`}>
                      {ach.label}
                    </p>
                    {ach.earned ? (
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        {t('Unlocked', 'مكتمل', 'Débloqué')}
                      </span>
                    ) : (
                      <div className="w-full space-y-1 pt-0.5">
                        <div className="h-1.5 w-full tm-surface-subtle rounded-full overflow-hidden">
                          <div
                            className="h-full w-full bg-[#2563EB] rounded-full origin-left rtl:origin-right transition-transform duration-[650ms] [transition-timing-function:var(--tm-ease-quint)]"
                            style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})` }}
                          />
                        </div>
                        <p className="text-[10px] font-bold tm-ink-muted tabular-nums">
                          {ach.current} / {ach.target}
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
              </div>
            </section>
          </div>
        </div>

        {/* Achievement Detail Interactive Sheet */}
        {selectedAchievement && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 lg:items-center lg:p-6">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setSelectedAchievementId(null)} />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={selectedAchievement.label}
              className="relative w-full max-w-sm tm-surface rounded-t-[28px] sm:rounded-[26px] border-t sm:border tm-border p-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl text-center space-y-4 tm-sheet-rise lg:max-w-lg lg:rounded-[28px] lg:border lg:pb-6"
            >
              <div className="w-10 h-1 rounded-full bg-[var(--tm-border)] mx-auto lg:hidden" />
              <div className="flex justify-center pt-1">
                {(() => {
                  const AchIcon = selectedAchievement.icon;
                  return (
                    <AchIcon
                      size={44}
                      weight={selectedAchievement.earned ? 'fill' : 'regular'}
                      className={
                        selectedAchievement.earned
                          ? selectedAchievement.accent === 'amber'
                            ? 'text-[#F59E0B]'
                            : 'tm-brand-text'
                          : 'tm-ink-muted'
                      }
                    />
                  );
                })()}
              </div>
              <div>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-bold px-3 py-1 rounded-full mb-2 ${
                    selectedAchievement.earned
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'tm-surface-subtle tm-ink-muted border tm-border'
                  }`}
                >
                  {selectedAchievement.earned
                    ? t('Achievement Unlocked', 'إنجاز مكتمل', 'Succès débloqué')
                    : t('In Progress', 'قيد التقدم', 'En cours')}
                </span>
                <h3 className="text-lg font-extrabold tm-ink">{selectedAchievement.label}</h3>
                <p className="text-xs tm-ink-muted mt-1.5 leading-relaxed">{selectedAchievement.description}</p>
              </div>

              <div className="tm-surface-subtle rounded-2xl p-3.5 border tm-border space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="tm-ink-muted">{t('Progress', 'التقدم', 'Progrès')}</span>
                  <span className="tm-brand-text tabular-nums">
                    {selectedAchievement.current} / {selectedAchievement.target}
                  </span>
                </div>
                <div className="h-2.5 tm-surface rounded-full overflow-hidden">
                  <div
                    className={`h-full w-full rounded-full origin-left rtl:origin-right transition-transform duration-[650ms] [transition-timing-function:var(--tm-ease-quint)] ${
                      selectedAchievement.earned ? 'bg-emerald-500' : 'bg-[#2563EB]'
                    }`}
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, selectedAchievement.current / selectedAchievement.target))})`,
                    }}
                  />
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedAchievementId(null)}
                  className="flex-1 h-11 rounded-full tm-surface-subtle border tm-border tm-ink text-xs font-bold active:scale-95 transition-transform"
                >
                  {t('Close', 'إغلاق', 'Fermer')}
                </button>
                {!selectedAchievement.earned && (
                  <button
                    type="button"
                    onClick={selectedAchievement.onAction}
                    className="flex-1 h-11 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold active:scale-95 transition-transform"
                  >
                    {selectedAchievement.ctaLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (activeNav === 'schedule') {
    const today = new Date();
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay());
    const dayLabels =
      language === 'ar'
        ? ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']
        : language === 'fr'
        ? ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
        : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const sessionDates = new Set(bookedSessions.map(s => (s.date || '').slice(0, 10)));
    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const isToday =
        d.getFullYear() === today.getFullYear() &&
        d.getMonth() === today.getMonth() &&
        d.getDate() === today.getDate();
      return { dateObj: d, iso, label: dayLabels[i], num: d.getDate(), isToday, hasSession: sessionDates.has(iso) };
    });

    const selectedDay = weekDays[selectedScheduleDayIdx] || weekDays[today.getDay()];
    const fullDateLabel = selectedDay.dateObj.toLocaleDateString(
      language === 'ar' ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-US',
      { day: 'numeric', month: 'long', year: 'numeric' }
    );
    const headerTitle = selectedDay.isToday
      ? t('Today', 'اليوم', 'Aujourd\'hui')
      : selectedDay.dateObj.toLocaleDateString(
          language === 'ar' ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-US',
          { weekday: 'long' }
        );

    const daySessions = bookedSessions.filter(s => (s.date || '').slice(0, 10) === selectedDay.iso);
    const timelineSessions = daySessions.length > 0 ? daySessions : bookedSessions;
    const featuredSessionId =
      timelineSessions.find(s => s.status === 'live')?.id ||
      timelineSessions.find(s => s.status === 'confirmed')?.id ||
      null;

    return (
      <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden relative">
        <div key="schedule" className={`flex-1 overflow-y-auto pb-36 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] lg:px-8 xl:px-10 lg:pt-6 lg:pb-10 ${isFirstTabVisit ? 'tm-stagger' : ''}`}>
          <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
            <div className="lg:col-span-4 lg:sticky lg:top-6 lg:bg-[var(--tm-surface)] lg:border lg:border-[var(--tm-border)] lg:rounded-[24px] lg:p-6">
              {/* Minimal Editorial Top Header (Matches Reference 99%) */}
              <header className="text-start">
                <p className="text-[13px] font-medium tm-ink-muted">{fullDateLabel}</p>
                <h1 className="text-[28px] font-extrabold tm-ink leading-tight mt-0.5">
                  {headerTitle}
                </h1>
              </header>

              {/* Clean Borderless 7-Day Horizontal Strip */}
              <section className="mt-5 pb-4 lg:pb-0">
            <div className="grid grid-cols-7 gap-0.5">
              {weekDays.map((d, i) => {
                const isSelected = i === selectedScheduleDayIdx;
                return (
                  <SelectChip
                    key={d.iso}
                    selected={isSelected}
                    onClick={() => setSelectedScheduleDayIdx(i)}
                    className="flex flex-col items-center py-1 rounded-2xl select-none"
                  >
                    <span
                      className={`text-[11px] whitespace-nowrap transition-colors ${
                        isSelected ? 'tm-brand-text font-bold' : 'tm-ink-muted font-medium'
                      }`}
                    >
                      {d.label}
                    </span>
                    <span
                      className={`text-[15.5px] font-bold tabular-nums mt-2 leading-none transition-colors ${
                        isSelected ? 'tm-brand-text' : 'tm-ink'
                      }`}
                    >
                      {d.num}
                    </span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-2 transition-colors ${
                        isSelected
                          ? 'bg-[#2563EB]'
                          : d.hasSession
                          ? 'bg-[#2563EB]/35'
                          : 'bg-transparent'
                      }`}
                    />
                  </SelectChip>
                );
              })}
            </div>
              </section>

              <button
                type="button"
                onClick={() => { switchTab('home'); setTimeout(() => nav('tutors'), 50); }}
                className="hidden lg:flex mt-5 w-full h-11 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer select-none"
              >
                <PhPlus size={16} weight="bold" />
                <span>{t('Book a new session', 'حجز حصة جديدة', 'Réserver un cours')}</span>
              </button>
            </div>

            {/* Vertical Timeline Feed */}
            <section className="mt-2 lg:mt-0 lg:col-span-8">
            {timelineSessions.length === 0 ? (
              <div className="space-y-4">
                {/* Timeline Row 1 — Featured Blue Empty State Card */}
                <div className="flex items-stretch gap-3.5">
                  <div className="w-5 shrink-0 flex flex-col items-center">
                    <span className="mt-4 w-5 h-5 rounded-full bg-[var(--tm-canvas)] border-[1.5px] border-[#2563EB] flex items-center justify-center shrink-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
                    </span>
                    <span className="w-[1.5px] flex-1 bg-[#2563EB]/30 mt-2 rounded-full min-h-[28px]" />
                  </div>
                  <div className="flex-1 min-w-0 bg-[#2563EB] text-white rounded-[22px] p-4 shadow-[0_14px_30px_rgba(37,99,235,0.26)] text-start">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="font-bold text-[15.5px] leading-snug">
                        {t('No scheduled sessions', 'لا توجد حصص مجدولة')}
                      </h2>
                      <span className="text-xs text-white/80 font-medium shrink-0">
                        {selectedDay.isToday ? t('Today', 'اليوم', 'Aujourd\'hui') : selectedDay.label}
                      </span>
                    </div>
                    <p className="text-xs text-white/85 mt-1.5 leading-relaxed lg:max-w-[68ch]">
                      {t(
                        'Book a session with your favorite tutor and it will appear right here on your timeline.',
                        'احجز حصتك مع أستاذك المفضل لتظهر مباشرة في جدولك الزمني.',
                        'Réservez un cours avec votre professeur pour le voir ici.'
                      )}
                    </p>
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <div className="flex items-center -space-x-2 rtl:space-x-reverse">
                        {tutorsList.slice(0, 3).map(tut => (
                          <img
                            key={tut.id}
                            src={tut.avatarUrl}
                            alt={tut.name}
                            className="w-8 h-8 rounded-full object-cover border-2 border-[#2563EB]"
                            onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(tut.name)}&background=1D4ED8&color=fff&size=80`; }}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => { switchTab('home'); nav('tutors'); }}
                        aria-label={t('Book a session', 'حجز حصة', 'Réserver')}
                        className="w-10 h-10 rounded-[14px] bg-white text-[#2563EB] flex items-center justify-center shadow-sm active:scale-95 transition-transform shrink-0"
                      >
                        <PhPlus size={20} weight="bold" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Timeline Row 2 — Calm Secondary Item */}
                <div className="flex items-stretch gap-3.5">
                  <div className="w-5 shrink-0 flex flex-col items-center">
                    <span className="mt-4 w-3 h-3 rounded-full bg-[var(--tm-canvas)] border-[2px] border-[#2563EB] shrink-0" />
                  </div>
                  <div className="flex-1 min-w-0 tm-surface rounded-[18px] border px-4 py-3.5 text-start">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-bold tm-ink text-[14.5px]">
                        {t('Completed Sessions', 'الحصص المكتملة', 'Cours terminés')}
                      </p>
                      <span className="text-xs tm-ink-muted tabular-nums">0</span>
                    </div>
                    <p className="text-xs tm-ink-muted mt-1">
                      {t('Your finished classes and tutor ratings will be saved here.', 'ستظهر هنا حصصك المكتملة وتقييماتك للأساتذة.', 'Vos cours terminés et avis apparaîtront ici.')}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                {daySessions.length === 0 && (
                  <p className="text-xs tm-ink-muted text-start mb-3.5">
                    {t('No sessions on this day — showing all scheduled sessions', 'لا توجد حصص في هذا اليوم — عرض جميع مواعيدك', 'Aucun cours ce jour — affichage de tous vos cours')}
                  </p>
                )}
                <div className="space-y-3.5">
                  {timelineSessions.map((s, idx) => {
                    const isFeatured = s.id === featuredSessionId;
                    const isLast = idx === timelineSessions.length - 1;
                    const review = reviewsBySession[s.id];
                    const matchedTutor = tutorsList.find(tut => tut.name === s.tutorName);

                    return (
                      <div key={s.id} className="flex items-stretch gap-3.5">
                        {/* Vertical Timeline Node + Line */}
                        <div className="w-5 shrink-0 flex flex-col items-center">
                          {isFeatured ? (
                            <span className="mt-4 w-5 h-5 rounded-full bg-[var(--tm-canvas)] border-[1.5px] border-[#2563EB] flex items-center justify-center shrink-0">
                              <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
                            </span>
                          ) : (
                            <span className="mt-4 w-3 h-3 rounded-full bg-[var(--tm-canvas)] border-[2px] border-[#2563EB] shrink-0" />
                          )}
                          {!isLast && (
                            <span className="w-[1.5px] flex-1 bg-[#2563EB]/30 mt-2 rounded-full min-h-[24px]" />
                          )}
                        </div>

                        {/* Timeline Card */}
                        {isFeatured ? (
                          <div className="flex-1 min-w-0 bg-[#2563EB] text-white rounded-[22px] p-4 shadow-[0_14px_30px_rgba(37,99,235,0.24)] text-start">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="font-bold text-[15.5px] leading-snug truncate">{s.subject}</p>
                              <span className="text-xs text-white/85 font-semibold shrink-0 tabular-nums">
                                {fmtClock(language, s.startTime)}
                              </span>
                            </div>
                            <div className="mt-2.5 flex items-center gap-2.5 min-w-0">
                              <img
                                src={matchedTutor?.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(s.tutorName)}&background=1D4ED8&color=fff&size=80`}
                                alt={s.tutorName}
                                onError={(e) => {
                                  (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(s.tutorName)}&background=1D4ED8&color=fff&size=80`;
                                }}
                                className="w-8 h-8 rounded-full object-cover border-2 border-white/30 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-white truncate">{s.tutorName}</p>
                                <p className="text-[11px] text-white/80 tabular-nums truncate">
                                  {s.date} · {s.status === 'live' ? t('Live now', 'مباشر الآن', 'En direct') : t('Upcoming', 'حصة قادمة', 'À venir')}
                                </p>
                              </div>
                            </div>
                            <div className="mt-3.5">
                              <JoinSessionButton
                                session={s}
                                language={language}
                                variant="on-brand"
                                onNeedCredits={() => { switchTab('home'); nav('packages'); }}
                                onJoin={(roomId) => {
                                  enterLiveClassroom(roomId, { sessionId: s.id, subject: s.subject });
                                }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="flex-1 min-w-0 tm-surface rounded-[18px] border px-4 py-3.5 text-start">
                            <div className="flex items-baseline justify-between gap-2">
                              <p className="font-bold tm-ink text-[14.5px] truncate">{s.subject}</p>
                              <span className="text-xs tm-ink-muted font-medium shrink-0 tabular-nums">
                                {fmtClock(language, s.startTime)}
                              </span>
                            </div>
                            <p className="text-xs tm-ink-muted mt-1 truncate">
                              {s.tutorName} · {s.date}
                            </p>

                            {s.status === 'completed' ? (
                              review ? (
                                <div className="mt-2.5 pt-2.5 border-t tm-border flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-0.5">
                                    {Array.from({ length: 5 }).map((_, starIdx) => (
                                      <PhStar key={starIdx} size={14} weight={starIdx < review.rating ? 'fill' : 'regular'} className={starIdx < review.rating ? 'text-amber-400' : 'tm-ink-muted'} />
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openReview({ id: s.id, date: s.date, time: s.startTime, tutor: s.tutorName, subject: s.subject })}
                                    className="text-xs font-bold tm-brand-text"
                                  >
                                    {t('Edit Review', 'تعديل التقييم', 'Modifier')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openReview({ id: s.id, date: s.date, time: s.startTime, tutor: s.tutorName, subject: s.subject })}
                                  className="mt-2.5 text-xs font-bold tm-brand-text inline-flex items-center gap-1"
                                >
                                  <PhStar size={14} weight="fill" className="text-amber-400" />
                                  {t('Rate this Tutor', 'قيم هذا الأستاذ', 'Évaluer ce prof')}
                                </button>
                              )
                            ) : (
                              <div className="mt-3">
                                <JoinSessionButton
                                  session={s}
                                  language={language}
                                  onNeedCredits={() => { switchTab('home'); nav('packages'); }}
                                  onJoin={(roomId) => {
                                    enterLiveClassroom(roomId, { sessionId: s.id, subject: s.subject });
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
              </section>
          </div>
        </div>

        {/* Signature Floating Blue Rounded-Square "+" Action Button */}
        <div className="fixed bottom-[86px] left-1/2 -translate-x-1/2 z-30 pointer-events-auto lg:hidden">
          <button
            type="button"
            onClick={() => { switchTab('home'); nav('tutors'); }}
            aria-label={t('Book a new session', 'حجز حصة جديدة', 'Réserver un cours')}
            className="w-13 h-13 rounded-[18px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_12px_26px_rgba(37,99,235,0.38)] flex items-center justify-center active:scale-95 transition-transform duration-150 select-none"
          >
            <PhPlus size={24} weight="bold" />
          </button>
        </div>

      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm tm-scrim-fade" onClick={() => setReviewTarget(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Rate Your Tutor', 'قيم أستاذك', 'Évaluer votre professeur')}
            className="relative w-full max-w-lg tm-surface border-t tm-border rounded-t-[24px] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] tm-sheet-rise shadow-2xl lg:max-w-xl lg:rounded-[28px] lg:border lg:p-6 lg:pb-6"
          >
            <div className="w-10 h-1 bg-[var(--tm-border)] rounded-full mx-auto mb-4 lg:hidden" />
            <div className="text-center mb-4">
              <PhCertificate size={36} weight="regular" className="tm-brand-text mx-auto mb-2.5" />
              <h3 className="text-lg font-extrabold tm-ink">{t('Rate Your Tutor', 'قيم أستاذك', 'Évaluer votre professeur')}</h3>
              <p className="text-xs tm-ink-muted mt-1">{reviewTarget.tutor} · {reviewTarget.subject}</p>
            </div>
            <div className="flex items-center justify-center gap-2 mb-2">
              {[1, 2, 3, 4, 5].map((value) => {
                const displayRating = reviewHover || reviewStars;
                const active = value <= displayRating;
                const shouldPop = value <= reviewStars;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} / 5`}
                    onMouseEnter={() => setReviewHover(value)}
                    onMouseLeave={() => setReviewHover(0)}
                    onClick={() => setReviewStars(value)}
                    className={`tm-pressable w-11 h-11 rounded-2xl flex items-center justify-center transition-colors duration-150 ${
                      active ? 'bg-[#2563EB] text-white' : 'tm-surface-subtle border tm-border tm-ink-muted'
                    }`}
                  >
                    <span
                      key={shouldPop ? `sheet-star-${value}-${reviewStars}` : `sheet-star-${value}-idle`}
                      className={shouldPop ? 'inline-flex tm-star-pop' : 'inline-flex'}
                      style={shouldPop ? { animationDelay: `${(value - 1) * 45}ms` } : undefined}
                    >
                      <PhStar size={22} weight={active ? 'fill' : 'regular'} className={active ? 'text-amber-300' : ''} />
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="h-5 mb-3 flex items-center justify-center">
              {(reviewHover || reviewStars) > 0 && (
                <span
                  key={`sheet-rating-label-${reviewHover || reviewStars}`}
                  className="text-xs font-extrabold tm-brand-text tm-badge-pop"
                >
                  {getRatingLabel(reviewHover || reviewStars)}
                </span>
              )}
            </div>
            <textarea
              value={reviewMessage}
              onChange={(e) => setReviewMessage(e.target.value)}
              rows={3}
              placeholder={t('Write a feedback message about your session...', 'اكتب تقييمك حول تجربتك مع الحصة...', 'Partagez votre avis sur le cours...')}
              className="w-full rounded-2xl tm-surface-subtle tm-ink placeholder:text-[var(--tm-ink-muted)] border tm-border px-4 py-3 text-sm text-start focus:border-[#2563EB] focus:outline-none resize-none"
            />
            <div className="grid grid-cols-2 gap-3 mt-4">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="h-11 rounded-full tm-surface-subtle border tm-border tm-ink font-bold text-sm active:scale-95 transition-transform"
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={submitReview}
                disabled={reviewStars === 0}
                className="h-11 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('Submit Review', 'إرسال التقييم', 'Envoyer')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
  }

  if (activeNav === 'profile') return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <div key="profile" className="flex-1 overflow-y-auto overflow-x-hidden pb-28 lg:pb-10">
        <input
          ref={bannerInputRef}
          type="file"
          accept="image/*"
          onChange={handleStudentBannerUpload}
          className="hidden"
        />
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={handleStudentAvatarUpload}
          className="hidden"
        />

        {/* Full-Bleed Edge-to-Edge Cover Banner */}
        <div className="relative h-44 sm:h-52 lg:h-56 w-full rounded-none overflow-hidden bg-[radial-gradient(circle_at_20%_25%,#60A5FA_0%,transparent_55%),radial-gradient(circle_at_85%_75%,#1D4ED8_0%,transparent_55%),linear-gradient(135deg,#1E40AF_0%,#2563EB_55%,#3B82F6_100%)]">
          {studentBannerUrl && (
            <img
              src={studentBannerUrl}
              alt=""
              onError={() => setStudentBannerUrl('')}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-black/15 pointer-events-none" />
          <div className="absolute top-[max(0.85rem,env(safe-area-inset-top))] inset-x-4 lg:inset-x-8 xl:inset-x-10 flex items-center justify-between gap-2">
            <h1 className="text-[17px] font-extrabold text-white drop-shadow-sm">
              {t('My Profile', 'ملفي الشخصي', 'Mon profil')}
            </h1>
            <button
              type="button"
              onClick={() => bannerInputRef.current?.click()}
              disabled={uploadingBanner}
              aria-label={t('Change cover image', 'تغيير صورة الغلاف', 'Changer la couverture')}
              className="tm-pressable bg-black/35 backdrop-blur-md border border-white/20 text-white rounded-full px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
            >
              {uploadingBanner ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>{uploadingBanner ? t('Uploading...', 'جاري الرفع...', 'Envoi...') : t('Cover', 'الغلاف', 'Couverture')}</span>
            </button>
          </div>
        </div>

        {/* Profile Identity & Flow */}
        <div className="px-5 space-y-6 lg:px-8 xl:px-10 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          <section className="text-start lg:col-span-4">
            {/* Overlapping Circular Avatar + Quick Edit Action */}
            <div className="flex items-end justify-between gap-3 -mt-12">
              <div className="relative w-24 h-24 shrink-0">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarUploading}
                  aria-label={t('Change profile photo', 'تغيير صورة الملف الشخصي', 'Changer la photo de profil')}
                  className="tm-pressable relative w-full h-full group cursor-pointer disabled:opacity-70"
                >
                  <div className="w-24 h-24 rounded-full ring-4 ring-[var(--tm-canvas)] overflow-hidden shadow-md bg-[#EFF6FF] flex items-center justify-center text-[#2563EB] text-3xl font-extrabold select-none">
                    {studentAvatarUrl ? (
                      <img
                        src={studentAvatarUrl}
                        alt={studentName}
                        onError={() => setStudentAvatarUrl('')}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      studentName.charAt(0).toUpperCase()
                    )}
                  </div>
                  {avatarUploading && (
                    <div className="absolute inset-0 rounded-full bg-slate-900/55 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    </div>
                  )}
                  <span className="absolute bottom-0.5 end-0.5 w-7 h-7 bg-[#2563EB] text-white border-2 border-[var(--tm-canvas)] rounded-full flex items-center justify-center shadow-sm">
                    <Camera className="w-3.5 h-3.5" />
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingName(true)}
                className="tm-pressable h-9 px-3.5 mb-1 rounded-full tm-surface border tm-border tm-ink text-xs font-bold shrink-0 cursor-pointer"
              >
                {t('Edit profile', 'تعديل الملف', 'Modifier')}
              </button>
            </div>

            {/* Inline Name + Email */}
            <div className="mt-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[21px] font-extrabold tm-ink leading-tight truncate">{studentName}</h2>
                <PhSealCheck size={18} weight="fill" className="text-emerald-500 shrink-0" />
              </div>
              <p className="text-xs tm-ink-muted mt-1 truncate"><span dir="ltr">{user.email}</span></p>
            </div>

            {/* Full-Width Cohesive Stats Strip */}
            <div className="mt-4 tm-surface rounded-[20px] border tm-border py-3.5 grid grid-cols-3 divide-x rtl:divide-x-reverse divide-[var(--tm-border)] text-center">
              <div className="min-w-0 px-2">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <PhWallet size={15} weight="duotone" className="tm-brand-text shrink-0" />
                  <CountUpText value={creditBalance} format={(n) => fmtNumber(language, n)} className="tabular-nums text-[16px] font-extrabold tm-ink" />
                </div>
                <p className="text-[11px] tm-ink-muted mt-1 truncate">{t('Credits', 'الرصيد', 'Crédits')}</p>
              </div>
              <div className="min-w-0 px-2">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <PhCalendarBlank size={15} weight="duotone" className="tm-brand-text shrink-0" />
                  <CountUpText value={bookedSessions.length} format={(n) => fmtNumber(language, n)} className="tabular-nums text-[16px] font-extrabold tm-ink" />
                </div>
                <p className="text-[11px] tm-ink-muted mt-1 truncate">{t('Lessons', 'الحصص', 'Cours')}</p>
              </div>
              <div className="min-w-0 px-2">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <PhHeart size={15} weight="duotone" className="tm-brand-text shrink-0" />
                  <CountUpText value={favorites.length} format={(n) => fmtNumber(language, n)} className="tabular-nums text-[16px] font-extrabold tm-ink" />
                </div>
                <p className="text-[11px] tm-ink-muted mt-1 truncate">{t('Saved', 'المفضلة', 'Favoris')}</p>
              </div>
            </div>

            {/* Full-Width Pill Primary CTA */}
            <div className="mt-4">
              <button
                type="button"
                onClick={() => { setActiveNav('home'); nav('packages'); }}
                className="tm-pressable w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm px-2 flex items-center justify-between"
              >
                <span className="w-8 h-8 rounded-full bg-white text-[#2563EB] flex items-center justify-center shrink-0">
                  {language === 'ar' ? <PhArrowLeft size={16} weight="bold" /> : <PhArrowRight size={16} weight="bold" />}
                </span>
                <span className="truncate px-2">{t('Credits & Packages', 'الرصيد والباقات', 'Crédits et forfaits')}</span>
                <span className="w-8 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Account Information — Clean Grouped Native Settings List */}
          <section className="lg:col-span-4 lg:pt-7">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-extrabold tm-ink text-[17px]">
              {t('Account', 'الحساب', 'Compte')}
            </h3>
            {isEditingName ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={saveProfileName}
                  disabled={savingName}
                  className="h-9 px-3.5 rounded-full bg-[#2563EB] text-white text-xs font-bold active:scale-95 transition-transform duration-150 disabled:opacity-60"
                >
                  {savingName ? '...' : t('Save', 'حفظ', 'Enregistrer')}
                </button>
                <button
                  type="button"
                  onClick={() => { setIsEditingName(false); setEditedName(studentName); }}
                  className="h-9 px-3.5 rounded-full tm-surface-subtle tm-ink-muted text-xs font-bold active:scale-95 transition-transform duration-150"
                >
                  {t('Cancel', 'إلغاء', 'Annuler')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingName(true)}
                className="text-xs font-bold tm-brand-text py-1 active:opacity-75"
              >
                {t('Edit name', 'تعديل الاسم', 'Modifier')}
              </button>
            )}
          </div>

          <div className="tm-surface rounded-[20px] border overflow-hidden tm-divider">
            <div className="flex items-center gap-3.5 px-4 py-3.5 text-start">
              <PhUserCircle size={20} weight="regular" className="tm-brand-text shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs tm-ink-muted font-medium">
                  {t('Full Name', 'الاسم الكامل', 'Nom complet')}
                </p>
                {isEditingName ? (
                  <input
                    type="text"
                    value={editedName}
                    onChange={e => setEditedName(e.target.value)}
                    className="w-full h-11 px-4 mt-1.5 text-[16px] tm-surface-subtle border rounded-full tm-ink focus:border-[#2563EB] focus:outline-none"
                  />
                ) : (
                  <p className="text-sm font-bold tm-ink truncate mt-1">{studentName}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3.5 px-4 py-3.5 text-start">
              <PhEnvelopeSimple size={20} weight="regular" className="tm-brand-text shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs tm-ink-muted font-medium">
                  {t('Email Address', 'البريد الإلكتروني', 'Adresse e-mail')}
                </p>
                <p className="text-sm font-bold tm-ink truncate mt-1"><span dir="ltr">{user.email}</span></p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 px-4 py-3.5 text-start">
              <PhShieldCheck size={20} weight="regular" className="tm-brand-text shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs tm-ink-muted font-medium">
                  {t('Account Status', 'حالة الحساب', 'Statut du compte')}
                </p>
                <p className="text-sm font-bold tm-ink truncate mt-1">
                  {t('Active Student Account', 'حساب طالب نشط', 'Compte élève actif')}
                </p>
              </div>
            </div>

            {onOpenSetPassword && (
              <button
                type="button"
                onClick={onOpenSetPassword}
                className="w-full min-h-[52px] flex items-center gap-3.5 px-4 py-3.5 text-start active:opacity-80 transition-opacity select-none"
              >
                <PhKey size={20} weight="regular" className="tm-brand-text shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold tm-ink">
                    {t('Security & Password', 'الأمان وكلمة المرور', 'Sécurité et mot de passe')}
                  </p>
                  <p className="text-xs tm-ink-muted mt-1">
                    {t('Change or set your password', 'تغيير أو تعيين كلمة المرور', 'Modifier le mot de passe')}
                  </p>
                </div>
                <PhCaretRight size={16} weight="bold" className={`tm-ink-muted shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>
        </section>

          {/* Settings — Clean Grouped Native List */}
          <section className="lg:col-span-4 lg:pt-7">
          <h3 className="font-extrabold tm-ink text-[17px] mb-3 text-start">
            {t('Settings', 'الإعدادات', 'Paramètres')}
          </h3>

          <div className="tm-surface rounded-[20px] border overflow-hidden tm-divider">
            {[
              {
                Icon: PhBell,
                label: t('Notifications', 'الإشعارات', 'Notifications'),
                value: t('Alerts & reminders', 'التنبيهات والتذكيرات', 'Alertes'),
                onClick: () => { switchTab('home'); setShowNotifications(true); },
              },
              {
                Icon: PhTranslate,
                label: t('Language', 'اللغة', 'Langue'),
                value: language === 'en' ? 'English' : language === 'ar' ? 'العربية' : 'Français',
                onClick: () => onChangeLanguage(language === 'en' ? 'ar' : language === 'ar' ? 'fr' : 'en'),
              },
              {
                Icon: themeMode === 'light' ? PhMoonStars : PhSunDim,
                label: t('Appearance', 'المظهر', 'Apparence'),
                value: themeMode === 'light' ? t('Light', 'نهاري', 'Clair') : t('Dark', 'ليلي', 'Sombre'),
                onClick: () => setThemeMode(prev => prev === 'light' ? 'dark' : 'light'),
              },
              {
                Icon: PhCreditCard,
                label: t('Credit History', 'سجل الرصيد', 'Historique des crédits'),
                value: t('View activity', 'عرض السجل', 'Voir'),
                onClick: () => { setActiveNav('home'); nav('credit-history'); },
              },
              {
                Icon: PhUsers,
                label: t('My Tutors', 'أساتذتي', 'Mes professeurs'),
                value: t('Browse all', 'عرض الكل', 'Voir tout'),
                onClick: () => { switchTab('home'); nav('tutors'); },
              },
            ].map(({ Icon, label, value, onClick }) => (
              <button
                key={label}
                type="button"
                onClick={onClick}
                className="w-full min-h-[48px] flex items-center gap-3.5 px-4 py-3.5 text-start active:opacity-80 transition-opacity select-none"
              >
                <Icon size={20} weight="regular" className="tm-brand-text shrink-0" />
                <span className="flex-1 text-sm font-bold tm-ink truncate">{label}</span>
                <span className="text-xs font-medium tm-ink-muted shrink-0">{value}</span>
                <PhCaretRight size={16} weight="bold" className={`tm-ink-muted shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            ))}
          </div>
        </section>

          {/* Sign Out */}
          <section className="pb-4 lg:col-span-4">
            <button
              type="button"
              onClick={() => onLogout()}
              className="w-full h-12 rounded-full tm-surface border border-red-500/25 text-red-600 text-sm font-bold active:scale-[0.98] transition-transform duration-150 flex items-center justify-center gap-2 select-none"
            >
              <PhSignOut size={18} weight="regular" />
              <span>{t('Sign Out', 'تسجيل الخروج', 'Se déconnecter')}</span>
            </button>

            <p className="text-center text-[11px] tm-ink-muted mt-4 lg:text-start">
              Teach Me · v2.0
            </p>
          </section>
        </div>
      </div>
    </div>
  );

  if (screen === 'packages') return (
    <PackagesScreen
      language={language}
      onBack={() => nav('home')}
      onHistory={() => nav('credit-history')}
    />
  );

  if (screen === 'credit-history') return (
    <CreditHistoryScreen language={language} onBack={() => nav('packages')} />
  );

  const getSessionStartMs = (s: BookedSession): number | null => {
    const datePart = (s.date || '').slice(0, 10);
    const dm = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dm) return null;
    const rawTime = String(s.startTime || (s as unknown as { start_time?: string }).start_time || '').trim();
    if (!/^\d{1,2}:\d{2}(?::\d{2})?\s*(AM|PM)?$/i.test(rawTime)) return null;
    const totalMinutes = parseTimeToMinutes(rawTime);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const startDate = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), hours, minutes, 0, 0);
    const ms = startDate.getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  const upcomingBanner: { session: BookedSession; diffMinutes: number } | null = (() => {
    const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
    const liveSession = bookedSessions.find(s => {
      if (s.status !== 'live') return false;
      const tutorIsLive = tutorsList.some(tutor => tutor.id === s.tutorId && tutor.isLive);
      if (tutorIsLive) return true;
      const startMs = getSessionStartMs(s);
      return startMs !== null && nowTick - startMs <= FOUR_HOURS_MS;
    });
    if (liveSession) {
      const startMs = getSessionStartMs(liveSession);
      const diffMinutes = startMs !== null ? Math.round((startMs - nowTick) / 60000) : 0;
      return { session: liveSession, diffMinutes };
    }

    let best: { session: BookedSession; diffMinutes: number; startMs: number } | null = null;
    for (const s of bookedSessions) {
      if (s.status !== 'confirmed') continue;
      const startMs = getSessionStartMs(s);
      if (startMs === null) continue;
      const diffMinutes = Math.round((startMs - nowTick) / 60000);
      if (diffMinutes <= 30 && diffMinutes >= -15) {
        if (!best || startMs < best.startMs) {
          best = { session: s, diffMinutes, startMs };
        }
      }
    }
    return best ? { session: best.session, diffMinutes: best.diffMinutes } : null;
  })();

  if (screen === 'home' && activeNav === 'home') return (
    <>
    {showWelcomeIntro && (
      <StudentWelcomeIntro
        tutors={tutorsList}
        language={language}
        onChangeLanguage={onChangeLanguage}
        isDark={themeMode === 'dark'}
        onContinue={handleDismissWelcomeIntro}
        onSelectTutor={(tutor) => {
          handleDismissWelcomeIntro();
          setSelectedTutor(tutor);
          nav('tutor-profile');
        }}
      />
    )}
    <div
      className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden transition-transform duration-500"
      style={{
        transform: showWelcomeIntro ? 'scale(0.975)' : 'scale(1)',
        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {upcomingBanner && (
        <div className="hidden lg:flex bg-[#2563EB] text-white px-8 xl:px-10 py-2.5 items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <Bell className="w-3.5 h-3.5 text-white" />
            </div>
            <div className="min-w-0 text-start">
              <p className="text-xs font-bold truncate">
                {upcomingBanner.session.status === 'live'
                  ? t('Your live class has started', 'حصتك المباشرة بدأت الآن', 'Votre cours en direct a commencé')
                  : upcomingBanner.diffMinutes > 1
                    ? t(
                        `Class starts in ${upcomingBanner.diffMinutes} min`,
                        `حصتك القادمة خلال ${upcomingBanner.diffMinutes} دقيقة`,
                        `Cours dans ${upcomingBanner.diffMinutes} min`
                      )
                    : t('Your class is starting now', 'حصتك تبدأ الآن', 'Votre cours commence maintenant')}
              </p>
              <p className="text-[11px] text-[#BFD3FF] truncate">
                {upcomingBanner.session.tutorName} • {upcomingBanner.session.subject} ({fmtClock(language, upcomingBanner.session.startTime)})
              </p>
            </div>
          </div>
          {upcomingBanner.session.status === 'live' || Boolean(upcomingBanner.session.liveRoomId) ? (
            <button
              onClick={() => {
                const roomId = upcomingBanner.session.liveRoomId || `teachme-room-${upcomingBanner.session.id.slice(0, 8)}`;
                enterLiveClassroom(roomId, { sessionId: upcomingBanner.session.id, subject: upcomingBanner.session.subject });
              }}
              className="h-8 px-3.5 bg-white text-[#2563EB] hover:bg-[#EFF6FF] active:scale-95 text-xs font-bold rounded-full shrink-0 flex items-center gap-1.5 transition-transform duration-150"
            >
              <Video className="w-3.5 h-3.5" />
              {t('Join', 'انضمام', 'Rejoindre')}
            </button>
          ) : (
            <span className="h-8 px-3.5 bg-white/15 text-white/90 text-xs font-bold rounded-full shrink-0 inline-flex items-center gap-1.5 select-none">
              <PhClock size={14} weight="bold" />
              {t('Waiting for tutor', 'تبدأ قريباً', 'Bientôt')}
            </span>
          )}
        </div>
      )}

      {/* Clean Sticky Glass Header — Mobile/Tablet only (on lg+ desktop, Logo + Credits + Bell + Avatar live in the top navbar above the upcoming-session banner) */}
      <header className="tm-glass-bar backdrop-blur-md border-b px-5 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-3 sticky top-0 z-20 lg:hidden">
        <div className="flex items-center justify-between gap-3 lg:justify-end">
          <div className="flex items-center select-none shrink-0 lg:hidden">
            <img
              src={themeMode === 'dark' ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
              alt="Teach Me"
              className="h-7 w-auto block"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => nav('packages')}
              aria-label={t(`Credits: ${creditBalance}`, `الرصيد: ${creditBalance}`, `Crédits : ${creditBalance}`)}
              className="h-9 px-3 rounded-full tm-soft-pill flex items-center gap-1.5 select-none cursor-pointer"
            >
              <PhWallet size={16} weight="duotone" className="text-[#2563EB] shrink-0" />
              <CountUpText value={creditBalance} className="tm-ink text-xs font-extrabold leading-none" />
              <span className="tm-ink-muted text-[11px] font-bold leading-none">
                {t('cr', 'رصيد', 'cr')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowNotifications(true)}
              className="relative w-10 h-10 rounded-full tm-surface-subtle active:scale-95 transition-transform duration-150 flex items-center justify-center"
              aria-label={t('Notifications', 'الإشعارات', 'Notifications')}
            >
              <PhBell size={20} weight="regular" className="tm-ink" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 end-1.5 min-w-[15px] h-[15px] px-1 bg-[#F59E0B] text-[#091747] text-[9.5px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-[var(--tm-surface)]">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => switchTab('profile')}
              aria-label={t('Profile', 'الملف', 'Profil')}
              className="w-10 h-10 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 transition-transform duration-150 rounded-full overflow-hidden flex items-center justify-center text-white text-sm font-bold select-none ring-2 ring-[var(--tm-border)]"
            >
              {studentAvatarUrl ? (
                <img
                  src={studentAvatarUrl}
                  alt={studentName}
                  onError={() => setStudentAvatarUrl('')}
                  className="w-full h-full object-cover"
                />
              ) : (
                studentName.charAt(0).toUpperCase()
              )}
            </button>
          </div>
        </div>
      </header>

      <div key="home" className={`flex-1 overflow-y-auto pb-24 lg:pb-10 ${isFirstTabVisit ? 'tm-stagger' : ''}`}>
        {/* Direct Greeting + 48px Pill Search (4/8px Grid, Zero Eyebrow, Zero Generic Metric Box) */}
        <section className="px-4 pt-5 pb-2 relative z-20 lg:px-8 xl:px-10 lg:pt-6 lg:pb-3">
          {upcomingBanner && (
            <div className="lg:hidden rounded-2xl bg-[#2563EB] text-white px-4 py-3 mb-4 flex items-center justify-between gap-3 shadow-[0_8px_20px_rgba(37,99,235,0.22)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  <Bell className="w-3.5 h-3.5 text-white" />
                </div>
                <div className="min-w-0 text-start">
                  <p className="text-xs font-bold truncate">
                    {upcomingBanner.session.status === 'live'
                      ? t('Your live class has started', 'حصتك المباشرة بدأت الآن', 'Votre cours en direct a commencé')
                      : upcomingBanner.diffMinutes > 1
                        ? t(
                            `Class starts in ${upcomingBanner.diffMinutes} min`,
                            `حصتك القادمة خلال ${upcomingBanner.diffMinutes} دقيقة`,
                            `Cours dans ${upcomingBanner.diffMinutes} min`
                          )
                        : t('Your class is starting now', 'حصتك تبدأ الآن', 'Votre cours commence maintenant')}
                  </p>
                  <p className="text-[11px] text-blue-100 truncate">
                    {upcomingBanner.session.tutorName} • {upcomingBanner.session.subject} ({fmtClock(language, upcomingBanner.session.startTime)})
                  </p>
                </div>
              </div>
              {upcomingBanner.session.status === 'live' || Boolean(upcomingBanner.session.liveRoomId) ? (
                <button
                  onClick={() => {
                    const roomId = upcomingBanner.session.liveRoomId || `teachme-room-${upcomingBanner.session.id.slice(0, 8)}`;
                    enterLiveClassroom(roomId, { sessionId: upcomingBanner.session.id, subject: upcomingBanner.session.subject });
                  }}
                  className="h-8 px-3.5 bg-white text-[#2563EB] hover:bg-[#EFF6FF] active:scale-95 text-xs font-bold rounded-full shrink-0 flex items-center gap-1.5 transition-transform duration-150"
                >
                  <Video className="w-3.5 h-3.5" />
                  {t('Join', 'انضمام', 'Rejoindre')}
                </button>
              ) : (
                <span className="h-8 px-3.5 bg-white/15 text-white/90 text-xs font-bold rounded-full shrink-0 inline-flex items-center gap-1.5 select-none">
                  <PhClock size={14} weight="bold" />
                  {t('Waiting for tutor', 'تبدأ قريبا', 'Bientôt')}
                </span>
              )}
            </div>
          )}

          <h1 className="text-[22px] sm:text-[24px] !leading-[1.3] tracking-[-0.015em] text-start mt-1 mb-4 flex items-baseline gap-1.5 flex-wrap">
            <span className="font-semibold tm-ink">{t('Hi,', 'مرحبا،', 'Bonjour,')}</span>
            <span className="font-black tm-brand-text truncate max-w-full">{studentName.split(' ')[0]}</span>
          </h1>

          <div className="lg:grid lg:grid-cols-12 lg:gap-5 lg:items-center">
            <div className="relative lg:col-span-7">
              <PhMagnifyingGlass size={19} weight="regular" className="absolute start-4 top-1/2 -translate-y-1/2 tm-ink-muted pointer-events-none" />
              <input
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={t('Search a subject or tutor...', 'ابحث عن مادة أو أستاذ...', 'Rechercher une matière ou un prof...')}
                className="w-full h-12 ps-11 pe-10 rounded-full tm-surface border text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 transition-colors"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  aria-label={t('Clear search', 'مسح البحث', 'Effacer')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full tm-surface-subtle flex items-center justify-center"
                >
                  <PhX size={15} weight="bold" className="tm-ink-muted" />
                </button>
              )}

              {searchQuery && (
                <div className="absolute inset-x-0 tm-surface rounded-2xl shadow-xl border z-50 mt-2 max-h-[60vh] overflow-y-auto">
              {filteredCategories.slice(0, 3).map(cat => (
                <button
                  key={`cat-${cat.id}`}
                  onClick={() => {
                    setSelectedCategory(cat);
                    setSearchQuery('');
                    nav('subjects');
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:opacity-90 transition-opacity border-b tm-border text-start"
                >
                  <div className="w-10 h-10 rounded-xl tm-surface-subtle flex items-center justify-center shrink-0">
                    {CATEGORY_3D_ICON_MAP[cat.icon] ? (
                      <img src={CATEGORY_3D_ICON_MAP[cat.icon]} alt="" aria-hidden="true" width={28} height={28} decoding="async" className="w-7 h-7 object-contain" />
                    ) : (
                      React.createElement(CATEGORY_ICON_MAP[cat.icon] || BookOpen, { className: 'w-5 h-5 text-[#2563EB]' })
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold tm-ink truncate">{trL(language, cat.name, cat.nameAr)}</p>
                    <p className="text-xs tm-ink-muted">{t('Category', 'تخصص')}</p>
                  </div>
                  <ChevronRight className={`w-4 h-4 tm-ink-muted shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
                </button>
              ))}

              {filteredSubjects.slice(0, 5).map(subject => {
                const parentCategory = categories.find(c => c.id === subject.categoryId) || null;
                const SubjectIcon = getSubjectIcon(subject.id);
                const subjectImg = getSubject3DIcon(subject.id);
                return (
                  <button
                    key={`sub-${subject.id}`}
                    onClick={() => {
                      if (parentCategory) setSelectedCategory(parentCategory);
                      setSelectedSubject(subject);
                      setSearchQuery('');
                      nav('levels');
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:opacity-90 transition-opacity border-b tm-border text-start"
                  >
                    {subjectImg ? (
                      <img src={subjectImg} alt="" aria-hidden="true" width={32} height={32} loading="lazy" decoding="async" className="w-8 h-8 object-contain shrink-0" />
                    ) : (
                      <SubjectIcon size={20} weight="regular" className="tm-brand-text shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold tm-ink truncate">{trL(language, subject.name, subject.nameAr)}</p>
                      <p className="text-xs tm-ink-muted truncate">{parentCategory ? (trL(language, parentCategory.name, parentCategory.nameAr)) : t('Subject', 'مادة')}</p>
                    </div>
                    <div className="text-end shrink-0">
                      <p className="text-sm font-bold text-[#2563EB]">{formatCurrency(subject.minPrice)}</p>
                      <p className="text-[10px] tm-ink-muted">{t('from', 'ابتداء من')}</p>
                    </div>
                  </button>
                );
              })}

              {filteredTutors.slice(0, 4).map(tut => (
                <button key={tut.id} onClick={() => { setSearchQuery(''); openTutorProfile(tut, 'home'); }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:opacity-90 transition-opacity border-b tm-border last:border-0 text-start"
                >
                  <img src={tut.avatarUrl} alt={tut.name} className="w-9 h-9 rounded-xl object-cover shrink-0" onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${tut.name}&background=2563EB&color=fff`; }} />
                  <div className="flex-1 min-w-0 text-start">
                    <p className="text-sm font-semibold tm-ink truncate">{tut.name}</p>
                    <p className="text-xs tm-ink-muted truncate">{tut.subjects.slice(0, 2).join(', ')}</p>
                  </div>
                  <div className="text-end shrink-0">
                    {tut.hourlyRate > 0 && (
                      <p className="text-sm font-bold text-[#2563EB]">{formatCurrency(tut.hourlyRate)}/{t('hr', 'ساعة')}</p>
                    )}
                    {tut.reviewCount > 0 && tut.rating != null && (
                      <p className="text-xs text-amber-500 font-semibold">★ {tut.rating}</p>
                    )}
                  </div>
                </button>
              ))}

                  {filteredCategories.length === 0 && filteredSubjects.length === 0 && filteredTutors.length === 0 && (
                    <div className="px-4 py-5 text-center tm-ink-muted text-sm">{t('No results found', 'لا توجد نتائج')}</div>
                  )}
                </div>
              )}
            </div>

            {/* Compact Horizontal Quick Action Pills */}
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 mt-3.5 lg:mt-0 lg:col-span-5">
              {[
                { label: t('Schedule', 'المواعيد', 'Planning'), img: '/images/icons/schedule.webp', badge: 0, onClick: () => { switchTab('schedule'); } },
                { label: t('Progress', 'تقدمي', 'Progrès'), img: '/images/icons/progress.webp', badge: 0, onClick: () => switchTab('dashboard') },
                { label: t('Messages', 'الرسائل', 'Messages'), img: '/images/icons/messages.webp', badge: totalUnreadMessages, onClick: () => { void loadStudentConversations(false); nav('messages'); } },
              ].map(({ label, img, badge, onClick }) => (
                <button
                  key={label}
                  onClick={onClick}
                  className="relative h-11 px-2 sm:px-2.5 rounded-full tm-soft-pill flex items-center justify-center gap-1 sm:gap-1.5 select-none cursor-pointer lg:h-12"
                >
                  <img src={img} alt="" aria-hidden="true" width={21} height={21} decoding="async" className="w-[18px] h-[18px] sm:w-[21px] sm:h-[21px] object-contain shrink-0" />
                  <span className="text-[12px] sm:text-[13px] font-bold tm-ink leading-[1.6] whitespace-nowrap">{label}</span>
                  {badge > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 bg-[#2563EB] text-white text-[10px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-[var(--tm-canvas)] tabular-nums">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Welcome Free First Lesson Banner */}
        <section className="px-4 mt-4" aria-label={t('Your first lesson is free', 'حصتك الأولى مجانا', 'Votre premier cours est gratuit')}>
          <div
            className="relative overflow-hidden rounded-[22px] border border-white/15 shadow-[0_14px_32px_-10px_rgba(29,78,216,0.42)] min-h-[144px] sm:min-h-[184px] md:min-h-[196px] flex items-center"
            style={{ background: 'linear-gradient(180deg, #1635C4 0%, #1732C1 50%, #1730C0 100%)' }}
          >
            <img
              src="/images/welcome-free-lesson.webp"
              alt=""
              aria-hidden="true"
              fetchPriority="high"
              decoding="async"
              width={960}
              height={451}
              className={`absolute inset-y-0 end-0 h-full w-auto max-w-none object-cover select-none pointer-events-none ${
                language === 'ar' ? '-scale-x-100' : ''
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  language === 'ar'
                    ? 'linear-gradient(270deg, #1635C4 0%, rgba(22, 53, 196, 0.96) 36%, rgba(23, 50, 193, 0.52) 54%, transparent 72%)'
                    : 'linear-gradient(90deg, #1635C4 0%, rgba(22, 53, 196, 0.96) 36%, rgba(23, 50, 193, 0.52) 54%, transparent 72%)',
              }}
            />
            <div className="relative z-10 w-[62%] sm:w-[58%] md:w-[55%] px-4 py-3.5 sm:px-7 sm:py-6 text-start">
              <h2 className={`font-black text-white text-[16px] min-[380px]:text-[17.5px] min-[420px]:text-[19px] sm:text-[26px] !leading-[1.18] drop-shadow-[0_2px_10px_rgba(9,23,71,0.28)] ${language === 'ar' ? 'tracking-[-0.015em]' : 'uppercase tracking-[0.01em]'}`}>
                {t('YOUR FIRST LESSON IS FREE', 'حصتك الأولى مجانا', 'VOTRE PREMIER COURS EST GRATUIT')}
              </h2>
              <p className="text-[11.5px] min-[400px]:text-[12.5px] sm:text-[14px] font-medium text-blue-100/95 !leading-[1.42] mt-1.5 max-w-[30ch]">
                {t(
                  'Choose your tutor and start learning at no cost',
                  'ابدأ رحلتك التعليمية واختر أستاذك المفضل دون أي تكلفة',
                  'Choisissez votre tuteur et commencez à apprendre sans frais'
                )}
              </p>
              <button
                type="button"
                onClick={() => nav('tutors')}
                className="mt-3 sm:mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full bg-[#FFFFFF] text-[#1D4ED8] text-[11.5px] sm:text-[13px] font-extrabold whitespace-nowrap shadow-[0_6px_16px_rgba(9,23,71,0.20)] transition-[transform,background-color] duration-150 [transition-timing-function:var(--tm-ease-out)] hover:bg-[#EFF6FF] active:scale-[0.97] select-none cursor-pointer"
              >
                <span>{t('Book your free lesson', 'احجز حصتك المجانية', 'Réserver votre cours gratuit')}</span>
                <PhCaretRight size={14} weight="bold" className={language === 'ar' ? 'rotate-180' : ''} />
              </button>
            </div>
          </div>
        </section>

        {/* Active Live Classes — Prominent When Live */}
        {liveApprovedTutors.length > 0 && (
          <section className="mx-4 mt-4 space-y-2.5 lg:mx-8 xl:mx-10 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-4">
            {liveApprovedTutors.map(liveTutor => (
              <LiveClassCard
                key={`live-banner-${liveTutor.id}`}
                tutorName={liveTutor.name}
                avatarUrl={liveTutor.avatarUrl}
                subject={liveTutor.activeSessionSubject || liveTutor.subjects[0] || liveTutor.category || t('Live Class', 'حصة مباشرة', 'Cours en direct')}
                joining={joiningLiveTutorId === liveTutor.id}
                onJoin={() => handleJoinLiveTutorSession(liveTutor)}
                onOpenProfile={() => openTutorProfile(liveTutor, 'home')}
                language={language}
              />
            ))}
          </section>
        )}

        {/* Subjects Section — Clean Borderless Icon Cards (Zero Box Behind Icons, Pure Typography) */}
        <section className="mt-6 px-4 lg:px-8 xl:px-10 lg:mt-8">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-extrabold tm-ink text-[17px] inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
              {t('Subjects', 'التخصصات', 'Matières')}
            </h2>
            <button onClick={() => nav('categories')} className="inline-flex items-center gap-1 tm-brand-text text-xs font-bold py-1">
              {t('See all', 'عرض الكل', 'Voir tout')}
              <PhCaretRight size={14} weight="bold" className={language === 'ar' ? 'rotate-180' : ''} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6 lg:gap-4">
            {categories.slice(0, 6).map((cat) => {
              const Icon = CATEGORY_ICON_MAP[cat.icon] || PhBooks;
              const isActive = activeCategoryCard === cat.id;
              const subjectCount = subjects.filter(s => s.categoryId === cat.id).length;
              return (
                <button
                  key={cat.id}
                  onClick={() => openCategory(cat)}
                  className={`min-h-[132px] rounded-[24px] p-4 sm:p-5 text-start flex flex-col justify-between select-none cursor-pointer ${
                    isActive
                      ? 'bg-[#2563EB] border border-[#2563EB] text-white shadow-[0_12px_26px_rgba(37,99,235,0.28)] transition-transform duration-150 active:scale-[0.97]'
                      : 'tm-soft-card'
                  }`}
                >
                  {CATEGORY_3D_ICON_MAP[cat.icon] ? (
                    <img
                      src={CATEGORY_3D_ICON_MAP[cat.icon]}
                      alt=""
                      aria-hidden="true"
                      width={44}
                      height={44}
                      decoding="async"
                      className="w-11 h-11 object-contain drop-shadow-[0_4px_8px_rgba(15,23,42,0.10)]"
                    />
                  ) : (
                    <Icon
                      size={26}
                      weight="regular"
                      className={isActive ? 'text-white' : 'tm-brand-text'}
                    />
                  )}

                  <div className="mt-3.5">
                    <p className={`font-bold text-[14.5px] leading-[1.4] ${isActive ? 'text-white' : 'tm-ink'}`}>
                      {trL(language, cat.name, cat.nameAr)}
                    </p>
                    <p className={`text-xs font-medium mt-1 tabular-nums ${isActive ? 'text-[#DBEAFE]' : 'tm-ink-muted'}`}>
                      {subjectCount} {t('subjects', 'مواد', 'matières')}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Top Tutors — Airy, Readable Cards with Clean Price Footer */}
        <section className="mt-7 px-4 pb-6 lg:px-8 xl:px-10 lg:mt-8 lg:pb-8">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-extrabold tm-ink text-[17px] inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
              {t('Top Tutors', 'نخبة الأساتذة', 'Meilleurs tuteurs')}
            </h2>
            <button onClick={() => nav('tutors')} className="inline-flex items-center gap-1 tm-brand-text text-xs font-bold py-1">
              {t('See all', 'عرض الكل', 'Voir tout')}
              <PhCaretRight size={14} weight="bold" className={language === 'ar' ? 'rotate-180' : ''} />
            </button>
          </div>
          <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-3 xl:grid-cols-4 lg:gap-4">
            {tutorsList.length === 0 ? (
              <div className="tm-surface rounded-[20px] border p-6 text-center lg:col-span-full">
                <p className="text-sm tm-ink-muted">{t('No approved tutors available.', 'لا يوجد أساتذة معتمدون حاليا.', 'Aucun tuteur approuvé disponible.')}</p>
              </div>
            ) : (
              tutorsList.slice(0, 4).map((tutor) => {
                const showSecondaryName = Boolean(tutor.nameAr && tutor.nameAr.trim() !== tutor.name.trim());
                const primaryMeta = tutor.subjects[0] || tutor.languages.slice(0, 2).join(' · ');
                return (
                  <button
                    key={tutor.id}
                    onClick={() => openTutorProfile(tutor, 'home')}
                    className="w-full tm-surface rounded-[20px] border p-4 text-start tm-card-interactive select-none block lg:flex lg:flex-col lg:justify-between"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="relative flex-shrink-0">
                        <img
                          src={tutor.avatarUrl}
                          alt={tutor.name}
                          className="w-[52px] h-[52px] rounded-2xl object-cover border tm-border"
                          onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${tutor.name}&background=2563EB&color=fff&size=150`; }}
                        />
                        {tutor.isLive && (
                          <span className="absolute -bottom-0.5 -end-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 border-[var(--tm-surface)] rounded-full" />
                        )}
                        {tutor.isVerified && (
                          <span className="absolute -top-1 -end-1 w-4 h-4 bg-[#2563EB] rounded-full flex items-center justify-center border-2 border-[var(--tm-surface)]">
                            <PhSealCheck size={11} weight="fill" className="text-white" />
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold tm-ink text-[15.5px] leading-snug truncate">{tutor.name}</p>
                          {tutor.reviewCount > 0 && tutor.rating != null ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold tm-ink shrink-0 tabular-nums">
                              <PhStar size={14} weight="fill" className="text-amber-400" />
                              {tutor.rating}
                              <span className="tm-ink-muted font-normal">({tutor.reviewCount})</span>
                            </span>
                          ) : (
                            <span className="text-xs font-medium tm-ink-muted shrink-0">
                              {t('New', 'جديد', 'Nouveau')}
                            </span>
                          )}
                        </div>
                        {showSecondaryName && (
                          <p className="tm-ink-muted text-xs truncate mt-0.5">{tutor.nameAr}</p>
                        )}
                        {primaryMeta && (
                          <p className="text-xs tm-ink-muted truncate mt-1">{primaryMeta}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 mt-3.5 pt-3 border-t tm-border">
                      <span className="text-xs font-medium tm-ink-muted">
                        {tutor.experienceYears > 0
                          ? t(`${tutor.experienceYears} years experience`, `${tutor.experienceYears} سنوات خبرة`, `${tutor.experienceYears} ans d'expérience`)
                          : t('Verified tutor', 'أستاذ معتمد', 'Professeur vérifié')}
                      </span>
                      {tutor.hourlyRate > 0 && (
                        <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
                          <span className="font-extrabold tm-brand-text text-[15px] inline-flex items-baseline gap-1">
                            <CountUpText value={Math.round(tutor.hourlyRate)} format={(n) => fmtNumber(language, n)} />
                            <span>{t('DZD', 'د.ج', 'DA')}</span>
                          </span>
                          <span className="text-xs font-medium tm-ink-muted">
                            / {t('hour', 'ساعة', 'heure')}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>

      {showNotifications && (
        <div className="fixed inset-0 z-50 flex justify-center lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm tm-scrim-fade" onClick={() => setShowNotifications(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Notifications', 'الإشعارات', 'Notifications')}
            className="relative w-full tm-app-shell tm-surface border-b tm-border rounded-b-[24px] shadow-2xl overflow-hidden tm-sheet-rise self-start max-h-[90dvh] flex flex-col lg:self-auto lg:max-w-2xl lg:rounded-[28px] lg:border lg:max-h-[82vh]"
          >
            <div className="tm-surface border-b tm-border px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-start">
                  <h2 className="font-extrabold tm-ink text-[18px]">{t('Notifications', 'الإشعارات', 'Notifications')}</h2>
                  <p className="tm-ink-muted text-xs mt-0.5">
                    {unreadNotifCount > 0
                      ? t(`${unreadNotifCount} unread alerts`, `${unreadNotifCount} إشعارات غير مقروءة`, `${unreadNotifCount} alertes non lues`)
                      : t('All caught up', 'لا توجد إشعارات جديدة', 'Tout est à jour')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  aria-label={t('Close', 'إغلاق', 'Fermer')}
                  className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center tm-ink active:scale-95 transition-transform"
                >
                  <PhX size={18} weight="regular" />
                </button>
              </div>
              <div className="mt-3.5 flex items-center justify-between gap-2.5 tm-surface-subtle border tm-border rounded-2xl px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0 text-start">
                  <PhBell size={18} weight="regular" className="tm-brand-text shrink-0" />
                  <p className="text-xs tm-ink-muted truncate">
                    {pushStatus === 'subscribed'
                      ? t('Browser push notifications active', 'إشعارات المتصفح مفعلة', 'Notifications push actives')
                      : pushStatus === 'unsupported'
                      ? t('In-app live alerts active on this device', 'التنبيهات المباشرة داخل التطبيق مفعلة', 'Alertes en direct actives dans l\'app')
                      : t('Get notified when teachers go live', 'استقبل تنبيها عند بدء الحصة المباشرة', 'Recevez une alerte quand un cours démarre')}
                  </p>
                </div>
                {pushStatus !== 'subscribed' && pushStatus !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={handleEnablePush}
                    className="h-8 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full text-xs font-bold shrink-0 active:scale-95 transition-transform"
                  >
                    {t('Enable', 'تفعيل', 'Activer')}
                  </button>
                )}
              </div>
              {pushFeedback && (
                <p className="text-xs tm-brand-text mt-2 text-start">{pushFeedback}</p>
              )}
            </div>
            <div className="tm-divider max-h-[62vh] overflow-y-auto">
              {notificationsList.length === 0 ? (
                <div className="px-6 py-10 text-center space-y-2">
                  <PhBell size={32} weight="regular" className="tm-ink-muted opacity-50 mx-auto" />
                  <p className="text-sm font-bold tm-ink">
                    {t('No notifications yet', 'لا توجد إشعارات بعد', 'Aucune notification')}
                  </p>
                  <p className="text-xs tm-ink-muted max-w-[260px] mx-auto leading-relaxed">
                    {t('Follow teachers to be notified instantly when they start a live class.', 'تابع الأساتذة لتصلك إشعارات فورية فور بدئهم حصة مباشرة.', 'Suivez des enseignants pour être alerté dès le début d\'un cours en direct.')}
                  </p>
                </div>
              ) : (
                notificationsList.map(n => {
                  const isLiveNotif = n.kind === 'live_class';
                  const displayTitle = language === 'ar' && n.title_ar ? n.title_ar : n.title;
                  const displayBody = language === 'ar' && n.body_ar ? n.body_ar : n.body;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleOpenNotification(n)}
                      className={`w-full flex items-start gap-3 px-4 py-4 text-start hover:bg-[var(--tm-surface-subtle)] transition-colors ${
                        !n.is_read ? 'bg-blue-500/8' : ''
                      }`}
                    >
                      {isLiveNotif ? (
                        <PhVideoCamera size={22} weight="regular" className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <PhBell size={22} weight="regular" className="tm-brand-text shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className={`text-sm font-bold leading-snug ${!n.is_read ? 'tm-ink' : 'tm-ink-muted'}`}>
                            {displayTitle}
                          </p>
                          {!n.is_read && (
                            <span className="w-2 h-2 bg-[#2563EB] rounded-full shrink-0 mt-1.5" />
                          )}
                        </div>
                        <p className="text-xs tm-ink-muted mt-0.5 leading-relaxed">{displayBody}</p>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-[11px] tm-ink-muted font-medium tabular-nums">
                            {fmtDateTime(language, n.created_at, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {isLiveNotif && n.room_id && (
                            <span className="inline-flex items-center gap-1 text-xs font-bold tm-brand-text">
                              <PhVideoCamera size={14} weight="regular" /> {t('Join Class', 'انضمام للحصة', 'Rejoindre')}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            {notificationsList.length > 0 && (
              <div className="px-4 py-3 border-t tm-border tm-surface-subtle">
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="w-full text-center text-xs font-bold tm-brand-text py-1 active:opacity-75"
                >
                  {t('Mark all as read', 'تحديد الكل كمقروء', 'Tout marquer comme lu')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
    </>
  );

  if (screen === 'categories') return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={() => nav('home')}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight text-start min-w-0 truncate">
          {t('All Subjects', 'جميع التخصصات', 'Toutes les matières')}
        </h1>
      </header>
      <div key="student-categories" className="flex-1 overflow-y-auto p-4 pb-8 lg:px-8 xl:px-10 lg:py-6 tm-stagger">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4 lg:gap-4">
          {categories.map((cat) => {
            const Icon = CATEGORY_ICON_MAP[cat.icon] || PhBooks;
            const isActive = activeCategoryCard === cat.id;
            const subjectCount = subjects.filter(s => s.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => openCategory(cat)}
                className={`min-h-[132px] rounded-[24px] p-4 sm:p-5 text-start flex flex-col justify-between select-none cursor-pointer ${
                  isActive
                    ? 'bg-[#2563EB] border border-[#2563EB] text-white shadow-[0_12px_26px_rgba(37,99,235,0.28)] transition-transform duration-150 active:scale-[0.97]'
                    : 'tm-soft-card'
                }`}
              >
                {CATEGORY_3D_ICON_MAP[cat.icon] ? (
                  <img
                    src={CATEGORY_3D_ICON_MAP[cat.icon]}
                    alt=""
                    aria-hidden="true"
                    width={44}
                    height={44}
                    decoding="async"
                    className="w-11 h-11 object-contain drop-shadow-[0_4px_8px_rgba(15,23,42,0.10)]"
                  />
                ) : (
                  <Icon
                    size={26}
                    weight="regular"
                    className={isActive ? 'text-white' : 'tm-brand-text'}
                  />
                )}
                <div className="mt-3.5">
                  <p className={`font-bold text-[14.5px] leading-[1.4] ${isActive ? 'text-white' : 'tm-ink'}`}>
                    {trL(language, cat.name, cat.nameAr)}
                  </p>
                  <p className={`text-xs font-medium mt-1 tabular-nums ${isActive ? 'text-[#DBEAFE]' : 'tm-ink-muted'}`}>
                    {subjectCount} {t('subjects', 'مواد', 'matières')}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  if (screen === 'subjects' && selectedCategory) return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={() => nav('home')}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight text-start min-w-0 truncate">
          {trL(language, selectedCategory.name, selectedCategory.nameAr)}
        </h1>
      </header>
      <div key="student-subjects" className="flex-1 overflow-y-auto p-4 pb-8 space-y-4 lg:px-8 xl:px-10 lg:py-6 lg:space-y-6 tm-stagger">
        <div className="text-start">
          <h2 className="font-extrabold tm-ink text-[18px]">{t('Available Subjects', 'الأطوار والمواد المتاحة', 'Matières disponibles')}</h2>
          <p className="text-xs tm-ink-muted mt-1">{t('Choose a track or subject to continue', 'اختر الطور أو المادة لعرض الدروس المتاحة', 'Choisissez une matière pour voir les cours')}</p>
        </div>
        <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-3 xl:grid-cols-4 lg:gap-4">
          {getSubjectsByCategory(selectedCategory.id).map((sub) => {
            const SubIcon = getSubjectIcon(sub.id);
            const subImg = getSubject3DIcon(sub.id);
            return (
            <button
              key={sub.id}
              type="button"
              onClick={() => { setSelectedSubject(sub); nav('levels'); }}
              className="w-full tm-soft-card rounded-[22px] p-4 flex flex-col gap-3 text-start select-none cursor-pointer lg:justify-between"
            >
              <div className="flex items-start gap-3.5">
                {subImg ? (
                  <img
                    src={subImg}
                    alt=""
                    aria-hidden="true"
                    width={44}
                    height={44}
                    loading="lazy"
                    decoding="async"
                    className="w-11 h-11 object-contain shrink-0 drop-shadow-[0_4px_8px_rgba(15,23,42,0.10)]"
                  />
                ) : (
                  <SubIcon size={24} weight="regular" className="tm-brand-text shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[15px] leading-[1.4] tm-ink">{trL(language, sub.name, sub.nameAr)}</p>
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap text-xs tm-ink-muted tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <PhUsers size={14} weight="regular" /> {getSubjectTutorCount(sub)} {t('tutors', 'أساتذة', 'profs')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <PhBookOpenText size={14} weight="regular" /> {getSubjectLevels(sub).length} {t('courses', 'مواد', 'cours')}
                    </span>
                  </div>
                </div>
                <PhCaretRight size={18} weight="bold" className={`shrink-0 tm-ink-muted mt-1 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </div>
              <div className="flex items-center justify-between pt-3 border-t tm-border">
                <span className="text-xs tm-ink-muted">{t('Starting from', 'ابتداء من', 'À partir de')}</span>
                <span className="font-extrabold text-sm tm-brand-text tabular-nums">
                  {formatCurrency(getSubjectMinPrice(sub))} <span className="text-xs font-medium tm-ink-muted">/ {t('hour', 'ساعة', 'heure')}</span>
                </span>
              </div>
            </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  if (screen === 'levels' && selectedSubject) {
    const coursesForSubject = getSubjectLevels(selectedSubject);
    return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={() => nav('subjects')}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight text-start min-w-0 truncate">
          {trL(language, selectedSubject.name, selectedSubject.nameAr)}
        </h1>
      </header>
      <div key="student-levels" className="flex-1 overflow-y-auto p-4 pb-8 space-y-4 lg:px-8 xl:px-10 lg:py-6 lg:space-y-6 tm-stagger">
        <div className="text-start">
          <h2 className="font-extrabold tm-ink text-[18px]">{t('Available Courses', 'المواد المتاحة للتعلم', 'Cours disponibles')}</h2>
          <p className="text-xs tm-ink-muted mt-1 tabular-nums">
            {t(`${coursesForSubject.length} courses available — choose what you want to learn`, `${coursesForSubject.length} مادة متاحة — اختر ما تريد تعلمه`, `${coursesForSubject.length} cours disponibles`)}
          </p>
        </div>
        <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-3 xl:grid-cols-4 lg:gap-4">
          {coursesForSubject.map((course) => {
            const CourseIcon = getLevelIcon(course.id, selectedSubject.id);
            const courseImg = getLevel3DIcon(course.id, selectedSubject.id);
            return (
            <button
              key={course.id}
              type="button"
              onClick={() => { setSelectedLevel(course); setSpecialtyFilter('all'); nav('tutors'); }}
              className="w-full tm-soft-card rounded-[22px] p-4 flex flex-col gap-3 text-start select-none cursor-pointer lg:justify-between"
            >
              <div className="flex items-start gap-3.5">
                {courseImg ? (
                  <img
                    src={courseImg}
                    alt=""
                    aria-hidden="true"
                    width={40}
                    height={40}
                    loading="lazy"
                    decoding="async"
                    className="w-10 h-10 object-contain shrink-0 drop-shadow-[0_4px_8px_rgba(15,23,42,0.10)]"
                  />
                ) : (
                  <CourseIcon
                    size={24}
                    weight="regular"
                    className="tm-brand-text shrink-0 mt-0.5"
                  />
                )}
                <div className="flex-1 min-w-0 text-start">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-[15px] leading-[1.4] tm-ink">
                      {trL(language, course.name, course.nameAr)}
                    </p>
                    {course.isPopular && (
                      <span className="inline-flex items-center gap-1 tm-surface-subtle tm-brand-text border tm-border text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0">
                        <PhStar size={11} weight="fill" /> {t('Popular', 'مميز', 'Populaire')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap text-xs tabular-nums tm-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <PhUsers size={14} weight="regular" /> {getLevelTutorCount(course)} {t('tutors', 'أساتذة', 'profs')}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <PhClock size={14} weight="regular" /> {t('Flexible hours', 'ساعات مرنة', 'Horaires flexibles')}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between pt-3 border-t tm-border">
                <span className="text-xs tm-ink-muted">
                  {t('Hourly rate', 'سعر الحصة', 'Tarif horaire')}
                </span>
                <span className="font-extrabold text-[15px] tabular-nums tm-brand-text">
                  {formatCurrency(getLevelPrice(course))} <span className="text-xs font-medium tm-ink-muted">/ {t('hour', 'ساعة', 'heure')}</span>
                </span>
              </div>
            </button>
            );
          })}

        </div>
      </div>
    </div>
  );}

  if (screen === 'tutors') {
    const liveInScope = (tutorsList.length > 0 ? tutorsList : tutors).filter(tut =>
      Boolean(tut.isLive && tut.activeSessionUrl) &&
      (selectedLevel
        ? doesTutorMatchLevel(tut, selectedLevel, selectedSubject)
        : !selectedSubject || doesTutorMatchSubject(tut, selectedSubject))
    ).length;

    return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 space-y-3 lg:px-8 xl:px-10 lg:py-4 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-6">
        <div className="flex items-center justify-between gap-3 lg:flex-1 lg:min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => nav(selectedLevel ? 'levels' : 'home')}
              aria-label={t('Back', 'رجوع', 'Retour')}
              className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
            >
              <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
            </button>
            <div className="min-w-0 text-start">
              <h1 className="font-extrabold tm-ink text-[18px] leading-tight truncate">
                {selectedLevel ? trL(language, selectedLevel.name, selectedLevel.nameAr) : t('All Tutors', 'جميع الأساتذة', 'Tous les profs')}
              </h1>
              <p className="text-xs tm-ink-muted tabular-nums mt-0.5">
                {filteredTutors.length} {t('tutors available', 'أستاذ متاح', 'profs disponibles')}
              </p>
            </div>
          </div>

          {liveInScope > 0 && (
            <SelectChip
              selected={specialtyFilter === 'live'}
              onClick={() => setSpecialtyFilter(prev => prev === 'live' ? 'all' : 'live')}
              className={`h-8 px-3 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 select-none ${
                specialtyFilter === 'live'
                  ? 'bg-emerald-600 text-white'
                  : 'tm-surface-subtle tm-ink border tm-border'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${specialtyFilter === 'live' ? 'bg-white' : 'bg-emerald-500'}`} />
              {t('Live', 'مباشر', 'En direct')}
            </SelectChip>
          )}
        </div>

        {/* Clean Single-Row Segmented Sort Control (Zero Cluttered Second Row or Scrollbar) */}
        <div className="grid grid-cols-3 p-1 rounded-full tm-surface-subtle border tm-border gap-1 lg:w-[340px] lg:shrink-0">
          {([
            { id: 'Top Rated' as FilterType, label: t('Top Rated', 'الأعلى تقييما', 'Mieux notés') },
            { id: 'Price' as FilterType, label: t('Price', 'السعر', 'Prix') },
            { id: 'Experience' as FilterType, label: t('Experience', 'الخبرة', 'Expérience') },
          ]).map(({ id: f, label }) => (
            <SelectChip
              key={f}
              selected={filterType === f}
              onClick={() => setFilterType(f)}
              className={`h-8 px-2 rounded-full text-xs font-bold select-none whitespace-nowrap ${
                filterType === f
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'tm-ink-muted'
              }`}
            >
              {label}
            </SelectChip>
          ))}
        </div>
      </header>

      <div key="tutors" className={`flex-1 overflow-y-auto p-4 pb-8 space-y-3 lg:px-8 xl:px-10 lg:py-6 lg:space-y-0 ${isFirstTabVisit ? 'tm-stagger' : ''}`}>
        {filteredTutors.length === 0 ? (
          <div className="tm-surface rounded-[20px] px-6 py-10 text-center border tm-border space-y-4 lg:max-w-lg lg:mx-auto lg:my-8">
            <PhUsers size={34} weight="regular" className="tm-brand-text mx-auto" />
            <div className="space-y-1.5">
              <h3 className="font-extrabold tm-ink text-base">
                {t('No Tutors Available Yet', 'لا يوجد أساتذة متاحون حاليا', 'Aucun tuteur disponible')}
              </h3>
              <p className="text-xs tm-ink-muted max-w-[260px] mx-auto leading-relaxed">
                {selectedLevel
                  ? t(
                      `No approved tutors are listed for ${selectedLevel.name} right now. You can browse all available tutors or choose another course.`,
                      `لا يوجد أساتذة معتمدون لمادة «${selectedLevel.nameAr}» حاليا. يمكنك تصفح جميع الأساتذة المتاحين أو اختيار مادة أخرى.`,
                      `Aucun professeur n'est disponible pour ${selectedLevel.name} actuellement.`
                    )
                  : t(
                      'No tutors match your current filter. Reset the filter to see all available tutors.',
                      'لا يوجد أساتذة يطابقون التصفية الحالية. يمكنك عرض جميع الأساتذة المتاحين.',
                      'Aucun professeur ne correspond à ce filtre.'
                    )}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedLevel(null);
                  setSelectedSubject(null);
                  setSelectedCategory(null);
                  setSpecialtyFilter('all');
                }}
                className="w-full sm:w-auto h-11 px-6 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs active:scale-[0.98] transition-transform"
              >
                {t('Browse All Tutors', 'تصفح جميع الأساتذة', 'Voir tous les profs')}
              </button>
              {selectedLevel && (
                <button
                  type="button"
                  onClick={() => nav('levels')}
                  className="w-full sm:w-auto h-11 px-5 rounded-full tm-surface-subtle border tm-border tm-ink font-bold text-xs active:scale-[0.98] transition-transform"
                >
                  {t('Back to Courses', 'العودة للمواد', 'Retour aux cours')}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-3 xl:grid-cols-4 lg:gap-4">
          {filteredTutors.map((tutor) => {
            const showSecondaryName = Boolean(tutor.nameAr && tutor.nameAr.trim() !== tutor.name.trim());
            const isFav = favorites.includes(tutor.id);
            return (
              <article
                key={tutor.id}
                className="relative w-full tm-surface rounded-[20px] p-4 border tm-border tm-card-interactive text-start select-none lg:flex lg:flex-col lg:justify-between"
              >
                <div className="flex items-start gap-3.5">
                  <div className="relative flex-shrink-0">
                    <img
                      src={tutor.avatarUrl}
                      alt={tutor.name}
                      className="w-14 h-14 rounded-2xl object-cover border tm-border"
                      onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${tutor.name}&background=2563EB&color=fff&size=150`; }}
                    />
                    {tutor.isLive && (
                      <span className="absolute -bottom-0.5 -end-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 border-[var(--tm-surface)] rounded-full" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => openTutorProfile(tutor, 'tutors')}
                          className="min-w-0 text-start cursor-pointer after:absolute after:inset-0 after:rounded-[20px]"
                        >
                          <span className="block font-bold tm-ink text-[15.5px] leading-snug truncate">{tutor.name}</span>
                        </button>
                        {tutor.isVerified && (
                          <PhSealCheck size={15} weight="fill" className="tm-brand-text shrink-0" />
                        )}
                      </div>
                      <div className="relative z-10 flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => { setActiveConversationId(null); setRealMessages([]); setSelectedTutor(tutor); setChatBackScreen('tutors'); nav('chat'); }}
                          aria-label={t('Message', 'مراسلة', 'Message')}
                          className="w-8 h-8 rounded-full hover:bg-[var(--tm-surface-subtle)] tm-brand-text flex items-center justify-center active:scale-90 transition-transform"
                        >
                          <PhChatCircleDots size={18} weight="regular" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFav(tutor.id)}
                          aria-label={t('Favorite', 'المفضلة', 'Favori')}
                          className={`w-8 h-8 rounded-full hover:bg-[var(--tm-surface-subtle)] flex items-center justify-center active:scale-90 transition-transform ${
                            isFav ? 'text-red-500' : 'tm-ink-muted'
                          }`}
                        >
                          <PhHeart size={18} weight={isFav ? 'fill' : 'regular'} />
                        </button>
                      </div>
                    </div>

                    {showSecondaryName && (
                      <p className="tm-ink-muted text-xs truncate mt-0.5">{tutor.nameAr}</p>
                    )}

                    <div className="flex items-center gap-2 mt-1.5 text-xs tm-ink-muted flex-wrap">
                      {tutor.reviewCount > 0 && tutor.rating != null ? (
                        <span className="inline-flex items-center gap-1 font-bold tm-ink tabular-nums">
                          <PhStar size={14} weight="fill" className="text-amber-400" />
                          {tutor.rating}
                          <span className="tm-ink-muted font-normal">({tutor.reviewCount})</span>
                        </span>
                      ) : (
                        <span>{t('New tutor', 'أستاذ جديد', 'Nouveau prof')}</span>
                      )}
                      {tutor.experienceYears > 0 && (
                        <>
                          <span>·</span>
                          <span>{t(`${tutor.experienceYears} yrs`, `${tutor.experienceYears} سنوات خبرة`, `${tutor.experienceYears} ans`)}</span>
                        </>
                      )}
                    </div>

                    {tutor.subjects.length > 0 && (
                      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                        {tutor.subjects.slice(0, 3).map(s => (
                          <span key={s} className="text-[11px] tm-surface-subtle tm-ink-muted border tm-border px-2.5 py-0.5 rounded-full font-medium">{s}</span>
                        ))}
                        {tutor.subjects.length > 3 && (
                          <span className="text-[11px] tm-ink-muted font-medium">+{tutor.subjects.length - 3} {t('more', 'المزيد', 'plus')}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 mt-3.5 pt-3 border-t tm-border">
                  <div className="flex items-center gap-1.5 text-xs tm-ink-muted min-w-0 truncate">
                    {tutor.languages.slice(0, 2).join(' · ') || (tutor.isOnline ? t('Online', 'متصل', 'En ligne') : t('Available', 'متاح', 'Disponible'))}
                  </div>
                  {tutor.hourlyRate > 0 && (
                    <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
                      <span className="font-extrabold tm-brand-text text-[15px] inline-flex items-baseline gap-1">
                        <CountUpText value={Math.round(tutor.hourlyRate)} format={(n) => fmtNumber(language, n)} />
                        <span>{t('DZD', 'د.ج', 'DA')}</span>
                      </span>
                      <span className="text-xs font-medium tm-ink-muted">/ {t('hour', 'ساعة', 'heure')}</span>
                    </div>
                  )}
                </div>

                {tutor.isLive && tutor.activeSessionUrl && (
                  <div className="mt-3 pt-3 border-t tm-border flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 truncate">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      {tutor.activeSessionSubject || tutor.subjects[0] || t('Live class now', 'حصة مباشرة الآن', 'Cours en direct')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleJoinLiveTutorSession(tutor)}
                      className="relative z-10 h-9 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 text-white rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 transition-transform"
                    >
                      <PhVideoCamera size={14} weight="fill" />
                      {joiningLiveTutorId === tutor.id
                        ? t('Joining...', 'جاري الانضمام...', 'Connexion...')
                        : t('Join', 'انضمام', 'Rejoindre')}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
          </div>
        )}
      </div>
    </div>
  );
  }

  if (screen === 'tutor-profile' && selectedTutor) {
    const isFollowingTutor = followedTutorIds.includes(selectedTutor.id);
    const isFavTutor = favorites.includes(selectedTutor.id);
    const tutorSubtitleParts = [
      selectedTutor.category || (selectedTutor.nameAr && selectedTutor.nameAr !== selectedTutor.name ? selectedTutor.nameAr : ''),
      selectedTutor.hourlyRate > 0 ? `${formatCurrency(selectedTutor.hourlyRate)} / ${t('hr', 'ساعة', 'h')}` : '',
    ].filter(Boolean);
    return (
    <div className="h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-hidden">
      <div key={`tutor-${selectedTutor.id}`} className={`flex-1 overflow-y-auto overflow-x-hidden pb-8 lg:pb-10 ${isFirstTabVisit ? 'tm-stagger' : ''}`}>
        {/* Full-Bleed Edge-to-Edge Cover Banner with Floating Glass Controls */}
        <div className="relative h-44 sm:h-52 lg:h-56 w-full rounded-none overflow-hidden bg-[radial-gradient(circle_at_20%_25%,#60A5FA_0%,transparent_55%),radial-gradient(circle_at_85%_75%,#1D4ED8_0%,transparent_55%),linear-gradient(135deg,#1E40AF_0%,#2563EB_55%,#3B82F6_100%)]">
          {selectedTutorBannerUrl && (
            <img
              src={selectedTutorBannerUrl}
              alt=""
              onError={() => setSelectedTutorBannerUrl(null)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-black/25 pointer-events-none" />
          <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] inset-x-4 lg:inset-x-8 xl:inset-x-10 flex items-center justify-between gap-2 z-10">
            <button
              type="button"
              onClick={() => nav(profileBackScreen)}
              aria-label={t('Back', 'رجوع', 'Retour')}
              className="tm-pressable w-10 h-10 rounded-full bg-black/35 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shrink-0"
            >
              <PhArrowLeft size={18} weight="bold" className={language === 'ar' ? 'rotate-180' : ''} />
            </button>
            <button
              type="button"
              onClick={() => toggleFav(selectedTutor.id)}
              aria-label={t('Favorite', 'المفضلة', 'Favori')}
              className={`tm-pressable w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shrink-0 transition-colors ${
                isFavTutor
                  ? 'bg-red-500/90 border-red-400/60 text-white'
                  : 'bg-black/35 border-white/20 text-white'
              }`}
            >
              <PhHeart size={18} weight={isFavTutor ? 'fill' : 'regular'} />
            </button>
          </div>
          {selectedTutor.isLive && (
            <span className="absolute bottom-3 end-4 lg:end-8 xl:end-10 bg-black/45 backdrop-blur-md border border-white/15 text-white rounded-full px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              {t('Live', 'مباشر', 'En direct')}
            </span>
          )}
        </div>

        {/* Profile Identity & Sections Flow */}
        <div className="px-5 space-y-5 lg:px-8 xl:px-10 lg:py-6 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          <div className="space-y-5 lg:col-span-4 lg:sticky lg:top-6">
          <section className="text-start">
            {/* Overlapping Circular Avatar + Follow Action */}
            <div className="flex items-end justify-between gap-3 -mt-12 lg:-mt-16">
              <div className="relative w-24 h-24 shrink-0">
                <div className="w-24 h-24 rounded-full ring-4 ring-[var(--tm-canvas)] overflow-hidden shadow-md bg-[#EFF6FF]">
                  <img
                    src={selectedTutor.avatarUrl}
                    alt={selectedTutor.name}
                    className="w-full h-full object-cover"
                    onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedTutor.name)}&background=2563EB&color=fff&size=200`; }}
                  />
                </div>
                {selectedTutor.isLive ? (
                  <span className="absolute bottom-1 end-1 w-4 h-4 bg-emerald-500 ring-2 ring-[var(--tm-canvas)] rounded-full" />
                ) : selectedTutor.isVerified ? (
                  <span className="absolute bottom-0 end-0 w-7 h-7 rounded-full bg-[var(--tm-canvas)] flex items-center justify-center shadow-sm">
                    <PhSealCheck size={20} weight="fill" className="text-[#2563EB]" />
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => toggleFollowTutor(selectedTutor.id)}
                disabled={followLoadingId === selectedTutor.id}
                className={`tm-pressable h-9 px-4 mb-1 rounded-full text-xs font-bold transition-colors flex items-center gap-1.5 shrink-0 ${
                  isFollowingTutor
                    ? 'bg-[#2563EB] text-white'
                    : 'tm-surface border tm-border tm-ink'
                }`}
              >
                {isFollowingTutor ? <PhUserCheck size={15} weight="regular" /> : <PhUserPlus size={15} weight="regular" />}
                <span>{isFollowingTutor ? t('Following', 'تتابعه', 'Suivi') : t('Follow', 'متابعة', 'Suivre')}</span>
              </button>
            </div>

            {/* Name + Subtitle */}
            <div className="mt-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[21px] font-extrabold tm-ink leading-tight truncate">{selectedTutor.name}</h2>
                {selectedTutor.isVerified && <PhSealCheck size={17} weight="fill" className="tm-brand-text shrink-0" />}
              </div>
              {tutorSubtitleParts.length > 0 && (
                <p className="text-xs tm-ink-muted mt-1 truncate">{tutorSubtitleParts.join(' · ')}</p>
              )}
            </div>

            {/* Clean 3-Column Stats Strip */}
            <div className="mt-4 tm-surface rounded-[20px] border tm-border py-3.5 grid grid-cols-3 divide-x rtl:divide-x-reverse divide-[var(--tm-border)] text-center">
              <div className="min-w-0 px-2">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <PhStar size={15} weight="fill" className="text-amber-400 shrink-0" />
                  <span className="tabular-nums text-[16px] font-extrabold tm-ink">
                    {selectedTutor.reviewCount > 0 && selectedTutor.rating != null ? selectedTutor.rating : t('New', 'جديد', 'Nouveau')}
                  </span>
                </div>
                <p className="text-[11px] tm-ink-muted mt-1 truncate">{t('Rating', 'التقييم', 'Note')}</p>
              </div>
              <div className="min-w-0 px-2">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <PhClock size={15} weight="duotone" className="tm-brand-text shrink-0" />
                  <span className="tabular-nums text-[16px] font-extrabold tm-ink truncate">
                    {selectedTutor.experienceYears > 0 ? (
                      <>
                        <CountUpText value={selectedTutor.experienceYears} format={(n) => fmtNumber(language, n)} />{' '}
                        {t('yrs', 'سنوات', 'ans')}
                      </>
                    ) : '—'}
                  </span>
                </div>
                <p className="text-[11px] tm-ink-muted mt-1 truncate">{t('Experience', 'الخبرة', 'Expérience')}</p>
              </div>
              <div className="min-w-0 px-2">
                <div className="inline-flex items-center justify-center gap-1.5">
                  <PhUsers size={15} weight="duotone" className="tm-brand-text shrink-0" />
                  <CountUpText value={selectedTutor.studentsCount ?? 0} format={(n) => fmtNumber(language, n)} className="text-[16px] font-extrabold tm-ink" />
                </div>
                <p className="text-[11px] tm-ink-muted mt-1 truncate">{t('Students', 'الطلاب', 'Élèves')}</p>
              </div>
            </div>

            {/* Full-Width Pill Primary CTA */}
            <div className="mt-4">
              <button
                type="button"
                onClick={() => nav('booking')}
                className="tm-pressable w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm px-2 flex items-center justify-between"
              >
                <span className="w-8 h-8 rounded-full bg-white text-[#2563EB] flex items-center justify-center shrink-0">
                  {language === 'ar' ? <PhArrowLeft size={16} weight="bold" /> : <PhArrowRight size={16} weight="bold" />}
                </span>
                <span className="truncate px-2">{t('Book Lesson', 'احجز حصة الآن', 'Réserver un cours')}</span>
                <span className="w-8 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

        {selectedTutor.videoUrl && (
          <TutorVideoIntro videoUrl={selectedTutor.videoUrl} tutorName={selectedTutor.name} language={language} />
        )}

        {selectedTutor.isLive && selectedTutor.activeSessionUrl && (
          <LiveClassCard
            tutorName={selectedTutor.name}
            avatarUrl={selectedTutor.avatarUrl}
            subject={selectedTutor.activeSessionSubject || selectedTutor.subjects[0] || selectedTutor.category || t('Live Class', 'حصة مباشرة', 'Cours en direct')}
            joining={joiningLiveTutorId === selectedTutor.id}
            onJoin={() => handleJoinLiveTutorSession(selectedTutor)}
            language={language}
          />
        )}

            {/* Desktop Sidebar CTA Buttons */}
            <div className="hidden lg:flex gap-2.5">
              <button
                type="button"
                onClick={() => { setActiveConversationId(null); setRealMessages([]); setChatBackScreen('tutor-profile'); nav('chat'); }}
                className="flex-1 h-12 tm-surface border tm-border tm-brand-text rounded-full font-bold text-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-2 select-none cursor-pointer"
              >
                <PhChatCircleDots size={18} weight="regular" /> {t('Message', 'مراسلة', 'Message')}
              </button>
              <button
                type="button"
                onClick={() => nav('booking')}
                className="flex-1 h-12 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full font-bold text-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-2 select-none cursor-pointer"
              >
                <PhCalendarBlank size={18} weight="regular" /> {t('Book Session', 'حجز حصة', 'Réserver')}
              </button>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-8 lg:space-y-6">
            {/* About */}
            <section className="text-start">
              <h3 className="font-extrabold tm-ink text-[16px] mb-2.5">{t('About', 'نبذة عن الأستاذ', 'À propos')}</h3>
              <div className="tm-surface rounded-[20px] border p-4 lg:p-5">
                {selectedTutor.bio || selectedTutor.bioAr ? (
                  <>
                    {selectedTutor.bio && <p dir="auto" className="text-sm tm-ink-muted leading-relaxed lg:max-w-[68ch]">{selectedTutor.bio}</p>}
                    {selectedTutor.bioAr && selectedTutor.bioAr !== selectedTutor.bio && (
                      <p dir="auto" className="text-sm tm-ink-muted leading-relaxed mt-2 lg:max-w-[68ch]">{selectedTutor.bioAr}</p>
                    )}
                  </>
                ) : (
                  <p className="text-xs tm-ink-muted">{t('The teacher has not added a bio yet', 'لم يضف الأستاذ نبذة تعريفية بعد', 'L\'enseignant n\'a pas encore ajouté de biographie')}</p>
                )}
              </div>
            </section>

            <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5">
              {/* Subjects */}
              <section className="text-start">
                <h3 className="font-extrabold tm-ink text-[16px] mb-2.5">{t('Subjects', 'المواد', 'Matières')}</h3>
          {selectedTutor.subjects.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selectedTutor.subjects.map(s => (
                <span key={s} className="bg-blue-500/10 tm-brand-text border border-blue-500/20 text-xs font-bold px-3 py-1.5 rounded-full">{s}</span>
              ))}
            </div>
          ) : (
            <p className="text-xs tm-ink-muted">{t('The teacher has not added subjects yet', 'لم يضف الأستاذ مواد بعد', 'L\'enseignant n\'a pas encore ajouté de matières')}</p>
          )}
        </section>

        {/* Languages */}
        {selectedTutor.languages.length > 0 && (
          <section className="text-start">
            <h3 className="font-extrabold tm-ink text-[16px] mb-2.5">{t('Languages', 'اللغات', 'Langues')}</h3>
            <div className="flex flex-wrap gap-2">
              {selectedTutor.languages.map(l => (
                <span key={l} className="inline-flex items-center gap-1.5 tm-surface-subtle tm-ink border tm-border text-xs font-semibold px-3 py-1.5 rounded-full">
                  <PhGlobe size={14} weight="regular" className="tm-brand-text" /> {l}
                </span>
              ))}
            </div>
          </section>
        )}

            </div>

            {/* Availability */}
            <section className="text-start">
              <h3 className="font-extrabold tm-ink text-[16px] mb-2.5">{t('Availability', 'أوقات التوفر', 'Disponibilités')}</h3>
              {tutorSchedule.length === 0 ? (
                <div className="tm-surface border tm-border rounded-[20px] p-5 text-center">
                  <PhCalendarBlank size={24} weight="regular" className="tm-ink-muted opacity-60 mx-auto mb-1.5" />
                  <p className="text-xs tm-ink-muted">{t('No availability published yet', 'لم يتم نشر أوقات التوفر بعد', 'Aucune disponibilité publiée')}</p>
                </div>
              ) : (
                <div className="tm-surface border tm-border rounded-[20px] overflow-hidden tm-divider lg:bg-transparent lg:border-0 lg:rounded-none lg:overflow-visible lg:divide-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
                  {tutorSchedule.map(slot => {
                    const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
                    const DAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
                    const DAYS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
                    const dayIdx = dayToNumber(slot.dayOfWeek);
                    return (
                      <div key={slot.id} className="flex items-center justify-between px-4 py-3 lg:bg-[var(--tm-surface)] lg:border lg:border-[var(--tm-border)] lg:rounded-2xl">
                    <span className="text-sm font-bold tm-ink">{t(DAYS_EN[dayIdx], DAYS_AR[dayIdx], DAYS_FR[dayIdx])}</span>
                    <span dir="ltr" className="text-xs font-semibold tm-ink-muted tabular-nums">
                      {String(slot.startTime || '').slice(0, 5)} – {String(slot.endTime || '').slice(0, 5)}
                    </span>
                    <span className="text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 rounded-full font-bold">
                      {t('Available', 'متاح', 'Disponible')}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Reviews */}
        <section className="text-start">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-extrabold tm-ink text-[16px]">
              {tutorReviews.length > 0
                ? `${t('Reviews', 'التقييمات', 'Avis')} (${tutorReviews.length})`
                : t('Reviews', 'التقييمات', 'Avis')}
            </h3>
          </div>

          {canReviewSelectedTutor && (
            <div className="tm-surface border tm-border rounded-[20px] p-4 mb-3 space-y-3">
              <p className="text-xs font-bold tm-ink">{t('Write a review', 'أضف تقييمك', 'Laisser un avis')}</p>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[1, 2, 3, 4, 5].map(star => {
                  const filled = star <= profileReviewRating;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setProfileReviewRating(star)}
                      className="tm-pressable p-1.5 rounded-xl hover:bg-[var(--tm-surface-subtle)] transition-colors"
                      aria-label={`Rate ${star} stars`}
                    >
                      <span
                        key={filled ? `inline-star-${star}-${profileReviewRating}` : `inline-star-${star}-idle`}
                        className={filled ? 'inline-flex tm-star-pop' : 'inline-flex'}
                        style={filled ? { animationDelay: `${(star - 1) * 45}ms` } : undefined}
                      >
                        <PhStar size={22} weight={filled ? 'fill' : 'regular'} className={filled ? 'text-amber-400' : 'tm-ink-muted'} />
                      </span>
                    </button>
                  );
                })}
                {profileReviewRating > 0 && (
                  <span
                    key={`inline-rating-label-${profileReviewRating}`}
                    className="ms-2 text-xs font-extrabold tm-brand-text tm-badge-pop"
                  >
                    {getRatingLabel(profileReviewRating)}
                  </span>
                )}
              </div>
              <textarea
                value={profileReviewComment}
                onChange={e => setProfileReviewComment(e.target.value.slice(0, 500))}
                rows={2}
                placeholder={t('Share your experience (optional)...', 'شارك تجربتك مع الأستاذ (اختياري)...', 'Partagez votre avis (optionnel)...')}
                className="w-full px-3.5 py-2.5 tm-surface-subtle border tm-border rounded-2xl text-sm tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none resize-none"
              />
              {profileReviewError && <p className="text-xs text-red-500">{profileReviewError}</p>}
              <button
                type="button"
                onClick={handleSubmitProfileReview}
                disabled={submittingProfileReview || profileReviewRating < 1}
                className="h-10 px-5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-full text-xs font-bold active:scale-95 transition-transform"
              >
                {submittingProfileReview ? '...' : t('Submit Review', 'إرسال التقييم', 'Publier l\'avis')}
              </button>
            </div>
          )}

          {tutorReviews.length === 0 ? (
            <div className="tm-surface border tm-border rounded-[20px] p-5 text-center">
              <p className="text-xs tm-ink-muted">{t('No reviews yet', 'لا توجد تقييمات بعد', 'Aucun avis pour le moment')}</p>
            </div>
          ) : (
            <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
              {tutorReviews.map((r, i) => (
                <div key={r.id} className="tm-surface border tm-border rounded-[20px] p-3.5 lg:p-4">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-full bg-gradient-to-br ${AVATAR_COLORS[i % AVATAR_COLORS.length]} flex items-center justify-center text-white text-xs font-bold shrink-0`}>
                        {(r.reviewer_name || 'S').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold tm-ink truncate">{r.reviewer_name}</p>
                        <div className="flex gap-0.5 mt-0.5">
                          {Array.from({ length: 5 }).map((_, j) => (
                            <PhStar key={j} size={12} weight={j < r.rating ? 'fill' : 'regular'} className={j < r.rating ? 'text-amber-400' : 'tm-ink-muted'} />
                          ))}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] tm-ink-muted shrink-0 tabular-nums">
                      {fmtDate(language, r.created_at)}
                    </span>
                  </div>
                  {r.comment && <p className="text-xs tm-ink-muted leading-relaxed lg:max-w-[68ch]">{r.comment}</p>}
                </div>
              ))}
            </div>
          )}
            </section>
          </div>
        </div>
      </div>

      {/* Sticky Bottom CTA Bar */}
      <div className="shrink-0 w-full tm-glass-bar backdrop-blur-md border-t px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex gap-4 lg:hidden">
        <button
          type="button"
          onClick={() => { setActiveConversationId(null); setRealMessages([]); setChatBackScreen('tutor-profile'); nav('chat'); }}
          className="flex-1 h-12 tm-surface border tm-border tm-brand-text rounded-full font-bold text-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-2 select-none"
        >
          <PhChatCircleDots size={18} weight="regular" /> {t('Message', 'مراسلة', 'Message')}
        </button>
        <button
          type="button"
          onClick={() => nav('booking')}
          className="flex-1 h-12 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full font-bold text-sm active:scale-[0.98] transition-transform flex items-center justify-center gap-2 select-none"
        >
          <PhCalendarBlank size={18} weight="regular" /> {t('Book Session', 'حجز حصة', 'Réserver')}
        </button>
      </div>
    </div>
  );
  }

  if (screen === 'booking' && selectedTutor) return (
    <div className="h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-hidden">
      <header className="shrink-0 sticky top-0 z-20 tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={() => nav('tutor-profile')}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight text-start">{t('Book a Session', 'احجز حصة', 'Réserver une session')}</h1>
      </header>
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 pb-6 lg:px-8 xl:px-10 lg:py-6 lg:space-y-0">
        <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          <div className="space-y-4 lg:col-span-7 xl:col-span-8">
            <div className="tm-surface rounded-[20px] border p-4 flex items-center gap-3.5 text-start">
              <img src={selectedTutor.avatarUrl} alt={selectedTutor.name} className="w-14 h-14 rounded-2xl object-cover border tm-border shrink-0"
                onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${selectedTutor.name}&background=2563EB&color=fff`; }} />
              <div className="min-w-0">
                <p className="font-bold tm-ink text-[15.5px] truncate">{selectedTutor.name}</p>
                {selectedTutor.nameAr && selectedTutor.nameAr !== selectedTutor.name && (
                  <p className="tm-ink-muted text-xs truncate">{selectedTutor.nameAr}</p>
                )}
                <p className="font-extrabold tm-brand-text text-sm mt-1 tabular-nums">
                  {formatCurrency(selectedTutor.hourlyRate)} <span className="text-xs font-medium tm-ink-muted">/ {t('hour', 'ساعة', 'heure')}</span>
                </p>
              </div>
            </div>
            <MultiSlotCalendar
              schedule={tutorSchedule}
              hourlyRate={selectedTutor.hourlyRate}
              language={language}
              selected={selectedSlots}
              onChange={(slots) => { setSelectedSlots(slots); setBookingError(null); }}
              bookedSessions={tutorBookedSessions}
              tutorId={selectedTutor.id}
            />
          </div>

          <div className="space-y-4 lg:col-span-5 xl:col-span-4 lg:sticky lg:top-6">
            {bookingError && (
              <div className="bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 text-sm font-semibold rounded-2xl p-4 text-start">
                {bookingError}
              </div>
            )}
            <div className="tm-surface-subtle rounded-[20px] p-4 border tm-border text-start lg:p-5">
              <h3 className="font-extrabold tm-ink text-sm mb-3">{t('Booking Summary', 'ملخص الحجز', 'Résumé')}</h3>
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="tm-ink-muted">{t('Tutor', 'الأستاذ', 'Professeur')}</span>
                  <span className="font-bold tm-ink">{selectedTutor.name}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="tm-ink-muted">{t('Sessions', 'عدد الحصص', 'Sessions')}</span>
                  <CountUpText value={selectedSlots.length} className="font-bold tm-ink" />
                </div>
                <div className="flex justify-between text-xs">
                  <span className="tm-ink-muted">{t('Duration per session', 'مدة كل حصة', 'Durée')}</span>
                  <span className="font-bold tm-ink">{t('60 minutes', '60 دقيقة', '60 minutes')}</span>
                </div>
                <div className="border-t tm-border pt-2.5 mt-2 flex justify-between items-baseline">
                  <span className="font-bold tm-ink text-sm">{t('Total credits', 'إجمالي الرصيد المطلوب', 'Total crédits')}</span>
                  <CountUpText value={selectedSlots.reduce((s, x) => s + x.creditCost, 0)} className="font-extrabold tm-brand-text text-lg" />
                </div>
              </div>
              <div className="hidden lg:block mt-5">
                <MorphButton
                  type="button"
                  state={isBooking ? 'loading' : 'idle'}
                  heightClass="h-12"
                  onClick={() => (!PAID_PLANS_ENABLED ? confirmBooking() : nav('payment'))}
                  disabled={selectedSlots.length === 0}
                  className={`text-sm ${
                    !PAID_PLANS_ENABLED
                      ? '!bg-emerald-600 hover:!bg-emerald-700'
                      : ''
                  }`}
                >
                  {!PAID_PLANS_ENABLED
                    ? t(`Confirm Free Trial Booking (${selectedSlots.length})`, `تأكيد الحجز المجاني (${selectedSlots.length} حصص)`, `Confirmer l'essai (${selectedSlots.length})`)
                    : t(`Continue to Payment (${selectedSlots.length})`, `متابعة للدفع (${selectedSlots.length} حصص)`, `Continuer (${selectedSlots.length})`)}
                </MorphButton>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="shrink-0 w-full tm-glass-bar backdrop-blur-md border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <MorphButton
          type="button"
          state={isBooking ? 'loading' : 'idle'}
          heightClass="h-12"
          onClick={() => (!PAID_PLANS_ENABLED ? confirmBooking() : nav('payment'))}
          disabled={selectedSlots.length === 0}
          className={`text-sm ${
            !PAID_PLANS_ENABLED
              ? '!bg-emerald-600 hover:!bg-emerald-700'
              : ''
          }`}
        >
          {!PAID_PLANS_ENABLED
            ? t(`Confirm Free Trial Booking (${selectedSlots.length})`, `تأكيد الحجز المجاني (${selectedSlots.length} حصص)`, `Confirmer l'essai (${selectedSlots.length})`)
            : t(`Continue to Payment (${selectedSlots.length})`, `متابعة للدفع (${selectedSlots.length} حصص)`, `Continuer (${selectedSlots.length})`)}
        </MorphButton>
      </div>
    </div>
  );

  if (screen === 'payment' && selectedTutor) return (
    <div className="h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-hidden">
      <header className="shrink-0 sticky top-0 z-20 tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={() => nav('booking')}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight text-start">{t('Payment', 'الدفع', 'Paiement')}</h1>
      </header>
      <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4 pb-6 lg:px-8 xl:px-10 lg:py-6 lg:space-y-0">
        <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start lg:max-w-[1100px] lg:mx-auto">
          <div className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'card', label: t('Card', 'بطاقة', 'Carte'), Icon: PhCreditCard },
                { id: 'paypal', label: 'PayPal', Icon: PhWallet },
                { id: 'apple', label: 'Apple Pay', Icon: PhAppleLogo },
              ] as const).map(({ id: m, label, Icon }) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`h-11 rounded-full text-xs font-bold border transition-colors flex items-center justify-center gap-1.5 ${
                    paymentMethod === m
                      ? 'bg-[#2563EB] border-[#2563EB] text-white'
                      : 'tm-surface tm-ink-muted tm-border'
                  }`}
                >
                  <Icon size={16} weight="regular" /> {label}
                </button>
              ))}
            </div>

            {paymentMethod === 'card' && (
              <div className="tm-surface rounded-[20px] border p-4 space-y-4 text-start lg:p-5">
                <div>
                  <label className="block text-xs font-bold tm-ink-muted mb-1.5">{t('Card Number', 'رقم البطاقة', 'Numéro de carte')}</label>
                  <input autoComplete="cc-number" dir="ltr" placeholder="1234 5678 9012 3456" className="w-full h-11 px-4 rounded-xl tm-surface-subtle border tm-border tm-ink text-[16px] focus:border-[#2563EB] focus:outline-none" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold tm-ink-muted mb-1.5">{t('Expiry', 'تاريخ الانتهاء', 'Expiration')}</label>
                    <input autoComplete="cc-exp" dir="ltr" placeholder="MM/YY" className="w-full h-11 px-4 rounded-xl tm-surface-subtle border tm-border tm-ink text-[16px] focus:border-[#2563EB] focus:outline-none" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold tm-ink-muted mb-1.5">CVV</label>
                    <input autoComplete="cc-csc" dir="ltr" placeholder="123" type="password" className="w-full h-11 px-4 rounded-xl tm-surface-subtle border tm-border tm-ink text-[16px] focus:border-[#2563EB] focus:outline-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold tm-ink-muted mb-1.5">{t('Cardholder Name', 'اسم حامل البطاقة', 'Titulaire de la carte')}</label>
                  <input autoComplete="cc-name" placeholder={t('Name on card', 'الاسم على البطاقة', 'Nom sur la carte')} className="w-full h-11 px-4 rounded-xl tm-surface-subtle border tm-border tm-ink text-[16px] focus:border-[#2563EB] focus:outline-none" />
                </div>
              </div>
            )}
          </div>

          <div className="tm-surface-subtle rounded-[20px] p-4 border tm-border text-start lg:col-span-5 lg:p-5 lg:sticky lg:top-6">
            {[
              { label: t(`Sessions (${selectedSlots.length})`, `الحصص (${selectedSlots.length})`, `Sessions (${selectedSlots.length})`), value: formatCurrency(selectedSlots.length * selectedTutor.hourlyRate) },
              { label: t('Platform Fee (5%)', 'رسوم المنصة (5%)', 'Frais (5%)'), value: formatCurrency(selectedSlots.length * selectedTutor.hourlyRate * 0.05) },
              { label: t('Total', 'الإجمالي', 'Total'), value: formatCurrency(selectedSlots.length * selectedTutor.hourlyRate * 1.05), bold: true },
            ].map(({ label, value, bold }) => (
              <div key={label} className={`flex justify-between py-1.5 ${bold ? 'border-t tm-border mt-1 pt-2.5' : ''}`}>
                <span className={`text-xs ${bold ? 'font-extrabold tm-ink text-sm' : 'tm-ink-muted'}`}>{label}</span>
                <span className={`tabular-nums ${bold ? 'font-extrabold tm-brand-text text-lg' : 'text-xs font-bold tm-ink'}`}>{value}</span>
              </div>
            ))}
            <button
              type="button"
              onClick={confirmBooking}
              className="hidden lg:block mt-5 w-full h-12 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full font-bold text-sm transition-transform active:scale-[0.98] cursor-pointer"
            >
              {t('Pay', 'ادفع', 'Payer')} {formatCurrency(selectedSlots.length * selectedTutor.hourlyRate * 1.05)}
            </button>
          </div>
        </div>
      </div>
      <div className="shrink-0 w-full tm-glass-bar backdrop-blur-md border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <MorphButton
          type="button"
          state={isBooking ? 'loading' : 'idle'}
          heightClass="h-12"
          onClick={confirmBooking}
          className="text-sm"
        >
          {t('Pay', 'ادفع', 'Payer')} {formatCurrency(selectedSlots.length * selectedTutor.hourlyRate * 1.05)}
        </MorphButton>
      </div>
    </div>
  );

  if (screen === 'success') {
    const firstSlot = lastBooking[0];
    const slotCount = lastBooking.length;
    return (
      <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col items-center justify-center px-6 py-10 text-center overflow-x-hidden">
        <h2 className="text-[22px] font-extrabold tm-ink tracking-tight">
          {t('Booking Confirmed', 'تم تأكيد الحجز', 'Réservation confirmée')}
        </h2>

        <div className="relative my-8 flex items-center justify-center">
          <SuccessCheck size={72} confetti />
        </div>

        <p className="tm-ink-muted text-sm leading-relaxed max-w-[280px]">
          {firstSlot ? (
            slotCount === 1 ? (
              <>
                {t('Your session with', 'حصتك مع', 'Votre cours avec')}{' '}
                <strong className="tm-ink font-semibold">{selectedTutor?.name}</strong>{' '}
                {t('is scheduled for', 'محجوزة يوم', 'est prévu le')}{' '}
                <span className="tabular-nums tm-ink font-medium">{firstSlot.date}</span>{' '}
                · <span className="tabular-nums tm-ink font-medium">{fmtClock(language, firstSlot.startTime)}</span>
              </>
            ) : (
              <>
                <span className="tabular-nums tm-ink font-semibold">{slotCount}</span>{' '}
                {t('sessions booked with', 'حصص محجوزة مع', 'cours réservés avec')}{' '}
                <strong className="tm-ink font-semibold">{selectedTutor?.name}</strong>
                {', '}
                {t('starting', 'ابتداء من', 'dès le')}{' '}
                <span className="tabular-nums tm-ink font-medium">{firstSlot.date}</span>{' '}
                · <span className="tabular-nums tm-ink font-medium">{fmtClock(language, firstSlot.startTime)}</span>
              </>
            )
          ) : (
            <>
              {t('Your booking with', 'تم تأكيد حجزك مع', 'Votre réservation avec')}{' '}
              <strong className="tm-ink font-semibold">{selectedTutor?.name}</strong>
            </>
          )}
        </p>

        <button
          type="button"
          onClick={() => { nav('home'); setActiveNav('home'); }}
          className="mt-8 w-full max-w-[300px] h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform"
        >
          {t('Back to Home', 'العودة للرئيسية', 'Retour à l\'accueil')}
        </button>

        <button
          type="button"
          onClick={() => switchTab('schedule')}
          className="mt-3 text-sm font-semibold tm-ink-muted hover:tm-ink px-4 py-2 rounded-full transition-colors"
        >
          {t('View Schedule', 'عرض المواعيد', 'Voir le planning')}
        </button>
      </div>
    );
  }

  if (screen === 'messages') return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => nav('home')}
            aria-label={t('Back', 'رجوع', 'Retour')}
            className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
          >
            <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
          </button>
          <div className="min-w-0 text-start">
            <h1 className="font-extrabold tm-ink text-[18px] leading-tight truncate">
              {t('Messages', 'المحادثات', 'Messages')}
            </h1>
            {totalUnreadMessages > 0 && (
              <p className="text-xs tm-brand-text font-semibold tabular-nums mt-0.5">
                {t(`${totalUnreadMessages} unread`, `${totalUnreadMessages} غير مقروءة`, `${totalUnreadMessages} non lus`)}
              </p>
            )}
          </div>
        </div>
      </header>

      <div key="messages" className={`flex-1 overflow-y-auto p-4 pb-10 space-y-3 ${isFirstTabVisit ? 'tm-stagger' : ''}`}>
        {loadingConversations && studentConversations.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 rounded-full border-[3px] border-[#2563EB]/25 border-t-[#2563EB] animate-spin" />
            <p className="text-xs tm-ink-muted font-medium">
              {t('Loading conversations...', 'جاري تحميل المحادثات...', 'Chargement des conversations...')}
            </p>
          </div>
        ) : studentConversations.length === 0 ? (
          <div className="tm-surface rounded-[20px] border tm-border px-6 py-10 text-center space-y-4">
            <img
              src="/images/icons/messages.webp"
              alt=""
              aria-hidden="true"
              width={64}
              height={64}
              decoding="async"
              className="w-16 h-16 object-contain mx-auto drop-shadow-[0_6px_14px_rgba(37,99,235,0.16)]"
            />
            <div className="space-y-1.5">
              <h2 className="font-extrabold tm-ink text-base">
                {t('No messages yet', 'لا توجد محادثات بعد', 'Aucun message pour le moment')}
              </h2>
              <p className="text-xs tm-ink-muted max-w-[260px] mx-auto leading-relaxed">
                {t(
                  'Start a conversation with any tutor to ask about lessons, availability, or goals.',
                  'ابدأ محادثة مع أي أستاذ للاستفسار عن الحصص أو الأوقات المتاحة.',
                  'Démarrez une conversation avec un professeur pour poser vos questions.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => nav('tutors')}
              className="h-11 px-6 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-xs active:scale-[0.98] transition-transform"
            >
              {t('Browse Tutors', 'تصفح الأساتذة', 'Parcourir les profs')}
            </button>
          </div>
        ) : (
          studentConversations.map((conv) => {
            const matchedTutor = tutorsList.find(
              tut => tut.user_id === conv.tutor_id || tut.id === conv.tutor_id
            );
            const displayName = matchedTutor?.name || conv.participantName || t('Tutor', 'أستاذ', 'Professeur');
            const avatarSrc =
              matchedTutor?.avatarUrl ||
              conv.participantAvatar ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=2563EB&color=fff&size=150`;
            const unread = conv.unreadCount || 0;
            const timeLabel = conv.last_message_at
              ? fmtDateTime(language, conv.last_message_at, {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => openConversationChat(conv)}
                className="w-full tm-surface rounded-[20px] border tm-border p-4 text-start tm-card-interactive flex items-center gap-3.5 select-none cursor-pointer"
              >
                <div className="relative shrink-0">
                  <img
                    src={avatarSrc}
                    alt={displayName}
                    className="w-12 h-12 rounded-2xl object-cover border tm-border"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=2563EB&color=fff&size=150`;
                    }}
                  />
                  {matchedTutor?.isLive && (
                    <span className="absolute -bottom-0.5 -end-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 border-[var(--tm-surface)] rounded-full" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={`text-[15px] leading-snug truncate ${unread > 0 ? 'font-extrabold tm-ink' : 'font-bold tm-ink'}`}>
                      {displayName}
                    </p>
                    {timeLabel && (
                      <span className={`text-[11px] shrink-0 tabular-nums ${unread > 0 ? 'tm-brand-text font-bold' : 'tm-ink-muted font-medium'}`}>
                        {timeLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <p className={`text-xs truncate ${unread > 0 ? 'tm-ink font-semibold' : 'tm-ink-muted'}`}>
                      {conv.last_message || t('Tap to view conversation', 'اضغط لفتح المحادثة', 'Appuyez pour ouvrir')}
                    </p>
                    {unread > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#2563EB] text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  if (screen === 'chat' && selectedTutor) return (
    <div
      className="w-full tm-app-shell tm-canvas flex flex-col overflow-hidden"
      style={{ height: chatViewportHeight ? `${chatViewportHeight}px` : '100dvh' }}
    >
      <header className="shrink-0 sticky top-0 tm-glass-bar backdrop-blur-md border-b px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 z-20 lg:px-8 xl:px-10 lg:py-3.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => { if (chatBackScreen === 'messages') void loadStudentConversations(false); nav(chatBackScreen); }}
            aria-label={t('Back', 'رجوع', 'Retour')}
            className="w-9 h-9 rounded-full tm-surface-subtle border tm-border tm-ink flex items-center justify-center shrink-0 active:scale-95 transition-transform duration-150"
          >
            <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
          </button>
          <div className="relative shrink-0">
            <img src={selectedTutor.avatarUrl} alt={selectedTutor.name} className="w-10 h-10 rounded-2xl object-cover border tm-border"
              onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${selectedTutor.name}&background=2563EB&color=fff`; }} />
            {selectedTutor.isOnline && <span className="absolute -bottom-0.5 -end-0.5 w-3 h-3 bg-emerald-500 border-2 border-[var(--tm-surface)] rounded-full" />}
          </div>
          <div className="min-w-0 flex-1 text-start">
            <p className="font-bold tm-ink text-sm truncate">{selectedTutor.name}</p>
            <p className={`text-xs font-medium ${selectedTutor.isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'tm-ink-muted'}`}>
              {selectedTutor.isOnline ? t('Online now', 'متصل الآن', 'En ligne') : t('Offline', 'غير متصل', 'Hors ligne')}
            </p>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 space-y-3 lg:px-8 xl:px-10 lg:py-6">
        {realMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-12 tm-ink-muted space-y-2">
            <PhChatCircleDots size={40} weight="regular" className="mx-auto opacity-50" />
            <p className="text-sm font-bold tm-ink">{t('No messages yet', 'لا توجد رسائل بعد', 'Aucun message')}</p>
            <p className="text-xs max-w-xs leading-relaxed">{t('Send a message to start your conversation with the teacher.', 'أرسل رسالة للبدء بالمحادثة مع الأستاذ.', 'Envoyez un message pour démarrer la conversation.')}</p>
          </div>
        ) : (
          realMessages.map((msg) => {
            const isMe = msg.sender_id === user.id;
            const timeStr = fmtTime(language, msg.created_at);

            return (
              <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                {!isMe && (
                  <img src={selectedTutor.avatarUrl} alt="" className="w-7 h-7 rounded-xl object-cover me-2 mt-auto shrink-0 border tm-border"
                    onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${selectedTutor.name}&background=2563EB&color=fff`; }} />
                )}
                <div className={`max-w-[80%] min-w-0 flex flex-col lg:max-w-[60ch] ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${
                    isMe
                      ? 'bg-[#2563EB] text-white rounded-ee-md'
                      : 'tm-surface border rounded-es-md'
                  }`}>
                    {msg.content}
                  </div>
                  <div className={`flex items-center gap-1 text-[11px] tm-ink-muted mt-1 px-1 tabular-nums ${isMe ? 'justify-end' : 'justify-start'}`}>
                    <span>{timeStr}</span>
                    {isMe && (
                      <span className="inline-flex items-center">
                        {msg.is_read || msg.status === 'read' ? (
                          <PhChecks size={14} weight="regular" className="tm-brand-text" />
                        ) : msg.status === 'delivered' ? (
                          <PhChecks size={14} weight="regular" className="tm-ink-muted" />
                        ) : (
                          <PhCheck size={14} weight="regular" className="tm-ink-muted" />
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="shrink-0 w-full tm-glass-bar backdrop-blur-md border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex items-center gap-2 z-20 lg:px-8 xl:px-10 lg:py-4 lg:gap-3">
        <input
          value={chatInput}
          onChange={e => setChatInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && sendMessage()}
          onFocus={() => setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 120)}
          placeholder={t('Type a message to teacher...', 'اكتب رسالة للأستاذ...', 'Écrire un message...')}
          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-full tm-surface-subtle border tm-border tm-ink text-[16px] placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none transition-colors"
        />
        <button
          type="button"
          onClick={sendMessage}
          disabled={!chatInput.trim()}
          aria-label={t('Send message', 'إرسال الرسالة', 'Envoyer le message')}
          className="w-11 h-11 min-w-[44px] min-h-[44px] bg-[#2563EB] hover:bg-[#1D4ED8] rounded-full flex items-center justify-center text-white disabled:opacity-45 active:scale-95 transition-transform shrink-0"
        >
          <PhPaperPlaneRight size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
      </div>
    </div>
  );

  if (screen === 'meeting' && liveRoomId) return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-50 flex items-center justify-center tm-canvas">
          <PetalLoader size={48} />
        </div>
      }
    >
      <LiveMeetingRoom
        roomId={liveRoomId}
        userName={studentName}
        userId={user.id}
        userAvatar={studentAvatarUrl || undefined}
        isTutor={false}
        language={language}
        onClose={() => {
          setLiveRoomId(null);
          nav('home');
        }}
      />
    </Suspense>
  );

  return null;
  };

  const showBottomNav =
    activeNav === 'dashboard' ||
    activeNav === 'schedule' ||
    activeNav === 'profile' ||
    (activeNav === 'home' && screen === 'home');

  return (
    <>
      {showBottomNav ? (
        <div className="min-h-[100dvh] w-full flex flex-col">
          <BottomNav active={activeNav} onChange={switchTab} language={language} onLogout={onLogout} isDark={themeMode === 'dark'} desktopEndSlot={desktopNavEndSlot} />
          <div className="flex-1 flex flex-col min-h-0">
            {renderActiveScreen()}
          </div>
        </div>
      ) : (
        renderActiveScreen()
      )}
      {liveToast && screen !== 'meeting' && (
        <div
          role="status"
          aria-live="assertive"
          className="fixed top-[calc(0.75rem+max(env(safe-area-inset-top,0px),var(--tm-safe-top,0px)))] inset-x-4 z-50 max-w-md mx-auto lg:max-w-none lg:mx-0 lg:top-20 lg:start-auto lg:end-8 lg:w-[400px] pointer-events-none animate-slide-down"
        >
          <div className="pointer-events-auto tm-surface border border-emerald-500/40 rounded-2xl p-3.5 shadow-[0_14px_36px_rgba(15,23,42,0.22)] ring-1 ring-emerald-500/20 backdrop-blur-xl flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1 text-start">
              <div className={`relative w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${liveToast.roomId ? 'bg-emerald-500/15 text-emerald-600' : 'bg-[#2563EB]/12 text-[#2563EB]'}`}>
                <BellRing className="w-4 h-4" />
                {Boolean(liveToast.roomId) && (
                  <span className="absolute -top-1 -end-1 inline-flex rounded-full h-3 w-3 bg-emerald-500 ring-2 ring-[var(--tm-surface)]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {Boolean(liveToast.roomId) && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px] font-extrabold uppercase tracking-wide shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {t('LIVE', 'مباشر الآن', 'EN DIRECT')}
                    </span>
                  )}
                  <p className="text-xs font-extrabold tm-ink truncate">{liveToast.title}</p>
                </div>
                <p className="text-[11px] tm-ink-muted line-clamp-2 mt-0.5">{liveToast.body}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {liveToast.roomId && (
                <button
                  type="button"
                  onClick={() => handleOpenNotification({ id: liveToast.id, room_id: liveToast.roomId, tutor_id: liveToast.tutorId })}
                  className="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-full text-xs font-extrabold whitespace-nowrap shadow-sm transition-[transform,background-color] duration-150 cursor-pointer"
                >
                  {t('Join Live', 'انضم للبث الآن', 'Rejoindre')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLiveToast(null)}
                className="p-1.5 tm-ink-muted hover:tm-ink rounded-lg transition-colors cursor-pointer"
                aria-label={t('Dismiss notification', 'إغلاق الإشعار', 'Fermer la notification')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function BottomNav({ active, onChange, language, isDark, desktopEndSlot }: {
  active: string;
  onChange: (n: 'home' | 'dashboard' | 'schedule' | 'profile') => void;
  language: 'en' | 'ar' | 'fr';
  onLogout?: () => void;
  isDark?: boolean;
  desktopEndSlot?: React.ReactNode;
}) {
  const tabs = [
    { id: 'home',      label: 'Home',     labelAr: 'الرئيسية', labelFr: 'Accueil',  Icon: PhHouse },
    { id: 'dashboard', label: 'Progress', labelAr: 'التقدم',   labelFr: 'Progrès',  Icon: PhChartBar },
    { id: 'schedule',  label: 'Schedule', labelAr: 'المواعيد', labelFr: 'Planning', Icon: PhCalendarBlank },
    { id: 'profile',   label: 'Profile',  labelAr: 'الملف',    labelFr: 'Profil',   Icon: PhUserCircle },
  ];

  const activeIdx = Math.max(0, tabs.findIndex(t => t.id === active));
  const isRtl = language === 'ar';

  return (
    <div className="tm-desktop-topnav fixed bottom-0 inset-x-0 z-30 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1 bg-transparent pointer-events-none w-full lg:sticky lg:top-0 lg:bottom-auto lg:inset-x-auto lg:p-0 lg:pointer-events-auto lg:shrink-0">
      <nav
        aria-label={trL(language, 'Main Navigation', 'التنقل الرئيسي', 'Navigation principale')}
        className="tm-desktop-topnav-bar relative grid grid-cols-4 w-full max-w-[520px] mx-auto rounded-[24px] tm-glass-bar backdrop-blur-xl border shadow-[0_12px_30px_rgba(15,23,42,0.14)] p-1.5 pointer-events-auto lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4 lg:w-full lg:max-w-none lg:mx-0 lg:rounded-none lg:border-x-0 lg:border-t-0 lg:border-b lg:px-8 lg:py-2.5 lg:shadow-none"
      >
        {/* Smooth GPU Sliding Active Pill Indicator (Mobile / Tablet) */}
        <div
          aria-hidden="true"
          className="tm-nav-pill-slider duration-[420ms] absolute top-1.5 bottom-1.5 start-1.5 w-[calc((100%-12px)/4)] rounded-[18px] bg-[#2563EB] shadow-[0_6px_16px_rgba(37,99,235,0.32)] pointer-events-none lg:hidden"
          style={{
            transform: `translateX(${(isRtl ? -activeIdx : activeIdx) * 100}%)`,
            transitionDuration: '420ms',
            transitionTimingFunction: 'var(--tm-ease-morph)',
          }}
        />
        {/* Desktop Brand Logo (Start column — RTL & Dark Mode aware) */}
        <div className="hidden lg:flex items-center justify-self-start gap-2.5 shrink-0 select-none">
          <img
            src={isDark ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
            alt="Teach Me"
            className="h-7 w-auto block"
          />
        </div>
        <div className="contents lg:inline-flex lg:items-center lg:justify-self-center lg:gap-1 lg:p-1 lg:rounded-2xl lg:bg-[var(--tm-surface-subtle)]/90 lg:border lg:border-[var(--tm-border)]">
          {tabs.map(({ id, label, labelAr, labelFr, Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onChange(id as any)}
                className={`tm-desktop-topnav-item relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1.5 transition-transform duration-150 ease-out active:scale-95 touch-manipulation select-none lg:flex-row lg:gap-2 lg:px-4 lg:py-2 lg:rounded-xl lg:active:scale-[0.97] lg:cursor-pointer lg:transition-colors lg:duration-150 lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-[#2563EB] ${
                  isActive ? 'lg:bg-[#2563EB] lg:shadow-[0_4px_12px_rgba(37,99,235,0.24)]' : ''
                }`}
              >
                <Icon
                  size={21}
                  weight={isActive ? 'fill' : 'regular'}
                  className={isActive ? 'text-white' : 'tm-ink-muted'}
                />
                <span
                  className={`text-[10.5px] font-bold tracking-tight transition-colors duration-150 ${
                    isActive ? 'text-white' : 'tm-ink-muted'
                  }`}
                >
                  {trL(language, label, labelAr, labelFr)}
                </span>
              </button>
            );
          })}
        </div>
        <div
          className="hidden lg:flex items-center justify-self-end gap-2.5 shrink-0"
          aria-hidden={!desktopEndSlot || undefined}
        >
          {desktopEndSlot}
        </div>
      </nav>
    </div>
  );
}

