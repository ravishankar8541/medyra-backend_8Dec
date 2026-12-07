const PurchaseOrder = require('../models/PurchaseOrder');
const Lead = require('../models/Lead');

async function getStockOverview(products) {
  if (!products.length) return {};

  const ids = products.map(product => product._id);
  const skus = new Map(products.filter(product => product.sku)
    .map(product => [product.sku, String(product._id)]));
  const totals = Object.fromEntries(ids.map(id => [String(id), {
    confirmed: 0, ordered: 0, received: 0, pending: 0
  }]));

  const [orders, leads] = await Promise.all([
    PurchaseOrder.find({
      status: { $ne: 'cancelled' },
      $or: [
        { 'items.productId': { $in: ids } },
        { 'items.product': { $in: ids.map(String) } },
        { 'items.sku': { $in: [...skus.keys()] } }
      ]
    }).select('items.productId items.product items.sku items.quantity items.receivedQty').lean(),
    Lead.find({
      status: { $in: ['order_confirmed', 'payment_pending'] },
      $or: [
        { 'proformas.items.productId': { $in: ids } },
        { 'proforma.items.productId': { $in: ids } }
      ]
    }).select([
      'proformas.items.productId', 'proformas.items.quantity',
      'proformas.isLatest', 'proformas.convertedToInvoice',
      'proforma.items.productId', 'proforma.items.quantity',
      'proforma.isLatest', 'proforma.convertedToInvoice'
    ].join(' ')).lean()
  ]);

  for (const order of orders) {
    for (const line of order.items) {
      const legacyId = /^[a-f\d]{24}$/i.test(line.product || '') ? line.product : null;
      const total = totals[line.productId || legacyId || skus.get(line.sku)];
      if (!total) continue;
      const ordered = Number(line.quantity) || 0;
      const received = Number(line.receivedQty) || 0;
      total.ordered += ordered;
      total.received += received;
      total.pending += Math.max(0, ordered - received);
    }
  }

  for (const lead of leads) {
    const proformas = lead.proformas?.length ? lead.proformas : [lead.proforma];
    for (const proforma of proformas) {
      if (!proforma || proforma.isLatest === false || proforma.convertedToInvoice) continue;
      for (const line of proforma.items || []) {
        const total = totals[line.productId];
        if (total) total.confirmed += Math.max(0, Number(line.quantity) || 0);
      }
    }
  }

  return totals;
}

module.exports = getStockOverview;
