import React, { useState } from 'react';
import { Building2, Check, LogIn, Plus, UserPlus, X } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch, setAuthToken } from '../lib/api';
import { AuthUser, BusinessInfo } from '../types';

interface BusinessAccountModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser;
  businesses: BusinessInfo[];
  activeBusinessId: string;
  onAuthChanged: (payload: {
    user: AuthUser;
    businesses: BusinessInfo[];
    activeBusinessId: string;
  }) => void;
  onBusinessSwitched: (businessId: string, businesses?: BusinessInfo[]) => void;
}

export const BusinessAccountModal: React.FC<BusinessAccountModalProps> = ({
  open,
  onClose,
  user,
  businesses,
  activeBusinessId,
  onAuthChanged,
  onBusinessSwitched,
}) => {
  const { t } = useI18n();
  const [newBizName, setNewBizName] = useState('');
  const [newBizType, setNewBizType] = useState('dairy');
  const [authTab, setAuthTab] = useState<'businesses' | 'login' | 'register'>('businesses');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regBizName, setRegBizName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSwitchBusiness = async (businessId: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/businesses/switch', {
        method: 'POST',
        body: JSON.stringify({ businessId }),
      });
      onBusinessSwitched(businessId);
      onClose();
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
      onClose();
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
      onClose();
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
      onClose();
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
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#1E2A45] bg-[#0D1322] p-5 sm:p-6 text-[#F4F6FA] shadow-2xl max-h-[90dvh] overflow-y-auto space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-semibold">{t.settings.businessSectionTitle}</h3>
            <p className="text-xs text-[#98A4BE]">
              {t.settings.signedInAs}: {user.name} ({user.email})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#98A4BE] hover:bg-[#162038] hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="inline-flex rounded-xl border border-[#1B253E] bg-[#080C17] p-1">
          <button
            type="button"
            onClick={() => setAuthTab('businesses')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold cursor-pointer ${
              authTab === 'businesses' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
            }`}
          >
            {t.settings.businessesTab} ({businesses.length})
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('login')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold cursor-pointer ${
              authTab === 'login' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
            }`}
          >
            {t.settings.signInTab}
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('register')}
            className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold cursor-pointer ${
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

        {authTab === 'businesses' && (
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
                    className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#11192D] transition cursor-pointer"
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
                  className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white"
                />
                <select
                  value={newBizType}
                  onChange={(e) => setNewBizType(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
                >
                  <option value="dairy">{t.settings.businessTypes.dairy}</option>
                  <option value="grocery">{t.settings.businessTypes.grocery}</option>
                  <option value="retail">{t.settings.businessTypes.retail}</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1A2542] border border-[#D4AF37]/35 text-xs font-semibold text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{t.settings.addBusinessBtn}</span>
              </button>
            </form>
          </div>
        )}

        {authTab === 'login' && (
          <form onSubmit={handleLogin} className="space-y-3">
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
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] cursor-pointer"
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

        {authTab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3">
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
      </div>
    </div>
  );
};
