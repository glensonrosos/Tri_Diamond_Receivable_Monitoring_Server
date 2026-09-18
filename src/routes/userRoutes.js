import express from 'express';
import {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  resetPassword,
  toggleUserStatus,
  toggleEmailNotifications
} from '../controllers/userController.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';

const router = express.Router();

router.use(authenticateToken);
router.use(requireRole('Admin'));

router.get('/', getAllUsers);
router.get('/:id', getUserById);
router.post('/', createUser);
router.put('/:id', updateUser);
router.delete('/:id', deleteUser);
router.post('/:id/reset-password', resetPassword);
router.patch('/:id/toggle-status', toggleUserStatus);
router.patch('/:id/toggle-email', toggleEmailNotifications);

export default router;
