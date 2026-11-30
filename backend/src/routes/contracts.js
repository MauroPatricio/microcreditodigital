import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Contract from '../models/Contract.js';
import Credit from '../models/Credit.js';
import contractService from '../services/contractService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';

const router = express.Router();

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

router.use(protect, requireFeature('contracts'));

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
                signed: 'signed',
                rejected: 'canceled'
            };
            contract = await Contract.create({
                credit: credit._id,
                institution: credit.institution,
                client: credit.client,
                contractNumber: `CONT-${credit._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`,
                fileUrl: credit.signedContractUrl,
                status: statusMap[credit.contractStatus] || 'draft',
                signedAt: credit.signatureData?.timestamp
            });
            await contract.populate('client', 'name email phone identityDocument');
        }

        if (!contract) {
            return res.status(404).json({
                success: false,
                message: 'Contrato não encontrado para este crédito'
            });
        }

        // Verificar se ficheiro PDF local existe no disco; se não existir, regenerar automaticamente
        if (contract.fileUrl && contract.fileUrl.startsWith('/uploads/contracts/')) {
            const cleanRelative = contract.fileUrl.replace(/^\//, '');
            const localPath = path.join(process.cwd(), cleanRelative);
            if (!fs.existsSync(localPath)) {
                const pdfBuffer = await contractService.generateContractPDF(credit._id);
                const fileName = `contract-${credit._id}-${Date.now()}.pdf`;
                const newFileUrl = await contractService.uploadToLocal(pdfBuffer, fileName);
                contract.fileUrl = newFileUrl;
                await contract.save();
                credit.signedContractUrl = newFileUrl;
                await credit.save();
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

// @route   GET /api/contracts/:id/file
// @desc    Download/Visualização autenticada do ficheiro PDF do contrato
// @access  Private
router.get('/:id/file', protect, async (req, res) => {
    try {
        const contract = await Contract.findById(req.params.id);
        if (!contract) {
            return res.status(404).json({ success: false, message: 'Contrato não encontrado' });
        }

        const isSuperAdmin = req.user.role === 'super_admin';
        const isSameInst = req.institutionId && contract.institution?.toString() === req.institutionId.toString();
        const isOwner = contract.client?.toString() === req.user._id.toString();

        if (!isSuperAdmin && (!isSameInst || (req.user.role === 'client' && !isOwner))) {
            return res.status(403).json({ success: false, message: 'Acesso negado a este contrato' });
        }

        const uploadsRoot = path.resolve(process.cwd(), 'uploads');
        const cleaned = (contract.fileUrl || '').replace(/^\/+/, '');
        const resolved = path.resolve(process.cwd(), cleaned);

        if (!resolved.startsWith(uploadsRoot + path.sep) || !fs.existsSync(resolved)) {
            const pdfBuffer = await contractService.generateContractPDF(contract.credit);
            res.set({
                'Content-Type': 'application/pdf',
                'Content-Disposition': `inline; filename="${contract.contractNumber || 'contrato'}.pdf"`,
                'X-Content-Type-Options': 'nosniff'
            });
            return res.send(pdfBuffer);
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${contract.contractNumber || 'contrato'}.pdf"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.sendFile(resolved);
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao carregar PDF do contrato', error: error.message });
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
