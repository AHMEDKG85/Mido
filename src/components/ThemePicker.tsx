import React, { useState } from 'react';
import { Palette, Check } from 'lucide-react';
import { applyTheme, getSavedThemeId, THEMES } from '../themes';

export const ThemePicker: React.FC = () => {
  const [activeId, setActiveId] = useState<string>(() => getSavedThemeId());

  const handleSelect = (id: string) => {
    applyTheme(id);
    setActiveId(id);
  };

  return (
    <section
      aria-label="اختيار لون المظهر"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15232f] p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="w-5 h-5 text-[#c9a24b]" />
          <div>
            <h2 className="text-base font-extrabold">لون الواجهة والزجاج</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              اختر اللون الأساسي لتطبيق Mido Optics على هذا الجهاز
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2.5">
        {THEMES.map((theme) => {
          const selected = theme.id === activeId;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => handleSelect(theme.id)}
              aria-pressed={selected}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all ${
                selected
                  ? 'border-[#c9a24b] bg-[#c9a24b]/10 text-slate-900 dark:text-white shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] text-slate-700 dark:text-slate-200 hover:border-[#c9a24b]/60'
              }`}
            >
              <span
                className="w-4 h-4 rounded-full border border-white/70 shadow-sm grid place-items-center shrink-0"
                style={{ backgroundColor: theme.accent }}
              >
                {selected && <Check className="w-2.5 h-2.5 text-white" />}
              </span>
              <span>{theme.name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
