import React, { useState } from 'react';
import { Brain, Plus, Search, Trash2 } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import { CustomerItem, EmployeeItem } from '../types';
import { ActionBanner, UndoableNotice } from './ActionBanner';
import { ConfirmModal } from './ConfirmModal';

interface BusinessMemorySectionProps {
  customers: CustomerItem[];
  employees: EmployeeItem[];
  businessName: string;
  onRefresh: () => void;
}

export const BusinessMemorySection: React.FC<BusinessMemorySectionProps> = ({
  customers,
  employees,
  businessName,
  onRefresh,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [aliasInputs, setAliasInputs] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<UndoableNotice | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    aliasId: string;
    alias: string;
    entityType: 'customer' | 'employee';
    entityId: string;
    personName: string;
  } | null>(null);

  const handleAddAlias = async (entityType: 'customer' | 'employee', entityId: string) => {
    const val = (aliasInputs[entityId] || '').trim();
    if (!val) return;
    setError(null);
    try {
      const res = await apiFetch<{ alias: { id: string; alias: string } }>('/api/memory/aliases', {
        method: 'POST',
        body: JSON.stringify({ entityType, entityId, alias: val }),
      });
      setAliasInputs((prev) => ({ ...prev, [entityId]: '' }));
      setNotice({
        message: t.memory.aliasAdded(val),
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch(`/api/memory/aliases/${res.alias.id}`, { method: 'DELETE' });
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

  const confirmRemoveAlias = async () => {
    if (!pendingDelete) return;
    const { aliasId, alias, entityType, entityId } = pendingDelete;
    setError(null);
    try {
      await apiFetch(`/api/memory/aliases/${aliasId}`, { method: 'DELETE' });
      setPendingDelete(null);
      setNotice({
        message: t.memory.aliasRemoved(alias),
        onUndo: async () => {
          setUndoBusy(true);
          try {
            await apiFetch('/api/memory/aliases', {
              method: 'POST',
              body: JSON.stringify({ entityType, entityId, alias }),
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

  const q = search.trim().toLowerCase();
  const matches = (p: {
    full_name: string;
    preferred_name: string;
    permanent_code: string;
    aliases: Array<{ alias: string }>;
  }) => {
    if (!q) return true;
    return (
      p.full_name.toLowerCase().includes(q) ||
      p.preferred_name.toLowerCase().includes(q) ||
      p.permanent_code.toLowerCase().includes(q) ||
      p.aliases.some((a) => a.alias.toLowerCase().includes(q))
    );
  };

  const filteredCustomers = customers.filter(matches);
  const filteredEmployees = employees.filter(matches);

  const renderGroup = (
    title: string,
    entityType: 'customer' | 'employee',
    list: Array<{
      id: string;
      permanent_code: string;
      full_name: string;
      preferred_name: string;
      is_active: boolean;
      aliases: Array<{ id: string; alias: string; is_approved: boolean }>;
    }>
  ) => (
    <div className="space-y-2.5">
      <h3 className="font-display text-sm font-semibold text-[#D4AF37]">
        {title} ({list.length})
      </h3>
      <div className="divide-y divide-[#162038] rounded-2xl border border-[#1B253E] bg-[#0D1322] overflow-hidden">
        {list.length === 0 ? (
          <div className="p-5 text-xs text-[#8D99B5]">{t.memory.emptySection}</div>
        ) : (
          list.map((p) => (
            <div key={p.id} className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {p.full_name}
                    {!p.is_active && (
                      <span className="ml-2 text-xs text-rose-400">· {t.memory.inactiveTag}</span>
                    )}
                  </div>
                  <div className="text-xs text-[#8D99B5] font-mono tabular-nums mt-0.5">
                    {p.permanent_code} · {t.memory.preferredPrefix}: {p.preferred_name}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {p.aliases.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        aliasId: a.id,
                        alias: a.alias,
                        entityType,
                        entityId: p.id,
                        personName: p.full_name,
                      })
                    }
                    title={t.memory.removeAliasTitle}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[#23304F] bg-[#080C17] px-2.5 text-xs text-[#D6DFEF] hover:border-rose-400/50 transition cursor-pointer"
                  >
                    <span>{a.alias}</span>
                    <Trash2 className="h-3 w-3 text-[#7E8AA8]" />
                  </button>
                ))}
              </div>

              <div className="flex gap-2 max-w-md">
                <input
                  value={aliasInputs[p.id] || ''}
                  onChange={(e) => setAliasInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddAlias(entityType, p.id);
                    }
                  }}
                  placeholder={t.memory.addAliasPlaceholder}
                  className="w-full min-h-[42px] rounded-xl border border-[#23304F] bg-[#080C17] px-3 text-xs text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleAddAlias(entityType, p.id)}
                  className="min-h-[42px] inline-flex items-center gap-1 rounded-xl bg-[#1A2542] px-3.5 text-xs font-semibold text-[#E8CC75] border border-[#D4AF37]/30 hover:border-[#D4AF37] shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.memory.addBtn}</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2">
          <Brain className="h-5 w-5 text-[#D4AF37]" />
          <h3 className="font-display text-base font-semibold text-white">{t.memory.title}</h3>
        </div>
        <p className="text-xs text-[#98A4BE] mt-0.5">
          {t.memory.subtitlePrefix} <strong className="text-white">{businessName}</strong> · {t.memory.subtitleSuffix}
        </p>
      </div>

      <ActionBanner notice={notice} onDismiss={() => setNotice(null)} undoBusy={undoBusy} />

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6E7C99]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.memory.searchPlaceholder}
          className="w-full min-h-[44px] rounded-xl border border-[#1B253E] bg-[#0D1322] pl-10 pr-4 text-sm text-white placeholder-[#5F6D8B] focus:border-[#D4AF37] focus:outline-none"
        />
      </div>

      {renderGroup(t.memory.customersHeading, 'customer', filteredCustomers)}
      {renderGroup(t.memory.employeesHeading, 'employee', filteredEmployees)}

      <ConfirmModal
        open={!!pendingDelete}
        title={t.memory.confirmRemoveAliasTitle}
        body={pendingDelete ? t.memory.confirmRemoveAliasBody(pendingDelete.alias, pendingDelete.personName) : ''}
        onConfirm={confirmRemoveAlias}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
