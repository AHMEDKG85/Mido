import { jsPDF } from 'jspdf';
import { InvLabelPreset, InvVariant } from '../types';
import { renderCode128ToCanvas } from './barcode';

export interface PrintableLabelItem {
  variantId: string;
  modelName: string;
  colorName: string;
  barcode: string;
  sku: string;
  price?: number;
  copies?: number;
}

export interface LabelDimensions {
  widthMm: number;
  heightMm: number;
}

export interface A4GridPlacement {
  pageIndex: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export function getLabelPresetDimensions(
  preset: InvLabelPreset,
  customWidthMm = 50,
  customHeightMm = 30
): LabelDimensions {
  switch (preset) {
    case 'thermal_40x20':
      return { widthMm: 40, heightMm: 20 };
    case 'thermal_50x30':
      return { widthMm: 50, heightMm: 30 };
    case 'a4_grid':
      return {
        widthMm: Math.max(25, Math.min(95, customWidthMm || 50)),
        heightMm: Math.max(15, Math.min(70, customHeightMm || 30)),
      };
    case 'custom':
    default:
      return {
        widthMm: Math.max(20, Math.min(200, customWidthMm || 50)),
        heightMm: Math.max(12, Math.min(150, customHeightMm || 30)),
      };
  }
}

export function computeA4GridLayout(
  totalLabels: number,
  labelWidthMm: number,
  labelHeightMm: number
): {
  cols: number;
  rows: number;
  perPage: number;
  placements: A4GridPlacement[];
} {
  const pageW = 210;
  const pageH = 297;
  const marginX = 8;
  const marginY = 10;
  const gapX = 3;
  const gapY = 3;

  const usableW = pageW - marginX * 2;
  const usableH = pageH - marginY * 2;

  const cols = Math.max(1, Math.floor((usableW + gapX) / (labelWidthMm + gapX)));
  const rows = Math.max(1, Math.floor((usableH + gapY) / (labelHeightMm + gapY)));
  const perPage = cols * rows;

  const placements: A4GridPlacement[] = [];
  for (let i = 0; i < totalLabels; i++) {
    const pageIndex = Math.floor(i / perPage);
    const indexOnPage = i % perPage;
    const row = Math.floor(indexOnPage / cols);
    const col = indexOnPage % cols;
    placements.push({
      pageIndex,
      xMm: marginX + col * (labelWidthMm + gapX),
      yMm: marginY + row * (labelHeightMm + gapY),
      widthMm: labelWidthMm,
      heightMm: labelHeightMm,
    });
  }

  return { cols, rows, perPage, placements };
}

export function expandPrintableLabels(items: PrintableLabelItem[]): PrintableLabelItem[] {
  const out: PrintableLabelItem[] = [];
  for (const item of items) {
    const copies = Math.max(1, Math.min(200, Math.trunc(item.copies ?? 1)));
    for (let i = 0; i < copies; i++) {
      out.push({ ...item, copies: 1 });
    }
  }
  return out;
}

export function variantsToPrintableLabels(
  variants: InvVariant[],
  copiesByVariantId?: Record<string, number>
): PrintableLabelItem[] {
  return variants.map((v) => ({
    variantId: v.id,
    modelName: v.modelName,
    colorName: v.colorName,
    barcode: v.barcode,
    sku: v.sku,
    price: v.price,
    copies: copiesByVariantId?.[v.id] ?? 1,
  }));
}

function renderLabelBitmapDataUrl(
  item: PrintableLabelItem,
  widthMm: number,
  heightMm: number,
  showPrice = true
): string {
  const pxPerMm = 11.811; // ~300 DPI
  const widthPx = Math.max(240, Math.round(widthMm * pxPerMm));
  const heightPx = Math.max(140, Math.round(heightMm * pxPerMm));

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, widthPx - 4, heightPx - 4);

  // Header brand + optional price
  const padX = Math.round(widthPx * 0.05);
  const topPad = Math.round(heightPx * 0.08);
  const brandFontSize = Math.max(14, Math.round(heightPx * 0.085));
  const titleFontSize = Math.max(16, Math.round(heightPx * 0.105));
  const codeFontSize = Math.max(14, Math.round(heightPx * 0.095));

