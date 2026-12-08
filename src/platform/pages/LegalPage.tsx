import { useEffect } from 'react';
import { ArrowLeft, FileText, Scales } from '@phosphor-icons/react';
import { Link, type Lang } from '../router';
import { applySeo } from '../seo';
import { Container, StateBox } from '../ui';

type Trio = { en: string; ar: string; fr: string };
type Section = { h: Trio; body: Trio };
type Doc = { title: Trio; lead: Trio; icon: 'privacy' | 'terms'; sections: Section[] };

const UPDATED = '2026-12-03';

const DOCS: Record<string, Doc> = {
  privacy: {
    title: { en: 'Privacy policy', ar: 'سياسة الخصوصية', fr: 'Politique de confidentialité' },
    lead: {
      en: 'What we collect, why we collect it, and how to get a copy of your data or have it deleted.',
      ar: 'ما نجمعه، ولماذا نجمعه، وكيف تحصل على نسخة من بياناتك أو تحذفها.',
      fr: 'Ce que nous collectons, pourquoi, et comment obtenir une copie de vos données ou les faire supprimer.',
    },
    icon: 'privacy',
    sections: [
      {
        h: { en: 'Who is responsible', ar: 'من المسؤول', fr: 'Qui est responsable' },
        body: {
          en: 'Teach Me operates this website and the tutoring service behind it. For any question about this policy, write to support@teachme.com.',
          ar: 'تدير علمني هذا الموقع وخدمة الدروس الخصوصية المرتبطة به. لأي سؤال حول هذه السياسة، اكتب إلى support@teachme.com.',
          fr: 'Teach Me exploite ce site et le service de soutien scolaire associé. Pour toute question sur cette politique, écrivez à support@teachme.com.',
        },
      },
      {
        h: { en: 'Data we collect', ar: 'البيانات التي نجمعها', fr: 'Données collectées' },
        body: {
          en: 'Account data (name, email, role, authentication identifiers), profile data for teachers (biography, subjects, rate, identity documents and certificates submitted for verification), booking data (slots, sessions, messages), credit and transaction records, and technical data needed to keep the service working (device type, browser, error logs).',
          ar: 'بيانات الحساب (الاسم، البريد، الدور، معرّفات الدخول)، وبيانات ملف الأستاذ (السيرة، المواد، السعر، وثائق الهوية والشهادات المقدّمة للتوثيق)، وبيانات الحجز (المواعيد، الحصص، الرسائل)، وسجلات الأرصدة والمعاملات، والبيانات التقنية اللازمة لتشغيل الخدمة (نوع الجهاز، المتصفح، سجلات الأخطاء).',
          fr: 'Données de compte (nom, e-mail, rôle, identifiants d’authentification), données de profil des enseignants (biographie, matières, tarif, pièces d’identité et diplômes soumis à vérification), données de réservation (créneaux, séances, messages), historiques de crédits et de transactions, et données techniques nécessaires au fonctionnement (appareil, navigateur, journaux d’erreurs).',
        },
      },
      {
        h: { en: 'Why we use it', ar: 'لماذا نستعملها', fr: 'Pourquoi nous les utilisons' },
        body: {
          en: 'To create and secure your account, show teachers and availability, process bookings and credits, verify teacher identities, send service emails (confirmation, password reset, session reminders), prevent abuse, and improve reliability. We do not sell personal data.',
          ar: 'لإنشاء حسابك وتأمينه، وعرض الأساتذة والمواعيد، ومعالجة الحجوزات والأرصدة، وتوثيق هوية الأساتذة، وإرسال رسائل الخدمة (التأكيد، استعادة كلمة المرور، تذكير الحصص)، ومنع إساءة الاستعمال، وتحسين الموثوقية. لا نبيع البيانات الشخصية.',
          fr: 'Pour créer et sécuriser votre compte, afficher les enseignants et disponibilités, traiter réservations et crédits, vérifier l’identité des enseignants, envoyer les e-mails de service (confirmation, réinitialisation, rappels), prévenir les abus et améliorer la fiabilité. Nous ne vendons pas de données personnelles.',
        },
      },
      {
        h: { en: 'Who can see it', ar: 'من يمكنه رؤيتها', fr: 'Qui peut les voir' },
        body: {
          en: 'Approved teachers publish a public profile (name, subjects, rate, biography, photo, reviews). Your email, identity documents and payment details are never public. Service providers process data on our behalf: Supabase (database, authentication and file storage), our email and push providers, and Chargily for payments when paid plans are enabled.',
          ar: 'ينشر الأساتذة المعتمدون ملفاً عاماً (الاسم، المواد، السعر، السيرة، الصورة، التقييمات). بريدك ووثائق هويتك وبيانات دفعك لا تكون عامة أبداً. يعالج مقدّمو الخدمة البيانات نيابة عنا: Supabase (قاعدة البيانات والدخول وتخزين الملفات)، ومقدّمو البريد والإشعارات، وChargily للمدفوعات عند تفعيل الخطط المدفوعة.',
          fr: 'Les enseignants approuvés publient un profil public (nom, matières, tarif, biographie, photo, avis). Votre e-mail, vos pièces d’identité et vos données de paiement ne sont jamais publics. Des prestataires traitent les données pour notre compte : Supabase (base, authentification, stockage), nos prestataires e-mail et notifications, et Chargily pour les paiements lorsque les offres payantes seront activées.',
        },
      },
      {
        h: { en: 'Cookies and local storage', ar: 'ملفات تعريف الارتباط والتخزين المحلي', fr: 'Cookies et stockage local' },
        body: {
          en: 'We use browser storage to remember your session, your language and your last screen. We do not run advertising trackers. Clearing site data signs you out and resets your preferences.',
          ar: 'نستعمل تخزين المتصفح لتذكّر جلستك ولغتك وآخر شاشة. لا نستعمل متتبعات إعلانية. مسح بيانات الموقع يسجّل خروجك ويعيد ضبط تفضيلاتك.',
          fr: 'Nous utilisons le stockage du navigateur pour mémoriser votre session, votre langue et votre dernier écran. Aucun traceur publicitaire. Effacer les données du site vous déconnecte et réinitialise vos préférences.',
        },
      },
      {
        h: { en: 'How long we keep it', ar: 'مدة الاحتفاظ', fr: 'Durée de conservation' },
        body: {
          en: 'Account and booking records are kept while your account is active and for the period required by Algerian accounting and legal obligations afterwards. Verification documents are kept only as long as needed to verify and defend the verification decision. You can ask us to delete your account at any time.',
          ar: 'تُحفظ سجلات الحساب والحجز ما دام حسابك نشطاً، ثم للمدة التي تفرضها الالتزامات المحاسبية والقانونية الجزائرية. تُحفظ وثائق التوثيق فقط للمدة اللازمة للتحقق والدفاع عن قرار التوثيق. يمكنك طلب حذف حسابك في أي وقت.',
          fr: 'Les données de compte et de réservation sont conservées tant que votre compte est actif, puis pendant la durée exigée par les obligations comptables et légales algériennes. Les pièces de vérification ne sont conservées que le temps nécessaire. Vous pouvez demander la suppression de votre compte à tout moment.',
        },
      },
      {
        h: { en: 'Your rights', ar: 'حقوقك', fr: 'Vos droits' },
        body: {
          en: 'Under Algerian Law 18-07 on the protection of personal data, you can ask to access, correct, delete or object to the processing of your data. Write to support@teachme.com from the email address on your account; we may ask for proof of identity before acting. You can also complain to the national authority responsible for personal data protection.',
          ar: 'وفقاً للقانون الجزائري 18-07 المتعلق بحماية البيانات الشخصية، يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها أو الاعتراض على معالجتها. اكتب إلى support@teachme.com من البريد المرتبط بحسابك؛ قد نطلب إثبات هوية قبل التنفيذ. يمكنك أيضاً تقديم شكوى إلى السلطة الوطنية المكلفة بحماية البيانات الشخصية.',
          fr: 'Conformément à la loi algérienne 18-07 relative à la protection des données personnelles, vous pouvez demander l’accès, la rectification, la suppression ou vous opposer au traitement de vos données. Écrivez à support@teachme.com depuis l’adresse de votre compte ; une preuve d’identité peut être demandée. Vous pouvez aussi saisir l’autorité nationale chargée de la protection des données personnelles.',
        },
      },
      {
        h: { en: 'Minors', ar: 'القاصرون', fr: 'Mineurs' },
        body: {
          en: 'Students under 18 must use the service with the consent and supervision of a parent or guardian, who is responsible for the account and for bookings.',
          ar: 'يجب أن يستعمل الطلبة دون 18 سنة الخدمة بموافقة وإشراف أحد الوالدين أو الوصي، وهو المسؤول عن الحساب والحجوزات.',
          fr: 'Les élèves de moins de 18 ans doivent utiliser le service avec le consentement et la supervision d’un parent ou tuteur, responsable du compte et des réservations.',
        },
      },
      {
        h: { en: 'Security and changes', ar: 'الأمن والتغييرات', fr: 'Sécurité et modifications' },
        body: {
          en: 'Access is protected by authentication and row-level security in the database. No system is perfect: if we become aware of a breach affecting your data, we will inform you as required. We may update this policy; the date above always reflects the current version.',
          ar: 'الوصول محمي بالمصادقة وأمن الصفوف في قاعدة البيانات. لا يوجد نظام مثالي: إذا علمنا باختراق يؤثر على بياناتك سنبلغك وفقاً للقانون. قد نحدّث هذه السياسة؛ التاريخ أعلاه يعكس النسخة الحالية.',
          fr: 'L’accès est protégé par l’authentification et la sécurité au niveau des lignes. Aucun système n’est parfait : en cas de violation affectant vos données, nous vous informerons comme exigé. Cette politique peut être mise à jour ; la date ci-dessus reflète la version en vigueur.',
        },
      },
    ],
  },
  terms: {
    title: { en: 'Terms of use', ar: 'شروط الاستخدام', fr: 'Conditions d’utilisation' },
    lead: {
      en: 'The rules for using Teach Me as a student, a teacher or a visitor.',
      ar: 'قواعد استعمال علمني كطالب أو أستاذ أو زائر.',
      fr: 'Les règles d’utilisation de Teach Me en tant qu’élève, enseignant ou visiteur.',
    },
    icon: 'terms',
    sections: [
      {
        h: { en: 'Accepting these terms', ar: 'قبول هذه الشروط', fr: 'Acceptation' },
        body: {
          en: 'By creating an account or using the service you accept these terms. If you do not agree, do not use the service. These terms apply to students, teachers and visitors.',
          ar: 'بإنشاء حساب أو استعمال الخدمة فإنك تقبل هذه الشروط. إن لم توافق، لا تستعمل الخدمة. تنطبق هذه الشروط على الطلبة والأساتذة والزوار.',
          fr: 'En créant un compte ou en utilisant le service, vous acceptez ces conditions. Si vous n’êtes pas d’accord, n’utilisez pas le service. Elles s’appliquent aux élèves, enseignants et visiteurs.',
        },
      },
      {
        h: { en: 'Your account', ar: 'حسابك', fr: 'Votre compte' },
        body: {
          en: 'You must give accurate information, keep your password secret, and tell us promptly if you believe your account has been used without permission. One person should not maintain multiple accounts to abuse trial credits or reviews.',
          ar: 'يجب تقديم معلومات صحيحة، والحفاظ على سرية كلمة المرور، وإبلاغنا فوراً عند الاعتقاد باستعمال حسابك دون إذن. لا يجوز أن يحتفظ شخص واحد بحسابات متعددة لإساءة استعمال الأرصدة التجريبية أو التقييمات.',
          fr: 'Vous devez fournir des informations exactes, garder votre mot de passe confidentiel et nous prévenir rapidement en cas d’utilisation non autorisée. Une personne ne doit pas multiplier les comptes pour abuser des crédits d’essai ou des avis.',
        },
      },
      {
        h: { en: 'Teachers are independent', ar: 'الأساتذة مستقلون', fr: 'Les enseignants sont indépendants' },
        body: {
          en: 'Teachers provide their lessons as independent professionals, not as employees of Teach Me. They are responsible for the content they teach, their qualifications and their availability. Teach Me verifies documents and moderates the catalogue but does not guarantee a particular result or grade.',
          ar: 'يقدّم الأساتذة دروسهم كمهنيين مستقلين، لا كموظفين لدى علمني. وهم مسؤولون عن المحتوى الذي يدرّسونه ومؤهلاتهم ومواعيدهم. تتحقق علمني من الوثائق وتشرف على الدليل لكنها لا تضمن نتيجة أو علامة معينة.',
          fr: 'Les enseignants dispensent leurs cours en tant que professionnels indépendants, et non comme salariés de Teach Me. Ils sont responsables du contenu enseigné, de leurs qualifications et de leurs disponibilités. Teach Me vérifie les documents et modère le catalogue, sans garantir un résultat ou une note.',
        },
      },
      {
        h: { en: 'Credits and payment', ar: 'الأرصدة والدفع', fr: 'Crédits et paiement' },
        body: {
          en: 'Sessions are booked with credits. Credits have no cash value, are linked to your account and are valid for the period shown at purchase (currently 90 days). Online payment is not enabled at the time of writing; when it is, prices, receipts and the payment provider will be displayed before you pay.',
          ar: 'تُحجز الحصص بالأرصدة. الأرصدة ليس لها قيمة نقدية، ومرتبطة بحسابك، وصالحة للمدة المعلنة عند الشراء (حالياً 90 يوماً). الدفع الإلكتروني غير مفعّل حالياً؛ وعند تفعيله ستُعرض الأسعار والفواتير ومزوّد الدفع قبل الدفع.',
          fr: 'Les séances se réservent avec des crédits. Les crédits n’ont pas de valeur monétaire, sont liés à votre compte et valables pendant la durée indiquée à l’achat (actuellement 90 jours). Le paiement en ligne n’est pas activé à ce jour ; une fois activé, prix, reçus et prestataire seront affichés avant paiement.',
        },
      },
      {
        h: { en: 'Cancellations and refunds', ar: 'الإلغاء والاسترداد', fr: 'Annulations et remboursements' },
        body: {
          en: 'Cancellation rules are being finalised together with the paid plans. Until they are published, contact support and each case will be reviewed individually. Nothing in these terms limits rights you have under applicable Algerian consumer law.',
          ar: 'تُستكمل قواعد الإلغاء مع الخطط المدفوعة. حتى نشرها، اتصل بالدعم وستُراجع كل حالة على حدة. لا شيء في هذه الشروط يحدّ من حقوقك بموجب قانون حماية المستهلك الجزائري.',
          fr: 'Les règles d’annulation seront finalisées avec les offres payantes. D’ici leur publication, contactez le support ; chaque cas sera examiné individuellement. Rien ici ne limite les droits prévus par le droit algérien de la consommation.',
        },
      },
      {
        h: { en: 'Acceptable use', ar: 'الاستعمال المقبول', fr: 'Usage acceptable' },
        body: {
          en: 'Do not harass anyone, record a session without consent, share another person’s account, publish illegal content, scrape the platform, attempt to bypass access controls, or use the service to sell courses outside it after meeting a teacher here.',
          ar: 'لا تتحرّش بأي شخص، ولا تسجّل حصة دون موافقة، ولا تشارك حساب شخص آخر، ولا تنشر محتوى غير قانوني، ولا تستخرج بيانات المنصة، ولا تحاول تجاوز ضوابط الوصول، ولا تستعمل الخدمة لبيع دروس خارجها بعد لقاء أستاذ هنا.',
          fr: 'N’harceler personne, ne pas enregistrer une séance sans consentement, ne pas partager le compte d’autrui, ne pas publier de contenu illégal, extraire les données de la plateforme, contourner les contrôles d’accès, ni vendre des cours hors plateforme après y avoir rencontré un enseignant.',
        },
      },
      {
        h: { en: 'Content you publish', ar: 'المحتوى الذي تنشره', fr: 'Contenus publiés' },
        body: {
          en: 'You keep ownership of what you publish (profile text, photos, messages, reviews) and grant us a limited licence to display it inside the service. Reviews must describe a real session. We may remove content that breaks these terms.',
          ar: 'تحتفظ بملكية ما تنشره (نص الملف، الصور، الرسائل، التقييمات) وتمنحنا ترخيصاً محدوداً لعرضه داخل الخدمة. يجب أن تصف التقييمات حصة حقيقية. يمكننا حذف المحتوى المخالف لهذه الشروط.',
          fr: 'Vous conservez la propriété de vos publications (profil, photos, messages, avis) et nous accordez une licence limitée pour les afficher dans le service. Les avis doivent décrire une séance réelle. Nous pouvons retirer tout contenu contraire à ces conditions.',
        },
      },
      {
        h: { en: 'Suspension and liability', ar: 'التعليق والمسؤولية', fr: 'Suspension et responsabilité' },
        body: {
          en: 'We may suspend or close an account that breaks these terms or puts other users at risk. The service is provided as available; to the extent permitted by law we are not liable for indirect loss. Nothing here excludes liability that cannot be excluded by law.',
          ar: 'يمكننا تعليق أو إغلاق أي حساب يخالف هذه الشروط أو يعرّض المستخدمين للخطر. تُقدَّم الخدمة كما هي متاحة؛ وفي حدود القانون لا نتحمّل الأضرار غير المباشرة. لا يستثني هذا أي مسؤولية لا يجوز استثناؤها قانوناً.',
          fr: 'Nous pouvons suspendre ou fermer un compte qui enfreint ces conditions ou met d’autres utilisateurs en danger. Le service est fourni selon disponibilité ; dans les limites légales, nous ne répondons pas des dommages indirects. Rien n’exclut une responsabilité non excluable par la loi.',
        },
      },
      {
        h: { en: 'Governing law', ar: 'القانون المطبق', fr: 'Droit applicable' },
        body: {
          en: 'These terms are governed by Algerian law. Disputes fall under the competent Algerian courts, without prejudice to consumer protection rules. Questions: support@teachme.com.',
          ar: 'تخضع هذه الشروط للقانون الجزائري. تختص المحاكم الجزائرية المختصة بالنزاعات، دون المساس بقواعد حماية المستهلك. للأسئلة: support@teachme.com.',
          fr: 'Ces conditions sont régies par le droit algérien. Les litiges relèvent des tribunaux algériens compétents, sans préjudice des règles de protection du consommateur. Questions : support@teachme.com.',
        },
      },
    ],
  },
};

