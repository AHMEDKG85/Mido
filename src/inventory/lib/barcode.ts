import JsBarcode from 'jsbarcode';

export function formatBarcodeFromCounter(counter: number): string {
  const safe = Math.max(1, Math.trunc(counter));
  return `MO${String(safe).padStart(8, '0')}`;
}

export function sanitizeBarcodeValue(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 64);
}

export function allocateUniqueBarcodes(params: {
  count: number;
  existingBarcodes: Set<string>;
  startCounter: number;
  requestedCodes?: Array<string | undefined>;
}): { codes: string[]; nextCounter: number } {
  const used = new Set(Array.from(params.existingBarcodes).map((c) => c.toUpperCase()));
  let cursor = Math.max(1, Math.trunc(params.startCounter));
  const codes: string[] = [];

  for (let i = 0; i < params.count; i++) {
    const requested = params.requestedCodes?.[i]
      ? sanitizeBarcodeValue(params.requestedCodes[i]!)
      : '';
    if (requested && requested.length >= 3 && !used.has(requested)) {
      used.add(requested);
      codes.push(requested);
      continue;
    }

    let candidate = formatBarcodeFromCounter(cursor);
    while (used.has(candidate)) {
      cursor += 1;
      candidate = formatBarcodeFromCounter(cursor);
    }
    used.add(candidate);
    codes.push(candidate);
    cursor += 1;
  }

  return { codes, nextCounter: cursor };
}

export function renderCode128ToCanvas(
  canvas: HTMLCanvasElement,
  value: string,
  options?: { width?: number; height?: number; margin?: number; displayValue?: boolean }
): void {
  const clean = sanitizeBarcodeValue(value) || 'MO00000001';
  JsBarcode(canvas, clean, {
    format: 'CODE128',
    lineColor: '#0f172a',
    background: '#ffffff',
    width: options?.width ?? 2,
    height: options?.height ?? 56,
    margin: options?.margin ?? 4,
    displayValue: options?.displayValue ?? false,
  });
}

export function renderCode128DataUrl(
  value: string,
  options?: { width?: number; height?: number; margin?: number }
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  renderCode128ToCanvas(canvas, value, options);
  return canvas.toDataURL('image/png');
}
