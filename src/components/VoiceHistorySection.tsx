import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Flag,
  History,
  Lock,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import {
  AuditLogEntry,
  CorrectionEntry,
  CustomerItem,
  EmployeeItem,
  PersonHistoryDetail,
  PersonHistorySummary,
} from '../types';

interface VoiceHistorySectionProps {
  customers: CustomerItem[];
  employees: EmployeeItem[];
  initialAuditId?: string | null;
}

interface AuditDetailPayload {
  entry: AuditLogEntry;
  currentRecord: Record<string, unknown> | null;
  corrections: CorrectionEntry[];
  relatedAudits: AuditLogEntry[];
}

const ACTION_OPTIONS = [
  'RECORD_DELIVERY',
  'RECORD_PAYMENT',
  'CREATE_CUSTOMER',
  'ADD_ALIAS',
  'GET_CUSTOMER_BALANCE',
  'GET_CUSTOMER_BILL',
  'GENERATE_BILL',
  'UPDATE_PRODUCT_PRICE',
  'ADD_EMPLOYEE',
  'MARK_ATTENDANCE',
  'MARK_HOLIDAY_ALL',
  'CONFIGURE_SALARY',
  'EMPLOYEE_ADVANCE',
  'EMPLOYEE_DEDUCTION',
  'PAY_SALARY',
  'SEARCH_EMPLOYEE_ATTENDANCE',
  'RECORD_EXPENSE',
  'SEARCH_RECORDS',
  'GENERATE_REPORT',
  'DEACTIVATE_CUSTOMER',
  'DEACTIVATE_EMPLOYEE',
  'CORRECT_TRANSACTION',
  'CORRECT_EMPLOYEE_LEDGER',
  'UNDO_LAST_ACTION',
  'UNDO_TRANSACTION',
  'CANCEL_ACTION',
];

