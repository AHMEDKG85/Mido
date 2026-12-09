import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InFlightUpsertEntry,
  isFirestorePermissionDeniedError,
  mergeSnapshotWithPendingAndInFlight,
  prepareImportedCustomerForOwner,
  probeOwnedDocExistence,
  recoverCustomerWriteAfterPermissionDenied,
  rekeyCustomerForOwner,
  resolvePublicTrackOwnership,
  shouldDropForeignMigrationOp,
  shouldSkipSupersededCommit,
} from './firestoreWriteGuard';
import { CustomerRecord } from '../types/optics';

function makeCustomer(overrides: Partial<CustomerRecord> = {}): CustomerRecord {
  return {
    id: '1796753895236_6wyb',
    ownerId: 'uid_old',
    date: '2026-12-08T17:11:35.236Z',
    name: 'عميل تجريبي',
    phone: '01012345678',
    frame: 'Ray-Ban',
    lens: 'Blue Cut',
    total: 1500,
    paid: 500,
    photo: '',
    r: ['-1.00', '-', '-'],
    l: ['-1.25', '-', '-'],
    status: 0,
    hist: [1796753895236],
    tok: 'tok1234567',
    pickupDate: '',
    delivered: false,
    ...overrides,
  };
}

test('isFirestorePermissionDeniedError recognizes FirebaseError code and message', () => {
  assert.equal(
    isFirestorePermissionDeniedError({ code: 'permission-denied', message: 'Denied' }),
    true
  );
  assert.equal(
    isFirestorePermissionDeniedError(new Error('Missing or insufficient permissions.')),
    true
  );
  assert.equal(isFirestorePermissionDeniedError(new Error('Client is offline')), false);
});

test('probeOwnedDocExistence detects foreign document when getDoc throws permission-denied', async () => {
  const knownIds = new Set<string>();
  const status = await probeOwnedDocExistence({
    id: '1796753895236_6wyb',
    knownIds,
    uid: 'uid_new',
    fetchSnap: async () => {
      throw Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      });
    },
  });
  assert.equal(status, 'foreign');
  assert.equal(knownIds.has('1796753895236_6wyb'), false);
});

test('probeOwnedDocExistence caches owned doc and detects missing doc', async () => {
  const knownIds = new Set<string>();
  assert.equal(
    await probeOwnedDocExistence({
      id: 'cust_1',
      knownIds,
      uid: 'uid_1',
      fetchSnap: async () => ({
        exists: () => true,
        data: () => ({ ownerId: 'uid_1' }),
      }),
    }),
    'owned'
  );
  assert.equal(knownIds.has('cust_1'), true);

  assert.equal(
    await probeOwnedDocExistence({
      id: 'cust_2',
      knownIds,
      uid: 'uid_1',
      fetchSnap: async () => ({
        exists: () => false,
        data: () => undefined,
      }),
    }),
    'missing'
  );
});

test('resolvePublicTrackOwnership detects foreign, missing, mismatched, and unknown track docs', async () => {
  const foreignRes = await resolvePublicTrackOwnership({
    uid: 'uid_new',
    expectedRefField: 'customerId',
    expectedRefId: 'cust_1',
    fetchSnap: async () => ({
      exists: () => true,
      data: () => ({ ownerId: 'uid_old', tok: 'tok1234567', customerId: 'cust_1' }),
    }),
  });
  assert.equal(foreignRes, 'foreign');

  const missingOwnerRes = await resolvePublicTrackOwnership({
    uid: 'uid_new',
    expectedRefField: 'customerId',
    expectedRefId: 'cust_1',
    fetchSnap: async () => ({
      exists: () => true,
      data: () => ({ tok: 'tok1234567', customerId: 'cust_1' }),
    }),
  });
  assert.equal(missingOwnerRes, 'foreign');

  const mismatchedRefRes = await resolvePublicTrackOwnership({
    uid: 'uid_new',
    expectedRefField: 'customerId',
    expectedRefId: 'cust_1',
    fetchSnap: async () => ({
      exists: () => true,
      data: () => ({ ownerId: 'uid_new', tok: 'tok1234567', customerId: 'cust_other' }),
    }),
  });
  assert.equal(mismatchedRefRes, 'foreign');

  const unknownRes = await resolvePublicTrackOwnership({
    uid: 'uid_new',
    expectedRefField: 'customerId',
    expectedRefId: 'cust_1',
    fetchSnap: async () => {
      throw new Error('Client is offline');
    },
  });
  assert.equal(unknownRes, 'unknown');

  const ownedRes = await resolvePublicTrackOwnership({
    uid: 'uid_new',
    expectedRefField: 'customerId',
    expectedRefId: 'cust_1',
    fetchSnap: async () => ({
      exists: () => true,
      data: () => ({ ownerId: 'uid_new', tok: 'tok1234567', customerId: 'cust_1' }),
    }),
  });
  assert.equal(ownedRes, 'owned');
});

