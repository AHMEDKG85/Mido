import {
  CustomerRecord,
  EyeTuple,
  InvoiceGlassesItem,
  LensInventorySnapshot,
  LensSheet,
} from '../types/optics';
import { checkEyeLensAvailability } from './optics';

export const MIDO_LENS_GITHUB_URL = 'https://github.com/AHMEDKG85/lens-inventory.git';

export type LensEyeUsageRole = 'distance' | 'reading';

export interface LensEyeRequirement {
  key: string;
  glassesIndex: number;
  eye: 'R' | 'L';
  usageRole: LensEyeUsageRole;
  tuple: EyeTuple;
  sph: string;
  cyl: string;
  axis: string;
  preferredLensName: string;
}

export interface LensCellAllocation {
  sheetId: string;
  sheetName: string;
  cellKey: string;
  qty: number;
}

export interface LensCellDelta {
  sheetId: string;
  sheetName: string;
  cellKey: string;
  delta: number;
}

export type LensMissingOrderStatus = 'pending' | 'ordered' | 'fulfilled' | 'cancelled';

export interface LensMissingOrder {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  glassesIndex: number;
  eye: 'R' | 'L';
  usageRole: LensEyeUsageRole;
  lensType: string;
  sph: string;
  cyl: string;
  axis: string;
  qty: number;
  status: LensMissingOrderStatus;
  sourceNote: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LensOrderLedgerEntry {
  customerId: string;
  allocations: LensCellAllocation[];
  updatedAtMs: number;
}

export interface LensOrdersState {
  ledgerByCustomerId: Record<string, LensOrderLedgerEntry>;
  missingOrders: LensMissingOrder[];
}

export interface LensDeductionPlan {
  skippedReason?: 'no-inventory' | 'no-requirements';
  requirements: LensEyeRequirement[];
  allocations: LensCellAllocation[];
  netDeltas: LensCellDelta[];
  missingOrders: LensMissingOrder[];
  deductedCount: number;
  restoredCount: number;
}

function hasAnyTuplePower(tuple?: EyeTuple | null): boolean {
  if (!tuple) return false;
  const s = String(tuple[0] ?? '').trim();
  const c = String(tuple[1] ?? '').trim();
  return (s !== '' && s !== '-') || (c !== '' && c !== '-');
}

function sanitizePowerDisplay(raw: string | undefined): string {
  const clean = String(raw ?? '').trim();
  return clean || '-';
}

export function extractCustomerLensRequirements(
  customer: CustomerRecord
): LensEyeRequirement[] {
  const items: InvoiceGlassesItem[] =
    Array.isArray(customer.glassesItems) && customer.glassesItems.length > 0
      ? customer.glassesItems
      : [
          {
            id: 'legacy-0',
            usageType: customer.usageType || '',
            frame: customer.frame || '',
            lens: customer.lens || '',
            framePrice: Number(customer.framePrice) || 0,
            lensPrice: Number(customer.lensPrice) || 0,
            r: customer.r,
            l: customer.l,
            readingR: customer.readingR,
            readingL: customer.readingL,
            add: customer.add,
            ipd: customer.ipd,
          },
        ];

  const reqs: LensEyeRequirement[] = [];
  items.forEach((item, glassesIndex) => {
    const preferredLensName = String(item.lens || customer.lens || '').trim();
    const isReadingOnly = item.usageType === 'reading';
    const primaryRole: LensEyeUsageRole = isReadingOnly ? 'reading' : 'distance';

    if (hasAnyTuplePower(item.r)) {
      reqs.push({
        key: `${glassesIndex}:${primaryRole}:R`,
        glassesIndex,
        eye: 'R',
        usageRole: primaryRole,
        tuple: item.r,
        sph: sanitizePowerDisplay(item.r[0]),
        cyl: sanitizePowerDisplay(item.r[1]),
        axis: sanitizePowerDisplay(item.r[2]),
        preferredLensName,
      });
    }

    if (hasAnyTuplePower(item.l)) {
      reqs.push({
        key: `${glassesIndex}:${primaryRole}:L`,
        glassesIndex,
        eye: 'L',
        usageRole: primaryRole,
        tuple: item.l,
        sph: sanitizePowerDisplay(item.l[0]),
        cyl: sanitizePowerDisplay(item.l[1]),
        axis: sanitizePowerDisplay(item.l[2]),
        preferredLensName,
      });
    }

    const hasSeparateReading =
      item.usageType === 'distance_reading' ||
      hasAnyTuplePower(item.readingR) ||
      hasAnyTuplePower(item.readingL);

    if (hasSeparateReading && item.readingR && hasAnyTuplePower(item.readingR)) {
      reqs.push({
        key: `${glassesIndex}:reading:R`,
        glassesIndex,
        eye: 'R',
        usageRole: 'reading',
        tuple: item.readingR,
        sph: sanitizePowerDisplay(item.readingR[0]),
        cyl: sanitizePowerDisplay(item.readingR[1]),
        axis: sanitizePowerDisplay(item.readingR[2]),
        preferredLensName,
      });
    }

    if (hasSeparateReading && item.readingL && hasAnyTuplePower(item.readingL)) {
      reqs.push({
        key: `${glassesIndex}:reading:L`,
        glassesIndex,
        eye: 'L',
        usageRole: 'reading',
        tuple: item.readingL,
        sph: sanitizePowerDisplay(item.readingL[0]),
        cyl: sanitizePowerDisplay(item.readingL[1]),
        axis: sanitizePowerDisplay(item.readingL[2]),
        preferredLensName,
      });
    }
  });

  return reqs;
}

export function cloneLensInventorySnapshot(
  snapshot: LensInventorySnapshot
): LensInventorySnapshot {
  const sheets: Record<string, LensSheet> = {};
  for (const [id, sheet] of Object.entries(snapshot.sheets)) {
    sheets[id] = {
      ...sheet,
      rows: [...sheet.rows],
      cols: [...sheet.cols],
      q: { ...sheet.q },
    };
  }
  return {
    ...snapshot,
    sheets,
    sheetOrder: [...snapshot.sheetOrder],
    lowThresholds: { ...snapshot.lowThresholds },
  };
}

function makeMissingOrderId(customerId: string, reqKey: string): string {
  return `lmo_${customerId}_${reqKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function evaluateAndPlanCustomerLensDeduction(params: {
  customer: CustomerRecord;
  inventory: LensInventorySnapshot | null;
  previousLedgerEntry?: LensOrderLedgerEntry | null;
  nowMs?: number;
}): LensDeductionPlan {
  const { customer, inventory, previousLedgerEntry = null, nowMs = Date.now() } = params;
  const requirements = extractCustomerLensRequirements(customer);

  if (!inventory) {
    return {
      skippedReason: 'no-inventory',
      requirements,
      allocations: previousLedgerEntry?.allocations || [],
      netDeltas: [],
      missingOrders: [],
      deductedCount: 0,
      restoredCount: 0,
    };
  }

  const workingInventory = cloneLensInventorySnapshot(inventory);
  const previousByCell = new Map<
    string,
    { sheetId: string; sheetName: string; cellKey: string; qty: number }
  >();

  if (previousLedgerEntry?.allocations) {
    for (const prev of previousLedgerEntry.allocations) {
      const sheet = workingInventory.sheets[prev.sheetId];
      const safeQty = Math.max(0, Math.floor(Number(prev.qty) || 0));
      if (sheet && safeQty > 0) {
        sheet.q[prev.cellKey] = Math.max(0, Math.floor(Number(sheet.q[prev.cellKey]) || 0)) + safeQty;
      }
      if (safeQty > 0) {
        const key = `${prev.sheetId}::${prev.cellKey}`;
        const existing = previousByCell.get(key);
        if (existing) {
          existing.qty += safeQty;
        } else {
          previousByCell.set(key, {
            sheetId: prev.sheetId,
            sheetName: prev.sheetName,
            cellKey: prev.cellKey,
            qty: safeQty,
          });
        }
      }
    }
  }

  const newByCell = new Map<
    string,
    { sheetId: string; sheetName: string; cellKey: string; qty: number }
  >();
  const missingOrders: LensMissingOrder[] = [];

  for (const req of requirements) {
    const availability = checkEyeLensAvailability(
      req.eye,
      req.tuple,
      workingInventory,
      req.preferredLensName
    );

    if (
      (availability.status === 'in-stock' || availability.status === 'low-stock') &&
      availability.sheetId
    ) {
      const targetSheet = workingInventory.sheets[availability.sheetId];
      const cellKey = `${availability.sph}|${availability.cyl}`;
      const availQty = Math.floor(Number(targetSheet?.q[cellKey]) || 0);
      if (targetSheet && availQty >= 1) {
        targetSheet.q[cellKey] = availQty - 1;
        const mapKey = `${availability.sheetId}::${cellKey}`;
        const existing = newByCell.get(mapKey);
        if (existing) {
          existing.qty += 1;
        } else {
          newByCell.set(mapKey, {
            sheetId: availability.sheetId,
            sheetName: availability.sheetName || targetSheet.name,
            cellKey,
            qty: 1,
          });
        }
        continue;
      }
    }

    if (availability.status === 'order-needed') {
      missingOrders.push({
        id: makeMissingOrderId(customer.id, req.key),
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: customer.phone || '',
        glassesIndex: req.glassesIndex,
        eye: req.eye,
        usageRole: req.usageRole,
        lensType: req.preferredLensName || 'عدسة طبية',
        sph: req.sph,
        cyl: req.cyl,
        axis: req.axis,
        qty: 1,
        status: 'pending',
        sourceNote: 'طلب الكمية الناقصة فقط',
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      });
    }
  }

  const allocations = Array.from(newByCell.values());
  const allKeys = new Set([...previousByCell.keys(), ...newByCell.keys()]);
  const netDeltas: LensCellDelta[] = [];

  for (const key of allKeys) {
    const prev = previousByCell.get(key);
    const next = newByCell.get(key);
    const delta = (prev?.qty || 0) - (next?.qty || 0);
    if (delta !== 0) {
      netDeltas.push({
        sheetId: next?.sheetId || prev!.sheetId,
        sheetName: next?.sheetName || prev!.sheetName,
        cellKey: next?.cellKey || prev!.cellKey,
        delta,
      });
    }
  }

  const deductedCount = allocations.reduce((sum, item) => sum + item.qty, 0);
  const restoredCount = netDeltas
    .filter((d) => d.delta > 0)
    .reduce((sum, d) => sum + d.delta, 0);

  return {
    skippedReason: requirements.length === 0 ? 'no-requirements' : undefined,
    requirements,
    allocations,
    netDeltas,
    missingOrders,
    deductedCount,
    restoredCount,
  };
}

export function applyLensCellDeltasToSnapshot(
  snapshot: LensInventorySnapshot,
  deltas: LensCellDelta[],
  nowMs = Date.now()
): LensInventorySnapshot {
  if (deltas.length === 0) return snapshot;
  const cloned = cloneLensInventorySnapshot(snapshot);
  for (const item of deltas) {
    const sheet = cloned.sheets[item.sheetId];
    if (!sheet) continue;
    const current = Math.floor(Number(sheet.q[item.cellKey]) || 0);
    const nextQty = Math.max(0, current + Math.trunc(item.delta));
    if (nextQty > 0) {
      sheet.q[item.cellKey] = nextQty;
    } else {
      delete sheet.q[item.cellKey];
    }
  }
  cloned.updatedAt = nowMs;
  return cloned;
}

export function buildRestoreLensDeltas(
  ledgerEntry?: LensOrderLedgerEntry | null
): LensCellDelta[] {
  if (!ledgerEntry || !Array.isArray(ledgerEntry.allocations)) return [];
  return ledgerEntry.allocations
    .filter((item) => item.qty > 0)
    .map((item) => ({
      sheetId: item.sheetId,
      sheetName: item.sheetName,
      cellKey: item.cellKey,
      delta: Math.abs(Math.trunc(item.qty)),
    }));
}

export function mergeMissingLensOrdersForCustomer(
  existingOrders: LensMissingOrder[],
  customerId: string,
  nextOrders: LensMissingOrder[],
  nowMs = Date.now()
): LensMissingOrder[] {
  const others = existingOrders.filter((o) => o.customerId !== customerId);
  const previousForCustomer = new Map(
    existingOrders
      .filter((o) => o.customerId === customerId)
      .map((o) => [o.id, o])
  );

  const mergedForCustomer = nextOrders.map((item) => {
    const prev = previousForCustomer.get(item.id);
    if (
      prev &&
      (prev.status === 'ordered' || prev.status === 'fulfilled') &&
      prev.sph === item.sph &&
      prev.cyl === item.cyl &&
      prev.lensType === item.lensType
    ) {
      return {
        ...item,
        status: prev.status,
        createdAtMs: prev.createdAtMs,
        updatedAtMs: nowMs,
      };
    }
    return item;
  });

  return [...mergedForCustomer, ...others].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function formatMissingLensOrderSummary(order: LensMissingOrder): string {
  const eyeLabel = order.eye === 'R' ? 'يمين (R)' : 'شمال (L)';
  const roleLabel = order.usageRole === 'reading' ? 'قراءة' : 'مسافات';
  return [
    `طلب عدسة ناقصة فقط (كمية: ${order.qty})`,
    `العميل: ${order.customerName}`,
    `العين: ${eyeLabel} — ${roleLabel}`,
    `نوع العدسة: ${order.lensType || 'عدسة طبية'}`,
    `المقاس: SPH ${order.sph} | CYL ${order.cyl} | AXIS ${order.axis}`,
  ].join('\n');
}
