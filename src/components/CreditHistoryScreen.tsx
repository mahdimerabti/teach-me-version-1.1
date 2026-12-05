import {
  ArrowLeft,
  Clock,
  Gift,
  ArrowCounterClockwise,
  ShoppingBag,
  UserPlus,
  VideoCamera,
  Wallet,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { useCreditBalance, useCreditHistory, type CreditEntryType } from '../lib/credits';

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

const STYLES: Record<CreditEntryType, string> = {
  purchase: 'text-emerald-600 dark:text-emerald-400',
  bonus: 'text-amber-600 dark:text-amber-400',
  spend: 'text-red-600 dark:text-red-400',
  refund: 'tm-brand-text',
  referral: 'tm-brand-text',
  expiry: 'tm-ink-muted',
};

export default function CreditHistoryScreen({ language, onBack }: Props) {
  const t = makeT(language);
  const history = useCreditHistory();
  const balance = useCreditBalance();
  const dateLocale = language === 'ar' ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-US';

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden">
      <header className="tm-glass-bar backdrop-blur-md border-b px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('Back', 'رجوع', 'Retour')}
          className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center shrink-0 tm-ink active:scale-95 transition-transform duration-150"
        >
          <ArrowLeft size={18} weight="regular" className={language === 'ar' ? 'rotate-180' : ''} />
        </button>
        <h1 className="font-extrabold tm-ink text-[18px] leading-tight flex-1 text-start truncate">
          {t('Credit History', 'سجل الرصيد', 'Historique des crédits')}
        </h1>
        <span className="h-9 px-3 rounded-full tm-surface-subtle border tm-border tm-brand-text text-xs font-bold flex items-center gap-1.5 shrink-0 tabular-nums">
          <Wallet size={15} weight="regular" /> {balance}
        </span>
      </header>

      <div className="flex-1 overflow-y-auto p-4 pb-10 tm-stagger">
        {history.length === 0 ? (
          <div className="tm-surface rounded-[20px] border p-8 text-center flex flex-col items-center">
            <Wallet size={32} weight="regular" className="tm-brand-text mb-3" />
            <p className="text-sm font-bold tm-ink">
              {t('No credit activity yet', 'لا يوجد نشاط للرصيد بعد', 'Aucune activité de crédit')}
            </p>
            <p className="text-xs tm-ink-muted mt-1 max-w-[240px]">
              {t('Claim free trial credits or purchase a package to get started.', 'استلم أرصدتك المجانية أو اشترِ باقة للبدء.', 'Réclamez des crédits gratuits pour commencer.')}
            </p>
          </div>
        ) : (
          <div className="tm-surface rounded-[20px] border overflow-hidden tm-divider">
            {history.map(entry => {
              const Icon = ICONS[entry.type];
              const style = STYLES[entry.type];
              return (
                <div key={entry.id} className="p-4 flex items-center gap-3.5 text-start">
                  <Icon size={22} weight="regular" className={`${style} shrink-0`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold tm-ink truncate">
                      {language === 'ar' ? entry.labelAr : entry.label}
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
                    {entry.expiresAt && entry.amount > 0 && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-0.5">
                        {t('Valid until', 'صالح حتى', 'Valable jusqu\'au')}{' '}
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
                    className={`font-extrabold text-sm shrink-0 tabular-nums ${
                      entry.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {entry.amount > 0 ? '+' : ''}
                    {entry.amount}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