test('mergeSnapshotWithPendingAndInFlight prevents stale server snapshots from reverting stage or delivery', () => {
  const serverCustomer = makeCustomer({
    id: 'c_1',
    date: '2026-12-09T10:00:00.000Z',
    status: 0,
    delivered: false,
  });
  const stalePendingCustomer = makeCustomer({
    id: 'c_1',
    date: '2026-12-09T10:00:00.000Z',
    status: 1,
    delivered: false,
  });
  const inFlightDeliveredCustomer = makeCustomer({
    id: 'c_1',
    date: '2026-12-09T10:00:00.000Z',
    status: 4,
    delivered: true,
    paid: 1500,
  });
  const deletedOnClient = makeCustomer({
    id: 'c_deleted',
    date: '2026-12-09T09:00:00.000Z',
  });

  const merged = mergeSnapshotWithPendingAndInFlight<CustomerRecord>({
    serverList: [serverCustomer, deletedOnClient],
    pendingDeletes: new Set(['c_deleted']),
    pendingUpserts: new Map([['c_1', stalePendingCustomer]]),
    inFlightUpserts: new Map<string, InFlightUpsertEntry<CustomerRecord>>([
      ['c_1', { seq: 3, record: inFlightDeliveredCustomer }],
    ]),
    sortFn: (a, b) => Date.parse(b.date) - Date.parse(a.date),
  });

  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'c_1');
  assert.equal(merged[0].status, 4);
  assert.equal(merged[0].delivered, true);
  assert.equal(merged[0].paid, 1500);
});

test('shouldSkipSupersededCommit skips older queued commits when newer local change exists', () => {
  assert.equal(shouldSkipSupersededCommit(undefined, 1), false);
  assert.equal(shouldSkipSupersededCommit(2, 2), false);
  assert.equal(shouldSkipSupersededCommit(3, 2), true);
});

test('shouldDropForeignMigrationOp drops migrate ops owned by another UID only', () => {
  assert.equal(shouldDropForeignMigrationOp('migrate_c1_1', 'uid_old', 'uid_new'), true);
  assert.equal(shouldDropForeignMigrationOp('migrate_c1_1', 'local', 'uid_new'), false);
  assert.equal(shouldDropForeignMigrationOp('migrate_c1_1', undefined, 'uid_new'), false);
  assert.equal(shouldDropForeignMigrationOp('op_c1_1', 'uid_old', 'uid_new'), false);
});

test('prepareImportedCustomerForOwner re-keys foreign backup & demo records cleanly', () => {
  let seq = 0;
  const usedTokens = new Set<string>(['existing_tok']);
  const foreignBackup = makeCustomer({ id: '1796753895236_6wyb', ownerId: 'uid_old' });
  const prepared = prepareImportedCustomerForOwner(foreignBackup, {
    currentUid: 'uid_new',
    existingOwnedIds: new Set<string>(),
    usedTokens,
    generateId: () => `fresh_id_${++seq}`,
    generateTok: () => `fresh_tok_${seq}`,
  });

  assert.equal(prepared.id, 'fresh_id_1');
  assert.equal(prepared.tok, 'fresh_tok_1');
  assert.equal(prepared.ownerId, 'uid_new');
  assert.equal(prepared.name, foreignBackup.name);

  // Owned backup record with existing ID preserves ID & tok unless token collides
  const ownRecord = makeCustomer({ id: 'own_1', ownerId: 'uid_new', tok: 'own_tok_12' });
  const kept = prepareImportedCustomerForOwner(ownRecord, {
    currentUid: 'uid_new',
    existingOwnedIds: new Set<string>(['own_1']),
    usedTokens,
    generateId: () => `fresh_id_${++seq}`,
    generateTok: () => `fresh_tok_${seq}`,
  });
  assert.equal(kept.id, 'own_1');
  assert.equal(kept.tok, 'own_tok_12');
});

