import React, { useEffect, useState } from 'react';
import { Building2, Check, Globe, LogIn, Plus, ShieldCheck, Smartphone, UserPlus, Volume2 } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch, setAuthToken } from '../lib/api';
import {
  GEMINI_VOICE_OPTIONS,
  isTtsSupported,
  loadTtsSettings,
  saveTtsSettings,
  speakWithSettings,
  subscribeTtsVoices,
  TtsSettings,
} from '../lib/tts';
import { AuthUser, BusinessInfo, CustomerItem, EmployeeItem } from '../types';
import { ActionBanner, UndoableNotice } from './ActionBanner';
import { BusinessMemorySection } from './BusinessMemorySection';
import { LanguageToggle } from './LanguageToggle';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsSectionProps {
  user: AuthUser;
  businesses: BusinessInfo[];
  activeBusinessId: string;
  customers: CustomerItem[];
  employees: EmployeeItem[];
  onAuthChanged: (payload: {
    user: AuthUser;
    businesses: BusinessInfo[];
    activeBusinessId: string;
  }) => void;
  onBusinessSwitched: (businessId: string, businesses?: BusinessInfo[]) => void;
  onRefresh: () => void;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  user,
  businesses,
  activeBusinessId,
  customers,
  employees,
  onAuthChanged,
  onBusinessSwitched,
  onRefresh,
}) => {
  const { t } = useI18n();
  const [accountTab, setAccountTab] = useState<'businesses' | 'login' | 'register'>('businesses');
  const [newBizName, setNewBizName] = useState('');
  const [newBizType, setNewBizType] = useState<'dairy' | 'grocery' | 'retail'>('dairy');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regBizName, setRegBizName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<UndoableNotice | null>(null);
  const [ttsSettings, setTtsSettings] = useState<TtsSettings>(() => loadTtsSettings());
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsTestNote, setTtsTestNote] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeTtsVoices(setVoices);
    const sync = () => setTtsSettings(loadTtsSettings());
    window.addEventListener('vaanios_tts_changed', sync);
    return () => {
      unsub();
      window.removeEventListener('vaanios_tts_changed', sync);
    };
  }, []);

  const updateTts = (patch: Partial<TtsSettings>) => {
    const next = saveTtsSettings(patch);
    setTtsSettings(next);
    window.dispatchEvent(new Event('vaanios_tts_changed'));
  };

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId);

  const handleSwitchBusiness = async (businessId: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/businesses/switch', {
        method: 'POST',
        body: JSON.stringify({ businessId }),
      });
      onBusinessSwitched(businessId);
      setNotice({ message: t.settings.businessSwitched });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ activeBusinessId: string; businesses: BusinessInfo[] }>('/api/businesses', {
        method: 'POST',
        body: JSON.stringify({ name: newBizName, businessType: newBizType }),
      });
      setNewBizName('');
      onBusinessSwitched(res.activeBusinessId, res.businesses);
      setNotice({ message: t.settings.businessCreated });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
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
      onAuthChanged({ user: res.user, businesses: res.businesses, activeBusinessId: res.activeBusinessId });
      setNotice({ message: t.settings.signedInSuccess });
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
          email,
          password,
          businessName: regBizName,
          businessType: newBizType,
        }),
      });
      setAuthToken(res.token);
      onAuthChanged({ user: res.user, businesses: res.businesses, activeBusinessId: res.activeBusinessId });
      setNotice({ message: t.settings.signedInSuccess });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleDemoReset = async () => {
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
      onAuthChanged({ user: res.user, businesses: res.businesses, activeBusinessId: res.activeBusinessId });
      setNotice({ message: t.settings.signedInSuccess });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-white">{t.settings.title}</h2>
        <p className="text-xs text-[#98A4BE] mt-0.5">{t.settings.subtitle}</p>
      </div>

      <ActionBanner notice={notice} onDismiss={() => setNotice(null)} />

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Language Preference Card */}
      <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Globe className="h-4 w-4 text-[#D4AF37]" />
            <span>{t.settings.languageSectionTitle}</span>
          </div>
          <p className="text-xs text-[#98A4BE] leading-relaxed">{t.settings.languageSectionDesc}</p>
        </div>
        <LanguageToggle />
      </section>

      {/* Vaani Voice & Accent (TTS) Card */}
      {isTtsSupported() && (
        <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 max-w-xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Volume2 className="h-4 w-4 text-[#D4AF37]" />
                <span>{t.tts.sectionTitle}</span>
              </div>
              <p className="text-xs text-[#98A4BE] leading-relaxed">{t.tts.sectionDesc}</p>
            </div>
            <button
              type="button"
              onClick={() => updateTts({ enabled: !ttsSettings.enabled })}
              className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                ttsSettings.enabled
                  ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#E8CC75]'
                  : 'border-[#23304F] bg-[#080C17] text-[#98A4BE]'
              }`}
            >
              {ttsSettings.enabled ? t.chat.ttsOn : t.chat.ttsOff}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs text-[#98A4BE]">{t.tts.voiceLabel}</label>
              <select
                value={ttsSettings.voiceURI}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith('gemini:')) {
                    updateTts({ voiceURI: val, geminiVoice: val.slice('gemini:'.length) as TtsSettings['geminiVoice'] });
                  } else {
                    updateTts({ voiceURI: val });
                  }
                }}
                className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="auto">{t.tts.autoVoiceOption}</option>
                <optgroup label={t.tts.aiVoiceGroupLabel}>
                  {GEMINI_VOICE_OPTIONS.map((gv) => (
                    <option key={gv.id} value={`gemini:${gv.id}`}>
                      {gv.label}
                    </option>
                  ))}
                </optgroup>
                {voices.length > 0 && (
                  <optgroup label={t.tts.deviceVoiceGroupLabel}>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex-1 space-y-1">
                <div className="flex items-center justify-between text-xs text-[#98A4BE]">
                  <span>{t.tts.speedLabel}</span>
                  <span className="font-mono text-[#E8CC75]">{ttsSettings.rate.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.25}
                  step={0.05}
                  value={ttsSettings.rate}
                  onChange={(e) => updateTts({ rate: Number(e.target.value) })}
                  className="w-full accent-[#D4AF37] cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setTtsTestNote(null);
                  speakWithSettings(t.tts.samplePhrase, 'hi', { ...ttsSettings, enabled: true }, {
                    onFallback: (reason) => setTtsTestNote(reason || t.tts.fallbackNotice),
                  });
                }}
                className="min-h-[42px] rounded-xl border border-[#D4AF37]/45 bg-[#131B2E] px-3.5 text-xs font-semibold text-[#E8CC75] hover:border-[#D4AF37] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.tts.testVoiceBtn}
              </button>
            </div>
          </div>

          {(ttsTestNote || voices.length === 0) && (
            <p className="text-xs text-[#8D99B5]">
              {ttsTestNote || t.tts.noVoicesFound}
            </p>
          )}
        </section>
      )}

      {/* Businesses & Account Card */}
      <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">{t.settings.businessSectionTitle}</h3>
            <p className="text-xs text-[#98A4BE] mt-0.5">
              {t.settings.signedInAs}: <span className="text-white">{user.name}</span> ({user.email})
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[#1B253E] bg-[#080C17] p-1">
            <button
              type="button"
              onClick={() => setAccountTab('businesses')}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold cursor-pointer ${
                accountTab === 'businesses' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
              }`}
            >
              {t.settings.businessesTab} ({businesses.length})
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('login')}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold cursor-pointer ${
                accountTab === 'login' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
              }`}
            >
              {t.settings.signInTab}
            </button>
            <button
              type="button"
              onClick={() => setAccountTab('register')}
              className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold cursor-pointer ${
                accountTab === 'register' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
              }`}
            >
              {t.settings.newAccountTab}
            </button>
          </div>
        </div>

        {accountTab === 'businesses' && (
          <div className="space-y-4">
            <div className="divide-y divide-[#162038] rounded-xl border border-[#1B253E] bg-[#080C17]">
              {businesses.map((b) => {
                const active = b.id === activeBusinessId;
                const typeLabel =
                  t.settings.businessTypes[b.business_type as keyof typeof t.settings.businessTypes] || b.business_type;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleSwitchBusiness(b.id)}
                    className="w-full min-h-[58px] flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#11192D] transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Building2 className={`h-4 w-4 ${active ? 'text-[#D4AF37]' : 'text-[#7E8AA8]'}`} />
                      <div>
                        <div className="text-sm font-semibold text-white">{b.name}</div>
                        <div className="text-xs text-[#8D99B5]">
                          {typeLabel} · {t.settings.isolatedData}
                        </div>
                      </div>
                    </div>
                    {active && <Check className="h-4 w-4 text-[#D4AF37]" />}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleCreateBusiness} className="space-y-2.5 border-t border-[#162038] pt-4">
              <div className="text-xs font-semibold text-[#D4AF37]">{t.settings.createBusinessTitle}</div>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  required
                  value={newBizName}
                  onChange={(e) => setNewBizName(e.target.value)}
                  placeholder={t.settings.businessNamePlaceholder}
                  className="sm:col-span-2 min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white"
                />
                <select
                  value={newBizType}
                  onChange={(e) => setNewBizType(e.target.value as 'dairy' | 'grocery' | 'retail')}
                  className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
                >
                  <option value="dairy">{t.settings.businessTypes.dairy}</option>
                  <option value="grocery">{t.settings.businessTypes.grocery}</option>
                  <option value="retail">{t.settings.businessTypes.retail}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1A2542] border border-[#D4AF37]/35 px-5 text-xs font-semibold text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{t.settings.addBusinessBtn}</span>
              </button>
            </form>
          </div>
        )}

        {accountTab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3 max-w-md">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.settings.emailPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.settings.passwordPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-sm font-semibold text-[#070B14] cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                <span>{t.settings.signInBtn}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDemoReset}
                className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#131B2E] px-4 text-xs font-medium text-[#E8CC75] cursor-pointer"
              >
                {t.settings.useDemoBtn}
              </button>
            </div>
          </form>
        )}

        {accountTab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3 max-w-md">
            <input
              required
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              placeholder={t.settings.ownerNamePlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white"
            />
            <input
              required
              value={regBizName}
              onChange={(e) => setRegBizName(e.target.value)}
              placeholder={t.settings.firstBizPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.settings.emailAddressPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t.settings.minPasswordPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>{t.settings.createAccountBtn}</span>
            </button>
          </form>
        )}
      </section>

      {/* Business Memory & Voice Aliases (preserved directly inside Settings!) */}
      <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-6">
        <BusinessMemorySection
          customers={customers}
          employees={employees}
          businessName={activeBusiness?.name || t.app.businessFallback}
          onRefresh={onRefresh}
        />
      </section>

      {/* Privacy, Access Control & Audit Policy Card */}
      <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
            <span>{t.privacy.sectionTitle}</span>
          </div>
          <p className="text-xs text-[#98A4BE]">{t.privacy.sectionDesc}</p>
        </div>
        <ul className="space-y-1.5 text-xs text-[#C8D2E6] list-disc pl-5">
          {t.privacy.points.map((pt) => (
            <li key={pt} className="leading-relaxed">
              {pt}
            </li>
          ))}
        </ul>
      </section>

      {/* Install & Connectivity Card */}
      <section className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Smartphone className="h-4 w-4 text-[#D4AF37]" />
            <span>{t.settings.appSectionTitle}</span>
          </div>
          <p className="text-xs text-[#98A4BE]">{t.settings.appSectionDesc}</p>
        </div>
        <PWAInstallButton />
      </section>
    </div>
  );
};
