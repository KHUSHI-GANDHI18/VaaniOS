import React from 'react';
import { Languages } from 'lucide-react';
import { useI18n } from '../context/LanguageContext';

export const LanguageToggle: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, setLang, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t.language.label}
      className="inline-flex items-center rounded-xl border border-[#1E2A45] bg-[#0D1322] p-0.5 shrink-0"
    >
      {!compact && <Languages className="ml-2 mr-1.5 h-3.5 w-3.5 text-[#D4AF37] shrink-0" />}
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
          lang === 'en' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setLang('hi')}
        className={`min-h-[36px] rounded-lg px-2.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
          lang === 'hi' ? 'bg-[#D4AF37] text-[#070B14]' : 'text-[#98A4BE] hover:text-white'
        }`}
      >
        हिंदी
      </button>
    </div>
  );
};
