import express from 'express';
import {
  getAllDeductions,
  getDeductionsByBuyer,
  getDeductionById,
  createDeduction,
  updateDeduction,
  deleteDeduction,
  toggleDeductionStatus
} from '../controllers/deductionController.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';

const router = express.Router();

router.use(authenticateToken);

router.get('/', getAllDeductions);
router.get('/buyer/:buyerId', getDeductionsByBuyer);
router.get('/:id', getDeductionById);

router.use(requireRole('Admin'));

router.post('/', createDeduction);
router.put('/:id', updateDeduction);
router.delete('/:id', deleteDeduction);
router.patch('/:id/toggle-status', toggleDeductionStatus);

export default router;
