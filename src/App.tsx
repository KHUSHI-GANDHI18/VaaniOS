import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ChevronRight,
  History,
  LayoutDashboard,
  Mic,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Users,
  UserCheck,
} from 'lucide-react';
import { BillReviewModal } from './components/BillReviewModal';
import { BusinessAccountModal } from './components/BusinessAccountModal';
import { CustomersSection } from './components/CustomersSection';
import { EmployeesSection } from './components/EmployeesSection';
import { LanguageToggle } from './components/LanguageToggle';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingFlow, VaaniLogoMark } from './components/OnboardingFlow';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsSection } from './components/SettingsSection';
import { VoiceConsole } from './components/VoiceConsole';
import { VoiceHistorySection } from './components/VoiceHistorySection';
import { useI18n } from './context/LanguageContext';
import { apiFetch, setAuthToken } from './lib/api';
import {
  AuthUser,
  BusinessExpenseItem,
  BusinessInfo,
  BusinessReport,
  CustomerItem,
  DashboardData,
  EmployeeItem,
  GeneratedBill,
  PersonContact,
  ProductItem,
} from './types';

type NavTab = 'assistant' | 'dashboard' | 'customers' | 'employees' | 'history' | 'settings';
const ONBOARDED_KEY = 'vaanios_onboarded_v1';

