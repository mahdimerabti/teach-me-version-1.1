import { useEffect, useRef, useState } from 'react';
import { CheckCircle, Warning, EnvelopeSimple, ArrowCounterClockwise } from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { PetalLoader } from './motion';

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
  onClearError?: () => void;
}

const CODE_LEN = 8;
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
  onChangeEmail,
  onClearError
}: OtpVerifyStepProps) {
  const t = makeT(language);
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LEN).fill(''));
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);
  const [isShaking, setIsShaking] = useState(false);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const prevErrorRef = useRef<string>('');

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

  // Shake ONCE when a new error arrives (never unmounts inputs, never re-submits)
  useEffect(() => {
    if (error && error !== prevErrorRef.current) {
      prevErrorRef.current = error;
      setIsShaking(true);
      const timer = window.setTimeout(() => {
        setIsShaking(false);
        inputsRef.current[CODE_LEN - 1]?.focus();
      }, 420);
      return () => window.clearTimeout(timer);
    }
    if (!error) {
      prevErrorRef.current = '';
    }
  }, [error]);

  const updateDigits = (next: string[], shouldAutoSubmit: boolean) => {
    if (error && onClearError) {
      onClearError();
    }
    setDigits(next);
    const joined = next.join('');
    if (shouldAutoSubmit && joined.length === CODE_LEN && !loading) {
      onVerify(joined);
    }
  };

  const setDigitAt = (index: number, raw: string) => {
    if (loading) return;
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      updateDigits(next, false);
      return;
    }

    // Handle multi-digit paste or OS one-time-code autofill
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, CODE_LEN).split('');
      const next = Array.from({ length: CODE_LEN }, (_, i) => chars[i] ?? '');
      const targetIdx = Math.min(chars.length, CODE_LEN - 1);
      inputsRef.current[targetIdx]?.focus();
      updateDigits(next, chars.length >= CODE_LEN);
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    if (index < CODE_LEN - 1) {
      inputsRef.current[index + 1]?.focus();
    }
    updateDigits(next, next.every(Boolean));
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (loading) return;
    if (e.key === 'Backspace') {
      if (digits[index]) {
        e.preventDefault();
        const next = [...digits];
        next[index] = '';
        updateDigits(next, false);
      } else if (index > 0) {
        e.preventDefault();
        const next = [...digits];
        next[index - 1] = '';
        updateDigits(next, false);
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
    if (onClearError) onClearError();
    onResend();
    inputsRef.current[0]?.focus();
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length === CODE_LEN && !loading) {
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
          <p className="text-sm font-bold text-[#0F172A] truncate text-start">
            <span dir="ltr" className="inline-block">
              {email}
            </span>
          </p>
        </div>
      </div>

      {/* 6-digit OTP boxes (always LTR for digits) */}
      <div>
        <label className="block text-[14px] font-semibold text-slate-600 mb-2.5 px-1 text-start">
          {t('Enter the 8-digit code', 'أدخل رمز التحقق المكوّن من 8 أرقام', 'Saisissez le code à 8 chiffres')}
        </label>
        <div
          dir="ltr"
          className={`grid grid-cols-8 gap-1.5 sm:gap-2 ${isShaking ? 'tm-otp-shake' : ''}`}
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
                className={`h-[50px] sm:h-[54px] w-full rounded-xl border-[1.5px] text-center text-[18px] sm:text-[20px] font-extrabold tabular-nums transition-[border-color,background-color] duration-150 focus:outline-none disabled:opacity-60 ${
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

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="py-5 flex flex-col items-center justify-center gap-3 tm-motion-enter"
        >
          <PetalLoader
            size={56}
            label={t('Verifying code...', 'جاري التحقق من الرمز...', 'Vérification...')}
          />
          <p className="text-sm font-bold text-[#0F172A]">
            {t('Verifying code...', 'جاري التحقق من الرمز...', 'Vérification...')}
          </p>
        </div>
      ) : (
        <button
          type="submit"
          disabled={code.length < CODE_LEN}
          className="w-full h-[54px] rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-base font-bold shadow-[0_10px_24px_rgba(37,99,235,0.28)] tm-pressable flex items-center justify-center gap-2 disabled:opacity-60 select-none"
        >
          <span>{t('Verify & Enter', 'تأكيد والدخول', 'Vérifier et continuer')}</span>
        </button>
      )}

      <div className="flex items-center justify-between gap-2 pt-0.5 px-1">
        <button
          type="button"
          onClick={handleResendClick}
          disabled={cooldown > 0 || resending || loading}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:text-[#1D4ED8] disabled:text-slate-400 tm-pressable select-none"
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
          className="text-sm font-semibold text-slate-500 hover:text-slate-700 tm-pressable select-none"
        >
          {t('Change email', 'تغيير البريد', 'Changer d\'e-mail')}
        </button>
      </div>
    </form>
  );
}
