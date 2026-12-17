import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import Contract from '../models/Contract.js';
import Credit from '../models/Credit.js';
import contractService from '../services/contractService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';

const router = express.Router();

const SIGNED_MIME_BY_EXT = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.heic': 'image/heic',
    '.heif': 'image/heif'
};

const canAccessContract = (contract, req) => {
    const isSuperAdmin = req.user.role === 'super_admin';
    const isSameInst = req.institutionId && contract.institution?.toString() === req.institutionId.toString();
    const isOwner = contract.client?.toString() === req.user._id.toString();
    return isSuperAdmin || (isSameInst && (req.user.role !== 'client' || isOwner));
};

const allowBearerOrDownloadToken = (expectedKind) => (req, res, next) => {
    const token = req.query?.downloadToken;
    if (token) {
        try {
            const decoded = jwt.verify(String(token), process.env.JWT_SECRET);
            if (
                decoded?.purpose === 'contract_download' &&
                String(decoded.contractId) === String(req.params.id) &&
                decoded.kind === expectedKind
            ) {
                req.downloadTokenAuth = decoded;
                return next();
            }
            return res.status(401).json({ success: false, message: 'Token de download inválido.' });
        } catch (_err) {
            return res.status(401).json({ success: false, message: 'Token de download expirado ou inválido.' });
        }
    }

    return protect(req, res, (err) => {
        if (err) return next(err);
        return requireFeature('contracts')(req, res, next);
    });
};

