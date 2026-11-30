import React, { useEffect, useState } from 'react';
import { ArrowRight, Building2, Check, Globe, Mic, Sparkles } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch, setAuthToken } from '../lib/api';
import { AuthUser, BusinessInfo } from '../types';

interface OnboardingFlowProps {
  onComplete: (payload: {
    user: AuthUser;
    businesses: BusinessInfo[];
    activeBusinessId: string;
  }) => void;
}

type Step = 'splash' | 'welcome' | 'auth' | 'business';

export const VaaniLogoMark: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const dim = size === 'lg' ? 'h-16 w-16' : 'h-8 w-8';
  return (
    <div
      className={`${dim} relative inline-flex items-center justify-center rounded-2xl border border-[#D4AF37]/50 bg-gradient-to-br from-[#16213B] to-[#080C17] shadow-lg shadow-[#D4AF37]/15`}
    >
      <svg viewBox="0 0 48 48" className="h-3/4 w-3/4" fill="none" aria-hidden="true">
        <path
          d="M11 16L24 36L37 16"
          stroke="#E8CC75"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M24 10V22" stroke="#D4AF37" strokeWidth="3" strokeLinecap="round" />
        <path d="M18 13V19" stroke="#D4AF37" strokeOpacity="0.65" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M30 13V19" stroke="#D4AF37" strokeOpacity="0.65" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </div>
  );
};

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({ onComplete }) => {
  const { lang, setLang, t } = useI18n();
  const [step, setStep] = useState<Step>('splash');
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auth form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regBizName, setRegBizName] = useState('');
  const [regBizType, setRegBizType] = useState('dairy');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  // Authenticated state before final business confirmation
  const [authedUser, setAuthedUser] = useState<AuthUser | null>(null);
  const [businesses, setBusinesses] = useState<BusinessInfo[]>([]);
  const [activeBizId, setActiveBizId] = useState('');
  const [newBizName, setNewBizName] = useState('');
  const [newBizType, setNewBizType] = useState('dairy');

  useEffect(() => {
    if (step !== 'splash') return;
    const timer = setTimeout(() => setStep('welcome'), 900);
    return () => clearTimeout(timer);
  }, [step]);

  const handleDemoQuickStart = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        activeBusinessId: string;
        businesses: BusinessInfo[];
      }>('/api/auth/demo', { method: 'POST' });
      setAuthToken(res.token);
      setAuthedUser(res.user);
      setBusinesses(res.businesses);
      setActiveBizId(res.activeBusinessId);
      setStep('business');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.app.unableToStart);
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        activeBusinessId: string;
        businesses: BusinessInfo[];
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      setAuthedUser(res.user);
      setBusinesses(res.businesses);
      setActiveBizId(res.activeBusinessId);
      setStep('business');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: string;
        user: AuthUser;
        activeBusinessId: string;
        businesses: BusinessInfo[];
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          password: regPassword,
          businessName: regBizName,
          businessType: regBizType,
        }),
      });
      setAuthToken(res.token);
      setAuthedUser(res.user);
      setBusinesses(res.businesses);
      setActiveBizId(res.activeBusinessId);
      setStep('business');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleSelectBusiness = async (bizId: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/businesses/switch', {
        method: 'POST',
        body: JSON.stringify({ businessId: bizId }),
      });
      setActiveBizId(bizId);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBizName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ activeBusinessId: string; businesses: BusinessInfo[] }>('/api/businesses', {
        method: 'POST',
        body: JSON.stringify({ name: newBizName.trim(), businessType: newBizType }),
      });
      setBusinesses(res.businesses);
      setActiveBizId(res.activeBusinessId);
      setNewBizName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center bg-[#070B14] px-4 py-8 text-[#F4F6FA]">
      <div className="w-full max-w-md space-y-6">
        {step === 'splash' && (
          <div className="rounded-3xl border border-[#1B253E] bg-[#0D1322] p-8 text-center space-y-5">
            <div className="flex justify-center">
              <VaaniLogoMark size="lg" />
            </div>
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-white">
                Vaani<span className="text-[#D4AF37]">OS</span>
              </h1>
              <p className="mt-1.5 text-sm text-[#98A4BE]">{t.onboarding.splashTagline}</p>
            </div>
            <button
              type="button"
              onClick={() => setStep('welcome')}
              className="min-h-[44px] w-full rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
            >
              {t.onboarding.getStartedBtn}
            </button>
          </div>
        )}

        {step === 'welcome' && (
          <div className="rounded-3xl border border-[#1B253E] bg-[#0D1322] p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-3.5">
              <VaaniLogoMark size="sm" />
              <div>
                <div className="font-display text-xl font-bold text-white">
                  Vaani<span className="text-[#D4AF37]">OS</span>
                </div>
                <div className="text-xs text-[#98A4BE]">{t.onboarding.splashTagline}</div>
              </div>
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl font-bold text-white leading-tight">
                {t.onboarding.welcomeTitle}
              </h1>
              <p className="text-sm text-[#A5B1CB] leading-relaxed">{t.onboarding.welcomeDesc}</p>
            </div>

            {/* Step: Language Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E8CC75]">
                <Globe className="h-4 w-4" />
                <span>{t.onboarding.chooseLangTitle}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`min-h-[48px] rounded-xl border px-4 text-sm font-semibold transition cursor-pointer ${
                    lang === 'en'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E8CC75]'
                      : 'border-[#23304F] bg-[#080C17] text-[#C8D2E6]'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLang('hi')}
                  className={`min-h-[48px] rounded-xl border px-4 text-sm font-semibold transition cursor-pointer ${
                    lang === 'hi'
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E8CC75]'
                      : 'border-[#23304F] bg-[#080C17] text-[#C8D2E6]'
                  }`}
                >
                  हिंदी
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleDemoQuickStart}
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] transition disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>{busy ? t.common.loading : t.onboarding.demoQuickBtn}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setStep('auth');
                }}
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#23304F] bg-[#131B2E] px-4 text-sm font-medium text-[#E2E8F5] hover:border-[#D4AF37]/50 transition cursor-pointer"
              >
                <span>{t.onboarding.getStartedBtn}</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </div>
        )}

        {step === 'auth' && (
          <div className="rounded-3xl border border-[#1B253E] bg-[#0D1322] p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <VaaniLogoMark size="sm" />
                <h2 className="font-display text-lg font-semibold text-white">
                  {authTab === 'login' ? t.onboarding.signInTitle : t.onboarding.registerTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setStep('welcome')}
                className="min-h-[38px] rounded-lg border border-[#23304F] px-3 text-xs text-[#98A4BE] hover:text-white cursor-pointer"
              >
                {t.onboarding.backBtn}
              </button>
            </div>

            <div className="grid grid-cols-2 rounded-xl border border-[#1B253E] bg-[#080C17] p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition cursor-pointer ${
                  authTab === 'login' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
                }`}
              >
                {t.settings.signInTab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setError(null);
                }}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition cursor-pointer ${
                  authTab === 'register' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
                }`}
              >
                {t.settings.newAccountTab}
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            {authTab === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.settings.emailPlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B]"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.settings.passwordPlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] cursor-pointer"
                >
                  {busy ? t.common.loading : t.settings.signInBtn}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <input
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder={t.settings.ownerNamePlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    required
                    value={regBizName}
                    onChange={(e) => setRegBizName(e.target.value)}
                    placeholder={t.settings.firstBizPlaceholder}
                    className="col-span-2 min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B]"
                  />
                  <select
                    value={regBizType}
                    onChange={(e) => setRegBizType(e.target.value)}
                    className="min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-2 text-xs text-white"
                  >
                    <option value="dairy">{t.settings.businessTypes.dairy}</option>
                    <option value="grocery">{t.settings.businessTypes.grocery}</option>
                    <option value="retail">{t.settings.businessTypes.retail}</option>
                  </select>
                </div>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder={t.settings.emailAddressPlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={t.settings.minPasswordPlaceholder}
                  className="w-full min-h-[46px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[46px] rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] cursor-pointer"
                >
                  {busy ? t.common.loading : t.settings.createAccountBtn}
                </button>
              </form>
            )}
          </div>
        )}

        {step === 'business' && authedUser && (
          <div className="rounded-3xl border border-[#1B253E] bg-[#0D1322] p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#E8CC75]">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  {t.onboarding.businessSetupTitle}
                </h2>
                <p className="text-xs text-[#98A4BE]">{authedUser.name} · {authedUser.email}</p>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div className="space-y-2">
              {businesses.map((b) => {
                const selected = b.id === activeBizId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleSelectBusiness(b.id)}
                    className={`w-full min-h-[52px] flex items-center justify-between rounded-xl border px-4 py-2.5 text-left transition cursor-pointer ${
                      selected
                        ? 'border-[#D4AF37] bg-[#141E36] text-white'
                        : 'border-[#23304F] bg-[#080C17] text-[#C8D2E6] hover:border-[#D4AF37]/50'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">{b.name}</div>
                      <div className="text-[11px] text-[#8D99B5]">
                        {t.settings.businessTypes[b.business_type as keyof typeof t.settings.businessTypes] ||
                          b.business_type}
                      </div>
                    </div>
                    {selected && <Check className="h-4 w-4 text-[#D4AF37]" />}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleCreateBusiness} className="border-t border-[#162038] pt-4 space-y-2.5">
              <div className="text-xs font-medium text-[#98A4BE]">{t.settings.createBusinessTitle}</div>
              <div className="flex gap-2">
                <input
                  value={newBizName}
                  onChange={(e) => setNewBizName(e.target.value)}
                  placeholder={t.settings.businessNamePlaceholder}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B]"
                />
                <select
                  value={newBizType}
                  onChange={(e) => setNewBizType(e.target.value)}
                  className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-2 text-xs text-white"
                >
                  <option value="dairy">{t.settings.businessTypes.dairy}</option>
                  <option value="grocery">{t.settings.businessTypes.grocery}</option>
                  <option value="retail">{t.settings.businessTypes.retail}</option>
                </select>
                <button
                  type="submit"
                  disabled={busy || !newBizName.trim()}
                  className="min-h-[44px] rounded-xl border border-[#D4AF37]/40 bg-[#131B2E] px-3.5 text-xs font-semibold text-[#E8CC75] disabled:opacity-45 cursor-pointer"
                >
                  {t.employees.addBtn}
                </button>
              </div>
            </form>

            <button
              type="button"
              disabled={busy || !activeBizId}
              onClick={() =>
                onComplete({
                  user: authedUser,
                  businesses,
                  activeBusinessId: activeBizId,
                })
              }
              className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
            >
              <Mic className="h-4 w-4 shrink-0" />
              <span>{t.onboarding.enterWorkspaceBtn}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
