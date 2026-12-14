require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Product = require('../models/Product');
const { normalizeCategory } = require('../utils/productCategory');

(async () => {
  await connectDB();
  const products = await Product.find({}, { category: 1 }).lean();
  let changed = 0;
  for (const p of products) {
    const normalized = normalizeCategory(p.category);
    if ((p.category || '') !== normalized) {
      await Product.updateOne({ _id: p._id }, { $set: { category: normalized } });
      changed += 1;
      console.log(`${p._id}: "${p.category || ''}" -> "${normalized}"`);
    }
  }
  console.log(`Done. Normalized ${changed} of ${products.length} products.`);
  await mongoose.disconnect();
  process.exit(0);
})().catch(async (err) => {
  console.error(err);
  try { await mongoose.disconnect(); } catch (_) {}
  process.exit(1);
});
