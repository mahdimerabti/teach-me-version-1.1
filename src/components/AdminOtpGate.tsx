import { useEffect, useRef, useState } from 'react';
import {
  EnvelopeSimpleOpen,
  CircleNotch,
  WarningCircle,
  SignOut,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { supabaseUrl, supabaseAnonKey } from '../lib/supabase';

interface AdminOtpGateProps {
  user: { id: string; name: string; email: string };
  language: 'en' | 'ar' | 'fr';
  onVerified: () => void;
  onLogout: () => void;
}

export const ADMIN_OTP_SESSION_KEY = 'tm_admin_otp_verified_uid';
const ADMIN_OTP_SENT_AT_KEY = 'tm_admin_otp_sent_at_';
const OTP_COOLDOWN_MS = 60_000;

export default function AdminOtpGate({ user, language, onVerified, onLogout }: AdminOtpGateProps) {
  const t = makeT(language);

  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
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
      // a standard 6-digit numeric email OTP that can be verified via /auth/v1/verify.
      const resp = await fetch(`${supabaseUrl}/auth/v1/otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify({
          email: user.email,
          create_user: false,
        }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body?.msg || body?.error_description || body?.message || `HTTP ${resp.status}`);
      }
      sessionStorage.setItem(`${ADMIN_OTP_SENT_AT_KEY}${user.id}`, String(Date.now()));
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
      setErrorMsg(
        msg ||
          t(
            'Could not send verification email. Please try again.',
            'تعذر إرسال رمز التحقق إلى بريدك الإلكتروني. حاول مجدداً.',
            'Impossible d\'envoyer le code par e-mail.'
          )
      );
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

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Handle paste of full 6-digit code
    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, 6).split('');
      const next = ['', '', '', '', '', ''];
      pasted.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(pasted.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      setErrorMsg(
        t(
          'Please enter the 6-digit code sent to your email.',
          'يرجى إدخال رمز التحقق المكوّن من 6 أرقام.',
          'Veuillez saisir le code à 6 chiffres.'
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
          headers: {
            'Content-Type': 'application/json',
            apikey: supabaseAnonKey,
          },
          body: JSON.stringify({
            email: user.email,
            token: code,
            type,
          }),
        });
        const body = await resp.json().catch(() => ({}));
        return { ok: resp.ok, body };
      };

      let result = await verifyWithType('email');
      if (!result.ok) {
        result = await verifyWithType('magiclink');
      }
      if (!result.ok) {
        const errText =
          result.body?.msg ||
          result.body?.error_description ||
          result.body?.message ||
          'Token has expired or is invalid';
        throw new Error(errText);
      }

      const verifiedEmail = String(result.body?.user?.email || '').toLowerCase();
      if (verifiedEmail && verifiedEmail !== user.email.toLowerCase()) {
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

  return (
    <div className="min-h-[100dvh] w-full tm-canvas flex justify-center">
      <div
        className="min-h-[100dvh] w-full tm-app-shell flex flex-col justify-between relative overflow-hidden select-none"
        style={{
          background:
            'radial-gradient(125% 75% at 80% 10%, #2563EB 0%, #1746A2 42%, #0C2358 76%, #091747 100%)',
        }}
      >
        {/* Top Open Ambient Area — Larger High-Contrast Reversed Teach Me Logo */}
        <div className="flex-1 flex flex-col items-center justify-center px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-10">
          <img
            src="/brand/teach-me-horizontal-reversed.svg"
            alt="Teach Me"
            className="h-12 w-auto block drop-shadow-[0_8px_24px_rgba(9,23,71,0.35)]"
          />
        </div>

        {/* Flush Mobile App Bottom Sheet — Option B Tokens + Borderless Phosphor Regular Icon */}
        <div className="w-full tm-surface rounded-t-[32px] border-t tm-border shadow-[0_-18px_50px_rgba(9,23,71,0.32)] px-6 pt-3.5 pb-[max(2.25rem,env(safe-area-inset-bottom))]">
          {/* Top Centered Sheet Handle */}
          <div className="w-11 h-1 rounded-full bg-[var(--tm-border)] mx-auto mb-7" />

          {/* Clean Borderless Phosphor Regular Icon (Zero Box Behind Icon) */}
          <div className="flex justify-center mb-4">
            <EnvelopeSimpleOpen size={38} weight="regular" className="tm-brand-text" />
          </div>

        {/* Two-Tone Centered Title */}
        <div className="text-center space-y-2 mb-6">
          <h1 className="text-[23px] font-extrabold tm-ink leading-tight">
            {language === 'ar' ? (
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
            {sending && !sentOnce
              ? t('Sending verification code to:', 'جاري إرسال رمز التحقق إلى:', 'Envoi du code à :')
              : t('We sent a 6-digit code to:', 'أرسلنا رمز تحقق من 6 أرقام إلى:', 'Nous avons envoyé un code à 6 chiffres à :')}
            <span dir="ltr" className="block font-bold tm-ink mt-1">
              {user.email}
            </span>
          </p>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-start gap-2 text-start">
            <WarningCircle size={17} weight="fill" className="shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
        )}

        {/* 6-Digit OTP Input + Primary Pill CTA */}
        <form onSubmit={handleVerify} className="space-y-5">
          <div dir="ltr" className="grid grid-cols-6 gap-2">
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                value={digit}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                aria-label={`Digit ${idx + 1}`}
                className="h-13 w-full rounded-2xl tm-surface-subtle border tm-border text-center text-[20px] font-extrabold tm-ink focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15 focus:outline-none transition-all tabular-nums"
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={verifying || code.length !== 6}
            className="w-full h-13 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-[15px] shadow-[0_10px_24px_rgba(37,99,235,0.28)] active:scale-[0.98] transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {verifying ? (
              <CircleNotch size={20} className="animate-spin" />
            ) : (
              <span>{t('Verify & Continue', 'تأكيد الرمز والدخول', 'Vérifier et continuer')}</span>
            )}
          </button>
        </form>

        {/* Resend Email + Subtle Sign Out */}
        <div className="mt-5 flex flex-col items-center gap-3">
          <button
            type="button"
            disabled={sending || cooldown > 0}
            onClick={sendEmailCode}
            className="text-[13px] font-bold tm-ink hover:opacity-80 disabled:opacity-50 transition-opacity py-1"
          >
            {sending
              ? t('Sending...', 'جاري الإرسال...', 'Envoi...')
              : cooldown > 0
              ? t(`Resend email (${cooldown}s)`, `إعادة إرسال الرمز (${cooldown}ث)`, `Renvoyer (${cooldown}s)`)
              : t('Resend email', 'إعادة إرسال الرمز', 'Renvoyer l\'e-mail')}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-semibold tm-ink-muted hover:text-rose-600 transition-colors py-1"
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
