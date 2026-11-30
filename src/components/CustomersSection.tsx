import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  Package,
  Pencil,
  Plus,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import { CustomerItem, GeneratedBill, PersonContact, ProductItem } from '../types';
import { ActionBanner, UndoableNotice } from './ActionBanner';
import { BillReviewModal } from './BillReviewModal';
import { ConfirmModal } from './ConfirmModal';
import { ContactsPanel } from './ContactsPanel';
import { CorrectionModal, CorrectionTarget } from './CorrectionModal';

interface CustomersSectionProps {
  customers: CustomerItem[];
  products: ProductItem[];
  initialCustomerId?: string | null;
  onRefresh: () => void;
}

interface LedgerDetail {
  customer: {
    id: string;
    permanent_code: string;
    full_name: string;
    preferred_name: string;
    phone: string;
    masked_phone?: string;
    address: string;
    notes?: string;
    is_active: boolean;
  };
  contacts: PersonContact[];
  balance: { deliveries: number; payments: number; outstanding: number };
  transactions: Array<{
    id: string;
    tx_type: string;
    product_name_snapshot: string;
    unit_snapshot: string;
    quantity: number;
    unit_price_snapshot: number;
    amount: number;
    notes: string;
    tx_date: string;
  }>;
  monthlyBills: Array<{
    id: string;
    billing_year: number;
    billing_month: number;
    opening_balance: number;
    deliveries_total: number;
    payments_total: number;
    closing_balance: number;
    generated_at: string;
  }>;
  generatedBills: GeneratedBill[];
}

