const test = require('node:test');
const assert = require('node:assert/strict');
const { remainingQuantities, validateQuantities } = require('../utils/proformaInvoiceQuantities');

const line = (productId, quantity) => ({ productId, quantity });
const proforma = { items: ['a', 'b', 'c', 'd', 'e'].map(id => line(id, 5)), freight: 100 };

test('a five-product proforma can be billed two products at a time', () => {
  const first = [line('a', 5), line('b', 2)];
  const second = [line('c', 5), line('d', 5)];
  validateQuantities(first, remainingQuantities(proforma, []));
  const afterFirst = remainingQuantities(proforma, [{ items: first }]);
  validateQuantities(second, afterFirst);
  const afterSecond = remainingQuantities(proforma, [{ items: first }, { items: second }]);
  assert.equal(afterSecond.get('e'), 5);
  assert.equal(afterSecond.get('b'), 3);
  assert.throws(() => validateQuantities([line('a', 1)], afterSecond), /remaining proforma quantity/);
  assert.throws(() => validateQuantities([line('outside', 1)], afterSecond), /line from this proforma/);
  assert.throws(() => validateQuantities([line('b', 2), line('b', 2)], afterSecond), /remaining proforma quantity/);
});

test('empty invoices and repeated proforma charges are rejected', () => {
  const freight = { description: 'Freight / Shipping Charges', freight: true, quantity: 1 };
  const remaining = remainingQuantities(proforma, [{ items: [line('a', 1), freight] }]);
  assert.throws(() => validateQuantities([], remaining), /at least one/);
  assert.throws(() => validateQuantities([line('b', 1), freight], remaining), /remaining proforma quantity/);
});
