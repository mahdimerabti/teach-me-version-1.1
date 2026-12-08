import { useEffect, useState, type ComponentType } from 'react';
import {
  Atom,
  Books,
  Briefcase,
  ChalkboardTeacher,
  Compass,
  Cpu,
  CreditCard,
  GraduationCap,
  Heartbeat,
  MusicNotes,
  PaintBrush,
  SealCheck,
  Translate,
  VideoCamera,
  CalendarCheck,
  ArrowRight,
  Lightning,
} from '@phosphor-icons/react';
import { categories } from '../../lib/db';
import { Link, type Lang } from '../router';
import { applySeo, organizationJsonLd } from '../seo';
import { fetchApprovedTutors, type PublicTutor } from '../publicData';
import { Badge, Btn, Container, SectionHead, StateBox, TutorCard, TutorCardSkeleton, IconWell } from '../ui';

const CATEGORY_ICONS: Record<string, ComponentType<{ size?: number; weight?: 'duotone' | 'fill' | 'bold' }>> = {
  school: GraduationCap,
  university: Books,
  digital: PaintBrush,
  technology: Cpu,
  languages: Translate,
  personal: Compass,
  science: Atom,
  arts: MusicNotes,
  business: Briefcase,
  health: Heartbeat,
};

const COPY = {
  badge: {
    en: 'Algeria’s tutoring platform',
    ar: 'منصة الدروس الخصوصية في الجزائر',
    fr: 'La plateforme de soutien scolaire en Algérie',
  },
  h1a: { en: 'A teacher who fits.', ar: 'أستاذ يناسبك.', fr: 'Le bon professeur.' },
  h1b: { en: 'One lesson at a time.', ar: 'حصّة بحصّة.', fr: 'Une leçon à la fois.' },
  lead: {
    en: 'Browse verified teachers, book a live one-to-one session, and pay by the lesson — in dinars, from Algeria.',
    ar: 'تصفّح أساتذة معتمدين، احجز حصة مباشرة فردية، وادفع حسب الحصة — بالدينار، من الجزائر.',
    fr: 'Parcourez des enseignants vérifiés, réservez un cours particulier en direct et payez à la leçon — en dinars, depuis l’Algérie.',
  },
  find: { en: 'Find your tutor', ar: 'ابحث عن أستاذك', fr: 'Trouver un professeur' },
  seePricing: { en: 'See pricing', ar: 'الأسعار', fr: 'Voir les tarifs' },
  trust1: { en: 'Verified profiles', ar: 'ملفات موثّقة', fr: 'Profils vérifiés' },
  trust2: { en: 'Live video rooms', ar: 'قاعات مباشرة', fr: 'Salles en direct' },
  trust3: { en: 'AR · FR · EN', ar: 'عربي · فرنسي · إنجليزي', fr: 'AR · FR · EN' },
  live: { en: 'Live class', ar: 'حصة مباشرة', fr: 'Cours en direct' },
  oneToOne: { en: 'One-to-one · 60 min', ar: 'فردية · 60 دقيقة', fr: 'Individuel · 60 min' },
  oneCredit: { en: 'From 1 credit', ar: 'من رصيد واحد', fr: 'Dès 1 crédit' },
  inBrowser: { en: 'Join from your browser', ar: 'انضم من متصفحك', fr: 'Rejoignez depuis votre navigateur' },
  verifiedTutors: { en: 'verified teachers', ar: 'أستاذ معتمد', fr: 'enseignants vérifiés' },
  subjectAreas: { en: 'subject areas', ar: 'مجال دراسي', fr: 'domaines' },
  languages: { en: 'languages', ar: 'لغات', fr: 'langues' },
  subjectsEyebrow: { en: 'Subjects', ar: 'المواد', fr: 'Matières' },
  subjectsTitle: {
    en: 'From primary school to university — and beyond.',
    ar: 'من الابتدائي إلى الجامعة — وأبعد.',
    fr: 'Du primaire à l’université — et au-delà.',
  },
  subjectsLead: {
    en: 'Every level of the Algerian curriculum, plus languages, code and professional skills.',
    ar: 'كل أطوار المنهاج الجزائري، إضافة إلى اللغات والبرمجة والمهارات المهنية.',
    fr: 'Tous les niveaux du programme algérien, plus les langues, le code et les compétences professionnelles.',
  },
  browseAll: { en: 'Browse all tutors', ar: 'تصفّح كل الأساتذة', fr: 'Voir tous les professeurs' },
  featuredEyebrow: { en: 'Teachers', ar: 'الأساتذة', fr: 'Enseignants' },
  featuredTitle: { en: 'Meet a few of the teachers.', ar: 'تعرّف على بعض الأساتذة.', fr: 'Rencontrez quelques enseignants.' },
  featuredLead: {
    en: 'Real profiles, verified by our team. Prices and availability are set by each teacher.',
    ar: 'ملفات حقيقية موثّقة من فريقنا. الأسعار والمواعيد يحددها كل أستاذ.',
    fr: 'Des profils réels, vérifiés par notre équipe. Les tarifs et disponibilités sont fixés par chaque enseignant.',
  },
  emptyTitle: { en: 'Profiles are being verified', ar: 'جارٍ توثيق الملفات', fr: 'Profils en cours de vérification' },
  emptyBody: {
    en: 'New teachers join every week. Create an account and we will show you the full catalogue as soon as your email is confirmed.',
    ar: 'ينضم أساتذة جدد كل أسبوع. أنشئ حسابك وسنعرض عليك الدليل الكامل فور تأكيد بريدك.',
    fr: 'De nouveaux enseignants arrivent chaque semaine. Créez un compte et nous vous montrerons le catalogue complet dès la confirmation de votre e-mail.',
  },
  errorTitle: { en: 'We could not load the teachers', ar: 'تعذّر تحميل الأساتذة', fr: 'Impossible de charger les enseignants' },
  errorBody: {
    en: 'Check your connection and try again. The rest of the site still works.',
    ar: 'تحقّق من اتصالك وحاول مجدداً. بقية الموقع تعمل.',
    fr: 'Vérifiez votre connexion et réessayez. Le reste du site fonctionne.',
  },
  retry: { en: 'Try again', ar: 'إعادة المحاولة', fr: 'Réessayer' },
  howEyebrow: { en: 'How it works', ar: 'كيف تعمل', fr: 'Comment ça marche' },
  howTitle: { en: 'Three steps to your first session.', ar: 'ثلاث خطوات إلى حصتك الأولى.', fr: 'Trois étapes vers votre premier cours.' },
  step1Title: { en: 'Choose your teacher', ar: 'اختر أستاذك', fr: 'Choisissez votre professeur' },
  step1Body: {
    en: 'Filter by subject, level, price and rating. Read the bio, the subjects and the reviews.',
    ar: 'صفِّ حسب المادة والمستوى والسعر والتقييم. اقرأ السيرة والمواد والآراء.',
    fr: 'Filtrez par matière, niveau, prix et note. Lisez la biographie, les matières et les avis.',
  },
  step2Title: { en: 'Book a slot', ar: 'احجز موعدك', fr: 'Réservez un créneau' },
  step2Body: {
    en: 'Pick one or several slots from the teacher’s real availability, then confirm with your credits.',
    ar: 'اختر موعداً أو أكثر من مواعيد الأستاذ الحقيقية، ثم أكّد برصيدك.',
    fr: 'Choisissez un ou plusieurs créneaux réels de l’enseignant, puis confirmez avec vos crédits.',
  },
  step3Title: { en: 'Join and learn', ar: 'انضم وتعلّم', fr: 'Rejoignez et apprenez' },
  step3Body: {
    en: 'Your live room opens in the browser, with video, chat and a shared whiteboard.',
    ar: 'تُفتح قاعتك المباشرة في المتصفح، مع الفيديو والدردشة والسبورة المشتركة.',
    fr: 'Votre salle s’ouvre dans le navigateur, avec vidéo, messagerie et tableau blanc partagé.',
  },
  whyEyebrow: { en: 'Why Teach Me', ar: 'لماذا علمني', fr: 'Pourquoi Teach Me' },
  whyTitle: { en: 'Built for how Algeria actually learns.', ar: 'مصمّمة لطريقة التعلّم في الجزائر.', fr: 'Pensée pour la réalité algérienne.' },
  why1Title: { en: 'Verified, not anonymous', ar: 'موثّق، لا مجهول', fr: 'Vérifié, pas anonyme' },
  why1Body: {
    en: 'Every teacher submits an identity document and certificates before appearing in the catalogue.',
    ar: 'كل أستاذ يقدّم وثيقة هوية وشهادات قبل ظهوره في الدليل.',
    fr: 'Chaque enseignant fournit une pièce d’identité et ses diplômes avant d’apparaître dans le catalogue.',
  },
  why2Title: { en: 'One room, everything included', ar: 'قاعة واحدة، كل شيء', fr: 'Une salle, tout inclus' },
  why2Body: {
    en: 'Video, chat, presence and a whiteboard in the same session — no extra software to install.',
    ar: 'الفيديو والدردشة والحضور والسبورة في نفس الحصة — دون برامج إضافية.',
    fr: 'Vidéo, messagerie, présence et tableau blanc dans la même session — sans logiciel supplémentaire.',
  },
  why3Title: { en: 'Credits, not surprises', ar: 'أرصدة، بلا مفاجآت', fr: 'Des crédits, sans surprise' },
  why3Body: {
    en: 'Top up once, then book lesson by lesson. Your balance and history are always visible.',
    ar: 'اشحن مرة واحدة، ثم احجز حصة بحصة. رصيدك وسجلك ظاهران دائماً.',
    fr: 'Rechargez une fois, puis réservez leçon par leçon. Votre solde et votre historique restent visibles.',
  },
  why4Title: { en: 'Arabic first, French and English too', ar: 'العربية أولاً، والفرنسية والإنجليزية', fr: 'L’arabe d’abord, le français et l’anglais aussi' },
  why4Body: {
    en: 'The whole interface — and the teachers’ profiles — work right-to-left without breaking.',
    ar: 'كل الواجهة — وملفات الأساتذة — تعمل من اليمين إلى اليسار دون خلل.',
    fr: 'Toute l’interface — et les profils — fonctionne de droite à gauche sans se casser.',
  },
  ctaTitle: { en: 'Your next lesson is one click away.', ar: 'حصتك القادمة على بُعد نقرة.', fr: 'Votre prochain cours est à un clic.' },
  ctaBody: {
    en: 'Create a free account, get your trial credits, and book with a verified teacher today.',
    ar: 'أنشئ حساباً مجانياً، واحصل على أرصدتك التجريبية، واحجز مع أستاذ معتمد اليوم.',
    fr: 'Créez un compte gratuit, recevez vos crédits d’essai et réservez dès aujourd’hui.',
  },
  ctaBtn: { en: 'Create your account', ar: 'أنشئ حسابك', fr: 'Créer un compte' },
  become: { en: 'Teach on Teach Me', ar: 'درّس على علمني', fr: 'Enseigner sur Teach Me' },
};

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

