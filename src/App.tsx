import { useState, useEffect, useRef, lazy, Suspense, type ReactNode } from 'react';
import AuthScreen from './components/AuthScreen';
import type { TutorProfile } from './components/TutorRegisterScreen';
import { PetalLoader } from './components/motion';
import { supabase, authLog } from './lib/supabase';
import { handleOAuthDeepLink, ALLOWED_REDIRECT_ORIGINS } from './lib/androidAuth';
import { runBackNavigation } from './lib/backNavigation';
import { trackEvent, requestNotificationPermission } from './lib/firebase';

const TutorRegisterScreen = lazy(() => import('./components/TutorRegisterScreen'));
const TutorDashboard = lazy(() => import('./components/TutorDashboard'));
const StudentApp = lazy(() => import('./components/StudentApp'));
const AdminDashboard = lazy(() => import('./components/AdminDashboard'));
const AdminOtpGate = lazy(() => import('./components/AdminOtpGate'));
const SetPasswordModal = lazy(() => import('./components/SetPasswordModal'));
const StudentWelcomeIntro = lazy(() => import('./components/StudentWelcomeIntro'));

const ADMIN_OTP_SESSION_KEY = 'tm_admin_otp_verified_uid';

function RouteFallback({ language }: { language: 'en' | 'ar' | 'fr' }) {
  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-6"
      style={{ backgroundColor: 'var(--tm-canvas, #F3F7FF)' }}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3">
        <span
          className={`text-3xl font-black tracking-tight bg-gradient-to-r from-[#2563EB] to-indigo-600 bg-clip-text text-transparent ${language === 'ar' ? 'font-cairo py-1' : ''}`}
        >
          {language === 'ar' ? 'علمني' : 'Teach Me'}
        </span>
        <PetalLoader size={48} />
      </div>
    </div>
  );
}

type User = {
  name: string;
  email: string;
  role: 'student' | 'tutor' | 'admin';
  id: string;
  avatarUrl?: string | null;
};

