import express from 'express';
import mongoose from 'mongoose';
import { protect, authorize } from '../middleware/auth.js';
import { requireFeature } from '../middleware/rbac.js';
import { auditAction } from '../middleware/auditMiddleware.js';
import Institution from '../models/Institution.js';
import Credit from '../models/Credit.js';
import Installment from '../models/Installment.js';
import Payment from '../models/Payment.js';
import User from '../models/User.js';
import DiscountFixationRequest from '../models/DiscountFixationRequest.js';
import PayrollDeductionAccomplished from '../models/PayrollDeductionAccomplished.js';
import cashflowService from '../services/cashflowService.js';
import esistafeGatewayService, {
    formatMonthYear,
    generateBankReference,
    submitFixationRequest,
    queryFixationResponses,
    buildBatchCsv,
    testConnection
} from '../services/esistafeGatewayService.js';

const router = express.Router();

// Todas as rotas e-SISTAFE exigem pacote Premium com feature 'esistafe_retention' activa
router.use(protect, requireFeature('esistafe_retention'));

const resolveInstitutionId = (req) => {
    const raw = req.institutionId || req.user?.activeInstitution?._id || req.user?.activeInstitution || req.user?.institution?._id || req.user?.institution;
    return raw ? String(raw) : null;
};

const getSanitizedEsistafeConfig = (institution) => {
    const cfg = institution?.settings?.esistafeConfig || {};
    return {
        enabled: Boolean(cfg.enabled),
        mode: cfg.mode === 'production' ? 'production' : 'sandbox',
        deductionCode: cfg.deductionCode || '527',
        referencePrefix: cfg.referencePrefix || 'MCR',
        transactionCode: cfg.transactionCode || '001',
        authUrl: cfg.authUrl || '',
        requestUrl: cfg.requestUrl || '',
        responseUrl: cfg.responseUrl || '',
        scvdBaseUrl: cfg.scvdBaseUrl || '',
        mexEarningsBaseUrl: cfg.mexEarningsBaseUrl || '',
        timeoutMs: Number(cfg.timeoutMs) || 30000,
        hasAuthKey: Boolean(cfg.authKey && String(cfg.authKey).trim())
    };
};

// @route   GET /api/esistafe/config
// @desc    Consultar configuração do API Gateway e-SISTAFE (sem expor authKey)
// @access  Private (Premium)
router.get('/config', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        if (!instId) {
            return res.status(400).json({ success: false, message: 'Instituição não identificada.' });
        }
        const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }
        res.json({
            success: true,
            data: getSanitizedEsistafeConfig(institution)
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao carregar configuração e-SISTAFE.',
            error: error.message
        });
    }
});

// @route   PUT /api/esistafe/config
// @desc    Actualizar configuração da API Gateway do e-SISTAFE
// @access  Private (Owner / Admin / Super Admin - Premium)
router.put(
    '/config',
    authorize('owner', 'admin', 'super_admin'),
    auditAction('Institution', 'update_esistafe_config', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            if (!instId) {
                return res.status(400).json({ success: false, message: 'Instituição não identificada.' });
            }

            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }

            const current = institution.settings?.esistafeConfig || {};
            const {
                enabled,
                mode,
                deductionCode,
                referencePrefix,
                transactionCode,
                authUrl,
                requestUrl,
                responseUrl,
                authKey,
                scvdBaseUrl,
                mexEarningsBaseUrl,
                timeoutMs
            } = req.body || {};

            const nextConfig = {
                enabled: enabled !== undefined ? Boolean(enabled) : Boolean(current.enabled),
                mode: mode === 'production' ? 'production' : (mode === 'sandbox' ? 'sandbox' : (current.mode || 'sandbox')),
                deductionCode: deductionCode !== undefined ? String(deductionCode).trim() || '527' : (current.deductionCode || '527'),
                referencePrefix: referencePrefix !== undefined
                    ? (String(referencePrefix).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'MCR')
                    : (current.referencePrefix || 'MCR'),
                transactionCode: transactionCode !== undefined ? String(transactionCode).trim() || '001' : (current.transactionCode || '001'),
                authUrl: authUrl !== undefined ? String(authUrl).trim() : (current.authUrl || ''),
                requestUrl: requestUrl !== undefined ? String(requestUrl).trim() : (current.requestUrl || ''),
                responseUrl: responseUrl !== undefined ? String(responseUrl).trim() : (current.responseUrl || ''),
                scvdBaseUrl: scvdBaseUrl !== undefined ? String(scvdBaseUrl).trim() : (current.scvdBaseUrl || ''),
                mexEarningsBaseUrl: mexEarningsBaseUrl !== undefined ? String(mexEarningsBaseUrl).trim() : (current.mexEarningsBaseUrl || ''),
                timeoutMs: timeoutMs !== undefined ? Math.min(120000, Math.max(5000, Number(timeoutMs) || 30000)) : (Number(current.timeoutMs) || 30000),
                authKey: (typeof authKey === 'string' && authKey.trim()) ? authKey.trim() : (current.authKey || '')
            };

            institution.settings = institution.settings || {};
            institution.settings.esistafeConfig = nextConfig;
            await institution.save();

            res.json({
                success: true,
                message: 'Configuração e-SISTAFE guardada com sucesso.',
                data: getSanitizedEsistafeConfig(institution)
            });
        } catch (error) {
            res.status(500).json({
                success: false,
                message: 'Erro ao guardar configuração e-SISTAFE.',
                error: error.message
            });
        }
    }
);

