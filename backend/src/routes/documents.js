import express from 'express';
import Document from '../models/Document.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import fs from 'fs';
import path from 'path';

const router = express.Router();
router.use(protect, requireFeature('documents'));

// @route   GET /api/documents/pending
// @desc    Listar documentos aguardando validação
router.get('/pending', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'agent', 'analyst', 'representative'), async (req, res) => {
    try {
        const query = {
            isVerified: false,
            $or: [
                { rejectionReason: { $exists: false } },
                { rejectionReason: null },
                { rejectionReason: '' }
            ]
        };

        const instId = req.institutionId || req.user.institution?._id || req.user.institution || req.user.activeInstitution;
        if (instId && req.user.role !== 'super_admin') {
            query.institution = instId;
        } else if (req.user.role !== 'super_admin') {
            return res.status(403).json({ success: false, message: 'Instituição não identificada' });
        }

        const documents = await Document.find(query)
            .populate('client', 'name email phone identityDocument')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();

        res.json({ success: true, data: documents });
    } catch (error) {
        console.error('Erro ao buscar documentos pendentes:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   PUT /api/documents/:id/verify
// @desc    Aprovar ou rejeitar documento
router.put('/:id/verify', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'agent', 'analyst', 'representative'), auditAction('Document', 'verify', 'medium'), async (req, res) => {
    try {
        const { status, reason, notes } = req.body; // status: 'approved' | 'rejected'
        const isApproved = status === 'approved';

        const document = await Document.findById(req.params.id).populate('client');
        if (!document) {
            return res.status(404).json({ success: false, message: 'Documento não encontrado' });
        }

        const currentInstId = (req.institutionId || req.user.institution?._id || req.user.institution || '').toString();
        const docInstId = (document.institution?._id || document.institution || document.client?.institution || '').toString();
        if (req.user.role !== 'super_admin' && (!docInstId || docInstId !== currentInstId)) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este documento' });
        }

        document.isVerified = isApproved;
        document.verifiedBy = req.user._id;
        document.verifiedAt = new Date();
        document.rejectionReason = isApproved ? null : (reason || 'Documento não em conformidade');
        document.notes = notes;

        await document.save();

        // Se todos os documentos obrigatórios estiverem validados, marcar cliente como verificado
        if (document.client?._id && isApproved) {
            const REQUIRED_DOC_TYPES = ['identity_card', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
            const verifiedDocs = await Document.find({
                client: document.client._id,
                type: { $in: REQUIRED_DOC_TYPES },
                isVerified: true
            });
            const verifiedTypeSet = new Set(verifiedDocs.map(d => d.type));
            const allVerified = REQUIRED_DOC_TYPES.every(t => verifiedTypeSet.has(t));
            if (allVerified) {
                await User.findByIdAndUpdate(document.client._id, { isVerified: true, onboardingStatus: 'verified' });
            }
        }

        // Notificar o cliente se o cliente existir
        if (document.client?._id) {
            await Notification.create({
                user: document.client._id,
                institution: document.institution,
                type: 'document_update',
                title: isApproved ? 'Documento Aprovado' : 'Documento Rejeitado',
                message: isApproved
                    ? `Seu documento (${document.type}) foi validado com sucesso.`
                    : `Seu documento (${document.type}) foi rejeitado. Motivo: ${reason || 'Não especificado'}`,
                metadata: { documentId: document._id, type: document.type }
            }).catch(err => console.error('Erro ao criar notificação:', err));
        }

        res.json({ success: true, message: `Documento ${isApproved ? 'aprovado' : 'rejeitado'} com sucesso`, data: document });
    } catch (error) {
        console.error('Erro ao verificar documento:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Helper para resolver e confinar ficheiros dentro de uploads/
const resolveSafeUploadPath = (fileUrl) => {
    if (!fileUrl || typeof fileUrl !== 'string') return null;
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const cleaned = fileUrl.replace(/^\/+/, '');
    const candidates = [
        path.resolve(process.cwd(), cleaned),
        path.resolve(fileUrl)
    ];
    for (const candidate of candidates) {
        if ((candidate.startsWith(uploadsRoot + path.sep) || candidate === uploadsRoot) && fs.existsSync(candidate)) {
            return candidate;
        }
    }
    return null;
};

// @route   GET /api/documents/:id/download
// @desc    Download seguro de documento
router.get('/:id/download', protect, async (req, res) => {
    try {
        const document = await Document.findById(req.params.id);
        if (!document) {
            return res.status(404).json({ success: false, message: 'Documento não encontrado' });
        }

        const currentInstId = (req.institutionId || req.user.institution?._id || req.user.institution || '').toString();
        const docInstId = (document.institution?._id || document.institution || '').toString();
        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInstitution = Boolean(docInstId && currentInstId && docInstId === currentInstId);
        const isStaff = ['owner', 'manager', 'agent', 'super_admin', 'admin', 'supervisor', 'analyst', 'representative', 'auditor'].includes(req.user.role);
        const isOwnerOfDoc = document.client && document.client.toString() === req.user._id.toString();

        if (!isSuperAdmin && (!isSameInstitution || (!isStaff && !isOwnerOfDoc))) {
            return res.status(403).json({ success: false, message: 'Sem permissão para baixar este arquivo' });
        }

        const filePath = resolveSafeUploadPath(document.fileUrl);
        if (!filePath) {
            return res.status(404).json({ success: false, message: 'Arquivo físico não encontrado no servidor' });
        }

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.download(filePath, path.basename(document.fileName || 'documento'));
    } catch (error) {
        console.error('Erro ao baixar documento:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// @route   GET /api/documents/:id/view
// @desc    Visualizar documento no navegador
router.get('/:id/view', protect, async (req, res) => {
    try {
        const document = await Document.findById(req.params.id);
        if (!document) {
            return res.status(404).json({ success: false, message: 'Documento não encontrado' });
        }

        const currentInstId = (req.institutionId || req.user.institution?._id || req.user.institution || '').toString();
        const docInstId = (document.institution?._id || document.institution || '').toString();
        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInstitution = Boolean(docInstId && currentInstId && docInstId === currentInstId);
        const isStaff = ['owner', 'manager', 'agent', 'super_admin', 'admin', 'supervisor', 'analyst', 'representative', 'auditor'].includes(req.user.role);
        const isOwnerOfDoc = document.client && document.client.toString() === req.user._id.toString();

        if (!isSuperAdmin && (!isSameInstitution || (!isStaff && !isOwnerOfDoc))) {
            return res.status(403).json({ success: false, message: 'Sem permissão para visualizar este arquivo' });
        }

        const filePath = resolveSafeUploadPath(document.fileUrl);
        if (!filePath) {
            return res.status(404).json({ success: false, message: 'Arquivo físico não encontrado no servidor' });
        }

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(filePath);
    } catch (error) {
        console.error('Erro ao visualizar documento:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

export default router;
