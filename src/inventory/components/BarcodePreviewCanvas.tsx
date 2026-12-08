import React, { useEffect, useRef } from 'react';
import { renderCode128ToCanvas } from '../lib/barcode';

interface BarcodePreviewCanvasProps {
  value: string;
  height?: number;
  width?: number;
  displayValue?: boolean;
  className?: string;
}

export const BarcodePreviewCanvas: React.FC<BarcodePreviewCanvasProps> = ({
  value,
  height = 38,
  width = 1.6,
  displayValue = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    try {
      renderCode128ToCanvas(canvasRef.current, value, {
        width,
        height,
        displayValue,
        margin: 4,
      });
    } catch {
      // ignore invalid barcode render
    }
  }, [value, width, height, displayValue]);

  return (
    <canvas
      ref={canvasRef}
      className={`max-w-full bg-white rounded-lg border border-slate-200 dark:border-slate-700 ${className}`}
    />
  );
};