// @route   POST /api/esistafe/config/test
// @desc    Testar ligação com API Gateway e-SISTAFE (Sandbox ou Produção)
// @access  Private (Owner / Admin / Super Admin - Premium)
router.post('/config/test', authorize('owner', 'admin', 'super_admin'), async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        const stored = institution.settings?.esistafeConfig || {};
        const effectiveConfig = {
            ...stored,
            ...(req.body || {}),
            authKey: (typeof req.body?.authKey === 'string' && req.body.authKey.trim())
                ? req.body.authKey.trim()
                : stored.authKey
        };

        const result = await testConnection(effectiveConfig);
        res.json({
            success: true,
            data: result
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || 'Falha no teste de ligação e-SISTAFE.'
        });
    }
});

// @route   GET /api/esistafe/eligible-credits
// @desc    Listar créditos elegíveis da instituição para fixação de desconto na fonte
// @access  Private (Premium)
router.get('/eligible-credits', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const credits = await Credit.find({
            institution: instId,
            status: { $in: ['approved', 'disbursed', 'active', 'overdue'] }
        })
            .populate('client', 'name identityDocument phone nuit publicEmployee')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();

        res.json({
            success: true,
            data: credits.map((c) => ({
                _id: c._id,
                loanNumber: c.loanNumber,
                status: c.status,
                amount: c.approvedAmount || c.amount,
                term: c.term,
                periodicity: c.periodicity,
                installmentAmount: c.installmentAmount,
                repaymentChannel: c.repaymentChannel || 'standard',
                discountFixationRequested: Boolean(c.discountFixationRequested),
                startDate: c.startDate || c.createdAt,
                endDate: c.endDate,
                client: c.client
            }))
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar créditos elegíveis para e-SISTAFE.',
            error: error.message
        });
    }
});

// @route   GET /api/esistafe/fixations
// @desc    Listar pedidos de fixação / alteração / cancelamento e-SISTAFE + métricas
// @access  Private (Premium)
router.get('/fixations', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const { status, operatingType, search, page = 1, limit = 25 } = req.query;

        const filter = { institution: instId };
        if (operatingType && ['C', 'U', 'D'].includes(String(operatingType).toUpperCase())) {
            filter.operatingType = String(operatingType).toUpperCase();
        }
        if (status === 'pending') {
            filter.fixationStatus = null;
        } else if (status === 'fixed') {
            filter.fixationStatus = '100';
        } else if (status === 'error') {
            filter.fixationStatus = { $nin: [null, '100'] };
        }
        if (search && String(search).trim()) {
            const safeRegex = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            filter.$or = [
                { employeeNuit: safeRegex },
                { employeeName: safeRegex },
                { bankReference: safeRegex },
                { businessCode: safeRegex }
            ];
        }

        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

        const [items, total, allStatsRows] = await Promise.all([
            DiscountFixationRequest.find(filter)
                .populate('client', 'name phone')
                .populate('credit', 'loanNumber amount status')
                .sort({ createdAt: -1 })
                .skip((pageNum - 1) * limitNum)
                .limit(limitNum)
                .lean(),
            DiscountFixationRequest.countDocuments(filter),
            DiscountFixationRequest.find({ institution: instId })
                .select('fixationStatus operatingType discountValue reprocessed')
                .lean()
        ]);

        const stats = {
            total: allStatsRows.length,
            pending: allStatsRows.filter((r) => !r.fixationStatus).length,
            fixed: allStatsRows.filter((r) => r.fixationStatus === '100' && r.operatingType !== 'D').length,
            failed: allStatsRows.filter((r) => r.fixationStatus && r.fixationStatus !== '100').length,
            cancelled: allStatsRows.filter((r) => r.operatingType === 'D').length,
            monthlyRetainedVolume: Math.round(
                allStatsRows
                    .filter((r) => r.fixationStatus === '100' && r.operatingType !== 'D')
                    .reduce((acc, r) => acc + (Number(r.discountValue) || 0), 0) * 100
            ) / 100
        };

        res.json({
            success: true,
            data: {
                fixations: items,
                stats,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total,
                    pages: Math.max(1, Math.ceil(total / limitNum))
                }
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar pedidos de fixação e-SISTAFE.',
            error: error.message
        });
    }
});