export const CustomersSection: React.FC<CustomersSectionProps> = ({
  customers,
  products,
  initialCustomerId,
  onRefresh,
}) => {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'customers' | 'products'>('customers');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialCustomerId ?? null);
  const [ledger, setLedger] = useState<LedgerDetail | null>(null);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [notice, setNotice] = useState<UndoableNotice | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);

  // Add Customer form
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPref, setNewCustPref] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddr, setNewCustAddr] = useState('');
  const [newCustOpeningBalance, setNewCustOpeningBalance] = useState('');
  const [newCustNotes, setNewCustNotes] = useState('');

  // Quick Delivery / Payment inside Ledger
  const [delProductId, setDelProductId] = useState('');
  const [delQty, setDelQty] = useState('1');
  const [payAmount, setPayAmount] = useState('');
  const [billMonth, setBillMonth] = useState(new Date().getMonth() + 1);
  const [billYear, setBillYear] = useState(new Date().getFullYear());
  const [billMode, setBillMode] = useState<'monthly' | 'custom'>('monthly');
  const [stmtStart, setStmtStart] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [stmtEnd, setStmtEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [reviewBill, setReviewBill] = useState<GeneratedBill | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<CorrectionTarget | null>(null);
  const [calculatedBill, setCalculatedBill] = useState<{
    year: number;
    month: number;
    openingBalance: number;
    deliveriesTotal: number;
    paymentsTotal: number;
    closingBalance: number;
  } | null>(null);

  // Edit Customer inline
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPref, setEditPref] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Add / Edit Product
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState('litre');
  const [prodPrice, setProdPrice] = useState('');
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [editProdPrice, setEditProdPrice] = useState('');
  const [editProdUnit, setEditProdUnit] = useState('');

  useEffect(() => {
    if (initialCustomerId) {
      setSelectedId(initialCustomerId);
      setSubTab('customers');
    }
  }, [initialCustomerId]);

  useEffect(() => {
    if (!delProductId && products.length > 0) {
      setDelProductId(products[0].id);
    }
  }, [products, delProductId]);

  const loadLedger = async (custId: string) => {
    setLoadingLedger(true);
    setError(null);
    setCalculatedBill(null);
    try {
      const data = await apiFetch<LedgerDetail>(`/api/customers/${custId}/ledger`);
      setLedger(data);
      setEditName(data.customer.full_name);
      setEditPref(data.customer.preferred_name);
      setEditPhone(data.customer.phone);
      setEditNotes(data.customer.notes || '');
      setEditingCustomer(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    if (selectedId) {
      loadLedger(selectedId);
    } else {
      setLedger(null);
    }
  }, [selectedId]);

  const filteredCustomers = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.full_name.toLowerCase().includes(q) ||
      c.preferred_name.toLowerCase().includes(q) ||
      c.permanent_code.toLowerCase().includes(q) ||
      c.aliases.some((a) => a.alias.toLowerCase().includes(q))
    );
  });

  const translateUnit = (u: string) => {
    const key = u as keyof typeof t.customers.units;
    return t.customers.units[key] || u;
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ customer: CustomerItem }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newCustName,
          preferredName: newCustPref || undefined,
          phone: newCustPhone,
          address: newCustAddr,
          openingBalance: newCustOpeningBalance ? Number(newCustOpeningBalance) : 0,
          notes: newCustNotes,
        }),
      });
      setNewCustName('');
      setNewCustPref('');
      setNewCustPhone('');
      setNewCustAddr('');
      setNewCustOpeningBalance('');
      setNewCustNotes('');
      setShowAddCustomer(false);
      setNotice({ message: t.customers.addedCustomer(res.customer.full_name, res.customer.permanent_code) });
      onRefresh();
      setSelectedId(res.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleSaveCustomerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledger) return;
    const prevValues = {
      fullName: ledger.customer.full_name,
      preferredName: ledger.customer.preferred_name,
      phone: ledger.customer.phone,
      notes: ledger.customer.notes || '',
    };
    const cid = ledger.customer.id;
    try {
      await apiFetch(`/api/customers/${cid}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editName,
          preferredName: editPref,
          phone: editPhone,
          notes: editNotes,
        }),
      });
      setEditingCustomer(false);
      setNotice({
        message: t.customers.updatedCustomer,
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/customers/${cid}`, {
              method: 'PATCH',
              body: JSON.stringify(prevValues),
            });
            setNotice({ message: t.customers.undoneMessage });
            onRefresh();
            loadLedger(cid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadLedger(cid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const applyToggleCustomerActive = async (targetActive: boolean) => {
    if (!ledger) return;
    const cid = ledger.customer.id;
    const name = ledger.customer.full_name;
    try {
      await apiFetch(`/api/customers/${cid}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: targetActive }),
      });
      setConfirmDeactivateOpen(false);
      setNotice({
        message: targetActive ? t.customers.reactivatedCustomer(name) : t.customers.deactivatedCustomer(name),
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/customers/${cid}`, {
              method: 'PATCH',
              body: JSON.stringify({ isActive: !targetActive }),
            });
            setNotice({ message: t.customers.undoneMessage });
            onRefresh();
            loadLedger(cid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadLedger(cid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleRecordDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledger) return;
    setError(null);
    const cid = ledger.customer.id;
    try {
      const res = await apiFetch<{ delivery: { id: string } }>(`/api/customers/${cid}/deliveries`, {
        method: 'POST',
        body: JSON.stringify({ productId: delProductId, quantity: Number(delQty) }),
      });
      setNotice({
        message: t.customers.deliverySaved,
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/customers/${cid}/transactions/${res.delivery.id}`, {
              method: 'DELETE',
            });
            setNotice({ message: t.customers.undoneMessage });
            onRefresh();
            loadLedger(cid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadLedger(cid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledger) return;
    setError(null);
    const cid = ledger.customer.id;
    try {
      const res = await apiFetch<{ payment: { id: string } }>(`/api/customers/${cid}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(payAmount) }),
      });
      setPayAmount('');
      setNotice({
        message: t.customers.paymentSaved,
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/customers/${cid}/transactions/${res.payment.id}`, {
              method: 'DELETE',
            });
            setNotice({ message: t.customers.undoneMessage });
            onRefresh();
            loadLedger(cid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadLedger(cid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleCalculateMonthlyBill = async () => {
    if (!ledger) return;
    setError(null);
    try {
      const payload =
        billMode === 'monthly'
          ? { periodType: 'monthly', year: billYear, month: billMonth }
          : { periodType: 'custom', startDate: stmtStart, endDate: stmtEnd };

      const res = await apiFetch<{ bill: GeneratedBill }>(`/api/customers/${ledger.customer.id}/bills`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCalculatedBill({
        year: res.bill.billing_year ?? billYear,
        month: res.bill.billing_month ?? billMonth,
        openingBalance: res.bill.previous_balance,
        deliveriesTotal: res.bill.deliveries_total,
        paymentsTotal: res.bill.payments_received,
        closingBalance: res.bill.current_outstanding,
      });
      setReviewBill(res.bill);
      loadLedger(ledger.customer.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({ name: prodName, unit: prodUnit, price: Number(prodPrice) }),
      });
      setProdName('');
      setProdPrice('');
      setNotice({ message: t.customers.productSaved });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleSaveProductEdit = async (prod: ProductItem) => {
    setError(null);
    const prevPrice = prod.price;
    const prevUnit = prod.unit;
    try {
      await apiFetch(`/api/products/${prod.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ price: Number(editProdPrice), unit: editProdUnit }),
      });
      setEditingProdId(null);
      setNotice({
        message: t.customers.productUpdated,
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/products/${prod.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ price: prevPrice, unit: prevUnit }),
            });
            setNotice({ message: t.customers.undoneMessage });
            onRefresh();
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#1B253E] bg-[#0D1322] p-1">
          <button
            type="button"
            onClick={() => setSubTab('customers')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
              subTab === 'customers' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
            }`}
          >
            {t.customers.tabCustomers} ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('products')}
            className={`min-h-[40px] rounded-lg px-4 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
              subTab === 'products' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
            }`}
          >
            {t.customers.tabProducts} ({products.length})
          </button>
        </div>

        {subTab === 'customers' && (
          <button
            type="button"
            onClick={() => setShowAddCustomer((v) => !v)}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] transition whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{t.customers.newCustomer}</span>
          </button>
        )}
      </div>

      <ActionBanner notice={notice} onDismiss={() => setNotice(null)} undoBusy={undoBusy} />

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {subTab === 'customers' ? (
        <div className="grid gap-4 lg:grid-cols-12 items-start">
          {/* Customer List Column */}
          <div className="lg:col-span-5 space-y-3">
            {showAddCustomer && (
              <form
                onSubmit={handleAddCustomer}
                className="rounded-2xl border border-[#D4AF37]/40 bg-[#0D1322] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-white">{t.customers.createTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setShowAddCustomer(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[#98A4BE] hover:text-white cursor-pointer"
                    aria-label={t.common.close}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <input
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder={t.customers.fullNamePlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={newCustPref}
                    onChange={(e) => setNewCustPref(e.target.value)}
                    placeholder={t.customers.preferredNamePlaceholder}
                    className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <input
                    value={newCustPhone}
                    onChange={(e) => setNewCustPhone(e.target.value)}
                    placeholder={t.customers.phonePlaceholder}
                    className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <input
                  value={newCustAddr}
                  onChange={(e) => setNewCustAddr(e.target.value)}
                  placeholder={t.customers.addressPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="1"
                    value={newCustOpeningBalance}
                    onChange={(e) => setNewCustOpeningBalance(e.target.value)}
                    placeholder={t.customers.openingBalancePlaceholder}
                    className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono tabular-nums placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                  />
                  <input
                    value={newCustNotes}
                    onChange={(e) => setNewCustNotes(e.target.value)}
                    placeholder={t.customers.notesPlaceholder}
                    className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
                >
                  {t.customers.saveCustomerBtn}
                </button>
              </form>
            )}

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7C99]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.customers.searchPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-[#1B253E] bg-[#0D1322] pl-10 pr-4 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="divide-y divide-[#162038] rounded-2xl border border-[#1B253E] bg-[#0D1322] overflow-hidden">
              {filteredCustomers.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#98A4BE]">{t.customers.noMatchingCustomers}</div>
              ) : (
                filteredCustomers.map((c) => {
                  const isSel = selectedId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      className={`w-full min-h-[64px] flex items-center justify-between gap-3 px-4 py-3 text-left transition cursor-pointer ${
                        isSel ? 'bg-[#151F38]' : 'hover:bg-[#11192D]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-white truncate">{c.full_name}</span>
                          {!c.is_active && (
                            <span className="text-[11px] text-rose-400 shrink-0">· {t.customers.inactiveTag}</span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-[#8D99B5] font-mono tabular-nums truncate">
                          {c.permanent_code} · {c.preferred_name}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <div
                            className={`font-mono tabular-nums text-sm font-semibold ${
                              c.balance > 0 ? 'text-[#E8CC75]' : 'text-emerald-300'
                            }`}
                          >
                            ₹{c.balance.toFixed(0)}
                          </div>
                          <div className="text-[11px] text-[#7885A3]">
                            {c.balance > 0 ? t.customers.dueLabel : t.customers.settledLabel}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 text-[#647292]" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Customer Ledger Column */}
          <div className="lg:col-span-7">
            {!selectedId ? (
              <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-sm text-[#98A4BE]">
                {t.customers.selectPrompt}
              </div>
            ) : loadingLedger || !ledger ? (
              <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-sm text-[#98A4BE]">
                {t.customers.loadingLedger}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#162038] pb-4">
                  <div>
                    <div className="text-xs font-mono tabular-nums text-[#D4AF37]">
                      {ledger.customer.permanent_code} ·{' '}
                      {ledger.customer.is_active ? t.customers.activeStatus : t.customers.deactivatedStatus}
                    </div>
                    <h3 className="font-display text-xl font-semibold text-white mt-0.5">
                      {ledger.customer.full_name}
                    </h3>
                    <div className="text-xs text-[#98A4BE] mt-0.5">
                      {t.customers.preferredPrefix}: {ledger.customer.preferred_name}
                      {ledger.customer.masked_phone || ledger.customer.phone
                        ? ` · ${ledger.customer.masked_phone || ledger.customer.phone}`
                        : ''}
                      {ledger.customer.address ? ` · ${ledger.customer.address}` : ''}
                    </div>
                    {ledger.customer.notes && (
                      <div className="text-[11px] text-[#7E8AA8] mt-1">{ledger.customer.notes}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCustomer((v) => !v)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#23304F] bg-[#131B2E] px-3 text-xs font-medium text-[#D6DFEF] hover:border-[#D4AF37]/50 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>{t.customers.editBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (ledger.customer.is_active) {
                          setConfirmDeactivateOpen(true);
                        } else {
                          applyToggleCustomerActive(true);
                        }
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#23304F] bg-[#131B2E] px-3 text-xs font-medium text-[#D6DFEF] hover:border-rose-400/50 cursor-pointer"
                    >
                      {ledger.customer.is_active ? (
                        <>
                          <UserX className="h-3.5 w-3.5 text-rose-400" />
                          <span>{t.customers.deactivateBtn}</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                          <span>{t.customers.reactivateBtn}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {editingCustomer && (
                  <form
                    onSubmit={handleSaveCustomerEdit}
                    className="grid gap-2 sm:grid-cols-2 bg-[#080C17] p-3.5 rounded-xl border border-[#23304F]"
                  >
                    <input
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder={t.customers.fullNamePlaceholder}
                      className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white"
                    />
                    <input
                      value={editPref}
                      onChange={(e) => setEditPref(e.target.value)}
                      placeholder={t.customers.preferredNamePlaceholder}
                      className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white"
                    />
                    <input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder={t.customers.phonePlaceholder}
                      className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white"
                    />
                    <div className="flex gap-2">
                      <input
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder={t.customers.notesPlaceholder}
                        className="w-full min-h-[42px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="min-h-[42px] rounded-lg bg-[#D4AF37] px-3.5 text-xs font-semibold text-[#070B14] shrink-0 cursor-pointer"
                      >
                        {t.customers.saveBtn}
                      </button>
                    </div>
                  </form>
                )}

                <div className="grid grid-cols-3 gap-3 border-b border-[#162038] pb-4">
                  <div>
                    <div className="text-xs text-[#8D99B5]">{t.customers.totalBilled}</div>
                    <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                      ₹{ledger.balance.deliveries.toFixed(0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8D99B5]">{t.customers.totalPaid}</div>
                    <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-emerald-300">
                      ₹{ledger.balance.payments.toFixed(0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#8D99B5]">{t.customers.outstanding}</div>
                    <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#E8CC75]">
                      ₹{ledger.balance.outstanding.toFixed(0)}
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <form onSubmit={handleRecordDelivery} className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-[#E2E8F5]">{t.customers.logDeliveryTitle}</div>
                    <div className="flex gap-2">
                      <select
                        value={delProductId}
                        onChange={(e) => setDelProductId(e.target.value)}
                        className="w-full min-h-[44px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white"
                      >
                        {products.filter((p) => p.is_active).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (₹{p.price}/{translateUnit(p.unit)})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.5"
                        min="0.1"
                        value={delQty}
                        onChange={(e) => setDelQty(e.target.value)}
                        className="w-20 min-h-[44px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg bg-[#1A2542] text-xs font-semibold text-[#E8CC75] border border-[#D4AF37]/30 hover:border-[#D4AF37] transition cursor-pointer"
                    >
                      {t.customers.addDeliveryBtn}
                    </button>
                  </form>

                  <form onSubmit={handleRecordPayment} className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2.5">
                    <div className="text-xs font-semibold text-[#E2E8F5]">{t.customers.recordPaymentTitle}</div>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder={t.customers.paymentAmountPlaceholder}
                      className="w-full min-h-[44px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white font-mono tabular-nums"
                    />
                    <button
                      type="submit"
                      className="w-full min-h-[44px] rounded-lg bg-[#D4AF37] text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
                    >
                      {t.customers.savePaymentBtn}
                    </button>
                  </form>
                </div>

                {/* Optional Customer Contact Details */}
                <ContactsPanel
                  entityType="customer"
                  entityId={ledger.customer.id}
                  entityName={ledger.customer.full_name}
                  contacts={ledger.contacts ?? []}
                  onUpdated={() => {
                    loadLedger(ledger.customer.id);
                    onRefresh();
                  }}
                />

                <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#E2E8F5]">
                      <FileSpreadsheet className="h-4 w-4 text-[#D4AF37]" />
                      <span>{t.customers.monthlyBillTitle}</span>
                    </div>

                    <div className="inline-flex rounded-lg border border-[#23304F] bg-[#0D1322] p-0.5">
                      <button
                        type="button"
                        onClick={() => setBillMode('monthly')}
                        className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium cursor-pointer ${
                          billMode === 'monthly' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
                        }`}
                      >
                        {t.bills.monthlyTab}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillMode('custom')}
                        className={`min-h-[32px] rounded-md px-2.5 text-[11px] font-medium cursor-pointer ${
                          billMode === 'custom' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE]'
                        }`}
                      >
                        {t.bills.customRangeTab}
                      </button>
                    </div>
                  </div>

                  {billMode === 'monthly' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={billMonth}
                        onChange={(e) => setBillMonth(Number(e.target.value))}
                        className="min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white"
                      >
                        {t.customers.months.map((m, idx) => (
                          <option key={m} value={idx + 1}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        value={billYear}
                        onChange={(e) => setBillYear(Number(e.target.value))}
                        className="w-20 min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={handleCalculateMonthlyBill}
                        className="min-h-[40px] rounded-lg bg-[#1A2542] px-3.5 text-xs font-semibold text-[#E8CC75] border border-[#D4AF37]/35 hover:border-[#D4AF37] cursor-pointer"
                      >
                        {t.bills.generateStatementBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        aria-label={t.bills.startDateLabel}
                        value={stmtStart}
                        onChange={(e) => setStmtStart(e.target.value)}
                        className="min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono"
                      />
                      <input
                        type="date"
                        aria-label={t.bills.endDateLabel}
                        value={stmtEnd}
                        onChange={(e) => setStmtEnd(e.target.value)}
                        className="min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleCalculateMonthlyBill}
                        className="min-h-[40px] rounded-lg bg-[#1A2542] px-3.5 text-xs font-semibold text-[#E8CC75] border border-[#D4AF37]/35 hover:border-[#D4AF37] cursor-pointer"
                      >
                        {t.bills.generateStatementBtn}
                      </button>
                    </div>
                  )}

                  {calculatedBill && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#162038] text-xs">
                      <div>
                        <div className="text-[#8D99B5]">{t.customers.openingLabel}</div>
                        <div className="font-mono tabular-nums font-semibold text-white mt-0.5">
                          ₹{calculatedBill.openingBalance}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8D99B5]">{t.customers.monthDeliveriesLabel}</div>
                        <div className="font-mono tabular-nums font-semibold text-white mt-0.5">
                          ₹{calculatedBill.deliveriesTotal}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8D99B5]">{t.customers.monthPaidLabel}</div>
                        <div className="font-mono tabular-nums font-semibold text-emerald-300 mt-0.5">
                          ₹{calculatedBill.paymentsTotal}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#8D99B5]">{t.customers.closingDueLabel}</div>
                        <div className="font-mono tabular-nums font-semibold text-[#E8CC75] mt-0.5">
                          ₹{calculatedBill.closingBalance}
                        </div>
                      </div>
                    </div>
                  )}

                  {ledger.generatedBills && ledger.generatedBills.length > 0 && (
                    <div className="border-t border-[#162038] pt-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#8D99B5]">{t.bills.savedStatementsTitle}</div>
                      {ledger.generatedBills.slice(0, 4).map((gb) => (
                        <div
                          key={gb.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#162038] bg-[#0D1322] px-3 py-2 text-xs"
                        >
                          <div className="font-mono tabular-nums text-[#C8D2E6]">
                            <span className="text-[#D4AF37]">{gb.bill_number}</span> · {gb.period_start} → {gb.period_end} · ₹
                            {gb.current_outstanding.toFixed(0)}
                          </div>
                          <button
                            type="button"
                            onClick={() => setReviewBill(gb)}
                            className="min-h-[32px] rounded-md border border-[#D4AF37]/40 px-2.5 text-[11px] font-medium text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
                          >
                            {t.bills.reviewShareBtn}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-[#98A4BE] mb-2">
                    {t.customers.ledgerHistoryTitle} ({ledger.transactions.length} {t.customers.entriesUnit})
                  </h4>
                  {ledger.transactions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#23304F] p-5 text-center text-xs text-[#8D99B5]">
                      {t.customers.emptyLedger}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#162038] rounded-xl border border-[#1B253E] bg-[#080C17]">
                      {ledger.transactions.map((tx) => {
                        const isCredit = tx.tx_type === 'payment' || (tx.tx_type === 'adjustment' && tx.amount < 0);
                        return (
                          <div key={tx.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                            <div className="min-w-0">
                              <div className="font-medium text-[#F4F6FA] truncate">
                                {tx.tx_type === 'delivery'
                                  ? `${tx.quantity} ${translateUnit(tx.unit_snapshot)} ${tx.product_name_snapshot}`
                                  : tx.tx_type === 'adjustment'
                                    ? tx.notes
                                      ? `${t.customers.adjustmentEntryTitle} — ${tx.notes}`
                                      : t.customers.adjustmentEntryTitle
                                    : t.customers.paymentEntryTitle}
                              </div>
                              <div className="text-[#7E8AA8] font-mono tabular-nums">
                                {tx.tx_date}
                                {tx.tx_type === 'delivery'
                                  ? ` · @ ₹${tx.unit_price_snapshot}/${translateUnit(tx.unit_snapshot)}`
                                  : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div
                                className={`font-mono tabular-nums font-semibold ${
                                  isCredit ? 'text-emerald-300' : 'text-[#F4F6FA]'
                                }`}
                              >
                                {isCredit ? '-' : '+'}₹{Math.abs(tx.amount)}
                              </div>
                            <button
                              type="button"
                              onClick={() =>
                                setCorrectionTarget({
                                  kind: 'customer_tx',
                                  customerId: ledger.customer.id,
                                  txId: tx.id,
                                  txType: tx.tx_type,
                                  productName: tx.product_name_snapshot,
                                  unit: tx.unit_snapshot,
                                  quantity: tx.quantity,
                                  unitPrice: tx.unit_price_snapshot,
                                  amount: tx.amount,
                                  txDate: tx.tx_date,
                                  notes: tx.notes,
                                })
                              }
                              className="min-h-[30px] inline-flex items-center gap-1 rounded-md border border-[#23304F] bg-[#0D1322] px-2 text-[11px] text-[#98A4BE] hover:border-[#D4AF37]/50 hover:text-white cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>{t.corrections.correctBtn}</span>
                            </button>
                          </div>
                        </div>
                          );
                        })}
                      </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12 items-start">
          <form
            onSubmit={handleAddProduct}
            className="lg:col-span-4 rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Package className="h-4 w-4 text-[#D4AF37]" />
              <span>{t.customers.addProductTitle}</span>
            </div>
            <input
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder={t.customers.productNamePlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3.5 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={prodUnit}
                onChange={(e) => setProdUnit(e.target.value)}
                className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white"
              >
                <option value="litre">{t.customers.units.litre}</option>
                <option value="pack">{t.customers.units.pack}</option>
                <option value="kg">{t.customers.units.kg}</option>
                <option value="piece">{t.customers.units.piece}</option>
                <option value="bottle">{t.customers.units.bottle}</option>
              </select>
              <input
                type="number"
                step="0.5"
                min="0"
                required
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder={t.customers.productPricePlaceholder}
                className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
            >
              {t.customers.saveProductBtn}
            </button>
          </form>

          <div className="lg:col-span-8 divide-y divide-[#162038] rounded-2xl border border-[#1B253E] bg-[#0D1322] overflow-hidden">
            {products.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#98A4BE]">{t.customers.emptyProducts}</div>
            ) : (
              products.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div>
                    <div className="text-sm font-semibold text-white">{p.name}</div>
                    <div className="text-xs text-[#8D99B5]">
                      {t.customers.unitLabel}: {translateUnit(p.unit)}
                    </div>
                  </div>

                  {editingProdId === p.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.5"
                        value={editProdPrice}
                        onChange={(e) => setEditProdPrice(e.target.value)}
                        className="w-24 min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#080C17] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                      <select
                        value={editProdUnit}
                        onChange={(e) => setEditProdUnit(e.target.value)}
                        className="min-h-[42px] rounded-lg border border-[#23304F] bg-[#080C17] px-2 text-xs text-white"
                      >
                        <option value="litre">{t.customers.units.litre}</option>
                        <option value="pack">{t.customers.units.pack}</option>
                        <option value="kg">{t.customers.units.kg}</option>
                        <option value="piece">{t.customers.units.piece}</option>
                        <option value="bottle">{t.customers.units.bottle}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleSaveProductEdit(p)}
                        className="min-h-[42px] rounded-lg bg-[#D4AF37] px-3 text-xs font-semibold text-[#070B14] cursor-pointer"
                      >
                        {t.customers.saveBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingProdId(null)}
                        className="min-h-[42px] rounded-lg border border-[#23304F] px-3 text-xs text-[#98A4BE] cursor-pointer"
                      >
                        {t.customers.cancelBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#E8CC75]">
                        ₹{p.price}/{translateUnit(p.unit)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProdId(p.id);
                          setEditProdPrice(String(p.price));
                          setEditProdUnit(p.unit);
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#23304F] bg-[#131B2E] px-3 text-xs text-[#D6DFEF] hover:border-[#D4AF37]/50 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{t.customers.editRateBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDeactivateOpen}
        title={t.customers.confirmDeactivateTitle}
        body={ledger ? t.customers.confirmDeactivateBody(ledger.customer.full_name) : ''}
        confirmLabel={t.customers.deactivateBtn}
        onConfirm={() => applyToggleCustomerActive(false)}
        onCancel={() => setConfirmDeactivateOpen(false)}
      />

      <BillReviewModal
        bill={reviewBill}
        contacts={ledger?.contacts ?? []}
        onClose={() => setReviewBill(null)}
      />

      <CorrectionModal
        target={correctionTarget}
        onClose={() => setCorrectionTarget(null)}
        onSaved={() => {
          setNotice({ message: t.corrections.correctionSaved });
          if (ledger) loadLedger(ledger.customer.id);
          onRefresh();
        }}
      />
    </div>
  );
};