export const VoiceHistorySection: React.FC<VoiceHistorySectionProps> = ({
  customers,
  employees,
  initialAuditId,
}) => {
  const { t } = useI18n();

  // Mode: 'people' (Person-Wise Customers + Employees) or 'logs' (All Commands Log)
  const [viewMode, setViewMode] = useState<'people' | 'logs'>('people');

  // Person-Wise directory state
  const [peopleSearch, setPeopleSearch] = useState('');
  const [peopleData, setPeopleData] = useState<{
    customers: PersonHistorySummary[];
    employees: PersonHistorySummary[];
  }>({ customers: [], employees: [] });
  const [loadingPeople, setLoadingPeople] = useState(false);

  // Selected person timeline
  const [selectedPerson, setSelectedPerson] = useState<{
    entityType: 'customer' | 'employee';
    id: string;
  } | null>(null);
  const [personDetail, setPersonDetail] = useState<PersonHistoryDetail | null>(null);
  const [loadingPersonDetail, setLoadingPersonDetail] = useState(false);

  // All Commands Log state
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [totalDisputed, setTotalDisputed] = useState(0);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters for All Commands Log
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [actionType, setActionType] = useState('');
  const [status, setStatus] = useState('');
  const [disputedOnly, setDisputedOnly] = useState(false);

  // Selected entry for side-by-side inspection
  const [selectedAuditId, setSelectedAuditId] = useState<string | null>(initialAuditId ?? null);
  const [detail, setDetail] = useState<AuditDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Dispute form state
  const [disputeReason, setDisputeReason] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [disputeFeedback, setDisputeFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (initialAuditId) {
      setSelectedAuditId(initialAuditId);
    }
  }, [initialAuditId]);

  const loadPeopleHistory = useCallback(async () => {
    setLoadingPeople(true);
    try {
      const data = await apiFetch<{
        customers: PersonHistorySummary[];
        employees: PersonHistorySummary[];
      }>('/api/history/people');
      setPeopleData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingPeople(false);
    }
  }, [t.common.errorGeneric]);

  const loadSinglePerson = useCallback(
    async (entityType: 'customer' | 'employee', personId: string) => {
      setLoadingPersonDetail(true);
      setError(null);
      try {
        const data = await apiFetch<PersonHistoryDetail>(`/api/history/person/${entityType}/${personId}`);
        setPersonDetail(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.common.errorGeneric);
      } finally {
        setLoadingPersonDetail(false);
      }
    },
    [t.common.errorGeneric]
  );

  const loadAllLogs = useCallback(async () => {
    setLoadingLogs(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (customerId) params.set('customerId', customerId);
      if (employeeId) params.set('employeeId', employeeId);
      if (actionType) params.set('actionType', actionType);
      if (status) params.set('status', status);
      if (disputedOnly) params.set('disputedOnly', 'true');

      const qs = params.toString();
      const data = await apiFetch<{ entries: AuditLogEntry[]; totalDisputed: number }>(
        `/api/audit-logs${qs ? `?${qs}` : ''}`
      );
      setEntries(data.entries);
      setTotalDisputed(data.totalDisputed);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingLogs(false);
    }
  }, [search, dateFrom, dateTo, customerId, employeeId, actionType, status, disputedOnly, t.common.errorGeneric]);

  useEffect(() => {
    loadPeopleHistory();
  }, [loadPeopleHistory, customers, employees]);

  useEffect(() => {
    loadAllLogs();
  }, [loadAllLogs]);

  useEffect(() => {
    if (selectedPerson) {
      loadSinglePerson(selectedPerson.entityType, selectedPerson.id);
    } else {
      setPersonDetail(null);
    }
  }, [selectedPerson, loadSinglePerson]);

  const loadDetail = useCallback(
    async (auditId: string) => {
      setLoadingDetail(true);
      setDisputeFeedback(null);
      try {
        const data = await apiFetch<AuditDetailPayload>(`/api/audit-logs/${auditId}`);
        setDetail(data);
        setDisputeReason(data.entry.dispute_reason || '');
        setResolutionNote(data.entry.dispute_resolution_note || '');
      } catch (err) {
        setError(err instanceof Error ? err.message : t.common.errorGeneric);
      } finally {
        setLoadingDetail(false);
      }
    },
    [t.common.errorGeneric]
  );

  useEffect(() => {
    if (selectedAuditId) loadDetail(selectedAuditId);
    else setDetail(null);
  }, [selectedAuditId, loadDetail]);

  const handleDisputeUpdate = async (opts: { isDisputed: boolean; disputeResolved?: boolean }) => {
    if (!detail) return;
    setDisputeBusy(true);
    setDisputeFeedback(null);
    try {
      await apiFetch(`/api/audit-logs/${detail.entry.id}/dispute`, {
        method: 'POST',
        body: JSON.stringify({
          isDisputed: opts.isDisputed,
          reason: disputeReason,
          disputeResolved: opts.disputeResolved,
          resolutionNote,
        }),
      });
      setDisputeFeedback(t.history.disputeSaved);
      const refreshes: Promise<unknown>[] = [loadAllLogs(), loadPeopleHistory(), loadDetail(detail.entry.id)];
      if (selectedPerson) {
        refreshes.push(loadSinglePerson(selectedPerson.entityType, selectedPerson.id));
      }
      await Promise.all(refreshes);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.errorGeneric);
    } finally {
      setDisputeBusy(false);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setCustomerId('');
    setEmployeeId('');
    setActionType('');
    setStatus('');
    setDisputedOnly(false);
  };

  const formatKv = (obj: Record<string, unknown> | null) => {
    if (!obj || Object.keys(obj).length === 0) return '—';
    return Object.entries(obj)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' · ');
  };

  const filteredCustomerPeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    if (!q) return peopleData.customers;
    return peopleData.customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.preferred_name.toLowerCase().includes(q) ||
        c.permanent_code.toLowerCase().includes(q) ||
        c.lastActivitySummary.toLowerCase().includes(q)
    );
  }, [peopleData.customers, peopleSearch]);

  const filteredEmployeePeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    if (!q) return peopleData.employees;
    return peopleData.employees.filter(
      (e) =>
        e.full_name.toLowerCase().includes(q) ||
        e.preferred_name.toLowerCase().includes(q) ||
        e.permanent_code.toLowerCase().includes(q) ||
        (e.role ?? '').toLowerCase().includes(q) ||
        e.lastActivitySummary.toLowerCase().includes(q)
    );
  }, [peopleData.employees, peopleSearch]);

  const renderInspectionPanel = () => {
    if (!selectedAuditId) {
      return (
        <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
          {t.history.sideBySideTitle}
        </div>
      );
    }

    if (loadingDetail || !detail) {
      return (
        <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
          {t.common.loading}
        </div>
      );
    }

    return (
      <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-[#162038] pb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">{t.history.sideBySideTitle}</h3>
            <div className="text-[11px] font-mono text-[#8D99B5] mt-0.5">
              {detail.entry.id} · {detail.entry.user_name || detail.entry.user_id}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedAuditId(null)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8D99B5] hover:text-white cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Side-by-Side Cards: Original Command vs Saved Transaction */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#23304F] bg-[#080C17] p-3.5 space-y-2">
            <div className="text-[11px] font-semibold text-[#D4AF37]">{t.history.commandPanelTitle}</div>
            <p className="text-sm font-medium text-white">“{detail.entry.original_command}”</p>
            <div className="text-xs text-[#98A4BE] space-y-1 pt-1 border-t border-[#162038]">
              <div>{detail.entry.interpreted_action}</div>
              <div className="font-mono text-[11px] text-[#7E8AA8]">
                {detail.entry.detected_language.toUpperCase()} · {detail.entry.interpreted_intent}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#23304F] bg-[#080C17] p-3.5 space-y-2">
            <div className="text-[11px] font-semibold text-emerald-300">{t.history.savedRecordPanelTitle}</div>
            <p className="text-xs text-white">{detail.entry.saved_result}</p>
            <div className="text-[11px] font-mono text-[#8D99B5] pt-1 border-t border-[#162038] space-y-1">
              <div>{detail.entry.db_operation}</div>
              <div>
                {t.history.transactionRef}: {detail.entry.linked_record_id || '—'}
              </div>
              {detail.currentRecord ? (
                <div className="text-[#C8D2E6] break-words">
                  {detail.currentRecord.product_name_snapshot
                    ? `${String(detail.currentRecord.quantity)} ${String(
                        detail.currentRecord.unit_snapshot ?? ''
                      )} ${String(detail.currentRecord.product_name_snapshot)} · ₹${String(detail.currentRecord.amount)}`
                    : detail.currentRecord.amount !== undefined
                      ? `₹${String(detail.currentRecord.amount)} (${String(
                          detail.currentRecord.entry_type ?? detail.currentRecord.tx_type ?? ''
                        )})`
                      : detail.currentRecord.status
                        ? `${String(detail.currentRecord.status)} (${String(
                            detail.currentRecord.attendance_date ?? ''
                          )})`
                        : formatKv(detail.currentRecord)}
                </div>
              ) : (
                <div className="text-[#7885A3]">{t.history.noLinkedRecord}</div>
              )}
            </div>
          </div>
        </div>

        {/* Before / After Snapshots */}
        {(detail.entry.before_values || detail.entry.after_values) && (
          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2 text-xs">
            <div className="font-semibold text-[#C8D2E6]">{t.history.beforeAfterTitle}</div>
            <div className="grid gap-2 sm:grid-cols-2 font-mono text-[11px]">
              <div>
                <span className="text-[#8D99B5]">{t.history.beforeLabel}: </span>
                <span className="text-rose-200 break-words">{formatKv(detail.entry.before_values)}</span>
              </div>
              <div>
                <span className="text-[#8D99B5]">{t.history.afterLabel}: </span>
                <span className="text-emerald-200 break-words">{formatKv(detail.entry.after_values)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Corrections Timeline */}
        <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2">
          <div className="text-xs font-semibold text-[#E2E8F5]">{t.history.correctionsTimelineTitle}</div>
          {detail.corrections.length === 0 ? (
            <div className="text-xs text-[#7E8AA8]">{t.history.noCorrections}</div>
          ) : (
            <div className="divide-y divide-[#162038]">
              {detail.corrections.map((c) => (
                <div key={c.id} className="py-2 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[#E8CC75]">
                      {t.history.correctedBy}: {c.corrected_by_name}
                    </span>
                    <span className="font-mono text-[11px] text-[#7E8AA8]">
                      {new Date(c.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-white">
                    {t.history.reasonLabel}: {c.reason}
                  </div>
                  <div className="font-mono text-[11px] text-[#98A4BE] break-words">
                    {t.history.beforeLabel}: {formatKv(c.before_values)} → {t.history.afterLabel}:{' '}
                    {formatKv(c.after_values)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dispute Flagging & Review */}
        <div className="rounded-xl border border-[#1B253E] bg-[#080C17] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              {detail.entry.is_disputed && !detail.entry.dispute_resolved ? (
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              ) : detail.entry.dispute_resolved ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <Flag className="h-4 w-4 text-[#D4AF37]" />
              )}
              <span>
                {detail.entry.dispute_resolved
                  ? t.history.resolvedTag
                  : detail.entry.is_disputed
                    ? t.history.disputedTag
                    : t.history.flagDisputeBtn}
              </span>
            </div>
          </div>

          {disputeFeedback && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-1.5 text-xs text-emerald-200">
              {disputeFeedback}
            </div>
          )}

          <input
            value={disputeReason}
            onChange={(e) => setDisputeReason(e.target.value)}
            placeholder={t.history.disputeReasonPlaceholder}
            className="w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white placeholder-[#5F6D8B]"
          />

          {detail.entry.is_disputed && (
            <input
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder={t.history.resolutionNotePlaceholder}
              className="w-full min-h-[40px] rounded-lg border border-[#23304F] bg-[#0D1322] px-3 text-xs text-white placeholder-[#5F6D8B]"
            />
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={disputeBusy}
              onClick={() => handleDisputeUpdate({ isDisputed: true, disputeResolved: false })}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 text-xs font-medium text-amber-200 cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>{t.history.submitDisputeBtn}</span>
            </button>

            {detail.entry.is_disputed && !detail.entry.dispute_resolved && (
              <button
                type="button"
                disabled={disputeBusy}
                onClick={() => handleDisputeUpdate({ isDisputed: true, disputeResolved: true })}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/85 px-3 text-xs font-semibold text-white cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t.history.resolveDisputeBtn}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderPersonCard = (p: PersonHistorySummary) => {
    const isSelected = selectedPerson?.entityType === p.entityType && selectedPerson?.id === p.id;
    const statusLabel =
      p.todayStatus && p.todayStatus !== 'unmarked'
        ? t.employees.statuses[p.todayStatus as keyof typeof t.employees.statuses] || p.todayStatus.replace('_', ' ')
        : t.employees.statuses.unmarked;

    const salaryUnitLabel =
      p.salaryType === 'daily'
        ? `/${t.employees.salaryTypes.daily}`
        : p.salaryType === 'hourly'
          ? `/${t.employees.salaryTypes.hourly}`
          : t.employees.perMonth;

    return (
      <button
        key={`${p.entityType}-${p.id}`}
        type="button"
        onClick={() => setSelectedPerson({ entityType: p.entityType, id: p.id })}
        className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer space-y-2 ${
          isSelected
            ? 'border-[#D4AF37] bg-[#141E36]'
            : 'border-[#1B253E] bg-[#0D1322] hover:border-[#D4AF37]/45'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-white truncate">{p.full_name}</span>
              <span className="rounded bg-[#131D34] px-1.5 py-0.5 font-mono text-[10px] text-[#98A4BE]">
                {p.permanent_code}
              </span>
              {!p.is_active && (
                <span className="rounded bg-rose-950/60 border border-rose-500/35 px-1.5 py-0.5 text-[10px] text-rose-200">
                  {t.history.inactiveLabel}
                </span>
              )}
            </div>
            {p.masked_phone && (
              <div className="mt-0.5 text-[11px] font-mono text-[#7E8AA8]">{p.masked_phone}</div>
            )}
          </div>

          <div className="shrink-0 text-right">
            <span className="inline-flex items-center rounded-lg border border-[#23304F] bg-[#080C17] px-2 py-1 font-mono text-[11px] text-[#E8CC75]">
              {p.actionCount} {t.history.actionsCountLabel}
            </span>
          </div>
        </div>

        {p.entityType === 'customer' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#8D99B5]">{t.customers.outstanding}</span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                (p.outstanding ?? 0) > 0 ? 'text-[#E8CC75]' : 'text-emerald-300'
              }`}
            >
              ₹{(p.outstanding ?? 0).toFixed(0)}
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#98A4BE]">
            <span>
              {t.history.staffRoleLabel}: <strong className="text-[#E2E8F5]">{p.role || 'Staff'}</strong>
            </span>
            <span>·</span>
            <span>
              {t.history.todayStatusLabel}: <strong className="text-[#D4AF37]">{statusLabel}</strong>
            </span>
            {(p.salaryRate ?? 0) > 0 && (
              <>
                <span>·</span>
                <span className="font-mono text-[#C8D2E6]">
                  ₹{(p.salaryRate ?? 0).toFixed(0)}
                  {salaryUnitLabel}
                </span>
              </>
            )}
          </div>
        )}

        <div className="border-t border-[#162038] pt-2 text-[11px] text-[#8D99B5] flex items-center justify-between gap-2">
          <span className="truncate">
            {p.lastActivitySummary || t.history.noRecentActivity}
          </span>
          {p.lastActivityAt && (
            <span className="shrink-0 font-mono text-[10px] text-[#6E7C99]">
              {new Date(p.lastActivityAt).toLocaleDateString()}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white flex items-center gap-2">
            <History className="h-5 w-5 text-[#D4AF37]" />
            <span>{t.history.title}</span>
          </h2>
          <p className="text-xs text-[#98A4BE] mt-0.5">{t.history.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#1B253E] bg-[#0D1322] p-1">
            <button
              type="button"
              onClick={() => setViewMode('people')}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                viewMode === 'people' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>{t.history.viewByPerson}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('logs')}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition cursor-pointer ${
                viewMode === 'logs' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>{t.history.viewAllCommands}</span>
            </button>
          </div>

          {totalDisputed > 0 && (
            <button
              type="button"
              onClick={() => {
                setViewMode('logs');
                setDisputedOnly((v) => !v);
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/35 px-3 text-xs font-medium text-amber-200 cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>
                {t.history.disputedTag}: {totalDisputed}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Privacy & Honesty Notice: text commands only, no unimplemented audio storage */}
      <div className="flex items-start gap-2 rounded-xl border border-[#1B253E] bg-[#0D1322] px-3.5 py-2.5 text-xs text-[#98A4BE]">
        <Lock className="h-4 w-4 shrink-0 text-[#D4AF37] mt-0.5" />
        <span>{t.history.privacyNotice}</span>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {viewMode === 'people' ? (
        selectedPerson ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedPerson(null)}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-[#23304F] bg-[#0D1322] px-3.5 text-xs font-semibold text-[#E2E8F5] hover:border-[#D4AF37]/50 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4 text-[#D4AF37]" />
                <span>{t.history.backToPeople}</span>
              </button>
            </div>

            {loadingPersonDetail || !personDetail ? (
              <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
                {t.common.loading}
              </div>
            ) : (
              <>
                {/* Person Summary Card */}
                <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg font-semibold text-white">
                          {personDetail.person.full_name}
                        </h3>
                        <span className="rounded bg-[#131D34] px-2 py-0.5 font-mono text-xs text-[#E8CC75]">
                          {personDetail.person.permanent_code}
                        </span>
                        {!personDetail.person.is_active && (
                          <span className="rounded bg-rose-950/60 border border-rose-500/35 px-2 py-0.5 text-[11px] text-rose-200">
                            {t.history.inactiveLabel}
                          </span>
                        )}
                      </div>
                      {personDetail.person.masked_phone && (
                        <div className="mt-1 text-xs font-mono text-[#8D99B5]">
                          {personDetail.person.masked_phone}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 text-xs font-mono tabular-nums">
                      <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                        <div className="font-sans text-[11px] text-[#8D99B5]">{t.history.actionsCountLabel}</div>
                        <div className="text-sm font-semibold text-white">
                          {String(personDetail.summary.actionCount ?? 0)}
                        </div>
                      </div>

                      {Number(personDetail.summary.disputedCount ?? 0) > 0 && (
                        <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2">
                          <div className="font-sans text-[11px] text-amber-200">{t.history.disputedCountLabel}</div>
                          <div className="text-sm font-semibold text-amber-300">
                            {String(personDetail.summary.disputedCount ?? 0)}
                          </div>
                        </div>
                      )}

                      {personDetail.entityType === 'customer' ? (
                        <>
                          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                            <div className="font-sans text-[11px] text-[#8D99B5]">{t.bills.deliveriesTotalLabel}</div>
                            <div className="text-sm font-semibold text-white">
                              ₹{Number(personDetail.summary.totalDeliveries ?? 0).toFixed(0)}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                            <div className="font-sans text-[11px] text-[#8D99B5]">
                              {t.bills.paymentsReceivedLabel}
                            </div>
                            <div className="text-sm font-semibold text-emerald-300">
                              ₹{Number(personDetail.summary.totalPayments ?? 0).toFixed(0)}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                            <div className="font-sans text-[11px] text-[#8D99B5]">{t.customers.outstanding}</div>
                            <div className="text-sm font-semibold text-[#E8CC75]">
                              ₹{Number(personDetail.summary.outstanding ?? 0).toFixed(0)}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                            <div className="font-sans text-[11px] text-[#8D99B5]">{t.history.staffRoleLabel}</div>
                            <div className="font-sans text-sm font-semibold text-white">
                              {String(personDetail.summary.role ?? 'Staff')}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                            <div className="font-sans text-[11px] text-[#8D99B5]">{t.history.salaryRateLabel}</div>
                            <div className="text-sm font-semibold text-[#E8CC75]">
                              ₹{Number(personDetail.summary.salaryRate ?? 0).toFixed(0)}
                            </div>
                          </div>
                          <div className="rounded-xl border border-[#1B253E] bg-[#080C17] px-3 py-2">
                            <div className="font-sans text-[11px] text-[#8D99B5]">{t.history.todayStatusLabel}</div>
                            <div className="font-sans text-sm font-semibold text-white">
                              {t.employees.statuses[
                                String(personDetail.summary.todayStatus ?? '') as keyof typeof t.employees.statuses
                              ] ||
                                (personDetail.summary.todayStatus && personDetail.summary.todayStatus !== 'unmarked'
                                  ? String(personDetail.summary.todayStatus).replace('_', ' ')
                                  : t.employees.statuses.unmarked)}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Person Chronological Timeline + Optional Side-by-Side Audit Inspector */}
                <div className="grid gap-4 lg:grid-cols-12 items-start">
                  <div className={`${selectedAuditId ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-2.5`}>
                    {personDetail.timeline.length === 0 ? (
                      <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
                        {t.history.emptyPersonTimeline}
                      </div>
                    ) : (
                      personDetail.timeline.map((entry) => {
                        const isSelected = selectedAuditId === entry.id;
                        const statusLabel =
                          t.history.statuses[entry.status as keyof typeof t.history.statuses] || entry.status;
                        const sourceLabel =
                          t.history.sources[entry.source as keyof typeof t.history.sources] || entry.source;
                        const ts = new Date(entry.created_at).toLocaleString();

                        return (
                          <div
                            key={entry.id}
                            className={`rounded-2xl border p-4 transition space-y-2 ${
                              isSelected
                                ? 'border-[#D4AF37] bg-[#141E36]'
                                : 'border-[#1B253E] bg-[#0D1322] hover:border-[#2C3C63]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#8D99B5]">
                              <span>
                                {ts} · {sourceLabel} · {entry.detected_language.toUpperCase()}
                              </span>
                              <span
                                className={
                                  entry.status === 'executed'
                                    ? 'text-emerald-300'
                                    : entry.status === 'error'
                                      ? 'text-rose-300'
                                      : 'text-[#E8CC75]'
                                }
                              >
                                {statusLabel}
                                {entry.is_disputed && !entry.dispute_resolved ? ` · ${t.history.disputedTag}` : ''}
                              </span>
                            </div>

                            <div className="text-sm font-medium text-white">“{entry.original_command}”</div>

                            <div className="text-xs text-[#C8D2E6]">
                              <span className="text-[#D4AF37]">{t.history.interpretedAction}:</span>{' '}
                              {entry.interpreted_action}
                            </div>

                            <div className="text-xs text-[#98A4BE]">
                              <span className="text-[#8D99B5]">{t.history.savedResult}:</span> {entry.saved_result}
                            </div>

                            {entry.corrections && entry.corrections.length > 0 && (
                              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-2.5 py-1.5 text-[11px] text-amber-200">
                                {t.history.correctionsTimelineTitle}: {entry.corrections.length} ·{' '}
                                {entry.corrections[0].reason}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[#7E8AA8]">
                              <span>
                                {t.history.transactionRef}: {entry.linked_record_id || entry.id}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSelectedAuditId(entry.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#23304F] bg-[#080C17] px-2.5 py-1 text-xs font-sans font-medium text-[#E8CC75] hover:border-[#D4AF37] cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>{t.history.inspectAudit}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {selectedAuditId && <div className="lg:col-span-6">{renderInspectionPanel()}</div>}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Search across Customers & Employees */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7C99]" />
              <input
                value={peopleSearch}
                onChange={(e) => setPeopleSearch(e.target.value)}
                placeholder={t.history.personSearchPlaceholder}
                className="w-full min-h-[44px] rounded-xl border border-[#23304F] bg-[#0D1322] pl-10 pr-4 text-xs text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {loadingPeople ? (
              <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
                {t.common.loading}
              </div>
            ) : (
              <div className={`grid gap-4 ${selectedAuditId ? 'lg:grid-cols-12 items-start' : ''}`}>
                <div className={`${selectedAuditId ? 'lg:col-span-6' : ''} space-y-6`}>
                  {/* A. Customers */}
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-semibold text-[#E8CC75] flex items-center gap-2">
                        <Users className="h-4 w-4" />
                        <span>{t.history.customersGroup}</span>
                      </h3>
                      <span className="font-mono text-xs text-[#8D99B5]">{filteredCustomerPeople.length}</span>
                    </div>
                    {filteredCustomerPeople.length === 0 ? (
                      <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-6 text-center text-xs text-[#8D99B5]">
                        {t.history.emptyHistory}
                      </div>
                    ) : (
                      <div className={`grid gap-3 ${selectedAuditId ? 'sm:grid-cols-1' : 'sm:grid-cols-2'}`}>
                        {filteredCustomerPeople.map(renderPersonCard)}
                      </div>
                    )}
                  </section>

                  {/* B. Employees */}
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-semibold text-[#E8CC75] flex items-center gap-2">
                        <UserCheck className="h-4 w-4" />
                        <span>{t.history.employeesGroup}</span>
                      </h3>
                      <span className="font-mono text-xs text-[#8D99B5]">{filteredEmployeePeople.length}</span>
                    </div>
                    {filteredEmployeePeople.length === 0 ? (
                      <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-6 text-center text-xs text-[#8D99B5]">
                        {t.history.emptyHistory}
                      </div>
                    ) : (
                      <div className={`grid gap-3 ${selectedAuditId ? 'sm:grid-cols-1' : 'sm:grid-cols-2'}`}>
                        {filteredEmployeePeople.map(renderPersonCard)}
                      </div>
                    )}
                  </section>
                </div>

                {selectedAuditId && <div className="lg:col-span-6">{renderInspectionPanel()}</div>}
              </div>
            )}
          </div>
        )
      ) : (
        <>
          {/* All Commands Log Filter Bar */}
          <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-3.5 space-y-3">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7C99]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.history.searchPlaceholder}
                  className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] pl-9 pr-3 text-xs text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8D99B5] shrink-0">{t.history.dateFromLabel}</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white font-mono"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-[#8D99B5] shrink-0">{t.history.dateToLabel}</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white font-mono"
                />
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
              >
                <option value="">{t.history.allCustomers}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.permanent_code})
                  </option>
                ))}
              </select>

              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
              >
                <option value="">{t.history.allEmployees}</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.permanent_code})
                  </option>
                ))}
              </select>

              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
              >
                <option value="">{t.history.allActions}</option>
                {ACTION_OPTIONS.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="min-h-[40px] rounded-xl border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-white"
              >
                <option value="">{t.history.allStatuses}</option>
                {(['executed', 'needs_clarification', 'needs_confirmation', 'error'] as const).map((st) => (
                  <option key={st} value={st}>
                    {t.history.statuses[st]}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#C8D2E6] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={disputedOnly}
                    onChange={(e) => setDisputedOnly(e.target.checked)}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                  <span>{t.history.disputedOnly}</span>
                </label>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-[38px] rounded-lg border border-[#23304F] bg-[#131B2E] px-3 text-xs text-[#98A4BE] hover:text-white cursor-pointer"
                >
                  {t.history.clearFilters}
                </button>
              </div>
            </div>
          </div>

          {/* Main List + Side-by-Side Detail Split */}
          <div className="grid gap-4 lg:grid-cols-12 items-start">
            <div className="lg:col-span-6 space-y-2.5">
              {loadingLogs ? (
                <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
                  {t.common.loading}
                </div>
              ) : entries.length === 0 ? (
                <div className="rounded-2xl border border-[#1B253E] bg-[#0D1322] p-8 text-center text-xs text-[#8D99B5]">
                  {t.history.emptyHistory}
                </div>
              ) : (
                entries.map((entry) => {
                  const isSelected = selectedAuditId === entry.id;
                  const statusLabel =
                    t.history.statuses[entry.status as keyof typeof t.history.statuses] || entry.status;
                  const sourceLabel =
                    t.history.sources[entry.source as keyof typeof t.history.sources] || entry.source;
                  const ts = new Date(entry.created_at).toLocaleString();

                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedAuditId(entry.id)}
                      className={`w-full rounded-2xl border p-4 text-left transition cursor-pointer space-y-2 ${
                        isSelected
                          ? 'border-[#D4AF37] bg-[#141E36]'
                          : 'border-[#1B253E] bg-[#0D1322] hover:border-[#2C3C63]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#8D99B5]">
                        <span>
                          {ts} · {sourceLabel} · {entry.detected_language.toUpperCase()}
                        </span>
                        <span
                          className={
                            entry.status === 'executed'
                              ? 'text-emerald-300'
                              : entry.status === 'error'
                                ? 'text-rose-300'
                                : 'text-[#E8CC75]'
                          }
                        >
                          {statusLabel}
                          {entry.is_disputed && !entry.dispute_resolved ? ` · ${t.history.disputedTag}` : ''}
                        </span>
                      </div>

                      <div className="text-sm font-medium text-white">“{entry.original_command}”</div>

                      <div className="text-xs text-[#C8D2E6]">
                        <span className="text-[#D4AF37]">{t.history.interpretedAction}:</span>{' '}
                        {entry.interpreted_action}
                      </div>

                      <div className="text-xs text-[#98A4BE]">
                        <span className="text-[#8D99B5]">{t.history.savedResult}:</span> {entry.saved_result}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[#7E8AA8]">
                        <span>
                          {t.history.transactionRef}: {entry.linked_record_id || entry.id}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#E8CC75]">
                          <Eye className="h-3 w-3" />
                          <span>{t.history.inspectAudit}</span>
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Side-by-Side Inspection & Corrections Column */}
            <div className="lg:col-span-6">{renderInspectionPanel()}</div>
          </div>
        </>
      )}
    </div>
  );
};