// @route   POST /api/esistafe/fixations
// @desc    Submeter novo pedido de fixação de desconto (C) na API Gateway do e-SISTAFE
// @access  Private (Owner / Manager / Admin / Financial / Analyst - Premium)
router.post(
    '/fixations',
    authorize('owner', 'manager', 'admin', 'financial', 'analyst', 'super_admin'),
    auditAction('DiscountFixationRequest', 'create', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
            }

            const cfg = institution.settings?.esistafeConfig || {};
            const {
                creditId,
                employeeNuit,
                employeeName,
                employeeToken,
                organicCode,
                organicDescription,
                discountValue,
                startDate,
                endDate,
                deductionCode,
                bankReference,
                remarks
            } = req.body || {};

            let creditDoc = null;
            let clientDoc = null;

            if (creditId) {
                creditDoc = await Credit.findOne({ _id: creditId, institution: instId }).populate('client');
                if (!creditDoc) {
                    return res.status(404).json({ success: false, message: 'Crédito não encontrado nesta instituição.' });
                }
                clientDoc = creditDoc.client || null;
            }

            const resolvedNuit = String(
                employeeNuit || clientDoc?.publicEmployee?.nuit || clientDoc?.nuit || ''
            ).trim();
            const resolvedToken = String(employeeToken || '').trim();
            const resolvedOrganic = String(
                organicCode || clientDoc?.publicEmployee?.organicCode || ''
            ).trim();

            if (!resolvedToken && !resolvedNuit) {
                return res.status(400).json({
                    success: false,
                    message: 'Informe o NUIT do funcionário público ou o Token FAE de autorização.'
                });
            }
            if (resolvedNuit && !/^\d{9}$/.test(resolvedNuit)) {
                return res.status(400).json({
                    success: false,
                    message: 'O NUIT do funcionário público deve conter exactamente 9 dígitos.'
                });
            }
            if (!resolvedToken && !resolvedOrganic) {
                return res.status(400).json({
                    success: false,
                    message: 'O código orgânico (organicCode) é obrigatório quando a fixação é submetida por NUIT.'
                });
            }

            const numericDiscount = Number(discountValue || creditDoc?.installmentAmount || 0);
            if (!numericDiscount || numericDiscount <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'O valor mensal de retenção (discountValue) deve ser superior a 0 MT.'
                });
            }

            const now = new Date();
            const defaultEnd = new Date(now);
            defaultEnd.setMonth(defaultEnd.getMonth() + (creditDoc?.term || 1));

            const formattedStart = formatMonthYear(startDate || now);
            const formattedEnd = formatMonthYear(endDate || defaultEnd);

            let finalBankReference = bankReference ? String(bankReference).trim() : '';
            if (!finalBankReference) {
                const existing = await DiscountFixationRequest.find({
                    institution: instId,
                    ...(resolvedNuit ? { employeeNuit: resolvedNuit } : {})
                }).select('bankReference').lean();

                finalBankReference = generateBankReference(
                    cfg.referencePrefix || 'MCR',
                    resolvedNuit || 'TOKEN',
                    existing.map((e) => e.bankReference),
                    'CR',
                    now
                );
            }

            const usedDeductionCode = String(deductionCode || cfg.deductionCode || '527').trim();
            const txCode = String(cfg.transactionCode || '001').trim();

            const payloadItem = {
                deductionCode: usedDeductionCode,
                organicCode: resolvedOrganic,
                startDate: formattedStart,
                endDate: formattedEnd,
                bankReference: finalBankReference,
                operatingType: 'C',
                discountValue: numericDiscount,
                ...(resolvedToken ? { token: resolvedToken } : { employeeNuit: resolvedNuit })
            };

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [payloadItem]
            });

            const fixationDoc = await DiscountFixationRequest.create({
                institution: instId,
                credit: creditDoc?._id || null,
                client: clientDoc?._id || null,
                createdBy: req.user._id,
                employeeNuit: resolvedNuit,
                employeeName: employeeName || clientDoc?.name || '',
                employeeToken: resolvedToken,
                organicCode: resolvedOrganic,
                organicDescription: organicDescription || clientDoc?.publicEmployee?.organicDescription || '',
                transactionCode: gatewayResult.transactionCode || txCode,
                businessCode: gatewayResult.businessCode,
                bankReference: finalBankReference,
                deductionCode: usedDeductionCode,
                discountValue: numericDiscount,
                startDate: formattedStart,
                endDate: formattedEnd,
                operatingType: 'C',
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: remarks || 'Criação do pedido de fixação',
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            if (creditDoc) {
                creditDoc.repaymentChannel = 'esistafe_payroll';
                creditDoc.discountFixationRequested = true;
                await creditDoc.save();
            }
            if (clientDoc && resolvedNuit) {
                await User.updateOne(
                    { _id: clientDoc._id },
                    {
                        $set: {
                            'publicEmployee.isPublicEmployee': true,
                            'publicEmployee.nuit': resolvedNuit,
                            ...(resolvedOrganic ? { 'publicEmployee.organicCode': resolvedOrganic } : {}),
                            ...(organicDescription ? { 'publicEmployee.organicDescription': organicDescription } : {}),
                            'publicEmployee.lastVerifiedAt': new Date()
                        }
                    }
                ).catch(() => {});
            }

            res.status(201).json({
                success: true,
                message: 'Pedido de fixação submetido à API Gateway e-SISTAFE com sucesso.',
                data: fixationDoc
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao submeter fixação ao e-SISTAFE.'
            });
        }
    }
);

