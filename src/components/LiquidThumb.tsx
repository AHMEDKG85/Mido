import React, { useEffect, useRef } from 'react';
import { attachLens } from './lensEffect';

export interface LiquidThumbProps {
  className?: string;
  items?: string;
  pad?: number;
  count?: number;
  index: number;
}

export const LiquidThumb: React.FC<LiquidThumbProps> = ({
  className = '',
  items = 'button',
  pad = 0,
  count,
  index,
}) => {
  const thumbRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    return attachLens(thumbRef.current);
  }, []);

  const safeIndex = Number.isFinite(index) ? index : -1;
  const isVisible = safeIndex >= 0;

  let slotCount = typeof count === 'number' && count > 0 ? count : 4;
  if (!count && thumbRef.current?.parentElement && items) {
    const matched = thumbRef.current.parentElement.querySelectorAll(items).length;
    if (matched > 0) slotCount = matched;
  }

  const clampedIndex = Math.max(0, Math.min(slotCount - 1, safeIndex));
  const widthCss =
    pad > 0
      ? `calc((100% - ${pad * 2}px) / ${slotCount})`
      : `calc(100% / ${slotCount})`;
  const startCss =
    pad > 0
      ? `calc(${pad}px + ((100% - ${pad * 2}px) / ${slotCount}) * ${clampedIndex})`
      : `calc((100% / ${slotCount}) * ${clampedIndex})`;

  return (
    <span
      ref={thumbRef}
      aria-hidden="true"
      className={className}
      style={{
        opacity: isVisible ? 1 : 0,
        width: widthCss,
        insetInlineStart: startCss,
      }}
    />
  );
};
