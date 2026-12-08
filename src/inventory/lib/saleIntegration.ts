import {
  DEFAULT_MAIN_BRANCH_ID,
  InvBranchStock,
  InvMovement,
  InvSaleLine,
  InvSaleLink,
  InvSaleOutboxJob,
  InvSource,
  InvVariant,
} from '../types';
import { makeBranchStockId } from './inventoryDb';

export const INV_SALE_OUTBOX_STORAGE_KEY = 'mido_inv_sale_outbox_v1';

export function buildSaleOutMovementId(customerId: string, lineId: string): string {
  return `sale_${customerId}_${lineId}_out`.slice(0, 96);
}

export function buildSaleRestoreMovementId(customerId: string, lineId: string): string {
  return `sale_${customerId}_${lineId}_in`.slice(0, 96);
}

export interface LocalSaleApplyResult {
  applied: boolean;
  alreadyDone?: boolean;
  shortfall?: boolean;
  shortfallMessage?: string;
  nextLink: InvSaleLink;
  nextVariants: InvVariant[];
  nextBranchStock?: InvBranchStock[];
  newMovements: InvMovement[];
}

function getBranchRowQtyForCompute(
  variant: InvVariant,
  branchId: string,
  branchStockMap: Map<string, InvBranchStock>,
  hasAnyBranchRow: boolean
): number {
  const stockId = makeBranchStockId(branchId, variant.id);
  const existing = branchStockMap.get(stockId);
  if (existing) return Math.max(0, Math.trunc(existing.qty));
  if (branchId === DEFAULT_MAIN_BRANCH_ID && !hasAnyBranchRow) {
    return Math.max(0, Math.trunc(variant.qty));
  }
  return 0;
}

/**
 * Pure, idempotent stock deduction for a completed sales invoice.
 * Ensures:
 * - Never deducts twice if state === 'deducted' or movement ID already exists.
 * - Never deducts if link is 'cancelled' or has no inventory-controlled lines.
 * - Never lets stock go negative; marks link as 'shortfall' if insufficient qty.
 * - When branchStock is provided, checks and deducts from the invoice's branchId and keeps consolidated variant.qty in sync.
 */
