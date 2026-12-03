import { useEffect, useState } from 'react';
import { VideoCamera } from '@phosphor-icons/react';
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
      } else if (res?.error === 'too_early' && session.status !== 'live') {
        const fallbackRoom = session.liveRoomId || `teachme-room-${session.id.slice(0, 8)}`;
        onJoin(fallbackRoom);
        return;
      } else if (res?.error) {
        alert(
          t(
            `Error joining session: ${res.error}`,
            `خطأ في الانضمام للحصة: ${res.error}`,
            `Erreur de connexion à la session : ${res.error}`
          )
        );
        return;
      }

      fetchBalanceAndHistory();
      onJoin(res.room_id);
    } catch (err: any) {
      console.error('Failed to join live session:', err);
      const testRoomId = session.liveRoomId || `teachme-room-${session.id.slice(0, 8)}`;
      onJoin(testRoomId);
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
    <button
      type="button"
      onClick={handleJoin}
      disabled={joining}
      className={`w-full h-10 px-4 rounded-full text-xs font-bold transition-transform active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-60 select-none ${buttonClasses}`}
    >
      {isLive && (
        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
      )}
      <VideoCamera size={16} weight={isLive ? 'fill' : 'regular'} className="shrink-0" />
      <span className="truncate">
        {isLive
          ? t('Join Live Lesson', 'انضم للحصة المباشرة الآن', 'Rejoindre en direct')
          : isFuture
          ? t('Enter Classroom Early', 'الدخول المبكر للحصة', 'Entrer en avance')
          : t('Join Live Session', 'انضم للحصة المباشرة', 'Rejoindre la session')}
      </span>
    </button>
  );
}
