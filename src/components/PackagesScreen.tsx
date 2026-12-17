import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { makeT } from '../i18n';
import {
  ArrowLeft,
  ArrowSquareOut,
  CaretLeft,
  CaretRight,
  Check,
  CircleNotch,
  ClockCounterClockwise,
  CreditCard,
  Gift,
  LockSimple,
  ShieldCheck,
  Wallet,
} from '@phosphor-icons/react';
import { CREDIT_PACKAGES, claimFreeTrialCredits, purchasePackage, useCreditBalance, type CreditPackage } from '../lib/credits';
import { createChargilyCheckout, type ChargilyPaymentMethod } from '../lib/chargily';
import { sanitizeExternalUrl } from '../lib/security';
import { FREE_TRIAL_INITIAL_CREDITS, PAID_PLANS_ENABLED } from '../lib/config';

type Props = {
  language: 'en' | 'ar' | 'fr';
  onBack: () => void;
  onHistory: () => void;
};

type ConfettiPiece = {
  dx: number;
  dy: number;
  rot: number;
  color: string;
  w: number;
  h: number;
  round?: boolean;
};

const CONFETTI_PIECES: ConfettiPiece[] = [
  { dx: -84, dy: -46, rot: -140, color: '#2563EB', w: 7, h: 7, round: true },
  { dx: -56, dy: -74, rot: 110, color: '#60A5FA', w: 8, h: 4 },
  { dx: -24, dy: -82, rot: -85, color: '#10B981', w: 6, h: 6 },
  { dx: 18, dy: -86, rot: 95, color: '#CBD5E1', w: 7, h: 4 },
  { dx: 54, dy: -72, rot: 145, color: '#2563EB', w: 6, h: 6, round: true },
  { dx: 82, dy: -42, rot: -120, color: '#10B981', w: 8, h: 4 },
  { dx: -78, dy: 12, rot: 75, color: '#CBD5E1', w: 6, h: 6, round: true },
  { dx: -44, dy: 34, rot: -65, color: '#60A5FA', w: 7, h: 4 },
  { dx: 46, dy: 32, rot: 85, color: '#60A5FA', w: 6, h: 6 },
  { dx: 78, dy: 10, rot: -110, color: '#2563EB', w: 7, h: 4 },
  { dx: -12, dy: -56, rot: 160, color: '#10B981', w: 5, h: 5, round: true },
  { dx: 28, dy: -52, rot: -150, color: '#CBD5E1', w: 6, h: 4 },
];

const THUMB_SIZE = 48;
const TRACK_PADDING = 4;

