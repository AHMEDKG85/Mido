import React, { useMemo, useState } from 'react';
import { History, PackagePlus, Plus, Trash2, X } from 'lucide-react';
import { getInvDict, getMovementTypeLabel, getSourceLabel } from '../i18n';
import { getBranchDisplayName, resolveVariantBranchQty } from '../lib/branches';
import {
  DEFAULT_MAIN_BRANCH_ID,
  InvBranch,
  InvBranchStock,
  InvLanguage,
  InvMovement,
  InvMovementType,
  InvPurchase,
  InvVariant,
} from '../types';

interface MovementsViewProps {
  lang: InvLanguage;
  movements: InvMovement[];
  purchases: InvPurchase[];
  variants: InvVariant[];
  branches?: InvBranch[];
  branchStock?: InvBranchStock[];
  effectiveBranchId?: string;
  onRecordPurchase: (params: {
    date: string;
    supplier: string;
    note: string;
    branchId?: string;
    branchName?: string;
    lines: Array<{ variantId: string; qty: number }>;
  }) => Promise<unknown>;
  onToast: (msg: string) => void;
}

export const MovementsView: React.FC<MovementsViewProps> = ({
  lang,
  movements,
  purchases,
  variants,
  branches = [],
  branchStock = [],
  effectiveBranchId = DEFAULT_MAIN_BRANCH_ID,
  onRecordPurchase,
  onToast,
}) => {
  const dict = getInvDict(lang);
  const activeVariants = variants.filter((v) => v.status === 'active');
  const activeBranches = branches
    .filter((b) => b.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  const [supplier, setSupplier] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [purchaseBranchId, setPurchaseBranchId] = useState(effectiveBranchId);
  const [lines, setLines] = useState<Array<{ variantId: string; qty: string }>>([]);
  const [saving, setSaving] = useState(false);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false;
      if (sourceFilter !== 'all' && m.source !== sourceFilter) return false;
      if (
        branchFilter !== 'all' &&
        (m.branchId || DEFAULT_MAIN_BRANCH_ID) !== branchFilter &&
        m.transferPeerBranchId !== branchFilter
      ) {
        return false;
      }
      return true;
    });
  }, [movements, typeFilter, sourceFilter, branchFilter]);

  const openPurchaseModal = () => {
    setSupplier('');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setPurchaseBranchId(effectiveBranchId || activeBranches[0]?.id || DEFAULT_MAIN_BRANCH_ID);
    setLines(activeVariants[0] ? [{ variantId: activeVariants[0].id, qty: '1' }] : []);
    setPurchaseOpen(true);
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const targetB = activeBranches.find((b) => b.id === purchaseBranchId);
      await onRecordPurchase({
        date,
        supplier: supplier.trim(),
        note: note.trim(),
        branchId: targetB?.id || purchaseBranchId || DEFAULT_MAIN_BRANCH_ID,
        branchName: targetB ? getBranchDisplayName(targetB, lang) : undefined,
        lines: lines.map((l) => ({
          variantId: l.variantId,
          qty: Math.max(0, Math.trunc(Number(l.qty) || 0)),
        })),
      });
      setPurchaseOpen(false);
      onToast(
        lang === 'en'
          ? 'Purchase quantities recorded and added to stock'
          : 'تم تسجيل توريد الكميات وإضافتها للمخزون'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    } finally {
      setSaving(false);
    }
  };

  const movementTypes: InvMovementType[] = [
    'opening',
    'purchase_in',
    'add',
    'deduct',
    'adjust',
    'damaged',
    'missing',
    'transfer_out',
    'transfer_in',
    'sale_out',
    'sale_restore',
    'count_adjust',
    'restore_backup',
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter movement type"
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] text-xs font-semibold"
          >
            <option value="all">{lang === 'en' ? 'All Movement Types' : 'جميع أنواع الحركات'}</option>
            {movementTypes.map((t) => (
              <option key={t} value={t}>
                {getMovementTypeLabel(t, lang)}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter movement source"
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] text-xs font-semibold"
          >
            <option value="all">{lang === 'en' ? 'All Sources' : 'كل المصادر'}</option>
            <option value="inventory_website">{getSourceLabel('inventory_website', lang)}</option>
            <option value="mido_app">{getSourceLabel('mido_app', lang)}</option>
          </select>

          {activeBranches.length > 0 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="Filter movement branch"
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#15232f] text-xs font-semibold"
            >
              <option value="all">{lang === 'en' ? 'All Branches' : 'كل الفروع'}</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.code}] {getBranchDisplayName(b, lang)}
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          disabled={activeVariants.length === 0}
          onClick={openPurchaseModal}
          className="min-h-[40px] px-4 rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
        >
          <PackagePlus className="w-4 h-4" />
          <span>{dict.actions.recordPurchase}</span>
        </button>
      </div>

      {/* Movements Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15232f] overflow-x-auto">
        {filteredMovements.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="w-10 h-10 text-[#c9a24b] mx-auto opacity-75" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              {dict.empty.noMovements}
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#e3f2fb]/75 dark:bg-[#1b3042] text-[#8f6c1e] dark:text-[#e8cf8b] font-bold">
                <th className="px-3 py-2.5 text-start">{dict.fields.date}</th>
                <th className="px-3 py-2.5 text-start">{lang === 'en' ? 'Type' : 'النوع'}</th>
                <th className="px-3 py-2.5 text-start">{lang === 'en' ? 'Product · Color' : 'المنتج · اللون'}</th>
                <th className="px-3 py-2.5 text-start">{dict.fields.barcode}</th>
                <th className="px-3 py-2.5 text-center">{lang === 'en' ? 'Before' : 'قبل'}</th>
                <th className="px-3 py-2.5 text-center">{lang === 'en' ? 'Change' : 'التغيير'}</th>
                <th className="px-3 py-2.5 text-center">{lang === 'en' ? 'After' : 'بعد'}</th>
                <th className="px-3 py-2.5 text-start">{lang === 'en' ? 'Branch' : 'الفرع'}</th>
                <th className="px-3 py-2.5 text-start">{lang === 'en' ? 'Source' : 'المصدر'}</th>
                <th className="px-3 py-2.5 text-start">{dict.fields.reason}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredMovements.map((m) => (
                <tr key={m.id} className="hover:bg-[#f3f9fd]/50 dark:hover:bg-[#1b3042]/40">
                  <td className="px-3 py-2.5 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(m.createdAtMs).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-3 py-2.5 font-bold whitespace-nowrap">
                    {getMovementTypeLabel(m.type, lang)}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">
                    {m.modelName} · {m.colorName}
                  </td>
                  <td dir="ltr" className="px-3 py-2.5 font-mono-num text-slate-600 dark:text-slate-300">
                    {m.barcode}
                  </td>
                  <td className="px-3 py-2.5 text-center tabular-nums">{m.qtyBefore}</td>
                  <td
                    className={`px-3 py-2.5 text-center tabular-nums font-extrabold ${
                      m.delta >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {m.delta >= 0 ? `+${m.delta}` : m.delta}
                  </td>
                  <td className="px-3 py-2.5 text-center tabular-nums font-bold">{m.qtyAfter}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {m.branchName || 'MAIN'}
                    {m.transferPeerBranchName ? ` ↔ ${m.transferPeerBranchName}` : ''}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {getSourceLabel(m.source, lang)}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300 max-w-[240px]">
                    <div className="truncate">{m.reason}</div>
                    {m.refType === 'sale' && (
                      <div className="text-[10px] font-mono-num text-[#8f6c1e] dark:text-[#e8cf8b]">
                        INV #{m.refId}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Recent Purchases History (Quantity-Only) */}
      {purchases.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#15232f] p-4 space-y-2.5">
          <h3 className="text-xs font-extrabold text-[#8f6c1e] dark:text-[#e8cf8b]">
            {lang === 'en' ? 'Recent Quantity Restocks (No Purchase Prices)' : 'سجل توريدات الكميات الأخيرة'}
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {purchases.slice(0, 8).map((p) => (
              <div key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold">{p.supplier}</span>
                  {p.branchName && (
                    <>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-semibold text-[#8f6c1e] dark:text-[#e8cf8b]">{p.branchName}</span>
                    </>
                  )}
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="tabular-nums text-slate-500">{p.date}</span>
                  {p.note && <span className="text-slate-500 mx-1.5">· {p.note}</span>}
                </div>
                <span className="font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  +{p.lines.reduce((s, l) => s + l.qty, 0)} {lang === 'en' ? 'units' : 'قطعة'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quantity-Only Purchase Restock Modal */}
      {purchaseOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
          onClick={() => setPurchaseOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#15232f] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-extrabold">{dict.actions.recordPurchase}</h3>
              <button
                type="button"
                onClick={() => setPurchaseOpen(false)}
                className="w-8 h-8 rounded-lg bg-white/20 grid place-items-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSavePurchase(e)} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold block mb-1">{dict.fields.supplier} *</label>
                  <input
                    required
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder={lang === 'en' ? 'Supplier name' : 'اسم المورد أو الشركة'}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold block mb-1">{dict.fields.date}</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm tabular-nums"
                  />
                </div>
              </div>

              {activeBranches.length > 0 && (
                <div>
                  <label className="text-xs font-semibold block mb-1">
                    {lang === 'en' ? 'Target Branch' : 'الفرع المستلم للتوريد'}
                  </label>
                  <select
                    value={purchaseBranchId}
                    onChange={(e) => setPurchaseBranchId(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs"
                  >
                    {activeBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        [{b.code}] {getBranchDisplayName(b, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">
                    {lang === 'en' ? 'Items & Quantities' : 'الأصناف والكميات الواردة'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        { variantId: activeVariants[0]?.id || '', qty: '1' },
                      ])
                    }
                    className="text-xs font-bold text-[#8f6c1e] dark:text-[#e8cf8b] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'en' ? 'Add Line' : 'إضافة صنف'}</span>
                  </button>
                </div>

                {lines.map((line, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={line.variantId}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, variantId: e.target.value } : l))
                        )
                      }
                      className="flex-1 min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs"
                    >
                      {activeVariants.map((v) => {
                        const bQty =
                          activeBranches.length > 0
                            ? resolveVariantBranchQty({
                                variant: v,
                                branchId: purchaseBranchId,
                                branchStock,
                              })
                            : v.qty;
                        return (
                          <option key={v.id} value={v.id}>
                            {v.modelName} · {v.colorName} ({bQty})
                          </option>
                        );
                      })}
                    </select>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={line.qty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l))
                        )
                      }
                      className="w-20 min-h-[38px] px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-xs text-center tabular-nums"
                    />
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 grid place-items-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1">{dict.fields.notes}</label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1722] text-sm"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[42px] rounded-xl bg-gradient-to-br from-[#d9b65c] to-[#a8832f] text-white text-sm font-bold cursor-pointer"
                >
                  {saving ? '...' : dict.actions.save}
                </button>
                <button
                  type="button"
                  onClick={() => setPurchaseOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                >
                  {dict.actions.cancel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
