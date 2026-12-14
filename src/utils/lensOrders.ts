import {
  CustomerRecord,
  EyeTuple,
  InvoiceGlassesItem,
} from '../types/optics';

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
