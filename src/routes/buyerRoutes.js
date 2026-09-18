import express from 'express';
import {
  getAllBuyers,
  getBuyerById,
  createBuyer,
  updateBuyer,
  deleteBuyer,
  toggleBuyerStatus
} from '../controllers/buyerController.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';

const router = express.Router();

router.use(authenticateToken);

router.get('/', getAllBuyers);
router.get('/:id', getBuyerById);

router.use(requireRole('Admin'));

router.post('/', createBuyer);
router.put('/:id', updateBuyer);
router.delete('/:id', deleteBuyer);
router.patch('/:id/toggle-status', toggleBuyerStatus);

export default router;
