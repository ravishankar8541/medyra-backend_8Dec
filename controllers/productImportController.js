const Product = require('../models/Product');

const numericFields = [
  ['mrp', 'MRP', true],
  ['taxRate', 'GST (%)', true],
  ['sellingPrice', 'Selling Price'],
  ['costPrice', 'Cost Price'],
  ['minStock', 'Min Stock Level'],
  ['maxStock', 'Max Stock Level'],
];

function prepareProduct({ row, values }, userId) {
  const getText = (key) => String(values[key] ?? '').trim();
  const sku = getText('sku');
  const name = getText('name');
  const category = getText('category');
  const productType = getText('productType').toLowerCase() || 'batch';
  const errors = [];

  if (!name) errors.push('Product Name is required');
  if (!sku) errors.push('SKU is required');
  if (!category) errors.push('Category is required');
  if (!['batch', 'non-batch'].includes(productType)) errors.push('Use batch or non-batch for Product Type');

  const numbers = {};
  for (const [key, label, required] of numericFields) {
    const input = getText(key);
    const value = Number(input);
    const invalidStock = ['minStock', 'maxStock'].includes(key) && !Number.isSafeInteger(value);
    if ((!input && required) || !Number.isFinite(value) || value < 0 || invalidStock || (key === 'taxRate' && value > 100)) {
      errors.push(`${label} needs a valid ${key === 'taxRate' ? 'number from 0 to 100' : invalidStock ? 'whole number' : 'non-negative number'}`);
    }
    numbers[key] = value;
  }

  const data = {
    name, sku, category, productType,
    subCategory: getText('subCategory'),
    brand: getText('brand'),
    manufacturer: getText('manufacturer'),
    hsnCode: getText('hsnCode'),
    unit: getText('unit') || 'Pcs',
    minStock: numbers.minStock,
    maxStock: numbers.maxStock,
    pricing: {
      mrp: numbers.mrp,
      costPrice: numbers.costPrice,
      sellingPrice: numbers.sellingPrice,
      taxRate: numbers.taxRate,
    },
    createdBy: userId,
  };
  return { row, data, errors };
}

exports.importProducts = async (req, res, next) => {
  try {
    const { rows, preview } = req.body;
    if (!Array.isArray(rows) || !rows.length || rows.length > (preview === true ? 1000 : 100) ||
        rows.some((entry) => !Number.isSafeInteger(entry?.row) || entry.row < 2 ||
          !entry.values || typeof entry.values !== 'object' || Array.isArray(entry.values) ||
          Object.values(entry.values).some((value) => value != null && !['number', 'string', 'boolean'].includes(typeof value)))) {
      return res.status(400).json({ message: 'Invalid product import rows.' });
    }

    const products = rows.map((entry) => prepareProduct(entry, req.user?.id));
    const skus = products.map(({ data }) => data.sku).filter(Boolean);
    const existing = new Set((await Product.find({ sku: { $in: skus } }).distinct('sku')));
    const seen = new Set();
    for (const { data: { sku }, errors } of products) {
      if (existing.has(sku)) errors.push('SKU already exists');
      else if (sku && seen.has(sku)) errors.push('Duplicate SKU in the spreadsheet');
      if (sku && !errors.length) seen.add(sku);
    }

    const results = [];
    // Use save so every product runs the same stock and status hooks as manual creation.
    const batchSize = preview === true ? products.length : 10;
    for (let start = 0; start < products.length; start += batchSize) {
      const batch = await Promise.all(products.slice(start, start + batchSize).map(async ({ row, data, errors }) => {
        if (errors.length) return { row, status: 'error', message: errors.join('. ') };
        if (preview === true) return { row, status: 'ready' };
        try {
          await new Product(data).save();
          return { row, status: 'imported' };
        } catch (error) {
          return { row, status: 'error', message: error.code === 11000 ? 'SKU already exists' : 'Save could not be confirmed. Check the SKU before retrying.' };
        }
      }));
      results.push(...batch);
    }
    return res.json({ results });
  } catch (error) {
    next(error);
  }
};
