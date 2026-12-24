import { useEffect } from 'react';
import { ArrowRight, Books, Globe, SealCheck, VideoCamera, Users } from '@phosphor-icons/react';
import { categories } from '../../lib/db';
import { href, type Lang } from '../router';
import { applySeo, organizationJsonLd } from '../seo';
import { Btn, Container, PageHeading, SectionHead } from '../ui';

const COPY = {
  title: { en: 'Tutoring that respects your time — and your language.', ar: 'دروس خصوصية تحترم وقتك — ولغتك.', fr: 'Un soutien scolaire qui respecte votre temps — et votre langue.' },
  lead: {
    en: 'Teach Me is an Algerian platform for live one-to-one tutoring. We connect students with verified teachers, in Arabic, French or English, and keep everything — booking, payment, the classroom — in one place.',
    ar: 'علمني منصة جزائرية للدروس الخصوصية المباشرة. نربط الطلبة بأساتذة معتمدين، بالعربية أو الفرنسية أو الإنجليزية، ونجمع كل شيء — الحجز والدفع والقاعة — في مكان واحد.',
    fr: 'Teach Me est une plateforme algérienne de cours particuliers en direct. Nous relions les élèves à des enseignants vérifiés, en arabe, français ou anglais, et réunissons tout — réservation, paiement, salle de cours — au même endroit.',
  },
  whatEyebrow: { en: 'What we do', ar: 'ما نقوم به', fr: 'Ce que nous faisons' },
  whatTitle: { en: 'A marketplace built around the lesson.', ar: 'سوق مبني حول الحصة.', fr: 'Une plateforme centrée sur le cours.' },
  whatLead: {
    en: 'Not a video-call link and a spreadsheet. Every part of the lesson is part of the product.',
    ar: 'ليست مجرد رابط مكالمة وجدول. كل جزء من الحصة جزء من المنتج.',
    fr: 'Pas un simple lien d’appel et un tableur. Chaque partie du cours fait partie du produit.',
  },
  p1Title: { en: 'Discovery that fits the curriculum', ar: 'اكتشاف يناسب المنهاج', fr: 'Une recherche adaptée au programme' },
  p1Body: {
    en: 'Browse by school level, university field, languages, code or professional skills — the same structure used in Algerian classrooms.',
    ar: 'تصفّح حسب الطور الدراسي أو المجال الجامعي أو اللغات أو البرمجة أو المهارات المهنية — نفس البنية المستعملة في الأقسام الجزائرية.',
    fr: 'Parcourez par niveau scolaire, filière universitaire, langues, code ou compétences professionnelles — la même structure que dans les classes algériennes.',
  },
  p2Title: { en: 'One classroom, no installs', ar: 'قاعة واحدة، دون تنصيب', fr: 'Une salle, sans installation' },
  p2Body: {
    en: 'Video, chat, presence and a shared whiteboard open in the browser. The same room works from a phone or a laptop.',
    ar: 'الفيديو والدردشة والحضور والسبورة المشتركة تُفتح في المتصفح. نفس القاعة تعمل من الهاتف أو الحاسوب.',
    fr: 'Vidéo, messagerie, présence et tableau blanc partagé s’ouvrent dans le navigateur. La même salle fonctionne sur téléphone ou ordinateur.',
  },
  p3Title: { en: 'Trust is verified, not claimed', ar: 'الثقة تُوثَّق، لا تُدَّعى', fr: 'La confiance se vérifie' },
  p3Body: {
    en: 'Teachers submit identity documents and certificates. Profiles are reviewed before they enter the public catalogue.',
    ar: 'يقدّم الأساتذة وثائق الهوية والشهادات. تُراجع الملفات قبل دخولها الدليل العام.',
    fr: 'Les enseignants fournissent pièces d’identité et diplômes. Les profils sont examinés avant d’entrer dans le catalogue public.',
  },
  p4Title: { en: 'Local payments, local prices', ar: 'دفع محلي وأسعار محلية', fr: 'Paiements et prix locaux' },
  p4Body: {
    en: 'Prices are in dinars and checkout is designed around Chargily, the Algerian payment provider — not a foreign card-first flow.',
    ar: 'الأسعار بالدينار والدفع مصمّم حول Chargily، مزوّد الدفع الجزائري — لا تدفق أجنبي يقوم على البطاقة أولاً.',
    fr: 'Les prix sont en dinars et le paiement est pensé pour Chargily, le prestataire algérien — pas un parcours étranger centré sur la carte.',
  },
  numbersEyebrow: { en: 'By the numbers', ar: 'بالأرقام', fr: 'En chiffres' },
  numbersTitle: { en: 'What is already in the product.', ar: 'ما هو موجود فعلاً في المنتج.', fr: 'Ce qui existe déjà.' },
  n1: { en: 'subject areas', ar: 'مجال دراسي', fr: 'domaines' },
  n2: { en: 'interface languages', ar: 'لغات الواجهة', fr: 'langues d’interface' },
  n3: { en: 'roles: student, teacher, admin', ar: 'أدوار: طالب، أستاذ، إدارة', fr: 'rôles : élève, enseignant, admin' },
  promiseEyebrow: { en: 'Our commitments', ar: 'التزاماتنا', fr: 'Nos engagements' },
  promiseTitle: { en: 'What you can hold us to.', ar: 'ما يمكنك محاسبنا عليه.', fr: 'Ce à quoi nous nous tenons.' },
  c1: { en: 'No fake profiles. Unverified teachers stay out of the public catalogue.', ar: 'لا ملفات وهمية. الأساتذة غير الموثّقين خارج الدليل العام.', fr: 'Pas de faux profils. Les enseignants non vérifiés restent hors du catalogue public.' },
  c2: { en: 'No hidden fees. The price you see is the price per session.', ar: 'لا رسوم خفية. السعر الظاهر هو سعر الحصة.', fr: 'Pas de frais cachés. Le prix affiché est celui de la séance.' },
  c3: { en: 'Arabic works properly — right-to-left, not an afterthought.', ar: 'العربية تعمل بشكل صحيح — من اليمين إلى اليسار، ليست فكرة لاحقة.', fr: 'L’arabe fonctionne vraiment — de droite à gauche, pas une réflexion après coup.' },
  c4: { en: 'Your data stays yours. You can request a copy or deletion at any time.', ar: 'بياناتك تبقى لك. يمكنك طلب نسخة أو حذف في أي وقت.', fr: 'Vos données restent les vôtres. Vous pouvez demander une copie ou leur suppression à tout moment.' },
  ctaTitle: { en: 'Come learn with us.', ar: 'تعلّم معنا.', fr: 'Apprenez avec nous.' },
  ctaBody: {
    en: 'Browse the teachers, or create an account and start with free trial credits.',
    ar: 'تصفّح الأساتذة، أو أنشئ حساباً وابدأ بأرصدة تجريبية مجانية.',
    fr: 'Parcourez les enseignants, ou créez un compte et commencez avec des crédits d’essai gratuits.',
  },
  ctaBtn: { en: 'Find a teacher', ar: 'ابحث عن أستاذ', fr: 'Trouver un enseignant' },
  teach: { en: 'Teach with us', ar: 'درّس معنا', fr: 'Enseigner avec nous' },
};

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

