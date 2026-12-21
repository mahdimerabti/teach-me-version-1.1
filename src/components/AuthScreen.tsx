import { useState, useEffect, useRef, useCallback } from 'react';
import { makeT } from '../i18n';
import { CircleNotch, CheckCircle, Warning, Globe, CaretDown, Check } from '@phosphor-icons/react';
import { supabase, authLog } from '../lib/supabase';
import { isAndroidNative, performAndroidGoogleSignIn, getSafeRedirectUrl, checkGoogleProviderEnabled } from '../lib/androidAuth';
import { validatePasswordStrength } from '../lib/security';
import { pushBackHistoryState, useBackHandler } from '../lib/backNavigation';
import OtpVerifyStep from './OtpVerifyStep';
import { MorphButton, Shake } from './motion';

type Role = 'student' | 'tutor' | 'admin';
type AuthMode = 'welcome' | 'login' | 'register' | 'forgot';

interface AuthScreenProps {
  onAuth: (user: { name: string; email: string; role: Role; id: string }) => void;
  language: 'en' | 'ar' | 'fr';
  onChangeLanguage: (lang: 'en' | 'ar' | 'fr') => void;
  initialBanner?: { type: 'success' | 'error' | 'warning'; message: string } | null;
}

export default function AuthScreen({ onAuth, language, onChangeLanguage, initialBanner }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(() => (initialBanner?.message ? 'login' : 'welcome'));
  const [role, setRole] = useState<Role>('student');
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorShakeKey, setErrorShakeKey] = useState(0);
  const [successInfo, setSuccessInfo] = useState('');
  const [showResendVerification, setShowResendVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [showOtpVerify, setShowOtpVerify] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langPickerRef = useRef<HTMLDivElement>(null);
  const failedAttemptsRef = useRef<number>(0);
  const lockoutUntilRef = useRef<number>(0);

  const t = makeT(language);

  useEffect(() => {
    if (error) {
      setErrorShakeKey((k) => k + 1);
    }
  }, [error]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (langPickerRef.current && !langPickerRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    if (initialBanner?.message) {
      setMode('login');
      if (initialBanner.type === 'error' || initialBanner.type === 'warning') {
        setError(initialBanner.message);
        if (initialBanner.type === 'warning') {
          setShowResendVerification(true);
        }
      } else {
        setSuccessInfo(initialBanner.message);
      }
    }
  }, [initialBanner]);

  const handleResendVerification = async () => {
    const trimmedEmail = form.email.trim();
    if (!trimmedEmail) {
      setError(
        t(
          'Please enter your email address first',
          'يرجى إدخال بريدك الإلكتروني أولاً',
          'Veuillez d\'abord saisir votre adresse e-mail'
        )
      );
      return;
    }
    setResendingVerification(true);
    setError('');
    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: trimmedEmail,
        options: { emailRedirectTo: getSafeRedirectUrl() }
      });
      if (resendErr) throw resendErr;
      setSuccessInfo(
        t(
          'Verification code resent! Please check your inbox and spam folder.',
          'تمت إعادة إرسال رمز التحقق! يرجى التحقق من صندوق الوارد والبريد العشوائي.',
          'Code de vérification renvoyé ! Vérifiez votre boîte de réception et vos spams.'
        )
      );
    } catch (err: any) {
      setError(
        err?.message ||
          t(
            'Could not resend verification email. Please try again shortly.',
            'تعذرت إعادة إرسال رسالة التفعيل. يرجى المحاولة بعد قليل.',
            'Impossible de renvoyer l\'e-mail de vérification. Réessayez plus tard.'
          )
      );
    } finally {
      setResendingVerification(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setShowResendVerification(false);
    const trimmedEmail = form.email.trim();
    const inputPassword = form.password.trim();

    if (!trimmedEmail) {
      setError(t('Please enter your email address', 'يرجى إدخال البريد الإلكتروني'));
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      setSuccessInfo('');
      try {
        const redirectUri = getSafeRedirectUrl();
        authLog(`Sending password reset link for ${trimmedEmail} with redirect: ${redirectUri}`);
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
          redirectTo: redirectUri
        });
        if (resetErr) throw resetErr;
        setSuccessInfo(t(
          'Password reset link sent to your email! Please check your inbox.',
          'تم إرسال رابط إعادة ضبط كلمة المرور إلى بريدك! تفقد صندوق الوارد.',
          'Le lien de réinitialisation a été envoyé à votre adresse e-mail!'
        ));
      } catch (err: any) {
        setError(err.message || t('Failed to send reset link', 'فشل إرسال رابط الضبط'));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!inputPassword) {
      setError(t('Please fill all fields', 'يرجى ملء جميع الحقول'));
      return;
    }
    if (Date.now() < lockoutUntilRef.current) {
      const waitSec = Math.ceil((lockoutUntilRef.current - Date.now()) / 1000);
      setError(
        t(
          `Too many failed attempts. Please wait ${waitSec}s before trying again.`,
          `محاولات فاشلة كثيرة. يرجى الانتظار ${waitSec} ثانية قبل المحاولة مجدداً.`,
          `Trop de tentatives échouées. Veuillez patienter ${waitSec}s.`
        )
      );
      return;
    }
    if (mode === 'register' && !form.name.trim()) {
      setError(t('Please enter your name', 'يرجى إدخال اسمك'));
      return;
    }
    if (mode === 'register') {
      const strength = validatePasswordStrength(form.password);
      if (!strength.valid) {
        setError(
          strength.reason === 'long'
            ? t('Password must not exceed 128 characters', 'كلمة المرور يجب ألا تتجاوز 128 حرفاً')
            : t(
              'Password must be at least 8 characters and include letters and numbers',
              'كلمة المرور يجب أن تتكون من 8 أحرف على الأقل وتحتوي على حروف وأرقام',
              'Le mot de passe doit contenir au moins 8 caractères (lettres et chiffres)'
            )
        );
        return;
      }
    } else if (inputPassword.length < 6 || inputPassword.length > 128) {
      setError(t('Password must be at least 6 characters long', 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'));
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const createdRole: 'student' | 'tutor' = role === 'tutor' ? 'tutor' : 'student';

        setSuccessInfo('');

        const defaultName = (form.name.trim() || trimmedEmail.split('@')[0]).slice(0, 100);
        let userId = '';

        let activeSession: any = null;

        const redirectUri = getSafeRedirectUrl();
        const { data: signUpData, error: authError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password: form.password,
          options: {
            emailRedirectTo: redirectUri,
            data: {
              full_name: defaultName,
              role: createdRole
            }
          }
        });

        if (authError) {
          const lowerMsg = (authError.message || '').toLowerCase();
          if (lowerMsg.includes('already registered') || lowerMsg.includes('already exists')) {
            throw new Error(
              t(
                'An account with this email already exists. Please sign in with your password.',
                'هناك حساب مسجل بهذا البريد بالفعل. يرجى تسجيل الدخول بكتابة كلمة المرور.',
                'Un compte avec cet e-mail existe déjà. Veuillez vous connecter.'
              )
            );
          }
          throw authError;
        }

        // Supabase returns empty identities when email confirmation is enabled and the email is already registered
        if (signUpData?.user && Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
          throw new Error(
            t(
              'An account with this email already exists. Please sign in or reset your password.',
              'هناك حساب مسجل بهذا البريد بالفعل. يرجى تسجيل الدخول أو إعادة تعيين كلمة المرور.',
              'Un compte avec cet e-mail existe déjà. Veuillez vous connecter ou réinitialiser votre mot de passe.'
            )
          );
        }

        if (signUpData?.user) {
          userId = signUpData.user.id;
          activeSession = signUpData.session || null;
        }

        const activeId = userId || signUpData?.user?.id || '';

        if (!activeSession) {
          setSuccessInfo(
            t(
              'We sent an 8-digit verification code to your email. Enter it below to activate your account.',
              'أرسلنا رمز تحقق مكوّناً من 8 أرقام إلى بريدك الإلكتروني. أدخله بالأسفل لتفعيل حسابك.',
              'Nous avons envoyé un code de vérification à 8 chiffres à votre e-mail. Saisissez-le ci-dessous.'
            )
          );
          setShowResendVerification(true);
          setShowOtpVerify(true);
          setLoading(false);
          return;
        }

        if (activeId) {
          try {
            await supabase.from('profiles').upsert(
              {
                user_id: activeId,
                full_name: defaultName,
                role: createdRole
              },
              { onConflict: 'user_id' }
            );
          } catch (_) { }

          if (createdRole === 'tutor') {
            try {
              await supabase.from('tutors').upsert(
                {
                  user_id: activeId,
                  name: defaultName,
                  name_ar: defaultName,
                  email: trimmedEmail,
                  status: 'pending',
                  is_verified: false
                },
                { onConflict: 'user_id', ignoreDuplicates: true }
              );
            } catch (_) { }
          }
        }

        const newUser = {
          name: defaultName,
          email: trimmedEmail,
          role: createdRole,
          id: activeId
        };

        localStorage.setItem('tm_user_session', JSON.stringify(newUser));
        onAuth(newUser);
        setLoading(false);
        return;
      } else {
        const isRoleAdmin = role === 'admin';

        if (isRoleAdmin) {
          const withTimeout = <T,>(p: PromiseLike<T>, ms = 10000): Promise<T> =>
            Promise.race([
              Promise.resolve(p),
              new Promise<never>((_, reject) =>
                setTimeout(
                  () => reject(new Error(t('Sign-in timed out. Please try again.', 'انتهت مهلة تسجيل الدخول. يرجى المحاولة مرة أخرى.'))),
                  ms
                )
              )
            ]);

          const { data: authData, error: adminAuthError } = await withTimeout(
            supabase.auth.signInWithPassword({
              email: trimmedEmail,
              password: form.password
            }),
            10000
          );

          if (adminAuthError || !authData?.user || !authData?.session) {
            throw new Error(
              adminAuthError?.message ||
              t(
                'Admin sign-in failed. Please verify your admin credentials and database setup.',
                'فشل تسجيل دخول المشرف. يرجى التحقق من بيانات المشرف وإعداد قاعدة البيانات.'
              )
            );
          }

          const adminId = authData.user.id;
          const adminFullName = authData.user.user_metadata?.full_name || 'System Administrator';

          // Server-authoritative role verification from public.profiles (never trust client email matching)
          let verifiedRole: Role = 'student';
          try {
            const { data: prof } = await withTimeout(
              supabase
                .from('profiles')
                .select('full_name, role')
                .eq('user_id', adminId)
                .maybeSingle(),
              4000
            );
            if (prof?.role === 'admin') {
              verifiedRole = 'admin';
            }
          } catch (_) { }

          if (verifiedRole !== 'admin') {
            await supabase.auth.signOut().catch(() => { });
            throw new Error(
              t(
                'This account does not have administrator privileges.',
                'هذا الحساب لا يملك صلاحيات المشرف.'
              )
            );
          }

          failedAttemptsRef.current = 0;
          const adminUser = {
            name: adminFullName,
            email: authData.user.email || trimmedEmail,
            role: 'admin' as Role,
            id: adminId
          };
          localStorage.setItem('tm_user_session', JSON.stringify(adminUser));
          onAuth(adminUser);
          setLoading(false);
          return;
        }

        // Standard user / Supabase authentication
        const { data, error: authError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password: form.password
        });

        if (authError) throw authError;
        if (!data.user) throw new Error(t('User not found', 'المستخدم غير موجود', 'Utilisateur non trouvé'));

        let profile: any = null;
        let profErr: any = null;
        let isAdminRpc = false;
        try {
          const [profRes, adminRes] = await Promise.all([
            supabase
              .from('profiles')
              .select('full_name, role')
              .eq('user_id', data.user.id)
              .maybeSingle(),
            supabase.rpc('is_admin')
          ]);
          profile = profRes.data;
          profErr = profRes.error;
          isAdminRpc = adminRes.data === true;
        } catch (e) {
          profErr = e;
        }

        const isServerAdmin =
          profile?.role === 'admin' ||
          isAdminRpc ||
          data.user.app_metadata?.role === 'admin';

        const safeFallbackRole: Role = role === 'tutor' ? 'tutor' : 'student';
        const metaRole = data.user.user_metadata?.role;
        const resolvedFallbackRole: Role =
          metaRole === 'tutor' || metaRole === 'student' ? metaRole : safeFallbackRole;
        const userRole: Role = isServerAdmin
          ? 'admin'
          : ((profile?.role as Role) || resolvedFallbackRole);

        if (!profErr && !profile && !isServerAdmin) {
          const defaultName = (data.user.user_metadata?.full_name || trimmedEmail.split('@')[0]).slice(0, 100);
          try {
            await supabase.from('profiles').upsert(
              {
                user_id: data.user.id,
                full_name: defaultName,
                role: userRole
              },
              { onConflict: 'user_id' }
            );
          } catch (_) { }
          profile = { full_name: defaultName, role: userRole };
        }

        failedAttemptsRef.current = 0;
        const authenticatedUser = {
          name: profile?.full_name || (data.user.user_metadata?.full_name || trimmedEmail.split('@')[0]).slice(0, 100),
          email: trimmedEmail,
          role: userRole,
          id: data.user.id
        };
        localStorage.setItem('tm_user_session', JSON.stringify(authenticatedUser));
        onAuth(authenticatedUser);
      }
    } catch (err: any) {
      failedAttemptsRef.current += 1;
      if (failedAttemptsRef.current >= 5) {
        lockoutUntilRef.current = Date.now() + 30_000;
        failedAttemptsRef.current = 0;
      }

      let msg = err.message || t('Authentication failed', 'فشل عملية المصادقة', 'Échec de l\'authentification');

      if (err.message === 'Invalid login credentials') {
        msg = t(
          'Invalid email or password. Please try again.',
          'البريد الإلكتروني أو كلمة المرور غير صالحة. يرجى المحاولة مرة أخرى.',
          'E-mail ou mot de passe incorrect. Veuillez réessayer.'
        );
      } else if (err.message?.toLowerCase().includes('email not confirmed')) {
        setShowResendVerification(true);
        msg = t(
          'Email not confirmed. Please check your inbox for the confirmation link.',
          'البريد الإلكتروني غير مؤكد. يرجى مراجعة صندوق البريد لرابط التأكيد.',
          'Veuillez confirmer votre adresse e-mail.'
        );
      } else if (err.message?.toLowerCase().includes('error sending confirmation email') || err.message?.toLowerCase().includes('error sending')) {
        msg = t(
          'We could not send the confirmation email right now. Please try again shortly or sign in with Google.',
          'تعذر إرسال رسالة التأكيد حاليا. يرجى المحاولة بعد قليل أو استخدام تسجيل الدخول بجوجل.',
          'Impossible d\'envoyer l\'e-mail de confirmation pour le moment. Réessayez plus tard ou continuez avec Google.'
        );
      } else if (err.message?.toLowerCase().includes('rate limit') || err.status === 429) {
        msg = t(
          'Too many attempts. Please wait a minute and try again.',
          'محاولات كثيرة متتالية. يرجى الانتظار دقيقة والمحاولة مرة أخرى.',
          'Trop de tentatives. Veuillez patienter une minute avant de réessayer.'
        );
      } else if (err.message?.toLowerCase().includes('failed to fetch') || err.name === 'TypeError') {
        msg = t(
          'Unable to connect to the authentication server. Please check your internet connection and try again.',
          'تعذر الاتصال بخادم المصادقة. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.',
          'Impossible de joindre le serveur d\'authentification. Vérifiez votre connexion Internet.'
        );
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    authLog(`User clicked Google Sign-In with role: ${role}`);
    localStorage.setItem('tm_pending_oauth_role', role);
    try {
      if (isAndroidNative()) {
        authLog('Android native detected. Delegating to performAndroidGoogleSignIn');
        const result = await performAndroidGoogleSignIn(role);
        if (!result.success && result.error) {
          setError(t(
            `Google Sign-In failed on Android: ${result.error}`,
            `فشل تسجيل الدخول بجوجل على الأندرويد: ${result.error}`,
            `Échec de la connexion Google sur Android: ${result.error}`
          ));
        }
        return;
      }

      const providerStatus = await checkGoogleProviderEnabled();
      if (!providerStatus.enabled) {
        setError(t(
          'Google Sign-In is not enabled yet in Supabase (Authentication → Providers → Google). Please enable it with your Google OAuth Client ID and Secret.',
          'تسجيل الدخول عبر جوجل غير مفعّل بعد في إعدادات Supabase (Authentication → Providers → Google). يرجى تفعيله أولاً.',
          'La connexion Google n\'est pas encore activée dans Supabase (Authentication → Providers → Google).'
        ));
        return;
      }

      const redirectUri = getSafeRedirectUrl();
      authLog(`Initiating web signInWithOAuth to redirectUri: ${redirectUri}`);

      const { error: googleError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUri,
          queryParams: {
            prompt: 'select_account',
            access_type: 'offline'
          }
        }
      });

      if (googleError) {
        authLog(`Web signInWithOAuth returned error: ${googleError.message}`);
        throw googleError;
      }
    } catch (err: any) {
      authLog(`Google Sign-In caught exception: ${err.message}`);
      setError(t(
        `Google Sign-In error: ${err.message}`,
        `خطأ في تسجيل الدخول عبر جوجل: ${err.message}`,
        `Erreur de connexion Google: ${err.message}`
      ));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = useCallback(async (rawCode: string) => {
    const trimmedEmail = form.email.trim();
    const token = rawCode.trim().replace(/\D/g, '');
    if (token.length < 8) {
      setError(
        t(
          'Please enter the 8-digit verification code',
          'يرجى إدخال رمز التحقق المكوّن من 8 أرقام',
          'Veuillez saisir le code de vérification à 8 chiffres'
        )
      );
      return;
    }

    setError('');
    setLoading(true);
    try {
      const { data: verifyData, error: verifyErr } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token,
        type: 'signup'
      });
      if (verifyErr) throw verifyErr;

      const user = verifyData?.user;
      if (!user) {
        throw new Error(
          t(
            'Verification failed. Please request a new code.',
            'فشل التحقق. يرجى طلب رمز جديد.',
            'Échec de la vérification. Veuillez demander un nouveau code.'
          )
        );
      }

      const createdRole: Role = role === 'tutor' ? 'tutor' : 'student';
      const defaultName = (
        form.name.trim() ||
        user.user_metadata?.full_name ||
        trimmedEmail.split('@')[0]
      ).slice(0, 100);

      try {
        await supabase.from('profiles').upsert(
          { user_id: user.id, full_name: defaultName, role: createdRole },
          { onConflict: 'user_id' }
        );
      } catch (_) { }

      if (createdRole === 'tutor') {
        try {
          await supabase.from('tutors').upsert(
            {
              user_id: user.id,
              name: defaultName,
              name_ar: defaultName,
              email: trimmedEmail,
              status: 'pending',
              is_verified: false
            },
            { onConflict: 'user_id', ignoreDuplicates: true }
          );
        } catch (_) { }
      }

      const newUser = { name: defaultName, email: trimmedEmail, role: createdRole, id: user.id };
      localStorage.setItem('tm_user_session', JSON.stringify(newUser));
      setShowOtpVerify(false);
      onAuth(newUser);
    } catch (err: any) {
      setSuccessInfo('');
      const lowerMsg = (err?.message || '').toLowerCase();
      if (lowerMsg.includes('expired') || lowerMsg.includes('invalid') || lowerMsg.includes('token')) {
        setError(
          t(
            'Invalid or expired code. Please check it or resend a new code.',
            'الرمز غير صحيح أو منتهي الصلاحية. تأكد منه أو أعد إرسال رمز جديد.',
            'Code invalide ou expiré. Vérifiez-le ou demandez un nouveau code.'
          )
        );
      } else {
        setError(err?.message || t('Verification failed', 'فشل التحقق', 'Échec de la vérification'));
      }
    } finally {
      setLoading(false);
    }
  }, [form.email, form.name, role, onAuth, t]);

  const switchMode = (next: AuthMode, fromBack = false) => {
    if (!fromBack && next !== 'welcome' && next !== mode) {
      pushBackHistoryState(`auth-${next}`);
    }
    setMode(next);
    setError('');
    setSuccessInfo('');
    setShowResendVerification(false);
    setShowOtpVerify(false);
  };

  useBackHandler(() => {
    if (showOtpVerify) {
      setShowOtpVerify(false);
      setError('');
      setSuccessInfo('');
      return true;
    }
    if (mode === 'forgot') {
      switchMode('login', true);
      return true;
    }
    if (mode === 'login' || mode === 'register') {
      switchMode('welcome', true);
      return true;
    }
    return false;
  }, mode !== 'welcome' || showOtpVerify);

  const AnimatedEyeIcon = (
    <svg
      className="overflow-visible"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path className="tm-eye-lid" d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
      <circle className="tm-eye-pupil" cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      <line className="tm-eye-slash" x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );

  const desktopBrandShowcase = (
    <aside
      aria-hidden="false"
      className="hidden lg:flex lg:w-[48%] xl:w-[46%] shrink-0 lg:p-4 xl:p-5 lg:bg-[var(--tm-surface)]"
    >
      <div
        className="relative w-full min-h-full rounded-[28px] overflow-hidden flex flex-col justify-between p-10 xl:p-12 text-white select-none"
        style={{
          background:
            'radial-gradient(circle at 80% 18%, #93C5FD 0%, rgba(96, 165, 250, 0.32) 34%, transparent 62%), ' +
            'radial-gradient(circle at 18% 85%, #091747 0%, #0F256E 44%, transparent 74%), ' +
            'linear-gradient(145deg, #091747 0%, #1D4ED8 54%, #2563EB 100%)',
        }}
      >
        {/* Top spacer for vertical optical balance */}
        <div className="h-4 shrink-0" aria-hidden="true" />

        {/* Centered Large White Brand Symbol Only (Soft Luminous Glow) */}
        <div className="relative z-10 flex-1 flex items-center justify-center py-6">
          <img
            src="/brand/teach-me-symbol-white.svg"
            alt="Teach Me"
            className="w-[180px] xl:w-[210px] h-auto block drop-shadow-[0_0_48px_rgba(255,255,255,0.30)]"
          />
        </div>

        {/* Clean Centered Eyebrow Pill & Editorial Headline */}
        <div className="relative z-10 text-center max-w-[420px] mx-auto pb-2">
          <span className="inline-flex items-center justify-center px-4 py-1 rounded-full bg-white/10 border border-white/25 backdrop-blur-sm text-xs font-medium text-white/95 mb-4">
            {mode === 'forgot'
              ? t('Account recovery', 'استعادة الحساب', 'Récupération du compte')
              : t('Live online tutoring', 'دروس خصوصية مباشرة', 'Cours particuliers en direct')}
          </span>
          <h2 className="text-[26px] xl:text-[28px] font-bold leading-[1.35] tracking-tight text-white text-balance">
            {mode === 'forgot'
              ? t(
                  'Get back into your learning hub securely.',
                  'استعد الوصول إلى حسابك التعليمي بأمان.',
                  'Retrouvez l’accès à votre espace en toute sécurité.'
                )
              : t(
                  'Your personal hub for live learning with verified tutors.',
                  'مساحتك للتعلّم المباشر مع أفضل الأساتذة المعتمدين.',
                  'Votre espace pour apprendre en direct avec des professeurs vérifiés.'
                )}
          </h2>
        </div>
      </div>
    </aside>
  );

  const desktopLanguageSwitcher = (
    <div className="hidden lg:block absolute top-6 end-6 z-20">
      <div
        dir="ltr"
        role="group"
        aria-label={t('Select language', 'اختر اللغة', 'Choisir la langue')}
        className="inline-flex items-center gap-0.5 p-1 rounded-full bg-[var(--tm-canvas)] border border-[var(--tm-border)]"
      >
        {(
          [
            { code: 'ar', label: 'AR' },
            { code: 'en', label: 'EN' },
            { code: 'fr', label: 'FR' },
          ] as const
        ).map((item) => {
          const isSelected = language === item.code;
          return (
            <button
              key={item.code}
              type="button"
              onClick={() => onChangeLanguage(item.code)}
              aria-pressed={isSelected}
              className={`h-7 px-2.5 rounded-full text-[11px] font-bold tracking-wide transition-colors duration-150 active:scale-[0.97] select-none ${
                isSelected
                  ? 'bg-[var(--tm-surface)] text-[#2563EB] shadow-xs'
                  : 'text-[var(--tm-ink-muted)] hover:text-[var(--tm-ink)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (mode === 'welcome') {
    return (
      <div className="min-h-[100dvh] w-full tm-auth-shell bg-[#F3F7FF] lg:bg-[var(--tm-surface)] relative overflow-hidden flex flex-col lg:flex-row">
        <div className="tm-auth-welcome-wave lg:hidden absolute inset-x-0 top-0 h-[56%] z-[1]" />

        {/* Desktop Visual Brand Showcase Side (>= 1024px) */}
        {desktopBrandShowcase}

        {/* Top-Right Compact Animated Language Picker (Mobile Only — Synced with Phone Safe Area) */}
        <div dir="ltr" className="lg:hidden relative z-[20] pt-[max(1rem,env(safe-area-inset-top))] px-5 flex justify-end">
          <div ref={langPickerRef} className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen((open) => !open)}
              aria-haspopup="listbox"
              aria-expanded={langMenuOpen}
              aria-label={t('Language', 'اللغة', 'Langue')}
              className="tm-lang-trigger h-10 px-3.5 rounded-full bg-white/18 border border-white/35 backdrop-blur-md text-white inline-flex items-center gap-2 shadow-[0_6px_18px_rgba(9,23,71,0.14)] select-none"
            >
              <Globe size={17} weight="regular" className="shrink-0 text-white" />
              <span className="text-xs font-bold tracking-wide leading-none">{language.toUpperCase()}</span>
              <CaretDown
                size={13}
                weight="bold"
                data-open={langMenuOpen}
                className="tm-lang-caret shrink-0 text-white/90"
              />
            </button>

            <div
              role="listbox"
              aria-label={t('Select language', 'اختر اللغة', 'Choisir la langue')}
              aria-hidden={!langMenuOpen}
              data-open={langMenuOpen}
              className="tm-lang-menu absolute right-0 top-[calc(100%+8px)] w-[162px] rounded-[20px] bg-white/96 backdrop-blur-xl border border-[#091747]/10 shadow-[0_16px_38px_rgba(9,23,71,0.20)] p-1.5"
            >
              {(
                [
                  { code: 'ar', native: 'العربية' },
                  { code: 'en', native: 'English' },
                  { code: 'fr', native: 'Français' },
                ] as const
              ).map((item) => {
                const isSelected = language === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    tabIndex={langMenuOpen ? 0 : -1}
                    onClick={() => {
                      onChangeLanguage(item.code);
                      setLangMenuOpen(false);
                    }}
                    className={`tm-lang-option w-full h-10 px-3 rounded-[14px] flex items-center justify-between gap-2 text-xs font-bold select-none ${
                      isSelected ? 'bg-[#E6F0FF] text-[#2563EB]' : 'text-[#091747]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-[10.5px] font-extrabold opacity-65 w-5 text-left">
                        {item.code.toUpperCase()}
                      </span>
                      <span className="truncate">{item.native}</span>
                    </span>
                    {isSelected && <Check size={15} weight="bold" className="text-[#2563EB] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Official Stacked White Logo on Teach Blue (Mobile Only) */}
        <div className="lg:hidden relative z-[2] flex-1 flex items-center justify-center px-8 pb-6">
          <img
            src="/brand/teach-me-stacked-reversed.svg"
            alt="Teach Me"
            className="w-[172px] h-auto select-none"
          />
        </div>

        {/* Elevated Frosted Glassmorphism Welcome Sheet (Mobile) / Focused Right Panel (Desktop >= 1024px) */}
        <div className="tm-auth-glass-sheet relative z-[3] -mt-8 rounded-t-[36px] px-7 pt-5 pb-[max(2.25rem,env(safe-area-inset-bottom))] flex flex-col lg:flex-1 lg:mt-0 lg:rounded-none lg:bg-[var(--tm-surface)]! lg:backdrop-blur-none! lg:border-t-0! lg:shadow-none! lg:items-center lg:justify-center lg:px-10 xl:px-16 lg:py-8">
          {desktopLanguageSwitcher}
          <div className="w-full lg:max-w-[420px] flex flex-col">
            <div className="lg:hidden w-10 h-1 rounded-full bg-slate-900/15 mx-auto mb-6" />
            <img
              src="/brand/teach-me-horizontal.svg"
              alt="Teach Me"
              className="hidden lg:block h-11 w-auto mx-auto mb-6 select-none dark:hidden"
            />
            <img
              src="/brand/teach-me-horizontal-reversed.svg"
              alt="Teach Me"
              className="hidden dark:lg:block h-11 w-auto mx-auto mb-6 select-none"
            />
            <h1 className="text-[26px] lg:text-[28px] font-extrabold leading-[1.3] text-[#091747] lg:text-[var(--tm-ink)] text-center mb-7 lg:mb-2">
              {t('Welcome to Teach Me', 'مرحباً بك في علمني', 'Bienvenue sur Teach Me')}
            </h1>
            <p className="hidden lg:block text-sm text-[var(--tm-ink-muted)] text-center leading-relaxed mb-7">
              {t(
                'Connect with top tutors for live 1-on-1 lessons, interactive schedules, and personalized learning.',
                'تواصل مع نخبة الأساتذة لحصص مباشرة فردية، جداول مرنة وتعلّم مخصص يناسب مستواك.',
                'Connectez-vous avec les meilleurs professeurs pour des cours particuliers en direct et un suivi personnalisé.'
              )}
            </p>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="w-full h-[54px] lg:h-[46px] rounded-full lg:rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-base lg:text-sm font-bold shadow-[0_10px_24px_rgba(37,99,235,0.28)] tm-pressable select-none"
            >
              {t('Get Started', 'ابدأ الآن', 'Commencer')}
            </button>
            <div className="mt-5 lg:mt-6 text-center text-[15px] lg:text-sm font-medium text-slate-600 lg:text-[var(--tm-ink-muted)]">
              {t('Have an account?', 'لديك حساب؟', 'Déjà un compte ?')}{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-[#2563EB] font-bold hover:text-[#1D4ED8] py-1 px-1 tm-pressable select-none"
              >
                {t('Sign In', 'تسجيل الدخول', 'Connexion')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full tm-auth-shell bg-[#F3F7FF] lg:bg-[var(--tm-surface)] relative overflow-hidden flex flex-col lg:flex-row">
        {/* Desktop Visual Brand Showcase Side (>= 1024px) */}
        {desktopBrandShowcase}

        {/* Soft Blue Top Curve + Glowing Orb behind Glass Sheet (Mobile Only — Zero Purple) */}
        <div className="tm-auth-top-curve lg:hidden absolute -top-16 -start-10 w-[300px] h-[230px] opacity-95 z-[1] pointer-events-none" />
        <div className="tm-auth-orb lg:hidden absolute top-[128px] left-1/2 -translate-x-1/2 w-[148px] h-[148px] rounded-full z-[1] pointer-events-none" />

        {/* Clean Top Header (Mobile Only — Compact Back Button) */}
        <div className="lg:hidden relative z-[4] pt-[max(1rem,env(safe-area-inset-top))] px-6 h-[152px] flex flex-col justify-between shrink-0">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                if (showOtpVerify) {
                  setShowOtpVerify(false);
                  setError('');
                  setSuccessInfo('');
                } else {
                  switchMode(mode === 'forgot' ? 'login' : 'welcome', true);
                }
              }}
              aria-label={t('Back', 'رجوع', 'Retour')}
              className="w-9 h-9 rounded-full border border-white/40 bg-white/20 hover:bg-white/30 backdrop-blur-md text-white inline-flex items-center justify-center tm-pressable select-none"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className={language === 'ar' ? 'rotate-180' : ''}
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          </div>
        </div>

        {/* Elevated Frosted Glassmorphism Form Sheet (Mobile) / Centered Form Side (Desktop >= 1024px) */}
        <div
          key={mode}
          className="tm-auth-glass-sheet tm-sheet-rise relative z-[3] flex-1 mt-2 rounded-t-[36px] px-6 pt-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] flex flex-col lg:mt-0 lg:rounded-none lg:bg-[var(--tm-surface)]! lg:backdrop-blur-none! lg:border-t-0! lg:shadow-none! lg:items-center lg:justify-center lg:px-10 xl:px-16 lg:py-8 lg:overflow-y-auto"
        >
          {desktopLanguageSwitcher}

          <div className="w-full lg:max-w-[420px] flex-1 lg:flex-none flex flex-col">
            <div className="lg:hidden w-10 h-1 rounded-full bg-slate-900/15 mx-auto mb-5" />

            {/* Desktop Centered Brand Logo & Contextual Back */}
            <div className="hidden lg:flex flex-col items-center mb-5 relative">
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => switchMode('login', true)}
                  className="self-start mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-ink-muted)] hover:text-[#2563EB] transition-colors select-none"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={language === 'ar' ? 'rotate-180' : ''}
                  >
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                  <span>{t('Back to Sign In', 'العودة للدخول', 'Retour')}</span>
                </button>
              )}
              <img
                src="/brand/teach-me-horizontal.svg"
                alt="Teach Me"
                className="h-11 w-auto select-none dark:hidden"
              />
              <img
                src="/brand/teach-me-horizontal-reversed.svg"
                alt="Teach Me"
                className="hidden dark:block h-11 w-auto select-none"
              />
            </div>

            <h1 className="text-[28px] lg:text-[26px] font-extrabold leading-tight text-[#0F172A] lg:text-[var(--tm-ink)] mb-5 lg:mb-1.5 text-start lg:text-center">
              {showOtpVerify
                ? t('Verify Email', 'تأكيد البريد الإلكتروني', 'Vérifier l\'e-mail')
                : mode === 'login'
                  ? t('Sign In', 'تسجيل الدخول', 'Connexion')
                  : mode === 'register'
                    ? t('Sign Up', 'إنشاء حساب', 'Inscription')
                    : t('Reset Password', 'استعادة كلمة المرور', 'Mot de passe oublié')}
            </h1>

            <p className="hidden lg:block text-sm text-[var(--tm-ink-muted)] text-center mb-6">
              {showOtpVerify
                ? t(
                    'Enter the 8-digit code we sent to your email to continue.',
                    'أدخل الرمز المكوّن من 8 أرقام المرسل إلى بريدك للمتابعة.',
                    'Saisissez le code à 8 chiffres envoyé à votre e-mail pour continuer.'
                  )
                : mode === 'login'
                ? t(
                    'Enter your credentials to access your lessons and messages.',
                    'أدخل بياناتك للوصول إلى حصصك ورسائلك.',
                    'Entrez vos identifiants pour accéder à vos cours et messages.'
                  )
                : mode === 'register'
                  ? t(
                      'Create your Teach Me account and start learning or teaching.',
                      'أنشئ حسابك على علمني وابدأ رحلة التعلّم أو التدريس.',
                      'Créez votre compte Teach Me pour commencer à apprendre ou enseigner.'
                    )
                  : t(
                      'Enter your email and we will send you a password reset link.',
                      'أدخل بريدك الإلكتروني وسنرسل لك رابطاً لإعادة ضبط كلمة المرور.',
                      'Entrez votre e-mail pour recevoir un lien de réinitialisation.'
                    )}
            </p>

            {mode !== 'forgot' && !showOtpVerify && (
              <div className="flex bg-[#F5F8FF]/90 dark:lg:bg-slate-800/80 border border-slate-300/60 dark:lg:border-slate-700 p-1 rounded-full lg:rounded-xl mb-5 gap-1">
                <button
                  type="button"
                  aria-pressed={role === 'student'}
                  onClick={() => setRole('student')}
                  className={`flex-1 h-10 lg:h-9 rounded-full lg:rounded-lg text-base lg:text-sm font-bold tm-pressable select-none ${role === 'student'
                    ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.24)]'
                    : 'text-slate-600 lg:text-[var(--tm-ink-muted)] hover:text-[#0F172A] lg:hover:text-[var(--tm-ink)]'
                    }`}
                >
                  {t('Student', 'طالب', 'Étudiant')}
                </button>
                <button
                  type="button"
                  aria-pressed={role === 'tutor'}
                  onClick={() => setRole('tutor')}
                  className={`flex-1 h-10 lg:h-9 rounded-full lg:rounded-lg text-base lg:text-sm font-bold tm-pressable select-none ${role === 'tutor'
                    ? 'bg-[#2563EB] text-white shadow-[0_4px_12px_rgba(37,99,235,0.24)]'
                    : 'text-slate-600 lg:text-[var(--tm-ink-muted)] hover:text-[#0F172A] lg:hover:text-[var(--tm-ink)]'
                    }`}
                >
                  {t('Tutor', 'أستاذ', 'Prof')}
                </button>
              </div>
            )}

            {showOtpVerify ? (
              <OtpVerifyStep
                email={form.email.trim()}
                role={role}
                language={language}
                loading={loading}
                resending={resendingVerification}
                error={error}
                successInfo={successInfo}
                onVerify={handleVerifyOtp}
                onResend={handleResendVerification}
                onClearError={() => setError('')}
                onChangeEmail={() => {
                  setShowOtpVerify(false);
                  setError('');
                  setSuccessInfo('');
                }}
              />
            ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-full-name" className="block text-[15px] lg:text-xs font-semibold text-slate-600 lg:text-[var(--tm-ink-muted)] mb-2 lg:mb-1.5 px-1 lg:px-0">
                    {t('Full Name', 'الاسم الكامل', 'Nom complet')}
                  </label>
                  <input
                    id="auth-full-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder={t('Your full name', 'الاسم الكامل', 'Nom complet')}
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full h-[52px] lg:h-[46px] px-5 lg:px-4 rounded-full lg:rounded-xl border-[1.5px] lg:border border-slate-300/70 lg:border-slate-200 dark:lg:border-slate-700 bg-white/85 lg:bg-[var(--tm-surface)] dark:lg:bg-slate-800/70 text-[#0F172A] lg:text-[var(--tm-ink)] placeholder:text-slate-500 text-base lg:text-sm font-medium focus:outline-none focus:bg-white dark:lg:focus:bg-slate-800 focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 transition-colors"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-[15px] lg:text-xs font-semibold text-slate-600 lg:text-[var(--tm-ink-muted)] mb-2 lg:mb-1.5 px-1 lg:px-0">
                  {t('Email', 'البريد الإلكتروني', 'E-mail')}
                </label>
                <input
                  id="auth-email"
                  name="email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  placeholder="name@email.com"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  className="w-full h-[52px] lg:h-[46px] px-5 lg:px-4 rounded-full lg:rounded-xl border-[1.5px] lg:border border-slate-300/70 lg:border-slate-200 dark:lg:border-slate-700 bg-white/85 lg:bg-[var(--tm-surface)] dark:lg:bg-slate-800/70 text-[#0F172A] lg:text-[var(--tm-ink)] placeholder:text-slate-500 text-base lg:text-sm font-medium text-start focus:outline-none focus:bg-white dark:lg:focus:bg-slate-800 focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 transition-colors"
                />
              </div>

              {mode !== 'forgot' && !showOtpVerify && (
                <div>
                  <label htmlFor="auth-password" className="block text-[15px] lg:text-xs font-semibold text-slate-600 lg:text-[var(--tm-ink-muted)] mb-2 lg:mb-1.5 px-1 lg:px-0">
                    {t('Password', 'كلمة المرور', 'Mot de passe')}
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPass ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder="••••••••"
                      value={form.password}
                      onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                      className="w-full h-[52px] lg:h-[46px] ps-5 lg:ps-4 pe-[52px] lg:pe-[46px] rounded-full lg:rounded-xl border-[1.5px] lg:border border-slate-300/70 lg:border-slate-200 dark:lg:border-slate-700 bg-white/85 lg:bg-[var(--tm-surface)] dark:lg:bg-slate-800/70 text-[#0F172A] lg:text-[var(--tm-ink)] placeholder:text-slate-500 text-base lg:text-sm font-medium focus:outline-none focus:bg-white dark:lg:focus:bg-slate-800 focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(s => !s)}
                      aria-label={showPass ? t('Hide password', 'إخفاء كلمة المرور', 'Masquer le mot de passe') : t('Show password', 'إظهار كلمة المرور', 'Afficher le mot de passe')}
                      className={`absolute end-1.5 top-1/2 -translate-y-1/2 w-11 h-11 lg:w-9 lg:h-9 rounded-full inline-flex items-center justify-center active:scale-90 transition-colors duration-150 select-none ${showPass ? 'tm-eye-open text-[#2563EB]' : 'text-slate-500 hover:text-slate-700 dark:lg:text-slate-400 dark:lg:hover:text-slate-200'
                        }`}
                    >
                      {AnimatedEyeIcon}
                    </button>
                  </div>

                  {mode === 'login' && (
                    <div className="flex items-center justify-between mt-2.5 px-1 lg:px-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rememberMe}
                        onClick={() => setRememberMe(v => !v)}
                        className="inline-flex items-center gap-2 text-sm lg:text-xs font-medium text-slate-600 lg:text-[var(--tm-ink-muted)] py-1 select-none"
                      >
                        <span
                          className={`w-[30px] h-4 rounded-full relative transition-colors duration-150 shrink-0 ${rememberMe ? 'bg-[#2563EB]/25' : 'bg-slate-300 dark:lg:bg-slate-700'
                            }`}
                        >
                          <span
                            className={`absolute top-[2px] start-[2px] w-3 h-3 rounded-full shadow-xs transition-transform duration-200 ease-out ${rememberMe ? 'bg-[#2563EB] ltr:translate-x-[14px] rtl:-translate-x-[14px]' : 'bg-white translate-x-0'
                              }`}
                          />
                        </span>
                        <span>{t('Remember me', 'تذكّرني', 'Se souvenir')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-sm lg:text-xs font-semibold text-slate-600 lg:text-[var(--tm-ink-muted)] hover:text-[#2563EB] py-1 px-0.5 transition-colors select-none"
                      >
                        {t('Forgot password?', 'نسيت كلمة المرور؟', 'Mot de passe oublié ?')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {successInfo && (
                <div role="status" className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl lg:rounded-xl text-sm font-semibold leading-relaxed">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle size={18} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
                    <p className="flex-1 text-start">{successInfo}</p>
                  </div>
                </div>
              )}

              {error && (
                <Shake triggerKey={errorShakeKey}>
                  <div role="alert" className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-2xl lg:rounded-xl text-sm font-medium leading-relaxed">
                    <div className="flex items-start gap-2.5">
                      <Warning size={18} weight="fill" className="text-red-600 shrink-0 mt-0.5" />
                      <p className="flex-1 text-start">{error}</p>
                    </div>
                  </div>
                </Shake>
              )}

              {showResendVerification && (successInfo || error) && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={resendingVerification || loading}
                  className="w-full h-11 px-4 rounded-full lg:rounded-xl border border-[#2563EB]/30 bg-blue-50/80 hover:bg-blue-100/80 text-[#2563EB] text-sm font-bold tm-pressable flex items-center justify-center gap-2 disabled:opacity-60 select-none"
                >
                  {resendingVerification ? (
                    <>
                      <CircleNotch size={16} weight="bold" className="animate-spin" />
                      {t('Sending...', 'جاري الإرسال...', 'Envoi...')}
                    </>
                  ) : (
                    t('Resend verification email', 'إعادة إرسال رابط التفعيل', 'Renvoyer l\'e-mail de vérification')
                  )}
                </button>
              )}

              <div className="pt-2">
                <MorphButton
                  type="submit"
                  state={loading ? 'loading' : 'idle'}
                  heightClass="h-[54px] lg:h-[46px]"
                  loadingLabel={
                    mode === 'login'
                      ? t('Signing in...', 'جاري تسجيل الدخول...', 'Connexion...')
                      : mode === 'forgot'
                        ? t('Sending link...', 'جاري الإرسال...', 'Envoi...')
                        : t('Creating account...', 'جاري إنشاء حساب...', 'Création...')
                  }
                  className={`text-base lg:text-sm ${loading ? '' : 'lg:rounded-xl'}`}
                >
                  {mode === 'login'
                    ? t('Sign In', 'تسجيل الدخول', 'Connexion')
                    : mode === 'forgot'
                      ? t('Send Reset Link', 'إرسال الرابط', 'Envoyer le lien')
                      : t('Sign Up', 'إنشاء حساب', 'Inscription')}
                </MorphButton>
              </div>
            </form>
            )}

            {!showOtpVerify && (mode === 'login' || mode === 'register') && (
              <div className="mt-4">
                <div className="hidden lg:flex items-center gap-3 my-4" aria-hidden="true">
                  <div className="flex-1 h-px bg-[var(--tm-border)]" />
                  <span className="text-xs font-medium text-[var(--tm-ink-muted)]">
                    {t('or continue with', 'أو المتابعة عبر', 'ou continuer avec')}
                  </span>
                  <div className="flex-1 h-px bg-[var(--tm-border)]" />
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={loading}
                  className="w-full h-[52px] lg:h-[46px] px-4 rounded-full lg:rounded-xl border-[1.5px] lg:border border-slate-300/70 lg:border-slate-200 dark:lg:border-slate-700 bg-white/85 lg:bg-[var(--tm-surface)] dark:lg:bg-slate-800/70 hover:bg-white dark:lg:hover:bg-slate-800 text-[#0F172A] lg:text-[var(--tm-ink)] text-base lg:text-sm font-semibold tm-pressable flex items-center justify-center gap-2.5 disabled:opacity-60 select-none"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  {t('Continue with Google', 'المتابعة بجوجل', 'Continuer avec Google')}
                </button>
              </div>
            )}

            <div className="mt-auto lg:mt-6 pt-5 lg:pt-0 text-center text-[15px] lg:text-sm font-medium text-slate-600 lg:text-[var(--tm-ink-muted)]">
              {mode === 'login' ? (
                <>
                  {t('New here?', 'جديد هنا؟', 'Nouveau ici ?')}{' '}
                  <button type="button" onClick={() => switchMode('register')} className="text-[#2563EB] font-bold hover:text-[#1D4ED8] py-1 px-1 select-none">
                    {t('Sign Up', 'إنشاء حساب', 'Inscription')}
                  </button>
                </>
              ) : mode === 'register' ? (
                <>
                  {t('Have an account?', 'لديك حساب؟', 'Déjà un compte ?')}{' '}
                  <button type="button" onClick={() => switchMode('login')} className="text-[#2563EB] font-bold hover:text-[#1D4ED8] py-1 px-1 select-none">
                    {t('Sign In', 'تسجيل الدخول', 'Connexion')}
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => switchMode('login')} className="text-[#2563EB] font-bold hover:text-[#1D4ED8] py-1 px-2 select-none">
                  {t('Back to Sign In', 'العودة للدخول', 'Retour')}
                </button>
              )}
            </div>
          </div>
        </div>
    </div>
  );
}
