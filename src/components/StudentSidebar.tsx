import {
  House as PhHouse,
  ChartBar as PhChartBar,
  CalendarBlank as PhCalendarBlank,
  UserCircle as PhUserCircle,
  Bell as PhBell,
  MoonStars as PhMoonStars,
  SunDim as PhSunDim,
  Plus as PhPlus,
  Wallet as PhWallet,
  CreditCard as PhCreditCard,
  SignOut as PhSignOut,
} from '@phosphor-icons/react';
import { tr as trL } from '../i18n';

type StudentTab = 'home' | 'dashboard' | 'schedule' | 'profile';

/**
 * Desktop navigation for the signed-in student space. It only renders at
 * `lg` and up; phones and tablets keep the original header + bottom tabs,
 * so every handler here is delegated straight back to StudentApp.
 *
 * Everything is sized to fit a ~640px-tall window without scrolling: on a
 * 1366x768 laptop the browser viewport is only ~660px, and an overflowing
 * nav used to clip "Notifications" and show a thick native scrollbar.
 */
export default function StudentSidebar({
  active,
  onNavigate,
  onOpenPackages,
  onOpenCredits,
  onOpenNotifications,
  onBook,
  unreadNotifications,
  language,
  onChangeLanguage,
  themeMode,
  onToggleTheme,
  studentName,
  email,
  onLogout,
}: {
  active: string;
  onNavigate: (n: StudentTab) => void;
  onOpenPackages: () => void;
  onOpenCredits: () => void;
  onOpenNotifications: () => void;
  onBook: () => void;
  unreadNotifications: number;
  language: 'en' | 'ar' | 'fr';
  onChangeLanguage: (lang: 'en' | 'ar' | 'fr') => void;
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
  studentName: string;
  email: string;
  onLogout: () => void;
}) {
  const mainItems = [
    { id: 'home', label: 'Home', labelAr: 'الرئيسية', labelFr: 'Accueil', Icon: PhHouse },
    { id: 'dashboard', label: 'Progress', labelAr: 'التقدم', labelFr: 'Progrès', Icon: PhChartBar },
    { id: 'schedule', label: 'Schedule', labelAr: 'المواعيد', labelFr: 'Planning', Icon: PhCalendarBlank },
    { id: 'profile', label: 'Profile', labelAr: 'الملف', labelFr: 'Profil', Icon: PhUserCircle },
  ];

  const itemClass = (isActive: boolean) =>
    `w-full h-10 rounded-[10px] px-3 flex items-center gap-3 text-[13px] font-bold transition-colors duration-150 select-none ${
      isActive
        ? 'bg-[#2563EB] text-white shadow-[0_8px_18px_rgba(37,99,235,0.28)]'
        : 'tm-ink hover:bg-[var(--tm-surface-subtle)]'
    }`;

  const sectionLabel = 'px-3 text-[11px] font-bold uppercase tracking-[0.14em] tm-ink-muted';

  return (
    <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:w-[268px] lg:shrink-0 tm-surface border-e tm-border flex-col">
      {/* Brand */}
      <div className="px-4 pt-5 pb-3">
        <img
          src={themeMode === 'dark' ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
          alt="Teach Me"
          className="h-[30px] w-auto select-none"
        />
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] tm-ink-muted mt-2">
          {trL(language, 'Student space', 'مساحة الطالب', 'Espace élève')}
        </p>
      </div>

      {/* Primary action */}
      <div className="px-4">
        <button
          type="button"
          onClick={onBook}
          className="w-full h-10 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.98] text-white text-[13px] font-bold flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(37,99,235,0.26)] transition-transform duration-150 select-none"
        >
          <PhPlus size={16} weight="bold" />
          {trL(language, 'Book a session', 'احجز حصة', 'Réserver un cours')}
        </button>
      </div>

      {/* Navigation — the only scrollable region; its scrollbar stays hidden
          until hover so no thick native bar shows on short laptop screens. */}
      <nav
        className="tm-sidebar-nav flex-1 min-h-0 overflow-y-auto px-2 mt-4 pb-2"
        aria-label={trL(language, 'Student menu', 'قائمة الطالب', 'Menu élève')}
      >
        <p className={`${sectionLabel} pb-1.5`}>
          {trL(language, 'Menu', 'التنقل', 'Navigation')}
        </p>
        <ul className="space-y-1">
          {mainItems.map(({ id, label, labelAr, labelFr, Icon }) => {
            const isActive = active === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onNavigate(id as StudentTab)}
                  data-tab={id}
                  aria-current={isActive ? 'page' : undefined}
                  className={itemClass(isActive)}
                >
                  <Icon size={19} weight={isActive ? 'fill' : 'regular'} className="shrink-0" />
                  <span className="truncate">{trL(language, label, labelAr, labelFr)}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <p className={`${sectionLabel} pt-4 pb-1.5`}>
          {trL(language, 'Account', 'الحساب', 'Compte')}
        </p>
        <ul className="space-y-1">
          <li>
            <button type="button" onClick={onOpenPackages} data-tab="packages" aria-current={active === 'packages' ? 'page' : undefined} className={itemClass(active === 'packages')}>
              <PhWallet size={19} weight={active === 'packages' ? 'fill' : 'regular'} className="shrink-0" />
              <span className="truncate">{trL(language, 'Credits & packages', 'الرصيد والباقات', 'Crédits et forfaits')}</span>
            </button>
          </li>
          <li>
            <button type="button" onClick={onOpenCredits} data-tab="credits" aria-current={active === 'credits' ? 'page' : undefined} className={itemClass(active === 'credits')}>
              <PhCreditCard size={19} weight={active === 'credits' ? 'fill' : 'regular'} className="shrink-0" />
              <span className="truncate">{trL(language, 'Credit history', 'سجل الرصيد', 'Historique des crédits')}</span>
            </button>
          </li>
          <li>
            <button type="button" onClick={onOpenNotifications} className={itemClass(false)}>
              <PhBell size={19} weight="regular" className="shrink-0" />
              <span className="truncate">{trL(language, 'Notifications', 'الإشعارات', 'Notifications')}</span>
              {unreadNotifications > 0 && (
                <span className="ms-auto min-w-[20px] h-5 px-1 rounded-full bg-[#F59E0B] text-[#091747] text-[11px] font-extrabold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
          </li>
        </ul>
      </nav>

      {/* Account footer: identity + language + theme/logout, compact enough to
          stay above the fold on laptops. */}
      <div className="border-t tm-border px-4 py-3 space-y-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white text-sm font-extrabold flex items-center justify-center shrink-0 select-none">
            {studentName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold tm-ink truncate">{studentName}</p>
            <p className="text-[11.5px] tm-ink-muted truncate" dir="ltr">{email}</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div dir="ltr" role="group" aria-label={trL(language, 'Language', 'اللغة', 'Langue')} className="inline-grid grid-cols-3 p-[3px] rounded-full tm-surface-subtle border tm-border">
            {(['ar', 'en', 'fr'] as const).map(l => (
              <button
                key={l}
                type="button"
                onClick={() => onChangeLanguage(l)}
                aria-pressed={language === l}
                className={`h-7 min-w-[34px] rounded-full text-[11px] font-bold transition-colors duration-150 select-none ${
                  language === l ? 'bg-[#2563EB] text-white' : 'tm-ink-muted hover:tm-ink'
                }`}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={trL(language, 'Toggle theme', 'تبديل المظهر', 'Changer de thème')}
              title={trL(language, 'Toggle theme', 'تبديل المظهر', 'Changer de thème')}
              className="w-9 h-9 rounded-full tm-surface-subtle border tm-border flex items-center justify-center active:scale-95 transition-transform duration-150"
            >
              {themeMode === 'light'
                ? <PhMoonStars size={17} weight="regular" className="tm-ink-muted" />
                : <PhSunDim size={17} weight="regular" className="text-amber-400" />}
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label={trL(language, 'Sign out', 'تسجيل الخروج', 'Se déconnecter')}
              title={trL(language, 'Sign out', 'تسجيل الخروج', 'Se déconnecter')}
              className="w-9 h-9 rounded-full border border-red-500/25 text-red-500 hover:bg-red-500/10 flex items-center justify-center active:scale-95 transition-colors duration-150"
            >
              <PhSignOut size={17} weight="regular" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
