import React from 'react';
import { CheckCircle2, RotateCcw, X } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';

export interface UndoableNotice {
  message: string;
  onUndo?: () => Promise<void> | void;
}

interface ActionBannerProps {
  notice: UndoableNotice | null;
  onDismiss: () => void;
  undoBusy?: boolean;
}

export const ActionBanner: React.FC<ActionBannerProps> = ({ notice, onDismiss, undoBusy = false }) => {
  const { t } = useI18n();
  if (!notice) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-4 py-2.5 text-xs text-emerald-100">
      <div className="flex items-center gap-2 min-w-0">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
        <span className="leading-snug">{notice.message}</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {notice.onUndo && (
          <button
            type="button"
            disabled={undoBusy}
            onClick={notice.onUndo}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/45 bg-[#131B2E] px-3 text-xs font-semibold text-[#E8CC75] hover:border-[#D4AF37] disabled:opacity-50 transition cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.common.undo}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-300 hover:bg-emerald-900/40 hover:text-white cursor-pointer"
          aria-label={t.common.close}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
