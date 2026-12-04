import { useEffect, useState } from 'react';
import { ArrowRight, Check, CreditCard, Info, SealCheck, Sparkle } from '@phosphor-icons/react';
import { FREE_TRIAL_INITIAL_CREDITS, PAID_PLANS_ENABLED, formatPrice } from '../../lib/config';
import { href, type Lang } from '../router';
import { applySeo } from '../seo';
import { fetchPackages, type PublicPackage } from '../publicData';
import { Badge, Btn, Container, PageHeading, SectionHead, Skeleton } from '../ui';

const COPY = {
  title: { en: 'Simple, credit-based pricing', ar: 'أسعار بسيطة بالأرصدة', fr: 'Des tarifs simples, en crédits' },
  lead: {
    en: 'One credit books one session. Start with free trial credits, then top up only when you need more.',
    ar: 'رصيد واحد يحجز حصة واحدة. ابدأ بأرصدة تجريبية مجانية، ثم اشحن فقط عند الحاجة.',
    fr: 'Un crédit réserve un cours. Commencez avec des crédits d’essai gratuits, puis rechargez seulement au besoin.',
  },
  freeTitle: { en: 'Free trial', ar: 'تجربة مجانية', fr: 'Essai gratuit' },
  freeBody: {
    en: 'Create an account and receive trial credits to book your first live sessions. No card required.',
    ar: 'أنشئ حساباً واحصل على أرصدة تجريبية لحجز حصصك المباشرة الأولى. دون بطاقة.',
    fr: 'Créez un compte et recevez des crédits d’essai pour réserver vos premiers cours. Sans carte bancaire.',
  },
  freeCta: { en: 'Claim your trial credits', ar: 'احصل على أرصدتك التجريبية', fr: 'Obtenir mes crédits d’essai' },
  credits: { en: 'credits', ar: 'رصيد', fr: 'crédits' },
  bonus: { en: 'bonus', ar: 'مجاناً', fr: 'bonus' },
  perCredit: { en: 'per credit', ar: 'لكل رصيد', fr: 'par crédit' },
  choose: { en: 'Choose this pack', ar: 'اختر هذه الحزمة', fr: 'Choisir ce pack' },
  popular: { en: 'Most popular', ar: 'الأكثر اختياراً', fr: 'Le plus choisi' },
  dormantTitle: { en: 'Online payment is not open yet', ar: 'الدفع الإلكتروني غير مفعّل بعد', fr: 'Le paiement en ligne n’est pas encore ouvert' },
  dormantBody: {
    en: 'Paid packs are shown for transparency. Checkout with Chargily will be enabled once pricing, receipts and legal terms are approved. Until then, every new account uses free trial credits.',
    ar: 'الحزم المدفوعة معروضة للشفافية. سيُفعَّل الدفع عبر Chargily بعد اعتماد الأسعار والفواتير والشروط القانونية. حتى ذلك الحين، كل حساب جديد يستعمل الأرصدة التجريبية.',
    fr: 'Les packs payants sont affichés par transparence. Le paiement via Chargily sera activé après validation des prix, des reçus et des conditions légales. D’ici là, chaque nouveau compte utilise des crédits d’essai gratuits.',
  },
  packTitle: { en: 'Top-up packs', ar: 'حزم الشحن', fr: 'Packs de recharge' },
  packLead: {
    en: 'Prices in Algerian dinars. Bonus credits are added automatically to your balance.',
    ar: 'الأسعار بالدينار الجزائري. تُضاف الأرصدة الإضافية تلقائياً إلى رصيدك.',
    fr: 'Prix en dinars algériens. Les crédits bonus sont ajoutés automatiquement à votre solde.',
  },
  packError: {
    en: 'Packs could not load right now. Your free trial credits still work — create an account to claim them.',
    ar: 'تعذّر تحميل الحزم حالياً. أرصدتك التجريبية تعمل — أنشئ حساباً للحصول عليها.',
    fr: 'Les packs n’ont pas pu charger. Vos crédits d’essai fonctionnent toujours — créez un compte pour les obtenir.',
  },
  faq: { en: 'Questions', ar: 'أسئلة', fr: 'Questions' },
  faqTitle: { en: 'Before you book', ar: 'قبل أن تحجز', fr: 'Avant de réserver' },
};

