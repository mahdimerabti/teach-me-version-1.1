import React, { useEffect, useState } from 'react';
import { makeT } from '../i18n';
import { Key, Eye, EyeSlash, Warning, X } from '@phosphor-icons/react';
import { supabase, authLog } from '../lib/supabase';
import { validatePasswordStrength } from '../lib/security';
import { useBackHandler } from '../lib/backNavigation';
import { MorphButton, Shake, SuccessCheck } from './motion';

interface SetPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'en' | 'ar' | 'fr';
  title?: string;
  description?: string;
}

export default function SetPasswordModal({
  isOpen,
  onClose,
  language,
  title,
  description
}: SetPasswordModalProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorShakeKey, setErrorShakeKey] = useState(0);
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (error) {
      setErrorShakeKey((k) => k + 1);
    }
  }, [error]);

  useBackHandler(() => {
    onClose();
    return true;
  }, isOpen);

  if (!isOpen) return null;

  const t = makeT(language);

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!password || !confirmPassword) {
      setError(t('Please fill in both password fields', 'يرجى إدخال كلمة المرور وتأكيدها'));
      return;
    }

    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      setError(
        strength.reason === 'long'
          ? t('Password must not exceed 128 characters', 'كلمة المرور يجب ألا تتجاوز 128 حرفاً')
          : t(
              'Password must be at least 8 characters and include both letters and numbers',
              'كلمة المرور يجب أن تتكون من 8 أحرف على الأقل وتحتوي على حروف وأرقام',
              'Le mot de passe doit contenir au moins 8 caractères avec des lettres et des chiffres'
            )
      );
      return;
    }

    if (password !== confirmPassword) {
      setError(t('Passwords do not match', 'كلمات المرور غير متطابقة'));
      return;
    }

    setLoading(true);
    try {
      authLog('Invoking supabase.auth.updateUser({ password })');
      const { error: updateErr } = await supabase.auth.updateUser({
        password: password
      });

      if (updateErr) throw updateErr;

      authLog('Password updated successfully');
      setSuccess(t(
        'Password updated successfully! You can now log in using email & password.',
        'تم تحديث كلمة المرور بنجاح! يمكنك الآن تسجيل الدخول بالبريد وكلمة المرور.',
        'Mot de passe mis à jour avec succès !'
      ));

      setTimeout(() => {
        setPassword('');
        setConfirmPassword('');
        setSuccess('');
        onClose();
      }, 1800);
    } catch (err: any) {
      authLog('Password update error:', err.message);
      setError(err.message || t('Failed to update password', 'فشل تحديث كلمة المرور'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm tm-scrim-fade">
      <div role="dialog" aria-modal="true" className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-200 p-6 relative overflow-hidden tm-dialog-pop">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close', 'إغلاق', 'Fermer')}
          className="absolute top-3 end-3 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-full hover:bg-slate-100 tm-pressable select-none"
        >
          <X size={20} weight="bold" />
        </button>

        <div className="flex items-center gap-3 mb-4 pe-10">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
            <Key size={22} weight="duotone" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0F172A]">
              {title || t('Set Email Password', 'تعيين كلمة مرور البريد', 'Définir un mot de passe')}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {description || t('Enable logging in with Email & Password for this account', 'تمكين تسجيل الدخول بالبريد وكلمة المرور لهذا الحساب')}
            </p>
          </div>
        </div>

        <form onSubmit={handleSetPassword} className="space-y-4 mt-2">
          <div>
            <label htmlFor="set-pass-new" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t('New Password', 'كلمة المرور الجديدة', 'Nouveau mot de passe')}
            </label>
            <div className="relative">
              <input
                id="set-pass-new"
                name="newPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="••••••••"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full min-h-[48px] ps-4 pe-12 py-3 rounded-xl border border-slate-200 text-base sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(s => !s)}
                aria-label={showPassword ? t('Hide password', 'إخفاء كلمة المرور', 'Masquer') : t('Show password', 'إظهار كلمة المرور', 'Afficher')}
                className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-700 transition-colors select-none"
              >
                {showPassword ? <EyeSlash size={20} weight="regular" /> : <Eye size={20} weight="regular" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="set-pass-confirm" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t('Confirm Password', 'تأكيد كلمة المرور', 'Confirmer le mot de passe')}
            </label>
            <input
              id="set-pass-confirm"
              name="confirmPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-slate-200 text-base sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 transition-colors"
            />
          </div>

          {success && (
            <div role="status" className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs font-semibold flex flex-col items-center text-center gap-2.5">
              <SuccessCheck size={48} />
              <p>{success}</p>
            </div>
          )}

          {error && (
            <Shake triggerKey={errorShakeKey}>
              <div role="alert" className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs font-medium flex items-center gap-2">
                <Warning size={18} weight="fill" className="text-red-600 shrink-0" />
                <p>{error}</p>
              </div>
            </Shake>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[48px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-sm tm-pressable select-none"
            >
              {t('Cancel', 'إلغاء', 'Annuler')}
            </button>
            <div className="flex-1">
              <MorphButton
                type="submit"
                state={loading ? 'loading' : success ? 'success' : 'idle'}
                loadingLabel={t('Updating...', 'جاري التحديث...')}
                heightClass="h-[48px]"
                className="rounded-xl text-sm font-semibold"
              >
                {t('Save Password', 'حفظ كلمة المرور', 'Enregistrer')}
              </MorphButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
