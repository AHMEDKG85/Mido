import { CustomerRecord } from '../types/optics';

export type DocOwnershipProbe = 'owned' | 'missing' | 'foreign' | 'unknown';

export interface DocSnapshotLike {
  exists: () => boolean;
  data: () => Record<string, unknown> | undefined;
}

export function isFirestorePermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    const text = String(err ?? '').toLowerCase();
    return text.includes('permission-denied') || text.includes('insufficient permissions');
  }
  const rec = err as { code?: unknown; message?: unknown };
  const code = String(rec.code ?? '').toLowerCase();
  const msg = String(rec.message ?? '').toLowerCase();
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

/**
 * Safely probes whether an owner-isolated document exists for the signed-in user,
 * distinguishes missing docs from foreign-owned docs (when `getDoc` throws permission-denied
 * or returns a different `ownerId`), and handles offline/unknown states cleanly.
 */
export async function probeOwnedDocExistence(params: {
  id: string;
  knownIds: Set<string>;
  fetchSnap: () => Promise<DocSnapshotLike>;
  uid: string;
}): Promise<DocOwnershipProbe> {
  const { id, knownIds, fetchSnap, uid } = params;
  if (knownIds.has(id)) {
    return 'owned';
  }
  try {
    const snap = await fetchSnap();
    if (!snap.exists()) {
      return 'missing';
    }
    const data = snap.data();
    const docOwner = typeof data?.ownerId === 'string' ? data.ownerId : '';
    if (!docOwner || docOwner === uid) {
      knownIds.add(id);
      return 'owned';
    }
    return 'foreign';
  } catch (err) {
    if (isFirestorePermissionDeniedError(err)) {
      return 'foreign';
    }
    return 'unknown';
  }
}

/**
 * Probes a publicly readable tracking document (`track` / `repairTrack`) while
 * explicitly verifying that `ownerId` matches the signed-in user (and optionally
 * that its parent customer/repair reference matches) before allowing updates.
 */
export async function resolvePublicTrackOwnership(params: {
  fallbackOwnedOnUnknown?: boolean;
  fetchSnap: () => Promise<DocSnapshotLike>;
  uid: string;
  expectedRefField?: 'customerId' | 'repairId';
  expectedRefId?: string;
}): Promise<DocOwnershipProbe> {
  const { fetchSnap, uid, expectedRefField, expectedRefId } = params;
  try {
    const snap = await fetchSnap();
    if (!snap.exists()) {
      return 'missing';
    }
    const data = snap.data();
    const docOwner = typeof data?.ownerId === 'string' ? data.ownerId : '';
    if (!docOwner || docOwner !== uid) {
      return 'foreign';
    }
    if (expectedRefField && expectedRefId) {
      const refVal = typeof data?.[expectedRefField] === 'string' ? data[expectedRefField] : '';
      if (refVal && refVal !== expectedRefId) {
        return 'foreign';
      }
    }
    return 'owned';
  } catch (err) {
    if (isFirestorePermissionDeniedError(err)) {
      return 'foreign';
    }
    return 'unknown';
  }
}

export interface InFlightUpsertEntry<T> {
  seq: number;
  record: T;
}

/**
 * Merges a Firestore snapshot with pending offline ops and active in-flight
 * optimistic writes so `onSnapshot` never snaps an order stage or delivery state
 * back to an older server copy while an async commit is still running.
 */
export function mergeSnapshotWithPendingAndInFlight<T extends { id: string }>(params: {
  serverList: T[];
  pendingDeletes: Set<string>;
  pendingUpserts: Map<string, T>;
  inFlightUpserts: Map<string, InFlightUpsertEntry<T>>;
  sortFn: (a: T, b: T) => number;
}): T[] {
  const { serverList, pendingDeletes, pendingUpserts, inFlightUpserts, sortFn } = params;
  const mergedMap = new Map<string, T>();

  for (const item of serverList) {
    if (!pendingDeletes.has(item.id)) {
      mergedMap.set(item.id, item);
    }
  }
  for (const [id, rec] of pendingUpserts.entries()) {
    if (!pendingDeletes.has(id)) {
      mergedMap.set(id, rec);
    }
  }
  for (const [id, entry] of inFlightUpserts.entries()) {
    if (!pendingDeletes.has(id)) {
      mergedMap.set(id, entry.record);
    }
  }

  return Array.from(mergedMap.values()).sort(sortFn);
}

/**
 * Returns true when a newer local mutation has already been queued for the same document,
 * allowing an older queued commit task to yield to the latest state.
 */
export function shouldSkipSupersededCommit(
  latestSeq: number | undefined,
  mySeq: number
): boolean {
  return typeof latestSeq === 'number' && latestSeq > mySeq;
}

/**
 * Returns true if an automatic `migrate_*` op explicitly belongs to another UID
 * and should be discarded rather than written under the current user's account.
 */
export function shouldDropForeignMigrationOp(
  opId: string,
  recordOwnerId: string | undefined,
  currentUid: string
): boolean {
  if (!opId.startsWith('migrate_')) {
    return false;
  }
  const owner = String(recordOwnerId ?? '').trim();
  return Boolean(owner && owner !== 'local' && owner !== currentUid);
}