const HERO_SUBJECTS: Array<{ en: string; ar: string; fr: string }> = [
  { en: 'Mathematics', ar: 'الرياضيات', fr: 'Mathématiques' },
  { en: 'Physics', ar: 'الفيزياء', fr: 'Physique' },
  { en: 'English', ar: 'الإنجليزية', fr: 'Anglais' },
  { en: 'Arabic', ar: 'العربية', fr: 'Arabe' },
  { en: 'Programming', ar: 'البرمجة', fr: 'Programmation' },
  { en: 'French', ar: 'الفرنسية', fr: 'Français' },
];

function HeroVisual({ lang, tutorCount }: { lang: Lang; tutorCount: number }) {
  return (
    <div className="relative mx-auto w-full max-w-[460px]">
      <div
        aria-hidden="true"
        className="absolute -inset-6 rounded-[36px] bg-[radial-gradient(60%_60%_at_70%_20%,rgba(37,99,235,0.16),transparent_70%)] blur-2xl"
      />
      <div className="relative rounded-[28px] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5 shadow-[var(--tm-shadow-lg)] sm:p-6">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-2 rounded-[var(--tm-radius-full)] bg-[#ECFDF5] px-3 py-1.5 text-[12px] font-bold text-[#047857] dark:bg-[#052E22] dark:text-[#6EE7B7]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10B981] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
            </span>
            {T(lang, 'live')}
          </span>
          <span className="text-[12px] font-semibold text-[var(--tm-ink-muted)]">60:00</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {HERO_SUBJECTS.map((subject, index) => (
            <div
              key={subject.en}
              className={`rounded-[var(--tm-radius-md)] border px-2.5 py-3 text-center text-[12px] font-semibold leading-tight ${
                index === 0
                  ? 'border-[var(--tm-brand)] bg-[var(--tm-brand)] text-white'
                  : 'border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] text-[var(--tm-ink)]'
              }`}
            >
              {subject[lang]}
            </div>
          ))}
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-canvas)] px-3.5 py-3">
          <IconWell>
            <VideoCamera size={20} weight="duotone" aria-hidden="true" />
          </IconWell>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-[var(--tm-ink)]">{T(lang, 'oneToOne')}</p>
            <p className="truncate text-[12px] font-medium text-[var(--tm-ink-muted)]">{T(lang, 'inBrowser')}</p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-[var(--tm-border)] pt-3.5">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--tm-ink)]">
            <CreditCard size={15} weight="duotone" className="text-[var(--tm-brand-hover)]" aria-hidden="true" />
            {T(lang, 'oneCredit')}
          </span>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--tm-brand)] text-white">
            <ArrowRight size={15} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
          </span>
        </div>
      </div>

      {tutorCount > 0 && (
        <div className="absolute -bottom-5 start-0 hidden items-center gap-2.5 rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-surface)] px-3.5 py-2.5 shadow-[var(--tm-shadow-md)] sm:flex">
          <SealCheck size={20} weight="fill" className="text-[var(--tm-brand)]" aria-hidden="true" />
          <span className="text-[12px] font-bold text-[var(--tm-ink)] tabular-nums">
            {tutorCount} {T(lang, 'verifiedTutors')}
          </span>
        </div>
      )}
    </div>
  );
}

