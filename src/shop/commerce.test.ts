import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCartLine,
  calculateCart,
  cartLineKey,
  egyptianPhone,
  formatEgp,
  setCartQuantity,
  type CartLine,
} from './commerce';

const sampleLine: CartLine = {
  productId: 'prod_1',
  variantId: 'var_black',
  quantity: 1,
  productName: 'نظارة تيتانيوم',
  colorName: 'أسود',
  colorHex: '#111827',
  imageUrl: '',
  unitPrice: 1000,
  stockSnapshot: 3,
};

test('addCartLine merges duplicate variants and clamps to stockSnapshot', () => {
  let cart = addCartLine([], { ...sampleLine, quantity: 2 });
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 2);

  cart = addCartLine(cart, { ...sampleLine, quantity: 5 });
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 3);

  const outOfStock = addCartLine(cart, { ...sampleLine, variantId: 'var_empty', stockSnapshot: 0 });
  assert.equal(outOfStock.length, 1);
});

test('setCartQuantity updates quantity within stock limits and removes at zero or negative', () => {
  const cart = [sampleLine];
  const key = cartLineKey(sampleLine);

  const capped = setCartQuantity(cart, key, 10);
  assert.equal(capped[0].quantity, 3);

  const removed = setCartQuantity(capped, key, 0);
  assert.equal(removed.length, 0);
});

test('calculateCart computes subtotal, 30% deposit, and remaining 70% balance accurately', () => {
  const totals = calculateCart([
    { ...sampleLine, unitPrice: 1000, quantity: 2 },
    { ...sampleLine, variantId: 'var_gold', unitPrice: 550, quantity: 1 },
  ]);
  assert.equal(totals.subtotal, 2550);
  assert.equal(totals.deposit, 765);
  assert.equal(totals.balance, 1785);
});

test('egyptianPhone normalizes Egyptian mobile formats to E.164 +20 prefix', () => {
  assert.equal(egyptianPhone('01012345678'), '+201012345678');
  assert.equal(egyptianPhone('011-2233-4455'), '+201122334455');
  assert.equal(egyptianPhone('1012345678'), '+201012345678');
  assert.equal(egyptianPhone('+20 101 234 5678'), '+201012345678');
  assert.equal(egyptianPhone('00201012345678'), '+201012345678');
  assert.equal(egyptianPhone(''), '');
});

test('formatEgp renders Arabic and English currency strings cleanly', () => {
  assert.match(formatEgp(1500, 'ar'), /ج\.م$/);
  assert.match(formatEgp(1500, 'en'), /^EGP /);
});
