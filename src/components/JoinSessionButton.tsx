import { useEffect, useState } from 'react';
import { CircleNotch, VideoCamera } from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { joinLiveSessionRemote } from '../lib/api';
import { parseTimeToMinutes, type BookedSession } from '../lib/bookingsStore';
import { claimFreeTrialCredits, fetchBalanceAndHistory } from '../lib/credits';
import { FREE_TRIAL_INITIAL_CREDITS, PAID_PLANS_ENABLED } from '../lib/config';

const JOIN_WINDOW_MIN = 15;

type Props = {
  session: BookedSession;
  language: 'en' | 'ar' | 'fr';
  onNeedCredits: () => void;
  onJoin: (roomId: string) => void;
  variant?: 'default' | 'on-brand';
};

export default function JoinSessionButton({
  session,
  language,
  onNeedCredits,
  onJoin,
  variant = 'default',
}: Props) {
  const t = makeT(language);
  const [now, setNow] = useState(() => Date.now());
  const [joining, setJoining] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const [y, m, d] = session.date.split('-').map(Number);
  const startMs = new Date(y, m - 1, d, 0, parseTimeToMinutes(session.startTime)).getTime();
  const endMs = new Date(y, m - 1, d, 0, parseTimeToMinutes(session.endTime)).getTime();
  const opensMs = startMs - JOIN_WINDOW_MIN * 60 * 1000;

  const handleJoin = async () => {
    setJoining(true);
    setStatusMessage(null);
    try {
      let { data, error } = await joinLiveSessionRemote(session.id);
      if (error) throw error;

      let res = data as any;
      // During Free Trial mode, auto-claim free trial credits if balance was 0 and retry once
      if (res?.error === 'insufficient_credits' && !PAID_PLANS_ENABLED) {
        const claim = await claimFreeTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
        if (claim.ok && claim.balance > 0) {
          const retry = await joinLiveSessionRemote(session.id);
          if (!retry.error && retry.data) {
            res = retry.data as any;
          }
        }
      }

      if (res?.error === 'insufficient_credits') {
        onNeedCredits();
        return;
      } else if (res?.error === 'too_early') {
        setStatusMessage(
          t(
            `Classroom opens ${JOIN_WINDOW_MIN} minutes before the scheduled start time (${session.startTime}).`,
            `تُفتح قاعة الدرس قبل ${JOIN_WINDOW_MIN} دقيقة من موعد البداية المحدد (${session.startTime}).`,
            `La salle ouvre ${JOIN_WINDOW_MIN} minutes avant l'heure prévue (${session.startTime}).`
          )
        );
        return;
      } else if (res?.error) {
        setStatusMessage(
          t(
            `Error joining session: ${res.error}`,
            `خطأ في الانضمام للحصة: ${res.error}`,
            `Erreur de connexion à la session : ${res.error}`
          )
        );
        return;
      }

      if (!res?.room_id) {
        setStatusMessage(
          t(
            'Unable to open the classroom right now. Please try again.',
            'تعذر فتح قاعة الدرس حالياً. يرجى المحاولة مرة أخرى.',
            'Impossible d\'ouvrir la salle pour le moment. Veuillez réessayer.'
          )
        );
        return;
      }

      fetchBalanceAndHistory();
      onJoin(res.room_id);
    } catch (err: any) {
      console.error('Failed to join live session:', err);
      setStatusMessage(
        t(
          'Unable to connect to the live session. Please check your connection and try again.',
          'تعذر الاتصال بالحصة المباشرة. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
          'Impossible de se connecter à la session en direct. Vérifiez votre connexion et réessayez.'
        )
      );
    } finally {
      setJoining(false);
    }
  };

  if (now > endMs) {
    return (
      <div
        className={`w-full h-10 px-4 rounded-full text-xs font-semibold flex items-center justify-center ${
          variant === 'on-brand'
            ? 'bg-white/15 text-white/80'
            : 'tm-surface-subtle tm-ink-muted border tm-border'
        }`}
      >
        {t('Session ended', 'انتهت الحصة', 'Session terminée')}
      </div>
    );
  }

  const isLive = session.status === 'live';
  const isFuture = now < opensMs && !isLive;

  const buttonClasses =
    variant === 'on-brand'
      ? isLive
        ? 'bg-white hover:bg-blue-50 text-[#091747]'
        : 'bg-white hover:bg-blue-50 text-[#2563EB]'
      : isLive
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
      : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white';

  return (
    <div className="w-full space-y-1.5">
      <button
        type="button"
        onClick={handleJoin}
        disabled={joining}
        aria-busy={joining}
        className={`w-full h-10 px-4 rounded-full text-xs font-bold tm-pressable flex items-center justify-center gap-2 disabled:opacity-70 select-none ${buttonClasses}`}
      >
        {joining ? (
          <CircleNotch size={16} weight="bold" className="animate-spin shrink-0" />
        ) : (
          <>
            {isLive && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            )}
            <VideoCamera size={16} weight={isLive ? 'fill' : 'regular'} className="shrink-0" />
          </>
        )}
        <span className="truncate">
          {joining
            ? t('Joining...', 'جاري الانضمام...', 'Connexion...')
            : isLive
            ? t('Join Live Lesson', 'انضم للحصة المباشرة الآن', 'Rejoindre en direct')
            : isFuture
            ? t('Enter Classroom Early', 'الدخول المبكر للحصة', 'Entrer en avance')
            : t('Join Live Session', 'انضم للحصة المباشرة', 'Rejoindre la session')}
        </span>
      </button>
      {statusMessage && (
        <p
          role="alert"
          className={`text-[11px] font-semibold text-center px-2 leading-snug animate-slide-down ${
            variant === 'on-brand' ? 'text-amber-100' : 'text-red-600 dark:text-red-400'
          }`}
        >
          {statusMessage}
        </p>
      )}
    </div>
  );
}
