import React, { useEffect, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';

export type CorrectionTarget =
  | {
      kind: 'customer_tx';
      customerId: string;
      txId: string;
      txType: string;
      productName: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      amount: number;
      txDate: string;
      notes: string;
    }
  | {
      kind: 'employee_ledger';
      employeeId: string;
      entryId: string;
      entryType: 'advance' | 'deduction' | 'salary_paid' | 'bonus';
      amount: number;
      notes: string;
    };

interface CorrectionModalProps {
  target: CorrectionTarget | null;
  onClose: () => void;
  onSaved: () => void;
}

export const CorrectionModal: React.FC<CorrectionModalProps> = ({ target, onClose, onSaved }) => {
  const { t } = useI18n();
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [amount, setAmount] = useState('');
  const [txDate, setTxDate] = useState('');
  const [entryType, setEntryType] = useState<'advance' | 'deduction' | 'salary_paid' | 'bonus'>('advance');
  const [notes, setNotes] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setError(null);
    setReason('');
    if (target.kind === 'customer_tx') {
      setQuantity(String(target.quantity));
      setUnitPrice(String(target.unitPrice));
      setAmount(String(target.amount));
      setTxDate(target.txDate);
      setNotes(target.notes);
    } else {
      setEntryType(target.entryType);
      setAmount(String(target.amount));
      setNotes(target.notes);
    }
  }, [target]);

  if (!target) return null;

  const isDelivery = target.kind === 'customer_tx' && target.txType === 'delivery';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (target.kind === 'customer_tx') {
        await apiFetch(`/api/customers/${target.customerId}/transactions/${target.txId}/correct`, {
          method: 'POST',
          body: JSON.stringify({
            reason: reason.trim(),
            quantity: isDelivery ? Number(quantity) : undefined,
            unitPrice: isDelivery ? Number(unitPrice) : undefined,
            amount: isDelivery ? Math.round(Number(quantity) * Number(unitPrice) * 100) / 100 : Number(amount),
            txDate,
            notes,
          }),
        });
      } else {
        await apiFetch(`/api/employees/${target.employeeId}/ledger/${target.entryId}/correct`, {
          method: 'POST',
          body: JSON.stringify({
            reason: reason.trim(),
            entryType,
            amount: Number(amount),
            notes,
          }),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[#23304F] bg-[#0D1322] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">{t.corrections.modalTitle}</h3>
            <p className="mt-1 text-xs text-[#98A4BE] flex items-start gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#D4AF37] mt-0.5" />
              <span>{t.corrections.immutableNotice}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#98A4BE] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {isDelivery && target.kind === 'customer_tx' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#8D99B5] mb-1">
                  {t.corrections.quantityLabel} ({target.unit})
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8D99B5] mb-1">{t.corrections.unitPriceLabel}</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono tabular-nums"
                />
              </div>
            </div>
          )}

          {target.kind === 'employee_ledger' && (
            <div>
              <label className="block text-[11px] text-[#8D99B5] mb-1">{t.corrections.entryTypeLabel}</label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as typeof entryType)}
                className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white"
              >
                <option value="advance">{t.employees.entryTypes.advance}</option>
                <option value="deduction">{t.employees.entryTypes.deduction}</option>
                <option value="salary_paid">{t.employees.entryTypes.salary_paid}</option>
                <option value="bonus">{t.employees.entryTypes.bonus}</option>
              </select>
            </div>
          )}

          {!isDelivery && (
            <div>
              <label className="block text-[11px] text-[#8D99B5] mb-1">{t.corrections.amountLabel}</label>
              <input
                type="number"
                step="1"
                min="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono tabular-nums"
              />
            </div>
          )}

          {target.kind === 'customer_tx' && (
            <div>
              <label className="block text-[11px] text-[#8D99B5] mb-1">{t.corrections.dateLabel}</label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] text-[#8D99B5] mb-1">{t.corrections.notesLabel}</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#E8CC75] mb-1">
              {t.corrections.reasonLabel}
            </label>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t.corrections.reasonPlaceholder}
              className="w-full min-h-[42px] rounded-xl border border-[#D4AF37]/40 bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-[#23304F] bg-[#131B2E] px-4 text-xs font-medium text-[#C8D2E6] cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || !reason.trim()}
              className="min-h-[42px] rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] disabled:opacity-50 cursor-pointer"
            >
              {t.corrections.saveCorrectionBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
