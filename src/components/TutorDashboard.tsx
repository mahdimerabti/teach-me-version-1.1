import { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { makeT, formatUnit as fmtUnit, formatClock as fmtClock, formatDate as fmtDate } from '../i18n';
import {
  House as PhHouse,
  ChatCircleDots as PhChatCircleDots,
  Question as PhQuestion,
  CalendarBlank as PhCalendarBlank,
  UserCircle as PhUserCircle,
  Bell as PhBell,
  MoonStars as PhMoonStars,
  SunDim as PhSunDim,
  Users as PhUsers,
  Star as PhStar,
  Wallet as PhWallet,
  ChartLineUp as PhChartLineUp,
  VideoCamera as PhVideoCamera,
  PencilSimple as PhPencilSimple,
  Clock as PhClock,
  CheckCircle as PhCheckCircle,
  CaretRight as PhCaretRight,
  ShieldWarning as PhShieldWarning,
  Translate as PhTranslate,
  MagnifyingGlass as PhMagnifyingGlass,
  ArrowLeft as PhArrowLeft,
  PaperPlaneRight as PhPaperPlaneRight,
  Check as PhCheck,
  Checks as PhChecks,
  Plus as PhPlus,
  BookOpenText as PhBookOpenText,
  SignOut as PhSignOut,
  SealCheck as PhSealCheck,
  X as PhX,
  Camera as PhCamera,
} from '@phosphor-icons/react';
import { type Question } from '../lib/db';
import type { TutorProfile } from './TutorRegisterScreen';
import { PetalLoader, CountUpText } from './motion';
const LiveMeetingRoom = lazy(() => import('./LiveMeetingRoom'));
import VideoUploader from './VideoUploader';
import TutorVideoIntro from './TutorVideoIntro';
import { supabase } from '../lib/supabase';
import { dayToNumber } from './booking/MultiSlotCalendar';
import { CURRENCY_CODE } from '../lib/config';
import { getSafeUploadExtension } from '../lib/security';
import { useBackHandler } from '../lib/backNavigation';
import {
  fetchUserConversations,
  fetchMessages,
  sendChatMessage,
  markMessagesAsRead,
  subscribeToConversationMessages,
  subscribeToUserInbox,
  type DBConversation,
  type DBMessage
} from '../lib/messagingService';
import { triggerLivePushEdgeFunction } from '../lib/pushNotifications';

interface TutorDashboardProps {
  user: { name: string; email: string; id: string };
  profile: TutorProfile | null;
  onLogout: () => void;
  onEditProfile: () => void;
  language: 'en' | 'ar' | 'fr';
  onChangeLanguage: (lang: 'en' | 'ar' | 'fr') => void;
}

type Tab = 'home' | 'messages' | 'questions' | 'schedule' | 'profile';

export default function TutorDashboard({ user, profile, onLogout, onEditProfile: _onEditProfile, language, onChangeLanguage }: TutorDashboardProps) {
  const [tab, setTab] = useState<Tab>('home');
  const [selectedScheduleDayIdx, setSelectedScheduleDayIdx] = useState<number>(() => new Date().getDay());
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && localStorage.getItem('tm_theme') === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    localStorage.setItem('tm_theme', themeMode);
    document.body.classList.toggle('theme-dark', themeMode === 'dark');
  }, [themeMode]);

  useEffect(() => () => { document.body.classList.remove('theme-dark'); }, []);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answerInputs, setAnswerInputs] = useState<Record<string, string>>({});
  const [submittingAnswer, setSubmittingAnswer] = useState<string | null>(null);

  const [tutorId, setTutorId] = useState<string | null>(null);
  const [status, setStatus] = useState<string>(profile?.status || 'pending');
  const [hasLoadedStatus, setHasLoadedStatus] = useState(false);
  const [dbRating, setDbRating] = useState<number | null>(null);
  const [dbReviewCount, setDbReviewCount] = useState<number>(0);
  const [sessions, setSessions] = useState<any[]>([]);
  const [dbSchedules, setDbSchedules] = useState<any[]>([]);
  const [studentNames, setStudentNames] = useState<Record<string, string>>({});

  const [conversations, setConversations] = useState<DBConversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<DBConversation | null>(null);
  const [activeMessages, setActiveMessages] = useState<DBMessage[]>([]);
  const [replyInput, setReplyInput] = useState('');
  const [totalUnreadMessages, setTotalUnreadMessages] = useState(0);
  const [convSearch, setConvSearch] = useState('');

  // Profile & Schedule Edit Modals (real fields saved to public.tutors)
  const [isEditingProfileModal, setIsEditingProfileModal] = useState(false);
  const isEditingProfileModalRef = useRef(false);
  useEffect(() => {
    isEditingProfileModalRef.current = isEditingProfileModal;
  }, [isEditingProfileModal]);
  const [editBio, setEditBio] = useState(profile?.bio || '');
  const [savedBio, setSavedBio] = useState(profile?.bio || '');
  const [editHourlyRate, setEditHourlyRate] = useState<number>(profile?.hourlyRate || 0);
  const [editCategory, setEditCategory] = useState(profile?.category || '');
  const [savedCategory, setSavedCategory] = useState(profile?.category || '');
  const [editSubjects, setEditSubjects] = useState<string[]>(profile?.subjects || []);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [editLanguages, setEditLanguages] = useState<string[]>(profile?.languages || []);
  const [newLanguageInput, setNewLanguageInput] = useState('');
  const [editExperienceYears, setEditExperienceYears] = useState<number>(profile?.experienceYears || 0);
  const [editAvatarUrl, setEditAvatarUrl] = useState<string>(profile?.avatarUrl || '');
  const [editBannerUrl, setEditBannerUrl] = useState<string>(() => {
    const profileBanner = (profile?.meetingSettings as { bannerUrl?: string } | undefined)?.bannerUrl;
    if (profileBanner) return profileBanner;
    if (typeof window !== 'undefined' && user?.id) {
      return localStorage.getItem(`tm_banner_${user.id}`) || '';
    }
    return '';
  });
  const meetingSettingsRef = useRef<Record<string, any>>(
    profile?.meetingSettings ? { ...profile.meetingSettings } : {}
  );
  const [tutorVideoUrl, setTutorVideoUrl] = useState<string>(profile?.videoUrl || '');
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState<string | null>(null);

  const [isEditingScheduleModal, setIsEditingScheduleModal] = useState(false);
  const [editScheduleList, setEditScheduleList] = useState<{ day: string; startTime: string; endTime: string }[]>([]);
  const [newSlotDay, setNewSlotDay] = useState('Sunday');
  const [newSlotStart, setNewSlotStart] = useState('09:00');
  const [newSlotEnd, setNewSlotEnd] = useState('10:00');
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [scheduleSuccessMsg, setScheduleSuccessMsg] = useState<string | null>(null);
  const [activeMeetingRoomId, setActiveMeetingRoomIdState] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('tm_active_tutor_room_id') || null;
    } catch {
      return null;
    }
  });
  const setActiveMeetingRoomId = useCallback((roomId: string | null) => {
    try {
      if (roomId) {
        sessionStorage.setItem('tm_active_tutor_room_id', roomId);
      } else {
        sessionStorage.removeItem('tm_active_tutor_room_id');
      }
    } catch {}
    setActiveMeetingRoomIdState(roomId);
  }, []);

  const createFreshLiveRoomId = (seed: string) => {
    const shortSeed = (seed || 'class').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'class';
    const stamp = Date.now().toString(36);
    const rand = Math.random().toString(36).slice(2, 6);
    return `teachme-live-${shortSeed}-${stamp}-${rand}`;
  };

  const endTutorLiveBroadcast = useCallback(async (endedForAll: boolean = true) => {
    setActiveMeetingRoomId(null);
    if (!endedForAll) return;
    setSessions(prev => prev.map(s => (s.status === 'live' ? { ...s, status: 'completed' } : s)));

    try {
      await supabase.rpc('end_tutor_live_session');
    } catch (e) {
      console.warn('Notice ending tutor live session RPC:', e);
    }

    try {
      let realId = tutorId;
      if (!realId && user?.id) {
        const { data: tData } = await supabase
          .from('tutors')
          .select('id')
          .eq('user_id', user.id)
          .maybeSingle();
        realId = tData?.id || null;
        if (realId) setTutorId(realId);
      }
      if (realId) {
        const { error: sessErr } = await supabase
          .from('sessions')
          .update({ status: 'completed' })
          .eq('tutor_id', realId)
          .eq('status', 'live');
        if (sessErr) {
          console.warn('Notice completing live sessions:', sessErr.message);
        }
      }
    } catch (e) {
      console.warn('Notice completing live sessions:', e);
    }
  }, [tutorId, user?.id]);

  useBackHandler(() => {
    if (activeMeetingRoomId) {
      // Let LiveMeetingRoom's own back handler open the safe leave confirmation modal
      return true;
    }
    if (isVideoModalOpen) {
      setIsVideoModalOpen(false);
      return true;
    }
    if (isEditingProfileModal) {
      setIsEditingProfileModal(false);
      return true;
    }
    if (isEditingScheduleModal) {
      setIsEditingScheduleModal(false);
      return true;
    }
    if (selectedConv) {
      setSelectedConv(null);
      return true;
    }
    if (tab !== 'home') {
      setTab('home');
      return true;
    }
    return false;
  }, true);

  useEffect(() => {
    if (!isEditingProfileModal && !isEditingScheduleModal && !isVideoModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isVideoModalOpen) setIsVideoModalOpen(false);
      else if (isEditingScheduleModal) setIsEditingScheduleModal(false);
      else if (isEditingProfileModal) setIsEditingProfileModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditingProfileModal, isEditingScheduleModal, isVideoModalOpen]);

  useEffect(() => {
    if (profile) {
      setEditBio(profile.bio || '');
      setSavedBio(profile.bio || '');
      setEditHourlyRate(profile.hourlyRate || 0);
      setEditCategory(profile.category || '');
      setSavedCategory(profile.category || '');
      setEditSubjects(profile.subjects || []);
      setEditLanguages(profile.languages || []);
      setEditExperienceYears(profile.experienceYears || 0);
      setEditAvatarUrl(profile.avatarUrl || '');
      if (profile.videoUrl) setTutorVideoUrl(profile.videoUrl);
      if (profile.meetingSettings) {
        meetingSettingsRef.current = { ...meetingSettingsRef.current, ...profile.meetingSettings };
        const profileBanner = (profile.meetingSettings as { bannerUrl?: string }).bannerUrl;
        if (profileBanner) setEditBannerUrl(profileBanner);
      }
    }
  }, [profile]);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return;
      const metaBanner = data?.user?.user_metadata?.banner_url;
      if (typeof metaBanner === 'string' && metaBanner) {
        setEditBannerUrl(prev => prev || metaBanner);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id]);

  const DAY_NAME_MAP: Record<string, number> = {
    'Sunday': 0, 'Sun': 0,
    'Monday': 1, 'Mon': 1,
    'Tuesday': 2, 'Tue': 2,
    'Wednesday': 3, 'Wed': 3,
    'Thursday': 4, 'Thu': 4,
    'Friday': 5, 'Fri': 5,
    'Saturday': 6, 'Sat': 6
  };

  const DAY_NUM_MAP: Record<number, string> = {
    0: 'Sunday', 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday'
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    if (file.size > 5 * 1024 * 1024) {
      alert(t('File size exceeds 5MB', 'حجم الملف يتجاوز 5 ميغابايت', 'La taille dépasse 5 Mo'));
      return;
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedMimes.includes(file.type)) {
      alert(t('Only JPG, PNG, WEBP, or GIF images are allowed', 'يسمح بملفات الصور (JPG, PNG, WEBP, GIF) فقط', 'Seules les images JPG, PNG, WEBP ou GIF sont autorisées'));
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
      setEditAvatarUrl(publicUrl);
      if (!isEditingProfileModalRef.current) {
        await Promise.all([
          supabase.from('tutors').update({ avatar_url: publicUrl }).eq('user_id', user.id),
          supabase.from('profiles').upsert({ user_id: user.id, full_name: user.name, avatar_url: publicUrl }, { onConflict: 'user_id' }),
        ]);
      }
    } catch (err: any) {
      alert(t('Photo upload failed: ', 'فشل رفع الصورة: ') + (err?.message || err));
    } finally {
      setAvatarUploading(false);
      e.target.value = '';
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    if (file.size > 5 * 1024 * 1024) {
      alert(t('File size exceeds 5MB', 'حجم الملف يتجاوز 5 ميغابايت', 'La taille dépasse 5 Mo'));
      e.target.value = '';
      return;
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedMimes.includes(file.type)) {
      alert(t('Only JPG, PNG, WEBP, or GIF images are allowed', 'يسمح بملفات الصور (JPG, PNG, WEBP, GIF) فقط', 'Seules les images JPG, PNG, WEBP ou GIF sont autorisées'));
      e.target.value = '';
      return;
    }
    setBannerUploading(true);
    try {
      const fileExt = getSafeUploadExtension(file.name, ['jpg', 'jpeg', 'png', 'webp', 'gif'], 'jpg');
      const filePath = `${user.id}/banner-${Date.now()}.${fileExt}`;
      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(filePath, file, { cacheControl: '3600', contentType: file.type, upsert: true });
      if (uploadErr) throw uploadErr;
      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
      setEditBannerUrl(publicUrl);
      if (typeof window !== 'undefined') {
        localStorage.setItem(`tm_banner_${user.id}`, publicUrl);
      }
      const mergedSettings = {
        ...(meetingSettingsRef.current || {}),
        bannerUrl: publicUrl,
      };
      meetingSettingsRef.current = mergedSettings;
      await Promise.all([
        supabase.from('tutors').update({ meeting_settings: mergedSettings }).eq('user_id', user.id),
        supabase.auth.updateUser({ data: { banner_url: publicUrl } }),
      ]);
    } catch (err: any) {
      alert(t('Banner upload failed: ', 'فشل رفع الغلاف: ', 'Échec du téléversement : ') + (err?.message || err));
    } finally {
      setBannerUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveProfileModal = async () => {
    if (!user?.id) return;
    setIsSavingProfile(true);
    setProfileSuccessMsg(null);

    try {
      let realTutorId = tutorId;
      if (!realTutorId) {
        const { data: tData } = await supabase.from('tutors').select('id').eq('user_id', user.id).maybeSingle();
        if (tData?.id) {
          realTutorId = tData.id;
          setTutorId(realTutorId);
        }
      }

      const cleanBio = editBio.trim().slice(0, 600);
      const cleanRate = Math.max(0, Number(editHourlyRate) || 0);
      const cleanExp = Math.max(0, Math.min(60, Number(editExperienceYears) || 0));
      const cleanSubjects = editSubjects.map(s => s.trim()).filter(Boolean);
      const cleanLanguages = editLanguages.map(l => l.trim()).filter(Boolean);

      const updatePayload: any = {
        user_id: user.id,
        name: user.name,
        bio: cleanBio,
        hourly_rate: cleanRate,
        category: editCategory.trim(),
        subjects: cleanSubjects,
        languages: cleanLanguages,
        experience_years: cleanExp,
        avatar_url: editAvatarUrl || null
      };
      if (realTutorId) {
        updatePayload.id = realTutorId;
      } else {
        updatePayload.status = 'pending';
      }

      const { data: savedTutor, error: tutErr } = await supabase
        .from('tutors')
        .upsert(updatePayload, { onConflict: 'user_id' })
        .select('id')
        .maybeSingle();

      if (tutErr) throw tutErr;
      if (savedTutor?.id) setTutorId(savedTutor.id);

      await supabase.from('profiles').upsert(
        {
          user_id: user.id,
          full_name: user.name,
          avatar_url: editAvatarUrl || null
        },
        { onConflict: 'user_id' }
      );

      const cleanCategory = editCategory.trim();
      setEditBio(cleanBio);
      setSavedBio(cleanBio);
      setEditCategory(cleanCategory);
      setSavedCategory(cleanCategory);
      setEditHourlyRate(cleanRate);
      setEditExperienceYears(cleanExp);
      setEditSubjects(cleanSubjects);
      setEditLanguages(cleanLanguages);

      setProfileSuccessMsg(t('Profile updated successfully!', 'تم تحديث الملف الشخصي بنجاح!', 'Profil mis à jour!'));
      setTimeout(() => {
        setProfileSuccessMsg(null);
        setIsEditingProfileModal(false);
      }, 1200);
    } catch (err: any) {
      console.error('Error saving profile:', err);
      alert(t('Failed to save profile: ', 'فشل حفظ الملف الشخصي: ') + (err?.message || err));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const openScheduleModal = () => {
    const current = dbSchedules.length > 0 ? dbSchedules.map(s => {
      const dayStr = typeof s.day_of_week === 'number'
        ? (DAY_NUM_MAP[s.day_of_week] || 'Sunday')
        : (s.day || 'Sunday');
      return {
        day: dayStr,
        startTime: s.start_time ? String(s.start_time).slice(0, 5) : '09:00',
        endTime: s.end_time ? String(s.end_time).slice(0, 5) : '10:00'
      };
    }) : [];
    setEditScheduleList(current);
    setIsEditingScheduleModal(true);
  };

  const handleAddSlot = () => {
    if (!newSlotStart || !newSlotEnd || newSlotEnd <= newSlotStart) {
      alert(
        t(
          'End time must be after start time.',
          'يجب أن يكون وقت النهاية بعد وقت البداية.',
          "L'heure de fin doit être postérieure à l'heure de début."
        )
      );
      return;
    }
    setEditScheduleList(prev => [...prev, { day: newSlotDay, startTime: newSlotStart, endTime: newSlotEnd }]);
  };

  const handleRemoveSlot = (index: number) => {
    setEditScheduleList(prev => prev.filter((_, i) => i !== index));
  };

  const handleSaveScheduleModal = async () => {
    const invalidSlot = editScheduleList.find(s => !s.startTime || !s.endTime || s.endTime <= s.startTime);
    if (invalidSlot) {
      alert(
        t(
          `Invalid time slot on ${invalidSlot.day}: end time must be after start time.`,
          `فترة غير صالحة في يوم ${invalidSlot.day}: يجب أن يكون وقت النهاية بعد وقت البداية.`,
          `Créneau invalide le ${invalidSlot.day} : l'heure de fin doit être après l'heure de début.`
        )
      );
      return;
    }

    let realTutorId = tutorId;
    if (!realTutorId && user?.id) {
      const { data: tData } = await supabase.from('tutors').select('id').eq('user_id', user.id).maybeSingle();
      if (tData?.id) {
        realTutorId = tData.id;
        setTutorId(realTutorId);
      }
    }

    if (!realTutorId && user?.id) {
      const { data: createdTutor } = await supabase.from('tutors').upsert(
        {
          user_id: user.id,
          name: user.name,
          bio: editBio || 'Tutor Profile',
          hourly_rate: Number(editHourlyRate) || 1500,
          category: editCategory || 'General',
          status: 'pending'
        },
        { onConflict: 'user_id' }
      ).select('id').maybeSingle();
      if (createdTutor?.id) {
        realTutorId = createdTutor.id;
        setTutorId(realTutorId);
      }
    }

    if (!realTutorId) {
      alert(t('Tutor account not found. Please refresh or create your tutor profile first.', 'حساب الأستاذ غير موجود. يرجى إعادة التحميل أو ملء البيانات أولاً.'));
      setIsEditingScheduleModal(false);
      return;
    }

    setIsSavingSchedule(true);
    setScheduleSuccessMsg(null);

    try {
      const toInsert = editScheduleList.map(s => {
        const dayInt = typeof s.day === 'number' ? s.day : (DAY_NAME_MAP[s.day] ?? 0);
        return {
          tutor_id: realTutorId,
          day_of_week: dayInt,
          start_time: s.startTime.length === 5 ? `${s.startTime}:00` : s.startTime,
          end_time: s.endTime.length === 5 ? `${s.endTime}:00` : s.endTime,
          is_available: true
        };
      });

      const { error: deleteErr } = await supabase.from('schedules').delete().eq('tutor_id', realTutorId);
      if (deleteErr) throw deleteErr;

      if (toInsert.length > 0) {
        const { data: newScheds, error: insertErr } = await supabase.from('schedules').insert(toInsert).select('*');
        if (insertErr) {
          throw new Error(
            t(
              `Could not save new slots (${insertErr.message}). Please review your slots and tap Save again.`,
              `تعذر حفظ المواعيد الجديدة (${insertErr.message}). يرجى مراجعة المواعيد والمحاولة مرة أخرى.`,
              `Impossible d'enregistrer les nouveaux créneaux (${insertErr.message}). Veuillez réessayer.`
            )
          );
        }
        if (newScheds) setDbSchedules(newScheds);
      } else {
        setDbSchedules([]);
      }

      setScheduleSuccessMsg(t('Schedule updated successfully!', 'تم تحديث الجدول بنجاح!', 'Planning mis à jour!'));
      setTimeout(() => {
        setScheduleSuccessMsg(null);
        setIsEditingScheduleModal(false);
      }, 1200);
    } catch (err: any) {
      console.error('Error saving schedule:', err);
      alert(t('Failed to save schedule: ', 'فشل حفظ الجدول: ', 'Échec de l\'enregistrement du planning : ') + (err?.message || err));
    } finally {
      setIsSavingSchedule(false);
    }
  };

  // Real-time inbox loading & subscription for teacher
  useEffect(() => {
    if (!user?.id) return;

    const loadInbox = async () => {
      const convs = await fetchUserConversations(user.id, true);
      setConversations(convs);
      const totalUnread = convs.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      setTotalUnreadMessages(totalUnread);
    };

    loadInbox();

    const unsubInbox = subscribeToUserInbox(user.id, () => {
      loadInbox();
    });

    return () => {
      unsubInbox();
    };
  }, [user?.id]);

  // Real-time message thread loading & subscription when opening a student conversation
  useEffect(() => {
    if (!selectedConv?.id || !user?.id) return;

    let cancelled = false;
    let unsub: (() => void) | null = null;

    const loadThread = async () => {
      const msgs = await fetchMessages(selectedConv.id);
      if (cancelled) return;
      setActiveMessages(msgs);
      await markMessagesAsRead(selectedConv.id, user.id);
      if (cancelled) return;

      const sub = subscribeToConversationMessages(selectedConv.id, (newMsg) => {
        setActiveMessages(prev => {
          if (prev.some(m => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
        markMessagesAsRead(selectedConv.id, user.id);
      });
      if (cancelled) {
        sub();
      } else {
        unsub = sub;
      }
    };

    loadThread();

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [selectedConv?.id, user?.id]);

  const handleTeacherSendReply = async () => {
    if (!replyInput.trim() || !selectedConv || !user?.id) return;
    const text = replyInput.trim();
    setReplyInput('');

    const tempId = `temp-${Date.now()}`;
    const tempMsg: DBMessage = {
      id: tempId,
      conversation_id: selectedConv.id,
      sender_id: user.id,
      receiver_id: selectedConv.student_id,
      content: text,
      status: 'sent',
      is_read: false,
      created_at: new Date().toISOString()
    };

    setActiveMessages(prev => [...prev, tempMsg]);

    const sent = await sendChatMessage({
      conversationId: selectedConv.id,
      senderId: user.id,
      receiverId: selectedConv.student_id,
      content: text
    });

    if (sent) {
      setActiveMessages(prev => {
        if (prev.some(m => m.id === sent.id)) return prev.filter(m => m.id !== tempId);
        return prev.map(m => m.id === tempId ? sent : m);
      });
    } else {
      setActiveMessages(prev => prev.filter(m => m.id !== tempId));
      setReplyInput(text);
    }
  };

  const loadTutorData = useCallback(async () => {
    if (!user?.id) return;
    const { data, error } = await supabase
      .from('tutors')
      .select('id, status, rating, review_count, bio, hourly_rate, category, subjects, languages, experience_years, avatar_url, video_url, meeting_settings')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.warn('Error loading tutor status:', error.message);
      return;
    }

    if (data) {
      setTutorId(data.id);
      setStatus((data.status || 'pending').toLowerCase());
      setHasLoadedStatus(true);
      const revCount = Number(data.review_count || 0);
      setDbReviewCount(revCount);
      setDbRating(revCount > 0 && data.rating != null ? Number(data.rating) : null);
      setSavedBio(data.bio || '');
      setSavedCategory(data.category || '');
      if (!isEditingProfileModalRef.current) {
        setEditBio(data.bio || '');
        setEditHourlyRate(Number(data.hourly_rate || 0));
        setEditCategory(data.category || '');
        setEditSubjects(Array.isArray(data.subjects) ? data.subjects : []);
        setEditLanguages(Array.isArray(data.languages) ? data.languages : []);
        setEditExperienceYears(Number(data.experience_years || 0));
        setEditAvatarUrl(data.avatar_url || '');
      }
      setTutorVideoUrl(data.video_url || '');
      if (data.meeting_settings && typeof data.meeting_settings === 'object') {
        meetingSettingsRef.current = data.meeting_settings as Record<string, any>;
        const dbBanner = (data.meeting_settings as { bannerUrl?: string }).bannerUrl;
        if (dbBanner) {
          setEditBannerUrl(dbBanner);
          if (typeof window !== 'undefined') {
            localStorage.setItem(`tm_banner_${user.id}`, dbBanner);
          }
        }
      }

      const [{ data: scheds }, { data: sessData }, { data: qData }] = await Promise.all([
        supabase.from('schedules').select('*').eq('tutor_id', data.id),
        supabase.from('sessions').select('*').eq('tutor_id', data.id),
        supabase.from('questions').select('*').eq('tutor_id', data.id)
      ]);

      if (scheds) {
        setDbSchedules(scheds);
      }

      const studentIdsSet = new Set<string>();
      if (sessData) {
        sessData.forEach(s => studentIdsSet.add(s.student_id));
      }
      if (qData) {
        qData.forEach(q => studentIdsSet.add(q.student_id));
      }
      const studentIds = Array.from(studentIdsSet);

      let studentMapping: Record<string, string> = {};
      let studentAvatarMap: Record<string, string> = {};
      if (studentIds.length > 0) {
        const { data: profiles } = await supabase.rpc('get_participant_profiles', {
          p_user_ids: studentIds
        });
        if (Array.isArray(profiles)) {
          studentMapping = profiles.reduce((acc: any, curr: any) => {
            acc[curr.user_id] = curr.full_name;
            return acc;
          }, {});
          studentAvatarMap = profiles.reduce((acc: any, curr: any) => {
            if (curr.avatar_url) acc[curr.user_id] = curr.avatar_url;
            return acc;
          }, {});
          setStudentNames(studentMapping);
        }
      }

      if (sessData) {
        setSessions(sessData);
      }

      if (qData) {
        const mappedQuestions = qData.map((q: any) => {
          const name = studentMapping[q.student_id] || 'Student';
          return {
            id: q.id,
            studentName: name,
            studentAvatar: studentAvatarMap[q.student_id] || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=3B82F6&color=fff`,
            subject: q.subject,
            question: q.question,
            answer: q.answer,
            isAnswered: q.is_answered,
            createdAt: q.created_at,
            answeredAt: q.answered_at
          };
        });
        setQuestions(mappedQuestions);
      }
    }
  }, [user.id]);

  useEffect(() => {
    loadTutorData();

    // Realtime subscription for instant approval propagation & session updates
    const tutorChannel = supabase
      .channel(`tutor-status-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tutors', filter: `user_id=eq.${user.id}` },
        (payload: any) => {
          if (payload?.new?.status) {
            setStatus(String(payload.new.status).toLowerCase());
            setHasLoadedStatus(true);
          }
          loadTutorData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sessions' },
        () => {
          loadTutorData();
        }
      )
      .subscribe();

    const onFocus = () => loadTutorData();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') loadTutorData();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      supabase.removeChannel(tutorChannel);
    };
  }, [user.id, loadTutorData]);

  const t = makeT(language);
 
  const DAYS_EN = [
    t('Sunday', 'الأحد', 'Dimanche'),
    t('Monday', 'الاثنين', 'Lundi'),
    t('Tuesday', 'الثلاثاء', 'Mardi'),
    t('Wednesday', 'الأربعاء', 'Mercredi'),
    t('Thursday', 'الخميس', 'Jeudi'),
    t('Friday', 'الجمعة', 'Vendredi'),
    t('Saturday', 'السبت', 'Samedi')
  ];
 
  const displayName = profile?.name || user.name;
  const unanswered = questions.filter(q => !q.isAnswered).length;

  const submitAnswer = async (questionId: string) => {
    const answer = answerInputs[questionId]?.trim();
    if (!answer) return;
    setSubmittingAnswer(questionId);
    try {
      const { error } = await supabase
        .from('questions')
        .update({
          answer,
          is_answered: true,
          answered_at: new Date().toISOString()
        })
        .eq('id', questionId);
      if (!error) {
        setQuestions(qs =>
          qs.map(q => q.id === questionId
            ? { ...q, isAnswered: true, answer, answeredAt: new Date().toISOString() }
            : q
          )
        );
        setAnswerInputs(prev => { const n = { ...prev }; delete n[questionId]; return n; });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSubmittingAnswer(null);
    }
  };

  const scheduleSlots = dbSchedules.length > 0
    ? dbSchedules.map(s => {
        const dayIdx = dayToNumber(s.day_of_week);
        const startStr = s.start_time ? String(s.start_time).slice(0, 5) : '09:00';
        const endStr = s.end_time ? String(s.end_time).slice(0, 5) : '10:00';
        return {
          dayIdx,
          day: DAYS_EN[dayIdx] || DAYS_EN[0],
          startTime: startStr,
          endTime: endStr
        };
      })
    : [];

  const totalStudents = Array.from(new Set(sessions.map(s => s.student_id))).length;
  const completedSessions = sessions.filter(s => s.status === 'completed').length;
  const totalEarnings = sessions.filter(s => s.status === 'completed').reduce((sum, s) => sum + (s.credit_cost * 25), 0);
  const totalSessionsCount = sessions.length;

  // Local calendar day (toISOString() is UTC and shifts the day around midnight in Algeria)
  const nowLocal = new Date();
  const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;
  // Only today's sessions, one row per session id. Past sessions left in 'live' state no longer pile up here.
  const todaySessions = Array.from(
    new Map(
      sessions
        .filter(s => (s.status === 'confirmed' || s.status === 'live') && String(s.date || '').slice(0, 10) === todayStr)
        .map(s => [s.id, s] as [string, any])
    ).values()
  )
    .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)))
    .map(s => ({
      id: s.id,
      time: fmtClock(language, s.start_time),
      student: studentNames[s.student_id] || t('Student', 'طالب', 'Élève'),
      subject: s.subject || t('Private lesson', 'حصة خاصة', 'Cours particulier'),
      duration: fmtUnit(language, 60, 'minute', 'short'),
      avatar: (studentNames[s.student_id] || 'S').charAt(0),
      liveRoomId: s.live_room_id,
      startTime: s.start_time,
      endTime: s.end_time,
      status: s.status
    }));

  const isApprovedByAdmin = hasLoadedStatus
    ? status === 'approved'
    : (status === 'approved' || profile?.status === 'approved');

  const handleStartLesson = async (sessionId: string, existingLiveRoomId?: string) => {
    if (!isApprovedByAdmin) {
      alert(
        t('Sorry, your tutor account is pending approval by administration. Live class creation will be activated once your profile is approved.', 'عذراً، حسابك كأستاذ ما زال قيد المراجعة والتدقيق من طرف الإدارة. سيتم تفعيل ميزة فتح الحصص المباشرة فور موافقة المسؤول على حسابك.', "Désolé, votre compte enseignant est en attente de validation par l'administration. Les cours en direct seront activés dès l'approbation de votre profil.")
      );
      return;
    }

    // Reuse an existing non-empty live_room_id so students already in the room are never stranded
    const matchedSession = sessions.find(s => s.id === sessionId);
    const reusableRoomId =
      (existingLiveRoomId || '').trim() ||
      String(matchedSession?.live_room_id || '').trim();
    const roomId = reusableRoomId || createFreshLiveRoomId(sessionId || tutorId || user.id);
    let sessionSubject = matchedSession?.subject || editSubjects[0] || savedCategory || profile?.subjects?.[0] || profile?.category || 'Live Lesson';
    try {
      const { data: updatedSess, error: updateErr } = await supabase
        .from('sessions')
        .update({ status: 'live', live_room_id: roomId })
        .eq('id', sessionId)
        .select('subject')
        .maybeSingle();

      if (updateErr) {
        console.warn('Notice updating session status to live:', updateErr.message);
        alert(
          t(
            'Could not start live lesson: ',
            'تعذر بدء الحصة المباشرة: ',
            'Impossible de démarrer le cours en direct : '
          ) + updateErr.message
        );
        return;
      }
      if (updatedSess?.subject) sessionSubject = updatedSess.subject;
      setSessions(prev => prev.map(s => (s.id === sessionId ? { ...s, status: 'live', live_room_id: roomId } : s)));
    } catch (e: any) {
      console.warn('Notice updating session status:', e);
      alert(
        t(
          'Could not start live lesson: ',
          'تعذر بدء الحصة المباشرة: ',
          'Impossible de démarrer le cours en direct : '
        ) + (e?.message || e)
      );
      return;
    }

    // Broadcast teacher's active live room on public.tutors so booked/following students see LIVE NOW immediately
    try {
      const { data: liveRes } = await supabase.rpc('start_tutor_live_session', {
        p_room_id: roomId,
        p_subject: sessionSubject
      });
      if ((liveRes as any)?.tutor_id) {
        void triggerLivePushEdgeFunction({
          tutorId: (liveRes as any).tutor_id,
          tutorName: displayName,
          subject: sessionSubject,
          roomId
        });
      }
    } catch (e) {
      console.warn('Notice broadcasting tutor live session:', e);
    }

    setActiveMeetingRoomId(roomId);
  };

  const handleStartQuickZoomSession = async () => {
    if (!isApprovedByAdmin) {
      alert(
        t('Sorry, your tutor account is pending approval by administration. Live class creation will be activated once your profile is approved.', 'عذراً، حسابك كأستاذ ما زال قيد المراجعة والتدقيق من طرف الإدارة. سيتم تفعيل ميزة فتح الحصص المباشرة فور موافقة المسؤول على حسابك.', "Désolé, votre compte enseignant est en attente de validation par l'administration. Les cours en direct seront activés dès l'approbation de votre profil.")
      );
      return;
    }

    let realId = tutorId;
    if (!realId && user?.id) {
      const { data: tData } = await supabase.from('tutors').select('id').eq('user_id', user.id).maybeSingle();
      realId = tData?.id || null;
      if (realId) setTutorId(realId);
    }

    let roomId = createFreshLiveRoomId(realId || user.id);
    let liveSubject = editSubjects[0] || savedCategory || profile?.subjects?.[0] || profile?.category || 'Live Zoom Class';

    if (realId) {
      try {
        const { data: todayActiveSessions } = await supabase
          .from('sessions')
          .select('id, subject, status, live_room_id')
          .eq('tutor_id', realId)
          .eq('date', todayStr)
          .in('status', ['live', 'confirmed'])
          .order('start_time', { ascending: true });

        const activeSess =
          todayActiveSessions?.find(s => s.status === 'live') ||
          todayActiveSessions?.[0] ||
          null;

        if (activeSess?.id) {
          const existingRoomId = String(activeSess.live_room_id || '').trim();
          if (existingRoomId) {
            roomId = existingRoomId;
          }
          const { error: liveErr } = await supabase
            .from('sessions')
            .update({ status: 'live', live_room_id: roomId })
            .eq('id', activeSess.id);
          if (liveErr) {
            console.warn('Notice setting session live:', liveErr.message);
          } else {
            setSessions(prev => prev.map(s => (s.id === activeSess.id ? { ...s, status: 'live', live_room_id: roomId } : s)));
          }
          if (activeSess.subject) {
            liveSubject = activeSess.subject;
          }
        }
      } catch (_) {}
    }

    // Mark tutor as LIVE in public.tutors so matching students can join directly
    try {
      const { data: liveRes } = await supabase.rpc('start_tutor_live_session', {
        p_room_id: roomId,
        p_subject: liveSubject
      });
      if ((liveRes as any)?.tutor_id) {
        void triggerLivePushEdgeFunction({
          tutorId: (liveRes as any).tutor_id,
          tutorName: displayName,
          subject: liveSubject,
          roomId
        });
      }
    } catch (e) {
      console.warn('Notice broadcasting tutor live session:', e);
    }

    setActiveMeetingRoomId(roomId);
  };



  const upcomingBookings = sessions
    .filter(s => s.status === 'confirmed' && s.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time))
    .slice(0, 5)
    .map(s => ({
      date: fmtDate(language, s.date, { weekday: 'short', month: 'short', day: 'numeric' }),
      time: fmtClock(language, s.start_time),
      student: studentNames[s.student_id] || t('Student', 'طالب', 'Élève'),
      subject: s.subject || t('Private lesson', 'حصة خاصة', 'Cours particulier')
    }));

  if (activeMeetingRoomId) {
    return (
      <Suspense
        fallback={
          <div className="fixed inset-0 z-50 flex items-center justify-center tm-canvas">
            <PetalLoader size={44} />
          </div>
        }
      >
        <LiveMeetingRoom
          roomId={activeMeetingRoomId}
          userName={displayName}
          userAvatar={editAvatarUrl || profile?.avatarUrl}
          userId={user.id}
          isTutor={true}
          language={language}
          onClose={endTutorLiveBroadcast}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      {/* Clean Sticky Glass Header — Maximum Negative Space (Logo + Bell + Avatar only); hidden on desktop where topnav carries brand & tabs */}
      <header className="tm-glass-bar backdrop-blur-md border-b px-5 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-3 sticky top-0 z-20 lg:hidden">
        <div className="flex items-center justify-between gap-6">
          <div className="flex items-center select-none shrink-0">
            <img
              src={themeMode === 'dark' ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
              alt="Teach Me"
              className="h-7 w-auto block"
            />
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setTab('questions')}
              className="relative w-10 h-10 rounded-full tm-surface-subtle active:scale-95 transition-transform duration-150 flex items-center justify-center"
              aria-label={t('Questions & Alerts', 'الأسئلة والتنبيهات', 'Questions')}
            >
              <PhBell size={20} weight="regular" className="tm-ink" />
              {unanswered > 0 && (
                <span className="absolute top-1.5 end-1.5 min-w-[15px] h-[15px] px-1 bg-[#F59E0B] text-[#091747] text-[9.5px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-[var(--tm-surface)]">
                  {unanswered > 9 ? '9+' : unanswered}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('profile')}
              aria-label={t('Profile', 'الملف', 'Profil')}
              className="w-10 h-10 rounded-full overflow-hidden bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 transition-transform duration-150 flex items-center justify-center text-white text-sm font-bold select-none shrink-0 ring-2 ring-[var(--tm-border)]"
            >
              {editAvatarUrl ? (
                <img
                  src={editAvatarUrl}
                  alt={displayName}
                  onError={() => setEditAvatarUrl('')}
                  className="w-full h-full object-cover"
                />
              ) : (
                displayName.charAt(0).toUpperCase()
              )}
            </button>
          </div>
        </div>
      </header>

      <div key={tab} className="flex-1 overflow-y-auto pb-28 lg:pb-10">
        {tab === 'home' && (
          <div className="px-5 pt-6 pb-8 space-y-5 lg:px-8 xl:px-10 lg:pt-8 lg:pb-10 lg:space-y-6 tm-stagger">
            {/* Direct Greeting + Compact Quick Action Pills */}
            <section className="lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4">
              <div className="text-start lg:min-w-0 lg:max-w-full lg:justify-self-start">
                <h1 className="text-[22px] sm:text-[24px] !leading-[1.3] tracking-[-0.015em] text-start flex items-baseline gap-1.5 flex-wrap">
                  <span className="font-semibold tm-ink">{t('Hi,', 'مرحبا،', 'Bonjour,')}</span>
                  <span className="font-black tm-brand-text truncate max-w-full">{displayName.split(' ')[0]}</span>
                </h1>
                <p className="text-[13px] tm-ink-muted mt-1 font-medium">
                  {t('Tutor Dashboard', 'لوحة الأستاذ', 'Espace professeur')}
                  {status === 'approved' && (
                    <span className="tm-brand-text font-semibold"> · {t('Verified', 'حساب معتمد', 'Vérifié')}</span>
                  )}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 mt-5 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:gap-2.5 lg:shrink-0 lg:justify-self-center">
                {[
                  { img: '/images/icons/personal.webp', label: t('Edit Profile', 'تعديل الملف', 'Profil'), onClick: () => setIsEditingProfileModal(true) },
                  { img: '/images/icons/messages.webp', label: t('Questions', 'الأسئلة', 'Questions'), onClick: () => setTab('questions') },
                  { img: '/images/icons/schedule.webp', label: t('Schedule', 'أوقاتي', 'Horaires'), onClick: openScheduleModal },
                ].map(({ img, label, onClick }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={onClick}
                    className="h-11 px-2.5 rounded-full tm-soft-pill flex items-center justify-center gap-1.5 select-none lg:px-4 cursor-pointer"
                  >
                    <img src={img} alt="" aria-hidden="true" width={20} height={20} decoding="async" className="w-[20px] h-[20px] object-contain shrink-0" />
                    <span className="text-[12px] font-bold tm-ink leading-[1.6] truncate min-w-0">{label}</span>
                  </button>
                ))}
              </div>

              <div className="hidden lg:block lg:justify-self-end" aria-hidden="true" />
            </section>

            {/* Account Status Notice (Only if not approved) */}
            {status !== 'approved' && (
              <div className={`rounded-[20px] p-4 border flex items-start gap-3 text-start ${
                status === 'pending' ? 'bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300' :
                status === 'info_requested' ? 'tm-surface-subtle tm-border tm-brand-text' :
                'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
              }`}>
                <PhShieldWarning size={22} weight="regular" className="shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-bold text-sm">
                    {status === 'pending' && t('Application Under Review', 'الطلب قيد المراجعة', 'Candidature en cours d\'examen')}
                    {status === 'info_requested' && t('Additional Information Required', 'مطلوب معلومات إضافية', 'Informations complémentaires requises')}
                    {status === 'suspended' && t('Tutor Account Suspended', 'تم تعليق حساب المعلم', 'Compte tuteur suspendu')}
                    {status === 'banned' && t('Tutor Account Banned', 'تم حظر حساب المعلم', 'Compte tuteur banni')}
                    {status === 'rejected' && t('Application Rejected', 'تم رفض الطلب', 'Candidature rejetée')}
                  </p>
                  <p className="text-xs leading-relaxed opacity-90">
                    {status === 'pending' && t('Your tutor application is under review by our team. Live classes activate once approved.', 'طلبك كأستاذ قيد المراجعة من طرف الإدارة. سيتم تفعيل الحصص المباشرة فور الموافقة.', 'Votre candidature est en cours d\'examen. Les cours en direct seront activés dès l\'approbation.')}
                    {status === 'info_requested' && t('Please email supporting credentials to support@teachme.com.', 'يرجى إرسال الشهادات الداعمة إلى support@teachme.com.', 'Veuillez envoyer vos justificatifs à support@teachme.com.')}
                    {status === 'suspended' && t('Your account is temporarily suspended. Contact support@teachme.com.', 'تم تعليق حسابك مؤقتاً. تواصل مع support@teachme.com.', 'Votre compte est temporairement suspendu.')}
                    {status === 'banned' && t('Your account has been permanently suspended.', 'تم حظر حسابك نهائياً من علمني.', 'Votre compte a été banni définitivement.')}
                    {status === 'rejected' && t('Your application was not approved. Contact support for details.', 'لم يتم قبول طلبك. تواصل مع الإدارة لمزيد من التفاصيل.', 'Votre candidature n\'a pas été retenue.')}
                  </p>
                </div>
              </div>
            )}

            {/* Unified 2x2 (Phone) / 1x4 (Tablet) Hairline-Divided Metrics Surface */}
            <section className="tm-surface rounded-[22px] border tm-border overflow-hidden">
              <div className="grid grid-cols-2 md:grid-cols-4">
                {[
                  { Icon: PhUsers, label: t('Total Students', 'إجمالي الطلاب', 'Total élèves'), value: String(totalStudents) },
                  { Icon: PhStar, label: t('Rating', 'التقييم', 'Note'), value: dbReviewCount > 0 && dbRating != null ? `${dbRating.toFixed(1)} (${dbReviewCount})` : '—', isAmber: true },
                  { Icon: PhWallet, label: t('This Month', 'هذا الشهر', 'Ce mois-ci'), value: `${totalEarnings.toLocaleString()} ${CURRENCY_CODE}` },
                  { Icon: PhChartLineUp, label: t('Sessions', 'الحصص', 'Sessions'), value: String(totalSessionsCount) },
                ].map(({ Icon, label, value, isAmber }, idx) => (
                  <div
                    key={label}
                    className={`p-5 lg:p-6 text-start ${idx < 2 ? 'border-b md:border-b-0 tm-border' : ''} ${idx % 2 === 0 ? 'border-e tm-border' : ''} ${idx === 1 ? 'md:border-e tm-border' : ''}`}
                  >
                    <Icon
                      size={22}
                      weight={isAmber && dbReviewCount > 0 ? 'fill' : 'regular'}
                      className={isAmber ? 'text-[#F59E0B] mb-3.5' : 'tm-brand-text mb-3.5'}
                    />
                    <p className="text-[22px] font-extrabold tm-ink leading-tight tabular-nums">{value}</p>
                    <p className="text-xs tm-ink-muted font-medium mt-1">{label}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Pending Student Questions Banner (Only when unanswered > 0) */}
            {unanswered > 0 && (
              <button
                type="button"
                onClick={() => setTab('questions')}
                className="w-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-[20px] p-4 lg:px-5 flex items-center justify-between gap-3 active:scale-[0.98] transition-transform text-start lg:cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PhChatCircleDots size={24} weight="regular" className="text-white shrink-0" />
                  <div className="min-w-0">
                    <p className="font-bold text-sm truncate">{unanswered} {t('Unanswered Questions', 'أسئلة بانتظار ردك', 'Questions en attente')}</p>
                    <p className="text-[#DBEAFE] text-xs mt-1 truncate">{t('Students are waiting for your reply', 'الطلاب في انتظار إجابتك', 'Les élèves attendent votre réponse')}</p>
                  </div>
                </div>
                <PhCaretRight size={18} weight="bold" className={`text-white/80 shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* Desktop 2-Column Workspace: Live Classroom & Video + Today's Sessions */}
            <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              {/* Live Classroom & Intro Video Card */}
              <section className="lg:col-span-5 xl:col-span-4">
                <h2 className="font-extrabold tm-ink text-[17px] inline-flex items-center gap-2 mb-3.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                  {t('Live Classroom & Video', 'الحصة المباشرة والفيديو', 'Cours en direct & Vidéo')}
                </h2>
                <div className="tm-surface rounded-[22px] border tm-border p-5 space-y-5">
                  <button
                    type="button"
                    onClick={handleStartQuickZoomSession}
                    className="w-full h-12 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full font-bold text-sm shadow-[0_8px_20px_rgba(37,99,235,0.24)] active:scale-[0.98] transition-transform flex items-center justify-center gap-2 select-none lg:cursor-pointer"
                  >
                    <PhVideoCamera size={19} weight="fill" />
                    <span>{t('Start Live Class Now', 'بدء حصة مباشرة الآن', 'Démarrer un cours en direct')}</span>
                  </button>

                  <div className="pt-4 border-t tm-border flex items-center justify-between gap-4 text-start">
                    {tutorVideoUrl ? (
                      <>
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <PhCheckCircle size={20} weight="fill" className="text-emerald-500 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold tm-ink">{t('Intro video active', 'الفيديو التعريفي مفعّل', 'Vidéo active')}</p>
                            <p className="text-xs tm-ink-muted truncate mt-0.5">
                              {t('Visible on your student profile (≤ 60s)', 'ظاهر للطلاب في ملفك الشخصي (≤ 60 ثانية)', 'Visible sur votre profil (≤ 60s)')}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsVideoModalOpen(true)}
                          className="h-9 px-3.5 rounded-full tm-surface-subtle tm-brand-text border tm-border text-xs font-bold shrink-0 active:scale-95 transition-transform lg:cursor-pointer"
                        >
                          {t('Manage', 'إدارة', 'Gérer')}
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold tm-ink">{t('No intro video yet', 'لا يوجد فيديو تعريفي بعد', 'Pas encore de vidéo')}</p>
                          <p className="text-xs tm-ink-muted mt-0.5">{t('Add a short intro (max 1 min) to attract students', 'أضف فيديو قصيراً (دقيقة كحد أقصى) لجذب الطلاب', 'Ajoutez une vidéo (1 min max) pour attirer les élèves')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsVideoModalOpen(true)}
                          className="h-9 px-4 rounded-full tm-surface-subtle tm-brand-text border tm-border text-xs font-bold shrink-0 active:scale-95 transition-transform lg:cursor-pointer"
                        >
                          {t('Add Video', 'إضافة فيديو', 'Ajouter')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </section>

              {/* Today's Sessions */}
              <section className="lg:col-span-7 xl:col-span-8">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-extrabold tm-ink text-[17px] inline-flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                    {t("Today's Sessions", 'جلسات اليوم', 'Sessions du jour')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('schedule')}
                    className="inline-flex items-center gap-1 tm-brand-text text-xs font-bold py-1 lg:cursor-pointer"
                  >
                    {t('Full schedule', 'عرض الجدول', 'Tout voir')}
                    <PhCaretRight size={14} weight="bold" className={language === 'ar' ? 'rotate-180' : ''} />
                  </button>
                </div>

                {todaySessions.length > 0 ? (
                  <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-1 xl:grid-cols-2 lg:gap-4">
                    {todaySessions.map((session) => (
                      <div key={session.id} className="tm-surface rounded-[20px] border tm-border p-4 text-start space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-full bg-[#2563EB] flex items-center justify-center text-white text-sm font-bold shrink-0">
                              {session.avatar}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold tm-ink text-[15px] truncate">{session.student}</p>
                              <p className="text-xs tm-ink-muted truncate mt-0.5">{session.subject} · {session.duration}</p>
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            <p className="text-xs font-bold tm-brand-text tabular-nums">{session.time}</p>
                            <span className={`inline-block mt-1 text-[10.5px] px-2.5 py-0.5 rounded-full font-bold ${
                              session.status === 'live'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'tm-surface-subtle tm-brand-text'
                            }`}>
                              {session.status === 'live' ? t('Live', 'مباشر', 'En direct') : t('Confirmed', 'مؤكدة', 'Confirmé')}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleStartLesson(session.id, session.liveRoomId)}
                          className="w-full h-10 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full text-xs font-bold active:scale-[0.98] transition-transform flex items-center justify-center gap-1.5 lg:cursor-pointer"
                        >
                          <PhVideoCamera size={16} weight="fill" />
                          <span>
                            {session.status === 'live'
                              ? t('Join live lesson', 'دخول الحصة المباشرة', 'Rejoindre le cours')
                              : t('Start live lesson', 'بدء الحصة المباشرة', 'Démarrer le cours')}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="tm-surface rounded-[22px] border tm-border p-6 lg:py-10 text-center flex flex-col items-center">
                    <img src="/images/icons/schedule.webp" alt="" aria-hidden="true" width={44} height={44} loading="lazy" decoding="async" className="w-11 h-11 object-contain mb-2.5 drop-shadow-[0_4px_8px_rgba(15,23,42,0.10)]" />
                    <p className="text-sm font-bold tm-ink">
                      {t('No sessions scheduled today', 'لا توجد جلسات مجدولة اليوم', 'Aucune session aujourd\'hui')}
                    </p>
                    <p className="text-xs tm-ink-muted mt-1 max-w-[240px] lg:max-w-md leading-relaxed">
                      {t('Keep your weekly availability updated so students can book with you.', 'حدّث أوقات تفرغك الأسبوعية ليتمكن الطلاب من الحجز معك بسهولة.', 'Mettez à jour vos disponibilités pour recevoir des réservations.')}
                    </p>
                    <button
                      type="button"
                      onClick={openScheduleModal}
                      className="mt-4 h-10 px-5 rounded-full tm-soft-pill tm-brand-text text-xs font-bold cursor-pointer"
                    >
                      {t('Manage Availability', 'تعديل أوقات التفرغ', 'Gérer mes horaires')}
                    </button>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {tab === 'questions' && (
          <div className="px-5 pt-6 pb-8 space-y-5 lg:px-8 xl:px-10 lg:pt-8 lg:pb-10 lg:space-y-6 tm-stagger">
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-[22px] font-extrabold tm-ink leading-tight inline-flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                {t('Student Questions', 'أسئلة الطلاب', 'Questions des élèves')}
              </h1>
              <span className="text-xs tm-brand-text font-bold tm-surface-subtle border tm-border px-3 py-1 rounded-full tabular-nums shrink-0">
                {unanswered} {t('pending', 'قيد الانتظار', 'en attente')}
              </span>
            </div>

            {questions.length === 0 ? (
              <div className="tm-surface rounded-[22px] border tm-border px-6 py-12 lg:py-16 text-center flex flex-col items-center space-y-2.5">
                <PhQuestion size={34} weight="regular" className="tm-brand-text mb-1" />
                <p className="text-sm font-bold tm-ink">
                  {t('No questions yet', 'لا توجد أسئلة بعد', 'Pas encore de questions')}
                </p>
                <p className="text-xs tm-ink-muted max-w-[250px] lg:max-w-md leading-relaxed">
                  {t('Questions submitted by students will appear here so you can answer them quickly.', 'ستظهر هنا أسئلة الطلاب لتتمكن من الإجابة عليها بسرعة ومساعدتهم.', 'Les questions des élèves apparaîtront ici pour que vous puissiez y répondre.')}
                </p>
              </div>
            ) : (
              <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-5 lg:items-start">
                {questions.map((q) => (
                  <div key={q.id} className="tm-surface rounded-[22px] border tm-border overflow-hidden text-start">
                    <div className="p-5 pb-4">
                      <div className="flex items-start gap-3.5">
                        <img
                          src={q.studentAvatar}
                          alt={q.studentName}
                          className="w-11 h-11 rounded-2xl object-cover border tm-border shrink-0"
                          onError={e => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(q.studentName || 'Student')}&background=2563EB&color=fff`; }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold tm-ink text-[15px] truncate">{q.studentName}</p>
                            <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                              q.isAnswered
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}>
                              {q.isAnswered ? t('Answered', 'تمت الإجابة', 'Répondu') : t('Pending', 'قيد الانتظار', 'En attente')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-xs tm-surface-subtle tm-brand-text px-2.5 py-0.5 rounded-full font-semibold">{q.subject}</span>
                            <span className="text-xs tm-ink-muted tabular-nums">{new Date(q.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 tm-surface-subtle rounded-2xl p-3.5 border tm-border">
                        <p className="text-sm tm-ink leading-relaxed">{q.question}</p>
                      </div>
                    </div>

                    {q.isAnswered && q.answer && (
                      <div className="px-5 pb-5">
                        <div className="bg-emerald-500/10 rounded-2xl p-3.5 border-s-4 border-emerald-500">
                          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1.5 inline-flex items-center gap-1.5">
                            <PhCheckCircle size={15} weight="fill" />
                            {t('Your Answer', 'إجابتك', 'Votre réponse')}
                          </p>
                          <p className="text-sm tm-ink leading-relaxed">{q.answer}</p>
                        </div>
                      </div>
                    )}

                    {!q.isAnswered && (
                      <div className="px-5 pb-5 border-t tm-border pt-4">
                        <div className="flex items-end gap-2.5">
                          <textarea
                            value={answerInputs[q.id] || ''}
                            onChange={e => setAnswerInputs(prev => ({ ...prev, [q.id]: e.target.value }))}
                            placeholder={t('Write your answer...', 'اكتب إجابتك هنا...', 'Écrivez votre réponse...')}
                            aria-label={t('Write your answer', 'اكتب إجابتك هنا', 'Écrivez votre réponse')}
                            rows={2}
                            className="flex-1 px-4 py-3 rounded-2xl tm-surface-subtle border tm-border text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none transition-colors resize-none"
                          />
                          <button
                            type="button"
                            onClick={() => submitAnswer(q.id)}
                            disabled={!answerInputs[q.id]?.trim() || submittingAnswer === q.id}
                            aria-label={t('Send answer', 'إرسال الإجابة', 'Envoyer')}
                            className="w-11 h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full disabled:opacity-40 transition-transform active:scale-95 shrink-0 flex items-center justify-center"
                          >
                            {submittingAnswer === q.id
                              ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                              : <PhPaperPlaneRight size={18} weight="fill" className={language === 'ar' ? 'rotate-180' : ''} />
                            }
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'schedule' && (() => {
          const today = new Date();
          const startOfWeek = new Date(today);
          startOfWeek.setDate(today.getDate() - today.getDay());
          const dayLabels =
            language === 'ar'
              ? ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']
              : language === 'fr'
              ? ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
              : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          const bookingDates = new Set(
            sessions.filter(s => s.status === 'confirmed' || s.status === 'live').map(s => (s.date || '').slice(0, 10))
          );
          const weekDays = Array.from({ length: 7 }, (_, i) => {
            const d = new Date(startOfWeek);
            d.setDate(startOfWeek.getDate() + i);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const isToday =
              d.getFullYear() === today.getFullYear() &&
              d.getMonth() === today.getMonth() &&
              d.getDate() === today.getDate();
            const hasActivity = bookingDates.has(iso) || scheduleSlots.some(slot => slot.dayIdx === i);
            return { dateObj: d, iso, label: dayLabels[i], num: d.getDate(), isToday, hasActivity };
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

          const daySlots = scheduleSlots.filter(slot => slot.dayIdx === selectedScheduleDayIdx);
          const displaySlots = daySlots.length > 0 ? daySlots : scheduleSlots;

          const localizeSlotDay = (slot: { dayIdx: number; day: string }) => {
            return DAYS_EN[slot.dayIdx] || slot.day;
          };

          return (
            <div className="px-5 pt-6 pb-20 space-y-5 relative lg:px-8 xl:px-10 lg:pt-8 lg:pb-10 lg:space-y-6 tm-stagger">
              {/* Minimal Editorial Top Header (Matches Student Schedule 99%) */}
              <div className="text-start lg:flex lg:items-end lg:justify-between lg:gap-4">
                <div>
                  <p className="text-[13px] font-medium tm-ink-muted">{fullDateLabel}</p>
                  <h1 className="text-[28px] font-extrabold tm-ink leading-tight mt-1">
                    {headerTitle}
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={openScheduleModal}
                  className="hidden lg:inline-flex items-center gap-2 h-10 px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-[0_6px_16px_rgba(37,99,235,0.24)] active:scale-[0.97] transition-transform cursor-pointer shrink-0 select-none"
                >
                  <PhPlus size={16} weight="bold" />
                  <span>{t('Manage Availability', 'تعديل أوقات التفرغ', 'Gérer mes horaires')}</span>
                </button>
              </div>

              {/* Clean Borderless 7-Day Horizontal Strip */}
              <section className="py-1 lg:p-0">
                <div className="grid grid-cols-7 gap-0.5 lg:gap-2 lg:bg-[var(--tm-surface)] lg:rounded-[20px] lg:border lg:border-[var(--tm-border)] lg:p-3">
                  {weekDays.map((d, i) => {
                    const isSelected = i === selectedScheduleDayIdx;
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        onClick={() => setSelectedScheduleDayIdx(i)}
                        className={`flex flex-col items-center py-1 rounded-2xl active:scale-95 transition-transform select-none lg:py-2.5 lg:cursor-pointer lg:transition-colors ${
                          isSelected ? 'lg:bg-[#2563EB]/10' : 'lg:hover:bg-[var(--tm-surface-subtle)]'
                        }`}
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
                              : d.hasActivity
                              ? 'bg-[#2563EB]/35'
                              : 'bg-transparent'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Vertical Timeline Feed (Desktop: 2-column Bookings + Availability Grid) */}
              <section className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
                {/* Featured Timeline Row — Next Booking OR Weekly Availability Summary */}
                <div className="lg:col-span-5">
                  <h2 className="hidden lg:inline-flex items-center gap-2 font-extrabold tm-ink text-[16px] lg:mb-4">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                    {t('Upcoming Bookings', 'الحجوزات القادمة', 'Réservations à venir')}
                  </h2>
                  <div className="space-y-4">
                  {upcomingBookings.length > 0 ? (
                    upcomingBookings.map((b, idx) => {
                      const isFeatured = idx === 0;
                      const isLast = idx === upcomingBookings.length - 1 && displaySlots.length === 0;
                      return (
                        <div key={`booking-${idx}`} className="flex items-stretch gap-3.5">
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
                          {isFeatured ? (
                            <div className="flex-1 min-w-0 bg-[#2563EB] text-white rounded-[22px] p-4 shadow-[0_14px_30px_rgba(37,99,235,0.28)] text-start">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-bold text-[15.5px] leading-snug truncate">{b.subject}</p>
                                <span className="text-xs text-white/85 font-semibold shrink-0 tabular-nums">{b.time}</span>
                              </div>
                              <p className="text-xs text-white/85 mt-1 truncate">{b.student} · {b.date}</p>
                            </div>
                          ) : (
                            <div className="flex-1 min-w-0 tm-surface rounded-[18px] border px-4 py-3.5 text-start">
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-bold tm-ink text-[14.5px] truncate">{b.subject}</p>
                                <span className="text-xs tm-ink-muted font-medium shrink-0 tabular-nums">{b.time}</span>
                              </div>
                              <p className="text-xs tm-ink-muted mt-1 truncate">{b.student} · {b.date}</p>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex items-stretch gap-3.5">
                      <div className="w-5 shrink-0 flex flex-col items-center lg:hidden">
                        <span className="mt-4 w-5 h-5 rounded-full bg-[var(--tm-canvas)] border-[1.5px] border-[#2563EB] flex items-center justify-center shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
                        </span>
                        {displaySlots.length > 0 && (
                          <span className="w-[1.5px] flex-1 bg-[#2563EB]/30 mt-2 rounded-full min-h-[24px]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 bg-[#2563EB] text-white rounded-[22px] p-4 lg:p-5 shadow-[0_14px_30px_rgba(37,99,235,0.26)] text-start">
                        <div className="flex items-baseline justify-between gap-2">
                          <h2 className="font-bold text-[15.5px] leading-snug">
                            {t('No upcoming bookings', 'لا توجد حجوزات قادمة', 'Aucune réservation')}
                          </h2>
                          <span className="text-xs text-white/80 font-medium shrink-0">
                            {selectedDay.isToday ? t('Today', 'اليوم', 'Aujourd\'hui') : selectedDay.label}
                          </span>
                        </div>
                        <p className="text-xs text-white/85 mt-1.5 leading-relaxed">
                          {t(
                            'Set your available teaching hours so students can book lessons with you.',
                            'أضف أوقات تفرغك للتدريس ليتمكن الطلاب من حجز حصصك مباشرة.',
                            'Ajoutez vos disponibilités pour permettre aux élèves de réserver.'
                          )}
                        </p>
                        <div className="mt-4 flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-white/90">
                            {scheduleSlots.length} {t('available slots', 'أوقات متاحة', 'créneaux')}
                          </span>
                          <button
                            type="button"
                            onClick={openScheduleModal}
                            aria-label={t('Edit availability', 'تعديل الأوقات', 'Modifier')}
                            className="w-10 h-10 rounded-[14px] bg-white text-[#2563EB] flex items-center justify-center shadow-sm active:scale-95 transition-transform shrink-0 lg:cursor-pointer"
                          >
                            <PhPlus size={20} weight="bold" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                  </div>
                </div>

                {/* Availability Slots on the Vertical Timeline (Desktop: 2-Column Card Grid) */}
                {displaySlots.length > 0 ? (
                  <div className="lg:col-span-7">
                    <div className="hidden lg:flex items-center justify-between gap-3 lg:mb-4">
                      <h2 className="inline-flex items-center gap-2 font-extrabold tm-ink text-[16px]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                        {t('Weekly Availability', 'أوقات التفرغ الأسبوعية', 'Disponibilités hebdomadaires')}
                      </h2>
                      <span className="text-xs tm-brand-text font-bold tm-surface-subtle border tm-border px-3 py-1 rounded-full tabular-nums">
                        {displaySlots.length} {t('slots', 'أوقات', 'créneaux')}
                      </span>
                    </div>
                    <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3.5">
                      {displaySlots.map((slot, i) => {
                        const isLast = i === displaySlots.length - 1;
                        return (
                          <div key={`slot-${i}`} className="flex items-stretch gap-3.5">
                            <div className="w-5 shrink-0 flex flex-col items-center lg:hidden">
                              <span className="mt-4 w-3 h-3 rounded-full bg-[var(--tm-canvas)] border-[2px] border-[#2563EB] shrink-0" />
                              {!isLast && (
                                <span className="w-[1.5px] flex-1 bg-[#2563EB]/30 mt-2 rounded-full min-h-[24px]" />
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={openScheduleModal}
                              className="flex-1 min-w-0 tm-surface rounded-[18px] border tm-border px-4 py-3.5 text-start active:scale-[0.99] transition-transform lg:cursor-pointer lg:hover:border-[#2563EB]/40"
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <p className="font-bold tm-ink text-[14.5px] truncate">{localizeSlotDay(slot)}</p>
                                <span dir="ltr" className="text-xs tm-brand-text font-bold shrink-0 tabular-nums">
                                  {slot.startTime} – {slot.endTime}
                                </span>
                              </div>
                              <p className="text-xs tm-ink-muted mt-1">
                                {t('Available for student bookings', 'متاح لحجوزات الطلاب', 'Disponible pour réservation')}
                              </p>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="hidden lg:flex lg:col-span-7 flex-col space-y-4">
                    <h2 className="inline-flex items-center gap-2 font-extrabold tm-ink text-[16px]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                      {t('Weekly Availability', 'أوقات التفرغ الأسبوعية', 'Disponibilités hebdomadaires')}
                    </h2>
                    <div className="tm-surface rounded-[22px] border tm-border p-8 text-center flex flex-col items-center justify-center">
                      <PhClock size={30} weight="regular" className="tm-brand-text mb-2.5" />
                      <p className="text-sm font-bold tm-ink">
                        {t('No availability slots set', 'لم يتم تحديد أوقات تفرغ بعد', 'Aucun créneau défini')}
                      </p>
                      <p className="text-xs tm-ink-muted mt-1 max-w-sm leading-relaxed">
                        {t('Add your weekly teaching hours so students can book sessions directly.', 'أضف ساعات التدريس الأسبوعية ليتمكن الطلاب من الحجز مباشرة.', 'Ajoutez vos horaires hebdomadaires pour recevoir des réservations.')}
                      </p>
                      <button
                        type="button"
                        onClick={openScheduleModal}
                        className="mt-4 h-10 px-5 rounded-full tm-surface-subtle tm-brand-text border tm-border text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                      >
                        {t('Add Availability Slots', 'إضافة أوقات التفرغ', 'Ajouter des créneaux')}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          );
        })()}

        {tab === 'profile' && (
          <div className="pb-8 lg:pb-10 text-start">
            {/* Full-Bleed Edge-to-Edge Cover Banner */}
            <div className="relative h-44 sm:h-52 lg:h-60 w-full rounded-none overflow-hidden bg-[radial-gradient(circle_at_20%_25%,#60A5FA_0%,transparent_55%),radial-gradient(circle_at_85%_75%,#1D4ED8_0%,transparent_55%),linear-gradient(135deg,#1E40AF_0%,#2563EB_55%,#3B82F6_100%)]">
              {editBannerUrl && (
                <img
                  src={editBannerUrl}
                  alt=""
                  onError={() => setEditBannerUrl('')}
                  className="w-full h-full object-cover"
                />
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/40 via-black/15 to-transparent"
              />
              <label className="absolute top-3 end-3 bg-black/40 backdrop-blur-md text-white border border-white/15 rounded-full px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform select-none shadow-sm">
                <PhCamera size={14} weight="bold" />
                <span>{bannerUploading ? t('Uploading', 'جاري الرفع', 'Envoi') : t('Cover', 'الغلاف', 'Couverture')}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleBannerUpload}
                  className="hidden"
                  disabled={bannerUploading}
                />
              </label>
            </div>

            {/* Profile Identity & Summary Strip */}
            <div className="px-5 lg:px-8 xl:px-10">
              {/* Overlapping Circular Avatar */}
              <div className="relative -mt-12 w-24 h-24 shrink-0">
                <div className="w-24 h-24 rounded-full ring-4 ring-[var(--tm-canvas)] overflow-hidden shadow-md bg-[#EFF6FF] flex items-center justify-center">
                  {editAvatarUrl ? (
                    <img
                      src={editAvatarUrl}
                      alt={displayName}
                      onError={() => setEditAvatarUrl('')}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[#2563EB] text-3xl font-extrabold select-none">
                      {displayName.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
                <label
                  aria-label={t('Upload Profile Photo', 'رفع الصورة الشخصية', 'Changer la photo')}
                  className="absolute bottom-0 end-0 w-8 h-8 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white ring-2 ring-[var(--tm-canvas)] flex items-center justify-center shadow-sm cursor-pointer active:scale-95 transition-transform"
                >
                  <PhCamera size={14} weight="bold" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                    disabled={avatarUploading}
                  />
                </label>
              </div>

              {/* Clean Single Header Row */}
              <div className="flex items-start justify-between gap-3 mt-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h1 className="text-[21px] font-extrabold tm-ink leading-tight truncate">
                      {language === 'ar' && profile?.nameAr ? profile.nameAr : displayName}
                    </h1>
                    {status === 'approved' && (
                      <PhSealCheck size={19} weight="fill" className="text-[#2563EB] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs font-medium tm-ink-muted mt-1 truncate">
                    {savedCategory || t('Verified Tutor', 'أستاذ معتمد', 'Professeur vérifié')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingProfileModal(true)}
                  className="h-9 px-4 rounded-full bg-[#091747] dark:bg-white text-white dark:text-[#091747] text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform select-none lg:cursor-pointer"
                >
                  <PhPencilSimple size={14} weight="bold" />
                  <span>{t('Edit', 'تعديل', 'Modifier')}</span>
                </button>
              </div>

              {savedBio && (
                <p dir="auto" className="text-[13.5px] tm-ink-muted leading-relaxed mt-3 max-w-3xl">
                  {savedBio}
                </p>
              )}

              {/* Clean 3-Column Summary Stats Strip */}
              <div className="mt-5 py-3.5 border-y tm-border grid grid-cols-3 divide-x rtl:divide-x-reverse divide-[var(--tm-border)] text-center">
                <div className="px-2">
                  <PhStar size={16} weight="fill" className="text-[#F59E0B] mx-auto mb-1" />
                  <p className="tabular-nums text-[15px] font-extrabold tm-ink">
                    {dbReviewCount > 0 && dbRating != null ? dbRating.toFixed(1) : '—'}
                  </p>
                  <p className="text-[11px] tm-ink-muted mt-0.5">{t('Rating', 'التقييم', 'Note')}</p>
                </div>
                <div className="px-2">
                  <PhUsers size={16} weight="regular" className="tm-brand-text mx-auto mb-1" />
                  <p className="tabular-nums text-[15px] font-extrabold tm-ink">
                    <CountUpText value={totalStudents} />
                  </p>
                  <p className="text-[11px] tm-ink-muted mt-0.5">{t('Students', 'الطلاب', 'Élèves')}</p>
                </div>
                <div className="px-2">
                  <PhWallet size={16} weight="regular" className="tm-brand-text mx-auto mb-1" />
                  <p className="tabular-nums text-[15px] font-extrabold tm-ink truncate">
                    {editHourlyRate > 0 ? (
                      <>
                        <CountUpText value={editHourlyRate} />{' '}
                        <span className="text-xs font-bold">{CURRENCY_CODE}</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </p>
                  <p className="text-[11px] tm-ink-muted mt-0.5">{t('Rate', 'السعر', 'Tarif')}</p>
                </div>
              </div>
            </div>

            {/* Cohesive Lower Profile Sections */}
            <div className="px-5 lg:px-8 xl:px-10 mt-6 space-y-6 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              {/* Intro Video Section */}
              <section className="space-y-3 lg:col-span-5 xl:col-span-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="font-extrabold tm-ink text-[16px] inline-flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                    {t('Intro Video', 'الفيديو التعريفي', 'Vidéo de présentation')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsVideoModalOpen(true)}
                    className="h-9 px-3.5 rounded-full tm-surface-subtle tm-brand-text border tm-border text-xs font-bold shrink-0 active:scale-95 transition-transform lg:cursor-pointer"
                  >
                    {tutorVideoUrl ? t('Manage', 'إدارة', 'Gérer') : t('Add Video', 'إضافة فيديو', 'Ajouter')}
                  </button>
                </div>
                {tutorVideoUrl ? (
                  <div className="tm-surface rounded-[20px] border tm-border p-3.5 lg:p-4">
                    <TutorVideoIntro
                      videoUrl={tutorVideoUrl}
                      tutorName={displayName}
                      language={language}
                      hideHeading
                    />
                  </div>
                ) : (
                  <div className="tm-surface rounded-[20px] border tm-border p-4 lg:p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold tm-ink">{t('No intro video yet', 'لا يوجد فيديو تعريفي بعد', 'Pas encore de vidéo')}</p>
                      <p className="text-xs tm-ink-muted mt-1">{t('Add a short intro (max 1 min) to attract students', 'أضف فيديو قصيرا (دقيقة كحد أقصى) لجذب الطلاب', 'Ajoutez une vidéo (1 min max) pour attirer les élèves')}</p>
                    </div>
                    <PhVideoCamera size={22} weight="regular" className="tm-brand-text shrink-0" />
                  </div>
                )}
              </section>

              <div className="space-y-6 lg:col-span-7 xl:col-span-8 lg:row-span-2">
                {/* My Stats — Clean Grouped Hairline List */}
                <section>
                  <h3 className="font-extrabold tm-ink text-[16px] mb-3 inline-flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                    {t('My Stats', 'إحصاءاتي', 'Mes stats')}
                  </h3>
                  <div className="tm-surface rounded-[20px] border tm-border overflow-hidden tm-divider">
                    <div className="flex items-center justify-between gap-3 px-4 py-3.5 lg:px-5 lg:py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <PhUsers size={19} weight="regular" className="tm-brand-text shrink-0" />
                        <span className="text-sm tm-ink-muted font-medium truncate">
                          {t('Total Students', 'إجمالي الطلاب', 'Total des élèves')}
                        </span>
                      </div>
                      <span className="font-bold text-sm tm-ink tabular-nums shrink-0">
                        <CountUpText value={totalStudents} />
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3.5 lg:px-5 lg:py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <PhBookOpenText size={19} weight="regular" className="tm-brand-text shrink-0" />
                        <span className="text-sm tm-ink-muted font-medium truncate">
                          {t('Sessions Completed', 'الحصص المكتملة', 'Sessions terminées')}
                        </span>
                      </div>
                      <span className="font-bold text-sm tm-ink tabular-nums shrink-0">
                        <CountUpText value={completedSessions} />
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3.5 lg:px-5 lg:py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <PhStar size={19} weight="regular" className="text-[#F59E0B] shrink-0" />
                        <span className="text-sm tm-ink-muted font-medium truncate">
                          {t('Average Rating', 'متوسط التقييم', 'Évaluation moyenne')}
                        </span>
                      </div>
                      <span className="font-bold text-sm tm-ink tabular-nums shrink-0">
                        {dbReviewCount > 0 && dbRating != null
                          ? `${dbRating.toFixed(1)} (${dbReviewCount})`
                          : t('No reviews yet', 'لا توجد تقييمات', 'Aucun avis')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3.5 lg:px-5 lg:py-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <PhWallet size={19} weight="regular" className="tm-brand-text shrink-0" />
                        <span className="text-sm tm-ink-muted font-medium truncate">
                          {t('Monthly Earnings', 'الأرباح الشهرية', 'Revenus mensuels')}
                        </span>
                      </div>
                      <span className="font-bold text-sm tm-ink tabular-nums shrink-0">
                        <CountUpText value={totalEarnings} suffix={` ${CURRENCY_CODE}`} />
                      </span>
                    </div>
                  </div>
                </section>

                {/* Settings — Language & Dark Mode */}
                <section>
                  <h3 className="font-extrabold tm-ink text-[16px] mb-3 inline-flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                    {t('Settings', 'الإعدادات', 'Paramètres')}
                  </h3>
                  <div className="tm-surface rounded-[20px] border tm-border overflow-hidden tm-divider">
                    <button
                      type="button"
                      onClick={() => onChangeLanguage(language === 'en' ? 'ar' : language === 'ar' ? 'fr' : 'en')}
                      className="w-full flex items-center gap-3.5 px-4 py-3.5 lg:px-5 lg:py-4 text-start active:opacity-80 transition-opacity select-none lg:hover:bg-[var(--tm-surface-subtle)] lg:cursor-pointer"
                    >
                      <PhTranslate size={20} weight="regular" className="tm-brand-text shrink-0" />
                      <span className="flex-1 text-sm font-bold tm-ink">{t('Language', 'اللغة', 'Langue')}</span>
                      <span className="text-xs font-medium tm-ink-muted shrink-0">
                        {language === 'en' ? 'English' : language === 'ar' ? 'العربية' : 'Français'}
                      </span>
                      <PhCaretRight size={16} weight="bold" className={`tm-ink-muted shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setThemeMode(prev => prev === 'light' ? 'dark' : 'light')}
                      className="w-full flex items-center gap-3.5 px-4 py-3.5 lg:px-5 lg:py-4 text-start active:opacity-80 transition-opacity select-none lg:hover:bg-[var(--tm-surface-subtle)] lg:cursor-pointer"
                    >
                      {themeMode === 'light'
                        ? <PhMoonStars size={20} weight="regular" className="tm-brand-text shrink-0" />
                        : <PhSunDim size={20} weight="regular" className="text-amber-400 shrink-0" />}
                      <span className="flex-1 text-sm font-bold tm-ink">{t('Appearance', 'المظهر', 'Apparence')}</span>
                      <span className="text-xs font-medium tm-ink-muted shrink-0">
                        {themeMode === 'light' ? t('Light', 'نهاري', 'Clair') : t('Dark', 'ليلي', 'Sombre')}
                      </span>
                      <PhCaretRight size={16} weight="bold" className={`tm-ink-muted shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                </section>
              </div>

              {/* Sign Out */}
              <section className="pt-1 pb-2 lg:pt-0 lg:col-span-5 xl:col-span-4">
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full h-12 rounded-full tm-surface border border-red-500/25 text-red-600 text-sm font-bold active:scale-[0.98] transition-transform flex items-center justify-center gap-2 select-none lg:cursor-pointer lg:hover:bg-red-500/5"
                >
                  <PhSignOut size={18} weight="regular" />
                  <span>{t('Sign Out', 'تسجيل الخروج', 'Se déconnecter')}</span>
                </button>
                <p className="text-center text-[11px] tm-ink-muted mt-4">Teach Me · v2.0</p>
              </section>
            </div>
          </div>
        )}
        {tab === 'messages' && (
          <div className="px-5 pt-6 pb-8 space-y-5 lg:px-8 xl:px-10 lg:pt-8 lg:pb-10 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start tm-stagger">
            {/* Conversation List Pane (Mobile: shown when !selectedConv; Desktop: persistent left/start pane) */}
            <div className={`space-y-5 lg:col-span-5 xl:col-span-4 ${selectedConv ? 'hidden lg:block' : 'block'}`}>
              <div className="flex items-center justify-between gap-3">
                <h1 className="text-[22px] font-extrabold tm-ink leading-tight inline-flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                  {t('Messages', 'رسائل الطلاب', 'Messages')}
                </h1>
                <span className="text-xs tm-brand-text font-bold tm-surface-subtle border tm-border px-3 py-1 rounded-full tabular-nums shrink-0">
                  {conversations.length} {t('chats', 'محادثة', 'discussions')}
                </span>
              </div>

              {/* 48px Pill Search (16px font, RTL logical start icon) */}
              <div className="relative">
                <PhMagnifyingGlass size={19} weight="regular" className="absolute start-4 top-1/2 -translate-y-1/2 tm-ink-muted pointer-events-none" />
                <input
                  type="text"
                  value={convSearch}
                  onChange={e => setConvSearch(e.target.value)}
                  placeholder={t('Search student or message...', 'ابحث عن طالب أو رسالة...', 'Rechercher un élève ou un message...')}
                  aria-label={t('Search student or message', 'ابحث عن طالب أو رسالة', 'Rechercher un élève ou un message')}
                  className="w-full h-12 ps-11 pe-4 rounded-full tm-surface border text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 transition-colors"
                />
              </div>

              {conversations.length === 0 ? (
                <div className="tm-surface rounded-[22px] border tm-border px-6 py-12 text-center flex flex-col items-center space-y-2.5">
                  <img src="/images/icons/messages.webp" alt="" aria-hidden="true" width={48} height={48} loading="lazy" decoding="async" className="w-12 h-12 object-contain mb-1 drop-shadow-[0_4px_8px_rgba(15,23,42,0.10)]" />
                  <p className="text-sm font-bold tm-ink">
                    {t('No student conversations yet', 'لا توجد محادثات طلاب حتى الآن', 'Aucune conversation pour le moment')}
                  </p>
                  <p className="text-xs tm-ink-muted max-w-[250px] leading-relaxed">
                    {t('When students message you, their conversations will appear here in real time.', 'عندما يرسل لك الطلاب رسائل ستظهر محادثاتهم هنا مباشرة.', 'Lorsque des élèves vous écrivent, leurs messages apparaissent ici en temps réel.')}
                  </p>
                </div>
              ) : (
                <div className="tm-surface rounded-[22px] border tm-border overflow-hidden tm-divider lg:max-h-[calc(100dvh-260px)] lg:overflow-y-auto">
                  {conversations
                    .filter(c => !convSearch.trim() || (c.participantName && c.participantName.toLowerCase().includes(convSearch.toLowerCase())) || (c.last_message && c.last_message.toLowerCase().includes(convSearch.toLowerCase())))
                    .map(conv => (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => setSelectedConv(conv)}
                        className={`w-full flex items-center justify-between gap-3.5 px-4 py-4 hover:bg-[var(--tm-surface-subtle)] active:opacity-80 transition-colors text-start select-none lg:cursor-pointer ${
                          selectedConv?.id === conv.id ? 'lg:bg-[var(--tm-surface-subtle)]' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <img
                            src={conv.participantAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(conv.participantName || 'Student')}&background=2563EB&color=fff`}
                            alt={conv.participantName}
                            className="w-12 h-12 rounded-2xl object-cover border tm-border shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="font-bold tm-ink text-[15px] truncate">{conv.participantName}</p>
                              {conv.unreadCount != null && conv.unreadCount > 0 && (
                                <span className="min-w-[18px] h-[18px] px-1.5 bg-[#F59E0B] text-[#091747] text-[10px] font-extrabold rounded-full inline-flex items-center justify-center shrink-0 tabular-nums">
                                  {conv.unreadCount}
                                </span>
                              )}
                            </div>
                            <p className="text-xs tm-ink-muted truncate mt-1">{conv.last_message || t('No messages yet', 'لا توجد رسائل بعد', 'Aucun message')}</p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className="text-[11px] tm-ink-muted font-medium tabular-nums">
                            {conv.last_message_at ? new Date(conv.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                          </span>
                          <PhCaretRight size={15} weight="bold" className={`tm-ink-muted ${language === 'ar' ? 'rotate-180' : ''}`} />
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Active Chat Thread Pane (Mobile: shown when selectedConv; Desktop: persistent right/end pane) */}
            <div className={`lg:col-span-7 xl:col-span-8 ${selectedConv ? 'block' : 'hidden lg:block'}`}>
              {selectedConv ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 tm-surface p-3.5 lg:px-5 rounded-[20px] border tm-border text-start">
                    <button
                      type="button"
                      onClick={() => setSelectedConv(null)}
                      aria-label={t('Back', 'رجوع', 'Retour')}
                      className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform lg:hidden"
                    >
                      <PhArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
                    </button>
                    <img
                      src={selectedConv.participantAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedConv.participantName || 'Student')}&background=2563EB&color=fff`}
                      alt={selectedConv.participantName}
                      className="w-10 h-10 rounded-full object-cover border tm-border shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold tm-ink text-[15px] truncate">{selectedConv.participantName}</h2>
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-1">{t('Active conversation', 'محادثة نشطة', 'Conversation active')}</p>
                    </div>
                  </div>

                  <div className="tm-surface rounded-[22px] p-4 lg:p-6 border tm-border min-h-[340px] max-h-[460px] lg:min-h-[460px] lg:max-h-[calc(100dvh-290px)] overflow-y-auto space-y-3">
                    {activeMessages.map((msg) => {
                      const isMe = msg.sender_id === user.id;
                      const timeStr = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

                      return (
                        <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[82%] lg:max-w-[68ch] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                            <div className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed text-start ${
                              isMe
                                ? 'bg-[#2563EB] text-white rounded-ee-md'
                                : 'tm-surface-subtle tm-ink border tm-border rounded-es-md'
                            }`}>
                              {msg.content}
                            </div>
                            <div className="flex items-center gap-1 text-[10.5px] tm-ink-muted mt-1 px-1 tabular-nums">
                              <span>{timeStr}</span>
                              {isMe && (
                                msg.is_read || msg.status === 'read' ? (
                                  <PhChecks size={13} weight="bold" className="tm-brand-text" />
                                ) : msg.status === 'delivered' ? (
                                  <PhChecks size={13} weight="regular" className="tm-ink-muted" />
                                ) : (
                                  <PhCheck size={13} weight="regular" className="tm-ink-muted" />
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {activeMessages.length === 0 && (
                      <div className="text-center py-12 space-y-2">
                        <PhChatCircleDots size={28} weight="regular" className="tm-ink-muted opacity-50 mx-auto" />
                        <p className="text-xs tm-ink-muted">{t('No messages in this thread yet.', 'لا توجد رسائل في هذه المحادثة بعد.', 'Aucun message pour le moment.')}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 tm-surface p-2 rounded-full border tm-border focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-blue-500/20 transition-colors">
                    <input
                      type="text"
                      value={replyInput}
                      onChange={e => setReplyInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleTeacherSendReply()}
                      placeholder={t('Write a reply...', 'اكتب رداً للطالب...', 'Écrire une réponse...')}
                      aria-label={t('Write a reply', 'اكتب رداً للطالب', 'Écrire une réponse')}
                      className="flex-1 h-10 px-4 bg-transparent text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleTeacherSendReply}
                      disabled={!replyInput.trim()}
                      aria-label={t('Send', 'إرسال', 'Envoyer')}
                      className="w-10 h-10 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-transform lg:cursor-pointer"
                    >
                      <PhPaperPlaneRight size={18} weight="fill" className={language === 'ar' ? 'rotate-180' : ''} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="tm-surface rounded-[22px] border tm-border min-h-[500px] p-10 text-center flex flex-col items-center justify-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl tm-icon-well flex items-center justify-center">
                    <PhChatCircleDots size={28} weight="regular" />
                  </div>
                  <p className="text-sm font-bold tm-ink">
                    {t('Select a student conversation', 'اختر محادثة لعرض الرسائل', 'Sélectionnez une conversation')}
                  </p>
                  <p className="text-xs tm-ink-muted max-w-sm leading-relaxed">
                    {t('Choose a thread from the list to read student messages and reply in real time.', 'اختر محادثة من القائمة الجانبية لقراءة رسائل الطلاب والرد عليها مباشرة.', 'Choisissez une discussion dans la liste pour lire et répondre en temps réel.')}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Signature Floating Blue Rounded-Square "+" Action Button (sibling of main so tm-stagger transform never traps fixed positioning; mobile only, desktop uses inline header CTA) */}
      {tab === 'schedule' && (
        <div className="fixed bottom-[86px] left-1/2 -translate-x-1/2 z-30 pointer-events-auto lg:hidden">
          <button
            type="button"
            onClick={openScheduleModal}
            aria-label={t('Add availability slot', 'إضافة وقت تفرغ', 'Ajouter un créneau')}
            className="w-13 h-13 rounded-[18px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-[0_12px_26px_rgba(37,99,235,0.38)] flex items-center justify-center active:scale-95 transition-transform duration-150 select-none"
          >
            <PhPlus size={24} weight="bold" />
          </button>
        </div>
      )}

      {/* Floating Glass GPU-Sliding-Pill Bottom Navigation (Matches StudentApp) */}
      {(() => {
        const navTabs: { id: Tab; Icon: any; label: string; badge?: number }[] = [
          { id: 'home', Icon: PhHouse, label: t('Home', 'الرئيسية', 'Accueil') },
          { id: 'messages', Icon: PhChatCircleDots, label: t('Messages', 'الرسائل', 'Messages'), badge: totalUnreadMessages },
          { id: 'questions', Icon: PhQuestion, label: t('Questions', 'الأسئلة', 'Questions'), badge: unanswered },
          { id: 'schedule', Icon: PhCalendarBlank, label: t('Schedule', 'الجدول', 'Planning') },
          { id: 'profile', Icon: PhUserCircle, label: t('Profile', 'الملف', 'Profil') },
        ];
        const activeIdx = Math.max(0, navTabs.findIndex(item => item.id === tab));
        const isRtl = language === 'ar';
        return (
          <div className="tm-desktop-topnav sticky bottom-0 z-30 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1 bg-transparent pointer-events-none w-full lg:order-first lg:top-0 lg:bottom-auto lg:p-0 lg:pointer-events-auto lg:shrink-0">
            <nav
              aria-label={t('Tutor Navigation', 'تنقل الأستاذ', 'Navigation professeur')}
              className="tm-desktop-topnav-bar relative grid grid-cols-5 w-full max-w-[520px] mx-auto rounded-[24px] tm-glass-bar backdrop-blur-xl border shadow-[0_12px_30px_rgba(15,23,42,0.14)] p-1.5 pointer-events-auto lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4 lg:w-full lg:max-w-none lg:mx-0 lg:rounded-none lg:border-x-0 lg:border-t-0 lg:border-b lg:px-8 lg:py-2.5 lg:shadow-none"
            >
              <div
                aria-hidden="true"
                className="tm-nav-pill-slider absolute top-1.5 bottom-1.5 start-1.5 w-[calc((100%-12px)/5)] rounded-[18px] bg-[#2563EB] shadow-[0_6px_16px_rgba(37,99,235,0.32)] pointer-events-none lg:hidden"
                style={{ transform: `translateX(${(isRtl ? -activeIdx : activeIdx) * 100}%)` }}
              />
              {/* Desktop Brand Logo (Start column — RTL & Dark Mode aware) */}
              <div className="hidden lg:flex items-center justify-self-start gap-2.5 shrink-0 select-none">
                <img
                  src={themeMode === 'dark' ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
                  alt="Teach Me"
                  className="h-7 w-auto block"
                />
              </div>
              <div className="contents lg:inline-flex lg:items-center lg:justify-self-center lg:gap-1 lg:p-1 lg:rounded-2xl lg:bg-[var(--tm-surface-subtle)]/90 lg:border lg:border-[var(--tm-border)]">
                {navTabs.map(({ id, Icon, label, badge }) => {
                  const isActive = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        setTab(id);
                        if (id !== 'messages') setSelectedConv(null);
                      }}
                      className={`tm-desktop-topnav-item relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-[18px] px-0.5 py-1.5 transition-transform duration-150 ease-out active:scale-95 touch-manipulation select-none lg:flex-row lg:gap-2 lg:px-3.5 lg:py-2 lg:rounded-xl lg:active:scale-[0.97] lg:cursor-pointer lg:transition-colors lg:duration-150 lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-[#2563EB] ${
                        isActive ? 'lg:bg-[#2563EB] lg:shadow-[0_4px_12px_rgba(37,99,235,0.24)]' : ''
                      }`}
                    >
                      <div className="relative">
                        <Icon
                          size={20}
                          weight={isActive ? 'fill' : 'regular'}
                          className={isActive ? 'text-white' : 'tm-ink-muted'}
                        />
                        {badge != null && badge > 0 && (
                          <span className="absolute -top-1.5 -end-2 min-w-[15px] h-[15px] px-1 bg-[#F59E0B] text-[#091747] text-[9px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-[var(--tm-surface)]">
                            {badge > 9 ? '9+' : badge}
                          </span>
                        )}
                      </div>
                      <span className={`text-[10px] font-bold tracking-tight leading-[1.4] whitespace-nowrap transition-colors duration-150 ${
                        isActive ? 'text-white' : 'tm-ink-muted'
                      }`}>
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="hidden lg:block justify-self-end" aria-hidden="true" />
            </nav>
          </div>
        );
      })()}

      {/* Profile Edit Modal */}
      {isEditingProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setIsEditingProfileModal(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Edit Profile', 'تعديل الملف الشخصي', 'Modifier le profil')}
            className="relative w-full max-w-md lg:max-w-2xl max-h-[88dvh] overflow-y-auto tm-surface rounded-[26px] lg:rounded-[28px] p-5 lg:p-6 shadow-2xl space-y-4 lg:space-y-5 border tm-border z-10 text-start tm-dialog-pop"
          >
            <div className="flex items-center justify-between border-b tm-border pb-3.5">
              <h3 className="font-extrabold tm-ink text-base">{t('Edit Profile', 'تعديل الملف الشخصي', 'Modifier le profil')}</h3>
              <button
                type="button"
                onClick={() => setIsEditingProfileModal(false)}
                aria-label={t('Close', 'إغلاق', 'Fermer')}
                className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center tm-ink tm-pressable"
              >
                <PhX size={18} weight="regular" />
              </button>
            </div>

            {profileSuccessMsg && (
              <div className="p-3 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold text-xs rounded-2xl flex items-center gap-2 animate-slide-down">
                <PhCheckCircle size={16} weight="fill" />
                <span>{profileSuccessMsg}</span>
              </div>
            )}

            <div className="space-y-4">
              {/* Profile Photo */}
              <div className="flex items-center gap-3.5">
                <img
                  src={editAvatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name || 'Tutor')}&background=2563EB&color=fff&size=120`}
                  alt={user.name}
                  className="w-14 h-14 rounded-2xl object-cover border tm-border shrink-0"
                />
                <label className="flex-1 h-11 px-4 border tm-border tm-surface-subtle tm-brand-text rounded-full text-xs font-bold flex items-center justify-center cursor-pointer active:scale-[0.98] transition-transform">
                  {avatarUploading ? t('Uploading...', 'جاري الرفع...', 'Téléchargement...') : t('Upload Profile Photo', 'رفع الصورة الشخصية', 'Changer la photo')}
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" disabled={avatarUploading} />
                </label>
              </div>

              {/* Bio with 600 char limit */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold tm-ink">{t('Bio / About', 'نبذة عنك', 'À propos')}</label>
                  <span className="text-[11px] tm-ink-muted tabular-nums">{editBio.length}/600</span>
                </div>
                <textarea
                  value={editBio}
                  onChange={e => setEditBio(e.target.value.slice(0, 600))}
                  maxLength={600}
                  rows={3}
                  placeholder={t('Describe your teaching experience and approach...', 'اكتب نبذة عن خبرتك وأسلوبك في التدريس...', 'Décrivez votre expérience...')}
                  className="w-full px-4 py-3 tm-surface-subtle border tm-border rounded-2xl text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none transition-colors resize-none"
                />
              </div>

              {/* Specialty / Category */}
              <div>
                <label className="text-xs font-bold tm-ink block mb-1.5">{t('Specialty / Category', 'التخصص الرئيسي', 'Spécialité / Catégorie')}</label>
                <input
                  type="text"
                  value={editCategory}
                  onChange={e => setEditCategory(e.target.value)}
                  placeholder={t('e.g. School Education, Languages, Technology & Finance', 'مثال: التعليم المدرسي، اللغات...', 'Ex: Éducation, Langues...')}
                  className="w-full h-11 px-4 tm-surface-subtle border tm-border rounded-2xl text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none transition-colors"
                />
              </div>

              {/* Subjects & Languages (Desktop: 2-column) */}
              <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
                {/* Subjects */}
                <div>
                  <label className="text-xs font-bold tm-ink block mb-1.5">{t('Subjects', 'المواد الدراسية', 'Matières')}</label>
                  <div className="flex gap-2 mb-2.5">
                    <input
                      type="text"
                      value={newSubjectInput}
                      onChange={e => setNewSubjectInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && newSubjectInput.trim()) {
                          e.preventDefault();
                          const val = newSubjectInput.trim();
                          if (!editSubjects.includes(val)) setEditSubjects(prev => [...prev, val]);
                          setNewSubjectInput('');
                        }
                      }}
                      placeholder={t('Add subject (e.g. Mathematics)', 'أضف مادة (مثال: الرياضيات)', 'Ajouter une matière')}
                      className="flex-1 min-w-0 h-11 px-4 tm-surface-subtle border tm-border rounded-2xl text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = newSubjectInput.trim();
                        if (val && !editSubjects.includes(val)) setEditSubjects(prev => [...prev, val]);
                        setNewSubjectInput('');
                      }}
                      aria-label={t('Add', 'إضافة', 'Ajouter')}
                      className="w-11 h-11 bg-[#2563EB] text-white rounded-2xl flex items-center justify-center shrink-0 tm-pressable lg:cursor-pointer"
                    >
                      <PhPlus size={18} weight="bold" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {editSubjects.map(s => (
                      <span key={s} className="inline-flex items-center gap-1.5 tm-surface-subtle tm-brand-text border tm-border text-xs font-semibold px-3 py-1 rounded-full">
                        {s}
                        <button
                          type="button"
                          onClick={() => setEditSubjects(prev => prev.filter(x => x !== s))}
                          aria-label={t(`Remove ${s}`, `حذف ${s}`, `Supprimer ${s}`)}
                          className="min-w-6 min-h-6 p-1 inline-flex items-center justify-center rounded-full hover:text-red-500 tm-pressable"
                        >
                          <PhX size={12} weight="bold" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Languages */}
                <div>
                  <label className="text-xs font-bold tm-ink block mb-1.5">{t('Languages', 'اللغات', 'Langues')}</label>
                  <div className="flex gap-2 mb-2.5">
                    <input
                      type="text"
                      value={newLanguageInput}
                      onChange={e => setNewLanguageInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && newLanguageInput.trim()) {
                          e.preventDefault();
                          const val = newLanguageInput.trim();
                          if (!editLanguages.includes(val)) setEditLanguages(prev => [...prev, val]);
                          setNewLanguageInput('');
                        }
                      }}
                      placeholder={t('Add language (e.g. Arabic, French)', 'أضف لغة (مثال: العربية، الفرنسية)', 'Ajouter une langue')}
                      className="flex-1 min-w-0 h-11 px-4 tm-surface-subtle border tm-border rounded-2xl text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = newLanguageInput.trim();
                        if (val && !editLanguages.includes(val)) setEditLanguages(prev => [...prev, val]);
                        setNewLanguageInput('');
                      }}
                      aria-label={t('Add', 'إضافة', 'Ajouter')}
                      className="w-11 h-11 bg-[#2563EB] text-white rounded-2xl flex items-center justify-center shrink-0 tm-pressable lg:cursor-pointer"
                    >
                      <PhPlus size={18} weight="bold" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {editLanguages.map(l => (
                      <span key={l} className="inline-flex items-center gap-1.5 tm-surface-subtle tm-ink border tm-border text-xs font-semibold px-3 py-1 rounded-full">
                        {l}
                        <button
                          type="button"
                          onClick={() => setEditLanguages(prev => prev.filter(x => x !== l))}
                          aria-label={t(`Remove ${l}`, `حذف ${l}`, `Supprimer ${l}`)}
                          className="min-w-6 min-h-6 p-1 inline-flex items-center justify-center rounded-full hover:text-red-500 tm-pressable"
                        >
                          <PhX size={12} weight="bold" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Experience & Hourly Price */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold tm-ink block mb-1.5">{t('Years of Experience', 'سنوات الخبرة', 'Années d\'expérience')}</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={editExperienceYears}
                    onChange={e => setEditExperienceYears(Number(e.target.value))}
                    className="w-full h-11 px-4 tm-surface-subtle border tm-border rounded-2xl text-[16px] tm-ink focus:border-[#2563EB] focus:outline-none tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold tm-ink block mb-1.5">{t('Hourly Rate (DZD)', 'السعر بالساعة (د.ج)', 'Tarif horaire')}</label>
                  <input
                    type="number"
                    min={0}
                    value={editHourlyRate}
                    onChange={e => setEditHourlyRate(Number(e.target.value))}
                    className="w-full h-11 px-4 tm-surface-subtle border tm-border rounded-2xl text-[16px] tm-ink focus:border-[#2563EB] focus:outline-none tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2 lg:flex lg:justify-end lg:gap-3">
              <button
                type="button"
                onClick={() => setIsEditingProfileModal(false)}
                className="h-11 tm-surface-subtle border tm-border tm-ink rounded-full font-bold text-xs active:scale-95 transition-transform lg:px-6 lg:cursor-pointer"
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={handleSaveProfileModal}
                disabled={isSavingProfile || avatarUploading}
                className="h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full font-bold text-xs active:scale-[0.98] transition-transform disabled:opacity-50 lg:px-6 lg:cursor-pointer"
              >
                {isSavingProfile ? '...' : t('Save Changes', 'حفظ التغييرات', 'Enregistrer')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Edit Modal */}
      {isEditingScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setIsEditingScheduleModal(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Edit Availability', 'تعديل أوقات التفرغ', 'Modifier le planning')}
            className="relative w-full max-w-md lg:max-w-2xl tm-surface rounded-[26px] lg:rounded-[28px] p-5 lg:p-6 shadow-2xl space-y-4 lg:space-y-5 border tm-border z-10 max-h-[85vh] overflow-y-auto text-start tm-dialog-pop"
          >
            <div className="flex items-center justify-between border-b tm-border pb-3.5">
              <h3 className="font-extrabold tm-ink text-base">{t('Edit Availability', 'تعديل أوقات التفرغ', 'Modifier le planning')}</h3>
              <button
                type="button"
                onClick={() => setIsEditingScheduleModal(false)}
                aria-label={t('Close', 'إغلاق', 'Fermer')}
                className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center tm-ink tm-pressable"
              >
                <PhX size={18} weight="regular" />
              </button>
            </div>

            {scheduleSuccessMsg && (
              <div className="p-3 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold text-xs rounded-2xl flex items-center gap-2 animate-slide-down">
                <PhCheckCircle size={16} weight="fill" />
                <span>{scheduleSuccessMsg}</span>
              </div>
            )}

            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
              <div className="tm-surface-subtle p-4 rounded-2xl space-y-3 border tm-border">
                <p className="text-xs font-bold tm-ink">{t('Add Available Slot', 'إضافة موعد متاح', 'Ajouter un créneau')}</p>
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold tm-ink-muted mb-1">
                      {t('Day', 'اليوم', 'Jour')}
                    </label>
                    <select
                      value={newSlotDay}
                      onChange={e => setNewSlotDay(e.target.value)}
                      className="w-full h-11 px-3.5 tm-surface border tm-border rounded-xl text-sm font-semibold tm-ink focus:border-[#2563EB] focus:outline-none"
                    >
                      {[
                        { val: 'Sunday', ar: 'الأحد', fr: 'Dimanche' },
                        { val: 'Monday', ar: 'الاثنين', fr: 'Lundi' },
                        { val: 'Tuesday', ar: 'الثلاثاء', fr: 'Mardi' },
                        { val: 'Wednesday', ar: 'الأربعاء', fr: 'Mercredi' },
                        { val: 'Thursday', ar: 'الخميس', fr: 'Jeudi' },
                        { val: 'Friday', ar: 'الجمعة', fr: 'Vendredi' },
                        { val: 'Saturday', ar: 'السبت', fr: 'Samedi' },
                      ].map(d => (
                        <option key={d.val} value={d.val}>
                          {language === 'ar' ? d.ar : language === 'fr' ? d.fr : d.val}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold tm-ink-muted mb-1">
                        {t('From', 'من', 'De')}
                      </label>
                      <input
                        type="time"
                        dir="ltr"
                        value={newSlotStart}
                        onChange={e => setNewSlotStart(e.target.value)}
                        className="w-full min-w-0 h-11 px-2.5 tm-surface border tm-border rounded-xl text-sm font-semibold tm-ink tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[11px] font-semibold tm-ink-muted mb-1">
                        {t('To', 'إلى', 'À')}
                      </label>
                      <input
                        type="time"
                        dir="ltr"
                        value={newSlotEnd}
                        onChange={e => setNewSlotEnd(e.target.value)}
                        className="w-full min-w-0 h-11 px-2.5 tm-surface border tm-border rounded-xl text-sm font-semibold tm-ink tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAddSlot}
                  className="w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full text-xs font-bold active:scale-[0.98] transition-transform flex items-center justify-center gap-1.5"
                >
                  <PhPlus size={15} weight="bold" />
                  <span>{t('Add Slot', 'إضافة موعد', 'Ajouter')}</span>
                </button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold tm-ink">{t('Current Slots', 'المواعيد الحالية', 'Créneaux actuels')}</p>
                {editScheduleList.map((slot, i) => (
                  <div key={i} className="flex items-center justify-between px-4 py-3 tm-surface border tm-border rounded-2xl">
                    <span className="text-xs font-bold tm-ink tabular-nums">{slot.day} · <span dir="ltr">{slot.startTime} – {slot.endTime}</span></span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(i)}
                      aria-label={t('Remove', 'حذف', 'Supprimer')}
                      className="w-8 h-8 rounded-full text-red-500 hover:bg-red-500/10 flex items-center justify-center tm-pressable"
                    >
                      <PhX size={16} weight="bold" />
                    </button>
                  </div>
                ))}
                {editScheduleList.length === 0 && (
                  <p className="text-xs tm-ink-muted text-center py-4">{t('No slots added yet', 'لم تتم إضافة مواعيد بعد', 'Aucun créneau ajouté')}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-2 lg:flex lg:justify-end lg:gap-3">
              <button
                type="button"
                onClick={() => setIsEditingScheduleModal(false)}
                className="h-11 tm-surface-subtle border tm-border tm-ink rounded-full font-bold text-xs active:scale-95 transition-transform lg:px-6 lg:cursor-pointer"
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={handleSaveScheduleModal}
                disabled={isSavingSchedule}
                className="h-11 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-full font-bold text-xs active:scale-[0.98] transition-transform disabled:opacity-50 lg:px-6 lg:cursor-pointer"
              >
                {isSavingSchedule ? '...' : t('Save Schedule', 'حفظ الجدول', 'Enregistrer')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tutor Intro Video Modal (Strict <= 60s, Direct Supabase Storage Upload) */}
      {isVideoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setIsVideoModalOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Intro Video', 'الفيديو التعريفي', 'Vidéo de présentation')}
            className="relative w-full max-w-md lg:max-w-2xl max-h-[90dvh] overflow-y-auto tm-surface rounded-t-[28px] sm:rounded-[26px] lg:rounded-[28px] border-t sm:border tm-border p-5 lg:p-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pb-5 lg:pb-6 shadow-2xl space-y-5 z-10 text-start tm-sheet-rise sm:tm-dialog-pop"
          >
            <div className="flex items-center justify-between border-b tm-border pb-3.5">
              <div>
                <h3 className="font-extrabold tm-ink text-base">
                  {t('Intro Video', 'الفيديو التعريفي', 'Vidéo de présentation')}
                </h3>
                <p className="text-xs tm-ink-muted mt-1">
                  {t('Shown to students on your profile (max 60s)', 'يظهر للطلاب في صفحتك التعريفية (الحد الأقصى دقيقة)', 'Visible sur votre profil élève (60s max)')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsVideoModalOpen(false)}
                aria-label={t('Close', 'إغلاق', 'Fermer')}
                className="w-9 h-9 rounded-full tm-surface-subtle tm-ink-muted hover:tm-ink flex items-center justify-center shrink-0 tm-pressable"
              >
                <PhX size={18} weight="regular" />
              </button>
            </div>

            {tutorVideoUrl && (
              <TutorVideoIntro
                videoUrl={tutorVideoUrl}
                tutorName={displayName}
                language={language}
                hideHeading
              />
            )}

            <VideoUploader
              tutorUserId={user.id}
              language={language}
              currentVideoUrl={tutorVideoUrl}
              onUploaded={async (publicUrl) => {
                const { error } = await supabase
                  .from('tutors')
                  .update({ video_url: publicUrl })
                  .eq('user_id', user.id);
                if (error) throw error;
                setTutorVideoUrl(publicUrl);
              }}
              onRemoved={async () => {
                const { error } = await supabase
                  .from('tutors')
                  .update({ video_url: null })
                  .eq('user_id', user.id);
                if (error) throw error;
                setTutorVideoUrl('');
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
