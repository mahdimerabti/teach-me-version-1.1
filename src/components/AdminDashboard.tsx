import { useEffect, useState, useCallback, useRef } from 'react';
import {
  SquaresFour,
  UsersThree,
  CalendarBlank,
  Wallet,
  ArrowsClockwise,
  GearSix,
  MagnifyingGlass,
  UserCheck,
  CheckCircle,
  TrendUp,
  ShieldCheck,
  CaretRight,
  CreditCard,
  X,
  WarningCircle,
  SignOut,
  SunDim,
  MoonStars,
  Translate,
  GraduationCap,
  IdentificationCard,
  Check,
  Prohibit,
  Info,
  PauseCircle,
  FileText,
  Coins,
} from '@phosphor-icons/react';
import { supabase } from '../lib/supabase';
import { adminListUserWallets, adminAdjustUserCredits, type AdminUserWallet } from '../lib/api';
import { CURRENCY_CODE } from '../lib/config';
import { makeT } from '../i18n';
import { useBackHandler } from '../lib/backNavigation';

interface AdminDashboardProps {
  user: { name: string; email: string; id: string };
  onLogout: () => void;
  language: 'en' | 'ar' | 'fr';
  onChangeLanguage: (lang: 'en' | 'ar' | 'fr') => void;
}

type AdminTab = 'overview' | 'tutors' | 'sessions' | 'credits' | 'finance';