export default function App() {
  const { t } = useI18n();
  const [onboarded, setOnboarded] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ONBOARDED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [businesses, setBusinesses] = useState<BusinessInfo[]>([]);
  const [activeBusinessId, setActiveBusinessId] = useState<string>('');

  const [activeTab, setActiveTab] = useState<NavTab>('assistant');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedAuditId, setSelectedAuditId] = useState<string | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [chatBillModal, setChatBillModal] = useState<{ bill: GeneratedBill; contacts: PersonContact[] } | null>(null);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [customers, setCustomers] = useState<CustomerItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [expenses, setExpenses] = useState<BusinessExpenseItem[]>([]);
  const [monthlyReport, setMonthlyReport] = useState<BusinessReport | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Quick Expense form
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<'general' | 'supplies' | 'transport' | 'rent' | 'utilities'>('general');
  const [expMsg, setExpMsg] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const [dashRes, custRes, empRes, prodRes, expRes, repRes] = await Promise.all([
        apiFetch<DashboardData>('/api/dashboard'),
        apiFetch<{ customers: CustomerItem[] }>('/api/customers'),
        apiFetch<{ employees: EmployeeItem[] }>('/api/employees'),
        apiFetch<{ products: ProductItem[] }>('/api/products'),
        apiFetch<{ expenses: BusinessExpenseItem[] }>('/api/expenses'),
        apiFetch<{ report: BusinessReport }>('/api/reports?period=month'),
      ]);
      setDashboard(dashRes);
      setCustomers(custRes.customers);
      setEmployees(empRes.employees);
      setProducts(prodRes.products);
      setExpenses(expRes.expenses);
      setMonthlyReport(repRes.report);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : t.app.failedLoadData);
    } finally {
      setLoadingData(false);
    }
  }, [t.app.failedLoadData]);

  useEffect(() => {
    let mounted = true;
    if (!onboarded) {
      setBooting(false);
      return () => {
        mounted = false;
      };
    }
    (async () => {
      try {
        const res = await apiFetch<{
          token: string;
          user: AuthUser;
          activeBusinessId: string;
          businesses: BusinessInfo[];
        }>('/api/auth/demo', { method: 'POST' });

        if (!mounted) return;
        setAuthToken(res.token);
        setUser(res.user);
        setBusinesses(res.businesses);
        setActiveBusinessId(res.activeBusinessId);
        await loadWorkspaceData();
      } catch (err) {
        if (!mounted) return;
        setBootError(err instanceof Error ? err.message : t.app.unableToStart);
      } finally {
        if (mounted) setBooting(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [onboarded, loadWorkspaceData, t.app.unableToStart]);

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId);

  const activeBizTypeLabel = activeBusiness?.business_type
    ? t.settings.businessTypes[activeBusiness.business_type as keyof typeof t.settings.businessTypes] ||
      activeBusiness.business_type
    : t.settings.businessTypes.dairy;

  const handleOpenCustomerLedger = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setActiveTab('customers');
  };

  const handleOpenAudit = (auditId: string) => {
    setSelectedAuditId(auditId);
    setActiveTab('history');
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpMsg(null);
    try {
      await apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: expCategory,
          description: expDesc,
          amount: Number(expAmount),
        }),
      });
      setExpDesc('');
      setExpAmount('');
      setExpMsg(t.expenses.savedMessage);
      loadWorkspaceData();
    } catch (err) {
      setDataError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  if (!onboarded) {
    return (
      <OnboardingFlow
        onComplete={({ user: nextUser, businesses: nextBiz, activeBusinessId: nextId }) => {
          try {
            localStorage.setItem(ONBOARDED_KEY, 'true');
          } catch {
            // ignore storage errors
          }
          setUser(nextUser);
          setBusinesses(nextBiz);
          setActiveBusinessId(nextId);
          setActiveTab('assistant');
          setOnboarded(true);
          loadWorkspaceData();
        }}
      />
    );
  }

  if (booting) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#070B14] px-6">
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <VaaniLogoMark size="lg" />
          </div>
          <div className="font-display text-2xl font-bold tracking-tight text-[#D4AF37]">VaaniOS</div>
          <p className="text-sm text-[#98A4BE]">{t.app.startingWorkspace}</p>
        </div>
      </div>
    );
  }

  if (bootError || !user) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#070B14] px-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/35 bg-[#0D1322] p-6 text-center space-y-4">
          <h1 className="font-display text-xl font-semibold text-white">{t.app.connectionError}</h1>
          <p className="text-sm text-rose-200">{bootError || t.app.unableToStart}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] w-full rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] cursor-pointer"
          >
            {t.app.retry}
          </button>
        </div>
      </div>
    );
  }

  const desktopNavItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'assistant', label: t.assistant.vaaniName, icon: Mic },
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'customers', label: t.nav.customers, icon: Users },
    { id: 'employees', label: t.nav.employees, icon: UserCheck },
    { id: 'history', label: t.history.tabHistory, icon: History },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const mobileNavItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'assistant', label: t.assistant.vaaniName, icon: Mic },
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'customers', label: t.nav.customers, icon: Users },
    { id: 'employees', label: t.nav.employees, icon: UserCheck },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  return (
    <div className="min-h-dvh bg-[#070B14] text-[#F4F6FA] lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:border-r lg:border-[#162038] lg:bg-[#090E1A] lg:px-4 lg:py-5">
        <div className="flex items-center gap-2.5 px-2 mb-6">
          <VaaniLogoMark size="sm" />
          <span className="font-display text-xl font-bold tracking-tight text-[#F4F6FA]">
            Vaani<span className="text-[#D4AF37]">OS</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAccountModal(true)}
          className="mb-6 flex w-full items-center justify-between gap-2 rounded-xl border border-[#1E2A45] bg-[#0D1322] px-3.5 py-3 text-left hover:border-[#D4AF37]/50 transition cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">
              {activeBusiness?.name || t.app.selectBusiness}
            </div>
            <div className="text-[11px] text-[#8D99B5] truncate">
              {activeBizTypeLabel} · {user.name}
            </div>
          </div>
          <Building2 className="h-4 w-4 shrink-0 text-[#D4AF37]" />
        </button>

        <nav className="flex-1 space-y-1">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 text-sm font-medium transition whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#141E36] text-[#E8CC75] border border-[#D4AF37]/30'
                    : 'text-[#98A4BE] hover:bg-[#0F172A] hover:text-white border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-[#162038] space-y-2">
          <PWAInstallButton />
        </div>
      </aside>

      {/* Mobile Compact Top Bar (<= 54px) with Business Switcher & Visible Language Selector */}
      <header className="sticky top-0 z-30 flex h-[54px] items-center justify-between gap-2 border-b border-[#162038] bg-[#070B14]/95 backdrop-blur-md px-3 sm:px-4 lg:hidden">
        <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F4F6FA] whitespace-nowrap shrink-0">
          Vaani<span className="text-[#D4AF37]">OS</span>
        </span>

        <button
          type="button"
          onClick={() => setShowAccountModal(true)}
          className="min-h-[38px] min-w-0 flex-1 max-w-[165px] flex items-center gap-1.5 rounded-lg border border-[#1E2A45] bg-[#0D1322] px-2 text-xs font-medium text-[#E2E8F5] cursor-pointer"
        >
          <Building2 className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" />
          <span className="truncate">{activeBusiness?.name || t.app.businessFallback}</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <LanguageToggle compact />
          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8 space-y-6">
          {/* Desktop Context Header with Visible Language Toggle */}
          <div className="hidden lg:flex items-center justify-between gap-4 border-b border-[#162038] pb-4">
            <div>
              <h1 className="font-display text-2xl font-semibold text-white">
                {activeBusiness?.name || t.app.businessFallback}
              </h1>
              <p className="text-xs text-[#98A4BE] mt-0.5">
                {activeBizTypeLabel} {t.app.businessOperations} · {t.app.isolatedLedgerMemory}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <LanguageToggle />
              <button
                type="button"
                onClick={loadWorkspaceData}
                disabled={loadingData}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[#1E2A45] bg-[#0D1322] px-4 text-xs font-medium text-[#D6DFEF] hover:border-[#D4AF37]/50 transition whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                <span>{t.app.refresh}</span>
              </button>
            </div>
          </div>

          {dataError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
              {dataError}
            </div>
          )}

          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              {/* Quick Voice Command Bar right on Dashboard */}
              <VoiceConsole
                compact
                businessId={activeBusinessId}
                onExecuted={loadWorkspaceData}
                onInspectAudit={handleOpenAudit}
                onOpenBillModal={(bill, contacts) => setChatBillModal({ bill, contacts })}
              />

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('customers')}
                  className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 text-left hover:border-[#D4AF37]/40 transition cursor-pointer"
                >
                  <div className="text-xs text-[#8D99B5]">{t.dashboard.activeCustomers}</div>
                  <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-white">
                    {dashboard?.counts.activeCustomers ?? 0}
                  </div>
                  <div className="mt-1 text-[11px] text-[#7885A3] font-mono tabular-nums">
                    {dashboard?.counts.totalCustomers ?? 0} {t.dashboard.totalProfiles}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('employees')}
                  className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 text-left hover:border-[#D4AF37]/40 transition cursor-pointer"
                >
                  <div className="text-xs text-[#8D99B5]">{t.dashboard.activeStaff}</div>
                  <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-white">
                    {dashboard?.counts.activeEmployees ?? 0}
                  </div>
                  <div className="mt-1 text-[11px] text-[#7885A3] font-mono tabular-nums">
                    {dashboard?.todayAttendance.length ?? 0} {t.dashboard.markedToday}
                  </div>
                </button>

                <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4">
                  <div className="text-xs text-[#8D99B5]">{t.dashboard.todaysDeliveries}</div>
                  <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-white">
                    ₹{(dashboard?.today.deliveriesAmount ?? 0).toFixed(0)}
                  </div>
                  <div className="mt-1 text-[11px] text-emerald-300 font-mono tabular-nums">
                    ₹{(dashboard?.today.paymentsAmount ?? 0).toFixed(0)} {t.dashboard.collectedToday}
                  </div>
                </div>

                <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4">
                  <div className="text-xs text-[#8D99B5]">{t.dashboard.totalOutstanding}</div>
                  <div className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-[#E8CC75]">
                    ₹{(dashboard?.totalOutstanding ?? 0).toFixed(0)}
                  </div>
                  <div className="mt-1 text-[11px] text-[#7885A3] font-mono tabular-nums">
                    {t.expenses.todayExpenses}: ₹{(dashboard?.today.expensesAmount ?? 0).toFixed(0)}
                  </div>
                </div>
              </div>

              {/* Recent Activity + Outstanding Customer Balances */}
              <div className="grid gap-4 lg:grid-cols-12 items-start">
                <section className="lg:col-span-7 rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h2 className="font-display text-base font-semibold text-white">{t.dashboard.recentActivity}</h2>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setActiveTab('history')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#E8CC75] hover:underline cursor-pointer"
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>{t.history.tabHistory}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('customers')}
                        className="text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        {t.dashboard.viewLedgers}
                      </button>
                    </div>
                  </div>

                  {!dashboard || dashboard.recentTransactions.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#8D99B5]">{t.dashboard.noTransactions}</div>
                  ) : (
                    <div className="divide-y divide-[#162038]">
                      {dashboard.recentTransactions.slice(0, 8).map((tx) => {
                        const unitText = tx.unit_snapshot
                          ? t.customers.units[tx.unit_snapshot as keyof typeof t.customers.units] || tx.unit_snapshot
                          : '';
                        return (
                          <button
                            key={tx.id}
                            type="button"
                            onClick={() => handleOpenCustomerLedger(tx.customer_id)}
                            className="w-full min-h-[54px] flex items-center justify-between gap-3 py-2.5 text-left hover:bg-[#11192D]/60 transition cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-white truncate">
                                {tx.customer_name} ·{' '}
                                <span className="text-[#C8D2E6]">
                                  {tx.tx_type === 'delivery'
                                    ? `${tx.quantity} ${unitText} ${tx.product_name_snapshot}`
                                    : t.dashboard.paymentReceived}
                                </span>
                              </div>
                              <div className="text-xs text-[#7E8AA8] font-mono tabular-nums">
                                {tx.tx_date} · {tx.permanent_code}
                              </div>
                            </div>
                            <div
                              className={`font-mono tabular-nums text-sm font-semibold shrink-0 ${
                                tx.tx_type === 'payment' ? 'text-emerald-300' : 'text-[#F4F6FA]'
                              }`}
                            >
                              {tx.tx_type === 'payment' ? '-' : ''}₹{tx.amount.toFixed(0)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-white">{t.dashboard.outstandingDues}</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      {t.dashboard.businessMemoryLink}
                    </button>
                  </div>

                  {!dashboard || dashboard.customerBalances.length === 0 ? (
                    <div className="py-4 text-xs text-[#8D99B5]">{t.dashboard.noCustomersYet}</div>
                  ) : (
                    <div className="divide-y divide-[#162038]">
                      {dashboard.customerBalances.slice(0, 6).map((cb) => (
                        <button
                          key={cb.id}
                          type="button"
                          onClick={() => handleOpenCustomerLedger(cb.id)}
                          className="w-full min-h-[52px] flex items-center justify-between gap-2 py-2.5 text-left hover:bg-[#11192D]/60 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">{cb.full_name}</div>
                            <div className="text-xs text-[#7E8AA8] font-mono tabular-nums">{cb.permanent_code}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-mono tabular-nums text-sm font-semibold ${
                                cb.balance > 0 ? 'text-[#E8CC75]' : 'text-emerald-300'
                              }`}
                            >
                              ₹{cb.balance.toFixed(0)}
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#647292]" />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {dashboard && dashboard.todayAttendance.length > 0 && (
                    <div className="border-t border-[#162038] pt-3">
                      <div className="text-xs font-semibold text-[#98A4BE] mb-2">
                        {t.dashboard.todaysStaffStatus}
                      </div>
                      <div className="space-y-1.5">
                        {dashboard.todayAttendance.map((a) => {
                          const statusText =
                            t.employees.statuses[a.status as keyof typeof t.employees.statuses] ||
                            a.status.replace('_', ' ');
                          return (
                            <div key={a.id} className="flex items-center justify-between text-xs">
                              <span className="text-[#E2E8F5]">{a.employee_name}</span>
                              <span className="text-[#D4AF37]">{statusText}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              </div>

              {/* Business Expenses & Monthly Report */}
              <div className="grid gap-4 lg:grid-cols-12 items-start">
                <section className="lg:col-span-7 rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-[#D4AF37]" />
                      <h2 className="font-display text-base font-semibold text-white">{t.expenses.title}</h2>
                    </div>
                  </div>
                  <form onSubmit={handleAddExpense} className="grid gap-2 sm:grid-cols-12">
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as typeof expCategory)}
                      className="sm:col-span-3 min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
                    >
                      <option value="general">{t.expenses.categories.general}</option>
                      <option value="supplies">{t.expenses.categories.supplies}</option>
                      <option value="transport">{t.expenses.categories.transport}</option>
                      <option value="rent">{t.expenses.categories.rent}</option>
                      <option value="utilities">{t.expenses.categories.utilities}</option>
                    </select>
                    <input
                      required
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder={t.expenses.descPlaceholder}
                      className="sm:col-span-5 min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white placeholder-[#5F6D8B]"
                    />
                    <input
                      type="number"
                      min="1"
                      required
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder={t.expenses.amountPlaceholder}
                      className="sm:col-span-2 min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white font-mono tabular-nums placeholder-[#5F6D8B]"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-2 min-h-[42px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#D4AF37] px-3 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t.expenses.addBtn}</span>
                    </button>
                  </form>
                  {expMsg && <div className="text-xs text-emerald-300">{expMsg}</div>}
                  {expenses.length === 0 ? (
                    <div className="py-3 text-xs text-[#8D99B5]">{t.expenses.emptyExpenses}</div>
                  ) : (
                    <div className="divide-y divide-[#162038]">
                      {expenses.slice(0, 5).map((ex) => (
                        <div key={ex.id} className="flex items-center justify-between py-2 text-xs">
                          <div className="min-w-0">
                            <span className="text-white font-medium truncate">{ex.description}</span>
                            <span className="ml-2 text-[#7E8AA8] font-mono">
                              {ex.expense_date} ·{' '}
                              {t.expenses.categories[ex.category as keyof typeof t.expenses.categories] || ex.category}
                            </span>
                          </div>
                          <span className="font-mono tabular-nums text-rose-300 shrink-0">-₹{ex.amount.toFixed(0)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold text-white">{t.expenses.monthlyReportTitle}</h2>
                  {monthlyReport ? (
                    <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                      <div className="rounded-xl border border-[#162038] bg-[#080C17] p-3">
                        <div className="font-sans text-[#8D99B5]">{t.bills.deliveriesTotalLabel}</div>
                        <div className="mt-1 text-base font-semibold text-white">
                          ₹{monthlyReport.deliveriesTotal.toFixed(0)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#162038] bg-[#080C17] p-3">
                        <div className="font-sans text-[#8D99B5]">{t.bills.paymentsReceivedLabel}</div>
                        <div className="mt-1 text-base font-semibold text-emerald-300">
                          ₹{monthlyReport.paymentsTotal.toFixed(0)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#162038] bg-[#080C17] p-3">
                        <div className="font-sans text-[#8D99B5]">{t.expenses.title}</div>
                        <div className="mt-1 text-base font-semibold text-rose-300">
                          ₹{monthlyReport.expensesTotal.toFixed(0)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[#162038] bg-[#080C17] p-3">
                        <div className="font-sans text-[#8D99B5]">{t.expenses.netCashflowLabel}</div>
                        <div className="mt-1 text-base font-semibold text-[#E8CC75]">
                          ₹{monthlyReport.netCashflow.toFixed(0)}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </section>
              </div>
            </div>
          )}

          {(activeTab === 'assistant' || activeTab === 'history') && (
            <div className="space-y-4">
              <div className="inline-flex rounded-xl border border-[#1B253E] bg-[#0D1322] p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('assistant')}
                  className={`min-h-[42px] inline-flex items-center gap-2 rounded-lg px-4 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                    activeTab === 'assistant' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
                  }`}
                >
                  <Mic className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.history.tabAssistant}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`min-h-[42px] inline-flex items-center gap-2 rounded-lg px-4 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                    activeTab === 'history' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
                  }`}
                >
                  <History className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.history.tabHistory}</span>
                </button>
              </div>

              {activeTab === 'assistant' ? (
                <VoiceConsole
                  businessId={activeBusinessId}
                  onExecuted={loadWorkspaceData}
                  onInspectAudit={handleOpenAudit}
                  onOpenBillModal={(bill, contacts) => setChatBillModal({ bill, contacts })}
                />
              ) : (
                <VoiceHistorySection
                  customers={customers}
                  employees={employees}
                  initialAuditId={selectedAuditId}
                />
              )}
            </div>
          )}

          {activeTab === 'customers' && (
            <CustomersSection
              customers={customers}
              products={products}
              initialCustomerId={selectedCustomerId}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'employees' && <EmployeesSection employees={employees} onRefresh={loadWorkspaceData} />}

          {activeTab === 'settings' && (
            <SettingsSection
              user={user}
              businesses={businesses}
              activeBusinessId={activeBusinessId}
              customers={customers}
              employees={employees}
              onAuthChanged={({ user: nextUser, businesses: nextBiz, activeBusinessId: nextId }) => {
                setUser(nextUser);
                setBusinesses(nextBiz);
                setActiveBusinessId(nextId);
                setSelectedCustomerId(null);
                loadWorkspaceData();
              }}
              onBusinessSwitched={(nextId, nextList) => {
                if (nextList) setBusinesses(nextList);
                setActiveBusinessId(nextId);
                setSelectedCustomerId(null);
                loadWorkspaceData();
              }}
              onRefresh={loadWorkspaceData}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (62px, <= 15% total sticky chrome) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid h-[62px] grid-cols-5 border-t border-[#162038] bg-[#070B14]/95 backdrop-blur-md pb-safe lg:hidden">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.id === 'assistant'
              ? activeTab === 'assistant' || activeTab === 'history'
              : activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition cursor-pointer ${
                active ? 'text-[#D4AF37]' : 'text-[#8491AE]'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="text-[11px] font-medium tracking-tight truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />

      <BillReviewModal
        bill={chatBillModal?.bill ?? null}
        contacts={chatBillModal?.contacts ?? []}
        onClose={() => setChatBillModal(null)}
      />

      <BusinessAccountModal
        open={showAccountModal}
        onClose={() => setShowAccountModal(false)}
        user={user}
        businesses={businesses}
        activeBusinessId={activeBusinessId}
        onAuthChanged={({ user: nextUser, businesses: nextBiz, activeBusinessId: nextId }) => {
          setUser(nextUser);
          setBusinesses(nextBiz);
          setActiveBusinessId(nextId);
          setSelectedCustomerId(null);
          loadWorkspaceData();
        }}
        onBusinessSwitched={(nextId, nextList) => {
          if (nextList) setBusinesses(nextList);
          setActiveBusinessId(nextId);
          setSelectedCustomerId(null);
          loadWorkspaceData();
        }}
      />
    </div>
  );
}