const FAQ = [
  {
    q: { en: 'What is a credit?', ar: 'ما هو الرصيد؟', fr: 'Qu’est-ce qu’un crédit ?' },
    a: {
      en: 'A credit is the unit used to book a session. The exact number of credits per session is set by each teacher and shown at booking.',
      ar: 'الرصيد هو الوحدة المستعملة لحجز حصة. عدد الأرصدة لكل حصة يحدده كل أستاذ ويظهر عند الحجز.',
      fr: 'Un crédit est l’unité utilisée pour réserver un cours. Le nombre exact de crédits par cours est fixé par chaque enseignant et affiché à la réservation.',
    },
  },
  {
    q: { en: 'Do I need a card to start?', ar: 'هل أحتاج بطاقة للبدء؟', fr: 'Faut-il une carte pour commencer ?' },
    a: {
      en: 'No. New accounts receive free trial credits while paid plans are paused. No payment details are requested.',
      ar: 'لا. تحصل الحسابات الجديدة على أرصدة تجريبية مجانية ما دامت الخطط المدفوعة متوقفة. لا تُطلب بيانات دفع.',
      fr: 'Non. Les nouveaux comptes reçoivent des crédits d’essai gratuits tant que les offres payantes sont en pause. Aucune donnée bancaire n’est demandée.',
    },
  },
  {
    q: { en: 'How long do credits last?', ar: 'كم تدوم الأرصدة؟', fr: 'Combien de temps durent les crédits ?' },
    a: {
      en: 'Session credits are valid for 90 days from purchase. Your balance and full transaction history stay visible in your account.',
      ar: 'أرصدة الحصص صالحة لمدة 90 يوماً من الشراء. يبقى رصيدك وسجل معاملاتك ظاهرين في حسابك.',
      fr: 'Les crédits de session sont valables 90 jours à compter de l’achat. Votre solde et l’historique complet restent visibles dans votre compte.',
    },
  },
  {
    q: { en: 'What if a session is cancelled?', ar: 'ماذا لو أُلغيت حصة؟', fr: 'Et si un cours est annulé ?' },
    a: {
      en: 'Cancellation and refund rules are being finalised with the paid plans. Until then, contact support and we will review each case.',
      ar: 'تُستكمل قواعد الإلغاء والاسترداد مع الخطط المدفوعة. حتى ذلك الحين، اتصل بالدعم وسنراجع كل حالة.',
      fr: 'Les règles d’annulation et de remboursement seront finalisées avec les offres payantes. D’ici là, contactez le support pour chaque cas.',
    },
  },
];

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

