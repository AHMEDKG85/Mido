import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  commitLensCellDeltasTx,
  LENS_INVENTORY_FIREBASE_CONFIG,
  lensAuth,
  signInToLensInventory,
  signOutLensInventory,
  subscribeToLensInventoryCloud,
} from '../lib/lensInventory';
import { CustomerRecord, LensInventorySnapshot } from '../types/optics';
import {
  AuthErrorSummary,
  formatFirebaseAuthError,
  normalizeLensInventorySnapshot,
  parseLensInventoryBackupJson,
  summarizeLensInventory,
} from '../utils/optics';
import {
  applyLensCellDeltasToSnapshot,
  buildRestoreLensDeltas,
  evaluateAndPlanCustomerLensDeduction,
  LensMissingOrder,
  LensMissingOrderStatus,
  LensOrderLedgerEntry,
  LensOrdersState,
  mergeMissingLensOrdersForCustomer,
} from '../utils/lensOrders';

const LENS_STORAGE_KEY = 'mido_lens_inventory_v1';
const LENS_ORDERS_STORAGE_KEY = 'mido_lens_orders_v1';

const EMPTY_LENS_ORDERS_STATE: LensOrdersState = {
  ledgerByCustomerId: {},
  missingOrders: [],
};

function readCachedInventory(): LensInventorySnapshot | null {
  try {
    const raw = localStorage.getItem(LENS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return normalizeLensInventorySnapshot(
      parsed,
      parsed?.source === 'cloud' ? 'cloud' : 'json'
    );
  } catch {
    return null;
  }
}

function writeCachedInventory(snapshot: LensInventorySnapshot | null): void {
  try {
    if (!snapshot) {
      localStorage.removeItem(LENS_STORAGE_KEY);
      return;
    }
    localStorage.setItem(LENS_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota error
  }
}

function readLensOrdersState(): LensOrdersState {
  try {
    const raw = localStorage.getItem(LENS_ORDERS_STORAGE_KEY);
    if (!raw) return EMPTY_LENS_ORDERS_STATE;
    const parsed = JSON.parse(raw) as Partial<LensOrdersState>;
    const ledgerByCustomerId: Record<string, LensOrderLedgerEntry> =
      parsed?.ledgerByCustomerId && typeof parsed.ledgerByCustomerId === 'object'
        ? parsed.ledgerByCustomerId
        : {};
    const missingOrders: LensMissingOrder[] = Array.isArray(parsed?.missingOrders)
      ? parsed.missingOrders.filter((o) => Boolean(o && typeof o === 'object' && o.id))
      : [];
    return { ledgerByCustomerId, missingOrders };
  } catch {
    return EMPTY_LENS_ORDERS_STATE;
  }
}

function writeLensOrdersState(state: LensOrdersState): void {
  try {
    localStorage.setItem(LENS_ORDERS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota error
  }
}

export function useLensInventory() {
  const [lensUser, setLensUser] = useState<User | null>(null);
  const [inventory, setInventory] = useState<LensInventorySnapshot | null>(() =>
    readCachedInventory()
  );
  const [ordersState, setOrdersState] = useState<LensOrdersState>(() =>
    readLensOrdersState()
  );
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const inventoryRef = useRef<LensInventorySnapshot | null>(inventory);
  inventoryRef.current = inventory;

  const ordersStateRef = useRef<LensOrdersState>(ordersState);
  ordersStateRef.current = ordersState;

  const lensUserRef = useRef<User | null>(lensUser);
  lensUserRef.current = lensUser;

  const syncQueueRef = useRef<Promise<unknown>>(Promise.resolve());

  const runSerialized = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = syncQueueRef.current.then(task, task);
    syncQueueRef.current = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(lensAuth, (user) => {
      setLensUser(user);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!lensUser || !lensUser.emailVerified) return;
    setSyncError(null);

    const unsub = subscribeToLensInventoryCloud(
      lensUser.uid,
      (snapshot) => {
        inventoryRef.current = snapshot;
        setInventory(snapshot);
        writeCachedInventory(snapshot);
        setSyncError(null);
      },
      (err) => {
        setSyncError(err.message || 'تعذر قراءة بيانات مخزن العدسات');
      }
    );

    return unsub;
  }, [lensUser]);

  const connectCloud = useCallback(async (): Promise<boolean> => {
    setConnecting(true);
    setAuthError(null);
    setSyncError(null);
    try {
      await signInToLensInventory();
      return true;
    } catch (err) {
      const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
      const summary = formatFirebaseAuthError(err, hostname);
      setAuthError(summary);
      return false;
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnectCloud = useCallback(async () => {
    setAuthError(null);
    setSyncError(null);
    await signOutLensInventory();
  }, []);

  const importJsonText = useCallback((jsonText: string): LensInventorySnapshot => {
    const parsed = parseLensInventoryBackupJson(jsonText);
    inventoryRef.current = parsed;
    setInventory(parsed);
    writeCachedInventory(parsed);
    setSyncError(null);
    return parsed;
  }, []);

  const clearInventory = useCallback(() => {
    inventoryRef.current = null;
    setInventory(null);
    writeCachedInventory(null);
  }, []);

  const commitOrdersState = useCallback((next: LensOrdersState) => {
    ordersStateRef.current = next;
    setOrdersState(next);
    writeLensOrdersState(next);
  }, []);

  const syncOrderLensDeductions = useCallback(
    async (
      customer: CustomerRecord
    ): Promise<{
      deductedCount: number;
      restoredCount: number;
      missingOrders: LensMissingOrder[];
      netDeltasCount: number;
      skippedReason?: string;
    }> =>
      runSerialized(async () => {
        const currentInv = inventoryRef.current;
        const currentOrders = ordersStateRef.current;
        const previousLedger = currentOrders.ledgerByCustomerId[customer.id] || null;

        const plan = evaluateAndPlanCustomerLensDeduction({
          customer,
          inventory: currentInv,
          previousLedgerEntry: previousLedger,
        });

        if (plan.skippedReason === 'no-inventory') {
          return {
            deductedCount: 0,
            restoredCount: 0,
            missingOrders: [],
            netDeltasCount: 0,
            skippedReason: 'no-inventory',
          };
        }

        if (plan.netDeltas.length > 0 && currentInv) {
          const user = lensUserRef.current;
          if (currentInv.source === 'cloud' && user && user.emailVerified) {
            await commitLensCellDeltasTx(user.uid, plan.netDeltas);
          }
          const updatedInv = applyLensCellDeltasToSnapshot(currentInv, plan.netDeltas);
          inventoryRef.current = updatedInv;
          setInventory(updatedInv);
          writeCachedInventory(updatedInv);
        }

        const nextLedger = { ...currentOrders.ledgerByCustomerId };
        if (plan.allocations.length > 0) {
          nextLedger[customer.id] = {
            customerId: customer.id,
            allocations: plan.allocations,
            updatedAtMs: Date.now(),
          };
        } else {
          delete nextLedger[customer.id];
        }

        const nextMissingOrders = mergeMissingLensOrdersForCustomer(
          currentOrders.missingOrders,
          customer.id,
          plan.missingOrders
        );

        commitOrdersState({
          ledgerByCustomerId: nextLedger,
          missingOrders: nextMissingOrders,
        });

        return {
          deductedCount: plan.deductedCount,
          restoredCount: plan.restoredCount,
          missingOrders: plan.missingOrders,
          netDeltasCount: plan.netDeltas.length,
          skippedReason: plan.skippedReason,
        };
      }),
    [commitOrdersState, runSerialized]
  );

  const restoreOrderLensDeductions = useCallback(
    async (customerId: string): Promise<{ restoredCount: number }> =>
      runSerialized(async () => {
        const currentInv = inventoryRef.current;
        const currentOrders = ordersStateRef.current;
        const prevLedger = currentOrders.ledgerByCustomerId[customerId];
        const deltas = buildRestoreLensDeltas(prevLedger);
        const restoredCount = deltas.reduce((s, d) => s + d.delta, 0);

        if (deltas.length > 0 && currentInv) {
          const user = lensUserRef.current;
          if (currentInv.source === 'cloud' && user && user.emailVerified) {
            await commitLensCellDeltasTx(user.uid, deltas);
          }
          const updatedInv = applyLensCellDeltasToSnapshot(currentInv, deltas);
          inventoryRef.current = updatedInv;
          setInventory(updatedInv);
          writeCachedInventory(updatedInv);
        }

        const nextLedger = { ...currentOrders.ledgerByCustomerId };
        delete nextLedger[customerId];
        const nextMissing = currentOrders.missingOrders.filter(
          (o) => !(o.customerId === customerId && o.status === 'pending')
        );

        commitOrdersState({
          ledgerByCustomerId: nextLedger,
          missingOrders: nextMissing,
        });

        return { restoredCount };
      }),
    [commitOrdersState, runSerialized]
  );

  const updateMissingOrderStatus = useCallback(
    (orderId: string, status: LensMissingOrderStatus) => {
      const current = ordersStateRef.current;
      const nextMissing = current.missingOrders.map((o) =>
        o.id === orderId ? { ...o, status, updatedAtMs: Date.now() } : o
      );
      commitOrdersState({
        ...current,
        missingOrders: nextMissing,
      });
    },
    [commitOrdersState]
  );

  const removeMissingOrder = useCallback(
    (orderId: string) => {
      const current = ordersStateRef.current;
      const nextMissing = current.missingOrders.filter((o) => o.id !== orderId);
      commitOrdersState({
        ...current,
        missingOrders: nextMissing,
      });
    },
    [commitOrdersState]
  );

  const summary = summarizeLensInventory(inventory);
  const pendingMissingOrdersCount = ordersState.missingOrders.filter(
    (o) => o.status === 'pending'
  ).length;

  return {
    lensUser,
    inventory,
    summary,
    connecting,
    authError,
    syncError,
    firebaseProjectId: LENS_INVENTORY_FIREBASE_CONFIG.projectId,
    missingOrders: ordersState.missingOrders,
    pendingMissingOrdersCount,
    ledgerByCustomerId: ordersState.ledgerByCustomerId,
    connectCloud,
    disconnectCloud,
    importJsonText,
    clearInventory,
    syncOrderLensDeductions,
    restoreOrderLensDeductions,
    updateMissingOrderStatus,
    removeMissingOrder,
    dismissError: () => {
      setAuthError(null);
      setSyncError(null);
    },
  };
}
