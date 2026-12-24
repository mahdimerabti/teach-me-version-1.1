import { useEffect } from 'react';
import { ArrowRight, EnvelopeSimple, ShieldCheck, ChalkboardTeacher, Lifebuoy } from '@phosphor-icons/react';
import { type Lang } from '../router';
import { applySeo, SITE_URL } from '../seo';
import { Container, PageHeading } from '../ui';

const SUPPORT_EMAIL = 'support@teachme.com';

const COPY = {
  title: { en: 'Talk to a human.', ar: 'تحدّث إلى إنسان.', fr: 'Parlez à un humain.' },
  lead: {
    en: 'Questions about booking, credits, verification or your account? Write to us and we will get back to you by email.',
    ar: 'أسئلة حول الحجز أو الأرصدة أو التوثيق أو حسابك؟ اكتب إلينا وسنرد عليك بالبريد الإلكتروني.',
    fr: 'Des questions sur la réservation, les crédits, la vérification ou votre compte ? Écrivez-nous et nous répondrons par e-mail.',
  },
  students: { en: 'Students', ar: 'الطلبة', fr: 'Élèves' },
  studentsBody: {
    en: 'Booking, rescheduling, credits and access to a live room.',
    ar: 'الحجز، تغيير الموعد، الأرصدة، والدخول إلى القاعة المباشرة.',
    fr: 'Réservation, report, crédits et accès à une salle en direct.',
  },
  teachers: { en: 'Teachers', ar: 'الأساتذة', fr: 'Enseignants' },
  teachersBody: {
    en: 'Application status, identity and certificate verification, payouts.',
    ar: 'حالة الطلب، توثيق الهوية والشهادات، والمدفوعات.',
    fr: 'Statut de candidature, vérification d’identité et de diplômes, paiements.',
  },
  privacy: { en: 'Privacy & data', ar: 'الخصوصية والبيانات', fr: 'Confidentialité et données' },
  privacyBody: {
    en: 'Access, correction or deletion of your personal data.',
    ar: 'الاطلاع على بياناتك الشخصية أو تصحيحها أو حذفها.',
    fr: 'Accès, rectification ou suppression de vos données personnelles.',
  },
  emailCta: { en: 'Send an email', ar: 'أرسل بريداً', fr: 'Envoyer un e-mail' },
  before: { en: 'Before you write', ar: 'قبل أن تكتب', fr: 'Avant d’écrire' },
  beforeBody: {
    en: 'Include the email address on your account and, if it is about a session, the teacher’s name and the date. Never send passwords, card numbers or identity documents by email.',
    ar: 'اذكر البريد الإلكتروني المرتبط بحسابك، وإذا كان الأمر يتعلق بحصة فاذكر اسم الأستاذ والتاريخ. لا ترسل أبداً كلمات المرور أو أرقام البطاقات أو وثائق الهوية بالبريد.',
    fr: 'Indiquez l’adresse e-mail de votre compte et, s’il s’agit d’une séance, le nom de l’enseignant et la date. N’envoyez jamais de mots de passe, numéros de carte ou pièces d’identité par e-mail.',
  },
  site: { en: 'Website', ar: 'الموقع', fr: 'Site web' },
};

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

export default function ContactPage({ lang }: { lang: Lang }) {
  useEffect(() => {
    applySeo({
      lang,
      path: '/contact',
      title: T(lang, 'title'),
      description: T(lang, 'lead'),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        name: T(lang, 'title'),
        url: `${SITE_URL}/${lang}/contact`,
        mainEntity: {
          '@type': 'Organization',
          name: 'Teach Me',
          email: SUPPORT_EMAIL,
        },
      },
    });
  }, [lang]);

  const channels = [
    { icon: Lifebuoy, title: T(lang, 'students'), body: T(lang, 'studentsBody') },
    { icon: ChalkboardTeacher, title: T(lang, 'teachers'), body: T(lang, 'teachersBody') },
    { icon: ShieldCheck, title: T(lang, 'privacy'), body: T(lang, 'privacyBody') },
  ];

  return (
    <Container className="pt-12 sm:pt-16">
      <div className="grid gap-12 lg:grid-cols-[1fr_400px]">
        <div>
          <PageHeading>{T(lang, 'title')}</PageHeading>
          <p className="mt-4 max-w-xl text-pretty text-[15px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'lead')}</p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {channels.map((channel) => (
              <div key={channel.title} className="rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5">
                <span className="tm-icon-well inline-flex h-10 w-10 items-center justify-center rounded-[13px]">
                  <channel.icon size={20} weight="duotone" aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-[14px] font-bold text-[var(--tm-ink)]">{channel.title}</h2>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--tm-ink-muted)]">{channel.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] p-6">
            <h2 className="text-[14px] font-bold text-[var(--tm-ink)]">{T(lang, 'before')}</h2>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'beforeBody')}</p>
          </div>
        </div>

        <aside className="h-fit rounded-[28px] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-6 shadow-[var(--tm-shadow-md)] lg:sticky lg:top-24">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-[16px] bg-[var(--tm-brand)] text-white">
            <EnvelopeSimple size={24} weight="duotone" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-[18px] font-extrabold text-[var(--tm-ink)]">{T(lang, 'emailCta')}</h2>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="mt-2 block break-all text-[15px] font-semibold text-[var(--tm-brand-hover)] underline decoration-[var(--tm-brand)]/30 underline-offset-4 hover:decoration-[var(--tm-brand)]"
          >
            {SUPPORT_EMAIL}
          </a>
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Teach Me — support request')}`}
            className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[var(--tm-radius-full)] bg-[var(--tm-brand)] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[var(--tm-brand-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
          >
            {T(lang, 'emailCta')}
            <ArrowRight size={17} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
          </a>
          <p className="mt-4 text-[12px] leading-relaxed text-[var(--tm-ink-muted)]">
            {lang === 'ar'
              ? 'نرد عادةً خلال أيام العمل. لا نرسل رسائل ترويجية إلى هذا العنوان.'
              : lang === 'fr'
                ? 'Nous répondons généralement les jours ouvrés. Aucune prospection à cette adresse.'
                : 'We usually reply on working days. No marketing is sent to this address.'}
          </p>
        </aside>
      </div>
    </Container>
  );
}
