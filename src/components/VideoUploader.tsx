import { useRef, useState } from 'react';
import {
  UploadSimple,
  CheckCircle,
  WarningCircle,
  CircleNotch,
  Trash,
  Clock,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { supabase } from '../lib/supabase';

const MAX_SIZE_MB = 25;
const MAX_DURATION_SEC = 60;
const DURATION_TOLERANCE_SEC = 0.6;
const ALLOWED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

type Props = {
  tutorUserId: string;
  language?: 'en' | 'ar' | 'fr';
  currentVideoUrl?: string | null;
  onUploaded: (publicUrl: string) => Promise<void> | void;
  onRemoved?: () => Promise<void> | void;
};

const readVideoDuration = (file: File): Promise<number> =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('METADATA_TIMEOUT'));
      }
    }, 10000);

    video.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      const duration = Number(video.duration);
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('INVALID_DURATION'));
      } else {
        resolve(duration);
      }
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      reject(new Error('METADATA_ERROR'));
    };

    video.src = objectUrl;
  });

const formatDuration = (sec: number): string => {
  const rounded = Math.round(sec);
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
};

export default function VideoUploader({
  tutorUserId,
  language = 'ar',
  currentVideoUrl,
  onUploaded,
  onRemoved,
}: Props) {
  const t = makeT(language);
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'idle' | 'checking' | 'uploading' | 'removing' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleFile = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    const isAllowedMime = ALLOWED_TYPES.includes(file.type);
    const isAllowedExt = lowerName.endsWith('.mp4') || lowerName.endsWith('.webm') || lowerName.endsWith('.mov');

    if (!isAllowedMime && !isAllowedExt) {
      setState('error');
      setMessage(
        t(
          'Unsupported format. Please choose an MP4, MOV, or WebM video.',
          'صيغة غير مدعومة. يرجى اختيار فيديو بصيغة MP4 أو MOV أو WebM.',
          'Format non pris en charge. Utilisez MP4, MOV ou WebM.'
        )
      );
      return;
    }

    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setState('error');
      setMessage(
        t(
          `Video is too large. Maximum size is ${MAX_SIZE_MB}MB so the app stays fast.`,
          `حجم الفيديو كبير جداً. الحد الأقصى هو ${MAX_SIZE_MB} ميغابايت للحفاظ على سرعة التطبيق.`,
          `Fichier trop volumineux (${MAX_SIZE_MB} Mo max).`
        )
      );
      return;
    }

    setState('checking');
    setMessage('');

    try {
      const durationSec = await readVideoDuration(file);
      if (durationSec > MAX_DURATION_SEC + DURATION_TOLERANCE_SEC) {
        setState('error');
        setMessage(
          t(
            `Video is ${formatDuration(durationSec)}. Maximum allowed duration is 1 minute (60s).`,
            `مدة الفيديو (${formatDuration(durationSec)}) تتجاوز الحد الأقصى المسموح به وهو دقيقة واحدة (60 ثانية).`,
            `La vidéo dure ${formatDuration(durationSec)}. La durée maximale est de 60 secondes.`
          )
        );
        return;
      }
    } catch {
      setState('error');
      setMessage(
        t(
          'Could not verify video duration. Please pick a standard MP4 video under 60 seconds.',
          'تعذر التحقق من مدة الفيديو. يرجى اختيار فيديو MP4 قياسي لا تتجاوز مدته 60 ثانية.',
          'Impossible de vérifier la durée de la vidéo. Choisissez un fichier MP4 standard.'
        )
      );
      return;
    }

    setState('uploading');
    setMessage('');

    try {
      const ext = file.type === 'video/webm' || lowerName.endsWith('.webm') ? 'webm' : 'mp4';
      const contentType = ext === 'webm' ? 'video/webm' : 'video/mp4';
      const path = `${tutorUserId}/intro.${ext}`;

      const { error } = await supabase.storage
        .from('tutor-videos')
        .upload(path, file, { upsert: true, contentType, cacheControl: '3600' });

      if (error) throw error;

      const { data } = supabase.storage.from('tutor-videos').getPublicUrl(path);
      const freshUrl = `${data.publicUrl}?v=${Date.now()}`;

      await onUploaded(freshUrl);
      setState('done');
      setMessage(
        t(
          'Intro video uploaded and published to your student profile!',
          'تم رفع الفيديو التعريفي ونشره في ملفك للطلاب بنجاح!',
          'Vidéo téléversée et publiée sur votre profil !'
        )
      );
    } catch (err: any) {
      console.error('Intro video upload error:', err);
      setState('error');
      setMessage(
        t(
          'Upload failed. Please check your connection and try again.',
          'فشل رفع الفيديو. تحقق من اتصالك بالإنترنت وحاول مجدداً.',
          'Échec du téléversement. Vérifiez votre connexion et réessayez.'
        )
      );
    }
  };

  const handleRemove = async () => {
    if (!onRemoved) return;
    setState('removing');
    setMessage('');
    try {
      await supabase.storage
        .from('tutor-videos')
        .remove([`${tutorUserId}/intro.mp4`, `${tutorUserId}/intro.webm`])
        .catch(() => {});
      await onRemoved();
      setState('done');
      setMessage(
        t(
          'Intro video removed from your profile.',
          'تم حذف الفيديو التعريفي من ملفك الشخصي.',
          'Vidéo supprimée de votre profil.'
        )
      );
    } catch {
      setState('error');
      setMessage(t('Could not remove video.', 'تعذر حذف الفيديو.', 'Impossible de supprimer la vidéo.'));
    }
  };

  const isBusy = state === 'checking' || state === 'uploading' || state === 'removing';

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isBusy}
        className="w-full rounded-[20px] border-2 border-dashed tm-border hover:border-[#2563EB] tm-surface-subtle p-6 text-center transition-colors disabled:opacity-60 active:scale-[0.99]"
      >
        <div className="flex justify-center mb-2.5">
          {isBusy ? (
            <CircleNotch size={30} weight="regular" className="tm-brand-text animate-spin" />
          ) : (
            <UploadSimple size={30} weight="regular" className="tm-brand-text" />
          )}
        </div>
        <p className="text-sm font-bold tm-ink">
          {state === 'checking'
            ? t('Checking video duration...', 'جاري التحقق من مدة الفيديو...', 'Vérification de la durée...')
            : state === 'uploading'
            ? t('Uploading video...', 'جاري رفع الفيديو...', 'Téléversement en cours...')
            : currentVideoUrl
            ? t('Replace intro video', 'تغيير الفيديو التعريفي', 'Remplacer la vidéo')
            : t('Choose intro video', 'اختيار فيديو تعريفي', 'Choisir une vidéo')}
        </p>
        <p className="text-xs tm-ink-muted mt-1.5 inline-flex items-center justify-center gap-1.5 flex-wrap">
          <Clock size={14} weight="regular" className="tm-brand-text shrink-0" />
          <span>
            {t(
              `Max 60 seconds · MP4 / MOV / WebM · up to ${MAX_SIZE_MB}MB`,
              `الحد الأقصى 60 ثانية · MP4 / MOV / WebM · حتى ${MAX_SIZE_MB} ميغابايت`,
              `60s max · MP4 / MOV / WebM · ${MAX_SIZE_MB} Mo max`
            )}
          </span>
        </p>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = '';
        }}
      />

      {currentVideoUrl && onRemoved && (
        <button
          type="button"
          onClick={handleRemove}
          disabled={isBusy}
          className="w-full h-10 rounded-full bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-50"
        >
          <Trash size={15} weight="regular" />
          <span>{t('Remove current video', 'حذف الفيديو الحالي', 'Supprimer la vidéo')}</span>
        </button>
      )}

      {message && (
        <div
          className={`p-3 rounded-2xl text-xs font-semibold flex items-start gap-2 text-start border ${
            state === 'error'
              ? 'bg-rose-500/10 border-rose-500/25 text-rose-600 dark:text-rose-400'
              : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {state === 'error' ? (
            <WarningCircle size={17} weight="fill" className="shrink-0 mt-0.5" />
          ) : (
            <CheckCircle size={17} weight="fill" className="shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{message}</span>
        </div>
      )}
    </div>
  );
}
