const express = require('express');
const { body, param } = require('express-validator');
const { listStock, addStock, updateStockEntry, deleteStockEntry } = require('../controllers/stockController');
const { protect, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.use(protect, authorize('admin'));

router.get('/', listStock);
router.post(
  '/',
  body('product').isMongoId().withMessage('Select a product'),
  body('quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
  body('unitCost').isFloat({ min: 0 }).withMessage('Unit cost must be valid'),
  validate,
  addStock
);
router.put(
  '/:id',
  param('id').isMongoId(),
  body('quantity').optional().isInt({ min: 1 }).withMessage('Quantity must be at least 1'),
  body('unitCost').optional().isFloat({ min: 0 }).withMessage('Unit cost must be valid'),
  validate,
  updateStockEntry
);
router.delete('/:id', param('id').isMongoId(), validate, deleteStockEntry);

module.exports = router;
