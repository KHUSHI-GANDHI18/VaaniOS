import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { t } = useI18n();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#070B14] transition hover:bg-[#E8CC75] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{compact ? t.pwa.installShort : t.pwa.installApp}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/35 bg-[#131B2E] px-3 py-2 text-xs font-medium text-[#E8CC75] transition hover:border-[#D4AF37] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="h-4 w-4 shrink-0" />
        <span>{compact ? t.pwa.installShort : t.pwa.installApp}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#1E2A45] bg-[#0D1322] p-6 text-[#F4F6FA] shadow-2xl">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-lg font-semibold">{t.pwa.installGuideTitle}</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#98A4BE] hover:bg-[#162038] hover:text-white cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="mt-4 space-y-2.5 text-sm text-[#C4CDE0]">
                <p>{t.pwa.iosStep1}</p>
                <p>{t.pwa.iosStep2}</p>
                <p>{t.pwa.iosStep3}</p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5 text-sm text-[#C4CDE0]">
                <p>{t.pwa.androidStep1}</p>
                <p>{t.pwa.androidStep2}</p>
                <p>{t.pwa.androidStep3}</p>
                <p className="pt-1 text-xs text-[#98A4BE]">{t.pwa.androidTip}</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#D4AF37] text-sm font-semibold text-[#070B14] hover:bg-[#E8CC75] transition cursor-pointer"
            >
              {t.pwa.gotIt}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
