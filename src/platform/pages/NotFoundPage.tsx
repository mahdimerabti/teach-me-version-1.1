import { useEffect } from 'react';
import { ArrowRight, Compass } from '@phosphor-icons/react';
import { type Lang } from '../router';
import { applySeo } from '../seo';
import { Btn, Container } from '../ui';

const COPY = {
  title: { en: 'This page does not exist', ar: 'هذه الصفحة غير موجودة', fr: 'Cette page n’existe pas' },
  body: {
    en: 'The link may be old or mistyped. The teachers are still here.',
    ar: 'قد يكون الرابط قديماً أو به خطأ. الأساتذة ما زالوا هنا.',
    fr: 'Le lien est peut-être ancien ou mal saisi. Les enseignants sont toujours là.',
  },
  home: { en: 'Back to home', ar: 'العودة للرئيسية', fr: 'Retour à l’accueil' },
  tutors: { en: 'Browse teachers', ar: 'تصفّح الأساتذة', fr: 'Voir les enseignants' },
};

function T(lang: Lang, key: keyof typeof COPY) {
  return COPY[key][lang];
}

export default function NotFoundPage({ lang, path = '/404' }: { lang: Lang; path?: string }) {
  useEffect(() => {
    applySeo({
      lang,
      path,
      title: T(lang, 'title'),
      description: T(lang, 'body'),
      noindex: true,
    });
  }, [lang, path]);

  return (
    <Container className="flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <span className="tm-icon-well inline-flex h-14 w-14 items-center justify-center rounded-[18px]">
        <Compass size={28} weight="duotone" aria-hidden="true" />
      </span>
      <p className="mt-6 text-[13px] font-bold uppercase tracking-[0.18em] text-[var(--tm-brand-hover)] tabular-nums">404</p>
      <h1 className="mt-3 text-balance text-[30px] font-extrabold leading-tight tracking-[-0.03em] text-[var(--tm-ink)] sm:text-[40px]">
        {T(lang, 'title')}
      </h1>
      <p className="mt-3 max-w-md text-[14.5px] leading-relaxed text-[var(--tm-ink-muted)]">{T(lang, 'body')}</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Btn to="/tutors" lang={lang} size="lg">
          {T(lang, 'tutors')}
          <ArrowRight size={18} weight="bold" className="rtl:rotate-180" aria-hidden="true" />
        </Btn>
        <Btn to="/" lang={lang} size="lg" variant="secondary">
          {T(lang, 'home')}
        </Btn>
      </div>
    </Container>
  );
}
