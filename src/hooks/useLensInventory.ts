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
import {
  clearShopLensSnapshotFromFirestore,
  commitLensLedgerAndMovementsTx,
  saveShopLensSnapshotToFirestore,
  subscribeToLensOrdersFirestore,
} from '../lib/lensOrdersFirestore';
import { LensInventorySnapshot } from '../types/optics';
import {
  applyLensCellDeltasToSnapshot,
  buildRestoreLensDeltas,
  buildRestoreLensMovementRecords,
  LensMissingOrder,
  LensMissingOrderStatus,
  LensMovementRecord,
  LensOrderLedgerEntry,
} from '../utils/lensOrders';
import {
  AuthErrorSummary,
  formatFirebaseAuthError,
  normalizeLensInventorySnapshot,
  parseLensInventoryBackupJson,
  summarizeLensInventory,
} from '../utils/optics';

const LENS_STORAGE_KEY = 'mido_lens_inventory_v1';
const LENS_LEDGERS_STORAGE_KEY = 'mido_lens_ledgers_v1';
const LENS_MOVEMENTS_STORAGE_KEY = 'mido_lens_movements_v1';
const LENS_MISSING_STORAGE_KEY = 'mido_lens_missing_orders_v1';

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

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota error
  }
}

export function useLensInventory(shopUser?: User | null) {
  const [lensUser, setLensUser] = useState<User | null>(null);
  const [inventory, setInventory] = useState<LensInventorySnapshot | null>(() =>
    readCachedInventory()
  );
  const [ledgerByCustomerId, setLedgerByCustomerId] = useState<
    Record<string, LensOrderLedgerEntry>
  >(() => readJsonStorage(LENS_LEDGERS_STORAGE_KEY, {}));
  const [lensMovements, setLensMovements] = useState<LensMovementRecord[]>(() =>
    readJsonStorage(LENS_MOVEMENTS_STORAGE_KEY, [])
  );
  const [missingOrders, setMissingOrders] = useState<LensMissingOrder[]>(() =>
    readJsonStorage(LENS_MISSING_STORAGE_KEY, [])
  );
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const inventoryRef = useRef<LensInventorySnapshot | null>(inventory);
  inventoryRef.current = inventory;
  const ledgerRef = useRef<Record<string, LensOrderLedgerEntry>>(ledgerByCustomerId);
  ledgerRef.current = ledgerByCustomerId;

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

  useEffect(() => {
    if (!shopUser || !shopUser.emailVerified) return;
    const unsub = subscribeToLensOrdersFirestore(shopUser.uid, {
      onLedgers: (nextLedgers) => {
        ledgerRef.current = nextLedgers;
        setLedgerByCustomerId(nextLedgers);
        writeJsonStorage(LENS_LEDGERS_STORAGE_KEY, nextLedgers);
      },
      onMovements: (nextMovements) => {
        setLensMovements(nextMovements);
        writeJsonStorage(LENS_MOVEMENTS_STORAGE_KEY, nextMovements);
      },
      onSnapshotDoc: (snapshotDoc) => {
        if (!lensUser && snapshotDoc) {
          inventoryRef.current = snapshotDoc;
          setInventory(snapshotDoc);
          writeCachedInventory(snapshotDoc);
        }
      },
      onError: (err) => {
        setSyncError((prev) => prev || err.message || 'تعذر مزامنة حركات العدسات');
      },
    });
    return unsub;
  }, [shopUser, lensUser]);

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

  const importJsonText = useCallback(
    (jsonText: string): LensInventorySnapshot => {
      const parsed = parseLensInventoryBackupJson(jsonText);
      inventoryRef.current = parsed;
      setInventory(parsed);
      writeCachedInventory(parsed);
      setSyncError(null);
      if (shopUser?.uid && shopUser.emailVerified) {
        void saveShopLensSnapshotToFirestore(shopUser.uid, parsed).catch(() => {});
      }
      return parsed;
    },
    [shopUser]
  );

  const clearInventory = useCallback(() => {
    inventoryRef.current = null;
    setInventory(null);
    writeCachedInventory(null);
    if (shopUser?.uid && shopUser.emailVerified) {
      void clearShopLensSnapshotFromFirestore(shopUser.uid).catch(() => {});
    }
  }, [shopUser]);

  const restoreOrderLensDeductions = useCallback(
    async (
      customerId: string,
      customerName: string,
      reason?: string
    ): Promise<{ restoredCount: number }> => {
      const existingLedger = ledgerRef.current[customerId];
      const deltas = buildRestoreLensDeltas(existingLedger);
      if (!existingLedger || deltas.length === 0) {
        return { restoredCount: 0 };
      }

      const nowMs = Date.now();
      const restoredCount = deltas.reduce((sum, d) => sum + d.delta, 0);
      const currentSnapshot = inventoryRef.current;
      const movements = buildRestoreLensMovementRecords({
        customerId,
        customerName,
        ledgerEntry: existingLedger,
        inventory: currentSnapshot,
        ownerId: shopUser?.uid,
        reason,
        nowMs,
      });

      const nextSnapshot = currentSnapshot
        ? applyLensCellDeltasToSnapshot(currentSnapshot, deltas, nowMs)
        : null;

      if (lensUser?.uid && lensUser.emailVerified) {
        await commitLensCellDeltasTx(lensUser.uid, deltas);
      }

      const nextLedgerEntry: LensOrderLedgerEntry = {
        ...existingLedger,
        state: 'restored',
        restoredAtMs: nowMs,
        updatedAtMs: nowMs,
      };

      const nextLedgerMap: Record<string, LensOrderLedgerEntry> = {
        ...ledgerRef.current,
        [customerId]: nextLedgerEntry,
      };
      ledgerRef.current = nextLedgerMap;
      setLedgerByCustomerId(nextLedgerMap);
      writeJsonStorage(LENS_LEDGERS_STORAGE_KEY, nextLedgerMap);

      if (movements.length > 0) {
        setLensMovements((prev) => {
          const next = [...movements, ...prev].slice(0, 150);
          writeJsonStorage(LENS_MOVEMENTS_STORAGE_KEY, next);
          return next;
        });
      }

      if (nextSnapshot) {
        inventoryRef.current = nextSnapshot;
        setInventory(nextSnapshot);
        writeCachedInventory(nextSnapshot);
      }

      if (shopUser?.uid && shopUser.emailVerified) {
        await commitLensLedgerAndMovementsTx({
          ownerId: shopUser.uid,
          ledgerEntry: nextLedgerEntry,
          movementRecords: movements,
          updatedSnapshot: !lensUser ? nextSnapshot : undefined,
        });
      }

      return { restoredCount };
    },
    [lensUser, shopUser]
  );

  const updateMissingOrderStatus = useCallback(
    (id: string, status: LensMissingOrderStatus) => {
      setMissingOrders((prev) => {
        const next = prev.map((item) =>
          item.id === id ? { ...item, status, updatedAtMs: Date.now() } : item
        );
        writeJsonStorage(LENS_MISSING_STORAGE_KEY, next);
        return next;
      });
    },
    []
  );

  const removeMissingOrder = useCallback((id: string) => {
    setMissingOrders((prev) => {
      const next = prev.filter((item) => item.id !== id);
      writeJsonStorage(LENS_MISSING_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const summary = summarizeLensInventory(inventory);

  return {
    lensUser,
    inventory,
    summary,
    ledgerByCustomerId,
    lensMovements,
    missingOrders,
    connecting,
    authError,
    syncError,
    firebaseProjectId: LENS_INVENTORY_FIREBASE_CONFIG.projectId,
    connectCloud,
    disconnectCloud,
    importJsonText,
    clearInventory,
    restoreOrderLensDeductions,
    updateMissingOrderStatus,
    removeMissingOrder,
    dismissError: () => {
      setAuthError(null);
      setSyncError(null);
    },
  };
}