// @route   POST /api/esistafe/fixations/sync
// @desc    Consultar respostas pendentes por businessCodes na API Gateway e-SISTAFE
// @access  Private (Premium)
router.post('/fixations/sync', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Instituição não encontrada.' });
        }

        const cfg = institution.settings?.esistafeConfig || {};
        const pendingDocs = await DiscountFixationRequest.find({
            institution: instId,
            fixationStatus: null,
            businessCode: { $nin: [null, ''] }
        }).limit(50);

        if (pendingDocs.length === 0) {
            return res.json({
                success: true,
                message: 'Não existem pedidos pendentes de sincronização.',
                data: { updatedCount: 0, results: [] }
            });
        }

        const businessCodes = pendingDocs.map((d) => d.businessCode);
        const gatewayResp = await queryFixationResponses(cfg, {
            transactionCode: cfg.transactionCode || '001',
            businessCodes,
            requestDocs: pendingDocs
        });

        let updatedCount = 0;
        const now = new Date();
        for (const item of gatewayResp.results) {
            const doc = pendingDocs.find((d) => d.businessCode === item.businessCode);
            if (!doc) continue;
            doc.fixationStatus = item.fixationStatus || '100';
            if (item.statusCode) doc.statusCode = item.statusCode;
            doc.reason = item.reason || null;
            doc.lastSyncedAt = now;
            await doc.save();
            updatedCount++;
        }

        res.json({
            success: true,
            message: `${updatedCount} pedido(s) sincronizado(s) com o e-SISTAFE.`,
            data: {
                updatedCount,
                results: gatewayResp.results
            }
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message || 'Erro ao sincronizar respostas com API Gateway e-SISTAFE.'
        });
    }
});

