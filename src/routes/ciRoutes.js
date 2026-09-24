import express from 'express';
import {
  getAllCIs,
  getCIById,
  createCI,
  updateCI,
  deleteCI,
  getPendingDeductions
} from '../controllers/ciController.js';
import {
  updateLogistics,
  getPOAmountHistory
} from '../controllers/logisticsController.js';
import {
  initializeAccounting,
  updateAccounting,
  getAccountingHistory
} from '../controllers/accountingController.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';

const router = express.Router();

router.use(authenticateToken);

router.get('/', getAllCIs);
router.get('/pending-deductions', getPendingDeductions);
router.get('/:id', getCIById);
router.post('/', requireRole('Admin', 'Logistics'), createCI);
router.put('/:id', updateCI);
router.delete('/:id', requireRole('Admin'), deleteCI);

// Logistics routes
router.put('/:id/logistics', requireRole('Admin', 'Logistics'), updateLogistics);
router.get('/:id/po-amount-history', getPOAmountHistory);

// Accounting routes
router.post('/:id/accounting/initialize', initializeAccounting);
router.put('/:id/accounting', requireRole('Admin', 'Accounting'), updateAccounting);
router.get('/:id/accounting/history', getAccountingHistory);

export default router;
