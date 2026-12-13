export interface CartLine {
  productId: string;
  variantId: string;
  quantity: number;
  productName: string;
  colorName: string;
  colorHex: string;
  imageUrl: string;
  unitPrice: number;
  stockSnapshot: number;
}

export function cartLineKey(line: Pick<CartLine, 'productId' | 'variantId'>): string {
  return `${line.productId}::${line.variantId}`;
}

export function addCartLine(cart: CartLine[], incoming: CartLine): CartLine[] {
  const maxStock = Math.max(0, Math.floor(incoming.stockSnapshot || 0));
  if (maxStock < 1) return cart;

  const incomingKey = cartLineKey(incoming);
  const existingIdx = cart.findIndex((item) => cartLineKey(item) === incomingKey);
  const clampedAdd = Math.max(1, Math.floor(incoming.quantity || 1));

  if (existingIdx === -1) {
    return [
      ...cart,
      {
        ...incoming,
        quantity: Math.min(maxStock, clampedAdd),
        stockSnapshot: maxStock,
      },
    ];
  }

  return cart.map((item, idx) => {
    if (idx !== existingIdx) return item;
    const limit = Math.max(1, Math.min(maxStock, item.stockSnapshot || maxStock));
    return {
      ...item,
      ...incoming,
      stockSnapshot: maxStock,
      quantity: Math.min(limit, item.quantity + clampedAdd),
    };
  });
}

export function setCartQuantity(
  cart: CartLine[],
  key: string,
  nextQuantity: number
): CartLine[] {
  const qty = Math.floor(nextQuantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return cart.filter((item) => cartLineKey(item) !== key);
  }
  return cart.map((item) => {
    if (cartLineKey(item) !== key) return item;
    const limit = Math.max(1, Math.floor(item.stockSnapshot || 1));
    return {
      ...item,
      quantity: Math.min(limit, qty),
    };
  });
}

export function calculateCart(cart: CartLine[]): {
  subtotal: number;
  deposit: number;
  balance: number;
} {
  const rawSubtotal = cart.reduce((sum, line) => {
    const price = Number.isFinite(line.unitPrice) ? Math.max(0, line.unitPrice) : 0;
    const qty = Number.isFinite(line.quantity) ? Math.max(0, Math.floor(line.quantity)) : 0;
    return sum + price * qty;
  }, 0);

  const subtotal = Math.round(rawSubtotal * 100) / 100;
  const deposit = Math.round(subtotal * 0.3);
  const balance = Math.max(0, Math.round((subtotal - deposit) * 100) / 100);
  return { subtotal, deposit, balance };
}

export function egyptianPhone(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/[\s\-()]+/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2).replace(/\D/g, '')}`;
  }
  if (cleaned.startsWith('+')) {
    return `+${cleaned.slice(1).replace(/\D/g, '')}`;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('20') && digits.length >= 11) {
    return `+${digits}`;
  }
  if (digits.startsWith('01') && digits.length === 11) {
    return `+20${digits.slice(1)}`;
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return `+20${digits}`;
  }
  return `+${digits}`;
}

export function formatEgp(amount: number, locale: 'ar' | 'en' = 'ar'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (locale === 'ar') {
    const formatted = safe.toLocaleString('ar-EG', { maximumFractionDigits: 2 });
    return `${formatted} ج.م`;
  }
  const formatted = safe.toLocaleString('en-EG', { maximumFractionDigits: 2 });
  return `EGP ${formatted}`;
}
