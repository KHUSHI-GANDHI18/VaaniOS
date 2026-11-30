import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  body,
  confirmLabel,
  destructive = true,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#1E2A45] bg-[#0D1322] p-5 sm:p-6 text-[#F4F6FA] shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className={`h-5 w-5 shrink-0 ${destructive ? 'text-amber-400' : 'text-[#D4AF37]'}`} />
            <h3 className="font-display text-base font-semibold text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#98A4BE] hover:bg-[#162038] hover:text-white cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-[#C4CDE0]">{body}</p>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[44px] rounded-xl border border-[#23304F] bg-[#131B2E] px-4 text-xs font-medium text-[#D6DFEF] hover:text-white transition cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[44px] rounded-xl px-5 text-xs font-semibold transition cursor-pointer ${
              destructive
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : 'bg-[#D4AF37] text-[#070B14] hover:bg-[#E8CC75]'
            }`}
          >
            {confirmLabel || t.common.confirm}
          </button>
        </div>
      </div>
    </div>
  );
};
