const Product = require('../models/Product');
const StockEntry = require('../models/StockEntry');
const CashTransaction = require('../models/CashTransaction');
const asyncHandler = require('../utils/asyncHandler');
const { writeAudit } = require('../utils/audit');
const { dateRangeFromQuery } = require('../utils/dateRange');

const listStock = asyncHandler(async (req, res) => {
  const { from, to, product, page = 1, limit = 100 } = req.query;
  const filter = {};
  if (from || to) {
    const { start, end } = dateRangeFromQuery(from, to);
    filter.date = { $gte: start, $lt: end };
  }
  if (product) filter.product = product;

  const pageNum = Math.max(Number(page) || 1, 1);
  const pageSize = Math.min(Math.max(Number(limit) || 100, 1), 500);

  const [entries, total] = await Promise.all([
    StockEntry.find(filter)
      .populate('employee', 'name role')
      .populate('product', 'unit')
      .sort({ date: -1 })
      .skip((pageNum - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    StockEntry.countDocuments(filter),
  ]);

  res.json({ entries, total, page: pageNum, pages: Math.ceil(total / pageSize) });
});

const addStock = asyncHandler(async (req, res) => {
  const { product: productId, quantity, unitCost, supplier, note, paid, date } = req.body;

  const product = await Product.findById(productId);
  if (!product || !product.isActive) return res.status(404).json({ message: 'Active product not found' });

  const qty = Number(quantity);
  const cost = Number(unitCost);
  if (!qty || qty < 1) return res.status(422).json({ message: 'Quantity must be at least 1' });
  if (cost < 0) return res.status(422).json({ message: 'Unit cost cannot be negative' });

  const previousQty = product.stockQty;
  const previousCost = product.costPrice;
  const newQty = previousQty + qty;
  const totalCost = Number((qty * cost).toFixed(2));
  product.stockQty = newQty;
  product.costPrice = newQty > 0
    ? Number(((previousQty * previousCost + qty * cost) / newQty).toFixed(2))
    : cost;
  await product.save();

  let entry;
  try {
    entry = await StockEntry.create({
      product: product._id,
      productName: product.name,
      unit: product.unit || 'pcs',
      quantity: qty,
      unitCost: cost,
      totalCost,
      supplier,
      note,
      paid: paid !== false,
      paymentMethod: 'cash',
      employee: req.user._id,
      date: date ? new Date(date) : new Date(),
    });

    if (paid !== false && totalCost > 0) {
      await CashTransaction.create({
        type: 'out',
        amount: totalCost,
        source: 'stock',
        reference: entry._id,
        referenceModel: 'StockEntry',
        description: `Stock purchase: ${product.name} x ${qty}`,
        paymentMethod: 'cash',
        employee: req.user._id,
        date: entry.date,
      });
    }
  } catch (error) {
    if (entry) {
      await CashTransaction.deleteMany({ reference: entry._id, referenceModel: 'StockEntry' });
      await StockEntry.deleteOne({ _id: entry._id });
    }
    product.stockQty = previousQty;
    product.costPrice = previousCost;
    await product.save();
    throw error;
  }

  await writeAudit(req, {
    action: 'STOCK_IN',
    entity: 'StockEntry',
    entityId: entry._id,
    description: `Added ${qty} ${product.unit} of ${product.name} at ${cost} each`,
    meta: { supplier, totalCost, paid: paid !== false },
  });

  res.status(201).json({ entry, product });
});

const round2 = (value) => Number((Number(value) || 0).toFixed(2));

const linkedCash = (entryId) =>
  CashTransaction.findOne({ reference: entryId, referenceModel: 'StockEntry' });

const updateStockEntry = asyncHandler(async (req, res) => {
  const entry = await StockEntry.findById(req.params.id);
  if (!entry) return res.status(404).json({ message: 'Stock entry not found' });

  const product = await Product.findById(entry.product);
  if (!product) return res.status(404).json({ message: 'Product not found' });

  const qty = req.body.quantity !== undefined ? Number(req.body.quantity) : entry.quantity;
  const cost = req.body.unitCost !== undefined ? Number(req.body.unitCost) : entry.unitCost;
  if (!qty || qty < 1) return res.status(422).json({ message: 'Quantity must be at least 1' });
  if (Number.isNaN(cost) || cost < 0) return res.status(422).json({ message: 'Unit cost cannot be negative' });

  const totalCost = round2(qty * cost);
  const paid = req.body.paid !== undefined ? Boolean(req.body.paid) : entry.paid;
  const newDate = req.body.date ? new Date(req.body.date) : entry.date;

  const previousQty = product.stockQty || 0;
  const previousCost = product.costPrice || 0;
  const newStockQty = previousQty - entry.quantity + qty;
  if (newStockQty < 0) {
    return res.status(409).json({
      message: `Cannot reduce this entry because stock was already sold. Shop stock available: ${previousQty}`,
    });
  }
  const newValue = previousQty * previousCost - entry.totalCost + totalCost;
  const newCostPrice = newStockQty > 0 ? round2(newValue / newStockQty) : round2(cost);

  const cash = await linkedCash(entry._id);
  const oldEntry = {
    quantity: entry.quantity,
    unitCost: entry.unitCost,
    totalCost: entry.totalCost,
    supplier: entry.supplier,
    note: entry.note,
    paid: entry.paid,
    date: entry.date,
  };
  const oldCash = cash ? cash.toObject() : null;

  try {
    entry.quantity = qty;
    entry.unitCost = cost;
    entry.totalCost = totalCost;
    if (req.body.supplier !== undefined) entry.supplier = req.body.supplier;
    if (req.body.note !== undefined) entry.note = req.body.note;
    entry.paid = paid;
    entry.date = newDate;
    await entry.save();

    if (paid && totalCost > 0) {
      if (cash) {
        cash.amount = totalCost;
        cash.date = newDate;
        cash.description = `Stock purchase: ${product.name} x ${qty}`;
        await cash.save();
      } else {
        await CashTransaction.create({
          type: 'out',
          amount: totalCost,
          source: 'stock',
          reference: entry._id,
          referenceModel: 'StockEntry',
          description: `Stock purchase: ${product.name} x ${qty}`,
          paymentMethod: 'cash',
          employee: req.user._id,
          date: newDate,
        });
      }
    } else if (cash) {
      await cash.deleteOne();
    }

    product.stockQty = newStockQty;
    product.costPrice = newCostPrice;
    await product.save();
  } catch (error) {
    try {
      Object.assign(entry, oldEntry);
      await entry.save();
      const currentCash = await linkedCash(entry._id);
      if (oldCash && !currentCash) {
        await CashTransaction.create(oldCash);
      } else if (!oldCash && currentCash) {
        await currentCash.deleteOne();
      } else if (oldCash && currentCash) {
        Object.assign(currentCash, oldCash);
        await currentCash.save();
      }
      product.stockQty = previousQty;
      product.costPrice = previousCost;
      await product.save();
    } catch (restoreError) {
      // best-effort restore
    }
    throw error;
  }

  await writeAudit(req, {
    action: 'STOCK_UPDATE',
    entity: 'StockEntry',
    entityId: entry._id,
    description: `Updated stock entry for ${entry.productName} to ${qty} at ${cost} each`,
    meta: { totalCost, paid },
  });

  res.json({ entry, product });
});

const deleteStockEntry = asyncHandler(async (req, res) => {
  const entry = await StockEntry.findById(req.params.id);
  if (!entry) return res.status(404).json({ message: 'Stock entry not found' });

  const product = await Product.findById(entry.product);
  const previousQty = product?.stockQty || 0;
  const previousCost = product?.costPrice || 0;

  if (product) {
    const newStockQty = previousQty - entry.quantity;
    if (newStockQty < 0) {
      return res.status(409).json({
        message: `Cannot delete this entry because stock was already sold. Shop stock available: ${previousQty}`,
      });
    }
    const newValue = previousQty * previousCost - entry.totalCost;
    product.stockQty = newStockQty;
    product.costPrice = newStockQty > 0 ? round2(newValue / newStockQty) : 0;
    await product.save();
  }

  const cash = await linkedCash(entry._id);
  const cashSnapshot = cash ? cash.toObject() : null;

  try {
    if (cash) await cash.deleteOne();
    await entry.deleteOne();
  } catch (error) {
    if (product) {
      product.stockQty = previousQty;
      product.costPrice = previousCost;
      await product.save();
    }
    if (cashSnapshot) await CashTransaction.create(cashSnapshot).catch(() => {});
    throw error;
  }

  await writeAudit(req, {
    action: 'STOCK_DELETE',
    entity: 'StockEntry',
    entityId: entry._id,
    description: `Deleted stock entry for ${entry.productName} (${entry.quantity} units)`,
    meta: { totalCost: entry.totalCost },
  });

  res.json({ message: 'Stock entry deleted' });
});

module.exports = { listStock, addStock, updateStockEntry, deleteStockEntry };
