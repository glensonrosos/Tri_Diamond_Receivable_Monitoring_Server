import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleAuth.js';
import { notifyReady, testEmail, listLogs, clearLogs } from '../controllers/notificationController.js';

const router = Router();

// All routes require Admin
router.post('/notify-ready', authenticateToken, requireRole('Admin'), notifyReady);
router.post('/test', authenticateToken, requireRole('Admin'), testEmail);
router.get('/logs', authenticateToken, requireRole('Admin'), listLogs);
router.delete('/logs', authenticateToken, requireRole('Admin'), clearLogs);

export default router;
