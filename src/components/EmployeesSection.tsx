import React, { useEffect, useState } from 'react';
import { CalendarCheck, ChevronRight, Edit3, Plus, Search, UserCheck, UserX, Wallet } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import { EmployeeItem, PayrollBreakdown, PersonContact, SalaryType } from '../types';
import { ActionBanner, UndoableNotice } from './ActionBanner';
import { ConfirmModal } from './ConfirmModal';
import { ContactsPanel } from './ContactsPanel';
import { CorrectionModal, CorrectionTarget } from './CorrectionModal';

interface EmployeesSectionProps {
  employees: EmployeeItem[];
  onRefresh: () => void;
}

interface EmployeeDetail {
  employee: {
    id: string;
    permanent_code: string;
    full_name: string;
    preferred_name: string;
    role: string;
    phone: string;
    masked_phone?: string;
    monthly_salary: number;
    salary_type?: SalaryType;
    salary_rate?: number;
    joining_date?: string;
    weekly_off_day?: string;
    paid_leave_allowance?: number;
    half_day_factor?: number;
    working_days_per_month?: number;
    is_active: boolean;
  };
  contacts: PersonContact[];
  monthSummary: {
    month: string;
    fullDays: number;
    halfDays: number;
    leaves: number;
    paidLeaves?: number;
    unpaidLeaves?: number;
    holidays: number;
    weeklyOffs?: number;
    advances: number;
    deductions: number;
    bonuses: number;
    salaryPaid: number;
    earnedSalary: number;
    netPayable: number;
  };
  payrollBreakdown?: PayrollBreakdown;
  attendance: Array<{
    id: string;
    attendance_date: string;
    status: string;
    notes: string;
  }>;
  ledger: Array<{
    id: string;
    entry_type: string;
    amount: number;
    notes: string;
    entry_date: string;
  }>;
}