export default function AdminDashboard({ user, onLogout, language, onChangeLanguage }: AdminDashboardProps) {
  const t = makeT(language);
  const isRtl = language === 'ar';

  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() =>
    typeof window !== 'undefined' && localStorage.getItem('tm_theme') === 'dark' ? 'dark' : 'light'
  );

  useEffect(() => {
    localStorage.setItem('tm_theme', themeMode);
    document.body.classList.toggle('theme-dark', themeMode === 'dark');
  }, [themeMode]);

  useEffect(() => () => { document.body.classList.remove('theme-dark'); }, []);

  const [tutors, setTutors] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [exactCounts, setExactCounts] = useState<{
    tutors: number | null;
    verifiedTutors: number | null;
    pendingTutors: number | null;
    sessions: number | null;
  }>({ tutors: null, verifiedTutors: null, pendingTutors: null, sessions: null });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [tutorSearch, setTutorSearch] = useState('');
  const [tutorStatusFilter, setTutorStatusFilter] = useState('all');
  const [sessionFilter, setSessionFilter] = useState('all');
  const [selectedTutor, setSelectedTutor] = useState<any | null>(null);
  const [signedIdDocUrl, setSignedIdDocUrl] = useState<string>('');
  const [loadingIdDoc, setLoadingIdDoc] = useState<boolean>(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingTutorId, setUpdatingTutorId] = useState<string | null>(null);
  const [wallets, setWallets] = useState<AdminUserWallet[]>([]);
  const [walletSearch, setWalletSearch] = useState('');
  const [loadingWallets, setLoadingWallets] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [walletSuccess, setWalletSuccess] = useState<string | null>(null);
  const [selectedWallet, setSelectedWallet] = useState<AdminUserWallet | null>(null);
  const [creditDelta, setCreditDelta] = useState('5');
  const [creditReason, setCreditReason] = useState('');
  const [adjustingCredits, setAdjustingCredits] = useState(false);

  const selectedRawIdDocUrl = String(
    selectedTutor?.id_document_url || selectedTutor?.identity_document_url || ''
  ).trim();
  const selectedTutorUserId = String(selectedTutor?.user_id || '').trim();

  useEffect(() => {
    let cancelled = false;
    if (!selectedRawIdDocUrl) {
      setSignedIdDocUrl('');
      setLoadingIdDoc(false);
      return;
    }

    const isValidIdDocPath = (path: string) => {
      if (!path) return false;
      let decoded = path;
      try {
        decoded = decodeURIComponent(path);
      } catch {
        return false;
      }
      if (path.includes('..') || decoded.includes('..')) return false;
      if (selectedTutorUserId && !decoded.startsWith(`${selectedTutorUserId}/`)) return false;
      return true;
    };

    let storagePath: string | null = null;
    if (selectedRawIdDocUrl.startsWith('id-documents:')) {
      storagePath = selectedRawIdDocUrl.slice('id-documents:'.length);
    } else if (/^https:\/\//i.test(selectedRawIdDocUrl)) {
      try {
        const parsed = new URL(selectedRawIdDocUrl);
        const marker = '/id-documents/';
        if (parsed.protocol === 'https:' && parsed.pathname.includes('/storage/v1/object/') && parsed.pathname.includes(marker)) {
          storagePath = parsed.pathname.slice(parsed.pathname.indexOf(marker) + marker.length);
        } else if (parsed.protocol === 'https:') {
          setSignedIdDocUrl(selectedRawIdDocUrl);
          setLoadingIdDoc(false);
          return;
        }
      } catch {
        setSignedIdDocUrl('');
        setLoadingIdDoc(false);
        return;
      }
    }

    if (storagePath !== null) {
      if (!isValidIdDocPath(storagePath)) {
        setSignedIdDocUrl('');
        setLoadingIdDoc(false);
        return;
      }
      setSignedIdDocUrl('');
      setLoadingIdDoc(true);
      supabase.storage
        .from('id-documents')
        .createSignedUrl(storagePath, 300)
        .then(({ data, error }) => {
          if (cancelled) return;
          if (!error && data?.signedUrl) {
            setSignedIdDocUrl(data.signedUrl);
          } else {
            console.warn('Failed to create signed URL for ID document:', error?.message);
            setSignedIdDocUrl('');
          }
        })
        .catch(() => {
          if (!cancelled) setSignedIdDocUrl('');
        })
        .finally(() => {
          if (!cancelled) setLoadingIdDoc(false);
        });
      return () => {
        cancelled = true;
      };
    }

    setSignedIdDocUrl('');
    setLoadingIdDoc(false);
    return undefined;
  }, [selectedRawIdDocUrl, selectedTutorUserId]);

  useBackHandler(() => {
    if (showLogoutConfirm) {
      setShowLogoutConfirm(false);
      return true;
    }
    if (showSettingsSheet) {
      setShowSettingsSheet(false);
      return true;
    }
    if (selectedWallet) {
      setSelectedWallet(null);
      return true;
    }
    if (selectedTutor) {
      setSelectedTutor(null);
      return true;
    }
    if (activeTab !== 'overview') {
      setActiveTab('overview');
      return true;
    }
    return false;
  }, showLogoutConfirm || showSettingsSheet || Boolean(selectedWallet) || Boolean(selectedTutor) || activeTab !== 'overview');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    const withTimeout = <T,>(p: PromiseLike<T>, ms = 8000): Promise<T> =>
      Promise.race([
        Promise.resolve(p),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Request timed out while loading admin data. Please click Refresh.')), ms)
        )
      ]);
    try {
      const [
        { data: tutorsData, error: tutorsErr },
        { data: sessionsData, error: sessionsErr },
        { data: txData, error: txErr },
        { count: tutorsTotalCount },
        { count: verifiedTutorsTotalCount },
        { count: pendingTutorsTotalCount },
        { count: sessionsTotalCount }
      ] = await withTimeout(
        Promise.all([
          supabase.from('tutors').select('*').order('created_at', { ascending: false }).limit(200),
          supabase.from('sessions').select('*').order('date', { ascending: false }).limit(200),
          supabase.from('credit_transactions').select('*').eq('type', 'purchase').order('created_at', { ascending: false }).limit(200),
          supabase.from('tutors').select('id', { count: 'exact', head: true }),
          supabase.from('tutors').select('id', { count: 'exact', head: true }).eq('is_verified', true),
          supabase.from('tutors').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
          supabase.from('sessions').select('id', { count: 'exact', head: true })
        ]),
        8000
      );

      setExactCounts({
        tutors: typeof tutorsTotalCount === 'number' ? tutorsTotalCount : null,
        verifiedTutors: typeof verifiedTutorsTotalCount === 'number' ? verifiedTutorsTotalCount : null,
        pendingTutors: typeof pendingTutorsTotalCount === 'number' ? pendingTutorsTotalCount : null,
        sessions: typeof sessionsTotalCount === 'number' ? sessionsTotalCount : null
      });

      if (tutorsErr) {
        console.error('Error fetching tutors:', tutorsErr);
        setFetchError(tutorsErr.message);
      } else if (tutorsData) {
        setTutors(tutorsData);
        setSelectedTutor((prev: any) => (prev ? tutorsData.find(item => item.id === prev.id) || prev : null));
      }

      if (sessionsErr) {
        console.warn('Notice fetching sessions:', sessionsErr.message);
      } else if (sessionsData) {
        setSessions(sessionsData);
      }

      if (txErr) {
        console.warn('Notice fetching transactions:', txErr.message);
      } else if (txData) {
        setTransactions(txData);
      }
    } catch (err: any) {
      console.error('Error fetching admin data:', err);
      setFetchError(err?.message || 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchWallets = useCallback(async (searchTerm: string) => {
    setLoadingWallets(true);
    setWalletError(null);
    try {
      const { data, error } = await adminListUserWallets(searchTerm);
      if (error) {
        setWalletError(error.message);
      } else {
        setWallets(Array.isArray(data) ? data : []);
      }
    } catch (err: any) {
      setWalletError(err?.message || 'Failed to load user wallets');
    } finally {
      setLoadingWallets(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'credits') return;
    const timer = setTimeout(() => {
      fetchWallets(walletSearch);
    }, 220);
    return () => clearTimeout(timer);
  }, [activeTab, walletSearch, fetchWallets]);

  const handleAdjustCredits = async () => {
    if (!selectedWallet) return;
    const parsedAmount = Number.parseInt(creditDelta, 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount === 0 || Math.abs(parsedAmount) > 1000) {
      setWalletError(t(
        'Enter a non-zero integer between -1000 and 1000.',
        'أدخل عدداً صحيحاً غير صفري بين -1000 و 1000.',
        'Entrez un entier non nul entre -1000 et 1000.'
      ));
      return;
    }
    setAdjustingCredits(true);
    setWalletError(null);
    setWalletSuccess(null);
    try {
      const { data, error } = await adminAdjustUserCredits(
        selectedWallet.user_id,
        parsedAmount,
        creditReason
      );
      if (error) throw new Error(error.message);
      const nextBalance = data?.balance ?? Math.max(0, selectedWallet.balance + parsedAmount);
      const prevBalance = data?.previous_balance ?? selectedWallet.balance;
      setWallets(prev =>
        prev.map(w =>
          w.user_id === selectedWallet.user_id
            ? { ...w, balance: nextBalance, updated_at: new Date().toISOString() }
            : w
        )
      );
      const displayName = selectedWallet.full_name || selectedWallet.email || selectedWallet.user_id;
      setWalletSuccess(
        t(
          `Updated ${displayName}: ${prevBalance} → ${nextBalance} credits`,
          `تم تحديث رصيد ${displayName}: ${prevBalance} ← ${nextBalance} رصيد`,
          `${displayName} mis à jour : ${prevBalance} → ${nextBalance} crédits`
        )
      );
      setSelectedWallet(null);
      setCreditDelta('5');
      setCreditReason('');
    } catch (err: any) {
      setWalletError(err?.message || 'Failed to adjust credits');
    } finally {
      setAdjustingCredits(false);
    }
  };

  const realtimeRefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fetchData();

    const scheduleRealtimeRefetch = () => {
      if (realtimeRefetchTimerRef.current) {
        clearTimeout(realtimeRefetchTimerRef.current);
      }
      realtimeRefetchTimerRef.current = setTimeout(() => {
        realtimeRefetchTimerRef.current = null;
        void fetchData();
      }, 250);
    };

    const channel = supabase
      .channel('admin-dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tutors' }, scheduleRealtimeRefetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, scheduleRealtimeRefetch)
      .subscribe();

    const onFocus = () => fetchData();
    window.addEventListener('focus', onFocus);

    return () => {
      if (realtimeRefetchTimerRef.current) {
        clearTimeout(realtimeRefetchTimerRef.current);
        realtimeRefetchTimerRef.current = null;
      }
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, [fetchData]);

  const handlePerformLogout = async () => {
    try {
      localStorage.removeItem('tm_user_session');
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith('tm_messages_')) {
          localStorage.removeItem(key);
        }
      }
      sessionStorage.clear();
      await supabase.auth.signOut().catch(() => {});
    } catch (e) {
      console.error('Logout error:', e);
    } finally {
      onLogout();
    }
  };

  const toggleVerification = async (tutorId: string, currentStatus: boolean) => {
    setUpdatingTutorId(tutorId);
    setActionError(null);
    try {
      const { data: updated, error } = await supabase
        .from('tutors')
        .update({ is_verified: !currentStatus })
        .eq('id', tutorId)
        .select('id, is_verified')
        .maybeSingle();

      if (error) throw error;
      if (!updated) {
        throw new Error('Permission denied or tutor row not found. Please sign out and sign in again as Admin.');
      }

      setTutors((prev: any[]) =>
        prev.map(item => (item.id === tutorId ? { ...item, is_verified: !currentStatus } : item))
      );
      if (selectedTutor && selectedTutor.id === tutorId) {
        setSelectedTutor((prev: any) => (prev ? { ...prev, is_verified: !currentStatus } : null));
      }
      await fetchData();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update tutor verification.');
    } finally {
      setUpdatingTutorId(null);
    }
  };

  const updateTutorStatus = async (tutorId: string, newStatus: string) => {
    const normalizedStatus = newStatus.toLowerCase();
    setUpdatingTutorId(tutorId);
    setActionError(null);
    try {
      const updatePayload: any = { status: normalizedStatus };
      if (normalizedStatus === 'approved') {
        updatePayload.is_verified = true;
      } else if (normalizedStatus === 'rejected' || normalizedStatus === 'suspended' || normalizedStatus === 'banned') {
        updatePayload.is_verified = false;
      }
      const { data: tutorData, error } = await supabase
        .from('tutors')
        .update(updatePayload)
        .eq('id', tutorId)
        .select('id, user_id, name, status, is_verified')
        .maybeSingle();

      if (error) throw error;
      if (!tutorData) {
        throw new Error('Update blocked by database permissions (RLS). Please verify you are signed in with a valid Admin session.');
      }

      if (tutorData?.user_id) {
        try {
          await supabase.from('notifications').insert({
            user_id: tutorData.user_id,
            title: normalizedStatus === 'approved' ? 'Application Approved!' : 'Application Status Update',
            title_ar: normalizedStatus === 'approved' ? 'تمت الموافقة على طلبك!' : 'تحديث حالة الطلب',
            body:
              normalizedStatus === 'approved'
                ? 'Congratulations! Your tutor application has been approved. You are now live on Teach Me.'
                : 'Your tutor application status has been updated by administration.',
            body_ar:
              normalizedStatus === 'approved'
                ? 'مبارك! تمت الموافقة على طلب انضمامك كمعلم. حسابك الآن ظاهر للطلاب.'
                : 'تم تحديث حالة طلب انضمامك من قبل الإدارة.',
            kind: 'booking'
          });
        } catch (_) {}
      }

      setTutors((prev: any[]) =>
        prev.map(item => (item.id === tutorId ? { ...item, ...updatePayload } : item))
      );
      if (selectedTutor && selectedTutor.id === tutorId) {
        setSelectedTutor((prev: any) => (prev ? { ...prev, ...updatePayload } : null));
      }
      await fetchData();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update tutor status.');
    } finally {
      setUpdatingTutorId(null);
    }
  };

  const toggleIdentityVerification = async (tutorId: string, currentStatus: boolean) => {
    setUpdatingTutorId(tutorId);
    setActionError(null);
    try {
      const { data: updated, error } = await supabase
        .from('tutors')
        .update({ identity_verified: !currentStatus })
        .eq('id', tutorId)
        .select('id, identity_verified')
        .maybeSingle();

      if (error) throw error;
      if (!updated) {
        throw new Error('Permission denied or tutor row not found.');
      }

      setTutors((prev: any[]) =>
        prev.map(item => (item.id === tutorId ? { ...item, identity_verified: !currentStatus } : item))
      );
      if (selectedTutor && selectedTutor.id === tutorId) {
        setSelectedTutor((prev: any) => (prev ? { ...prev, identity_verified: !currentStatus } : null));
      }
      await fetchData();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update identity verification.');
    } finally {
      setUpdatingTutorId(null);
    }
  };

  const totalTutors = exactCounts.tutors ?? tutors.length;
  const verifiedTutors = exactCounts.verifiedTutors ?? tutors.filter(item => item.is_verified).length;
  const pendingTutors = exactCounts.pendingTutors ?? tutors.filter(item => (item.status || 'pending').toLowerCase() === 'pending').length;
  const totalSessions = exactCounts.sessions ?? sessions.length;
  const liveSessionsCount = sessions.filter(s => s.status === 'live').length;

  const totalEarnings = transactions
    .filter(item => item.type === 'purchase')
    .reduce((sum, item) => {
      if (item.amount === 60) return sum + 3000;
      if (item.amount === 120) return sum + 5500;
      if (item.amount === 220) return sum + 9500;
      return sum + item.amount * 50;
    }, 0);

  const filteredTutors = tutors.filter(item => {
    const q = tutorSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (item.name || '').toLowerCase().includes(q) ||
      (item.email || '').toLowerCase().includes(q) ||
      (item.category || '').toLowerCase().includes(q) ||
      (Array.isArray(item.subjects) && item.subjects.some((s: string) => s.toLowerCase().includes(q)));
    const normalizedStatus = (item.status || 'pending').toLowerCase();
    const matchesStatus = tutorStatusFilter === 'all' || normalizedStatus === tutorStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredSessions = sessions.filter(s => {
    if (sessionFilter === 'all') return true;
    return s.status === sessionFilter;
  });

  const formatTutorStatus = (status?: string | null) => {
    const st = (status || 'pending').toLowerCase();
    switch (st) {
      case 'approved':
        return t('Approved', 'مقبول', 'Approuvé');
      case 'pending':
        return t('Pending', 'قيد المراجعة', 'En attente');
      case 'rejected':
        return t('Rejected', 'مرفوض', 'Refusé');
      case 'info_requested':
        return t('Info Needed', 'معلومات مطلوبة', 'Infos requises');
      case 'suspended':
        return t('Suspended', 'موقوف', 'Suspendu');
      case 'banned':
        return t('Banned', 'محظور', 'Banni');
      default:
        return st;
    }
  };

  const getTutorStatusPillClass = (status?: string | null) => {
    const st = (status || 'pending').toLowerCase();
    if (st === 'approved') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    if (st === 'pending' || st === 'info_requested') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
    return 'bg-rose-500/15 text-rose-600 dark:text-rose-400';
  };

  const formatSessionStatus = (status?: string | null) => {
    const st = (status || '').toLowerCase();
    switch (st) {
      case 'live':
        return t('Live', 'مباشر', 'En direct');
      case 'confirmed':
        return t('Confirmed', 'مؤكدة', 'Confirmée');
      case 'completed':
        return t('Completed', 'مكتملة', 'Terminée');
      case 'cancelled':
        return t('Cancelled', 'ملغاة', 'Annulée');
      case 'missed':
        return t('Missed', 'فائتة', 'Manquée');
      default:
        return st || '—';
    }
  };

  const getSessionStatusPillClass = (status?: string | null) => {
    const st = (status || '').toLowerCase();
    if (st === 'live') return 'bg-rose-500/15 text-rose-600 dark:text-rose-400';
    if (st === 'confirmed') return 'tm-surface-subtle tm-brand-text';
    if (st === 'completed') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    return 'bg-rose-500/15 text-rose-600 dark:text-rose-400';
  };

  const tutorFilterOptions = [
    { id: 'all', label: t('All', 'الكل', 'Tous') },
    { id: 'pending', label: t('Pending', 'قيد الانتظار', 'En attente') },
    { id: 'approved', label: t('Approved', 'مقبول', 'Approuvés') },
    { id: 'rejected', label: t('Rejected', 'مرفوض', 'Refusés') },
    { id: 'suspended', label: t('Suspended', 'موقوف', 'Suspendus') },
    { id: 'banned', label: t('Banned', 'محظور', 'Bannis') },
  ];

  const sessionFilterOptions = [
    { id: 'all', label: t('All', 'الكل', 'Tous') },
    { id: 'live', label: t('Live', 'مباشر', 'En direct') },
    { id: 'confirmed', label: t('Confirmed', 'مؤكدة', 'Confirmées') },
    { id: 'completed', label: t('Completed', 'مكتملة', 'Terminées') },
    { id: 'cancelled', label: t('Cancelled', 'ملغاة', 'Annulées') },
  ];

  const navTabs: Array<{ id: AdminTab; Icon: any; label: string; badge?: number }> = [
    { id: 'overview', Icon: SquaresFour, label: t('Overview', 'الرئيسية', 'Aperçu') },
    { id: 'tutors', Icon: UsersThree, label: t('Tutors', 'المعلمون', 'Profs'), badge: pendingTutors > 0 ? pendingTutors : undefined },
    { id: 'sessions', Icon: CalendarBlank, label: t('Sessions', 'الحصص', 'Cours') },
    { id: 'credits', Icon: Coins, label: t('Credits', 'الرصيد', 'Crédits') },
    { id: 'finance', Icon: Wallet, label: t('Sales', 'المبيعات', 'Ventes') },
  ];

  const activeTabIdx = Math.max(0, navTabs.findIndex(item => item.id === activeTab));
  const langIdx = (['ar', 'en', 'fr'] as const).indexOf(language);

  return (
    <div className="min-h-[100dvh] w-full tm-app-shell tm-canvas flex flex-col overflow-x-hidden select-none">
      {/* Clean Sticky Glass Header — Maximum Negative Space (Official Logo + Refresh + Settings only) */}
      <header className="tm-glass-bar backdrop-blur-md border-b px-5 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3.5 sticky top-0 z-20 lg:px-8 xl:px-10 lg:pt-4 lg:pb-2 lg:bg-transparent lg:backdrop-blur-none lg:border-b-0">
        <div className="flex items-center justify-between gap-4 lg:justify-end">
          <div className="flex items-center gap-2.5 select-none shrink-0 lg:hidden">
            <img
              src={themeMode === 'dark' ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
              alt="Teach Me"
              className="h-7 w-auto block"
            />
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              aria-label={t('Refresh Data', 'تحديث البيانات', 'Actualiser')}
              className="w-10 h-10 rounded-full tm-surface-subtle active:scale-95 transition-transform duration-150 flex items-center justify-center disabled:opacity-60 lg:cursor-pointer lg:hover:border lg:hover:border-[var(--tm-border)] lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-[#2563EB]"
            >
              <ArrowsClockwise size={20} weight="regular" className={`tm-ink ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsSheet(true)}
              aria-label={t('Admin Settings', 'إعدادات المشرف', 'Paramètres')}
              className="w-10 h-10 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 transition-transform duration-150 flex items-center justify-center text-white ring-2 ring-[var(--tm-border)] lg:cursor-pointer lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-[#2563EB]"
            >
              <GearSix size={20} weight="regular" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main key={activeTab} className="flex-1 overflow-y-auto pb-28 lg:pb-10">
        {(fetchError || actionError) && (
          <div className="px-5 pt-5 lg:px-8 xl:px-10 lg:pt-4">
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-start gap-2.5 text-start animate-slide-down">
              <WarningCircle size={18} weight="fill" className="shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-bold">{t('Notice', 'تنبيه', 'Remarque')}</p>
                <p className="mt-0.5 break-words leading-relaxed">{fetchError || actionError}</p>
              </div>
              {actionError && (
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="p-1 rounded-full hover:bg-rose-500/10 shrink-0 tm-pressable"
                  aria-label={t('Dismiss', 'إغلاق', 'Fermer')}
                >
                  <X size={14} weight="bold" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="px-5 pt-6 pb-8 space-y-7 lg:px-8 xl:px-10 lg:pt-2 lg:pb-10 lg:space-y-6">
            {/* Greeting + Admin Identity */}
            <section className="text-start">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="text-[24px] font-extrabold leading-[1.3] tm-ink truncate">
                    {t('Admin Console', 'لوحة تحكم المشرف', 'Console Admin')}
                  </h1>
                  <p dir="ltr" className="text-xs tm-ink-muted font-medium mt-1 truncate">
                    {user.email}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-full tm-surface-subtle tm-brand-text border tm-border shrink-0">
                  <ShieldCheck size={14} weight="regular" />
                  <span>{t('Verified', 'موثّق', 'Vérifié')}</span>
                </span>
              </div>

              {/* Pending Applications Callout (only shown when action is needed) */}
              {pendingTutors > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTutorStatusFilter('pending');
                    setActiveTab('tutors');
                  }}
                  className="mt-5 w-full tm-surface rounded-[20px] border border-amber-500/30 p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform text-start lg:cursor-pointer lg:hover:border-amber-500/60 lg:hover:shadow-[var(--tm-shadow-sm)] lg:transition-[transform,border-color,box-shadow] lg:duration-150"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold tm-ink truncate">
                        {t(
                          `${pendingTutors} tutor application${pendingTutors > 1 ? 's' : ''} awaiting review`,
                          `${pendingTutors} طلبات معلمين بانتظار المراجعة`,
                          `${pendingTutors} demande(s) en attente`
                        )}
                      </p>
                      <p className="text-xs tm-ink-muted mt-0.5 truncate">
                        {t('Tap to review and verify profiles', 'اضغط للمراجعة وتوثيق الحسابات', 'Appuyez pour examiner')}
                      </p>
                    </div>
                  </div>
                  <CaretRight size={18} weight="regular" className={`tm-ink-muted shrink-0 ${isRtl ? 'rotate-180' : ''}`} />
                </button>
              )}
            </section>

            {/* 2x2 (Phone) / 4-col (Tablet & Desktop) KPI Grid — Option B Cards + Borderless Phosphor Regular Icons */}
            <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-4 gap-3.5 lg:gap-5">
              <button
                type="button"
                onClick={() => setActiveTab('tutors')}
                className="tm-surface rounded-[22px] border tm-border p-5 text-start active:scale-[0.98] transition-transform min-w-0 lg:cursor-pointer lg:hover:border-[#2563EB]/35 lg:hover:shadow-[var(--tm-shadow-md)] lg:transition-[transform,border-color,box-shadow] lg:duration-150"
              >
                <UsersThree size={24} weight="regular" className="tm-brand-text mb-3" />
                <p className="text-[24px] font-extrabold tm-ink leading-none tabular-nums">{totalTutors}</p>
                <p className="text-xs tm-ink-muted font-semibold mt-1.5 truncate">
                  {t('Total Tutors', 'إجمالي المعلمين', 'Total Profs')}
                </p>
                <p className="text-[11px] tm-brand-text font-bold mt-2.5 inline-flex items-center gap-1 tabular-nums">
                  <UserCheck size={14} weight="regular" />
                  <span>{verifiedTutors} {t('verified', 'موثّق', 'vérifiés')}</span>
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('sessions')}
                className="tm-surface rounded-[22px] border tm-border p-5 text-start active:scale-[0.98] transition-transform min-w-0 lg:cursor-pointer lg:hover:border-[#2563EB]/35 lg:hover:shadow-[var(--tm-shadow-md)] lg:transition-[transform,border-color,box-shadow] lg:duration-150"
              >
                <CalendarBlank size={24} weight="regular" className="tm-brand-text mb-3" />
                <p className="text-[24px] font-extrabold tm-ink leading-none tabular-nums">{totalSessions}</p>
                <p className="text-xs tm-ink-muted font-semibold mt-1.5 truncate">
                  {t('Total Sessions', 'إجمالي الحصص', 'Total Cours')}
                </p>
                <p className="text-[11px] tm-brand-text font-bold mt-2.5 inline-flex items-center gap-1 tabular-nums">
                  <CheckCircle size={14} weight="regular" />
                  <span>
                    {liveSessionsCount > 0
                      ? t(`${liveSessionsCount} live now`, `${liveSessionsCount} مباشر الآن`, `${liveSessionsCount} en direct`)
                      : t('Live & Done', 'مباشر ومكتمل', 'Actifs & finis')}
                  </span>
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('finance')}
                className="tm-surface rounded-[22px] border tm-border p-5 text-start active:scale-[0.98] transition-transform min-w-0 lg:cursor-pointer lg:hover:border-[#2563EB]/35 lg:hover:shadow-[var(--tm-shadow-md)] lg:transition-[transform,border-color,box-shadow] lg:duration-150"
              >
                <TrendUp size={24} weight="regular" className="text-emerald-600 dark:text-emerald-400 mb-3" />
                <p className="text-[20px] font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight tabular-nums truncate">
                  {totalEarnings.toLocaleString()} <span className="text-xs font-bold">{CURRENCY_CODE}</span>
                </p>
                <p className="text-xs tm-ink-muted font-semibold mt-1.5 truncate">
                  {t('Platform Sales', 'مبيعات الأرصدة', 'Ventes')}
                </p>
                <p className="text-[11px] tm-ink-muted font-medium mt-2.5 truncate">
                  {t('Online Payment', 'الدفع الإلكتروني', 'Paiement en ligne')}
                </p>
              </button>

              <div className="tm-surface rounded-[22px] border tm-border p-5 text-start min-w-0">
                <ShieldCheck size={24} weight="regular" className="text-emerald-600 dark:text-emerald-400 mb-3" />
                <p className="text-[22px] font-extrabold text-emerald-600 dark:text-emerald-400 leading-none tabular-nums">100%</p>
                <p className="text-xs tm-ink-muted font-semibold mt-1.5 truncate">
                  {t('System Health', 'حالة النظام', 'Santé système')}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-2.5 truncate">
                  {t('Database Active', 'قاعدة البيانات نشطة', 'Base active')}
                </p>
              </div>
            </section>

            {/* Recent Tutor Applications */}
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[17px] font-extrabold tm-ink inline-flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                  <span>{t('Recent Tutor Applications', 'أحدث طلبات المعلمين', 'Demandes récentes')}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('tutors')}
                  className="text-xs tm-brand-text font-bold inline-flex items-center gap-0.5 py-1 active:opacity-75 shrink-0 lg:cursor-pointer lg:hover:opacity-80"
                >
                  <span>{t('View All', 'عرض الكل', 'Tout voir')}</span>
                  <CaretRight size={15} weight="bold" className={isRtl ? 'rotate-180' : ''} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4 gap-3 lg:gap-5">
                {tutors.slice(0, 4).map(tutor => (
                  <button
                    key={tutor.id}
                    type="button"
                    onClick={() => setSelectedTutor(tutor)}
                    className="w-full tm-surface rounded-[20px] border tm-border p-4 flex items-center justify-between gap-3 active:scale-[0.99] transition-transform text-start lg:cursor-pointer lg:hover:border-[#2563EB]/35 lg:hover:shadow-[var(--tm-shadow-sm)] lg:transition-[transform,border-color,box-shadow] lg:duration-150"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <img
                        src={
                          tutor.avatar_url ||
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(tutor.name || 'Tutor')}&background=2563EB&color=fff`
                        }
                        alt={tutor.name}
                        className="w-12 h-12 rounded-2xl object-cover border tm-border shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold tm-ink text-sm truncate">{tutor.name}</p>
                        <p className="text-xs tm-ink-muted truncate mt-0.5">
                          {Array.isArray(tutor.subjects) && tutor.subjects.length > 0
                            ? tutor.subjects.join(' · ')
                            : tutor.category || tutor.email || '—'}
                        </p>
                        <span className={`inline-block text-[10.5px] font-bold px-2.5 py-0.5 rounded-full mt-1.5 ${getTutorStatusPillClass(tutor.status)}`}>
                          {formatTutorStatus(tutor.status)}
                        </span>
                      </div>
                    </div>
                    <CaretRight size={18} weight="regular" className={`tm-ink-muted shrink-0 ${isRtl ? 'rotate-180' : ''}`} />
                  </button>
                ))}

                {tutors.length === 0 && !loading && (
                  <div className="tm-surface rounded-[22px] border tm-border px-6 py-10 text-center flex flex-col items-center lg:col-span-2 xl:col-span-4">
                    <UsersThree size={32} weight="regular" className="tm-brand-text mb-2.5" />
                    <p className="text-sm font-bold tm-ink">{t('No tutor applications yet', 'لا توجد طلبات معلمين بعد', 'Aucune demande')}</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: TUTORS MANAGEMENT */}
        {activeTab === 'tutors' && (
          <div className="px-5 pt-6 pb-8 space-y-6 lg:px-8 xl:px-10 lg:pt-2 lg:pb-10 lg:space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-[22px] font-extrabold tm-ink leading-tight inline-flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                <span>{t('Tutors Management', 'إدارة المعلمين', 'Gestion des profs')}</span>
              </h1>
              <span className="text-xs tm-brand-text font-bold tm-surface-subtle border tm-border px-3 py-1 rounded-full tabular-nums shrink-0">
                {pendingTutors} {t('pending', 'قيد الانتظار', 'en attente')}
              </span>
            </div>

            <div className="space-y-6 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-4">
              {/* Search Input (16px to prevent mobile zoom) */}
              <div className="relative lg:w-full lg:max-w-sm lg:shrink-0">
                <MagnifyingGlass
                  size={18}
                  weight="regular"
                  className="absolute start-4 top-1/2 -translate-y-1/2 tm-ink-muted pointer-events-none"
                />
                <input
                  type="text"
                  placeholder={t('Search by name, email or subject...', 'بحث بالاسم، البريد أو المادة...', 'Rechercher un professeur...')}
                  value={tutorSearch}
                  onChange={e => setTutorSearch(e.target.value)}
                  className="w-full h-12 ps-11 pe-4 rounded-2xl tm-surface border tm-border text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/10 focus:outline-none transition-[transform,background-color,border-color,color] duration-150"
                />
              </div>

              {/* Clean Single-Row Status Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar lg:pb-0 lg:flex-wrap lg:overflow-visible">
                {tutorFilterOptions.map(opt => {
                  const active = tutorStatusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTutorStatusFilter(opt.id)}
                      className={`h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap transition-[transform,background-color,border-color,color] duration-150 shrink-0 active:scale-95 lg:cursor-pointer ${
                        active
                          ? 'bg-[#2563EB] text-white shadow-[0_6px_14px_rgba(37,99,235,0.25)]'
                          : 'tm-surface border tm-border tm-ink-muted hover:tm-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mobile & Portrait Tablet Tutor Cards (< 1024px) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 lg:hidden">
              {filteredTutors.map(tutor => (
                <div
                  key={tutor.id}
                  onClick={() => setSelectedTutor(tutor)}
                  className="tm-surface rounded-[22px] border tm-border p-4.5 space-y-3.5 cursor-pointer active:scale-[0.99] transition-transform text-start"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="relative shrink-0">
                      <img
                        src={
                          tutor.avatar_url ||
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(tutor.name || 'Tutor')}&background=2563EB&color=fff`
                        }
                        alt={tutor.name}
                        className="w-12 h-12 rounded-2xl object-cover border tm-border"
                      />
                      <span
                        className={`absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full ring-2 ring-[var(--tm-surface)] ${
                          tutor.is_online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold tm-ink text-[15px] truncate">{tutor.name}</p>
                        <span className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${getTutorStatusPillClass(tutor.status)}`}>
                          {formatTutorStatus(tutor.status)}
                        </span>
                      </div>
                      {tutor.email && (
                        <p dir="ltr" className="text-xs tm-ink-muted truncate mt-0.5 text-start">
                          {tutor.email}
                        </p>
                      )}
                      <p className="text-xs tm-ink-muted truncate mt-1">
                        {Array.isArray(tutor.subjects) && tutor.subjects.length > 0 ? tutor.subjects.join(' · ') : tutor.category || '—'}
                      </p>
                      <p className="text-xs tm-brand-text font-bold mt-1.5 tabular-nums">
                        {tutor.hourly_rate} {CURRENCY_CODE}/{t('hr', 'ساعة', 'h')} · {tutor.experience_years || 3} {t('yrs exp', 'سنوات خبرة', 'ans')}
                      </p>
                    </div>
                  </div>

                  {/* Quick Actions Row */}
                  <div className="flex items-center gap-2 pt-3 border-t tm-border">
                    {(tutor.status || 'pending').toLowerCase() !== 'approved' && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          updateTutorStatus(tutor.id, 'approved');
                        }}
                        disabled={updatingTutorId === tutor.id}
                        className="flex-1 h-10 px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50"
                      >
                        <Check size={15} weight="bold" />
                        <span>{t('Approve', 'موافقة', 'Approuver')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        toggleVerification(tutor.id, tutor.is_verified);
                      }}
                      disabled={updatingTutorId === tutor.id}
                      className={`flex-1 h-10 px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50 ${
                        tutor.is_verified
                          ? 'tm-surface-subtle tm-brand-text border tm-border'
                          : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                      }`}
                    >
                      <UserCheck size={15} weight="regular" />
                      <span>{tutor.is_verified ? t('Verified', 'موثّق', 'Vérifié') : t('Verify', 'توثيق', 'Vérifier')}</span>
                    </button>
                  </div>
                </div>
              ))}

              {filteredTutors.length === 0 && (
                <div className="tm-surface rounded-[22px] border tm-border px-6 py-12 text-center flex flex-col items-center">
                  <UsersThree size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">{t('No tutors found', 'لم يتم العثور على معلمين', 'Aucun professeur trouvé')}</p>
                  <p className="text-xs tm-ink-muted mt-1">{t('Try another search or filter.', 'جرّب كلمة بحث أو تصفية أخرى.', 'Essayez un autre filtre.')}</p>
                </div>
              )}
            </div>

            {/* Desktop Dense Moderation Table (>= 1024px) */}
            <div className="hidden lg:block tm-surface rounded-[22px] border tm-border overflow-hidden">
              {filteredTutors.length > 0 ? (
                <div className="lg:overflow-x-auto">
                  <table className="w-full min-w-[860px] text-start border-collapse">
                    <thead>
                      <tr className="tm-surface-subtle border-b tm-border text-[11px] font-bold tm-ink-muted">
                        <th className="py-3.5 px-5 text-start min-w-[240px]">{t('Tutor', 'المعلم', 'Professeur')}</th>
                        <th className="py-3.5 px-4 text-start min-w-[180px]">{t('Subjects', 'المواد', 'Matières')}</th>
                        <th className="py-3.5 px-4 text-start min-w-[140px]">{t('Rate', 'التسعيرة', 'Tarif')}</th>
                        <th className="py-3.5 px-4 text-start min-w-[120px]">{t('Status', 'الحالة', 'Statut')}</th>
                        <th className="py-3.5 px-5 text-end min-w-[210px]">{t('Actions', 'الإجراءات', 'Actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTutors.map(tutor => (
                        <tr
                          key={tutor.id}
                          onClick={() => setSelectedTutor(tutor)}
                          className="border-t tm-border cursor-pointer hover:bg-[var(--tm-surface-subtle)]/55 transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative shrink-0">
                                <img
                                  src={
                                    tutor.avatar_url ||
                                    `https://ui-avatars.com/api/?name=${encodeURIComponent(tutor.name || 'Tutor')}&background=2563EB&color=fff`
                                  }
                                  alt={tutor.name}
                                  className="w-10 h-10 rounded-xl object-cover border tm-border"
                                />
                                <span
                                  className={`absolute -bottom-0.5 -end-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--tm-surface)] ${
                                    tutor.is_online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                                  }`}
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="font-bold tm-ink text-sm truncate">{tutor.name}</p>
                                {tutor.email && (
                                  <p dir="ltr" className="text-xs tm-ink-muted truncate text-start">
                                    {tutor.email}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs tm-ink-muted max-w-[240px]">
                            <p className="truncate">
                              {Array.isArray(tutor.subjects) && tutor.subjects.length > 0 ? tutor.subjects.join(' · ') : tutor.category || '—'}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 text-xs tabular-nums whitespace-nowrap">
                            <p className="tm-brand-text font-bold">
                              {tutor.hourly_rate} {CURRENCY_CODE}/{t('hr', 'ساعة', 'h')}
                            </p>
                            <p className="tm-ink-muted text-[11px] mt-0.5">
                              {tutor.experience_years || 3} {t('yrs exp', 'سنوات خبرة', 'ans')}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`inline-block text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${getTutorStatusPillClass(tutor.status)}`}>
                              {formatTutorStatus(tutor.status)}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              {(tutor.status || 'pending').toLowerCase() !== 'approved' && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    updateTutorStatus(tutor.id, 'approved');
                                  }}
                                  disabled={updatingTutorId === tutor.id}
                                  className="h-9 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50 cursor-pointer"
                                >
                                  <Check size={14} weight="bold" />
                                  <span>{t('Approve', 'موافقة', 'Approuver')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  toggleVerification(tutor.id, tutor.is_verified);
                                }}
                                disabled={updatingTutorId === tutor.id}
                                className={`h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50 cursor-pointer ${
                                  tutor.is_verified
                                    ? 'tm-surface-subtle tm-brand-text border tm-border'
                                    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                                }`}
                              >
                                <UserCheck size={14} weight="regular" />
                                <span>{tutor.is_verified ? t('Verified', 'موثّق', 'Vérifié') : t('Verify', 'توثيق', 'Vérifier')}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-6 py-12 text-center flex flex-col items-center">
                  <UsersThree size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">{t('No tutors found', 'لم يتم العثور على معلمين', 'Aucun professeur trouvé')}</p>
                  <p className="text-xs tm-ink-muted mt-1">{t('Try another search or filter.', 'جرّب كلمة بحث أو تصفية أخرى.', 'Essayez un autre filtre.')}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SESSIONS AUDIT */}
        {activeTab === 'sessions' && (
          <div className="px-5 pt-6 pb-8 space-y-6 lg:px-8 xl:px-10 lg:pt-2 lg:pb-10 lg:space-y-5">
            <div className="space-y-6 lg:space-y-0 lg:flex lg:items-center lg:justify-between lg:gap-4">
              <div className="flex items-center justify-between gap-3 lg:justify-start">
                <h1 className="text-[22px] font-extrabold tm-ink leading-tight inline-flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                  <span>{t('Sessions Audit', 'تدقيق الحصص', 'Audit des cours')}</span>
                </h1>
                <span className="text-xs tm-brand-text font-bold tm-surface-subtle border tm-border px-3 py-1 rounded-full tabular-nums shrink-0">
                  {filteredSessions.length}
                </span>
              </div>

              {/* Clean Filter Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar lg:pb-0 lg:flex-wrap lg:overflow-visible">
              {sessionFilterOptions.map(opt => {
                const active = sessionFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSessionFilter(opt.id)}
                    className={`h-9 px-4 rounded-full text-xs font-bold whitespace-nowrap transition-[transform,background-color,border-color,color] duration-150 shrink-0 active:scale-95 lg:cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white shadow-[0_6px_14px_rgba(37,99,235,0.25)]'
                        : 'tm-surface border tm-border tm-ink-muted hover:tm-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
              </div>
            </div>

            {/* Mobile & Portrait Tablet Sessions Cards (< 1024px) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
              {filteredSessions.map(session => (
                <div
                  key={session.id}
                  className="tm-surface rounded-[20px] border tm-border p-4.5 flex items-center justify-between gap-3 text-start"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold tm-ink text-sm truncate">
                      {session.subject || t('Private Session', 'حصة خاصة', 'Cours particulier')}
                    </p>
                    <p className="text-xs tm-ink-muted mt-1 tabular-nums">
                      {session.date} · {session.start_time?.slice(0, 5)} – {session.end_time?.slice(0, 5)}
                    </p>
                    <p className="text-xs tm-brand-text font-bold mt-1.5 tabular-nums">
                      {t('Cost:', 'التكلفة:', 'Coût :')} {session.credit_cost || 1} {t('credits', 'رصيد', 'crédits')}
                    </p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full shrink-0 ${getSessionStatusPillClass(session.status)}`}>
                    {session.status === 'live' && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />}
                    <span>{formatSessionStatus(session.status)}</span>
                  </span>
                </div>
              ))}

              {filteredSessions.length === 0 && (
                <div className="tm-surface rounded-[22px] border tm-border px-6 py-12 text-center flex flex-col items-center">
                  <CalendarBlank size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">{t('No sessions found', 'لا توجد حصص مسجلة', 'Aucun cours trouvé')}</p>
                </div>
              )}
            </div>

            {/* Desktop Sessions Audit Table (>= 1024px) */}
            <div className="hidden lg:block tm-surface rounded-[22px] border tm-border overflow-hidden">
              {filteredSessions.length > 0 ? (
                <div className="lg:overflow-x-auto">
                  <table className="w-full min-w-[680px] text-start border-collapse">
                    <thead>
                      <tr className="tm-surface-subtle border-b tm-border text-[11px] font-bold tm-ink-muted">
                        <th className="py-3.5 px-5 text-start min-w-[220px]">{t('Subject', 'المادة', 'Matière')}</th>
                        <th className="py-3.5 px-4 text-start min-w-[200px]">{t('Date & Time', 'التاريخ والوقت', 'Date & heure')}</th>
                        <th className="py-3.5 px-4 text-start min-w-[130px]">{t('Cost', 'التكلفة', 'Coût')}</th>
                        <th className="py-3.5 px-5 text-end min-w-[130px]">{t('Status', 'الحالة', 'Statut')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSessions.map(session => (
                        <tr key={session.id} className="border-t tm-border hover:bg-[var(--tm-surface-subtle)]/40 transition-colors">
                          <td className="py-3.5 px-5 font-bold tm-ink text-sm">
                            {session.subject || t('Private Session', 'حصة خاصة', 'Cours particulier')}
                          </td>
                          <td className="py-3.5 px-4 text-xs tm-ink-muted tabular-nums whitespace-nowrap">
                            {session.date} · {session.start_time?.slice(0, 5)} – {session.end_time?.slice(0, 5)}
                          </td>
                          <td className="py-3.5 px-4 text-xs tm-brand-text font-bold tabular-nums whitespace-nowrap">
                            {session.credit_cost || 1} {t('credits', 'رصيد', 'crédits')}
                          </td>
                          <td className="py-3.5 px-5 text-end whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full ${
                                (session.status || '').toLowerCase() === 'live'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : getSessionStatusPillClass(session.status)
                              }`}
                            >
                              {(session.status || '').toLowerCase() === 'live' && (
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              )}
                              <span>{formatSessionStatus(session.status)}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-6 py-12 text-center flex flex-col items-center">
                  <CalendarBlank size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">{t('No sessions found', 'لا توجد حصص مسجلة', 'Aucun cours trouvé')}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: CREDITS TOP-UP */}
        {activeTab === 'credits' && (
          <div className="px-5 pt-6 pb-8 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-[22px] font-extrabold tm-ink leading-tight inline-flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
                <span>{t('Credits Management', 'إدارة الرصيد', 'Gestion des crédits')}</span>
              </h1>
              <button
                type="button"
                onClick={() => fetchWallets(walletSearch)}
                disabled={loadingWallets}
                className="h-9 px-3.5 rounded-full tm-surface border tm-border text-xs font-bold tm-ink inline-flex items-center gap-1.5 active:scale-95 transition-transform disabled:opacity-50 shrink-0"
              >
                <ArrowsClockwise size={15} weight="regular" className={loadingWallets ? 'animate-spin' : ''} />
                <span>{t('Refresh', 'تحديث', 'Actualiser')}</span>
              </button>
            </div>

            {walletSuccess && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2.5 text-start animate-slide-down">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle size={18} weight="fill" className="shrink-0" />
                  <span className="break-words">{walletSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setWalletSuccess(null)}
                  className="p-1 rounded-full hover:bg-emerald-500/10 shrink-0 tm-pressable"
                  aria-label={t('Dismiss', 'إغلاق', 'Fermer')}
                >
                  <X size={14} weight="bold" />
                </button>
              </div>
            )}

            {walletError && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-between gap-2.5 text-start animate-slide-down">
                <div className="flex items-center gap-2 min-w-0">
                  <WarningCircle size={18} weight="fill" className="shrink-0" />
                  <span className="break-words">{walletError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setWalletError(null)}
                  className="p-1 rounded-full hover:bg-rose-500/10 shrink-0 tm-pressable"
                  aria-label={t('Dismiss', 'إغلاق', 'Fermer')}
                >
                  <X size={14} weight="bold" />
                </button>
              </div>
            )}

            <div className="relative">
              <MagnifyingGlass
                size={18}
                weight="regular"
                className="absolute start-4 top-1/2 -translate-y-1/2 tm-ink-muted pointer-events-none"
              />
              <input
                type="text"
                placeholder={t('Search by user name or email...', 'بحث باسم المستخدم أو البريد الإلكتروني...', 'Rechercher par nom ou e-mail...')}
                value={walletSearch}
                onChange={e => setWalletSearch(e.target.value)}
                className="w-full h-12 ps-11 pe-4 rounded-2xl tm-surface border tm-border text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/10 focus:outline-none transition-[transform,background-color,border-color,color] duration-150"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {wallets.map(wallet => {
                const roleLabel =
                  wallet.role === 'tutor'
                    ? t('Tutor', 'أستاذ', 'Prof')
                    : wallet.role === 'admin'
                    ? t('Admin', 'مشرف', 'Admin')
                    : t('Student', 'طالب', 'Élève');
                const rolePillClass =
                  wallet.role === 'tutor'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : wallet.role === 'admin'
                    ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                    : 'tm-surface-subtle tm-brand-text';
                return (
                  <div
                    key={wallet.user_id}
                    className="tm-surface rounded-[20px] border tm-border p-4 flex items-center justify-between gap-3 text-start"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-bold tm-ink text-sm truncate">
                          {wallet.full_name || t('Unnamed User', 'مستخدم بدون اسم', 'Utilisateur')}
                        </p>
                        <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${rolePillClass}`}>
                          {roleLabel}
                        </span>
                      </div>
                      <p dir="ltr" className="text-xs tm-ink-muted truncate mt-0.5 text-start">
                        {wallet.email || '—'}
                      </p>
                      <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 tabular-nums">
                        <Coins size={14} weight="fill" />
                        <span>{wallet.balance} {t('credits', 'رصيد', 'crédits')}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setWalletError(null);
                        setSelectedWallet(wallet);
                        setCreditDelta('5');
                        setCreditReason('');
                      }}
                      className="h-10 px-4 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shrink-0 active:scale-95 transition-transform"
                    >
                      {t('Top Up', 'تزويد', 'Créditer')}
                    </button>
                  </div>
                );
              })}

              {!loadingWallets && wallets.length === 0 && (
                <div className="tm-surface rounded-[22px] border tm-border px-6 py-12 text-center flex flex-col items-center md:col-span-2">
                  <Coins size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">
                    {t('No accounts found', 'لم يتم العثور على حسابات', 'Aucun compte trouvé')}
                  </p>
                  <p className="text-xs tm-ink-muted mt-1">
                    {t('Try a different name or email.', 'جرّب اسماً أو بريداً إلكترونياً آخر.', 'Essayez un autre nom ou e-mail.')}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: SALES & FINANCE */}
        {activeTab === 'finance' && (
          <div className="px-5 pt-6 pb-8 space-y-6 lg:px-8 xl:px-10 lg:pt-2 lg:pb-10 lg:space-y-5">
            <h1 className="text-[22px] font-extrabold tm-ink leading-tight inline-flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] shrink-0" />
              <span>{t('Platform Sales', 'مبيعات الشحن', 'Ventes & Paiements')}</span>
            </h1>

            {/* Total Sales Summary Card */}
            <div className="tm-surface rounded-[24px] border tm-border p-5 lg:p-6 flex items-center justify-between gap-4 text-start">
              <div>
                <p className="text-xs tm-ink-muted font-semibold">
                  {t('Total Revenue', 'إجمالي المبيعات', 'Revenu total')}
                </p>
                <p className="text-[28px] font-extrabold text-emerald-600 dark:text-emerald-400 leading-tight mt-1 tabular-nums">
                  {totalEarnings.toLocaleString()} <span className="text-sm font-bold">{CURRENCY_CODE}</span>
                </p>
                <p className="text-xs tm-ink-muted mt-1 tabular-nums">
                  {transactions.length} {t('transactions recorded', 'معاملة مسجلة', 'transactions')}
                </p>
              </div>
              <Wallet size={36} weight="regular" className="tm-brand-text shrink-0" />
            </div>

            {/* Mobile & Portrait Tablet Transactions List (< 1024px) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:hidden">
              {transactions.map(tx => (
                <div
                  key={tx.id}
                  className="tm-surface rounded-[20px] border tm-border p-4 flex items-center justify-between gap-3 text-start"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <CreditCard size={24} weight="regular" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold tm-ink text-sm truncate">
                        {tx.label || t('Package Purchase', 'شراء باقة رصيد', 'Achat de pack')}
                      </p>
                      <p className="text-xs tm-ink-muted mt-0.5 tabular-nums">
                        {new Date(tx.created_at).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <p className="font-extrabold text-emerald-600 dark:text-emerald-400 text-sm shrink-0 whitespace-nowrap tabular-nums">
                    +{tx.amount} {t('cr', 'رصيد', 'cr')}
                  </p>
                </div>
              ))}

              {transactions.length === 0 && (
                <div className="tm-surface rounded-[22px] border tm-border px-6 py-12 text-center flex flex-col items-center">
                  <CreditCard size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">{t('No transactions yet', 'لا توجد معاملات بعد', 'Aucune transaction')}</p>
                </div>
              )}
            </div>

            {/* Desktop Transactions Table (>= 1024px) */}
            <div className="hidden lg:block tm-surface rounded-[22px] border tm-border overflow-hidden">
              {transactions.length > 0 ? (
                <div className="lg:overflow-x-auto">
                  <table className="w-full min-w-[600px] text-start border-collapse">
                    <thead>
                      <tr className="tm-surface-subtle border-b tm-border text-[11px] font-bold tm-ink-muted">
                        <th className="py-3.5 px-5 text-start min-w-[260px]">{t('Transaction', 'المعاملة', 'Transaction')}</th>
                        <th className="py-3.5 px-4 text-start min-w-[160px]">{t('Date', 'التاريخ', 'Date')}</th>
                        <th className="py-3.5 px-5 text-end min-w-[140px]">{t('Amount', 'الرصيد', 'Montant')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map(tx => (
                        <tr key={tx.id} className="border-t tm-border hover:bg-[var(--tm-surface-subtle)]/40 transition-colors">
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3 min-w-0">
                              <CreditCard size={20} weight="regular" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="font-bold tm-ink text-sm truncate">
                                {tx.label || t('Package Purchase', 'شراء باقة رصيد', 'Achat de pack')}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs tm-ink-muted tabular-nums whitespace-nowrap">
                            {new Date(tx.created_at).toLocaleDateString()}
                          </td>
                          <td className="py-3.5 px-5 text-end font-extrabold text-emerald-600 dark:text-emerald-400 text-sm whitespace-nowrap tabular-nums">
                            +{tx.amount} {t('cr', 'رصيد', 'cr')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="px-6 py-12 text-center flex flex-col items-center">
                  <CreditCard size={34} weight="regular" className="tm-brand-text mb-2.5" />
                  <p className="text-sm font-bold tm-ink">{t('No transactions yet', 'لا توجد معاملات بعد', 'Aucune transaction')}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Floating Glass GPU-Sliding-Pill Bottom Navigation (5 Tabs) */}
      <div className="tm-desktop-topnav sticky bottom-0 z-30 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-1 bg-transparent pointer-events-none w-full lg:order-first lg:top-0 lg:bottom-auto lg:p-0 lg:pointer-events-auto lg:shrink-0">
        <nav
          aria-label={t('Admin Navigation', 'تنقل المشرف', 'Navigation Admin')}
          className="tm-desktop-topnav-bar relative grid grid-cols-5 w-full max-w-[560px] mx-auto rounded-[24px] tm-glass-bar backdrop-blur-xl border shadow-[0_12px_30px_rgba(15,23,42,0.14)] p-1.5 pointer-events-auto lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4 lg:w-full lg:max-w-none lg:mx-0 lg:rounded-none lg:border-x-0 lg:border-t-0 lg:border-b lg:px-8 lg:py-2.5 lg:shadow-none"
        >
          <div
            aria-hidden="true"
            className="tm-nav-pill-slider absolute top-1.5 bottom-1.5 start-1.5 w-[calc((100%-12px)/5)] rounded-[18px] bg-[#2563EB] shadow-[0_6px_16px_rgba(37,99,235,0.32)] pointer-events-none lg:hidden"
            style={{ transform: `translateX(${(isRtl ? -activeTabIdx : activeTabIdx) * 100}%)` }}
          />
          {/* Desktop Brand Logo (Start column — RTL & Dark Mode aware) */}
          <div className="hidden lg:flex items-center justify-self-start gap-2.5 shrink-0 select-none">
            <img
              src={themeMode === 'dark' ? '/brand/teach-me-horizontal-reversed.svg' : '/brand/teach-me-horizontal.svg'}
              alt="Teach Me"
              className="h-7 w-auto block"
            />
          </div>
          <div className="contents lg:inline-flex lg:items-center lg:justify-self-center lg:gap-1 lg:p-1 lg:rounded-2xl lg:bg-[var(--tm-surface-subtle)]/90 lg:border lg:border-[var(--tm-border)]">
            {navTabs.map(({ id, Icon, label, badge }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(id)}
                  className={`tm-desktop-topnav-item relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-[18px] px-1 py-1.5 transition-transform duration-150 ease-out active:scale-95 touch-manipulation select-none lg:flex-row lg:gap-2 lg:px-4 lg:py-2 lg:rounded-xl lg:active:scale-[0.97] lg:cursor-pointer lg:transition-colors lg:duration-150 lg:focus-visible:outline-none lg:focus-visible:ring-2 lg:focus-visible:ring-[#2563EB] ${
                    isActive ? 'lg:bg-[#2563EB] lg:shadow-[0_4px_12px_rgba(37,99,235,0.24)]' : ''
                  }`}
                >
                  <div className="relative">
                    <Icon
                      size={20}
                      weight={isActive ? 'fill' : 'regular'}
                      className={isActive ? 'text-white' : 'tm-ink-muted'}
                    />
                    {badge != null && badge > 0 && (
                      <span className="absolute -top-1.5 -end-2 min-w-[15px] h-[15px] px-1 bg-[#F59E0B] text-[#091747] text-[9px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-[var(--tm-surface)]">
                        {badge > 9 ? '9+' : badge}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10.5px] font-bold tracking-tight leading-[1.4] whitespace-nowrap transition-colors duration-150 ${
                      isActive ? 'text-white' : 'tm-ink-muted'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="hidden lg:block justify-self-end" aria-hidden="true" />
        </nav>
      </div>

      {/* Tutor Moderation Bottom Sheet */}
      {selectedTutor && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setSelectedTutor(null)} />
          <div className="relative w-full max-w-md lg:max-w-2xl tm-surface rounded-t-[30px] sm:rounded-[28px] lg:rounded-[28px] border-t sm:border tm-border p-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-5 lg:p-7 lg:max-h-[85dvh] tm-sheet-rise sm:tm-dialog-pop shadow-2xl max-h-[90dvh] overflow-y-auto text-start">
            <div className="flex items-center justify-between lg:justify-end mb-4">
              <div className="w-9 lg:hidden" />
              <div className="w-11 h-1 bg-[var(--tm-border)] rounded-full lg:hidden" />
              <button
                type="button"
                onClick={() => setSelectedTutor(null)}
                aria-label={t('Close', 'إغلاق', 'Fermer')}
                className="w-9 h-9 rounded-full tm-surface-subtle tm-ink-muted hover:tm-ink flex items-center justify-center tm-pressable lg:cursor-pointer"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            {/* Tutor Identity Header */}
            <div className="flex items-start gap-3.5 pb-4 mb-4 border-b tm-border">
              <img
                src={
                  selectedTutor.avatar_url ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(selectedTutor.name || 'Tutor')}&background=2563EB&color=fff`
                }
                alt={selectedTutor.name}
                className="w-14 h-14 rounded-2xl object-cover border tm-border shrink-0"
              />
              <div className="min-w-0 flex-1">
                <h3 className="font-extrabold tm-ink text-base break-words">{selectedTutor.name}</h3>
                {selectedTutor.email && (
                  <p dir="ltr" className="text-xs tm-ink-muted mt-0.5 break-all text-start">
                    {selectedTutor.email}
                  </p>
                )}
                {selectedTutor.phone && (
                  <p dir="ltr" className="text-xs tm-ink-muted mt-0.5 text-start tabular-nums">
                    {selectedTutor.phone}
                  </p>
                )}
                <p className="text-xs tm-brand-text font-bold mt-1">{selectedTutor.category || '—'}</p>
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  <span className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${getTutorStatusPillClass(selectedTutor.status)}`}>
                    {formatTutorStatus(selectedTutor.status)}
                  </span>
                  {selectedTutor.is_verified && (
                    <span className="text-[10.5px] font-bold tm-surface-subtle tm-brand-text px-2.5 py-0.5 rounded-full">
                      {t('Account Verified', 'حساب موثّق', 'Compte vérifié')}
                    </span>
                  )}
                  {selectedTutor.identity_verified && (
                    <span className="text-[10.5px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 rounded-full">
                      {t('ID Verified', 'هوية موثّقة', 'ID vérifiée')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Tutor Details */}
            <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-4 text-xs tm-ink-muted mb-5">
              <div className="lg:col-span-2">
                <h4 className="font-bold tm-ink mb-1.5">{t('Biography', 'السيرة الذاتية', 'Biographie')}</h4>
                <p className="leading-relaxed tm-surface-subtle rounded-2xl p-3.5 border tm-border tm-ink break-words">
                  {selectedTutor.bio || t('No bio provided', 'لا توجد سيرة ذاتية', 'Aucune biographie')}
                </p>
              </div>

              <div>
                <h4 className="font-bold tm-ink mb-1.5">{t('Subjects', 'المواد', 'Matières')}</h4>
                <div className="flex flex-wrap gap-1.5">
                  {selectedTutor.subjects && selectedTutor.subjects.length > 0 ? (
                    selectedTutor.subjects.map((s: string) => (
                      <span key={s} className="tm-surface-subtle tm-ink border tm-border px-3 py-1 rounded-full text-xs font-semibold">
                        {s}
                      </span>
                    ))
                  ) : (
                    <span className="tm-ink-muted italic">{t('No subjects listed', 'لا توجد مواد محددة', 'Aucune matière')}</span>
                  )}
                </div>
              </div>

              <div>
                <h4 className="font-bold tm-ink mb-1.5">{t('Certificates & Documents', 'الشهادات والوثائق', 'Certificats')}</h4>
                {selectedTutor.certificates && selectedTutor.certificates.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedTutor.certificates.map((c: string, idx: number) => {
                      const parts = c.split('|');
                      const title = parts[0];
                      const rawUrl = (parts[1] || '').trim();
                      const safeUrl = /^https:\/\//i.test(rawUrl) ? rawUrl : '';
                      return safeUrl ? (
                        <a
                          key={idx}
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] inline-flex items-center gap-1.5 tm-surface-subtle tm-brand-text hover:opacity-85 px-3 py-2 rounded-xl text-xs font-bold border tm-border transition-opacity break-all"
                        >
                          <GraduationCap size={16} weight="regular" className="shrink-0" />
                          <span>{title}</span>
                          <span className="underline">({t('View', 'عرض', 'Voir')})</span>
                        </a>
                      ) : (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1.5 tm-surface-subtle tm-brand-text px-3 py-1.5 rounded-xl text-xs font-semibold border tm-border"
                        >
                          <GraduationCap size={15} weight="regular" className="shrink-0" />
                          <span>{title}</span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="tm-ink-muted italic">{t('No certificates attached', 'لا توجد شهادات مرفقة', 'Aucun certificat')}</p>
                )}
              </div>

              {selectedRawIdDocUrl && (
                <div className="lg:col-span-2 tm-surface-subtle rounded-2xl p-3.5 border border-emerald-500/25">
                  <h4 className="font-bold text-emerald-700 dark:text-emerald-300 mb-2.5 flex items-center gap-1.5 text-xs">
                    <IdentificationCard size={18} weight="regular" />
                    <span>{t('Government ID Document', 'وثيقة الهوية الرسمية', 'Pièce d\'identité')}</span>
                  </h4>
                  {loadingIdDoc ? (
                    <p className="text-xs tm-ink-muted font-medium">
                      {t('Preparing secure document link...', 'جارٍ تجهيز رابط الوثيقة الآمن...', 'Préparation du lien sécurisé...')}
                    </p>
                  ) : signedIdDocUrl ? (
                    <a
                      href={signedIdDocUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-full font-bold text-xs transition-colors"
                    >
                      <FileText size={16} weight="regular" />
                      <span>{t('View Uploaded Identity Document', 'فتح معاينة وثيقة الهوية', 'Voir le document')}</span>
                    </a>
                  ) : (
                    <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                      {t('Unable to load secure document link.', 'تعذر تحميل رابط الوثيقة الآمن.', 'Impossible de charger le lien du document.')}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Verification & Status Actions */}
            <div className="space-y-3 border-t tm-border pt-4">
              <h4 className="font-bold tm-ink text-xs">{t('Verification Badges', 'توثيق الحساب والهوية', 'Badges de vérification')}</h4>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleVerification(selectedTutor.id, selectedTutor.is_verified)}
                  disabled={updatingTutorId === selectedTutor.id}
                  className={`h-11 px-3 rounded-full text-xs font-bold transition-[transform,background-color,border-color,color] duration-150 disabled:opacity-50 active:scale-95 ${
                    selectedTutor.is_verified
                      ? 'tm-surface-subtle tm-ink border tm-border'
                      : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                  }`}
                >
                  {selectedTutor.is_verified
                    ? t('Revoke Account', 'إلغاء التوثيق', 'Révoquer')
                    : t('Verify Account', 'توثيق الحساب', 'Vérifier')}
                </button>
                <button
                  type="button"
                  onClick={() => toggleIdentityVerification(selectedTutor.id, selectedTutor.identity_verified)}
                  disabled={updatingTutorId === selectedTutor.id}
                  className={`h-11 px-3 rounded-full text-xs font-bold transition-[transform,background-color,border-color,color] duration-150 disabled:opacity-50 active:scale-95 ${
                    selectedTutor.identity_verified
                      ? 'tm-surface-subtle tm-ink border tm-border'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {selectedTutor.identity_verified
                    ? t('Revoke ID', 'إلغاء الهوية', 'Révoquer ID')
                    : t('Verify ID', 'توثيق الهوية', 'Vérifier ID')}
                </button>
              </div>

              <h4 className="font-bold tm-ink text-xs pt-1">{t('Application Decision', 'قرار الطلب', 'Décision')}</h4>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => updateTutorStatus(selectedTutor.id, 'approved')}
                  disabled={selectedTutor.status === 'approved' || updatingTutorId === selectedTutor.id}
                  className="h-11 px-3 bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-95 text-white border border-transparent disabled:opacity-45 text-xs font-bold rounded-full transition-[transform,background-color,border-color,color] duration-150 inline-flex items-center justify-center gap-1.5 lg:cursor-pointer"
                >
                  <Check size={15} weight="bold" />
                  <span>{t('Approve', 'موافقة', 'Approuver')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateTutorStatus(selectedTutor.id, 'rejected')}
                  disabled={selectedTutor.status === 'rejected' || updatingTutorId === selectedTutor.id}
                  className="h-11 px-3 bg-rose-500/12 hover:bg-rose-500/20 active:scale-95 text-rose-600 dark:text-rose-400 border border-rose-500/25 disabled:opacity-45 text-xs font-bold rounded-full transition-[transform,background-color,border-color,color] duration-150 inline-flex items-center justify-center gap-1.5 lg:cursor-pointer"
                >
                  <Prohibit size={15} weight="regular" />
                  <span>{t('Reject', 'رفض', 'Refuser')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateTutorStatus(selectedTutor.id, 'info_requested')}
                  disabled={selectedTutor.status === 'info_requested' || updatingTutorId === selectedTutor.id}
                  className="h-11 px-3 bg-[var(--tm-surface-subtle)] hover:bg-[var(--tm-surface)] active:scale-95 text-[var(--tm-ink)] border border-[var(--tm-border)] disabled:opacity-45 text-xs font-bold rounded-full transition-[transform,background-color,border-color,color] duration-150 inline-flex items-center justify-center gap-1.5 lg:cursor-pointer"
                >
                  <Info size={15} weight="regular" />
                  <span>{t('Request Info', 'طلب معلومات', 'Infos')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateTutorStatus(selectedTutor.id, 'suspended')}
                  disabled={selectedTutor.status === 'suspended' || updatingTutorId === selectedTutor.id}
                  className="h-11 px-3 bg-[var(--tm-surface-subtle)] hover:bg-[var(--tm-surface)] active:scale-95 text-[var(--tm-ink)] border border-[var(--tm-border)] disabled:opacity-45 text-xs font-bold rounded-full transition-[transform,background-color,border-color,color] duration-150 inline-flex items-center justify-center gap-1.5 lg:cursor-pointer"
                >
                  <PauseCircle size={16} weight="regular" />
                  <span>{t('Suspend', 'إيقاف مؤقت', 'Suspendre')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Credit Top-Up Bottom Sheet */}
      {selectedWallet && (() => {
        const parsedDelta = Number.parseInt(creditDelta, 10);
        const isValidDelta = Number.isFinite(parsedDelta) && parsedDelta !== 0 && Math.abs(parsedDelta) <= 1000;
        const previewBalance = isValidDelta ? Math.max(0, selectedWallet.balance + parsedDelta) : selectedWallet.balance;
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => !adjustingCredits && setSelectedWallet(null)} />
            <div className="relative w-full max-w-md tm-surface rounded-t-[30px] sm:rounded-[28px] border-t sm:border tm-border p-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 tm-sheet-rise sm:tm-dialog-pop shadow-2xl space-y-4 text-start">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold tm-ink text-base inline-flex items-center gap-2">
                  <Coins size={20} weight="fill" className="tm-brand-text" />
                  <span>{t('Adjust User Credits', 'تزويد رصيد الحساب', 'Ajuster les crédits')}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => !adjustingCredits && setSelectedWallet(null)}
                  aria-label={t('Close', 'إغلاق', 'Fermer')}
                  className="w-9 h-9 rounded-full tm-surface-subtle tm-ink-muted hover:tm-ink flex items-center justify-center tm-pressable"
                >
                  <X size={18} weight="regular" />
                </button>
              </div>

              <div className="tm-surface-subtle rounded-2xl border tm-border p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold tm-ink truncate">
                    {selectedWallet.full_name || t('Unnamed User', 'مستخدم بدون اسم', 'Utilisateur')}
                  </p>
                  <p dir="ltr" className="text-xs tm-ink-muted truncate text-start">
                    {selectedWallet.email || '—'}
                  </p>
                </div>
                <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                  {selectedWallet.balance} {t('credits', 'رصيد', 'crédits')}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold tm-ink-muted">{t('Quick Presets', 'إضافة سريعة', 'Montants rapides')}</p>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 5, 10].map(preset => {
                    const active = creditDelta === String(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCreditDelta(String(preset))}
                        className={`h-10 rounded-full text-xs font-extrabold tabular-nums transition-[transform,background-color,border-color,color] duration-150 active:scale-95 ${
                          active
                            ? 'bg-[#2563EB] text-white shadow-[0_6px_14px_rgba(37,99,235,0.25)]'
                            : 'tm-surface-subtle border tm-border tm-ink'
                        }`}
                      >
                        +{preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="admin-credit-delta" className="font-bold tm-ink-muted">
                    {t('Custom Amount (+/-)', 'كمية مخصصة (+ أو -)', 'Montant personnalisé (+/-)')}
                  </label>
                  <span className="font-bold tm-brand-text tabular-nums">
                    {t('New balance:', 'الرصيد الجديد:', 'Nouveau solde :')} {previewBalance}
                  </span>
                </div>
                <input
                  id="admin-credit-delta"
                  type="number"
                  min={-1000}
                  max={1000}
                  step={1}
                  value={creditDelta}
                  onChange={e => setCreditDelta(e.target.value)}
                  className="w-full h-11 px-4 rounded-2xl tm-surface-subtle border tm-border text-[16px] font-bold tm-ink tabular-nums focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/10 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-credit-reason" className="text-xs font-bold tm-ink-muted block">
                  {t('Note / Reason (optional)', 'ملاحظة / السبب (اختياري)', 'Motif (optionnel)')}
                </label>
                <input
                  id="admin-credit-reason"
                  type="text"
                  maxLength={200}
                  placeholder={t('e.g. Bank transfer confirmed', 'مثال: تأكيد تحويل بريدي موب', 'ex. Virement confirmé')}
                  value={creditReason}
                  onChange={e => setCreditReason(e.target.value)}
                  className="w-full h-11 px-4 rounded-2xl tm-surface-subtle border tm-border text-[16px] tm-ink placeholder:text-[var(--tm-ink-muted)] focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/10 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleAdjustCredits}
                disabled={adjustingCredits || !isValidDelta}
                className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-45"
              >
                {adjustingCredits ? (
                  <ArrowsClockwise size={18} weight="bold" className="animate-spin" />
                ) : (
                  <Check size={18} weight="bold" />
                )}
                <span>{t('Grant Credits', 'تأكيد التزويد', 'Confirmer')}</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Admin Settings Bottom Sheet (Language + Dark Mode + Sign Out) */}
      {showSettingsSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 lg:items-center lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setShowSettingsSheet(false)} />
          <div className="relative w-full max-w-md lg:max-w-lg tm-surface rounded-t-[30px] sm:rounded-[28px] lg:rounded-[28px] border-t sm:border tm-border p-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:pb-6 lg:p-6 tm-sheet-rise sm:tm-dialog-pop shadow-2xl space-y-5 text-start">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold tm-ink text-base">{t('Admin Settings', 'إعدادات المشرف', 'Paramètres Admin')}</h3>
              <button
                type="button"
                onClick={() => setShowSettingsSheet(false)}
                aria-label={t('Close', 'إغلاق', 'Fermer')}
                className="w-9 h-9 rounded-full tm-surface-subtle tm-ink-muted hover:tm-ink flex items-center justify-center tm-pressable"
              >
                <X size={18} weight="regular" />
              </button>
            </div>

            {/* Admin Account Info */}
            <div className="tm-surface-subtle rounded-2xl border tm-border p-4 flex items-center gap-3">
              <ShieldCheck size={28} weight="regular" className="tm-brand-text shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold tm-ink truncate">{user.name || t('Administrator', 'المشرف العام', 'Administrateur')}</p>
                <p dir="ltr" className="text-xs tm-ink-muted truncate text-start">{user.email}</p>
              </div>
            </div>

            {/* Language Switcher */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Translate size={20} weight="regular" className="tm-brand-text" />
                <span className="text-sm font-bold tm-ink">{t('Language', 'اللغة', 'Langue')}</span>
              </div>
              <div
                dir="ltr"
                className="relative inline-grid grid-cols-3 p-[3px] rounded-full tm-surface-subtle border tm-border w-[164px] h-[36px]"
              >
                <div
                  className="absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-[#2563EB] shadow-sm transition-transform duration-200 ease-out pointer-events-none"
                  style={{ transform: `translateX(${langIdx * 100}%)` }}
                />
                {(['ar', 'en', 'fr'] as const).map(l => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => onChangeLanguage(l)}
                    className={`relative z-[1] rounded-full text-xs font-bold transition-colors ${
                      language === l ? 'text-white' : 'tm-ink-muted'
                    }`}
                  >
                    {l.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* Appearance Toggle */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {themeMode === 'dark' ? (
                  <MoonStars size={20} weight="regular" className="tm-brand-text" />
                ) : (
                  <SunDim size={20} weight="regular" className="tm-brand-text" />
                )}
                <span className="text-sm font-bold tm-ink">{t('Appearance', 'المظهر', 'Apparence')}</span>
              </div>
              <button
                type="button"
                onClick={() => setThemeMode(prev => (prev === 'dark' ? 'light' : 'dark'))}
                className="h-9 px-4 rounded-full tm-surface-subtle border tm-border text-xs font-bold tm-ink active:scale-95 transition-transform inline-flex items-center gap-2"
              >
                {themeMode === 'dark' ? (
                  <>
                    <SunDim size={15} weight="regular" />
                    <span>{t('Light Mode', 'الوضع النهاري', 'Mode clair')}</span>
                  </>
                ) : (
                  <>
                    <MoonStars size={15} weight="regular" />
                    <span>{t('Dark Mode', 'الوضع الليلي', 'Mode sombre')}</span>
                  </>
                )}
              </button>
            </div>

            {/* Sign Out Button */}
            <div className="pt-2 border-t tm-border">
              <button
                type="button"
                onClick={() => {
                  setShowSettingsSheet(false);
                  setShowLogoutConfirm(true);
                }}
                className="w-full h-12 rounded-full bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              >
                <SignOut size={18} weight="regular" />
                <span>{t('Sign Out', 'تسجيل الخروج', 'Se déconnecter')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sign Out Confirmation Modal */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5 lg:p-6">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm tm-scrim-fade" onClick={() => setShowLogoutConfirm(false)} />
          <div className="relative tm-surface rounded-[28px] border tm-border p-6 lg:p-7 w-full max-w-xs lg:max-w-sm text-center shadow-2xl tm-dialog-pop">
            <div className="flex justify-center mb-3">
              <SignOut size={34} weight="regular" className="text-rose-500" />
            </div>
            <h3 className="font-extrabold tm-ink text-base">{t('Sign Out of Admin?', 'تأكيد تسجيل الخروج؟', 'Se déconnecter ?')}</h3>
            <p className="text-xs tm-ink-muted mt-1.5 leading-relaxed">
              {t(
                'Are you sure you want to end your admin session?',
                'هل أنت متأكد من إغلاق جلسة المشرف والعودة لصفحة الدخول؟',
                'Voulez-vous vraiment fermer votre session administrateur ?'
              )}
            </p>
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 h-11 tm-surface-subtle border tm-border tm-ink font-bold rounded-full text-xs active:scale-95 transition-transform"
              >
                {t('Cancel', 'إلغاء', 'Annuler')}
              </button>
              <button
                type="button"
                onClick={handlePerformLogout}
                className="flex-1 h-11 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-full text-xs active:scale-95 transition-transform"
              >
                {t('Sign Out', 'خروج', 'Quitter')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