export function computeSaleDeduction(params: {
  link: InvSaleLink;
  variants: InvVariant[];
  branchStock?: InvBranchStock[];
  existingMovements: InvMovement[];
  source: InvSource;
  nowMs?: number;
}): LocalSaleApplyResult {
  const { link, variants, branchStock, existingMovements, source, nowMs = Date.now() } = params;

  if (link.state === 'deducted') {
    return {
      applied: false,
      alreadyDone: true,
      nextLink: link,
      nextVariants: variants,
      nextBranchStock: branchStock,
      newMovements: [],
    };
  }

  if (link.state === 'cancelled' || link.lines.length === 0) {
    return {
      applied: false,
      nextLink: link,
      nextVariants: variants,
      nextBranchStock: branchStock,
      newMovements: [],
    };
  }

  const branchId = link.branchId || DEFAULT_MAIN_BRANCH_ID;
  const useBranchLedger = Array.isArray(branchStock);
  const branchStockMap = new Map((branchStock || []).map((s) => [s.id, { ...s }]));
  const variantsWithBranchRows = new Set((branchStock || []).map((s) => s.variantId));

  const existingMovementIds = new Set(existingMovements.map((m) => m.id));
  const variantMap = new Map(variants.map((v) => [v.id, { ...v }]));
  const newMovements: InvMovement[] = [];

  for (const line of link.lines) {
    const movId = buildSaleOutMovementId(link.customerId, line.lineId);
    if (existingMovementIds.has(movId)) {
      continue;
    }
    const target = variantMap.get(line.variantId);
    if (!target) {
      return {
        applied: false,
        shortfall: true,
        shortfallMessage: `الصنف (${line.modelName} - ${line.colorName}) غير موجود في المخزون`,
        nextLink: {
          ...link,
          state: 'shortfall',
          shortfallNote: `Missing variant ${line.variantId}`,
        },
        nextVariants: variants,
        nextBranchStock: branchStock,
        newMovements: [],
      };
    }

    const qtyToDeduct = Math.max(1, Math.trunc(line.qty));
    const availableBranchQty = useBranchLedger
      ? getBranchRowQtyForCompute(target, branchId, branchStockMap, variantsWithBranchRows.has(target.id))
      : target.qty;

    if (availableBranchQty < qtyToDeduct) {
      const branchLabel = link.branchName ? ` في ${link.branchName}` : '';
      return {
        applied: false,
        shortfall: true,
        shortfallMessage: `الرصيد غير كافٍ للصنف ${target.modelName} (${target.colorName})${branchLabel}: المتوفر ${availableBranchQty} والمطلوب ${qtyToDeduct}`,
        nextLink: {
          ...link,
          state: 'shortfall',
          shortfallNote: `Insufficient stock (${branchId}) for ${target.modelName} (${target.colorName}): ${availableBranchQty} < ${qtyToDeduct}`,
        },
        nextVariants: variants,
        nextBranchStock: branchStock,
        newMovements: [],
      };
    }

    const qtyBefore = availableBranchQty;
    const qtyAfter = qtyBefore - qtyToDeduct;

    if (useBranchLedger) {
      const stockId = makeBranchStockId(branchId, target.id);
      const prevRow = branchStockMap.get(stockId);
      branchStockMap.set(stockId, {
        id: stockId,
        ownerId: link.ownerId,
        branchId,
        variantId: target.id,
        modelId: target.modelId,
        qty: qtyAfter,
        lowStockThreshold: prevRow?.lowStockThreshold ?? target.lowStockThreshold,
        lastMovementId: movId,
      });
      variantsWithBranchRows.add(target.id);
    }

    target.qty = Math.max(0, target.qty - qtyToDeduct);
    target.lastMovementId = movId;
    variantMap.set(target.id, target);

    newMovements.push({
      id: movId,
      ownerId: link.ownerId,
      type: 'sale_out',
      variantId: target.id,
      modelId: target.modelId,
      modelName: target.modelName,
      colorName: target.colorName,
      sku: target.sku,
      barcode: target.barcode,
      qtyBefore,
      qtyAfter,
      delta: -qtyToDeduct,
      reason: `صرف فاتورة بيع #${link.customerId}`,
      source,
      refType: 'sale',
      refId: link.customerId,
      branchId,
      ...(link.branchName ? { branchName: link.branchName } : {}),
      createdAtMs: nowMs,
    });
  }

  return {
    applied: true,
    nextLink: {
      ...link,
      branchId,
      state: 'deducted',
      deductedAtMs: nowMs,
      shortfallNote: undefined,
    },
    nextVariants: variants.map((v) => variantMap.get(v.id) ?? v),
    nextBranchStock: useBranchLedger ? Array.from(branchStockMap.values()) : undefined,
    newMovements,
  };
}

/**
 * Pure, idempotent stock restoration for a cancelled sales invoice.
 * Ensures:
 * - Never restores twice if state === 'cancelled' or movement ID already exists.
 * - If link was 'pending' or 'shortfall' (never deducted), transitions to 'cancelled' with 0 stock change.
 * - Restores to the invoice's branchId and keeps consolidated variant.qty in sync.
 */