export default function PricingPage({ lang }: { lang: Lang }) {
  const [packs, setPacks] = useState<PublicPackage[] | null>(null);
  const [packError, setPackError] = useState(false);

  useEffect(() => {
    applySeo({
      lang,
      path: '/pricing',
      title: T(lang, 'title'),
      description: T(lang, 'lead'),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: T(lang, 'title'),
        description: T(lang, 'lead'),
      },
    });
  }, [lang]);

  useEffect(() => {
    let alive = true;
    fetchPackages()
      .then((rows) => {
        if (alive) setPacks(rows);
      })
      .catch(() => {
        if (alive) {
          setPacks([]);
          setPackError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Container className="pt-12 sm:pt-16">
      <div className="mx-auto max-w-2xl text-center">
        <PageHeading>{T(lang, 'title')}</PageHeading>
        <p className="mt-4 text-pretty text-[15px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'lead')}</p>
      </div>

      <div className="mx-auto mt-10 max-w-3xl rounded-[28px] border border-[var(--tm-brand)]/30 bg-[var(--tm-surface)] p-6 shadow-[var(--tm-shadow-md)] sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-md">
            <Badge tone="accent">
              <Sparkle size={13} weight="fill" aria-hidden="true" />
              {T(lang, 'freeTitle')}
            </Badge>
            <p className="mt-4 flex items-baseline gap-2">
              <span className="text-[40px] font-extrabold leading-none tracking-[-0.04em] text-[var(--tm-ink)] tabular-nums">
                {FREE_TRIAL_INITIAL_CREDITS}
              </span>
              <span className="text-[15px] font-semibold text-[var(--tm-ink-muted)]">{T(lang, 'credits')}</span>
            </p>
            <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'freeBody')}</p>
          </div>
          <Btn to="/signup" lang={lang} size="lg" className="shrink-0">
            {T(lang, 'freeCta')}
            <ArrowRight size={18} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
          </Btn>
        </div>
      </div>

      <div className="mx-auto mt-10 max-w-3xl">
        <div className="flex gap-3 rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] p-4">
          <Info size={18} weight="duotone" className="mt-0.5 shrink-0 text-[var(--tm-brand-hover)]" aria-hidden="true" />
          <div>
            <p className="text-[13px] font-bold text-[var(--tm-ink)]">{T(lang, 'dormantTitle')}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'dormantBody')}</p>
          </div>
        </div>
      </div>

      <section className="mt-16">
        <SectionHead eyebrow={T(lang, 'packTitle')} title={T(lang, 'packLead')} lang={lang} />
        <div className="mt-8">
          {packs === null ? (
            <div className="grid gap-4 md:grid-cols-3">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-72 w-full rounded-[var(--tm-radius-lg)]" />
              ))}
            </div>
          ) : packError ? (
            <p className="rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5 text-[13px] leading-relaxed text-[var(--tm-ink-muted)]">
              {T(lang, 'packError')}
            </p>
          ) : packs.length === 0 ? null : (
            <div className="grid gap-4 md:grid-cols-3">
              {packs.map((pack, index) => {
                const total = pack.credits + pack.bonusCredits;
                const perCredit = total > 0 ? Math.round(pack.priceDzd / total) : 0;
                const isMiddle = index === 1;
                return (
                  <article
                    key={pack.code}
                    className={`relative flex flex-col rounded-[var(--tm-radius-lg)] border bg-[var(--tm-surface)] p-6 ${
                      isMiddle ? 'border-[var(--tm-brand)] shadow-[var(--tm-shadow-md)]' : 'border-[var(--tm-border)]'
                    }`}
                  >
                    {isMiddle && (
                      <span className="absolute -top-3 start-6">
                        <Badge>{T(lang, 'popular')}</Badge>
                      </span>
                    )}
                    <h3 className="text-[15px] font-bold text-[var(--tm-ink)]">
                      {lang === 'ar' ? pack.nameAr : pack.name}
                    </h3>
                    <p className="mt-3 flex items-baseline gap-1.5">
                      <span className="text-[32px] font-extrabold leading-none tracking-[-0.03em] text-[var(--tm-ink)] tabular-nums">
                        {formatPrice(pack.priceDzd, lang)}
                      </span>
                    </p>
                    <p className="mt-1 text-[12px] font-medium text-[var(--tm-ink-muted)] tabular-nums">
                      ≈ {formatPrice(perCredit, lang)} {T(lang, 'perCredit')}
                    </p>

                    <p className="mt-5 flex items-baseline gap-2 border-t border-[var(--tm-border)] pt-5">
                      <span className="text-[26px] font-extrabold leading-none text-[var(--tm-ink)] tabular-nums">{total}</span>
                      <span className="text-[13px] font-semibold text-[var(--tm-ink-muted)]">{T(lang, 'credits')}</span>
                      {pack.bonusCredits > 0 && (
                        <span className="text-[12px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                          +{pack.bonusCredits} {T(lang, 'bonus')}
                        </span>
                      )}
                    </p>

                    <ul className="mt-4 space-y-2">
                      {[
                        lang === 'ar' ? `${pack.credits} رصيد أساسي` : lang === 'fr' ? `${pack.credits} crédits inclus` : `${pack.credits} base credits`,
                        lang === 'ar' ? 'صالح 90 يوماً' : lang === 'fr' ? 'Valables 90 jours' : 'Valid for 90 days',
                        lang === 'ar' ? 'سجل معاملات كامل' : lang === 'fr' ? 'Historique complet' : 'Full transaction history',
                      ].map((line) => (
                        <li key={line} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--tm-ink-muted)]">
                          <Check size={15} weight="bold" className="mt-0.5 shrink-0 text-[var(--tm-brand)]" aria-hidden="true" />
                          {line}
                        </li>
                      ))}
                    </ul>

                    <div className="mt-6 flex-1" />
                    <a
                      href={href(lang, '/signup')}
                      className={`inline-flex h-11 items-center justify-center gap-2 rounded-[var(--tm-radius-full)] px-5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2 ${
                        isMiddle
                          ? 'bg-[var(--tm-brand)] text-white hover:bg-[var(--tm-brand-hover)]'
                          : 'border border-[var(--tm-border)] bg-[var(--tm-surface)] text-[var(--tm-ink)] hover:border-[var(--tm-brand)]'
                      }`}
                    >
                      <CreditCard size={16} weight="duotone" aria-hidden="true" />
                      {T(lang, 'choose')}
                    </a>
                    {!PAID_PLANS_ENABLED && (
                      <p className="mt-3 text-center text-[12px] font-medium text-[var(--tm-ink-muted)]">
                        {lang === 'ar' ? 'الدفع الإلكتروني غير مفعّل بعد' : lang === 'fr' ? 'Paiement en ligne pas encore activé' : 'Checkout not enabled yet'}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="mt-20">
        <SectionHead eyebrow={T(lang, 'faq')} title={T(lang, 'faqTitle')} lang={lang} />
        <div className="mt-8 divide-y divide-[var(--tm-border)] overflow-hidden rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)]">
          {FAQ.map((item) => (
            <details key={item.q[lang]} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[14px] font-semibold text-[var(--tm-ink)] marker:hidden">
                {item.q[lang]}
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--tm-border)] text-[var(--tm-ink-muted)] transition-transform duration-200 group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-[var(--tm-ink-muted)]">{item.a[lang]}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-16 flex flex-wrap items-center justify-between gap-4 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] p-6">
        <div className="flex items-center gap-3">
          <SealCheck size={22} weight="fill" className="text-[var(--tm-brand)]" aria-hidden="true" />
          <p className="text-[13px] font-semibold text-[var(--tm-ink)]">
            {lang === 'ar'
              ? 'أساتذة معتمدون، أسعار واضحة، وأرصدة تراها دائماً.'
              : lang === 'fr'
                ? 'Enseignants vérifiés, prix clairs, crédits toujours visibles.'
                : 'Verified teachers, clear prices, credits you can always see.'}
          </p>
        </div>
        <Btn to="/tutors" lang={lang} variant="secondary">
          {lang === 'ar' ? 'تصفّح الأساتذة' : lang === 'fr' ? 'Voir les enseignants' : 'Browse teachers'}
          <ArrowRight size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        </Btn>
      </div>
    </Container>
  );
}
