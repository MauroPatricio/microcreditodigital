import express from 'express';
import fs from 'fs';
import path from 'path';
import Contract from '../models/Contract.js';
import Credit from '../models/Credit.js';
import contractService from '../services/contractService.js';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';

const router = express.Router();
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

// @route   POST /api/contracts/webhook/signature
// @desc    Webhook para atualização de status de assinatura
// @access  Public
router.post('/webhook/signature', async (req, res) => {
    try {
        const { signatureId, status, signedAt } = req.body;

        const contract = await Contract.findOne({ signatureId });

        if (!contract) {
            return res.status(404).json({ success: false });
        }

        if (status === 'signed') {
            contract.status = 'signed';
            contract.signedAt = signedAt || new Date();
        } else if (status === 'declined') {
            contract.status = 'canceled';
        }

        await contract.save();

        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ success: false });
    }
});

export default router;
