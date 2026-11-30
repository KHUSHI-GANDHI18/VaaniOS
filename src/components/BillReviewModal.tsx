import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MessageSquare,
  Printer,
  Share2,
  Send,
  X,
} from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { GeneratedBill, PersonContact } from '../types';
import { downloadBillPdf, formatBillShareMessage } from '../utils/billPdf';

interface BillReviewModalProps {
  bill: GeneratedBill | null;
  contacts: PersonContact[];
  onClose: () => void;
}

export const BillReviewModal: React.FC<BillReviewModalProps> = ({ bill, contacts, onClose }) => {
  const { t } = useI18n();
  const [approved, setApproved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    setApproved(false);
    setCopied(false);
    setShareError(null);
  }, [bill?.id]);

  if (!bill) return null;

  const messageLabels = {
    billNumberLabel: t.bills.billNumberLabel,
    businessLabel: t.bills.businessLabel,
    customerLabel: t.bills.customerLabel,
    billingPeriodLabel: t.bills.billingPeriodLabel,
    generatedDateLabel: t.bills.generatedDateLabel,
    previousBalanceLabel: t.bills.previousBalanceLabel,
    deliveriesTotalLabel: t.bills.deliveriesTotalLabel,
    paymentsReceivedLabel: t.bills.paymentsReceivedLabel,
    currentOutstandingLabel: t.bills.currentOutstandingLabel,
    paymentRowLabel: t.bills.paymentRowLabel,
  };

  const billMessage = formatBillShareMessage(bill, messageLabels);

  const primaryMobileContact =
    contacts.find((c) => c.is_primary && c.mobile_number.trim()) ||
    contacts.find((c) => c.mobile_number.trim());

  const cleanDigits = primaryMobileContact
    ? `${primaryMobileContact.country_code}${primaryMobileContact.mobile_number}`.replace(/[^\d]/g, '')
    : '';
  const e164Phone = primaryMobileContact
    ? `+${cleanDigits}`
    : '';

  const supportsWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    if (!approved) return;
    try {
      await navigator.clipboard.writeText(billMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setShareError(t.common.errorGeneric);
    }
  };

  const handleDownloadPdf = async () => {
    if (!approved) return;
    setDownloading(true);
    setShareError(null);
    try {
      await downloadBillPdf(bill, messageLabels);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    if (!approved || !supportsWebShare) return;
    setShareError(null);
    try {
      await navigator.share({
        title: `${bill.business_name} · ${bill.bill_number}`,
        text: billMessage,
      });
    } catch {
      // User cancelled native share sheet
    }
  };

  const translateUnit = (u: string) => {
    const key = u as keyof typeof t.customers.units;
    return t.customers.units[key] || u;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-sm overflow-y-auto">
      <div className="bill-print-sheet w-full max-w-2xl rounded-2xl border border-[#23304F] bg-[#0D1322] p-4 sm:p-6 space-y-5 my-auto max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-[#162038] pb-3 no-print">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">{t.bills.modalTitle}</h3>
            <div className="text-xs font-mono tabular-nums text-[#D4AF37]">
              {bill.bill_number} · {t.bills.generatedDateLabel}: {bill.generated_at.slice(0, 10)}
            </div>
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

        {/* Printable / Reviewable Bill Header */}
        <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs text-[#8D99B5]">{t.bills.businessLabel}</div>
              <div className="font-display text-lg font-semibold text-white">{bill.business_name}</div>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-xs text-[#8D99B5]">{t.bills.billNumberLabel}</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#D4AF37]">{bill.bill_number}</div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3 border-t border-[#162038] pt-3 text-xs">
            <div>
              <div className="text-[#8D99B5]">{t.bills.customerLabel}</div>
              <div className="font-medium text-white mt-0.5">
                {bill.customer_name} ({bill.customer_code})
              </div>
            </div>
            <div>
              <div className="text-[#8D99B5]">{t.bills.billingPeriodLabel}</div>
              <div className="font-mono tabular-nums text-white mt-0.5">
                {bill.period_start} → {bill.period_end}
              </div>
            </div>
            <div>
              <div className="text-[#8D99B5]">{t.bills.generatedDateLabel}</div>
              <div className="font-mono tabular-nums text-white mt-0.5">{bill.generated_at.slice(0, 10)}</div>
            </div>
          </div>
        </div>

        {/* Balance Breakdown Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3">
            <div className="text-[#8D99B5]">{t.bills.previousBalanceLabel}</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold text-white">
              ₹{bill.previous_balance.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3">
            <div className="text-[#8D99B5]">{t.bills.deliveriesTotalLabel}</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold text-white">
              ₹{bill.deliveries_total.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3">
            <div className="text-[#8D99B5]">{t.bills.paymentsReceivedLabel}</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold text-emerald-300">
              ₹{bill.payments_received.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-[#D4AF37]/40 bg-[#141E36] p-3">
            <div className="text-[#E8CC75]">{t.bills.currentOutstandingLabel}</div>
            <div className="mt-1 font-mono tabular-nums text-base font-bold text-[#E8CC75]">
              ₹{bill.current_outstanding.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Itemized Statement Table */}
        <div className="rounded-xl border border-[#1B253E] bg-[#080C17] overflow-hidden">
          {bill.items.length === 0 ? (
            <div className="p-5 text-center text-xs text-[#8D99B5]">{t.bills.noItemsInPeriod}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#162038] bg-[#11192D] text-[#98A4BE]">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">{t.bills.dateCol}</th>
                    <th className="px-3 py-2.5 font-medium">{t.bills.itemCol}</th>
                    <th className="px-3 py-2.5 font-medium text-right">{t.bills.qtyCol}</th>
                    <th className="px-3 py-2.5 font-medium text-right">{t.bills.rateCol}</th>
                    <th className="px-3 py-2.5 font-medium text-right">{t.bills.amountCol}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#162038]">
                  {bill.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-mono tabular-nums text-[#8D99B5] whitespace-nowrap">
                        {item.tx_date}
                      </td>
                      <td className="px-3 py-2 text-white">
                        {item.tx_type === 'delivery' ? item.product_name_snapshot : t.bills.paymentRowLabel}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#C8D2E6] whitespace-nowrap">
                        {item.tx_type === 'delivery' ? `${item.quantity} ${translateUnit(item.unit_snapshot)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-[#8D99B5] whitespace-nowrap">
                        {item.tx_type === 'delivery' ? `₹${item.unit_price_snapshot}` : '—'}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          item.tx_type === 'payment' ? 'text-emerald-300' : 'text-white'
                        }`}
                      >
                        {item.tx_type === 'payment' ? '-' : ''}₹{item.amount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Owner Review & Explicit Approval Gate (Never auto-sends!) */}
        <div className="no-print space-y-3 border-t border-[#162038] pt-4">
          <label className="flex items-start gap-2.5 rounded-xl border border-[#D4AF37]/35 bg-[#080C17] p-3 text-xs text-[#E2E8F5] cursor-pointer">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#D4AF37] shrink-0"
            />
            <span>{t.bills.approvalCheckbox}</span>
          </label>

          {!approved && <p className="text-[11px] text-[#8D99B5]">{t.bills.approvalRequiredHint}</p>}

          {shareError && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
              {shareError}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!approved || downloading}
              onClick={handleDownloadPdf}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.bills.downloadPdfBtn}</span>
            </button>

            <button
              type="button"
              disabled={!approved}
              onClick={() => window.print()}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#23304F] bg-[#131B2E] px-3.5 text-xs font-medium text-white hover:border-[#D4AF37]/50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>{t.bills.printBtn}</span>
            </button>

            <button
              type="button"
              disabled={!approved}
              onClick={handleCopy}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#23304F] bg-[#131B2E] px-3.5 text-xs font-medium text-white hover:border-[#D4AF37]/50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-[#D4AF37]" />}
              <span>{copied ? t.bills.copiedMessage : t.bills.copyMessageBtn}</span>
            </button>

            {supportsWebShare && (
              <button
                type="button"
                disabled={!approved}
                onClick={handleNativeShare}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#23304F] bg-[#131B2E] px-3.5 text-xs font-medium text-white hover:border-[#D4AF37]/50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span>{t.bills.nativeShareBtn}</span>
              </button>
            )}

            {cleanDigits && approved && (
              <>
                <a
                  href={`https://wa.me/${cleanDigits}?text=${encodeURIComponent(billMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3.5 text-xs font-medium text-emerald-200 hover:border-emerald-400 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.bills.whatsappShareBtn}</span>
                </a>
                <a
                  href={`sms:${e164Phone}?body=${encodeURIComponent(billMessage)}`}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#23304F] bg-[#131B2E] px-3.5 text-xs font-medium text-white hover:border-[#D4AF37]/50 whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>{t.bills.smsShareBtn}</span>
                </a>
              </>
            )}
          </div>

          {!cleanDigits && <p className="text-[11px] text-[#7E8AA8]">{t.bills.noMobileShareHint}</p>}
        </div>
      </div>
    </div>
  );
};