/**
 * Clones a customer record under a fresh unique ID and tracking token owned by `uid`
 * when a pre-existing ID/token collides with another user's document in Firestore.
 */
export function rekeyCustomerForOwner(
  record: CustomerRecord,
  params: {
    uid: string;
    generateId: () => string;
    generateTok: () => string;
  }
): CustomerRecord {
  return {
    ...record,
    id: params.generateId(),
    tok: params.generateTok(),
    ownerId: params.uid,
  };
}

/**
 * Recovers from a `permission-denied` write failure on `customers/{id}` by querying
 * live server state (`getDocFromServer`), retrying `updateDoc` if owned by `uid`,
 * or safely rekeying under a fresh owned document ID/token on foreign or legacy docs.
 */
export async function recoverCustomerWriteAfterPermissionDenied(params: {
  record: CustomerRecord;
  uid: string;
  existsOnServerAttempted: boolean;
  knownIds: Set<string>;
  originalError: unknown;
  fetchServerSnap: (id: string) => Promise<DocSnapshotLike>;
  updateExistingCustomer: (id: string) => Promise<void>;
  createRekeyedCustomer: (rekeyed: CustomerRecord) => Promise<void>;
  deleteBrokenOwnedCustomer?: (id: string, tok: string) => Promise<void>;
  generateId: () => string;
  generateTok: () => string;
}): Promise<CustomerRecord> {
  const {
    record,
    uid,
    existsOnServerAttempted,
    knownIds,
    originalError,
    fetchServerSnap,
    updateExistingCustomer,
    createRekeyedCustomer,
    deleteBrokenOwnedCustomer,
    generateId,
    generateTok,
  } = params;

  knownIds.delete(record.id);

  let snap: DocSnapshotLike;
  try {
    snap = await fetchServerSnap(record.id);
  } catch (probeErr) {
    if (isFirestorePermissionDeniedError(probeErr)) {
      const rekeyed = rekeyCustomerForOwner(record, { uid, generateId, generateTok });
      await createRekeyedCustomer(rekeyed);
      knownIds.add(rekeyed.id);
      return rekeyed;
    }
    throw originalError;
  }

  if (snap.exists()) {
    const data = snap.data();
    const docOwner = typeof data?.ownerId === 'string' ? data.ownerId : '';
    if (!docOwner || docOwner !== uid) {
      const rekeyed = rekeyCustomerForOwner(record, { uid, generateId, generateTok });
      await createRekeyedCustomer(rekeyed);
      knownIds.add(rekeyed.id);
      return rekeyed;
    }

    if (!existsOnServerAttempted) {
      try {
        await updateExistingCustomer(record.id);
        knownIds.add(record.id);
        return { ...record, ownerId: uid };
      } catch (updateErr) {
        if (!isFirestorePermissionDeniedError(updateErr)) {
          throw updateErr;
        }
      }
    }

    // Same owner, yet `updateDoc` failed schema/immutable rules -> recreate clean doc first, then remove broken legacy doc.
    const rekeyed = rekeyCustomerForOwner(record, { uid, generateId, generateTok });
    await createRekeyedCustomer(rekeyed);
    knownIds.add(rekeyed.id);
    if (deleteBrokenOwnedCustomer) {
      await deleteBrokenOwnedCustomer(record.id, record.tok).catch(() => {});
    }
    return rekeyed;
  }

  // Doc missing on server, yet create was rejected (e.g. token/id collision or invalid token format).
  const rekeyed = rekeyCustomerForOwner(record, { uid, generateId, generateTok });
  await createRekeyedCustomer(rekeyed);
  knownIds.add(rekeyed.id);
  return rekeyed;
}

/**
 * Sanitizes an imported/sample customer record so records from another account
 * (or hardcoded demo IDs) never collide cross-tenant on Firestore.
 */
export function prepareImportedCustomerForOwner(
  record: CustomerRecord,
  params: {
    currentUid?: string;
    existingOwnedIds: Set<string>;
    usedTokens: Set<string>;
    forceFreshIds?: boolean;
    generateId: () => string;
    generateTok: () => string;
  }
): CustomerRecord {
  const { currentUid, existingOwnedIds, usedTokens, forceFreshIds, generateId, generateTok } =
    params;
  const foreignOwner =
    Boolean(currentUid) &&
    Boolean(record.ownerId) &&
    record.ownerId !== 'local' &&
    record.ownerId !== currentUid;
  const shouldRekey =
    Boolean(forceFreshIds) ||
    (foreignOwner && !existingOwnedIds.has(record.id)) ||
    record.id.startsWith('demo_');

  const nextId = shouldRekey ? generateId() : record.id;
  const nextTok =
    shouldRekey || usedTokens.has(record.tok) ? generateTok() : record.tok;
  usedTokens.add(nextTok);

  return {
    ...record,
    id: nextId,
    tok: nextTok,
    ...(currentUid ? { ownerId: currentUid } : {}),
  };
}
