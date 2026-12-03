import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  DeviceMobile,
  EnvelopeSimple,
  Key,
  Copy,
  Check,
  SignOut,
  ArrowRight,
  WarningCircle,
  CircleNotch,
} from '@phosphor-icons/react';
import { makeT } from '../i18n';
import { supabase, supabaseUrl, supabaseAnonKey } from '../lib/supabase';

interface AdminOtpGateProps {
  user: { id: string; name: string; email: string };
  language: 'en' | 'ar' | 'fr';
  onVerified: () => void;
  onLogout: () => void;
}

type VerifyMethod = 'totp' | 'phone' | 'email';

export const ADMIN_OTP_SESSION_KEY = 'tm_admin_otp_verified_uid';

export default function AdminOtpGate({ user, language, onVerified, onLogout }: AdminOtpGateProps) {
  const t = makeT(language);

  const [method, setMethod] = useState<VerifyMethod>('totp');
  const [loadingInit, setLoadingInit] = useState(true);
  const [phoneProviderEnabled, setPhoneProviderEnabled] = useState(false);

  // TOTP MFA state
  const [totpFactorId, setTotpFactorId] = useState<string | null>(null);
  const [totpQr, setTotpQr] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Phone / Email OTP state
  const [phoneNumber, setPhoneNumber] = useState('+213');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  // Feedback
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const init = async () => {
      try {
        // 1. Check if session already has AAL2 or session-scoped verification
        const [{ data: aalData }, { data: factorsData }, { data: profData }] = await Promise.all([
          supabase.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => ({ data: null } as any)),
          supabase.auth.mfa.listFactors().catch(() => ({ data: null } as any)),
          Promise.resolve(supabase.from('profiles').select('phone').eq('user_id', user.id).maybeSingle()).catch(() => ({ data: null } as any)),
        ]);

        if (!active) return;

        if (profData?.phone) {
          setPhoneNumber(String(profData.phone));
        }

        if (aalData?.currentLevel === 'aal2' || sessionStorage.getItem(ADMIN_OTP_SESSION_KEY) === user.id) {
          onVerified();
          return;
        }

        const verifiedTotp = factorsData?.totp?.find((f: any) => f.status === 'verified');
        if (verifiedTotp?.id) {
          setTotpFactorId(verifiedTotp.id);
        }

        // 2. Preflight Supabase Auth settings to know if Phone SMS provider is enabled
        try {
          const resp = await fetch(`${supabaseUrl}/auth/v1/settings`, {
            headers: { apikey: supabaseAnonKey },
          });
          if (resp.ok) {
            const settings = await resp.json();
            if (active && settings?.external?.phone === true) {
              setPhoneProviderEnabled(true);
              setMethod('phone');
            }
          }
        } catch (_) {}
      } finally {
        if (active) setLoadingInit(false);
      }
    };

    init();
    return () => {
      active = false;
    };
  }, [user.id, onVerified]);

  const handleEnrollTotp = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Teach Me Admin (${new Date().toISOString().slice(0, 10)})`,
      });
      if (error) throw error;
      if (data?.id) {
        setTotpFactorId(data.id);
        setTotpQr(data.totp?.qr_code || null);
        setTotpSecret(data.totp?.secret || null);
        setInfoMsg(
          t(
            'Scan the QR code (or copy the secret key) into Google Authenticator, then enter the 6-digit code.',
            'امسح رمز QR (أو انسخ المفتاح السري) في تطبيق Google Authenticator ثم أدخل الرمز المكوّن من 6 أرقام.',
            'Scannez le QR code dans Google Authenticator puis saisissez le code à 6 chiffres.'
          )
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || t('Could not start authenticator setup.', 'تعذر تفعيل تطبيق المصادقة.', 'Erreur de configuration.'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6 || !totpFactorId) {
      setErrorMsg(t('Please enter the 6-digit verification code.', 'يرجى إدخال رمز التحقق المكوّن من 6 أرقام.', 'Entrez le code à 6 chiffres.'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totpFactorId,
        code: clean,
      });
      if (error) throw error;
      sessionStorage.setItem(ADMIN_OTP_SESSION_KEY, user.id);
      onVerified();
    } catch (err: any) {
      setErrorMsg(err?.message || t('Invalid code. Please try again.', 'الرمز غير صحيح، يرجى المحاولة مجدداً.', 'Code invalide.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendPhoneOtp = async () => {
    const cleanPhone = phoneNumber.trim();
    if (!/^\+[1-9]\d{7,14}$/.test(cleanPhone)) {
      setErrorMsg(
        t(
          'Enter a valid international phone number (e.g. +213555123456).',
          'أدخل رقم هاتف دولي صحيح (مثال: +213555123456).',
          'Entrez un numéro international valide (ex: +213555123456).'
        )
      );
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: cleanPhone,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setOtpSent(true);
      setInfoMsg(
        t(
          `A 6-digit SMS code was sent to ${cleanPhone}.`,
          `تم إرسال رمز تحقق من 6 أرقام إلى ${cleanPhone}.`,
          `Un code SMS à 6 chiffres a été envoyé au ${cleanPhone}.`
        )
      );
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          t(
            'SMS provider is not enabled yet in Supabase Auth. Use Authenticator App or Email OTP.',
            'مزوّد رسائل SMS غير مفعّل بعد في Supabase. يمكنك استخدام تطبيق المصادقة أو رمز البريد الإلكتروني الآن.',
            'Le fournisseur SMS n\'est pas encore activé.'
          )
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setErrorMsg(t('Enter the 6-digit SMS code.', 'أدخل رمز SMS المكوّن من 6 أرقام.', 'Entrez le code à 6 chiffres.'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: phoneNumber.trim(),
        token: clean,
        type: 'sms',
      });
      if (error) throw error;
      sessionStorage.setItem(ADMIN_OTP_SESSION_KEY, user.id);
      onVerified();
    } catch (err: any) {
      setErrorMsg(err?.message || t('Invalid or expired SMS code.', 'الرمز غير صحيح أو منتهي الصلاحية.', 'Code invalide ou expiré.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSendEmailOtp = async () => {
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: user.email,
        options: { shouldCreateUser: false },
      });
      if (error) throw error;
      setOtpSent(true);
      setInfoMsg(
        t(
          `A 6-digit verification code was sent to ${user.email}.`,
          `تم إرسال رمز تحقق من 6 أرقام إلى بريدك ${user.email}.`,
          `Un code à 6 chiffres a été envoyé à ${user.email}.`
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || t('Could not send email code.', 'تعذر إرسال رمز التحقق إلى البريد.', 'Erreur d\'envoi.'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setErrorMsg(t('Enter the 6-digit email code.', 'أدخل الرمز المكوّن من 6 أرقام.', 'Entrez le code à 6 chiffres.'));
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: user.email,
        token: clean,
        type: 'email',
      });
      if (error) throw error;
      sessionStorage.setItem(ADMIN_OTP_SESSION_KEY, user.id);
      onVerified();
    } catch (err: any) {
      setErrorMsg(err?.message || t('Invalid or expired code.', 'الرمز غير صحيح أو منتهي الصلاحية.', 'Code invalide ou expiré.'));
    } finally {
      setBusy(false);
    }
  };

  const copySecret = () => {
    if (!totpSecret) return;
    navigator.clipboard?.writeText(totpSecret).catch(() => {});
    setCopiedSecret(true);
    window.setTimeout(() => setCopiedSecret(false), 2000);
  };

  return (
    <div className="min-h-[100dvh] w-full tm-canvas flex flex-col items-center justify-center px-5 py-8 relative overflow-hidden">
      {/* Subtle Ambient Blue Glow (Matches AuthScreen Glassmorphism) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -end-24 w-72 h-72 rounded-full bg-[#2563EB]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -start-24 w-72 h-72 rounded-full bg-[#F59E0B]/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-[420px] space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <img src="/brand/teach-me-horizontal.svg" alt="Teach Me" className="h-8 w-auto block" />
          <div className="space-y-1">
            <h1 className="text-[22px] font-extrabold tm-ink leading-tight">
              {t('Admin Security Verification', 'التحقق الأمني للمشرف', 'Vérification administrateur')}
            </h1>
            <p className="text-xs tm-ink-muted max-w-[310px] mx-auto leading-relaxed">
              {t(
                'Complete two-step OTP verification to unlock the Admin Console.',
                'أكمل التحقق الثنائي عبر رمز OTP للدخول الآمن إلى لوحة الإدارة.',
                'Complétez la vérification OTP pour accéder à la console admin.'
              )}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tm-brand-text tm-surface-subtle border tm-border px-3 py-1 rounded-full">
            <ShieldCheck size={14} weight="fill" />
            <span dir="ltr">{user.email}</span>
          </span>
        </div>

        {/* Main Glass Card */}
        <div className="tm-surface/95 backdrop-blur-xl rounded-[26px] border tm-border shadow-[0_18px_44px_rgba(9,23,71,0.08)] p-5 space-y-5">
          {loadingInit ? (
            <div className="py-10 flex flex-col items-center gap-3">
              <CircleNotch size={28} className="tm-brand-text animate-spin" />
              <p className="text-xs tm-ink-muted font-medium">
                {t('Checking security status...', 'جاري فحص حالة الأمان...', 'Vérification en cours...')}
              </p>
            </div>
          ) : (
            <>
              {/* Clean 3-Segment Method Switcher */}
              <div className="grid grid-cols-3 p-1 rounded-full tm-surface-subtle border tm-border gap-1">
                {([
                  { id: 'totp' as VerifyMethod, label: t('Authenticator', 'المصادقة', 'App 2FA'), Icon: Key },
                  { id: 'phone' as VerifyMethod, label: t('Phone SMS', 'الهاتف', 'SMS'), Icon: DeviceMobile },
                  { id: 'email' as VerifyMethod, label: t('Email OTP', 'البريد', 'E-mail'), Icon: EnvelopeSimple },
                ]).map(({ id, label, Icon }) => {
                  const active = method === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setMethod(id);
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setOtpCode('');
                        setOtpSent(false);
                      }}
                      className={`h-9 px-2 rounded-full text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-all select-none whitespace-nowrap ${
                        active ? 'bg-[#2563EB] text-white shadow-xs' : 'tm-ink-muted'
                      }`}
                    >
                      <Icon size={15} weight={active ? 'fill' : 'regular'} className="shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-start gap-2.5 text-start">
                  <WarningCircle size={18} weight="fill" className="shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="p-3.5 rounded-2xl tm-surface-subtle border tm-border tm-ink text-xs font-semibold text-start leading-relaxed">
                  {infoMsg}
                </div>
              )}

              {/* METHOD 1: Authenticator App (TOTP — Works Immediately, Upgrades JWT to AAL2) */}
              {method === 'totp' && (
                <div className="space-y-4">
                  {!totpFactorId ? (
                    <div className="text-center space-y-4 py-2">
                      <p className="text-xs tm-ink-muted leading-relaxed">
                        {t(
                          'Link Google Authenticator or Authy on your phone once to receive 6-digit OTP codes anytime without SMS fees.',
                          'اربط تطبيق Google Authenticator أو Authy على هاتفك مرة واحدة لتوليد رموز OTP من 6 أرقام بأمان تام في كل دخول.',
                          'Associez Google Authenticator sur votre téléphone pour générer vos codes à 6 chiffres.'
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleEnrollTotp}
                        className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {busy ? <CircleNotch size={18} className="animate-spin" /> : <ShieldCheck size={18} weight="fill" />}
                        <span>{t('Setup Authenticator Now', 'إعداد تطبيق المصادقة الآن', 'Configurer maintenant')}</span>
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleVerifyTotp} className="space-y-4">
                      {totpQr && (
                        <div className="flex flex-col items-center gap-3 p-4 rounded-2xl tm-surface-subtle border tm-border">
                          <img src={totpQr} alt="QR Code" className="w-40 h-40 rounded-xl bg-white p-2 border tm-border" />
                          {totpSecret && (
                            <button
                              type="button"
                              onClick={copySecret}
                              className="h-9 px-3.5 rounded-full tm-surface border tm-border text-xs font-bold tm-brand-text inline-flex items-center gap-1.5 active:scale-95 transition-transform"
                            >
                              {copiedSecret ? <Check size={15} weight="bold" /> : <Copy size={15} weight="regular" />}
                              <span>
                                {copiedSecret
                                  ? t('Secret key copied', 'تم نسخ المفتاح السري', 'Clé copiée')
                                  : t('Copy secret key', 'نسخ المفتاح السري للهاتف', 'Copier la clé secrète')}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5 text-start">
                        <label className="text-xs font-bold tm-ink block">
                          {t('6-Digit Authenticator Code', 'رمز التحقق من 6 أرقام', 'Code à 6 chiffres')}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={6}
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          dir="ltr"
                          className="w-full h-12 px-4 rounded-2xl tm-surface-subtle border tm-border text-center text-[20px] font-extrabold tracking-[0.4em] tm-ink focus:border-[#2563EB] focus:outline-none tabular-nums"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={busy || otpCode.length !== 6}
                        className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {busy ? <CircleNotch size={18} className="animate-spin" /> : <ArrowRight size={18} weight="bold" className={language === 'ar' ? 'rotate-180' : ''} />}
                        <span>{t('Verify & Open Admin', 'تحقق وفتح لوحة الإدارة', 'Vérifier et ouvrir')}</span>
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* METHOD 2: Phone SMS OTP */}
              {method === 'phone' && (
                <div className="space-y-4 text-start">
                  {!phoneProviderEnabled && (
                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 text-xs leading-relaxed">
                      <p className="font-bold mb-1">
                        {t('SMS Provider Not Enabled Yet', 'مزوّد رسائل SMS غير مفعّل بعد في Supabase', 'Fournisseur SMS non activé')}
                      </p>
                      <p className="opacity-90">
                        {t(
                          'Enable Phone + Twilio in Supabase Dashboard → Authentication → Providers → Phone to send SMS codes. Meanwhile, you can verify immediately via Authenticator App or Email OTP.',
                          'لتفعيل رسائل SMS على الهاتف، فعّل Phone + Twilio من لوحة Supabase → Authentication → Providers → Phone. في الأثناء يمكنك التحقق فوراً عبر تطبيق المصادقة أو البريد الإلكتروني.',
                          'Activez Phone + Twilio dans Supabase Auth pour recevoir des SMS.'
                        )}
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold tm-ink block">
                      {t('Admin Phone Number', 'رقم هاتف المشرف', 'Téléphone admin')}
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+213555123456"
                      className="w-full h-12 px-4 rounded-2xl tm-surface-subtle border tm-border text-[16px] font-semibold tm-ink focus:border-[#2563EB] focus:outline-none tabular-nums"
                    />
                  </div>

                  {!otpSent ? (
                    <button
                      type="button"
                      disabled={busy || !phoneProviderEnabled}
                      onClick={handleSendPhoneOtp}
                      className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-45 flex items-center justify-center gap-2"
                    >
                      {busy ? <CircleNotch size={18} className="animate-spin" /> : <DeviceMobile size={18} weight="fill" />}
                      <span>{t('Send SMS Code', 'إرسال رمز SMS للهاتف', 'Envoyer le code SMS')}</span>
                    </button>
                  ) : (
                    <form onSubmit={handleVerifyPhoneOtp} className="space-y-3.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        dir="ltr"
                        className="w-full h-12 px-4 rounded-2xl tm-surface-subtle border tm-border text-center text-[20px] font-extrabold tracking-[0.4em] tm-ink focus:border-[#2563EB] focus:outline-none tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={busy || otpCode.length !== 6}
                        className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-50"
                      >
                        {busy ? '...' : t('Verify SMS Code', 'تأكيد رمز الهاتف', 'Vérifier le code')}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* METHOD 3: Email 6-Digit OTP (Works Immediately) */}
              {method === 'email' && (
                <div className="space-y-4 text-start">
                  {!otpSent ? (
                    <>
                      <p className="text-xs tm-ink-muted leading-relaxed">
                        {t(
                          `We will send a one-time 6-digit verification code to ${user.email}.`,
                          `سنرسل رمز تحقق لمرة واحدة مكوّن من 6 أرقام إلى بريد المشرف ${user.email}.`,
                          `Nous enverrons un code à 6 chiffres à ${user.email}.`
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSendEmailOtp}
                        className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {busy ? <CircleNotch size={18} className="animate-spin" /> : <EnvelopeSimple size={18} weight="fill" />}
                        <span>{t('Send 6-Digit Code', 'إرسال رمز التحقق للبريد', 'Envoyer le code')}</span>
                      </button>
                    </>
                  ) : (
                    <form onSubmit={handleVerifyEmailOtp} className="space-y-3.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        dir="ltr"
                        className="w-full h-12 px-4 rounded-2xl tm-surface-subtle border tm-border text-center text-[20px] font-extrabold tracking-[0.4em] tm-ink focus:border-[#2563EB] focus:outline-none tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={busy || otpCode.length !== 6}
                        className="w-full h-12 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm active:scale-[0.98] transition-transform disabled:opacity-50"
                      >
                        {busy ? '...' : t('Verify & Open Admin', 'تحقق وفتح لوحة الإدارة', 'Vérifier et ouvrir')}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Sign Out */}
        <button
          type="button"
          onClick={onLogout}
          className="w-full h-11 rounded-full tm-surface border border-rose-500/25 text-rose-600 text-xs font-bold active:scale-[0.98] transition-transform flex items-center justify-center gap-2"
        >
          <SignOut size={16} weight="regular" />
          <span>{t('Sign Out', 'تسجيل الخروج', 'Se déconnecter')}</span>
        </button>
      </div>
    </div>
  );
}
