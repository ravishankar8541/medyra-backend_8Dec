const productKey = item => String(item.productId?._id || item.productId || '');
const lineKey = item => item.freight ? `charge:${item.description}` : productKey(item);

function remainingQuantities(proforma, invoices) {
  const remaining = new Map();
  const add = (key, qty) => remaining.set(key, (remaining.get(key) || 0) + Number(qty || 0));
  const productByName = new Map();
  for (const item of proforma.items || []) {
    const key = productKey(item);
    const name = String(item.productName || item.description || '').trim().toLowerCase();
    if (name && !productByName.has(name)) productByName.set(name, key);
    add(key, item.quantity);
  }
  if (proforma.freight > 0) add('charge:Freight / Shipping Charges', proforma.freightQty || 1);
  if (proforma.insurance > 0) add('charge:Insurance Charges', proforma.insuranceQty || 1);
  for (const invoice of invoices) {
    for (const item of invoice.items) {
      const name = String(item.description || '').trim().toLowerCase();
      const key = lineKey(item) || productByName.get(name);
      if (key) add(key, -Number(item.quantity || 0));
    }
  }
  return remaining;
}

function validateQuantities(items, remaining) {
  const available = new Map(remaining);
  if (!items.some(item => item && !item.freight)) throw new Error('Enter a quantity for at least one proforma product.');
  for (const item of items) {
    if (!item) throw new Error('Select a line from this proforma.');
    const key = lineKey(item);
    if (!key || !available.has(key) || (item.freight && productKey(item))) {
      throw new Error('Select a line from this proforma.');
    }
    const qty = Number(item.quantity);
    if (!Number.isSafeInteger(qty) || qty <= 0) throw new Error('Quantity must be a positive whole number.');
    if (qty > available.get(key)) throw new Error(`Quantity exceeds the remaining proforma quantity (${Math.max(0, available.get(key))}).`);
    available.set(key, available.get(key) - qty);
  }
  return available;
}

module.exports = { productKey, remainingQuantities, validateQuantities };
