export interface GenieMenuOptions {
  durationMs?: number;
  expressive?: boolean;
  silky?: boolean;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function animateGenieMenu(
  element: HTMLElement | null,
  triggerEl: HTMLElement | null | undefined,
  direction: 'open' | 'close',
  options: GenieMenuOptions = {}
): Animation | null {
  if (!element || typeof element.animate !== 'function' || prefersReducedMotion()) {
    return null;
  }

  const duration = Math.max(160, Math.min(1200, options.durationMs ?? 520));
  const elRect = element.getBoundingClientRect();
  const trigRect = triggerEl?.getBoundingClientRect();

  let dx = 0;
  let dy = options.expressive ? 16 : 10;
  let startScaleX = 0.92;
  let startScaleY = 0.92;

  if (trigRect && elRect.width > 0 && elRect.height > 0) {
    const trigCenterX = trigRect.left + trigRect.width / 2;
    const trigCenterY = trigRect.top + trigRect.height / 2;
    const elCenterX = elRect.left + elRect.width / 2;
    const elCenterY = elRect.top + elRect.height / 2;
    dx = Math.max(-240, Math.min(240, trigCenterX - elCenterX));
    dy = Math.max(-240, Math.min(240, trigCenterY - elCenterY));
    startScaleX = Math.max(0.24, Math.min(0.95, trigRect.width / elRect.width));
    startScaleY = Math.max(0.24, Math.min(0.95, trigRect.height / elRect.height));
  }

  const collapsedTransform = `translate3d(${dx * 0.42}px, ${dy * 0.42}px, 0) scale(${startScaleX}, ${startScaleY})`;
  const openTransform = 'translate3d(0, 0, 0) scale(1, 1)';

  const keyframes: Keyframe[] =
    direction === 'open'
      ? [
          { opacity: 0, transform: collapsedTransform },
          ...(options.silky
            ? [{ opacity: 1, transform: 'translate3d(0, 0, 0) scale(1.01, 1.01)', offset: 0.72 }]
            : []),
          { opacity: 1, transform: openTransform },
        ]
      : [
          { opacity: 1, transform: openTransform },
          { opacity: 0, transform: collapsedTransform },
        ];

  try {
    return element.animate(keyframes, {
      duration,
      easing:
        direction === 'open'
          ? 'cubic-bezier(0.22, 1, 0.36, 1)'
          : 'cubic-bezier(0.4, 0, 0.75, 0.6)',
      fill: 'both',
    });
  } catch {
    return null;
  }
}

export function attachLens(thumbEl: HTMLElement | null): () => void {
  if (!thumbEl || typeof window === 'undefined') {
    return () => {};
  }
  const container = thumbEl.parentElement;
  if (!container) {
    return () => {};
  }

  let pressTimer: number | null = null;
  let lensTimer: number | null = null;

  const activateLens = () => {
    thumbEl.classList.add('is-lens', 'is-pressed');
    if (pressTimer !== null) window.clearTimeout(pressTimer);
    if (lensTimer !== null) window.clearTimeout(lensTimer);
    pressTimer = window.setTimeout(() => {
      thumbEl.classList.remove('is-pressed');
    }, 220);
    lensTimer = window.setTimeout(() => {
      thumbEl.classList.remove('is-lens');
    }, 460);
  };

  const onPointerDown = () => activateLens();
  const onClick = () => activateLens();

  container.addEventListener('pointerdown', onPointerDown, { passive: true });
  container.addEventListener('click', onClick, { passive: true });

  return () => {
    if (pressTimer !== null) window.clearTimeout(pressTimer);
    if (lensTimer !== null) window.clearTimeout(lensTimer);
    container.removeEventListener('pointerdown', onPointerDown);
    container.removeEventListener('click', onClick);
    thumbEl.classList.remove('is-lens', 'is-pressed');
  };
}