// @route   POST /api/contracts/webhook/signature
// @desc    Webhook para atualização de status de assinatura (protegido por assinatura HMAC)
// @access  Webhook (HMAC verificada)
router.post('/webhook/signature', async (req, res) => {
    try {
        const webhookSecret = process.env.SIGNATURE_WEBHOOK_SECRET;
        if (!webhookSecret) {
            return res.status(503).json({ success: false, message: 'Webhook de assinatura não configurado no servidor.' });
        }

        const providedSig = req.headers['x-signature-hmac'] || req.headers['x-webhook-signature'];
        if (!providedSig || typeof providedSig !== 'string') {
            return res.status(401).json({ success: false, message: 'Assinatura HMAC ausente.' });
        }

        const expectedSig = crypto
            .createHmac('sha256', webhookSecret)
            .update(JSON.stringify(req.body || {}))
            .digest('hex');

        const a = Buffer.from(providedSig);
        const b = Buffer.from(expectedSig);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return res.status(401).json({ success: false, message: 'Assinatura HMAC inválida.' });
        }

        const { signatureId, status, signedAt } = req.body;
        if (!signatureId || typeof signatureId !== 'string') {
            return res.status(400).json({ success: false, message: 'signatureId inválido.' });
        }

        const contract = await Contract.findOne({ signatureId: String(signatureId) });
        if (!contract) {
            return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
        }

        if (status === 'signed') {
            contract.status = 'signed';
            contract.signedAt = signedAt ? new Date(signedAt) : new Date();
        } else if (status === 'declined') {
            contract.status = 'canceled';
        }

        await contract.save();
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

// @route   GET /api/contracts/:id/file
// @desc    Download/Visualização autenticada do ficheiro PDF do contrato
// @access  Private (Bearer ou downloadToken temporário)
router.get('/:id/file', allowBearerOrDownloadToken('template'), async (req, res) => {
    try {
        const contract = await Contract.findById(req.params.id);
        if (!contract) {
            return res.status(404).json({ success: false, message: 'Contrato não encontrado' });
        }

        if (!req.downloadTokenAuth && !canAccessContract(contract, req)) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este contrato' });
        }

        const disposition = req.query?.download === '1' ? 'attachment' : 'inline';
        const uploadsRoot = path.resolve(process.cwd(), 'uploads');
        const cleaned = (contract.fileUrl || '').replace(/^\/+/, '');
        const resolved = path.resolve(process.cwd(), cleaned);

        if (!cleaned || !resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
            const pdfBuffer = await contractService.generateContractPDF(contract.credit);
            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `${disposition}; filename="${contract.contractNumber || 'contrato'}.pdf"`,
                'X-Content-Type-Options': 'nosniff'
            });
            return res.send(pdfBuffer);
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `${disposition}; filename="${contract.contractNumber || 'contrato'}.pdf"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(resolved);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao carregar PDF do contrato', error: error.message });
    }
});

// @route   GET /api/contracts/:id/signed-file
// @desc    Download/Visualização autenticada do contrato assinado enviado (PDF ou Imagem)
// @access  Private (Bearer ou downloadToken temporário)
router.get('/:id/signed-file', allowBearerOrDownloadToken('signed'), async (req, res) => {
    try {
        const contract = await Contract.findById(req.params.id);
        if (!contract || !contract.signedFileUrl) {
            return res.status(404).json({ success: false, message: 'Contrato assinado não encontrado' });
        }

        if (!req.downloadTokenAuth && !canAccessContract(contract, req)) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este contrato' });
        }

        const uploadsRoot = path.resolve(process.cwd(), 'uploads');
        const cleaned = String(contract.signedFileUrl || '').replace(/^\/+/, '');
        const resolved = path.resolve(process.cwd(), cleaned);

        if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
            return res.status(404).json({ success: false, message: 'Ficheiro do contrato assinado não encontrado no servidor.' });
        }

        const ext = path.extname(resolved).toLowerCase();
        const contentType = contract.signedFileMimeType || SIGNED_MIME_BY_EXT[ext] || 'application/octet-stream';
        const safeName = (contract.signedFileName || `${contract.contractNumber || 'contrato-assinado'}${ext || '.pdf'}`).replace(/["\r\n]/g, '');
        const disposition = req.query?.download === '1' ? 'attachment' : 'inline';

        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(resolved);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao carregar contrato assinado', error: error.message });
    }
});

router.use(protect, requireFeature('contracts'));

// @route   POST /api/contracts/:id/download-token
// @desc    Gerar token temporário para download direto no dispositivo móvel
// @access  Private
router.post('/:id/download-token', protect, async (req, res) => {
    try {
        const contract = await Contract.findById(req.params.id);
        if (!contract) {
            return res.status(404).json({ success: false, message: 'Contrato não encontrado' });
        }

        if (!canAccessContract(contract, req)) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este contrato' });
        }

        const kind = req.body?.kind === 'signed' ? 'signed' : 'template';
        if (kind === 'signed' && !contract.signedFileUrl) {
            return res.status(404).json({ success: false, message: 'Ainda não existe contrato assinado enviado.' });
        }

        const token = jwt.sign(
            {
                purpose: 'contract_download',
                contractId: String(contract._id),
                kind,
                userId: String(req.user._id)
            },
            process.env.JWT_SECRET,
            { expiresIn: '5m' }
        );

        const endpoint = kind === 'signed' ? 'signed-file' : 'file';
        res.json({
            success: true,
            data: {
                token,
                downloadPath: `/contracts/${contract._id}/${endpoint}?downloadToken=${encodeURIComponent(token)}&download=1`
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao gerar link de download', error: error.message });
    }
});

// @route   POST /api/contracts/generate/:creditId
// @desc    Gerar contrato PDF para um crédito
// @access  Private (Manager/Owner/Admin)
router.post('/generate/:creditId', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'approver'), async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.creditId);

        if (!credit) {
            return res.status(404).json({
                success: false,
                message: 'Crédito não encontrado'
            });
        }

        if (req.institutionId && req.user.role !== 'super_admin' && credit.institution?.toString() !== req.institutionId.toString()) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado a este crédito'
            });
        }

        if (req.user.role === 'client' && credit.client?.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado a contratos de outro cliente'
            });
        }

        // Verificar se já existe contrato
        let contract = await Contract.findOne({ credit: credit._id });

        // Gerar Buffer do PDF
        const pdfBuffer = await contractService.generateContractPDF(credit._id);
        const fileName = `contract-${credit._id}-${Date.now()}.pdf`;

        // Salvar localmente
        const fileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);

        if (contract) {
            contract.fileUrl = fileUrl;
            contract.status = 'draft';
            await contract.save();
        } else {
            contract = await Contract.create({
                credit: credit._id,
                institution: credit.institution,
                client: credit.client,
                contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
                fileUrl,
                status: 'draft'
            });
        }

        credit.signedContractUrl = fileUrl;
        if (credit.contractStatus !== 'signed') {
            credit.contractStatus = 'draft';
        }
        await credit.save();

        await contract.populate('client', 'name email phone identityDocument');

        res.status(201).json({
            success: true,
            message: 'Contrato gerado com sucesso',
            data: { contract }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar contrato',
            error: error.message
        });
    }
});

// @route   POST /api/contracts/:id/send-for-signature
// @desc    Enviar contrato para assinatura
// @access  Private (Manager/Owner/Admin)
router.post('/:id/send-for-signature', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor'), async (req, res) => {
    try {
        const contract = await Contract.findById(req.params.id).populate('client');

        if (!contract) {
            return res.status(404).json({
                success: false,
                message: 'Contrato não encontrado'
            });
        }

        if (req.user.role !== 'super_admin' && contract.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado a este contrato'
            });
        }

        if (!contract.client) {
            return res.status(400).json({
                success: false,
                message: 'Cliente não associado a este contrato'
            });
        }

        if (!contract.client.email) {
            return res.status(400).json({
                success: false,
                message: 'O cliente não possui um endereço de e-mail registado para assinatura digital'
            });
        }

        // Simular envio
        const signatureInfo = await contractService.sendForSignature(contract._id, contract.client.email);

        contract.status = 'pending_signature';
        contract.signatureId = signatureInfo.signatureId;
        contract.signatureUrl = signatureInfo.signatureUrl;
        contract.metadata = {
            ...contract.metadata,
            sentAt: new Date()
        };

        await contract.save();

        res.json({
            success: true,
            message: 'Contrato enviado para assinatura',
            data: {
                signatureUrl: contract.signatureUrl
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao enviar para assinatura',
            error: error.message
        });
    }
});

// @route   GET /api/contracts/credit/:creditId
// @desc    Obter contrato por crédito
// @access  Private
router.get('/credit/:creditId', protect, async (req, res) => {
    try {
        const credit = await Credit.findById(req.params.creditId);

        if (!credit) {
            return res.status(404).json({
                success: false,
                message: 'Crédito não encontrado'
            });
        }

        if (req.institutionId && req.user.role !== 'super_admin' && credit.institution?.toString() !== req.institutionId.toString()) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado a este crédito'
            });
        }

        if (req.user.role === 'client' && credit.client?.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                success: false,
                message: 'Acesso negado a contratos de outro cliente'
            });
        }

        let contract = await Contract.findOne({ credit: req.params.creditId })
            .populate('client', 'name email phone identityDocument');

        if (!contract && credit.signedContractUrl) {
            const statusMap = {
                draft: 'draft',
                pending_signature: 'pending_signature',
                pending_review: 'pending_review',
                signed: 'signed',
                rejected: 'rejected'
            };
            contract = await Contract.create({
                credit: credit._id,
                institution: credit.institution,
                client: credit.client,
                contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
                fileUrl: credit.signedContractUrl,
                signedFileUrl: credit.manualContractUpload?.fileUrl,
                signedFileName: credit.manualContractUpload?.fileName,
                signedFileMimeType: credit.manualContractUpload?.mimeType,
                uploadedAt: credit.manualContractUpload?.uploadedAt,
                rejectionReason: credit.manualContractUpload?.rejectionReason,
                status: statusMap[credit.contractStatus] || 'draft',
                signedAt: credit.signatureData?.timestamp
            });
            await contract.populate('client', 'name email phone identityDocument');
        }

        if (!contract && ['approved', 'active', 'overdue'].includes(credit.status)) {
            const pdfBuffer = await contractService.generateContractPDF(credit._id);
            const fileName = `contract-${credit._id}-${Date.now()}.pdf`;
            const fileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);
            const statusMap = {
                pending_signature: 'pending_signature',
                pending_review: 'pending_review',
                signed: 'signed',
                rejected: 'rejected'
            };
            const targetContractStatus = statusMap[credit.contractStatus] || 'pending_signature';

            contract = await Contract.create({
                credit: credit._id,
                institution: credit.institution,
                client: credit.client,
                contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
                fileUrl,
                status: targetContractStatus
            });

            credit.signedContractUrl = fileUrl;
            if (!credit.contractStatus || credit.contractStatus === 'draft') {
                credit.contractStatus = 'pending_signature';
            }
            await credit.save();
            await contract.populate('client', 'name email phone identityDocument');
        }

        if (!contract) {
            return res.status(404).json({
                success: false,
                message: 'Contrato não encontrado para este crédito'
            });
        }

        // Sincronizar campos de upload manual caso o Credit possua envio não espelhado no Contract
        if (credit.manualContractUpload?.fileUrl && !contract.signedFileUrl) {
            contract.signedFileUrl = credit.manualContractUpload.fileUrl;
            contract.signedFileName = credit.manualContractUpload.fileName;
            contract.signedFileMimeType = credit.manualContractUpload.mimeType;
            contract.uploadedAt = credit.manualContractUpload.uploadedAt;
            contract.rejectionReason = credit.manualContractUpload.rejectionReason;
            if (credit.contractStatus === 'pending_review') contract.status = 'pending_review';
            if (credit.contractStatus === 'rejected') contract.status = 'rejected';
            await contract.save();
        }

        // Verificar se ficheiro PDF local existe no disco; se não existir, regenerar automaticamente
        if (contract.fileUrl && contract.fileUrl.startsWith('/uploads/contracts/') && !contract.fileUrl.startsWith('/uploads/contracts/signed/')) {
            const cleanRelative = contract.fileUrl.replace(/^\//, '');
            const localPath = path.join(process.cwd(), cleanRelative);
            if (!fs.existsSync(localPath)) {
                const pdfBuffer = await contractService.generateContractPDF(credit._id);
                const fileName = `contract-${credit._id}-${Date.now()}.pdf`;
                const newFileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);
                contract.fileUrl = newFileUrl;
                await contract.save();
                if (!credit.manualContractUpload?.fileUrl) {
                    credit.signedContractUrl = newFileUrl;
                    await credit.save();
                }
            }
        }

        res.json({
            success: true,
            data: { contract }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao obter contrato',
            error: error.message
        });
    }
});

// @route   POST /api/contracts/:id/agent-sign
// @desc    Receber assinatura digital feita no ecrã do Agente
// @access  Private (Manager/Owner/Agent)
router.post('/:id/agent-sign', protect, authorize('manager', 'owner', 'super_admin', 'admin', 'supervisor', 'agent', 'representative'), async (req, res) => {
    try {
        const { signatureImage } = req.body;
        const contract = await Contract.findById(req.params.id);

        if (!contract) {
            return res.status(404).json({ success: false, message: 'Contrato não encontrado' });
        }

        if (req.user.role !== 'super_admin' && contract.institution?.toString() !== req.institutionId?.toString()) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este contrato' });
        }

        if (!signatureImage) {
            return res.status(400).json({ success: false, message: 'Imagem de assinatura ausente' });
        }

        // Gerar Buffer do PDF com a assinatura
        const pdfBuffer = await contractService.generateContractPDF(contract.credit, 'standard_loan', signatureImage);
        const fileName = `contract-${contract.credit}-${Date.now()}.pdf`;

        // Salvar localmente
        const fileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);

        contract.fileUrl = fileUrl;
        contract.status = 'signed';
        contract.signedAt = new Date();
        contract.signatureId = 'local-agent-canvas';
        await contract.save();

        // Update Credit status
        const credit = await Credit.findById(contract.credit);
        if (credit) {
            credit.signedContractUrl = fileUrl;
            credit.contractStatus = 'signed';
            credit.signatureData = {
                timestamp: new Date(),
                method: 'agent_canvas',
                agentId: req.user._id
            };
            await credit.save();
        }

        await contract.populate('client', 'name email phone identityDocument');

        res.json({
            success: true,
            message: 'Contrato assinado com sucesso',
            data: { contract }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao assinar contrato',
            error: error.message
        });
    }
});

export default router;
