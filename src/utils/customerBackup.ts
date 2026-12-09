/** Extract customer records from both legacy array exports and wrapped backups. */
export function extractCustomerBackupRecords(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;

  const record = value as Record<string, unknown>;
  // Current and known legacy backup wrappers. Do not treat unrelated arrays
  // (inventory models, repairs, etc.) as customer records.
  for (const key of ['customers', 'customerRecords', 'clients']) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  for (const key of ['data', 'state', 'payload', 'backup']) {
    const nested = record[key];
    if (nested && typeof nested === 'object') {
      const extracted = extractCustomerBackupRecords(nested);
      if (extracted) return extracted;
    }
  }
  return null;
}