export function computeSaleRestore(params: {
  link: InvSaleLink;
  variants: InvVariant[];
  branchStock?: InvBranchStock[];
  existingMovements: InvMovement[];
  source: InvSource;
  cancelReason?: string;
  nowMs?: number;
}): LocalSaleApplyResult {
  const {
    link,
    variants,
    branchStock,
    existingMovements,
    source,
    cancelReason = 'إلغاء فاتورة البيع',
    nowMs = Date.now(),
  } = params;

  if (link.state === 'cancelled') {
    return {
      applied: false,
      alreadyDone: true,
      nextLink: link,
      nextVariants: variants,
      nextBranchStock: branchStock,
      newMovements: [],
    };
  }

  if (link.state !== 'deducted') {
    return {
      applied: true,
      nextLink: {
        ...link,
        state: 'cancelled',
        restoredAtMs: nowMs,
        cancelReason,
      },
      nextVariants: variants,
      nextBranchStock: branchStock,
      newMovements: [],
    };
  }

  const branchId = link.branchId || DEFAULT_MAIN_BRANCH_ID;
  const useBranchLedger = Array.isArray(branchStock);
  const branchStockMap = new Map((branchStock || []).map((s) => [s.id, { ...s }]));
  const variantsWithBranchRows = new Set((branchStock || []).map((s) => s.variantId));

  const existingMovementIds = new Set(existingMovements.map((m) => m.id));
  const variantMap = new Map(variants.map((v) => [v.id, { ...v }]));
  const newMovements: InvMovement[] = [];

  for (const line of link.lines) {
    const outId = buildSaleOutMovementId(link.customerId, line.lineId);
    const restoreId = buildSaleRestoreMovementId(link.customerId, line.lineId);
    if (existingMovementIds.has(restoreId)) {
      continue;
    }
    // Only restore lines that actually have a deduction or were part of the deducted link
    const wasDeducted = existingMovements.length === 0 || existingMovementIds.has(outId);
    if (!wasDeducted) continue;

    const target = variantMap.get(line.variantId);
    if (!target) continue;

    const qtyToRestore = Math.max(1, Math.trunc(line.qty));
    const qtyBefore = useBranchLedger
      ? getBranchRowQtyForCompute(target, branchId, branchStockMap, variantsWithBranchRows.has(target.id))
      : target.qty;
    const qtyAfter = qtyBefore + qtyToRestore;

    if (useBranchLedger) {
      const stockId = makeBranchStockId(branchId, target.id);
      const prevRow = branchStockMap.get(stockId);
      branchStockMap.set(stockId, {
        id: stockId,
        ownerId: link.ownerId,
        branchId,
        variantId: target.id,
        modelId: target.modelId,
        qty: qtyAfter,
        lowStockThreshold: prevRow?.lowStockThreshold ?? target.lowStockThreshold,
        lastMovementId: restoreId,
      });
      variantsWithBranchRows.add(target.id);
    }

    target.qty = target.qty + qtyToRestore;
    target.lastMovementId = restoreId;
    variantMap.set(target.id, target);

    newMovements.push({
      id: restoreId,
      ownerId: link.ownerId,
      type: 'sale_restore',
      variantId: target.id,
      modelId: target.modelId,
      modelName: target.modelName,
      colorName: target.colorName,
      sku: target.sku,
      barcode: target.barcode,
      qtyBefore,
      qtyAfter,
      delta: qtyToRestore,
      reason: cancelReason || `استرجاع إلغاء فاتورة #${link.customerId}`,
      source,
      refType: 'sale',
      refId: link.customerId,
      branchId,
      ...(link.branchName ? { branchName: link.branchName } : {}),
      createdAtMs: nowMs,
    });
  }

  return {
    applied: true,
    nextLink: {
      ...link,
      branchId,
      state: 'cancelled',
      restoredAtMs: nowMs,
      cancelReason,
    },
    nextVariants: variants.map((v) => variantMap.get(v.id) ?? v),
    nextBranchStock: useBranchLedger ? Array.from(branchStockMap.values()) : undefined,
    newMovements,
  };
}

export function buildSaleLinesFromVariantSelection(
  selections: Array<{ variant: InvVariant; qty: number }>
): InvSaleLine[] {
  return selections
    .filter((s) => s.qty > 0)
    .map((s, idx) => ({
      lineId: `l${idx + 1}_${s.variant.id.slice(-8)}`,
      variantId: s.variant.id,
      modelId: s.variant.modelId,
      sku: s.variant.sku,
      modelName: s.variant.modelName,
      colorName: s.variant.colorName,
      barcode: s.variant.barcode,
      qty: Math.max(1, Math.trunc(s.qty)),
      unitPrice: Number(s.variant.price) || 0,
    }));
}

export function loadSaleOutbox(): InvSaleOutboxJob[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INV_SALE_OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSaleOutbox(jobs: InvSaleOutboxJob[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INV_SALE_OUTBOX_STORAGE_KEY, JSON.stringify(jobs));
  } catch {
    // ignore storage errors
  }
}
