const express = require('express');
const { body, param } = require('express-validator');
const {
  listSales,
  getSale,
  createSale,
  collectPayment,
  voidSale,
  updateSale,
  deleteSale,
} = require('../controllers/saleController');
const { protect, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');

const router = express.Router();
router.use(protect);

router.get('/', listSales);
router.get('/:id', param('id').isMongoId(), validate, getSale);

router.post(
  '/',
  body('items').isArray({ min: 1 }).withMessage('Add at least one product'),
  body('items.*.product').isMongoId().withMessage('Invalid product'),
  body('items.*.quantity').isFloat({ gt: 0 }).withMessage('Quantity must be greater than 0'),
  body('items.*.unitPrice').isFloat({ min: 0 }).withMessage('Selling price must be valid'),
  validate,
  createSale
);

router.post(
  '/:id/payments',
  authorize('admin'),
  param('id').isMongoId(),
  body('amount').isFloat({ min: 0.01 }).withMessage('Payment amount must be greater than zero'),
  validate,
  collectPayment
);

router.post('/:id/void', authorize('admin'), param('id').isMongoId(), validate, voidSale);
router.put(
  '/:id',
  authorize('admin'),
  param('id').isMongoId(),
  body('customer.name').optional().trim().isLength({ min: 2 }).withMessage('Customer name is too short'),
  validate,
  updateSale
);
router.delete('/:id', authorize('admin'), param('id').isMongoId(), validate, deleteSale);

module.exports = router;
