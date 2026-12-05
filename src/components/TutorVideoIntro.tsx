import { useState } from 'react';
import { Play, VideoCameraSlash, Clock } from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { sanitizeMediaUrl } from '../lib/security';

type Props = {
  videoUrl?: string;
  tutorName: string;
  language: 'en' | 'ar' | 'fr';
  hideHeading?: boolean;
};

/**
 * Lightweight, zero-overhead Tutor Intro Video player:
 * Downloads 0 bytes of video while browsing; mounts <video> ONLY when the user taps Play.
 */
export default function TutorVideoIntro({ videoUrl, tutorName, language, hideHeading = false }: Props) {
  const t = makeT(language);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  const safeVideoUrl = sanitizeMediaUrl(videoUrl);
  if (!safeVideoUrl) return null;

  return (
    <section className="text-start">
      {!hideHeading && (
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="font-extrabold tm-ink text-[15px] inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
            <span>{t('Intro Video', 'فيديو تعريفي', 'Vidéo de présentation')}</span>
          </h3>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold tm-ink-muted">
            <Clock size={13} weight="regular" />
            <span>{t('≤ 1 min', '≤ دقيقة', '≤ 1 min')}</span>
          </span>
        </div>
      )}

      <div className="aspect-video rounded-[22px] relative overflow-hidden border tm-border bg-[#091747]">
        {error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center gap-2 p-4 bg-[#091747]">
            <VideoCameraSlash size={30} weight="regular" className="text-blue-200/70" />
            <p className="text-blue-100 text-xs font-medium max-w-[240px]">
              {t(
                'Video unavailable or unsupported format.',
                'الفيديو غير متاح حالياً أو الصيغة غير مدعومة.',
                'Vidéo indisponible ou format non pris en charge.'
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setError(false);
                setPlaying(false);
              }}
              className="mt-1 h-8 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors"
            >
              {t('Retry', 'إعادة المحاولة', 'Réessayer')}
            </button>
          </div>
        ) : playing ? (
          <video
            src={safeVideoUrl}
            className="absolute inset-0 w-full h-full object-contain bg-black"
            controls
            autoPlay
            playsInline
            preload="metadata"
            controlsList="nodownload"
            onError={() => setError(true)}
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="absolute inset-0 w-full h-full flex flex-col items-center justify-center p-5 group active:scale-[0.99] transition-transform"
            style={{
              background:
                'radial-gradient(110% 90% at 85% 15%, #2563EB 0%, #1746A2 48%, #091747 100%)',
            }}
            aria-label={t('Play intro video', 'تشغيل الفيديو التعريفي', 'Lire la vidéo')}
          >
            <div className="w-14 h-14 rounded-full bg-white text-[#2563EB] flex items-center justify-center shadow-[0_10px_28px_rgba(9,23,71,0.38)] group-hover:scale-105 transition-transform mb-3">
              <Play size={24} weight="fill" className="ms-0.5" />
            </div>
            <p className="text-white text-sm font-bold leading-snug">
              {t(`Meet ${tutorName}`, `تعرّف على الأستاذ ${tutorName}`, `Découvrir ${tutorName}`)}
            </p>
            <p className="text-blue-100/80 text-xs font-medium mt-0.5">
              {t('Tap to watch short introduction', 'اضغط لمشاهدة الفيديو التعريفي القصير', 'Appuyez pour regarder')}
            </p>
          </button>
        )}
      </div>
    </section>
  );
}
