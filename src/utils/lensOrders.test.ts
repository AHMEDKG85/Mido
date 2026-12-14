import test from 'node:test';
import assert from 'node:assert/strict';
import type { CustomerRecord, LensInventorySnapshot } from '../types/optics';
import { extractCustomerLensRequirements } from './lensOrders';
import { checkEyeLensAvailability, parseLensInventoryBackupJson } from './optics';

function makeLensSnapshot(): LensInventorySnapshot {
  return parseLensInventoryBackupJson(
    JSON.stringify({
      sheets: {
        minus_bn: {
          name: '(-) B-N',
          rows: ['plano', '1.25', '2.00', '3.00'],
          cols: ['plano', '0.50'],
          q: {
            '1.25|0.50': 2,
            '2.00|plano': 1,
            '3.00|0.50': 1,
          },
        },
        minus_phg: {
          name: '(-) PH.G',
          rows: ['plano', '1.25'],
          cols: ['plano', '0.50'],
          q: {
            '1.25|0.50': 5,
          },
        },
      },
      sheetOrder: ['minus_bn', 'minus_phg'],
      lowThresholds: { minus_bn: 2, minus_phg: 2 },
      _t: 1700000000000,
    })
  );
}

function makeCustomer(overrides: Partial<CustomerRecord> = {}): CustomerRecord {
  return {
    id: 'cust_1',
    date: '2026-12-09T10:00:00Z',
    name: 'كريم سعيد',
    phone: '01012345678',
    frame: 'Ray-Ban',
    lens: 'B.N',
    total: 1200,
    paid: 600,
    photo: '',
    r: ['-2.00', '-', '-'],
    l: ['-5.50', '-1.00', '90'],
    status: 4,
    hist: [1000],
    tok: 'tok_lens_test',
    pickupDate: '',
    delivered: true,
    ...overrides,
  };
}

test('extractCustomerLensRequirements extracts distance and reading eyes without mutating lens inventory', () => {
  const snapshot = makeLensSnapshot();
  const beforeQuantities = JSON.stringify(snapshot.sheets);

  const customer = makeCustomer({
    lens: 'PH.G',
    usageType: 'distance_reading',
    r: ['-1.25', '-0.50', '90'],
    l: ['-2.00', '-', '-'],
    readingR: ['+1.50', '-', '-'],
    readingL: ['+1.50', '-', '-'],
  });

  const reqs = extractCustomerLensRequirements(customer);
  assert.equal(reqs.length, 4);
  assert.equal(reqs[0].usageRole, 'distance');
  assert.equal(reqs[2].usageRole, 'reading');

  const rAvail = checkEyeLensAvailability('R', reqs[0].tuple, snapshot, reqs[0].preferredLensName);
  assert.equal(rAvail.status, 'in-stock');
  assert.equal(rAvail.qty, 5);

  const lAvail = checkEyeLensAvailability('L', reqs[1].tuple, snapshot, reqs[1].preferredLensName);
  assert.equal(lAvail.status, 'low-stock');
  assert.equal(lAvail.qty, 1);

  assert.equal(JSON.stringify(snapshot.sheets), beforeQuantities);
});
