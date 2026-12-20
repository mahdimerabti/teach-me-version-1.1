import { useEffect, useRef, useState } from 'react';
import { CircleNotch, CheckCircle, Warning, EnvelopeSimple, ArrowCounterClockwise } from '@phosphor-icons/react';
import { makeT } from '../i18n';

interface OtpVerifyStepProps {
  email: string;
  role: 'student' | 'tutor' | 'admin';
  language: 'en' | 'ar' | 'fr';
  loading: boolean;
  resending: boolean;
  error: string;
  successInfo: string;
  onVerify: (code: string) => void;
  onResend: () => void;
  onChangeEmail: () => void;
}

const CODE_LEN = 6;
const RESEND_COOLDOWN_SEC = 45;

export default function OtpVerifyStep({
  email,
  role,
  language,
  loading,
  resending,
  error,
  successInfo,
  onVerify,
  onResend,
  onChangeEmail
}: OtpVerifyStepProps) {
  const t = makeT(language);
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LEN).fill(''));
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);
  const [shakeKey, setShakeKey] = useState(0);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const lastSubmittedRef = useRef<string>('');

  const code = digits.join('');

  // Auto-focus first cell on mount
  useEffect(() => {
    const id = window.setTimeout(() => {
      inputsRef.current[0]?.focus();
    }, 60);
    return () => window.clearTimeout(id);
  }, []);

  // Resend cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  // Shake & allow retry when an error comes back
  useEffect(() => {
    if (!error) return;
    setShakeKey((k) => k + 1);
    lastSubmittedRef.current = '';
  }, [error]);

  // Auto-submit the moment all 6 digits are filled
  useEffect(() => {
    if (code.length === CODE_LEN && !loading && lastSubmittedRef.current !== code) {
      lastSubmittedRef.current = code;
      onVerify(code);
    }
  }, [code, loading, onVerify]);

  const setDigitAt = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle multi-digit paste or iOS/Android SMS/email autofill
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, CODE_LEN).split('');
      setDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < CODE_LEN; i++) {
          next[i] = chars[i] ?? '';
        }
        return next;
      });
      const targetIdx = Math.min(chars.length, CODE_LEN - 1);
      inputsRef.current[targetIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < CODE_LEN - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        setDigitAt(index, '');
      } else if (index > 0) {
        e.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
        inputsRef.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < CODE_LEN - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!pasted) return;
    e.preventDefault();
    setDigitAt(0, pasted);
  };

  const handleResendClick = () => {
    if (cooldown > 0 || resending || loading) return;
    setCooldown(RESEND_COOLDOWN_SEC);
    setDigits(Array(CODE_LEN).fill(''));
    lastSubmittedRef.current = '';
    onResend();
    inputsRef.current[0]?.focus();
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length === CODE_LEN && !loading) {
      lastSubmittedRef.current = code;
      onVerify(code);
    }
  };

  return (
    <form onSubmit={handleManualSubmit} className="tm-otp-enter space-y-5">
      {/* Compact frosted email summary card */}
      <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-[#F5F8FF]/95 border border-blue-200/70">
        <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
          <EnvelopeSimple size={20} weight="duotone" />
        </div>
        <div className="min-w-0 flex-1 text-start">
          <p className="text-xs font-semibold text-slate-500">
            {role === 'tutor'
              ? t('Tutor account verification', 'تأكيد حساب الأستاذ', 'Vérification du compte prof')
              : t('Student account verification', 'تأكيد حساب الطالب', 'Vérification du compte étudiant')}
          </p>
          <p dir="ltr" className="text-sm font-bold text-[#0F172A] truncate text-start">
            {email}
          </p>
        </div>
      </div>

      {/* 6-digit OTP boxes (always LTR for digits) */}
      <div>
        <label className="block text-[14px] font-semibold text-slate-600 mb-2.5 px-1 text-start">
          {t('Enter the 6-digit code', 'أدخل رمز التحقق المكوّن من 6 أرقام', 'Saisissez le code à 6 chiffres')}
        </label>
        <div
          key={shakeKey}
          dir="ltr"
          className={`grid grid-cols-6 gap-2 sm:gap-2.5 ${error ? 'tm-otp-shake' : ''}`}
        >
          {digits.map((digit, i) => {
            const filled = Boolean(digit);
            return (
              <input
                key={i}
                ref={(el) => {
                  inputsRef.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={CODE_LEN}
                value={digit}
                disabled={loading}
                aria-label={t(`Digit ${i + 1}`, `الرقم ${i + 1}`, `Chiffre ${i + 1}`)}
                onChange={(e) => setDigitAt(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                onPaste={handlePaste}
                onFocus={(e) => e.currentTarget.select()}
                className={`h-[56px] w-full rounded-2xl border-[1.5px] text-center text-[22px] font-extrabold tabular-nums transition-[border-color,background-color,box-shadow] duration-150 focus:outline-none disabled:opacity-60 ${
                  error
                    ? 'border-red-400 bg-red-50/70 text-red-900 focus:border-red-500 focus:ring-4 focus:ring-red-500/15'
                    : filled
                      ? 'tm-otp-cell-filled border-[#2563EB] bg-blue-50/55 text-[#0F172A] shadow-[0_4px_14px_rgba(37,99,235,0.12)] focus:ring-4 focus:ring-blue-500/15'
                      : 'border-slate-300/80 bg-white/90 text-[#0F172A] focus:bg-white focus:border-[#2563EB] focus:ring-4 focus:ring-blue-500/15'
                }`}
              />
            );
          })}
        </div>
      </div>

      {successInfo && !error && (
        <div role="status" className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-sm font-semibold leading-relaxed">
          <div className="flex items-start gap-2.5">
            <CheckCircle size={18} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
            <p className="flex-1 text-start">{successInfo}</p>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-2xl text-sm font-medium leading-relaxed">
          <div className="flex items-start gap-2.5">
            <Warning size={18} weight="fill" className="text-red-600 shrink-0 mt-0.5" />
            <p className="flex-1 text-start">{error}</p>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={loading || code.length < CODE_LEN}
        className="w-full h-[54px] rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] active:scale-[0.98] text-white text-base font-bold shadow-[0_10px_24px_rgba(37,99,235,0.28)] transition-[transform,background-color,opacity] duration-150 flex items-center justify-center gap-2 disabled:opacity-60 select-none"
      >
        {loading ? (
          <>
            <CircleNotch size={20} weight="bold" className="animate-spin" />
            <span>{t('Verifying...', 'جاري التأكيد...', 'Vérification...')}</span>
          </>
        ) : (
          <span>{t('Verify & Enter', 'تأكيد والدخول', 'Vérifier et continuer')}</span>
        )}
      </button>

      <div className="flex items-center justify-between gap-2 pt-0.5 px-1">
        <button
          type="button"
          onClick={handleResendClick}
          disabled={cooldown > 0 || resending || loading}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] disabled:text-slate-400 transition-colors select-none"
        >
          <ArrowCounterClockwise size={15} weight="bold" className={resending ? 'animate-spin' : ''} />
          <span>
            {resending
              ? t('Sending...', 'جاري الإرسال...', 'Envoi...')
              : cooldown > 0
                ? t(`Resend in ${cooldown}s`, `إعادة الإرسال خلال ${cooldown}ث`, `Renvoyer (${cooldown}s)`)
                : t('Resend code', 'إعادة إرسال الرمز', 'Renvoyer le code')}
          </span>
        </button>

        <button
          type="button"
          onClick={onChangeEmail}
          disabled={loading}
          className="text-sm font-semibold text-slate-500 hover:text-slate-700 transition-colors select-none"
        >
          {t('Change email', 'تغيير البريد', 'Changer d\'e-mail')}
        </button>
      </div>
    </form>
  );
}
