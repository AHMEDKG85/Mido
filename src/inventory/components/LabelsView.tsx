import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import {
  downloadBarcodeLabelsPdf,
  openBarcodeLabelsPrintWindow,
  variantsToPrintableLabels,
} from '../lib/labelPdf';
import { InvLabelPreset, InvLanguage, InvSettings, InvVariant } from '../types';
import { BarcodePreviewCanvas } from './BarcodePreviewCanvas';

interface LabelsViewProps {
  lang: InvLanguage;
  variants: InvVariant[];
  settings: InvSettings;
  onUpdateSettings: (patch: Partial<InvSettings>) => Promise<void>;
  onToast: (msg: string) => void;
}

export const LabelsView: React.FC<LabelsViewProps> = ({
  lang,
  variants,
  settings,
  onUpdateSettings,
  onToast,
}) => {
  const activeVariants = variants.filter((v) => v.status === 'active');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiesById, setCopiesById] = useState<Record<string, number>>({});
  const [showPrice, setShowPrice] = useState(true);

  const toggleVariant = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllAvailable = () => {
    setSelectedIds(activeVariants.map((v) => v.id));
  };

  const selectByQty = () => {
    const map: Record<string, number> = {};
    const ids: string[] = [];
    for (const v of activeVariants) {
      if (v.qty > 0) {
        ids.push(v.id);
        map[v.id] = Math.min(200, v.qty);
      }
    }
    setSelectedIds(ids);
    setCopiesById(map);
  };

  const selectedVariants = activeVariants.filter((v) => selectedIds.includes(v.id));

  const handleDownloadPdf = () => {
    if (selectedVariants.length === 0) {
      onToast(lang === 'en' ? 'Select at least one variant' : 'اختر صنفاً واحداً على الأقل');
      return;
    }
    const items = variantsToPrintableLabels(selectedVariants, copiesById);
    const res = downloadBarcodeLabelsPdf({
      items,
      preset: settings.labelPreset,
      labelWidthMm: settings.labelWidthMm,
      labelHeightMm: settings.labelHeightMm,
      showPrice,
    });
    onToast(
      lang === 'en'
        ? `Downloaded ${res.labelCount} label(s) across ${res.pageCount} page(s)`
        : `تم تحميل ${res.labelCount} ملصق في ${res.pageCount} صفحة PDF`
    );
  };

  const handlePrintWindow = () => {
    if (selectedVariants.length === 0) {
      onToast(lang === 'en' ? 'Select at least one variant' : 'اختر صنفاً واحداً على الأقل');
      return;
    }
    const items = variantsToPrintableLabels(selectedVariants, copiesById);
    openBarcodeLabelsPrintWindow({
      items,
      preset: settings.labelPreset,
      labelWidthMm: settings.labelWidthMm,
      labelHeightMm: settings.labelHeightMm,
      showPrice,
    });
  };

  return (
    <div className="space-y-4">
      {/* Label Printer Settings */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15232f] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            {lang === 'en' ? 'Barcode Label Size & PDF Printer' : 'مقاسات ملصقات الباركود والطباعة'}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectAllAvailable}
              className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:border-[#c9a24b]"
            >
              {lang === 'en' ? 'Select All (1 copy)' : 'تحديد الكل (نسخة واحدة)'}
            </button>
            <button
              type="button"
              onClick={selectByQty}
              className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:border-[#c9a24b]"
            >
              {lang === 'en' ? 'Match Stock Qty' : 'تحديد حسب الكمية المتوفرة'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              {lang === 'en' ? 'Clear' : 'مسح'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-xs font-semibold block mb-1">
              {lang === 'en' ? 'Label Preset' : 'قالب الطباعة'}
            </label>
            <select
              value={settings.labelPreset}
              onChange={(e) =>
                void onUpdateSettings({ labelPreset: e.target.value as InvLabelPreset })
              }
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs font-semibold"
            >
              <option value="thermal_50x30">Thermal 50 × 30 mm</option>
              <option value="thermal_40x20">Thermal 40 × 20 mm</option>
              <option value="a4_grid">A4 Sheet Grid</option>
              <option value="custom">{lang === 'en' ? 'Custom Size (mm)' : 'مقاس مخصص (مم)'}</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold block mb-1">
              {lang === 'en' ? 'Width (mm)' : 'العرض (مم)'}
            </label>
            <input
              type="number"
              min="20"
              max="200"
              value={settings.labelWidthMm}
              onChange={(e) =>
                void onUpdateSettings({ labelWidthMm: Math.max(20, Number(e.target.value) || 50) })
              }
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs tabular-nums"
            />
          </div>

          <div>
            <label className="text-xs font-semibold block mb-1">
              {lang === 'en' ? 'Height (mm)' : 'الارتفاع (مم)'}
            </label>
            <input
              type="number"
              min="12"
              max="150"
              value={settings.labelHeightMm}
              onChange={(e) =>
                void onUpdateSettings({ labelHeightMm: Math.max(12, Number(e.target.value) || 30) })
              }
              className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs tabular-nums"
            />
          </div>

          <label className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#f3f9fd] dark:bg-[#1b3042] flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={showPrice}
              onChange={(e) => setShowPrice(e.target.checked)}
            />
            <span>{lang === 'en' ? 'Print Selling Price' : 'طباعة سعر البيع على الملصق'}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="min-h-[42px] px-4 rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {lang === 'en'
                ? `Download PDF (${selectedVariants.length})`
                : `تحميل ملف PDF (${selectedVariants.length})`}
            </span>
          </button>
          <button
            type="button"
            onClick={handlePrintWindow}
            className="min-h-[42px] px-4 rounded-xl border border-[#c9a24b] bg-white dark:bg-[#15232f] text-[#8f6c1e] dark:text-[#e8cf8b] text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{lang === 'en' ? 'Open Print Preview' : 'فتح معاينة الطباعة'}</span>
          </button>
        </div>
      </div>

      {/* Variants Label Selection List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {activeVariants.map((v) => {
          const checked = selectedIds.includes(v.id);
          const copies = copiesById[v.id] ?? 1;
          return (
            <div
              key={v.id}
              className={`rounded-2xl border p-3.5 space-y-2.5 transition-colors ${
                checked
                  ? 'border-[#c9a24b] bg-[#fbf6ea] dark:bg-[#1a2936]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15232f]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-start gap-2 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleVariant(v.id)}
                    className="mt-1"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold truncate">
                      {v.modelName} · {v.colorName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      {v.sku} · {v.price} EGP · Qty {v.qty}
                    </p>
                  </div>
                </label>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'en' ? 'Copies' : 'النسخ'}
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="200"
                    value={copies}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(200, Math.trunc(Number(e.target.value) || 1)));
                      setCopiesById((prev) => ({ ...prev, [v.id]: val }));
                    }}
                    className="w-14 min-h-[30px] px-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs text-center tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <BarcodePreviewCanvas value={v.barcode} height={34} width={1.4} />
                <button
                  type="button"
                  onClick={() =>
                    downloadBarcodeLabelsPdf({
                      items: variantsToPrintableLabels([v], { [v.id]: copies }),
                      preset: settings.labelPreset,
                      labelWidthMm: settings.labelWidthMm,
                      labelHeightMm: settings.labelHeightMm,
                      showPrice,
                    })
                  }
                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-[11px] font-bold text-[#8f6c1e] dark:text-[#e8cf8b] inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
