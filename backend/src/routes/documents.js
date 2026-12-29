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
            .populate('client', 'name email phone identityDocument nuit isVerified identityVerification')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();

        const clientIds = Array.from(
            new Set(
                documents
                    .map(d => d.client?._id?.toString())
                    .filter(Boolean)
            )
        );

        const identityMap = new Map();
        if (clientIds.length > 0) {
            const identityDocs = await Document.find({
                client: { $in: clientIds },
                type: { $in: ['identity_card', 'identity_back', 'bi', 'selfie'] }
            })
                .select('_id client type fileName fileType isVerified rejectionReason createdAt')
                .sort({ createdAt: -1 })
                .lean();

            for (const item of identityDocs) {
                const cId = item.client?.toString();
                if (!cId) continue;
                if (!identityMap.has(cId)) {
                    identityMap.set(cId, { identityDoc: null, identityBackDoc: null, selfieDoc: null });
                }
                const entry = identityMap.get(cId);
                if ((item.type === 'identity_card' || item.type === 'bi') && !entry.identityDoc) {
                    entry.identityDoc = {
                        _id: item._id,
                        type: item.type,
                        fileName: item.fileName,
                        fileType: item.fileType,
                        isVerified: Boolean(item.isVerified),
                        rejectionReason: item.rejectionReason || null,
                        createdAt: item.createdAt
                    };
                }
                if (item.type === 'identity_back' && !entry.identityBackDoc) {
                    entry.identityBackDoc = {
                        _id: item._id,
                        type: item.type,
                        fileName: item.fileName,
                        fileType: item.fileType,
                        isVerified: Boolean(item.isVerified),
                        rejectionReason: item.rejectionReason || null,
                        createdAt: item.createdAt
                    };
                }
                if (item.type === 'selfie' && !entry.selfieDoc) {
                    entry.selfieDoc = {
                        _id: item._id,
                        type: item.type,
                        fileName: item.fileName,
                        fileType: item.fileType,
                        isVerified: Boolean(item.isVerified),
                        rejectionReason: item.rejectionReason || null,
                        createdAt: item.createdAt
                    };
                }
            }
        }

        const enrichedDocuments = documents.map(doc => {
            const cId = doc.client?._id?.toString();
            const pair = (cId && identityMap.get(cId)) || { identityDoc: null, identityBackDoc: null, selfieDoc: null };
            return {
                ...doc,
                identityComparison: pair
            };
        });

        res.json({ success: true, data: enrichedDocuments });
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

        // Sincronizar estado de validação facial (BI ↔ Selfie) no perfil do cliente
        if (document.client?._id) {
            const isIdentityType = ['identity_card', 'identity_back', 'bi', 'selfie'].includes(String(document.type || '').toLowerCase());
            if (isIdentityType) {
                if (!isApproved) {
                    const mismatchMsg = reason || 'A foto do documento ou a foto do cliente (Selfie) foi rejeitada.';
                    await User.findByIdAndUpdate(document.client._id, {
                        isVerified: false,
                        onboardingStatus: 'rejected',
                        'identityVerification.status': 'mismatch',
                        'identityVerification.mismatchReason': mismatchMsg,
                        'identityVerification.verifiedBy': req.user._id,
                        'identityVerification.verifiedAt': new Date()
                    });
                } else {
                    const [latestId, latestIdBack, latestSelfie] = await Promise.all([
                        Document.findOne({ client: document.client._id, type: { $in: ['identity_card', 'bi'] } }).sort({ createdAt: -1 }),
                        Document.findOne({ client: document.client._id, type: 'identity_back' }).sort({ createdAt: -1 }),
                        Document.findOne({ client: document.client._id, type: 'selfie' }).sort({ createdAt: -1 })
                    ]);
                    if (latestId?.isVerified && latestIdBack?.isVerified && latestSelfie?.isVerified) {
                        await User.findByIdAndUpdate(document.client._id, {
                            'identityVerification.status': 'matched',
                            'identityVerification.mismatchReason': null,
                            'identityVerification.verifiedBy': req.user._id,
                            'identityVerification.verifiedAt': new Date(),
                            'identityVerification.identityDocId': latestId._id,
                            'identityVerification.identityBackDocId': latestIdBack._id,
                            'identityVerification.selfieDocId': latestSelfie._id
                        });
                    }
                }
            }
        }

        // Se todos os documentos obrigatórios estiverem validados, marcar cliente como verificado
        if (document.client?._id && isApproved) {
            const REQUIRED_DOC_TYPES = ['identity_card', 'identity_back', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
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

// @route   PUT /api/documents/verify-identity-pair/:clientId
// @desc    Aprovar ou rejeitar em conjunto o BI e a Foto do Cliente (Selfie)
router.put('/verify-identity-pair/:clientId', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'agent', 'analyst', 'representative'), auditAction('Document', 'verify_identity_pair', 'high'), async (req, res) => {
    try {
        const { status, reason, notes, requireBoth = true } = req.body || {};
        const isApproved = status === 'approved';
        if (!['approved', 'rejected'].includes(status)) {
            return res.status(400).json({ success: false, message: 'Estado inválido. Use "approved" ou "rejected".' });
        }

        const client = await User.findById(req.params.clientId);
        if (!client) {
            return res.status(404).json({ success: false, message: 'Cliente não encontrado' });
        }

        const currentInstId = (req.institutionId || req.user.institution?._id || req.user.institution || '').toString();
        const clientInstId = (client.institution?._id || client.institution || '').toString();
        if (req.user.role !== 'super_admin' && (!clientInstId || clientInstId !== currentInstId)) {
            return res.status(403).json({ success: false, message: 'Acesso negado a cliente de outra instituição' });
        }

        const [identityDoc, identityBackDoc, selfieDoc] = await Promise.all([
            Document.findOne({ client: client._id, type: { $in: ['identity_card', 'bi'] } }).sort({ createdAt: -1 }),
            Document.findOne({ client: client._id, type: 'identity_back' }).sort({ createdAt: -1 }),
            Document.findOne({ client: client._id, type: 'selfie' }).sort({ createdAt: -1 })
        ]);

        if (!identityDoc && !identityBackDoc && !selfieDoc) {
            return res.status(400).json({
                success: false,
                message: 'O cliente ainda não submeteu frente/verso do BI nem foto de verificação (Selfie).'
            });
        }

        if (isApproved && requireBoth && (!identityDoc || !identityBackDoc || !selfieDoc)) {
            const missing = [];
            if (!identityDoc) missing.push('BI (Frente)');
            if (!identityBackDoc) missing.push('BI (Verso)');
            if (!selfieDoc) missing.push('Selfie');
            return res.status(400).json({
                success: false,
                message: `Para aprovar a validação de identidade, faltam: ${missing.join(', ')}.`
            });
        }

        const targets = [identityDoc, identityBackDoc, selfieDoc].filter(Boolean);
        const now = new Date();
        const defaultMismatchReason = 'A foto do cliente não corresponde à foto do documento de identificação (BI). Cliente não elegível para crédito.';
        const finalReason = isApproved ? null : (reason || defaultMismatchReason);
        for (const doc of targets) {
            doc.isVerified = isApproved;
            doc.verifiedBy = req.user._id;
            doc.verifiedAt = now;
            doc.rejectionReason = finalReason;
            if (notes !== undefined) doc.notes = notes;
            await doc.save();
        }

        // Atualizar estado explícito de elegibilidade facial no utilizador
        const identityUpdate = {
            identityVerification: {
                status: isApproved ? 'matched' : 'mismatch',
                mismatchReason: finalReason,
                verifiedBy: req.user._id,
                verifiedAt: now,
                identityDocId: identityDoc?._id || null,
                identityBackDocId: identityBackDoc?._id || null,
                selfieDocId: selfieDoc?._id || null
            }
        };
        if (!isApproved) {
            identityUpdate.isVerified = false;
            identityUpdate.onboardingStatus = 'rejected';
        }
        await User.findByIdAndUpdate(client._id, identityUpdate);

        // Verificar se os 6 documentos obrigatórios estão todos aprovados
        let accountVerified = isApproved ? client.isVerified : false;
        if (isApproved) {
            const REQUIRED_DOC_TYPES = ['identity_card', 'identity_back', 'nuit', 'residence_proof', 'income_proof', 'selfie'];
            const verifiedDocs = await Document.find({
                client: client._id,
                type: { $in: REQUIRED_DOC_TYPES },
                isVerified: true
            });
            const verifiedTypeSet = new Set(verifiedDocs.map(d => d.type));
            const allVerified = REQUIRED_DOC_TYPES.every(t => verifiedTypeSet.has(t));
            if (allVerified) {
                await User.findByIdAndUpdate(client._id, { isVerified: true, onboardingStatus: 'verified' });
                accountVerified = true;
            }
        }

        await Notification.create({
            user: client._id,
            institution: client.institution,
            type: 'document_update',
            title: isApproved ? 'Identidade Visual Aprovada (BI Frente/Verso + Selfie)' : 'Não Elegível — Fotos Divergentes',
            message: isApproved
                ? 'A frente e o verso do seu BI e a sua selfie foram comparados e validados com sucesso.'
                : `As fotos do seu BI (frente/verso) e da sua selfie são diferentes e não permitem autorização de crédito. Motivo: ${finalReason} Submeta novas fotografias que coincidam.`,
            metadata: {
                pairVerified: true,
                identityStatus: isApproved ? 'matched' : 'mismatch',
                identityDocId: identityDoc?._id || null,
                identityBackDocId: identityBackDoc?._id || null,
                selfieDocId: selfieDoc?._id || null,
                accountVerified
            }
        }).catch(err => console.error('Erro ao criar notificação de par de identidade:', err));

        res.json({
            success: true,
            message: isApproved
                ? 'BI (Frente e Verso) e Selfie aprovados — cliente elegível!'
                : 'Fotos marcadas como diferentes — cliente marcado como NÃO ELEGÍVEL para crédito.',
            data: {
                identityDoc,
                identityBackDoc,
                selfieDoc,
                accountVerified,
                identityVerification: identityUpdate.identityVerification
            }
        });
    } catch (error) {
        console.error('Erro ao verificar par de identidade:', error);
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
