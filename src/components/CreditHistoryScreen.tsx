import {
  ArrowCounterClockwise,
  ArrowLeft,
  Clock,
  Gift,
  ShoppingBag,
  UserPlus,
  VideoCamera,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { useCreditBalance, useCreditHistory, type CreditEntryType } from '../lib/credits';
import { StaggeredEntrance } from './motion';

type Props = {
  language: 'en' | 'ar' | 'fr';
  onBack: () => void;
};

const ICONS: Record<CreditEntryType, typeof Gift> = {
  purchase: ShoppingBag,
  bonus: Gift,
  spend: VideoCamera,
  refund: ArrowCounterClockwise,
  referral: UserPlus,
  expiry: Clock,
};

const ICON_WELL_STYLES: Record<CreditEntryType, string> = {
  purchase: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  bonus: 'bg-[#2563EB]/10 tm-brand-text',
  spend: 'bg-slate-500/10 tm-ink-muted',
  refund: 'bg-[#2563EB]/10 tm-brand-text',
  referral: 'bg-[#2563EB]/10 tm-brand-text',
  expiry: 'bg-slate-500/10 tm-ink-muted',
};

export default function CreditHistoryScreen({ language, onBack }: Props) {
  const t = makeT(language);
  const isRtl = language === 'ar';
  const history = useCreditHistory();
  const balance = useCreditBalance();
  const dateLocale = isRtl ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-US';
  const totalEarned = history.reduce((sum, e) => (e.amount > 0 ? sum + e.amount : sum), 0);
  const totalSpent = history.reduce((sum, e) => (e.amount < 0 ? sum + Math.abs(e.amount) : sum), 0);

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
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
          {t('Credit History', 'سجل الرصيد', 'Historique des crédits')}
        </h1>
        <span className="h-9 px-2.5 rounded-full tm-soft-pill tm-ink text-xs font-extrabold flex items-center gap-1.5 shrink-0 tabular-nums">
          <img
            src="/images/icons/credits.webp"
            alt=""
            aria-hidden="true"
            width={18}
            height={18}
            loading="eager"
            decoding="async"
            className="w-[18px] h-[18px] object-contain shrink-0"
          />
          <span>{balance}</span>
        </span>
      </header>

      <div className="flex-1 overflow-y-auto p-4 pb-10 lg:px-8 xl:px-10 lg:py-6 lg:space-y-6">
        {/* Desktop Summary Metrics Row */}
        <section className="hidden lg:grid lg:grid-cols-4 lg:gap-4 lg:max-w-[1280px]">
          <div className="tm-surface rounded-[20px] border tm-border p-4 text-start">
            <p className="text-xs font-medium tm-ink-muted">{t('Current Balance', 'الرصيد الحالي', 'Solde actuel')}</p>
            <p className="text-xl font-extrabold tm-brand-text mt-1 tabular-nums">{balance}</p>
          </div>
          <div className="tm-surface rounded-[20px] border tm-border p-4 text-start">
            <p className="text-xs font-medium tm-ink-muted">{t('Total Earned', 'إجمالي المكتسب', 'Total reçu')}</p>
            <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums"><span dir="ltr">+{totalEarned}</span></p>
          </div>
          <div className="tm-surface rounded-[20px] border tm-border p-4 text-start">
            <p className="text-xs font-medium tm-ink-muted">{t('Total Spent', 'إجمالي المستهلك', 'Total utilisé')}</p>
            <p className="text-xl font-extrabold text-red-600 dark:text-red-400 mt-1 tabular-nums"><span dir="ltr">-{totalSpent}</span></p>
          </div>
          <div className="tm-surface rounded-[20px] border tm-border p-4 text-start">
            <p className="text-xs font-medium tm-ink-muted">{t('Transactions', 'عدد العمليات', 'Opérations')}</p>
            <p className="text-xl font-extrabold tm-ink mt-1 tabular-nums">{history.length}</p>
          </div>
        </section>

        {history.length === 0 ? (
          <div className="tm-soft-card tm-motion-enter rounded-[24px] p-8 text-center flex flex-col items-center hover:translate-y-0 active:scale-100 lg:py-16 lg:max-w-[1280px]">
            <div className="w-14 h-14 rounded-full bg-[#2563EB]/10 flex items-center justify-center mb-3.5">
              <img
                src="/images/icons/credits.webp"
                alt=""
                aria-hidden="true"
                width={32}
                height={32}
                loading="eager"
                decoding="async"
                className="w-8 h-8 object-contain"
              />
            </div>
            <p className="text-sm font-extrabold tm-ink">
              {t('No credit activity yet', 'لا يوجد نشاط للرصيد بعد', 'Aucune activité de crédit')}
            </p>
            <p className="text-xs tm-ink-muted mt-1.5 max-w-[260px] leading-relaxed">
              {t(
                'Claim free trial credits or purchase a package to get started',
                'استلم أرصدتك المجانية أو اشتر باقة للبدء',
                'Réclamez des crédits gratuits ou achetez un forfait pour commencer'
              )}
            </p>
          </div>
        ) : (
          <div className="tm-soft-card rounded-[24px] overflow-hidden tm-divider hover:translate-y-0 active:scale-100 lg:bg-transparent lg:shadow-none lg:border-0 lg:rounded-none lg:overflow-visible lg:divide-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-4 lg:max-w-[1280px]">
            {history.map((entry, i) => {
              const Icon = ICONS[entry.type];
              const iconWellStyle = ICON_WELL_STYLES[entry.type];
              const isCredit = entry.amount > 0;
              return (
                <StaggeredEntrance key={entry.id} index={i} className="p-4 flex items-center gap-3.5 text-start lg:bg-[var(--tm-surface)] lg:rounded-[20px] lg:border lg:border-[var(--tm-border)]">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${iconWellStyle}`}>
                    <Icon size={20} weight="regular" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold tm-ink truncate">
                      {isRtl ? entry.labelAr : entry.label}
                    </p>
                    <p className="text-xs tm-ink-muted mt-0.5 tabular-nums">
                      {new Date(entry.createdAt).toLocaleDateString(dateLocale, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                    {entry.expiresAt && isCredit && (
                      <p className="text-[11px] tm-ink-muted font-medium mt-0.5 tabular-nums">
                        {t('Valid until', 'صالح حتى', "Valable jusqu'au")}{' '}
                        {new Date(entry.expiresAt).toLocaleDateString(dateLocale, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    )}
                  </div>
                  <span
                    dir="ltr"
                    className={`px-2.5 py-1 rounded-full font-extrabold text-xs shrink-0 tabular-nums ${
                      isCredit
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-500/10 tm-ink-muted'
                    }`}
                  >
                    {isCredit ? '+' : ''}
                    {entry.amount}
                  </span>
                </StaggeredEntrance>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