export const EmployeesSection: React.FC<EmployeesSectionProps> = ({ employees, onRefresh }) => {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(employees[0]?.id ?? null);
  const [detail, setDetail] = useState<EmployeeDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [notice, setNotice] = useState<UndoableNotice | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false);
  const [correctionTarget, setCorrectionTarget] = useState<CorrectionTarget | null>(null);

  // Add Employee form
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newSalaryType, setNewSalaryType] = useState<SalaryType>('monthly');
  const [newSalary, setNewSalary] = useState('14000');
  const [newJoiningDate, setNewJoiningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newPhone, setNewPhone] = useState('');

  // Ledger Entry form
  const [entryType, setEntryType] = useState<'advance' | 'deduction' | 'salary_paid' | 'bonus'>('advance');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryNotes, setEntryNotes] = useState('');

  // Configurable Payroll Rules edit
  const [editSalaryType, setEditSalaryType] = useState<SalaryType>('monthly');
  const [editSalary, setEditSalary] = useState('');
  const [editJoiningDate, setEditJoiningDate] = useState('');
  const [editWeeklyOffDay, setEditWeeklyOffDay] = useState('sunday');
  const [editPaidLeaveAllowance, setEditPaidLeaveAllowance] = useState('2');
  const [editHalfDayFactor, setEditHalfDayFactor] = useState('0.5');
  const [editWorkingDays, setEditWorkingDays] = useState('30');

  const loadDetail = async (id: string) => {
    setLoadingDetail(true);
    try {
      const data = await apiFetch<EmployeeDetail>(`/api/employees/${id}/details`);
      setDetail(data);
      setEditSalaryType((data.employee.salary_type || 'monthly') as SalaryType);
      setEditSalary(String(data.employee.salary_rate || data.employee.monthly_salary));
      setEditJoiningDate(data.employee.joining_date || new Date().toISOString().slice(0, 10));
      setEditWeeklyOffDay(data.employee.weekly_off_day || 'sunday');
      setEditPaidLeaveAllowance(String(data.employee.paid_leave_allowance ?? 2));
      setEditHalfDayFactor(String(data.employee.half_day_factor ?? 0.5));
      setEditWorkingDays(String(data.employee.working_days_per_month ?? 30));
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
    else setDetail(null);
  }, [selectedId]);

  const filteredEmployees = employees.filter((emp) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.full_name.toLowerCase().includes(q) ||
      emp.preferred_name.toLowerCase().includes(q) ||
      emp.role.toLowerCase().includes(q) ||
      emp.permanent_code.toLowerCase().includes(q) ||
      emp.aliases.some((a) => a.alias.toLowerCase().includes(q))
    );
  });

  const handleMarkAttendance = async (
    emp: EmployeeItem,
    status: 'full_day' | 'half_day' | 'paid_leave' | 'unpaid_leave' | 'leave' | 'holiday' | 'weekly_off'
  ) => {
    setError(null);
    const prevStatus = emp.todayStatus;
    try {
      await apiFetch(`/api/employees/${emp.id}/attendance`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setNotice({
        message: t.employees.attendanceSaved(t.employees.statuses[status] || status),
        onUndo: async () => {
          setUndoBusy(true);
          try {
            if (prevStatus && prevStatus !== 'unmarked') {
              await apiFetch(`/api/employees/${emp.id}/attendance`, {
                method: 'POST',
                body: JSON.stringify({ status: prevStatus }),
              });
            } else {
              await apiFetch(`/api/employees/${emp.id}/attendance`, {
                method: 'DELETE',
              });
            }
            setNotice({ message: t.employees.undoneMessage });
            onRefresh();
            if (selectedId === emp.id) loadDetail(emp.id);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      if (selectedId === emp.id) loadDetail(emp.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ employee: EmployeeItem }>('/api/employees', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newName,
          role: newRole || 'Staff',
          salaryType: newSalaryType,
          salaryRate: Number(newSalary),
          monthlySalary: newSalaryType === 'monthly' ? Number(newSalary) : 0,
          joiningDate: newJoiningDate,
          phone: newPhone,
        }),
      });
      setNewName('');
      setNewRole('');
      setNewPhone('');
      setShowAdd(false);
      setNotice({ message: t.employees.addedEmployee(res.employee.full_name, res.employee.permanent_code) });
      onRefresh();
      setSelectedId(res.employee.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleLedgerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setError(null);
    const eid = detail.employee.id;
    try {
      const res = await apiFetch<{ entry: { id: string } }>(`/api/employees/${eid}/ledger`, {
        method: 'POST',
        body: JSON.stringify({
          entryType,
          amount: Number(entryAmount),
          notes: entryNotes,
        }),
      });
      setEntryAmount('');
      setEntryNotes('');
      setNotice({
        message: t.employees.entrySaved(t.employees.entryTypes[entryType]),
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/employees/${eid}/ledger/${res.entry.id}`, {
              method: 'DELETE',
            });
            setNotice({ message: t.employees.undoneMessage });
            onRefresh();
            loadDetail(eid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadDetail(eid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const handleUpdatePayrollRules = async () => {
    if (!detail) return;
    const eid = detail.employee.id;
    const prevRules = {
      salaryType: detail.employee.salary_type || 'monthly',
      salaryRate: detail.employee.salary_rate || detail.employee.monthly_salary,
      joiningDate: detail.employee.joining_date,
      weeklyOffDay: detail.employee.weekly_off_day || 'sunday',
      paidLeaveAllowance: detail.employee.paid_leave_allowance ?? 2,
      halfDayFactor: detail.employee.half_day_factor ?? 0.5,
      workingDaysPerMonth: detail.employee.working_days_per_month ?? 30,
    };
    try {
      await apiFetch(`/api/employees/${eid}`, {
        method: 'PATCH',
        body: JSON.stringify({
          salaryType: editSalaryType,
          salaryRate: Number(editSalary),
          joiningDate: editJoiningDate,
          weeklyOffDay: editWeeklyOffDay,
          paidLeaveAllowance: Number(editPaidLeaveAllowance),
          halfDayFactor: Number(editHalfDayFactor),
          workingDaysPerMonth: Number(editWorkingDays),
        }),
      });
      setNotice({
        message: t.employees.salaryUpdated,
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/employees/${eid}`, {
              method: 'PATCH',
              body: JSON.stringify(prevRules),
            });
            setNotice({ message: t.employees.undoneMessage });
            onRefresh();
            loadDetail(eid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadDetail(eid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  const applyToggleActive = async (targetActive: boolean) => {
    if (!detail) return;
    const eid = detail.employee.id;
    const name = detail.employee.full_name;
    try {
      await apiFetch(`/api/employees/${eid}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: targetActive }),
      });
      setConfirmDeactivateOpen(false);
      setNotice({
        message: targetActive ? t.employees.reactivatedEmployee(name) : t.employees.deactivatedEmployee(name),
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/employees/${eid}`, {
              method: 'PATCH',
              body: JSON.stringify({ isActive: !targetActive }),
            });
            setNotice({ message: t.employees.undoneMessage });
            onRefresh();
            loadDetail(eid);
          } finally {
            setUndoBusy(false);
          }
        },
      });
      onRefresh();
      loadDetail(eid);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">{t.employees.title}</h2>
          <p className="text-xs text-[#98A4BE] mt-0.5">{t.employees.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] transition whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>{t.employees.addEmployeeBtn}</span>
        </button>
      </div>

      <ActionBanner notice={notice} onDismiss={() => setNotice(null)} undoBusy={undoBusy} />

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={handleAddEmployee}
          className="rounded-2xl border border-[#D4AF37]/40 bg-[#0D1322] p-4 grid gap-3 sm:grid-cols-3"
        >
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t.employees.fullNamePlaceholder}
            className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B]"
          />
          <input
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            placeholder={t.employees.rolePlaceholder}
            className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B]"
          />
          <div className="flex gap-2">
            <select
              value={newSalaryType}
              onChange={(e) => setNewSalaryType(e.target.value as SalaryType)}
              className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
            >
              <option value="monthly">{t.employees.salaryTypes.monthly}</option>
              <option value="daily">{t.employees.salaryTypes.daily}</option>
              <option value="hourly">{t.employees.salaryTypes.hourly}</option>
            </select>
            <input
              type="number"
              required
              min="1"
              value={newSalary}
              onChange={(e) => setNewSalary(e.target.value)}
              placeholder={t.employees.salaryRateLabel}
              className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white font-mono tabular-nums placeholder-[#5F6D8B]"
            />
          </div>
          <input
            type="date"
            aria-label={t.employees.joiningDateLabel}
            value={newJoiningDate}
            onChange={(e) => setNewJoiningDate(e.target.value)}
            className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white font-mono"
          />
          <input
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder={t.employees.phonePlaceholder}
            className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-sm text-white placeholder-[#5F6D8B]"
          />
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#D4AF37] px-4 text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] cursor-pointer"
          >
            {t.employees.addBtn}
          </button>
        </form>
      )}

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        {/* Search & Employee Roster */}
        <div className="lg:col-span-5 space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7C99]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.employees.searchPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#1B253E] bg-[#0D1322] pl-10 pr-4 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="divide-y divide-[#162038] rounded-2xl border border-[#1B253E] bg-[#0D1322] overflow-hidden">
            {filteredEmployees.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#98A4BE]">{t.employees.noMatchingEmployees}</div>
            ) : (
              filteredEmployees.map((emp) => (
                <div key={emp.id} className={`p-4 space-y-3 ${selectedId === emp.id ? 'bg-[#131C33]' : ''}`}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(emp.id)}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-white truncate">{emp.full_name}</span>
                        {!emp.is_active && (
                          <span className="text-xs text-rose-400 shrink-0">· {t.employees.inactiveTag}</span>
                        )}
                      </div>
                      <div className="text-xs text-[#8D99B5] font-mono tabular-nums mt-0.5 truncate">
                        {emp.permanent_code} · {emp.role} · ₹{emp.salary_rate || emp.monthly_salary}
                        {emp.salary_type === 'daily'
                          ? '/d'
                          : emp.salary_type === 'hourly'
                            ? '/hr'
                            : t.employees.perMonth}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#647292]" />
                  </button>

                  {emp.is_active && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['full_day', 'half_day', 'paid_leave', 'unpaid_leave', 'holiday', 'weekly_off'] as const).map(
                        (st) => {
                          const active = emp.todayStatus === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleMarkAttendance(emp, st)}
                              className={`min-h-[40px] rounded-lg border text-[11px] font-medium transition cursor-pointer px-1.5 truncate ${
                                active
                                  ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E8CC75]'
                                  : 'border-[#23304F] bg-[#080C17] text-[#98A4BE] hover:text-white'
                              }`}
                            >
                              {t.employees.statuses[st]}
                            </button>
                          );
                        }
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Employee Payroll & History Detail */}
        <div className="lg:col-span-7">
          {loadingDetail ? (
            <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-sm text-[#98A4BE]">
              {t.common.loading}
            </div>
          ) : !detail ? (
            <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-sm text-[#98A4BE]">
              {t.employees.selectPrompt}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#162038] pb-4">
                <div>
                  <div className="text-xs font-mono tabular-nums text-[#D4AF37]">
                    {detail.employee.permanent_code} ·{' '}
                    {detail.employee.is_active ? t.employees.activeStatus : t.employees.deactivatedStatus}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white mt-0.5">
                    {detail.employee.full_name}
                  </h3>
                  <div className="text-xs text-[#98A4BE] mt-0.5">
                    {detail.employee.role}{' '}
                    {(detail.employee.masked_phone || detail.employee.phone)
                      ? `· ${detail.employee.masked_phone || detail.employee.phone}`
                      : ''}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (detail.employee.is_active) {
                      setConfirmDeactivateOpen(true);
                    } else {
                      applyToggleActive(true);
                    }
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#23304F] bg-[#131B2E] px-3 text-xs font-medium text-[#D6DFEF] hover:border-rose-400/50 cursor-pointer"
                >
                  {detail.employee.is_active ? (
                    <>
                      <UserX className="h-3.5 w-3.5 text-rose-400" />
                      <span>{t.employees.deactivateBtn}</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                      <span>{t.employees.reactivateBtn}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-[#162038] pb-4 text-xs">
                <div>
                  <div className="text-[#8D99B5]">
                    {t.employees.attendanceTitle} ({detail.monthSummary.month})
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-white">
                    {detail.monthSummary.fullDays}F · {detail.monthSummary.halfDays}H · {detail.monthSummary.leaves}L
                  </div>
                </div>
                <div>
                  <div className="text-[#8D99B5]">{t.employees.advancesDeductionsTitle}</div>
                  <div className="mt-1 font-mono tabular-nums text-rose-300">
                    ₹{(detail.monthSummary.advances + detail.monthSummary.deductions).toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-[#8D99B5]">{t.employees.salaryPaidTitle}</div>
                  <div className="mt-1 font-mono tabular-nums text-emerald-300">
                    ₹{detail.monthSummary.salaryPaid.toFixed(0)}
                  </div>
                </div>
                <div>
                  <div className="text-[#8D99B5]">{t.employees.netPayableTitle}</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#E8CC75]">
                    ₹{detail.monthSummary.netPayable.toFixed(0)}
                  </div>
                </div>
              </div>

              {/* Explicit Salary Calculation Breakdown */}
              {detail.payrollBreakdown && (
                <div className="rounded-xl border border-[#D4AF37]/25 bg-[#080C17] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#E8CC75]">{t.employees.payrollBreakdownTitle}</span>
                    <span className="text-[11px] font-mono text-[#8D99B5]">
                      {t.employees.salaryTypes[detail.payrollBreakdown.salaryType]} · ₹{detail.payrollBreakdown.salaryRate}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#B7C3DB]">{detail.payrollBreakdown.formulaNote}</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-[#8D99B5] block text-[11px] font-sans">{t.employees.earnedSalaryLabel}</span>
                      <span className="text-white font-semibold">₹{detail.payrollBreakdown.earnedSalary.toFixed(0)}</span>
                    </div>
                    <div>
                      <span className="text-[#8D99B5] block text-[11px] font-sans">{t.employees.leaveDeductionLabel}</span>
                      <span className="text-rose-300">-₹{detail.payrollBreakdown.leaveDeduction.toFixed(0)}</span>
                    </div>
                    <div>
                      <span className="text-[#8D99B5] block text-[11px] font-sans">{t.employees.halfDayDeductionLabel}</span>
                      <span className="text-amber-300">-₹{detail.payrollBreakdown.halfDayDeduction.toFixed(0)}</span>
                    </div>
                    <div>
                      <span className="text-[#8D99B5] block text-[11px] font-sans">{t.employees.netPayableTitle}</span>
                      <span className="text-[#E8CC75] font-semibold">₹{detail.payrollBreakdown.netPayable.toFixed(0)}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E2E8F5]">
                    <Wallet className="h-3.5 w-3.5 text-[#D4AF37]" />
                    <span>{t.employees.payrollRulesTitle}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-[#8D99B5]">
                      {t.employees.salaryTypeLabel}
                      <select
                        value={editSalaryType}
                        onChange={(e) => setEditSalaryType(e.target.value as SalaryType)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2 text-xs text-white"
                      >
                        <option value="monthly">{t.employees.salaryTypes.monthly}</option>
                        <option value="daily">{t.employees.salaryTypes.daily}</option>
                        <option value="hourly">{t.employees.salaryTypes.hourly}</option>
                      </select>
                    </label>
                    <label className="text-[11px] text-[#8D99B5]">
                      {t.employees.salaryRateLabel}
                      <input
                        type="number"
                        value={editSalary}
                        onChange={(e) => setEditSalary(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                    </label>
                    <label className="text-[11px] text-[#8D99B5]">
                      {t.employees.joiningDateLabel}
                      <input
                        type="date"
                        value={editJoiningDate}
                        onChange={(e) => setEditJoiningDate(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2 text-xs text-white font-mono"
                      />
                    </label>
                    <label className="text-[11px] text-[#8D99B5]">
                      {t.employees.weeklyOffDayLabel}
                      <select
                        value={editWeeklyOffDay}
                        onChange={(e) => setEditWeeklyOffDay(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2 text-xs text-white capitalize"
                      >
                        {['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] text-[#8D99B5]">
                      {t.employees.paidLeaveAllowanceLabel}
                      <input
                        type="number"
                        min="0"
                        value={editPaidLeaveAllowance}
                        onChange={(e) => setEditPaidLeaveAllowance(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                    </label>
                    <label className="text-[11px] text-[#8D99B5]">
                      {t.employees.halfDayFactorLabel}
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="1"
                        value={editHalfDayFactor}
                        onChange={(e) => setEditHalfDayFactor(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-[11px] text-[#8D99B5]">
                      {t.employees.workingDaysLabel}
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={editWorkingDays}
                        onChange={(e) => setEditWorkingDays(e.target.value)}
                        className="mt-1 w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2.5 text-xs text-white font-mono tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleUpdatePayrollRules}
                      className="min-h-[40px] rounded-lg bg-[#1A2542] px-4 text-xs font-semibold text-[#E8CC75] border border-[#D4AF37]/30 shrink-0 cursor-pointer"
                    >
                      {t.employees.saveBtn}
                    </button>
                  </div>
                </div>

                <form onSubmit={handleLedgerEntry} className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E2E8F5]">
                    <CalendarCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                    <span>{t.employees.recordEntryTitle}</span>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={entryType}
                      onChange={(e) => setEntryType(e.target.value as typeof entryType)}
                      className="min-h-[44px] rounded-lg border border-[#23304F] bg-[#0D1322] px-2 text-xs text-white"
                    >
                      <option value="advance">{t.employees.entryTypes.advance}</option>
                      <option value="deduction">{t.employees.entryTypes.deduction}</option>
                      <option value="salary_paid">{t.employees.entryTypes.salary_paid}</option>
                      <option value="bonus">{t.employees.entryTypes.bonus}</option>
                    </select>
                    <input
                      type="number"
                      required
                      min="1"
                      value={entryAmount}
                      onChange={(e) => setEntryAmount(e.target.value)}
                      placeholder={t.employees.amountPlaceholder}
                      className="w-full min-h-[44px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white font-mono tabular-nums"
                    />
                  </div>
                  <input
                    value={entryNotes}
                    onChange={(e) => setEntryNotes(e.target.value)}
                    placeholder={t.employees.notesPlaceholder}
                    className="w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white placeholder-[#5F6D8B]"
                  />
                  {entryType === 'salary_paid' && detail.payrollBreakdown && (
                    <div className="rounded-lg border border-[#D4AF37]/25 bg-[#0D1322] px-3 py-2 text-[11px] text-[#E8CC75] flex items-center justify-between gap-2">
                      <span>{t.employees.reviewBeforePayHint}</span>
                      <button
                        type="button"
                        onClick={() => setEntryAmount(String(Math.round(detail.payrollBreakdown!.netPayable)))}
                        className="underline font-mono shrink-0 cursor-pointer"
                      >
                        ₹{detail.payrollBreakdown.netPayable.toFixed(0)}
                      </button>
                    </div>
                  )}
                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-lg bg-[#D4AF37] text-xs font-semibold text-[#070B14] hover:bg-[#E8CC75] cursor-pointer"
                  >
                    {t.employees.saveEntryBtn}
                  </button>
                </form>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#98A4BE] mb-2">{t.employees.attendanceLogTitle}</h4>
                  <div className="divide-y divide-[#162038] rounded-xl border border-[#1B253E] bg-[#080C17]">
                    {detail.attendance.length === 0 ? (
                      <div className="p-4 text-xs text-[#7E8AA8]">{t.employees.noAttendanceYet}</div>
                    ) : (
                      detail.attendance.slice(0, 8).map((a) => (
                        <div key={a.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                          <span className="font-mono tabular-nums text-[#C8D2E6]">{a.attendance_date}</span>
                          <span className="text-[#E8CC75]">
                            {t.employees.statuses[a.status as keyof typeof t.employees.statuses] || a.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-[#98A4BE] mb-2">{t.employees.salaryHistoryTitle}</h4>
                  <div className="divide-y divide-[#162038] rounded-xl border border-[#1B253E] bg-[#080C17]">
                    {detail.ledger.length === 0 ? (
                      <div className="p-4 text-xs text-[#7E8AA8]">{t.employees.noSalaryEntriesYet}</div>
                    ) : (
                      detail.ledger.slice(0, 8).map((l) => (
                        <div key={l.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs">
                          <div>
                            <div className="text-[#E2E8F5]">
                              {t.employees.entryTypes[l.entry_type as keyof typeof t.employees.entryTypes] || l.entry_type}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#7E8AA8]">{l.entry_date}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums font-semibold text-[#F4F6FA]">₹{l.amount}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setCorrectionTarget({
                                  kind: 'employee_ledger',
                                  employeeId: detail.employee.id,
                                  entryId: l.id,
                                  entryType: l.entry_type as 'advance' | 'deduction' | 'salary_paid' | 'bonus',
                                  amount: l.amount,
                                  notes: l.notes || '',
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#23304F] bg-[#0D1322] px-2 py-1 text-[11px] text-[#C8D2E6] hover:border-[#D4AF37]/50 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>{t.corrections.correctBtn}</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <ContactsPanel
                entityType="employee"
                entityId={detail.employee.id}
                entityName={detail.employee.full_name}
                contacts={detail.contacts ?? []}
                onUpdated={() => {
                  loadDetail(detail.employee.id);
                  onRefresh();
                }}
              />
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmDeactivateOpen}
        title={t.employees.confirmDeactivateTitle}
        body={detail ? t.employees.confirmDeactivateBody(detail.employee.full_name) : ''}
        confirmLabel={t.employees.deactivateBtn}
        onConfirm={() => applyToggleActive(false)}
        onCancel={() => setConfirmDeactivateOpen(false)}
      />

      <CorrectionModal
        target={correctionTarget}
        onClose={() => setCorrectionTarget(null)}
        onSaved={() => {
          setNotice({ message: t.corrections.correctionSaved });
          if (detail) loadDetail(detail.employee.id);
          onRefresh();
        }}
      />
    </div>
  );
};