// @route   POST /api/esistafe/fixations/:id/reprocess
// @desc    Reprocessar pedido de fixação que retornou erro do e-SISTAFE
// @access  Private (Owner / Manager / Admin / Financial - Premium)
router.post(
    '/fixations/:id/reprocess',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'reprocess', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            const original = await DiscountFixationRequest.findOne({ _id: req.params.id, institution: instId });
            if (!original) {
                return res.status(404).json({ success: false, message: 'Pedido de fixação não encontrado.' });
            }
            if (original.fixationStatus === '100' || original.fixationStatus === null) {
                return res.status(400).json({
                    success: false,
                    message: 'Apenas pedidos processados com erro podem ser reprocessados.'
                });
            }
            if (original.operatingType === 'D') {
                return res.status(400).json({
                    success: false,
                    message: 'Pedidos de cancelamento (D) não podem ser reprocessados.'
                });
            }
            if (original.reprocessed) {
                return res.status(400).json({
                    success: false,
                    message: 'Este pedido já foi reprocessado anteriormente.'
                });
            }

            const cfg = institution?.settings?.esistafeConfig || {};
            const txCode = String(cfg.transactionCode || original.transactionCode || '001');
            const now = new Date();
            const nextStart = formatMonthYear(req.body?.startDate || original.startDate || now);
            const nextEnd = formatMonthYear(req.body?.endDate || original.endDate);
            const nextDiscount = Number(req.body?.discountValue || original.discountValue);

            const payloadItem = {
                deductionCode: original.deductionCode || cfg.deductionCode || '527',
                organicCode: original.organicCode,
                startDate: nextStart,
                endDate: nextEnd,
                bankReference: original.bankReference,
                operatingType: original.operatingType,
                discountValue: nextDiscount,
                ...(original.employeeToken ? { token: original.employeeToken } : { employeeNuit: original.employeeNuit })
            };

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [payloadItem]
            });

            original.reprocessed = true;
            await original.save();

            const reprocessedDoc = await DiscountFixationRequest.create({
                institution: instId,
                credit: original.credit,
                client: original.client,
                createdBy: req.user._id,
                parentRequest: original._id,
                employeeNuit: original.employeeNuit,
                employeeName: original.employeeName,
                employeeToken: original.employeeToken,
                organicCode: original.organicCode,
                organicDescription: original.organicDescription,
                transactionCode: gatewayResult.transactionCode || txCode,
                businessCode: gatewayResult.businessCode,
                bankReference: original.bankReference,
                deductionCode: original.deductionCode,
                discountValue: nextDiscount,
                startDate: nextStart,
                endDate: nextEnd,
                operatingType: original.operatingType,
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: 'Reprocesso do pedido de fixação',
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            res.status(201).json({
                success: true,
                message: 'Pedido reprocessado e reenviado ao e-SISTAFE com sucesso.',
                data: reprocessedDoc
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao reprocessar fixação.'
            });
        }
    }
);

// @route   PUT /api/esistafe/fixations/:id
// @desc    Submeter alteração de desconto (U) para um contrato fixado com sucesso (100)
// @access  Private (Owner / Manager / Admin / Financial - Premium)
router.put(
    '/fixations/:id',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'update_fixation', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            const current = await DiscountFixationRequest.findOne({ _id: req.params.id, institution: instId });
            if (!current) {
                return res.status(404).json({ success: false, message: 'Pedido de fixação não encontrado.' });
            }
            if (current.operatingType === 'D') {
                return res.status(400).json({ success: false, message: 'Fixação cancelada não pode ser alterada.' });
            }

            const cfg = institution?.settings?.esistafeConfig || {};
            const txCode = String(cfg.transactionCode || current.transactionCode || '001');
            const nextValue = Number(req.body?.discountValue || current.discountValue);
            const nextStart = formatMonthYear(req.body?.startDate || current.startDate);
            const nextEnd = formatMonthYear(req.body?.endDate || current.endDate);
            if (!nextValue || nextValue <= 0) {
                return res.status(400).json({ success: false, message: 'Novo valor mensal inválido.' });
            }

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [{
                    deductionCode: current.deductionCode || cfg.deductionCode || '527',
                    organicCode: current.organicCode,
                    startDate: nextStart,
                    endDate: nextEnd,
                    bankReference: current.bankReference,
                    operatingType: 'U',
                    discountValue: nextValue,
                    ...(current.employeeToken ? { token: current.employeeToken } : { employeeNuit: current.employeeNuit })
                }]
            });

            const updatedHistoryDoc = await DiscountFixationRequest.create({
                institution: instId,
                credit: current.credit,
                client: current.client,
                createdBy: req.user._id,
                parentRequest: current._id,
                employeeNuit: current.employeeNuit,
                employeeName: current.employeeName,
                employeeToken: current.employeeToken,
                organicCode: current.organicCode,
                organicDescription: current.organicDescription,
                transactionCode: gatewayResult.transactionCode || txCode,
                businessCode: gatewayResult.businessCode,
                bankReference: current.bankReference,
                deductionCode: current.deductionCode,
                discountValue: nextValue,
                startDate: nextStart,
                endDate: nextEnd,
                operatingType: 'U',
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: String(req.body?.remarks || 'Alteração do valor/período de desconto').trim(),
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            res.json({
                success: true,
                message: 'Alteração (U) enviada à API Gateway e-SISTAFE.',
                data: updatedHistoryDoc
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao alterar fixação no e-SISTAFE.'
            });
        }
    }
);

