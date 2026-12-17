import { useEffect, useRef, useState } from 'react';
import {
  EnvelopeSimpleOpen,
  LockSimple,
  Eye,
  EyeSlash,
  CircleNotch,
  WarningCircle,
  SignOut,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { supabase, supabaseUrl, supabaseAnonKey } from '../lib/supabase';

interface AdminOtpGateProps {
  user: { id: string; name: string; email: string };
  language: 'en' | 'ar' | 'fr';
  onVerified: () => void;
  onLogout: () => void;
}

export const ADMIN_OTP_SESSION_KEY = 'tm_admin_otp_verified_uid';
const ADMIN_OTP_SENT_AT_KEY = 'tm_admin_otp_sent_at_';
const OTP_COOLDOWN_MS = 60_000;
const OTP_LENGTH = 8;

const normalizeDigits = (raw: string): string =>
  raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');

export default function AdminOtpGate({ user, language, onVerified, onLogout }: AdminOtpGateProps) {
  const t = makeT(language);
  const normalizedEmail = user.email.trim().toLowerCase();

  const [mode, setMode] = useState<'otp' | 'password'>('otp');
  const [digits, setDigits] = useState<string[]>(() => Array(OTP_LENGTH).fill(''));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [smtpUnavailable, setSmtpUnavailable] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(() => {
    const raw = sessionStorage.getItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`);
    if (!raw) return 0;
    const rem = Math.ceil((Number(raw) + OTP_COOLDOWN_MS - Date.now()) / 1000);
    return rem > 0 ? rem : 0;
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sentOnce, setSentOnce] = useState(() => Boolean(sessionStorage.getItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`)));

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const hasAutoSentRef = useRef(false);

  const authHeaders = {
    'Content-Type': 'application/json;charset=UTF-8',
    apikey: supabaseAnonKey,
    Authorization: `Bearer ${supabaseAnonKey}`,
    'X-Supabase-Api-Version': '2024-01-01',
  };

  const sendEmailCode = async () => {
    const rawSentAt = sessionStorage.getItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`);
    const remainingSec = rawSentAt ? Math.ceil((Number(rawSentAt) + OTP_COOLDOWN_MS - Date.now()) / 1000) : 0;
    if (sending || remainingSec > 0) {
      if (remainingSec > 0) setCooldown(remainingSec);
      return;
    }
    setSending(true);
    setErrorMsg(null);
    try {
      // Call GoTrue /otp directly WITHOUT PKCE code_challenge so Supabase issues
      // a standard numeric email OTP that verifies cleanly via /auth/v1/verify.
      const resp = await fetch(`${supabaseUrl}/auth/v1/otp`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          email: normalizedEmail,
          create_user: false,
        }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body?.msg || body?.error_description || body?.message || `HTTP ${resp.status}`);
      }
      sessionStorage.setItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`, String(Date.now()));
      setSmtpUnavailable(false);
      setSentOnce(true);
      setCooldown(60);
    } catch (err: any) {
      const msg = String(err?.message || '');
      const secMatch = msg.match(/after\s+(\d+)\s+seconds/i);
      if (secMatch) {
        const waitSec = Math.max(1, Number(secMatch[1]));
        sessionStorage.setItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`, String(Date.now() - (60 - waitSec) * 1000));
        setSentOnce(true);
        setCooldown(waitSec);
        return;
      }
      setSmtpUnavailable(true);
      setMode('password');
      setErrorMsg(null);
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (sessionStorage.getItem(ADMIN_OTP_SESSION_KEY) === user.id) {
      onVerified();
      return;
    }
    if (!hasAutoSentRef.current) {
      hasAutoSentRef.current = true;
      void sendEmailCode();
    }
  }, [user.id]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const code = digits.join('');

  const applyPastedCode = (raw: string) => {
    const cleaned = normalizeDigits(raw);
    if (!cleaned) return;
    const chars = cleaned.slice(0, OTP_LENGTH).split('');
    const next = Array(OTP_LENGTH).fill('');
    chars.forEach((ch, idx) => {
      next[idx] = ch;
    });
    setDigits(next);
    const focusIdx = Math.min(chars.length, OTP_LENGTH - 1);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = normalizeDigits(raw);
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // If user pasted or autofilled multiple digits (3+), fill from index 0
    if (cleaned.length >= 3) {
      applyPastedCode(cleaned);
      return;
    }

    // If box already had a digit and user typed a replacement digit, keep the newly typed one
    const singleDigit = cleaned.slice(-1);
    const next = [...digits];
    next[index] = singleDigit;
    setDigits(next);
    if (index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData?.getData('text') || '';
    applyPastedCode(text);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== OTP_LENGTH) {
      setErrorMsg(
        t(
          'Please enter the 8-digit code sent to your email.',
          'يرجى إدخال رمز التحقق المكوّن من 8 أرقام.',
          'Veuillez saisir le code à 8 chiffres.'
        )
      );
      return;
    }
    setVerifying(true);
    setErrorMsg(null);
    try {
      const verifyWithType = async (type: 'email' | 'magiclink') => {
        const resp = await fetch(`${supabaseUrl}/auth/v1/verify`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            email: normalizedEmail,
            token: code,
            type,
          }),
        });
        const body = await resp.json().catch(() => ({}));
        return { ok: resp.ok, status: resp.status, body };
      };

      const firstResult = await verifyWithType('email');
      let result = firstResult;
      if (!result.ok) {
        result = await verifyWithType('magiclink');
      }
      if (!result.ok) {
        const errText =
          firstResult.body?.msg ||
          firstResult.body?.error_description ||
          firstResult.body?.message ||
          result.body?.msg ||
          result.body?.error_description ||
          result.body?.message ||
          t(
            'Token has expired or is invalid',
            'الرمز غير صحيح أو منتهي الصلاحية. تأكد من إدخال الأرقام الثمانية كاملة.',
            'Le code est invalide ou expiré.'
          );
        throw new Error(errText);
      }

      const verifiedEmail = String(result.body?.user?.email || '').trim().toLowerCase();
      if (verifiedEmail && verifiedEmail !== normalizedEmail) {
        throw new Error('Verified account mismatch.');
      }

      sessionStorage.setItem(ADMIN_OTP_SESSION_KEY, user.id);
      sessionStorage.removeItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`);
      onVerified();
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          t(
            'Invalid or expired code. Please request a new code.',
            'الرمز غير صحيح أو منتهي الصلاحية. يمكنك إعادة الإرسال.',
            'Code invalide ou expiré.'
          )
      );
    } finally {
      setVerifying(false);
    }
  };

  const handlePasswordVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setErrorMsg(
        t(
          'Please enter your password.',
          'يرجى إدخال كلمة المرور.',
          'Veuillez saisir votre mot de passe.'
        )
      );
      return;
    }
    setVerifying(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });
      if (error || !data.user || data.user.id !== user.id) {
        setErrorMsg(t('Invalid password', 'كلمة المرور غير صحيحة', 'Mot de passe incorrect'));
        return;
      }
      sessionStorage.setItem(ADMIN_OTP_SESSION_KEY, user.id);
      sessionStorage.removeItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`);
      onVerified();
    } catch {
      setErrorMsg(t('Invalid password', 'كلمة المرور غير صحيحة', 'Mot de passe incorrect'));
    } finally {
      setVerifying(false);
    }
  };

  const switchMode = (nextMode: 'otp' | 'password') => {
    setMode(nextMode);
    setErrorMsg(null);
  };

  return (
    <div className="min-h-[100dvh] w-full tm-canvas flex justify-center">
      <div
        className="min-h-[100dvh] w-full tm-auth-shell flex flex-col justify-between relative overflow-hidden select-none bg-[radial-gradient(125%_75%_at_80%_10%,#2563EB_0%,#1746A2_42%,#0C2358_76%,#091747_100%)] lg:min-h-[100dvh] lg:flex lg:flex-col lg:items-center lg:justify-center lg:p-8 lg:bg-none lg:bg-[var(--tm-canvas)]"
      >
        {/* Top Open Ambient Area — Enlarged Reversed Teach Me Logo */}
        <div className="flex-1 flex flex-col items-center justify-center px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-10 lg:flex-none lg:px-0 lg:pt-0 lg:pb-6">
          <img
            src="/brand/teach-me-horizontal-reversed.svg"
            alt="Teach Me"
            className="h-12 w-auto block drop-shadow-[0_8px_24px_rgba(9,23,71,0.35)] lg:hidden lg:dark:block lg:h-9 lg:drop-shadow-none"
          />
          <img
            src="/brand/teach-me-horizontal.svg"
            alt="Teach Me"
            className="hidden lg:block lg:dark:hidden h-9 w-auto"
          />
        </div>

        {/* Flush Mobile App Bottom Sheet — Option B Tokens + Borderless Phosphor Regular Icon */}
        <div className="w-full tm-surface rounded-t-[32px] border-t tm-border shadow-[0_-18px_50px_rgba(9,23,71,0.32)] px-5 pt-3.5 pb-[max(2.25rem,env(safe-area-inset-bottom))] lg:max-w-md lg:mx-auto lg:rounded-[28px] lg:border lg:border-[var(--tm-border)] lg:shadow-[var(--tm-shadow-lg)] lg:px-8 lg:py-8">
          {/* Top Centered Sheet Handle */}
          <div className="w-11 h-1 rounded-full bg-[var(--tm-border)] mx-auto mb-7 lg:hidden" />

          {/* Clean Borderless Phosphor Regular Icon */}
          <div className="flex justify-center mb-4">
            {mode === 'password' ? (
              <LockSimple size={38} weight="regular" className="tm-brand-text" />
            ) : (
              <EnvelopeSimpleOpen size={38} weight="regular" className="tm-brand-text" />
            )}
          </div>

          {/* Two-Tone Centered Title */}
          <div className="text-center space-y-2 mb-6">
            <h1 className="text-[23px] font-extrabold tm-ink leading-tight">
              {mode === 'password' ? (
                language === 'ar' ? (
                  <>
                    تأكيد <span className="tm-brand-text">كلمة المرور</span>
                  </>
                ) : language === 'fr' ? (
                  <>
                    Vérifier par <span className="tm-brand-text">mot de passe</span>
                  </>
                ) : (
                  <>
                    Verify with <span className="tm-brand-text">password</span>
                  </>
                )
              ) : language === 'ar' ? (
                <>
                  تحقق من <span className="tm-brand-text">بريدك الإلكتروني</span>
                </>
              ) : language === 'fr' ? (
                <>
                  Vérifiez votre <span className="tm-brand-text">e-mail</span>
                </>
              ) : (
                <>
                  Check your <span className="tm-brand-text">email</span>
                </>
              )}
            </h1>
            <p className="text-[13px] tm-ink-muted leading-relaxed">
              {mode === 'password'
                ? t(
                    'Enter your admin password to continue as:',
                    'أدخل كلمة مرور المشرف للمتابعة بحساب:',
                    'Saisissez votre mot de passe admin pour continuer avec :'
                  )
                : sending && !sentOnce
                ? t('Sending verification code to:', 'جاري إرسال رمز التحقق إلى:', 'Envoi du code à :')
                : t(
                    'We sent an 8-digit code to:',
                    'أرسلنا رمز تحقق من 8 أرقام إلى:',
                    'Nous avons envoyé un code à 8 chiffres à :'
                  )}
              <span dir="ltr" className="block font-bold tm-ink mt-1">
                {normalizedEmail}
              </span>
            </p>
          </div>

          {smtpUnavailable && (
            <div className="mb-4 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-start gap-2 text-start">
              <WarningCircle size={17} weight="fill" className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                {t(
                  'Email delivery is temporarily unavailable (SMTP limit reached). You can verify using your password instead.',
                  'خدمة إرسال البريد غير متاحة مؤقتا بسبب حد الإرسال. يمكنك التأكيد باستخدام كلمة المرور بدلا من ذلك.',
                  'L\'envoi d\'e-mails est temporairement indisponible (limite SMTP atteinte). Vous pouvez confirmer avec votre mot de passe.'
                )}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-start gap-2 text-start">
              <WarningCircle size={17} weight="fill" className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {mode === 'otp' ? (
            /* 8-Digit OTP Input + Primary Pill CTA */
            <form onSubmit={handleVerify} className="space-y-5">
              <div dir="ltr" className="grid grid-cols-8 gap-1 sm:gap-1.5 lg:gap-2">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    value={digit}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onPaste={handlePaste}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    aria-label={`Digit ${idx + 1}`}
                    className="h-11 sm:h-12 w-full min-w-0 rounded-xl tm-surface-subtle border tm-border text-center text-[15px] sm:text-[17px] font-extrabold tm-ink focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 focus:outline-none transition-all tabular-nums px-0"
                  />
                ))}
              </div>

              <button
                type="submit"
                disabled={verifying || code.length !== OTP_LENGTH}
                className="w-full h-13 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-[15px] shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-transform disabled:opacity-50 flex items-center justify-center gap-2 lg:cursor-pointer"
              >
                {verifying ? (
                  <CircleNotch size={20} className="animate-spin" />
                ) : (
                  <span>{t('Verify & Continue', 'تأكيد الرمز والدخول', 'Vérifier et continuer')}</span>
                )}
              </button>
            </form>
          ) : (
            /* Password Verification Form */
            <form onSubmit={handlePasswordVerify} className="space-y-5">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('Admin password', 'كلمة مرور المشرف', 'Mot de passe admin')}
                  aria-label={t('Admin password', 'كلمة مرور المشرف', 'Mot de passe admin')}
                  className="h-12 w-full rounded-xl tm-surface-subtle border tm-border text-[15px] font-semibold tm-ink placeholder:tm-ink-muted focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 focus:outline-none transition-all ps-4 pe-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? t('Hide password', 'إخفاء كلمة المرور', 'Masquer le mot de passe')
                      : t('Show password', 'إظهار كلمة المرور', 'Afficher le mot de passe')
                  }
                  className="absolute inset-y-0 end-0 px-3.5 flex items-center tm-ink-muted hover:tm-ink transition-colors"
                >
                  {showPassword ? <EyeSlash size={18} weight="regular" /> : <Eye size={18} weight="regular" />}
                </button>
              </div>

              <button
                type="submit"
                disabled={verifying || !password}
                className="w-full h-13 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-[15px] shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-transform disabled:opacity-50 flex items-center justify-center gap-2 lg:cursor-pointer"
              >
                {verifying ? (
                  <CircleNotch size={20} className="animate-spin" />
                ) : (
                  <span>{t('Verify & Enter', 'تأكيد والدخول', 'Vérifier et entrer')}</span>
                )}
              </button>
            </form>
          )}

          {/* Mode Toggle + Resend Email + Subtle Sign Out */}
          <div className="mt-5 flex flex-col items-center gap-3">
            {mode === 'otp' && (
              <button
                type="button"
                disabled={sending || cooldown > 0}
                onClick={sendEmailCode}
                className="text-[13px] font-bold tm-ink hover:opacity-80 disabled:opacity-50 transition-opacity py-1 lg:cursor-pointer"
              >
                {sending
                  ? t('Sending...', 'جاري الإرسال...', 'Envoi...')
                  : cooldown > 0
                  ? t(`Resend email (${cooldown}s)`, `إعادة إرسال الرمز (${cooldown}ث)`, `Renvoyer (${cooldown}s)`)
                  : t('Resend email', 'إعادة إرسال الرمز', 'Renvoyer l\'e-mail')}
              </button>
            )}

            <button
              type="button"
              onClick={() => switchMode(mode === 'otp' ? 'password' : 'otp')}
              className="text-[13px] font-semibold tm-brand-text hover:opacity-80 transition-opacity py-1 lg:cursor-pointer"
            >
              {mode === 'otp'
                ? t('Verify with Password', 'تأكيد بكلمة المرور', 'Vérifier par mot de passe')
                : t('Use Email Code Instead', 'التأكيد برمز البريد بدلا من ذلك', 'Utiliser le code par e-mail')}
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold tm-ink-muted hover:text-rose-600 transition-colors py-1 lg:cursor-pointer"
            >
              <SignOut size={14} weight="regular" />
              <span>{t('Sign out', 'تسجيل الخروج', 'Se déconnecter')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
