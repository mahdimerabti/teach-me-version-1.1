import { useEffect, useState } from 'react';
import { makeT } from '../i18n';
import {
  ArrowLeft,
  Check,
  Crown,
  Gift,
  ClockCounterClockwise,
  Sparkle,
  Wallet,
  CreditCard,
  ShieldCheck,
  ArrowSquareOut,
  CircleNotch,
  LockSimple,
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

export default function PackagesScreen({ language, onBack, onHistory }: Props) {
  const t = makeT(language);
  const balance = useCreditBalance();
  const [selectedPkg, setSelectedPkg] = useState<CreditPackage | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<ChargilyPaymentMethod>('edahabia');
  const [loadingCheckout, setLoadingCheckout] = useState(false);
  const [justPurchased, setJustPurchased] = useState<CreditPackage | null>(null);
  const [claimingTrial, setClaimingTrial] = useState(false);
  const [trialBanner, setTrialBanner] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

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
    setClaimingTrial(true);
    setTrialBanner(null);
    try {
      const res = await claimFreeTrialCredits(FREE_TRIAL_INITIAL_CREDITS);
      if (!res.ok) {
        setTrialBanner({
          type: 'error',
          message: res.error || t('Could not claim trial credits right now.', 'تعذر استلام الأرصدة المجانية حالياً.', 'Impossible de réclamer les crédits d\'essai pour le moment.')
        });
      } else if (res.alreadySufficient) {
        setTrialBanner({
          type: 'info',
          message: t(
            `You already received your ${FREE_TRIAL_INITIAL_CREDITS} free trial credits welcome balance (current balance: ${res.balance}).`,
            `لقد استلمت بالفعل رصيد الترحيب المجاني (${FREE_TRIAL_INITIAL_CREDITS} أرصدة تجريبية لمرة واحدة). رصيدك الحالي: ${res.balance}.`,
            `Vous avez déjà reçu vos ${FREE_TRIAL_INITIAL_CREDITS} crédits d'essai de bienvenue (solde actuel : ${res.balance}).`
          )
        });
      } else {
        setTrialBanner({
          type: 'success',
          message: t(`+${res.granted} Free Trial Credits added! Your balance is now ${res.balance} credits.`, `تمت إضافة +${res.granted} أرصدة تجريبية مجانية! رصيدك الآن ${res.balance} رصيد.`, `+${res.granted} crédits d'essai ajoutés ! Votre solde est de ${res.balance} crédits.`)
        });
      }
    } finally {
      setClaimingTrial(false);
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
        paymentMethod: paymentMethod,
        customerName: 'Student User',
        customerEmail: 'student@teachme.dz'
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

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center gap-3 lg:px-8 xl:px-10 lg:py-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <ArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight flex-1 text-start truncate">
          {!PAID_PLANS_ENABLED
            ? t('Free Trial Credits', 'الأرصدة المجانية', 'Crédits gratuits')
            : t('Credit Packages', 'باقات الرصيد', 'Forfaits de crédits')}
        </h1>
        <button
          type="button"
          onClick={onHistory}
          className="h-9 px-3 rounded-full tm-surface-subtle border tm-border tm-brand-text text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform duration-150"
        >
          <ClockCounterClockwise size={15} weight="regular" />
          <span>{t('History', 'السجل', 'Historique')}</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 pb-10 lg:px-8 xl:px-10 lg:py-6 lg:space-y-6 tm-stagger">
        <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-stretch lg:max-w-[1280px]">
          {/* Clean Solid Teach Blue Balance Card */}
          <section className="bg-[#2563EB] rounded-[20px] p-5 flex items-center gap-4 text-start text-white lg:col-span-4 lg:p-6">
            {!PAID_PLANS_ENABLED ? (
              <Gift size={28} weight="regular" className="text-white shrink-0" />
            ) : (
              <Wallet size={28} weight="regular" className="text-white shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-[#DBEAFE] text-xs font-medium">
                {!PAID_PLANS_ENABLED
                  ? t('Remaining Free Trial Credits', 'رصيدك التجريبي المجاني المتبقي', 'Crédits d\'essai restants')
                  : t('Current Balance', 'رصيدك الحالي', 'Solde actuel')}
              </p>
              <p className="text-white font-extrabold text-2xl leading-tight mt-0.5 tabular-nums">
                {balance} <span className="text-sm font-semibold text-[#DBEAFE]">{t('credits', 'رصيد', 'crédits')}</span>
              </p>
            </div>
          </section>

          {/* Free Trial Credits Card */}
          {!PAID_PLANS_ENABLED && (
            <section className="tm-surface border border-emerald-500/30 rounded-[20px] p-5 space-y-3.5 text-start lg:col-span-8 lg:p-6 lg:flex lg:flex-col lg:justify-between">
              <div className="flex items-start gap-3">
                <Sparkle size={22} weight="regular" className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <h2 className="font-extrabold tm-ink text-[15.5px] leading-snug">
                    {t('Join Live Teacher Sessions for Free', 'انضم لحصص الأساتذة المباشرة مجاناً', 'Rejoignez les cours en direct gratuitement')}
                  </h2>
                  <p className="text-xs tm-ink-muted mt-1.5 leading-relaxed lg:max-w-[68ch]">
                    {t(
                      `Paid subscriptions are temporarily paused during our free trial. New students receive ${FREE_TRIAL_INITIAL_CREDITS} free trial credits as a one-time welcome balance — each live session uses 1 credit.`,
                      `تم إيقاف الباقات المدفوعة مؤقتاً خلال فترة التجربة المجانية. يحصل الطلاب الجدد على ${FREE_TRIAL_INITIAL_CREDITS} أرصدة تجريبية مجانية كرصيد ترحيبي لمرة واحدة — كل حصة مباشرة تستهلك رصيداً واحداً.`,
                      `Les abonnements payants sont temporairement en pause pendant la période d'essai. Les nouveaux étudiants reçoivent ${FREE_TRIAL_INITIAL_CREDITS} crédits d'essai gratuits en solde de bienvenue unique — chaque session en direct utilise 1 crédit.`
                    )}
                  </p>
                </div>
              </div>

              {trialBanner && (
                <div className={`rounded-2xl p-3 text-xs font-semibold border ${
                  trialBanner.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                    : trialBanner.type === 'info'
                    ? 'bg-blue-500/10 tm-brand-text border-blue-500/25'
                    : 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/25'
                }`}>
                  {trialBanner.message}
                </div>
              )}

              <button
                type="button"
                onClick={handleClaimFreeTrial}
                disabled={claimingTrial}
                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white rounded-full font-bold text-sm transition-transform duration-150 flex items-center justify-center gap-2 disabled:opacity-60 lg:w-auto lg:self-start lg:px-6"
              >
                {claimingTrial ? (
                  <><CircleNotch size={17} weight="bold" className="animate-spin" /> {t('Adding Free Credits...', 'جاري إضافة الأرصدة...', 'Ajout des crédits gratuits...')}</>
                ) : (
                  <><Gift size={17} weight="regular" /> {t(`Claim ${FREE_TRIAL_INITIAL_CREDITS} Free Trial Credits`, `استلام ${FREE_TRIAL_INITIAL_CREDITS} أرصدة تجريبية مجانية`, `Réclamer ${FREE_TRIAL_INITIAL_CREDITS} crédits d'essai`)}</>
                )}
              </button>
            </section>
          )}

          {PAID_PLANS_ENABLED && (
            <div className="tm-surface-subtle border tm-border rounded-[16px] p-3.5 flex items-center gap-3 text-start lg:col-span-8 lg:rounded-[20px] lg:p-6">
              <CreditCard size={20} weight="regular" className="tm-brand-text shrink-0" />
              <p className="text-xs tm-ink-muted leading-snug lg:max-w-[68ch]">
                <strong className="font-bold tm-ink">{t('Secure Online Payment:', 'الدفع الإلكتروني الآمن:', 'Paiement en ligne sécurisé :')}</strong>{' '}
                {t('Pay securely with EDAHABIA or CIB cards.', 'ادفع بأمان عبر بطاقة الذهبية أو البطاقة البنكية CIB.', 'Payez en toute sécurité par carte EDAHABIA ou CIB.')}
              </p>
            </div>
          )}
        </div>

        <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-3 lg:gap-5 xl:gap-6 lg:max-w-[1280px]">
          {CREDIT_PACKAGES.map(pkg => (
            <div
              key={pkg.id}
              className={`tm-surface rounded-[20px] p-5 border relative text-start lg:flex lg:flex-col lg:justify-between ${
                !PAID_PLANS_ENABLED
                  ? 'tm-border opacity-80'
                  : pkg.highlight
                  ? 'border-[#2563EB] tm-card-interactive'
                  : 'tm-border tm-card-interactive'
              }`}
            >
              {pkg.highlight && PAID_PLANS_ENABLED && (
                <span className="inline-flex items-center gap-1 bg-[#2563EB] text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full mb-2.5">
                  <Crown size={12} weight="fill" /> {t('Best Value', 'الأفضل قيمة', 'Meilleure offre')}
                </span>
              )}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-extrabold tm-ink text-base">{language === 'ar' ? pkg.nameAr : pkg.name}</h3>
                  <p className="text-2xl font-extrabold tm-brand-text mt-1 tabular-nums">
                    {pkg.credits} <span className="text-xs font-semibold tm-ink-muted">{t('credits', 'رصيد', 'crédits')}</span>
                  </p>
                </div>
                <div className="text-end shrink-0">
                  {!PAID_PLANS_ENABLED ? (
                    <span className="inline-block text-[11px] font-bold tm-surface-subtle tm-ink-muted px-2.5 py-1 rounded-full">
                      {t('Paused', 'متوقف مؤقتاً', 'En pause')}
                    </span>
                  ) : (
                    <p className="font-extrabold tm-ink text-lg tabular-nums">{(pkg.price * 200).toLocaleString()} {t('DZD', 'د.ج', 'DA')}</p>
                  )}
                </div>
              </div>
              <div className="mt-3.5 pt-3 border-t tm-border space-y-1.5">
                <p className="flex items-center gap-2 text-xs tm-ink-muted">
                  <Check size={15} weight="bold" className="text-emerald-500 shrink-0" />
                  <span>{t(`${pkg.credits} session credits (valid 90 days)`, `${pkg.credits} رصيد للحصص (صالح 90 يوماً)`, `${pkg.credits} crédits de session (valables 90 jours)`)}</span>
                </p>
                <p className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  <Gift size={15} weight="regular" className="shrink-0" />
                  <span>{language === 'ar' ? pkg.giftAr : pkg.gift}</span>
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
                    : 'tm-surface-subtle tm-brand-text border tm-border active:scale-[0.98]'
                }`}
              >
                {!PAID_PLANS_ENABLED ? (
                  <>
                    <LockSimple size={15} weight="regular" />
                    <span>{t('Use Free Trial Above', 'استخدم التجربة المجانية أعلاه', 'Utilisez l\'essai gratuit')}</span>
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
        </div>
      </div>

      {/* Payment Modal */}
      {PAID_PLANS_ENABLED && selectedPkg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setSelectedPkg(null)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Secure Checkout', 'إتمام الدفع الإلكتروني الآمن', 'Paiement sécurisé')}
            className="relative tm-surface border tm-border rounded-[24px] p-6 w-full max-w-md shadow-2xl animate-slide-up text-start lg:max-w-lg lg:rounded-[28px]"
          >
            <div className="flex items-center gap-3 border-b tm-border pb-4 mb-4">
              <ShieldCheck size={24} weight="regular" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h3 className="font-extrabold tm-ink text-base">{t('Secure Checkout', 'إتمام الدفع الإلكتروني الآمن', 'Paiement sécurisé')}</h3>
                <p className="text-xs tm-ink-muted">{t('256-Bit SSL Encrypted Payment', 'عملية دفع مشفرة وآمنة 100%', 'Paiement chiffré SSL 256 bits')}</p>
              </div>
            </div>

            <div className="tm-surface-subtle border tm-border rounded-2xl p-4 mb-4 space-y-2">
              <div className="flex justify-between text-xs tm-ink-muted">
                <span>{t('Selected Package:', 'الباقة المختارة:', 'Forfait sélectionné :')}</span>
                <span className="font-bold tm-ink">{language === 'ar' ? selectedPkg.nameAr : selectedPkg.name}</span>
              </div>
              <div className="flex justify-between text-xs tm-ink-muted">
                <span>{t('Total Credits:', 'مجموع الأرصدة:', 'Total des crédits :')}</span>
                <span className="font-bold tm-brand-text tabular-nums">{selectedPkg.credits + selectedPkg.bonusCredits} {t('credits', 'رصيد', 'crédits')}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold tm-ink border-t tm-border pt-2">
                <span>{t('Total Price:', 'المبلغ الإجمالي:', 'Prix total :')}</span>
                <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">{selectedPkg.price * 200} DZD</span>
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
                    ? 'border-emerald-500 bg-emerald-500/10 tm-ink'
                    : 'tm-border tm-ink-muted'
                }`}
              >
                <div className="px-2 py-1 bg-amber-500 text-white font-black text-[10px] rounded-md">
                  EDAHABIA
                </div>
                <span className="text-xs font-bold">{t('الذهبية (Algérie Poste)', 'الذهبية (بريد الجزائر)', 'Edahabia (Algérie Poste)')}</span>
              </button>

              <button
                type="button"
                aria-pressed={paymentMethod === 'cib'}
                onClick={() => setPaymentMethod('cib')}
                className={`p-3.5 rounded-2xl border text-center transition-colors flex flex-col items-center gap-1.5 ${
                  paymentMethod === 'cib'
                    ? 'border-emerald-500 bg-emerald-500/10 tm-ink'
                    : 'tm-border tm-ink-muted'
                }`}
              >
                <div className="px-2 py-1 bg-[#2563EB] text-white font-black text-[10px] rounded-md">
                  CIB
                </div>
                <span className="text-xs font-bold">{t('CIB (Interbank Card)', 'CIB (البنكية)', 'CIB (Carte interbancaire)')}</span>
              </button>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                className="flex-1 h-11 tm-surface-subtle border tm-border tm-ink font-bold rounded-full text-xs active:scale-95 transition-transform"
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={handleConfirmChargilyPayment}
                disabled={loadingCheckout}
                className="flex-[2] h-11 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold rounded-full text-xs transition-transform flex items-center justify-center gap-2 disabled:opacity-70"
              >
                {loadingCheckout ? (
                  <><CircleNotch size={16} weight="bold" className="animate-spin" /> {t('Processing...', 'جاري المعالجة...', 'Traitement...')}</>
                ) : (
                  <><ArrowSquareOut size={16} weight="regular" /> {t('Proceed to Checkout', 'متابعة الدفع', 'Procéder au paiement')}</>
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
            aria-label={t('Payment Successful!', 'تم الدفع بنجاح!', 'Paiement réussi !')}
            className="relative tm-surface border tm-border rounded-[24px] p-6 w-full max-w-sm text-center animate-slide-up shadow-2xl lg:max-w-md lg:rounded-[28px]"
          >
            <Sparkle size={40} weight="regular" className="text-emerald-500 mx-auto mb-3" />
            <h3 className="font-extrabold tm-ink text-lg">{t('Payment Successful!', 'تم الدفع بنجاح!', 'Paiement réussi !')}</h3>
            <p className="text-sm tm-ink-muted mt-2">
              {t(`${justPurchased.credits} credits + ${justPurchased.bonusCredits} bonus added to your balance.`, `تمت إضافة ${justPurchased.credits} رصيد + ${justPurchased.bonusCredits} رصيد مجاني إلى حسابك.`, `${justPurchased.credits} crédits + ${justPurchased.bonusCredits} en bonus ajoutés à votre solde.`)}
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
