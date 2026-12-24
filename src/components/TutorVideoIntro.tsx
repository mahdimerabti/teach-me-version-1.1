import { useState } from 'react';
import { Play, VideoCameraSlash, Clock, ArrowSquareOut } from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { sanitizeMediaUrl } from '../lib/security';

type Props = {
  videoUrl?: string;
  tutorName: string;
  language: 'en' | 'ar' | 'fr';
  hideHeading?: boolean;
};

type ExternalVideoPlatform = 'youtube' | 'vimeo' | null;

function detectExternalVideoPlatform(url: string): ExternalVideoPlatform {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id) return 'youtube';
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (
        (parsed.pathname === '/watch' && Boolean(parsed.searchParams.get('v'))) ||
        parsed.pathname.startsWith('/shorts/') ||
        parsed.pathname.startsWith('/embed/') ||
        parsed.pathname.startsWith('/live/')
      ) {
        return 'youtube';
      }
    }

    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.some(seg => /^\d+$/.test(seg))) {
        return 'vimeo';
      }
    }
  } catch {
    // Already validated by sanitizeMediaUrl
  }
  return null;
}

/**
 * Lightweight, zero-overhead Tutor Intro Video player:
 * Downloads 0 bytes of video while browsing; mounts <video> ONLY when the user taps Play.
 * Detects YouTube/Vimeo links and renders a CSP-safe external preview card.
 */
export default function TutorVideoIntro({ videoUrl, tutorName, language, hideHeading = false }: Props) {
  const t = makeT(language);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);

  const safeVideoUrl = sanitizeMediaUrl(videoUrl);
  if (!safeVideoUrl) return null;

  const externalPlatform = detectExternalVideoPlatform(safeVideoUrl);
  const platformLabel = externalPlatform === 'youtube' ? 'YouTube' : externalPlatform === 'vimeo' ? 'Vimeo' : null;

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
        {externalPlatform ? (
          <div
            className="absolute inset-0 w-full h-full flex flex-col items-center justify-center p-5 text-center"
            style={{
              background:
                'radial-gradient(110% 90% at 85% 15%, #2563EB 0%, #1746A2 48%, #091747 100%)',
            }}
          >
            {platformLabel && (
              <span className="absolute top-3.5 end-3.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-[11px] font-bold text-white">
                {platformLabel}
              </span>
            )}
            <div className="w-14 h-14 rounded-full bg-white text-[#2563EB] flex items-center justify-center shadow-[0_10px_28px_rgba(9,23,71,0.38)] mb-3">
              <Play size={24} weight="fill" className="ms-0.5" />
            </div>
            <p className="text-white text-sm font-bold leading-snug">
              {t(`Meet ${tutorName}`, `تعرّف على الأستاذ ${tutorName}`, `Découvrir ${tutorName}`)}
            </p>
            <a
              href={safeVideoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] text-xs font-extrabold shadow-[0_6px_16px_rgba(9,23,71,0.24)] active:scale-95 transition-transform"
            >
              <span>{t('Watch Intro Video', 'مشاهدة الفيديو التعريفي', 'Regarder la vidéo')}</span>
              <ArrowSquareOut size={14} weight="bold" />
            </a>
          </div>
        ) : error ? (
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
