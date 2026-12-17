import { useState, useRef } from 'react';
import { makeT } from '../i18n';
import { ArrowLeft, Upload, Plus, Trash2, Clock, CheckCircle, Video, BookOpen, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { CURRENCY_CODE } from '../lib/config';
import { getSafeUploadExtension } from '../lib/security';
import { useBackHandler } from '../lib/backNavigation';

interface TutorRegisterScreenProps {
  user: { name: string; email: string; id: string };
  onBack: () => void;
  onComplete: (tutorData: TutorProfile) => void;
  language: 'en' | 'ar' | 'fr';
}

export type TutorProfile = {
  name: string;
  nameAr: string;
  bio: string;
  bioAr: string;
  subjects: string[];
  hourlyRate: number;
  experienceYears?: number;
  status?: string;
  languages: string[];
  videoUrl: string;
  schedule: ScheduleEntry[];
  category: string;
  certificates?: string[];
  identityVerified?: boolean;
  avatarUrl?: string;
  idDocumentUrl?: string;
  meetingSettings?: {
    muteOnJoin: boolean;
    videoOnJoin: boolean;
    waitingRoom: boolean;
    allowChat: boolean;
    allowScreenShare: boolean;
  };
};

type ScheduleEntry = {
  day: string;
  startTime: string;
  endTime: string;
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const CATEGORIES = [
  'School Education', 'University Education', 'Digital & Creative',
  'Technology & Finance', 'Languages', 'Personal Development',
  'Science & Engineering', 'Arts & Music', 'Business', 'Health & Medicine',
];
const ALL_SUBJECTS = [
  'Mathematics', 'Physics', 'Chemistry', 'Biology', 'English', 'Arabic',
  'French', 'History', 'Computer Science', 'Programming', 'Python',
  'JavaScript', 'React', 'Data Science', 'AI/ML', 'Graphic Design',
  'UI/UX Design', 'Photography', 'Video Editing', 'Music', 'Drawing',
  'Leadership', 'Public Speaking', 'Finance', 'Marketing', 'Accounting',
  'Calculus', 'Algebra', 'Geometry', 'IELTS', 'TOEFL', 'SAT Prep',
];

const STEP_TITLES_EN = ['Basic Info', 'Subjects & Rate', 'Schedule', 'Intro Video', 'Meeting Settings', 'Verification', 'Review'];
const STEP_TITLES_AR = ['معلومات أساسية', 'المواد والتسعيرة', 'جدول العمل', 'فيديو تعريفي', 'إعدادات الاجتماع', 'التأكيد والتوثيق', 'مراجعة الطلب'];
const STEP_TITLES_FR = ['Infos de base', 'Matières & Tarif', 'Planning', 'Vidéo d\'intro', 'Paramètres réunion', 'Vérification', 'Révision'];

export default function TutorRegisterScreen({ user, onBack, onComplete, language }: TutorRegisterScreenProps) {
  const STEP_TITLES = language === 'ar' ? STEP_TITLES_AR : language === 'fr' ? STEP_TITLES_FR : STEP_TITLES_EN;
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<TutorProfile>({
    name: user.name,
    nameAr: '',
    bio: '',
    bioAr: '',
    subjects: [],
    hourlyRate: 1500,
    languages: ['Arabic'],
    videoUrl: '',
    schedule: [],
    category: '',
    certificates: [],
    identityVerified: false,
    avatarUrl: '',
    meetingSettings: {
      muteOnJoin: true,
      videoOnJoin: false,
      waitingRoom: true,
      allowChat: true,
      allowScreenShare: true,
    }
  });
  const [subjectSearch, setSubjectSearch] = useState('');
  const [langInput, setLangInput] = useState('');
  const [certInput, setCertInput] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
 
  const [idFile, setIdFile] = useState<File | null>(null);
  const idFileInputRef = useRef<HTMLInputElement>(null);
 
  const [certFiles, setCertFiles] = useState<File[]>([]);
  const certFileInputRef = useRef<HTMLInputElement>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
 
  const t = makeT(language);

  useBackHandler(() => {
    if (step > 0) {
      setStep(s => s - 1);
      return true;
    }
    onBack();
    return true;
  }, true);
 
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
 
    if (file.size > 5 * 1024 * 1024) {
      alert(t('File size exceeds 5MB', 'حجم الملف يتجاوز 5 ميغابايت', 'La taille du fichier dépasse 5 Mo'));
      return;
    }
 
    const allowedAvatarMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedAvatarMimes.includes(file.type)) {
      alert(t('Only JPG, PNG, WEBP, or GIF images are allowed', 'يسمح بملفات الصور (JPG, PNG, WEBP, GIF) فقط', 'Seules les images JPG, PNG, WEBP ou GIF sont autorisées'));
      return;
    }

    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };
 
  const handleIdFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert(t('File size exceeds 5MB', 'حجم الملف يتجاوز 5 ميغابايت', 'La taille du fichier dépasse 5 Mo'));
      return;
    }
    const allowedDocMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedDocMimes.includes(file.type)) {
      alert(t('Only JPG, PNG, WEBP, or PDF files are allowed', 'يسمح بملفات JPG, PNG, WEBP أو PDF فقط', 'Seuls les fichiers JPG, PNG, WEBP ou PDF sont autorisés'));
      return;
    }
    setIdFile(file);
    setProfile(p => ({ ...p, identityVerified: true }));
  };
 
  const handleCertFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert(t('File size exceeds 5MB', 'حجم الملف يتجاوز 5 ميغابايت', 'La taille du fichier dépasse 5 Mo'));
      return;
    }
    const allowedDocMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedDocMimes.includes(file.type)) {
      alert(t('Only JPG, PNG, WEBP, or PDF files are allowed', 'يسمح بملفات JPG, PNG, WEBP أو PDF فقط', 'Seuls les fichiers JPG, PNG, WEBP ou PDF sont autorisés'));
      return;
    }
    setCertFiles(prev => [...prev, file]);
    setProfile(p => ({ ...p, certificates: [...(p.certificates || []), file.name] }));
  };

  const addSubject = (s: string) => {
    if (!profile.subjects.includes(s)) setProfile(p => ({ ...p, subjects: [...p.subjects, s] }));
  };
  const removeSubject = (s: string) => setProfile(p => ({ ...p, subjects: p.subjects.filter(x => x !== s) }));

  const addLanguage = () => {
    if (langInput.trim() && !profile.languages.includes(langInput.trim())) {
      setProfile(p => ({ ...p, languages: [...p.languages, langInput.trim()] }));
      setLangInput('');
    }
  };
  const removeLanguage = (l: string) => setProfile(p => ({ ...p, languages: p.languages.filter(x => x !== l) }));

  const addSchedule = () => {
    setProfile(p => ({ ...p, schedule: [...p.schedule, { day: 'Monday', startTime: '09:00', endTime: '12:00' }] }));
  };

  const updateSchedule = (i: number, field: keyof ScheduleEntry, value: string) => {
    setProfile(p => ({
      ...p,
      schedule: p.schedule.map((s, idx) => idx === i ? { ...s, [field]: value } : s),
    }));
  };

  const removeSchedule = (i: number) => {
    setProfile(p => ({ ...p, schedule: p.schedule.filter((_, idx) => idx !== i) }));
  };

  const handleSubmit = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      let finalAvatarUrl = profile.avatarUrl;
      let finalIdDocumentUrl = profile.idDocumentUrl || '';
      let idVerified = profile.identityVerified;
      let finalCertificates = [...(profile.certificates || [])];

      if (avatarFile) {
        const fileExt = getSafeUploadExtension(avatarFile.name, ['jpg', 'jpeg', 'png', 'webp', 'gif'], 'jpg');
        const filePath = `${user.id}/avatar-${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, avatarFile, {
            cacheControl: '3600',
            contentType: avatarFile.type,
            upsert: true
          });
        if (uploadError) {
          throw new Error(t(`Avatar upload failed: ${uploadError.message}`, `فشل تحميل الصورة الشخصية: ${uploadError.message}`, `Échec de l'envoi de la photo : ${uploadError.message}`));
        }
        const { data: { publicUrl } } = supabase.storage
          .from('avatars')
          .getPublicUrl(filePath);
        finalAvatarUrl = publicUrl;
      }

      if (idFile) {
        const fileExt = getSafeUploadExtension(idFile.name, ['jpg', 'jpeg', 'png', 'webp', 'pdf'], 'jpg');
        const privatePath = `${user.id}/id-${Date.now()}.${fileExt}`;
        // Always upload government IDs to the private id-documents bucket — never fall back to public storage
        const { error: privateErr } = await supabase.storage
          .from('id-documents')
          .upload(privatePath, idFile, {
            cacheControl: '3600',
            contentType: idFile.type,
            upsert: true
          });

        if (privateErr) {
          throw new Error(
            t(
              `ID document upload failed: ${privateErr.message}`,
              `فشل تحميل وثيقة الهوية: ${privateErr.message}`,
              `Échec de l'envoi de la pièce d'identité : ${privateErr.message}`
            )
          );
        }
        finalIdDocumentUrl = `id-documents:${privatePath}`;
        idVerified = false; // Pending admin verification
      }

      if (certFiles.length > 0) {
        finalCertificates = finalCertificates.filter(c => !certFiles.some(f => f.name === c));
        for (const file of certFiles) {
          const fileExt = getSafeUploadExtension(file.name, ['jpg', 'jpeg', 'png', 'webp', 'pdf'], 'pdf');
          const safeTitle = file.name.replace(/[|<>]/g, '_').slice(0, 80);
          const filePath = `${user.id}/cert-${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
          const { error: certUploadError } = await supabase.storage
            .from('avatars')
            .upload(filePath, file, {
              cacheControl: '3600',
              contentType: file.type,
              upsert: true
            });
          if (certUploadError) {
            throw new Error(t(`Certificate upload failed: ${certUploadError.message}`, `فشل تحميل الشهادة: ${certUploadError.message}`, `Échec de l'envoi du diplôme : ${certUploadError.message}`));
          }
          const { data: { publicUrl } } = supabase.storage
            .from('avatars')
            .getPublicUrl(filePath);
          finalCertificates.push(`${safeTitle}|${publicUrl}`);
        }
      }

      await onComplete({
        ...profile,
        avatarUrl: finalAvatarUrl || avatarPreview || profile.avatarUrl,
        idDocumentUrl: finalIdDocumentUrl,
        identityVerified: idVerified,
        certificates: finalCertificates
      });
    } catch (err: any) {
      console.error('Registration submission error:', err);
      setErrorMessage(err.message || t('Registration submission failed. Please try again.', 'فشل تقديم طلب التسجيل. يرجى المحاولة مرة أخرى.'));
    } finally {
      setSaving(false);
    }
  };

  const filteredSubjects = ALL_SUBJECTS.filter(s =>
    s.toLowerCase().includes(subjectSearch.toLowerCase()) && !profile.subjects.includes(s)
  );

  const canNext = () => {
    if (step === 0) return profile.name.trim() && profile.bio.trim() && profile.category && (avatarPreview || profile.avatarUrl);
    if (step === 1) return profile.subjects.length > 0 && profile.hourlyRate > 0;
    if (step === 2) return profile.schedule.length > 0;
    return true;
  };

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell bg-white lg:bg-[var(--tm-canvas)] flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Brand & Step-Progress Sidebar (>= 1024px) */}
      <aside className="hidden lg:flex lg:w-[320px] xl:w-[350px] shrink-0 lg:p-4 xl:p-5 lg:sticky lg:top-0 lg:h-[100dvh]">
        <div
          className="relative w-full h-full rounded-[24px] overflow-hidden flex flex-col justify-between p-7 xl:p-8 text-white select-none ring-1 ring-inset ring-white/15 shadow-[0_24px_60px_-20px_rgba(9,23,71,0.30)]"
          style={{
            background:
              'radial-gradient(ellipse 90% 65% at 15% 8%, rgba(147, 197, 253, 0.55) 0%, rgba(59, 130, 246, 0.25) 40%, transparent 70%), ' +
              'radial-gradient(ellipse 80% 70% at 90% 90%, rgba(9, 23, 71, 0.95) 0%, rgba(29, 78, 216, 0.65) 55%, transparent 80%), ' +
              'linear-gradient(160deg, #091747 0%, #1D4ED8 58%, #2563EB 100%)',
          }}
        >
          <div>
            <div className="flex items-center justify-between gap-3 mb-7">
              <img
                src="/brand/teach-me-horizontal-white.svg"
                alt="Teach Me"
                className="h-6 w-auto"
              />
              <button
                type="button"
                onClick={onBack}
                aria-label={t('Back', 'رجوع', 'Retour')}
                className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white inline-flex items-center justify-center transition-colors active:scale-95"
              >
                <ArrowLeft className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            </div>

            <h2 className="text-xl font-extrabold tracking-tight text-white">
              {t('Tutor Registration', 'التسجيل كأستاذ', 'Inscription enseignant')}
            </h2>
            <p className="text-xs text-blue-100/80 mt-1">
              {t(`Step ${step + 1} of ${STEP_TITLES.length}`, `الخطوة ${step + 1} من ${STEP_TITLES.length}`, `Étape ${step + 1} sur ${STEP_TITLES.length}`)}
            </p>

            {/* Vertical Stepper */}
            <ol className="mt-6 space-y-1.5">
              {STEP_TITLES.map((title, idx) => {
                const isDone = idx < step;
                const isCurrent = idx === step;
                return (
                  <li key={title}>
                    <button
                      type="button"
                      disabled={idx > step}
                      onClick={() => { if (idx < step) setStep(idx); }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-start transition-colors ${
                        isCurrent
                          ? 'bg-white/16 ring-1 ring-white/25 text-white'
                          : isDone
                            ? 'text-white/90 hover:bg-white/10 cursor-pointer'
                            : 'text-white/55 cursor-default'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          isCurrent
                            ? 'bg-white text-[#1D4ED8]'
                            : isDone
                              ? 'bg-emerald-400/90 text-[#091747]'
                              : 'bg-white/12 text-white/70'
                        }`}
                      >
                        {isDone ? <CheckCircle className="w-3.5 h-3.5" /> : idx + 1}
                      </span>
                      <span className="text-xs font-semibold truncate">{title}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <p className="text-[11px] leading-relaxed text-blue-100/75 pt-4 border-t border-white/15">
            {t(
              'Complete each step to publish your tutor profile and start teaching on Teach Me.',
              'أكمل كل خطوة لنشر ملفك كأستاذ والبدء في التدريس على علمني.',
              'Complétez chaque étape pour publier votre profil et commencer à enseigner sur Teach Me.'
            )}
          </p>
        </div>
      </aside>

      {/* Main Column (Mobile 100% Baseline / Desktop Focused Form Workspace) */}
      <div className="flex-1 flex flex-col min-w-0 lg:min-h-[100dvh]">
      <div className="lg:hidden bg-white border-b border-gray-100 px-4 py-4 flex items-center gap-3 sticky top-0 z-10">
        <button onClick={onBack} className="p-2 hover:bg-gray-100 rounded-xl transition-colors">
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </button>
        <div>
          <h1 className="font-bold text-gray-900">{t('Tutor Registration', 'التسجيل كأستاذ', 'Inscription enseignant')}</h1>
          <p className="text-xs text-gray-500">Step {step + 1} of {STEP_TITLES.length}: {STEP_TITLES[step]}</p>
        </div>
      </div>

      <div className="lg:hidden h-1 bg-gray-100">
        <div
          className="h-1 bg-blue-600 transition-colors duration-150 duration-500"
          style={{ width: `${((step + 1) / STEP_TITLES.length) * 100}%` }}
        />
      </div>

      {/* Desktop Step Header (>= 1024px) */}
      <div className="hidden lg:flex items-center justify-between w-full max-w-[740px] mx-auto px-8 xl:px-10 pt-8 pb-2">
        <div>
          <p className="text-xs font-semibold text-[#2563EB] uppercase tracking-wider">
            {t(`Step ${step + 1} of ${STEP_TITLES.length}`, `الخطوة ${step + 1} من ${STEP_TITLES.length}`, `Étape ${step + 1} sur ${STEP_TITLES.length}`)}
          </p>
          <h1 className="text-2xl font-extrabold text-[var(--tm-ink)] mt-0.5">{STEP_TITLES[step]}</h1>
        </div>
        <span className="text-xs font-semibold text-[var(--tm-ink-muted)] bg-[var(--tm-surface)] border border-[var(--tm-border)] px-3 py-1.5 rounded-full">
          {Math.round(((step + 1) / STEP_TITLES.length) * 100)}%
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 lg:px-8 xl:px-10 lg:py-5 space-y-4 lg:w-full lg:max-w-[740px] lg:mx-auto">
        {errorMessage && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 animate-slide-up">
            <Trash2 className="w-5 h-5 text-red-500 mt-0.5 flex-shrink-0" />
            <div className="flex-1">
              <h4 className="font-bold text-red-800 text-xs">{t('Error', 'خطأ')}</h4>
              <p className="text-xs text-red-700 mt-0.5">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage('')}
              aria-label={t('Dismiss error', 'إغلاق الخطأ', "Fermer l'erreur")}
              className="min-w-6 min-h-6 p-1 inline-flex items-center justify-center rounded-full text-red-400 hover:text-red-600 font-bold text-sm"
            >✕</button>
          </div>
        )}
        {step === 0 && (
          <div className="animate-slide-up space-y-4">
            <div className="bg-blue-50 rounded-2xl p-4 flex items-start gap-3">
              <BookOpen className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-blue-700">{t('Fill in your profile details. Students will see this information when choosing their tutor.', 'أكمل بيانات ملفك. سيرى الطلاب هذه المعلومات عند اختيار أستاذهم.', 'Complétez votre profil. Les élèves verront ces informations au moment de choisir leur enseignant.')}</p>
            </div>

            <div className="tm-surface rounded-[22px] border tm-border p-4">
              <label className="block text-sm font-semibold text-gray-700 mb-3">{t('Profile Photo *', 'الصورة الشخصية *', 'Photo de profil *')}</label>
              <div className="flex items-center gap-4">
                {avatarPreview || profile.avatarUrl ? (
                  <img
                    src={avatarPreview || profile.avatarUrl}
                    alt="Preview"
                    className="w-20 h-20 rounded-2xl object-cover shadow-lg border border-slate-100"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-400 to-indigo-600 flex items-center justify-center text-white text-2xl font-bold shadow-lg">
                    {profile.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex-1">
                  <input
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2.5 border-2 border-dashed border-blue-200 rounded-xl text-sm text-blue-600 font-medium hover:bg-blue-50 transition-colors flex items-center justify-center gap-2 touch-press"
                  >
                    <Upload className="w-4 h-4" />
                    {avatarPreview || profile.avatarUrl ? t('Change Photo', 'تغيير الصورة', 'Changer la photo') : t('Upload Photo', 'رفع صورة', 'Télécharger la photo')}
                  </button>
                </div>
              </div>
            </div>

            <div className="tm-surface rounded-[22px] border tm-border p-4 lg:p-6 space-y-4">
              <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    {t('Full Name (English) *', 'الاسم الكامل (بالإنجليزية) *', 'Nom complet (Anglais) *')}
                  </label>
                  <input
                    value={profile.name}
                    onChange={e => setProfile(p => ({ ...p, name: e.target.value }))}
                    placeholder="Dr. John Smith"
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-outfit"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    {t('Full Name (Arabic) — اللغة العربية', 'الاسم الكامل (بالعربية) *', 'Nom complet (Arabe) *')}
                  </label>
                  <input
                    value={profile.nameAr}
                    onChange={e => setProfile(p => ({ ...p, nameAr: e.target.value }))}
                    placeholder="د. جون سميث"
                    dir="rtl"
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-cairo"
                  />
                </div>
              </div>
              <div className="lg:max-w-[340px]">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  {t('Category *', 'التخصص / الفئة *', 'Catégorie *')}
                </label>
                <select
                  value={profile.category}
                  onChange={e => setProfile(p => ({ ...p, category: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 bg-white"
                >
                  <option value="">{t('Select a category...', 'اختر التخصص...', 'Sélectionnez une catégorie...')}</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    {t('Bio / Introduction (English) *', 'السيرة الذاتية / التعريف (بالإنجليزية) *', 'Bio / Présentation (Anglais) *')}
                  </label>
                  <textarea
                    value={profile.bio}
                    onChange={e => setProfile(p => ({ ...p, bio: e.target.value }))}
                    placeholder={t(
                      'Tell students about your background, teaching style, and achievements...',
                      'عرّف الطلاب بخلفيتك التعليمية وأسلوبك التدريسي وإنجازاتك...',
                      'Parlez aux étudiants de votre parcours, style d\'enseignement...'
                    )}
                    rows={4}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 resize-none font-outfit"
                  />
                  <p className="text-xs tm-ink-muted mt-1">{profile.bio.length}/500 {t('characters', 'حرف', 'caractères')}</p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    {t('Bio (Arabic) — السيرة الذاتية', 'السيرة الذاتية / التعريف (بالعربية) *', 'Bio / Présentation (Arabe) *')}
                  </label>
                  <textarea
                    value={profile.bioAr}
                    onChange={e => setProfile(p => ({ ...p, bioAr: e.target.value }))}
                    placeholder="عرّف بنفسك للطلاب..."
                    rows={3}
                    dir="rtl"
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 resize-none font-cairo"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
 
        {step === 1 && (
          <div className="animate-slide-up space-y-4">
            <div className="tm-surface rounded-[22px] border tm-border p-4">
              <label className="block text-sm font-semibold text-gray-700 mb-1">
                {t('Your Subjects *', 'المواد الدراسية التي تدرسها *', 'Vos matières *')}
              </label>
              <p className="text-xs tm-ink-muted mb-3">
                {t(
                  'Type any subject you can teach and press Enter or the + button to add it',
                  'اكتب أي مادة دراسية تدرسها واضغط Enter أو زر + لإضافتها',
                  'Saisissez une matière et appuyez sur Entrée ou le bouton +'
                )}
              </p>
              <div className="flex gap-2 mb-3 lg:max-w-[520px]">
                <input
                  value={subjectSearch}
                  onChange={e => setSubjectSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && subjectSearch.trim()) {
                      e.preventDefault();
                      addSubject(subjectSearch.trim());
                      setSubjectSearch('');
                    }
                  }}
                  placeholder={t('e.g. Mathematics, Python...', 'مثال: الرياضيات، بايثون...', 'ex: Mathématiques, Python...')}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-outfit"
                />
                <button
                  onClick={() => {
                    if (subjectSearch.trim()) {
                      addSubject(subjectSearch.trim());
                      setSubjectSearch('');
                    }
                  }}
                  className="px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors flex items-center gap-1 text-sm font-semibold touch-press"
                >
                  <Plus className="w-4 h-4" />
                  {t('Add', 'إضافة', 'Ajouter')}
                </button>
              </div>
              {profile.subjects.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {profile.subjects.map(s => (
                    <span key={s} className="flex items-center gap-1.5 bg-blue-100 text-blue-700 text-xs font-medium px-3 py-1.5 rounded-full">
                      {s}
                      <button
                        type="button"
                        onClick={() => removeSubject(s)}
                        aria-label={t(`Remove ${s}`, `حذف ${s}`, `Supprimer ${s}`)}
                        className="min-w-6 min-h-6 p-1 inline-flex items-center justify-center hover:bg-blue-200 rounded-full transition-colors"
                      ><Trash2 className="w-3 h-3" /></button>
                    </span>
                  ))}
                </div>
              )}
              {subjectSearch && filteredSubjects.length > 0 && (
                <div>
                  <p className="text-xs tm-ink-muted mb-1.5">{t('Suggestions:', 'الاقتراحات:', 'Suggestions :')}</p>
                  <div className="max-h-36 overflow-y-auto space-y-1 border border-gray-100 rounded-xl p-2 lg:max-w-[520px]">
                    {filteredSubjects.slice(0, 8).map(s => (
                      <button
                        key={s}
                        onClick={() => { addSubject(s); setSubjectSearch(''); }}
                        className="w-full text-start px-3 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 rounded-lg transition-colors flex items-center gap-2"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
 
            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
              <div className="tm-surface rounded-[22px] border tm-border p-4 lg:p-5">
                <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                  {t('Hourly Rate (DZD) *', 'سعر الساعة (بالدينار الجزائري) *', 'Tarif horaire (DZD) *')}
                </label>
                <div className="relative">
                  <span className="absolute start-4 top-1/2 -translate-y-1/2 text-gray-500 font-semibold">{CURRENCY_CODE}</span>
                  <input
                    type="number"
                    min="500"
                    max="10000"
                    value={profile.hourlyRate}
                    onChange={e => setProfile(p => ({ ...p, hourlyRate: parseInt(e.target.value) || 0 }))}
                    className="w-full ps-12 pe-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-outfit"
                  />
                </div>
                <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
                  {[1000, 1500, 2000, 2500, 3000].map(rate => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setProfile(p => ({ ...p, hourlyRate: rate }))}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors duration-150 flex-shrink-0 ${
                        profile.hourlyRate === rate
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'border-gray-200 text-gray-600 hover:border-blue-300'
                      }`}
                    >{rate} {CURRENCY_CODE}</button>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl p-4 lg:p-5 shadow-sm lg:border lg:border-[var(--tm-border)]">
                <label htmlFor="tutor-languages-input" className="block text-sm font-semibold text-gray-700 mb-2">
                  {t('Languages Spoken', 'اللغات التي تتحدثها', 'Langues parlées')}
                </label>
                {profile.languages.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-3">
                    {profile.languages.map(lang => (
                      <span key={lang} className="flex items-center gap-1.5 bg-blue-100 text-blue-700 text-xs font-medium px-3 py-1.5 rounded-full">
                        {lang}
                        <button
                          type="button"
                          onClick={() => removeLanguage(lang)}
                          aria-label={t(`Remove ${lang}`, `حذف ${lang}`, `Supprimer ${lang}`)}
                          className="min-w-6 min-h-6 p-1 inline-flex items-center justify-center hover:bg-blue-200 rounded-full transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    id="tutor-languages-input"
                    value={langInput}
                    onChange={e => setLangInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addLanguage();
                      }
                    }}
                    placeholder={t('Add language...', 'إضافة لغة...', 'Ajouter une langue...')}
                    className="flex-1 px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-outfit"
                  />
                  <button
                    type="button"
                    onClick={addLanguage}
                    className="px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors touch-press font-semibold"
                  >
                    {t('Add', 'إضافة', 'Ajouter')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
 
        {step === 2 && (
          <div className="animate-slide-up space-y-4">
            <div className="bg-blue-50 rounded-2xl p-4 flex items-start gap-3 text-start">
              <Clock className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-blue-700">
                {t(
                  'Set your weekly availability. Students will book sessions based on your schedule.',
                  'حدد جدول عملك الأسبوعي. سيقوم الطلاب بحجز الحصص بناءً على جدولك.',
                  'Définissez votre disponibilité hebdomadaire. Les étudiants réserveront en fonction.'
                )}
              </p>
            </div>
 
            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
              {profile.schedule.map((slot, i) => (
                <div key={i} className="tm-surface rounded-[22px] border tm-border p-4 lg:border lg:border-[var(--tm-border)] animate-slide-up">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-semibold text-gray-800 text-sm">{t('Slot', 'الفترة', 'Créneau')} {i + 1}</h4>
                    <button
                      type="button"
                      onClick={() => removeSchedule(i)}
                      aria-label={t(`Remove slot ${i + 1}`, `حذف الفترة ${i + 1}`, `Supprimer le créneau ${i + 1}`)}
                      className="min-w-6 min-h-6 p-1.5 inline-flex items-center justify-center text-red-400 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-start">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('Day', 'اليوم', 'Jour')}</label>
                      <select
                        value={slot.day}
                        onChange={e => updateSchedule(i, 'day', e.target.value)}
                        className="w-full px-2 py-2 rounded-lg border border-gray-200 text-xs focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 bg-white"
                      >
                        {DAYS.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('Start', 'البداية', 'Début')}</label>
                      <input
                        type="time"
                        value={slot.startTime}
                        onChange={e => updateSchedule(i, 'startTime', e.target.value)}
                        className="w-full px-2 py-2 rounded-lg border border-gray-200 text-xs focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">{t('End', 'النهاية', 'Fin')}</label>
                      <input
                        type="time"
                        value={slot.endTime}
                        onChange={e => updateSchedule(i, 'endTime', e.target.value)}
                        className="w-full px-2 py-2 rounded-lg border border-gray-200 text-xs focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
 
            <button
              onClick={addSchedule}
              className="w-full py-3 border-2 border-dashed border-blue-200 rounded-2xl text-sm text-blue-600 font-medium hover:bg-blue-50 transition-colors flex items-center justify-center gap-2 touch-press"
            >
              <Plus className="w-4 h-4" />
              {t('Add Time Slot', 'إضافة فترة زمنية', 'Ajouter un créneau')}
            </button>
 
            {profile.schedule.length === 0 && (
              <div className="text-center py-8 tm-ink-muted">
                <Clock className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm font-semibold">{t('No schedule added yet', 'لم تتم إضافة جدول عمل بعد', 'Aucun planning ajouté')}</p>
                <p className="text-xs mt-1">{t('Add at least one available time slot', 'أضف فترة عمل واحدة متاحة على الأقل', 'Ajoutez au moins un créneau disponible')}</p>
              </div>
            )}
          </div>
        )}
 
        {step === 3 && (
          <div className="animate-slide-up space-y-4">
            <div className="bg-indigo-50 rounded-2xl p-4 flex items-start gap-3 text-start">
              <Video className="w-5 h-5 text-indigo-600 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-indigo-700">
                {t(
                  'Add a short introduction video (60–120 seconds) to help students connect with you. Tutors with videos get 3x more bookings!',
                  'أضف فيديو تعريفياً قصيراً (60-120 ثانية) لمساعدة الطلاب على التعرف عليك. المعلمون الذين لديهم فيديو يحصلون على حجوزات أكثر بثلاثة أضعاف!',
                  'Ajoutez une courte vidéo de présentation (60-120s) pour vous faire connaître. Les tuteurs avec vidéos reçoivent 3x plus de réservations!'
                )}
              </p>
            </div>
 
            <div className="tm-surface rounded-[22px] border tm-border p-4 lg:p-5 text-start">
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                {t('YouTube / Vimeo Video URL', 'رابط فيديو تعريفي من يوتيوب / فيميو', 'URL de la vidéo YouTube / Vimeo')}
              </label>
              <input
                value={profile.videoUrl}
                onChange={e => setProfile(p => ({ ...p, videoUrl: e.target.value }))}
                placeholder="https://youtube.com/watch?v=..."
                className="w-full lg:max-w-[520px] px-4 py-3 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-outfit"
              />
            </div>
 
            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-start">
              {profile.videoUrl ? (
                <div className="bg-white rounded-2xl shadow-sm lg:border lg:border-[var(--tm-border)] overflow-hidden">
                  <div className="aspect-video bg-gray-900 flex items-center justify-center relative">
                    <div className="absolute inset-0 bg-gradient-to-br from-blue-900/50 to-indigo-900/50" />
                    <div className="relative text-center text-white">
                      <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mx-auto mb-3">
                        <div className="w-0 h-0 border-t-[10px] border-t-transparent border-b-[10px] border-b-transparent border-l-[18px] border-l-white ml-1" />
                      </div>
                      <p className="text-sm font-medium">{t('Video Preview', 'معاينة الفيديو', 'Aperçu de la vidéo')}</p>
                      <p className="text-xs text-white/60 mt-1">{profile.videoUrl.slice(0, 40)}...</p>
                    </div>
                  </div>
                  <div className="p-3 bg-green-50 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    <p className="text-xs text-green-700 font-medium">{t('Video URL added successfully', 'تمت إضافة رابط الفيديو بنجاح', 'URL de la vidéo ajoutée avec succès')}</p>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-2xl p-8 shadow-sm text-center border-2 border-dashed border-gray-200">
                  <Video className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-sm font-medium text-gray-500">{t('No video added', 'لم تتم إضافة فيديو بعد', 'Aucune vidéo ajoutée')}</p>
                  <p className="text-xs tm-ink-muted mt-1">{t('Optional but highly recommended', 'اختياري ولكن موصى به للغاية', 'Optionnel mais fortement recommandé')}</p>
                </div>
              )}

              <div className="bg-amber-50 rounded-2xl p-4 text-start">
                <h4 className="text-sm font-semibold text-amber-800 mb-2 flex items-center gap-1.5">
                  <Video className="w-4 h-4 shrink-0" />
                  <span>{t('Video Tips', 'نصائح لتصوير الفيديو', 'Conseils pour la vidéo')}</span>
                </h4>
                <ul className="text-xs text-amber-700 space-y-1.5">
                  <li>• {t('Show your enthusiasm for the subject', 'أظهر شغفك وحماسك للمادة التي تدرسها', 'Montrez votre enthousiasme pour la matière')}</li>
                  <li>• {t('Keep it between 60–120 seconds', 'اجعل مدته بين 60 و120 ثانية', 'Gardez-le entre 60 et 120 secondes')}</li>
                </ul>
              </div>
            </div>
          </div>
        )}
 
        {step === 4 && profile.meetingSettings && (
          <div className="animate-slide-up space-y-4 text-start">
            <div className="bg-blue-50 rounded-2xl p-4 flex items-start gap-3">
              <Clock className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-blue-700">
                {t(
                  'Configure meeting preferences for Jitsi Meet classrooms.',
                  'ضبط تفضيلات الاجتماع للفصول الدراسية عبر Jitsi Meet.',
                  'Configurez vos préférences de réunion pour la classe Jitsi Meet.'
                )}
              </p>
            </div>
 
            <div className="tm-surface rounded-[22px] border tm-border p-4 space-y-4">
              <h3 className="font-semibold text-gray-800 text-sm mb-3">
                {t('Classroom Preferences', 'تفضيلات الفصل الدراسي', 'Préférences de la classe')}
              </h3>
 
              {[
                {
                  key: 'muteOnJoin',
                  title: t('Mute on Join', 'كتم الصوت عند الانضمام', 'Couper le micro à l\'entrée'),
                  desc: t('Automatically mute participants microphone when they join the call.', 'كتم ميكروفون المشاركين تلقائياً عند انضمامهم.', 'Couper le micro des participants lorsqu\'ils rejoignent.')
                },
                {
                  key: 'videoOnJoin',
                  title: t('Start with Video Muted', 'بدء الفيديو مكتوماً', 'Démarrer avec la caméra désactivée'),
                  desc: t('Automatically disable cameras when joining the classroom.', 'تعطيل الكاميرات تلقائياً عند دخول الفصل الدراسي.', 'Désactiver les caméras à l\'entrée de la classe.')
                },
                {
                  key: 'waitingRoom',
                  title: t('Enable Waiting Room/Lobby', 'تمكين غرفة الانتظار / اللوبي', 'Activer la salle d\'attente'),
                  desc: t('Students must wait for you to admit them into the meeting room.', 'يجب على الطلاب انتظار قبولك لهم لدخول غرفة الاجتماع.', 'Les étudiants doivent attendre votre admission pour entrer.')
                },
                {
                  key: 'allowChat',
                  title: t('Allow Chat Messaging', 'السماح بالمراسلة والدردشة', 'Autoriser le chat'),
                  desc: t('Enable text-based chat inside the virtual meeting room.', 'تمكين الدردشة النصية داخل غرفة الاجتماع الافتراضية.', 'Autoriser le chat écrit dans la salle virtuelle.')
                },
                {
                  key: 'allowScreenShare',
                  title: t('Allow Screen Sharing', 'السماح بمشاركة الشاشة', 'Autoriser le partage d\'écran'),
                  desc: t('Allow students to present or share their screens.', 'السماح للطلاب بعرض أو مشاركة شاشاتهم.', 'Permettre aux étudiants de partager leur écran.')
                }
              ].map(item => (
                <label key={item.key} className="flex items-start justify-between gap-4 py-2 border-b border-gray-50 last:border-0 cursor-pointer">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-gray-800">{item.title}</p>
                    <p className="text-[10px] tm-ink-muted mt-0.5">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={(profile.meetingSettings as any)[item.key]}
                    onChange={e => setProfile(p => ({
                      ...p,
                      meetingSettings: {
                        ...p.meetingSettings!,
                        [item.key]: e.target.checked
                      }
                    }))}
                    className="w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
 
        {step === 5 && (
          <div className="animate-slide-up space-y-4">
            <div className="bg-blue-50 rounded-2xl p-4 flex items-start gap-3 text-start">
              <Upload className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
              <p className="text-sm text-blue-700">
                {t(
                  'Submit your verification documents to help speed up your application approval.',
                  'يرجى تقديم وثائق التحقق والمستندات للمساعدة في تسريع عملية مراجعة وتفعيل حسابك.',
                  'Veuillez soumettre vos documents de vérification pour accélérer l\'approbation.'
                )}
              </p>
            </div>
 
            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-start">
              <div className="tm-surface rounded-[22px] border tm-border p-4 lg:p-5 space-y-4 text-start">
                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                    {t('Professional Certificates (Optional)', 'الشهادات المهنية (اختياري)', 'Certificats professionnels (Optionnel)')}
                  </label>
                  <div className="flex gap-2 mb-2">
                    <input
                      type="text"
                      placeholder="e.g. TEFL, Math Degree..."
                      value={certInput}
                      onChange={e => setCertInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && certInput.trim()) {
                          e.preventDefault();
                          setProfile(p => ({ ...p, certificates: [...(p.certificates || []), certInput.trim()] }));
                          setCertInput('');
                        }
                      }}
                      className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-blue-400 focus:ring-2 focus:ring-blue-50 transition-colors duration-150 font-outfit"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (certInput.trim()) {
                          setProfile(p => ({ ...p, certificates: [...(p.certificates || []), certInput.trim()] }));
                          setCertInput('');
                        }
                      }}
                      className="px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors touch-press font-semibold"
                    >
                      {t('Add Text', 'إضافة نص', 'Ajouter')}
                    </button>
                  </div>
                  <input
                    type="file"
                    ref={certFileInputRef}
                    onChange={handleCertFileChange}
                    className="hidden"
                    accept="image/*,application/pdf"
                  />
                  <button
                    type="button"
                    onClick={() => certFileInputRef.current?.click()}
                    className="w-full py-2.5 border border-dashed border-indigo-200 rounded-xl text-xs text-indigo-600 font-semibold hover:bg-indigo-50 transition-colors flex items-center justify-center gap-2 touch-press"
                  >
                    <Upload className="w-4 h-4" />
                    {t('Attach Certificate File', 'إرفاق ملف شهادة', 'Joindre un fichier de certificat')}
                  </button>

                  {profile.certificates && profile.certificates.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {profile.certificates.map(c => (
                        <span key={c} className="flex items-center gap-1.5 bg-blue-50 text-blue-700 text-xs font-medium px-2.5 py-1.5 rounded-full">
                          {c.includes('|') ? c.split('|')[0] : c}
                          <button
                            type="button"
                            onClick={() => {
                              setProfile(p => ({ ...p, certificates: (p.certificates || []).filter(x => x !== c) }));
                              setCertFiles(prev => prev.filter(f => f.name !== c));
                            }}
                            aria-label={t(`Remove ${c.includes('|') ? c.split('|')[0] : c}`, `حذف ${c.includes('|') ? c.split('|')[0] : c}`, `Supprimer ${c.includes('|') ? c.split('|')[0] : c}`)}
                            className="min-w-6 min-h-6 p-1 inline-flex items-center justify-center hover:bg-blue-100 rounded-full"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="tm-surface rounded-[22px] border tm-border p-4 lg:p-5 space-y-3 text-start">
                <label className="block text-sm font-semibold text-gray-700">
                  {t('Identity Verification (Optional)', 'التحقق من الهوية (اختياري)', 'Vérification d\'identité (Optionnel)')}
                </label>
                <p className="text-xs tm-ink-muted">
                  {t(
                    'Confirm your identity by uploading a government-issued ID (Passport, National Card).',
                    'قم بتأكيد هويتك عن طريق تحميل بطاقة الهوية الصادرة عن الحكومة (جواز السفر، البطاقة الوطنية).',
                    'Confirmez votre identité en téléchargeant une pièce d\'identité (Passeport, Carte Nationale).'
                  )}
                </p>

                <input
                  type="file"
                  ref={idFileInputRef}
                  onChange={handleIdFileChange}
                  className="hidden"
                  accept="image/*,application/pdf"
                />

                <div className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center">
                  <Upload className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <p className="text-xs text-gray-500 font-semibold mb-2">
                    {idFile ? `${t('Selected file:', 'الملف المختار:')} ${idFile.name}` : profile.identityVerified ? t('ID Document Attached ✓', 'تم إرفاق مستند الهوية ✓', 'Identité attachée ✓') : t('No file selected', 'لم يتم اختيار ملف', 'Aucun fichier sélectionné')}
                  </p>
                  <button
                    type="button"
                    onClick={() => idFileInputRef.current?.click()}
                    className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-semibold hover:bg-blue-700 transition-colors touch-press"
                  >
                    {t('Upload ID Document', 'تحميل وثيقة الهوية', 'Télécharger la pièce d\'identité')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
 
        {step === 6 && (
          <div className="animate-slide-up space-y-4">
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
              <div className="flex items-start gap-4">
                {avatarPreview || profile.avatarUrl ? (
                  <img
                    src={avatarPreview || profile.avatarUrl}
                    alt={profile.name}
                    className="w-16 h-16 rounded-2xl object-cover border-2 border-slate-100 shadow flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-400 to-indigo-600 flex items-center justify-center text-white text-2xl font-bold shadow flex-shrink-0">
                    {profile.name.charAt(0)}
                  </div>
                )}
                <div>
                  <h3 className="font-bold text-gray-900">{profile.name}</h3>
                  {profile.nameAr && <p className="text-sm text-gray-500 font-cairo">{profile.nameAr}</p>}
                  <p className="text-blue-600 text-xs font-medium mt-1">{profile.category}</p>
                  <p className="text-green-600 font-bold text-lg mt-1">{profile.hourlyRate} {CURRENCY_CODE}<span className="tm-ink-muted text-xs font-normal">/{t('hr', 'ساعة', 'h')}</span></p>
                </div>
              </div>
              {profile.bio && <p className="text-sm text-gray-600 mt-4 leading-relaxed">{profile.bio}</p>}
            </div>
 
            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
              <div className="tm-surface rounded-[22px] border tm-border p-4 border border-slate-100">
                <h4 className="font-semibold text-gray-800 text-sm mb-3">{t('Subjects', 'المواد الدراسية', 'Matières')} ({profile.subjects.length})</h4>
                <div className="flex flex-wrap gap-2">
                  {profile.subjects.map(s => (
                    <span key={s} className="bg-blue-50 text-blue-700 text-xs font-medium px-3 py-1.5 rounded-full">{s}</span>
                  ))}
                </div>
              </div>

              <div className="tm-surface rounded-[22px] border tm-border p-4 border border-slate-100">
                <h4 className="font-semibold text-gray-800 text-sm mb-3">{t('Languages', 'اللغات', 'Langues')}</h4>
                <div className="flex flex-wrap gap-2">
                  {profile.languages.map(l => (
                    <span key={l} className="bg-gray-100 text-gray-700 text-xs font-medium px-3 py-1.5 rounded-full">{l}</span>
                  ))}
                </div>
              </div>

              <div className="tm-surface rounded-[22px] border tm-border p-4 border border-slate-100">
                <h4 className="font-semibold text-gray-800 text-sm mb-3">{t('Schedule', 'جدول العمل', 'Planning')} ({profile.schedule.length} {t('slots', 'فترات', 'créneaux')})</h4>
                <div className="space-y-2">
                  {profile.schedule.map((s, i) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="font-medium text-gray-700">{s.day}</span>
                      <span dir="ltr" className="text-gray-500">{s.startTime} – {s.endTime}</span>
                    </div>
                  ))}
                </div>
              </div>

              {profile.meetingSettings && (
                <div className="tm-surface rounded-[22px] border tm-border p-4 border border-slate-100">
                  <h4 className="font-semibold text-gray-800 text-sm mb-3">{t('Meeting Settings', 'إعدادات الحصص', 'Paramètres des cours')}</h4>
                  <ul className="text-xs text-gray-500 space-y-1">
                    <li>• {t('Mute Microphone on Join', 'كتم الصوت عند الانضمام', "Couper le micro à l'entrée")}: {profile.meetingSettings.muteOnJoin ? t('Yes', 'نعم', 'Oui') : t('No', 'لا', 'Non')}</li>
                    <li>• {t('Video Muted on Join', 'بدء الفيديو مكتوماً', "Caméra désactivée à l'entrée")}: {profile.meetingSettings.videoOnJoin ? t('Yes', 'نعم', 'Oui') : t('No', 'لا', 'Non')}</li>
                    <li>• {t('Lobby/Waiting Room', 'غرفة الانتظار / اللوبي', "Salle d'attente")}: {profile.meetingSettings.waitingRoom ? t('Enabled', 'مفعّل', 'Activé') : t('Disabled', 'معطّل', 'Désactivé')}</li>
                    <li>• {t('Allow Text Chat', 'السماح بالمراسلة والدردشة', 'Autoriser le chat')}: {profile.meetingSettings.allowChat ? t('Yes', 'نعم', 'Oui') : t('No', 'لا', 'Non')}</li>
                    <li>• {t('Allow Screen Sharing', 'السماح بمشاركة الشاشة', "Autoriser le partage d'écran")}: {profile.meetingSettings.allowScreenShare ? t('Yes', 'نعم', 'Oui') : t('No', 'لا', 'Non')}</li>
                  </ul>
                </div>
              )}
            </div>
 
            {profile.certificates && profile.certificates.length > 0 && (
              <div className="tm-surface rounded-[22px] border tm-border p-4 border border-slate-100">
                <h4 className="font-semibold text-gray-800 text-sm mb-3">{t('Certificates', 'الشهادات', 'Certificats')} ({profile.certificates.length})</h4>
                <div className="flex flex-wrap gap-2">
                  {profile.certificates.map(c => (
                    <span key={c} className="bg-indigo-50 text-indigo-700 text-xs font-medium px-3 py-1.5 rounded-full">{c}</span>
                  ))}
                </div>
              </div>
            )}
 
            {profile.identityVerified && (
              <div className="bg-green-50 rounded-2xl p-4 flex items-center gap-3">
                <CheckCircle className="w-5 h-5 text-green-500" />
                <div>
                  <p className="text-sm font-semibold text-green-800">{t('Identity verified', 'تم التحقق من الهوية', 'Identité vérifiée')}</p>
                  <p className="text-xs text-green-600 mt-0.5">{t('ID document attached.', 'تم إرفاق وثيقة الهوية.', "Pièce d'identité jointe.")}</p>
                </div>
              </div>
            )}
            
            {profile.videoUrl && (
              <div className="bg-green-50 rounded-2xl p-4 flex items-center gap-3">
                <CheckCircle className="w-5 h-5 text-green-500" />
                <div>
                  <p className="text-sm font-semibold text-green-800">{t('Intro video added', 'تمت إضافة الفيديو التعريفي', 'Vidéo de présentation ajoutée')}</p>
                  <p className="text-xs text-green-600 mt-0.5">{t('Your profile will stand out!', 'سيبرز ملفك الشخصي بشكل مميز!', 'Votre profil se démarquera !')}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
 
      <div className="tm-glass-bar backdrop-blur-md lg:bg-[var(--tm-surface)] border-t tm-border lg:border-[var(--tm-border)] p-4 lg:px-8 xl:px-10 lg:py-4">
        <div className="flex gap-3 lg:w-full lg:max-w-[680px] lg:mx-auto lg:justify-between">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep(s => s - 1)}
              className="flex-1 lg:flex-none lg:min-w-[140px] lg:px-6 py-3 border border-gray-200 text-gray-700 rounded-xl font-semibold text-sm hover:bg-gray-50 transition-colors active:scale-[0.98]"
            >
              {t('Back', 'رجوع', 'Retour')}
            </button>
          ) : (
            <div className="hidden lg:block" />
          )}
          {step < STEP_TITLES.length - 1 ? (
            <button
              type="button"
              onClick={() => { if (canNext()) setStep(s => s + 1); }}
              disabled={!canNext()}
              className={`flex-1 lg:flex-none lg:min-w-[160px] lg:px-6 py-3 rounded-xl font-semibold text-sm transition-colors duration-150 active:scale-[0.98] ${
                canNext()
                  ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-lg shadow-blue-200'
                  : 'bg-gray-100 tm-ink-muted cursor-not-allowed'
              }`}
            >
              <span className="inline-flex items-center justify-center gap-1.5">
                <span>{t('Continue', 'متابعة', 'Continuer')}</span>
                <span aria-hidden="true" className={language === 'ar' ? 'inline-block rotate-180' : 'inline-block'}>→</span>
              </span>
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={saving}
              className="flex-1 lg:flex-none lg:min-w-[200px] lg:px-6 py-3 bg-green-500 text-white rounded-xl font-semibold text-sm hover:bg-green-600 shadow-lg shadow-green-200 flex items-center justify-center gap-2 disabled:opacity-70 active:scale-[0.98]"
            >
              {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> {t('Submitting...', 'جاري التقديم...', 'Envoi en cours...')}</> : t('Complete Registration', 'إكمال التسجيل', 'Terminer l\'inscription')}
            </button>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