export default function AboutPage({ lang }: { lang: Lang }) {
  useEffect(() => {
    applySeo({
      lang,
      path: '/about',
      title: T(lang, 'title'),
      description: T(lang, 'lead'),
      jsonLd: organizationJsonLd(),
    });
  }, [lang]);

  const pillars = [
    { icon: Books, title: T(lang, 'p1Title'), body: T(lang, 'p1Body') },
    { icon: VideoCamera, title: T(lang, 'p2Title'), body: T(lang, 'p2Body') },
    { icon: SealCheck, title: T(lang, 'p3Title'), body: T(lang, 'p3Body') },
    { icon: Globe, title: T(lang, 'p4Title'), body: T(lang, 'p4Body') },
  ];

  return (
    <>
      <section className="border-b border-[var(--tm-border)] bg-[var(--tm-surface)]">
        <Container className="py-14 sm:py-20">
          <div className="max-w-3xl">
            <PageHeading>{T(lang, 'title')}</PageHeading>
            <p className="mt-5 text-pretty text-[16px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'lead')}</p>
          </div>
        </Container>
      </section>

      <section className="py-16">
        <Container>
          <SectionHead eyebrow={T(lang, 'whatEyebrow')} title={T(lang, 'whatTitle')} lead={T(lang, 'whatLead')} lang={lang} />
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {pillars.map((pillar) => (
              <article key={pillar.title} className="rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-6">
                <span className="tm-icon-well inline-flex h-11 w-11 items-center justify-center rounded-[14px]">
                  <pillar.icon size={22} weight="duotone" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[15px] font-bold text-[var(--tm-ink)]">{pillar.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--tm-ink-muted)]">{pillar.body}</p>
              </article>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-y border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] py-16">
        <Container>
          <SectionHead eyebrow={T(lang, 'numbersEyebrow')} title={T(lang, 'numbersTitle')} lang={lang} />
          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              { icon: Books, value: `${categories.length}`, label: T(lang, 'n1') },
              { icon: Globe, value: '3', label: T(lang, 'n2') },
              { icon: Users, value: '3', label: T(lang, 'n3') },
            ].map((stat) => (
              <div key={stat.label} className="flex items-center gap-4 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5">
                <span className="tm-icon-well inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]">
                  <stat.icon size={22} weight="duotone" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[24px] font-extrabold leading-none text-[var(--tm-ink)] tabular-nums">{stat.value}</p>
                  <p className="mt-1 text-[12px] font-medium text-[var(--tm-ink-muted)]">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-16">
        <Container>
          <SectionHead eyebrow={T(lang, 'promiseEyebrow')} title={T(lang, 'promiseTitle')} lang={lang} />
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {[T(lang, 'c1'), T(lang, 'c2'), T(lang, 'c3'), T(lang, 'c4')].map((item) => (
              <li key={item} className="flex items-start gap-3 rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-4 text-[13.5px] leading-relaxed text-[var(--tm-ink)]">
                <SealCheck size={18} weight="fill" className="mt-0.5 shrink-0 text-[var(--tm-brand)]" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 rounded-[var(--tm-radius-lg)] bg-[var(--tm-brand)] p-7 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-[20px] font-extrabold text-white">{T(lang, 'ctaTitle')}</h2>
              <p className="mt-1.5 text-[13px] text-[#F5F8FF]">{T(lang, 'ctaBody')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn to="/tutors" lang={lang} variant="onBrand">
                {T(lang, 'ctaBtn')}
                <ArrowRight size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
              </Btn>
              <a
                href={href(lang, '/signup')}
                className="inline-flex h-11 items-center rounded-[var(--tm-radius-full)] px-4 text-[13px] font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white"
              >
                {T(lang, 'teach')}
              </a>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