export default function PackagesScreen({ language, onBack, onHistory }: Props) {
  const t = makeT(language);
  const isRtl = language === 'ar';
  const balance = useCreditBalance();
  const [selectedPkg, setSelectedPkg] = useState<CreditPackage | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<ChargilyPaymentMethod>('edahabia');
  const [loadingCheckout, setLoadingCheckout] = useState(false);
  const [justPurchased, setJustPurchased] = useState<CreditPackage | null>(null);
  const [claimingTrial, setClaimingTrial] = useState(false);
  const [trialBanner, setTrialBanner] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  // Swipe-to-claim slider state
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragProgress, setDragProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartXRef = useRef(0);
  const dragStartProgressRef = useRef(0);
  const maxTravelRef = useRef(0);
  const movedRef = useRef(false);

  const isTrialUnlocked = trialBanner?.type === 'success' || trialBanner?.type === 'info';

  useEffect(() => {
    if (!showConfetti) return;
    const timer = window.setTimeout(() => setShowConfetti(false), 950);
    return () => window.clearTimeout(timer);
  }, [showConfetti]);

  useEffect(() => {
    if (!selectedPkg && !justPurchased) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (justPurchased) setJustPurchased(null);
      else if (selectedPkg && !loadingCheckout) setSelectedPkg(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedPkg, justPurchased, loadingCheckout]);

  const handleClaimFreeTrial = async () => {
    if (claimingTrial || isTrialUnlocked) return;
    setClaimingTrial(true);
    setTrialBanner(null);
    try {
      const res = await claimFreeTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
      if (!res.ok) {
        setDragProgress(0);
        setTrialBanner({
          type: 'error',
          message:
            res.error ||
            t(
              'Could not claim trial credits right now',
              'تعذر استلام الأرصدة المجانية حاليا',
              "Impossible de réclamer les crédits d'essai pour le moment"
            ),
        });
      } else if (res.alreadySufficient) {
        setDragProgress(1);
        setTrialBanner({
          type: 'info',
          message: t(
            `Welcome balance already claimed (${res.balance} credits available)`,
            `تم استلام رصيد الترحيب مسبقا (${res.balance} رصيد متاح)`,
            `Solde de bienvenue déjà réclamé (${res.balance} crédits disponibles)`
          ),
        });
      } else {
        setDragProgress(1);
        setShowConfetti(true);
        setTrialBanner({
          type: 'success',
          message: t(
            `+${res.granted} free credits added to your balance`,
            `تمت إضافة +${res.granted} أرصدة مجانية إلى رصيدك`,
            `+${res.granted} crédits gratuits ajoutés à votre solde`
          ),
        });
      }
    } finally {
      setClaimingTrial(false);
    }
  };

  const getMaxTravel = () => {
    const trackWidth = trackRef.current?.clientWidth ?? 0;
    return Math.max(1, trackWidth - THUMB_SIZE - TRACK_PADDING * 2);
  };

  const handleThumbPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (claimingTrial || isTrialUnlocked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    maxTravelRef.current = getMaxTravel();
    dragStartXRef.current = e.clientX;
    dragStartProgressRef.current = dragProgress;
    movedRef.current = false;
    setIsDragging(true);
  };

  const handleThumbPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!isDragging || claimingTrial || isTrialUnlocked) return;
    const rawDelta = isRtl ? dragStartXRef.current - e.clientX : e.clientX - dragStartXRef.current;
    if (Math.abs(rawDelta) > 6) movedRef.current = true;
    const maxTravel = maxTravelRef.current || getMaxTravel();
    const next = Math.min(1, Math.max(0, dragStartProgressRef.current + rawDelta / maxTravel));
    setDragProgress(next);
  };

  const handleThumbPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);

    if (dragProgress >= 0.75 || !movedRef.current) {
      setDragProgress(1);
      void handleClaimFreeTrial();
    } else {
      setDragProgress(0);
    }
  };

  const handleThumbPointerCancel = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
    setDragProgress(0);
  };

  const handleThumbKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (claimingTrial || isTrialUnlocked) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setDragProgress(1);
      void handleClaimFreeTrial();
    }
  };

  const initiateBuy = (pkg: CreditPackage) => {
    if (!PAID_PLANS_ENABLED) return;
    setSelectedPkg(pkg);
  };

  const handleConfirmChargilyPayment = async () => {
    if (!selectedPkg || !PAID_PLANS_ENABLED) return;
    setLoadingCheckout(true);
    try {
      const priceDZD = selectedPkg.price * 200;
      const checkout = await createChargilyCheckout({
        packageId: selectedPkg.id,
        packageName: selectedPkg.name,
        amountDZD: priceDZD,
        paymentMethod,
        customerName: 'Student User',
        customerEmail: 'student@teachme.dz',
      });

      await purchasePackage(selectedPkg, paymentMethod);
      setJustPurchased(selectedPkg);
      setSelectedPkg(null);

      const safeCheckoutUrl = sanitizeExternalUrl(checkout.checkoutUrl);
      if (safeCheckoutUrl && !checkout.isSandboxMode) {
        window.open(safeCheckoutUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      alert(t('Payment error: ', 'خطأ في عملية الدفع: ', 'Erreur de paiement : ') + err.message);
    } finally {
      setLoadingCheckout(false);
    }
  };

  const maxTravelPx = trackRef.current ? Math.max(0, trackRef.current.clientWidth - THUMB_SIZE - TRACK_PADDING * 2) : 0;
  const thumbOffsetPx = (isRtl ? -1 : 1) * dragProgress * maxTravelPx;

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      {showConfetti && (
        <style>{`
          @keyframes tmConfettiPop {
            0% {
              opacity: 1;
              transform: translate3d(0, 0, 0) rotate(0deg) scale(0.7);
            }
            75% {
              opacity: 1;
            }
            100% {
              opacity: 0;
              transform: translate3d(var(--dx), var(--dy), 0) rotate(var(--rot)) scale(1);
            }
          }
          .tm-confetti-piece {
            animation: tmConfettiPop 820ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
            will-change: transform, opacity;
          }
          @media (prefers-reduced-motion: reduce) {
            .tm-confetti-piece {
              display: none !important;
            }
          }
        `}</style>
      )}

      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-soft-pill flex items-center justify-center shrink-0 tm-ink"
        >
          <ArrowLeft size={18} weight="regular" className={isRtl ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight flex-1 text-start truncate">
          {!PAID_PLANS_ENABLED
            ? t('Free Trial Credits', 'الأرصدة المجانية', 'Crédits gratuits')
            : t('Credit Packages', 'باقات الرصيد', 'Forfaits de crédits')}
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto p-4 pb-10 lg:px-8 xl:px-10 lg:py-6">
        <div className="w-full max-w-3xl mx-auto space-y-4 lg:space-y-5 tm-stagger">
          {/* Clean Soft-3D Balance Summary Card */}
          <section className="tm-soft-card rounded-[24px] p-5 flex items-center justify-between gap-4 text-start hover:translate-y-0 active:scale-100">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl tm-icon-well flex items-center justify-center shrink-0">
                <Wallet size={22} weight="regular" />
              </div>
              <div className="min-w-0">
                <p className="text-[28px] font-extrabold tm-ink leading-none tabular-nums">
                  {balance}
                </p>
                <p className="text-xs font-semibold tm-ink-muted mt-1">
                  {t('credits available', 'رصيد متاح', 'crédits disponibles')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onHistory}
              className="h-10 px-3.5 rounded-full tm-soft-pill tm-brand-text text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <ClockCounterClockwise size={15} weight="regular" />
              <span>{t('History', 'السجل', 'Historique')}</span>
            </button>
          </section>

          {/* Tactile Swipe-to-Claim Free Credits Card */}
          {!PAID_PLANS_ENABLED && (
            <section className="tm-soft-card rounded-[24px] p-6 text-center relative overflow-hidden hover:translate-y-0 active:scale-100">
              {/* Subtle CSS Confetti Burst */}
              {showConfetti && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                  {CONFETTI_PIECES.map((piece, idx) => (
                    <span
                      key={idx}
                      className="tm-confetti-piece absolute"
                      style={{
                        width: piece.w,
                        height: piece.h,
                        borderRadius: piece.round ? '9999px' : '2px',
                        backgroundColor: piece.color,
                        ['--dx' as string]: `${piece.dx}px`,
                        ['--dy' as string]: `${piece.dy}px`,
                        ['--rot' as string]: `${piece.rot}deg`,
                      }}
                    />
                  ))}
                </div>
              )}

              <div
                className={`w-16 h-16 rounded-full mx-auto flex items-center justify-center transition-colors duration-200 ${
                  isTrialUnlocked ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400' : 'bg-[#2563EB]/10 text-[#2563EB]'
                }`}
              >
                {isTrialUnlocked ? <Check size={30} weight="bold" /> : <Gift size={30} weight="regular" />}
              </div>

              <h2 className="font-extrabold tm-ink text-[17px] leading-snug mt-4">
                {t('Claim Your Free Credits', 'استلم رصيدك المجاني', 'Réclamez vos crédits gratuits')}
              </h2>
              <p className="text-xs tm-ink-muted mt-1.5 max-w-[320px] mx-auto leading-relaxed">
                {t(
                  `Get ${FREE_TRIAL_INITIAL_CREDITS} free trial credits for live teacher sessions`,
                  `احصل على ${FREE_TRIAL_INITIAL_CREDITS} أرصدة مجانية لحصص الأساتذة المباشرة`,
                  `Obtenez ${FREE_TRIAL_INITIAL_CREDITS} crédits gratuits pour les cours en direct`
                )}
              </p>

              {/* Interactive Swipe-to-Claim Track */}
              <div className="mt-5 max-w-md mx-auto">
                {isTrialUnlocked ? (
                  <div
                    role="status"
                    className="h-14 rounded-full bg-emerald-500 text-white font-bold text-sm px-5 flex items-center justify-center gap-2 shadow-sm animate-scale-in"
                  >
                    <Check size={18} weight="bold" />
                    <span>
                      {trialBanner?.type === 'info'
                        ? t('Free Credits Already Claimed', 'تم استلام الرصيد المجاني مسبقا', 'Crédits gratuits déjà réclamés')
                        : t('Free Credits Claimed', 'تم استلام الرصيد المجاني', 'Crédits gratuits réclamés')}
                    </span>
                  </div>
                ) : (
                  <div
                    ref={trackRef}
                    className="h-14 rounded-full tm-surface-subtle border tm-border relative overflow-hidden select-none touch-none flex items-center justify-center"
                  >
                    {/* Active progress fill */}
                    <div
                      aria-hidden="true"
                      className={`absolute top-0 bottom-0 bg-[#2563EB]/15 pointer-events-none ${
                        isRtl ? 'right-0' : 'left-0'
                      } ${isDragging ? '' : 'transition-[width] duration-200'}`}
                      style={{
                        width: dragProgress > 0 ? `${dragProgress * maxTravelPx + THUMB_SIZE + TRACK_PADDING * 2}px` : 0,
                      }}
                    />

                    {/* Centered hint text */}
                    <span
                      className="text-xs font-bold tm-ink-muted pointer-events-none select-none transition-opacity duration-100"
                      style={{ opacity: claimingTrial ? 0 : Math.max(0, 1 - dragProgress * 1.8) }}
                    >
                      {t('Swipe to claim', 'اسحب لاستلام الرصيد', 'Glissez pour réclamer')}
                    </span>

                    {/* Draggable Thumb */}
                    <button
                      type="button"
                      disabled={claimingTrial}
                      onPointerDown={handleThumbPointerDown}
                      onPointerMove={handleThumbPointerMove}
                      onPointerUp={handleThumbPointerUp}
                      onPointerCancel={handleThumbPointerCancel}
                      onKeyDown={handleThumbKeyDown}
                      aria-label={t(
                        `Swipe or press Enter to claim ${FREE_TRIAL_INITIAL_CREDITS} free trial credits`,
                        `اسحب أو اضغط لاستلام ${FREE_TRIAL_INITIAL_CREDITS} أرصدة مجانية`,
                        `Glissez ou appuyez sur Entrée pour réclamer ${FREE_TRIAL_INITIAL_CREDITS} crédits gratuits`
                      )}
                      className={`absolute top-1 w-12 h-12 rounded-full bg-[#2563EB] text-white shadow-md flex items-center justify-center cursor-grab active:cursor-grabbing ${
                        isRtl ? 'right-1' : 'left-1'
                      } ${isDragging ? '' : 'transition-transform duration-200 ease-out'}`}
                      style={{ transform: `translate3d(${thumbOffsetPx}px, 0, 0)` }}
                    >
                      {claimingTrial ? (
                        <CircleNotch size={20} weight="bold" className="animate-spin" />
                      ) : isRtl ? (
                        <CaretLeft size={20} weight="bold" />
                      ) : (
                        <CaretRight size={20} weight="bold" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              {trialBanner && (
                <p
                  className={`mt-3 text-xs font-semibold ${
                    trialBanner.type === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : trialBanner.type === 'success'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'tm-ink-muted'
                  }`}
                >
                  {trialBanner.message}
                </p>
              )}
            </section>
          )}

          {PAID_PLANS_ENABLED && (
            <div className="tm-soft-card rounded-[18px] p-3.5 flex items-center gap-3 text-start hover:translate-y-0 active:scale-100">
              <div className="w-9 h-9 rounded-xl tm-icon-well flex items-center justify-center shrink-0">
                <CreditCard size={18} weight="regular" />
              </div>
              <p className="text-xs tm-ink-muted leading-snug">
                <strong className="font-bold tm-ink">{t('Secure Online Payment:', 'الدفع الإلكتروني الآمن:', 'Paiement en ligne sécurisé :')}</strong>{' '}
                {t('Pay securely with EDAHABIA or CIB cards', 'ادفع بأمان عبر بطاقة الذهبية أو البطاقة البنكية CIB', 'Payez en toute sécurité par carte EDAHABIA ou CIB')}
              </p>
            </div>
          )}

          {/* Packages Section */}
          <section className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4">
            {CREDIT_PACKAGES.map(pkg => (
              <div
                key={pkg.id}
                className={`tm-soft-card rounded-[22px] p-5 text-start ${
                !PAID_PLANS_ENABLED
                  ? 'opacity-80 hover:translate-y-0 active:scale-100'
                  : pkg.highlight
                  ? 'border-[#2563EB]'
                  : ''
              }`}
            >
              {pkg.highlight && PAID_PLANS_ENABLED && (
                <span className="inline-flex items-center bg-[#2563EB] text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full mb-2.5">
                  {t('Best Value', 'الأفضل قيمة', 'Meilleure offre')}
                </span>
              )}

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-extrabold tm-ink text-base">{isRtl ? pkg.nameAr : pkg.name}</h3>
                  <p className="text-2xl font-extrabold tm-brand-text mt-1 tabular-nums">
                    {pkg.credits}{' '}
                    <span className="text-xs font-semibold tm-ink-muted">{t('credits', 'رصيد', 'crédits')}</span>
                  </p>
                </div>
                <div className="text-end shrink-0">
                  {!PAID_PLANS_ENABLED ? (
                    <span className="inline-block text-[11px] font-bold tm-surface-subtle tm-ink-muted px-2.5 py-1 rounded-full">
                      {t('Paused', 'متوقف مؤقتا', 'En pause')}
                    </span>
                  ) : (
                    <p className="font-extrabold tm-ink text-lg tabular-nums">
                      {(pkg.price * 200).toLocaleString()} {t('DZD', 'د.ج', 'DA')}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3.5 pt-3 border-t tm-border space-y-1.5">
                <p className="flex items-center gap-2 text-xs tm-ink-muted">
                  <Check size={15} weight="bold" className="text-emerald-500 shrink-0" />
                  <span>
                    {t(
                      `${pkg.credits} session credits (valid 90 days)`,
                      `${pkg.credits} رصيد للحصص (صالح 90 يوما)`,
                      `${pkg.credits} crédits de session (valables 90 jours)`
                    )}
                  </span>
                </p>
                <p className="flex items-center gap-2 text-xs font-semibold tm-brand-text">
                  <Gift size={15} weight="regular" className="shrink-0" />
                  <span>{isRtl ? pkg.giftAr : pkg.gift}</span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => initiateBuy(pkg)}
                disabled={!PAID_PLANS_ENABLED}
                className={`mt-4 w-full h-11 rounded-full font-bold text-xs transition-transform duration-150 flex items-center justify-center gap-2 ${
                  !PAID_PLANS_ENABLED
                    ? 'tm-surface-subtle tm-ink-muted cursor-not-allowed'
                    : pkg.highlight
                    ? 'bg-[#2563EB] text-white hover:bg-[#1D4ED8] active:scale-[0.98]'
                    : 'bg-[#2563EB]/10 tm-brand-text hover:bg-[#2563EB]/15 active:scale-[0.98]'
                }`}
              >
                {!PAID_PLANS_ENABLED ? (
                  <>
                    <LockSimple size={15} weight="regular" />
                    <span>{t('Use Free Trial Above', 'استخدم التجربة المجانية أعلاه', "Utilisez l'essai gratuit")}</span>
                  </>
                ) : (
                  <>
                    <CreditCard size={16} weight="regular" />
                    <span>{t('Pay Securely (EDAHABIA / CIB)', 'ادفع بأمان (الذهبية / CIB)', 'Payer (EDAHABIA / CIB)')}</span>
                  </>
                )}
              </button>
              </div>
            ))}
          </section>
        </div>
      </div>

      {/* Chargily Checkout Modal */}
      {PAID_PLANS_ENABLED && selectedPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => !loadingCheckout && setSelectedPkg(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Secure Checkout', 'إتمام الدفع الإلكتروني الآمن', 'Paiement sécurisé')}
            className="relative tm-soft-card rounded-[24px] p-6 w-full max-w-md lg:max-w-lg shadow-2xl animate-slide-up text-start hover:translate-y-0 active:scale-100"
          >
            <div className="flex items-center gap-3 border-b tm-border pb-4 mb-4">
              <div className="w-10 h-10 rounded-xl tm-icon-well flex items-center justify-center shrink-0">
                <ShieldCheck size={22} weight="regular" />
              </div>
              <div>
                <h3 className="font-extrabold tm-ink text-base">{t('Secure Checkout', 'إتمام الدفع الإلكتروني الآمن', 'Paiement sécurisé')}</h3>
                <p className="text-xs tm-ink-muted">{t('256-Bit SSL Encrypted Payment', 'عملية دفع مشفرة وآمنة 100%', 'Paiement chiffré SSL 256 bits')}</p>
              </div>
            </div>

            <div className="tm-surface-subtle border tm-border rounded-2xl p-4 mb-4 space-y-2">
              <div className="flex justify-between text-xs tm-ink-muted">
                <span>{t('Selected Package:', 'الباقة المختارة:', 'Forfait sélectionné :')}</span>
                <span className="font-bold tm-ink">{isRtl ? selectedPkg.nameAr : selectedPkg.name}</span>
              </div>
              <div className="flex justify-between text-xs tm-ink-muted">
                <span>{t('Total Credits:', 'مجموع الأرصدة:', 'Total des crédits :')}</span>
                <span className="font-bold tm-brand-text tabular-nums">
                  {selectedPkg.credits + selectedPkg.bonusCredits} {t('credits', 'رصيد', 'crédits')}
                </span>
              </div>
              <div className="flex justify-between text-sm font-extrabold tm-ink border-t tm-border pt-2">
                <span>{t('Total Price:', 'المبلغ الإجمالي:', 'Prix total :')}</span>
                <span className="tm-brand-text tabular-nums">
                  {(selectedPkg.price * 200).toLocaleString()} {t('DZD', 'د.ج', 'DA')}
                </span>
              </div>
            </div>

            <p className="text-xs font-bold tm-ink mb-2">{t('Select Payment Card:', 'اختر بطاقة الدفع:', 'Choisissez votre carte :')}</p>
            <div className="grid grid-cols-2 gap-3 mb-6">
              <button
                type="button"
                aria-pressed={paymentMethod === 'edahabia'}
                onClick={() => setPaymentMethod('edahabia')}
                className={`p-3.5 rounded-2xl border text-center transition-colors flex flex-col items-center gap-1.5 ${
                  paymentMethod === 'edahabia'
                    ? 'border-[#2563EB] bg-[#2563EB]/8 tm-ink'
                    : 'tm-border tm-ink-muted'
                }`}
              >
                <div className="px-2.5 py-0.5 bg-[#2563EB]/12 tm-brand-text font-extrabold text-[10px] rounded-full">
                  EDAHABIA
                </div>
                <span className="text-xs font-bold">{t('Edahabia (Algérie Poste)', 'الذهبية (بريد الجزائر)', 'Edahabia (Algérie Poste)')}</span>
              </button>

              <button
                type="button"
                aria-pressed={paymentMethod === 'cib'}
                onClick={() => setPaymentMethod('cib')}
                className={`p-3.5 rounded-2xl border text-center transition-colors flex flex-col items-center gap-1.5 ${
                  paymentMethod === 'cib'
                    ? 'border-[#2563EB] bg-[#2563EB]/8 tm-ink'
                    : 'tm-border tm-ink-muted'
                }`}
              >
                <div className="px-2.5 py-0.5 bg-[#2563EB] text-white font-extrabold text-[10px] rounded-full">
                  CIB
                </div>
                <span className="text-xs font-bold">{t('CIB (Interbank Card)', 'CIB (البنكية)', 'CIB (Carte interbancaire)')}</span>
              </button>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                disabled={loadingCheckout}
                className="flex-1 h-11 tm-soft-pill tm-ink font-bold rounded-full text-xs"
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={handleConfirmChargilyPayment}
                disabled={loadingCheckout}
                className="flex-[2] h-11 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.98] text-white font-bold rounded-full text-xs transition-transform flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {loadingCheckout ? (
                  <>
                    <CircleNotch size={16} weight="bold" className="animate-spin" />
                    <span>{t('Processing...', 'جاري المعالجة...', 'Traitement...')}</span>
                  </>
                ) : (
                  <>
                    <ArrowSquareOut size={16} weight="regular" />
                    <span>{t('Proceed to Checkout', 'متابعة الدفع', 'Procéder au paiement')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Purchase Success Modal */}
      {justPurchased && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setJustPurchased(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Payment Successful', 'تم الدفع بنجاح', 'Paiement réussi')}
            className="relative tm-soft-card rounded-[24px] p-6 w-full max-w-sm lg:max-w-md text-center animate-slide-up shadow-2xl hover:translate-y-0 active:scale-100"
          >
            <div className="w-14 h-14 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 mx-auto mb-3.5 flex items-center justify-center">
              <Check size={28} weight="bold" />
            </div>
            <h3 className="font-extrabold tm-ink text-lg">{t('Payment Successful', 'تم الدفع بنجاح', 'Paiement réussi')}</h3>
            <p className="text-sm tm-ink-muted mt-2">
              {t(
                `${justPurchased.credits} credits + ${justPurchased.bonusCredits} bonus added to your balance`,
                `تمت إضافة ${justPurchased.credits} رصيد + ${justPurchased.bonusCredits} رصيد مجاني إلى حسابك`,
                `${justPurchased.credits} crédits + ${justPurchased.bonusCredits} en bonus ajoutés à votre solde`
              )}
            </p>
            <p className="text-2xl font-extrabold tm-brand-text mt-3 tabular-nums">
              {balance} {t('credits', 'رصيد', 'crédits')}
            </p>
            <button
              type="button"
              onClick={() => setJustPurchased(null)}
              className="mt-5 w-full h-11 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.98] text-white rounded-full font-bold text-sm transition-transform"
            >
              {t('Done', 'تم', 'Terminé')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
