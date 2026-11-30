import express from 'express';
import {
    sendMessage, scheduleMessage, getHistory, getStats, getTemplates, createTemplate
} from '../controllers/communicationController.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';

const router = express.Router();

router.use(protect, authorize('owner', 'manager', 'admin', 'supervisor', 'agent', 'collector', 'support', 'super_admin'), requireFeature('communication'));

router.post('/send', sendMessage);
router.post('/schedule', scheduleMessage);
router.get('/history', getHistory);
router.get('/stats', getStats);
router.get('/templates', getTemplates);
router.post('/templates', authorize('owner', 'manager', 'admin', 'super_admin'), createTemplate);

export default router;