// @route   POST /api/esistafe/fixations/:id/cancel
// @desc    Submeter cancelamento de desconto na fonte (D)
// @access  Private (Owner / Manager / Admin / Financial - Premium)
router.post(
    '/fixations/:id/cancel',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('DiscountFixationRequest', 'cancel_fixation', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const institution = await Institution.findById(instId).select('+settings.esistafeConfig.authKey');
            const current = await DiscountFixationRequest.findOne({ _id: req.params.id, institution: instId });
            if (!current) {
                return res.status(404).json({ success: false, message: 'Pedido de fixação não encontrado.' });
            }
            if (current.operatingType === 'D') {
                return res.status(400).json({ success: false, message: 'Esta fixação já foi cancelada.' });
            }

            const cfg = institution?.settings?.esistafeConfig || {};
            const txCode = String(cfg.transactionCode || current.transactionCode || '001');

            const gatewayResult = await submitFixationRequest(cfg, {
                transactionCode: txCode,
                payload: [{
                    deductionCode: current.deductionCode || cfg.deductionCode || '527',
                    organicCode: current.organicCode,
                    startDate: current.startDate,
                    endDate: current.endDate,
                    bankReference: current.bankReference,
                    operatingType: 'D',
                    discountValue: current.discountValue,
                    ...(current.employeeToken ? { token: current.employeeToken } : { employeeNuit: current.employeeNuit })
                }]
            });

            const cancelledHistoryDoc = await DiscountFixationRequest.create({
                institution: instId,
                credit: current.credit,
                client: current.client,
                createdBy: req.user._id,
                parentRequest: current._id,
                employeeNuit: current.employeeNuit,
                employeeName: current.employeeName,
                employeeToken: current.employeeToken,
                organicCode: current.organicCode,
                organicDescription: current.organicDescription,
                transactionCode: gatewayResult.transactionCode || txCode,
                businessCode: gatewayResult.businessCode,
                bankReference: current.bankReference,
                deductionCode: current.deductionCode,
                discountValue: current.discountValue,
                startDate: current.startDate,
                endDate: current.endDate,
                operatingType: 'D',
                statusCode: gatewayResult.statusCode || '200',
                fixationStatus: null,
                remarks: String(req.body?.remarks || 'Cancelamento de retenção na fonte').trim(),
                gatewayMode: gatewayResult.mode,
                rawRequestPayload: gatewayResult.requestPayload,
                rawResponsePayload: gatewayResult.raw
            });

            res.json({
                success: true,
                message: 'Cancelamento (D) submetido à API Gateway e-SISTAFE.',
                data: cancelledHistoryDoc
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao cancelar fixação no e-SISTAFE.'
            });
        }
    }
);

// @route   GET /api/esistafe/fixations/export-csv
// @desc    Exportar ficheiro batch oficial PEDIDORT<deductionCode><YYYYMMDD>.csv
// @access  Private (Premium)
router.get('/fixations/export-csv', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const institution = await Institution.findById(instId).lean();
        const deductionCode = institution?.settings?.esistafeConfig?.deductionCode || '527';

        const records = await DiscountFixationRequest.find({ institution: instId })
            .sort({ createdAt: -1 })
            .limit(1000)
            .lean();

        const { filename, content } = buildBatchCsv(deductionCode, records);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(`\uFEFF${content}`);
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao gerar ficheiro CSV e-SISTAFE.',
            error: error.message
        });
    }
});