test('rekeyCustomerForOwner assigns fresh id, tok, and current uid', () => {
  const cloned = rekeyCustomerForOwner(makeCustomer(), {
    uid: 'uid_current',
    generateId: () => 'c_new_1',
    generateTok: () => 'toknew1234',
  });
  assert.equal(cloned.id, 'c_new_1');
  assert.equal(cloned.tok, 'toknew1234');
  assert.equal(cloned.ownerId, 'uid_current');
});

test('recoverCustomerWriteAfterPermissionDenied retries updateDoc when owned doc was missed in cache', async () => {
  const knownIds = new Set<string>(['1796753895236_6wyb']);
  let updatedId = '';
  let createdCalled = false;

  const res = await recoverCustomerWriteAfterPermissionDenied({
    record: makeCustomer({ ownerId: 'uid_current' }),
    uid: 'uid_current',
    existsOnServerAttempted: false,
    knownIds,
    originalError: Object.assign(new Error('Missing or insufficient permissions.'), {
      code: 'permission-denied',
    }),
    fetchServerSnap: async () => ({
      exists: () => true,
      data: () => ({ ownerId: 'uid_current' }),
    }),
    updateExistingCustomer: async (id) => {
      updatedId = id;
    },
    createRekeyedCustomer: async () => {
      createdCalled = true;
    },
    generateId: () => 'c_rekeyed_1',
    generateTok: () => 'tokrekeyed1',
  });

  assert.equal(updatedId, '1796753895236_6wyb');
  assert.equal(createdCalled, false);
  assert.equal(res.id, '1796753895236_6wyb');
  assert.equal(knownIds.has('1796753895236_6wyb'), true);
});

test('recoverCustomerWriteAfterPermissionDenied rekeys foreign doc and replaces broken owned legacy doc cleanly', async () => {
  const knownIds = new Set<string>(['1796753895236_6wyb']);
  const createdIds: string[] = [];
  const deletedIds: string[] = [];

  // Foreign owner probe throws permission-denied
  const foreignRes = await recoverCustomerWriteAfterPermissionDenied({
    record: makeCustomer(),
    uid: 'uid_new',
    existsOnServerAttempted: true,
    knownIds,
    originalError: { code: 'permission-denied' },
    fetchServerSnap: async () => {
      throw Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      });
    },
    updateExistingCustomer: async () => {},
    createRekeyedCustomer: async (rec) => {
      createdIds.push(rec.id);
    },
    generateId: () => 'c_fresh_foreign',
    generateTok: () => 'tokfresh11',
  });
  assert.equal(foreignRes.id, 'c_fresh_foreign');
  assert.equal(foreignRes.ownerId, 'uid_new');
  assert.deepEqual(createdIds, ['c_fresh_foreign']);

  // Owned doc whose updateDoc is rejected by legacy schema mismatch -> creates new compliant doc & deletes broken one
  const legacyRes = await recoverCustomerWriteAfterPermissionDenied({
    record: makeCustomer({ ownerId: 'uid_new' }),
    uid: 'uid_new',
    existsOnServerAttempted: true,
    knownIds,
    originalError: { code: 'permission-denied' },
    fetchServerSnap: async () => ({
      exists: () => true,
      data: () => ({ ownerId: 'uid_new' }),
    }),
    updateExistingCustomer: async () => {
      throw { code: 'permission-denied' };
    },
    createRekeyedCustomer: async (rec) => {
      createdIds.push(rec.id);
    },
    deleteBrokenOwnedCustomer: async (id) => {
      deletedIds.push(id);
    },
    generateId: () => 'c_fresh_legacy',
    generateTok: () => 'tokfresh22',
  });
  assert.equal(legacyRes.id, 'c_fresh_legacy');
  assert.deepEqual(createdIds, ['c_fresh_foreign', 'c_fresh_legacy']);
  assert.deepEqual(deletedIds, ['1796753895236_6wyb']);
});
