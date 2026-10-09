import express from 'express';
import {
  getAllTerms,
  createTerm,
  updateTerm,
  toggleTermStatus,
  deleteTerm
} from '../controllers/termController.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';

const router = express.Router();

router.use(authenticateToken);
router.get('/', getAllTerms);

router.use(requireRole('Admin'));
router.post('/', createTerm);
router.put('/:id', updateTerm);
router.patch('/:id/toggle-status', toggleTermStatus);
router.delete('/:id', deleteTerm);

export default router;