export default function LandingPage({ lang }: { lang: Lang }) {
  const [tutors, setTutors] = useState<PublicTutor[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    applySeo({
      lang,
      path: '/',
      title:
        lang === 'ar'
          ? 'علمني — دروس خصوصية مباشرة مع أساتذة معتمدين في الجزائر'
          : lang === 'fr'
            ? 'Teach Me — Cours particuliers en direct avec des enseignants vérifiés en Algérie'
            : 'Teach Me — Live online tutoring with verified teachers in Algeria',
      description: T(lang, 'lead'),
      jsonLd: organizationJsonLd(),
    });
  }, [lang]);

  useEffect(() => {
    let alive = true;
    setError(false);
    fetchApprovedTutors()
      .then((rows) => {
        if (alive) setTutors(rows);
      })
      .catch(() => {
        if (alive) {
          setError(true);
          setTutors([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const tutorCount = tutors?.length ?? 0;

  return (
    <>
      <section className="relative overflow-hidden border-b border-[var(--tm-border)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(46rem_30rem_at_12%_-10%,rgba(37,99,235,0.14),transparent_60%),radial-gradient(30rem_24rem_at_95%_0%,rgba(245,158,11,0.10),transparent_65%)]"
        />
        <Container className="relative grid items-center gap-14 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:py-24">
          <div className="max-w-xl">
            <Badge>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--tm-brand)]" aria-hidden="true" />
              {T(lang, 'badge')}
            </Badge>
            <h1 className="mt-5 text-balance text-[40px] font-extrabold leading-[1.02] tracking-[-0.035em] text-[var(--tm-ink)] sm:text-[54px] lg:text-[60px]">
              {T(lang, 'h1a')}
              <span className="mt-1 block text-[var(--tm-brand)]">{T(lang, 'h1b')}</span>
            </h1>
            <p className="mt-6 max-w-lg text-pretty text-[16px] leading-relaxed text-[var(--tm-ink-muted)] sm:text-[17px]">
              {T(lang, 'lead')}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Btn to="/tutors" lang={lang} size="lg">
                {T(lang, 'find')}
                <ArrowRight size={18} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
              </Btn>
              <Btn to="/pricing" lang={lang} size="lg" variant="secondary">
                {T(lang, 'seePricing')}
              </Btn>
            </div>
            <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2.5">
              {[
                { label: T(lang, 'trust1'), icon: SealCheck },
                { label: T(lang, 'trust2'), icon: VideoCamera },
                { label: T(lang, 'trust3'), icon: Translate },
              ].map(({ label, icon: Icon }) => (
                <li key={label} className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-[var(--tm-ink-muted)]">
                  <Icon size={16} weight="duotone" className="text-[var(--tm-brand-hover)]" aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <HeroVisual lang={lang} tutorCount={tutorCount} />
        </Container>
      </section>

      <section aria-label="Platform facts" className="border-b border-[var(--tm-border)] bg-[var(--tm-surface)]">
        <Container className="grid grid-cols-1 divide-y divide-[var(--tm-border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
          {[
            { value: tutorCount > 0 ? `${tutorCount}` : '—', label: T(lang, 'verifiedTutors') },
            { value: `${categories.length}`, label: T(lang, 'subjectAreas') },
            { value: '3', label: T(lang, 'languages') },
          ].map((stat) => (
            <div key={stat.label} className="flex flex-col items-center gap-1 px-6 py-7 text-center">
              <span className="text-[28px] font-extrabold leading-none tracking-[-0.03em] text-[var(--tm-ink)] tabular-nums">
                {stat.value}
              </span>
              <span className="text-[12px] font-semibold text-[var(--tm-ink-muted)]">{stat.label}</span>
            </div>
          ))}
        </Container>
      </section>

      <section className="py-20">
        <Container>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHead
              eyebrow={T(lang, 'subjectsEyebrow')}
              title={T(lang, 'subjectsTitle')}
              lead={T(lang, 'subjectsLead')}
              lang={lang}
            />
            <Btn to="/tutors" lang={lang} variant="ghost" className="shrink-0">
              {T(lang, 'browseAll')}
              <ArrowRight size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
            </Btn>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {categories.slice(0, 8).map((category) => {
              const Icon = CATEGORY_ICONS[category.icon] ?? ChalkboardTeacher;
              return (
                <Link
                  key={category.id}
                  to={`/tutors?category=${encodeURIComponent(category.id)}`}
                  lang={lang}
                  className="tm-card-interactive group flex items-center gap-3 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tm-brand)] focus-visible:ring-offset-2"
                >
                  <span
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px]"
                    style={{ backgroundColor: category.bgColor, color: category.color }}
                  >
                    <Icon size={22} weight="duotone" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold leading-tight text-[var(--tm-ink)]">
                      {lang === 'ar' ? category.nameAr : category.name}
                    </span>
                    <span className="mt-0.5 block text-[12px] font-medium text-[var(--tm-ink-muted)]">
                      {lang === 'ar' ? category.name : category.nameAr}
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </Container>
      </section>

      <section className="border-y border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] py-20">
        <Container>
          <SectionHead
            eyebrow={T(lang, 'featuredEyebrow')}
            title={T(lang, 'featuredTitle')}
            lead={T(lang, 'featuredLead')}
            lang={lang}
          />

          <div className="mt-10">
            {tutors === null ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[0, 1, 2, 3].map((index) => (
                  <TutorCardSkeleton key={index} />
                ))}
              </div>
            ) : error ? (
              <StateBox
                kind="error"
                lang={lang}
                title={T(lang, 'errorTitle')}
                body={T(lang, 'errorBody')}
                action={{ label: T(lang, 'retry'), onClick: () => setAttempt((value) => value + 1) }}
              />
            ) : tutors.length === 0 ? (
              <StateBox
                kind="empty"
                lang={lang}
                title={T(lang, 'emptyTitle')}
                body={T(lang, 'emptyBody')}
                action={{ label: T(lang, 'become'), to: '/contact' }}
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {tutors.slice(0, 4).map((tutor) => (
                  <TutorCard key={tutor.id} tutor={tutor} lang={lang} />
                ))}
              </div>
            )}
          </div>
        </Container>
      </section>

      <section className="py-20">
        <Container>
          <SectionHead
            eyebrow={T(lang, 'howEyebrow')}
            title={T(lang, 'howTitle')}
            lang={lang}
            align="center"
          />
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              { icon: ChalkboardTeacher, title: T(lang, 'step1Title'), body: T(lang, 'step1Body') },
              { icon: CalendarCheck, title: T(lang, 'step2Title'), body: T(lang, 'step2Body') },
              { icon: VideoCamera, title: T(lang, 'step3Title'), body: T(lang, 'step3Body') },
            ].map((step, index) => (
              <li
                key={step.title}
                className="relative rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-6"
              >
                <span
                  aria-hidden="true"
                  className="absolute end-5 top-5 grid h-8 w-8 place-items-center rounded-full bg-[var(--tm-surface-subtle)] text-[13px] font-bold tabular-nums text-[var(--tm-brand-hover)]"
                >
                  {index + 1}
                </span>
                <IconWell>
                  <step.icon size={22} weight="duotone" aria-hidden="true" />
                </IconWell>
                <h3 className="mt-5 text-[16px] font-bold text-[var(--tm-ink)]">{step.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--tm-ink-muted)]">{step.body}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section className="pb-20">
        <Container>
          <div className="rounded-[28px] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-6 sm:p-10">
            <SectionHead eyebrow={T(lang, 'whyEyebrow')} title={T(lang, 'whyTitle')} lang={lang} />
            <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {[
                { icon: SealCheck, title: T(lang, 'why1Title'), body: T(lang, 'why1Body') },
                { icon: VideoCamera, title: T(lang, 'why2Title'), body: T(lang, 'why2Body') },
                { icon: CreditCard, title: T(lang, 'why3Title'), body: T(lang, 'why3Body') },
                { icon: Translate, title: T(lang, 'why4Title'), body: T(lang, 'why4Body') },
              ].map((item) => (
                <div key={item.title} className="flex gap-4">
                  <IconWell>
                    <item.icon size={22} weight="duotone" aria-hidden="true" />
                  </IconWell>
                  <div>
                    <h3 className="text-[15px] font-bold text-[var(--tm-ink)]">{item.title}</h3>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--tm-ink-muted)]">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </section>

      <section className="pb-4">
        <Container>
          <div className="relative overflow-hidden rounded-[28px] bg-[var(--tm-brand)] px-6 py-12 text-center sm:px-12 sm:py-14">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(30rem_20rem_at_50%_-20%,rgba(255,255,255,0.22),transparent_60%)]"
            />
            <div className="relative mx-auto max-w-2xl">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white">
                <Lightning size={24} weight="fill" aria-hidden="true" />
              </span>
              <h2 className="mt-5 text-balance text-[28px] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-[36px]">
                {T(lang, 'ctaTitle')}
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-pretty text-[14.5px] leading-relaxed text-[#F5F8FF]">{T(lang, 'ctaBody')}</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Btn to="/signup" lang={lang} size="lg" variant="onBrand">
                  {T(lang, 'ctaBtn')}
                  <ArrowRight size={18} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
                </Btn>
                <Btn to="/tutors" lang={lang} size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
                  {T(lang, 'browseAll')}
                </Btn>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
