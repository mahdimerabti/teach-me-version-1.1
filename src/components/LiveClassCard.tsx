import { VideoCamera, CircleNotch } from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { LazyAvatar } from './LazyAvatar';

interface LiveClassCardProps {
  tutorName: string;
  avatarUrl: string;
  subject: string;
  joining?: boolean;
  onJoin: () => void;
  onOpenProfile?: () => void;
  language: 'en' | 'ar' | 'fr';
  compact?: boolean;
}

export default function LiveClassCard({
  tutorName,
  avatarUrl,
  subject,
  joining = false,
  onJoin,
  onOpenProfile,
  language,
  compact = false,
}: LiveClassCardProps) {
  const t = makeT(language);

  return (
    <div
      className={`tm-surface border rounded-[22px] tm-card-interactive flex items-center justify-between gap-3 ${
        compact ? 'p-3' : 'p-3.5'
      }`}
    >
      {onOpenProfile ? (
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer"
        >
          <div className="relative flex-shrink-0">
            <LazyAvatar
              src={avatarUrl}
              alt={tutorName}
              size={48}
              eager
              className="w-12 h-12 rounded-2xl border tm-border"
            />
            <span className="absolute -bottom-0.5 -end-0.5 inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-[var(--tm-surface)]" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="font-bold tm-ink text-[15px] leading-snug truncate">{tutorName}</p>
            <p className="text-xs tm-ink-muted truncate mt-0.5">{subject}</p>
          </div>
        </button>
      ) : (
        <div className="flex items-center gap-3 min-w-0 flex-1 text-start">
          <div className="relative flex-shrink-0">
            <LazyAvatar
              src={avatarUrl}
              alt={tutorName}
              size={48}
              eager
              className="w-12 h-12 rounded-2xl border tm-border"
            />
            <span className="absolute -bottom-0.5 -end-0.5 inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-[var(--tm-surface)]" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="font-bold tm-ink text-[15px] leading-snug truncate">{tutorName}</p>
            <p className="text-xs tm-ink-muted truncate mt-0.5">{subject}</p>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onJoin();
        }}
        disabled={joining}
        aria-busy={joining}
        className="h-10 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] tm-pressable text-white rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0 disabled:opacity-60 select-none"
      >
        {joining ? (
          <CircleNotch size={15} weight="bold" className="animate-spin" />
        ) : (
          <VideoCamera size={16} weight="fill" />
        )}
        <span>{joining ? t('Joining...', 'جاري الانضمام...', 'Connexion...') : t('Join', 'انضمام', 'Rejoindre')}</span>
      </button>
    </div>
  );
}