  ctx.fillStyle = '#a8832f';
  ctx.font = `700 ${brandFontSize}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('MIDO OPTICS', padX, topPad);

  if (showPrice && typeof item.price === 'number' && item.price > 0) {
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'right';
    ctx.fillText(`${item.price} EGP`, widthPx - padX, topPad);
  }

  // Model + Color line
  const titleY = topPad + brandFontSize + Math.round(heightPx * 0.03);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${titleFontSize}px "Cairo", "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = 'center';
  const labelTitle = `${item.modelName} · ${item.colorName}`;
  ctx.fillText(labelTitle, widthPx / 2, titleY, widthPx - padX * 2);

  // Scannable Code 128 barcode
  const barcodeCanvas = document.createElement('canvas');
  renderCode128ToCanvas(barcodeCanvas, item.barcode, {
    width: Math.max(2, Math.round(widthPx / 240)),
    height: Math.max(40, Math.round(heightPx * 0.38)),
    margin: 4,
    displayValue: false,
  });

  const barcodeTop = titleY + titleFontSize + Math.round(heightPx * 0.04);
  const maxBarcodeH = Math.max(40, heightPx - barcodeTop - codeFontSize - Math.round(heightPx * 0.12));
  const maxBarcodeW = widthPx - padX * 2;
  const ratio = Math.min(maxBarcodeW / barcodeCanvas.width, maxBarcodeH / barcodeCanvas.height);
  const drawW = Math.round(barcodeCanvas.width * ratio);
  const drawH = Math.round(barcodeCanvas.height * ratio);
  const drawX = Math.round((widthPx - drawW) / 2);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(barcodeCanvas, drawX, barcodeTop, drawW, drawH);

  // Barcode value below barcode
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${codeFontSize}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(item.barcode, widthPx / 2, barcodeTop + drawH + Math.round(heightPx * 0.025));

  return canvas.toDataURL('image/png');
}

export function buildBarcodeLabelsPdf(params: {
  items: PrintableLabelItem[];
  preset: InvLabelPreset;
  labelWidthMm: number;
  labelHeightMm: number;
  showPrice?: boolean;
}): { pdf: jsPDF; filename: string; pageCount: number; labelCount: number } {
  const expanded = expandPrintableLabels(params.items);
  const dims = getLabelPresetDimensions(params.preset, params.labelWidthMm, params.labelHeightMm);
  const showPrice = params.showPrice ?? true;

  if (params.preset === 'a4_grid') {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const layout = computeA4GridLayout(expanded.length, dims.widthMm, dims.heightMm);
    const totalPages = Math.max(1, Math.ceil(expanded.length / layout.perPage));

    for (let p = 1; p < totalPages; p++) {
      pdf.addPage('a4', 'portrait');
    }

    expanded.forEach((item, index) => {
      const place = layout.placements[index];
      pdf.setPage(place.pageIndex + 1);
      const dataUrl = renderLabelBitmapDataUrl(item, dims.widthMm, dims.heightMm, showPrice);
      if (dataUrl) {
        pdf.addImage(dataUrl, 'PNG', place.xMm, place.yMm, place.widthMm, place.heightMm);
      }
    });

    return {
      pdf,
      filename: `mido-optics-labels-a4-${new Date().toISOString().slice(0, 10)}.pdf`,
      pageCount: totalPages,
      labelCount: expanded.length,
    };
  }

  // Thermal label printer: 1 label per page matching exact label dimensions
  const orientation = dims.widthMm >= dims.heightMm ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [dims.widthMm, dims.heightMm],
  });

  expanded.forEach((item, index) => {
    if (index > 0) {
      pdf.addPage([dims.widthMm, dims.heightMm], orientation);
    }
    const dataUrl = renderLabelBitmapDataUrl(item, dims.widthMm, dims.heightMm, showPrice);
    if (dataUrl) {
      pdf.addImage(dataUrl, 'PNG', 0, 0, dims.widthMm, dims.heightMm);
    }
  });

  return {
    pdf,
    filename: `mido-optics-labels-${dims.widthMm}x${dims.heightMm}mm-${new Date().toISOString().slice(0, 10)}.pdf`,
    pageCount: Math.max(1, expanded.length),
    labelCount: expanded.length,
  };
}

export function downloadBarcodeLabelsPdf(params: {
  items: PrintableLabelItem[];
  preset: InvLabelPreset;
  labelWidthMm: number;
  labelHeightMm: number;
  showPrice?: boolean;
}): { filename: string; pageCount: number; labelCount: number } {
  const built = buildBarcodeLabelsPdf(params);
  built.pdf.save(built.filename);
  return {
    filename: built.filename,
    pageCount: built.pageCount,
    labelCount: built.labelCount,
  };
}

export function openBarcodeLabelsPrintWindow(params: {
  items: PrintableLabelItem[];
  preset: InvLabelPreset;
  labelWidthMm: number;
  labelHeightMm: number;
  showPrice?: boolean;
}): boolean {
  const built = buildBarcodeLabelsPdf(params);
  const blobUrl = built.pdf.output('bloburl');
  const link = document.createElement('a');
  link.href = String(blobUrl);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.click();
  return true;
}
