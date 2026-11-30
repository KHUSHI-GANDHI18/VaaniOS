import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Mail, Phone, Plus, Trash2, X } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import {
  ContactEntityType,
  ContactType,
  ContactVerificationStatus,
  PersonContact,
} from '../types';

interface ContactsPanelProps {
  entityType: ContactEntityType;
  entityId: string;
  entityName: string;
  contacts: PersonContact[];
  onUpdated: () => void;
}

const COUNTRY_CODES = ['+91', '+1', '+44', '+971', '+61', '+65'];

export const ContactsPanel: React.FC<ContactsPanelProps> = ({
  entityType,
  entityId,
  entityName,
  contacts,
  onUpdated,
}) => {
  const { t } = useI18n();
  const [showAdd, setShowAdd] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [contactName, setContactName] = useState(entityName);
  const [countryCode, setCountryCode] = useState('+91');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [contactType, setContactType] = useState<ContactType>('primary');
  const [verificationStatus, setVerificationStatus] = useState<ContactVerificationStatus>('unverified');
  const [isPrimary, setIsPrimary] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/contacts/${entityType}/${entityId}`, {
        method: 'POST',
        body: JSON.stringify({
          contactName: contactName.trim() || entityName,
          countryCode,
          mobileNumber: mobileNumber.trim(),
          email: email.trim(),
          contactType,
          verificationStatus,
          isPrimary,
        }),
      });
      setMobileNumber('');
      setEmail('');
      setShowAdd(false);
      setFeedback(t.contacts.contactSaved);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleCycleVerification = async (c: PersonContact) => {
    const nextOrder: Record<ContactVerificationStatus, ContactVerificationStatus> = {
      unverified: 'pending',
      pending: 'verified',
      verified: 'unverified',
    };
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/contacts/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ verificationStatus: nextOrder[c.verification_status] }),
      });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleSetPrimary = async (c: PersonContact) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/contacts/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPrimary: true }),
      });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (contactId: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/contacts/${contactId}`, { method: 'DELETE' });
      setFeedback(t.contacts.contactRemoved);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[#E2E8F5]">{t.contacts.sectionTitle}</div>
          <div className="text-[11px] text-[#7E8AA8]">{t.contacts.optionalHint}</div>
        </div>
        <button
          type="button"
          onClick={() => {
            setContactName(entityName);
            setShowAdd((v) => !v);
          }}
          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#131B2E] px-3 text-xs font-medium text-[#E8CC75] hover:border-[#D4AF37] whitespace-nowrap cursor-pointer"
        >
          {showAdd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{showAdd ? t.common.cancel : t.contacts.addContactBtn}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddContact} className="space-y-2.5 border-t border-[#162038] pt-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder={t.contacts.contactNamePlaceholder}
              className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white placeholder-[#5F6D8B]"
            />
            <div className="flex gap-2">
              <select
                aria-label={t.contacts.countryCodeLabel}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2 text-xs text-white font-mono"
              >
                {COUNTRY_CODES.map((cc) => (
                  <option key={cc} value={cc}>
                    {cc}
                  </option>
                ))}
              </select>
              <input
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder={t.contacts.mobilePlaceholder}
                className="w-full min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white font-mono tabular-nums placeholder-[#5F6D8B]"
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.contacts.emailPlaceholder}
              className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white placeholder-[#5F6D8B]"
            />
            <select
              aria-label={t.contacts.contactTypeLabel}
              value={contactType}
              onChange={(e) => setContactType(e.target.value as ContactType)}
              className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white"
            >
              {(['primary', 'billing', 'family', 'alternate', 'emergency'] as const).map((ct) => (
                <option key={ct} value={ct}>
                  {t.contacts.types[ct]}
                </option>
              ))}
            </select>
            <select
              aria-label={t.contacts.verificationLabel}
              value={verificationStatus}
              onChange={(e) => setVerificationStatus(e.target.value as ContactVerificationStatus)}
              className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white"
            >
              {(['unverified', 'pending', 'verified'] as const).map((vs) => (
                <option key={vs} value={vs}>
                  {t.contacts.verifications[vs]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#C8D2E6] cursor-pointer">
              <input
                type="checkbox"
                checked={isPrimary}
                onChange={(e) => setIsPrimary(e.target.checked)}
                className="h-4 w-4 accent-[#D4AF37]"
              />
              <span>{t.contacts.primaryLabel}</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] rounded-lg bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
            >
              {t.contacts.saveContactBtn}
            </button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="text-xs text-[#7885A3] py-1">{t.contacts.emptyContacts}</div>
      ) : (
        <div className="divide-y divide-[#162038]">
          {contacts.map((c) => {
            const revealed = Boolean(revealedIds[c.id]);
            const mobileDisplay = revealed
              ? `${c.country_code} ${c.mobile_number}`.trim()
              : c.masked_mobile;
            const emailDisplay = revealed ? c.email : c.masked_email;
            return (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-white">{c.contact_name || entityName}</span>
                    <span className="text-[#8D99B5]">· {t.contacts.types[c.contact_type]}</span>
                    {c.is_primary && <span className="text-[#D4AF37]">· {t.contacts.primaryLabel}</span>}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCycleVerification(c)}
                      className={`inline-flex items-center gap-1 cursor-pointer ${
                        c.verification_status === 'verified'
                          ? 'text-emerald-300'
                          : c.verification_status === 'pending'
                            ? 'text-[#E8CC75]'
                            : 'text-[#7E8AA8]'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{t.contacts.verifications[c.verification_status]}</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[#C8D2E6]">
                    {c.mobile_number && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3 text-[#D4AF37]" />
                        <span>{mobileDisplay}</span>
                      </span>
                    )}
                    {c.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3 text-[#8D99B5]" />
                        <span>{emailDisplay}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleReveal(c.id)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-[11px] text-[#C8D2E6] hover:border-[#D4AF37]/50 cursor-pointer"
                  >
                    {revealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    <span>{revealed ? t.contacts.hideContact : t.contacts.revealContact}</span>
                  </button>
                  {!c.is_primary && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSetPrimary(c)}
                      className="min-h-[34px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-[11px] text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
                    >
                      {t.contacts.setPrimary}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelete(c.id)}
                    aria-label={t.contacts.removeContactBtn}
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#23304F] bg-[#0D1322] text-[#8D99B5] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