// @route   GET /api/esistafe/accomplished
// @desc    Listar descontos realizados / reconciliados via folha de salários e-SISTAFE
// @access  Private (Premium)
router.get('/accomplished', async (req, res) => {
    try {
        const instId = resolveInstitutionId(req);
        const { month, year } = req.query;
        const filter = { institution: instId };
        if (month) filter.referenceMonth = Number(month);
        if (year) filter.referenceYear = Number(year);

        const list = await PayrollDeductionAccomplished.find(filter)
            .populate('credit', 'loanNumber amount status remainingBalance')
            .populate('client', 'name phone')
            .populate('payment', 'amount transactionId status processedAt')
            .sort({ referenceYear: -1, referenceMonth: -1, createdAt: -1 })
            .limit(200)
            .lean();

        res.json({
            success: true,
            data: list
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Erro ao listar retenções realizadas e-SISTAFE.',
            error: error.message
        });
    }
});

// @route   POST /api/esistafe/accomplished/reconcile
// @desc    Reconciliar descontos mensais executados na folha e abater parcelas + caixa
// @access  Private (Owner / Manager / Admin / Financial - Premium)
router.post(
    '/accomplished/reconcile',
    authorize('owner', 'manager', 'admin', 'financial', 'super_admin'),
    auditAction('PayrollDeductionAccomplished', 'reconcile', 'high'),
    async (req, res) => {
        try {
            const instId = resolveInstitutionId(req);
            const rawItems = Array.isArray(req.body?.items)
                ? req.body.items
                : (req.body?.bankReference ? [req.body] : []);

            if (rawItems.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Forneça pelo menos um registo de desconto realizado (bankReference, amount).'
                });
            }

            const now = new Date();
            const defaultMonth = now.getMonth() + 1;
            const defaultYear = now.getFullYear();

            const summary = {
                processed: 0,
                matchedCount: 0,
                unmatchedCount: 0,
                duplicateCount: 0,
                totalAmountReconciled: 0,
                records: []
            };

            for (const row of rawItems) {
                const bankReference = String(row.bankReference || '').trim();
                const employeeNuit = String(row.employeeNuit || '').trim();
                const numericAmount = Math.round((Number(row.amount) + Number.EPSILON) * 100) / 100;
                const refMonth = Math.min(12, Math.max(1, Number(row.referenceMonth || req.body?.referenceMonth || defaultMonth)));
                const refYear = Math.max(2020, Number(row.referenceYear || req.body?.referenceYear || defaultYear));

                if (!bankReference || !numericAmount || numericAmount <= 0) {
                    continue;
                }

                // Evitar reconciliação duplicada do mesmo mês/ano para a mesma referência bancária
                const existingDup = await PayrollDeductionAccomplished.findOne({
                    institution: instId,
                    bankReference,
                    referenceYear: refYear,
                    referenceMonth: refMonth
                }).lean();

                if (existingDup) {
                    summary.duplicateCount++;
                    continue;
                }

                const fixationDoc = await DiscountFixationRequest.findOne({
                    institution: instId,
                    bankReference
                }).sort({ createdAt: -1 }).lean();

                let creditDoc = null;
                if (fixationDoc?.credit) {
                    creditDoc = await Credit.findOne({ _id: fixationDoc.credit, institution: instId });
                }

                let createdPayment = null;
                let reconciliationStatus = creditDoc ? 'matched' : 'unmatched';

                if (creditDoc) {
                    const openInstallments = await Installment.find({
                        credit: creditDoc._id,
                        institution: instId,
                        status: { $in: ['pending', 'partially_paid', 'overdue'] }
                    }).sort({ installmentNumber: 1 });

                    const primaryInstallment = openInstallments[0] || null;
                    createdPayment = await Payment.create({
                        credit: creditDoc._id,
                        institution: instId,
                        installment: primaryInstallment?._id || null,
                        client: creditDoc.client,
                        amount: numericAmount,
                        paymentMethod: 'esistafe_payroll',
                        transactionId: `ESF-${bankReference}-${refYear}${String(refMonth).padStart(2, '0')}`,
                        status: 'confirmed',
                        confirmedBy: req.user._id,
                        processedAt: new Date(),
                        metadata: {
                            source: 'ESISTAFE',
                            employeeNuit: employeeNuit || fixationDoc?.employeeNuit || '',
                            referenceMonth: refMonth,
                            referenceYear: refYear
                        }
                    });

                    // Abater nas prestações abertas por ordem de vencimento
                    let remainingToAllocate = numericAmount;
                    for (const inst of openInstallments) {
                        if (remainingToAllocate <= 0.005) break;
                        const totalDue = Math.round(((inst.amount || 0) + (inst.lateFee || 0)) * 100) / 100;
                        const alreadyPaid = Math.round((inst.paidAmount || 0) * 100) / 100;
                        const owed = Math.max(0, Math.round((totalDue - alreadyPaid) * 100) / 100);
                        if (owed <= 0) continue;

                        const applied = Math.min(remainingToAllocate, owed);
                        inst.paidAmount = Math.round((alreadyPaid + applied) * 100) / 100;
                        if (inst.paidAmount >= totalDue - 0.01) {
                            inst.status = 'paid';
                            inst.paidAt = new Date();
                        } else {
                            inst.status = 'partially_paid';
                        }
                        inst.payments = inst.payments || [];
                        inst.payments.push(createdPayment._id);
                        await inst.save();

                        remainingToAllocate = Math.round((remainingToAllocate - applied) * 100) / 100;
                    }

                    // Actualizar totais do crédito
                    creditDoc.totalPaid = Math.round(((creditDoc.totalPaid || 0) + numericAmount) * 100) / 100;
                    creditDoc.remainingBalance = Math.max(
                        0,
                        Math.round(((creditDoc.totalPayable || creditDoc.approvedAmount || creditDoc.amount || 0) - creditDoc.totalPaid) * 100) / 100
                    );
                    creditDoc.lastPaymentDate = new Date();
                    if (creditDoc.remainingBalance <= 0.01) {
                        creditDoc.status = 'paid';
                    } else if (creditDoc.status === 'overdue') {
                        const stillOverdue = await Installment.countDocuments({
                            credit: creditDoc._id,
                            status: 'overdue'
                        });
                        if (stillOverdue === 0) {
                            creditDoc.status = 'active';
                        }
                    }
                    await creditDoc.save();

                    await cashflowService.registerTransaction({
                        institution: instId,
                        type: 'entrada',
                        category: 'parcela',
                        amount: numericAmount,
                        description: `Retenção na Fonte e-SISTAFE (${bankReference} - ${String(refMonth).padStart(2, '0')}/${refYear})`,
                        reference: createdPayment.transactionId,
                        paymentMethod: 'transferencia',
                        date: new Date(),
                        createdBy: req.user._id
                    });

                    summary.matchedCount++;
                } else {
                    summary.unmatchedCount++;
                }

                const accomplishedDoc = await PayrollDeductionAccomplished.create({
                    institution: instId,
                    fixationRequest: fixationDoc?._id || null,
                    credit: creditDoc?._id || null,
                    client: creditDoc?.client || fixationDoc?.client || null,
                    payment: createdPayment?._id || null,
                    employeeNuit: employeeNuit || fixationDoc?.employeeNuit || '',
                    bankReference,
                    referenceMonth: refMonth,
                    referenceYear: refYear,
                    amount: numericAmount,
                    paymentSource: 'ESISTAFE',
                    accomplishedType: 'CREDIT_INSTALLMENT',
                    reconciliationStatus,
                    notes: String(row.notes || '').trim(),
                    importedBy: req.user._id
                });

                summary.processed++;
                summary.totalAmountReconciled = Math.round((summary.totalAmountReconciled + numericAmount) * 100) / 100;
                summary.records.push(accomplishedDoc);
            }

            res.status(201).json({
                success: true,
                message: `Reconciliação concluída: ${summary.matchedCount} associado(s), ${summary.unmatchedCount} sem vínculo, ${summary.duplicateCount} duplicado(s) ignorado(s).`,
                data: summary
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                message: error.message || 'Erro ao reconciliar descontos e-SISTAFE.'
            });
        }
    }
);

export default router;