type AppState = 'auth' | 'tutor-register' | 'tutor-dashboard' | 'student-app' | 'admin-verify' | 'admin-dashboard';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [appState, setAppState] = useState<AppState>('auth');
  const activeUserIdRef = useRef<string | null>(null);
  const appStateRef = useRef<AppState>('auth');
  activeUserIdRef.current = user?.id ?? null;
  appStateRef.current = appState;
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isSetPasswordOpen, setIsSetPasswordOpen] = useState(false);
  const [previewIntroOverlay, setPreviewIntroOverlay] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('previewIntro') === '1';
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('previewIntro') === '1') {
      setPreviewIntroOverlay(true);
    }
  }, []);
  const consumedOAuthCodesRef = useRef<Set<string>>(new Set());
  const [tutorProfile, setTutorProfile] = useState<TutorProfile | null>(null);
  const [language, setLanguage] = useState<'en' | 'ar' | 'fr'>(() => {
    const stored = localStorage.getItem('tm_lang');
    return stored === 'ar' || stored === 'fr' ? stored : 'en';
  });

  const [initialAuthBanner, setInitialAuthBanner] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);
  const [pendingRoomId, setPendingRoomId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const rawRoom = new URLSearchParams(window.location.search).get('room');
    const cleanRoom = rawRoom && /^[A-Za-z0-9_-]{3,100}$/.test(rawRoom.trim()) ? rawRoom.trim() : null;
    if (cleanRoom) {
      sessionStorage.setItem('tm_pending_room_id', cleanRoom);
      return cleanRoom;
    }
    const cached = sessionStorage.getItem('tm_pending_room_id');
    return cached && /^[A-Za-z0-9_-]{3,100}$/.test(cached) ? cached : null;
  });

  const isTutorProfileComplete = (tutor: any) =>
    Boolean(
      tutor?.id &&
      (
        (tutor.category && String(tutor.category).trim() !== '') ||
        (Array.isArray(tutor.subjects) && tutor.subjects.length > 0) ||
        tutor.status === 'approved'
      )
    );

  const mapDbTutorToProfile = (tutor: any): TutorProfile => ({
    name: tutor.name,
    nameAr: tutor.name_ar || tutor.name || '',
    bio: tutor.bio || '',
    bioAr: tutor.bio_ar || '',
    subjects: tutor.subjects || [],
    hourlyRate: Number(tutor.hourly_rate || 0),
    experienceYears: tutor.experience_years || 0,
    languages: tutor.languages || [],
    videoUrl: tutor.video_url || '',
    schedule: [],
    category: tutor.category || '',
    status: tutor.status || 'pending',
    certificates: tutor.certificates || [],
    identityVerified: tutor.identity_verified || false,
    avatarUrl: tutor.avatar_url || '',
    idDocumentUrl: tutor.id_document_url || '',
    meetingSettings: tutor.meeting_settings || undefined
  });

  useEffect(() => {
    localStorage.setItem('tm_lang', language);
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  // Sync native Android status/nav bar icon contrast with current screen & Dark Mode
  useEffect(() => {
    const syncSystemBars = () => {
      const plugins = (window as any).Capacitor?.Plugins;
      if (!plugins) return;
      const isDarkSurface =
        appState === 'admin-verify' || document.body.classList.contains('theme-dark');
      const style = isDarkSurface ? 'DARK' : 'LIGHT';
      try {
        Promise.resolve(plugins.SystemBars?.setStyle?.({ style })).catch(() => {});
        Promise.resolve(plugins.StatusBar?.setStyle?.({ style })).catch(() => {});
      } catch (_) {}
    };

    syncSystemBars();
    const observer = new MutationObserver(syncSystemBars);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [appState]);

  // Global Android edge-swipe / hardware back button & browser popstate handler
  useEffect(() => {
    let backListener: { remove: () => Promise<void> } | null = null;
    const CapacitorApp = (window as any).Capacitor?.Plugins?.App;

    if (CapacitorApp?.addListener) {
      try {
        Promise.resolve(
          CapacitorApp.addListener('backButton', () => {
            const handled = runBackNavigation();
            if (!handled) {
              CapacitorApp.exitApp?.();
            }
          })
        ).then((listener: { remove?: () => Promise<void> | void }) => {
          backListener = listener as { remove: () => Promise<void> };
        }).catch(() => {});
      } catch (_) {}
    }

    const onPopState = () => {
      runBackNavigation();
    };
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('popstate', onPopState);
      try {
        Promise.resolve(backListener?.remove?.()).catch(() => {});
      } catch (_) {}
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      const search = window.location.search;

      const searchParams = new URLSearchParams(search);
      const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
      const oauthErrorDesc = searchParams.get('error_description') || hashParams.get('error_description') || searchParams.get('error') || hashParams.get('error');
      const hasAuthParams =
        searchParams.has('code') ||
        hashParams.has('access_token') ||
        hashParams.has('refresh_token');

      if (search.includes('error_code=otp_expired') || hash.includes('error_code=otp_expired') || search.includes('expired') || hash.includes('expired')) {
        setInitialAuthBanner({
          type: 'warning',
          message: language === 'ar'
            ? 'رابط تفعيل البريد الإلكتروني انتهت صلاحيته. يرجى إدخال بريدك والنقر على "إعادة إرسال رابط التفعيل".'
            : 'Your email verification link has expired. Please enter your email and click "Resend Verification Email".'
        });
        if (!hasAuthParams && window.location.protocol !== 'file:') {
          window.history.replaceState(null, '', window.location.pathname);
        }
      } else if (oauthErrorDesc) {
        let safeMsg = oauthErrorDesc.replace(/\+/g, ' ');
        try {
          safeMsg = decodeURIComponent(safeMsg);
        } catch {
          // already decoded by URLSearchParams or contains literal '%'
        }
        setInitialAuthBanner({
          type: 'error',
          message: safeMsg
        });
        if (!hasAuthParams && window.location.protocol !== 'file:') {
          window.history.replaceState(null, '', window.location.pathname);
        }
      } else if (hash.includes('type=recovery') || search.includes('type=recovery')) {
        authLog('Detected password recovery redirect link in URL!');
        setIsSetPasswordOpen(true);
      } else if (hash.includes('type=signup') || search.includes('type=signup')) {
        setInitialAuthBanner({
          type: 'success',
          message: language === 'ar'
            ? 'تم تفعيل حسابك وبريدك الإلكتروني بنجاح! يمكنك الآن تسجيل الدخول.'
            : 'Your email has been successfully verified! You can now sign in to your account.'
        });
      }
    }
  }, [language]);

  // Hide the inline dark splash overlay smoothly only AFTER React mounts and auth state resolves
  useEffect(() => {
    if (isAuthLoading || typeof document === 'undefined') return;
    const splash = document.getElementById('tm-initial-splash');
    if (!splash) return;
    const raf = requestAnimationFrame(() => {
      splash.classList.add('tm-splash-hidden');
      window.setTimeout(() => {
        splash.remove();
      }, 260);
    });
    return () => cancelAnimationFrame(raf);
  }, [isAuthLoading]);

  useEffect(() => {
    let appUrlListener: any = null;
    let isMounted = true;
    let initialResolved = false;

    const extractOAuthCode = (url: string): string | null => {
      try {
        const qIdx = url.indexOf('?');
        const hIdx = url.indexOf('#');
        const queryStr = qIdx >= 0 ? url.slice(qIdx + 1, hIdx > qIdx ? hIdx : undefined) : '';
        return new URLSearchParams(queryStr).get('code');
      } catch {
        return null;
      }
    };

    // 1. Global Capacitor Deep-Link listener for Mobile App (single authoritative PKCE handler)
    const CapacitorApp = (window as any).Capacitor?.Plugins?.App;
    if (CapacitorApp?.addListener) {
      authLog('Registering global Capacitor appUrlOpen deep-link listener...');
      Promise.resolve(
        CapacitorApp.addListener('appUrlOpen', async (event: { url: string }) => {
          authLog(`Global appUrlOpen received deep link: ${event.url}`);
          if (!event.url) return;
          const isOAuthOrigin = ALLOWED_REDIRECT_ORIGINS.some((origin) => {
            if (origin.includes('://') && !origin.startsWith('http')) {
              return event.url.startsWith(origin);
            }
            try {
              return new URL(event.url).origin === new URL(origin).origin;
            } catch {
              return false;
            }
          });
          if (!isOAuthOrigin) {
            authLog('Ignoring deep link from unrecognized origin');
            return;
          }
          const code = extractOAuthCode(event.url);
          if (code) {
            if (consumedOAuthCodesRef.current.has(code)) {
              authLog('Skipping duplicate PKCE code exchange in appUrlOpen');
              return;
            }
            consumedOAuthCodesRef.current.add(code);
          }
          try {
            const ok = await handleOAuthDeepLink(event.url);
            if (ok) {
              const { data: { session } } = await supabase.auth.getSession();
              if (session?.user) {
                await handleSessionUser(session.user);
              }
            }
          } finally {
            if (isOAuthOrigin) {
              try {
                const CapacitorBrowser = (window as any).Capacitor?.Plugins?.Browser;
                await CapacitorBrowser?.close?.();
              } catch (_) {}
            }
          }
        })
      ).then((l: any) => { appUrlListener = l; }).catch(() => {});
    }

    // Safety ceiling timer so splash can never hang indefinitely on offline networks
    const loadingTimeout = setTimeout(() => {
      if (isMounted) setIsAuthLoading(false);
    }, 2000);

    const cleanOAuthParamsFromUrl = () => {
      if (typeof window === 'undefined') return;
      const hasParams =
        window.location.search.includes('code=') ||
        window.location.search.includes('type=recovery') ||
        window.location.search.includes('type=signup') ||
        window.location.hash.includes('access_token=') ||
        window.location.hash.includes('refresh_token=') ||
        window.location.hash.includes('type=recovery') ||
        window.location.hash.includes('type=signup');
      if (!hasParams) return;
      if (window.location.protocol !== 'file:') {
        window.history.replaceState(null, '', window.location.pathname);
      } else {
        window.location.hash = '';
      }
    };

    // Guard against concurrent duplicate handleSessionUser calls for the same user
    let inFlightUserId: string | null = null;
    const scheduleSessionUser = (sessionUser: any) => {
      if (!sessionUser?.id) return;
      if (inFlightUserId === sessionUser.id) return;
      inFlightUserId = sessionUser.id;
      // CRITICAL: Defer outside Supabase's onAuthStateChange callback so GoTrue releases
      // its internal navigator.locks auth lock before supabase.from(...) calls getSession().
      setTimeout(() => {
        if (!isMounted) {
          inFlightUserId = null;
          return;
        }
        handleSessionUser(sessionUser)
          .catch((err) => {
            authLog(`handleSessionUser error: ${err?.message || err}`);
          })
          .finally(() => {
            inFlightUserId = null;
            if (isMounted) {
              initialResolved = true;
              setIsAuthLoading(false);
              clearTimeout(loadingTimeout);
            }
          });
      }, 0);
    };

    // 2. Register a single onAuthStateChange listener FIRST so no SIGNED_IN / INITIAL_SESSION event is ever missed.
    //    NEVER await supabase.from()/rpc() directly inside this callback (causes @supabase/auth-js v2 lock deadlock).
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      authLog(`onAuthStateChange event fired: "${event}", userId: "${session?.user?.id || 'none'}"`);

      if (event === 'SIGNED_OUT') {
        // Protect active live classroom from transient offline / token-refresh network blips
        const hasActiveTutorRoom = Boolean(sessionStorage.getItem('tm_active_tutor_room_id'));
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (hasActiveTutorRoom && (isOffline || appStateRef.current === 'tutor-dashboard')) {
          authLog('Ignoring transient SIGNED_OUT while teacher live classroom is active.');
          return;
        }
        authLog('User signed out event received. Clearing state & directing to login.');
        localStorage.removeItem('tm_user_session');
        localStorage.removeItem('tm_pending_oauth_role');
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && key.startsWith('tm_messages_')) {
            localStorage.removeItem(key);
          }
        }
        sessionStorage.removeItem(ADMIN_OTP_SESSION_KEY);
        inFlightUserId = null;
        if (isMounted) {
          setUser(null);
          setTutorProfile(null);
          setAppState('auth');
          setIsAuthLoading(false);
          clearTimeout(loadingTimeout);
        }
        return;
      }

      if (event === 'PASSWORD_RECOVERY') {
        authLog('PASSWORD_RECOVERY event received; opening SetPasswordModal.');
        cleanOAuthParamsFromUrl();
        if (isMounted) {
          setIsSetPasswordOpen(true);
        }
        if (session?.user) {
          scheduleSessionUser(session.user);
        }
        return;
      }

      if (
        session?.user &&
        (event === 'INITIAL_SESSION' ||
          event === 'SIGNED_IN' ||
          event === 'TOKEN_REFRESHED' ||
          event === 'USER_UPDATED')
      ) {
        cleanOAuthParamsFromUrl();
        const sameActiveUser = activeUserIdRef.current === session.user.id;
        const inActiveWorkspace =
          appStateRef.current === 'tutor-dashboard' ||
          appStateRef.current === 'student-app' ||
          appStateRef.current === 'admin-dashboard';
        // Never re-route or kick an already-authenticated user on token refresh or tab-refocus SIGNED_IN
        if (sameActiveUser && (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || inActiveWorkspace)) {
          return;
        }
        scheduleSessionUser(session.user);
      }
    });

    // 3. Deterministic auth initialization:
    //    CRITICAL: Always await supabase.auth.getSession() FIRST so @supabase/auth-js
    //    (detectSessionInUrl: true, flowType: 'pkce') finishes its internal PKCE ?code= exchange
    //    WITHOUT racing against a duplicate exchangeCodeForSession() or stripping ?code= prematurely.
    const initAuth = async () => {
      authLog('Starting initAuth execution...');
      try {
        authLog('Awaiting supabase.auth.getSession() (allows detectSessionInUrl PKCE exchange to finish)...');
        let { data: { session }, error: sessionError } = await Promise.race([
          supabase.auth.getSession(),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('AUTH_SESSION_TIMEOUT')), 5000))
        ]);
        if (sessionError) {
          authLog(`getSession notice: ${sessionError.message}`);
        }

        // Fallback ONLY if getSession() did not yet produce a session and OAuth params remain in URL
        // (e.g., Android WebView file:///android_asset/index.html#access_token=... or ?code=...)
        if (!session && typeof window !== 'undefined') {
          const fullUrl = window.location.href;
          if (fullUrl.includes('access_token=') || fullUrl.includes('code=')) {
            const code = extractOAuthCode(fullUrl);
            if (!code || !consumedOAuthCodesRef.current.has(code)) {
              if (code) consumedOAuthCodesRef.current.add(code);
              authLog('Session not yet hydrated from URL; running handleOAuthDeepLink fallback...');
              const ok = await handleOAuthDeepLink(fullUrl);
              if (ok) {
                const retry = await supabase.auth.getSession();
                session = retry.data.session;
              }
            }
          }
        }

        if (session?.user) {
          cleanOAuthParamsFromUrl();
          authLog(`Active Supabase session retrieved for user: ${session.user.id}`);
          await handleSessionUser(session.user);
          initialResolved = true;
        } else if (!initialResolved) {
          if (localStorage.getItem('tm_user_session')) {
            authLog('No active Supabase JWT session found; clearing stale local session.');
            localStorage.removeItem('tm_user_session');
          }
          if (isMounted) {
            setUser(null);
            setAppState('auth');
          }
          authLog('No session found. Directing to Sign In page');
        }
      } catch (err: any) {
        authLog(`initAuth exception caught: ${err?.message || err}`);
        if (isMounted && !initialResolved) {
          setAppState('auth');
        }
      } finally {
        if (isMounted) {
          setIsAuthLoading(false);
        }
        clearTimeout(loadingTimeout);
        authLog('initAuth finished. isAuthLoading set to false');
      }
    };

    initAuth();

    return () => {
      isMounted = false;
      clearTimeout(loadingTimeout);
      subscription.unsubscribe();
      try {
        Promise.resolve(appUrlListener?.remove?.()).catch(() => {});
      } catch (_) {}
    };
  }, []);

  const handleSessionUser = async (authUser: any) => {
    if (!authUser?.id) {
      setIsAuthLoading(false);
      return;
    }
    authLog(`handleSessionUser processing for user: ${authUser.id} (${authUser.email})`);

    const pendingRole = localStorage.getItem('tm_pending_oauth_role') as 'student' | 'tutor' | 'admin' | null;
    const defaultName =
      authUser.user_metadata?.full_name ||
      authUser.user_metadata?.name ||
      authUser.email?.split('@')[0] ||
      'User';

    const fastFetch = <T,>(p: PromiseLike<T>, ms = 6000): Promise<T> => {
      return Promise.race([
        Promise.resolve(p),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), ms))
      ]);
    };

    let profile: any = null;
    let tutorRow: any = null;

    try {
      const [{ data: profData, error: profErr }, { data: tutData, error: tutErr }, { data: isAdminRpc }] = await Promise.all([
        fastFetch(
          supabase
            .from('profiles')
            .select('full_name, role, avatar_url')
            .eq('user_id', authUser.id)
            .maybeSingle()
        ).catch((err) => ({ data: null, error: err } as any)),
        fastFetch(
          supabase
            .from('tutors')
            .select('*')
            .eq('user_id', authUser.id)
            .maybeSingle()
        ).catch((err) => ({ data: null, error: err } as any)),
        fastFetch(
          supabase.rpc('is_admin')
        ).catch(() => ({ data: false } as any))
      ]);
      if (profErr) {
        authLog(`Profile query notice: ${profErr?.message || profErr}`);
      }
      if (tutErr) {
        authLog(`Tutor query notice: ${tutErr?.message || tutErr}`);
      }
      profile = profData;
      tutorRow = tutData;

      // Determine authoritative role strictly from server profile / is_admin() RPC / app_metadata / tutor records
      const isServerAdmin =
        profile?.role === 'admin' ||
        isAdminRpc === true ||
        authUser.app_metadata?.role === 'admin';

      const cachedSession = (() => {
        try {
          const raw = localStorage.getItem('tm_user_session');
          const parsed = raw ? JSON.parse(raw) : null;
          return parsed && parsed.id === authUser.id ? parsed : null;
        } catch {
          return null;
        }
      })();
      const wasActiveTutor =
        appStateRef.current === 'tutor-dashboard' ||
        cachedSession?.role === 'tutor' ||
        localStorage.getItem(`tm_tutor_reg_${authUser.id}`) === 'true';

      let resolvedRole: 'student' | 'tutor' | 'admin';
      if (isServerAdmin) {
        resolvedRole = 'admin';
      } else if (tutorRow?.id || profile?.role === 'tutor') {
        resolvedRole = 'tutor';
      } else if (pendingRole === 'tutor' || authUser.user_metadata?.role === 'tutor') {
        resolvedRole = 'tutor';
      } else if ((profErr || tutErr) && wasActiveTutor) {
        resolvedRole = 'tutor';
      } else {
        resolvedRole = 'student';
      }

      // Ensure profiles row exists — NEVER overwrite an existing row if the profile SELECT errored/timed out
      if ((!profErr && !profile) || (pendingRole === 'tutor' && profile?.role === 'student' && !tutorRow?.id)) {
        try {
          await fastFetch(
            supabase.from('profiles').upsert(
              {
                user_id: authUser.id,
                full_name: profile?.full_name || defaultName,
                role: resolvedRole,
                avatar_url: profile?.avatar_url || authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null
              },
              { onConflict: 'user_id' }
            ),
            4000
          );
        } catch (upsertErr: any) {
          authLog(`Profile upsert notice: ${upsertErr?.message || upsertErr}`);
        }
      }

      // Ensure a pending tutors row exists for brand-new Google tutors immediately — NEVER overwrite if SELECT errored
      if (resolvedRole === 'tutor' && !tutErr && !tutorRow?.id) {
        try {
          const { data: createdTutor } = await fastFetch(
            supabase
              .from('tutors')
              .upsert(
                {
                  user_id: authUser.id,
                  name: profile?.full_name || defaultName,
                  name_ar: profile?.full_name || defaultName,
                  email: authUser.email || null,
                  avatar_url: authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null,
                  status: 'pending',
                  is_verified: false
                },
                { onConflict: 'user_id', ignoreDuplicates: true }
              )
              .select('*')
              .maybeSingle(),
            4000
          );
          if (createdTutor) tutorRow = createdTutor;
        } catch (tutUpsertErr: any) {
          authLog(`Tutor upsert notice: ${tutUpsertErr?.message || tutUpsertErr}`);
        }
      }

      if (pendingRole) {
        localStorage.removeItem('tm_pending_oauth_role');
      }

      const updatedUser: User = {
        id: authUser.id,
        name: profile?.full_name || defaultName,
        email: authUser.email || '',
        role: resolvedRole,
        avatarUrl: profile?.avatar_url || authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || null
      };

      localStorage.setItem('tm_user_session', JSON.stringify(updatedUser));
      setUser(updatedUser);

      if (resolvedRole === 'admin') {
        const alreadyVerified = sessionStorage.getItem(ADMIN_OTP_SESSION_KEY) === authUser.id;
        setAppState(alreadyVerified ? 'admin-dashboard' : 'admin-verify');
      } else if (resolvedRole === 'student') {
        setAppState('student-app');
      } else {
        const wasAlreadyRegistered =
          localStorage.getItem(`tm_tutor_reg_${authUser.id}`) === 'true' ||
          appStateRef.current === 'tutor-dashboard';
        if (isTutorProfileComplete(tutorRow)) {
          localStorage.setItem(`tm_tutor_reg_${authUser.id}`, 'true');
          setTutorProfile(mapDbTutorToProfile(tutorRow));
          setAppState('tutor-dashboard');
        } else if ((tutErr || !tutorRow) && wasAlreadyRegistered) {
          // Transient fetch error for an already-registered tutor — never kick back to registration step 1
          setAppState('tutor-dashboard');
        } else {
          if (tutorRow) setTutorProfile(mapDbTutorToProfile(tutorRow));
          setAppState('tutor-register');
        }
      }

      trackEvent('user_session_active', { role: updatedUser.role, user_id: updatedUser.id });
      requestNotificationPermission().catch(() => {});
    } catch (err: any) {
      authLog(`handleSessionUser unexpected error: ${err?.message || err}`);
      const keepTutor =
        appStateRef.current === 'tutor-dashboard' ||
        localStorage.getItem(`tm_tutor_reg_${authUser.id}`) === 'true';
      if (keepTutor) {
        setAppState('tutor-dashboard');
      } else {
        const fallbackUser: User = {
          id: authUser.id,
          name: defaultName,
          email: authUser.email || '',
          role: 'student'
        };
        setUser(fallbackUser);
        setAppState('student-app');
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleAuth = async (u: User) => {
    setUser(u);
    trackEvent('user_logged_in', { role: u.role, user_id: u.id });
    requestNotificationPermission().catch(() => {});

    let isAdmin = u.role === 'admin';
    if (!isAdmin) {
      try {
        const { data: rpcAdmin } = await supabase.rpc('is_admin');
        if (rpcAdmin === true) {
          isAdmin = true;
          const promoted: User = { ...u, role: 'admin' };
          setUser(promoted);
          localStorage.setItem('tm_user_session', JSON.stringify(promoted));
        }
      } catch (_) {}
    }

    if (isAdmin) {
      const alreadyVerified = sessionStorage.getItem(ADMIN_OTP_SESSION_KEY) === u.id;
      setAppState(alreadyVerified ? 'admin-dashboard' : 'admin-verify');
      return;
    }

    // Always check if this user has an existing tutor profile in the tutors table
    try {
      const { data: tutor } = await supabase
        .from('tutors')
        .select('*')
        .eq('user_id', u.id)
        .maybeSingle();

      if (tutor?.id) {
        authLog(`Found existing tutor profile for user ${u.id}:`, tutor.name);
        const updatedUser: User = { ...u, role: 'tutor' };
        setUser(updatedUser);
        localStorage.setItem('tm_user_session', JSON.stringify(updatedUser));
        setTutorProfile(mapDbTutorToProfile(tutor));

        if (isTutorProfileComplete(tutor)) {
          localStorage.setItem(`tm_tutor_reg_${u.id}`, 'true');
          setAppState('tutor-dashboard');
        } else {
          setAppState('tutor-register');
        }
        return;
      }
    } catch (e) {
      authLog('Notice checking tutors table in handleAuth:', e);
    }

    if (u.role === 'student') {
      setAppState('student-app');
    } else if (localStorage.getItem(`tm_tutor_reg_${u.id}`) === 'true') {
      setAppState('tutor-dashboard');
    } else {
      setAppState('tutor-register');
    }
  };

  const handleTutorComplete = async (profile: TutorProfile) => {
    if (!user) return;

    // 1. Upsert tutor application into tutors table (conflict on user_id preserves existing pending row)
    const { data: tutorData, error: tutorError } = await supabase
      .from('tutors')
      .upsert(
        {
          user_id: user.id,
          name: profile.name,
          name_ar: profile.nameAr || profile.name,
          email: user.email || null,
          bio: profile.bio,
          bio_ar: profile.bioAr || profile.bio,
          subjects: profile.subjects,
          hourly_rate: profile.hourlyRate,
          experience_years: profile.experienceYears || 0,
          languages: profile.languages,
          category: profile.category,
          video_url: profile.videoUrl || null,
          is_online: false,
          response_time: null,
          is_verified: false,
          status: 'pending',
          certificates: profile.certificates || [],
          identity_verified: profile.identityVerified || false,
          avatar_url: profile.avatarUrl || null,
          id_document_url: profile.idDocumentUrl || null,
          meeting_settings: profile.meetingSettings || null
        },
        { onConflict: 'user_id' }
      )
      .select()
      .maybeSingle();

    if (tutorError) {
      console.error('Supabase tutor upsert error:', tutorError);
      throw new Error(`Database save failed: ${tutorError.message}`);
    }

    if (!tutorData?.id) {
      throw new Error('Database saved record but failed to return valid tutor ID.');
    }

    // 2. Ensure user profile role is set to tutor in profiles table
    const { error: profileUpdateError } = await supabase
      .from('profiles')
      .upsert(
        {
          user_id: user.id,
          full_name: profile.name || user.name,
          role: 'tutor',
          avatar_url: profile.avatarUrl || null
        },
        { onConflict: 'user_id' }
      );

    if (profileUpdateError) {
      console.warn('Profiles role update warning:', profileUpdateError.message);
    }

    // 3. Update local user state to tutor role
    const updatedUser: User = { ...user, role: 'tutor' };
    setUser(updatedUser);
    localStorage.setItem('tm_user_session', JSON.stringify(updatedUser));
    localStorage.setItem(`tm_tutor_reg_${user.id}`, 'true');

    // 4. Save schedule slots if provided
    if (profile.schedule && profile.schedule.length > 0) {
      const DAY_MAP: Record<string, number> = {
        'Sunday': 0, 'Monday': 1, 'Tuesday': 2, 'Wednesday': 3, 'Thursday': 4, 'Friday': 5, 'Saturday': 6
      };

      const schedulesToInsert = profile.schedule
        .map(s => {
          const start = (s.startTime || '09:00').slice(0, 5);
          let end = (s.endTime || '12:00').slice(0, 5);
          if (end <= start) {
            const startHour = Math.min(22, parseInt(start.split(':')[0] || '9', 10));
            end = `${String(startHour + 1).padStart(2, '0')}:00`;
          }
          return {
            tutor_id: tutorData.id,
            day_of_week: DAY_MAP[s.day] ?? 1,
            start_time: `${start}:00`,
            end_time: `${end}:00`,
            is_available: true
          };
        });

      await supabase.from('schedules').delete().eq('tutor_id', tutorData.id);
      const { error: scheduleError } = await supabase
        .from('schedules')
        .insert(schedulesToInsert);
      if (scheduleError) {
        console.warn('Schedules insert notice (non-fatal):', scheduleError.message);
      }
    }

    // 5. Update application state
    setTutorProfile(profile);
    setAppState('tutor-dashboard');
  };

  const handleLogout = () => {
    localStorage.removeItem('tm_user_session');
    localStorage.removeItem('tm_pending_oauth_role');
    localStorage.removeItem('tm_session_reviews');
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith('tm_messages_')) {
        localStorage.removeItem(key);
      }
    }
    sessionStorage.clear();
    setUser(null);
    setTutorProfile(null);
    setAppState('auth');
    supabase.auth.signOut().catch(() => {});
  };


  if (isAuthLoading) {
    return (
      <div className="min-h-[100dvh] w-full bg-white flex flex-col items-center justify-center p-6">
        <div className="flex flex-col items-center">
          <span className={`text-4xl font-black tracking-tight bg-gradient-to-r from-indigo-600 to-blue-600 bg-clip-text text-transparent mb-4 ${language === 'ar' ? 'font-cairo py-1' : ''}`}>
            {language === 'ar' ? 'علمني' : 'Teach Me'}
          </span>
          <PetalLoader size={48} />
        </div>
      </div>
    );
  }

  let screen: ReactNode;

  if (appState === 'auth') {
    screen = <AuthScreen onAuth={handleAuth} language={language} onChangeLanguage={setLanguage} initialBanner={initialAuthBanner} />;
  } else if (appState === 'tutor-register' && user) {
    screen = (
      <Suspense fallback={<RouteFallback language={language} />}>
        <TutorRegisterScreen
          user={user}
          onBack={handleLogout}
          onComplete={handleTutorComplete}
          language={language}
        />
      </Suspense>
    );
  } else if (appState === 'tutor-dashboard' && user) {
    screen = (
      <Suspense fallback={<RouteFallback language={language} />}>
        <TutorDashboard
          user={user}
          profile={tutorProfile}
          onLogout={handleLogout}
          onEditProfile={() => {}}
          language={language}
          onChangeLanguage={setLanguage}
        />
      </Suspense>
    );
  } else if (appState === 'student-app' && user) {
    screen = (
      <Suspense fallback={<RouteFallback language={language} />}>
        <StudentApp
          user={user}
          onLogout={handleLogout}
          language={language}
          onChangeLanguage={setLanguage}
          onOpenSetPassword={() => setIsSetPasswordOpen(true)}
          initialRoomId={pendingRoomId}
          onConsumeInitialRoom={() => {
            setPendingRoomId(null);
            sessionStorage.removeItem('tm_pending_room_id');
            if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
              window.history.replaceState(null, '', window.location.pathname);
            }
          }}
        />
      </Suspense>
    );
  } else if (appState === 'admin-verify' && user && user.role === 'admin') {
    screen = (
      <Suspense fallback={<RouteFallback language={language} />}>
        <AdminOtpGate
          user={user}
          language={language}
          onVerified={() => setAppState('admin-dashboard')}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  } else if (appState === 'admin-dashboard' && user) {
    screen = user.role !== 'admin' ? (
      <Suspense fallback={<RouteFallback language={language} />}>
        <StudentApp
          user={user}
          onLogout={handleLogout}
          language={language}
          onChangeLanguage={setLanguage}
          onOpenSetPassword={() => setIsSetPasswordOpen(true)}
        />
      </Suspense>
    ) : (
      <Suspense fallback={<RouteFallback language={language} />}>
        <AdminDashboard
          user={user}
          onLogout={handleLogout}
          language={language}
          onChangeLanguage={setLanguage}
        />
      </Suspense>
    );
  } else {
    screen = <AuthScreen onAuth={handleAuth} language={language} onChangeLanguage={setLanguage} initialBanner={initialAuthBanner} />;
  }

  return (
    <>
      <div key={appState} className="animate-fade-in">
        {screen}
      </div>
      {previewIntroOverlay && appState !== 'student-app' ? (
        <Suspense fallback={null}>
          <StudentWelcomeIntro
            tutors={[]}
            language={language}
            onChangeLanguage={setLanguage}
            onContinue={() => {
              setPreviewIntroOverlay(false);
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('previewIntro');
                window.history.replaceState({}, '', url.pathname + url.search + url.hash);
              } catch {}
            }}
          />
        </Suspense>
      ) : null}
      {isSetPasswordOpen ? (
        <Suspense fallback={null}>
          <SetPasswordModal
            isOpen={isSetPasswordOpen}
            onClose={() => setIsSetPasswordOpen(false)}
            language={language}
          />
        </Suspense>
      ) : null}
    </>
  );

}