const COPY = {
  back: { en: 'Back to home', ar: 'العودة للرئيسية', fr: 'Retour à l’accueil' },
  onThisPage: { en: 'On this page', ar: 'في هذه الصفحة', fr: 'Sur cette page' },
  updated: { en: 'Last updated', ar: 'آخر تحديث', fr: 'Dernière mise à jour' },
  notFoundTitle: { en: 'Document not found', ar: 'الوثيقة غير موجودة', fr: 'Document introuvable' },
  notFoundBody: {
    en: 'The legal document you asked for does not exist. Choose privacy or terms below.',
    ar: 'الوثيقة القانونية المطلوبة غير موجودة. اختر الخصوصية أو الشروط أدناه.',
    fr: 'Le document demandé n’existe pas. Choisissez la confidentialité ou les conditions ci-dessous.',
  },
};

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

export default function LegalPage({ lang, doc }: { lang: Lang; doc: string }) {
  const content = DOCS[doc];

  useEffect(() => {
    if (!content) {
      applySeo({
        lang,
        path: `/legal/${doc}`,
        title: T(lang, 'notFoundTitle'),
        description: T(lang, 'notFoundBody'),
        noindex: true,
      });
      return;
    }
    applySeo({
      lang,
      path: `/legal/${doc}`,
      title: content.title[lang],
      description: content.lead[lang],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: content.title[lang],
        description: content.lead[lang],
      },
    });
  }, [lang, doc, content]);

  if (!content) {
    return (
      <Container className="pt-12">
        <StateBox
          kind="empty"
          lang={lang}
          title={T(lang, 'notFoundTitle')}
          body={T(lang, 'notFoundBody')}
          action={{ label: T(lang, 'back'), to: '/' }}
        />
      </Container>
    );
  }

  return (
    <Container className="pt-8 sm:pt-12">
      <Link
        to="/"
        lang={lang}
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold text-[var(--tm-ink-muted)] transition-colors hover:text-[var(--tm-ink)]"
      >
        <ArrowLeft size={16} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        {T(lang, 'back')}
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_260px] lg:gap-14">
        <article className="min-w-0 max-w-3xl">
          <div className="flex items-center gap-3">
            <span className="tm-icon-well inline-flex h-11 w-11 items-center justify-center rounded-[14px]">
              {content.icon === 'privacy' ? <FileText size={22} weight="duotone" aria-hidden="true" /> : <Scales size={22} weight="duotone" aria-hidden="true" />}
            </span>
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">
              {T(lang, 'updated')} · {UPDATED}
            </p>
          </div>
          <h1 className="mt-5 text-balance text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] text-[var(--tm-ink)] sm:text-[42px]">
            {content.title[lang]}
          </h1>
          <p className="mt-4 text-pretty text-[15px] leading-relaxed text-[var(--tm-ink-muted)]">{content.lead[lang]}</p>

          <div className="mt-10 space-y-9">
            {content.sections.map((section, index) => (
              <section key={section.h.en} id={`section-${index + 1}`} className="scroll-mt-24">
                <h2 className="flex items-baseline gap-2 text-[17px] font-bold text-[var(--tm-ink)]">
                  <span className="text-[12px] font-bold text-[var(--tm-brand-hover)] tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                  {section.h[lang]}
                </h2>
                <p className="mt-2 text-[14px] leading-relaxed text-[var(--tm-ink-muted)]">{section.body[lang]}</p>
              </section>
            ))}
          </div>

          <div className="mt-12 rounded-[var(--tm-radius-md)] border border-[var(--tm-border)] bg-[var(--tm-surface-subtle)] p-5 text-[12.5px] leading-relaxed text-[var(--tm-ink-muted)]">
            {lang === 'ar'
              ? 'هذا النص ملخّص تشغيلي وليس استشارة قانونية. سيُراجع مع مستشار قانوني جزائري قبل تفعيل المدفوعات.'
              : lang === 'fr'
                ? 'Ce texte est un résumé opérationnel et non un avis juridique. Il sera revu par un conseil algérien avant l’activation des paiements.'
                : 'This text is an operational summary, not legal advice. It will be reviewed by Algerian counsel before payments are enabled.'}
          </div>
        </article>

        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-[var(--tm-radius-lg)] border border-[var(--tm-border)] bg-[var(--tm-surface)] p-5">
            <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--tm-ink-muted)]">{T(lang, 'onThisPage')}</p>
            <ol className="mt-3 space-y-2">
              {content.sections.map((section, index) => (
                <li key={section.h.en}>
                  <a
                    href={`#section-${index + 1}`}
                    className="block py-1 text-[12.5px] leading-snug text-[var(--tm-ink)] transition-colors hover:text-[var(--tm-brand-hover)]"
                  >
                    {section.h[lang]}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </Container>
  );
}
